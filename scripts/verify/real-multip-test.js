'use strict';
/**
 * 真机 TDD：在真实 B 站多 P 视频页（Chromium 真渲染 + 真 B 站接口）验证 v9.29。
 * 音频字节与 ASR 返回用可控桩（本机没有硅基流动 Key），但分 P 元数据/字幕接口/音频地址
 * 全部走真实 B 站接口，断言每个 P 请求的 cid 与最终保存的正文一一对应。
 * 运行：node scripts/verify/real-multip-test.js
 */
const path = require('path');
const fs = require('fs');
let chromium;
try { chromium = require('playwright-core').chromium; }
catch (e) { chromium = require('C:/Users/Administrator/node_modules/playwright-core').chromium; }
const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'bili-subtitle.user.js'), 'utf8');
const CHROME = process.env.CHROME_PATH || 'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe';
const VIDEO_URL = 'https://www.bilibili.com/video/BV1A4UMzqEdT/?p=1';
const BVID = 'BV1A4UMzqEdT';
const CIDS = { 1: 44483218366, 2: 44483218269, 3: 44481711651 };
const MARKS = { 1: '第一分P的真实内容标记ALPHA', 2: '第二分P的真实内容标记BETA', 3: '第三分P的真实内容标记GAMMA' };
const PART_HINTS = { 1: 'Part1_上部', 2: 'Part2_中部', 3: 'Part3_下部' };

