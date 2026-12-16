'use strict';
/**
 * 分P列表 + 融合 的真实脚本 jsdom 冒烟（v9.27）。
 * 用法：node scripts/verify/multip-smoke.js
 * 依赖本机全局 jsdom（C:/Users/Administrator/node_modules/jsdom，或 NODE_PATH）
 */
const fs = require('fs');
const path = require('path');
let JSDOM;
try { JSDOM = require('jsdom').JSDOM; }
catch (e) { JSDOM = require('C:/Users/Administrator/node_modules/jsdom').JSDOM; }
const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'bili-subtitle.user.js'), 'utf8');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const PAGES = [
  { page: 1, cid: 111, part: 'P1 上部', duration: 10, aid: 1 },
  { page: 2, cid: 222, part: 'P2 中部', duration: 20, aid: 1 },
  { page: 3, cid: 333, part: 'P3 下部', duration: 30, aid: 1 }
];
const SUB_JSON = {
  'https://i0.hdslb.com/bfs/subtitle/p2.json': { body: [{ from: 0, to: 2, content: '这是P2的句子' }] },
  'https://i0.hdslb.com/bfs/subtitle/p3.json': { body: [{ from: 0, to: 2, content: '这是P3的句子' }] }
};
function respond(url) {
  if (url.indexOf('/x/web-interface/nav') >= 0) return { code: -101, data: { wbi_img: { img_url: 'https://x.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png', sub_url: 'https://x.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png' } } };
  if (url.indexOf('/x/player/pagelist') >= 0) return { code: 0, data: PAGES };
  if (url.indexOf('/x/web-interface/view') >= 0) return { code: 0, data: { title: '测试多P视频', owner: { name: 'UP' }, desc: '', duration: 60, aid: 1 } };
  if (url.indexOf('/x/player/wbi/v2') >= 0) {
    const m = url.match(/[?&]cid=(\d+)/);
    const cid = m ? Number(m[1]) : 0;
    const subs = cid === 222 ? [{ lan: 'zh-CN', lan_doc: '中文', subtitle_url: 'https://i0.hdslb.com/bfs/subtitle/p2.json' }]
      : (cid === 333 ? [{ lan: 'zh-CN', lan_doc: '中文', subtitle_url: 'https://i0.hdslb.com/bfs/subtitle/p3.json' }] : []);
    return { code: 0, data: { subtitle: { subtitles: subs } } };
  }
  for (const u in SUB_JSON) if (url === u) return SUB_JSON[u];
  return { code: 0, data: {} };
}

(async function main() {
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div><video></video></body></html>', {
    url: 'https://www.bilibili.com/video/BVTEST12345/?p=1',
    runScripts: 'dangerously',
    pretendToBeVisual: true
  });
  const win = dom.window;
  const store = {};
  win.GM_getValue = (k, d) => (store[k] === undefined ? d : store[k]);
  win.GM_setValue = (k, v) => { store[k] = v; };
  win.GM_notification = () => {};
  win.GM_download = () => {};
  win.GM_registerMenuCommand = () => {};
  win.GM_info = { script: { version: '9.27.0' } };
  win.GM_xmlhttpRequest = (o) => {
    const body = respond(String(o.url || ''));
    const txt = JSON.stringify(body);
    setTimeout(() => {
      try { if (o.onload) o.onload({ status: 200, responseText: txt, response: txt }); }
      catch (e) { console.error('GM stub err', e); }
    }, 0);
  };
  win.console = console;
  win.eval(SRC);
  await sleep(200);
  const doc = win.document;
  const mp = doc.querySelector('#bsrMultiP');
  if (!mp) throw new Error('找不到 #bsrMultiP');
  console.log('[smoke] list display=' + mp.style.display + ' rows=' + mp.querySelectorAll('.bsr-mp-row').length);
  if (mp.style.display !== 'block' || mp.querySelectorAll('.bsr-mp-row').length !== 3) throw new Error('分P列表没有渲染出 3 个 P');

  // 勾选 P2、P3（每次勾选会重建列表，需要重新取元素）
  doc.querySelector('.bsr-mp-check[data-page="2"]').click();
  await sleep(20);
  doc.querySelector('.bsr-mp-check[data-page="3"]').click();
  await sleep(20);
  const cnt = doc.querySelector('.bsr-mp-count');
  console.log('[smoke] selected=' + (cnt && cnt.textContent));
  if (cnt.textContent.indexOf('2') < 0) throw new Error('勾选计数不是 2');
  const mergeBtn = doc.querySelector('#bsrMpMerge');
  if (!mergeBtn || mergeBtn.disabled) throw new Error('融合按钮不可用');
  mergeBtn.click();
  await sleep(600);

  const hist = JSON.parse(store['bsr_jobs_v1'] || '[]');
  const pagesSaved = hist.filter(h => h.bvid === 'BVTEST12345' && [2, 3].indexOf(Number(h.page)) >= 0).map(h => Number(h.page)).sort();
  console.log('[smoke] history pages=' + pagesSaved.join(','));
  if (pagesSaved.join(',') !== '2,3') throw new Error('P2、P3 未分别保存到历史：' + pagesSaved.join(','));
  const merged = hist.find(h => h.source === '融合');
  if (!merged) throw new Error('没有生成融合条目');
  const txt = merged.body.map(s => s.content).join('\n');
  console.log('[smoke] merged ===\n' + txt);
  if (txt.indexOf('===== P2 P2 中部 =====') < 0 || txt.indexOf('===== P3 P3 下部 =====') < 0) throw new Error('融合条目缺少分P分界');
  if (txt.indexOf('这是P2的句子') > txt.indexOf('这是P3的句子')) throw new Error('融合顺序不对');
  // 当前视图应为融合稿，且标题不带 P1 前缀
  const titleTxt = doc.querySelector('#bsrTitle').textContent;
  console.log('[smoke] title=' + titleTxt);
  // —— SPA 切到 P2 后立刻点「获取字幕」：不需要刷新页面，也不能被迟到的路由回调清掉 ——
  doc.querySelector('#bsrHistViewBack').click();
  await sleep(20);
  win.history.pushState({}, '', '?p=2');
  doc.querySelector('#bsrGet').click();   // 不刷新，URL 刚变就点
  await sleep(900);
  const stTxt = doc.querySelector('#bsrStatus').textContent;
  const titleTxt2 = doc.querySelector('#bsrTitle').textContent;
  console.log('[smoke] after SPA click title=' + titleTxt2);
  console.log('[smoke] after SPA click status=' + stTxt);
  if (titleTxt2.indexOf('P2') < 0) throw new Error('SPA 切P后标题没跟上：' + titleTxt2);
  if (titleTxt2.indexOf('P1') >= 0) throw new Error('SPA 切P后标题还停在 P1：' + titleTxt2);
  if (stTxt.indexOf('1 句') < 0) throw new Error('SPA 切P后点获取字幕没拿到 P2 字幕：' + stTxt);
  // 列表应显示当前 P2 已解析
  const row2 = doc.querySelector('.bsr-mp-row[data-page="2"]');
  if (!row2 || !/done/.test(row2.className)) throw new Error('P2 行未标记已完成');
  console.log('[smoke] SPA switch PASS');
  console.log('[smoke] PASS');
  win.close();
  process.exit(0);
})().catch(e => { console.error('[smoke] FAIL ' + (e && e.stack || e)); process.exit(1); });
