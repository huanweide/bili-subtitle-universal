'use strict';

/**
 * tests/test-audio-acquire.js — v9.25 回归：拿到音频地址后必须真的下载，
 * 否则 AI 转写会跳过下载/解码/转写整条链路，最终报「转写结果为空」。
 *
 * 行为测试：从 bili-subtitle.user.js 真实源码里抠出 runAsr 跑一遍。
 * 运行：node tests/test-audio-acquire.js
 */
const fs = require('fs');
const path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'bili-subtitle.user.js'), 'utf8');

function extractFunc(name) {
  const re = new RegExp('(?:async\\s+)?function\\s+' + name + '\\s*\\([^)]*\\)\\s*\\{');
  const m = re.exec(SRC);
  if (!m) throw new Error('未找到函数 ' + name);
  const tail = SRC.slice(m.index).match(/\n {2}\}/);
  if (!tail) throw new Error('找不到函数 ' + name + ' 的结束');
  return SRC.slice(m.index, m.index + tail.index + tail[0].length);
}
const runAsrSrc = extractFunc('runAsr');

function buildHarness(adapterCode) {
  const lines = [
    'var SETTINGS = { aiKey: "sk-test", aiProvider: "siliconflow", asrModel: "FunAudioLLM/SenseVoiceSmall", asrLang: "auto", asrLongMode: "auto", asrChunkMin: 10, asrConcurrency: 3, hotwordsOn: false, asrEnable: false, asrFallback: false };',
    'var LANG_NAMES = { zh: "中文" };',
    'var MAX_SINGLE = 25 * 1024 * 1024;',
    'var asrGen = 0, asrEstTs = false, asrConc = 3, asrSkipped = 0, asrRetries = 0, jobActive = null;',
    'var cache = {};',
    'var state = { bvid: "BV1TEST", title: "测试视频", duration: 10, adapter: ' + adapterCode + ', asr: null, loading: false, err: "" };',
    'var location = { href: "https://www.bilibili.com/video/BV1TEST/" };',
    'var called = { download: 0, transcribe: 0, record: 0 };',
    'function render() {}',
    'function log() {}',
    'function toast() {}',
    'function newJobId() { return "job1"; }',
    'function currentProvider() { return { supportsAudio: true, label: "siliconflow" }; }',
    'function asrStop(S, g) { return g !== asrGen || !!(S.asr && S.asr.cancel); }',
    'function finishAsr(S) { S.asr = null; S.loading = false; }',
    'function cleanupAudio(S) { S.audioBlob = null; S.audioBuf = null; }',
    'function sleep() { return Promise.resolve(); }',
    'var AsrPipeline = { mapOrdered: function (items, conc, worker, hooks) { return (async function () { var results = []; for (var i = 0; i < items.length; i++) { if (hooks && hooks.onStart) hooks.onStart(i); try { var v = await worker(items[i], i); results[i] = v; if (hooks && hooks.onSettle) hooks.onSettle(i, v, null); } catch (e) { results[i] = undefined; if (hooks && hooks.onSettle) hooks.onSettle(i, undefined, e); } } return { results: results, errors: [], stopped: false, settled: items.length }; })(); }, isSilent: function () { return false; }, isRetryable: function () { return false; } };',
    'function resetAsrRuntime() {}',
    'function markChunk() {}',
    'function updateEta() {}',
    'function fmtDur(n) { return String(n) + "s"; }',
    'function maybePolish(m) { return m; }',
    'function mergeBodies(arr) { var out = []; arr.forEach(function (x) { if (x && x.body) out = out.concat(x.body); }); return out; }',
    'function asrToSegments(raw, start, end) { return [{ from: start, to: end, content: raw }]; }',
    'async function transcribeWav(blob, name) { called.transcribe++; return "第一句话。"; }',
    'async function transcribeWithRetry(blob, name) { return transcribeWav(blob, name); }',
    'async function downloadAudio(S, url) { called.download++; return { size: 1024, type: "audio/mp4" }; }',
    'async function probeAudioMeta(blob) { return 10; }',
    'async function probeAudioChannels(blob) { return 1; }',
    'function shouldUseRecord() { return false; }',
    'function estimateDecodedMB() { return 1; }',
    'async function decodeAudio() { throw new Error("not needed"); }',
    'async function probeSegments() { throw new Error("no sidx"); }',
    'async function segmentAsr() { return []; }',
    'async function recorderAsr() { called.record++; return [{ from: 0, to: 10, content: "录制文本" }]; }',
    'function renderChunk() { return Promise.resolve(null); }',
    'function wavFromBuffer() { return {}; }',
    'async function splitProcess() { return []; }',
    'function notifyDone() {}',
    'function endJob(S) { jobActive = null; }',
    runAsrSrc,
    'module.exports = { runAsr: runAsr, state: state, called: called };'
  ];
  const module = { exports: {} };
  const PartIdentity = require(path.join(__dirname, '..', 'modules', 'part-identity.js'));
  new Function('module', 'PartIdentity', lines.join('\n'))(module, PartIdentity);
  return module.exports;
}

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log('[PASS] ' + name); }
  else { failed++; console.log('[FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

(async function main() {
  // 1) B站路径：adapter 给了音频地址，就必须下载音频并转写
  const bili = buildHarness('{ id: "bilibili", getAudio: async function () { return "https://upos.example/audio.m4a"; } }');
  await bili.runAsr();
  check('有音频地址时会调用 downloadAudio', bili.called.download === 1, '实际 ' + bili.called.download + ' 次');
  check('有音频地址时会调用转写接口', bili.called.transcribe >= 1, '实际 ' + bili.called.transcribe + ' 次');
  check('转写成功，不再报「转写结果为空」', !bili.state.err && Array.isArray(bili.state.body) && bili.state.body.length > 0, 'err=' + bili.state.err + ' body=' + JSON.stringify(bili.state.body));

  // 2) YouTube 元素录制路径：没有音频地址时走录制，不下载
  const yt = buildHarness('{ id: "youtube", getAudio: async function () { return null; }, recordEl: function () { return {}; } }');
  await yt.runAsr();
  check('元素录制路径仍走 recorderAsr（回归保护）', yt.called.record === 1 && yt.called.download === 0, 'record=' + yt.called.record + ' download=' + yt.called.download);
  check('元素录制成功产出字幕', !yt.state.err && yt.state.body && yt.state.body.length === 1, 'err=' + yt.state.err + ' body=' + JSON.stringify(yt.state.body));

  console.log('----------------------------------------');
  console.log('PASS ' + passed + '/' + (passed + failed));
  if (failed > 0) { console.log('FAILED ' + failed + ' 条'); process.exit(1); }
  console.log('全部通过，退出码 0');
  process.exit(0);
})().catch(function (e) { console.error(e); process.exit(1); });
