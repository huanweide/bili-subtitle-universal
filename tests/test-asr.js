'use strict';

/**
 * tests/test-asr.js — v9.24 ASR 并发流水线的逻辑门禁
 *
 * 为什么这层必须单独测：
 * 并发一旦"能跑"，最容易发生的不是崩，而是**静默错序**——字幕顺序乱了、
 * 断点 doneCount 跳号了、用户取消后已转内容被吞了。这些都不会报错，
 * 只会在几十批以后变成一份乱七八糟的稿子。所以把排序语义、并发上限、
 * 取消语义、重试判定全部钉成断言。
 *
 * 运行：node tests/test-asr.js
 */

var path = require('path');
var ASR = require(path.join(__dirname, '..', 'modules', 'asr-pipeline.js'));

var passed = 0, failed = 0;
function test(name, fn) {
  var ret = fn();
  if (ret && typeof ret.then === 'function') {
    return ret.then(function () { passed++; console.log('[PASS] ' + name); },
      function (e) { failed++; console.log('[FAIL] ' + name + ' — ' + e.message); });
  }
  passed++; console.log('[PASS] ' + name);
}
function ok(cond, msg) { if (!cond) throw new Error(msg || '断言失败'); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg || '') + ' 期望 ' + b + '，实得 ' + a); }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

