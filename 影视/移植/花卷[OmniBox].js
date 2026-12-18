/**
 * 花卷（key: huajuan）
 * OmniBox JavaScript 源：新建 JavaScript 类型源后整文件贴入。
 * 由 tools/gen-omnibox-from-vendor.js 从 vendor/spiders/花卷.js 生成，改站请改 vendor 原文件后重新生成。
 * 可选环境变量：HUAJUAN_URLS=地址1,地址2（覆盖站点默认地址）
 */
"use strict";

// ==================== OmniBox 适配层（生成器内嵌，勿手改） ====================
const OmniBox = require("omnibox_sdk");
const runner = require("spider_runner");

const __UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) " +
  "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1";

// ---- 网盘识别（getPanInfos 兼容形状：{key,name,pic,validator}） ----
const __PAN_DEFS = [
  ["quark", "夸克", /pan\.quark\.cn/i],
  ["uc", "UC", /drive\.uc\.cn/i],
  ["baidu", "百度", /pan\.baidu\.com/i],
  ["pan115", "115", /(?:115\.com|anxia\.com)/i],
  ["pan123", "123", /123(?:pan|684|865|912|pan\.cn)/i],
  ["pan189", "天翼", /cloud\.189\.cn/i],
  ["new139", "移动", /(?:yun\.139\.com|caiyun)/i],
  ["guangya", "光鸭", /guangya/i],
  ["thunder", "迅雷", /pan\.xunlei\.com/i],
  ["ali", "阿里", /(?:aliyundrive|alipan)\.com/i],
];
function __getPanInfos() {
  return __PAN_DEFS.map(([key, name, re]) => ({
    key, name, pic: "",
    validator: (link) => typeof link === "string" && re.test(link),
  }));
}
function __deduplicateShareUrls(urls) {
  return [...new Set((urls || []).filter(Boolean))];
}

