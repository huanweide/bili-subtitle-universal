'use strict';

/**
 * 分P身份（v9.30）：一条视频在「哪一集 / 哪一个分P」的唯一说法。
 *
 * 背景：分P身份原先散在五处各拼各的——runAsr 的 ASR 内存缓存按 bvid 做键、
 * fetchBody 的字幕缓存按 cid+语言、历史去重按 bvid+page、分P队列按 bvid+page、
 * 断点续传按 bvid+cid+音频地址。v9.29 的「P2 转完，P1/P3 命中 P2 缓存」就是
 * 其中一处漏了 page/cid。把「什么算同一个分P」「缓存键长什么样」收进这里，
 * 所有调用点只认这一套规则，改一次全链路生效。
 *
 * 约束：纯函数，不碰 DOM / GM API，Node 里可直接单测。
 */
function createPartIdentityModule() {
  function normPage(v) {
    var n = Math.floor(Number(v) || 0);
    return n > 0 ? n : 1;
  }

  // 一个分P的规范身份串：站点视频号（bvid / videoId / aid / 标题兜底）+ P 号 + cid。
  // 任意一个变化都必须是不同的键（同 bvid 不同 P、同 P 不同 cid 都不能串）。
  function partKey(ctx) {
    var s = ctx || {};
    return String(s.bvid || s.videoId || s.aid || s.title || '') +
      '|p' + normPage(s.page) +
      '|c' + (s.cid == null ? '' : String(s.cid));
  }

  // ASR 转写结果的内存缓存键
  function asrKey(ctx) { return 'asr_' + partKey(ctx); }

  // 官方字幕正文的内存缓存键（同一分P不同语言也分开）
  function subKey(ctx, lan) { return 'sub_' + partKey(ctx) + '|' + String(lan == null ? '' : lan); }

  // 历史里「同一个分P」的判定：bvid 必须相同且 P 号相同（融合条目 page=0 不参与 findPartJob）
  function samePart(a, b) {
    if (!a || !b) return false;
    var ab = String(a.bvid || ''), bb = String(b.bvid || '');
    if (!ab || ab !== bb) return false;
    return (Number(a.page) || 1) === (Number(b.page) || 1);
  }

  // 历史去重槽：同视频同P（不论来源是官方字幕还是 ASR）互相顶替；融合条目单独一个槽
  function historySlot(entry) {
    var e = entry || {};
    var merged = e.source === '融合';
    return String(e.bvid || '') + '|p' + (merged ? 0 : (Number(e.page) || 1)) + '|' + (merged ? 'merge' : 'part');
  }

  // B 站分P历史链接（P1 不带 ?p，P2+ 带）
  function biliUrl(bvid, page) {
    var p = normPage(page);
    return 'https://www.bilibili.com/video/' + (bvid || '') + (p > 1 ? '?p=' + p : '');
  }

  return {
    pageOf: normPage,
    partKey: partKey,
    asrKey: asrKey,
    subKey: subKey,
    samePart: samePart,
    historySlot: historySlot,
    biliUrl: biliUrl
  };
}

// <node-only>
if (typeof module !== 'undefined' && module.exports) module.exports = createPartIdentityModule();
// </node-only>
