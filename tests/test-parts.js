'use strict';

/**
 * tests/test-parts.js — v9.27 分P多选与融合的纯逻辑门禁
 * 运行：node tests/test-parts.js
 */
const path = require('path');
const PartBatch = require(path.join(__dirname, '..', 'modules', 'part-batch.js'));

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('[PASS] ' + name); }
  catch (e) { failed++; console.log('[FAIL] ' + name + ' — ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg || '') + ' 期望 ' + b + '，实得 ' + a); }
function ok(c, msg) { if (!c) throw new Error(msg || '断言失败'); }

const pages = [{ page: 1, part: 'P1' }, { page: 2, part: 'P2' }, { page: 3, part: 'P3' }, { page: 4, part: 'P4' }, { page: 5, part: 'P5' }];

test('T1 勾选/取消不改原对象，返回新选择', function () {
  const a = {};
  const b = PartBatch.toggle(a, 2);
  ok(b[2] === true && !a[2], 'toggle 应返回新对象');
  const c = PartBatch.toggle(b, 2);
  ok(!c[2], '再次 toggle 应取消勾选');
  eq(Object.keys(a).length, 0, '原对象不该被改动');
});

test('T2 已选页面按 P 号升序、忽略不存在/未勾选的', function () {
  const sel = { 5: true, 2: true, 9: true, 3: false };
  eq(PartBatch.selected(sel, pages).join(','), '2,5');
  eq(PartBatch.selected({}, pages).join(','), '');
});

test('T3 融合按 P 号顺次拼接，每 P 前带分界标题', function () {
  const entries = [
    { page: 3, title: '终章', body: [{ from: 1, to: 2, content: '三' }] },
    { page: 1, title: '开篇', body: [{ from: 0, to: 1, content: '一' }] },
    { page: 2, title: '中段', body: [{ from: 0.5, to: 1.5, content: '二' }] }
  ];
  const m = PartBatch.mergeParts(entries);
  eq(m[0].content, '===== P1 开篇 =====');
  eq(m[1].content, '一');
  eq(m[2].content, '===== P2 中段 =====');
  eq(m[3].content, '二');
  eq(m[4].content, '===== P3 终章 =====');
  eq(m[5].content, '三');
  eq(m.length, 6);
});

test('T4 空 body 的 P 跳过，不产生孤零零的分界行', function () {
  const m = PartBatch.mergeParts([
    { page: 1, title: '有', body: [{ from: 0, to: 1, content: 'x' }] },
    { page: 2, title: '无', body: [] },
    null
  ]);
  eq(m.length, 2);
  ok(m.every(function (s) { return s.content.indexOf('P2') < 0; }), '空的 P2 不该出现');
});

test('T5 任意一个 P 标记不完整，融合结果也标记不完整', function () {
  const b1 = [{ from: 0, to: 1, content: 'a' }];
  b1.incomplete = false;
  const b2 = [{ from: 0, to: 1, content: 'b' }];
  b2.incomplete = true;
  const m = PartBatch.mergeParts([{ page: 1, title: '', body: b1 }, { page: 2, title: '', body: b2 }]);
  ok(m.incomplete === true, '融合体应继承 incomplete');
});

test('T6 勾选 5 个就融合 5 个，交互态完全', function () {
  let sel = {};
  [1, 2, 3, 4, 5].forEach(function (p) { sel = PartBatch.toggle(sel, p); });
  const picked = PartBatch.selected(sel, pages);
  eq(picked.join(','), '1,2,3,4,5');
  const m = PartBatch.mergeParts(picked.map(function (p) {
    return { page: p, title: '第' + p + 'P', body: [{ from: 0, to: 1, content: '内容' + p }] };
  }));
  eq(m.filter(function (s) { return /^===== P/.test(s.content); }).length, 5);
});

console.log('----------------------------------------');
console.log('PASS ' + passed + '/' + (passed + failed));
if (failed > 0) { console.log('FAILED ' + failed + ' 条'); process.exit(1); }
console.log('全部通过，退出码 0');
process.exit(0);
