/**
 * 爱动漫（key: girigiri）
 * OmniBox JavaScript 源：新建 JavaScript 类型源后整文件贴入。
 * 由 tools/gen-omnibox-from-vendor.js 从 vendor/spiders/爱动漫.js 生成，改站请改 vendor 原文件后重新生成。
 * 可选环境变量：GIRIGIRI_URLS=地址1,地址2（覆盖站点默认地址）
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
var DEFAULT_URL = "https://ani.girigirilove.com";
function normalizeUrl(value) {
  let text = String(value || "").trim();
  if (!text) return DEFAULT_URL;
  if (!/^https?:\/\//i.test(text)) text = `https://${text}`;
  try {
    const url = new URL(text);
    return ["http:", "https:"].includes(url.protocol) && url.hostname ? url.origin : DEFAULT_URL;
  } catch {
    return DEFAULT_URL;
  }
}
var getUrlCache = async (server) => {
  const obj = await server.db.getObjectDefault("/girigiri", {});
  return normalizeUrl(obj?.url || DEFAULT_URL);
};
var SITE = {
  name: "girigiri爱动漫",
  ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
  timeout: 15e3
};
var UA = SITE.ua;
var PAGE_LIMIT = 48;
function stripTags(html) {
  return String(html || "").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
}
function absolutize(url, host) {
  const value = String(url || "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  try {
    return new URL(value, `${host}/`).href;
  } catch (_) {
    return "";
  }
}
function relocateSiteUrl(url, host) {
  const value = String(url || "").trim();
  if (!value) return "";
  try {
    const target = /^https?:\/\//i.test(value) ? new URL(value) : new URL(value, `${host}/`);
    return new URL(`${target.pathname}${target.search}${target.hash}`, `${host}/`).href;
  } catch (_) {
    return absolutize(value, host);
  }
}
function encodeMeta(obj) {
  try {
    return Buffer.from(JSON.stringify(obj || {}), "utf8").toString("base64");
  } catch (_) {
    return "";
  }
}
function decodeMeta(str) {
  try {
    return JSON.parse(Buffer.from(str || "", "base64").toString("utf8"));
  } catch (_) {
    return {};
  }
}
function dedupeByVodId(list) {
  const seen = new Set();
  const result = [];
  for (const item of list || []) {
    const key = item?.vod_id;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}
function decodePlayerUrl(encoded) {
  try {
    const first = Buffer.from(encoded || "", "base64").toString("utf8");
    return decodeURIComponent(first);
  } catch (_) {
    return encoded || "";
  }
}
async function requestText(host, url, options = {}) {
  const targetUrl = /^https?:\/\//i.test(url) ? url : absolutize(url, host);
  const resp = await req_default({
    url: targetUrl,
    method: options.method || "get",
    data: options.data,
    timeout: options.timeout || SITE.timeout,
    responseType: "text",
    transformResponse: [(data) => data],
    validateStatus: () => true,
    headers: {
      "User-Agent": UA,
      Referer: options.referer || host + "/",
      "Accept-Language": "zh-CN,zh;q=0.9",
      ...options.headers || {}
    }
  });
  if (resp.status < 200 || resp.status >= 300) throw new Error(`HTTP ${resp.status}`);
  return String(resp.data || "");
}
async function requestJson(host, url, options = {}) {
  const targetUrl = /^https?:\/\//i.test(url) ? url : absolutize(url, host);
  const resp = await req_default.get(targetUrl, {
    timeout: options.timeout || SITE.timeout,
    validateStatus: () => true,
    headers: {
      "User-Agent": UA,
      Referer: options.referer || host + "/",
      "Accept-Language": "zh-CN,zh;q=0.9",
      ...options.headers || {}
    }
  });
  if (resp.status < 200 || resp.status >= 300) throw new Error(`HTTP ${resp.status}`);
  return resp.data;
}
function extractCards(html, host) {
  const results = [];
  const blocks = html.match(/<div class="public-list-box public-pic-b">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/g) || [];
  for (const block of blocks) {
    const href = (block.match(/class="public-list-exp"[^>]*href="([^"]+)"/) || [])[1] || "";
    const title = (block.match(/class="public-list-exp"[^>]*title="([^"]+)"/) || [])[1] || (block.match(/class="time-title[^"]*"[^>]*title="([^"]+)"/) || [])[1] || "";
    const pic = (block.match(/data-src="([^"]+)"/) || [])[1] || (block.match(/src="([^"]+)"/) || [])[1] || "";
    const remarks = (block.match(/<span class="public-list-prb[^>]*>([\s\S]*?)<\/span>/) || [])[1] || "";
    if (!href || !title) continue;
    results.push({
      vod_id: href,
      vod_name: stripTags(title),
      vod_pic: absolutize(pic, host),
      vod_remarks: stripTags(remarks)
    });
  }
  return results;
}
function parseHomeSlides(html, host) {
  const list = [];
  const reg = /<div class="slide-time-bj swiper-slide"><a href="([^"]+)">[\s\S]*?data-background="([^"]+)"[\s\S]*?<span>([^<]+)<\/span>[\s\S]*?<h3 class="slide-info-title hide">([^<]+)<\/h3>[\s\S]*?<div class="slide-info hide2">([\s\S]*?)<\/div>/g;
  let m;
  while ((m = reg.exec(html)) !== null) {
    list.push({
      vod_id: m[1],
      vod_name: stripTags(m[4]),
      vod_pic: absolutize(m[2], host),
      vod_remarks: stripTags(m[3]),
      vod_content: stripTags(m[5])
    });
  }
  return list;
}
function parseHomeSection(html, title, host) {
  const escapedTitle = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = html.match(new RegExp(`<h4 class="title-h cor4">${escapedTitle}</h4>[\\s\\S]*?<div class="flex wrap border-box public-r(?: hide-b-2)? diy-center1 mask2">([\\s\\S]*?)</div></div></div>`));
  if (!match) return [];
  return extractCards(match[1], host);
}
var CLASSES = [
  { type_id: "2", type_name: "日番" },
  { type_id: "3", type_name: "美番" },
  { type_id: "21", type_name: "劇場版" },
  { type_id: "20", type_name: "真人番劇" },
  { type_id: "24", type_name: "BD副音軌" },
  { type_id: "26", type_name: "演唱會&周邊活動&其他" }
];
var ALL = { n: "全部", v: "" };
var SORT_FILTER = { key: "by", name: "", init: "time", value: [{ n: "按最新", v: "time" }, { n: "按最热", v: "hits" }, { n: "按评分", v: "score" }] };
var MONTH_FILTER = { key: "month", name: "", init: "", value: [ALL, { n: "一月", v: "一月" }, { n: "四月", v: "四月" }, { n: "七月", v: "七月" }, { n: "十月", v: "十月" }] };
var YEAR_FILTER = { key: "year", name: "", init: "", value: (() => {
  const arr = [ALL];
  for (let y = 2026; y >= 2001; y--) arr.push({ n: String(y), v: String(y) });
  arr.push({ n: "2000至90年代", v: "2000至90年代" });
  return arr;
})() };
var FILTERS = {
  "2": [
    { key: "class", name: "", init: "", value: [ALL, ...["喜剧", "爱情", "恐怖", "动作", "科幻", "剧情", "战争", "奇幻", "冒险", "悬疑", "校园", "后宫", "热血", "运动", "职场", "百合", "乙女", "机甲", "日常", "魔法少女", "异世界", "爱抖露", "音乐", "萌"].map((n) => ({ n, v: n }))] },
    MONTH_FILTER,
    YEAR_FILTER,
    { key: "lang", name: "", init: "", value: [ALL, { n: "日语", v: "日语" }, { n: "国语", v: "国语" }] },
    { key: "version", name: "", init: "", value: [ALL, { n: "TV番", v: "TV番" }, { n: "泡面番", v: "泡面番" }, { n: "OVA", v: "OVA" }] },
    { key: "state", name: "", init: "", value: [ALL, { n: "小说改", v: "小说改" }, { n: "漫画改", v: "漫画改" }, { n: "游戏改", v: "游戏改" }, { n: "原创", v: "原创" }] },
    SORT_FILTER
  ],
  "3": [
    { key: "class", name: "", init: "", value: [ALL, ...["搞笑", "爱情", "恐怖", "动作", "科幻", "剧情", "战争", "奇幻", "冒险", "悬疑", "校园", "后宫", "热血", "运动"].map((n) => ({ n, v: n }))] },
    MONTH_FILTER,
    YEAR_FILTER,
    { key: "lang", name: "", init: "", value: [ALL, { n: "国语", v: "国语" }, { n: "英语", v: "英语" }] },
    SORT_FILTER
  ],
  "21": [
    { key: "class", name: "", init: "", value: [ALL, ...["喜剧", "爱情", "恐怖", "动作", "科幻", "剧情", "战争", "奇幻", "冒险", "悬疑", "校园", "后宫", "热血", "运动", "百合", "耽美", "机甲", "日常", "魔法少女", "异世界", "爱抖露", "音乐"].map((n) => ({ n, v: n }))] },
    MONTH_FILTER,
    YEAR_FILTER,
    { key: "lang", name: "", init: "", value: [ALL, { n: "日语", v: "日语" }, { n: "中文", v: "中文" }, { n: "英语", v: "英语" }] },
    SORT_FILTER
  ],
  "20": [
    { key: "class", name: "", init: "", value: [ALL, ...["喜剧", "爱情", "恐怖", "动作", "科幻", "剧情", "战争", "奇幻", "冒险", "悬疑", "校园", "后宫", "热血", "运动", "职场", "百合", "乙女", "机甲", "日常", "魔法少女", "异世界", "爱抖露", "音乐", "萌", "纪录片"].map((n) => ({ n, v: n }))] },
    MONTH_FILTER,
    YEAR_FILTER,
    { key: "lang", name: "", init: "", value: [ALL, { n: "日语", v: "日语" }, { n: "英语", v: "英语" }, { n: "泰语", v: "泰语" }] },
    SORT_FILTER
  ],
  "24": [
    { key: "class", name: "", init: "", value: [ALL, ...["喜剧", "爱情", "恐怖", "动作", "科幻", "剧情", "战争", "奇幻", "冒险", "悬疑", "校园", "后宫", "热血", "运动", "百合", "乙女", "机甲", "日常", "魔法少女", "异世界", "爱抖露", "音乐"].map((n) => ({ n, v: n }))] },
    MONTH_FILTER,
    YEAR_FILTER,
    SORT_FILTER
  ],
  "26": [
    { key: "class", name: "", init: "", value: [ALL, { n: "演唱会", v: "演唱会" }, { n: "周边活动", v: "周边活动" }, { n: "其他", v: "其他" }] },
    MONTH_FILTER,
    YEAR_FILTER,
    SORT_FILTER
  ]
};
function buildCategoryUrl(host, tid, page, extend = {}) {
  const id = tid || "2";
  const e = (v) => encodeURIComponent(v || "");
  const by = extend.by || "";
  const cls = extend.class || "";
  const month = extend.month || "";
  const year = extend.year || "";
  const version = extend.version || "";
  const state = extend.state || "";
  const lang = extend.lang || "";
  const pg = page > 1 ? String(page) : "";
  let path = `/show/${id}-${e(month)}-${e(by)}-${e(cls)}-${e(lang)}----${pg}-${e(state)}--${e(year)}/`;
  if (version) path += `version/${e(version)}/`;
  return host + path;
}
function buildPlayHeaders(host, referer, extra = {}) {
  return {
    "User-Agent": UA,
    Referer: referer || host + "/",
    Origin: host,
    ...extra
  };
}
async function init(_inReq, _outResp) {
  return {};
}
async function home(inReq, _outResp) {
  const host = await getUrlCache(inReq.server);
  try {
    const homeHtml = await requestText(host, host + "/");
    const list = dedupeByVodId([
      ...parseHomeSlides(homeHtml, host),
      ...parseHomeSection(homeHtml, "最近大家在看", host),
      ...parseHomeSection(homeHtml, "或许你感兴趣？", host),
      ...parseHomeSection(homeHtml, "日番", host),
      ...parseHomeSection(homeHtml, "剧场版", host)
    ]).slice(0, 40);
    return { class: CLASSES, filters: FILTERS, list };
  } catch (error) {
    console.error("girigiri home failed:", error.message);
    return { class: CLASSES, filters: FILTERS, list: [] };
  }
}
async function category(inReq, _outResp) {
  const host = await getUrlCache(inReq.server);
  const tid = String(inReq.body?.id || inReq.body?.tid || "2");
  const page = Math.max(1, Number(inReq.body?.page || 1));
  const extend = { ...inReq.body?.filters || {} };
  const url = buildCategoryUrl(host, tid, page, extend);
  try {
    const html = await requestText(host, url);
    const list = extractCards(html, host);
    if (!list.length) {
      return { list: [], page, pagecount: page, limit: PAGE_LIMIT, total: 0 };
    }
    const nextPatterns = [
      `--------${page + 1}---/`,
      `-${page + 1}---/`
    ];
    const hasNext = nextPatterns.some((p) => html.includes(p));
    return {
      list,
      page,
      pagecount: hasNext ? page + 1 : page,
      limit: PAGE_LIMIT,
      total: page * PAGE_LIMIT + (hasNext ? PAGE_LIMIT : list.length)
    };
  } catch (error) {
    console.error("girigiri category failed:", error.message);
    return { list: [], page, pagecount: page, limit: PAGE_LIMIT, total: 0 };
  }
}
async function search(inReq, _outResp) {
  const host = await getUrlCache(inReq.server);
  const wd = String(inReq.body?.wd || "").trim();
  if (!wd) return { list: [] };
  try {
    const url = `${host}/index.php/ajax/suggest?mid=1&wd=${encodeURIComponent(wd)}`;
    const data = await requestJson(host, url, {
      headers: {
        "X-Requested-With": "XMLHttpRequest",
        Referer: `${host}/search/-------------/`
      }
    });
    return {
      list: (data?.list || []).map((item) => ({
        vod_id: `/GV${item.id}/`,
        vod_name: item.name || "",
        vod_pic: absolutize(item.pic || "", host),
        vod_remarks: ""
      }))
    };
  } catch (error) {
    console.error("girigiri search failed:", error.message);
    return { list: [] };
  }
}
async function detail(inReq, _outResp) {
  const host = await getUrlCache(inReq.server);
  const bodyId = inReq.body?.id;
  const ids = (Array.isArray(bodyId) ? bodyId : String(bodyId || "").split(",")).map((item) => String(item || "").trim()).filter(Boolean);
  const list = [];
  for (const rawId of ids) {
    const url = relocateSiteUrl(rawId, host);
    if (!url) continue;
    try {
      const html = await requestText(host, url);
      const title = stripTags((html.match(/<title>(.*?)<\//i) || [])[1] || "").replace(/_.*$/, "");
      const pic = absolutize((html.match(/<img[^>]+data-src="([^"]+\.webp)"/) || [])[1] || "", host);
      const content = stripTags((html.match(/<div id="height_limit" class="text cor3">([\s\S]*?)<\/div>/) || [])[1] || "");
      const remarks = stripTags((html.match(/<p>([^<]*?(?:更新|點|支持杜比)[^<]*?)<\/p>/) || [])[1] || "");
      const year = (html.match(/20\d{2}/) || [])[0] || "";
      const playTabs = [];
      const tabReg = /<a class="swiper-slide"[^>]*>[\s\S]*?&nbsp;([^<]+)<span class="badge">(\d+)<\/span><\/a>/g;
      let tabMatch;
      while ((tabMatch = tabReg.exec(html)) !== null) {
        playTabs.push({ name: stripTags(tabMatch[1]), count: Number(tabMatch[2] || 0) });
      }
      const anthologyMatch = html.match(/<div class="anthology wow[\s\S]*?<script>\$\("\.anthology-tab a"\)\.eq\(0\)/);
      const anthologyHtml = anthologyMatch ? anthologyMatch[0] : "";
      const playLists = [];
      const boxReg = /<div class="anthology-list-box[^>]*>([\s\S]*?)<\/div><\/div>/g;
      let boxMatch;
      while ((boxMatch = boxReg.exec(anthologyHtml)) !== null) {
        const episodes = [];
        const epReg = /href="([^"]*\/play[^\"]+)"[^>]*>([^<]+)<\/a>/g;
        let epMatch;
        while ((epMatch = epReg.exec(boxMatch[1])) !== null) {
          const epName = stripTags(epMatch[2]);
          const epPlayUrl = epMatch[1];
          if (!epPlayUrl.includes("/play")) continue;
          episodes.push({
            name: epName,
            playId: encodeMeta({ playUrl: epPlayUrl, epName, vodName: title, referer: url })
          });
        }
        if (episodes.length) playLists.push(episodes);
      }
      if (!playLists.length) {
        const episodes = [];
        const epReg = /href="([^"]*\/play[^\"]+)"[^>]*>([^<]+)<\/a>/g;
        let epMatch;
        while ((epMatch = epReg.exec(anthologyHtml || html)) !== null) {
          const epPlayUrl = epMatch[1];
          if (!epPlayUrl.includes("/play")) continue;
          const epName = stripTags(epMatch[2]);
          episodes.push({
            name: epName,
            playId: encodeMeta({ playUrl: epPlayUrl, epName, vodName: title, referer: url })
          });
        }
        if (episodes.length) playLists.push(episodes);
      }
      const playFrom = [];
      const playUrl = [];
      for (let i = 0; i < playLists.length; i += 1) {
        const lineName = playTabs[i]?.name || `线路${i + 1}`;
        const epUrls = playLists[i].map((ep) => `${ep.name}$${ep.playId}`);
        playFrom.push(lineName);
        playUrl.push(epUrls.join("#"));
      }
      list.push({
        vod_id: rawId,
        vod_name: title,
        vod_pic: pic,
        vod_remarks: remarks,
        vod_content: content,
        vod_director: "",
        vod_actor: "",
        vod_year: year,
        vod_play_from: playFrom.join("$$$"),
        vod_play_url: playUrl.join("$$$")
      });
    } catch (error) {
      console.error("girigiri detail failed:", rawId, error.message);
    }
  }
  return { list };
}
async function play(inReq, _outResp) {
  const host = await getUrlCache(inReq.server);
  const rawPlayId = String(inReq.body?.id || "").trim();
  const meta = decodeMeta(rawPlayId);
  const playPath = meta.playUrl || rawPlayId || "";
  const referer = relocateSiteUrl(meta.referer || "/", host);
  const url = relocateSiteUrl(playPath, host);
  try {
    const html = await requestText(host, url, {
      referer: referer || host + "/",
      headers: {
        Origin: host,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
      }
    });
    const playerMatch = html.match(/var\s+player_aaaa\s*=\s*(\{[\s\S]*?\})<\/script>/);
    if (!playerMatch) throw new Error("player_aaaa not found");
    const player = JSON.parse(playerMatch[1]);
    let playUrl = player.url || "";
    if (player.encrypt === 2) playUrl = decodePlayerUrl(playUrl);
    else if (player.encrypt === 1) playUrl = decodeURIComponent(playUrl);
    let finalUrl = playUrl;
    if (!/^https?:\/\//i.test(finalUrl)) finalUrl = absolutize(finalUrl, host);
    const videoOrigin = new URL(finalUrl).origin;
    const headerReferer = videoOrigin === host ? referer || host + "/" : videoOrigin + "/";
    return {
      parse: 0,
      url: finalUrl,
      header: buildPlayHeaders(host, headerReferer)
    };
  } catch (error) {
    console.error("girigiri play failed:", error.message);
    return {
      parse: 0,
      url,
      header: buildPlayHeaders(host, host + "/")
    };
  }
}
var girigiri_default = {
  meta: {
    key: "girigiri",
    name: "爱动漫",
    type: 3
  },
  api: async (fastify) => {
    fastify.post("/init", init);
    fastify.post("/home", home);
    fastify.post("/category", category);
    fastify.post("/detail", detail);
    fastify.post("/play", play);
    fastify.post("/search", search);
  },
  check: getUrlCache
};
module.exports = girigiri_default;
  return module.exports;
})();

module.exports = __wrapSite(__site);
runner.run(module.exports);
