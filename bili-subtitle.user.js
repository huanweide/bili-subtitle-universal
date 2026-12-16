// ==UserScript==
// @name         全网视频字幕提取 · AI 转写版
// @namespace    https://github.com/huanweide/bili-subtitle
// @version      9.30.0
// @description  在任意网页视频上悬浮按钮，一键提取字幕：B站官方字幕（WBI 签名）、YouTube 字幕、任意站点的 WebVTT 字幕；无字幕时自动 AI 语音转写（可切厂商：硅基流动 SenseVoice / OpenAI / DeepSeek / OpenRouter / 自定义 OpenAI 兼容端点，Key 与模型均可在设置里改）；解析结果留存：切换视频不再中断正在跑的转写，完成后自动归档最近 5 个视频，可逐条查看与复制；搜索页贴 BV 号/链接可「远程直取」字幕（不跳页），多 P 合集会列出每个分 P，点哪个取哪个。
// @author       ReTri
// @icon         https://www.bilibili.com/favicon.ico
// @match        *://*/*
// @grant        GM_xmlhttpRequest
// @grant        GM_download
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_notification
// @connect      api.bilibili.com
// @connect      hdslb.com
// @connect      aisubtitle.hdslb.com
// @connect      bilivideo.com
// @connect      bilivideo.cn
// @connect      akamaized.net
// @connect      api.siliconflow.cn api.openai.com api.deepseek.com openrouter.ai
// @connect      www.youtube.com
// @connect      youtube.com
// @connect      video.google.com
// @connect      googlevideo.com
// @connect      *
// @run-at       document-idle
// @updateURL    https://cdn.jsdelivr.net/gh/huanweide/bili-subtitle-universal@main/bili-subtitle.user.js
// @downloadURL  https://cdn.jsdelivr.net/gh/huanweide/bili-subtitle-universal@main/bili-subtitle.user.js
// @supportURL   https://github.com/huanweide/bili-subtitle-universal/issues
// @homepageURL  https://github.com/huanweide/bili-subtitle-universal
// @license      MIT
// ==/UserScript==

// 版本历史（详见 CHANGELOG.md）：
// 9.12.0 往返一致性：新增「导出 → 再解析」往返测试（SRT/VTT 写出来再读回来必须逐条相同），
//        补上此前两套测试各自为政的盲区——v9.0 前「VTT 结束时间恒 0」正是在两套绿测下漏网的。
// 9.11.0 时间轴校正：整体偏移（转写时间轴对不上可整体挪，不产生负时间戳、不把终点压成 0）、
//        只导出当前播放位置之后；修换视频时检索词与校正未清除（上一条的筛选会套到新视频上）。
// 9.10.0 竞品对标：点击字幕行跳到视频对应时间（同类脚本的标配，本项目以前只能看不能跳）、
//        Markdown 导出、AI 总结提示词一键复制（四套现成模板，复制「提示词 + 稿子」直接粘给 AI）。
// 9.9.0 功能性：字幕内检索（多词与语义，命中行即导出范围，零命中回退全文不导空文件）、
//       VTT 导出、快捷键（Alt+S / Esc / Ctrl+Enter，输入框内不抢键，可关）；
//       修 VTT 时间戳浮点进位（59.9996 秒曾写出 00:00:60.000，播放器拒收）。
// 9.8.0 通用性：站点与页面形态识别集中成 SiteMatch 规则表。新增认领「网页里 iframe 嵌入的
//       B 站播放器」「稍后再看 / 收藏夹 / 合集」「B 站课堂」，并从 URL 查询串抽 bvid/cid/aid
//       （这些形态的视频号只在参数里）。通用站不再只认第一个 <video>，改为遍历全部、
//       优先取带字幕轨道的那个，都没有则取时长最长的。
// 9.7.0 面板主题与可见性：新增深色模式（跟随系统 / 深浅手动切），右下角 FAB 从纯图标圆点
//       改成带「字幕」二字的胶囊（纯图标等于没人看得见），补齐 hover/active/焦点描边/细滚动条/
//       入场动画与窄屏响应式。
// 9.6.0 锚点不再误伤 + 导出只复制：URL 只变 ?t= 锚点/追踪参数时字幕不再被清空（此前点个
//       章节跳转就得重新取一遍）；AI 文本 / 锚点稿不再「复制 + 下载」双触发，默认只复制；
//       换分 P 可自动重新获取字幕。
// 9.5.0 权重预设一键切换：滑块面板顶部加「保守（省 ASR）/ 均衡 / 激进（追干货）」三档
//       胶囊按钮，一点即切、即时重排不需重新搜索；当前权重恰好等于某档就高亮该档，
//       拖动过滑块脱离预设则如实标「自定义」（不谎称仍在均衡档）。
// 9.4.0 分段转写断点续传：每批（约 2 分钟音频）完成即把「已完成批数 + 已转文字」
//       落进本地存储，刷新页面/误关标签/网络中断后重转自动跳过已完成部分；断点
//       24h 有效、按 BV 号 + P 号 + 音频地址识别；「↺ 重新开始」可放弃旧进度。
// 9.3.0 权重滑块化：评分权重面板加 11 个滑块（拖动即时生效、松手落盘、与 JSON
//       双向同步），标签表 WEIGHT_LABELS 与范围 WEIGHT_RANGE 收敛到模块单一事实源。
// 9.2.0 接线版：v9.1 三个模块全量接进面板 UI（双 Tab / 评分卡 / 权重面板 / 热词注入 /
//       字幕增强 / 双形态导出 / LLM 纠错），新增 53 项接线验证测试。
// 9.1.0 搜索筛选 Tab（B站 wbi 搜索 + YouTube Data API）、可解释候选评分引擎（A/B/C 三档，
//       权重设置面板可调）、转写质量三层提升（热词注入免费 / LLM 纠错付费默认关 /
//       标点+断句+相邻去重默认开）、双形态导出、ASR 退避重试与失败进度上报。
// 9.0.0 分段解码：按分片目录逐片下载+逐片解码，内存恒定，完全不播放。
// 8.2.1 独立审查后的 12 处修复（含 2 处高危）。

(function () {
  'use strict';

  // <build:modules>
  // 由 build.js 生成；请编辑 modules/*.js，不要直接修改本区。
  function createCandidateScorerModule() {
    // 三套权重预设 = 三种「选片策略」，一键切换（v9.5）。
    // 设计依据不是好看，是这 11 个权重的真实含义：它们在权衡两端——
    // 一端是「省 ASR 成本」（nativeSubtitle / noNativeSubtitle），
    // 另一端是「知识干货密度」（knowledgeCategory / knowledgeKeyword /
    // favoriteLikeRatio / coinLikeRatio）。预设就沿这条轴设计：
    //   costFirst（保守）：宁缺毋滥，无字幕基本否决，绝不为省事之外的理由烧 ASR；
    //   balanced（均衡）  ：成本与干货大致对冲，是默认档；
    //   qualityFirst（激进）：内容为王，没字幕但极干货的照样跑 ASR。
    // 新增预设时键集合必须与 DEFAULT_WEIGHTS 一致，test-scorer 有断言钉死。
    var WEIGHT_PRESETS = {
      costFirst: {
        nativeSubtitle: 70,
        noNativeSubtitle: -70,
        subtitleUnknown: -30,
        durationIdeal: 12,
        durationTooShort: -18,
        durationTooLong: -25,
        knowledgeCategory: 10,
        knowledgeKeyword: 12,
        favoriteLikeRatio: 6,
        coinLikeRatio: 4,
        excludeKeyword: -36
      },
      balanced: {
        nativeSubtitle: 42,
        noNativeSubtitle: -38,
        subtitleUnknown: -8,
        durationIdeal: 14,
        durationTooShort: -18,
        durationTooLong: -20,
        knowledgeCategory: 16,
        knowledgeKeyword: 18,
        favoriteLikeRatio: 14,
        coinLikeRatio: 10,
        excludeKeyword: -36
      },
      qualityFirst: {
        nativeSubtitle: 14,
        noNativeSubtitle: -6,
        subtitleUnknown: -4,
        durationIdeal: 22,
        durationTooShort: -22,
        durationTooLong: -16,
        knowledgeCategory: 26,
        knowledgeKeyword: 30,
        favoriteLikeRatio: 24,
        coinLikeRatio: 18,
        excludeKeyword: -46
      }
    };
  
    var DEFAULT_PRESET = 'balanced';
  
    // 均衡档就是默认权重——单一事实源，两处各写一份迟早会漂。
    var DEFAULT_WEIGHTS = WEIGHT_PRESETS[DEFAULT_PRESET];
  
    var WEIGHT_PRESET_LABELS = {
      costFirst: '保守（省 ASR）',
      balanced: '均衡',
      qualityFirst: '激进（要干货）'
    };
  
    // 滑块面板的中文标签与取值范围。新增权重键时这里必须同步加一项：
    // 滑块面板按这两个表渲染，漏加标签 = 该项在面板里静默消失（非技术用户根本
    // 不知道能调它）。test-scorer 有断言钉死「标签键集合 === 默认权重键集合」。
    var WEIGHT_LABELS = {
      nativeSubtitle: '有原生字幕（免 ASR）',
      noNativeSubtitle: '无原生字幕（要 ASR）',
      subtitleUnknown: '字幕状态未知',
      durationIdeal: '时长 8–60 分钟',
      durationTooShort: '时长不足 3 分钟',
      durationTooLong: '时长超过 2 小时',
      knowledgeCategory: '知识类分区',
      knowledgeKeyword: '标题含知识词',
      favoriteLikeRatio: '收藏/点赞比',
      coinLikeRatio: '投币/点赞比',
      excludeKeyword: '标题含排除词'
    };
    // 与 normalizeWeights 的 clamp(-100, 100) 保持一致：滑块到头就是截断边界，
    // 不会出现「拖到 150 被静默截回 100」的货不对板。
    var WEIGHT_RANGE = { min: -100, max: 100 };
  
    var KNOWLEDGE_CATEGORY_RE = /(知识|科技|科普|校园|学习|教育|职场|计算机|编程|数码|财经|商业|公开课|讲座)/i;
    var KNOWLEDGE_TITLE_RE = /(教程|讲解|保姆级|从零|入门|原理|拆解|复盘|一文讲透|how\s+to|explained|deep\s+dive|crash\s+course)/i;
    var EXCLUDE_TITLE_RE = /(直播回放|reaction|挑战|翻唱|整活)/i;
  
    function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }
  
    function normalizeWeights(custom) {
      var out = {};
      Object.keys(DEFAULT_WEIGHTS).forEach(function (key) {
        // 为什么：设置面板清空某项时存进来的是 null / 空串，而 Number(null)===0 会通过
        // isFinite 检查，把「用户没配」误判成「配了 0 分」，信号被静默关掉。这里显式把
        // null / undefined / '' 当未配置，回退默认值。
        var raw = custom ? custom[key] : undefined;
        var n = (raw == null || raw === '') ? NaN : Number(raw);
        out[key] = isFinite(n) ? clamp(n, -100, 100) : DEFAULT_WEIGHTS[key];
      });
      return out;
    }
  
    function getPreset(name) {
      // 未知预设名回退默认档：预设名来自 UI 的 data 属性，万一将来加了按钮忘了
      // 同步导出，用户点到也不该炸——降级而不是崩。
      return normalizeWeights(WEIGHT_PRESETS[name] || WEIGHT_PRESETS[DEFAULT_PRESET]);
    }
  
    function matchPreset(weights) {
      // 当前权重恰好等于某套预设就返回预设名，否则 null（面板显示「自定义」）。
      // 为什么要有这个判定：用户拖一下滑块就脱离预设了，面板却还高亮着「均衡」，
      // 那是在骗人。null 才是诚实的答案。
      var w = normalizeWeights(weights);
      var names = Object.keys(WEIGHT_PRESETS);
      for (var i = 0; i < names.length; i++) {
        var p = WEIGHT_PRESETS[names[i]];
        var same = Object.keys(p).every(function (key) { return p[key] === w[key]; });
        if (same) return names[i];
      }
      return null;
    }
  
    function addReason(reasons, signal, weight, detail) {
      if (!weight) return;
      reasons.push({ signal: signal, weight: weight, detail: detail });
    }
  
    function ratioScore(value, fullAt, weight) {
      if (!(value > 0)) return 0;
      if (value >= fullAt) return weight;
      if (value >= fullAt * 0.4) return Math.round(weight * 0.5);
      return 0;
    }
  
    function scoreCandidate(item, customWeights) {
      item = item || {};
      var w = normalizeWeights(customWeights);
      var reasons = [];
      var total = 0;
      var hasSubtitle = item.hasNativeSubtitle;
  
      if (hasSubtitle === true || hasSubtitle === 'true') {
        total += w.nativeSubtitle;
        addReason(reasons, 'nativeSubtitle', w.nativeSubtitle, '检测到原生字幕，可避免昂贵 ASR');
      } else if (hasSubtitle === false || hasSubtitle === 'false') {
        total += w.noNativeSubtitle;
        addReason(reasons, 'noNativeSubtitle', w.noNativeSubtitle, '未检测到原生字幕，需要 ASR');
      } else {
        total += w.subtitleUnknown;
        addReason(reasons, 'subtitleUnknown', w.subtitleUnknown, '字幕状态未知，可能受登录态或风控影响');
      }
  
      var duration = Number(item.durationSec) || 0;
      if (duration >= 8 * 60 && duration <= 60 * 60) {
        total += w.durationIdeal;
        addReason(reasons, 'durationIdeal', w.durationIdeal, '时长位于 8–60 分钟的知识内容高密度区间');
      } else if (duration > 0 && duration < 3 * 60) {
        total += w.durationTooShort;
        addReason(reasons, 'durationTooShort', w.durationTooShort, '时长不足 3 分钟');
      } else if (duration > 2 * 60 * 60) {
        total += w.durationTooLong;
        addReason(reasons, 'durationTooLong', w.durationTooLong, '时长超过 2 小时，处理成本高');
      }
  
      var category = String(item.typename || item.categoryTitle || item.category || '');
      if (KNOWLEDGE_CATEGORY_RE.test(category)) {
        total += w.knowledgeCategory;
        addReason(reasons, 'knowledgeCategory', w.knowledgeCategory, '分区“' + category + '”属于知识/科技/学习/职场范围');
      }
  
      var title = String(item.title || '');
      var knowledgeHit = title.match(KNOWLEDGE_TITLE_RE);
      if (knowledgeHit) {
        total += w.knowledgeKeyword;
        addReason(reasons, 'knowledgeKeyword', w.knowledgeKeyword, '标题命中知识词“' + knowledgeHit[0] + '”');
      }
  
      var likes = Math.max(0, Number(item.like) || 0);
      var favorites = Math.max(0, Number(item.favorite) || 0);
      var coins = Math.max(0, Number(item.coin) || 0);
      if (likes > 0) {
        var favoriteRatio = favorites / likes;
        var favoriteWeight = ratioScore(favoriteRatio, 0.35, w.favoriteLikeRatio);
        total += favoriteWeight;
        addReason(reasons, 'favoriteLikeRatio', favoriteWeight, '收藏/点赞=' + favoriteRatio.toFixed(2) + '，收藏意愿体现干货密度');
  
        var coinRatio = coins / likes;
        var coinWeight = ratioScore(coinRatio, 0.2, w.coinLikeRatio);
        total += coinWeight;
        addReason(reasons, 'coinLikeRatio', coinWeight, '投币/点赞=' + coinRatio.toFixed(2) + '，付费式认可较强');
      }
  
      var excludeHit = title.match(EXCLUDE_TITLE_RE);
      if (excludeHit) {
        total += w.excludeKeyword;
        addReason(reasons, 'excludeKeyword', w.excludeKeyword, '标题命中排除词“' + excludeHit[0] + '”');
      }
  
      total = clamp(Math.round(total), -100, 100);
      return { total: total, reasons: reasons, tier: total >= 55 ? 'A' : (total >= 25 ? 'B' : 'C') };
    }
  
    return {
      DEFAULT_WEIGHTS: Object.assign({}, DEFAULT_WEIGHTS),
      WEIGHT_LABELS: Object.assign({}, WEIGHT_LABELS),
      WEIGHT_RANGE: { min: WEIGHT_RANGE.min, max: WEIGHT_RANGE.max },
      WEIGHT_PRESETS: JSON.parse(JSON.stringify(WEIGHT_PRESETS)),
      WEIGHT_PRESET_LABELS: Object.assign({}, WEIGHT_PRESET_LABELS),
      DEFAULT_PRESET: DEFAULT_PRESET,
      getPreset: getPreset,
      matchPreset: matchPreset,
      normalizeWeights: normalizeWeights,
      scoreCandidate: scoreCandidate
    };
  }
  var CandidateScorer = createCandidateScorerModule();
  function createSearchFilterModule() {
    function clampInt(n, min, max, fallback) {
      n = parseInt(n, 10);
      return isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    }
  
    function encodeParams(obj) {
      return Object.keys(obj).filter(function (key) {
        return obj[key] !== undefined && obj[key] !== null && obj[key] !== '';
      }).map(function (key) {
        return encodeURIComponent(key) + '=' + encodeURIComponent(obj[key]);
      }).join('&');
    }
  
    function decodeHtml(text) {
      return String(text == null ? '' : text)
        .replace(/<[^>]*>/g, '')
        .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
        .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(Number(n)); })
        .trim();
    }
  
    function parseCount(value) {
      if (typeof value === 'number') return isFinite(value) ? value : 0;
      var text = String(value == null ? '' : value).replace(/,/g, '').trim();
      var n = parseFloat(text) || 0;
      if (/亿/.test(text)) n *= 100000000;
      else if (/万/.test(text)) n *= 10000;
      return Math.round(n);
    }
  
    function parseBiliDuration(value) {
      if (typeof value === 'number') return Math.max(0, value);
      var parts = String(value || '').split(':').map(Number);
      if (!parts.length || parts.some(function (n) { return !isFinite(n); })) return 0;
      var sec = 0;
      for (var i = 0; i < parts.length; i++) sec = sec * 60 + parts[i];
      return sec;
    }
  
    function parseIsoDuration(value) {
      var m = String(value || '').match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
      if (!m) return 0;
      return Math.round((Number(m[1]) || 0) * 86400 + (Number(m[2]) || 0) * 3600 + (Number(m[3]) || 0) * 60 + (Number(m[4]) || 0));
    }
  
    function toIsoDate(value) {
      if (!value) return '';
      if (typeof value === 'number' || /^\d+$/.test(String(value))) {
        var n = Number(value);
        if (n < 100000000000) n *= 1000;
        var d = new Date(n);
        return isNaN(d.getTime()) ? '' : d.toISOString();
      }
      var parsed = new Date(value);
      return isNaN(parsed.getTime()) ? '' : parsed.toISOString();
    }
  
    function coerceSubtitleFlag(value) {
      if (value == null || value === '') return null;
      if (value === true || value === 'true') return true;
      if (value === false || value === 'false') return false;
      return !!value;
    }
  
    function normalizeBilibili(item) {
      item = item || {};
      return {
        id: item.bvid || String(item.aid || item.id || ''),
        platform: 'bilibili',
        bvid: item.bvid || '',
        aid: item.aid || item.id || '',
        cid: item.cid || null,
        videoId: '',
        title: decodeHtml(item.title),
        author: decodeHtml(item.author || (item.owner && item.owner.name) || ''),
        durationSec: parseBiliDuration(item.duration),
        pubdate: toIsoDate(item.pubdate || item.created),
        play: parseCount(item.play || (item.stat && item.stat.view)),
        danmaku: parseCount(item.video_review || item.danmaku || (item.stat && item.stat.danmaku)),
        like: parseCount(item.like || (item.stat && item.stat.like)),
        coin: parseCount(item.coin || (item.stat && item.stat.coin)),
        favorite: parseCount(item.favorites || item.favorite || (item.stat && item.stat.favorite)),
        url: item.arcurl || (item.bvid ? 'https://www.bilibili.com/video/' + item.bvid : ''),
        tid: item.typeid || item.tid || '',
        typename: decodeHtml(item.typename || item.tname || ''),
        desc: decodeHtml(item.description || item.desc || ''),
        tags: decodeHtml(item.tag || ''),
        mid: item.mid || (item.owner && item.owner.mid) || '',
        // 为什么：布尔字段可能以字符串 'false' 形式从缓存/旧配置流入，!!'false' 会得到
        // true，把「确定无字幕」误判成「有字幕」，评分引擎就不再重罚 ASR 成本。
        hasNativeSubtitle: coerceSubtitleFlag(item.hasNativeSubtitle),
        subtitleProbeError: ''
      };
    }
  
    function normalizeYouTube(searchItem, detail) {
      searchItem = searchItem || {};
      detail = detail || {};
      var snippet = detail.snippet || searchItem.snippet || {};
      var stats = detail.statistics || {};
      var id = detail.id || (searchItem.id && searchItem.id.videoId) || '';
      return {
        id: id,
        platform: 'youtube',
        bvid: '',
        aid: '',
        cid: null,
        videoId: id,
        title: decodeHtml(snippet.title || ''),
        author: decodeHtml(snippet.channelTitle || ''),
        durationSec: parseIsoDuration(detail.contentDetails && detail.contentDetails.duration),
        pubdate: toIsoDate(snippet.publishedAt),
        play: parseCount(stats.viewCount),
        danmaku: 0,
        like: parseCount(stats.likeCount),
        coin: 0,
        favorite: parseCount(stats.favoriteCount),
        url: id ? 'https://www.youtube.com/watch?v=' + id : '',
        tid: snippet.categoryId || '',
        typename: '',
        desc: decodeHtml(snippet.description || ''),
        tags: Array.isArray(snippet.tags) ? snippet.tags.join(',') : '',
        channelId: snippet.channelId || '',
        hasNativeSubtitle: !!(detail.contentDetails && detail.contentDetails.caption === 'true'),
        subtitleProbeError: ''
      };
    }
  
    function randomDelayMs(random) {
      var r = typeof random === 'function' ? random() : Math.random();
      // 为什么：测试或调用方注入的 random 可能返回 NaN / 字符串，不设防会让延迟变成
      // NaN，sleep(NaN) 立即返回，节流形同虚设，反而更容易触发 412 风控。
      if (!isFinite(r)) r = 0.5;
      return 800 + Math.floor(Math.max(0, Math.min(0.999999, r)) * 701);
    }
  
    async function searchBilibili(keyword, opts, deps) {
      opts = opts || {};
      deps = deps || {};
      if (!keyword || !String(keyword).trim()) throw new Error('请输入搜索关键词');
      if (typeof deps.gx !== 'function' || typeof deps.getWbiKeys !== 'function' || typeof deps.wbiQuery !== 'function') throw new Error('B站搜索依赖未注入');
  
      var order = ['totalrank', 'click', 'pubdate', 'dm', 'stow'].indexOf(opts.order) >= 0 ? opts.order : 'totalrank';
      var params = {
        search_type: 'video',
        keyword: String(keyword).trim(),
        order: order,
        duration: [0, 1, 2, 3, 4].indexOf(Number(opts.duration)) >= 0 ? Number(opts.duration) : 0,
        tids: opts.tids || 0,
        page: clampInt(opts.page, 1, 50, 1),
        page_size: clampInt(opts.maxResults, 1, 50, 20)
      };
  
      async function requestSearch(force) {
        await deps.getWbiKeys(!!force);
        var raw = await deps.gx('https://api.bilibili.com/x/web-interface/search/type?' + deps.wbiQuery(params), {
          timeout: 15000,
          retries: 2,
          referer: 'https://www.bilibili.com/'
        });
        return JSON.parse(raw);
      }
  
      var response = await requestSearch(false);
      if (response.code === -403) response = await requestSearch(true);
      if (response.code !== 0) throw new Error('B站搜索失败 code=' + response.code + (response.message ? '：' + response.message : ''));
  
      var source = (response.data && response.data.result) || [];
      var items = source.slice(0, params.page_size).map(normalizeBilibili);
      if (opts.inspectSubtitles === false) return items;
  
      // 判字幕必须逐条请求 player/v2；800–1500ms 的候选级节流是为了降低 412 风控概率。
      for (var i = 0; i < items.length; i++) {
        if (i > 0 && typeof deps.sleep === 'function') await deps.sleep(randomDelayMs(deps.random));
        var candidate = items[i];
        try {
          var viewRaw = await deps.gx('https://api.bilibili.com/x/web-interface/view?bvid=' + encodeURIComponent(candidate.bvid), {
            timeout: 10000,
            retries: 1,
            referer: 'https://www.bilibili.com/'
          });
          var view = JSON.parse(viewRaw);
          if (view.code === 0 && view.data) {
            var v = view.data;
            candidate.aid = v.aid || candidate.aid;
            candidate.cid = v.cid || (v.pages && v.pages[0] && v.pages[0].cid) || candidate.cid;
            candidate.author = (v.owner && v.owner.name) || candidate.author;
            candidate.durationSec = Number(v.duration) || candidate.durationSec;
            candidate.pubdate = toIsoDate(v.pubdate) || candidate.pubdate;
            candidate.play = parseCount(v.stat && v.stat.view) || candidate.play;
            candidate.danmaku = parseCount(v.stat && v.stat.danmaku) || candidate.danmaku;
            // 为什么：like/coin/favorite 原先漏写了 `|| candidate.like` 兜底——view 接口
            // 偶尔不返回 stat 或字段为 0 时，会把搜索结果里已有的有效值清零，评分时
            // 收藏比直接失真。与上下相邻字段保持一致的兜底语义。
            candidate.like = parseCount(v.stat && v.stat.like) || candidate.like;
            candidate.coin = parseCount(v.stat && v.stat.coin) || candidate.coin;
            candidate.favorite = parseCount(v.stat && v.stat.favorite) || candidate.favorite;
            candidate.tid = v.tid || candidate.tid;
            candidate.typename = v.tname || candidate.typename;
            candidate.desc = v.desc || candidate.desc;
          }
          if (!candidate.cid) throw new Error('无法取得 cid');
          var playerRaw = await deps.gx('https://api.bilibili.com/x/player/v2?bvid=' + encodeURIComponent(candidate.bvid) + '&cid=' + encodeURIComponent(candidate.cid), {
            timeout: 10000,
            retries: 0,
            referer: 'https://www.bilibili.com/'
          });
          var player = JSON.parse(playerRaw);
          if (player.code !== 0) throw new Error('player/v2 code=' + player.code);
          var subtitles = player.data && player.data.subtitle && player.data.subtitle.subtitles;
          candidate.hasNativeSubtitle = !!(subtitles && subtitles.length);
        } catch (error) {
          candidate.hasNativeSubtitle = null;
          candidate.subtitleProbeError = String(error && error.message || error);
        }
        if (typeof opts.onProbe === 'function') opts.onProbe(i + 1, items.length, candidate);
      }
      return items;
    }
  
    async function searchYouTube(keyword, opts, deps) {
      opts = opts || {};
      deps = deps || {};
      if (!keyword || !String(keyword).trim()) throw new Error('请输入搜索关键词');
      if (!opts.apiKey) throw new Error('请先在设置中填写 YouTube Data API Key');
      if (typeof deps.gx !== 'function') throw new Error('YouTube 搜索依赖未注入');
  
      var maxResults = clampInt(opts.maxResults, 1, 50, 20);
      var searchParams = {
        part: 'snippet',
        type: 'video',
        q: String(keyword).trim(),
        maxResults: maxResults,
        key: opts.apiKey,
        order: opts.order || 'relevance',
        videoCaption: opts.nativeOnly ? 'closedCaption' : (opts.videoCaption || 'any'),
        videoDuration: opts.videoDuration || undefined,
        videoDefinition: opts.videoDefinition || undefined,
        videoCategoryId: opts.videoCategoryId || undefined,
        channelId: opts.channelId || undefined,
        publishedAfter: opts.publishedAfter || undefined,
        publishedBefore: opts.publishedBefore || undefined,
        relevanceLanguage: opts.relevanceLanguage || undefined
      };
      var raw = await deps.gx('https://www.googleapis.com/youtube/v3/search?' + encodeParams(searchParams), { timeout: 20000, retries: 2 });
      var searchData = JSON.parse(raw);
      if (searchData.error) throw new Error('YouTube 搜索失败：' + (searchData.error.message || searchData.error.code));
      var searchItems = searchData.items || [];
      var ids = searchItems.map(function (item) { return item.id && item.id.videoId; }).filter(Boolean);
      if (!ids.length) return [];
  
      var detailRaw = await deps.gx('https://www.googleapis.com/youtube/v3/videos?' + encodeParams({
        part: 'snippet,contentDetails,statistics',
        id: ids.join(','),
        key: opts.apiKey
      }), { timeout: 20000, retries: 2 });
      var detailData = JSON.parse(detailRaw);
      if (detailData.error) throw new Error('YouTube 视频详情失败：' + (detailData.error.message || detailData.error.code));
      var details = {};
      (detailData.items || []).forEach(function (item) { details[item.id] = item; });
      return searchItems.map(function (item) {
        var id = item.id && item.id.videoId;
        return normalizeYouTube(item, details[id]);
      }).filter(function (item) { return !!item.videoId; });
    }
  
    function filterCandidates(items, opts) {
      opts = opts || {};
      var minDuration = Math.max(0, Number(opts.minDurationSec) || 0);
      var maxDuration = Math.max(0, Number(opts.maxDurationSec) || 0);
      var minPlay = Math.max(0, Number(opts.minPlay) || 0);
      var minScore = Number(opts.minScore);
      var after = opts.publishedAfter ? new Date(opts.publishedAfter).getTime() : 0;
      return (items || []).filter(function (item) {
        var duration = Number(item.durationSec) || 0;
        if (minDuration && duration < minDuration) return false;
        if (maxDuration && duration > maxDuration) return false;
        if ((Number(item.play) || 0) < minPlay) return false;
        if (opts.nativeOnly && item.hasNativeSubtitle !== true) return false;
        if (isFinite(minScore) && item.score && item.score.total < minScore) return false;
        if (after && (!item.pubdate || new Date(item.pubdate).getTime() < after)) return false;
        return true;
      });
    }
  
    function extractJsonObject(text, start) {
      var begin = text.indexOf('{', start);
      if (begin < 0) return null;
      var depth = 0, quote = false, escaped = false;
      for (var i = begin; i < text.length; i++) {
        var ch = text[i];
        if (quote) {
          if (escaped) escaped = false;
          else if (ch === '\\') escaped = true;
          else if (ch === '"') quote = false;
          continue;
        }
        if (ch === '"') quote = true;
        else if (ch === '{') depth++;
        else if (ch === '}' && --depth === 0) return text.slice(begin, i + 1);
      }
      return null;
    }
  
    function extractYouTubeCaptionTracks(html) {
      var text = String(html || '');
      var marker = text.indexOf('ytInitialPlayerResponse');
      while (marker >= 0) {
        var jsonText = extractJsonObject(text, marker);
        if (jsonText) {
          try {
            var data = JSON.parse(jsonText);
            var list = data.captions && data.captions.playerCaptionsTracklistRenderer && data.captions.playerCaptionsTracklistRenderer.captionTracks;
            if (list && list.length) return list;
          } catch (error) {}
        }
        marker = text.indexOf('ytInitialPlayerResponse', marker + 24);
      }
      return [];
    }
  
    async function fetchYouTubeSubtitle(candidate, deps) {
      deps = deps || {};
      if (!candidate || !candidate.videoId) throw new Error('缺少 YouTube videoId');
      if (typeof deps.gx !== 'function' || typeof deps.parseTtml !== 'function') throw new Error('YouTube 字幕依赖未注入');
      var html = await deps.gx('https://www.youtube.com/watch?v=' + encodeURIComponent(candidate.videoId), {
        timeout: 30000,
        retries: 1,
        referer: 'https://www.youtube.com/'
      });
      var tracks = extractYouTubeCaptionTracks(html);
      if (!tracks.length) throw new Error('视频页未暴露可下载字幕轨道');
      tracks.sort(function (a, b) {
        function rank(t) {
          var lan = String(t.languageCode || '').toLowerCase();
          var langRank = /^zh/.test(lan) ? 0 : (/^en/.test(lan) ? 1 : 2);
          return langRank + (t.kind === 'asr' ? 10 : 0);
        }
        return rank(a) - rank(b);
      });
      var url = tracks[0].baseUrl;
      if (!url) throw new Error('字幕轨道缺少下载地址');
      var ttml = await deps.gx(url + (url.indexOf('?') >= 0 ? '&' : '?') + 'fmt=ttml', {
        timeout: 30000,
        retries: 1,
        referer: 'https://www.youtube.com/'
      });
      var body = deps.parseTtml(ttml);
      if (!body || !body.length) throw new Error('YouTube 字幕内容为空');
      return body;
    }
  
    return {
      parseCount: parseCount,
      parseBiliDuration: parseBiliDuration,
      parseIsoDuration: parseIsoDuration,
      randomDelayMs: randomDelayMs,
      normalizeBilibili: normalizeBilibili,
      normalizeYouTube: normalizeYouTube,
      searchBilibili: searchBilibili,
      searchYouTube: searchYouTube,
      filterCandidates: filterCandidates,
      extractYouTubeCaptionTracks: extractYouTubeCaptionTracks,
      fetchYouTubeSubtitle: fetchYouTubeSubtitle
    };
  }
  var SearchFilter = createSearchFilterModule();
  function createTranscriptQualityModule() {
    function normalizeText(text) {
      return String(text == null ? '' : text).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    }
  
    function splitTerms(value) {
      if (Array.isArray(value)) return value.reduce(function (all, item) { return all.concat(splitTerms(item)); }, []);
      return String(value || '').split(/[\n,，、;；|/]+|\s{2,}/).map(normalizeText).filter(Boolean);
    }
  
    function buildHotwords(meta, customTerms) {
      meta = meta || {};
      var raw = [];
      raw.push(meta.title, meta.author || meta.up, meta.typename || meta.category);
      raw = raw.concat(splitTerms(meta.tags));
      raw = raw.concat(splitTerms(customTerms));
      // 标题和简介本身就是最相关的免费上下文；只取短片段，避免把长简介整体塞进请求。
      raw = raw.concat(splitTerms(String(meta.title || '').replace(/[：:｜|【】()[\]（）—_-]+/g, '，')));
      raw = raw.concat(splitTerms(String(meta.desc || meta.description || '').slice(0, 320).replace(/[。！？!?：:｜|【】()[\]（）—_-]+/g, '，')));
      var seen = {}, out = [];
      raw.forEach(function (term) {
        term = normalizeText(term).replace(/^[,，.。]+|[,，.。]+$/g, '');
        if (term.length < 2 || term.length > 32) return;
        var key = term.toLowerCase();
        if (!seen[key]) { seen[key] = true; out.push(term); }
      });
      return out.slice(0, 80);
    }
  
    function overlapLength(left, right) {
      var max = Math.min(left.length, right.length, 30);
      for (var n = max; n >= 2; n--) if (left.slice(-n) === right.slice(0, n)) return n;
      return 0;
    }
  
    function dedupeAdjacentCues(body) {
      var out = [];
      (body || []).forEach(function (cue) {
        var text = normalizeText(cue && cue.content);
        if (!text) return;
        var current = { from: Number(cue.from) || 0, to: Number(cue.to) || Number(cue.from) || 0, content: text };
        if (!out.length) { out.push(current); return; }
        var prev = out[out.length - 1];
        if (text === prev.content || prev.content.indexOf(text) >= 0) {
          prev.to = Math.max(prev.to, current.to);
          return;
        }
        if (text.indexOf(prev.content) === 0 && text.length > prev.content.length) {
          prev.content = text;
          prev.to = Math.max(prev.to, current.to);
          return;
        }
        var overlap = overlapLength(prev.content, text);
        if (overlap) current.content = text.slice(overlap).trim();
        if (!current.content) { prev.to = Math.max(prev.to, current.to); return; }
        out.push(current);
      });
      return out;
    }
  
    function textLength(text) { return normalizeText(text).replace(/[\s，。！？；：,.!?;:]/g, '').length; }
    function hasEndPunctuation(text) { return /[。！？!?；;…]$/.test(text); }
  
    function addLocalPunctuation(text, gap, final) {
      text = normalizeText(text);
      if (!text || /[，。！？；：,.!?;:…]$/.test(text)) return text;
      if (/(吗|么|呢|是不是|为什么|怎么|怎样|多少|哪里|哪儿|谁|何时|多久)$/i.test(text)) return text + '？';
      if (final || gap >= 1.4) return text + '。';
      if (/(啊|呀|吧|哦|啦|嘛|那么|然后|所以|但是|不过)$/i.test(text) || gap >= 0.65) return text + '，';
      return text;
    }
  
    function polishBody(body, options) {
      options = options || {};
      var cues = dedupeAdjacentCues(body);
      if (options.punctuation === false) return cues;
      var out = [], current = null;
  
      function flushCurrent() {
        if (!/[。！？!?…]$/.test(current.content)) current.content = current.content.replace(/[，,；;]+$/, '') + '。';
        out.push(current);
        current = null;
      }
  
      for (var i = 0; i < cues.length; i++) {
        var cue = cues[i];
        var next = cues[i + 1];
        var gap = next ? Math.max(0, next.from - cue.to) : 2;
        var content = addLocalPunctuation(cue.content, gap, !next);
        // 为什么：原先只在追加后检查 40 字上限，一条 5 字碎片会把 35 字的句子顶到 40 字以上
        // （实测冲出 43 字）。改成追加前预判：当前已够 15 字且追加后越界，就先就地断句，
        // 保证自然句稳定落在 15–40 字；不足 15 字的短句仍继续攒，避免碎句。
        if (current && current.content && textLength(current.content) >= 15 &&
            textLength(current.content) + textLength(content) > 40) {
          flushCurrent();
        }
        if (!current) current = { from: cue.from, to: cue.to, content: '' };
        if (current.content && !/[，。！？；：,.!?;:…]$/.test(current.content)) current.content += '，';
        current.content += content;
        current.to = Math.max(current.to, cue.to);
        var length = textLength(current.content);
        var naturalEnd = hasEndPunctuation(content);
        if ((naturalEnd && length >= 15) || length >= 40 || !next) {
          flushCurrent();
        }
      }
      return out;
    }
  
    function bodyToAiText(body) {
      return polishBody(body, { punctuation: true }).map(function (cue) { return cue.content; }).join('\n');
    }
  
    function anchorTime(sec) {
      sec = Math.max(0, Math.floor(Number(sec) || 0));
      var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
      function p(n) { return String(n).padStart(2, '0'); }
      return h ? p(h) + ':' + p(m) + ':' + p(s) : p(m) + ':' + p(s);
    }
  
    function bodyToAnchoredText(body, anchorSec) {
      anchorSec = Math.max(180, Math.min(300, Number(anchorSec) || 240));
      var polished = polishBody(body, { punctuation: true });
      var groups = [], current = null;
      polished.forEach(function (cue) {
        var bucket = Math.floor((Number(cue.from) || 0) / anchorSec);
        if (!current || current.bucket !== bucket) {
          current = { bucket: bucket, from: Number(cue.from) || bucket * anchorSec, parts: [] };
          groups.push(current);
        }
        current.parts.push(cue.content);
      });
      return groups.map(function (group) { return '[' + anchorTime(group.from) + ']\n' + group.parts.join(''); }).join('\n\n');
    }
  
    function buildCorrectionPrompt(body, meta, customTerms) {
      meta = meta || {};
      var rows = (body || []).map(function (cue, index) { return { index: index, content: normalizeText(cue.content) }; });
      return [
        '你是字幕校对器，只能修正错别字、同音字和专有名词。',
        '严禁改写句式、调整语序、概括、扩写、删减信息或合并拆分条目。',
        '必须保持 corrected 数组的 index、顺序和条目数完全不变。',
        '输出严格 JSON：{"corrected":[{"index":0,"content":"..."}],"changes":[{"from":"原词","to":"改词"}]}，无修改时 changes=[]。不要输出 Markdown。',
        '视频标题：' + normalizeText(meta.title),
        '简介：' + normalizeText(meta.desc || meta.description).slice(0, 500),
        '作者/UP主：' + normalizeText(meta.author || meta.up),
        '分区与标签：' + normalizeText([meta.typename || meta.category, meta.tags].filter(Boolean).join('，')),
        '自定义术语：' + splitTerms(customTerms).join('，'),
        '待校对字幕：' + JSON.stringify(rows)
      ].join('\n');
    }
  
    function parseCorrectionResponse(text, originalBody) {
      var source = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
      var match = source.match(/\{[\s\S]*\}/);
      if (!match) throw new Error('LLM 纠错响应不是 JSON');
      var data = JSON.parse(match[0]);
      if (!Array.isArray(data.corrected) || data.corrected.length !== (originalBody || []).length) throw new Error('LLM 纠错返回条目数改变，已拒绝应用');
      var body = data.corrected.map(function (row, index) {
        if (Number(row.index) !== index) throw new Error('LLM 纠错返回顺序改变，已拒绝应用');
        var original = originalBody[index];
        var content = normalizeText(row.content);
        if (!content) throw new Error('LLM 纠错产生空字幕，已拒绝应用');
        return { from: original.from, to: original.to, content: content };
      });
      var changes = Array.isArray(data.changes) ? data.changes.map(function (change) {
        return { from: normalizeText(change.from), to: normalizeText(change.to) };
      }).filter(function (change) { return change.from && change.to && change.from !== change.to; }) : [];
      return { body: body, changes: changes };
    }
  
    return {
      buildHotwords: buildHotwords,
      dedupeAdjacentCues: dedupeAdjacentCues,
      polishBody: polishBody,
      bodyToAiText: bodyToAiText,
      bodyToAnchoredText: bodyToAnchoredText,
      buildCorrectionPrompt: buildCorrectionPrompt,
      parseCorrectionResponse: parseCorrectionResponse
    };
  }
  var TranscriptQuality = createTranscriptQualityModule();
  /**
   * 分段转写断点续传的状态层（v9.4）。
   *
   * 背景：3 小时长视频走分段解码，一批约 2 分钟音频，全程上百批。断网、误关标签页、
   * 主动取消后重来一遍 = 重新花钱花时间。这里把「已完成到第几批 + 已转出的文字」
   * 落进 GM 存储，同一条视频（bvid + cid + 音频地址）下次自动接着跑。
   *
   * 设计约束：
   * 1. 纯函数，GM_setValue / GM_getValue 由调用方注入——Node 里能完整测试，
   *    不碰浏览器存储。
   * 2. 一切从磁盘读回来的东西都按脏数据对待：JSON 坏、字段缺、形状不对、
   *    超 24 小时、换了一条视频——一律当没有断点，绝不把脏数据带进字幕。
   * 3. 存储键只有一个（bsr_seg_resume），值里自带视频标识，不搞键空间膨胀。
   */
  function createSegResumeModule() {
    var KEY = 'bsr_seg_resume';
    var TTL_MS = 24 * 3600 * 1000;        // 断点只保留 24 小时：B 站音频地址带签名会过期，续太久的断点没有意义
    var MAX_BYTES = 3 * 1024 * 1024;      // 3MB 上限：3 小时中文转写约 250KB，这个坎永远摸不到，纯防御
  
    function normCid(cid) { return cid == null ? '' : String(cid); }
  
    // 同一条视频的判定：bvid + cid + 音频地址三者全同。音频地址里带签名参数，
    // 地址变了说明是重新取的流，旧断点的字节偏移全部作废，必须整体重来。
    function sameRun(st, bvid, cid, url) {
      return !!st && st.bvid === (bvid || '') && normCid(st.cid) === normCid(cid) && st.url === (url || '');
    }
  
    function sanitizeSegs(raw) {
      if (!Array.isArray(raw)) return [];
      var out = [];
      for (var i = 0; i < raw.length; i++) {
        var x = raw[i];
        if (!x || typeof x.content !== 'string' || !x.content) continue;
        var from = Number(x.from), to = Number(x.to);
        if (!isFinite(from) || !isFinite(to)) continue;
        out.push({ from: from, to: to, content: x.content });
      }
      return out;
    }
  
    /**
     * 读断点。返回 null = 没有可用断点（全新开始）；
     * 返回 { doneCount, segs } = 前 doneCount 批已完成，segs 是已转出的文字。
     */
    function loadResume(getValue, now, bvid, cid, url) {
      var raw = getValue(KEY, '');
      if (!raw || typeof raw !== 'string') return null;
      var st = null;
      try { st = JSON.parse(raw); } catch (e) { return null; }   // 存储被写坏：当没有
      if (!st || typeof st !== 'object') return null;
      // 时钟回拨（now < t）同样视为过期，不跟用户时钟较劲
      if (!(now - (Number(st.t) || 0) >= 0 && now - (Number(st.t) || 0) < TTL_MS)) return null;
      if (!sameRun(st, bvid, cid, url)) return null;
      var done = Number(st.doneCount);
      if (!isFinite(done) || done < 0) return null;
      return { doneCount: Math.floor(done), segs: sanitizeSegs(st.segs) };
    }
  
    /**
     * 写断点。返回 false = 超限没写（调用方应记一笔，不能让用户以为存上了）。
     */
    function saveResume(setValue, now, bvid, cid, url, doneCount, segs) {
      var st = {
        t: now,
        bvid: bvid || '',
        cid: normCid(cid),
        url: url || '',
        doneCount: Math.max(0, Math.floor(Number(doneCount) || 0)),
        segs: sanitizeSegs(segs)
      };
      var raw = JSON.stringify(st);
      if (raw.length > MAX_BYTES) return false;
      setValue(KEY, raw);
      return true;
    }
  
    function clearResume(setValue) { setValue(KEY, ''); }
  
    return {
      KEY: KEY,
      TTL_MS: TTL_MS,
      loadResume: loadResume,
      saveResume: saveResume,
      clearResume: clearResume
    };
  }
  var SegResume = createSegResumeModule();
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
  var AsrPipeline = createAsrPipelineModule();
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
  var PartIdentity = createPartIdentityModule();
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
  var PartBatch = createPartBatchModule();
  /**
   * 路由身份识别（v9.6）。
   *
   * 背景：脚本用「location.href 变了没」判断用户是不是换了一条视频。B 站的评论区时间戳、
   * 章节锚点、分享链接都会往 URL 上挂 ?t=123 / &spm_id_from=xxx / &vd_source=xxx 这类参数，
   * 于是「点了个锚点跳到第 2 分钟」被误判成「换了一条视频」——取好的字幕被整条清空，
   * 用户还得再点一次「⚡ 获取字幕」。这是纯误伤：视频根本没变。
   *
   * 正解：比较「视频身份」而不是比较整条 URL。身份 = 站点 + 视频号 + 分 P 号，
   * 锚点与追踪参数一律不参与比较。
   *
   * 设计约束：
   * 1. 纯函数，不碰 DOM、不碰 location——Node 里能完整测试。
   * 2. 解析失败绝不抛异常，退化成去锚点后的原始串（宁可多 reset 一次，不能崩）。
   * 3. 追踪参数表是「宁可多列」的：漏列一个 = 一次误伤，多列一个 = 只影响通用站点的
   *    身份粒度（通用站没有视频号，只能靠 URL 本身）。
   * 4. 分 P 号必须参与身份：B 站 ?p=2 是另一条 cid，字幕必须重取。
   */
  function createRouteIdentityModule() {
    // 锚点与追踪参数：变了不算换视频。
    // t = B 站/YouTube 的跳转秒数（章节锚点、评论区时间戳链接就是它）；
    // 其余是各站的增长/分享归因参数，每点一次链接都可能变。
    var TRACKING_PARAMS = [
      't', 'start', 'end', 'time_continue', 'timestamp', 'ts', '_',
      'spm_id_from', 'from_spmid', 'spm', 'vd_source', 'from', 'seid', 'tracelog',
      'share_source', 'share_medium', 'share_plat', 'share_session_id', 'share_tag', 'share_times',
      'unique_k', 'buvid', 'buvid3', 'buvid4', 'up_id', 'visit_id', 'session_id',
      'callback', 'plat_id', 'goto', 'report_source', 'o', 'wxf', 'wm', 'ci', 'dm', 'at',
      'abtest', 'vt', 'live_from', 'referfrom', 'trackid', 'msource', 'spmid', 'utm_source',
      'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'
    ];
    var TRACK = {};
    for (var i = 0; i < TRACKING_PARAMS.length; i++) TRACK[TRACKING_PARAMS[i]] = true;
  
    // 这些参数看着像参数，其实是「内容的一部分」，不能丢
    var KEEP_PARAMS = { p: true, page: true, v: true, list: true, index: true };
  
    function safeUrl(href) {
      try { return new URL(String(href || '')); } catch (e) { return null; }
    }
  
    function keptQuery(u) {
      var out = [];
      u.searchParams.forEach(function (v, k) {
        var lk = String(k).toLowerCase();
        if (KEEP_PARAMS[lk]) { out.push(lk + '=' + v); return; }
        if (TRACK[lk]) return;
        out.push(lk + '=' + v);
      });
      out.sort();
      return out.join('&');
    }
  
    function pageNumber(u) {
      var p = parseInt(u.searchParams.get('p'), 10);
      if (!isFinite(p) || p < 1) p = 1;
      return p;
    }
  
    // B 站：/video/BVxxx?p=N 是最常见形态；番剧走 ep/ss；合集/稍后再看走 list。
    function biliIdentity(u) {
      var host = String(u.hostname || '').replace(/^www\./i, '').replace(/^m\./i, '');
      if (!/(^|\.)bilibili\.com$/i.test(host)) return null;
      var path = u.pathname || '';
      var mv = path.match(/\/video\/(BV[0-9A-Za-z]+)/i);
      if (mv) return { id: 'bili:' + mv[1] + ':p' + pageNumber(u), family: 'bili:' + mv[1], page: pageNumber(u), site: 'bilibili' };
      var ma = path.match(/\/video\/(av[0-9]+)/i);
      if (ma) return { id: 'bili:' + ma[1] + ':p' + pageNumber(u), family: 'bili:' + ma[1], page: pageNumber(u), site: 'bilibili' };
      var me = path.match(/\/bangumi\/play\/(ep[0-9]+)/i);
      if (me) return { id: 'bili:' + me[1], family: 'bili:' + me[1], page: 1, site: 'bilibili' };
      var ms = path.match(/\/bangumi\/play\/(ss[0-9]+)/i);
      if (ms) return { id: 'bili:' + ms[1], family: 'bili:' + ms[1], page: 1, site: 'bilibili' };
      var ml = path.match(/\/(?:list|medialist)\/(?:watchlater|fav|series|[A-Za-z0-9_-]+)/i);
      if (ml) return { id: 'bili:list:' + ml[0], family: 'bili:list:' + ml[0], page: 1, site: 'bilibili' };
      return null;
    }
  
    function ytIdentity(u) {
      var host = String(u.hostname || '').replace(/^www\./i, '').replace(/^m\./i, '');
      var isYt = /(^|\.)youtube\.com$/i.test(host) || host === 'youtu.be' || /(^|\.)youtube-nocookie\.com$/i.test(host);
      if (!isYt) return null;
      if (host === 'youtu.be') {
        var s = String(u.pathname || '').replace(/^\//, '').split('/')[0];
        if (/^[A-Za-z0-9_-]{11}$/.test(s)) return { id: 'yt:' + s, family: 'yt:' + s, page: 1, site: 'youtube' };
        return null;
      }
      var v = u.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return { id: 'yt:' + v, family: 'yt:' + v, page: 1, site: 'youtube' };
      var m = String(u.pathname || '').match(/\/(?:watch|embed|shorts|live|v)\/([A-Za-z0-9_-]{11})/);
      if (m) return { id: 'yt:' + m[1], family: 'yt:' + m[1], page: 1, site: 'youtube' };
      return null;
    }
  
    // 解析不了 URL（相对路径 / 怪协议）时的退化：至少把锚点和 hash 剥掉
    function fallbackIdentity(href) {
      var s = String(href || '').split('#')[0];
      s = s.replace(/([?&])t=\d+(?=&|$)/g, '$1').replace(/[?&]$/, '');
      return { id: 'raw:' + s, family: 'raw:' + s, page: 1, site: 'generic' };
    }
  
    /**
     * 解析一条 URL 的视频身份。
     * 返回 { id, family, page, site }：
     *  - id：完整身份（含分 P），变了这个 = 必须重取字幕
     *  - family：去掉分 P 的身份，用来区分「换 P」和「换视频」
     *  - page：分 P 号（B 站有效，其余恒为 1）
     *  - site：站点归类
     */
    function parse(href) {
      var u = safeUrl(href);
      if (!u) return fallbackIdentity(href);
      var r = biliIdentity(u) || ytIdentity(u);
      if (r) return r;
      var q = keptQuery(u);
      var base = String(u.origin || '') + String(u.pathname || '') + (q ? '?' + q : '');
      return { id: 'page:' + base, family: 'page:' + base, page: 1, site: 'generic' };
    }
  
    function identity(href) { return parse(href).id; }
    function family(href) { return parse(href).family; }
  
    // 身份相同 = 同一条视频（锚点/追踪参数变化不算）
    function isSameVideo(a, b) {
      if (!a || !b) return false;
      return identity(a) === identity(b);
    }
  
    // 同一条视频换了分 P：字幕必须重取，但不用当成「换了一条视频」
    function isSameVideoFamily(a, b) {
      if (!a || !b) return false;
      var fa = parse(a), fb = parse(b);
      return !!fa.family && fa.family === fb.family && fa.id !== fb.id;
    }
  
    function pageOf(href) { return parse(href).page; }
    function siteOf(href) { return parse(href).site; }
  
    // 把 URL 洗成「去掉锚点与追踪参数」的干净形态：用于显示与日志，不用于比较
    function cleanUrl(href) {
      var u = safeUrl(href);
      if (!u) return fallbackIdentity(href).id.replace(/^raw:/, '');
      var q = keptQuery(u);
      return String(u.origin || '') + String(u.pathname || '') + (q ? '?' + q : '');
    }
  
    return {
      TRACKING_PARAMS: TRACKING_PARAMS,
      parse: parse,
      identity: identity,
      family: family,
      isSameVideo: isSameVideo,
      isSameVideoFamily: isSameVideoFamily,
      pageOf: pageOf,
      siteOf: siteOf,
      cleanUrl: cleanUrl
    };
  }
  var RouteIdentity = createRouteIdentityModule();
  /**
   * 站点与页面形态识别（v9.8）。
   *
   * 背景：适配器的 match() 是三条各自为政的正则，散在主脚本里，加一个站要改三处，
   * 改完还没测试。结果是「B 站嵌入播放器」「稍后再看 / 收藏夹 / 合集」这些真实存在的
   * 页面形态根本不认——用户在博客里看到嵌的 B 站视频，右下角一个按钮都没有，
   * 脚本等于不存在。
   *
   * 这里把「哪些 URL 我们认领」集中成一张表 + 纯函数，加站 = 加一行，且有测试兜底。
   *
   * 设计约束：
   * 1. 纯函数，不碰 location / document——Node 里能完整测试。
   * 2. 只认领「确实能拿到字幕」的形态。认领了却取不到，比不认领更伤信任
   *    （所以直播回放、番剧详情页这种没有播放器/没有字幕的形态一律不认）。
   * 3. 解析失败返回 null，绝不抛异常。
   */
  function createSiteMatchModule() {
    // id：交给哪个适配器；form：页面形态（日志与测试用）
    var RULES = [
      // —— B 站 ——
      { id: 'bilibili', form: 'video', host: /(^|\.)bilibili\.com$/i, path: /^\/video\/BV[0-9A-Za-z]+/i, note: '普通视频（含多 P）' },
      { id: 'bilibili', form: 'video-av', host: /(^|\.)bilibili\.com$/i, path: /^\/video\/av[0-9]+/i, note: '老 av 号视频' },
      { id: 'bilibili', form: 'bangumi', host: /(^|\.)bilibili\.com$/i, path: /^\/bangumi\/play\/(ep|ss)[0-9]+/i, note: '番剧 / 影视播放页' },
      { id: 'bilibili', form: 'cheese', host: /(^|\.)bilibili\.com$/i, path: /^\/cheese\/play\/(ep|ss)[0-9]+/i, note: '课堂播放页' },
      { id: 'bilibili', form: 'list', host: /(^|\.)bilibili\.com$/i, path: /^\/(list|medialist)\/(watchlater|fav|series|[A-Za-z0-9_-]+)/i, note: '稍后再看 / 收藏夹 / 合集播放页' },
      // 嵌入播放器：博客、文档、课件里 iframe 嵌的 B 站播放器。油猴会在 iframe 内执行脚本，
      // 以前这条不认，导致「网页里嵌的 B 站视频完全用不了」。
      { id: 'bilibili', form: 'embed', host: /(^|\.)player\.bilibili\.com$/i, path: /^\/player\.html/i, note: '嵌入播放器（iframe）' },
      // —— YouTube ——
      { id: 'youtube', form: 'watch', host: /(^|\.)youtube\.com$/i, path: /^\/watch$/i, note: '观看页（?v=）' },
      { id: 'youtube', form: 'embed', host: /(^|\.)youtube\.com$/i, path: /^\/embed\//i, note: '嵌入播放器' },
      { id: 'youtube', form: 'shorts', host: /(^|\.)youtube\.com$/i, path: /^\/shorts\//i, note: 'Shorts' },
      { id: 'youtube', form: 'live', host: /(^|\.)youtube\.com$/i, path: /^\/live\//i, note: '直播' },
      { id: 'youtube', form: 'watch', host: /^youtu\.be$/i, path: /^\//, note: '短链' },
      { id: 'youtube', form: 'watch', host: /(^|\.)youtube-nocookie\.com$/i, path: /^\/embed\//i, note: '隐私增强嵌入' }
    ];
  
    function safeUrl(href) {
      try { return new URL(String(href || '')); } catch (e) { return null; }
    }
    function hostOf(u) { return String(u.hostname || '').replace(/^www\./i, '').replace(/^m\./i, ''); }
  
    /**
     * 认领一条 URL。返回 { id, form, note }，不认领返回 null。
     */
    function detect(href) {
      var u = safeUrl(href);
      if (!u) return null;
      var host = hostOf(u);
      var path = u.pathname || '/';
      for (var i = 0; i < RULES.length; i++) {
        var r = RULES[i];
        if (!r.host.test(host)) continue;
        if (!r.path.test(path)) continue;
        // youtu.be 短链：路径必须带 11 位 ID，裸域名不算
        if (r.form === 'watch' && /^youtu\.be$/i.test(host) && !/^\/[A-Za-z0-9_-]{11}/.test(path)) continue;
        // youtube.com/watch 必须有 v 参数（光有 /watch 没有视频 ID 不算）
        if (r.id === 'youtube' && r.form === 'watch' && /youtube\.com$/i.test(host) && !u.searchParams.get('v')) continue;
        return { id: r.id, form: r.form, note: r.note };
      }
      return null;
    }
  
    function siteOf(href) { var d = detect(href); return d ? d.id : null; }
    function formOf(href) { var d = detect(href); return d ? d.form : null; }
    function isCovered(href) { return !!detect(href); }
  
    /**
     * 从 URL 抽视频参数。B 站的嵌入播放器 / 稍后再看 / 收藏夹这些形态，
     * 视频号只出现在查询串里（?bvid=BVxxx&cid=123），pathname 里根本没有，
     * 以前只从 pathname 找 BV，这些页面一律解析为空。
     */
    function videoParams(href) {
      var out = { bvid: '', aid: '', cid: '', page: 1 };
      var u = safeUrl(href);
      if (!u) return out;
      var p = u.searchParams;
      var path = u.pathname || '';
  
      var bvid = String(p.get('bvid') || p.get('bv') || '').trim();
      if (!/^BV[0-9A-Za-z]+$/i.test(bvid)) bvid = '';
      if (!bvid) {
        var m = path.match(/\/video\/(BV[0-9A-Za-z]+)/i);
        if (m) bvid = m[1];
      }
      out.bvid = bvid;
  
      var aid = String(p.get('aid') || '').trim();
      if (!/^\d+$/.test(aid)) aid = '';
      if (!aid) {
        var ma = path.match(/\/video\/av(\d+)/i);
        if (ma) aid = ma[1];
      }
      out.aid = aid;
  
      var cid = String(p.get('cid') || '').trim();
      out.cid = /^\d+$/.test(cid) ? cid : '';
  
      var page = parseInt(p.get('p') || p.get('page') || '1', 10);
      out.page = isFinite(page) && page >= 1 ? page : 1;
      return out;
    }
  
    // 该页面是否值得显示入口按钮（认领的站点；通用站点交给 html5 的 <video> 探测）
    function showEntryOn(href) {
      var d = detect(href);
      if (d) return true;
      var u = safeUrl(href);
      if (!u) return false;
      return false;   // 通用站点由调用方再判 document.querySelector('video')
    }
  
    return {
      RULES: RULES,
      detect: detect,
      siteOf: siteOf,
      formOf: formOf,
      isCovered: isCovered,
      videoParams: videoParams,
      showEntryOn: showEntryOn
    };
  }
  var SiteMatch = createSiteMatchModule();
  /**
   * 字幕检索与更多导出格式（v9.9）。
   *
   * 背景：3 小时视频转出来的稿子有几千行，用户想找其中一句「反向传播」时，
   * 只能把整篇复制到别处再 Ctrl+F。而他要的往往就那几句——导出时也一样，
   * 只想导出命中的部分。这里把「在字幕里找词」和「只导出命中行」做成一层纯函数。
   *
   * 设计约束：
   * 1. 纯函数，不碰 DOM / state——Node 里能完整测试。
   * 2. 搜索是「与」语义：空格分开的多个词必须全部命中，便于一次收敛到目标句。
   * 3. 空关键词 = 不过滤（返回原样），调用方不用区分「没搜」和「全命中」。
   * 4. 脏数据（null / 非数组 / 缺 content / 时间非数字）一律跳过，不抛异常。
   */
  function createSubExportModule() {
    function pad(n, w) {
      var s = String(Math.max(0, Math.floor(Number(n) || 0)));
      while (s.length < (w || 2)) s = '0' + s;
      return s;
    }
  
    // 秒 → HH:MM:SS.mmm（VTT 用点号分隔毫秒，与 SRT 的逗号不同，别混用）
    // 函数名刻意不叫 vttTime：主脚本已有同名解析函数，而单元测试是「按名字从源码里抠出
    // 函数体来跑」的——注入模块若与之同名，抠到的就是模块里的版本，7 条 VTT 用例会集体
    // 报 pad is not defined（v9.9 实测踩到）。同理，注释里也不要写出那个名字加左括号，
    // 否则提取正则会连注释一起抠走。
    function fmtVtt(t) {
      // 先整体换算成毫秒整数再分解：直接对秒取模会被浮点咬一口——
      // 59.9996 秒按「整数部分 + 小数部分×1000」算会得到 00:00:60.000（秒没进位到分），
      // 这是播放器直接拒收的脏时间轴。
      var totalMs = Math.round(Math.max(0, Number(t) || 0) * 1000);
      var ms = totalMs % 1000;
      var totalSec = Math.floor(totalMs / 1000);
      var h = Math.floor(totalSec / 3600);
      var m = Math.floor((totalSec % 3600) / 60);
      var s = totalSec % 60;
      return pad(h) + ':' + pad(m) + ':' + pad(s) + '.' + pad(ms, 3);
    }
  
    function isLine(x) {
      return !!x && typeof x.content === 'string' && x.content.trim() !== '' &&
             isFinite(Number(x.from)) && isFinite(Number(x.to));
    }
  
    function bodyToVtt(body) {
      var out = ['WEBVTT', ''];
      var arr = Array.isArray(body) ? body : [];
      var n = 0;
      for (var i = 0; i < arr.length; i++) {
        if (!isLine(arr[i])) continue;
        n++;
        out.push(String(n));
        out.push(fmtVtt(arr[i].from) + ' --> ' + fmtVtt(arr[i].to));
        out.push(arr[i].content.trim().replace(/\r/g, ''));
        out.push('');
      }
      return out.join('\n');
    }
  
    /**
     * 在字幕里找词。
     * 返回 { body, matched, total, empty }：
     *  - body：命中行（关键词为空时原样返回，调用方无需分支）
     *  - matched / total：命中数与总行数，用于显示「命中 8 / 1240 条」
     */
    function searchBody(body, keyword) {
      var arr = Array.isArray(body) ? body : [];
      var total = 0, i;
      for (i = 0; i < arr.length; i++) if (isLine(arr[i])) total++;
      var kw = String(keyword == null ? '' : keyword).trim();
      if (!kw) return { body: arr, matched: total, total: total, filtering: false };
      var needles = kw.toLowerCase().split(/\s+/).filter(function (s) { return s; });
      var out = [];
      for (i = 0; i < arr.length; i++) {
        if (!isLine(arr[i])) continue;
        var hay = arr[i].content.toLowerCase();
        var hit = true;
        for (var k = 0; k < needles.length; k++) {
          if (hay.indexOf(needles[k]) < 0) { hit = false; break; }
        }
        if (hit) out.push(arr[i]);
      }
      return { body: out, matched: out.length, total: total, filtering: true };
    }
  
    // 命中行的时间跨度：用于提示「这 8 条分布在 00:12 ~ 01:40」
    function spanOf(body) {
      var arr = Array.isArray(body) ? body : [];
      var min = Infinity, max = -Infinity, n = 0;
      for (var i = 0; i < arr.length; i++) {
        if (!isLine(arr[i])) continue;
        n++;
        if (arr[i].from < min) min = arr[i].from;
        if (arr[i].to > max) max = arr[i].to;
      }
      if (!n) return null;
      return { from: min, to: max, count: n };
    }
  
    // 给 AI 用的纯文本，模块内再提供一份：调用方不必为了拿文本而绕过过滤
    function bodyToText(body) {
      var arr = Array.isArray(body) ? body : [];
      var out = [];
      for (var i = 0; i < arr.length; i++) if (isLine(arr[i])) out.push(arr[i].content.trim());
      return out.join('\n');
    }
  
    /**
     * 把 TextTrack 的 cues 转成标准字幕数组（v9.13）。
     *
     * 背景：很多播放器（video.js / Plyr / DPlayer / 各类课件播放器）是用 JS
     * `addTextTrack()` 把字幕挂上去的，DOM 里根本没有 <track> 元素——只扫 DOM 的话
     * 这些页面一律被判「无字幕」，其实字幕就在 `video.textTracks` 里躺着。
     *
     * cue 是浏览器实时对象，text 可能带 <i>/<b> 等标签，也可能为空（空 cue 要丢掉）。
     */
    function cuesToBody(cues) {
      var arr = (cues && typeof cues.length === 'number') ? cues : [];
      var out = [];
      for (var i = 0; i < arr.length; i++) {
        var c = arr[i];
        if (!c) continue;
        var text = String(c.text == null ? '' : c.text).replace(/<[^>]+>/g, '').trim();
        if (!text) continue;   // 空 cue 丢掉，否则导出一堆空行
        var from = Number(c.startTime);
        var to = Number(c.endTime);
        if (!isFinite(from)) from = 0;
        if (!isFinite(to) || to <= from) to = from + 2;   // 没有结束时间就给 2 秒，绝不写 0
        out.push({ from: from, to: to, content: text });
      }
      out.sort(function (a, b) { return a.from - b.from; });
      return out;
    }
  
    // 秒 → m:ss / h:mm:ss（给人看的时间点，用于 Markdown 与跳转提示）
    function fmtClock(sec) {
      var totalSec = Math.floor(Math.max(0, Number(sec) || 0));
      var h = Math.floor(totalSec / 3600);
      var m = Math.floor((totalSec % 3600) / 60);
      var s = totalSec % 60;
      var mm = h ? pad(m) : String(m);
      return (h ? h + ':' : '') + mm + ':' + pad(s);
    }
  
    /**
     * Markdown 稿：比 TXT 更适合丢进笔记软件 / 仓库 / 给 AI 当上下文。
     * 行尾两个空格 = Markdown 软换行（否则相邻行会被渲染合并成一个大段落）。
     */
    function bodyToMd(body, meta) {
      var m = meta || {};
      var arr = Array.isArray(body) ? body : [];
      var out = ['# ' + (m.title || '字幕'), ''];
      var facts = [];
      if (m.up) facts.push('UP：' + m.up);
      if (m.lan) facts.push('字幕语言：' + m.lan);
      if (m.page && m.totalPages && m.totalPages > 1) facts.push('分 P：' + m.page + '/' + m.totalPages);
      facts.push('共 ' + arr.length + ' 条');
      if (facts.length) { out.push('> ' + facts.join(' · '), ''); }
      out.push('---', '');
      for (var i = 0; i < arr.length; i++) {
        if (!isLine(arr[i])) continue;
        out.push('**[' + fmtClock(arr[i].from) + ']** ' + arr[i].content.trim() + '  ');
      }
      return out.join('\n');
    }
  
    /**
     * 整体平移时间轴（v9.11）。
     *
     * 场景：AI 转写出来的时间轴整体早/晚几秒（识别服务按片计算，片头片尾会累积误差），
     * 或者字幕是给另一个版本的视频配的。用户要的是「整体挪 N 秒」，不是逐条改。
     */
    function shiftBody(body, offsetSec) {
      var arr = Array.isArray(body) ? body : [];
      var off = Number(offsetSec) || 0;
      if (!off) return arr.slice();
      var out = [];
      for (var i = 0; i < arr.length; i++) {
        if (!isLine(arr[i])) continue;
        // 起点不允许为负：负时间戳的 SRT 播放器直接拒收。
        // 起点被压到 0 时保持原时长，而不是把终点一起压到 0——否则前几条会变成
        // 「0 秒到 0 秒」的空条目，播放器不显示，等于把内容弄丢了。
        var dur = Math.max(0.1, arr[i].to - arr[i].from);
        var from = Math.max(0, arr[i].from + off);
        out.push({ from: from, to: from + dur, content: arr[i].content });
      }
      return out;
    }
  
    /**
     * 只要某个时间点之后的部分（v9.11）。
     * 场景：视频看了 40 分钟，只想导出剩下的；配合「点字幕跳转」用。
     */
    function bodyFrom(body, startSec) {
      var arr = Array.isArray(body) ? body : [];
      var start = Number(startSec) || 0;
      if (!(start > 0)) return arr.slice();
      var out = [];
      for (var i = 0; i < arr.length; i++) {
        if (!isLine(arr[i])) continue;
        if (arr[i].from >= start) out.push(arr[i]);
      }
      return out;
    }
  
    // 区间导出：只保留 [from, to) 内的行（to 为空 = 到结尾）
    function bodyRange(body, fromSec, toSec) {
      var arr = Array.isArray(body) ? body : [];
      var a = Number(fromSec) || 0;
      var b = (toSec === undefined || toSec === null || toSec === '') ? Infinity : Number(toSec);
      if (!isFinite(b)) b = Infinity;
      var out = [];
      for (var i = 0; i < arr.length; i++) {
        if (!isLine(arr[i])) continue;
        if (arr[i].from >= a && arr[i].from < b) out.push(arr[i]);
      }
      return out;
    }
  
    // v9.10 AI 总结提示词：同类脚本都有「一键生成总结提示词」，本项目以前没有——
    // 用户拿到稿子还得自己想怎么问。这里给四套现成的，点了直接复制「提示词 + 稿子」。
    var AI_PROMPTS = [
      { id: 'summary', name: '总结核心内容', text: '以下是视频字幕稿。请用 5–8 句话总结它的核心内容，保留关键结论与数字，不要复述流程。' },
      { id: 'points', name: '提取关键要点', text: '以下是视频字幕稿。请提取 8–12 条关键要点，每条一句话，按出现顺序排列，保留专有名词原文。' },
      { id: 'notes', name: '生成学习笔记', text: '以下是视频字幕稿。请整理成学习笔记：先列 3–5 个核心概念及解释，再列 3 条可立即实践的行动项。' },
      { id: 'questions', name: '生成思考问题', text: '以下是视频字幕稿。请提出 5 个能检验是否真懂的问题（含参考答案要点），难度由浅入深。' }
    ];
  
    function getPrompt(id) {
      for (var i = 0; i < AI_PROMPTS.length; i++) if (AI_PROMPTS[i].id === id) return AI_PROMPTS[i];
      return null;
    }
  
    /**
     * 拼「提示词 + 稿子」。稿子超长时截断并注明——剪贴板塞几万字既慢又可能被浏览器静默拒绝。
     */
    function buildPrompt(id, text, maxChars) {
      var p = getPrompt(id);
      if (!p) return '';
      var cap = Math.max(1000, Number(maxChars) || 15000);
      var bodyText = String(text == null ? '' : text);
      var cut = false;
      if (bodyText.length > cap) { bodyText = bodyText.slice(0, cap); cut = true; }
      return p.text + '\n\n---\n\n' + bodyText + (cut ? '\n\n（稿子过长已截断至 ' + cap + ' 字，如需完整版请导出文件）' : '');
    }
  
    return {
      fmtClock: fmtClock,
      bodyToMd: bodyToMd,
      shiftBody: shiftBody,
      cuesToBody: cuesToBody,
      bodyFrom: bodyFrom,
      bodyRange: bodyRange,
      AI_PROMPTS: AI_PROMPTS,
      getPrompt: getPrompt,
      buildPrompt: buildPrompt,
      vttTime: fmtVtt,     // 对外仍叫 vttTime（语义清晰），对内改名只为避开提取正则
      bodyToVtt: bodyToVtt,
      searchBody: searchBody,
      spanOf: spanOf,
      bodyToText: bodyToText
    };
  }
  var SubExport = createSubExportModule();
  // </build:modules>

  // ===================== 状态 =====================
  /**
   * v9.17：state 从「一个写死的全局对象」改成「一份可复制的上下文」。
   *
   * 为什么必须改：旧实现只有一份 state，SPA 切视频时 resetForNewVideo() 会 asrGen++ 并把它清空，
   * 于是正在跑的转写任务每一步都判定自己「过期」→ 直接 return，结果全丢。
   *
   * 现在每个解析任务持有自己的一份 state。执行期间 state 指向「任务那份」，
   * 界面展示走 viewState()。切视频只是让任务「脱离页面」，不会让它停。
   */
  function makeState() {
    return {
      adapter: null,     // 当前站点适配器
      site: '',          // 'bilibili' | 'youtube' | 'html5' | ''
      bvid: '', aid: '', cid: null,
      videoId: '',       // YouTube videoId
      title: '', up: '', desc: '', duration: 0,
      page: 1, pageTitle: '', totalPages: 1, pages: [],   // v9.27：分P元数据（pagelist）
      subs: [],          // [{lan, lan_doc, urls:[], ai, kind}]
      body: null,        // 当前字幕 body 数组 [{from,to,content}]
      lan: '',
      loading: false, err: '', noSub: false,
      ytBlocked: '',     // YouTube 明确拒绝播放时的官方原因（playabilityStatus.reason）
      subNeedLogin: false, // B站：该视频的字幕登录后才能看（need_login_subtitle）
      asr: null,         // {phase, done, total, cancel, progress, chunks, eta, t0}
      asrRan: false,
      audioBlob: null,   // 已下载的音频 blob（复用）
      audioBuf: null,    // 已解码的 AudioBuffer（复用）
      audioDurSec: 0,    // 音频真实时长（秒）——选路与进度都靠它，不再猜
      audioSizeMB: 0,    // 音频体积（MB）
      searchKw: '',      // v9.9 字幕内检索词（空 = 不过滤）
      shiftSec: 0,       // v9.11 时间轴整体偏移（秒，可正负；只影响导出时间戳与点击跳转）
      rangeFrom: 0,      // v9.11 只保留该时间点之后（0 = 不裁）
      // v9.17：这份 state 属于哪条任务 / 哪个页面
      jobId: 0,
      jobUrl: '',        // 任务发起时的地址（用于回到该视频）
      detached: false    // true = 用户已切走，任务在后台继续
    };
  }
  var state = makeState();   // 当前「执行上下文」：有任务时指向任务自己的 state
  var pageState = state;     // 当前页面（用户正看的视频）的 state，解析任务不会覆盖它
  var cache = {};            // key -> body 数组

  // ===================== v9.17 解析任务队列 + 结果留存 =====================
  /**
   * 旧行为：点「获取字幕」→ 直接跑；切视频 → asrGen++ → 正在跑的任务全部作废。
   * 新行为：
   *   · 任务进入队列，同一时间只跑一个（音频解码吃内存，并发反而更慢更易崩）；
   *   · 用户切走视频时任务标记 detached，继续跑，不被取消；
   *   · 跑完的结果自动归档到 jobHistory，最多留 5 条，可点开查看 / 单条复制；
   *   · 用户手动点「取消」才真正中断。
   */
  var JOBS_MAX = 5;         // 最多留几份结果
  var JOB_QUEUE_MAX = 5;    // 最多排几个等待任务
  var jobQueue = [];        // 待执行 [{id, url, bvid, title, autoCopy}]
  var jobActive = null;     // 正在执行 {id, state, url, bvid, title, startedAt}
  var jobHistory = [];      // 已完成 [{id, bvid, url, title, up, lan, body, createdAt, source, page, totalPages}]
  var JOBS_STORE = 'bsr_jobs_v1';
  // v9.21.2：历史落盘。原来只在内存里，刷新/换页就全没了，用户会以为「历史界面不见了」。
  function saveHistory() {
    try {
      if (typeof GM_setValue !== 'function') return;
      var txt = '';
      var guard = 0;
      // 单键塞太大（多 P + 长视频）会写失败或卡顿：超过约 2.5MB 就从最旧的视频组开始丢，
      // 内存与存储保持一致，避免「列表里有、刷新后没有」。
      while (guard++ < 12) {
        var slim = jobHistory.map(function (h) {
          return { id: h.id, bvid: h.bvid, url: h.url, title: h.title, pageTitle: h.pageTitle, up: h.up,
            lan: h.lan, createdAt: h.createdAt, source: h.source, page: h.page, totalPages: h.totalPages,
            incomplete: !!(h.body && h.body.incomplete), body: h.body };
        });
        txt = JSON.stringify(slim);
        if (txt.length <= 2500000 || jobHistory.length <= 1) break;
        var lastBv = jobHistory[jobHistory.length - 1].bvid;
        for (var i = jobHistory.length - 1; i >= 0; i--) {
          if (jobHistory[i].bvid === lastBv) jobHistory.splice(i, 1);
        }
      }
      GM_setValue(JOBS_STORE, txt);
    } catch (e) { log('历史保存失败（可能超出存储上限）', e); }
  }
  function loadHistory() {
    try {
      if (typeof GM_getValue !== 'function') return;
      var raw = GM_getValue(JOBS_STORE, '');
      if (!raw) return;
      var arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return;
      arr.forEach(function (h) { if (h && h.body) h.body.incomplete = !!h.incomplete; });
      // 「分P信息」条目本来就没有正文，不能按 body 长度过滤掉
      jobHistory = arr.filter(function (h) { return h && (h.source === '分P信息' || (h.body && h.body.length)); });
    } catch (e) { log('历史恢复失败', e); }
  }
  var pendingTask = null;
  // v9.22：把「未跑完的任务」单独记一笔。断点只对同一条视频有效，
  // 用户关掉浏览器再打开别的视频时，需要看到「上次那条还没跑完」。
  try {
    var ptRaw = (typeof GM_getValue === 'function') ? GM_getValue('bsr_task_v1', '') : '';
    if (ptRaw) {
      var ptObj = JSON.parse(ptRaw);
      if (ptObj && ptObj.at && Date.now() - ptObj.at < 24 * 3600 * 1000) pendingTask = ptObj;
    }
  } catch (ePT) {}
  loadHistory();
  var jobSeq = 0;
  var viewingJobId = 0;     // >0 = 正在查看某条历史结果（只读视图）
  var pendingAutoBvid = ''; // v9.17：BV 直取卡片跳转后，到达该视频要自动解析

  function newJobId() { return ++jobSeq; }

  /** 当前应该渲染/操作的那份状态：查看历史 > 后台任务 > 当前页面 */
  function viewState() {
    if (viewingJobId) {
      var h = findJob(viewingJobId);
      if (h) {
        // 历史条目只有 body/标题等少数字段，补成一份「只读视图」，
        // 否则 render 读 subs/adapter 会崩。每次复用同一个对象，避免频繁 render 抖动。
        if (h._view) return h._view;
        h._view = {
          adapter: null, site: '', bvid: h.bvid || '', aid: '', cid: null, videoId: '',
          title: h.title || '', up: h.up || '', desc: '', duration: 0,
          page: h.page || 1, pageTitle: h.pageTitle || '', totalPages: h.totalPages || 1,
          subs: [], body: h.body || [], lan: h.lan || '',
          loading: false, err: '', noSub: false, ytBlocked: '', subNeedLogin: false,
          asr: null, asrRan: false,
          audioBlob: null, audioBuf: null, audioDurSec: 0, audioSizeMB: 0,
          searchKw: '', shiftSec: 0, rangeFrom: 0,
          jobId: h.id, jobUrl: h.url || '', detached: false,
          historyView: true
        };
        return h._view;
      }
    }
    // 后台任务不占据主视图：页面始终显示「当前视频」，任务进度走顶部提示条。
    // 这样用户切走后不会看到「标题还是上一个视频」的错乱感。
    return state;
  }
  function findJob(id) {
    for (var i = 0; i < jobHistory.length; i++) if (jobHistory[i].id === id) return jobHistory[i];
    return null;
  }
  // v9.27：按 bvid + P 号找该 P 已保存的字幕结果（融合条目 page=0 不计入）
  function findPartJob(bvid, page) {
    for (var i = 0; i < jobHistory.length; i++) {
      var h = jobHistory[i];
      if (h && PartIdentity.samePart(h, { bvid: bvid, page: page })
        && h.source !== '融合' && h.source !== '分P信息' && h.body && h.body.length) return h;
    }
    return null;
  }
  function trimHistory() {
    // v9.21：上限从「5 条结果」改成「5 个视频」。多 P 合集一个视频就有几十 P，
    // 按条数淘汰会把同一个合集的其它 P 一起挤掉，导致「刚取完 P2，P1 没了」。
    var seen = [], i;
    for (i = 0; i < jobHistory.length; i++) {
      var key = jobHistory[i].bvid || ('#' + jobHistory[i].id);
      if (seen.indexOf(key) < 0) seen.push(key);
    }
    if (seen.length <= JOBS_MAX) return;
    var allowed = {};
    seen.slice(0, JOBS_MAX).forEach(function (k) { allowed[k] = 1; });
    jobHistory = jobHistory.filter(function (h) { return allowed[h.bvid || ('#' + h.id)]; });
  }
  function pushHistory(entry) {
    if (!entry) return null;
    // v9.21.3：「分P信息」是只有标题+链接的轻量条目，允许没有字幕正文；
    // 其它来源仍然拒绝空结果，避免把失败任务存成历史。
    if ((!entry.body || !entry.body.length) && entry.source !== '分P信息') return null;
    // v9.30：去重槽由 PartIdentity.historySlot 统一给出（同视频同P顶替；融合单独占位）
    var slot = PartIdentity.historySlot(entry);
    for (var i = 0; i < jobHistory.length; i++) {
      var he = jobHistory[i];
      if (he.bvid && he.bvid === entry.bvid && PartIdentity.historySlot(he) === slot) { jobHistory.splice(i, 1); break; }
    }
    jobHistory.unshift(entry);
    trimHistory();
    saveHistory();   // v9.21.2：每存一条就落盘，刷新后还在
    return entry;
  }
  function queueLength() { return jobQueue.length + (jobActive ? 1 : 0); }

  // ===================== 设置（持久化） =====================
  var SETTINGS = {
    // v9.14.0 AI 厂商通用化：aiProvider 选预设，aiKey 取代原 sfKey（保留 sfKey 回读做一次性迁移），
    // aiBase 仅自定义厂商用；asrModel / translateModel 仍是自由文本，可手填任意 OpenAI 兼容模型。
    aiProvider: GM_getValue('bsr_ai_provider', 'siliconflow'),
    aiKey: GM_getValue('bsr_ai_key', GM_getValue('bsr_sf_key', '')),
    aiBase: GM_getValue('bsr_ai_base', ''),
    aiAudioEp: GM_getValue('bsr_ai_audio_ep', ''),
    // 默认 OFF：无字幕 / 取字幕软失败时只提示，不偷偷烧 AI 转写额度。
    // 需要转写请用户手动点「🎙 AI 转写」（该按钮直接走 runAsr，不受这两项影响）。
    asrEnable: GM_getValue('bsr_asr_enable', false),   // 无字幕时自动 AI 语音转写
    asrFallback: GM_getValue('bsr_asr_fallback', false), // 字幕获取失败时自动转写
    asrForce: GM_getValue('bsr_asr_force', false),
    asrLang: GM_getValue('bsr_asr_lang', 'auto'),
    asrChunkMin: GM_getValue('bsr_asr_chunk', 20),
    asrModel: GM_getValue('bsr_asr_model', 'FunAudioLLM/SenseVoiceSmall'),
    asrLongMode: GM_getValue('bsr_asr_longmode', 'auto'),
    asrPlayRate: GM_getValue('bsr_asr_playrate', 4),
    // v9.24 转写并发数：同一时刻最多几批音频在识别服务上跑。
    // 默认 3 —— 长音频（90 批）约 3 倍提速；网络差/厂商限流时调到 1 即退回串行。
    // 注意「批次切分」没变（仍是每批约 2 分钟），所以并发不改变每一批送进去的音频，
    // 识别质量与串行完全一致：省的是等待，不是精度。
    asrConcurrency: GM_getValue('bsr_asr_conc', 3),
    // v9.24 静音批次跳过识别：纯音乐/静音段直接当「这段没人说话」，省一次请求，
    // 也避免模型在静音上「听」出并不存在的台词。阈值极保守，轻声说话不受影响。
    asrSkipSilence: GM_getValue('bsr_asr_skip_silence', true),
    translateTo: GM_getValue('bsr_translate_to', 'none'),
    translateModel: GM_getValue('bsr_translate_model', 'Qwen/Qwen2.5-72B-Instruct'),
    // v9.2 转写质量三层提升：①热词注入（免费）②标点恢复+断句+相邻去重（免费）③LLM 轻量纠错（付费·默认关）
    hotwordsOn: GM_getValue('bsr_hotwords_on', true),
    polishOn: GM_getValue('bsr_polish_on', true),
    llmCorrect: GM_getValue('bsr_llm_correct', false),
    // v9.2 搜索筛选 Tab：YouTube Data API Key
    ytKey: GM_getValue('bsr_yt_key', ''),
    searchPlatform: GM_getValue('bsr_search_platform', 'bilibili'),
    customHotwords: GM_getValue('bsr_custom_hotwords', ''),
    // v9.29：换分P后自动获取字幕改为默认关（用户要求：任何视频都不能自动解析，必须手动点）
    autoFetchOnPageSwitch: GM_getValue('bsr_auto_fetch_page', false),
    autoFetch: GM_getValue('bsr_auto_fetch', false),   // 进入视频自动获取字幕并复制（默认关，避免一开页就烧额度）
    // v9.6 导出形态按钮（AI 文本 / 锚点稿）的动作：copy=只复制（默认）/ download=只下载 / both=复制+下载
    exportMode: GM_getValue('bsr_export_mode', 'copy'),
    // v9.6 面板主题：auto=跟随系统（默认）/ light=始终浅色 / dark=始终深色
    theme: GM_getValue('bsr_theme', 'auto'),
    // v9.9 快捷键：Alt+S 开合面板 / Esc 收起 / Ctrl+Enter 取字幕。可关（避免与站点快捷键打架）
    hotkeysOn: GM_getValue('bsr_hotkeys', true),
    // v9.10 点击字幕行跳到视频对应时间（同类脚本的标配交互），默认开
    clickSeekOn: GM_getValue('bsr_click_seek', true)
  };
  // v9.29：一次性迁移——旧版默认开启过「自动获取 / 自动转写」，老用户本地存的 true 会让每个视频
  // 一打开就自动解析（甚至一直烧 ASR 额度）。按「不能自动」要求，首次运行 9.29 强制全部关掉。
  try {
    if (!GM_getValue('bsr_auto_off_v929', false)) {
      GM_setValue('bsr_auto_fetch', false);
      GM_setValue('bsr_auto_fetch_page', false);
      GM_setValue('bsr_asr_enable', false);
      GM_setValue('bsr_asr_fallback', false);
      GM_setValue('bsr_auto_off_v929', true);
      SETTINGS.autoFetch = false;
      SETTINGS.autoFetchOnPageSwitch = false;
      SETTINGS.asrEnable = false;
      SETTINGS.asrFallback = false;
    }
  } catch (eMig) {}
  function saveSettings() {
    try {
      GM_setValue('bsr_ai_key', SETTINGS.aiKey);
      GM_setValue('bsr_ai_provider', SETTINGS.aiProvider);
      GM_setValue('bsr_ai_base', SETTINGS.aiBase);
      GM_setValue('bsr_ai_audio_ep', SETTINGS.aiAudioEp);
      GM_setValue('bsr_asr_enable', SETTINGS.asrEnable);
      GM_setValue('bsr_asr_fallback', SETTINGS.asrFallback);
      GM_setValue('bsr_asr_force', SETTINGS.asrForce);
      GM_setValue('bsr_asr_lang', SETTINGS.asrLang);
      GM_setValue('bsr_asr_chunk', SETTINGS.asrChunkMin);
      GM_setValue('bsr_asr_model', SETTINGS.asrModel);
      GM_setValue('bsr_asr_longmode', SETTINGS.asrLongMode);
      GM_setValue('bsr_asr_playrate', SETTINGS.asrPlayRate);
      GM_setValue('bsr_asr_conc', SETTINGS.asrConcurrency);
      GM_setValue('bsr_asr_skip_silence', SETTINGS.asrSkipSilence);
      GM_setValue('bsr_translate_to', SETTINGS.translateTo);
      GM_setValue('bsr_translate_model', SETTINGS.translateModel);
      GM_setValue('bsr_hotwords_on', SETTINGS.hotwordsOn);
      GM_setValue('bsr_polish_on', SETTINGS.polishOn);
      GM_setValue('bsr_llm_correct', SETTINGS.llmCorrect);
      GM_setValue('bsr_yt_key', SETTINGS.ytKey);
      GM_setValue('bsr_search_platform', SETTINGS.searchPlatform);
      GM_setValue('bsr_custom_hotwords', SETTINGS.customHotwords);
      GM_setValue('bsr_auto_fetch_page', SETTINGS.autoFetchOnPageSwitch);
      GM_setValue('bsr_auto_fetch', SETTINGS.autoFetch);
      GM_setValue('bsr_export_mode', SETTINGS.exportMode);
      GM_setValue('bsr_theme', SETTINGS.theme);
      GM_setValue('bsr_hotkeys', SETTINGS.hotkeysOn);
      GM_setValue('bsr_click_seek', SETTINGS.clickSeekOn);
    } catch (e) { log('设置保存失败', e); }
  }

  var LANG_NAMES = { zh: '中文', en: '英文', ja: '日文', ko: '韩文', yue: '粤语', fr: '法文', de: '德文', es: '西班牙文', pt: '葡萄牙文', ru: '俄文', ar: '阿拉伯文' };

  // ===================== 工具 =====================
  function log() { console.log.apply(console, ['%c[全网字幕]', 'color:#FB7299;font-weight:bold'].concat([].slice.call(arguments))); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function decodeEntities(s) {
    var ta = document.createElement('textarea');
    ta.innerHTML = s;
    return ta.value;
  }
  // 写进 innerHTML 的远程文本必须过这一层：字幕轨道名/语言名来自站点接口，不是我们自己写死的字面量
  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // 语言排序：人工字幕 > AI 字幕；中文优先，其次英文/日文/韩文...
  var LANG_ORDER = ['zh-CN', 'zh', 'zh-Hans', 'zh-Hant', 'yue', 'en', 'ja', 'ko', 'es', 'pt', 'ar', 'th', 'vi', 'fr', 'de', 'ru', 'it', 'id', 'ms', 'hi'];
  function langScore(sub) {
    var base = (sub.lan || '').replace(/^ai-/, '').replace(/^asr-/i, '');
    var idx = LANG_ORDER.indexOf(base);
    if (idx < 0) idx = 50;
    return (sub.ai ? 1000 : 0) + idx;
  }
  function pickLanguage(subs) {
    if (!subs.length) return '';
    var best = subs[0];
    for (var i = 1; i < subs.length; i++) if (langScore(subs[i]) < langScore(best)) best = subs[i];
    return best.lan;
  }
  function sameLang(lan, target) {
    var a = (lan || '').replace(/^ai-/, '').replace(/^asr-/i, '').toLowerCase();
    var b = (target || '').toLowerCase();
    if (!a || !b) return false;
    return a.indexOf(b) === 0 || b.indexOf(a) === 0;
  }

  function srtTime(t) {
    var s = Math.floor(t);
    var ms = Math.round((t - s) * 1000);
    if (ms === 1000) { s += 1; ms = 0; }
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    function p(n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; }
    return p(h, 2) + ':' + p(m, 2) + ':' + p(sec, 2) + ',' + p(ms, 3);
  }
  function bodyToTxt(body) { return body.map(function (x) { return x.content; }).join('\n'); }
  // 秒 → m:ss / h:mm:ss 用 SubExport.fmtClock（模块里那份有测试，不在这里养第二份）
  function bodyToSrt(body) {
    var out = [];
    for (var i = 0; i < body.length; i++) {
      var x = body[i];
      out.push(String(i + 1));
      out.push(srtTime(x.from) + ' --> ' + srtTime(x.to));
      out.push(x.content);
      out.push('');
    }
    return out.join('\n') + '\n';
  }
  function safeName(s) { return (s || 'video').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60); }

  // 合并多个字幕片段：展开 -> 按 from 排序 -> 去重
  function mergeBodies(parts) {
    var all = [];
    parts.forEach(function (b) { if (b && b.body && b.body.length) all = all.concat(b.body); });
    all.sort(function (a, b) { return (a.from || 0) - (b.from || 0); });
    var seen = {}, out = [];
    all.forEach(function (x) {
      var k = (x.from || 0) + '|' + (x.content || '');
      if (!seen[k]) { seen[k] = 1; out.push(x); }
    });
    return out;
  }
  function checkIntegrity(body, duration) {
    if (!body || !body.length || !duration) return false;
    if (duration > 40 * 60) return false;
    var lastTo = body[body.length - 1].to || 0;
    return lastTo < duration * 0.6;
  }
  function getVideoInfoText() {
    var lines = ['【标题】' + (state.totalPages > 1 ? 'P' + state.page + ' ' + (state.pageTitle || '') + ' · ' : '') + (state.title || '未知')];
    if (state.up) lines.push('【UP主】' + state.up);
    if (state.desc) lines.push('【简介】' + state.desc);
    return lines.join('\n');
  }

  // ===================== 网络（GM_xmlhttpRequest 包 Promise，带重试） =====================
  function gx(url, opts) {
    opts = opts || {};
    var retries = opts.retries || 0;
    var timeout = opts.timeout || 10000;
    var referer = opts.referer || location.origin || 'https://www.bilibili.com/';
    return new Promise(function (resolve, reject) {
      function attempt(n) {
        GM_xmlhttpRequest({
          method: opts.method || 'GET',
          url: url,
          headers: Object.assign({ 'Referer': referer, 'User-Agent': navigator.userAgent }, opts.headers || {}),
          timeout: timeout,
          responseType: opts.responseType || 'text',
          data: opts.data,
          onload: function (r) {
            if (r.status >= 200 && r.status < 300) resolve(r.response);
            else if (n < retries) { setTimeout(function () { attempt(n + 1); }, 500 * (n + 1)); }
            else reject(new Error('HTTP ' + r.status));
          },
          onerror: function () {
            if (n < retries) setTimeout(function () { attempt(n + 1); }, 500 * (n + 1));
            else reject(new Error('network error'));
          },
          ontimeout: function () {
            if (n < retries) attempt(n + 1);
            else reject(new Error('请求超时'));
          },
          onprogress: opts.onprogress
        });
      }
      attempt(0);
    });
  }

  // ===================== WBI 签名（B站字幕/播放接口强制要求） =====================
  var MIXIN_TAB = [46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52];
  var hexChr = '0123456789abcdef'.split('');
  function add32(a, b) { return (a + b) & 0xFFFFFFFF; }
  function cmn(q, a, b, x, s, t) { a = add32(add32(a, q), add32(x, t)); return add32((a << s) | (a >>> (32 - s)), b); }
  function ff(a, b, c, d, x, s, t) { return cmn((b & c) | (~b & d), a, b, x, s, t); }
  function gg(a, b, c, d, x, s, t) { return cmn((b & d) | (c & ~d), a, b, x, s, t); }
  function hh(a, b, c, d, x, s, t) { return cmn(b ^ c ^ d, a, b, x, s, t); }
  function ii(a, b, c, d, x, s, t) { return cmn(c ^ (b | ~d), a, b, x, s, t); }
  function md5cycle(x, k) {
    var a = x[0], b = x[1], c = x[2], d = x[3];
    a = ff(a, b, c, d, k[0], 7, -680876936); d = ff(d, a, b, c, k[1], 12, -389564586);
    c = ff(c, d, a, b, k[2], 17, 606105819); b = ff(b, c, d, a, k[3], 22, -1044525330);
    a = ff(a, b, c, d, k[4], 7, -176418897); d = ff(d, a, b, c, k[5], 12, 1200080426);
    c = ff(c, d, a, b, k[6], 17, -1473231341); b = ff(b, c, d, a, k[7], 22, -45705983);
    a = ff(a, b, c, d, k[8], 7, 1770035416); d = ff(d, a, b, c, k[9], 12, -1958414417);
    c = ff(c, d, a, b, k[10], 17, -42063); b = ff(b, c, d, a, k[11], 22, -1990404162);
    a = ff(a, b, c, d, k[12], 7, 1804603682); d = ff(d, a, b, c, k[13], 12, -40341101);
    c = ff(c, d, a, b, k[14], 17, -1502002290); b = ff(b, c, d, a, k[15], 22, 1236535329);
    a = gg(a, b, c, d, k[1], 5, -165796510); d = gg(d, a, b, c, k[6], 9, -1069501632);
    c = gg(c, d, a, b, k[11], 14, 643717713); b = gg(b, c, d, a, k[0], 20, -373897302);
    a = gg(a, b, c, d, k[5], 5, -701558691); d = gg(d, a, b, c, k[10], 9, 38016083);
    c = gg(c, d, a, b, k[15], 14, -660478335); b = gg(b, c, d, a, k[4], 20, -405537848);
    a = gg(a, b, c, d, k[9], 5, 568446438); d = gg(d, a, b, c, k[14], 9, -1019803690);
    c = gg(c, d, a, b, k[3], 14, -187363961); b = gg(b, c, d, a, k[8], 20, 1163531501);
    a = gg(a, b, c, d, k[13], 5, -1444681467); d = gg(d, a, b, c, k[2], 9, -51403784);
    c = gg(c, d, a, b, k[7], 14, 1735328473); b = gg(b, c, d, a, k[12], 20, -1926607734);
    a = hh(a, b, c, d, k[5], 4, -378558); d = hh(d, a, b, c, k[8], 11, -2022574463);
    c = hh(c, d, a, b, k[11], 16, 1839030562); b = hh(b, c, d, a, k[14], 23, -35309556);
    a = hh(a, b, c, d, k[1], 4, -1530992060); d = hh(d, a, b, c, k[4], 11, 1272893353);
    c = hh(c, d, a, b, k[7], 16, -155497632); b = hh(b, c, d, a, k[10], 23, -1094730640);
    a = hh(a, b, c, d, k[13], 4, 681279174); d = hh(d, a, b, c, k[0], 11, -358537222);
    c = hh(c, d, a, b, k[3], 16, -722521979); b = hh(b, c, d, a, k[6], 23, 76029189);
    a = hh(a, b, c, d, k[9], 4, -640364487); d = hh(d, a, b, c, k[12], 11, -421815835);
    c = hh(c, d, a, b, k[15], 16, 530742520); b = hh(b, c, d, a, k[2], 23, -995338651);
    a = ii(a, b, c, d, k[0], 6, -198630844); d = ii(d, a, b, c, k[7], 10, 1126891415);
    c = ii(c, d, a, b, k[14], 15, -1416354905); b = ii(b, c, d, a, k[5], 21, -57434055);
    a = ii(a, b, c, d, k[12], 6, 1700485571); d = ii(d, a, b, c, k[3], 10, -1894986606);
    c = ii(c, d, a, b, k[10], 15, -1051523); b = ii(b, c, d, a, k[1], 21, -2054922799);
    a = ii(a, b, c, d, k[8], 6, 1873313359); d = ii(d, a, b, c, k[15], 10, -30611744);
    c = ii(c, d, a, b, k[6], 15, -1560198380); b = ii(b, c, d, a, k[13], 21, 1309151649);
    a = ii(a, b, c, d, k[4], 6, -145523070); d = ii(d, a, b, c, k[11], 10, -1120210379);
    c = ii(c, d, a, b, k[2], 15, 718787259); b = ii(b, c, d, a, k[9], 21, -343485551);
    x[0] = add32(a, x[0]); x[1] = add32(b, x[1]); x[2] = add32(c, x[2]); x[3] = add32(d, x[3]);
  }
  function md5blk(s) {
    var md5blks = [], i;
    for (i = 0; i < 64; i += 4) md5blks[i >> 2] = s.charCodeAt(i) + (s.charCodeAt(i + 1) << 8) + (s.charCodeAt(i + 2) << 16) + (s.charCodeAt(i + 3) << 24);
    return md5blks;
  }
  function md51(s) {
    var n = s.length, st = [1732584193, -271733879, -1732584194, 271733878], i;
    for (i = 64; i <= s.length; i += 64) md5cycle(st, md5blk(s.substring(i - 64, i)));
    s = s.substring(i - 64);
    var tail = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (i = 0; i < s.length; i++) tail[i >> 2] |= s.charCodeAt(i) << ((i % 4) << 3);
    tail[i >> 2] |= 0x80 << ((i % 4) << 3);
    if (i > 55) { md5cycle(st, tail); tail = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; }
    tail[14] = n * 8;
    md5cycle(st, tail);
    return st;
  }
  function rhex(n) { var s = '', j; for (j = 0; j < 4; j++) s += hexChr[(n >> (j * 8 + 4)) & 0x0F] + hexChr[(n >> (j * 8)) & 0x0F]; return s; }
  function hex(x) { return x.map(rhex).join(''); }
  function md5(s) { return hex(md51(s)); }
  function getMixinKey(orig) {
    var s = '';
    for (var i = 0; i < MIXIN_TAB.length; i++) s += orig[MIXIN_TAB[i]];
    return s.slice(0, 32);
  }
  function buildQs(obj) {
    return Object.keys(obj).sort().map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(obj[k]); }).join('&');
  }
  var wbiCache = { img: '', sub: '', t: 0 };
  function wbiSign(params) {
    var mixin = getMixinKey(wbiCache.img + wbiCache.sub);
    params = Object.assign({}, params);
    params.wts = Math.round(Date.now() / 1000);
    var q = Object.keys(params)
      .filter(function (k) { return params[k] !== undefined && params[k] !== ''; })
      .sort()
      .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); })
      .join('&');
    params.w_rid = md5(q + mixin);
    return params;
  }
  function wbiQuery(params) { return buildQs(wbiSign(params)); }

  var wbiLoading = null;
  function getWbiKeys(force) {
    var now = Date.now();
    if (!force && wbiCache.img && now - wbiCache.t < 12 * 3600 * 1000) return Promise.resolve(wbiCache);
    if (wbiLoading) return wbiLoading;
    wbiLoading = gx('https://api.bilibili.com/x/web-interface/nav', { timeout: 8000, retries: 2, referer: 'https://www.bilibili.com/' })
      .then(JSON.parse)
      .then(function (d) {
        // 只看密钥本身在不在，不看 code：未登录时 nav 返回 code=-101（"账号未登录"），
        // 但 wbi_img / wbi_sub 照样完整下发。以前要求 code===0，未登录就直接 throw，
        // wbi 签名等于从来没生效过（@description 里却在宣传它）。
        if (!d || !d.data || !d.data.wbi_img || !d.data.wbi_img.img_url || !d.data.wbi_img.sub_url) {
          throw new Error('获取 wbi key 失败 code=' + ((d && d.code) != null ? d.code : '无响应'));
        }
        wbiCache.img = d.data.wbi_img.img_url.split('/').pop().split('.')[0];
        wbiCache.sub = d.data.wbi_img.sub_url.split('/').pop().split('.')[0];
        wbiCache.t = Date.now();
        return wbiCache;
      })
      .finally(function () { wbiLoading = null; });
    return wbiLoading;
  }

  // ===================== 字幕解析器（通用） =====================
  // 实体解码：SRT/VTT/TTML 都可能带 &amp; &lt; &#39; 等，不解码会把转义符原样写进导出的字幕里
  function unescapeEntities(s) {
    return String(s == null ? '' : s)
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#0*39;|&apos;/g, "'")
      .replace(/&nbsp;/g, ' ')
      .replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(+d); })
      .replace(/&#x([0-9a-fA-F]+);/g, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
      .replace(/&amp;/g, '&'); // &amp; 必须最后解，否则会二次解码出伪造的标签
  }

  var SRT_TS = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})/;
  function parseSrt(text) {
    var out = [];
    // 以时间戳行为锚点切条，而不是靠空行：缺空行的 SRT 会把整段粘成一条
    var lines = String(text).replace(/\r\n?/g, '\n').split('\n');
    var idxs = [], i;
    for (i = 0; i < lines.length; i++) if (SRT_TS.test(lines[i])) idxs.push(i);
    for (var n = 0; n < idxs.length; n++) {
      var li = idxs[n];
      var m = lines[li].match(SRT_TS);
      var from = (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4]) / 1000;
      var to = (+m[5]) * 3600 + (+m[6]) * 60 + (+m[7]) + (+m[8]) / 1000;
      var end = (n + 1 < idxs.length) ? idxs[n + 1] : lines.length;
      var seg = lines.slice(li + 1, end);
      // 只弹掉紧贴下一条时间戳的「序号行」；正文本身就是数字（年份、编号）时必须保住
      while (seg.length > 1 && /^\d+$/.test(seg[seg.length - 1].trim())) seg.pop();
      var content = unescapeEntities(seg.join('\n')).trim();
      if (content) out.push({ from: from, to: to, content: content });
    }
    return out;
  }
  function vttTime(s) {
    s = (s || '').trim();
    var parts = s.split(':');
    var h = 0, m = 0, sec = 0;
    if (parts.length === 3) { h = +parts[0]; m = +parts[1]; sec = parseFloat(String(parts[2]).replace(',', '.')); }
    else if (parts.length === 2) { m = +parts[0]; sec = parseFloat(String(parts[1]).replace(',', '.')); }
    else sec = parseFloat(String(parts[0]).replace(',', '.')) || 0;
    return h * 3600 + m * 60 + sec;
  }
  function parseVtt(text) {
    var lines = String(text).replace(/\r/g, '').split('\n');
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      // NOTE / STYLE / REGION 块整块跳过：块内出现 --> 也不能当成字幕
      if (/^(NOTE|STYLE|REGION)\s/.test(line) || line === 'NOTE' || line === 'STYLE' || line === 'REGION') {
        while (i + 1 < lines.length && lines[i + 1].trim() !== '') i++;
        continue;
      }
      var arrow = line.indexOf('-->');
      if (arrow < 0) continue;
      var from = vttTime(line.slice(0, arrow));
      // 关键：箭头右侧必须先 trim 再取第一段，否则取到的是空串，结束时间恒为 0
      var tail = line.slice(arrow + 3).trim().split(/\s+/)[0] || '';
      var to = vttTime(tail);
      if (!(to > 0)) to = from + 2; // 拿不到结束时间就给个 2 秒兜底，绝不写 0
      var content = [];
      var j = i + 1;
      while (j < lines.length && lines[j].trim() !== '') {
        content.push(lines[j].trim().replace(/<[^>]+>/g, ''));
        j++;
      }
      i = j;
      var txt = unescapeEntities(content.join('\n')).trim();
      if (txt) out.push({ from: from, to: to, content: txt });
    }
    return out;
  }
  function ttmlTime(s) {
    s = String(s == null ? '' : s).trim();
    var m = s.match(/^(\d+):(\d{1,2}):(\d{1,2}(?:[.,]\d+)?)$/);
    if (m) return (+m[1]) * 3600 + (+m[2]) * 60 + parseFloat(m[3].replace(',', '.'));
    // MM:SS 形态（少了小时位）：旧版 parseFloat 会把 "1:02" 读成 1 秒，正确应是 62 秒
    var m2 = s.match(/^(\d{1,2}):(\d{1,2}(?:[.,]\d+)?)$/);
    if (m2) return (+m2[1]) * 60 + parseFloat(m2[2].replace(',', '.'));
    var f = parseFloat(s);
    return isFinite(f) ? f : 0;
  }
  function parseTtml(xmlText) {
    var out = [];
    var tagRe = /<(text|p)\b([^>]*)>([\s\S]*?)<\/(?:text|p)>/gi;
    var attrRe = /([A-Za-z:]+)\s*=\s*"([^"]*)"/g;
    var m;
    try {
      // ① 先剥掉 XML 注释：有些源在 <!-- --> 里塞了示例/广告文本节点，
      //    不剥就会被当成真字幕解析出来（凭空多出几句不属于视频的话）。
      // ② 只在 <body> 内匹配：<head> 里的 <p> 通常是样式/元信息，不是字幕。
      var src = String(xmlText).replace(/<!--[\s\S]*?-->/g, '');
      var bIdx = src.search(/<body\b/i);
      if (bIdx >= 0) {
        var rest = src.slice(bIdx);
        var bEnd = rest.search(/<\/body\s*>/i);
        src = (bEnd >= 0) ? rest.slice(0, bEnd) : rest;
      }
      while ((m = tagRe.exec(src)) !== null) {
        var attrs = {}, am;
        attrRe.lastIndex = 0;
        while ((am = attrRe.exec(m[2])) !== null) attrs[am[1].toLowerCase()] = am[2];
        var begin = attrs.begin, end = attrs.end, start = attrs.start, dur = attrs.dur;
        var from = ttmlTime(begin != null ? begin : (start != null ? start : '0'));
        var to;
        if (end != null) to = ttmlTime(end);
        else to = from + (dur != null ? parseFloat(dur) : 1);
        var content = unescapeEntities(m[3]
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<[^>]+>/g, ''))
          .split('\n').map(function (l) { return l.trim(); }).join('\n')
          .trim();
        if (content) out.push({ from: from, to: to, content: content });
      }
    } catch (e) { log('TTML 解析失败', e); }
    return out;
  }

  // ===================== 站点适配器 =====================
  // 每个适配器: { id, match(), resolve(), fetchSubs(), getAudio() }
  var adapters = {};

  // ---------- B站 ----------
  adapters.bilibili = {
    id: 'bilibili',
    // v9.8：认领规则集中到 SiteMatch（普通视频 / av 号 / 番剧 / 课堂 / 稍后再看·收藏夹·合集 /
    // 嵌入播放器）。以前只认 /video/BV 与 /bangumi/play/，嵌在别人网页里的 B 站播放器
    // 和自己的稍后再看列表都不认——右下角一个按钮都没有，功能等于不存在。
    match: function () { var d = SiteMatch.detect(location.href); return !!d && d.id === 'bilibili'; },
    resolve: async function () {
      var myGen = asrGen;   // 世代号：SPA 切视频后旧请求返回时不污染新视频 state（与 runAsr/switchLan 同一机制）
      var st = window.__INITIAL_STATE__ || {};
      try {
        if (st.videoData) {
          state.bvid = st.videoData.bvid || '';
          state.aid = st.videoData.aid || '';
          state.cid = st.videoData.cid || null;
          state.up = (st.videoData.owner && st.videoData.owner.name) || '';
          state.desc = st.videoData.desc || '';
          state.duration = Number(st.videoData.duration) || 0;
          state.title = st.videoData.title || '';
        }
        if (st.epInfo && st.epInfo.title) state.title = state.title || st.epInfo.title;
        if (st.epInfo && st.epInfo.duration && !state.duration) state.duration = Number(st.epInfo.duration) || 0;
      } catch (e) {}
      if (!state.title) { try { state.title = document.title.replace(/_哔哩哔哩.*/, '').trim(); } catch (e) {} }
      // v9.8：嵌入播放器 / 稍后再看 / 收藏夹 这些形态，视频号只出现在查询串里
      //（player.html?bvid=BVxxx&cid=123、list/watchlater?bvid=BVxxx）。
      // 以前只从 pathname 找 BV，这些页面解析出来全是空，认领了也取不到字幕。
      var up = SiteMatch.videoParams(location.href);
      if (!state.bvid && up.bvid) state.bvid = up.bvid;
      if (!state.aid && up.aid) state.aid = up.aid;
      if (!state.cid && up.cid) state.cid = up.cid;
      if (!state.bvid) { var m = location.pathname.match(/BV\w+/); if (m) state.bvid = m[0]; }
      // v9.27：分P批量解析时用 partOverride 指定目标 P（不改地址栏、不动播放器），
      // 接口一律按 cid 取该 P 的字幕/音频；否则仍以当前 URL 的 ?p= 为准。
      state.page = up.page || 1;   // 当前 URL 的分P（保留既有规则与断言）
      // v9.30：只认「同一份任务上下文」的覆盖——切P/切视频换了新 state 后，旧分P解析不得把新页面拽回去
      if (partOverride && partOverride.ctx === state && partOverride.bvid === state.bvid && partOverride.page) state.page = Number(partOverride.page) || state.page;
      var wantPage = state.page;
      if (state.bvid) {
        try {
          var pl = JSON.parse(await gx('https://api.bilibili.com/x/player/pagelist?bvid=' + state.bvid, { timeout: 8000, retries: 1, referer: 'https://www.bilibili.com/' }));
          if (myGen !== asrGen) return false;
          if (pl.code === 0 && pl.data && pl.data.length) {
            state.totalPages = pl.data.length;
            state.pages = pl.data;   // v9.27：主面板分P列表的数据源
            var pg = null;
            for (var pgi = 0; pgi < pl.data.length; pgi++) {
              if (Number(pl.data[pgi].page) === Number(state.page)) { pg = pl.data[pgi]; break; }
            }
            if (!pg) pg = pl.data[Math.min(Math.max(state.page - 1, 0), pl.data.length - 1)];
            if (pg) {
              state.page = Number(pg.page) || state.page;
              if (pg.cid) state.cid = pg.cid;
              if (!state.aid) state.aid = pg.aid || (pl.data[0] && pl.data[0].aid) || state.aid;
              state.pageTitle = pg.part || '';
              if (pg.duration) state.duration = Number(pg.duration) || state.duration;
            }
          }
        } catch (e) { if (myGen !== asrGen) return false; log('pagelist 失败', e); }
        try {
          var vd = JSON.parse(await gx('https://api.bilibili.com/x/web-interface/view?bvid=' + state.bvid, { timeout: 8000, retries: 1, referer: 'https://www.bilibili.com/' }));
          if (myGen !== asrGen) return false;
          if (vd.code === 0 && vd.data) {
            var d = vd.data;
            if (!state.aid && d.aid) state.aid = d.aid;
            if (!state.title) state.title = d.title || '';
            if (!state.up && d.owner && d.owner.name) state.up = d.owner.name;
            if (!state.desc && d.desc) state.desc = d.desc;
            if (!state.duration && d.duration) state.duration = Number(d.duration) || 0;
          }
        } catch (e) { if (myGen !== asrGen) return false; log('view API 失败', e); }
      } else if (!state.cid && st.epInfo && st.epInfo.cid) {
        state.cid = st.epInfo.cid;
        if (!state.aid && st.epInfo.aid) state.aid = st.epInfo.aid;
      }
      if (myGen !== asrGen) return false;
      return !!state.cid;
    },
    fetchSubs: async function () {
      var params = { cid: state.cid, isGaiaAvoided: true };
      if (state.bvid) params.bvid = state.bvid; else params.aid = state.aid;
      var d = null, lastErr = null;
      try {
        await getWbiKeys();
        d = JSON.parse(await gx('https://api.bilibili.com/x/player/wbi/v2?' + wbiQuery(params), { timeout: 10000, retries: 1, referer: 'https://www.bilibili.com/' }));
        if (d.code === -403) {
          await getWbiKeys(true);
          d = JSON.parse(await gx('https://api.bilibili.com/x/player/wbi/v2?' + wbiQuery(params), { timeout: 10000, retries: 1, referer: 'https://www.bilibili.com/' }));
        }
      } catch (e) { lastErr = e; log('wbi/v2 失败，回退 v2', e); }
      if (!d || d.code !== 0) {
        try {
          d = JSON.parse(await gx('https://api.bilibili.com/x/player/v2?' + buildQs(params), { timeout: 10000, retries: 1, referer: 'https://www.bilibili.com/' }));
        } catch (e) { lastErr = e; }
      }
      if (!d) throw lastErr || new Error('字幕接口无响应');
      if (d.code !== 0) {
        var msg = '字幕接口返回 code=' + d.code;
        if (d.code === -101) msg += '（AI 字幕通常需登录 B 站账号）';
        else if (d.code === -403) msg += '（接口风控，稍后重试或启用 AI 转写）';
        throw new Error(msg);
      }
      var subRoot = (d.data && d.data.subtitle) || {};
      // B站会给「登录之后才给字幕」的视频打 need_login_subtitle 这个标。
      // 以前完全没读它，于是这类视频一律表现成「本视频无字幕」，
      // 界面还顺手提示去烧 AI 转写——其实只要登录一下就有现成字幕。
      state.subNeedLogin = !!subRoot.need_login_subtitle;
      var list = subRoot.subtitles || [];
      var byLan = {};
      list.forEach(function (s) {
        var url = s.subtitle_url;
        if (!url) return;
        if (url.indexOf('http') !== 0) url = 'https:' + url;
        var lan = s.lan || 'unknown';
        if (!byLan[lan]) byLan[lan] = { lan: lan, lan_doc: s.lan_doc || lan, urls: [], ai: lan.indexOf('ai-') === 0 };
        byLan[lan].urls.push(url);
      });
      return Object.keys(byLan).map(function (k) { return byLan[k]; }).sort(function (a, b) { return langScore(a) - langScore(b); });
    },
    getAudio: async function () {
      var params = { cid: state.cid, fnval: 16, fnver: 0, fourk: 1 };
      if (state.bvid) params.bvid = state.bvid; else params.aid = state.aid;
      var d = await getWbiKeys().then(function () {
        return gx('https://api.bilibili.com/x/player/wbi/playurl?' + wbiQuery(params), { timeout: 15000, retries: 2, referer: 'https://www.bilibili.com/' }).then(JSON.parse);
      });
      if (d.code === -403) {
        d = await getWbiKeys(true).then(function () {
          return gx('https://api.bilibili.com/x/player/wbi/playurl?' + wbiQuery(params), { timeout: 15000, retries: 2, referer: 'https://www.bilibili.com/' }).then(JSON.parse);
        });
      }
      if (d.code !== 0) throw new Error('获取播放地址失败 code=' + d.code);
      var audio = null;
      if (d.data && d.data.dash && d.data.dash.audio && d.data.dash.audio.length) {
        audio = d.data.dash.audio.slice().sort(function (a, b) { return (a.bandwidth || 0) - (b.bandwidth || 0); })[0];
      } else if (d.data && d.data.durl && d.data.durl.length) {
        audio = { baseUrl: d.data.durl[0].url };
      }
      if (!audio || !audio.baseUrl) throw new Error('未找到音频流');
      return audio.baseUrl.replace(/^http:/, 'https:');
    }
  };

  // ---------- YouTube ----------
  adapters.youtube = {
    id: 'youtube',
    match: function () { var d = SiteMatch.detect(location.href); return !!d && d.id === 'youtube'; },
    resolve: async function () {
      var yt = window.ytInitialPlayerResponse || window.ytInitialData || {};
      var vd = yt.videoDetails || {};
      if (vd.videoId) state.videoId = vd.videoId;
      // SPA 切视频后 ytInitialPlayerResponse 不刷新：以地址栏 ?v= 为准覆盖
      var vm = location.pathname.match(/\/(?:watch|embed|shorts|live)\/([A-Za-z0-9_-]{11})/) || location.search.match(/[?&]v=([A-Za-z0-9_-]{11})/);
      if (vm) state.videoId = vm[1];
      // playerResponse 与地址栏不一致 = 陈旧对象 → 其字幕轨道不可信（可能属于上个视频），丢弃
      var stale = !!(vm && vd.videoId && vm[1] !== vd.videoId);
      if (stale) {
        // 标题 / UP 主 / 时长同样属于上一个视频，必须一并清掉。
        // 以前只清了字幕轨道，结果导出文件名顶着上一条视频的名字（串台）。
        state.title = ''; state.up = ''; state.duration = 0;
      } else {
        if (vd.title) state.title = vd.title;
        if (vd.author) state.up = vd.author;
        if (vd.lengthSeconds) state.duration = Number(vd.lengthSeconds) || 0;
      }
      if (!state.title) { try { state.title = document.title.replace(/\s*-\s*YouTube$/, '').trim(); } catch (e) {} }
      // YouTube 拒绝播放（登录墙 / 年龄限制 / 版权 / 私有 / 地区限制）时，
      // 官方把原因写在 playabilityStatus.reason 里。以前根本没读它，
      // 一律落到「本视频无字幕」，用户以为是自己没开字幕，其实这视频压根播不了。
      var ps = yt.playabilityStatus || {};
      var pStatus = String(ps.status || '');
      var pReason = typeof ps.reason === 'string' ? ps.reason
        : ((ps.reason && (ps.reason.simpleText || ps.reason.runs)) ? String(ps.reason.simpleText || '') : '');
      state.ytBlocked = (!pStatus || pStatus === 'OK') ? '' : ('YouTube 拒绝播放：' + (pReason || pStatus));
      var cap = yt.captions && yt.captions.playerCaptionsTracklistRenderer;
      var tracks = (cap && cap.captionTracks) || [];
      if (stale) tracks = [];   // 陈旧 playerResponse：不信任其字幕轨道
      var byLan = {};
      tracks.forEach(function (t) {
        var lan = t.languageCode || 'unknown';
        var url = t.baseUrl || '';
        if (!url) return;
        var isAuto = (t.kind === 'asr' || (t.name && /auto|自动/i.test(t.name.simpleText || '')));
        var name = (t.name && t.name.simpleText) || lan;
        if (!byLan[lan]) byLan[lan] = { lan: lan, lan_doc: name, urls: [], ai: isAuto };
        byLan[lan].urls.push(url);
      });
      state.subs = Object.keys(byLan).map(function (k) { return byLan[k]; }).sort(function (a, b) { return langScore(a) - langScore(b); });
      return !!state.videoId;
    },
    fetchSubs: async function () {
      // resolve 里已填充 state.subs，这里只回传
      return state.subs;
    },
    getSubBody: async function (lan) {
      var sub = null;
      for (var i = 0; i < state.subs.length; i++) if (state.subs[i].lan === lan) sub = state.subs[i];
      if (!sub) throw new Error('未找到该语言字幕');
      var parts = await Promise.all(sub.urls.map(function (u) {
        var full = u.indexOf('http') === 0 ? u : 'https://www.youtube.com' + u;
        return gx(full + (full.indexOf('?') >= 0 ? '&' : '?') + 'fmt=ttml', { timeout: 30000, retries: 1, referer: 'https://www.youtube.com/' });
      }));
      var merged = mergeBodies(parts.map(function (p) { return { body: parseTtml(p) }; }));
      if (!merged.length) throw new Error('字幕内容为空');
      return merged;
    },
    // 音频是带签名分片流，取不下来（v9.25 起不再试图取）——但页面播放器在播，
    // 借它录：静音倍速播一遍，抓 PCM 转写。recordEl 返回 null = 页面没有可录的播放器。
    getAudio: async function () { return null; },
    recordEl: function () {
      try {
        var v = document.querySelector('video.html5-main-video') || document.querySelector('video');
        if (!v || !v.duration || !isFinite(v.duration) || v.duration <= 0) return null;
        return v;
      } catch (e) { return null; }
    }
  };

  // ---------- 通用 HTML5 ----------
  adapters.html5 = {
    id: 'html5',
    match: function () { return !!document.querySelector('video'); },
    resolve: async function () {
      // v9.8：不再只认页面上第一个 <video>。很多页面（课件、新闻、文档站）第一个 video
      // 是背景装饰或广告，真正的讲课视频在后面；只取第一个会让这些页面全部「无字幕」。
      // 策略：优先取第一个带可用字幕轨道的 video，都没有则取时长最长的那个（主视频）。
      var vids = [].slice.call(document.querySelectorAll('video'));
      if (!vids.length) return false;
      // 选视频的优先级：① 有 DOM <track> 的 ② 有 JS 挂的 textTracks 且里面有 cues 的
      // ③ 都没有就取时长最长的（主视频，不是背景装饰）
      var v = null;
      for (var vi = 0; vi < vids.length && !v; vi++) {
        var ts = vids[vi].querySelectorAll('track');
        for (var ti = 0; ti < ts.length; ti++) {
          var kind = (ts[ti].getAttribute('kind') || '').toLowerCase();
          if (kind && kind !== 'subtitles' && kind !== 'captions') continue;
          if (!ts[ti].getAttribute('src')) continue;
          v = vids[vi];
          break;
        }
      }
      if (!v) {
        for (var vj = 0; vj < vids.length && !v; vj++) {
          var tts = vids[vj].textTracks;
          if (!tts || !tts.length) continue;
          for (var tj = 0; tj < tts.length; tj++) {
            var k2 = (tts[tj].kind || '').toLowerCase();
            if (k2 && k2 !== 'subtitles' && k2 !== 'captions') continue;
            if (!tts[tj].cues || !tts[tj].cues.length) continue;
            v = vids[vj];
            break;
          }
        }
      }
      if (!v) {
        v = vids.slice().sort(function (a, b) {
          var da = (a.duration && isFinite(a.duration)) ? a.duration : 0;
          var db = (b.duration && isFinite(b.duration)) ? b.duration : 0;
          return db - da;
        })[0];
      }
      if (!v) return false;
      state.html5Video = v;
      state.title = document.title || '视频';
      if (v.duration && isFinite(v.duration)) state.duration = v.duration;
      // 收集 <track> 字幕
      var tracks = v.querySelectorAll('track');
      var byLan = {};
      tracks.forEach(function (t) {
        var src = t.getAttribute('src');
        if (!src) return;
        try { src = new URL(src, location.href).href; } catch (e) { return; }
        var lang = t.getAttribute('srclang') || t.getAttribute('lang') || 'unknown';
        var label = t.getAttribute('label') || lang;
        var kind = (t.getAttribute('kind') || '').toLowerCase();
        if (kind && kind !== 'subtitles' && kind !== 'captions') return;
        if (!byLan[lang]) byLan[lang] = { lan: lang, lan_doc: label, urls: [], ai: false };
        byLan[lang].urls.push(src);
      });
      // v9.13：DOM 里没有 <track> 不代表没有字幕。很多播放器是用 JS addTextTrack 挂的
      //（video.js / Plyr / DPlayer / 各类课件播放器），<track> 元素根本不存在——
      // 只扫 DOM 的话这些页面一律被判「无字幕」，其实字幕就在 video.textTracks 里。
      if (!Object.keys(byLan).length && v.textTracks && v.textTracks.length) {
        for (var ti2 = 0; ti2 < v.textTracks.length; ti2++) {
          var tt = v.textTracks[ti2];
          var kk = (tt.kind || '').toLowerCase();
          if (kk && kk !== 'subtitles' && kk !== 'captions') continue;
          if (!tt.cues || !tt.cues.length) continue;
          var cues = SubExport.cuesToBody(tt.cues);
          if (!cues.length) continue;
          var lan2 = tt.language || tt.label || 'unknown';
          if (!byLan[lan2]) byLan[lan2] = { lan: lan2, lan_doc: tt.label || lan2, urls: [], ai: false, cues: cues };
          else byLan[lan2].cues = (byLan[lan2].cues || []).concat(cues);
        }
      }
      state.subs = Object.keys(byLan).map(function (k) { return byLan[k]; }).sort(function (a, b) { return langScore(a) - langScore(b); });
      return true;
    },
    fetchSubs: async function () { return state.subs; },
    getSubBody: async function (lan) {
      var sub = null;
      for (var i = 0; i < state.subs.length; i++) if (state.subs[i].lan === lan) sub = state.subs[i];
      if (!sub) throw new Error('未找到该语言字幕');
      // v9.13：JS 挂上去的轨道（textTracks）没有可下载的 URL，cues 已经在内存里了，直接用
      if (sub.cues && sub.cues.length) {
        var direct = mergeBodies([{ body: sub.cues }]);
        if (direct.length) return direct;
      }
      var parts = await Promise.all(sub.urls.map(function (u) {
        return gx(u, { timeout: 30000, retries: 1, referer: location.href });
      }));
      var merged = mergeBodies(parts.map(function (p) { return { body: parseVtt(p) }; }));
      if (!merged.length) throw new Error('字幕内容为空');
      return merged;
    },
    getAudio: async function () {
      var v = state.html5Video || document.querySelector('video');
      if (!v) return null;
      var src = v.currentSrc || v.src || '';
      if (!src || /^blob:/i.test(src)) return null; // blob 流（MSE）无法直接下载
      try { return new URL(src, location.href).href; } catch (e) { return null; }
    }
  };

  function detectAdapter() {
    var order = ['bilibili', 'youtube', 'html5'];
    for (var i = 0; i < order.length; i++) {
      var a = adapters[order[i]];
      if (a.match()) return a;
    }
    return null;
  }

  // ===================== 音频解码 / 重采样 / 切片（核心，修复跨上下文 bug） =====================
  // 关键修复：彻底废弃「MediaElementSource + 实时 AudioContext 跨接 OfflineAudioContext」的错误路线，
  // 改为「decodeAudioData 整体解码 -> OfflineAudioContext 按片重采样」的同上下文正确路线。

  function downloadAudio(S, url) {
    return new Promise(function (resolve, reject) {
      GM_xmlhttpRequest({
        method: 'GET', url: url, responseType: 'blob',
        headers: { 'Referer': location.origin || 'https://www.bilibili.com/', 'User-Agent': navigator.userAgent },
        timeout: 600000,
        onload: function (r) {
          if ((r.status >= 200 && r.status < 300) && r.response) resolve(r.response);
          else if (r.status === 206 && r.response) resolve(r.response);
          else reject(new Error('音频下载失败 HTTP ' + r.status));
        },
        onerror: function () { reject(new Error('音频下载网络错误')); },
        ontimeout: function () { reject(new Error('音频下载超时')); },
        onprogress: function (p) {
          if (S.asr && p && p.lengthComputable) { S.asr.progress = Math.round(p.loaded / p.total * 100); render(); }
        }
      });
    });
  }

  // blob 魔数 -> 真实 MIME（decode 失败常见根因：容器类型被误标）
  function probeMime(buf) {
    try {
      var u8 = new Uint8Array(buf, 0, 16);
      function asc(o, n) { var s = ''; for (var i = 0; i < n; i++) s += String.fromCharCode(u8[o + i] || 0); return s; }
      var b0 = u8[0], b1 = u8[1], b2 = u8[2], b3 = u8[3];
      if (b0 === 0x1A && b1 === 0x45 && b2 === 0xDF && b3 === 0xA3) return 'audio/webm';   // EBML (webm)
      if (asc(0, 4) === 'OggS') return 'audio/ogg';
      if (asc(0, 4) === 'RIFF' && asc(8, 4) === 'WAVE') return 'audio/wav';
      if (asc(0, 4) === 'fLaC') return 'audio/flac';
      if (asc(0, 3) === 'ID3') return 'audio/mpeg';
      if (asc(0, 2) === '\xFF\xFB' || (b0 === 0xFF && (b1 & 0xE0) === 0xE0)) return 'audio/mpeg';
      if (asc(4, 4) === 'ftyp') return 'audio/mp4';   // MP4 容器 (m4a/m4s)
      if (asc(0, 4) === 'ftyp') return 'audio/mp4';
      if (asc(0, 4) === 'M4A ') return 'audio/mp4';
      if (asc(0, 4) === 'FORM' && asc(8, 4) === 'AIFF') return 'audio/aiff';
      return null;
    } catch (e) { return null; }
  }

  // blob -> AudioBuffer（一次性完整解码；失败自动用魔数修正 MIME 重试一次）
  function decodeAudio(blob) {
    return blob.arrayBuffer().then(function (buf) {
      var head = null;
      try { head = buf.slice(0, 16); } catch (eH) {}   // 先留头字节，解码会 detach 原 buffer
      function tryDecode(ab, mime) {
        var Ctx = window.OfflineAudioContext || window.AudioContext || window.webkitAudioContext;
        var ctx = new Ctx(1, 1, DECODE_RATE);
        return ctx.decodeAudioData(ab);
      }
      return tryDecode(buf, blob.type).catch(function (err) {
        // decodeAudioData 会把传进去的 ArrayBuffer detach 掉，所以：
        // ① 魔数探测要用事先留存的头字节；② 重试必须从 blob 重新读一份，否则传进去的是空壳
        var real = head ? probeMime(head) : null;
        if (real && real !== (blob.type || '').split(';')[0].trim().toLowerCase()) {
          log('MIME 误标修正重试：' + blob.type + ' -> ' + real);
          return blob.arrayBuffer().then(function (buf2) { return tryDecode(buf2, real); });
        }
        throw err;
      });
    });
  }

  // 按容器类型猜码率，估音频时长（只在拿不到真实元数据时当后备）
  function guessDuration(blob) {
    var t = (blob.type || '').toLowerCase();
    var bytesPerSec;
    if (t.indexOf('webm') >= 0 || t.indexOf('ogg') >= 0) bytesPerSec = 8000;       // webm/ogg ~64kbps
    else if (t.indexOf('mpeg') >= 0 || t.indexOf('mp3') >= 0) bytesPerSec = 16000;  // mp3 ~128kbps
    else bytesPerSec = 8000;   // m4a/aac/未知：保守取 64kbps（宁可高估时长，选路偏保守）
    return blob.size / bytesPerSec;
  }

  // 预估「整体解码后」的 PCM 占用。v8.2.0 起解码目标是 16000 单声道，每秒只占 64KB。
  // 传真实时长（audio 元数据探测到的）最准；拿不到才退回按码率猜。
  function estimateDecodedMB(blob, realDurSec, channels) {
    try {
      var durSec = (Number(realDurSec) > 0) ? Number(realDurSec) : guessDuration(blob);
      // 声道数未知时按立体声保守算：宁可高估、早点退回稳路，也不要低估撞 OOM 崩掉整个页面
      var perSec = (Number(channels) === 1) ? PCM_BYTES_PER_SEC_MONO : PCM_BYTES_PER_SEC_STEREO;
      return Math.round(durSec * perSec / (1024 * 1024));
    } catch (e) { return Math.round(blob.size / (1024 * 1024) * 16); }
  }

  // 读音频真实时长：借一个隐藏 audio 元素只读元数据（preload=metadata + 静音，不会出声）
  // v8.2.0 新增——旧版靠「文件体积 ÷ 猜的码率」反推时长，60 分钟和 3 小时可能算错路
  function probeAudioMeta(blob) {
    return new Promise(function (resolve) {
      var url = '', done = false;
      try { url = URL.createObjectURL(blob); } catch (e) { return resolve(0); }
      var a = new Audio();
      a.preload = 'metadata';
      a.muted = true;
      function fin(v) {
        if (done) return;
        done = true;
        try { a.removeAttribute('src'); a.load(); } catch (e) {}
        try { URL.revokeObjectURL(url); } catch (e) {}
        resolve(isFinite(v) && v > 0 ? v : 0);
      }
      var tm = setTimeout(function () { fin(a.duration); }, 8000);
      a.onloadedmetadata = function () { clearTimeout(tm); fin(a.duration); };
      a.onerror = function () { clearTimeout(tm); fin(0); };
      a.src = url;
    });
  }

  function shouldUseRecord(blob, realDurSec, channels) {
    if (SETTINGS.asrLongMode === 'record') return true;
    if (SETTINGS.asrLongMode === 'decode') return false;
    // auto：解码后预估超过 800MB 才走「播放录制」。
    // 旧版 44100 双声道解码 3 小时要 3.8GB；v8.2 降到 16000 后省 2.75 倍（立体声）/ 5.5 倍（单声道）。
    if (blob.size >= 300 * 1024 * 1024) return true;   // 硬保险：源文件本身太大
    return estimateDecodedMB(blob, realDurSec, channels) > RECORD_THRESHOLD_MB;
  }
  function decodeFailReason(e, blob) {
    var m = String((e && e.message) || e);
    if (/(NotSupported|not supported|demux|format|Invalid|invalid|SyntaxError|Unable to decode)/i.test(m)) {
      return '浏览器无法解码该音频格式（' + (blob.type || '未知') + '）。已尝试播放录制兜底；若仍失败请换用最新 Chrome/Edge，或确认音频文件未损坏';
    }
    return '音频解码失败（可能内存不足）：' + m + '。已自动切换播放录制兜底';
  }

  // 把 AudioBuffer 的 [startSec, startSec+durSec) 片段重采样为 16kHz 单声道 AudioBuffer
  // 关键：createBufferSource 与 destination 同属一个 OfflineAudioContext，合法
  function renderChunk(audioBuffer, startSec, durSec, targetRate) {
    targetRate = targetRate || 16000;
    var remain = Math.max(0, audioBuffer.duration - startSec);
    var realDur = Math.min(durSec, remain);
    if (realDur <= 0) return Promise.resolve(null);
    var len = Math.max(1, Math.ceil(realDur * targetRate));
    var ctx = new OfflineAudioContext(1, len, targetRate);
    var src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(ctx.destination);
    src.start(0, startSec, realDur);
    return ctx.startRendering();
  }

  function wavFromBuffer(buf) {
    if (!buf) return null;
    var sr = buf.sampleRate, len = buf.length;
    var data = new Int16Array(len);
    var ch = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      var s = Math.max(-1, Math.min(1, ch[i]));
      data[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }
    var buffer = new ArrayBuffer(44 + data.length * 2);
    var v = new DataView(buffer);
    function ws(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
    ws(0, 'RIFF'); v.setUint32(4, 36 + data.length * 2, true); ws(8, 'WAVE');
    ws(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    ws(36, 'data'); v.setUint32(40, data.length * 2, true);
    for (var j = 0; j < data.length; j++) v.setInt16(44 + j * 2, data[j], true);
    return new Blob([buffer], { type: 'audio/wav' });
  }

  // 纯文本兜底：按标点切句，在分片时间窗内均匀分布
  function splitTextByTime(text, start, end) {
    var parts = String(text).match(/[^。！？!?；;\n]+[。！？!?；;\n]*/g) || [];
    parts = parts.map(function (s) { return s.trim(); }).filter(Boolean);
    if (!parts.length) parts = [String(text).trim()];
    var total = end - start, n = parts.length, out = [], t = start;
    for (var i = 0; i < n; i++) {
      var from = t;
      var to = (i === n - 1) ? end : from + total / n;
      out.push({ from: from, to: to, content: parts[i] });
      t = to;
    }
    return out;
  }

  // OpenAI / OpenRouter 的 /audio/transcriptions 硬上限都是 25MB，超过直接 413。
  // 以前写 40MB：25~40MB 的文件会老老实实传完再被拒，白等一次上传。
  var MAX_SINGLE = 25 * 1024 * 1024;   // 单次直传上限
  // v8.2.0 核心改动：解码目标采样率直接设成 16000 单声道。
  // 旧版用 44100 双声道解码，3 小时音频解出约 3.8GB PCM，内存必爆，只能退回「播放录制」（要真放 13 分钟）；
  // 改 16000 单声道后同样内容只占约 691MB（省 5.5 倍），3 小时音频可走「快路」直接解码切片，几十秒出结果。
  var DECODE_RATE = 16000;
  // 注意：decodeAudioData 只按上下文采样率重采样，**不会把立体声降成单声道**，
  // 所以解码后的声道数跟随源文件。估算必须按真实声道数算，否则立体声长音频会低估一半、直接撞 OOM。
  var PCM_BYTES_PER_SEC_MONO = DECODE_RATE * 4;       // 单声道 Float32：每秒 64000 字节
  var PCM_BYTES_PER_SEC_STEREO = DECODE_RATE * 4 * 2; // 立体声：每秒 128000 字节
  var RECORD_THRESHOLD_MB = 800;             // 解码后预估超过该值才走「播放录制」兜底

  // 从 MP4 容器的 stsd > mp4a 里读声道数（B 站 dash 音频的 moov 在文件开头，读前 256KB 足够）
  // 拿不到就返回 0，调用方按立体声保守处理
  function probeMp4Channels(buf) {
    try {
      var view = new DataView(buf);
      // 容器盒子：stsd 藏在 moov > trak > mdia > minf > stbl 里面，必须逐层钻进去找，不能平铺扫
      var CONTAINERS = { moov: 1, trak: 1, mdia: 1, minf: 1, stbl: 1, edts: 1, dinf: 1 };
      function scan(start, end, depth) {
        if (depth > 8) return 0;
        var p = start, guard = 0;
        while (p + 8 <= end && guard++ < 4000) {
          var size = view.getUint32(p);
          var type = String.fromCharCode(view.getUint8(p + 4), view.getUint8(p + 5), view.getUint8(p + 6), view.getUint8(p + 7));
          var body = p + 8;
          if (size === 1) { size = Number(view.getBigUint64(p + 8)); body = p + 16; }
          if (size === 0) size = end - p;
          if (size < 8 || p + size > end) break;
          if (type === 'stsd') {
            var q = body + 8;   // 跳过 version+flags(4) 与 entry_count(4)，指向第一个样本描述
            if (q + 26 <= end) {
              var eType = String.fromCharCode(view.getUint8(q + 4), view.getUint8(q + 5), view.getUint8(q + 6), view.getUint8(q + 7));
              if (eType === 'mp4a' || eType === 'enca' || eType === 'ac-3' || eType === 'ec-3') {
                return view.getUint16(q + 24);   // audio sample entry 偏移 24 处是 channelcount
              }
            }
          }
          if (CONTAINERS[type]) {
            var got = scan(body, p + size, depth + 1);
            if (got) return got;
          }
          p += size;
        }
        return 0;
      }
      return scan(0, buf.byteLength, 0);
    } catch (e) { return 0; }
  }

  // 读音频声道数：先看容器（MP4），拿不到返回 0（调用方按立体声保守算）
  async function probeAudioChannels(blob) {
    try {
      var t = (blob.type || '').toLowerCase();
      if (t.indexOf('mp4') < 0 && t.indexOf('m4a') < 0 && t.indexOf('aac') < 0 && t.indexOf('octet') >= 0 && t.indexOf('mp4') < 0) {
        // 非 MP4 容器（webm/ogg/mp3）暂不解析，交给保守估算
        var head = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
        var isMp4 = head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70;
        if (!isMp4) return 0;
      }
      var buf = await blob.slice(0, 262144).arrayBuffer();
      return probeMp4Channels(buf) || 0;
    } catch (e) { return 0; }
  }

  function fmtDur(sec) {
    sec = Math.round(sec);
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    function p(n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; }
    return (h ? p(h, 2) + ':' : '') + p(m, 2) + ':' + p(s, 2);
  }

  // ===================== AI 厂商通用化预设（v9.14.0） =====================
  // 不再写死硅基流动：转写 / 翻译可以切到 OpenAI / DeepSeek / OpenRouter / 自定义 OpenAI 兼容端点。
  // 每个预设声明：base（API 根地址）、audio（语音转写端点，null=该厂商不支持转写）、chat（对话端点）、
  // supportsAudio / supportsHotwords（能力标记）、keyPlaceholder、推荐模型清单（既是下拉预设，也允许用户手填任意模型名）。
  var AI_PROVIDERS = {
    siliconflow: {
      label: '硅基流动 SiliconFlow',
      base: 'https://api.siliconflow.cn/v1',
      audio: '/audio/transcriptions', chat: '/chat/completions',
      supportsAudio: true, supportsHotwords: true,
      keyPlaceholder: 'sk-...',
      // 官方只提供 SenseVoiceSmall，Large 从来不存在——填了就是 404，别再给用户选
      asrModels: ['FunAudioLLM/SenseVoiceSmall'],
      chatModels: ['Qwen/Qwen2.5-72B-Instruct', 'Qwen/Qwen2.5-7B-Instruct', 'deepseek-ai/DeepSeek-V3', 'moonshotai/Kimi-K2-Instruct'],
      freeNote: '新用户有赠送额度，够跑完一批转写'
    },
    openai: {
      label: 'OpenAI',
      base: 'https://api.openai.com/v1',
      audio: '/audio/transcriptions', chat: '/chat/completions',
      supportsAudio: true, supportsHotwords: false,
      keyPlaceholder: 'sk-...',
      asrModels: ['whisper-1', 'gpt-4o-transcribe', 'gpt-4o-mini-transcribe'],
      chatModels: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini']
    },
    deepseek: {
      label: 'DeepSeek',
      base: 'https://api.deepseek.com/v1',
      audio: null, chat: '/chat/completions',
      supportsAudio: false, supportsHotwords: false,
      keyPlaceholder: 'sk-...',
      chatModels: ['deepseek-chat', 'deepseek-reasoner']
    },
    openrouter: {
      label: 'OpenRouter',
      base: 'https://openrouter.ai/api/v1',
      // 官方有专门的 /audio/transcriptions（multipart ≤25MB），不是「不支持转写」。
      // 以前标成不支持，等于把一条能用的路堵死，还告诉用户「别点」。
      audio: '/audio/transcriptions', chat: '/chat/completions',
      supportsAudio: true, supportsHotwords: false,
      keyPlaceholder: 'sk-or-...',
      asrModels: ['openai/whisper-1', 'openai/gpt-4o-mini-transcribe', 'openai/gpt-4o-transcribe'],
      // claude-3.5-haiku / gemini-flash-1.5 已下线，换成现在在售的对应档位
      chatModels: ['openai/gpt-4o-mini', 'anthropic/claude-haiku-4.5', 'google/gemini-2.5-flash', 'meta-llama/llama-3.1-8b-instruct']
    },
    custom: {
      label: '自定义 OpenAI 兼容',
      base: '', audio: '/audio/transcriptions', chat: '/chat/completions',
      supportsAudio: true, supportsHotwords: false,
      keyPlaceholder: '你的 Key',
      asrModels: [], chatModels: []
    }
  };
  function currentProvider() { return AI_PROVIDERS[SETTINGS.aiProvider] || AI_PROVIDERS.siliconflow; }
  // 端点根地址：自定义厂商用用户填的 aiBase，其余用预设 base。统一去掉末尾 /，拼接时再补一个。
  function aiBaseUrl() {
    var b = (SETTINGS.aiProvider === 'custom') ? (SETTINGS.aiBase || '') : currentProvider().base;
    return (b || '').replace(/\/+$/, '');
  }
  // 取音频 / 对话端点路径：自定义厂商允许单独覆盖音频端点（aiAudioEp），其余跟随预设。
  function aiEndpointPath(kind) {
    var p = currentProvider();
    var ep = (SETTINGS.aiProvider === 'custom')
      ? (kind === 'audio' ? (SETTINGS.aiAudioEp || p.audio) : p.chat)
      : (kind === 'audio' ? p.audio : p.chat);
    return (ep || '').replace(/^\/+/, '');
  }
  function aiAuthHeader() { return { 'Authorization': 'Bearer ' + (SETTINGS.aiKey || '') }; }
  // 拼真实请求地址。两件事必须挡住：
  // ① 自定义厂商没填根地址时，'/chat/completions' 会被浏览器当成相对路径，
  //    直接打到当前页面自己的域名上（必然失败，且报错看不出是没填地址），所以要明确报错。
  // ② 端点里填了完整 URL（https://...）时直接用它，不再拼 base，
  //    否则会出现 https://my-host/v1/https://other/audio 这种畸形地址。
  function aiUrl(kind) {
    var ep = aiEndpointPath(kind);
    if (/^https?:\/\//i.test(ep)) return ep;
    var base = aiBaseUrl();
    if (!base) throw new Error('自定义厂商还没填 API 根地址（⚙ 设置 → 「自定义 API 根地址」，例如 https://your-host/v1）');
    return base + '/' + ep;
  }

  // ===================== AI 语音转写 =====================
  // v9.2 热词注入：词全部来自视频自身元数据（标题/UP主/分区/标签/简介）+ 用户自定义，
  // 不联网搜索（答案就在视频自己的元数据里，见 transcript-quality 模块注释）。
  // 降级策略：老账号/区域不支持 hotwords 参数时接口会 4xx，此时去掉参数重试一次，
  // 并把开关关掉避免每片都撞一次——转写绝不能因为一个增强参数而挂掉。
  var hotwordsFallbackDone = false;
  function currentHotwords() {
    if (!SETTINGS.hotwordsOn || hotwordsFallbackDone) return [];
    // v9.30：后台任务的热词取它自己的上下文，不取用户已经切过去的新视频元数据
    var hs = (jobActive && jobActive.state) ? jobActive.state : state;
    var meta = { title: hs.title, author: hs.up, desc: hs.desc, category: hs.category, tags: hs.tags };
    try { return TranscriptQuality.buildHotwords(meta, SETTINGS.customHotwords || ''); } catch (e) { return []; }
  }
  function aiTranscribe(blob, fileName) {
    return new Promise(function (resolve, reject) {
      var p = currentProvider();
      if (!p.supportsAudio) {
        reject(new Error('当前厂商「' + p.label + '」没有语音转写端点，请到 ⚙ 设置切换为硅基流动 / OpenAI / OpenRouter，或在「自定义」里填音频端点'));
        return;
      }
      var fd = new FormData();
      fd.append('model', SETTINGS.asrModel);
      fd.append('file', blob, fileName || 'chunk.wav');
      if (SETTINGS.asrLang && SETTINGS.asrLang !== 'auto') fd.append('language', SETTINGS.asrLang);
      // 热词是硅基流动专属增强；其它厂商（OpenAI/DeepSeek/OpenRouter/自定义）没有该参数，不能瞎塞否则 4xx。
      var hotwords = (p.supportsHotwords) ? currentHotwords() : [];
      if (hotwords.length) fd.append('hotwords', JSON.stringify(hotwords));
      // response_format 只在确认支持的组合下才发：whisper 系列认 srt；
      // OpenAI 的 gpt-4o-transcribe / gpt-4o-mini-transcribe 官方只认 json、text；
      // OpenRouter 文档写明 text/srt/vtt 一律 400；硅基流动契约里根本没有这个参数。
      // 对不支持的端点乱发一个值 = 稳稳收到一个 400，白烧一次请求。宁可不发。
      if (SETTINGS.aiProvider === 'openai' && /^whisper/i.test(SETTINGS.asrModel || '')) fd.append('response_format', 'srt');
      GM_xmlhttpRequest({
        method: 'POST',
        url: aiUrl('audio'),
        headers: aiAuthHeader(),
        data: fd,
        timeout: 300000,
        onload: function (r) {
          if (r.status >= 200 && r.status < 300) { resolve(r.responseText); return; }
          // 带热词被拒（4xx 且错误体明确点名热词/该参数）→ 去掉热词重试一次（仅硅基流动会进这里）
          // 注意：这里不能再写 param|invalid 这类泛化词。模型名写错时接口也回
          // "invalid parameter"，一旦命中就被误判成「账号不支持热词」，把用户好好开着的热词
          // 开关悄悄关掉，还 toast 说是热词的锅——真正的错误（模型名无效）反而被吞了。
          if (hotwords.length && r.status >= 400 && r.status < 500 &&
              /hotword|热词|unsupported/i.test(String(r.responseText || ''))) {
            hotwordsFallbackDone = true;
            SETTINGS.hotwordsOn = false; saveSettings();
            log('热词参数不被支持，已自动降级并关闭热词开关');
            toast('当前账号不支持热词参数，已自动关闭（转写继续）');
            aiTranscribe(blob, fileName).then(resolve, reject);
            return;
          }
          reject(new Error('ASR HTTP ' + r.status + ' ' + String(r.responseText || '').slice(0, 160)));
        },
        onerror: function () { reject(new Error('ASR 网络错误')); },
        ontimeout: function () { reject(new Error('ASR 请求超时')); }
      });
    });
  }
  async function transcribeWav(blob, fileName) {
    var text = await aiTranscribe(blob, fileName);
    if (!String(text == null ? '' : text).trim()) throw new Error('转写接口返回了空响应（HTTP 2xx 但没有内容）');
    return text;
  }

  // ===================== v9.24 转写运行时：并发 / 重试 / 静音跳过 =====================
  // 为什么要这一层：旧链路是「下载一批 → 解码一批 → 转写一批 → 落盘 → 下一批」的串行环，
  // 三段互不依赖的动作互相等。3 小时音频约 90 批，等待时间全叠在一起。
  // 现在：准备（下载+解码+转 WAV）与转写各自成池、按批号保序提交。
  // 质量不变 —— 每批送给模型的音频与串行时逐字节相同，省的是等待，不是精度。
  var asrConc = 3;          // 本轮实际生效的并发（撞 429 会现场降档，成功不回弹：宁可慢一点也别再被限流）
  var asrSkipped = 0;       // 本轮跳过的静音批数（界面要如实说，不能让用户以为是漏转）
  var asrRetries = 0;       // 本轮重试次数（诊断用）

  function asrConcurrencyCap() {
    var v = Math.floor(Number(SETTINGS.asrConcurrency) || 1);
    return Math.max(1, Math.min(6, v));
  }
  function resetAsrRuntime(batches) {
    asrConc = AsrPipeline.planConcurrency(asrConcurrencyCap(), batches || 0);
    asrSkipped = 0;
    asrRetries = 0;
  }

  // 带退避重试的单批转写。只有「可能下次就好」的错误才重试：
  // 401/403/413 重试一百次还是同一个错，白烧配额还拖长等待。
  async function transcribeWithRetry(blob, fileName, label) {
    var MAX_TRY = 3;
    for (var attempt = 0; ; attempt++) {
      try {
        return await transcribeWav(blob, fileName);
      } catch (e) {
        var msg = String((e && e.message) || e);
        // 限流是唯一会改变并发度的错误：降到一半，剩下的批次仍在跑（降档不是罢工）
        var next = AsrPipeline.adaptConcurrency(asrConc, msg);
        if (next < asrConc) {
          asrConc = next;
          log('识别服务限流，并发降到 ' + asrConc);
        }
        if (attempt >= MAX_TRY - 1 || !AsrPipeline.isRetryable(msg)) throw e;
        asrRetries++;
        var wait = AsrPipeline.retryDelay(attempt);
        log('第 ' + (label || '?') + ' 批识别失败（' + msg.slice(0, 90) + '），' + wait + 'ms 后重试 ' + (attempt + 2) + '/' + MAX_TRY);
        await sleep(wait);
      }
    }
  }

  // ===================== 转写响应 → 字幕段（v9.16.2 重点修「谎报成功」） =====================
  // 硅基流动 / OpenRouter / OpenAI 默认返回的都是 JSON：{"text":"......"}。
  // 旧代码把它整个丢给 parseSrt → 一条都解析不出来 → 落到 splitTextByTime，
  // 在 0~时长里均匀铺出一串时间戳。界面显示「✅ N 句 · ASR」，看着成功了，
  // 但每一个时间都是编出来的。现在：先按 SRT 解析（有真时间戳就用真的），
  // 否则剥 JSON 拿纯文本；真拿到文字才允许按长度估算时间轴（并如实标记 estTs）。
  // 返回值：字符串 = 拿到的正文（可能是空串）；null = 这响应压根认不出来，由调用方报错。
  function extractAsrText(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (!s) return null;                                        // 真·空响应 ≠「这段没人说话」
    if (s.charAt(0) !== '{' && s.charAt(0) !== '[') return s;   // 裸文本 / SRT，原样返回
    try {
      var j = JSON.parse(s);
      if (j && j.error) throw new Error('ASR 接口错误：' + ((j.error && (j.error.message || j.error.code)) || String(j.error).slice(0, 120)));
      var cand = [j && j.text, j && j.result, j && j.transcript, j && j.transcription, j && j.data && j.data.text];
      for (var i = 0; i < cand.length; i++) {
        // 找到文本字段就返回（哪怕是空串：「这段是纯音乐」也是一种正经结果）
        if (typeof cand[i] === 'string') return cand[i].trim();
      }
      // 少数网关走对话式返回：choices[0].message.content
      if (j && j.choices && j.choices[0] && j.choices[0].message) return String(j.choices[0].message.content || '').trim();
      return null;
    } catch (e) {
      if (e && e.message && e.message.indexOf('ASR 接口错误') === 0) throw e;
      return null;   // 解析不了 = 认不出这个响应，交给调用方报错
    }
  }
  // raw：接口原样响应；start/end：这段音频在整条视频里的真实时间窗（0 基，调用方再加偏移）
  function asrToSegments(raw, start, end) {
    var segs = parseSrt(String(raw == null ? '' : raw));
    if (segs.length) return segs;
    var txt = extractAsrText(raw);
    if (txt === null) throw new Error('转写接口响应无法识别，未生成任何字幕（响应开头：' + String(raw == null ? '' : raw).trim().slice(0, 60).replace(/\s+/g, ' ') + '）');
    // 接口说「这段没有语音内容」（纯音乐/静音）→ 跳过这一段。
    // 绝不能拿空串去铺时间戳，那样会凭空多出一句空白字幕。
    if (!txt) return [];
    asrEstTs = true;   // 接口没给时间戳：只能按文本长度估算，完成后会如实提示用户
    return splitTextByTime(txt, start, end);
  }

  function markChunk(S, idx, st) { if (S.asr && S.asr.chunks && S.asr.chunks[idx]) S.asr.chunks[idx].state = st; render(); }
  function updateEta(S, done) {
    if (!S.asr || !done) return;
    var elapsed = (Date.now() - S.asr.t0) / 1000;
    S.asr.eta = Math.round((elapsed / done) * Math.max(0, S.asr.total - done));
  }
  var asrGen = 0;   // 世代号：SPA 切视频 +1，旧 ASR 任务据此判定过期（stale），不再污染新视频
  var asrRunDiag = null;   // v9.28：本轮转写的失败诊断（空结果时把真实原因带给用户）
  var asrEstTs = false;   // 本轮转写里是否有「接口只给纯文本、没给时间戳」的情况（时间轴是估算的，要告诉用户）
  function asrStop(S, myGen) { return myGen !== asrGen || !!(S.asr && S.asr.cancel); }
  function finishAsr(S) { S.asr = null; S.loading = false; cleanupAudio(S); render(); }

  function cleanupAudio(S) {
    S.audioBlob = null;
    S.audioBuf = null;
    try { stopRecorder(); } catch (e) {}
  }

  async function runAsr() {
    var S = state;   // v9.17：锁定本次任务的上下文，切视频不影响它

    // v9.17：登记为「活动任务」。此后 S 一直指向这份上下文，
    // 用户切视频只会把 S.detached 置 true，任务本身继续跑。
    jobActive = {
      id: newJobId(), state: S, url: location.href,
      bvid: S.bvid, title: S.title, startedAt: Date.now()
    };
    try {

    var myGen = asrGen;
    S.asrRan = true;
    if (!currentProvider().supportsAudio) {
      S.err = '当前 AI 厂商「' + currentProvider().label + '」没有语音转写端点（如 DeepSeek 只做对话），请到 ⚙ 设置切换为硅基流动 / OpenAI / OpenRouter，或在「自定义」里填音频端点';
      S.loading = false; render(); return;
    }
    if (!SETTINGS.aiKey) {
      var pk = currentProvider();
      S.err = '未配置 AI API Key（⚙ 设置 → 选厂商并填入 Key' + (pk.freeNote ? '；' + pk.freeNote : '') + '）';
      S.loading = false; render(); return;
    }
    // v9.29：ASR 缓存必须带分P身份（page + cid）——只按 bvid 会让 P1/P3 命中 P2 的缓存。
    // v9.30：键怎么拼统一交给 PartIdentity.asrKey，别在这里再手写一套。
    var ck = PartIdentity.asrKey(S);
    if (cache[ck]) {
      S.body = cache[ck]; S.lan = 'ASR·缓存';
      S.loading = false; render(); toast('已使用上次转写结果'); return;
    }
    S.loading = true; S.err = ''; asrEstTs = false;
    asrRunDiag = { segTotal: 0, segFailed: 0, segErr: '', segSilent: 0, chunkTotal: 0, chunkFailed: 0, chunkErr: '', chunkSilent: 0, rec: 0 };
    S.asr = { phase: '获取音频流', done: 0, total: 0, cancel: false, progress: null, chunks: [], eta: 0, t0: Date.now() };
    render();
    try {
      var ad = S.adapter;
      var audioUrl = ad.getAudio ? await ad.getAudio() : null;
      var blob = null;
      var body = [];
      // v9.25 元素录制路（YouTube）：音频流带签名取不下来，但页面播放器在播——借它录。
      // 静音倍速播一遍、抓 PCM 转写；命中这条路时 blob 相关的下载/解码/分段全部跳过。
      if (!audioUrl && typeof ad.recordEl === 'function' && ad.recordEl()) {
        if (asrStop(S, myGen)) { if (myGen === asrGen) finishAsr(S); return; }
        S.asr.stage = 'record';
        S.asr.phase = '🎧 借用页面播放器录制（静音倍速，期间请勿操作播放器）';
        S.asr.progress = 0;
        render();
        body = (await recorderAsr(S, null, { el: ad.recordEl() })) || [];
        if (asrStop(S, myGen)) { if (myGen === asrGen) finishAsr(S); return; }
      } else if (!audioUrl) {
        var hint = (ad.id === 'youtube') ? '页面上没有可录制的播放器（视频还没开始播）。先让视频播起来，再点 AI 转写'
          : (ad.id === 'html5' ? '该视频使用流媒体播放，无法直接取音频（请改用带直链视频或官方字幕的页面）' : '该站点不支持音频转写');
        throw new Error(hint);
      }

      // v9.26 回归修复：这里必须按「有没有音频地址」进入下载块。
      // v9.25 写成 if (blob) 时 blob 刚初始化为 null，永远进不来——
      // 整条下载/解码/转写链路被跳过，最终只报「转写结果为空」。
      if (audioUrl) {
      if (asrStop(S, myGen)) { if (myGen === asrGen) finishAsr(S); return; }
      S.asr.phase = '下载音频'; S.asr.progress = 0; S.asr.stage = 'download'; render();
      blob = S.audioBlob || await downloadAudio(S, audioUrl);
      S.audioBlob = blob;
      if (asrStop(S, myGen)) { if (myGen === asrGen) finishAsr(S); return; }

      // v8.2.0：读音频真实时长，选路不再靠猜
      if (!S.audioDurSec) {
        S.asr.phase = '读取音频信息'; S.asr.stage = 'probe'; render();
        var probedDur = await probeAudioMeta(blob);
        if (asrStop(S, myGen)) { if (myGen === asrGen) finishAsr(S); return; }
        S.audioDurSec = probedDur || (S.duration || 0);
      }
      if (!S.audioCh) {
        // 声道数决定解码内存：decodeAudioData 不会把立体声降成单声道，必须知道真实声道数
        S.audioCh = await probeAudioChannels(blob);
        if (asrStop(S, myGen)) { if (myGen === asrGen) finishAsr(S); return; }
      }
      S.audioSizeMB = Math.round(blob.size / (1024 * 1024));
      S.asr.durSec = S.audioDurSec;
      S.asr.sizeMB = S.audioSizeMB;
      S.asr.ch = S.audioCh;
      render();
      }   // end if (blob) —— 元素录制路不走下载/解码/选路，直接带着 body 进收尾段

      // ① 音频不大（≤25MB）：整段直传（原始格式，不解码，快）
      if (blob && blob.size <= MAX_SINGLE) {
        S.asr.stage = 'transcribe';
        S.asr.phase = 'AI 转写（整段直传）'; S.asr.total = 1; S.asr.done = 0; render();
        try {
          var text0 = await transcribeWav(blob, 'audio.m4a');
          var dur0 = S.duration || 0;
          body = asrToSegments(text0, 0, dur0 || 1);
        } catch (e) {
          if (/(401|Authentication|api[ -]?key)/i.test(e.message)) throw e;
          log('整段直传失败，自动切换分片转写', e);
        }
      }

      // ② v9.0 优先：B站 dash 音频带分片目录（sidx），走「逐片下载 + 逐片解码」快路
      // 内存只占当前一片（几十 KB）、不用播放、时间戳来自分片目录（精确到毫秒级起点），3 小时音频也不怕
      if (!body.length && blob) {
        var segBody = null;
        if (SETTINGS.asrLongMode !== 'record') {
          try {
            S.asr.stage = 'decode';
            S.asr.phase = '读取分片目录';
            S.asr.progress = null;
            render();
            var segInfo = await probeSegments(audioUrl);
            if (asrStop(S, myGen)) { if (myGen === asrGen) finishAsr(S); return; }
            log('分段解码可用：共 ' + segInfo.segs.length + ' 片，覆盖 ' + Math.round(segInfo.totalSec) + ' 秒，合计 ' + Math.round(segInfo.bytes / 1024 / 1024) + 'MB');
            segBody = await segmentAsr(S, audioUrl, segInfo, myGen);
          } catch (eSeg) {
            if (asrStop(S, myGen)) { if (myGen === asrGen) finishAsr(S); return; }
            log('分段解码不可用，回落到整段解码 / 播放录制', eSeg);
            segBody = null;
          }
        }
        if (segBody && segBody.length) body = segBody;
      }

      // ③ 分段路不通时：优先「整体解码分片」（秒级）；解码失败或音频超大自动降级「播放录制」（稳）
      if (!body.length && blob) {
        var audioBuf = null;
        var useRec = shouldUseRecord(blob, S.audioDurSec, S.audioCh);
        if (!useRec) {
          S.asr.stage = 'decode';
          S.asr.phase = '解码音频到 16kHz' + (S.audioCh === 1 ? '单声道' : '') + '（约 ' + estimateDecodedMB(blob, S.audioDurSec, S.audioCh) + 'MB 内存）';
          S.asr.progress = null; render();
          try {
            audioBuf = S.audioBuf || await decodeAudio(blob);
            S.audioBuf = audioBuf;
            // 复核：解码结果的真实声道数可能与估算不符，超阈值就提示（已解出来的内存无法退回，但至少让用户知道风险）
            if (audioBuf && audioBuf.numberOfChannels > 1 && S.audioCh !== 2) {
              S.audioCh = audioBuf.numberOfChannels;
              var realMB = estimateDecodedMB(blob, S.audioDurSec, S.audioCh);
              log('解码结果实际为 ' + S.audioCh + ' 声道，占用约 ' + realMB + 'MB');
            }
          } catch (eDec) {
            if (asrStop(S, myGen)) { if (myGen === asrGen) finishAsr(S); return; }
            log('整体解码失败（' + decodeFailReason(eDec, blob) + '），自动降级播放录制', eDec);
            S.audioBuf = null; audioBuf = null;
            useRec = true;
          }
        }
        if (useRec) {
          if (asrRunDiag) asrRunDiag.rec = 1;
          // 播放录制兜底：隐藏 audio 倍速播放 + captureStream 实时重采样，内存恒定，3 小时也能转
          var recBody = await recorderAsr(S, blob);
          body = recBody || [];
        } else {
        var dur = audioBuf.duration || S.duration || 0;
        if (dur <= 0) throw new Error('无法获取音频时长');
        var chunkDur = Math.min(SETTINGS.asrChunkMin * 60, dur);
        var chunks = Math.max(1, Math.ceil(dur / chunkDur));
        S.asr.stage = 'transcribe';
        S.asr.total = chunks; S.asr.phase = 'AI 转写（分片）';
        S.asr.chunks = [];
        for (var i = 0; i < chunks; i++) S.asr.chunks.push({ i: i, start: i * chunkDur, state: 'queued' });
        render();
        // v9.24 并发：渲染（OfflineAudioContext 重采样）与转写各自成池。
        // 旧版只把「渲染下一片」和「转写这一片」叠在一起，转写仍是逐片排队；
        // 现在渲染预取 2 片、转写并发 asrConc 路，提交仍按片号顺序。
        resetAsrRuntime(chunks);
        if (asrRunDiag) { asrRunDiag.chunkTotal = chunks; asrRunDiag.chunkFailed = 0; asrRunDiag.chunkErr = ''; asrRunDiag.chunkSilent = 0; }
        S.asr.conc = asrConc;
        var renderCache = {};
        function renderAt(ci) {
          if (!renderCache[ci]) {
            var st = ci * chunkDur;
            var p = renderChunk(audioBuf, st, Math.min(chunkDur, dur - st), 16000);
            p.catch(function () {});
            renderCache[ci] = p;
          }
          return renderCache[ci];
        }
        var cidx = [];
        for (var ci0 = 0; ci0 < chunks; ci0++) cidx.push(ci0);
        var fatalErr = null, failStreak = 0;

        await AsrPipeline.mapOrdered(cidx, function () { return asrConc; }, async function (i2) {
          if (fatalErr) throw fatalErr;
          if (asrStop(S, myGen)) throw new Error('__bsr_stopped__');
          // 预渲染：转写这一片的同时，把后面两片先重采样出来
          for (var k2 = 1; k2 <= 2; k2++) { if (i2 + k2 < chunks) renderAt(i2 + k2); }
          var rendered = await renderAt(i2);
          if (asrStop(S, myGen)) throw new Error('__bsr_stopped__');
          if (!rendered) {
            if (asrRunDiag) { asrRunDiag.chunkFailed++; if (!asrRunDiag.chunkErr) asrRunDiag.chunkErr = '音频渲染返回空'; }
            return { failed: true };
          }
          // 静音片跳过：省一次请求，也避免模型在静音上编台词
          if (SETTINGS.asrSkipSilence) {
            try {
              if (AsrPipeline.isSilent(rendered.getChannelData(0))) return { silent: true };
            } catch (eS) {}
          }
          var wav = wavFromBuffer(rendered);
          var text = null;
          try {
            text = await transcribeWithRetry(wav, 'chunk.wav', i2 + 1);
          } catch (e) {
            if (/(size|large|exceed|limit|too\s+(big|long)|文件大小|过大|过长)/i.test(e.message)) {
              // 该片超限：对半拆小递归重转
              var sub = await splitProcess(S, audioBuf, i2 * chunkDur, Math.min(chunkDur, dur - i2 * chunkDur), 0);
              return { segs: sub || [] };
            }
            throw e;
          }
          // 注意：这里给的是 0 基窗口（0 ~ 本片时长），下面统一加 i2*chunkDur 偏移。
          // 旧代码把片起点直接传进 splitTextByTime 又加了一次偏移 = 时间戳整体翻倍后移。
          var segs = asrToSegments(text, 0, Math.min(chunkDur, dur - i2 * chunkDur));
          segs.forEach(function (s) { s.from += i2 * chunkDur; s.to += i2 * chunkDur; });
          return { segs: segs };
        }, {
          isStopped: function () { return asrStop(S, myGen); },
          onStart: function (pos) {
            var i2 = cidx[pos];
            markChunk(S, i2, 'working');
            S.asr.phase = 'AI 转写（分片' + (asrConc > 1 ? ' · ' + asrConc + ' 路并发' : '') + '）';
            render();
          },
          onSettle: function (pos, res, err) {
            var i2 = cidx[pos];
            delete renderCache[i2];
            if (err) {
              var msg = String(err && err.message || err);
              if (msg === '__bsr_stopped__') return;
              if (asrRunDiag) { asrRunDiag.chunkFailed++; if (!asrRunDiag.chunkErr) asrRunDiag.chunkErr = msg; }
              markChunk(S, i2, 'fail');
              S.asr.done = i2 + 1; updateEta(S, i2 + 1); render();
              // 熔断：连续 3 片都是「重试也没用」的错（401 / 模型名错 / 余额不足），
              // 再跑下去只是把同一个错误重复几十遍。抛出去让整轮如实报错。
              if (!AsrPipeline.isRetryable(msg)) {
                failStreak++;
                if (failStreak >= 3 && !fatalErr) fatalErr = err;
              }
              return;
            }
            failStreak = 0;
            if (res && res.failed) { markChunk(S, i2, 'fail'); S.asr.done = i2 + 1; render(); return; }
            if (res && res.silent) { asrSkipped++; if (asrRunDiag) asrRunDiag.chunkSilent++; }
            if (res && res.segs && res.segs.length) body = body.concat(res.segs);
            markChunk(S, i2, 'done');
            S.asr.preview = body.slice(-40);   // 实时字幕流：边转边长
            S.asr.skipped = asrSkipped;
            S.asr.done = i2 + 1; updateEta(S, i2 + 1); render();
          }
        });
        // 熔断后把最后那个真实错误抛出去（而不是静默返回半份稿子）
        if (fatalErr) throw fatalErr;
        // v9.28：所有分片都失败却没人抛错 → 这里把真实原因抛出来，而不是落到「转写结果为空」
        if (!body.length && asrRunDiag && asrRunDiag.chunkFailed > 0) {
          throw new Error('分片转写没有产出：' + asrRunDiag.chunkFailed + '/' + chunks + ' 片失败（' + (asrRunDiag.chunkErr || '未知错误') + '）');
        }
        if (body.length && asrRunDiag && asrRunDiag.chunkFailed > 0) {
          body.incomplete = true;
          log('分片转写有 ' + asrRunDiag.chunkFailed + ' 片失败，字幕可能不完整');
        }
        renderCache = {};
        }
      }

      if (asrStop(S, myGen)) {
        // 同代取消 → 「保留已转写内容」落到实处（写回界面+缓存）；stale（SPA 切视频）→ 旧视频结果一律丢弃
        if (body.length && myGen === asrGen) {
          var mCancel = mergeBodies([{ body: body }]);
          mCancel.incomplete = true;
          mCancel = maybePolish(mCancel);
          S.body = mCancel;
          S.lan = 'ASR·取消';
          cache[ck] = mCancel;
        }
        if (myGen === asrGen) { finishAsr(S); toast(body.length ? ('已取消（保留已转写 ' + body.length + ' 句）') : '已取消'); }
        return;
      }
      if (!body.length) throw new Error(AsrPipeline.emptyResultMessage(asrRunDiag));
      S.asr.stage = 'merge';
      S.asr.phase = '合并时间轴并排序';
      render();
      var merged = mergeBodies([{ body: body }]);
      merged.incomplete = !!(body && body.incomplete);   // 录制中途收尾时如实标记，界面会提示「字幕可能不完整」
      // ASR 输出是重灾区：滚动自动字幕每条都带上一句尾巴 + 通篇无标点，落定前必须过去重补标点
      merged = maybePolish(merged);
      // 接口没给时间戳 → 如实标记，界面会提示「时间轴为估算」，不假装是精确时间轴
      merged.estTs = asrEstTs;
      S.body = merged;
      S.lan = 'ASR·' + (SETTINGS.asrLang === 'auto' ? '自动' : (LANG_NAMES[SETTINGS.asrLang] || SETTINGS.asrLang));
      cache[ck] = merged;
      var spentSec = S.asr.t0 ? Math.round((Date.now() - S.asr.t0) / 1000) : 0;
      cleanupAudio(S);
      S.asr = null; S.loading = false; render();
      toast('已生成 ' + merged.length + ' 句转写字幕（用时 ' + fmtDur(spentSec) + '）'
        + (asrEstTs ? ' · ⚠ 接口未返回时间戳，时间轴为估算' : ''));
      notifyDone('字幕转写完成', (S.title || '视频') + ' · ' + merged.length + ' 句 · 用时 ' + fmtDur(spentSec));
    } catch (e) {
      log(e);
      if (asrStop(S, myGen)) { if (myGen === asrGen) finishAsr(S); return; }
      cleanupAudio(S);
      S.err = 'AI 转写失败：' + e.message;
      S.asr = null; S.loading = false; render();
    }
    } finally {
      endJob(S);   // v9.17：不论成功、失败、取消，都收尾归档，避免任务悬挂
    }
  }

  /**
   * v9.17 任务收尾：注销活动任务，并把已有结果自动存进历史（最多 5 条）。
   * 关键点：切视频不再销毁结果——用户切走后任务跑完，结果照样留在这里。
   */
  function endJob(S) {
    if (!jobActive || jobActive.state !== S) return;
    var job = jobActive;
    jobActive = null;
    S.loading = false;
    if (S.asr) S.asr = null;
    if (S.body && S.body.length) {
      var hadDetached = !!S.detached;
      // v9.27：分P批量解析时地址栏仍是 P1，历史链接要按实际解析的 P 记，并带上分P标题
      var hUrl1 = job.url;
      if (S.adapter && S.adapter.id === 'bilibili' && S.bvid) hUrl1 = PartIdentity.biliUrl(S.bvid, S.page);
      pushHistory({
        id: job.id, bvid: S.bvid, url: hUrl1, title: S.title, up: S.up, pageTitle: S.pageTitle,
        lan: S.lan, body: S.body, createdAt: Date.now(),
        source: (S.lan || '').indexOf('ASR') === 0 ? 'asr' : 'sub',
        page: S.page, totalPages: S.totalPages,
        incomplete: !!S.body.incomplete
      });
      if (hadDetached) toast('后台解析完成：' + (S.title || '视频') + ' · 已存入历史');
    }
    S.detached = false;
    render();
  }

  // 大文件分片重试：转写失败则对半拆小递归
  async function splitProcess(S, audioBuf, start, dur, depth) {
    var myGen = asrGen;
    if (asrStop(S, myGen)) return [];
    try {
      var rendered = await renderChunk(audioBuf, start, dur, 16000);
      var wav = wavFromBuffer(rendered);
      var text = await transcribeWav(wav, 'chunk.wav');
      var s2 = asrToSegments(text, 0, dur);
      s2.forEach(function (s) { s.from += start; s.to += start; });
      return s2;
    } catch (e) {
      if (depth < 3 && dur > 300) {
        var half = dur / 2;
        var a = await splitProcess(S, audioBuf, start, half, depth + 1);
        var b = await splitProcess(S, audioBuf, start + half, half, depth + 1);
        return a.concat(b);
      }
      throw e;
    }
  }

  // ===================== v9.0 分段解码（按分片索引逐片下载 + 逐片独立解码） =====================
  // B 站 dash 音频是 fMP4，结构固定：
  //   ftyp + moov + sidx + [ moof + mdat ] × N
  //   · 开头那一小段（ftyp+moov+sidx）叫 init，是「说明书」，写着编码参数
  //   · sidx 是「分片目录」，一次读出来就有每一片的大小与时长，不用逐片试探
  //   · 任意一片 = init + (moof+mdat)，拼起来就是一个能独立解码的小文件
  // 好处：内存只占当前这一片（几十 KB），不播放、不整段解码，3 小时音频也不怕；
  //       时间戳直接用 sidx 给的精确起点，不再靠「数样本」推算。
  var SEG_HEAD_BYTES = 262144;   // 先读 256KB 文件头，足够覆盖 init 段
  var SEG_BATCH_SEC = 120;       // 攒够 120 秒音频送一次识别（少调用、控内存）
  var SEG_CONCURRENCY = 4;       // 并发下载分片数

  // 带 Range 头的下载
  function fetchRange(url, start, end) {
    return new Promise(function (resolve, reject) {
      GM_xmlhttpRequest({
        method: 'GET',
        url: url,
        headers: {
          'Range': 'bytes=' + start + '-' + end,
          'Referer': location.origin || 'https://www.bilibili.com/',
          'User-Agent': navigator.userAgent
        },
        responseType: 'arraybuffer',
        timeout: 120000,
        onload: function (r) {
          if ((r.status === 206 || r.status === 200) && r.response) resolve(r.response);
          else reject(new Error('分段下载失败 HTTP ' + r.status));
        },
        onerror: function () { reject(new Error('分段下载网络错误')); },
        ontimeout: function () { reject(new Error('分段下载超时')); }
      });
    });
  }

  // 列出文件头里的顶层盒子
  function listBoxes(buf) {
    var view = new DataView(buf);
    var out = [], p = 0, end = buf.byteLength, guard = 0;
    while (p + 8 <= end && guard++ < 5000) {
      var size = view.getUint32(p);
      var type = String.fromCharCode(view.getUint8(p + 4), view.getUint8(p + 5), view.getUint8(p + 6), view.getUint8(p + 7));
      if (size === 1) { size = Number(view.getBigUint64(p + 8)); }
      if (size === 0) size = end - p;
      if (size < 8 || p + size > end) break;
      out.push({ off: p, size: size, type: type });
      p += size;
    }
    return out;
  }

  // 解析 sidx（分片目录）
  function parseSidx(buf, off) {
    var view = new DataView(buf);
    var version = view.getUint8(off + 8);
    var p = off + 12;                     // 跳过 size(4) type(4) version(1) flags(3)
    p += 4;                               // reference_ID
    var timescale = view.getUint32(p); p += 4;
    var earliest = 0, firstOffset = 0;
    if (version === 0) {
      earliest = view.getUint32(p); p += 4;
      firstOffset = view.getUint32(p); p += 4;
    } else {
      earliest = Number(view.getBigUint64(p)); p += 8;
      firstOffset = Number(view.getBigUint64(p)); p += 8;
    }
    p += 2;                               // reserved
    var count = view.getUint16(p); p += 2;
    var list = [], t = earliest;
    for (var i = 0; i < count; i++) {
      var w1 = view.getUint32(p); p += 4;
      var dur = view.getUint32(p); p += 4;
      p += 4;                             // SAP 信息
      list.push({ size: w1 & 0x7FFFFFFF, startSec: t / timescale, durSec: dur / timescale });
      t += dur;
    }
    return { timescale: timescale, count: count, list: list, totalSec: t / timescale };
  }

  // 探测分片表：读文件头 → 找 sidx → 算出每一片的字节位置与时间起点
  async function probeSegments(url) {
    var head = await fetchRange(url, 0, SEG_HEAD_BYTES - 1);
    var boxes = listBoxes(head);
    var sidxBox = null;
    for (var i = 0; i < boxes.length; i++) if (boxes[i].type === 'sidx') sidxBox = boxes[i];
    if (!sidxBox) throw new Error('没有分片目录 sidx，该音频不支持分段解码');
    var sidx = parseSidx(head, sidxBox.off);
    if (!sidx.count) throw new Error('分片目录为空');
    var initEnd = sidxBox.off + sidxBox.size;
    var segs = [], off = initEnd;
    for (var k = 0; k < sidx.list.length; k++) {
      var s = sidx.list[k];
      segs.push({ off: off, size: s.size, startSec: s.startSec, durSec: s.durSec });
      off += s.size;
    }
    return { initEnd: initEnd, segs: segs, totalSec: sidx.totalSec, bytes: off };
  }

  // AudioBuffer -> 单声道 Float32（立体声取左右平均，不丢内容）
  function toMono(buffers) {
    var total = 0, i;
    for (i = 0; i < buffers.length; i++) total += buffers[i].length;
    var out = new Float32Array(total), o = 0;
    for (i = 0; i < buffers.length; i++) {
      var b = buffers[i];
      var ch0 = b.getChannelData(0);
      if (b.numberOfChannels > 1) {
        var ch1 = b.getChannelData(1);
        for (var j = 0; j < b.length; j++) out[o + j] = (ch0[j] + ch1[j]) * 0.5;
      } else {
        out.set(ch0, o);
      }
      o += b.length;
    }
    return out;
  }

  // 分段解码主流程：并发下载 → 逐片解码 → 攒批识别 → 精确时间戳
  async function segmentAsr(S, url, info, myGen) {
    var initBuf = await fetchRange(url, 0, info.initEnd - 1);
    if (asrStop(S, myGen)) return [];

    // 按时间攒批
    var batches = [], cur = null;
    for (var i = 0; i < info.segs.length; i++) {
      var s = info.segs[i];
      if (!cur || (s.startSec + s.durSec - cur.startSec) > SEG_BATCH_SEC) {
        cur = { startSec: s.startSec, endSec: s.startSec + s.durSec, items: [] };
        batches.push(cur);
      }
      cur.items.push(s);
      cur.endSec = s.startSec + s.durSec;
    }

    S.asr.stage = 'transcribe';
    S.asr.total = batches.length;
    // v9.4 断点续传：同一条视频（bvid + cid + 音频地址）24 小时内的断点直接接着跑。
    // 读存储按脏数据对待（校验全在 SegResume 模块里），这里再包一层 try——
    // 存储 API 本身出问题也不能挡住转写，大不了从头来。
    var resume = null;
    try {
      resume = SegResume.loadResume(GM_getValue, Date.now(), S.bvid || '', S.cid, url);
    } catch (eR) { resume = null; }
    var doneCount = resume ? Math.min(resume.doneCount, batches.length) : 0;
    var segsAll = resume ? resume.segs : [];
    // v9.28：旧版把解码失败批当成已完成写进断点，会留下「全部已完成但零句子」的坏断点。
    // 继续复用它只会立刻返回空结果（每次重试都一样），必须丢弃重跑。
    if (resume && AsrPipeline.shouldIgnoreResume(resume, batches.length)) {
      log('发现坏断点（全部标完成但零句字幕），已忽略并从头重跑');
      try { SegResume.clearResume(GM_setValue); } catch (eBad) {}
      resume = null; doneCount = 0; segsAll = [];
    }
    if (asrRunDiag) { asrRunDiag.segTotal = batches.length; asrRunDiag.segFailed = 0; asrRunDiag.segErr = ''; asrRunDiag.segSilent = 0; }
    if (doneCount > 0) {
      log('断点续传：跳过已完成的 ' + doneCount + '/' + batches.length + ' 批，从第 ' + (doneCount + 1) + ' 批继续（想全部重来可点「↺ 重新开始」）');
    }
    S.asr.resumed = doneCount > 0;
    S.asr.resumeTip = doneCount > 0 ? ('已从断点继续：前 ' + doneCount + '/' + batches.length + ' 批沿用上次转写结果') : '';
    S.asr.done = doneCount;
    S.asr.chunks = batches.map(function (b, bi) { return { i: 0, start: b.startSec, state: bi < doneCount ? 'done' : 'queued' }; });
    S.asr.preview = segsAll.slice(-40);
    render();

    // 并发下载一批分片
    async function fetchBatch(items) {
      var out = new Array(items.length), idx = 0;
      async function worker() {
        while (idx < items.length) {
          if (asrStop(S, myGen)) return;
          var i = idx++;
          out[i] = await fetchRange(url, items[i].off, items[i].off + items[i].size - 1);
        }
      }
      var ws = [];
      for (var w = 0; w < Math.min(SEG_CONCURRENCY, items.length); w++) ws.push(worker());
      await Promise.all(ws);
      return out;
    }

    // 并发下载一批分片
    // 并发转写时把「批内分片并发」压到 3：3 路转写 × 4 路下载 = 12 条连接同时打一个主机，
    // 浏览器对同源连接本就有上限，压过头只会互相排队，不如留带宽给识别服务上传。
    var segFetchConc = SEG_CONCURRENCY;
    async function fetchBatch(items) {
      var out = new Array(items.length), idx = 0;
      async function worker() {
        while (idx < items.length) {
          if (asrStop(S, myGen)) return;
          var i = idx++;
          out[i] = await fetchRange(url, items[i].off, items[i].off + items[i].size - 1);
        }
      }
      var ws = [];
      for (var w = 0; w < Math.min(segFetchConc, items.length); w++) ws.push(worker());
      await Promise.all(ws);
      return out;
    }

    // ===================== v9.24 流水线：准备与转写重叠 =====================
    // 旧链路是一整个串行环：下载这批 → 解码这批 → 转写这批 → 落盘 → 下一批。
    // 三段动作互不依赖，串行等于让它们互相等。现在拆成两个池：
    //   · 准备池（下载 + 解码 + 静音检测 + 转 WAV）：预取后面 2 批，跑在当前批的转写期间
    //   · 转写池：并发 asrConc 路，429 时现场降档
    // 提交严格按批号顺序（AsrPipeline.mapOrdered 的连续前缀语义），
    // 因为断点续传的 doneCount 必须是连续的——乱序提交会在稿子里留下补不回来的缺口。
    resetAsrRuntime(batches.length - doneCount);
    segFetchConc = asrConc > 1 ? 3 : SEG_CONCURRENCY;
    S.asr.conc = asrConc;
    S.asr.skipped = 0;

    var STOP_ERR = '__bsr_stopped__';
    var prepCache = {};   // 批号 -> Promise<{ wav } | { silent } | { failed }>

    function prepareBatch(bi) {
      if (prepCache[bi]) return prepCache[bi];
      var b = batches[bi];
      var p = (async function () {
        if (asrStop(S, myGen)) throw new Error(STOP_ERR);
        var raws = await fetchBatch(b.items);
        if (asrStop(S, myGen)) throw new Error(STOP_ERR);
        // 逐片解码（每片 = 说明书 + 该片数据）
        var decoded = [], firstDecErr = '';
        for (var di = 0; di < raws.length; di++) {
          if (asrStop(S, myGen)) throw new Error(STOP_ERR);
          if (!raws[di]) continue;
          try {
            var blob = new Blob([initBuf, raws[di]], { type: 'audio/mp4' });
            decoded.push(await decodeAudio(blob));
          } catch (eSeg) {
            if (!firstDecErr) firstDecErr = String((eSeg && eSeg.message) || eSeg || '音频解码失败');
            log('第 ' + bi + ' 批第 ' + di + ' 片解码失败', eSeg);
          }
        }
        if (!decoded.length) return { failed: true, reason: firstDecErr || '音频分片解码失败' };
        var mono = toMono(decoded);
        // 纯静音 / 纯音乐：直接当「这段没人说话」，省一次请求，也避免模型在静音上编台词
        if (SETTINGS.asrSkipSilence && AsrPipeline.isSilent(mono)) return { silent: true };
        return { wav: pcm16kToWav(mono) };
      })();
      p.catch(function () {});   // 预取失败不许变成「未处理的 Promise 拒绝」污染控制台
      prepCache[bi] = p;
      return p;
    }

    var queue = [];
    for (var qi = doneCount; qi < batches.length; qi++) queue.push(qi);
    var resumeSafe = true;   // 出现过失败批之后，断点不再往前推（否则会留下永久缺口）
    var segFatal = null, segFailStreak = 0;   // v9.28：分段路也有熔断，别拿错 Key/错模型把上百批全打一遍

    await AsrPipeline.mapOrdered(queue, function () { return asrConc; }, async function (bi) {
      // 预取：转写这一批的时候，让后面两批先下载解码
      for (var k = 1; k <= 2; k++) {
        if (bi + k < batches.length) prepareBatch(bi + k);
      }
      var prep = await prepareBatch(bi);
      if (asrStop(S, myGen)) throw new Error(STOP_ERR);
      if (prep.failed) return { failed: true };
      if (prep.silent) return { silent: true };
      var txt = await transcribeWithRetry(prep.wav, 'seg.wav', bi + 1);
      if (asrStop(S, myGen)) throw new Error(STOP_ERR);
      // 0 基窗口：批起点由下面统一加上（sidx 给的精确时间）
      var b = batches[bi];
      var segs = asrToSegments(txt, 0, b.endSec - b.startSec);
      segs.forEach(function (x) { x.from += b.startSec; x.to += b.startSec; });   // 批起点是 sidx 给的精确时间
      return { segs: segs };
    }, {
      isStopped: function () { return asrStop(S, myGen) || !!segFatal; },
      onStart: function (pos) {
        var bi = queue[pos];
        markChunk(S, bi, 'working');
        S.asr.phase = '分段转写中（' + (asrConc > 1 ? asrConc + ' 路并发' : '逐批') +
          '，第 ' + (bi + 1) + '/' + batches.length + ' 批，每批约 ' + Math.round(SEG_BATCH_SEC / 60) + ' 分钟音频）';
        S.asr.progress = null;
        render();
      },
      onSettle: function (pos, res, err) {
        var bi = queue[pos];
        delete prepCache[bi];
        var kind = AsrPipeline.batchStatus(res, err);
        if (kind === 'error') {
          var msg = String(err && err.message || err);
          if (msg === STOP_ERR) return;      // 取消：已完成的照常提交，正在跑的静默收尾
          if (asrRunDiag) { asrRunDiag.segFailed++; if (!asrRunDiag.segErr) asrRunDiag.segErr = msg; }
          // 连续 3 批是同一种「重试也没用」的错（401/模型名错/余额不足）→ 立刻熔断，不再打剩下几十上百批
          if (!AsrPipeline.isRetryable(msg)) {
            segFailStreak++;
            if (segFailStreak >= 3 && !segFatal) segFatal = err;
          } else segFailStreak = 0;
          if (S.asr.chunks[bi]) S.asr.chunks[bi].state = 'fail';
          S.asr.done = bi + 1;
          resumeSafe = false;
          // 不把这批记成「已完成」——下次续传重试这批。
          try { SegResume.saveResume(GM_setValue, Date.now(), S.bvid || '', S.cid, url, bi, segsAll); } catch (eW) {}
          log('第 ' + (bi + 1) + ' 批转写失败（' + msg.slice(0, 100) + '），已跳过；断点停在这一批之前，下次会重跑');
          render();
          return;
        }
        if (kind === 'failed') {
          // v9.28：解码失败绝不能再按「空批也算已完成」写进断点——旧版会留下全完成零句子的坏断点，
          // 之后每次重试直接跳过全部批次，永远得到「转写结果为空」。
          if (asrRunDiag) { asrRunDiag.segFailed++; if (!asrRunDiag.segErr) asrRunDiag.segErr = (res && res.reason) || '音频分片解码失败'; }
          if (S.asr.chunks[bi]) S.asr.chunks[bi].state = 'fail';
          S.asr.done = bi + 1;
          resumeSafe = false;
          try { SegResume.saveResume(GM_setValue, Date.now(), S.bvid || '', S.cid, url, bi, segsAll); } catch (eW) {}
          log('第 ' + (bi + 1) + ' 批音频分片解码失败，已跳过；断点停在这一批之前，下次会重跑');
          render();
          return;
        }
        if (kind === 'silent') { asrSkipped++; if (asrRunDiag) asrRunDiag.segSilent++; }
        else if (res && res.segs && res.segs.length) segsAll = segsAll.concat(res.segs);
        if (S.asr.chunks[bi]) S.asr.chunks[bi].state = 'done';
        S.asr.done = bi + 1;
        S.asr.skipped = asrSkipped;
        S.asr.preview = segsAll.slice(-40);
        // v9.4：每批完成即落盘。增长式数组每批全量写一次（3 小时约百批、终稿约
        // 250KB，总量可接受），换来的是任何时刻中断都不丢已完成部分。
        // 空批（纯音乐段）也算已完成——没有内容可重做。
        if (resumeSafe) {
          try {
            if (!SegResume.saveResume(GM_setValue, Date.now(), S.bvid || '', S.cid, url, bi + 1, segsAll)) {
              log('断点数据超过大小上限，本轮不再保存断点（不影响本次转写）');
            }
          } catch (eW) { log('断点保存失败（不影响本次转写）', eW); }
          // v9.22：同一时刻记一条「任务进度」，跨视频/重开浏览器后还能找到它
          try {
            GM_setValue('bsr_task_v1', JSON.stringify({ bvid: S.bvid || '', cid: S.cid || '', title: S.title || document.title,
              url: location.href, done: bi + 1, total: S.asr.chunks.length, at: Date.now() }));
          } catch (eT) {}
        }
        render();
      }
    });

    if (segFatal) throw segFatal;   // 熔断：把真实错误交给上层（而不是继续跑完整轮再报空）
    // v9.28：全部失败时把真实原因抛给上层（上层会记录并走下一层兜底），不再默默返回空数组
    if (!segsAll.length && asrRunDiag && asrRunDiag.segFailed > 0) {
      throw new Error('分段转写没有产出：' + asrRunDiag.segFailed + '/' + batches.length + ' 批失败'
        + (asrRunDiag.segErr ? '（' + asrRunDiag.segErr + '）' : '') + '，已回落到整段解码 / 播放录制');
    }
    if (segsAll.length && asrRunDiag && asrRunDiag.segFailed > 0) {
      segsAll.incomplete = true;   // 有批次失败仍出稿：必须如实标记「字幕可能不完整」
      log('分段转写有 ' + asrRunDiag.segFailed + ' 批失败，字幕可能不完整');
    }
    if (asrSkipped) log('本轮跳过 ' + asrSkipped + ' 个静音批次（没有语音内容，不算漏转）');
    if (asrRetries) log('本轮发生 ' + asrRetries + ' 次网络重试（已全部补齐）');
    prepCache = {};

    // 只有整轮跑完才清断点。用户主动取消走的是 asrStop break，到不了这个判断，
    // 断点原样保留——那正是续传存在的意义。留一个「全部完成」的 stale 断点没有
    // 价值，还会让下次误判为可续传。
    if (!asrStop(S, myGen)) {
      try { SegResume.clearResume(GM_setValue); } catch (eC) {}
      try { GM_setValue('bsr_task_v1', ''); } catch (eT2) {}
    }
    if (segsAll.length && S.asr) S.asr.progress = 100;
    return segsAll;
  }

  // ===================== 播放录制兜底通道（decode 失败 / 超大音频自动启用） =====================
  // 原理：隐藏 audio 元素按倍速播放，captureStream 捕获其输出 → 同上下文实时重采样 16kHz 单声道
  // → 攒够一片就转写（时间戳 ×倍速还原真实时间）。内存 O(单片)，与视频总长无关，3 小时也能跑。
  var recRef = { audio: null, actx: null, url: '', unlockResolve: null, el: null, elMute: null, elSrc: null, workletReady: false };

  // AudioWorklet 抓音处理器：内联成字符串、用 Blob 加载，保持「单个油猴脚本」形态，不额外分发文件。
  // 它跑在音频独立线程，主线程再卡也不丢采样点（旧版 ScriptProcessor 跑在主线程，页面一卡就断一段声音）。
  var WORKLET_SRC = [
    'class BsrTap extends AudioWorkletProcessor {',
    '  constructor() {',
    '    super();',
    '    this.buf = new Float32Array(16384);',
    '    this.n = 0;',
    '    var self = this;',
    '    this.port.onmessage = function (e) {',
    '      if (e.data && e.data.flush && self.n > 0) { self.port.postMessage(self.buf.slice(0, self.n)); self.n = 0; }',
    '    };',
    '  }',
    '  process(inputs) {',
    '    var inp = inputs[0];',
    '    if (!inp || !inp.length || !inp[0]) return true;',
    '    var ch0 = inp[0];',
    '    var ch1 = inp.length > 1 ? inp[1] : null;',
    '    for (var i = 0; i < ch0.length; i++) {',
    '      this.buf[this.n++] = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];',
    '      if (this.n >= this.buf.length) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }',
    '    }',
    '    return true;',
    '  }',
    '}',
    'registerProcessor("bsr-tap", BsrTap);'
  ].join('\n');
  function stopRecorder(elMode, restoreFn) {
    var r = recRef;
    if (elMode) {
      // 借来的播放器：只摘事件、恢复原状、解除静音。
      // 绝不能碰 r.el.src（那是页面播放器的流）也不能 close 音频图——
      // 元素只能被接管一次，图关了用户视频就永久哑了，下次转写也没法再录。
      try { if (r.el) { r.el.onended = null; r.el.onpause = null; } } catch (e) {}
      if (restoreFn) { try { restoreFn(); } catch (eR) {} }
      try { if (r.elMute && r.actx && r.actx.state !== 'closed') r.elMute.gain.setTargetAtTime(1, r.actx.currentTime, 0.15); } catch (eM) {}
      r.el = null; r.elMute = null;
      if (r.unlockResolve) { var u2 = r.unlockResolve; r.unlockResolve = null; u2(); }
      return;
    }
    try { if (r.audio) { r.audio.onended = null; r.audio.onpause = null; r.audio.pause(); try { r.audio.src = ''; } catch (e) {} } } catch (e) {}
    try { if (r.actx) { r.actx.close(); } } catch (e) {}
    if (r.url) { try { URL.revokeObjectURL(r.url); } catch (e) {} }
    if (r.unlockResolve) { var u = r.unlockResolve; r.unlockResolve = null; u(); }
    r.audio = null; r.actx = null; r.url = ''; r.workletReady = false;
  }
  function pcm16kToWav(mono16k) {
    if (!mono16k || !mono16k.length) return null;
    var fake = { sampleRate: 16000, length: mono16k.length, getChannelData: function () { return mono16k; } };
    return wavFromBuffer(fake);
  }

  // 播放录制：三种入口共用同一条管线 ——
  // ① blob（B 站/通用站：下载到的音频文件）
  // ② opts.el（YouTube：页面播放器本身。音频是带签名分片流取不下来，但元素在播，抓它）
  // 元素模式的两个坑都实测过：
  //   · createMediaElementSource 每个元素只能被一个 AudioContext 接管一次 → ctx 必须复用，不能每次关；
  //   · 接管之后元素的出声永远走这张音频图 → 录完把静音增益渐变回 1，用户还能继续看视频，而不是永久哑巴。
  async function recorderAsr(S, blob, opts) {
    var myGen = asrGen;
    if (asrStop(S, myGen)) return [];
    var RATE = Math.max(1, Math.min(16, SETTINGS.asrPlayRate || 4));
    var chunkSecOrig = Math.min((SETTINGS.asrChunkMin || 10) * 60, 720); // 单片原时长 ≤12min，wav 体积受控
    var segsAll = [];
    var elMode = !!(opts && opts.el);

    var Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) { throw new Error('当前浏览器不支持 Web Audio，无法转写'); }
    // 元素模式复用上次那张图（元素只能接管一次）；blob 模式每次新建、用完即关
    var ctx = (elMode && recRef.actx && recRef.actx.state !== 'closed') ? recRef.actx : new Ctor();
    recRef.actx = ctx;
    // 保险：AudioContext 可能因浏览器自动播放策略处于 suspended，那样音频图不推进、一个采样点都收不到
    if (ctx.state === 'suspended') { try { await ctx.resume(); } catch (eRs) {} }

    var audio, restoreFn = null;
    var savedState = null;
    if (elMode) {
      audio = opts.el;
      recRef.el = audio;
      // 记住用户原来的位置 / 倍速 / 静音态，录完恢复——这是「借」用户的播放器，不是抢
      savedState = { t: audio.currentTime || 0, paused: audio.paused, rate: audio.playbackRate || 1, muted: audio.muted };
      restoreFn = function () {
        try { audio.playbackRate = savedState.rate; } catch (eR1) {}
        try { audio.muted = savedState.muted; } catch (eR2) {}
        try { if (isFinite(savedState.t) && savedState.t > 0) audio.currentTime = savedState.t; } catch (eR3) {}
        if (!savedState.paused) { try { audio.play().catch(function () {}); } catch (eR4) {} }
      };
    } else {
      audio = new Audio();
      recRef.audio = audio;
      audio.preload = 'auto';
      recRef.url = URL.createObjectURL(blob);
      audio.src = recRef.url;
    }

    var totalDur = elMode
      ? (audio.duration > 0 ? audio.duration : 0)
      : await new Promise(function (res) {
          var t = setTimeout(function () { res(audio.duration || 0); }, 8000);
          audio.onloadedmetadata = function () { clearTimeout(t); res(audio.duration || 0); };
          audio.onerror = function () { clearTimeout(t); res(0); };
        });
    if (!(totalDur > 0)) { stopRecorder(elMode, restoreFn); throw new Error('播放器无法读取该音频（格式不受支持或文件损坏）'); }
    if (asrStop(S, myGen)) { stopRecorder(elMode, restoreFn); return []; }
    // v8.2.0 三处升级：①改用 createMediaElementSource 接管音频输出（数据直接进 Web Audio 图，比 captureStream 稳）
    // ②末端接一个增益 0 的节点 —— 播放照常推进，扬声器一声不出（不会再听到倍速怪声）
    // ③抓数据从 ScriptProcessor 换成 AudioWorklet（音频独立线程，页面卡顿也不丢帧），老浏览器自动退回旧写法
    var srcNode = null;
    try { srcNode = ctx.createMediaElementSource(audio); } catch (eMe) { srcNode = null; }
    if (!srcNode && elMode) {
      // 元素已被上一次转写接管过（同一元素只能接管一次）：srcNode 走缓存，而不是报错赶走用户
      try { srcNode = recRef.elSrc && recRef.elSrc.get(audio) ? recRef.elSrc.get(audio) : null; } catch (eG) { srcNode = null; }
      if (!srcNode) { stopRecorder(elMode, restoreFn); throw new Error('该页面播放器已被占用（可能是别的扩展接管了音频），无法录制转写'); }
    }
    if (!srcNode) {
      if (typeof audio.captureStream !== 'function' && typeof audio.mozCaptureStream !== 'function' && typeof audio.msCaptureStream !== 'function') {
        stopRecorder(elMode, restoreFn); throw new Error('当前浏览器不支持音频抓取（播放录制兜底），请用最新 Chrome / Edge');
      }
      // 这条路上元素的输出没被 Web Audio 接管，图内的静音节点管不到它 → 必须直接把元素音量关掉
      audio.volume = 0;
      var stream = audio.captureStream ? audio.captureStream() : (audio.mozCaptureStream ? audio.mozCaptureStream() : audio.msCaptureStream());
      srcNode = ctx.createMediaStreamSource(stream);
    }
    if (elMode) {
      if (!recRef.elSrc) recRef.elSrc = new Map();
      try { recRef.elSrc.set(audio, srcNode); } catch (eS) {}
    }
    var muteNode = ctx.createGain();
    muteNode.gain.value = 0;              // ← 静音：播放推进、数据照抓，耳朵听不到
    srcNode.connect(muteNode);
    muteNode.connect(ctx.destination);    // 必须接到出口，浏览器才持续解码、播放位置才推进
    if (elMode) recRef.elMute = muteNode; // 录完把增益渐变回 1，元素继续出声（不能 close 图，元素只能接管一次）
    var proc = null;

    var inRate = ctx.sampleRate || 48000;
    var ratio = inRate / 16000;
    if (ratio < 1) ratio = 1;

    var inTotal = 0, gOut = 0, monoIn = new Float32Array(16384);
    var outParts = [], outLen = 0, outBlk = null, outBlkN = 0;
    var sliceAt = Math.max(16000, Math.round(chunkSecOrig / RATE * 16000 * 0.98)); // 攒到该样本数切一片
    var cursorOrig = 0, lastUi = 0, naturalEnd = false, stopNow = false, pending = [], consumerPromise = null, consumerErr = null;
    var pauseGate = false;   // 背压闸门：切片积压时暂停播放，等转写完再继续（内存不涨）
    var playedToEnd = false; // 是否真的播到音频结尾（决定要不要做时间轴对账）
    // 元素模式（YouTube）专属：前贴/中插广告不能混进字幕。广告期间丢弃 PCM 并记下时长，
    // 之后所有切片的起点补上这段 gap——字幕时间轴才不会整体偏后。
    var adGap = 0, adMark = -1, adActive = false;
    // 元素模式的起点是「录制开始那一刻的播放位置」，不是 0——
    // blob 模式录的是完整文件（天然从 0 开始），借来的播放器是从用户正在看的位置接着录的。
    // 少了这条修正，转出的字幕会整体偏后（偏移 = 开始录制时视频已播的秒数）。
    var recStart = elMode ? (audio.currentTime || 0) : 0;

    // 背压复位：切片消化到 ≤1 片就恢复播放（audio.play() 返回 Promise，必须接住拒绝）
    function maybeResume() {
      if (pauseGate && pending.length <= 1 && !naturalEnd) {
        pauseGate = false;
        audio.play().catch(function () {});
      }
    }

    function takeSlice() {
      if (!outLen) return;
      var total = outLen;
      var merged = new Float32Array(total);
      var o = 0;
      for (var i = 0; i < outParts.length; i++) { merged.set(outParts[i], o); o += outParts[i].length; }
      var wavDurSec = total / 16000;
      pending.push({ samples: merged, startOrig: recStart + cursorOrig + adGap, wavDur: wavDurSec, kk: RATE });
      cursorOrig += wavDurSec * RATE;
      outParts = []; outLen = 0; outBlk = null; outBlkN = 0;
    }

    // 统一的「收货」入口：ch0/ch1 是一个数据块里的左右声道（单声道时 ch1 传 null）
    function feedPcm(ch0, ch1) {
      if (adActive) return;   // 广告段丢弃：广告里的口播绝不能混进字幕（gap 由主循环记账）
      try {
        var n = ch0.length;
        if (n !== monoIn.length) monoIn = new Float32Array(n);
        for (var i = 0; i < n; i++) monoIn[i] = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];
        var localStart = inTotal;
        inTotal += n;
        if (!outBlk) outBlk = new Float32Array(Math.ceil(n / ratio) + 4);
        outBlkN = 0;
        while (true) {
          var pos = gOut * ratio;
          if (pos >= inTotal) break;
          var idx = Math.floor(pos) - localStart;
          if (idx < 0) { gOut++; continue; }
          if (idx >= n) break;
          outBlk[outBlkN++] = monoIn[idx];
          gOut++;
        }
        if (outBlkN) { outParts.push(outBlk.subarray(0, outBlkN)); outLen += outBlkN; outBlk = null; }
        if (outLen >= sliceAt) takeSlice();
        // 低频刷新 UI 进度（0.5 秒一次，比旧版 0.8 秒更跟手，也不至于拖慢主线程）
        var now2 = performance.now();
        if (now2 - lastUi > 500 && S.asr) {
          lastUi = now2;
          var ct = audio.currentTime || 0;
          var span = elMode ? Math.max(1, totalDur - recStart) : totalDur;
          S.asr.progress = Math.max(0, Math.min(100, Math.round((ct - recStart) / span * 100)));
          S.asr.playedSec = ct;
          render();
        }
      } catch (e) { log('录制回调异常', e); }
    }

    // 优先装 AudioWorklet（音频线程，页面卡顿不丢数据）；不支持就退回 ScriptProcessor（老写法）
    var tapReady = false, tapNode = null;
    if (ctx.audioWorklet && typeof AudioWorkletNode === 'function') {
      try {
        if (!recRef.workletReady) {
          var wUrl = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
          try { await ctx.audioWorklet.addModule(wUrl); }
          finally { try { URL.revokeObjectURL(wUrl); } catch (eU) {} }
          recRef.workletReady = true;   // 同一张音频图上 addModule 一次就够，第二次转写不再重复装
        }
        tapNode = new AudioWorkletNode(ctx, 'bsr-tap');
        tapNode.port.onmessage = function (ev) { feedPcm(ev.data, null); };
        srcNode.connect(tapNode);
        tapNode.connect(muteNode);   // 接在静音节点上游，保证它处于「活」的音频路径上
        tapReady = true;
        log('抓音通道：AudioWorklet（不丢帧）');
      } catch (eW) { log('AudioWorklet 不可用，退回 ScriptProcessor', eW); }
    }
    if (!tapReady) {
      try {
        proc = ctx.createScriptProcessor(16384, 2, 1);
        proc.onaudioprocess = function (ev) {
          var ch0 = ev.inputBuffer.getChannelData(0);
          var ch1 = ev.inputBuffer.numberOfChannels > 1 ? ev.inputBuffer.getChannelData(1) : null;
          feedPcm(ch0, ch1);
        };
        srcNode.connect(proc);
        proc.connect(ctx.destination);
        log('抓音通道：ScriptProcessor（老写法）');
      } catch (eP) { log('ScriptProcessor 也不可用', eP); }
    }

    // 串行转写消费者
    consumerPromise = (async function () {
      try {
        while (true) {
          if (asrStop(S, myGen)) break;
          if (!pending.length) { if (stopNow) break; await sleep(120); continue; }
          // 背压：待转写切片积压 ≥3 片就先暂停播放，等转写完再继续（防长视频内存一路上涨）
          if (pending.length >= 3 && !pauseGate && !naturalEnd) {
            pauseGate = true;
            try { audio.pause(); } catch (eB) {}
          }
          var c = pending.shift();
          if (!c || c.samples.length < 8000) { maybeResume(); continue; }   // <0.5s 忽略（也不能漏掉背压复位）
          if (asrStop(S, myGen)) break;
          S.asr.phase = '🎙 播放录制转写（' + RATE + ' 倍速）'; S.asr.progress = null;
          render();
          var wav = pcm16kToWav(c.samples);
          var txt = null;
          try {
            txt = await transcribeWav(wav, 'rec.wav');
          } catch (e) {
            if (asrStop(S, myGen)) break;   // 取消/切视频：本片丢弃
            if (/(size|large|exceed|limit|too\s+(big|long)|文件大小|过大|过长)/i.test(e.message) && c.samples.length > 16000 * 60) {
              try {
                var halfN = Math.floor(c.samples.length / 2);
                var segX = await transcribeWav(pcm16kToWav(c.samples.subarray(0, halfN)), 'rec.wav');
                var segY = await transcribeWav(pcm16kToWav(c.samples.subarray(halfN)), 'rec.wav');
                // 先各自剥出文本再拼：两份 JSON 直接连起来是非法 JSON，会整段变成「没拿到文字」
                txt = extractAsrText(segX) + '\n' + extractAsrText(segY);
              } catch (e2) {
                if (asrStop(S, myGen)) break;
                throw e2;
              }
            } else throw e;
          }
          // 网络返回后再查一次取消/切视频：被丢弃的切片绝不混入结果、不刷新 UI
          if (asrStop(S, myGen)) break;
          // 0 基窗口：起点与倍速缩放由下面统一施加
          var segs = asrToSegments(txt, 0, c.wavDur);
          segs.forEach(function (s) { s.from = c.startOrig + s.from * c.kk; s.to = c.startOrig + s.to * c.kk; });
          segsAll = segsAll.concat(segs);
          S.asr.done = (S.asr.done || 0) + 1;
          S.asr.total = Math.max(S.asr.total || 1, S.asr.done);
          // 实时字幕流：把刚转好的几句挂到界面上，边转边长（3 小时也看得见进展）
          S.asr.preview = segsAll.slice(-40);
          maybeResume();
          render();
        }
      } catch (e) {
        // 记录真实失败原因，交给主流程提示（不静默吞掉半截结果）
        consumerErr = e;
        log('录制转写消费者异常', e);
      } finally {
        // 关键兜底：消费者无论怎么退出，都必须解除背压。
        // 否则 audio 会被永久暂停，而主等待循环看到 pauseGate 就一直不累计停滞 → 死锁。
        if (pauseGate) { pauseGate = false; audio.play().catch(function () {}); }
      }
    })();

    // 启动播放（处理自动播放拦截：给一个解锁按钮）
    audio.playbackRate = RATE;
    try {
      await audio.play();
    } catch (e) {
      if (asrStop(S, myGen)) { stopRecorder(elMode, restoreFn); return []; }
      if (!/NotAllowed|play\(\)|autoplay/i.test(String(e && e.message || e))) throw e;
      S.asr.unlock = true; S.asr.phase = '🔇 浏览器拦截自动播放，请点击「解锁播放并继续」'; render();
      await new Promise(function (res) {
        recRef.unlockResolve = res;
        var iv = setInterval(function () {
          if (asrStop(S, myGen)) { clearInterval(iv); if (recRef.unlockResolve === res) recRef.unlockResolve = null; res(); }
        }, 200);
      });
      if (asrStop(S, myGen)) { stopRecorder(elMode, restoreFn); return []; }
    }

    // v8.2.0：播放全程静音（增益 0），只让播放位置往前推进，扬声器不出声
    S.asr.phase = '🎧 静音播放录制中（' + RATE + ' 倍速，约 ' + Math.max(1, Math.round(totalDur / RATE / 60)) + ' 分钟，无声音，可最小化本页）';
    S.asr.muted = true;
    S.asr.total = Math.max(1, Math.ceil(totalDur / chunkSecOrig)); S.asr.done = 0;
    S.asr.stage = 'record';
    render();

    // 等播放结束或用户取消（含停滞/意外暂停兜底，避免任何路径永久挂起）
    await new Promise(function (res) {
      var lastT = -1, stallN = 0, lastBufEnd = 0;
      audio.onended = function () { naturalEnd = true; res(); };
      audio.onpause = function () {
        // 意外暂停（非取消、非自然结束）：尝试自动恢复一次
        if (asrStop(S, myGen)) return;
        if (pauseGate) return;   // 背压主动暂停，不属于意外，让它停着
        if (naturalEnd || audio.ended) return;
        setTimeout(function () { audio.play().catch(function () {}); }, 0);
      };
      var iv = setInterval(function () {
        if (asrStop(S, myGen)) { clearInterval(iv); res(); return; }
        if (naturalEnd) { clearInterval(iv); res(); return; }
        var t = audio.currentTime;
        if (audio.ended || t >= totalDur - 0.1) { playedToEnd = true; naturalEnd = true; clearInterval(iv); res(); return; }
        // 元素模式（YouTube）专属：盯广告 + 钉倍速。
        // 广告期间 .ad-showing 挂在页面上，这期间的 PCM 全部丢弃、时长记进 gap；
        // 广告结束/清晰度切换时播放器可能偷偷把倍速改回去，每 250ms 校一次。
        if (elMode) {
          var adNow = false;
          try { adNow = !!(document.querySelector('.ad-showing')); } catch (eA) {}
          if (adNow && adMark < 0) { adMark = t; adActive = true; }
          else if (!adNow && adMark >= 0) { adGap += Math.max(0, t - adMark); adMark = -1; adActive = false; }
          if (audio.playbackRate !== RATE) { try { audio.playbackRate = RATE; } catch (eR2) {} }
        }
        // v8.2.0 防「误判收工」：旧版只认「播放位置 5 秒不动」就判定放完了，
        // 3 小时长音频一次缓冲抖动就被提前截断（这是 3H 只转出开头一截的主因之一）。
        // 新版看两层：位置在动，或缓冲末尾还在往前长 / 还没缓冲够，都算「在推进」；
        // 位置与缓冲同时停住 20 秒（80 次 × 250ms）才认定卡死收尾。
        var bufEnd = 0;
        try { if (audio.buffered && audio.buffered.length) bufEnd = audio.buffered.end(audio.buffered.length - 1); } catch (eB) {}
        var moving = Math.abs(t - lastT) >= 0.01;
        var buffering = (bufEnd > lastBufEnd + 0.05) || (audio.readyState < 3);
        if (pauseGate || moving || buffering) stallN = 0; else stallN++;
        lastT = t; lastBufEnd = bufEnd;
        if (stallN >= 80) { naturalEnd = true; clearInterval(iv); res(); }
      }, 250);
    });
    // AudioWorklet 最后一块不满 16384 的缓冲要显式冲出来，否则结尾最多丢 0.34 秒
    if (tapNode && tapNode.port) {
      try { tapNode.port.postMessage({ flush: true }); await sleep(150); } catch (eFl) {}
    }
    try { if (proc) proc.disconnect(); if (srcNode) srcNode.disconnect(); } catch (e) {}
    takeSlice();   // 收尾：不足一片的剩余音频
    stopNow = true;
    await consumerPromise;
    if (consumerErr && !asrStop(S, myGen)) {
      toast('⚠ 播放录制中途出错（' + (consumerErr.message || consumerErr) + '），已保留成功转写部分');
    }
    // 对账：只有「确实播到结尾」才纠正倍速带来的整体偏差。
    // 中途停滞/异常收尾时 cursorOrig 明显小于总长，这时缩放会把半截字幕拉满整条时间轴，
    // 变成越往后越对不上的假时间轴——那种情况保持原样，并标记不完整供界面提示。
    if (!playedToEnd && segsAll.length && totalDur > 0 && cursorOrig < totalDur * 0.9) {
      segsAll.incomplete = true;
      log('录制提前收尾：已转 ' + Math.round(cursorOrig) + 's / 共 ' + Math.round(totalDur) + 's，标记为不完整');
    }
    // 元素模式不许做这个对账：它从「用户正在看的位置」开始录，cursorOrig 只覆盖尾部内容，
    // 拿 totalDur / cursorOrig 缩放会把时间轴整体拉长（真机实测：213s 视频从 t≈13s 录，被放大 6.5%）。
    // 对账只对「从 0 录到尾」的 blob 模式成立。
    if (!elMode && naturalEnd && playedToEnd && segsAll.length && cursorOrig > totalDur * 0.5 && Math.abs(totalDur / cursorOrig - 1) > 0.05) {
      var scale = totalDur / cursorOrig;
      log('录制时间轴对账修正 ×' + scale.toFixed(3));
      segsAll.forEach(function (s) { s.from = Math.min(totalDur, s.from * scale); s.to = Math.min(totalDur, s.to * scale); });
    }
    // 元素模式：把用户播放器还回去（位置/倍速/播放态），并解除静音——
    // 音频图不能关（元素只能接管一次），只能把增益渐变回 1 让它继续出声。
    if (elMode && adMark >= 0) { adGap += Math.max(0, (audio.currentTime || 0) - adMark); adMark = -1; }
    stopRecorder(elMode, restoreFn);
    return segsAll;
  }

  var aiTruncated = false;   // 最近一次 AI 对话是否因模型长度上限被截断（译文会悄悄少几行，必须报给用户）
  function aiChat(prompt) {
    return new Promise(function (resolve, reject) {
      GM_xmlhttpRequest({
        method: 'POST',
        url: aiUrl('chat'),
        headers: Object.assign({ 'Content-Type': 'application/json' }, aiAuthHeader()),
        // max_tokens 必带：不带就是听凭模型默认上限，译文被截断后我们只能眼睁睁少给几行
        data: JSON.stringify({ model: SETTINGS.translateModel, messages: [{ role: 'user', content: prompt }], temperature: 0.2, max_tokens: 8192 }),
        timeout: 180000,
        onload: function (r) {
          if (r.status >= 200 && r.status < 300) {
            try {
              var d = JSON.parse(r.responseText);
              if (d.choices && d.choices[0] && d.choices[0].message) {
                // finish_reason=length = 真的写到上限被砍断了，不是模型自己收的尾
                if (d.choices[0].finish_reason === 'length') aiTruncated = true;
                resolve(d.choices[0].message.content || '');
              }
              else reject(new Error('翻译响应异常'));
            } catch (e) { reject(new Error('翻译响应解析失败')); }
          } else reject(new Error('翻译 HTTP ' + r.status + ' ' + String(r.responseText || '').slice(0, 160)));
        },
        onerror: function () { reject(new Error('翻译网络错误')); },
        ontimeout: function () { reject(new Error('翻译超时')); }
      });
    });
  }
  function parseTranslations(text, expected) {
    var arr = null;
    var m = String(text).match(/\[[\s\S]*\]/);
    if (m) { try { arr = JSON.parse(m[0]); } catch (e) {} }
    if (!Array.isArray(arr)) {
      arr = String(text).split(/\r?\n/).map(function (l) { return l.trim(); })
        .filter(function (l) { return l && l.indexOf('```') !== 0; })
        .map(function (c) { return { content: c }; });
    }
    return arr.slice(0, expected).map(function (x, i) {
      return { from: isFinite(x.from) ? x.from : 0, to: isFinite(x.to) ? x.to : 0, content: String(x.content == null ? '' : x.content).trim() };
    });
  }
  async function translateBody(body) {
    var myGen = asrGen;
    if (!SETTINGS.aiKey) throw new Error('翻译需要配置 AI API Key（⚙ 设置 → 选厂商并填入 Key）');
    var targetName = LANG_NAMES[SETTINGS.translateTo] || SETTINGS.translateTo;
    var out = [], BATCH = 120;
    aiTruncated = false;
    for (var i = 0; i < body.length; i += BATCH) {
      if (asrStop(state, myGen)) break;
      var batch = body.slice(i, i + BATCH);
      var prompt = '你是专业字幕翻译。把下面 JSON 数组里每条 content 翻译成' + targetName + '，要求：1) from/to 字段原样保留；2) 只翻译 content，不增删条目；3) 直接输出 JSON 数组，不要任何多余文字。\n' +
        JSON.stringify(batch.map(function (x) { return { from: x.from, to: x.to, content: x.content }; }));
      var resp = await aiChat(prompt);
      if (state.asr) { state.asr.done = Math.floor(i / BATCH) + 1; render(); }
      var arr = parseTranslations(resp, batch.length);
      var got = 0;
      arr.forEach(function (x, k) {
        if (!x.content) return;
        got++;
        out.push({ from: batch[k].from, to: batch[k].to, content: x.content });
      });
      // 少给就是少给了，不能装作翻译完了。截断 / 条数不符都要当场说出来。
      if (got < batch.length) {
        toast('⚠ 第 ' + (Math.floor(i / BATCH) + 1) + ' 批只译回 ' + got + '/' + batch.length + ' 条'
          + (aiTruncated ? '（被模型长度上限截断，可减少一次处理的条数或换上下文更长的模型）' : '（可重试本视频）'));
      }
    }
    if (aiTruncated) toast('⚠ 译文被模型长度限制截断，建议减少一次处理的条数或换上下文更长的模型');
    return out.length ? out : null;
  }

  // ===================== v9.2 转写质量增强（transcript-quality 模块接线） =====================
  // 幂等：同一份 body 只处理一次（__polished 标记），render() 反复调用不会二次断句。
  // 免费三层里的第二层「事后增强」：标点恢复 + 碎句合并成自然段 + 相邻重复行去除
  // （B站滚动自动字幕每条 cue 都带上一句尾巴，不去重会满篇重复）。
  function maybePolish(body) {
    if (!SETTINGS.polishOn || !body || !body.length || body.__polished) return body;
    try {
      var polished = TranscriptQuality.polishBody(body);
      if (polished && polished.length) {
        polished.incomplete = body.incomplete;   // 保留完整性标记，别被增强冲掉
        polished.__polished = true;
        return polished;
      }
    } catch (e) { log('字幕增强失败，保留原文', e); }
    body.__polished = true;   // 失败也要打标：避免每次渲染都重试烧 CPU
    return body;
  }

  // v9.2 第三层（付费·默认关）：LLM 轻量纠错。只改错别字/同音字/专有名词，
  // 严禁改句式——parseCorrectionResponse 会用条目数与顺序做硬校验，LLM 想夹带私货
  // （概括/删减/改序）直接整批拒绝。热词已把视频自身元数据喂给它当参照。
  async function runLlmCorrect() {
    if (!state.body || !state.body.length) { toast('请先获取字幕'); return; }
    if (!SETTINGS.aiKey) { toast('LLM 纠错需要 AI API Key（⚙ 设置 → 选厂商并填入 Key）'); return; }
    var myGen = asrGen;
    state.loading = true; state.err = '';
    state.asr = { phase: 'LLM 纠错', stage: 'transcribe', done: 0, total: Math.max(1, Math.ceil(state.body.length / 120)), cancel: false, progress: null, t0: Date.now() };
    render();
    try {
      var meta = { title: state.title, author: state.up, desc: state.desc, category: state.category, tags: state.tags };
      var BATCH = 120, out = [], changeCount = 0;
      for (var i = 0; i < state.body.length; i += BATCH) {
        if (asrStop(state, myGen)) break;
        var batch = state.body.slice(i, i + BATCH);
        var prompt = TranscriptQuality.buildCorrectionPrompt(batch, meta, SETTINGS.customHotwords || '');
        var resp = await aiChat(prompt);
        var result = TranscriptQuality.parseCorrectionResponse(resp, batch);   // 条目数/顺序不符会 throw，整批拒绝
        out = out.concat(result.body);
        changeCount += (result.changes || []).length;
        state.asr.done = Math.floor(i / BATCH) + 1;
        render();
      }
      if (asrStop(state, myGen)) { state.asr = null; state.loading = false; render(); return; }
      if (!out.length) throw new Error('纠错结果为空');
      out.__polished = true;
      out.incomplete = state.body.incomplete;
      state.body = out;
      state.lan = (state.lan || '字幕') + ' · 已纠错';
      state.asr = null; state.loading = false; render();
      toast('纠错完成：' + out.length + ' 句，修正 ' + changeCount + ' 处（只改错字，未改句式）');
      notifyDone('字幕纠错完成', (state.title || '视频') + ' · 修正 ' + changeCount + ' 处');
    } catch (e) {
      log(e);
      if (asrStop(state, myGen)) { state.asr = null; state.loading = false; render(); return; }
      state.err = 'LLM 纠错失败：' + e.message + '（已保留原字幕，未做任何改动）';
      state.asr = null; state.loading = false; render();
    }
  }

  // ===================== v9.2 双形态导出 =====================
  // 「AI 纯文本」：剥掉时间戳——给 AI 总结用（时间戳对模型是噪音，且会漂移 ±20 秒）；
  // 「章节锚点稿」：保留章节级时间锚点——给人阅读/跳转用（精确到句的时间轴没人看）。
  /**
   * v9.6 导出动作统一出口。
   *
   * 旧实现 copyText() 和 download() 连着调：用户只想把文字复制走，却被硬塞一个 .txt 下载，
   * 下载栏堆满临时文件还得自己清。现在按设置的 exportMode 分派，默认只复制。
   */
  function emitExport(baseName, text) {
    if (!text) { toast('没有可导出的内容'); return; }
    var mode = SETTINGS.exportMode || 'copy';
    if (mode === 'copy' || mode === 'both') copyText(text);
    if (mode === 'download' || mode === 'both') download(safeName(baseName) + '.txt', '\uFEFF' + text);
    if (mode === 'download') toast('已下载 ' + safeName(baseName) + '.txt');
  }
  function exportAiText() {
    if (!state.body) { toast('请先获取字幕'); return; }
    emitExport(viewState().title + '_AI纯文本', TranscriptQuality.bodyToAiText(activeBody() || []));
  }
  function exportAnchored() {
    if (!state.body) { toast('请先获取字幕'); return; }
    emitExport(viewState().title + '_章节锚点稿', TranscriptQuality.bodyToAnchoredText(activeBody() || [], { gapSec: 300 }));
  }

  // ===================== v9.2 搜索筛选 Tab（search-filter + candidate-scorer 接线） =====================
  var search = { loading: false, err: '', items: [], platform: SETTINGS.searchPlatform, keyword: '', order: 'totalrank', minPlay: 0, nativeOnly: false, expanded: -1, direct: null,
    parts: [], partBusy: 0, partErr: {}, partDone: {}, curPage: 0 };   // v9.23：分 P 列表、正在取的 P、失败原因、已取任务 id、当前 P
  function fmtCount(n) {
    n = Number(n) || 0;
    if (n >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, '') + ' 亿';
    if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + ' 万';
    return String(n);
  }
  function fmtDurSec(s) {
    s = Math.round(Number(s) || 0);
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(sec).padStart(2, '0');
  }
  // v9.17：从任意输入里认出 BV 号（支持纯 BV、完整链接、带参数分享文案）
  function extractBvid(text) {
    var m = String(text || '').match(/BV[0-9A-Za-z]{10}/);
    return m ? m[0] : '';
  }
  function openDirect() {
    var d = search.direct;
    if (!d) return;
    if (d.multi) { toast('点列表里任意一行，复制该 P 的标题与链接'); return; }   // 多 P：用列表行
    if (d.jump) { pendingAutoBvid = d.bvid; toast('正在打开 ' + d.bvid + '，到达后自动解析'); location.href = d.url; return; }
    if (state.bvid === d.bvid) { toast('当前就是该视频，开始解析…'); getSubtitles(); return; }
    remoteGrab(d.bvid);
  }

  // v9.20 远程直取：不离开当前页，直接走接口把字幕取回来存进历史结果。
  // v9.21 多 P：先把分 P 列出来，点哪个取哪个——不并发，避免一口气打几十个接口被风控。
  var remoteBusy = false;
  var REMOTE_REF = 'https://www.bilibili.com/';

  async function grabPart(bv, pg, meta) {
    if (remoteBusy) { toast('正在获取，请稍候'); return; }
    remoteBusy = true;
    search.loading = true;
    search.partBusy = pg.page || 1;
    render();
    try {
      await getWbiKeys();
      var q = function () { return wbiQuery({ cid: pg.cid, bvid: bv, isGaiaAvoided: true }); };
      var d = JSON.parse(await gx('https://api.bilibili.com/x/player/wbi/v2?' + q(), { timeout: 10000, retries: 1, referer: REMOTE_REF }));
      if (d.code !== 0) {
        await getWbiKeys(true);
        d = JSON.parse(await gx('https://api.bilibili.com/x/player/wbi/v2?' + q(), { timeout: 10000, retries: 1, referer: REMOTE_REF }));
      }
      if (d.code === -101) throw new Error('需要登录 B 站才能读字幕');
      if (d.code !== 0) throw new Error('字幕接口返回 ' + d.code);

      var root = (d.data && d.data.subtitle) || {};
      var list = (root.subtitles || []).filter(function (s) { return s && s.subtitle_url; });
      if (!list.length) throw new Error('这个 P 没有现成字幕');

      var cand = list.map(function (s) {
        var u = s.subtitle_url;
        return { lan: s.lan || '', lan_doc: s.lan_doc || s.lan || '', ai: /^ai-|^asr-/i.test(s.lan || ''), url: u.indexOf('http') === 0 ? u : 'https:' + u };
      }).sort(function (a, b) { return langScore(a) - langScore(b); });
      var pick = cand[0];
      var raw = JSON.parse(await gx(pick.url, { timeout: 30000, retries: 1, referer: REMOTE_REF }));
      var body = mergeBodies([raw]);
      if (!body || !body.length) throw new Error('字幕内容为空');
      body.incomplete = checkIntegrity(body, Number(pg.duration) || 0);
      body = maybePolish(body);

      var page = pg.page || 1;
      var id = newJobId();
      pushHistory({ id: id, bvid: bv, url: 'https://www.bilibili.com/video/' + bv + (page > 1 ? '?p=' + page : ''),
        title: meta.title, pageTitle: pg.part || '', up: meta.up,
        lan: pick.lan_doc || pick.lan, body: body, createdAt: Date.now(), source: '远程直取',
        page: page, totalPages: meta.total });
      search.partDone[page] = id;
      if (meta.total <= 1) {
        search.direct = null;
        search.parts = [];
      }
      // 多 P 时保留分 P 列表：回到「BV 直取」还能接着点别的 P，
      // 已取过的行按钮会变成「📋 复制」，点一下就复制这一 P。
      search.err = '';
      viewingJobId = id;
      var tabSub = document.querySelector('#bsr-root .bsr-tab[data-tab="sub"]');
      if (tabSub) tabSub.click();
      toast('已取到 ' + (meta.total > 1 ? 'P' + page + ' ' : '') + '字幕：' + (pg.part || meta.title)
        + (meta.total > 1 ? ' · 回「BV 直取」可继续取其它 P' : ' · 可在右侧复制'));
    } catch (e) {
      log('远程直取失败', e);
      var msg = (e && e.message) || '网络异常';
      if (meta.total > 1) {
        // 多 P：只标这一 P 失败，列表保留，别的 P 照常能点
        search.partErr[pg.page || 1] = msg;
        // 失败也留一条「分P信息」：历史里至少能看到这个 P 和它的链接
        pushHistory({ id: newJobId(), bvid: bv,
          url: 'https://www.bilibili.com/video/' + bv + '?p=' + (pg.page || 1),
          title: meta.title, pageTitle: pg.part || '', up: meta.up, lan: '', body: [],
          createdAt: Date.now(), source: '分P信息', page: pg.page || 1, totalPages: meta.total });
        toast('P' + (pg.page || 1) + ' 取不到：' + msg);
      } else {
        search.err = '远程取不到：' + msg + '。可点下方卡片打开视频页再取。';
        search.direct = { bvid: bv, url: 'https://www.bilibili.com/video/' + bv, jump: true };
      }
    } finally {
      remoteBusy = false;
      search.loading = false;
      search.partBusy = 0;
      render();
    }
  }

  async function remoteGrab(bv) {
    if (remoteBusy) { toast('正在远程获取，请稍候'); return; }
    remoteBusy = true;
    search.loading = true;
    search.items = [];
    search.err = '';
    search.parts = [];
    search.partErr = {};
    search.direct = { bvid: bv, url: 'https://www.bilibili.com/video/' + bv };
    render();
    var pl, vdd, meta;
    try {
      pl = JSON.parse(await gx('https://api.bilibili.com/x/player/pagelist?bvid=' + bv, { timeout: 8000, retries: 1, referer: REMOTE_REF }));
      if (pl.code !== 0 || !pl.data || !pl.data.length) throw new Error('视频不存在、已删除，或 BV 号有误');
      var vd = JSON.parse(await gx('https://api.bilibili.com/x/web-interface/view?bvid=' + bv, { timeout: 8000, retries: 1, referer: REMOTE_REF }));
      vdd = (vd.code === 0 && vd.data) ? vd.data : {};
      meta = { title: vdd.title || pl.data[0].part || bv, up: (vdd.owner && vdd.owner.name) || '', total: pl.data.length };
    } catch (e) {
      remoteBusy = false;
      search.loading = false;
      search.err = '远程取不到：' + ((e && e.message) || '网络异常') + '。可点下方卡片打开视频页再取。';
      search.direct = { bvid: bv, url: 'https://www.bilibili.com/video/' + bv, jump: true };
      render();
      return;
    }
    remoteBusy = false;
    search.loading = false;
    if (meta.total > 1) {
      search.parts = pl.data;
      // v9.23：默认选中「当前 P」——URL 带 ?p=n 就用它，否则 P1
      var curP = 1;
      if (state.bvid === bv) {
        var mm = (location.search || '').match(/[?&]p=(\d+)/);
        if (mm) curP = Number(mm[1]) || 1;
      }
      if (curP < 1) curP = 1;
      if (curP > pl.data.length) curP = pl.data.length;
      search.curPage = curP;
      search.direct = { bvid: bv, url: 'https://www.bilibili.com/video/' + bv, title: meta.title, up: meta.up, total: meta.total, multi: true };
      render();
      // 默认就把当前 P 跑起来：列表已渲染，用户能看到这一行变成「已取」
      var pg0 = null;
      for (var pi = 0; pi < pl.data.length; pi++) {
        if (Number(pl.data[pi].page) === curP) { pg0 = pl.data[pi]; break; }
      }
      if (pg0) await grabPart(bv, pg0, meta);
      return;
    }
    await grabPart(bv, pl.data[0], meta);
  }
  // ===================== v9.27 主面板分P列表 + 逐P解析 + 融合 ===================== 
  var multiP = { sel: {}, queue: [], busy: false, running: 0, err: {} };
  var partOverride = null;   // 非空 = 正在按指定 P 的 cid 解析（不改地址栏/播放器）

  function multiPageMeta(pn) {
    var pages = state.pages || [];
    for (var i = 0; i < pages.length; i++) if (Number(pages[i].page) === Number(pn)) return pages[i];
    return null;
  }
  function enqueueParts(pages) {
    for (var i = 0; i < (pages || []).length; i++) {
      var pg = (pages[i] && typeof pages[i] === 'object') ? pages[i] : multiPageMeta(pages[i]);
      if (!pg) continue;
      var pn = Number(pg.page);
      if (findPartJob(state.bvid, pn)) continue;
      var dup = false;
      for (var q = 0; q < multiP.queue.length; q++) if (Number(multiP.queue[q].page) === pn) dup = true;
      if (!dup && multiP.running !== pn) multiP.queue.push(pg);
    }
    pumpParts();
  }
  async function pumpParts() {
    if (multiP.busy) return;
    multiP.busy = true;
    try {
      while (multiP.queue.length) {
        var pg0 = multiP.queue.shift();
        await runOnePart(pg0);
      }
    } finally {
      multiP.busy = false; multiP.running = 0; render();
    }
  }
  async function runOnePart(pg) {
    var pn = Number(pg.page);
    // v9.30：锁定这份任务自己的上下文 S。用户在解析中切走分P/视频后，新页面拿的是另一份 state，
    // 旧任务只认 S（归档到自己那份历史），绝不再去改新页面的 multiP / 正文 / 错误提示。
    var S = state;
    var bv = S.bvid;
    if (!bv || !pg.cid) { multiP.err[pn] = '缺少该分P的 cid，无法解析'; return; }
    if (findPartJob(bv, pn)) return;
    multiP.running = pn; multiP.err[pn] = ''; render();
    try {
      // 正在跑别的任务（比如 P1 转写中）：等它收尾，再轮到这个 P；切了视频就作废
      var waited = 0;
      while (S.loading && waited < 7200000) { await sleep(500); waited += 500; if (state.bvid !== bv) return; }
      if (state.bvid !== bv) return;
      partOverride = { ctx: S, bvid: bv, page: pn };   // 等上一条任务收尾后再接管，避免影响在途请求
      if (viewingJobId) viewingJobId = 0;
      S.page = pn; S.pageTitle = pg.part || ''; S.cid = pg.cid; S.duration = Number(pg.duration) || 0;
      S.subs = []; S.body = null; S.err = ''; S.noSub = false; S.lan = '';
      S.asrRan = false; S.asr = null; S.searchKw = ''; S.shiftSec = 0; S.rangeFrom = 0;
      S.audioBlob = null; S.audioBuf = null; S.audioDurSec = 0; S.audioSizeMB = 0; S.audioCh = 0;
      render();
      await getSubtitles();   // 官方字幕（ad.resolve 会按 partOverride 认这个 S 的 cid）
      if (state !== S) return;   // 切走了：官方字幕路径自己会归档，不碰新页面
      if (!S.body && !S.err) {
        if (currentProvider().supportsAudio && SETTINGS.aiKey) await runAsr();
        else if (!SETTINGS.aiKey) S.err = '该 P 没有现成字幕；先在 ⚙ 设置填 AI Key 才能转写';
      }
      if (state !== S) return;   // 切走了：runAsr 的 endJob 已把结果归档到 S 这份历史
      if (S.body && S.body.length) {
        multiP.err[pn] = '';
        if (!findPartJob(bv, pn)) {
          var hid = newJobId();
          pushHistory({ id: hid, bvid: bv, url: PartIdentity.biliUrl(bv, pn),
            title: S.title, pageTitle: pg.part || S.pageTitle || '', up: S.up, lan: S.lan,
            body: S.body, createdAt: Date.now(), source: (String(S.lan || '').indexOf('ASR') === 0 ? 'asr' : 'sub'),
            page: pn, totalPages: S.totalPages });
        }
      } else if (S.err) {
        multiP.err[pn] = S.err;
      }
      render();
    } catch (e) {
      if (state === S) multiP.err[pn] = (e && e.message) || '解析失败';
      log('分P解析失败', e);
    } finally {
      if (partOverride && partOverride.ctx === S) partOverride = null;
    }
  }
  async function fuseSelectedParts() {
    var pages = PartBatch.selected(multiP.sel, state.pages || []);
    if (!pages.length) { toast('先勾选要融合的分P'); return; }
    enqueueParts(pages);
    while (multiP.busy || multiP.queue.length) await sleep(300);
    var entries = [], missing = [];
    for (var i = 0; i < pages.length; i++) {
      var hj = findPartJob(state.bvid, pages[i]);
      var pg = multiPageMeta(pages[i]);
      if (hj && hj.body && hj.body.length) entries.push({ page: pages[i], title: (pg && pg.part) || hj.pageTitle || '', body: hj.body });
      else missing.push(pages[i]);
    }
    if (!entries.length) { toast('选中的分P都没有可融合的字幕'); return; }
    if (missing.length) toast('P' + missing.join('、P') + ' 还没解析成功，先融合已成功的 ' + entries.length + ' 个');
    var merged = PartBatch.mergeParts(entries);
    if (!merged.length) { toast('没有可融合的字幕内容'); return; }
    var partPages = entries.map(function (e) { return e.page; });
    var id = newJobId();
    pushHistory({ id: id, bvid: state.bvid, url: 'https://www.bilibili.com/video/' + state.bvid,
      title: state.title, pageTitle: '融合 P' + partPages.join(' + P'), up: state.up, lan: '融合 · P' + partPages.join('+P'),
      body: merged, createdAt: Date.now(), source: '融合', page: 0, totalPages: state.totalPages, mergedPages: partPages });
    viewingJobId = id;
    render();
    var tabSub = document.querySelector('#bsr-root .bsr-tab[data-tab="sub"]');
    if (tabSub) tabSub.click();
    toast('已融合 ' + entries.length + ' 个分P（P' + partPages.join(' + P') + '），可按 P 顺序查看/复制');
  }
  function renderMultiPUI() {
    var box = root && root.querySelector('#bsrMultiP');
    if (!box) return;
    var pages = state.pages || [];
    if (viewingJobId || pages.length <= 1) { box.style.display = 'none'; return; }
    box.style.display = 'block';
    var sel = PartBatch.selected(multiP.sel, pages);
    var sigParts = [state.bvid, state.page, state.title, multiP.running, multiP.busy ? 1 : 0, sel.join(',')];
    pages.forEach(function (p) { sigParts.push(p.page + ':' + (findPartJob(state.bvid, p.page) ? '1' : '0') + ':' + (multiP.err[p.page] ? 'e' : '')); });
    var sig = sigParts.join('|');
    if (sig === renderMultiPUI._sig) return;
    renderMultiPUI._sig = sig;
    var oldTop = 0;
    var oldList = box.querySelector('.bsr-mp-list');
    if (oldList) oldTop = oldList.scrollTop;
    var rows = pages.map(function (p) {
      var pn = Number(p.page);
      var done = !!findPartJob(state.bvid, pn);
      var bad = multiP.err[pn] || '';
      var run = multiP.running === pn;
      var cur = Number(RouteIdentity.pageOf(location.href) || state.page) === pn;
      var checked = !!multiP.sel[pn];
      var cls = 'bsr-mp-row' + (cur ? ' cur' : '') + (done ? ' done' : '') + (run ? ' run' : '') + (bad ? ' bad' : '') + (checked ? ' sel' : '');
      return '<div class="' + cls + '" data-page="' + pn + '">' +
        '<input type="checkbox" class="bsr-mp-check" data-page="' + pn + '"' + (checked ? ' checked' : '') + ' title="勾选后可融合" />' +
        '<span class="bsr-mp-no">P' + pn + (cur ? '<em>当前</em>' : '') + '</span>' +
        '<span class="bsr-mp-tt" title="' + escHtml(p.part || '') + '">' + escHtml(p.part || ('P' + pn)) + '</span>' +
        '<span class="bsr-mp-du">' + fmtDurSec(Number(p.duration) || 0) + '</span>' +
        '<button type="button" class="bsr-mp-btn" data-page="' + pn + '">' + (run ? '⏳ 解析中' : (done ? '📋 复制' : (bad ? '重试' : '解析'))) + '</button>' +
        '</div>' + (bad && !run ? '<div class="bsr-mp-err">' + escHtml(bad) + '</div>' : '');
    }).join('');
    box.innerHTML =
      '<div class="bsr-mp-head"><span class="bsr-mp-title">📚 分P · 共 ' + pages.length + ' P</span><span class="bsr-mp-tip">点行解析 / 复制 · 勾选可融合</span></div>' +
      '<div class="bsr-mp-list">' + rows + '</div>' +
      '<div class="bsr-mp-bar"><span class="bsr-mp-count">已勾选 <b>' + sel.length + '</b> 个</span>' +
        '<button type="button" class="bsr-mp-clear" id="bsrMpClear"' + (sel.length ? '' : ' disabled') + '>清空</button>' +
        '<button type="button" class="bsr-mp-merge" id="bsrMpMerge"' + (sel.length ? '' : ' disabled') + '>✨ 融合解析</button></div>';
    var nl = box.querySelector('.bsr-mp-list');
    if (nl) nl.scrollTop = oldTop;
  }

  async function runSearch() {
    var keyword = (search.keyword || '').trim();
    if (!keyword) { toast('请输入 BV 号或视频链接'); return; }
    if (search.loading) return;

    // v9.20：搜索页只做 BV / 链接直取，识别不到就明确拒绝，不再偷偷落回关键词搜索。
    var bv0 = extractBvid(keyword);
    if (!bv0) {
      search.direct = null;
      search.items = [];
      search.err = '只支持 BV 号或视频链接，例如 BV1xx411c7mD 或 https://www.bilibili.com/video/BV…';
      search.loading = false;
      render();
      return;
    }
    return remoteGrab(bv0);

    // —— 以下是 v9.17 的关键词搜索实现，v9.20 起搜索页不再暴露入口，先保留以备恢复 ——
    var bv = extractBvid(keyword);
    if (bv) {
      search.direct = { bvid: bv, url: 'https://www.bilibili.com/video/' + bv };
      search.items = [];
      search.err = '';
      search.loading = false;
      render();
      return;
    }
    search.direct = null;

    search.loading = true; search.err = ''; search.expanded = -1;
    render();
    var deps = { gx: gx, getWbiKeys: getWbiKeys, wbiQuery: wbiQuery, sleep: sleep, random: Math.random };
    try {
      var items;
      if (search.platform === 'youtube') {
        if (!SETTINGS.ytKey) throw new Error('YouTube 搜索需要 Data API Key（⚙ 设置里填）');
        items = await SearchFilter.searchYouTube(keyword, { apiKey: SETTINGS.ytKey, order: 'relevance', maxResults: 20 }, { gx: gx });
      } else {
        items = await SearchFilter.searchBilibili(keyword, { order: search.order, maxResults: 20 }, deps);
      }
      var filtered = SearchFilter.filterCandidates(items, { minPlay: search.minPlay, nativeOnly: search.nativeOnly });
      // 排序：有字幕优先（用户最想要带字幕的），其次用默认权重评分（评分引擎仍在跑，只是不再给手调滑块），最后播放量。
      filtered.forEach(function (it) {
        try { it._score = CandidateScorer.scoreCandidate(it, CandidateScorer.DEFAULT_WEIGHTS).total; }
        catch (e) { it._score = 0; }
      });
      filtered.sort(function (a, b) {
        var an = a.hasNativeSubtitle === true ? 1 : 0, bn = b.hasNativeSubtitle === true ? 1 : 0;
        if (an !== bn) return bn - an;
        var d = (Number(b._score) || 0) - (Number(a._score) || 0);
        if (d !== 0) return d;
        return (Number(b.play) || 0) - (Number(a.play) || 0);
      });
      search.items = filtered;
      if (!filtered.length) search.err = '没有符合筛选条件的视频（可降低播放量门槛或关闭「仅有字幕」）';
    } catch (e) {
      log(e);
      search.err = '搜索失败：' + e.message;
    }
    search.loading = false;
    render();
  }
  function openCandidate(item) {
    if (!item) return;
    var url = item.url || (item.platform === 'youtube' ? 'https://www.youtube.com/watch?v=' + item.videoId : '');
    if (url) window.open(url, '_blank', 'noopener');
  }

  // ===================== 字幕正文获取（含站点差异） =====================
  async function fetchBody(lan) {
    // v8.1.8 修复：B站多 P 是同一个 bvid，旧 key(bvid_lan) 会让 P1/P2 撞同一个缓存，切 P 后永远命中上一 P。
    // v9.30：分P身份（视频号 + page + cid）统一由 PartIdentity.subKey 生成。
    var key = PartIdentity.subKey(state, lan);
    if (cache[key]) { state.body = cache[key]; state.lan = lan; return state.body; }
    var sub = null;
    for (var i = 0; i < state.subs.length; i++) if (state.subs[i].lan === lan) sub = state.subs[i];
    if (!sub) throw new Error('未找到该语言字幕');
    var merged;
    var ad = state.adapter;
    if (ad && ad.getSubBody) {
      merged = await ad.getSubBody(lan);   // YouTube / html5 专用解析
    } else {
      var parts = await Promise.all(sub.urls.map(function (u) {
        return gx(u, { timeout: 30000, retries: 1 }).then(JSON.parse);
      }));
      if (!parts.length) throw new Error('字幕内容为空');
      merged = mergeBodies(parts);
    }
    if (!merged || !merged.length) throw new Error('字幕内容为空');
    merged.incomplete = checkIntegrity(merged, state.duration);
    merged = maybePolish(merged);
    state.body = merged; state.lan = lan;
    cache[key] = merged;
    return merged;
  }

  // ===================== 主流程 =====================
  async function getSubtitles(opts) {
    if (state.loading) return;
    // v9.17：后台已有任务在跑时不抢占，避免把正在解析的任务顶掉
    if (jobActive && jobActive.state !== state) {
      toast('后台正在解析：' + (jobActive.title || '另一个视频') + '，请等它完成或先取消');
      return;
    }
    var autoCopy = !!(opts && opts.autoCopy);   // v9.16：autoFetch 触发时，取到后自动复制到剪贴板
    var myGen = asrGen;   // v8.1.8 修复：补世代号守卫——切 P/切视频后旧流程的结果一律丢弃，不再写回 state
    state.loading = true; state.err = ''; state.noSub = false; state.asrRan = false;
    state.ytBlocked = ''; state.subNeedLogin = false;
    state.asr = null; render();
    try {
      var ad = detectAdapter();
      if (!ad) { state.err = '未检测到视频（请在有视频的页面使用）'; state.loading = false; render(); return; }
      state.adapter = ad;
      state.subs = [];   // 必须先清：SPA 站内切视频时旧字幕列表会残留，导致「张冠李戴」
      await ad.resolve();
      if (asrStop(state, myGen)) return;   // 切 P/切视频：丢弃旧 resolve 结果

      // YouTube 明说不放（登录墙 / 年龄 / 版权 / 私有）：把官方给的原因原文报出来。
      // 必须卡在「引导用户去 AI 转写」之前——YouTube 的 getAudio 恒为 null，
      // 根本没法转写，这时候推用户去烧额度纯属误导。
      if (state.ytBlocked) {
        state.err = state.ytBlocked; state.loading = false; render(); return;
      }

      if (SETTINGS.asrForce) {
        toast('已开启「始终转写」，跳过自带字幕，直接音频转写');
        await runAsr();
        return;
      }
      if (!state.subs.length) {
        try { state.subs = await ad.fetchSubs(); }
        catch (e) {
          log('fetchSubs 失败', e);
          state.subs = [];
          if (!(SETTINGS.asrEnable || SETTINGS.asrFallback)) throw e;
        }
      }
      if (asrStop(state, myGen)) return;   // 切 P/切视频：旧字幕列表不落渲染
      // 「字幕需登录才可见」≠「没有字幕」。别把它算成无字幕再推去 AI 转写白烧额度。
      if (!state.subs.length && state.subNeedLogin) {
        state.err = '该视频字幕需登录后可见，请先登录 B 站再重试（不是无字幕，不用 AI 转写）';
        state.loading = false; render(); return;
      }
      if (state.subs.length) {
        var lan = pickLanguage(state.subs);
        await fetchBody(lan);
        if (asrStop(state, myGen)) return;   // 切 P/切视频：旧字幕正文不写回（多 P 串台根因之二）
        if (SETTINGS.translateTo !== 'none' && !sameLang(lan, SETTINGS.translateTo)) {
          state.asr = { phase: '翻译中', stage: 'transcribe', done: 0, total: Math.max(1, Math.ceil(state.body.length / 120)), cancel: false, progress: null, t0: Date.now() };
          render();
          var t = await translateBody(state.body);
          if (asrStop(state, myGen)) return;   // 切 P/切视频：旧翻译结果丢弃
          if (t) { state.body = t; state.lan = lan + ' → ' + (LANG_NAMES[SETTINGS.translateTo] || SETTINGS.translateTo); }
          state.asr = null;
        }
        state.loading = false; render();
        // v9.27：官方字幕也落一份历史——分P列表的逐P复制与融合解析都从这里取
        if (state.body && state.body.length) {
          var hUrl0 = location.href;
          if (state.adapter && state.adapter.id === 'bilibili' && state.bvid) hUrl0 = PartIdentity.biliUrl(state.bvid, state.page);
          pushHistory({ id: newJobId(), bvid: state.bvid, url: hUrl0, title: state.title, pageTitle: state.pageTitle,
            up: state.up, lan: state.lan, body: state.body, createdAt: Date.now(), source: 'sub',
            page: state.page, totalPages: state.totalPages });
        }
        if (autoCopy && state.body) { copyText(bodyToTxt(activeBody() || [])); toast('已自动复制字幕到剪贴板'); }
      } else if (SETTINGS.asrEnable) {
        await runAsr();
      } else {
        state.noSub = true; state.loading = false; render();
      }
    } catch (e) {
      log(e);
      if (asrStop(state, myGen)) return;   // 切 P/切视频：旧流程的报错不打扰新视频
      state.asr = null;   // 翻译/转写中途失败也要复位，避免界面卡在「翻译中」
      // 只给「软失败」兜底转写：结果为空、网络抖动、超时这类。
      // HTTP 4xx 是接口明确拒绝（401 Key 错 / 403 风控 / 404 没这资源），
      // 转写救不了它，还会把真实原因盖成一句「未配置 AI API Key」——那是谎报。
      var msg = String((e && e.message) || e || '');
      var hardFail = /HTTP\s+4\d\d/.test(msg) || state.ytBlocked;
      // YouTube 的 getAudio 恒为 null，压根没有音频可转，回退只是白烧一次重试
      var canAsr = state.adapter && state.adapter.id !== 'youtube';
      if (SETTINGS.asrFallback && !state.asrRan && !state.body && !hardFail && canAsr) {
        state.err = '';
        await runAsr();
        return;
      }
      state.err = '提取失败：' + msg + (hardFail ? '（接口明确拒绝，未回退 AI 转写）' : '');
      state.loading = false; render();
    }
  }

  /**
   * v9.10 跳到视频的某个时间点（点击字幕行用）。
   * 只改播放位置，不强求播放：自动播放可能被浏览器策略拦，拦了也不该报错吓人——
   * 位置已经跳过去了，用户自己按播放即可。
   */
  function seekTo(sec) {
    var v = state.html5Video || document.querySelector('video');
    if (!v) { toast('这个页面找不到可跳转的播放器'); return; }
    var t = Math.max(0, Number(sec) || 0);
    try { v.currentTime = t; } catch (e) { toast('跳转失败'); return; }
    toast('已跳到 ' + SubExport.fmtClock(t));
    if (v.paused) {
      try { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e2) {}
    }
  }

  // ===================== v9.9 字幕内检索 =====================
  // 3 小时视频转出来的稿子有几千行，用户要的往往只是提到某个词的那几句。
  // 检索之后：① 文本框只显示命中行 ② 复制 / 导出一律只出命中行——
  // 不用再「导出全文 → 粘到别处 → 自己挑」。关键词为空时原样返回，调用方无需分支。
  /**
   * 「要输出的那份字幕」——三步依次作用：检索过滤 → 区间裁剪 → 时间轴偏移。
   * 文本框、复制、所有导出、点击跳转全部走这里，保证「你看到的就是你拿到的」。
   */
  function activeBody() {
    var VS = viewState();   // v9.17：查看历史时读历史那份，否则读当前页面

    if (!VS.body) return null;
    var b = VS.body;
    if (VS.searchKw) {
      var r = SubExport.searchBody(b, VS.searchKw);
      // 一条都没命中就给全文：宁可多给，绝不让用户导出一个空文件
      b = r.matched ? r.body : VS.body;
    }
    if (VS.rangeFrom > 0) {
      var cut = SubExport.bodyFrom(b, VS.rangeFrom);
      if (cut.length) b = cut;   // 裁没了就退回不裁，同样是不给空文件
    }
    if (VS.shiftSec) b = SubExport.shiftBody(b, VS.shiftSec);
    return b;
  }

  // ===================== 复制 / 下载 =====================
  function copyInviteCode() {
    var code = 'axOmWfWi';
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(function () { toast('邀请码已复制：' + code); }, function () { fallbackCopy(code, function () { toast('邀请码已复制：' + code); }); });
    } else fallbackCopy(code, function () { toast('邀请码已复制：' + code); });
  }
  // v9.24：加可选回调 cb(ok)。按钮要能对「复制成功了没有」回话——
  // 只弹一个会自动消失的 toast，用户回头再看按钮还是原样，等于没反馈。
  function copyText(txt, silent, cb) {
    if (!txt) { if (cb) cb(false); return; }
    var done = function (ok) {
      var good = ok !== false;
      if (!silent) toast(good ? ('已复制 ' + txt.replace(/\s/g, '').length + ' 字') : '复制失败，请手动选择');
      if (cb) cb(good);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { done(true); }, function () { fallbackCopy(txt, done); });
    } else fallbackCopy(txt, done);
  }
  function fallbackCopy(txt, done) {
    var ta = document.createElement('textarea');
    ta.value = txt; ta.style.position = 'fixed'; ta.style.left = '-9999px';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(true); } catch (e) { done(false); }
    document.body.removeChild(ta);
  }
  function download(name, content, mime) {
    try {
      var blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click();
      setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1000);
      toast('已下载 ' + name);
    } catch (e) { toast('下载失败'); }
  }

  // ===================== UI =====================
  var root = null;

  /**
   * v9.6 主题：把「深浅」落到 #bsr-root 的 data-theme 上，真正的配色在样式块的
   * 暗色覆盖层里（见 buildUI 的 style）。auto 跟随系统，且系统切换时实时跟随——
   * 用户在 B 站把页面切成深色，面板自己变深，不用进设置改。
   */
  function isDarkPreferred() {
    if (SETTINGS.theme === 'dark') return true;
    if (SETTINGS.theme === 'light') return false;
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } catch (e) { return false; }
  }
  function applyTheme() {
    if (!root) return;
    var dark = isDarkPreferred();
    root.setAttribute('data-theme', dark ? 'dark' : 'light');
    var btn = root.querySelector('#bsrThemeBtn');
    if (btn) {
      btn.textContent = dark ? '☀' : '🌙';
      btn.title = dark ? '当前深色，点一下切浅色' : '当前浅色，点一下切深色';
    }
  }
  // 头部按钮点一下 = 在深浅之间直接切（切的是显式值，不是改 auto）
  function toggleTheme() { SETTINGS.theme = isDarkPreferred() ? 'light' : 'dark'; saveSettings(); applyTheme(); }

  // v9.9 面板开合：点 FAB 与按 Alt+S 走同一个出口，状态不会两处漂移
  function togglePanel() {
    if (!root) return;
    var p = root.querySelector('#bsr-panel');
    if (!p) return;
    p.classList.toggle('show');
    if (p.classList.contains('show')) render();
  }

  function buildUI() {
    if (root) return;
    root = document.createElement('div');
    root.id = 'bsr-root';
    root.innerHTML =
      '<style>' +
      '#bsr-root{position:fixed;right:16px;bottom:120px;z-index:999999;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}' +
      // v9.6：FAB 从「52px 纯图标圆点」改成「🎬 字幕」胶囊。
      // 纯图标按钮在首屏扫视里等于不存在——新用户不知道右下角那个圆点是什么，
      // 点了才知道。带上文字，一眼能认。
      '#bsr-fab{height:46px;padding:0 18px;border:none;border-radius:23px;background:linear-gradient(135deg,#FB7299,#FF6B9D);color:#fff;font-size:19px;cursor:pointer;box-shadow:0 4px 16px rgba(251,114,153,.5);transition:.15s;display:inline-flex;align-items:center;gap:7px;font-family:inherit}' +
      '#bsr-fab .lb{font-size:13px;font-weight:700;letter-spacing:.5px}' +
      '#bsr-fab:hover{transform:scale(1.05)}' +
      '#bsr-panel{display:none;position:fixed;right:16px;bottom:180px;width:380px;max-width:calc(100vw - 32px);max-height:80vh;background:#fff;color:#222;border-radius:14px;box-shadow:0 8px 40px rgba(0,0,0,.25);overflow:hidden;flex-direction:column}' +
      '#bsr-panel.show{display:flex}' +
      '.bsr-h{display:flex;align-items:center;gap:8px;padding:12px 14px;background:linear-gradient(135deg,#FB7299,#FF6B9D);color:#fff;font-weight:700;font-size:14px}' +
      '.bsr-h .x{margin-left:auto;cursor:pointer;font-weight:400;opacity:.9}' +
      '.bsr-b{flex:1;min-height:0;padding:12px 14px;overflow:auto}' +
      '.bsr-title{font-size:12px;color:#888;margin-bottom:8px;line-height:1.4;max-height:34px;overflow:hidden}' +
      '.bsr-row{display:flex;gap:8px;align-items:center;margin-bottom:8px;flex-wrap:wrap}' +
      '.bsr-sel{flex:1;min-width:120px;padding:6px 8px;border:1px solid #eee;border-radius:8px;font-size:12px}' +
      '.bsr-btn{padding:8px 12px;border:none;border-radius:8px;font-size:12px;font-weight:600;cursor:pointer;color:#fff}' +
      '.bsr-get{background:#FB7299;width:100%;margin-bottom:8px}' +
      '.bsr-get:disabled{opacity:.6;cursor:default}' +
      '.bsr-c{background:#7C5CBF}.bsr-t{background:#4ecca3}.bsr-s{background:#3a8ee6}.bsr-cancel{background:#e05c5c}.bsr-asr{background:#ff8f00}' +
      '.bsr-ta{width:100%;max-height:230px;overflow:auto;box-sizing:border-box;border:1px solid #eee;border-radius:8px;padding:6px;font-size:12px;line-height:1.6;font-family:inherit;background:#fff}' +
      '.bsr-lines{margin:0}' +
      '.bsr-line{display:flex;gap:8px;padding:3px 6px;border-radius:5px;cursor:pointer;align-items:baseline}' +
      '.bsr-line:hover{background:#f3f0ff}' +
      '.bsr-line.cur{background:#ffe9f2;box-shadow:inset 3px 0 0 #FB7299}' +
      '.bsr-line.hit{background:#fff6d6}' +
      '.bsr-line.hit.cur{background:#ffe9f2}' +
      '.bsr-ts{flex:none;color:#999;font-variant-numeric:tabular-nums;font-size:11px;min-width:42px}' +
      '.bsr-tx{flex:1;white-space:pre-wrap;word-break:break-word}' +
      '.bsr-ph{color:#aaa;padding:8px;display:block}' +
      '.bsr-st{font-size:11px;color:#999;margin:6px 0;min-height:14px;line-height:1.5}' +
      '.bsr-prog{font-size:11px;color:#3a8ee6;margin:4px 0}' +
      '.bsr-asrbox{margin:6px 0}' +
      '.bsr-bar{height:8px;border-radius:4px;background:#f0f0f0;overflow:hidden}' +
      '.bsr-barfill{height:100%;width:0%;background:linear-gradient(90deg,#FB7299,#FFB36B);transition:width .3s}' +
      '.bsr-barinfo{font-size:11px;color:#3a8ee6;margin:4px 0}' +
      '.bsr-chunks{max-height:110px;overflow:auto;font-size:10px;color:#777;line-height:1.7;background:#fafafa;border-radius:6px;padding:4px 8px;margin-top:4px}' +
      '.bsr-chunks .ok{color:#4ecca3}.bsr-chunks .run{color:#3a8ee6}.bsr-chunks .bad{color:#e05c5c}' +
      '.bsr-steps{display:flex;gap:4px;margin:8px 0 6px}' +
      '.bsr-step{flex:1;text-align:center;font-size:10px;color:#bbb;border-top:3px solid #eee;padding-top:4px;transition:.2s}' +
      '.bsr-step.on{color:#FB7299;border-top-color:#FB7299;font-weight:700}' +
      '.bsr-step.done{color:#4ecca3;border-top-color:#4ecca3}' +
      '.bsr-meta{font-size:11px;color:#666;margin:6px 0 2px;line-height:1.7}' +
      '.bsr-meta b{color:#FB7299}' +
      '.bsr-live{max-height:100px;overflow:auto;font-size:11px;color:#444;line-height:1.65;background:#fbfbfb;border-left:3px solid #4ecca3;border-radius:6px;padding:6px 8px;margin-top:6px;white-space:pre-wrap}' +
      '.bsr-live .t{color:#3a8ee6}' +
      '.bsr-mini{position:fixed;right:16px;bottom:120px;background:linear-gradient(135deg,#FB7299,#FF6B9D);color:#fff;border-radius:22px;padding:9px 16px;font-size:12px;font-weight:700;box-shadow:0 4px 16px rgba(251,114,153,.45);cursor:pointer;z-index:999999;display:none;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}' +
      '.bsr-mini:hover{transform:scale(1.04)}' +
      '.bsr-ops{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}' +
      '.bsr-ops .bsr-btn{flex:1 1 calc(25% - 6px);min-width:0}' +
      '.bsr-prompts{display:flex;gap:6px;flex-wrap:wrap}' +
      '.bsr-pbox input[type=number]{width:100%;box-sizing:border-box;padding:5px 8px;border:1px solid #eee;border-radius:8px;font-size:12px;font-family:inherit}' +
      '.bsr-prompts button{flex:none;padding:5px 10px;font-size:11px;line-height:1.6;border:1px solid #e2e2e6;background:#fafafa;color:#555;border-radius:11px;cursor:pointer;font-family:inherit}' +
      '.bsr-prompts button:hover{border-color:#7C5CBF;color:#7C5CBF}' +
      '.bsr-pbox{display:none;border:1px dashed #ddd;border-radius:8px;padding:8px;margin-top:6px}' +
      '.bsr-pbox.show{display:block}' +
      '.bsr-subfind{display:flex;gap:6px;margin-bottom:6px}' +
      '.bsr-subfind .bsr-input{margin-bottom:0;flex:1;min-width:0}' +
      '.bsr-findinfo{font-size:10px;color:#7C5CBF;margin:0 0 6px;line-height:1.5}' +
      '.bsr-set{margin:8px 0 4px;font-size:12px;color:#7C5CBF;cursor:pointer;user-select:none}' +
      '.bsr-histtoggle{background:#f7f7fb;border-radius:8px;padding:7px 10px;margin:2px 0 4px;font-size:11px;color:#666}' +
      '.bsr-histtoggle.empty{color:#b3b3bc}' +
      '.bsr-taskbar{display:flex;align-items:center;gap:6px;padding:6px 10px;background:#fff8e6;border-bottom:1px solid #f1e2bc;font-size:11px;color:#8a6d1f}' +
      '.bsr-taskbar .tt{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.bsr-taskgo{flex:none;font-size:10px;line-height:1;padding:4px 9px;border:1px solid #e8c97a;border-radius:6px;background:#fff;color:#8a6d1f;cursor:pointer;font-family:inherit}' +
      '.bsr-taskdrop{flex:none;font-size:11px;line-height:1;border:none;background:transparent;color:#a08b5a;cursor:pointer;padding:0 2px}' +
      '#bsr-root[data-theme="dark"] .bsr-taskbar{background:#2f2a1d;border-bottom-color:#4a4028;color:#e0c884}' +
      '.bsr-histgo{display:block;margin:0 auto 10px;font-size:11px;line-height:1;padding:5px 12px;border:1px solid #f3c2d3;border-radius:6px;background:#fff7fa;color:#d94a72;cursor:pointer;font-family:inherit}' +
      '.bsr-histgo:hover{background:#ffeef4}' +
      '.bsr-histfoot{display:flex;justify-content:flex-end;padding:2px 2px 2px}' +
      '.bsr-histclear{font-size:10px;line-height:1;padding:3px 8px;border:1px solid #ececf3;border-radius:6px;background:#fff;color:#a0a0aa;cursor:pointer;font-family:inherit}' +
      '.bsr-histclear:hover{color:#c05050;border-color:#f0d0d0}' +
      '.bsr-histlink{flex:none;display:flex;align-items:center;justify-content:center;width:28px;align-self:stretch;border:1px solid #ececf3;border-radius:6px;color:#a0a0aa;text-decoration:none;font-size:12px;line-height:1}' +
      '.bsr-histlink:hover{color:#d94a72;border-color:#f3c2d3;background:#fff7fa}' +
      '#bsr-root[data-theme="dark"] .bsr-histtoggle{background:#242429;color:#c9c9d2}' +
      '#bsr-root[data-theme="dark"] .bsr-histtoggle.empty{color:#7b7b85}' +
      '.bsr-histbar{display:flex;align-items:center;gap:8px;margin:8px 0;padding:6px 8px;border-radius:6px;background:#fff6e5;border:1px solid #f0d9a8;font-size:11px;color:#8a6d3b}' +
      '.bsr-histbar span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.bsr-hist{display:flex;flex-direction:column;gap:6px;max-height:180px;overflow:auto}' +
      '.bsr-histitem{display:flex;align-items:center;gap:6px}' +
      '.bsr-histopen{flex:1;min-width:0;text-align:left;background:#f7f7fa;border:1px solid #e3e3ea;border-radius:6px;padding:6px 8px;font-size:11px;cursor:pointer;overflow:hidden}' +
      '.bsr-histopen:hover{background:#efeaf9;border-color:#c8b8e8}' +
      '.bsr-histopen b{display:block;font-weight:600;color:#333;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.bsr-histopen i{display:block;font-style:normal;color:#999;font-size:10px;margin-top:2px}' +
      '.bsr-histcopy{flex:none;font-size:11px;padding:6px 8px;border:1px solid #d9d9e3;border-radius:6px;background:#fff;cursor:pointer}' +
      '.bsr-histcopy:hover{background:#f0f0f8}' +
      '#bsr-root[data-theme="dark"] .bsr-histopen{background:#2c2c36;border-color:#3d3d4a;color:#ddd}' +
      '#bsr-root[data-theme="dark"] .bsr-histopen b{color:#eee}' +
      '#bsr-root[data-theme="dark"] .bsr-histcopy{background:#2c2c36;border-color:#3d3d4a;color:#ddd}' +
      '#bsr-root[data-theme="dark"] .bsr-histbar{background:#3a3220;border-color:#5a4a28;color:#d9c38a}' +
      '.bsr-setbox{display:none;border:1px solid #eee;border-radius:8px;padding:10px;margin-bottom:8px}' +
      '.bsr-setbox.show{display:block}' +
      '.bsr-setbox label{display:block;font-size:11px;color:#888;margin:8px 0 2px}' +
      '.bsr-setbox .chk{display:flex;align-items:center;gap:6px;color:#555;margin-top:8px}' +
      '.bsr-setbox .chk input{width:auto}' +
      '.bsr-setbox input[type=password],.bsr-setbox input[type=text],.bsr-setbox select{width:100%;box-sizing:border-box;padding:5px 8px;border:1px solid #eee;border-radius:8px;font-size:12px}' +
      '.bsr-inv{margin:10px 0 4px;padding:8px 10px;background:linear-gradient(135deg,#fff5e6,#ffe9f2);border:1px dashed #ff9a3c;border-radius:8px;font-size:11px;line-height:1.5}' +
      '.bsr-inv-t{color:#a05a00;margin-bottom:6px}' +
      '.bsr-inv-t b{color:#e06a00}' +
      '.bsr-inv-r{display:flex;gap:8px;align-items:center}' +
      '.bsr-inv-code{flex:1;background:#ff9a3c;color:#fff;border:none;border-radius:6px;padding:5px 8px;font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap}' +
      '.bsr-inv-code:hover{background:#e88a2a}' +
      '.bsr-inv-go{display:inline-block;background:#7C5CBF;color:#fff;text-decoration:none;border-radius:6px;padding:5px 8px;font-size:11px;font-weight:600;white-space:nowrap}' +
      '.bsr-inv-go:hover{background:#6a4cab}' +
      '.bsr-model-note{font-size:10px;color:#a05a00;margin:2px 0 0;line-height:1.5}' +
      '.bsr-model-note a{color:#3a8ee6}' +
      '.bsr-credit{text-align:center;font-size:10px;color:#aaa;padding:6px 0 2px;border-top:1px solid #f5f5f5;background:#fff}' +
      '.bsr-credit a{color:#7C5CBF;text-decoration:none;font-weight:600}' +
      '.bsr-credit a:hover{text-decoration:underline}' +
      '.bsr-tabs{display:flex;border-bottom:1px solid #f2f2f2;background:#fff}' +
      '.bsr-tab{flex:1;text-align:center;padding:9px 4px;font-size:12px;font-weight:600;color:#999;cursor:pointer;border-bottom:2px solid transparent;user-select:none}' +
      '.bsr-tab.on{color:#FB7299;border-bottom-color:#FB7299}' +
      '.bsr-pane{display:none}.bsr-pane.show{display:block}' +
      '.bsr-input{width:100%;box-sizing:border-box;padding:7px 10px;border:1px solid #eee;border-radius:8px;font-size:12px;font-family:inherit}' +
      '.bsr-searchbar{display:flex;gap:6px;margin-bottom:8px}' +
      '.bsr-searchbar .bsr-input{margin-bottom:0}' +
      '.bsr-res{border:1px solid #f0f0f0;border-radius:10px;padding:9px 10px;margin-bottom:8px;cursor:pointer;transition:.15s}' +
      '.bsr-res:hover{border-color:#FB7299;background:#fff8fa}' +
      '.bsr-res-t{font-size:12px;font-weight:600;color:#222;line-height:1.5;display:flex;gap:6px;align-items:flex-start}' +
      '.bsr-res-t span{flex:1}' +
      '.bsr-res-m{font-size:10px;color:#999;margin-top:4px;line-height:1.6}' +
      '.bsr-sub{display:inline-block;font-size:10px;border-radius:4px;padding:0 4px}' +
      '.bsr-sub.yes{background:#e6f9f1;color:#0a8f5f}.bsr-sub.no{background:#fdeeee;color:#c05050}' +
      '.bsr-empty{font-size:11px;color:#aaa;text-align:center;padding:18px 0;line-height:1.7}' +
      // v9.21 多 P 列表：一次只取一个，行数不设上限，超出滚动
      '.bsr-partlist{display:flex;flex-direction:column;gap:4px;max-height:260px;overflow:auto;margin-top:6px;padding-right:2px}' +
      '.bsr-part{display:flex;align-items:center;gap:7px;padding:5px 8px;border:1px solid #ececf3;border-radius:7px;background:#fff;cursor:pointer}' +
      '.bsr-part:hover{border-color:#f3c2d3;background:#fffafc}' +
      '.bsr-part .no{flex:none;font-size:10px;font-weight:700;color:#e2568b;min-width:22px}' +
      '.bsr-part .tt{flex:1;min-width:0;font-size:11px;color:#444;line-height:1.4;white-space:normal;word-break:break-word}' +
      '.bsr-part .du{flex:none;font-size:10px;color:#a0a0aa;font-variant-numeric:tabular-nums}' +
      '.bsr-part.cur{border-color:#f3c2d3;background:#fffafc}' +
      '.bsr-part .no em{display:block;font-style:normal;font-size:9px;line-height:1.2;color:#d94a72;margin-top:1px}' +
      '.bsr-partget{flex:none;font-size:11px;line-height:1;padding:4px 8px;border:1px solid #f3c2d3;border-radius:6px;background:#fff7fa;color:#d94a72;cursor:pointer;font-family:inherit}' +
      '.bsr-partget:hover{background:#ffeef4}' +
      '.bsr-partget[disabled]{opacity:.6;cursor:default}' +
      '.bsr-part.bad{border-color:#f0d0d0;background:#fffafa}' +
      '.bsr-part.bad .no{color:#c0392b}' +
      '.bsr-part.done{border-color:#cdeadd;background:#f8fdfa}' +
      '.bsr-part.done .no{color:#0a8f5f}' +
      '.bsr-partget[data-done="1"]{border-color:#bfe7d1;background:#f1fbf5;color:#0a8f5f}' +
      '.bsr-partget[data-done="1"]:hover{background:#e7f8ee}' +
      '.bsr-parterr{font-size:10px;color:#c0392b;padding:0 8px 2px 36px;line-height:1.4}' +
      // v9.27 分P面板：列表限高滚动（不一次铺满），底部操作条 sticky 悬浮；排版重做
      '.bsr-mp{display:none;margin:0 0 8px;border:1px solid #f0edf5;border-radius:12px;background:#fcfbff;overflow:hidden}' +
      '.bsr-mp-head{display:flex;align-items:baseline;gap:6px;padding:7px 10px 5px}' +
      '.bsr-mp-title{font-size:11px;font-weight:700;color:#5b5566}' +
      '.bsr-mp-tip{font-size:10px;color:#a3a0ad;margin-left:auto;white-space:nowrap}' +
      '.bsr-mp-list{max-height:156px;overflow-y:auto;padding:0 6px 4px;scrollbar-width:thin}' +
      '.bsr-mp-row{display:grid;grid-template-columns:16px 34px minmax(0,1fr) auto auto;align-items:center;gap:6px;padding:5px 6px;border-radius:8px;cursor:pointer;transition:background .14s}' +
      '.bsr-mp-row:hover{background:#fff2f7}' +
      '.bsr-mp-row.sel{background:#fff0f6}' +
      '.bsr-mp-row.cur .bsr-mp-no{color:#FB7299}' +
      '.bsr-mp-check{width:14px;height:14px;margin:0;accent-color:#FB7299;cursor:pointer}' +
      '.bsr-mp-no{font-size:10px;font-weight:700;color:#8a8595;white-space:nowrap}' +
      '.bsr-mp-no em{display:block;font-style:normal;font-size:8px;color:#FB7299;line-height:1.1}' +
      '.bsr-mp-tt{font-size:11px;color:#4a4652;line-height:1.4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.bsr-mp-du{font-size:9px;color:#b0acb8;font-variant-numeric:tabular-nums}' +
      '.bsr-mp-btn{font-size:10px;line-height:1;padding:4px 8px;border:1px solid #f3c2d3;border-radius:6px;background:#fff7fa;color:#d94a72;cursor:pointer;font-family:inherit;white-space:nowrap}' +
      '.bsr-mp-row.done .bsr-mp-no{color:#0a8f5f}' +
      '.bsr-mp-row.done .bsr-mp-btn{border-color:#bfe7d1;background:#f1fbf5;color:#0a8f5f}' +
      '.bsr-mp-row.run{background:#fffaf0}' +
      '.bsr-mp-row.bad .bsr-mp-no{color:#c0392b}' +
      '.bsr-mp-err{font-size:10px;color:#c0392b;padding:0 8px 4px 56px;line-height:1.4}' +
      '.bsr-mp-bar{position:sticky;bottom:0;display:flex;align-items:center;gap:6px;padding:6px 8px;background:rgba(255,255,255,.94);border-top:1px solid #f0edf5;backdrop-filter:blur(6px)}' +
      '.bsr-mp-count{font-size:10px;color:#8a8595;margin-right:auto}' +
      '.bsr-mp-count b{color:#FB7299}' +
      '.bsr-mp-clear,.bsr-mp-merge{font-size:10px;line-height:1;padding:5px 9px;border-radius:7px;border:1px solid #e6e2ee;background:#fff;color:#6b6676;cursor:pointer;font-family:inherit;white-space:nowrap}' +
      '.bsr-mp-merge{border-color:#FB7299;background:#FB7299;color:#fff;font-weight:600}' +
      '.bsr-mp-clear[disabled],.bsr-mp-merge[disabled]{opacity:.45;cursor:default}' +
      '.bsr-wtip{font-size:10px;color:#888;line-height:1.6;margin-bottom:6px}' +
      '.bsr-wrow{display:flex;align-items:center;gap:8px;margin:5px 0;font-size:11px}' +
      '.bsr-wrow label{flex:none;width:120px;color:#555;cursor:pointer;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.bsr-wrow input[type=range]{flex:1;min-width:0;height:16px;accent-color:#7C5CBF;cursor:pointer}' +
      '.bsr-keywrap .eye{position:absolute;right:8px;top:50%;transform:translateY(-50%);cursor:pointer;font-size:13px;color:#999;user-select:none}' +
      '.bsr-keywrap{position:relative}' +
      '.bsr-keywrap .eye{position:absolute;right:8px;top:50%;transform:translateY(-50%);cursor:pointer;font-size:13px;color:#999;user-select:none}' +
      '.bsr-save{width:100%;margin-top:10px;background:#7C5CBF}' +
      '#bsr-toast{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);background:#4ecca3;color:#111;padding:12px 22px;border-radius:10px;font-size:14px;font-weight:700;z-index:1000000;opacity:0;transition:.25s;pointer-events:none;max-width:80vw;text-align:center}' +
      '#bsr-toast.show{opacity:1}' +
      // ================= v9.6 主题系统 =================
      // 为什么是「覆盖层」而不是改写上面所有硬编码色：亮色样式是逐年调出来的，
      // 全量重写风险大且无法一眼比对；覆盖层只在 data-theme=dark 下生效，
      // 亮色模式字节不变，零回归风险。新增元素记得同步到这里。
      '#bsr-root{--bsr-bg:#ffffff;--bsr-bg2:#ffffff;--bsr-fg:#222222;--bsr-muted:#888888;--bsr-line:#eeeeee;--bsr-soft:#fafafa;--bsr-input:#ffffff;--bsr-shadow:0 8px 40px rgba(0,0,0,.18)}' +
      '#bsr-root[data-theme="dark"]{--bsr-bg:#1b1b1f;--bsr-bg2:#232329;--bsr-fg:#ececf1;--bsr-muted:#9a9aa3;--bsr-line:#34343d;--bsr-soft:#26262d;--bsr-input:#141418;--bsr-shadow:0 10px 44px rgba(0,0,0,.6)}' +
      '#bsr-root[data-theme="dark"] #bsr-panel{background:var(--bsr-bg);color:var(--bsr-fg);box-shadow:var(--bsr-shadow);border:1px solid var(--bsr-line)}' +
      '#bsr-root[data-theme="dark"] .bsr-h{background:linear-gradient(135deg,#b83a63,#FB7299)}' +
      '#bsr-root[data-theme="dark"] .bsr-title{color:var(--bsr-muted)}' +
      '#bsr-root[data-theme="dark"] .bsr-sel{background:var(--bsr-input);color:var(--bsr-fg);border-color:var(--bsr-line)}' +
      '#bsr-root[data-theme="dark"] .bsr-ta{background:var(--bsr-input);color:var(--bsr-fg);border-color:var(--bsr-line)}' +
      '#bsr-root[data-theme="dark"] .bsr-line:hover{background:var(--bsr-soft)}' +
      '#bsr-root[data-theme="dark"] .bsr-line.cur{background:#3a2230;box-shadow:inset 3px 0 0 #FB7299}' +
      '#bsr-root[data-theme="dark"] .bsr-line.hit{background:#3a3520}' +
      '#bsr-root[data-theme="dark"] .bsr-ts{color:var(--bsr-muted)}' +
      '#bsr-root[data-theme="dark"] .bsr-st{color:var(--bsr-muted)}' +
      '#bsr-root[data-theme="dark"] .bsr-prog{color:#7ab7f0}' +
      '#bsr-root[data-theme="dark"] .bsr-bar{background:var(--bsr-soft)}' +
      '#bsr-root[data-theme="dark"] .bsr-barinfo{color:#7ab7f0}' +
      '#bsr-root[data-theme="dark"] .bsr-chunks{background:var(--bsr-soft);color:var(--bsr-muted)}' +
      '#bsr-root[data-theme="dark"] .bsr-step{color:#6a6a72;border-top-color:var(--bsr-line)}' +
      '#bsr-root[data-theme="dark"] .bsr-meta{color:#b9b9c0}' +
      '#bsr-root[data-theme="dark"] .bsr-meta b{color:#FF8FB1}' +
      '#bsr-root[data-theme="dark"] .bsr-live{background:var(--bsr-soft);color:#cfcfd6;border-left-color:#4ecca3}' +
      '#bsr-root[data-theme="dark"] .bsr-live .t{color:#7ab7f0}' +
      '#bsr-root[data-theme="dark"] .bsr-setbox{border-color:var(--bsr-line)}' +
      '#bsr-root[data-theme="dark"] .bsr-setbox label{color:var(--bsr-muted)}' +
      '#bsr-root[data-theme="dark"] .bsr-setbox .chk{color:#c5c5cc}' +
      '#bsr-root[data-theme="dark"] .bsr-setbox input[type=password],#bsr-root[data-theme="dark"] .bsr-setbox input[type=text],#bsr-root[data-theme="dark"] .bsr-setbox select{background:var(--bsr-input);color:var(--bsr-fg);border-color:var(--bsr-line)}' +
      '#bsr-root[data-theme="dark"] .bsr-inv{background:linear-gradient(135deg,#2a2418,#2a1c26);border-color:#7a5a2a}' +
      '#bsr-root[data-theme="dark"] .bsr-inv-t{color:#f0c078}' +
      '#bsr-root[data-theme="dark"] .bsr-inv-t b{color:#ffb35c}' +
      '#bsr-root[data-theme="dark"] .bsr-model-note{color:#d0a068}' +
      '#bsr-root[data-theme="dark"] .bsr-model-note a{color:#7ab7f0}' +
      '#bsr-root[data-theme="dark"] .bsr-credit{background:var(--bsr-bg);color:#8a8a92;border-top-color:var(--bsr-line)}' +
      '#bsr-root[data-theme="dark"] .bsr-credit a{color:#b9a3ff}' +
      '#bsr-root[data-theme="dark"] .bsr-tabs{background:var(--bsr-bg);border-bottom-color:var(--bsr-line)}' +
      '#bsr-root[data-theme="dark"] .bsr-tab{color:var(--bsr-muted)}' +
      '#bsr-root[data-theme="dark"] .bsr-input{background:var(--bsr-input);color:var(--bsr-fg);border-color:var(--bsr-line)}' +
      '#bsr-root[data-theme="dark"] .bsr-res{border-color:var(--bsr-line)}' +
      '#bsr-root[data-theme="dark"] .bsr-res:hover{border-color:#FB7299;background:#2a1f27}' +
      '#bsr-root[data-theme="dark"] .bsr-res-t{color:var(--bsr-fg)}' +
      '#bsr-root[data-theme="dark"] .bsr-res-m{color:var(--bsr-muted)}' +
      '#bsr-root[data-theme="dark"] .bsr-empty{color:#8a8a92}' +
      '#bsr-root[data-theme="dark"] .bsr-part{background:#232329;border-color:#33333c}' +
      '#bsr-root[data-theme="dark"] .bsr-part .tt{color:#d6d6dc}' +
      '#bsr-root[data-theme="dark"] .bsr-partget{background:#2c2230;border-color:#5a3a4a;color:#f08bab}' +
      '#bsr-root[data-theme="dark"] .bsr-part.done{background:#1e2a24;border-color:#355445}' +
      '#bsr-root[data-theme="dark"] .bsr-partget[data-done="1"]{background:#1f2f27;border-color:#3d6450;color:#7fd0a6}' +
      '#bsr-root[data-theme="dark"] .bsr-mp{background:#212127;border-color:#34343d}' +
      '#bsr-root[data-theme="dark"] .bsr-mp-title{color:#d6d6dc}' +
      '#bsr-root[data-theme="dark"] .bsr-mp-row:hover{background:#2b2430}' +
      '#bsr-root[data-theme="dark"] .bsr-mp-row.sel{background:#33222b}' +
      '#bsr-root[data-theme="dark"] .bsr-mp-tt{color:#d6d6dc}' +
      '#bsr-root[data-theme="dark"] .bsr-mp-btn{background:#2c2230;border-color:#5a3a4a;color:#f08bab}' +
      '#bsr-root[data-theme="dark"] .bsr-mp-row.done .bsr-mp-btn{background:#1f2f27;border-color:#3d6450;color:#7fd0a6}' +
      '#bsr-root[data-theme="dark"] .bsr-mp-bar{background:rgba(33,33,39,.94);border-top-color:#34343d}' +
      '#bsr-root[data-theme="dark"] .bsr-mp-clear{background:#26262d;border-color:#3a3a44;color:#c9c9d2}' +
      '#bsr-root[data-theme="dark"] .bsr-wtip{color:var(--bsr-muted)}' +
      '#bsr-root[data-theme="dark"] .bsr-wrow label{color:#c5c5cc}' +
      '#bsr-root[data-theme="dark"] .bsr-findinfo{color:#b9a3ff}' +
      '#bsr-root[data-theme="dark"] .bsr-pbox{border-color:#4a4a55}' +
      '#bsr-root[data-theme="dark"] .bsr-pbox input[type=number]{background:var(--bsr-input);color:var(--bsr-fg);border-color:var(--bsr-line)}' +
      '#bsr-root[data-theme="dark"] .bsr-prompts button{background:var(--bsr-soft);color:#c5c5cc;border-color:#3d3d47}' +
      '#bsr-root[data-theme="dark"] .bsr-prompts button:hover{border-color:#b9a3ff;color:#b9a3ff}' +
      '#bsr-root[data-theme="dark"] .bsr-keywrap .eye{color:var(--bsr-muted)}' +
      '#bsr-root[data-theme="dark"] .bsr-sub.yes{background:#14352a;color:#5fd6a8}' +
      '#bsr-root[data-theme="dark"] .bsr-sub.no{background:#3a2020;color:#ff9a9a}' +
      '#bsr-root[data-theme="dark"] #bsr-toast{background:#2a2a31;color:#ececf1;box-shadow:0 8px 30px rgba(0,0,0,.5)}' +
      // ================= v9.6 交互与可读性增强（明暗通用） =================
      '.bsr-btn{transition:filter .15s,transform .1s}' +
      '.bsr-btn:hover{filter:brightness(1.09)}' +
      '.bsr-btn:active{transform:translateY(1px)}' +
      '.bsr-btn:disabled{opacity:.55;cursor:default}' +
      // v9.19 导出区降噪：原先 8 个高饱和彩色按钮排成一片，像调色板，主操作反而看不见。
      // 现在只留「复制」用品牌粉，其余统一浅底细边，视线先落在唯一的主操作上。
      '.bsr-ops .bsr-c,.bsr-ops .bsr-t,.bsr-ops .bsr-s{background:#f5f5f9;color:#3f3f49;border:1px solid #e8e8f0;font-weight:600;white-space:nowrap;padding:8px 10px}' +
      '.bsr-ops .bsr-c:hover,.bsr-ops .bsr-t:hover,.bsr-ops .bsr-s:hover{background:#ececf5;border-color:#d9d9e6;filter:none}' +
      // 「AI 转写」和「取消」在操作区里是语义按钮，不能跟着导出按钮一起灰掉
      '.bsr-ops .bsr-asr{background:linear-gradient(135deg,#ff9f43,#ff8f00);color:#fff;border:none;font-weight:700;white-space:nowrap}' +
      '.bsr-ops .bsr-cancel{background:#fdecec;color:#c93b3b;border:1px solid #f6d5d5;font-weight:600;white-space:nowrap}' +
      '.bsr-ops .bsr-cancel:hover{background:#fbe0e0;border-color:#f0c2c2;filter:none}' +
      '#bsr-root #bsrCopy{background:linear-gradient(135deg,#FB7299,#FF6B9D);color:#fff;border-color:transparent;box-shadow:0 2px 10px rgba(251,114,153,.30)}' +
      '#bsr-root #bsrCopy:hover{filter:brightness(1.06)}' +
      // 复制成功态：按钮自己变色回话，1.2 秒后自己复原（不留下一个「已完成」的假永久状态）
      '#bsr-root #bsrCopy.done{background:linear-gradient(135deg,#34bb8a,#2aa377);color:#fff;box-shadow:0 2px 10px rgba(52,187,138,.32)}' +
      // 暗色那条 #bsr-root[data-theme="dark"] #bsrCopy 优先级更高，这里必须同层覆盖，否则深色下按了没反应
      '#bsr-root[data-theme="dark"] #bsrCopy.done{background:linear-gradient(135deg,#2fa87a,#23875f);color:#fff}' +
      '#bsr-root[data-theme="dark"] .bsr-ops .bsr-c,#bsr-root[data-theme="dark"] .bsr-ops .bsr-t,#bsr-root[data-theme="dark"] .bsr-ops .bsr-s{background:#26262d;color:#cfcfd8;border-color:#35353f}' +
      '#bsr-root[data-theme="dark"] .bsr-ops .bsr-c:hover,#bsr-root[data-theme="dark"] .bsr-ops .bsr-t:hover,#bsr-root[data-theme="dark"] .bsr-ops .bsr-s:hover{background:#2e2e37;border-color:#45454f}' +
      '#bsr-root[data-theme="dark"] .bsr-ops .bsr-cancel{background:#3a2224;color:#ff9a9a;border-color:#4a2b2e}' +
      '#bsr-root[data-theme="dark"] #bsrCopy{background:linear-gradient(135deg,#FB7299,#FF6B9D);color:#fff;border-color:transparent}' +
      // v9.20 搜索页只留「BV 直取」一件事：标题 + 说明，去掉关键词搜索那套筛选
      '.bsr-bv-head{font-size:12px;font-weight:700;color:#2b2b33;margin:2px 0 8px}' +
      '.bsr-bv-tip{font-size:11px;line-height:1.7;color:#8b8b95;margin:9px 2px 10px}' +
      '#bsr-root[data-theme="dark"] .bsr-bv-head{color:#e8e8f0}' +
      '#bsr-root[data-theme="dark"] .bsr-bv-tip{color:#8f8f9c}' +
      // v9.20 设置页降噪：邀请码从「福袋」改回一条安静的说明；测试连接不再用刺眼的蓝色块
      '.bsr-inv{margin:10px 0 4px;padding:9px 10px;background:#f7f7fb;border:1px solid #ececf3;border-radius:8px;font-size:11px;line-height:1.65}' +
      '.bsr-inv-t{color:#6b6b78;margin-bottom:7px}' +
      '.bsr-inv-t b{color:#3f3f49}' +
      '.bsr-inv-code{background:#fff;color:#3f3f49;border:1px solid #e0e0ea;font-weight:600}' +
      '.bsr-inv-code:hover{background:#f1f1f8;border-color:#d3d3e2}' +
      '.bsr-inv-go{background:transparent;color:#7C5CBF;padding:5px 2px;text-decoration:underline;text-underline-offset:2px}' +
      '.bsr-inv-go:hover{background:transparent;color:#6247a0}' +
      '#bsrSearchBtn{background:linear-gradient(135deg,#FB7299,#FF6B9D);border:none;color:#fff;font-weight:700;box-shadow:0 2px 10px rgba(251,114,153,.28)}' +
      '#bsrSearchBtn:hover{filter:brightness(1.06)}' +
      '#bsrAiTest{background:#f5f5f9;color:#3f3f49;border:1px solid #e8e8f0;font-weight:600}' +
      '#bsrAiTest:hover{background:#ececf5;border-color:#d9d9e6;filter:none}' +
      '#bsr-root[data-theme="dark"] .bsr-inv{background:#22222a;border-color:#33333d}' +
      '#bsr-root[data-theme="dark"] .bsr-inv-t{color:#a0a0ac}' +
      '#bsr-root[data-theme="dark"] .bsr-inv-t b{color:#e4e4ec}' +
      '#bsr-root[data-theme="dark"] .bsr-inv-code{background:#2c2c35;color:#e4e4ec;border-color:#3c3c48}' +
      '#bsr-root[data-theme="dark"] #bsrAiTest{background:#26262d;color:#cfcfd8;border-color:#35353f}' +
      '#bsr-root button:focus-visible,#bsr-root select:focus-visible,#bsr-root input:focus-visible,#bsr-root textarea:focus-visible{outline:2px solid #7C5CBF;outline-offset:1px}' +
      '.bsr-h .th{cursor:pointer;opacity:.9;font-size:13px;user-select:none}' +
      '.bsr-h .th:hover{opacity:1;transform:scale(1.12)}' +
      '.bsr-b::-webkit-scrollbar{width:8px}' +
      '.bsr-b::-webkit-scrollbar-thumb{background:rgba(128,128,140,.35);border-radius:4px}' +
      '.bsr-b::-webkit-scrollbar-thumb:hover{background:rgba(128,128,140,.55)}' +
      '.bsr-ta::-webkit-scrollbar,.bsr-live::-webkit-scrollbar,.bsr-chunks::-webkit-scrollbar{width:8px}' +
      '.bsr-ta::-webkit-scrollbar-thumb,.bsr-live::-webkit-scrollbar-thumb,.bsr-chunks::-webkit-scrollbar-thumb{background:rgba(128,128,140,.35);border-radius:4px}' +
      '.bsr-get{letter-spacing:.3px}' +
      '.bsr-res{box-shadow:0 1px 3px rgba(0,0,0,.04)}' +
      '#bsr-panel{animation:bsrIn .18s ease-out}' +
      '@keyframes bsrIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}' +
      // ================= v9.24 视觉精修层 =================
      // 原则：只增强「正在发生的事」的可见性，不换皮肤。
      // 面板一年里被打开的次数远多于被夸的次数，加东西的标准是「这一眼少问一个问题」：
      // 进度条在动、正在转哪片、并发几路、跳过了几段静音——这四件事都要能一眼看见。
      '.bsr-bar{height:9px;border-radius:6px;box-shadow:inset 0 1px 2px rgba(0,0,0,.07)}' +
      '.bsr-barfill{position:relative;border-radius:6px;overflow:hidden;transition:width .3s cubic-bezier(.33,1,.68,1)}' +
      // 流光：让「卡住了」和「在跑」一眼可分。静止的进度条和死掉的进度条长得一样，这是长任务最大的焦虑源。
      '.bsr-barfill::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 18%,rgba(255,255,255,.6) 50%,transparent 82%);transform:translateX(-110%);animation:bsrSheen 1.7s linear infinite}' +
      '@keyframes bsrSheen{to{transform:translateX(110%)}}' +
      // 正在转的那一片：脉冲小点。几十片里到底哪片在跑，靠颜色差异看不出来，靠动才看得出来。
      '.bsr-chunks .run{position:relative;padding-left:10px}' +
      '.bsr-chunks .run::before{content:"";position:absolute;left:0;top:50%;width:5px;height:5px;margin-top:-2.5px;border-radius:50%;background:#3a8ee6;animation:bsrPulse 1.1s ease-in-out infinite}' +
      '@keyframes bsrPulse{0%,100%{opacity:.3;transform:scale(.75)}50%{opacity:1;transform:scale(1.3)}}' +
      '.bsr-chunks .ok{transition:color .2s}' +
      '.bsr-step{transition:color .2s,border-top-color .2s,transform .2s}' +
      '.bsr-step.on{transform:translateY(-1px)}' +
      '.bsr-btn:active{transform:translateY(1px) scale(.985)}' +
      // 面板阴影分两层：贴边的细影管「浮起来」，大范围柔影管「跟页面分离」。
      // 单层大阴影在浅色页面上会糊成一团灰边。
      '#bsr-panel{border-radius:16px;box-shadow:0 2px 8px rgba(0,0,0,.08),0 14px 46px rgba(0,0,0,.22)}' +
      '#bsr-root[data-theme="dark"] #bsr-panel{box-shadow:0 2px 10px rgba(0,0,0,.5),0 16px 52px rgba(0,0,0,.62)}' +
      // 字幕行左侧细条：扫读时眼睛沿一条竖线走，比整行变色更省注意力
      '.bsr-line{position:relative;transition:background .14s}' +
      '.bsr-line::before{content:"";position:absolute;left:0;top:4px;bottom:4px;width:2px;border-radius:2px;background:transparent;transition:background .14s}' +
      '.bsr-line:hover::before,.bsr-line.cur::before{background:#FB7299}' +
      // FAB 悬停光圈：告诉新用户「这个能点」，但不做常驻呼吸（常驻动效在阅读页上是干扰）
      '#bsr-fab{position:relative}' +
      '#bsr-fab::after{content:"";position:absolute;inset:-4px;border-radius:27px;border:2px solid rgba(251,114,153,.4);opacity:0;transition:opacity .18s,transform .18s;transform:scale(.96)}' +
      '#bsr-fab:hover::after{opacity:1;transform:scale(1)}' +
      // 并发 / 跳段小徽标：如实说明这一轮是怎么跑的
      '.bsr-conc{display:inline-block;font-size:10px;line-height:1.6;padding:0 5px;border-radius:4px;background:#eef3fd;color:#3a6fc4;margin:0 2px;font-variant-numeric:tabular-nums;white-space:nowrap}' +
      '.bsr-conc.warn{background:#fff4e5;color:#a06412}' +
      '#bsr-root[data-theme="dark"] .bsr-conc{background:#1d2734;color:#8ec0f5}' +
      '#bsr-root[data-theme="dark"] .bsr-conc.warn{background:#332818;color:#e2b062}' +
      // 窄屏止损：380px 面板在 375px 手机上会把右边顶出屏幕，改成贴底全宽
      '@media (max-width:480px){' +
        '#bsr-root{right:8px;bottom:76px;left:8px}' +
        '#bsr-panel{right:8px;left:8px;width:auto;bottom:132px;max-height:72vh}' +
        '.bsr-ops .bsr-btn{flex:1 1 calc(50% - 6px)}' +
      '}' +
      // 尊重系统「减少动态效果」：动效是加分项，不是必需品
      '@media (prefers-reduced-motion:reduce){' +
        '.bsr-barfill::after,.bsr-chunks .run::before,#bsr-panel{animation:none!important}' +
        '.bsr-btn,.bsr-line,.bsr-step,.bsr-barfill{transition:none!important}' +
      '}' +
      '</style>' +
      '<button id="bsr-fab" title="字幕提取 · 点开面板（有官方字幕秒取，没字幕可 AI 转写）" aria-label="字幕提取">🎬<span class="lb">字幕</span></button>' +
      '<div id="bsr-panel">' +
      '  <div class="bsr-h">📝 字幕提取 <span class="th" id="bsrThemeBtn" style="margin-left:auto" title="切换深色 / 浅色">🌙</span> <span class="x" id="bsrClose" style="margin-left:8px" title="收起面板">✕</span></div>' +
      '  <div class="bsr-tabs">' +
      '    <div class="bsr-tab on" data-tab="sub">📝 字幕提取</div>' +
      '    <div class="bsr-tab" data-tab="search">🔗 BV 直取</div>' +
      '  </div>' +
      '  <div class="bsr-taskbar" id="bsrTaskBar" style="display:none"></div>' +
      '  <div class="bsr-b">' +
      '    <div class="bsr-pane show" id="bsrPaneSub">' +
      '    <div class="bsr-title" id="bsrTitle">—</div>' +
      // v9.27 分P列表：解析 P1 时就能看到 P2/P3，点行解析、勾选融合（可滚动，不铺满面板）
      '    <div class="bsr-mp" id="bsrMultiP" style="display:none"></div>' +
      '    <button class="bsr-btn bsr-get" id="bsrGet">⚡ 获取字幕</button>' +
      '    <div class="bsr-row" id="bsrLanRow" style="display:none">' +
      '      <select class="bsr-sel" id="bsrLan"></select>' +
      '    </div>' +
      '    <div class="bsr-st" id="bsrStatus"></div>' +
      '    <div class="bsr-prog" id="bsrProg"></div>' +
      '    <div class="bsr-asrbox" id="bsrAsrBox" style="display:none">' +
      '      <div class="bsr-steps" id="bsrSteps">' +
      '        <div class="bsr-step" data-s="download">① 下载</div>' +
      '        <div class="bsr-step" data-s="probe">② 读时长</div>' +
      '        <div class="bsr-step" data-s="decode">③ 解码/录制</div>' +
      '        <div class="bsr-step" data-s="transcribe">④ 转写</div>' +
      '        <div class="bsr-step" data-s="merge">⑤ 合并</div>' +
      '      </div>' +
      '      <div class="bsr-bar"><div class="bsr-barfill" id="bsrBarFill"></div></div>' +
      '      <div class="bsr-barinfo" id="bsrBarInfo"></div>' +
      '      <div class="bsr-meta" id="bsrMeta"></div>' +
      '      <div class="bsr-live" id="bsrLive" style="display:none"></div>' +
      '      <div class="bsr-chunks" id="bsrChunks"></div>' +
      '      <div class="bsr-row" id="bsrResumeRow" style="display:none;margin-top:6px;font-size:11px;color:#888;align-items:center">' +
      '        <span id="bsrResumeTip">已从断点继续</span>' +
      '        <button class="bsr-btn bsr-cancel" id="bsrAsrRestart" style="flex:none;margin-left:auto;font-size:11px;padding:3px 8px" title="放弃磁盘保存的已完成批次，从第 1 批重新开始（当前正在转写的那批结果会丢弃，已花的额度不退）">↺ 重新开始</button>' +
      '      </div>' +
      '    </div>' +
      '    <div class="bsr-subfind" id="bsrFindRow" style="display:none">' +
      '      <input class="bsr-input" id="bsrFind" placeholder="在字幕里找词（多词空格分开；命中行即导出范围）" autocomplete="off" />' +
      '      <button type="button" class="bsr-btn bsr-c" id="bsrFindClear" style="flex:none" title="清空检索，恢复全篇">✕</button>' +
      '    </div>' +
      '    <div class="bsr-findinfo" id="bsrFindInfo" style="display:none"></div>' +
      // v9.21.2：历史入口上移到正文之前，一打开就能看到；空态也保留这一行，不再整块消失
      '    <div class="bsr-set bsr-histtoggle" id="bsrHistoryToggle">🗂 历史结果（<span id="bsrHistoryCount">0</span> 条 · 最多 5 个视频）<span id="bsrHistArrow">▸</span> · 点条目查看，右侧复制</div>' +
      '    <div class="bsr-pbox" id="bsrHistoryBox">' +
      '      <div class="bsr-hist" id="bsrHistoryList"></div>' +
      '      <div class="bsr-histfoot"><button type="button" class="bsr-histclear" id="bsrHistClear">清空历史</button></div>' +
      '      <div class="bsr-wtip">切换视频不会中断解析：正在跑的任务会转入后台继续，完成后自动存到这里（最多留 5 个视频，多 P 合集的所有 P 都算同一个视频）。刷新页面后历史也会保留。</div>' +
      '    </div>' +
      '    <div class="bsr-ta bsr-lines" id="bsrOut" tabindex="0" title="点某一行可以跳到视频的对应时间（可在设置里关掉）"></div>' +
      '    <div class="bsr-ops" id="bsrOps" style="display:none">' +
      '      <button class="bsr-btn bsr-c" id="bsrCopy">📋 复制</button>' +
      '      <button class="bsr-btn bsr-t" id="bsrTxt">⬇ TXT</button>' +
      '      <button class="bsr-btn bsr-s" id="bsrSrt">⬇ SRT</button>' +
      '      <button class="bsr-btn bsr-t" id="bsrAiTxt" title="剥掉时间戳的纯文本，喂给 AI 做总结最省 token">🤖 AI 文本</button>' +
      '      <button class="bsr-btn bsr-t" id="bsrAnchor" title="带章节级时间锚点，适合人读与跳转">⏱ 锚点稿</button>' +
      '      <button class="bsr-btn bsr-s" id="bsrVtt" title="WebVTT 格式，可挂播放器或导进剪辑软件">⬇ VTT</button>' +
      '      <button class="bsr-btn bsr-s" id="bsrMd" title="Markdown，适合丢进笔记软件 / 仓库 / 给 AI 当上下文">⬇ MD</button>' +
      '      <button class="bsr-btn bsr-cancel" id="bsrCorrect" style="display:none" title="用 chat 模型只改错别字/同音字/专有名词，不改句式">✨ AI 纠错</button>' +
      '      <button class="bsr-btn bsr-asr" id="bsrAsrBtn" style="display:none">🎙 AI 转写</button>' +
      '      <button class="bsr-btn bsr-asr" id="bsrUnlock" style="display:none">▶ 解锁播放并继续（浏览器自动播放限制）</button>' +
      '      <button class="bsr-btn bsr-cancel" id="bsrCancel" style="display:none">✖ 取消</button>' +
      '    </div>' +
      '    <div class="bsr-histbar" id="bsrHistViewBar" style="display:none">' +
      '      <span id="bsrHistViewTitle">正在查看历史结果</span>' +
      '      <button class="bsr-btn bsr-t" id="bsrHistViewBack">↩ 返回当前视频</button>' +
      '    </div>' +
      '    <div class="bsr-set" id="bsrAxisToggle">⏱ 时间轴（对不上就整体挪 · 只导出后半段）</div>' +
      '    <div class="bsr-pbox" id="bsrAxisBox">' +
      '      <div class="bsr-wrow"><label>整体偏移（秒，可负）</label><input type="number" id="bsrShift" step="0.5" placeholder="0" /></div>' +
      '      <div class="bsr-prompts">' +
      '        <button type="button" id="bsrFromNow">⏱ 只保留当前播放位置之后</button>' +
      '        <button type="button" id="bsrAxisClear">✕ 清除校正</button>' +
      '      </div>' +
      '      <div class="bsr-wtip" id="bsrAxisTip">偏移只改导出文件里的时间戳（和点击跳转落点），不改文字；「只保留当前位置之后」会同时收窄文本框与所有导出。</div>' +
      '    </div>' +
      '    <div class="bsr-set" id="bsrPromptToggle">🧠 AI 总结提示词（复制后直接粘给 AI）</div>' +
      '    <div class="bsr-pbox" id="bsrPromptBox">' +
      '      <div class="bsr-prompts" id="bsrPrompts"></div>' +
      '      <div class="bsr-wtip" id="bsrPromptTip">点了就把「提示词 + 当前稿子」一起复制，粘进任意 AI 对话框即可。检索有命中时只带命中行。</div>' +
      '    </div>' +
      '    </div>' +
      '    <div class="bsr-pane" id="bsrPaneSearch">' +
      '      <div class="bsr-bv-head">粘贴 BV 号或视频链接，直接取字幕</div>' +
      '      <div class="bsr-searchbar">' +
      '        <input class="bsr-input" id="bsrSearchKw" placeholder="BV1xx411c7mD 或视频链接" />' +
      '        <button class="bsr-btn bsr-s" id="bsrSearchBtn" style="flex:none">获取</button>' +
      '      </div>' +
      '      <div class="bsr-bv-tip">不用打开视频页：直接连 B 站接口把字幕取回来，取到后进「🗂 历史结果」查看、复制、导出。多 P 合集会先列出所有分 P，点哪个取哪个，已取的点「📋 复制」；没有现成字幕时会给你一个跳转入口去用 AI 转写。</div>' +
      '      <div style="display:none">' +
      '        <select id="bsrSearchPlatform"><option value="bilibili">B站</option><option value="youtube">YouTube</option></select>' +
      '        <select id="bsrSearchOrder"><option value="totalrank">综合</option></select>' +
      '        <input type="checkbox" id="bsrSearchNative" /><select id="bsrSearchMinPlay"><option value="0">0</option></select>' +
      '      </div>' +
      '      <div class="bsr-st" id="bsrSearchStatus"></div>' +
      '      <div id="bsrSearchResults"></div>' +
      '    </div>' +
      '    <div class="bsr-set" id="bsrSetToggle">⚙ 设置（AI 转写 / 翻译）<span style="float:right;font-weight:400;color:#b0b0ba;font-size:11px">v9.30.0</span></div>' +
      '    <div class="bsr-setbox" id="bsrSetBox">' +
      '      <div class="bsr-set" style="margin-top:0">▍第一步 · 配置 AI（只有「无字幕要转写」或「要翻译」时才需要）</div>' +
      '      <div class="bsr-model-note">视频自带字幕时，不用 Key 也能取。这里是给「没有字幕、要 AI 听音频转文字」准备的。</div>' +
      '      <label>AI 厂商（决定请求发到哪家；支持转写的会标注）</label>' +
      '      <select id="bsrAiProvider">' +
      '        <option value="siliconflow">硅基流动 SiliconFlow（支持转写 · 有免费额度）</option>' +
      '        <option value="openai">OpenAI（支持转写）</option>' +
      '        <option value="deepseek">DeepSeek（仅翻译，不支持转写）</option>' +
      '        <option value="openrouter">OpenRouter（支持转写）</option>' +
      '        <option value="custom">自定义 OpenAI 兼容端点</option>' +
      '      </select>' +
      '      <div id="bsrAiBaseWrap" style="display:none">' +
      '        <label>自定义 API 根地址（如 https://your-host/v1，不含末尾 /）</label>' +
      '        <input type="text" id="bsrAiBase" placeholder="https://..." autocomplete="off" />' +
      '        <label>自定义音频转写端点（留空用 /audio/transcriptions）</label>' +
      '        <input type="text" id="bsrAiAudioEp" placeholder="/audio/transcriptions" autocomplete="off" />' +
      '      </div>' +
      '      <label id="bsrKeyLabel">API Key（无字幕转写 / 翻译用）</label>' +
      '      <div class="bsr-keywrap">' +
      '        <input type="password" id="bsrKey" placeholder="sk-..." autocomplete="off" />' +
      '        <span class="eye" id="bsrEye">👁</span>' +
      '      </div>' +
      '      <button type="button" class="bsr-btn bsr-s" id="bsrAiTest" style="margin:6px 0 0;width:100%">测试连接（验证 Key 是否有效，不烧额度）</button>' +
      '      <div class="bsr-inv" id="bsrInvBox">' +
      '        <div class="bsr-inv-t">还没有 API Key：可先在硅基流动注册，新用户有赠送额度，足够跑完一批转写。</div>' +
      '        <div class="bsr-inv-r">' +
      '          <button type="button" class="bsr-inv-code" id="bsrInviteCopy">复制邀请码 axOmWfWi</button>' +
      '          <a class="bsr-inv-go" href="https://cloud.siliconflow.cn/i/axOmWfWi" target="_blank" rel="noopener">打开注册页</a>' +
      '        </div>' +
      '      </div>' +
      '      <div class="bsr-set">▍第二步 · 什么时候自动转写</div>' +
      '      <label class="chk"><input type="checkbox" id="bsrAsrOn" /> 无字幕时自动 AI 语音转写</label>' +
      '      <label class="chk"><input type="checkbox" id="bsrAsrFb" /> 字幕获取失败时自动转写</label>' +
      '      <label class="chk"><input type="checkbox" id="bsrAsrForce" /> 始终使用音频转写（无视自带字幕）</label>' +
      '      <div class="bsr-set">▍转写参数（默认即可，长视频再调）</div>' +
      '      <label>转写语言（无字幕时）</label>' +
      '      <select id="bsrAsrLang">' +
      '        <option value="auto">自动识别</option>' +
      '        <option value="zh">中文</option>' +
      '        <option value="en">英文</option>' +
      '        <option value="ja">日文</option>' +
      '        <option value="ko">韩文</option>' +
      '        <option value="yue">粤语</option>' +
      '      </select>' +
      '      <label>转写模型（可点选预设，也可手填任意 OpenAI 兼容模型名）</label>' +
      '      <input type="text" id="bsrAsrModel" list="bsrAsrModelList" placeholder="模型名" autocomplete="off" />' +
      '      <datalist id="bsrAsrModelList"></datalist>' +
      '      <div class="bsr-model-note" id="bsrAsrNote"></div>' +
      '      <label>分片时长（长视频转写）</label>' +
      '      <select id="bsrChunk">' +
      '        <option value="5">5 分钟/片</option>' +
      '        <option value="10">10 分钟/片</option>' +
      '        <option value="15">15 分钟/片</option>' +
      '        <option value="20">20 分钟/片</option>' +
      '      </select>' +
      // v9.24 并发转写：分批切法不变（每批仍是 2 分钟音频），只是让多批同时排队识别。
      // 送进模型的音频与串行逐字节相同，所以这是「省等待」，不是「降精度换速度」。
      '      <label>转写并发（长视频提速，识别内容不变）</label>' +
      '      <select id="bsrConc">' +
      '        <option value="1">单路（最稳，不撞限流）</option>' +
      '        <option value="2">2 路</option>' +
      '        <option value="3">3 路（推荐）</option>' +
      '        <option value="4">4 路（更快，可能撞限流）</option>' +
      '        <option value="6">6 路（极快，需厂商放宽限额）</option>' +
      '      </select>' +
      '      <label class="chk"><input type="checkbox" id="bsrSkipSilence" /> 跳过静音段（纯音乐与静音不送识别）</label>' +
      '      <label>超长视频策略（3 小时级音频防内存爆）</label>' +
      '      <select id="bsrLongMode">' +
      '        <option value="auto">自动（推荐：大音频走播放录制）</option>' +
      '        <option value="decode">始终整体解码（最快·吃内存）</option>' +
      '        <option value="record">始终播放录制（最稳·慢）</option>' +
      '      </select>' +
      '      <label>播放录制倍速（越高越快·识别率略降）</label>' +
      '      <select id="bsrPlayRate">' +
      '        <option value="2">2 倍速（最准）</option>' +
      '        <option value="4">4 倍速（推荐）</option>' +
      '        <option value="8">8 倍速（快）</option>' +
      '        <option value="16">16 倍速（极快）</option>' +
      '      </select>' +
      '      <div class="bsr-set">▍翻译（有字幕时才会用到）</div>' +
      '      <label>翻译为（有字幕时才生效）</label>' +
      '      <select id="bsrTrans">' +
      '        <option value="none">不翻译（保留原语言）</option>' +
      '        <option value="zh">中文</option>' +
      '        <option value="en">英文</option>' +
      '        <option value="ja">日文</option>' +
      '        <option value="ko">韩文</option>' +
      '        <option value="fr">法文</option>' +
      '        <option value="de">德文</option>' +
      '        <option value="es">西班牙文</option>' +
      '        <option value="pt">葡萄牙文</option>' +
      '        <option value="ru">俄文</option>' +
      '        <option value="ar">阿拉伯文</option>' +
      '      </select>' +
      '      <label>翻译模型（可点选预设，也可手填任意 OpenAI 兼容模型名）</label>' +
      '      <input type="text" id="bsrTModel" list="bsrTModelList" placeholder="模型名" autocomplete="off" />' +
      '      <datalist id="bsrTModelList"></datalist>' +
      '      <label class="chk"><input type="checkbox" id="bsrPolishOn" /> 字幕增强：补标点 + 合并碎句 + 去重复行（免费·推荐）</label>' +
      '      <label class="chk"><input type="checkbox" id="bsrHotwordsOn" /> ASR 热词注入：拿视频标题/标签提升专名识别（免费）</label>' +
      '      <label>自定义热词（逗号分隔，叠加在自动热词上，如：蓝桥杯,STM32,寄存器）</label>' +
      '      <input type="text" id="bsrCustomHotwords" placeholder="留空则只用视频自身元数据" autocomplete="off" />' +
      '      <label class="chk"><input type="checkbox" id="bsrLlmCorrect" /> LLM 轻量纠错（付费：纠错按钮只改错字不改句式）</label>' +
      '      <div class="bsr-set">▍其他（可全部忽略）</div>' +
      '      <label>YouTube Data API Key（搜索筛选 Tab 搜 YouTube 用，可选）</label>' +
      '      <div class="bsr-keywrap">' +
      '        <input type="password" id="bsrYtKey" placeholder="AIza..." autocomplete="off" />' +
      '        <span class="eye" id="bsrYtEye">👁</span>' +
      '      </div>' +
      '      <label class="chk"><input type="checkbox" id="bsrAutoFetchPage" /> 换分 P（?p=2）后自动重新获取字幕（只多一次字幕请求，不烧额度）</label>' +
      '      <label class="chk"><input type="checkbox" id="bsrAutoFetch" /> 进入视频自动获取字幕并复制到剪贴板（默认关，开启即自动取+复制）</label>' +
      '      <label>导出按钮（AI 文本 / 锚点稿）的动作</label>' +
      '      <select id="bsrExportMode">' +
      '        <option value="copy">只复制到剪贴板（推荐·不落文件）</option>' +
      '        <option value="download">只下载 .txt 文件</option>' +
      '        <option value="both">复制 + 下载</option>' +
      '      </select>' +
      '      <div class="bsr-model-note">「📋 复制 / ⬇ TXT / ⬇ SRT」三个主按钮不受此项影响：复制始终只复制，下载始终只下载。</div>' +
      '      <label>面板主题（深色模式）</label>' +
      '      <select id="bsrTheme">' +
      '        <option value="auto">跟随系统（推荐）</option>' +
      '        <option value="light">始终浅色</option>' +
      '        <option value="dark">始终深色</option>' +
      '      </select>' +
      '      <label class="chk"><input type="checkbox" id="bsrHotkeys" /> 快捷键：Alt+S 开合面板 · Esc 收起 · Ctrl/⌘+Enter 取字幕（输入框内不抢键）</label>' +
      '      <label class="chk"><input type="checkbox" id="bsrClickSeek" /> 点击字幕某一行时，视频跳到对应时间</label>' +
      '      <button class="bsr-btn bsr-s bsr-save" id="bsrSaveSet">保存设置</button>' +
      '    </div>' +
      '  </div>' +
      '  <div class="bsr-credit">ReTri 出品 · 开源免费 · <a href="https://github.com/huanweide/bili-subtitle-universal" target="_blank" rel="noopener">GitHub ⭐ 好用点个 Star</a></div>' +
      '</div>' +
      '<div class="bsr-mini" id="bsrMini">🎧 转写中 0%</div>' +
      '<div id="bsr-toast"></div>';
    document.body.appendChild(root);

    root.querySelector('#bsr-fab').onclick = function () { togglePanel(); };
    // v9.9 快捷键：Alt+S 开合面板 / Esc 收起 / Ctrl(Cmd)+Enter 取字幕。
    // 在输入框里打字时不抢键，否则在搜索框里打 s 就把面板关了——那是最招骂的一类快捷键。
    document.addEventListener('keydown', function (e) {
      if (!SETTINGS.hotkeysOn) return;
      var t = e.target;
      var typing = !!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable));
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 's' || e.key === 'S' || e.code === 'KeyS')) {
        e.preventDefault(); e.stopPropagation(); togglePanel(); return;
      }
      if (e.key === 'Escape' && !typing) {
        var p = root.querySelector('#bsr-panel');
        if (p && p.classList.contains('show')) { e.stopPropagation(); p.classList.remove('show'); render(); }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); getSubtitles(); }
    }, true);
    // 胶囊：转写中把面板收成一个小圆条，不挡视频；点一下再展开
    // 点小条 = 展开面板（小条只在面板收起时出现，不存在「收起小条」这个动作）
    root.querySelector('#bsrMini').onclick = function () {
      root.querySelector('#bsr-panel').classList.add('show');
      render();
    };
    root.querySelector('#bsrClose').onclick = function () { root.querySelector('#bsr-panel').classList.remove('show'); render(); };
    applyTheme();   // v9.6：建好 DOM 立刻落一次主题，避免第一帧闪白
    // 跟随系统：用户在系统/浏览器里切深色，面板实时跟上
    try {
      if (window.matchMedia) {
        var mq = window.matchMedia('(prefers-color-scheme: dark)');
        var onScheme = function () { if ((SETTINGS.theme || 'auto') === 'auto') applyTheme(); };
        if (mq.addEventListener) mq.addEventListener('change', onScheme);
        else if (mq.addListener) mq.addListener(onScheme);   // 老 Safari
      }
    } catch (e) {}
    root.querySelector('#bsrThemeBtn').onclick = function () { toggleTheme(); };
    root.querySelector('#bsrGet').onclick = function () { syncRouteNow(); getSubtitles(); };
    // v9.9：检索命中时只导命中行（activeBody 已处理「空关键词」与「零命中」两种兜底）
    root.querySelector('#bsrCopy').onclick = function () {
      var btn = this;
      copyText(state.body ? bodyToTxt(activeBody() || []) : getVideoInfoText(), false, function (ok) {
        if (!ok) return;   // 失败由 toast 说，按钮不假报成功
        if (!btn.dataset.label) btn.dataset.label = btn.textContent;
        btn.textContent = '✓ 已复制';
        btn.classList.add('done');
        clearTimeout(btn._t);
        btn._t = setTimeout(function () {
          btn.textContent = btn.dataset.label || '📋 复制';
          btn.classList.remove('done');
        }, 1200);
      });
    };
    root.querySelector('#bsrTxt').onclick = function () { if (viewState().body) download(safeName(viewState().title) + (viewState().totalPages > 1 ? '_P' + viewState().page : '') + '_' + viewState().lan + '.txt', '\uFEFF' + bodyToTxt(activeBody() || [])); };
    root.querySelector('#bsrSrt').onclick = function () { if (viewState().body) download(safeName(viewState().title) + (viewState().totalPages > 1 ? '_P' + viewState().page : '') + '_' + viewState().lan + '.srt', '\uFEFF' + bodyToSrt(activeBody() || []), 'text/plain;charset=utf-8'); };
    root.querySelector('#bsrVtt').onclick = function () {
      if (!state.body) return;
      download(safeName(state.title) + (state.totalPages > 1 ? '_P' + state.page : '') + '_' + state.lan + '.vtt', '\uFEFF' + SubExport.bodyToVtt(activeBody() || []), 'text/vtt;charset=utf-8');
    };
    root.querySelector('#bsrMd').onclick = function () {
      if (!state.body) return;
      var md = SubExport.bodyToMd(activeBody() || [], { title: viewState().title, up: viewState().up, lan: viewState().lan, page: viewState().page, totalPages: viewState().totalPages });
      download(safeName(state.title) + (state.totalPages > 1 ? '_P' + state.page : '') + '_' + state.lan + '.md', '\uFEFF' + md, 'text/markdown;charset=utf-8');
    };
    // v9.11 时间轴校正：转写时间轴整体早/晚几秒是常态（识别按片算，误差会累积），
    // 看了一半想只导出剩下的一半也很常见。这两件事以前都得导出后自己处理。
    var axisBox = root.querySelector('#bsrAxisBox');
    root.querySelector('#bsrAxisToggle').onclick = function () {
      if (!state.body) { toast('请先获取字幕'); return; }
      axisBox.classList.toggle('show');
    };
    var shiftInput = root.querySelector('#bsrShift');
    if (shiftInput) {
      shiftInput.oninput = function () {
        var n = parseFloat(shiftInput.value);
        state.shiftSec = isFinite(n) ? n : 0;
        render();
        shiftInput.focus();
      };
    }
    root.querySelector('#bsrFromNow').onclick = function () {
      if (!state.body) { toast('请先获取字幕'); return; }
      var v = state.html5Video || document.querySelector('video');
      if (!v || !isFinite(v.currentTime)) { toast('这个页面读不到播放位置'); return; }
      state.rangeFrom = Math.floor(v.currentTime);
      toast('已只保留 ' + SubExport.fmtClock(state.rangeFrom) + ' 之后的内容');
      render();
    };
    root.querySelector('#bsrAxisClear').onclick = function () {
      state.shiftSec = 0; state.rangeFrom = 0;
      toast('已清除时间轴校正');
      render();
    };
    // v9.10 AI 总结提示词：同类脚本基本都有「一键复制总结提示词」，本项目以前没有——
    // 用户拿到稿子还得自己想怎么问。四套现成的，点了复制「提示词 + 稿子」直接粘给 AI。
    var promptBox = root.querySelector('#bsrPromptBox');
    root.querySelector('#bsrPromptToggle').onclick = function () {
      if (!state.body) { toast('请先获取字幕'); return; }
      promptBox.classList.toggle('show');
    };
    var promptsHost = root.querySelector('#bsrPrompts');
    SubExport.AI_PROMPTS.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = p.name;
      b.title = p.text;
      b.onclick = function () {
        if (!state.body) { toast('请先获取字幕'); return; }
        copyText(SubExport.buildPrompt(p.id, bodyToTxt(activeBody() || []), 15000));
      };
      promptsHost.appendChild(b);
    });
    // v9.10 点击字幕行跳转：同类脚本的标配交互，本项目以前只能看不能跳
    root.querySelector('#bsrOut').onclick = function (e) {
      if (!SETTINGS.clickSeekOn || !state.body) return;
      var vsClick = viewState();
      // 融合稿来自多个 P，时间戳各自从 0 起，点行跳转只会跳错——只读不跳
      if (vsClick && vsClick.historyView && String(vsClick.lan || '').indexOf('融合') === 0) return;
      var line = e.target.closest ? e.target.closest('.bsr-line') : null;
      if (!line) return;
      var from = Number(line.getAttribute('data-from')) || 0;
      Array.prototype.forEach.call(this.querySelectorAll('.bsr-line'), function (l) { l.classList.remove('cur'); });
      line.classList.add('cur');
      seekTo(from);   // 自带 toast「已跳到 mm:ss」
    };
    // 检索框：输入即筛（不回车也生效），清空按钮恢复全篇
    var findInput = root.querySelector('#bsrFind');
    if (findInput) {
      findInput.oninput = function () { state.searchKw = findInput.value.trim(); render(); findInput.focus(); };
      findInput.onkeydown = function (e) { if (e.key === 'Escape') { findInput.value = ''; state.searchKw = ''; render(); e.stopPropagation(); } };
    }
    var findClear = root.querySelector('#bsrFindClear');
    if (findClear) findClear.onclick = function () { state.searchKw = ''; render(); var fi = root.querySelector('#bsrFind'); if (fi) fi.focus(); };
    root.querySelector('#bsrLan').onchange = function (e) { switchLan(e.target.value); };
    root.querySelector('#bsrCancel').onclick = function () {
      // v9.17：取消要作用在「正在跑的那份状态」上——即便是已转入后台的任务
      var VS = viewState();
      if (VS && VS.asr) { VS.asr.cancel = true; toast('已请求中断，正在收尾…'); }
      else if (jobActive && jobActive.state.asr) { jobActive.state.asr.cancel = true; toast('已请求中断后台任务…'); }
    };
    root.querySelector('#bsrAsrBtn').onclick = function () { syncRouteNow(); runAsr(); };
    // v9.4 断点续传的「重新开始」：清磁盘断点 + 作废当前轮次 + 重启 ASR。
    // asrGen++ 让旧轮次的每处 asrStop 陆续退场（不会污染新轮次的状态）；
    // 音频 blob 已缓存不重下，断点已清，从第 1 批跑起。
    root.querySelector('#bsrAsrRestart').onclick = function () {
      try { SegResume.clearResume(GM_setValue); } catch (e) {}
      try { GM_setValue('bsr_task_v1', ''); } catch (eT3) {}
      pendingTask = null;
      asrGen++;
      toast('已放弃旧进度，从第 1 批重新开始');
      runAsr();
    };
    root.querySelector('#bsrUnlock').onclick = function () {
      var a = recRef.audio;
      if (!a) return;
      a.play().then(function () {
        if (state.asr) state.asr.unlock = false;
        render();
        // 放行 recorderAsr 中等待解锁的 Promise（不释放则转写永久挂起）
        if (recRef.unlockResolve) { var u = recRef.unlockResolve; recRef.unlockResolve = null; u(); }
      }).catch(function () { toast('仍被拦截，请点击页面空白处后重试'); });
    };
    root.querySelector('#bsrSetToggle').onclick = function () { root.querySelector('#bsrSetBox').classList.toggle('show'); };
    // v9.17 历史结果：展开/收起、返回当前视频
    root.querySelector('#bsrHistoryToggle').onclick = function () {
      var hb = root.querySelector('#bsrHistoryBox');
      hb.classList.toggle('show');
      render();
    };
    var histClear = root.querySelector('#bsrHistClear');
    if (histClear) histClear.onclick = function () {
      if (!jobHistory.length) return;
      jobHistory = [];
      saveHistory();
      viewingJobId = 0;
      var hb = root.querySelector('#bsrHistoryBox');
      if (hb) hb.classList.remove('show');
      render();
      toast('历史已清空');
    };
    root.querySelector('#bsrHistViewBack').onclick = function () { closeHistoryJob(); };
    root.querySelector('#bsrEye').onclick = function () {
      var k = root.querySelector('#bsrKey');
      k.type = (k.type === 'password') ? 'text' : 'password';
    };
    root.querySelector('#bsrInviteCopy').onclick = copyInviteCode;
    // v9.15.0 测试连接：对各厂商通用——GET {base}/models + Bearer，200 即 Key 有效，不烧额度。
    // 读输入框的「未保存值」，让用户改完 Key 不用先点保存就能验。
    root.querySelector('#bsrAiTest').onclick = function () {
      var prov = root.querySelector('#bsrAiProvider').value || SETTINGS.aiProvider;
      var key = root.querySelector('#bsrKey').value.trim() || SETTINGS.aiKey;
      if (!key) { toast('先填 API Key 再测试'); return; }
      var base = (prov === 'custom')
        ? (root.querySelector('#bsrAiBase').value.trim() || SETTINGS.aiBase || '')
        : (AI_PROVIDERS[prov] || AI_PROVIDERS.siliconflow).base;
      base = (base || '').replace(/\/+$/, '');
      if (!base) { toast('自定义厂商请先填 API 根地址'); return; }
      toast('正在测试连接…');
      GM_xmlhttpRequest({
        method: 'GET',
        url: base + '/models',
        headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' },
        timeout: 20000,
        onload: function (r) {
          var label = (AI_PROVIDERS[prov] || AI_PROVIDERS.siliconflow).label;
          if (r.status >= 200 && r.status < 300) toast('✅ ' + label + ' 连接成功，Key 有效');
          else toast('❌ 连接失败：HTTP ' + r.status);
        },
        onerror: function () { toast('❌ 连接失败：网络错误'); },
        ontimeout: function () { toast('❌ 连接超时'); }
      });
    };
    root.querySelector('#bsrSaveSet').onclick = function () {
      SETTINGS.aiProvider = root.querySelector('#bsrAiProvider').value;
      SETTINGS.aiKey = root.querySelector('#bsrKey').value.trim();
      SETTINGS.aiBase = root.querySelector('#bsrAiBase').value.trim();
      SETTINGS.aiAudioEp = root.querySelector('#bsrAiAudioEp').value.trim();
      SETTINGS.asrEnable = root.querySelector('#bsrAsrOn').checked;
      SETTINGS.asrFallback = root.querySelector('#bsrAsrFb').checked;
      SETTINGS.asrForce = root.querySelector('#bsrAsrForce').checked;
      SETTINGS.asrLang = root.querySelector('#bsrAsrLang').value;
      SETTINGS.asrModel = root.querySelector('#bsrAsrModel').value;
      SETTINGS.asrChunkMin = parseInt(root.querySelector('#bsrChunk').value, 10) || 10;
      SETTINGS.asrConcurrency = parseInt(root.querySelector('#bsrConc').value, 10) || 3;
      SETTINGS.asrSkipSilence = root.querySelector('#bsrSkipSilence').checked;
      SETTINGS.asrLongMode = root.querySelector('#bsrLongMode').value;
      SETTINGS.asrPlayRate = parseInt(root.querySelector('#bsrPlayRate').value, 10) || 4;
      SETTINGS.translateTo = root.querySelector('#bsrTrans').value;
      SETTINGS.translateModel = root.querySelector('#bsrTModel').value;
      SETTINGS.polishOn = root.querySelector('#bsrPolishOn').checked;
      SETTINGS.hotwordsOn = root.querySelector('#bsrHotwordsOn').checked;
      SETTINGS.llmCorrect = root.querySelector('#bsrLlmCorrect').checked;
      SETTINGS.customHotwords = root.querySelector('#bsrCustomHotwords').value.trim();
      SETTINGS.ytKey = root.querySelector('#bsrYtKey').value.trim();
      SETTINGS.autoFetchOnPageSwitch = root.querySelector('#bsrAutoFetchPage').checked;
      SETTINGS.autoFetch = root.querySelector('#bsrAutoFetch').checked;
      SETTINGS.exportMode = root.querySelector('#bsrExportMode').value;
      SETTINGS.theme = root.querySelector('#bsrTheme').value;
      SETTINGS.hotkeysOn = root.querySelector('#bsrHotkeys').checked;
      SETTINGS.clickSeekOn = root.querySelector('#bsrClickSeek').checked;
      saveSettings();
      applyTheme();
      toast('设置已保存');
      render();
    };
    // ---- v9.14.0 AI 厂商切换：切换预设时同步端点 / Key 提示 / 模型清单 / 邀请位 ----
    function fillModelList(sel, models) {
      var dl = root.querySelector(sel);
      if (!dl) return;
      dl.innerHTML = (models || []).map(function (m) { return '<option value="' + escHtml(m) + '"></option>'; }).join('');
    }
    function refreshProviderUI() {
      var p = currentProvider();
      var isCustom = SETTINGS.aiProvider === 'custom';
      var baseWrap = root.querySelector('#bsrAiBaseWrap');
      if (baseWrap) baseWrap.style.display = isCustom ? 'block' : 'none';
      var keyLabel = root.querySelector('#bsrKeyLabel');
      if (keyLabel) keyLabel.textContent = 'API Key（' + p.label + '，无字幕转写 / 翻译用）';
      var keyInput = root.querySelector('#bsrKey');
      if (keyInput) keyInput.placeholder = p.keyPlaceholder || 'sk-...';
      var invBox = root.querySelector('#bsrInvBox');
      if (invBox) invBox.style.display = (SETTINGS.aiProvider === 'siliconflow') ? 'block' : 'none';
      fillModelList('#bsrAsrModelList', p.supportsAudio ? p.asrModels : []);
      fillModelList('#bsrTModelList', p.chatModels);
      var asrNote = root.querySelector('#bsrAsrNote');
      if (asrNote) {
        var parts = ['由「' + p.label + '」驱动'];
        if (p.freeNote) parts.push(p.freeNote);
        if (!p.supportsAudio) parts.push('（该厂商不提供语音转写端点，仅翻译可用）');
        asrNote.innerHTML = escHtml(parts.join(' · '));
      }
    }
    // 换厂商必须把模型名一起换掉：只刷 datalist 而留着旧 input 的 value，
    // 切到 OpenAI 之后请求里带的还是「FunAudioLLM/SenseVoiceSmall」（抓包实证），
    // 结果就是拿 A 家的模型名去打 B 家的接口，稳稳 404。用户仍可手填覆盖。
    function applyProviderDefaults() {
      var p = currentProvider();
      var asr = root.querySelector('#bsrAsrModel');
      if (asr && p.supportsAudio && p.asrModels && p.asrModels.length) {
        asr.value = p.asrModels[0]; SETTINGS.asrModel = p.asrModels[0];
      }
      var t = root.querySelector('#bsrTModel');
      if (t && p.chatModels && p.chatModels.length) {
        t.value = p.chatModels[0]; SETTINGS.translateModel = p.chatModels[0];
      }
      saveSettings();   // 立刻落盘：换完厂商不点「保存」也别带着上家的模型名发请求
    }
    root.querySelector('#bsrAiProvider').onchange = function () {
      SETTINGS.aiProvider = root.querySelector('#bsrAiProvider').value;
      saveSettings();
      refreshProviderUI();
      applyProviderDefaults();
      toast('已切换 AI 厂商：' + currentProvider().label + '（模型名已换成该厂商默认，可手填覆盖）');
    };
    // ---- v9.2 Tab 切换 ----
    function switchTab(name) {
      Array.prototype.forEach.call(root.querySelectorAll('.bsr-tab'), function (t) {
        t.classList.toggle('on', t.getAttribute('data-tab') === name);
      });
      root.querySelector('#bsrPaneSub').classList.toggle('show', name === 'sub');
      root.querySelector('#bsrPaneSearch').classList.toggle('show', name === 'search');
    }
    Array.prototype.forEach.call(root.querySelectorAll('.bsr-tab'), function (t) {
      t.onclick = function () { switchTab(t.getAttribute('data-tab')); };
    });
    // ---- v9.2 搜索筛选 ----
    root.querySelector('#bsrSearchPlatform').onchange = function (e) { search.platform = e.target.value; SETTINGS.searchPlatform = search.platform; saveSettings(); };
    root.querySelector('#bsrSearchOrder').onchange = function (e) { search.order = e.target.value; };
    root.querySelector('#bsrSearchNative').onchange = function (e) { search.nativeOnly = e.target.checked; };
    root.querySelector('#bsrSearchMinPlay').onchange = function (e) { search.minPlay = Number(e.target.value) || 0; };
    root.querySelector('#bsrSearchKw').onkeydown = function (e) { if (e.key === 'Enter') runSearch(); };
    root.querySelector('#bsrSearchBtn').onclick = function () { search.keyword = root.querySelector('#bsrSearchKw').value; runSearch(); };

    // ---- v9.2 双形态导出 + LLM 纠错 ----
    root.querySelector('#bsrAiTxt').onclick = exportAiText;
    root.querySelector('#bsrAnchor').onclick = exportAnchored;
    root.querySelector('#bsrCorrect').onclick = runLlmCorrect;
    // 结果卡片：点一下直接用本脚本打开该视频（v9.16 起不再有「先展开评分理由」这一层）
    root.querySelector('#bsrSearchResults').onclick = function (e) {
      var t = e.target;
      // v9.21 多 P：点哪一行就取哪个 P，一次只发一个请求
      var pb = t && t.closest ? t.closest('.bsr-partget') : null;
      if (pb) {
        var pn = Number(pb.getAttribute('data-page'));
        var md = search.direct;
        if (!md || !md.multi) return;
        if (pb.getAttribute('data-done') === '1') {
          // 已取过：直接复制这一 P 的字幕，不用再点进历史
          var hj = findJob(search.partDone[pn]);
          if (hj && hj.body) { copyText(bodyToTxt(hj.body), true); toast('已复制 P' + pn + ' 字幕 · ' + (hj.pageTitle || hj.title)); }
          return;
        }
        var pg = null;
        for (var k = 0; k < search.parts.length; k++) {
          if (Number(search.parts[k].page) === pn) { pg = search.parts[k]; break; }
        }
        if (pg) grabPart(md.bvid, pg, { title: md.title, up: md.up, total: md.total });
        return;
      }
      // v9.23：整行优先「解析」：未解析点一下直接开跑；已解析点一下复制（标题 + 链接 + 正文）。
      var row = t && t.closest ? t.closest('.bsr-part') : null;
      if (row && !pb) {
        var rmd = search.direct;
        if (!rmd || !rmd.multi) return;
        var rpn = Number(row.getAttribute('data-page'));
        var rpg = null;
        for (var rk = 0; rk < search.parts.length; rk++) {
          if (Number(search.parts[rk].page) === rpn) { rpg = search.parts[rk]; break; }
        }
        if (rpg) {
          var rid = search.partDone[rpn];
          var rhj = rid ? findJob(rid) : null;
          if (rhj && rhj.body) {
            var rurl = 'https://www.bilibili.com/video/' + rmd.bvid + '?p=' + rpn;
            copyText('P' + rpn + ' ' + (rpg.part || '') + '\n' + rurl + '\n\n' + bodyToTxt(rhj.body), true);
            toast('已复制 P' + rpn + ' 标题 + 字幕（' + rhj.body.length + ' 句）');
          } else {
            grabPart(rmd.bvid, rpg, { title: rmd.title, up: rmd.up, total: rmd.total });
          }
          return;
        }
      }
      if (t && t.closest && t.closest('.bsr-multi-head')) { toast('点下面任意一行，复制该 P 的标题与链接'); return; }
      var direct = e.target && e.target.closest ? e.target.closest('#bsrDirectCard') : null;
      if (direct) { openDirect(); return; }
      var card = e.target && e.target.closest ? e.target.closest('.bsr-res') : null;
      if (!card) return;
      var i = Number(card.getAttribute('data-i'));
      openCandidate(search.items[i]);
    };
    // v9.27 分P面板：勾选 / 点行解析或复制 / 融合解析（一次顺次一个，不并发）
    var mpBox = root.querySelector('#bsrMultiP');
    if (mpBox) mpBox.onclick = function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('#bsrMpMerge')) { fuseSelectedParts(); return; }
      if (t.closest('#bsrMpClear')) { multiP.sel = {}; render(); return; }
      var chk = t.closest('.bsr-mp-check');
      if (chk) { multiP.sel = PartBatch.toggle(multiP.sel, chk.getAttribute('data-page')); render(); return; }
      var row = t.closest('.bsr-mp-row');
      if (!row) return;
      var pn = Number(row.getAttribute('data-page'));
      var hj = findPartJob(state.bvid, pn);
      if (hj && hj.body && hj.body.length) {
        copyText(bodyToTxt(hj.body), true);
        toast('已复制 P' + pn + (hj.pageTitle ? ' ' + hj.pageTitle : '') + ' · ' + hj.body.length + ' 句');
        return;
      }
      var pg = multiPageMeta(pn);
      if (pg) enqueueParts([pg]);
    };
    // 回填设置
    root.querySelector('#bsrAiProvider').value = SETTINGS.aiProvider;
    root.querySelector('#bsrKey').value = SETTINGS.aiKey;
    root.querySelector('#bsrAiBase').value = SETTINGS.aiBase || '';
    root.querySelector('#bsrAiAudioEp').value = SETTINGS.aiAudioEp || '';
    root.querySelector('#bsrAsrOn').checked = SETTINGS.asrEnable;
    root.querySelector('#bsrAsrFb').checked = SETTINGS.asrFallback;
    root.querySelector('#bsrAsrForce').checked = SETTINGS.asrForce;
    root.querySelector('#bsrAsrLang').value = SETTINGS.asrLang;
    root.querySelector('#bsrAsrModel').value = SETTINGS.asrModel;
    root.querySelector('#bsrChunk').value = String(SETTINGS.asrChunkMin);
    root.querySelector('#bsrConc').value = String(SETTINGS.asrConcurrency || 3);
    root.querySelector('#bsrSkipSilence').checked = SETTINGS.asrSkipSilence !== false;
    root.querySelector('#bsrLongMode').value = SETTINGS.asrLongMode;
    root.querySelector('#bsrPlayRate').value = String(SETTINGS.asrPlayRate);
    root.querySelector('#bsrTrans').value = SETTINGS.translateTo;
    root.querySelector('#bsrTModel').value = SETTINGS.translateModel;
    refreshProviderUI();
    root.querySelector('#bsrPolishOn').checked = SETTINGS.polishOn;
    root.querySelector('#bsrHotwordsOn').checked = SETTINGS.hotwordsOn;
    root.querySelector('#bsrLlmCorrect').checked = SETTINGS.llmCorrect;
    root.querySelector('#bsrCustomHotwords').value = SETTINGS.customHotwords;
    root.querySelector('#bsrYtKey').value = SETTINGS.ytKey;
    root.querySelector('#bsrAutoFetchPage').checked = SETTINGS.autoFetchOnPageSwitch;
    root.querySelector('#bsrAutoFetch').checked = SETTINGS.autoFetch;
    root.querySelector('#bsrExportMode').value = SETTINGS.exportMode || 'copy';
    root.querySelector('#bsrTheme').value = SETTINGS.theme || 'auto';
    root.querySelector('#bsrHotkeys').checked = SETTINGS.hotkeysOn;
    root.querySelector('#bsrClickSeek').checked = SETTINGS.clickSeekOn;
    root.querySelector('#bsrSearchPlatform').value = SETTINGS.searchPlatform;
    root.querySelector('#bsrSearchOrder').value = search.order;
    root.querySelector('#bsrSearchNative').checked = search.nativeOnly;
    root.querySelector('#bsrSearchMinPlay').value = String(search.minPlay);
    root.querySelector('#bsrYtEye').onclick = function () {
      var k = root.querySelector('#bsrYtKey');
      k.type = (k.type === 'password') ? 'text' : 'password';
    };
  }

  // v9.16 字幕改可点击行列表：点行跳视频对应时间；检索命中行高亮，让跳转有意义
  function renderLines() {
    var box = root.querySelector('#bsrOut');
    if (!box) return;
    var VS = viewState();   // 查看历史时读历史那份，否则读当前页面
    if (!VS || !VS.body) {
      box.innerHTML = (VS && VS.noSub) ? '<span class="bsr-ph">' + escHtml(getVideoInfoText()) + '</span>' : '<span class="bsr-ph">点击「获取字幕」后，字幕将显示在这里</span>';
      return;
    }
    var body = activeBody() || [];
    box.innerHTML = body.map(function (item) {
      var hit = VS.searchKw ? SubExport.searchBody([item], VS.searchKw).matched : false;
      return '<div class="bsr-line' + (hit ? ' hit' : '') + '" data-from="' + (item.from || 0) + '">' +
        '<span class="bsr-ts">' + SubExport.fmtClock(item.from || 0) + '</span>' +
        // v9.16.1 修：全脚本字幕行的正文字段统一是 content（20+ 处构造点都是它）。
        // 曾经把这里写成别的关键字 → 每行渲染成空串，出现「复制成功但预览区全空白」。
        '<span class="bsr-tx">' + escHtml(item.content || '') + '</span></div>';
    }).join('');
  }

  function render() {
    var VS = viewState();   // v9.17：查看历史时读历史那份，否则读当前页面

    if (!root) return;
    var $ = function (id) { return root.querySelector(id); };
    var titlePrefix = (VS.totalPages > 1 && !(VS.historyView && String(VS.lan || '').indexOf('融合') === 0)) ? 'P' + VS.page + (VS.pageTitle ? ' ' + VS.pageTitle : '') + ' · ' : '';
    $('#bsrTitle').textContent = titlePrefix + (VS.title || '—');
    var btn = $('#bsrGet');
    if (VS.loading) { btn.disabled = true; btn.textContent = '⏳ 处理中...'; }
    else { btn.disabled = false; btn.textContent = '⚡ 获取字幕'; }
    var st = $('#bsrStatus');
    if (VS.err) st.textContent = '⚠️ ' + VS.err;
    else if (VS.loading && VS.asr) st.textContent = '⏳ ' + VS.asr.phase + (VS.asr.total ? '（' + VS.asr.done + '/' + VS.asr.total + '）' : '');
    else if (VS.loading) st.textContent = '正在拉取字幕...';
    // 分站点说人话：YouTube 的音频流带签名取不下来（v9.25 起改借页面播放器录制），
    // 无字幕时给的说法要跟行为一致：可以转写，但方式是「静音快进播放一遍」。
    // 注意 body 有结果时不再说「无字幕」——v9.25 起 YouTube 能出转写结果，
    // 老的分支顺序会让成功的稿子顶着一行「无字幕」提示（真机实测踩到）。
    else if (VS.noSub && !VS.body) st.textContent = (VS.adapter && VS.adapter.id === 'youtube')
      ? 'ℹ️ 该 YouTube 视频没有字幕轨道。点下方「AI 转写」将静音倍速播放一遍视频来听写（期间别操作播放器）'
      : 'ℹ️ 本视频无字幕，点击下方「AI 转写」可语音生成字幕';
    else if (VS.body) {
      var warn = VS.body.incomplete ? ' ⚠️ 字幕可能不完整'
        : (VS.body.estTs ? ' ⚠️ 时间轴为估算（接口未返回时间戳）' : '');
      st.textContent = '✅ ' + VS.body.length + ' 句 · ' + (VS.lan || '') + ' · ' + bodyToTxt(VS.body).replace(/\s/g, '').length + ' 字' + warn;
    } else st.textContent = '';
    var prog = $('#bsrProg');
    var box = $('#bsrAsrBox');
    var mini = $('#bsrMini');
    if (VS.asr) {
      var a = VS.asr;
      var totalN = a.total || 0, doneN = a.done || 0;
      // 五阶段折算成一条总进度：下载 0-20 / 读时长 20-22 / 解码或录制 22-45 / 转写 45-95 / 合并 95-100
      function stageRange(st) {
        if (st === 'download') return [0, 20];
        if (st === 'probe') return [20, 22];
        if (st === 'decode') return [22, 45];
        if (st === 'record') return [22, 45];
        if (st === 'transcribe') return [45, 95];
        if (st === 'merge') return [95, 100];
        return [0, 0];
      }
      var stg = a.stage || 'download';
      var sub = 0;
      if (stg === 'download') sub = (a.progress || 0) / 100;
      else if (stg === 'probe') sub = 0.5;
      else if (stg === 'decode') sub = 0.5;
      else if (stg === 'record' || stg === 'transcribe') sub = totalN ? (doneN / totalN) : 0;
      else sub = 1;
      var rng = stageRange(stg);
      var pct = Math.round(rng[0] + (rng[1] - rng[0]) * Math.max(0, Math.min(1, sub)));
      // 单调保护：降级路径（直传失败转解码、解码失败转录制）会让阶段边界回退，
      // 进度条倒退会让人以为出错了。这里只许前进不许后退。
      if (a._pct != null && pct < a._pct) pct = a._pct; else a._pct = pct;
      box.style.display = 'block';
      $('#bsrBarFill').style.width = pct + '%';

      // 阶段条：走过的打勾、当前的加亮
      var SORDER = ['download', 'probe', 'decode', 'transcribe', 'merge'];
      var active = (stg === 'record') ? 'decode' : stg;
      var ai = SORDER.indexOf(active);
      var steps = $('#bsrSteps').children;
      for (var si = 0; si < steps.length; si++) {
        var idx = SORDER.indexOf(steps[si].getAttribute('data-s'));
        var cls = 'bsr-step' + (idx < ai ? ' done' : (idx === ai ? ' on' : ''));
        if (steps[si].className !== cls) steps[si].className = cls;
      }

      // 实打实的数字：音频多大、多长、转到哪、用了多久、还要多久
      var elapsed = a.t0 ? Math.round((Date.now() - a.t0) / 1000) : 0;
      var etaSec = (pct >= 3 && pct < 100 && elapsed > 0) ? Math.round(elapsed * (100 - pct) / pct) : 0;
      a.eta = etaSec;
      var line2 = [];
      if (a.sizeMB) line2.push('音频 <b>' + a.sizeMB + 'MB</b>');
      if (a.durSec) line2.push('时长 <b>' + fmtDur(a.durSec) + '</b>');
      if (a.playedSec && a.durSec) line2.push('已处理 <b>' + fmtDur(a.playedSec) + '</b> / ' + fmtDur(a.durSec));
      if (elapsed) line2.push('已用 <b>' + fmtDur(elapsed) + '</b>');
      if (etaSec > 0) line2.push('预计还需 <b>' + fmtDur(etaSec) + '</b>');
      $('#bsrMeta').innerHTML = line2.join(' · ');

      var info = [];
      if (a.phase) info.push(escHtml(a.phase));
      if (totalN) info.push(doneN + '/' + totalN + ' 片');
      // v9.24：并发路数与「跳过的静音段」都要如实说。
      // 跳过静音如果不说，用户看到 total 比预期少会以为漏转了；说了就是「这段本来没人说话」。
      if (a.conc > 1 && stg === 'transcribe') info.push('<span class="bsr-conc">⚡ ' + a.conc + ' 路并发</span>');
      if (a.skipped) info.push('<span class="bsr-conc warn">跳过 ' + a.skipped + ' 段静音</span>');
      info.push('总进度 ' + pct + '%');
      $('#bsrBarInfo').innerHTML = info.join(' · ');

      // 实时字幕流：边转边显示，看得见内容在长
      var live = $('#bsrLive');
      if (a.preview && a.preview.length) {
        live.style.display = 'block';
        live.innerHTML = a.preview.map(function (s) {
          return '<span class="t">[' + fmtDur(s.from) + ']</span> ' + escHtml(String(s.content || ''));
        }).join('\n');
        live.scrollTop = live.scrollHeight;
      } else live.style.display = 'none';

      if (a.chunks && a.chunks.length) {
        $('#bsrChunks').innerHTML = a.chunks.map(function (c) {
          var cls = c.state === 'done' ? 'ok' : (c.state === 'working' ? 'run' : (c.state === 'fail' ? 'bad' : ''));
          var icon = c.state === 'done' ? '✓' : (c.state === 'working' ? '⏳' : (c.state === 'fail' ? '✗' : '·'));
          return '<span class="' + cls + '">' + icon + ' ' + fmtDur(c.start) + '</span> ';
        }).join('');
        $('#bsrChunks').style.display = 'block';
      } else $('#bsrChunks').style.display = 'none';

      prog.textContent = '';
      // 胶囊小条与悬浮按钮二选一：面板开着显示按钮，面板收着显示小条（转写中），永不重叠遮挡
      var panelShown = $('#bsr-panel').classList.contains('show');
      if (panelShown) { mini.style.display = 'none'; $('#bsr-fab').style.display = 'block'; }
      else {
        mini.style.display = 'block';
        $('#bsr-fab').style.display = 'none';
        mini.textContent = '🎧 ' + pct + '%' + (etaSec > 0 ? ' · 约 ' + Math.max(1, Math.round(etaSec / 60)) + ' 分钟' : '');
      }
    } else {
      prog.textContent = '';
      box.style.display = 'none';
      mini.style.display = 'none';
      $('#bsr-fab').style.display = 'block';
    }
    // v9.4 断点续传提示行：只在「本轮是从磁盘断点继续的」时出现，附「重新开始」出口
    var resumeRow = $('#bsrResumeRow');
    if (resumeRow) {
      var resuming = !!VS.asr && !!VS.asr.resumed;
      resumeRow.style.display = resuming ? 'flex' : 'none';
      if (resuming && VS.asr.resumeTip) $('#bsrResumeTip').textContent = VS.asr.resumeTip;
    }
    // v9.9 检索：文本框只显示命中行，命中数直接写在框上方（不用猜有没有筛掉东西）
    var fr = $('#bsrFindRow'), fi = $('#bsrFindInfo');
    if (fr) fr.style.display = VS.body ? 'flex' : 'none';
    // v9.16.1 没字幕时连带隐藏「⏱ 时间轴」整块：没有东西可偏移/裁剪，挂着就是无意义显示
    var at = $('#bsrAxisToggle'), ab = $('#bsrAxisBox');
    if (at) at.style.display = VS.body ? '' : 'none';
    // 注意要写成双向：只设 none 不清空，会把 inline display 留在元素上，
    // 之后 classList.toggle('show') 再也盖不过它（历史/时间轴/提示词三个盒子都踩过）。
    if (ab) ab.style.display = VS.body ? '' : 'none';
    if (fi) {
      var res = VS.body ? SubExport.searchBody(VS.body, VS.searchKw) : null;
      if (res && VS.searchKw) {
        var span = SubExport.spanOf(res.body);
        fi.style.display = 'block';
        fi.textContent = res.matched
          ? '命中 ' + res.matched + ' / ' + res.total + ' 条' + (span ? '（' + SubExport.fmtClock(span.from) + ' ~ ' + SubExport.fmtClock(span.to) + '）' : '') + ' · 复制与导出只出命中行'
          : '没找到「' + VS.searchKw + '」（全篇 ' + res.total + ' 条）· 复制与导出会导出全文';
      } else fi.style.display = 'none';
    }
    if ($('#bsrFind') && document.activeElement !== $('#bsrFind')) $('#bsrFind').value = VS.searchKw || '';
    // v9.11 时间轴校正状态：写在提示行里，用户一眼知道自己开了什么（不然导出的时间戳莫名偏了）
    var si = $('#bsrShift');
    if (si && document.activeElement !== si) si.value = VS.shiftSec ? String(VS.shiftSec) : '';
    var at = $('#bsrAxisTip');
    if (at) {
      var bits = [];
      if (VS.rangeFrom > 0) bits.push('已只保留 ' + SubExport.fmtClock(VS.rangeFrom) + ' 之后');
      if (VS.shiftSec) bits.push('时间轴已整体' + (VS.shiftSec > 0 ? '推迟' : '提前') + ' ' + Math.abs(VS.shiftSec) + ' 秒');
      at.textContent = bits.length
        ? bits.join(' · ')
        : '偏移只改导出文件里的时间戳（和点击跳转落点），不改文字；「只保留当前位置之后」会同时收窄文本框与所有导出。';
    }
    renderLines();
    var lanRow = $('#bsrLanRow'), sel = $('#bsrLan');
    if (VS.subs.length) {
      lanRow.style.display = 'flex';
      sel.innerHTML = VS.subs.map(function (s) {
        return '<option value="' + escHtml(s.lan) + '"' + (s.lan === VS.lan ? ' selected' : '') + '>' + escHtml(s.lan_doc || s.lan) + ' (' + escHtml(s.lan) + ')' + (s.urls.length > 1 ? ' ×' + s.urls.length + '段' : '') + (s.ai ? ' AI' : '') + '</option>';
      }).join('');
    } else lanRow.style.display = 'none';
    // 导出类按钮：没字幕时整排收起来。以前无条件显示，点下去什么也没发生，
    // 看着就像脚本坏了。注意只藏「导出」，AI 转写 / 取消 / 解锁 属动作按钮，
    // 恰恰是无字幕、转写中时要用到的，不能跟着一起藏。
    $('#bsrOps').style.display = 'flex';
    var exportIds = ['#bsrCopy', '#bsrTxt', '#bsrSrt', '#bsrAiTxt', '#bsrAnchor', '#bsrVtt', '#bsrMd'];
    for (var ei = 0; ei < exportIds.length; ei++) {
      var eb = $(exportIds[ei]);
      if (eb) eb.style.display = VS.body ? '' : 'none';
    }
    $('#bsrCancel').style.display = (VS.asr && !VS.err) ? 'inline-block' : 'none';
    // 无字幕时显示「AI 转写」按钮
    $('#bsrAsrBtn').style.display = (VS.noSub || (!VS.subs.length && !VS.loading && !VS.body)) ? 'inline-block' : 'none';
    // 播放录制被自动播放策略拦截时显示「解锁」按钮
    $('#bsrUnlock').style.display = (VS.asr && VS.asr.unlock) ? 'inline-block' : 'none';
    // v9.2 LLM 纠错按钮：付费功能，仅在设置开启 + 有 Key + 有字幕时出现，不打扰默认用户
    $('#bsrCorrect').style.display = (SETTINGS.llmCorrect && SETTINGS.aiKey && VS.body && !VS.loading) ? 'inline-block' : 'none';
    // v9.2 搜索面板渲染。签名缓存：只有搜索状态真变了才重写列表，
    // 否则每帧 render 都会重建 DOM，刚渲染好的卡片被白刷一遍。
    var sst = $('#bsrSearchStatus');
    if (search.loading) sst.textContent = '⏳ 搜索中（B站需逐个探测字幕，稍候）...';
    else if (search.err) sst.textContent = '⚠️ ' + search.err;
    else if (search.items.length) sst.textContent = '✅ ' + search.items.length + ' 个结果 · 有字幕优先 · 点卡片直接打开视频';
    else sst.textContent = '';
    var sig = search.loading + '|' + search.err + '|' + search.items.length
      + '|' + search.parts.length + '|' + search.partBusy
      + '|' + Object.keys(search.partErr).length + '|' + Object.keys(search.partDone).length;
    if (sig !== render._searchSig) {
      render._searchSig = sig;
      var sbox = $('#bsrSearchResults');
      if (search.direct && search.direct.multi && search.parts.length) {
        // v9.21 多 P：标题卡 + 逐 P 列表，点「取字幕」才请求该 P（一次一个，不并发）
        var md = search.direct;
        sbox.innerHTML =
          '<div class="bsr-res bsr-multi-head">' +
            '<div class="bsr-res-t"><span>' + escHtml(md.title || md.bvid) + '</span></div>' +
            '<div class="bsr-res-m">' + escHtml(md.bvid) + ' · 共 ' + md.total + ' P · 点「取字幕」逐个取，已取的点「📋 复制」直接复制该 P</div>' +
          '</div>' +
          '<div class="bsr-partlist">' + search.parts.map(function (p) {
            var bad = search.partErr[p.page];
            var busy = search.partBusy === p.page;
            var done = !!search.partDone[p.page];
            var cur = search.curPage === p.page;
            return '<div class="bsr-part' + (bad ? ' bad' : '') + (done ? ' done' : '') + (cur ? ' cur' : '') + '" data-page="' + p.page + '" title="点这一行：未解析则开始解析，已解析则复制字幕">' +
              '<span class="no">P' + p.page + (cur ? '<em>当前</em>' : '') + '</span>' +
              '<span class="tt" title="' + escHtml(p.part || '') + '">' + escHtml(p.part || ('P' + p.page)) + '</span>' +
              '<span class="du">' + fmtDurSec(Number(p.duration) || 0) + '</span>' +
              '<button type="button" class="bsr-partget" data-page="' + p.page + '" data-done="' + (done ? '1' : '0') + '"' + (busy ? ' disabled' : '') + '>' +
                (busy ? '⏳ 取中' : (done ? '📋 复制' : (bad ? '重试' : '取字幕'))) + '</button>' +
              '</div>' + (bad ? '<div class="bsr-parterr">' + escHtml(bad) + '</div>' : '');
          }).join('') + '</div>';
      } else if (search.direct) {
        // v9.17：贴了 BV 号 —— 给一张直取卡片，不再列一堆搜索结果
        var d = search.direct;
        var here = (state.bvid === d.bvid);
        var jump = !here && d.jump;
        var tip = here ? '当前就是该视频 · 点击立即解析'
          : (jump ? '远程取不到 · 点击打开视频页再取' : '点击从 B 站接口直接取回字幕（不跳页）');
        sbox.innerHTML = '<div class="bsr-res" id="bsrDirectCard" title="' + escHtml(tip) + '">' +
          '<div class="bsr-res-t"><span>' + escHtml(d.bvid) + '</span></div>' +
          '<div class="bsr-res-m">' + escHtml(tip) + '</div>' +
          '</div>';
      } else if (!search.items.length && !search.loading) {
        sbox.innerHTML = '<div class="bsr-empty">把 BV 号或视频链接贴到上面，点「获取」<br/>不跳页，直接连 B 站接口取回字幕，取到后存进「🗂 历史结果」<br/>没有现成字幕时会给出跳转入口，用 AI 转写</div>';
      } else {
        sbox.innerHTML = search.items.map(function (item, i) {
          var subBadge = item.hasNativeSubtitle === true ? '<span class="bsr-sub yes">有字幕</span>'
            : (item.hasNativeSubtitle === false ? '<span class="bsr-sub no">无字幕·需转写</span>' : '');
          var meta = (item.platform === 'youtube' ? 'YouTube' : 'B站') + ' · ' + fmtDurSec(item.durationSec) + ' · ' + fmtCount(item.play) + ' 播放' + (item.pubdate ? ' · ' + item.pubdate : '');
          return '<div class="bsr-res" data-i="' + i + '" title="点击直接用本脚本打开此视频提取字幕">' +
            '<div class="bsr-res-t"><span>' + String(item.title || '').replace(/</g, '&lt;') + '</span></div>' +
            '<div class="bsr-res-m">' + subBadge + meta + ' · ' + String(item.author || '').replace(/</g, '&lt;') + '</div>' +
            '</div>';
        }).join('');
      }
    }
    renderMultiPUI();   // v9.27：分P列表 + 勾选融合
    syncHistoryUI($);   // v9.17：历史结果面板
  }

  // ===================== v9.17 历史结果面板 =====================
  function syncHistoryUI($) {
    var toggle = $('#bsrHistoryToggle');
    var box = $('#bsrHistoryBox');
    if (!toggle) return;
    // v9.21.2：入口常驻，空态也显示这一行——整块消失会让用户以为「历史结果界面没了」
    toggle.style.display = 'block';
    toggle.classList.toggle('empty', !jobHistory.length);
    var c = $('#bsrHistoryCount');
    if (c) c.textContent = jobHistory.length;
    // 空态不强制收起：点开要能看到「去 BV 直取」的引导；真正的收起发生在清空动作里
    var bar = $('#bsrHistViewBar');
    var ar = $('#bsrHistArrow');
    if (ar && box) ar.textContent = box.classList.contains('show') ? '▾' : '▸';
    if (bar) {
      var h = viewingJobId ? findJob(viewingJobId) : null;
      var back = $('#bsrHistViewBack');
      if (h) {
        bar.style.display = 'flex';
        $('#bsrHistViewTitle').textContent = '只读查看：' + ((h.source === '融合' ? '' : (h.totalPages > 1 ? 'P' + (h.page || 1) + ' ' : '')) + (h.pageTitle || h.title || h.bvid || '历史结果'));
        if (back) back.style.display = '';
      } else if (jobActive && jobActive.state && jobActive.state.detached) {
        // 用户在别的视频页面，后台任务仍在跑：给一条常驻提示，避免「以为丢了」
        var s2 = jobActive.state.asr;
        var pct2 = s2 && isFinite(s2.progress) ? ' · ' + Math.round(s2.progress) + '%' : '';
        bar.style.display = 'flex';
        $('#bsrHistViewTitle').textContent = '后台解析中：' + (jobActive.title || '另一个视频') + pct2;
        if (back) back.style.display = 'none';
      } else {
        bar.style.display = 'none';
        if (back) back.style.display = '';
      }
    }
    // v9.22：未完成任务条。断点只认「同一条视频」，这条提示负责把用户带回去。
    var tb = root.querySelector('#bsrTaskBar');
    if (tb) {
      if (pendingTask) {
        tb.style.display = 'flex';
        tb.innerHTML = '<span class="tt">↻ 上次没跑完：' + escHtml(pendingTask.title || pendingTask.bvid || '未命名')
          + '（' + (pendingTask.done || 0) + '/' + (pendingTask.total || '?') + '）</span>' +
          '<button type="button" class="bsr-taskgo" id="bsrTaskGo">继续</button>' +
          '<button type="button" class="bsr-taskdrop" id="bsrTaskDrop" title="忽略这条任务记录">✕</button>';
        var go = tb.querySelector('#bsrTaskGo');
        if (go) go.onclick = function () {
          if (state.bvid && pendingTask.bvid && state.bvid === pendingTask.bvid) { getSubtitles(); }
          else if (pendingTask.url) { location.href = pendingTask.url; }
          else { toast('找不到原视频地址，请手动打开该视频'); }
        };
        var drop = tb.querySelector('#bsrTaskDrop');
        if (drop) drop.onclick = function () {
          pendingTask = null;
          try { GM_setValue('bsr_task_v1', ''); } catch (eD) {}
          render();
        };
      } else {
        tb.style.display = 'none';
      }
    }
    if (box && box.classList.contains('show')) renderHistoryList();
  }

  function renderHistoryList() {
    var host = root && root.querySelector('#bsrHistoryList');
    if (!host) return;
    if (!jobHistory.length) {
      host.innerHTML = '<div class="bsr-empty">还没有历史结果。<br>去「BV 直取」贴一个 BV 号，取一条就会自动存到这里。</div>' +
        '<button type="button" class="bsr-histgo" id="bsrHistGoSearch">去 BV 直取 →</button>';
      var gs = host.querySelector('#bsrHistGoSearch');
      if (gs) gs.onclick = function () {
        var t = document.querySelector('#bsr-root .bsr-tab[data-tab="search"]');
        if (t) t.click();
      };
      return;
    }
    var oldTop = host.scrollTop;   // 重建时保留滚动位置，避免每次 render 跳回顶部
    host.innerHTML = '';
    jobHistory.forEach(function (h) {
      var item = document.createElement('div');
      item.className = 'bsr-histitem';
      var open = document.createElement('button');
      open.type = 'button';
      open.className = 'bsr-histopen';
      var b = document.createElement('b');
      b.textContent = (h.source === '融合' ? '' : (h.totalPages > 1 ? 'P' + (h.page || 1) + ' ' : '')) + (h.pageTitle || h.title || h.bvid || '未命名视频');
      var hasBody = !!(h.body && h.body.length);
      var srcTxt = h.source === 'asr' ? 'AI 转写' : (h.source === '分P信息' ? '分P信息' : (h.source === '融合' ? '融合' : '字幕'));
      var i = document.createElement('i');
      i.textContent = srcTxt + ' · ' + (hasBody ? h.body.length + ' 句' : '只有标题与链接')
        + ' · ' + new Date(h.createdAt).toLocaleTimeString()
        + (h.bvid ? ' · ' + h.bvid : '')
        + (h.incomplete ? ' · 不完整' : '');
      open.appendChild(b);
      open.appendChild(i);
      open.onclick = function () { openHistoryJob(h.id); };
      var cp = document.createElement('button');
      cp.type = 'button';
      cp.className = 'bsr-histcopy';
      cp.textContent = '📋';
      cp.title = hasBody ? '复制这条字幕全文' : '复制标题与链接';
      cp.onclick = function () {
        if (hasBody) {
          copyText(bodyToTxt(h.body), true);
          toast('已复制：' + (h.pageTitle || h.title || '历史结果'));
        } else {
          copyText((h.pageTitle || h.title || '') + '\n' + (h.url || ''), true);
          toast('已复制标题 + 链接');
        }
      };
      item.appendChild(open);
      if (h.url) {
        var lk = document.createElement('a');
        lk.className = 'bsr-histlink';
        lk.href = h.url;
        lk.target = '_blank';
        lk.rel = 'noopener';
        lk.textContent = '↗';
        lk.title = '打开原视频';
        item.appendChild(lk);
      }
      item.appendChild(cp);
      host.appendChild(item);
    });
    host.scrollTop = oldTop;
  }

  function openHistoryJob(id) {
    var h = findJob(id);
    if (!h) return;
    if (!h.body || !h.body.length) {
      toast('这条只记了标题与链接，点右侧 📋 复制');
      return;
    }
    viewingJobId = id;
    render();
    // 用户可能正停在「BV 直取」页，历史正文在字幕页里；不切回去就会以为点了没反应。
    var tabSub = document.querySelector('#bsr-root .bsr-tab[data-tab="sub"]');
    if (tabSub) tabSub.click();
    var sc = document.querySelector('#bsr-root .bsr-b');
    if (sc) sc.scrollTop = 0;
  }

  function closeHistoryJob() {
    viewingJobId = 0;
    render();
  }

  async function switchLan(lan) {
    var myGen = asrGen;   // 世代号：SPA 切视频后旧翻译/字幕结果不污染新视频（与 runAsr 同一机制）
    state.loading = true; render();
    try {
      await fetchBody(lan);
      if (asrStop(state, myGen)) return;   // 切视频：丢弃旧字幕结果
      if (SETTINGS.translateTo !== 'none' && !sameLang(lan, SETTINGS.translateTo)) {
        state.asr = { phase: '翻译中', stage: 'transcribe', done: 0, total: Math.max(1, Math.ceil(state.body.length / 120)), cancel: false, progress: null, t0: Date.now() };
        render();
        var t = await translateBody(state.body);
        if (asrStop(state, myGen)) return;   // 切视频：丢弃旧翻译结果
        if (t) { state.body = t; state.lan = lan + ' → ' + (LANG_NAMES[SETTINGS.translateTo] || SETTINGS.translateTo); }
        state.asr = null;
      }
      if (asrStop(state, myGen)) return;
      state.loading = false; render();
    } catch (e) {
      log(e); if (!asrStop(state, myGen)) { state.err = '切换语言失败：' + e.message; state.loading = false; render(); }
    }
  }

  // 转写完成弹系统通知：用户可以放心切走干别的，转完再回来
  function notifyDone(title, text) {
    try {
      if (typeof GM_notification === 'function') {
        GM_notification({ title: title, text: text, timeout: 9000 });
      }
    } catch (e) { log('通知发送失败', e); }
  }

  var toastTimer = null;
  function toast(msg) {
    var t = root && root.querySelector('#bsr-toast');
    if (!t) return;
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  // ===================== 启动 / 视频切换检测 =====================
  // v9.16 进入视频自动获取字幕并复制（autoFetch 开关，默认关，避免一开页就烧额度）
  function scheduleAutoFetch() {
    if (!SETTINGS.autoFetch) return;
    if (state.loading) return;
    if (!state.adapter) return;
    getSubtitles({ autoCopy: true });
  }

  function resetForNewVideo() {
    // v9.17：正在跑任务时切视频 ≠ 取消。任务转后台继续，结果跑完自动进历史。
    // 只有「没有任务在跑」时才递增世代号，作废页面上残留的请求。
    var keepJob = !!(jobActive && jobActive.state);
    if (keepJob) {
      jobActive.state.detached = true;
      log('切视频：解析任务转入后台，继续执行');
      // v9.30：给新页面另起一份 state；旧任务手里的那份一个字都不动（之前共用一份被清空 → 旧任务崩在 null.set）
      state = makeState(); pageState = state;
    } else {
      asrGen++;   // 使旧 ASR/翻译任务全部进入 stale：SPA 切视频后旧结果一律丢弃，不污染新视频
      if (state.asr) state.asr.cancel = true;
      cleanupAudio(state);
    }
    search.direct = null;   // v9.18：换视频后清掉上一张 BV 直取卡片，避免误点
    state.adapter = null; state.cid = null; state.videoId = '';
    state.subs = []; state.body = null; state.lan = ''; state.err = ''; state.noSub = false; state.loading = false; state.asr = null; state.asrRan = false;
    // v9.11：换视频必须清掉检索词与时间轴校正——留着会把上一条视频的筛选套到新视频上，
    // 用户拿到的是「少了半截还不知道为什么少」的字幕。
    state.searchKw = ''; state.shiftSec = 0; state.rangeFrom = 0;
    state.bvid = ''; state.aid = ''; state.title = ''; state.up = ''; state.desc = ''; state.duration = 0;
    state.audioDurSec = 0; state.audioSizeMB = 0; state.audioCh = 0;   // 切视频必须清：否则下一条视频沿用上一条的时长，选路全错
    state.page = RouteIdentity.pageOf(location.href) || 1;   // v9.6：分 P 号直接从 URL 读，切 P 后导出文件名才不会一直写 P1
    state.pageTitle = ''; state.totalPages = 1; state.pages = [];
    multiP.sel = {}; multiP.err = {}; multiP.queue = []; multiP.running = 0;
    var m = location.pathname.match(/BV\w+/);
    if (m) state.bvid = m[0];
    render();
    var ad = detectAdapter();
    if (ad) { state.adapter = ad; ad.resolve().then(render); }
  }

  // 站点是否值得显示 FAB（认领的站点，或页面里有 <video> 的通用站点）
  function isSupportedSite() {
    return !!(SiteMatch.isCovered(location.href) || adapters.html5.match());
  }

  /**
   * v9.6 路由变化处理：先判断「变了什么」，再决定动不动字幕。
   *
   * 旧实现拿整条 location.href 比对，于是「点评论区时间戳跳到第 2 分钟」（URL 多出 ?t=120）
   * 被当成「换了一条视频」，取好的字幕被整条清空，用户还得再点一次「⚡ 获取字幕」——纯误伤。
   *
   * 三种情况分开处理：
   * ① 只变锚点/追踪参数 → 视频没变，什么都不做，字幕原样保留。
   * ② 换分 P（?p=2）    → cid 变了必须重置；开了「换 P 自动获取」就顺手重取一次。
   * ③ 换了整条视频      → 重置，不自动取（避免一进页面就替用户烧额度）。
   */
  var routeLastHref = location.href;
  // v9.27：立即同步地址变化（轮询/按钮点击/popstate 共用），不再等 800ms 轮询 + 800ms 二次延时
  function syncRouteNow() {
    if (location.href === routeLastHref) return;
    var prev = routeLastHref;
    routeLastHref = location.href;
    handleRouteChange(prev, location.href);
  }
  function handleRouteChange(prevHref, nextHref) {
    if (RouteIdentity.isSameVideo(prevHref, nextHref)) {
      log('URL 只变了锚点/追踪参数，视频未变，字幕保持不变');
      return;
    }
    var switchingPage = RouteIdentity.isSameVideoFamily(prevHref, nextHref);
    // v9.27：迟到的路由回调不得清掉用户已经按新 P 拿到的结果（旧版点完按钮被这条回调重置=点了没反应）
    if (switchingPage && state.adapter && extractBvid(nextHref) === state.bvid
      && RouteIdentity.pageOf(nextHref) === state.page) {
      log('路由已对齐当前分P，字幕保持不变');
      return;
    }
    resetForNewVideo();
    // v9.17：BV 直取卡片跳过来 —— 到达目标视频后自动开始解析
    if (pendingAutoBvid && extractBvid(nextHref) === pendingAutoBvid) {
      pendingAutoBvid = '';
      setTimeout(function () { if (!state.loading) getSubtitles(); }, 600);
      return;
    }
    if (switchingPage && SETTINGS.autoFetchOnPageSwitch) {
      log('检测到换 P（P' + RouteIdentity.pageOf(nextHref) + '），自动重新获取字幕');
      setTimeout(function () { if (state.adapter && !state.loading) getSubtitles(); }, 0);
    } else if (SETTINGS.autoFetch) {
      // 换了整条视频且开了「自动获取」：自动取 + 复制
      setTimeout(scheduleAutoFetch, 500);
    }
  }

  function boot() {
    if (!isSupportedSite()) return;   // 纯文字页面不打扰
    buildUI();
    var ad = detectAdapter();
    if (ad) { state.adapter = ad; ad.resolve().then(function () { render(); scheduleAutoFetch(); }); }
    // v9.27：SPA 切分P即时响应（旧版 800ms 轮询再等 800ms = 最慢 1.6s；
    // 这期间点「获取字幕」会先按新 P 解析、随后被迟到的路由回调 reset 清空 → 表现为「点了没反应，必须刷新」）
    routeLastHref = location.href;
    setInterval(syncRouteNow, 250);
    window.addEventListener('popstate', function () { setTimeout(syncRouteNow, 0); });
    window.addEventListener('hashchange', syncRouteNow);
    document.addEventListener('yt-navigate-finish', function () { setTimeout(syncRouteNow, 300); });
    // 兜底：页面里 video 元素后加载（MutationObserver 监听 video 出现）
    if (!detectAdapter()) {
      var mo = new MutationObserver(function () {
        if (isSupportedSite()) { mo.disconnect(); boot(); }
      });
      mo.observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

})();