async function main() {
  // ---------- 保序并发 ----------

  await test('A1 完成顺序打乱，提交顺序仍按输入下标', async function () {
    var order = [];
    var delays = [60, 10, 40, 5, 30];
    var r = await ASR.mapOrdered([0, 1, 2, 3, 4], 3, async function (item) {
      await sleep(delays[item]);
      return 'v' + item;
    }, {
      onSettle: function (i, v) { order.push(i + ':' + v); }
    });
    eq(order.join(','), '0:v0,1:v1,2:v2,3:v3,4:v4', '提交顺序');
    eq(r.results.length, 5);
    eq(r.settled, 5);
  });

  await test('A2 同时在跑的 worker 数不超过并发上限', async function () {
    var live = 0, peak = 0;
    await ASR.mapOrdered([1, 1, 1, 1, 1, 1, 1, 1], 3, async function () {
      live++; if (live > peak) peak = live;
      await sleep(8);
      live--;
      return 1;
    });
    ok(peak <= 3, '峰值并发 ' + peak + ' 超过上限 3');
    ok(peak >= 2, '峰值并发 ' + peak + ' 说明根本没并发');
  });

  await test('A3 单批抛错不影响其它批，错误按下标归位', async function () {
    var seen = [];
    var r = await ASR.mapOrdered([0, 1, 2, 3], 2, async function (i) {
      if (i === 1) throw new Error('HTTP 500');
      return 'ok' + i;
    }, {
      onSettle: function (idx, v, err) { seen.push(idx + (err ? '!' : '+')); }
    });
    eq(r.results[0], 'ok0');
    eq(r.results[2], 'ok2');
    eq(r.results[3], 'ok3');
    ok(r.errors[1] instanceof Error, '第 1 批的错要被记下来');
    eq(seen.join(','), '0+,1!,2+,3+', '出错也要推进连续前缀（否则断点永远卡住）');
  });

  await test('A4 中途取消：不再领新任务，已完成的前缀仍提交', async function () {
    var stop = false, started = [];
    // 不能 await：要拿到 promise 之后从外部喊停，await 会等到全部跑完
    var p = ASR.mapOrdered([0, 1, 2, 3, 4, 5], 2, async function (i) {
      started.push(i);
      await sleep(30);
      return 'v' + i;
    }, {
      isStopped: function () { return stop; }
    });
    await sleep(5);       // 前两个刚起、都还没跑完，此时喊停
    stop = true;
    var r = await p;
    ok(started.length <= 2, '喊停后不该再领新任务，实际起过 ' + started.length + ' 个');
    ok(r.stopped === true, '要标记为已停止');
    eq(r.settled, 2, '已完成的前缀必须保住（用户取消不该把已转内容吞掉）');
    eq(r.results[0], 'v0', '第 0 批结果要在');
  });

  await test('A5 空输入立即返回，不挂起', async function () {
    var r = await ASR.mapOrdered([], 3, async function () { throw new Error('不该被调用'); });
    eq(r.results.length, 0);
    eq(r.settled, 0);
  });

  await test('A6 并发上限大于批数时，不超发也不漏跑', async function () {
    var calls = 0, peak = 0, live = 0;
    var r = await ASR.mapOrdered([0, 1], 8, async function (i) {
      calls++; live++; if (live > peak) peak = live;
      await sleep(5); live--;
      return i;
    });
    eq(calls, 2);
    ok(peak <= 2, '两批任务不该起 3 个以上 worker');
    eq(r.settled, 2);
  });

  // ---------- 退避 ----------

  await test('A7 退避递增且封顶，抖动落在设计区间', function () {
    var prev = 0;
    for (var a = 0; a < 8; a++) {
      var d = ASR.retryDelay(a);
      ok(d >= prev || a === 0, '第 ' + a + ' 次退避比上一次短：' + d + ' < ' + prev);
      ok(d <= ASR.MAX_DELAY * 1.31, '退避超过上限：' + d);
      prev = d;
    }
    eq(ASR.retryDelay(0), 800, '第 0 次应是最小基数');
    eq(ASR.retryDelay(99), ASR.MAX_DELAY, '封顶后不再无限增长（无抖动时）');
    ok(ASR.retryDelay(2) !== ASR.retryDelay(3), '不同次数要错开，避免同步风暴');
  });

  // ---------- 重试判定 ----------

  await test('A8 可恢复错误才重试，4xx 与鉴权错误一次都不重试', function () {
    ['ASR HTTP 500', 'ASR HTTP 502', 'ASR HTTP 429', 'ASR 网络错误', 'ASR 请求超时',
     'rate limit exceeded', 'Failed to fetch', 'ECONNRESET'].forEach(function (m) {
      ok(ASR.isRetryable(m), '应可重试：' + m);
    });
    ['ASR HTTP 401', 'ASR HTTP 403', 'ASR HTTP 413', 'Authentication failed',
     'api key invalid', '模型不存在', '文件大小超限', 'too long'].forEach(function (m) {
      ok(!ASR.isRetryable(m), '不该重试：' + m);
    });
    ok(!ASR.isRetryable(''), '空错误不重试');
  });

  await test('A9 429 时并发降一档，其它错误不动', function () {
    eq(ASR.adaptConcurrency(4, 'ASR HTTP 429'), 2);
    eq(ASR.adaptConcurrency(2, 'ASR HTTP 429'), 1);
    eq(ASR.adaptConcurrency(1, 'ASR HTTP 429'), 1, '最低 1，不能降到 0 卡死');
    eq(ASR.adaptConcurrency(4, 'ASR HTTP 500'), 4);
    eq(ASR.adaptConcurrency(4, ''), 4);
  });

  // ---------- 静音判定 ----------

  function tone(n, amp, freq) {
    var f = new Float32Array(n);
    for (var i = 0; i < n; i++) f[i] = Math.sin(2 * Math.PI * (freq || 220) * i / 16000) * amp;
    return f;
  }

  await test('A10 静音与近静音判为静音', function () {
    ok(ASR.isSilent(new Float32Array(16000)), '全零是静音');
    ok(ASR.isSilent(tone(16000, 0.0005)), '极低底噪是静音');
    var noise = new Float32Array(16000);
    for (var i = 0; i < noise.length; i++) noise[i] = (i % 7 - 3) * 0.0003;
    ok(ASR.isSilent(noise), '微弱均匀噪声是静音');
    ok(ASR.isSilent(null), '空指针当静音处理');
  });

  await test('A11 正常说话与单个尖峰都不判静音（不误杀）', function () {
    ok(!ASR.isSilent(tone(16000, 0.2)), '正常音量正弦不该被判静音');
    ok(!ASR.isSilent(tone(16000, 0.02)), '轻声说话（-34dBFS）不该被判静音');
    var spike = new Float32Array(16000);
    spike[5000] = 0.4;
    ok(!ASR.isSilent(spike), '一个敲击声也要放行，交给模型判断');
  });

  await test('A12 抽样不改变长音频的判定', function () {
    var long = new Float32Array(16000 * 130);   // 约 130 秒，走抽样分支
    ok(ASR.isSilent(long), '长静音仍判静音');
    for (var i = 0; i < long.length; i++) long[i] = Math.sin(i / 8) * 0.15;
    ok(!ASR.isSilent(long), '长人声不判静音');
  });

  // ---------- 并发规划 ----------

  await test('A13 批数少时不开并发，批数多才放开', function () {
    eq(ASR.planConcurrency(4, 1), 1);
    eq(ASR.planConcurrency(4, 3), 1);
    eq(ASR.planConcurrency(4, 6), 2);
    eq(ASR.planConcurrency(4, 40), 4);
    eq(ASR.planConcurrency(6, 40), 6);
    eq(ASR.planConcurrency(0, 40), 1, '非法并发度退回 1');
  });

  await test('A14 并发度可中途降档：撞 429 后立刻少起几个，但不罢工', async function () {
    var cap = 4, live = 0, peakAfterDrop = 0, startsAfterDrop = 0, dropped = false;
    var p = ASR.mapOrdered([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], function () { return cap; }, async function () {
      live++;
      if (dropped) { startsAfterDrop++; if (live > peakAfterDrop) peakAfterDrop = live; }
      await sleep(15);
      live--;
      return 1;
    });
    await sleep(4);      // 前 4 个已起
    dropped = true;
    cap = 1;             // 相当于撞了 429 被降档
    var r = await p;
    eq(r.settled, 10, '降档不是罢工，10 批都要跑完');
    ok(peakAfterDrop <= 3, '降档后同时在跑的应立刻收敛，实测峰值 ' + peakAfterDrop);
    ok(startsAfterDrop >= 5, '降档后仍要继续领任务，实测 ' + startsAfterDrop);
  });


  // ---------- v9.28 空结果诊断与失败批分类 ----------

  await test('A15 断点被污染（doneCount=全部但没有任何句子）时不能直接复用', async function () {
    ok(ASR.shouldIgnoreResume({ doneCount: 5, segs: [] }, 5) === true, '全部完成却零句子=坏断点，应忽略重跑');
    ok(ASR.shouldIgnoreResume({ doneCount: 5, segs: [{ from: 0, to: 1, content: '有' }] }, 5) === false, '有内容的完整断点要保留');
    ok(ASR.shouldIgnoreResume({ doneCount: 2, segs: [] }, 5) === false, '只完成一部分的空断点也可能是全静音前半段，不该丢');
    ok(ASR.shouldIgnoreResume(null, 5) === false, '没有断点返回 false');
  });

  await test('A16 空结果报错必须带出真实原因与失败计数', async function () {
    var m = ASR.emptyResultMessage({ segTotal: 135, segFailed: 135, segErr: 'HTTP 503', segSilent: 0, chunkTotal: 0, chunkFailed: 0, chunkErr: '', chunkSilent: 0 });
    ok(m.indexOf('135/135') >= 0 || (m.indexOf('135') >= 0 && m.indexOf('失败 135') >= 0), '分段失败计数要出现：' + m);
    ok(m.indexOf('HTTP 503') >= 0, '真实原因要出现：' + m);
    var m2 = ASR.emptyResultMessage({ segTotal: 0, segFailed: 0, segErr: '', segSilent: 0, chunkTotal: 4, chunkFailed: 0, chunkErr: '', chunkSilent: 4 });
    ok(/静音/.test(m2) && /4/.test(m2), '全静音要说清是静音跳过：' + m2);
    var m3 = ASR.emptyResultMessage(null);
    ok(/转写结果为空/.test(m3) && /空文本|静音/.test(m3), '没有诊断时也要说人话：' + m3);
  });

  await test('A17 失败批不能被当成成功批（否则断点被写成已完成、下次直接跳过）', async function () {
    eq(ASR.batchStatus({ failed: true }, null), 'failed');
    eq(ASR.batchStatus({ silent: true }, null), 'silent');
    eq(ASR.batchStatus({ segs: [{ content: 'x' }] }, null), 'ok');
    eq(ASR.batchStatus(null, new Error('HTTP 500')), 'error');
    eq(ASR.batchStatus(null, null), 'empty');
  });

  console.log('----------------------------------------');
  console.log('PASS ' + passed + '/' + (passed + failed));
  if (failed > 0) { console.log('FAILED ' + failed + ' 条，以上 [FAIL] 行即详情'); process.exit(1); }
  console.log('全部通过，退出码 0');
  process.exit(0);
}

main();
