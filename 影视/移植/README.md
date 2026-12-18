# CatPawOpen 58 站 OmniBox 适配版

由 `catvod-repo/tools/gen-omnibox-from-vendor.js` 从
`catvod-repo/vendor/spiders/*.js` 批量生成，每站一个独立文件。
改站请改 vendor 原文件后重新生成，不要手改生成文件。

## 贴入方法

OmniBox 新建 **JavaScript 类型**源，把对应 `[OmniBox].js` 整文件贴入保存。
不要贴进 Python 源或 TVBox。

## 站点清单（58）

123社区、AkiAnime、AniCh、CLOUDSEEK、JJ搜、MiNO、PanSou、Pomo、
TGFileBot、TG搜、TG搜²、TG视频、人人、全盘搜、分享、剧下饭、剧透社、
动漫共和国、动漫巴士、厂长、咕噜、咖啡、囧次元、多多、大师兄、小斑、
影探、我的、指南、推送、木偶、橘汁、次元城、欧歌、爱动漫、独播库、
玩偶、瓜子、直播、稀饭、立播、粉猪、花卷、苹果、荐片、蒙太奇、虎斑、
蜗牛、蜡笔、观影、豆哔、豆瓣、迷你影视、追剧、金牌、闪电、韩剧、韩小圈

## 适配说明

- 接口：CatPawOpen Fastify 注册式 → OmniBox home/category/detail/search/play，
  参数双命名兼容（categoryId/tid、page/pg、videoId/id、keyword/wd、playId/id）。
- 网盘：`@catpaw/pan` 的 detail/play 映射到 OmniBox
  getDriveFileList / getDriveVideoPlayInfo / getDriveInfoByShareURL，
  详情输出 vod_play_sources，播放走宿主网盘展开。
- 缓存：server.db 映射 OmniBox getCache/setCache。
- 站点地址：可选环境变量 `<KEY大写>_URLS=地址1,地址2` 覆盖默认地址，
  key 见各文件头注释。
- cheerio/axios/crypto-js/acorn 直接 require（OmniBox 环境需有这些包，
  与用户仓库现有 JS 源一致）。

## 验证状态（2026-12-18 云端）

- 58/58 `node --check` 通过。
- mock omnibox_sdk 本地加载调 home：35 站正常返回（27 站带分类），
  其余为云端网络/上游接口失败（TLS 代理、入口获取失败、超时等，
  不作站点下线结论），真机网络可能正常。
- 玩偶/虎斑/多多/豆瓣/花卷 home 分类正常；category 请求云端被代理
  TLS 拦截，未能云端验证列表/详情链路。
- 网盘播放依赖 OmniBox 宿主，未云端验证，需真机点播确认。

## 已知不支持（依赖 CatPawOpen 宿主专用模块，调用时明确报错）

- 分享（@catpaw/fenxiang、@catpaw/115、@catpaw/fenxiang-index）
- 我的（@catpaw/pans、@catpaw/115）
- 橘汁（@catpaw/juzhi-client）
- 瓜子（@catpaw/guazi-client）
- 直播（@catpaw/ysp）
- 韩剧（@catpaw/hanju-client）
- TG视频（@catpaw/tgvideo + teleproto）
- Pomo 的夸克分享数据（@catpaw/quark）部分功能

这几站文件仍生成、能加载，但核心功能在 OmniBox 里跑不了，
建议继续在 MiraPlay/CatVod 包里用。
