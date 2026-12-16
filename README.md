<p align="center">
  <img src="assets/hero.jpg" alt="B 站视频页右侧的字幕面板：一键获取官方字幕，逐行可点跳转，可复制或导出 SRT / VTT / MD" width="960">
</p>

<h1 align="center">全网视频字幕提取 · AI 转写版</h1>

<p align="center">
  有字幕秒取，没字幕 AI 听写。<br/>
  一个浏览器面板，把「这个视频没字幕」变成「稿子已经在剪贴板里」。
</p>

<p align="center">
  <a href="./README_EN.md">English</a> ·
  <a href="https://raw.githubusercontent.com/huanweide/bili-subtitle-universal/main/bili-subtitle.user.js">一键安装</a> ·
  <a href="https://github.com/huanweide/bili-subtitle-universal/issues">反馈</a>
</p>

[![CI](https://github.com/huanweide/bili-subtitle-universal/actions/workflows/test.yml/badge.svg)](https://github.com/huanweide/bili-subtitle-universal/actions/workflows/test.yml)
[![version](https://img.shields.io/badge/version-9.30.0-FB7299)](https://github.com/huanweide/bili-subtitle-universal)
[![license](https://img.shields.io/badge/license-MIT-4ecca3)](LICENSE)
[![tests](https://img.shields.io/badge/tests-86%2F86-3a8ee6)](tests/run-tests.js)
[![userscript](https://img.shields.io/badge/Tampermonkey-Edge%20%7C%20Chrome%20%7C%20Firefox-7C5CBF)](https://www.tampermonkey.net/)


**自动流程**：`打开视频页 → 🎬 点开面板 → ⚡ 获取字幕 →（无字幕时）🎙 AI 转写 → 📋 复制 / ⬇ SRT·VTT·MD`

> **v9.24 起，长视频转写改并发。** 过去是「下载一批 → 解码一批 → 转写一批」的串行环，三段互不依赖的动作在互相等；
> 现在准备（下载 + 解码 + 转 WAV）与转写各成一个池，按批号保序提交。
> 转写等待压到约三分之一，整轮通常快一倍以上 —— 而送进模型的音频**一个字节都没变**。
> 省的是等待，不是精度。详见 [3 小时视频，快在哪](#3-小时视频快在哪)。

[三种用法](#三种用法) · [跑着也能走开](#跑着也能走开) · [30 秒看懂](#30-秒看懂) · [特性](#特性--features) · [快速开始](#快速开始--quick-start) · [架构](#架构--architecture) · [边界](#安全边界) · [路线图](#路线图--roadmap) · [贡献](#贡献-contributing)

---

## 三种用法

同一块面板，覆盖「有字幕」「没字幕」「跑着走开」三种真实情况。下图为面板实际渲染，视频与字幕为演示样本。

<p align="center">
  <img src="assets/shot-subtitles.png" width="31%" alt="官方字幕面板：语言轨道、逐行时间轴、复制与六种导出">
  <img src="assets/shot-asr.png" width="31%" alt="AI 转写面板：五步进度条、音频体积与预计剩余时间、实时字幕流">
  <img src="assets/shot-history.png" width="31%" alt="历史结果面板：最近 5 个视频的解析结果，点开查看、右侧一键复制">
</p>

**① 有官方字幕** — WBI 签名调官方接口，人工字幕优先于 AI 字幕，中文优先。取回即可逐行点跳、检索、整体校正时间轴。

**② 没字幕** — 分段解码后送 ASR，边转边显示；进度、已处理时长、预计剩余都是实打实算出来的。

**③ 跑着走开** — 切到别的视频，任务转入后台继续；结束后自动归档，最多留 5 个视频，随时回来逐条复制。

<p align="center">
  <img src="assets/shot-dark.png" width="300" alt="深色模式下的字幕面板">
  <img src="assets/shot-search.png" width="300" alt="贴一个 BV 号，不跳页直接取回字幕；多 P 合集会列出每个分 P，逐个取、逐个复制">
</p>

<p align="center"><sub>深色模式 · 跟随系统，也可手动切 ｜ BV 直取：贴 BV 号或链接，不跳页直接远程取回字幕；多 P 合集逐 P 提取，点哪一行就复制哪个 P（标题 + 链接，取过字幕后连正文一起复制）</sub></p>

---

## 跑着也能走开

<p align="center">
  <img src="assets/demo-history.gif" width="420" alt="动图：历史结果列表，点右侧按钮即可复制某一条的完整字幕">
</p>

以前换个视频，正在跑的转写会自己断掉，白花一次钱；现在它只是在后台继续，跑完自己进「🗂 历史结果」，逐条复制。
**唯一会中断的方式，是你手动点「✖ 取消」。**

---

## 30 秒看懂

| | 一个 3 小时、没有字幕的讲座视频 |
|---|---|
| **你手打** | 边看边暂停，一整晚 |
| **别的脚本** | 弹一句「本视频无字幕」，然后没有下文 |
| **本脚本** | 分段解码 → 逐段送 ASR → 断点续传 → 你得到一份完整稿子 |

真实跑起来时，面板上是这些数字（不是装饰）：

```text
音频 86MB · 时长 3:33:00 · 已处理 1:21:00 / 3:33:00 · 已用 2:14 · 预计还需 4:06
转写中 · 41/107 片 · 总进度 38%
[1:20:52] 因为半充满的稳定性把能量拉低了
[1:21:04] 所以你不能只看主量子数
```

**一句话差别**：别的工具止步于「取官方字幕」，本脚本把「没有字幕」这条死路接成了活路。

---

## 3 小时视频，快在哪

没字幕的长视频，转写是分段的：每批约 2 分钟音频，3 小时就是 90 批。

**旧链路是一整个串行环**：

```text
下载第 1 批 → 解码第 1 批 → 转写第 1 批 → 落盘 → 下载第 2 批 → 解码第 2 批 → 转写第 2 批 → …
```

下载、解码、转写三段**互不依赖**，却排着队互相等。90 批的等待时间全叠在用户身上。

**v9.24 拆成两个池**：

```text
准备池：下载 + 解码 + 转 WAV，预取后面 2 批
转写池：3 路并发（可调 1 / 2 / 3 / 4 / 6）

第 1 批 ██████ 转写
第 2 批 ██████ 转写      ← 与第 1 批同时
第 3 批 ██████ 转写      ← 与第 1、2 批同时
第 4 批 ▒▒▒▒▒ 准备（下载解码）  ← 在上述转写期间已完成
```

| | 90 批的处理节奏 | 转写阶段的墙钟时间 |
|---|---|---|
| 串行（v9.23） | 90 × (下载 + 解码 + 转写) | 90 × 转写 |
| 并发 3 路（v9.24） | 约 30 轮 × (下载 + 解码 + 转写) | 约 30 × 转写 |

实测（Chromium 真实事件循环，60 批 × 30ms 任务）：串行 2050ms → 并发 3 路 **669ms，3.07 倍**，
峰值并发正好 3，60 批提交顺序全对。这一条测的是并发池本身；端到端还要叠上真实的下载与解码耗时。

**为什么这不是「降精度换速度」**：

- **批次切法没动** —— 每批仍是约 2 分钟音频，送给模型的字节与串行时逐字节相同。
- **提交严格保序** —— 断点续传的 `doneCount` 必须是连续的数，乱序提交会在稿子里留下补不回来的缺口。
  这一条有专门的断言守着（`tests/test-asr.js` A1/A3/A4）。
- **限流会自己让路** —— 撞 429 当场把并发降到一半；网络抖动按 800ms 起指数退避重试，最多 3 次。
  旧版一次抖动就让整轮转写报废。
- **静音不送** —— 几乎零能量的批次直接当「这段没人说话」，省一次请求，也避免模型在静音上编台词。
  RMS / 峰值 / 低能量占比三条同时满足才判静音，轻声说话不受影响。
- **不再重复烧同一个错** —— 连续 3 片都是 401 / 模型名错 / 余额不足这类「重试也没用」的错，直接如实报错。

真实速度取决于厂商限额。默认 3 路是「多数账号不会被限流」的位置；网络差或厂商只给低并发，
设置里调成 1 路即退回串行，行为与 v9.23 完全一致。

---

## 你是哪种人

| 你是 | 从这里开始 |
|---|---|
| **只想把字幕拿出来**，不写代码 | [快速开始](#快速开始--quick-start)：装 Tampermonkey → 装脚本 → 点 ⚡ |
| **视频没字幕**，要 AI 听写 | 同上，再到 ⚙ 设置填一个 API Key（有免费额度的厂商已标注） |
| **要批量取**，边跑边切别的视频 | 打开「🗂 历史结果」，最近 5 个视频自动留存（多 P 合集整组保留），逐条复制 |
| **想接自己的站点或厂商** | [加一个你自己的站点](#加一个你自己的站点--厂商) |
| **想跑测试 / 提 PR** | [贡献](#贡献-contributing)，一条命令：`node tests/run-tests.js` |

---

## 它能做什么

**场景 1 · B 站课程做笔记**（UP 主没传字幕）

```
User: 打开 BV 号的课程页
  → 认领：/video/BV… 命中 B 站规则表（modules/site-match.js）
  → 取字幕：WBI 签名调官方接口 → 无字幕
  → 兜底：读 DASH 分片目录 → 逐片下载 + 逐片解码 → 每 2 分钟送一次 ASR
  → 落盘：TXT / SRT，断点可续
```

**场景 2 · YouTube 视频要文字稿**

```
User: 打开 youtube.com/watch?v=…
  → 认领：/watch?v= 命中 YouTube 规则表
  → 有字幕：从播放器响应里解析字幕轨道（TTML 双形态时间戳全兼容）
  → 没字幕：v9.25 起借页面播放器录制 —— 静音 16 倍速播一遍、抓 PCM 转写，
    录完把播放位置/倍速原样奉还；广告段不入稿、时间轴补偿
  → 导出 SRT / VTT 挂播放器
```

**场景 3 · 别人博客里嵌的播放器 / 任意网页 `<video>`**

```
User: 打开一个嵌了 player.bilibili.com/player.html 的网页
  → 认领：iframe 嵌入播放器（v9.8 起）→ 从 URL 参数取 BV 号
  → 通用站：遍历页面所有 <video>，扫 <track kind="subtitles|captions">
  → 解析 WebVTT / SRT
```

---

## 特性 / Features

- **解析结果留存 (JobArchive)** — 转写任务与页面解耦：切到别的视频不会中断，跑完自动归档最近 5 个视频（多 P 合集的所有 P 一起保留），可逐条查看与单条复制；手动「中断」才真正停止
- **分P面板与融合 (PartBatch)** — 解析 P1 时主面板即列出全部 P（限高滚动，不铺满）；点行逐个解析/复制，勾选多个（如 5 个）后「融合解析」按 P 号升序拼成一份连续稿并存入历史；SPA 切 P 即时响应，无需刷新。见 `modules/part-batch.js`
- **认领表引擎 (SiteMatch)** — 站点与页面形态的识别集中成一张可测试的表，不再散在正则里；没有播放器的页面一律不认领——认领了却取不到字幕，比不认领更伤信任。见 `modules/site-match.js`
- **四层转写防线 (fallback ladder)** — 分段解码（首选，不播放、内存恒定）→ 整段直传（≤40MB）→ 解码切片（16kHz）→ 静音播放录制（兜底）；前一路不通自动走下一路，一条路堵不死
- **并发流水线 (AsrPipeline)** — 准备（下载 + 解码 + 转 WAV）与转写各成一个池，转写 3 路并发、按批号保序提交；429 现场降档，网络抖动指数退避重试，静音批次跳过识别。批次切法不变，所以**识别内容与串行逐字节相同**，省的是等待不是精度。见 `modules/asr-pipeline.js`
- **YouTube 播放器录制 (ElementRecord)** — 音频流带签名取不下来，但播放器在播：静音 16 倍速借播放器播一遍、抓 PCM 转写，录完位置/倍速/播放态原样奉还；广告段丢弃并补偿时间轴；音频图按元素复用（每个媒体元素只能被接管一次，关图会让视频永久哑）。真机 213s 视频 ≈ 13 秒录完
- **断点闸门 (SegResume)** — 每批约 2 分钟音频转完即落盘，刷新 / 误关 / 断网后重转自动跳过已完成部分，**不花第二遍钱**；断点按「BV 号 + P 号 + 音频地址」识别，24 小时有效
- **厂商无关层 (AI_PROVIDERS)** — 转写与翻译的厂商可切换（硅基流动 / OpenAI / DeepSeek / OpenRouter / 自定义 OpenAI 兼容端点），Key 与模型在设置里随手改；DeepSeek 明确标记无音频端点，避免点了转写却 404
- **三层质量层 (TranscriptQuality)** — 第 1 层热词注入（词来自视频自己的标题/简介/标签，**免费**，账号不支持自动降级）→ 第 2 层 LLM 纠错（默认关，按调用计费，条目数/顺序一变整批拒绝）→ 第 3 层标点恢复 + 断句合并 + 相邻重复行去重（默认开）
- **检索即导出范围 (search-as-scope)** — 字幕内检索多词「与」语义，命中 N 行，**复制 / TXT / SRT / VTT / AI 文本 / 锚点稿全部只出命中行**；一条没命中时回退全文，宁可多给不给空文件
- **锚点免疫系统 (RouteIdentity)** — `?t=120` / `spm_id_from` / `vd_source` 一律不参与「换没换视频」的判断，只有真换视频或换分 P 才重置；点评论区时间戳不再清空字幕
- **证据矩阵门禁 (test-claims)** — README 承诺的每一条都必须能在源码里指到一行证据，**写了却没实现，测试直接红**
- **纯前端边界（默认）** — 没有服务器，设置与 API Key 只存在 Tampermonkey 本地沙箱；源码里不存在向自有服务 fetch 的行为（有断言守着）

---

## 快速开始 / Quick Start

### 第 1 步 · 装 Tampermonkey

Edge / Chrome / Firefox 应用商店搜「Tampermonkey」一键安装。

### 第 2 步 · 装脚本

```text
打开 bili-subtitle.user.js → 全文复制 → Tampermonkey「新建脚本」→ 粘贴 → 保存
```

或走 CDN 安装链接（自动更新依赖它）：

```
https://cdn.jsdelivr.net/gh/huanweide/bili-subtitle-universal@main/bili-subtitle.user.js
```

### 第 3 步 · 用（只用官方字幕的话，到此为止，不需要 Key）

打开任意带视频的网页 → 右下角出现 **🎬 字幕** 胶囊 → 点开 → **⚡ 获取字幕**。

```text
✔ 命中官方字幕（中文·人工）· 1,284 条
  已复制到剪贴板
```

### 第 4 步 · 可选：配 AI Key（只有转写 / 翻译才需要）

去任意一家提供 OpenAI 兼容接口的厂商拿 Key（默认 [硅基流动](https://cloud.siliconflow.cn/i/axOmWfWi)，新用户有赠送额度，够跑完一批转写），
进面板 ⚙ 设置 → 选「AI 厂商」→ 粘贴 `sk-` 开头的 Key → 点「测试连接」先验有效性（不烧额度）→ 点 **🎙 AI 转写**。

```text
[4/5] 转写中 · 批次 12/107 · 已完成 24:00 / 3:33:00
[00:24:03] 我们刚才说的这个能级交错现象
```

> ⚠️ 「无字幕时自动转写」**默认关**：无字幕只提示、不自动开跑，避免偷偷烧你的额度。

### 自测：本地跑一遍测试电池

```bash
node --check bili-subtitle.user.js   # 语法
node tests/run-tests.js              # 86 项单元测试
node tests/test-asr.js               # 17 条并发流水线用例
node tests/test-claims.js            # README 承诺 → 源码证据矩阵
node tests/test-audio-acquire.js     # 回归：拿到音频地址必须真的下载/转写（5 条）
node tests/test-parts.js             # 分P多选与融合纯逻辑（6 条）
node tests/test-part-identity.js     # 分P身份 / 缓存键 / 历史槽（7 条）
node tests/check-docs.js             # 版本号 / 测试数不得漂移
```

```text
结果：86 通过，0 失败
PASS 17/17（并发流水线）
PASS 100 条（全部通过）
PASS 5/5（音频获取回归）
PASS 6/6（分P多选融合）
PASS 7/7（分P身份）
结果：全部一致（版本 9.30.0 · 用例 86）
```

---

## 命令速查 / Command Reference

| 命令 | 用途 |
|---|---|
| `node tests/run-tests.js` | 单元测试：MD5 / WBI / SRT / VTT / TTML / WAV / MIME / 选路 / 声道 / 长音频硬化 |
| `node tests/test-scorer.js` | 候选评分 / 搜索筛选纯函数 / 转写质量 / 断点续传状态层 |
| `node tests/test-wiring.js` | 接线验证：模块有定义还必须有调用方，UI 元素两侧都要在 |
| `node tests/test-route.js` | 路由身份（锚点 / 追踪参数 / 换 P）+ 导出动作分派，含反向断言 |
| `node tests/test-ui.js` | 深色模式覆盖完整性 / FAB 可见文字 / 无障碍 / 交互反馈 |
| `node tests/test-site.js` | 站点与页面形态认领 / 不认领清单 / 钓鱼域名 / URL 消毒 |
| `node tests/test-sub.js` | 字幕内检索 / VTT·MD 导出 / 快捷键 / 点击跳转 / AI 提示词 / 时间轴校正 |
| `node tests/test-asr.js` | 并发流水线：保序提交 / 并发上限 / 取消语义 / 退避重试 / 限流降档 / 静音判定 |
| `node tests/test-claims.js` | 全功能验证矩阵：README 每条承诺都要能在源码里指到证据 |
| `node tests/test-audio-acquire.js` | 音频获取回归：拿到音频地址必须真下载 / 转写，元素录制路径不回归 |
| `node tests/test-parts.js` | 分P勾选 / 按 P 号排序 / 融合拼接纯逻辑 |
| `node tests/test-part-identity.js` | 分P身份：ASR/字幕缓存键、同分P判定、历史去重槽、分P链接（7 条） |
| `node scripts/verify/multip-smoke.js` | jsdom 端到端冒烟：分P列表、勾选融合、SPA 切 P 点击获取字幕（依赖本机 jsdom） |
| `node scripts/verify/real-multip-test.js` | 真机多P TDD：真实 Chromium + 真实 B 站多P页 + 真接口，验证分P列表/逐P解析/融合不串台/无自动解析/连点去重/解析中切P/部分失败融合（28 条，需网络与 playwright-core） |
| `node tests/test-roundtrip.js` | 导出 → 再解析往返一致（SRT / VTT 写出来再读回来逐条相同） |
| `node tests/check-docs.js` | 文档一致性门禁：版本号 / 测试数漂移即红 |
| `node build.js` | 把 `modules/*.js` 同步进 `bili-subtitle.user.js` 的 build:modules 区 |
| `node scripts/cdn-refresh.js` | ⚠️ 每次 push 后必跑：purge jsDelivr 缓存并校验 CDN 版本 |
| `node tests/serve.js` | 本地静态服务（8765）配合 `tests/test.html` 灰度 |

**快捷键**：`Alt+S` 开合面板 · `Esc` 收起 · `Ctrl/⌘+Enter` 取字幕（输入框内不抢键，可整个关掉）

---

## 架构 / Architecture

**一句话**：字幕提取走「认领表 → 三来源选优 → 四层转写防线」的**降级链**，而不是一条路走不通就报错。长视频的关键不在「更快」，而在**内存恒定 + 断点可续**。

### 概念表 / Primitives

| 概念 | 含义 |
|---|---|
| 认领表 (SiteMatch) | 站点 + 页面形态的规则表；没有播放器就不认领 |
| 视频身份 (RouteIdentity) | 只有「真换视频 / 换分 P」才算换，锚点与追踪参数不算 |
| 四层防线 (fallback ladder) | 分段解码 → 整段直传 → 解码切片 → 静音播放录制，逐层降级 |
| 分段断点 (SegResume) | 每批约 2 分钟音频转完即落盘，重转跳过已完成批次 |
| 候选评分 (CandidateScorer) | 有原生字幕优先 → 默认权重打分 → 播放量，提高命中率少烧钱 |
| 质量三层 (TranscriptQuality) | 热词注入 / LLM 纠错 / 标点断句去重，按需开关 |
| 证据矩阵 (test-claims) | README 的每句承诺都必须能在源码里指到一行 |

### 主流程

```text
打开页面
   │
   ├─ 认领表：这个页面有播放器吗？ ── 否 ─► 不出现按钮（不打扰）
   │
   └─ 是 ─► ⚡ 获取字幕
              │
              ├─ B 站：WBI 签名 → 人工字幕优先于 AI 字幕 → 中文优先
              ├─ YouTube：播放器响应解析 → TTML 双形态时间戳
              └─ 通用站：扫所有 <video> 的 <track> → WebVTT / SRT
              │
              ├─ 有字幕 ─► 解析 → 文本框（可检索 / 可点击跳转 / 可校正时间轴）→ 导出
              │
              └─ 无字幕 ─► 🎙 AI 转写
                            拿到音频地址
                              ├─ 有分片目录 ─► ① 分段解码（首选）
                              ├─ ≤40MB ─────► ② 整段直传
                              └─ 其余 ──────► ③ 解码切片 → ④ 静音播放录制
                            每批完成 ─► SegResume 落盘 ─► 进度条 / 实时字幕流 / 预计剩余
                            中断重来 ─► 跳过已完成批次
```

### 核心模块 / Core Modules

| 模块 | 文件 | 职责 |
|---|---|---|
| 主脚本 | `bili-subtitle.user.js` | 面板 UI、字幕获取、转写编排、导出、设置 |
| 认领表 | `modules/site-match.js` | 站点与页面形态识别 + 视频号抽取与消毒 |
| 路由身份 | `modules/route-identity.js` | 判断「有没有换视频」，锚点不误伤 |
| 断点续传 | `modules/seg-resume.js` | 批次完成落盘、加载、清理，24h TTL |
| 并发流水线 | `modules/asr-pipeline.js` | 保序并发池、退避重试、限流降档、静音检测 |
| 候选评分 | `modules/candidate-scorer.js` | 候选排序（有字幕优先），BV 直取复用同一套打分 |
| 搜索筛选 | `modules/search-filter.js` | B 站 wbi 搜索 / YouTube Data API（面板入口已收进 BV 直取，模块级保留） |
| 质量三层 | `modules/transcript-quality.js` | 标点恢复、断句合并、去重 |
| 导出 | `modules/sub-export.js` | TXT / SRT / VTT / MD 与检索过滤后的导出范围 |

---

## 加一个你自己的站点 / 厂商

**加站点**：在 `modules/site-match.js` 的规则表里加一条（站点 + 路径形态 + 视频号抽取方式），
再往 `tests/test-site.js` 补一条认领断言——认领错了比不认领更伤信任，所以必须有测试。

```js
// modules/site-match.js（示意，字段以源码为准）
{ host: /example\.com$/, path: /^\/play\/(\w+)/, pick: (m) => m[1] }
```

**加 AI 厂商**：在 `bili-subtitle.user.js` 的 `AI_PROVIDERS` 里加一个预设：

```js
myvendor: {
  label: '我的厂商',
  base: 'https://api.example.com/v1',
  audio: '/audio/transcriptions', chat: '/chat/completions',
  supportsAudio: true, supportsHotwords: false,   // 能力标记决定 UI 给不给点
  keyPlaceholder: 'sk-...',
  asrModels: ['my-asr-model'], chatModels: ['my-chat-model']
}
```

`supportsAudio` 为 `false` 时（如 DeepSeek）面板会明确提示「该厂商不提供语音转写端点，仅翻译可用」，
不让你点了转写却吃一个 404。

---

## 🎬 还是 🐍？两个字幕项目怎么选

同一作者维护两个字幕项目，**定位不重叠，别选错**：

| | **本仓库 · bili-subtitle-universal**（JS 油猴） | [bili-subtitle-extractor](https://github.com/huanweide/bili-subtitle-extractor)（Python CLI） |
|---|---|---|
| 形态 | 浏览器里点一下 | 终端里一条命令 |
| 覆盖 | **B 站 + YouTube + 任意网页 `<video>`** | 专注 B 站 |
| 批量 | 单次当前页面 | **一条命令处理多个 BV / `--page all`** |
| 依赖 | Tampermonkey + 浏览器 | **Python 3.10+ 标准库，零 pip 安装** |
| 自动化 | 需人工在页面操作 | **可写进脚本 / 定时任务 / CI** |
| 输出 | 复制 / TXT / SRT / VTT / MD / AI 文本 / 锚点稿 | SRT + TXT + JSON 三件套落盘 |

> **如果你要「批量、离线、能写进脚本」——请用 Python 版 [bili-subtitle-extractor](https://github.com/huanweide/bili-subtitle-extractor)。**
> **如果你要「打开网页随手点一下，还要覆盖 YouTube / 任意网页」——请用本仓库。**

---

## 常见问题

**Q：提示「未配置 API Key」？** 只用官方字幕不需要 Key。要转写就到 ⚙ 设置粘贴 `sk-` 开头的 Key。

**Q：转写要多久？** 分段解码路（首选）音频处理本身只占几十秒，总耗时基本等于识别服务的时间。

**Q：转写时会有声音吗？** 不会。分段解码根本不播放，兜底路线全程静音（增益 0）。

**Q：YouTube 无字幕为什么不能转写？** YouTube 音频是带签名分片的流媒体，脚本取不到原始音轨，会提示改用官方自动字幕（自动字幕本身已支持）。`MSE` / `blob:` 保护的视频同理。

**Q：B 站要登录吗？** 取 AI 字幕通常需要（浏览器已有登录态即可），人工字幕一般不需要。

**Q：字幕时间轴对不上？** 面板「⏱ 时间轴」→「整体偏移」填秒数（晚了几秒填正数），导出时间戳整体挪过去；起点不会变负，也不会把条目压成 0 秒。

**Q：稿子几千行只想找某几句？** 用文本框上方的检索框，输入即筛，多词空格分开是「与」语义；**检索后所有导出都只出命中行**。

**Q：点了评论区的「02:00」，字幕还在吗？** 在。`?t=` 与分享归因参数不参与换视频判断。

---

## 安全边界

- **纯前端运行**：没有后端服务器，设置与 API Key 只存在浏览器本地沙箱，不上传任何第三方。
- **不下载视频、不转码**：它只处理字幕文字，不做视频下载或破解，不是「下载器」。
- **不替你登录**：取 AI 字幕依赖你浏览器里已有的 B 站登录态，脚本不做登录。
- **计费透明**：AI 听写 / 翻译花的是你自己的额度，长视频走分段断点就是为了少烧钱；不想花就只用免费官方字幕。
- **内容责任**：提取的字幕仅作个人学习与无障碍辅助之用，请遵守《著作权法》与平台规则。

---

## 路线图 / Roadmap

- ✅ v9.0 分段解码 · v9.4 分段断点续传 · v9.6 锚点不误伤 · v9.7 深色模式
- ✅ v9.8 认领表 · v9.9 字幕内检索 + VTT/MD · v9.10 点击跳转 + AI 总结提示词
- ✅ v9.11 时间轴校正 · v9.12 往返一致性 · v9.14 AI 厂商可切换 · v9.17 默认关闭自动转写
- ✅ v9.18 结果留存 + BV 直取 · v9.19 导出区降噪 · v9.20 BV 远程直取（不跳页）· v9.21 多 P 逐 P 提取
- ✅ v9.26 修复转写空结果 · v9.27 主面板分P列表 + 勾选融合 + SPA 切 P 即时响应
- ✅ v9.28 空结果真实原因上抛 + 坏断点自愈
- ✅ v9.29 修复分P共用ASR缓存假成功 + 旧自动开关一次性关闭（真机多P TDD 18/18）
- ✅ v9.30 分P身份收口到 PartIdentity + 任务上下文隔离（真机深测 28/28、单元测试全绿）
- ⬜ **下一步**：真实站点字幕语料回归集（fixtures）
- ⬜ YouTube 音频解流签名（解开后无字幕也能转写）
- ⬜ 更多站点：西瓜 / 腾讯视频 / 微博视频 / Vimeo
- ⬜ ASS / LRC 导出、双语对照导出

欢迎在 [Issues](https://github.com/huanweide/bili-subtitle-universal/issues) 里说你最想要哪一个。

---

## 发布与 GitHub 同步

代码同步就是 git：每次发布执行 `scripts/release.ps1`，它会依次跑语法检查、86 项单测、文档一致性、100 条宣传断言与音频获取回归，全部通过后才 `git commit` + `git push` 到 `ghssh`（GitHub 仓库 `huanweide/bili-subtitle-universal` 的 `main`）。

```powershell
powershell -ExecutionPolicy Bypass -File scripts/release.ps1 -Message "feat: 本次改动"
```

推送成功即代表 GitHub 已同步，`raw.githubusercontent.com/<repo>/<sha>/...` 立刻可读到该版本。

**为什么有时看起来「没更新」**：jsDelivr 的 `@main` 有 CDN 缓存（最长约 12 小时），刚 push 完再访问 `@main` 可能仍是旧文件。要立刻装到新版，用脚本最后输出的**固定 commit 地址**：

```text
https://cdn.jsdelivr.net/gh/huanweide/bili-subtitle-universal@<sha>/bili-subtitle.user.js
```

固定 sha 地址不会命中旧缓存；`@main` 只适合「等缓存过期后自动跟随」。

## 贡献 / Contributing

1. Fork → 建分支 → 改代码
2. 跑测试电池（`node tests/run-tests.js` 等，见[命令速查](#命令速查--command-reference)）
3. bump `@version` 时**连 README 版本徽章 + CHANGELOG 一起改**（`check-docs.js` 会卡漂移）
4. push 后**必跑** `node scripts/cdn-refresh.js`——jsDelivr 对 `@main` 有 12 小时缓存，不刷新用户拿到的还是旧版

新增对外宣传的功能时，请在 `tests/test-claims.js` 里补一条证据断言：**README 承诺的每一条都要能在源码里指到一行。**

---

## License

MIT — 详见 [LICENSE](LICENSE)。B 站、YouTube 等名称为其各自所有者的商标。

---

## Star

如果这个脚本帮你省下了一次手打字幕的时间，**点个 Star 就是最好的回报**——它也是更多人找到这个项目的唯一方式。

**作者**：huanweide（[@huanweide](https://github.com/huanweide)）· MIT · © 2026

**同一作者的其他工具**（顺手点个 Star ⭐）：

- 🐍 [bili-subtitle-extractor](https://github.com/huanweide/bili-subtitle-extractor) · B 站字幕 Python 命令行版（批量 / 可脚本化）
- 🔴 [live-subtitle](https://github.com/huanweide/live-subtitle) · 直播 / 会议实时中文字幕（本地识别）
- 🎓 [zhihuishu-helper](https://github.com/huanweide/zhihuishu-helper) · 智慧树网课自动播放 / 断点续播
- ✂️ [video-brief](https://github.com/huanweide/video-brief) · 视频内容速览
- 🩺 [family-showcase](https://github.com/huanweide/huanweide) · 代码健康工具总览
- 📦 [全部仓库](https://github.com/huanweide?tab=repositories)