// ---- @catpaw/pan detail：分享链接 -> {froms, urls, links} ----
const __VIDEO_EXT = /\.(mp4|mkv|avi|mov|wmv|flv|ts|m3u8|webm|rmvb|mpg|mpeg|m4v)$/i;
async function __collectFiles(shareURL, fid, depth, out) {
  if (depth > 4 || out.length > 500) return out;
  let list;
  try { list = await OmniBox.getDriveFileList(shareURL, fid || "0"); }
  catch (e) { return out; }
  const files = (list && (list.files || list.list)) || [];
  for (const f of files) {
    const name = f.file_name || f.name || "";
    const id = f.fid || f.file_id || f.id || "";
    if (!id) continue;
    const isDir = f.dir === true || f.is_dir === true || f.type === "folder" ||
      (!__VIDEO_EXT.test(name) && !f.size && !f.file_size);
    if (isDir && !__VIDEO_EXT.test(name)) {
      await __collectFiles(shareURL, id, depth + 1, out);
    } else if (__VIDEO_EXT.test(name) || depth === 0) {
      out.push({ name: name || id, fid: id });
    }
  }
  return out;
}
async function __panDetail(shareUrls, inReq, opts) {
  const urls = __deduplicateShareUrls(
    Array.isArray(shareUrls) ? shareUrls : [shareUrls]);
  if (!urls.length) return null;
  const froms = [], urlGroups = [], links = [];
  const nameCount = {};
  for (const shareURL of urls) {
    let displayName = "网盘";
    try {
      const info = await OmniBox.getDriveInfoByShareURL(shareURL);
      if (info && info.displayName) displayName = info.displayName;
    } catch (e) { /* 忽略 */ }
    const files = await __collectFiles(shareURL, "0", 0, []);
    if (!files.length) continue;
    nameCount[displayName] = (nameCount[displayName] || 0) + 1;
    const from = nameCount[displayName] > 1
      ? displayName + nameCount[displayName] : displayName;
    froms.push(from);
    urlGroups.push(files.map((f) =>
      f.name.replace(/[$#]/g, " ") + "$" + shareURL + "|" + f.fid).join("#"));
    links.push(shareURL);
  }
  if (!froms.length) return null;
  return { froms: froms.join("$$$"), urls: urlGroups.join("$$$"), links };
}
// ---- @catpaw/pan play：inReq.body {flag,id=shareURL|fid} ----
async function __panPlay(inReq, outResp) {
  const body = (inReq && inReq.body) || {};
  const id = String(body.id || body.playId || "");
  const idx = id.indexOf("|");
  if (idx < 0) return { parse: 0, url: "" };
  const shareURL = id.slice(0, idx), fid = id.slice(idx + 1).split("|")[0];
  const info = await OmniBox.getDriveVideoPlayInfo(shareURL, fid, body.flag || "");
  if (!info) return { parse: 0, url: "" };
  if (typeof info === "string") return { parse: 0, url: info };
  const url = info.url || (Array.isArray(info.urls) && info.urls[0] &&
    (info.urls[0].url || info.urls[0])) || "";
  return { parse: info.parse != null ? info.parse : 0, url,
    header: info.header || info.headers || {} };
}
const __panModule = {
  ua: __UA,
  init: async () => {},
  detail: __panDetail,
  play: __panPlay,
  proxy: async () => ({ parse: 0, url: "" }),
  getPanInfos: __getPanInfos,
  deduplicateShareUrls: __deduplicateShareUrls,
};
// 其他 @catpaw/* 专用模块：无 OmniBox 等价物，调用时明确报错
function __stubModule(name) {
  return new Proxy({}, { get: (t, prop) => {
    if (prop === "__esModule") return true;
    return function () {
      throw new Error("OmniBox 适配层不支持 " + name + "." + String(prop) +
        "（该站依赖 CatPawOpen 宿主专用模块）");
    };
  }});
}
const __shimModules = { "@catpaw/pan": __panModule };
function __requireShim(name) {
  if (__shimModules[name]) return __shimModules[name];
  if (name.indexOf("@catpaw/") === 0) return __stubModule(name);
  return require(name);
}

// ---- server 对象（db/config/prefix/inject） ----
function __makeServer(meta) {
  const key = (meta && meta.key) || "site";
  const envUrls = process.env[key.toUpperCase() + "_URLS"] ||
    process.env[key.toUpperCase() + "_URL"] || "";
  const config = {};
  config[key] = envUrls
    ? { urls: envUrls.split(",").map((s) => s.trim()).filter(Boolean),
        url: envUrls.split(",")[0].trim() }
    : {};
  return {
    config,
    prefix: "/spider/" + key + "/3",
    db: {
      getObjectDefault: async (pathKey, def) => {
        try {
          const v = await OmniBox.getCache("catpaw:" + key + ":" + pathKey);
          return v == null ? def : v;
        } catch (e) { return def; }
      },
      push: async () => {},
      setObject: async (pathKey, val) => {
        try { await OmniBox.setCache("catpaw:" + key + ":" + pathKey, val, 86400); }
        catch (e) { /* 忽略 */ }
      },
    },
    inject: () => {
      const chain = { post: () => chain, get: () => chain,
        payload: () => chain, headers: () => chain,
        json: () => ({}), statusCode: 200 };
      return chain;
    },
  };
}

// ---- detail 返回对齐：vod_play_from/url -> vod_play_sources ----
function __alignDetail(result) {
  if (!result || !Array.isArray(result.list)) return result;
  for (const vod of result.list) {
    if (!vod || vod.vod_play_sources) continue;
    const froms = String(vod.vod_play_from || "").split("$$$").filter(Boolean);
    const groups = String(vod.vod_play_url || "").split("$$$");
    if (!froms.length) continue;
    vod.vod_play_sources = froms.map((name, i) => ({
      name,
      episodes: String(groups[i] || "").split("#").filter(Boolean).map((ep) => {
        const j = ep.indexOf("$");
        return j < 0 ? { name: ep, playId: ep }
          : { name: ep.slice(0, j), playId: ep.slice(j + 1) };
      }),
    })).filter((s) => s.episodes.length);
  }
  return result;
}
function __alignPlay(result) {
  if (!result || typeof result !== "object") return { parse: 0, url: "" };
  if (result.url || result.urls) return result;
  return result;
}

// ---- 注册捕获 + OmniBox 五函数包装 ----
function __wrapSite(site) {
  const handlers = {};
  const fastify = new Proxy({}, { get: (t, prop) => {
    if (prop === "log") return console;
    return (p, h) => { if (typeof p === "string" && typeof h === "function") handlers[p] = h; };
  }});
  let registered = null;
  const server = __makeServer(site && site.meta);
  async function ensure() {
    if (!registered) {
      registered = (async () => {
        if (site && typeof site.api === "function") await site.api(fastify);
      })();
    }
    return registered;
  }
  async function call(action, body) {
    await ensure();
    const handler = handlers["/" + action];
    if (!handler) {
      if (action === "home") return { class: [], list: [] };
      if (action === "search" || action === "category")
        return { page: 1, pagecount: 0, limit: 0, total: 0, list: [] };
      if (action === "detail") return { list: [] };
      if (action === "play") return { parse: 0, url: "" };
      throw new Error("站点未注册 /" + action);
    }
    const inReq = { body: body || {}, server, query: {}, params: {},
      headers: {} };
    const outResp = { code: () => outResp, status: () => outResp,
      header: () => outResp, send: (x) => x };
    if (handlers["/init"] && !call.__inited) {
      call.__inited = true;
      try { await handlers["/init"](inReq, outResp); } catch (e) { /* 忽略 */ }
    }
    return handler(inReq, outResp);
  }
  const num = (v, d) => { const n = Number(v); return isFinite(n) && n > 0 ? n : d; };
  return {
    home: async (params) => {
      const r = await call("home", Object.assign({}, params));
      if (r && !r.list && handlers["/homeVod"]) {
        try {
          const hv = await call("homeVod", Object.assign({}, params));
          if (hv && hv.list) r.list = hv.list;
        } catch (e) { /* 忽略 */ }
      }
      return r || { class: [], list: [] };
    },
    category: async (params) => {
      params = params || {};
      const tid = params.categoryId != null ? params.categoryId
        : params.tid != null ? params.tid
        : params.type_id != null ? params.type_id
        : params.id != null ? params.id : "";
      const pg = num(params.page || params.pg, 1);
      let filters = params.filters || params.extend || {};
      if (typeof filters === "string") {
        try { filters = JSON.parse(filters); } catch (e) { filters = {}; }
      }
      const r = await call("category", Object.assign({}, params, {
        id: String(tid), tid: String(tid), categoryId: String(tid),
        page: pg, pg, filters, extend: filters, filter: true,
      }));
      return r || { page: pg, pagecount: 0, limit: 0, total: 0, list: [] };
    },
    detail: async (params) => {
      params = params || {};
      let id = params.videoId != null ? params.videoId
        : params.id != null ? params.id
        : params.ids != null ? params.ids : "";
      if (Array.isArray(id)) id = id[0] || "";
      const r = await call("detail", Object.assign({}, params, {
        id: String(id), ids: String(id), videoId: String(id),
      }));
      return __alignDetail(r || { list: [] });
    },
    search: async (params) => {
      params = params || {};
      const wd = params.keyword != null ? params.keyword
        : params.wd != null ? params.wd : "";
      const pg = num(params.page || params.pg, 1);
      const r = await call("search", Object.assign({}, params, {
        wd: String(wd), keyword: String(wd), page: pg, pg,
      }));
      return r || { page: pg, pagecount: 0, limit: 0, total: 0, list: [] };
    },
    play: async (params) => {
      params = params || {};
      const id = params.playId != null ? params.playId
        : params.id != null ? params.id : "";
      const r = await call("play", Object.assign({}, params, {
        id: String(id), playId: String(id), flag: params.flag || "",
      }));
      return __alignPlay(r);
    },
  };
}

// ==================== 原站点脚本（转换后） ====================
const __site = (() => {
  const module = { exports: {} };
  const exports = module.exports;
const { load } = __requireShim("cheerio");
const { ua, init, detail: panDetail, getPanInfos, deduplicateShareUrls, proxy, play } = __requireShim("@catpaw/pan");
var DEFAULT_URL = "https://www.hjzhencai.top";
var DEFAULT_URLS = [DEFAULT_URL, "https://www.huanjuanwp.shop"];
function normalizeUrl(value) {
  let text = typeof value === "string" ? value.trim() : "";
  if (!text) return "";
  if (!text.includes("://")) text = `https://${text}`;
  try {
    const url = new URL(text);
    return ["http:", "https:"].includes(url.protocol) && url.hostname && !url.username && !url.password ? url.origin : "";
  } catch {
    return "";
  }
}
function legacyUrls(value) {
  const url = normalizeUrl(value) || DEFAULT_URL;
  return DEFAULT_URLS.includes(url) ? [url, ...DEFAULT_URLS.filter((item) => item !== url)] : [url];
}
async function getCache(server) {
  const stored = await server.db.getObjectDefault("/huajuan", {});
  const config = stored?.urls != null || stored?.url != null ? stored : server.config?.huajuan;
  if (config?.urls == null) return legacyUrls(config?.url);
  const urls = [...new Set((Array.isArray(config.urls) ? config.urls : [config.urls]).map(normalizeUrl).filter(Boolean))];
  return urls.length ? urls : [...DEFAULT_URLS];
}
async function getUrlCache(server) {
  return (await getCache(server))[0];
}
var IOS_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 13_2_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.0.3 Mobile/15E148 Safari/604.1";
const axios = (() => { const m = __requireShim("axios"); return m && m.default ? m.default : m; })();
const _axios = (() => { const m = __requireShim("axios"); return m && m.default ? m.default : m; })();
const https = (() => { const m = __requireShim("https"); return m && m.default ? m.default : m; })();
const http = (() => { const m = __requireShim("http"); return m && m.default ? m.default : m; })();
var DEFAULT_REQ_TIMEOUT_MS = Number.parseInt(process.env.CATPAW_REQ_TIMEOUT_MS || "20000", 10) || 2e4;
var req = _axios.create({
  timeout: DEFAULT_REQ_TIMEOUT_MS,
  httpsAgent: new https.Agent({ keepAlive: false, rejectUnauthorized: false, maxCachedSessions: 0 }),
  httpAgent: new http.Agent({ keepAlive: false }),
  proxy: false
});
var req_default = req;
var CORE_TAGS = [
  "美剧",
  "韩剧",
  "日剧",
  "台剧",
  "港剧",
  "港台剧",
  "国产剧",
  "大陆剧",
  "内地剧",
  "泰剧",
  "英剧",
  "美剧版",
  "英剧版",
  "日剧版",
  "韩剧版",
  "台剧版",
  "港剧版",
  "泰剧版",
  "影后",
  "影帝",
  "国剧",
  "微短剧",
  "短剧",
  "电影",
  "剧集",
  "综艺",
  "犯罪",
  "动漫",
  "动画",
  "纪录片",
  "短片",
  "连续剧",
  "系列剧",
  "网络剧",
  "电视剧"
];
var OTHER_TAGS = [
  "影片",
  "片子",
  "片花",
  "片段",
  "预告",
  "预告片",
  "花絮",
  "幕后",
  "访谈",
  "特别篇",
  "番外篇",
  "OVA",
  "OAD",
  "SP",
  "TV版",
  "剧场版",
  "电影版",
  "影版",
  "剧版",
  "国语版",
  "普通话版",
  "粤语版",
  "闽南语版",
  "客家语版",
  "吴语版",
  "川语版",
  "湘语版",
  "赣语版",
  "粤语配音版",
  "国语配音版",
  "普通话配音版",
  "方言版",
  "原版配音",
  "原音版",
  "台语版",
  "粤语中字版",
  "国语中字版",
  "普通话中字版",
  "粤语原声版",
  "国语原声版",
  "普通话原声版",
  "粤语内嵌字幕版",
  "国语内嵌字幕版",
  "普通话内嵌字幕版",
  "动画版",
  "真人版",
  "改编版",
  "重制版",
  "修复版",
  "加长版",
  "未删减版",
  "完整版",
  "导演剪辑版",
  "终极版",
  "特别版",
  "限定版",
  "收藏版",
  "豪华版",
  "典藏版",
  "高清版",
  "超清版",
  "标清版",
  "HD版",
  "UHD版",
  "4K版",
  "蓝光版",
  "DVD版",
  "BD版",
  "WEB版",
  "TVrip",
  "BDrip",
  "DVDrip",
  "HDrip",
  "WEB-DL",
  "HDTV",
  "DVDRip",
  "BRRip",
  "HDRip",
  "BluRay",
  "TS",
  "TC",
  "CAM",
  "抢先版",
  "枪版",
  "偷拍版",
  "泄露版",
  "抢先看",
  "正片",
  "正片片段",
  "正片精华",
  "花絮集锦",
  "幕后花絮",
  "制作特辑",
  "访谈录",
  "首映礼",
  "红毯秀",
  "路演",
  "发布会",
  "预告片合集",
  "预告片花絮",
  "片花预告",
  "精彩片段",
  "精彩集锦",
  "精选片段",
  "高能片段",
  "高光时刻",
  "剪辑版",
  "混剪",
  "MV",
  "主题曲",
  "插曲",
  "片尾曲",
  "配乐",
  "原声",
  "OST",
  "原声带",
  "原声大碟",
  "音乐集",
  "音乐会",
  "演唱",
  "Live",
  "Live版",
  "现场版",
  "现场录制",
  "舞台版",
  "舞台剧",
  "话剧",
  "歌剧",
  "舞剧",
  "戏曲",
  "京剧",
  "越剧",
  "粤剧",
  "评剧",
  "黄梅戏",
  "二人转",
  "相声",
  "小品",
  "综艺秀",
  "真人秀",
  "脱口秀",
  "访谈节目",
  "纪录片系列",
  "专题片",
  "科教片",
  "动画片",
  "动漫片",
  "动画短片",
  "动画电影",
  "动画系列",
  "动画剧集",
  "动画连续剧",
  "动画OVA",
  "动画OAD",
  "动画SP",
  "动画特典",
  "动画合集",
  "动画精选",
  "电影合集",
  "影片合集",
  "系列合集",
  "合集版",
  "套装版",
  "套装合集",
  "全集",
  "全系列",
  "全季",
  "第一季",
  "第二季",
  "第三季",
  "第四季",
  "第五季",
  "第六季",
  "第七季",
  "第八季",
  "第九季",
  "第十季",
  "更新中",
  "完结",
  "完结篇",
  "完结季",
  "最终季",
  "最终章",
  "终章",
  "终篇",
  "大结局",
  "大結局",
  "特别篇完结",
  "番外完结",
  "OVA完结",
  "OAD完结",
  "SP完结",
  "全剧终",
  "完结撒花",
  "完结纪念",
  "完结特辑",
  "完结访谈",
  "完结花絮",
  "完结合集",
  "完结篇合集",
  "完结纪念合集",
  "完结特辑合集",
  "完结访谈合集",
  "完结花絮合集",
  "完结纪念特辑",
  "完结纪念访谈",
  "完结纪念花絮",
  "完结纪念合集特辑",
  "完结纪念合集访谈",
  "完结纪念合集花絮",
  "完结纪念特辑访谈",
  "完结纪念特辑花絮",
  "完结纪念访谈花絮",
  "完结纪念合集特辑访谈花絮",
  "BD",
  "BDRIP",
  "WEB-DL",
  "HDRip",
  "DVDRip",
  "BDRip",
  "BRRip",
  "Rip",
  "BluRay",
  "IMAX",
  "CAM",
  "HD",
  "HDR",
  "UHD",
  "4K",
  "1080p",
  "720p",
  "2160p",
  "480p",
  "120fps",
  "60fps",
  "x264",
  "x265",
  "H264",
  "HEVC",
  "AAC",
  "dts",
  "ddp",
  "truehd",
  "10bit",
  "8bit",
  "5.1",
  "7.1",
  "国语",
  "粤语",
  "英语",
  "日语",
  "韩语",
  "泰语",
  "法语",
  "德语",
  "西班牙语",
  "俄语",
  "葡萄牙语",
  "意大利语",
  "臻彩",
  "中字",
  "简中",
  "繁中",
  "简繁中字",
  "中英双字",
  "内嵌",
  "内封",
  "杜比全景声",
  "杜比音效",
  "无水印",
  "完整版",
  "原声版",
  "解说版",
  "预告片",
  "未删减版",
  "加长版",
  "蓝光",
  "抢先版",
  "TC版",
  "抢先",
  "TC",
  "两季全",
  "全季",
  "全集",
  "DV",
  "压制",
  "HQ",
  "帧",
  "电影版",
  "豆瓣",
  "更新",
  "更新到",
  "推荐",
  "动作",
  "冒险",
  "爱情",
  "科幻",
  "悬疑",
  "惊悚",
  "恐怖",
  "喜剧",
  "悲剧",
  "剧情",
  "奇幻",
  "犯罪",
  "战争",
  "历史",
  "传记",
  "音乐",
  "歌舞",
  "家庭",
  "儿童",
  "体育",
  "灾难",
  "伦理",
  "短片",
  "微电影",
  "高清",
  "超清",
  "标清",
  "抢鲜看",
  "首播",
  "独播",
  "热播",
  "连载中",
  "最新",
  "经典",
  "热门",
  "获奖",
  "口碑",
  "好评",
  "高分",
  "豆瓣高分",
  "IMDb高分",
  "未分级",
  "限制级",
  "导演剪辑",
  "加长",
  "特别加长",
  "终极剪辑",
  "收藏",
  "豪华",
  "纪念",
  "限定",
  "重映",
  "修复",
  "数码修复",
  "重制",
  "蓝光修复",
  "重制高清",
  "高清重制",
  "重编",
  "重剪",
  "配音",
  "译制",
  "原声",
  "双语",
  "多语",
  "多声道",
  "环绕声",
  "全景声",
  "3D",
  "VR",
  "全景",
  "360度",
  "8K",
  "原画",
  "无损",
  "有损",
  "压缩",
  "未压缩",
  "高码率",
  "低码率",
  "重编码",
  "多字幕",
  "多音轨",
  "双音轨",
  "多版本",
  "合集",
  "套装",
  "系列",
  "完结版",
  "最终季",
  "最终章",
  "终章",
  "大结局",
  "特别篇",
  "番外篇",
  "OVA",
  "OAD",
  "SP",
  "剧场版",
  "电影版",
  "影版",
  "剧版",
  "动画版",
  "真人版",
  "改编版",
  "原创",
  "衍生",
  "番外",
  "续集",
  "前传",
  "后传",
  "重启",
  "翻拍",
  "重拍",
  "致敬",
  "纪念",
  "献礼",
  "贺岁",
  "暑期档",
  "国庆档",
  "贺岁档",
  "春节档",
  "情人节档",
  "中秋档",
  "档期",
  "上映",
  "定档",
  "首映",
  "公映",
  "上映时间",
  "上映日期",
  "票房",
  "票房冠军",
  "票房榜",
  "口碑榜",
  "评分榜",
  "排行榜",
  "榜单",
  "榜单第一",
  "热门榜",
  "热搜",
  "热议",
  "话题",
  "热议话题",
  "热门话题",
  "讨论度",
  "关注度",
  "热度",
  "热度榜",
  "热门推荐",
  "精选",
  "力荐",
  "强烈推荐",
  "必看",
  "不可错过",
  "经典之作",
  "神作",
  "佳作",
  "高分佳作",
  "高分神作",
  "烂片",
  "差评",
  "低分",
  "口碑爆棚",
  "口碑扑街",
  "口碑两极",
  "口碑分化",
  "争议",
  "热议不断",
  "备受关注",
  "万众期待",
  "期待已久",
  "万众瞩目",
  "年度最佳",
  "年度最差",
  "年度之作",
  "年度黑马",
  "年度惊喜",
  "年度失望",
  "压轴之作",
  "收官之作",
  "收官",
  "收官季",
  "收官战",
  "大结局前篇",
  "大结局后篇",
  "最终回",
  "最终话",
  "最终章前篇",
  "最终章后篇"
];
var ALL_TAGS = [...CORE_TAGS, ...OTHER_TAGS];
var ALL_TAGS_REGEX = new RegExp(ALL_TAGS.join("|"), "ig");
var CORE_TAGS_REGEX = new RegExp(CORE_TAGS.join("|"), "ig");
async function firstSuccessfulUrl(urls, headers, options = {}) {
  const urlList = (Array.isArray(urls) ? urls : [urls]).filter(Boolean).map((u) => String(u).trim()).filter((u) => u.length > 0);
  if (urlList.length === 0) {
    if (options?.sequential) throw new Error("未配置可用域名");
    return "";
  }
  const timeoutMs = Number(options?.timeoutMs) > 0 ? Number(options.timeoutMs) : 5e3;
  const methods = Array.isArray(options?.methods) && options.methods.length > 0 ? options.methods : ["HEAD", "GET"];
  const requestHeaders = {
    "User-Agent": IOS_UA,
    ...headers && typeof headers === "object" ? headers : {}
  };
  const tryUrl = async (url) => {
    if (options?.probe) return options.probe(url);
    let lastError;
    for (const method of methods) {
      try {
        const resp = await axios.request({
          url,
          method,
          headers: requestHeaders,
          proxy: false,
          timeout: timeoutMs,
          maxRedirects: 5,
          validateStatus: () => true
        });
        if (resp?.status >= 200 && resp.status < 400) return;
        lastError = new Error(`站点探测失败: HTTP ${resp?.status}`);
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  };
  if (options?.sequential) {
    let lastError;
    for (const url of urlList) {
      try {
        await tryUrl(url);
        return url;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  }
  return await new Promise((resolve) => {
    let resolved = false;
    const done = (url) => {
      if (resolved) return;
      resolved = true;
      resolve(url);
    };
    const timer = setTimeout(() => done(urlList[0]), timeoutMs * methods.length + 200);
    urlList.forEach((url) => {
      tryUrl(url).then(() => {
        clearTimeout(timer);
        done(url);
      }, () => {
      });
    });
  });
}
function createSiteRequest(getUrls, headers, isValidPage) {
  const states = new WeakMap();
  return async (server, path) => {
    const target = new URL(path, "http://site.invalid");
    const configured = await getUrls(server);
    const urls = (Array.isArray(configured) ? configured : [configured]).filter((url) => typeof url === "string").map((url) => url.trim().replace(/\/+$/, ""));
    const key = JSON.stringify(urls);
    let state = states.get(server);
    if (!state || state.key !== key) {
      state = { key, url: "" };
      states.set(server, state);
    }
    let page;
    await firstSuccessfulUrl([...new Set([state.url, ...urls].filter(Boolean))], headers, {
      sequential: true,
      probe: async (origin) => {
        try {
          const pageUrl = new URL(origin + target.pathname + target.search).href;
          const resp = await req_default.get(pageUrl, {
            headers: { ...headers, Referer: `${origin}/` },
            timeout: 1e4,
            maxRedirects: 5
          });
          if (resp.status >= 400 || typeof resp.data !== "string" || !resp.data.trim()) {
            throw new Error(`站点页面请求失败: HTTP ${resp.status}`);
          }
          if (isValidPage && !isValidPage(resp.data)) throw new Error("站点返回无效页面");
          const resolved = new URL(resp.request?.res?.responseUrl || pageUrl);
          const prefix = resolved.pathname.endsWith(target.pathname) ? resolved.pathname.slice(0, -target.pathname.length) : "";
          const url = resolved.origin + prefix;
          state.url = url;
          page = { html: resp.data, url };
        } catch (error) {
          if (state.url === origin) state.url = "";
          throw error;
        }
      }
    });
    return page;
  };
}
var request = createSiteRequest(getCache, {
  "User-Agent": ua,
  "Accept-Language": "zh-CN,zh;q=0.9"
});
var YIDONG_SHARE_MASK = Buffer.from("677267726566726276647265677468746276766d", "hex");
function decodeYidongShare(value) {
  const match = /^ydyp_((?:[a-f\d]{2})+)$/i.exec(value);
  if (!match) return "";
  const encrypted = Buffer.from(match[1], "hex");
  const decoded = Buffer.alloc(encrypted.length);
  for (let i = 0; i < encrypted.length; i++) {
    const shifted = encrypted[i] - 41 - 11 * i & 255;
    const rotated = (shifted << 3 | shifted >>> 5) & 255;
    decoded[i] = rotated ^ YIDONG_SHARE_MASK[i % YIDONG_SHARE_MASK.length] ^ (i ? encrypted[i - 1] : 109);
  }
  const link = decoded.toString("utf8").trim();
  try {
    const url = new URL(link);
    return /^https?:$/.test(url.protocol) && /^(?:yun|caiyun)\.139\.com$/i.test(url.hostname) ? link : "";
  } catch {
    return "";
  }
}
function getVodId(value, url) {
  if (/^\d+$/.test(String(value || ""))) return String(value);
  try {
    const detailUrl = new URL(value, url);
    if (detailUrl.origin !== new URL(url).origin) return "";
    return detailUrl.pathname.match(/^\/index\.php\/vod\/detail\/id\/(\d+)\.html$/)?.[1] || "";
  } catch {
    return "";
  }
}
function getPic(img, url) {
  const pic = img.attr("data-original") || img.attr("data-src") || img.attr("src");
  if (!pic || /(?:^|\/)load\.gif(?:\?|$)/i.test(pic)) return "";
  try {
    const picUrl = new URL(pic, url);
    return ["http:", "https:"].includes(picUrl.protocol) ? picUrl.href : "";
  } catch {
    return "";
  }
}
async function home(inReq, _outResp) {
  let classes = [
    {
      type_id: "22",
      type_name: "高帧"
    },
    {
      type_id: "1",
      type_name: "电影"
    },
    {
      type_id: "2",
      type_name: "剧集"
    },
    {
      type_id: "3",
      type_name: "动漫"
    },
    {
      type_id: "23",
      type_name: "AI短剧"
    },
    {
      type_id: "21",
      type_name: "综艺"
    },
    {
      type_id: "24",
      type_name: "4K原盘"
    }
  ];
  const yearValues = [
    { n: "全部", v: "" },
    { n: "2026", v: "2026" },
    { n: "2025", v: "2025" },
    { n: "2024", v: "2024" },
    { n: "2023", v: "2023" },
    { n: "2022", v: "2022" },
    { n: "2021", v: "2021" },
    { n: "2020", v: "2020" },
    { n: "2019", v: "2019" },
    { n: "2018", v: "2018" },
    { n: "2017", v: "2017" },
    { n: "2016", v: "2016" },
    { n: "2015", v: "2015" },
    { n: "2014", v: "2014" },
    { n: "2013", v: "2013" },
    { n: "2012", v: "2012" },
    { n: "2011", v: "2011" },
    { n: "2010", v: "2010" }
  ];
  const letterValues = [
    { n: "全部", v: "" },
    { n: "A", v: "A" },
    { n: "B", v: "B" },
    { n: "C", v: "C" },
    { n: "D", v: "D" },
    { n: "E", v: "E" },
    { n: "F", v: "F" },
    { n: "G", v: "G" },
    { n: "H", v: "H" },
    { n: "I", v: "I" },
    { n: "J", v: "J" },
    { n: "K", v: "K" },
    { n: "L", v: "L" },
    { n: "M", v: "M" },
    { n: "N", v: "N" },
    { n: "O", v: "O" },
    { n: "P", v: "P" },
    { n: "Q", v: "Q" },
    { n: "R", v: "R" },
    { n: "S", v: "S" },
    { n: "T", v: "T" },
    { n: "U", v: "U" },
    { n: "V", v: "V" },
    { n: "W", v: "W" },
    { n: "X", v: "X" },
    { n: "Y", v: "Y" },
    { n: "Z", v: "Z" },
    { n: "0-9", v: "0-9" }
  ];
  const byValues = [
    { n: "时间", v: "time" },
    { n: "人气", v: "hits" },
    { n: "评分", v: "score" }
  ];
  const langValues = [
    { n: "全部", v: "" },
    { n: "国语", v: "国语" },
    { n: "英语", v: "英语" },
    { n: "粤语", v: "粤语" },
    { n: "闽南语", v: "闽南语" },
    { n: "韩语", v: "韩语" },
    { n: "日语", v: "日语" },
    { n: "其它", v: "其它" }
  ];
  let filterObj = {};
  filterObj["22"] = [
    { key: "year", name: "", init: "", value: yearValues },
    { key: "letter", name: "", init: "", value: letterValues },
    { key: "by", name: "", init: "time", value: byValues }
  ];
  filterObj["1"] = [
    {
      key: "class",
      name: "",
      init: "",
      value: [
        { n: "全部", v: "" },
        { n: "喜剧", v: "喜剧" },
        { n: "爱情", v: "爱情" },
        { n: "恐怖", v: "恐怖" },
        { n: "动作", v: "动作" },
        { n: "科幻", v: "科幻" },
        { n: "剧情", v: "剧情" },
        { n: "战争", v: "战争" },
        { n: "警匪", v: "警匪" },
        { n: "犯罪", v: "犯罪" },
        { n: "动画", v: "动画" },
        { n: "奇幻", v: "奇幻" },
        { n: "武侠", v: "武侠" },
        { n: "冒险", v: "冒险" },
        { n: "枪战", v: "枪战" },
        { n: "悬疑", v: "悬疑" },
        { n: "惊悚", v: "惊悚" },
        { n: "经典", v: "经典" },
        { n: "青春", v: "青春" },
        { n: "文艺", v: "文艺" },
        { n: "微电影", v: "微电影" },
        { n: "古装", v: "古装" },
        { n: "历史", v: "历史" },
        { n: "运动", v: "运动" },
        { n: "农村", v: "农村" },
        { n: "儿童", v: "儿童" },
        { n: "网络电影", v: "网络电影" }
      ]
    },
    {
      key: "area",
      name: "",
      init: "",
      value: [
        { n: "全部", v: "" },
        { n: "大陆", v: "大陆" },
        { n: "香港", v: "香港" },
        { n: "台湾", v: "台湾" },
        { n: "美国", v: "美国" },
        { n: "法国", v: "法国" },
        { n: "英国", v: "英国" },
        { n: "日本", v: "日本" },
        { n: "韩国", v: "韩国" },
        { n: "德国", v: "德国" },
        { n: "泰国", v: "泰国" },
        { n: "印度", v: "印度" },
        { n: "意大利", v: "意大利" },
        { n: "西班牙", v: "西班牙" },
        { n: "加拿大", v: "加拿大" },
        { n: "其他", v: "其他" }
      ]
    },
    {
      key: "lang",
      name: "",
      init: "",
      value: [
        { n: "全部", v: "" },
        { n: "国语", v: "国语" },
        { n: "英语", v: "英语" },
        { n: "粤语", v: "粤语" },
        { n: "闽南语", v: "闽南语" },
        { n: "韩语", v: "韩语" },
        { n: "日语", v: "日语" },
        { n: "法语", v: "法语" },
        { n: "德语", v: "德语" },
        { n: "其它", v: "其它" }
      ]
    },
    { key: "year", name: "", init: "", value: yearValues },
    { key: "letter", name: "", init: "", value: letterValues },
    { key: "by", name: "", init: "time", value: byValues }
  ];
  filterObj["2"] = [
    {
      key: "class",
      name: "",
      init: "",
      value: [
        { n: "全部", v: "" },
        { n: "古装", v: "古装" },
        { n: "战争", v: "战争" },
        { n: "青春偶像", v: "青春偶像" },
        { n: "喜剧", v: "喜剧" },
        { n: "家庭", v: "家庭" },
        { n: "犯罪", v: "犯罪" },
        { n: "动作", v: "动作" },
        { n: "奇幻", v: "奇幻" },
        { n: "剧情", v: "剧情" },
        { n: "历史", v: "历史" },
        { n: "经典", v: "经典" },
        { n: "乡村", v: "乡村" },
        { n: "情景", v: "情景" },
        { n: "商战", v: "商战" },
        { n: "网剧", v: "网剧" },
        { n: "其他", v: "其他" }
      ]
    },
    {
      key: "area",
      name: "",
      init: "",
      value: [
        { n: "全部", v: "" },
        { n: "内地", v: "内地" },
        { n: "韩国", v: "韩国" },
        { n: "香港", v: "香港" },
        { n: "台湾", v: "台湾" },
        { n: "日本", v: "日本" },
        { n: "美国", v: "美国" },
        { n: "泰国", v: "泰国" },
        { n: "英国", v: "英国" },
        { n: "新加坡", v: "新加坡" },
        { n: "其他", v: "其他" }
      ]
    },
    { key: "lang", name: "", init: "", value: langValues },
    { key: "year", name: "", init: "", value: yearValues },
    { key: "letter", name: "", init: "", value: letterValues },
    { key: "by", name: "", init: "time", value: byValues }
  ];
  filterObj["3"] = [
    {
      key: "area",
      name: "",
      init: "",
      value: [
        { n: "全部", v: "" },
        { n: "内地", v: "内地" },
        { n: "港台", v: "港台" },
        { n: "日韩", v: "日韩" },
        { n: "欧美", v: "欧美" }
      ]
    },
    { key: "lang", name: "", init: "", value: langValues },
    { key: "year", name: "", init: "", value: yearValues },
    { key: "letter", name: "", init: "", value: letterValues },
    { key: "by", name: "", init: "time", value: byValues }
  ];
  filterObj["23"] = [
    {
      key: "year",
      name: "",
      init: "",
      value: [
        { n: "全部", v: "" },
        { n: "2026", v: "2026" },
        { n: "2025", v: "2025" }
      ]
    },
    { key: "letter", name: "", init: "", value: letterValues },
    { key: "by", name: "", init: "time", value: byValues }
  ];
  filterObj["21"] = [
    {
      key: "class",
      name: "",
      init: "",
      value: [
        { n: "全部", v: "" },
        { n: "情感", v: "情感" },
        { n: "科幻", v: "科幻" },
        { n: "热血", v: "热血" },
        { n: "推理", v: "推理" },
        { n: "搞笑", v: "搞笑" },
        { n: "冒险", v: "冒险" },
        { n: "萝莉", v: "萝莉" },
        { n: "校园", v: "校园" },
        { n: "动作", v: "动作" },
        { n: "机战", v: "机战" },
        { n: "运动", v: "运动" },
        { n: "战争", v: "战争" },
        { n: "少年", v: "少年" },
        { n: "少女", v: "少女" },
        { n: "社会", v: "社会" },
        { n: "原创", v: "原创" },
        { n: "亲子", v: "亲子" },
        { n: "益智", v: "益智" },
        { n: "励志", v: "励志" },
        { n: "其他", v: "其他" }
      ]
    },
    {
      key: "area",
      name: "",
      init: "",
      value: [
        { n: "全部", v: "" },
        { n: "国产", v: "国产" },
        { n: "日本", v: "日本" },
        { n: "欧美", v: "欧美" },
        { n: "其他", v: "其他" }
      ]
    },
    { key: "lang", name: "", init: "", value: langValues },
    { key: "year", name: "", init: "", value: yearValues },
    { key: "letter", name: "", init: "", value: letterValues },
    { key: "by", name: "", init: "time", value: byValues }
  ];
  filterObj["24"] = [
    { key: "letter", name: "", init: "", value: letterValues },
    { key: "by", name: "", init: "time", value: byValues }
  ];
  return {
    class: classes,
    filters: filterObj
  };
}
async function category(inReq, _outResp) {
  const tid = String(inReq.body.id || "");
  const pg = inReq.body.page;
  const extend = inReq.body.filters || {};
  let page = Math.max(parseInt(pg, 10) || 1, 1);
  if (!/^\d+$/.test(tid)) return { page, pagecount: 0, list: [] };
  let reqUrl = `/index.php/vod/show`;
  if (extend.area) {
    reqUrl += `/area/${encodeURIComponent(String(extend.area).trim())}`;
  }
  if (extend.by) {
    reqUrl += `/by/${encodeURIComponent(String(extend.by).trim())}`;
  }
  if (extend.class) {
    reqUrl += `/class/${encodeURIComponent(String(extend.class).trim())}`;
  }
  reqUrl += `/id/${tid}/page/${page}`;
  if (extend.lang) {
    reqUrl += `/lang/${encodeURIComponent(String(extend.lang).trim())}`;
  }
  if (extend.letter) {
    reqUrl += `/letter/${encodeURIComponent(String(extend.letter).trim())}`;
  }
  if (extend.year) {
    reqUrl += `/year/${encodeURIComponent(String(extend.year).trim())}`;
  }
  reqUrl += `.html`;
  const { html, url: pageUrl } = await request(inReq.server, reqUrl);
  const $ = load(html);
  const items = $(".module-poster-item");
  const videos = [];
  const seen = new Set();
  for (const item of items) {
    const href = $(item).attr("href") || $(item).find('a[href*="/vod/detail/"]').first().attr("href");
    const id = getVodId(href, pageUrl);
    const img = $(item).find("img").first();
    const name = (img.attr("alt") || $(item).find(".module-poster-item-title").text()).trim();
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    videos.push({
      vod_id: id,
      vod_name: name,
      vod_pic: getPic(img, pageUrl),
      vod_remarks: $(item).find(".module-item-note").first().text().trim()
    });
  }
  let pgCount = page;
  $("#page a[href], .page a[href]").each((_, item) => {
    const nextPage = ($(item).attr("href") || "").match(/\/page\/(\d+)/)?.[1];
    if (nextPage) pgCount = Math.max(pgCount, parseInt(nextPage, 10));
  });
  return {
    page,
    pagecount: pgCount,
    limit: 40,
    total: pgCount === 1 ? videos.length : 40 * pgCount,
    list: videos
  };
}
async function detail(inReq, _outResp) {
  const url = await getUrlCache(inReq.server);
  const ids = !Array.isArray(inReq.body.id) ? [inReq.body.id] : inReq.body.id;
  const videos = [];
  for (const value of ids) {
    const id = getVodId(value, url);
    if (!id) continue;
    const { html, url: pageUrl } = await request(inReq.server, `/index.php/vod/detail/id/${id}.html`);
    const $ = load(html);
    const name = $(".module-info-heading h1").first().text().trim();
    if (!name) continue;
    let vod = {
      vod_id: id,
      vod_name: name,
      vod_pic: getPic($(".module-info-poster img").first(), pageUrl),
      vod_content: $(".module-info-introduction-content").text().replace(/\s+/g, " ").trim()
    };
    const genres = [];
    const mainTypes = new Set();
    $(".module-info-tag-link a").each((_, item) => {
      const href = $(item).attr("href") || "";
      const value2 = $(item).text().trim();
      const mainType = href.match(/\/vod\/show\/(?:[^?#]*\/)?id\/(\d+)(?:\/|\.html(?:[?#]|$))/)?.[1];
      if (mainType) mainTypes.add(mainType);
      if (href.includes("/year/")) {
        vod.vod_year = value2;
      } else if (href.includes("/area/")) {
        vod.vod_area = value2;
      } else if (href.includes("/class/")) {
        genres.push(value2);
      }
    });
    vod.type_name = genres.filter(Boolean).join(", ");
    const video_items = $(".module-info-item");
    for (const item of video_items) {
      const key = $(item).find(".module-info-item-title").text().trim();
      const content = $(item).find(".module-info-item-content");
      const names = content.find("a").map((_, a) => $(a).text().trim()).get().filter(Boolean);
      const value2 = names.length ? names.join(", ") : content.text().trim();
      if (key.includes("导演")) {
        vod.vod_director = value2;
      } else if (key.includes("主演")) {
        vod.vod_actor = value2;
      } else if (key.includes("备注") || key.includes("片长")) {
        vod.vod_remarks = value2;
      }
    }
    const panInfos = getPanInfos();
    const shareUrls = deduplicateShareUrls($(".down-wrap a[href], .down-wrap .down-card-url-enc, .down-wrap [data-clipboard-text]").map((_, item) => {
      const element = $(item);
      const href = (element.attr("href") || "").trim();
      if (/^https?:\/\//i.test(href)) return href;
      const value2 = (element.attr("data-clipboard-text") || href || element.text()).trim();
      return decodeYidongShare(value2);
    }).get().filter((link) => /^https?:\/\//i.test(link)));
    vod.vod_links = [];
    for (const link of shareUrls) {
      const pan = panInfos.find((item) => item.validator(link));
      if (pan) vod.vod_links.push({ name: pan.name, url: link });
    }
    if (vod.vod_links.length && globalThis.Pans?.length) {
      try {
        const vodFromUrl = await panDetail(vod.vod_links.map((item) => item.url), inReq, {
          mediaType: mainTypes.size === 1 && mainTypes.has("1") ? "movie" : "unknown",
          title: vod.vod_name
        });
        if (vodFromUrl?.froms && vodFromUrl?.urls) {
          vod.vod_play_from = vodFromUrl.froms;
          vod.vod_play_url = vodFromUrl.urls;
        }
      } catch {
        inReq.log?.warn("花卷网盘解析失败");
      }
    }
    videos.push(vod);
  }
  return {
    list: videos
  };
}
async function search(inReq, _outResp) {
  const pg = inReq.body.page;
  const wd = String(inReq.body.wd || "").replace(/\s+/g, " ").trim();
  let page = Math.max(parseInt(pg, 10) || 1, 1);
  if (!wd) return { page, pagecount: 0, list: [] };
  const { html, url: pageUrl } = await request(inReq.server, `/index.php/vod/search/page/${page}/wd/${encodeURIComponent(wd)}.html`);
  const $ = load(html);
  const videos = [];
  const seen = new Set();
  for (const item of $(".module-card-item")) {
    const href = $(item).find('a[href*="/vod/detail/"]').first().attr("href");
    const id = getVodId(href, pageUrl);
    const img = $(item).find("img").first();
    const name = (img.attr("alt") || $(item).find(".module-card-item-title").text()).trim();
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    videos.push({
      vod_id: id,
      vod_name: name,
      vod_pic: getPic(img, pageUrl),
      vod_remarks: $(item).find(".module-item-note").first().text().trim()
    });
  }
  let pgCount = page;
  $("#page a[href], .page a[href]").each((_, item) => {
    const nextPage = ($(item).attr("href") || "").match(/\/page\/(\d+)/)?.[1];
    if (nextPage) pgCount = Math.max(pgCount, parseInt(nextPage, 10));
  });
  return {
    page,
    pagecount: pgCount,
    limit: 16,
    total: pgCount === 1 ? videos.length : 16 * pgCount,
    list: videos
  };
}
var huajuan_default = {
  meta: {
    key: "huajuan",
    name: "花卷",
    type: 3
  },
  api: async (fastify) => {
    fastify.post("/init", init);
    fastify.post("/home", home);
    fastify.post("/category", category);
    fastify.post("/detail", detail);
    fastify.post("/play", play);
    fastify.post("/search", search);
    fastify.get("/proxy/:site/:what/:flag/:shareId/:fileId/:end", proxy);
  },
  check: getUrlCache
};
module.exports = huajuan_default;
  return module.exports;
})();

module.exports = __wrapSite(__site);
runner.run(module.exports);
