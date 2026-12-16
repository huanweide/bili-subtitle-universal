'use strict';

/**
 * ASR 并发流水线的纯逻辑层（v9.24）。
 *
 * 背景：分段转写原本是「下载一批 → 解码一批 → 转写一批 → 落盘 → 下一批」的串行环。
 * 3 小时音频约 90 批，每批的等待时间叠起来就是十几分钟，而其中真正占 CPU/网络的是
 * 三段互不依赖的动作：下载、解码、转写。串行等于让三段互相等。
 *
 * 这里只解决「怎么并发」和「什么错误值得重试」，不碰 DOM、不碰 GM API：
 * 1. mapOrdered —— 并发执行、**按输入顺序提交**。时间轴与断点续传语义都依赖
 *    「第 N 批就是第 N 批」，乱序提交会把这层语义破坏成随机顺序。
 * 2. retryDelay —— 指数退避 + 抖动。并发提上去以后，同一秒撞上 429 的概率同步变高，
 *    固定间隔重试会形成同步风暴（所有 worker 一起等、一起撞）。
 * 3. isRetryable —— 只有「可能下次就好」的错误才重试。4xx（除 429）重试一百次也是 4xx，
 *    白烧配额还拖长用户等待。
 * 4. isSilent —— 纯静音/纯音乐的批次直接跳过转写。这既省一次请求，也避免模型在
 *    静音段「听」出并不存在的台词（whisper 系在静音上的幻觉是出名的问题）。
 *    阈值取得极保守：只有几乎零能量才判静音，宁可多送一次也不误杀轻声说话。
 */
