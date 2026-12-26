# 拾光岛 · Birthday Island (WebGPU 3D)

一座基于 WebGPU 实时渲染的海岛生日互动体验（基于开源项目 [Tidewater](https://github.com/dgreenheck/tidewater) 二次开发）。包含海景别墅漫步、花圃种花、生日蛋糕许愿仪式、古典信笺拆信、室内外音乐盒、星空连线小太阳星座、43 秒海上烟火大会、夜间出海观鲸与珊瑚海潜水、收藏卡与观星纪念照、日出等待等完整交互流程。

> **开源脱敏说明**：本仓库为面向公开开源整理后的纯净版本：
> - 所有个人收件人称呼与邀请 ID 已脱敏替换为占位符 `XXX` / `xxx-2026`；
> - 已移除包含烧录文字的预渲染章节短片（`cinematics/*.mp4`）及超大手机端录屏影片（`films/*.mp4`），默认以**纯实时 3D 交互**模式运行；
> - 已移除非开源/受版权保护的商业音乐与非商用音频文件，改为**内置 Web Audio 原创程序化器乐**（MIT，开箱即响），同时支持自助替换为个人本地音频；
> - 已清理个人域名、备案号、本机路径、测试截图与构建产物。

---

## 环境要求

- **Node.js** 18+
- **浏览器**：支持 **WebGPU** 的桌面浏览器（推荐最新版 Chrome / Edge）

## 快速运行

```bash
npm install
npm run dev
```

启动后在浏览器访问：

- **拾光岛正式入口**：`http://127.0.0.1:5189/manor.html`
- **专属邀请信模式（带拆封仪式与独立存档槽）**：`http://127.0.0.1:5189/manor.html?invite=xxx-2026`
- **移动端强制体验实时 3D**：在 URL 后附加 `&view=3d`（或 `?view=3d`）
- **原版 Tidewater 钓鱼海岛入口**：`http://127.0.0.1:5189/index.html`

## 构建与测试

```bash
# 运行基础单元测试
npm test

# 构建全部页面至 dist/
npm run build

# 构建拾光岛独立发行包至 dist-manor-v1/（含核心模型无损 gzip 预压缩与完整性校验）
npm run build:formal
```

---

## 自定义为你自己的生日礼物

### 1. 修改收件人、祝福文案与礼物
编辑 [`src/manor-v1/author-content.json`](src/manor-v1/author-content.json)：
- `recipient`：收件人称呼（当前为 `XXX`）
- `sender`：寄件人署名
- `theme` / `tagline` / `wish` / `letter` / `futureNote` / `messages`：欢迎页、生日信与来信内容
- `shop.drinks` / `shop.rewards`：餐厅特调饮品与盲盒小礼物

如需修改专属邀请链接参数，可调整 [`src/manor-v1/InvitationSession.js`](src/manor-v1/InvitationSession.js) 中的 `BIRTHDAY_INVITATION_ID`（当前为 `xxx-2026`）。

> 若修改文案后新增了未包含在子集字体中的汉字，可安装 Python `fontTools` 与 `brotli` 后运行 `docs/build-letter-fonts.py` 和 `docs/build-letter-calligraphy.py` 重新生成轻量 `.woff2` 字体子集。

### 2. 替换背景音乐（可选）
默认使用 `src/manor-v1/Music.js` 内置的 Web Audio 原创器乐（无需外置音频文件）。如需换成自定义音乐：
1. 将你的音频文件（如 `outdoor-bgm.mp3`、`indoor-bgm.mp3`）放入 `public/manor-v1/`；
2. 在 `src/manor-v1/author-content.json` 的 `music.tracks` 中填写对应曲目的 `"asset": "outdoor-bgm.mp3"`（或填 `"src"` URL）。

### 3. 添加作者原声录音（可选）
参考 [`docs/AUTHOR-VOICE-MOMENTS.md`](docs/AUTHOR-VOICE-MOMENTS.md)，将录音放入 `public/manor-v1/voice/` 并在 `author-content.json` 的 `voiceMoments` 填入路径与逐字字幕即可启用。

### 4. 恢复章节短片 / 手机端录屏模式（可选）
- **章节短片**：将 `invitation/arrival/night/voyage/epilogue-remake-v2.mp4` 放入 `public/manor-v1/cinematics/`（海报放入 `posters/`），并将 `author-content.json` 中 `"cinematics": { "enabled": true }`。
- **手机端全程影片**：将录屏 `.mp4` 放入 `public/manor-v1/films/` 并在 `src/manor-v1/mobile-film-manifest.json` 填入 `src` / `sources`。

---

## 许可与致谢

- **代码许可**：MIT License，详见 [`LICENSE`](LICENSE)。本项目基于 [Tidewater](https://github.com/dgreenheck/tidewater)（Copyright © 2026 DRG Software Solutions LLC, MIT License）构建并保留其原始许可声明。
- **第三方素材**：环境音效（Freesound CC0）、烟花实录音效（Freesound CC0，见 `public/manor-v1/fireworks/audio/CREDITS.md`）、摊位与沙滩模型（Poly Haven CC0）、角色模型（Microsoft Rocketbox MIT）、信笺字体（Noto Serif SC & Ma Shan Zheng, SIL OFL 1.1）等均保留原协议与署名，详见 [`CREDITS.md`](CREDITS.md)。