function wavBase64() {
  const sr = 16000, secs = 2, n = sr * secs;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * i / sr) * 0.2 * 32767), 44 + i * 2);
  return buf.toString('base64');
}
const WAV_B64 = wavBase64();
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function openPage(browser, preset) {
  const ctx = await browser.newContext({ locale: 'zh-CN', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' });
  const page = await ctx.newPage();
  const logs = [], gmReqs = [], playCids = [], asrTexts = [];
  let lastPlayCid = 0;
  page.on('console', m => { const t = m.text(); if (t.indexOf('全网字幕') >= 0) logs.push(t); });
  page.on('pageerror', e => logs.push('[pageerror] ' + e.message));
  await page.exposeFunction('__gmXhr', async (o) => {
    const url = String(o.url || '');
    if (o.responseType === 'arraybuffer' || o.responseType === 'blob') {
      gmReqs.push('AUDIO ' + url.slice(0, 100));
      return { status: 200, b64: WAV_B64, responseText: '', headers: 'content-type: audio/wav' };
    }
    gmReqs.push((o.method || 'GET') + ' ' + url.slice(0, 160));
    if (/\/x\/player\/wbi\/playurl|\/x\/player\/playurl/.test(url)) {
      const m = url.match(/[?&]cid=(\d+)/); if (m) { lastPlayCid = Number(m[1]); playCids.push(lastPlayCid); }
    }
    try {
      const resp = await ctx.request.fetch(url, { method: o.method || 'GET', headers: o.headers || {}, timeout: o.timeout || 25000, failOnStatusCode: false });
      const text = await resp.text();
      return { status: resp.status(), responseText: text, b64: '', headers: '' };
    } catch (e) { return { status: 0, responseText: '', error: String(e) }; }
  });
  await page.exposeFunction('__asrText', async () => {
    const pn = Object.keys(CIDS).find(k => CIDS[k] === lastPlayCid) || '0';
    const txt = MARKS[pn] || ('未知cid:' + lastPlayCid);
    asrTexts.push({ cid: lastPlayCid, pn: Number(pn), txt });
    return JSON.stringify({ text: txt });
  });
  await page.goto(VIDEO_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.evaluate((preset) => {
    const store = Object.assign({}, preset || {});
    window.__gmStore = store;
    window.GM_getValue = (k, d) => (k in store ? store[k] : d);
    window.GM_setValue = (k, v) => { store[k] = v; };
    window.GM_notification = () => {}; window.GM_download = () => {}; window.GM_registerMenuCommand = () => {};
    window.GM_info = { script: { version: '9.28.0' } };
    window.GM_xmlhttpRequest = (o) => {
      const url = String(o.url || '');
      if (url.indexOf('/audio/transcriptions') >= 0) {
        window.__asrText().then((t) => { setTimeout(() => { if (o.onload) o.onload({ status: 200, responseText: t, response: t }); }, 30); });
        return;
      }
      const rt = o.responseType || 'text';
      window.__gmXhr({ url, method: o.method || 'GET', headers: o.headers || {}, timeout: o.timeout || 25000, responseType: rt }).then(r => {
        if (r.status === 0) { if (o.onerror) o.onerror(new Error(r.error || 'net')); return; }
        let resp = r.responseText;
        if (rt === 'arraybuffer' || rt === 'blob') {
          const bin = atob(r.b64); const u8 = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
          resp = rt === 'blob' ? new Blob([u8], { type: 'audio/wav' }) : u8.buffer;
        }
        if (o.onload) o.onload({ status: r.status, responseText: r.responseText, response: resp });
      }).catch(e => { if (o.onerror) o.onerror(e); });
    };
  }, preset);
  await page.addScriptTag({ content: SRC });
  await page.waitForTimeout(3500);
  return { ctx, page, logs, gmReqs, playCids, asrTexts, getStore: () => page.evaluate(() => window.__gmStore) };
}

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('[PASS] ' + name); }
  else { fail++; console.log('[FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}
async function waitFor(fn, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { try { if (await fn()) return true; } catch (e) {} await sleep(200); }
  return false;
}

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--disable-blink-features=AutomationControlled', '--autoplay-policy=no-user-gesture-required'] });
  const BASE_KEY = { bsr_ai_key: 'sk-test', bsr_ai_provider: 'siliconflow', bsr_asr_model: 'FunAudioLLM/SenseVoiceSmall' };

  // ---------- A. 新装：不自动解析，列出真实 3 P ----------
  const A = await openPage(browser, BASE_KEY);
  const snapA = await A.page.evaluate(() => ({
    rows: Array.from(document.querySelectorAll('#bsrMultiP .bsr-mp-row')).map(r => ({ p: r.getAttribute('data-page'), txt: r.querySelector('.bsr-mp-tt').textContent, cls: r.className })),
    history: window.__gmStore['bsr_jobs_v1'] || ''
  }));
  ok('A1 真实页面列出 3 个分P', snapA.rows.length === 3, JSON.stringify(snapA.rows));
  ok('A2 分P标题来自真实 pagelist（P1/P2/P3）', snapA.rows.every(r => r.txt.indexOf(PART_HINTS[r.p]) >= 0), JSON.stringify(snapA.rows));
  ok('A3 新装不会自动解析（无 playurl / 无转写）', A.playCids.length === 0 && A.asrTexts.length === 0, 'playCids=' + A.playCids.join(',') + ' asr=' + A.asrTexts.length);
  ok('A4 新装历史为空（没有自动存出假结果）', !snapA.history, snapA.history.slice(0, 120));

  // ---------- B. 真机点 P2：只解析 P2，内容与 cid 对应 ----------
  await A.page.evaluate(() => { document.querySelector('.bsr-mp-row[data-page="2"] .bsr-mp-btn').click(); });
  const gotB = await waitFor(async () => { const s = await A.getStore(); return !!(s['bsr_jobs_v1'] && s['bsr_jobs_v1'].indexOf(MARKS[2]) >= 0); }, 20000);
  ok('B1 点 P2 后取到并保存 P2 字幕', gotB, 'playCids=' + A.playCids.join(',') + ' asr=' + JSON.stringify(A.asrTexts));
  ok('B2 请求的是 P2 的 cid（不是 P1/P3）', A.playCids.indexOf(CIDS[2]) >= 0 && A.playCids.indexOf(CIDS[1]) < 0 && A.playCids.indexOf(CIDS[3]) < 0, 'playCids=' + A.playCids.join(','));
  const storeB = await A.getStore();
  const histB = JSON.parse(storeB['bsr_jobs_v1'] || '[]');
  const p2 = histB.find(h => Number(h.page) === 2);
  ok('B3 历史保存的是 P2 自己的正文', !!p2 && JSON.stringify(p2.body).indexOf(MARKS[2]) >= 0 && JSON.stringify(p2.body).indexOf(MARKS[1]) < 0 && JSON.stringify(p2.body).indexOf(MARKS[3]) < 0, p2 ? p2.body.map(x => x.content).join('|') : 'no p2');
  ok('B4 历史条目标题是 P2 的真实标题且链接带 ?p=2', !!p2 && (p2.pageTitle || '').indexOf(PART_HINTS[2]) >= 0 && /\?p=2/.test(p2.url || ''), p2 ? p2.pageTitle + ' ' + p2.url : '');
  const rowCls = await A.page.evaluate(() => Array.from(document.querySelectorAll('#bsrMultiP .bsr-mp-row')).map(r => r.getAttribute('data-page') + ':' + r.className));
  ok('B5 只有 P2 行变已解析，P1/P3 不被污染', rowCls.some(x => x.startsWith('2:') && x.indexOf('done') >= 0) && rowCls.filter(x => x.indexOf('done') >= 0).length === 1, rowCls.join(' ; '));

  // ---------- C. 勾选 P1+P2+P3 融合：缺的顺次解析，融合按 P 顺序且内容各不相同 ----------
  await A.page.evaluate(() => { document.querySelector('.bsr-mp-check[data-page="1"]').click(); });
  await sleep(30);
  await A.page.evaluate(() => { document.querySelector('.bsr-mp-check[data-page="2"]').click(); });
  await sleep(30);
  await A.page.evaluate(() => { document.querySelector('.bsr-mp-check[data-page="3"]').click(); });
  await sleep(30);
  await A.page.evaluate(() => { document.querySelector('#bsrMpMerge').click(); });
  const gotC = await waitFor(async () => { const s = await A.getStore(); return !!(s['bsr_jobs_v1'] && s['bsr_jobs_v1'].indexOf('"source":"融合"') >= 0); }, 40000);
  ok('C1 融合条目已生成', gotC, 'playCids=' + A.playCids.join(',') + ' asr=' + JSON.stringify(A.asrTexts));
  const histC = JSON.parse((await A.getStore())['bsr_jobs_v1'] || '[]');
  const merged = histC.find(h => h.source === '融合');
  const mtxt = merged ? merged.body.map(s => s.content).join('\n') : '';
  ok('C2 融合按 P1→P2→P3 顺次排列', merged && /===== P1 .*Part1_上部/.test(mtxt) && mtxt.indexOf(MARKS[1]) >= 0 && mtxt.indexOf(MARKS[1]) < mtxt.indexOf(MARKS[2]) && mtxt.indexOf(MARKS[2]) < mtxt.indexOf(MARKS[3]), mtxt.slice(0, 300));
  ok('C3 每个 P 的保存结果正文各不相同、互不串台', histC.filter(h => [1, 2, 3].includes(Number(h.page))).every(h => {
    const t = JSON.stringify(h.body || []);
    return t.indexOf(MARKS[h.page]) >= 0 && [1, 2, 3].filter(x => x !== Number(h.page)).every(x => t.indexOf(MARKS[x]) < 0);
  }), histC.map(h => h.page + ':' + (h.body || []).map(x => x.content).join('|').slice(0, 40)).join(' ;; '));
  ok('C4 三个 P 的音频地址请求各自对应真实 cid', A.playCids.includes(CIDS[1]) && A.playCids.includes(CIDS[2]) && A.playCids.includes(CIDS[3]), A.playCids.join(','));
  const outTxt = await A.page.evaluate(() => (document.querySelector('#bsrOut') && document.querySelector('#bsrOut').textContent) || '');
  ok('C5 融合稿显示在面板正文区且三 P 内容都在', outTxt.indexOf(MARKS[1]) >= 0 && outTxt.indexOf(MARKS[2]) >= 0 && outTxt.indexOf(MARKS[3]) >= 0, outTxt.slice(0, 200));
  await A.ctx.close();

  // ---------- D. 没有 Key 时点 P2：必须诚实报错，不能假装解析成功 ----------
  const D = await openPage(browser, {});
  await D.page.evaluate(() => { document.querySelector('.bsr-mp-row[data-page="2"] .bsr-mp-btn').click(); });
  await sleep(2500);
  const snapD = await D.page.evaluate(() => ({
    status: (document.querySelector('#bsrStatus') || {}).textContent || '',
    rows: Array.from(document.querySelectorAll('#bsrMultiP .bsr-mp-row')).map(r => r.getAttribute('data-page') + ':' + r.className),
    history: window.__gmStore['bsr_jobs_v1'] || ''
  }));
  ok('D1 无 Key 点 P2 显示真实原因（没有现成字幕 / 需要 AI Key）', /没有现成字幕|AI Key/.test(snapD.status), snapD.status);
  ok('D2 无 Key 时没有把 P2 标成已解析 / 没有写历史', snapD.rows.every(x => x.indexOf('done') < 0) && !snapD.history, snapD.rows.join(' ; ') + ' history=' + snapD.history.slice(0, 80));
  await D.ctx.close();

  // ---------- E. 旧版本地的自动开关（autoFetch/asrEnable/autoFetchOnPageSwitch=true）不能自动解析 ----------
  const LEGACY = Object.assign({}, BASE_KEY, { bsr_auto_fetch: true, bsr_asr_enable: true, bsr_asr_fallback: true, bsr_auto_fetch_page: true });
  const E = await openPage(browser, LEGACY);
  await sleep(1500);
  const storeE = await E.getStore();
  ok('E1 旧存储里的自动开关被迁移关闭', storeE['bsr_auto_fetch'] !== true && storeE['bsr_asr_enable'] !== true && storeE['bsr_auto_fetch_page'] !== true, JSON.stringify({ af: storeE['bsr_auto_fetch'], en: storeE['bsr_asr_enable'], pg: storeE['bsr_auto_fetch_page'] }));
  ok('E2 即便旧设置是 true，打开视频也不会自动解析（无 playurl/ASR/历史）', E.playCids.length === 0 && E.asrTexts.length === 0 && !storeE['bsr_jobs_v1'], 'playCids=' + E.playCids.join(',') + ' asr=' + E.asrTexts.length + ' hist=' + (storeE['bsr_jobs_v1'] || '').slice(0, 60));
  await E.ctx.close();

  await browser.close();
  console.log('----------------------------------------');
  console.log('PASS ' + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
