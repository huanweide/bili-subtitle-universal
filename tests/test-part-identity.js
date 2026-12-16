'use strict';

/**
 * tests/test-part-identity.js —— 分P身份模块（v9.30）行为门禁
 * 运行：node tests/test-part-identity.js
 */
const path = require('path');
const PI = require(path.join(__dirname, '..', 'modules', 'part-identity.js'));

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('[PASS] ' + name); }
  catch (e) { failed++; console.log('[FAIL] ' + name + ' — ' + e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg || '') + ' 期望 ' + b + '，实际 ' + a); }
function ok(c, msg) { if (!c) throw new Error(msg || '断言失败'); }

const p1 = { bvid: 'BV1A4UMzqEdT', page: 1, cid: 44483218366 };
const p1again = { bvid: 'BV1A4UMzqEdT', page: 1, cid: 44483218366 };
const p2 = { bvid: 'BV1A4UMzqEdT', page: 2, cid: 44483218269 };
const noSubId = { videoId: 'dQw4w9WgXcQ', page: 1, cid: '' };

test('T1 同一分P身份稳定一致', function () {
  eq(PI.asrKey(p1), PI.asrKey(p1again));
  eq(PI.subKey(p1, 'zh'), PI.subKey(p1again, 'zh'));
});

test('T2 同视频不同 P 的 ASR 缓存键必须不同（v9.29 串台回归）', function () {
  ok(PI.asrKey(p1) !== PI.asrKey(p2), 'P1/P2 的 ASR 键不能相同');
  ok(PI.asrKey(p2).indexOf('p2') >= 0 && PI.asrKey(p2).indexOf('c44483218269') >= 0, '键里应带 P 号和 cid');
});

test('T3 同视频不同 P 的字幕缓存键必须不同', function () {
  ok(PI.subKey(p1, 'zh') !== PI.subKey(p2, 'zh'), 'P1/P2 的 sub 键不能相同');
  ok(PI.subKey(p1, 'zh') !== PI.subKey(p1, 'en'), '不同语言必须不同');
});

test('T4 无 cid 的站点用 videoId 做身份，不串台', function () {
  const yt1 = { videoId: 'aaa', page: 1, cid: '' };
  const yt2 = { videoId: 'bbb', page: 1, cid: '' };
  ok(PI.asrKey(yt1) !== PI.asrKey(yt2), '不同 videoId 应不同');
  eq(PI.pageOf(0), 1); eq(PI.pageOf(-3), 1); eq(PI.pageOf('2'), 2);
});

test('T5 同一分P判定：bvid + page 相同才算相同', function () {
  ok(PI.samePart({ bvid: 'BV1', page: 2 }, { bvid: 'BV1', page: '2' }), '同 bvid 同 page 应为 true');
  ok(!PI.samePart({ bvid: 'BV1', page: 2 }, { bvid: 'BV1', page: 3 }), '不同 page 应为 false');
  ok(!PI.samePart({ bvid: 'BV1', page: 2 }, { bvid: 'BV2', page: 2 }), '不同 bvid 应为 false');
  ok(!PI.samePart(null, { bvid: 'BV1', page: 1 }), 'null 应为 false');
  ok(!PI.samePart({ bvid: '', page: 1 }, { bvid: '', page: 1 }), '空 bvid 不能算同一分P');
});

test('T6 历史去重槽：融合条目单独占位、与单P互不顶替', function () {
  const sub1 = { bvid: 'BV1', page: 1, source: 'sub' };
  const asr1 = { bvid: 'BV1', page: 1, source: 'asr' };
  const merged = { bvid: 'BV1', page: 0, source: '融合' };
  const merged2 = { bvid: 'BV1', page: 0, source: '融合' };
  const merged3 = { bvid: 'BV1', page: 0, source: '融合' };
  eq(PI.historySlot(sub1), PI.historySlot(asr1), '同P不同来源应顶替同一槽');
  ok(PI.historySlot(sub1) !== PI.historySlot(merged), '单P与融合不能互相顶掉');
  eq(PI.historySlot(merged), PI.historySlot(merged2));
  eq(PI.historySlot(merged), PI.historySlot(merged3));
  ok(PI.historySlot(sub1) !== PI.historySlot({ bvid: 'BV1', page: 2, source: 'sub' }), '不同P不能互相顶掉');
});

test('T7 分P链接：P1 不带 ?p，P2 带 ?p=2', function () {
  eq(PI.biliUrl('BV1A4UMzqEdT', 1), 'https://www.bilibili.com/video/BV1A4UMzqEdT');
  eq(PI.biliUrl('BV1A4UMzqEdT', 2), 'https://www.bilibili.com/video/BV1A4UMzqEdT?p=2');
});

console.log('----------------------------------------');
console.log('PASS ' + passed + '/' + (passed + failed));
if (failed > 0) { console.log('FAILED ' + failed); process.exit(1); }
console.log('全部通过，退出码 0');
process.exit(0);
