'use strict';

/**
 * 分P批量选择与融合的纯逻辑（v9.27）。
 * 不碰 DOM / GM API，便于单测：勾选态、按 P 号排序、融合正文。
 */
function createPartBatchModule() {
  // 勾选/取消一个 P；返回新对象，不修改传入的旧选择（UI 状态更可预测）
  function toggle(sel, page) {
    var p = Math.floor(Number(page) || 0);
    var next = {};
    Object.keys(sel || {}).forEach(function (k) { if (sel[k]) next[k] = true; });
    if (!p) return next;
    if (next[p]) delete next[p]; else next[p] = true;
    return next;
  }

  // 当前有效勾选的 P 号，升序去重；给出 pages 时只保留确实存在的 P
  function selected(sel, pages) {
    var valid = null;
    if (pages) {
      valid = {};
      pages.forEach(function (p) {
        var n = Number(p && p.page != null ? p.page : p);
        if (n > 0) valid[n] = true;
      });
    }
    var out = [];
    Object.keys(sel || {}).forEach(function (k) {
      var n = Number(k);
      if (sel[k] && n > 0 && (!valid || valid[n])) out.push(n);
    });
    out.sort(function (a, b) { return a - b; });
    return out;
  }

  // 把多个 P 的字幕正文按 P 号升序接成一份；每个 P 前插一条分界标题（from/to=0，不参与时间跳转）
  function mergeParts(entries) {
    var list = (entries || []).filter(function (e) { return e && e.body && e.body.length; })
      .slice().sort(function (a, b) { return (Number(a.page) || 0) - (Number(b.page) || 0); });
    var out = [];
    list.forEach(function (e) {
      var page = Number(e.page) || 0;
      out.push({ from: 0, to: 0, content: '===== P' + page + (e.title ? ' ' + e.title : '') + ' =====', heading: true });
      e.body.forEach(function (seg) {
        if (!seg) return;
        out.push({ from: Number(seg.from) || 0, to: Number(seg.to) || 0, content: seg.content || '' });
      });
    });
    out.incomplete = list.some(function (e) { return !!(e.body && e.body.incomplete); });
    return out;
  }

  return { toggle: toggle, selected: selected, mergeParts: mergeParts };
}

// <node-only>
if (typeof module !== 'undefined' && module.exports) module.exports = createPartBatchModule();
// </node-only>