function createAsrPipelineModule() {
  // ---------------- 保序并发 ----------------

  /**
   * 按输入顺序提交结果的并发执行器。
   *
   * @param {Array} items        输入数组，长度必须已知（时间轴要靠索引对齐）
   * @param {number|Function} concurrency 并发上限；传函数则每次调度现读一次，
   *        这样「撞了 429 降一档」能立刻生效，不用把整个池子重建
   * @param {Function} worker    (item, index) => Promise<any>
   * @param {Object} [hooks]
   *   @param {Function} [hooks.onSettle]  (index, value, error) 每当「连续前缀」推进一格时调用
   *   @param {Function} [hooks.isStopped] () => boolean 返回 true 则不再领新任务
   *   @param {Function} [hooks.onStart]   (index) 任务开始
   * @returns {Promise<{results:Array, errors:Array, stopped:boolean, settled:number}>}
   *
   * 为什么要「连续前缀」而不是「谁先完成谁先回调」：
   * 断点续传存的是 doneCount（已完成到第几批），它必须是一个连续的数。
   * 如果第 5 批先于第 3 批完成就先把 doneCount 写成 6，第 3 批一旦失败，
   * 断点里就留下一个永远补不回来的缺口，而用户完全看不出来。
   */
  function mapOrdered(items, concurrency, worker, hooks) {
    var hook = hooks || {};
    var n = items ? items.length : 0;
    var results = new Array(n);
    var errors = new Array(n);
    var settledFlags = new Array(n);
    var nextStart = 0;
    var nextCommit = 0;
    var stopped = false;
    var settled = 0;

    function isStopped() {
      if (stopped) return true;
      if (typeof hook.isStopped === 'function' && hook.isStopped()) { stopped = true; return true; }
      return false;
    }

    // 连续前缀推进：只有在 nextCommit 这一格有结果时才回调，保证顺序
    function flush() {
      while (nextCommit < n && settledFlags[nextCommit]) {
        var idx = nextCommit;
        if (typeof hook.onSettle === 'function') hook.onSettle(idx, results[idx], errors[idx]);
        nextCommit++;
        settled++;
      }
    }

    return new Promise(function (resolve) {
      if (!n) { resolve({ results: [], errors: [], stopped: false, settled: 0 }); return; }

      // 现读并发上限：数字直接夹，函数每次调用都重新取值
      function limitNow() {
        var raw = (typeof concurrency === 'function') ? concurrency() : concurrency;
        return Math.max(1, Math.min(Math.floor(Number(raw)) || 1, n));
      }

      function pick() {
        while (nextStart < n) {
          var i = nextStart++;
          if (isStopped()) return -1;
          return i;
        }
        return -1;
      }

      function runOne(i) {
        if (typeof hook.onStart === 'function') { try { hook.onStart(i); } catch (e) {} }
        var p;
        try { p = Promise.resolve(worker(items[i], i)); }
        catch (e) { p = Promise.reject(e); }
        return p.then(function (v) {
          results[i] = v;
          settledFlags[i] = true;
        }, function (e) {
          errors[i] = e || new Error('未知错误');
          settledFlags[i] = true;
        });
      }

      var running = 0;
      function pump() {
        while (running < limitNow()) {
          var i = pick();
          if (i < 0) break;
          running++;
          runOne(i).then(function () {
            running--;
            flush();
            if (nextCommit >= n) { resolve({ results: results, errors: errors, stopped: stopped, settled: settled }); return; }
            if (isStopped()) {
              // 停下时不再领新任务，但已完成的连续前缀仍要提交（用户取消也要保住已转的内容）
              flush();
              if (running === 0) resolve({ results: results, errors: errors, stopped: true, settled: settled });
              return;
            }
            pump();
          });
        }
        if (running === 0 && nextCommit < n && isStopped()) {
          flush();
          resolve({ results: results, errors: errors, stopped: true, settled: settled });
        }
      }
      pump();
    });
  }

  // ---------------- 重试策略 ----------------

  var BASE_DELAY = 800;
  var MAX_DELAY = 8000;

  /**
   * 第 attempt 次重试前等多久（attempt 从 0 起）。
   * 指数退避 + 确定性抖动：抖动系数由 attempt 自身算出，不依赖 Math.random，
   * 这样测试可断言，而同一批 worker 之间仍会错开（它们传的 attempt 不同）。
   */
  function retryDelay(attempt) {
    var a = Math.max(0, Math.floor(Number(attempt) || 0));
    // 抖动乘在「未封顶」的基数上，最后统一夹到上限：
    // 反过来先封顶再乘抖动，会让第 6 次（8000×1.0）比第 5 次（8000×1.3）还短，
    // 退避就不再是退避了。
    var raw = BASE_DELAY * Math.pow(2, a);
    var jitter = 1 + ((a * 37) % 31) / 100;   // 1.00 ~ 1.30
    return Math.min(MAX_DELAY, Math.round(raw * jitter));
  }

  var RETRYABLE_PAT = /(HTTP\s*(?:429|5\d\d))|(网络|超时|timeout|network|ECONNRESET|ETIMEDOUT|socket|aborted|failed to fetch)|(rate\s*limit|too\s*many\s*requests)/i;
  var FATAL_PAT = /(HTTP\s*4\d\d)|(401|403)|(Authentication|api[ -]?key|Unauthorized|Forbidden)|(没有语音转写端点|模型.*不存在|model.*not.*found)|(文件大小|过大|过长|too\s+(big|long))/i;

  /**
   * 这个错误值不值得重试。
   * 判定顺序很关键：先认「一定没救」的（4xx / 鉴权 / 超限），再认「也许下次就好」的。
   * 反过来会让 413（文件太大）被当作可重试，白白多烧三次超时。
   */
  function isRetryable(message) {
    var msg = String(message == null ? '' : message);
    if (!msg) return false;
    if (FATAL_PAT.test(msg)) {
      // 429 是 4xx 里唯一值得退避的：它明说「稍后再来」
      return /HTTP\s*429|rate\s*limit|too\s*many\s*requests/i.test(msg);
    }
    if (RETRYABLE_PAT.test(msg)) return true;
    return false;
  }

  /** 撞 429 时把并发降一档（最低 1），其余情况不变。 */
  function adaptConcurrency(cur, message) {
    var c = Math.max(1, Math.floor(Number(cur) || 1));
    if (/HTTP\s*429|rate\s*limit|too\s*many\s*requests/i.test(String(message || ''))) {
      return Math.max(1, Math.floor(c / 2));
    }
    return c;
  }

  // ---------------- 静音判定 ----------------

  var DEFAULT_OPTS = { rmsFloor: 0.0016, peakFloor: 0.012, minRatio: 0.995 };

  /**
   * 判断一段 PCM（Float32，-1..1）是不是「几乎全静音」。
   *
   * 为什么用双阈值：只看 RMS 会把「很轻但连续的人声」判成静音（-50dBFS 的耳语 RMS 就极低）；
   * 只看峰值会因为一个键盘敲击声而放行整段静音。
   * 所以要求 RMS 低 **且** 峰值低 **且** 低能量样本占比高，三条同时满足才算静音。
   * 阈值默认取得比正常人声低一档（-56dBFS 量级），宁可多送一次请求。
   */
  function isSilent(pcm, opts) {
    if (!pcm || !pcm.length) return true;
    var o = opts || {};
    var rmsFloor = (o.rmsFloor == null) ? DEFAULT_OPTS.rmsFloor : o.rmsFloor;
    var peakFloor = (o.peakFloor == null) ? DEFAULT_OPTS.peakFloor : o.peakFloor;
    var minRatio = (o.minRatio == null) ? DEFAULT_OPTS.minRatio : o.minRatio;

    var n = pcm.length;
    // 大段音频只抽样：判定静音不需要每一个样本，1/16 采样误差远小于阈值余量
    var step = n > 262144 ? 16 : 1;
    var sum = 0, peak = 0, count = 0, quiet = 0;
    for (var i = 0; i < n; i += step) {
      var v = pcm[i];
      if (v !== v) continue;             // NaN 当 0 处理
      var a = v < 0 ? -v : v;
      if (a > peak) peak = a;
      sum += v * v;
      count++;
      if (a < 0.002) quiet++;
    }
    if (!count) return true;
    var rms = Math.sqrt(sum / count);
    if (peak > peakFloor) return false;
    if (rms > rmsFloor) return false;
    return (quiet / count) >= minRatio;
  }

  /**
   * 并发度按音频时长自适应：
   * 短音频（< 6 分钟）批数少，开高并发只是把请求堆在网关前排队，收益接近零；
   * 长音频批数多，并发的边际收益才显出来。
   */
  function planConcurrency(cap, totalBatches) {
    var c = Math.max(1, Math.floor(Number(cap) || 1));
    var n = Math.max(0, Math.floor(Number(totalBatches) || 0));
    if (n <= 3) return 1;          // 3 批以内：串行最省心，也避免首批就撞限流
    if (n <= 8) return Math.min(c, 2);
    return c;
  }


  // ---------------- 空结果诊断 / 断点保护（v9.28） ----------------

  /**
   * 断点是否已经不可信：全部批次都标成完成却一句字幕都没有。
   * 这通常是旧版把「解码失败」当成成功批写进断点造成的——继续复用会直接跳过所有批次，
   * 立刻得到「转写结果为空」且每次重试都一样。必须丢弃它从头来。
   */
  function shouldIgnoreResume(resume, totalBatches) {
    if (!resume) return false;
    var total = Number(totalBatches) || 0;
    var done = Number(resume.doneCount) || 0;
    var segs = resume.segs || [];
    return total > 0 && done >= total && (!segs || !segs.length);
  }

  /** 批结果的分类：error 抛错 / failed 解码失败 / silent 静音跳过 / ok 有结果 / empty 空结果 */
  function batchStatus(res, err) {
    if (err) return 'error';
    if (!res) return 'empty';
    if (res.failed) return 'failed';
    if (res.silent) return 'silent';
    return 'ok';
  }

  /** 把「转写结果为空」翻译成带原因和计数的可读消息（不再让用户猜） */
  function emptyResultMessage(diag) {
    var d = diag || {};
    var bits = [];
    if (d.segTotal) {
      bits.push('分段 ' + d.segTotal + ' 批：失败 ' + (d.segFailed || 0) + '，静音跳过 ' + (d.segSilent || 0)
        + (d.segErr ? '（' + d.segErr + '）' : ''));
    }
    if (d.chunkTotal) {
      bits.push('分片 ' + d.chunkTotal + ' 片：失败 ' + (d.chunkFailed || 0) + '，静音跳过 ' + (d.chunkSilent || 0)
        + (d.chunkErr ? '（' + d.chunkErr + '）' : ''));
    }
    if (d.rec) bits.push('播放录制：没有识别出文字（接口返回空文本，或录制期间没有声音）');
    if (!bits.length) bits.push('接口对所有批次都返回了空文本（可能是纯静音/纯音乐，或音频解码失败）');
    return '转写结果为空：' + bits.join('；') + '。可在控制台看 [全网字幕] 日志';
  }

  return {
    mapOrdered: mapOrdered,
    retryDelay: retryDelay,
    isRetryable: isRetryable,
    adaptConcurrency: adaptConcurrency,
    isSilent: isSilent,
    planConcurrency: planConcurrency,
    shouldIgnoreResume: shouldIgnoreResume,
    batchStatus: batchStatus,
    emptyResultMessage: emptyResultMessage,
    BASE_DELAY: BASE_DELAY,
    MAX_DELAY: MAX_DELAY,
    DEFAULT_OPTS: DEFAULT_OPTS
  };
}

// <node-only>
if (typeof module !== 'undefined' && module.exports) module.exports = createAsrPipelineModule();
// </node-only>
