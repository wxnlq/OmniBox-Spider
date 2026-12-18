/**
 * 金牌（key: jinpai）
 * OmniBox JavaScript 源：新建 JavaScript 类型源后整文件贴入。
 * 由 tools/gen-omnibox-from-vendor.js 从 vendor/spiders/金牌.js 生成，改站请改 vendor 原文件后重新生成。
 * 可选环境变量：JINPAI_URLS=地址1,地址2（覆盖站点默认地址）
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
const CryptoJS = (() => { const m = __requireShim("crypto-js"); return m && m.default ? m.default : m; })();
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
var DEFAULT_URL = "https://m.vv3nwjk.com";
function normalizeUrl(value) {
  let text2 = String(value || "").trim();
  if (!text2) return DEFAULT_URL;
  if (!/^[a-z][a-z\d+.-]*:\/\//i.test(text2)) text2 = `https://${text2}`;
  try {
    const url = new URL(text2);
    return ["http:", "https:"].includes(url.protocol) && url.hostname ? url.origin : DEFAULT_URL;
  } catch {
    return DEFAULT_URL;
  }
}
var getUrlCache = async (server) => {
  const obj = await server.db.getObjectDefault("/jinpai", {});
  return normalizeUrl(obj?.url || DEFAULT_URL);
};
var MOBILE_UA = "Mozilla/5.0 (Linux; Android 11; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/90.0.4430.91 Mobile Safari/537.36";
var APP_KEY = "cb808529bae6b6be45ecfab29a4889bc";
var CLASS_NAME_MAP = {
  typeList: ["type", ""],
  plotList: ["class", ""],
  districtList: ["area", ""],
  languageList: ["lang", ""],
  yearList: ["year", ""],
  serialList: ["by", ""]
};
var SORT_VALUES = [
  { n: "时间", v: "2" },
  { n: "人气", v: "3" },
  { n: "评分", v: "4" }
];
function text(value) {
  return String(value == null ? "" : value).trim();
}
function stripHtml(value) {
  return text(value).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}
function objToForm(obj = {}) {
  return Object.entries(obj).filter(([, v]) => v !== void 0 && v !== null && v !== "").map(([k, v]) => `${k}=${v}`).join("&");
}
function getSignedHeaders(baseUrl, obj = {}) {
  const t = String(Date.now());
  const signObj = { ...obj, key: APP_KEY, t };
  const sign = CryptoJS.SHA1(CryptoJS.MD5(objToForm(signObj)).toString()).toString();
  return {
    "User-Agent": MOBILE_UA,
    Referer: `${baseUrl}/`,
    t,
    sign
  };
}
async function fetchJson(inReq, path, params = {}) {
  const baseUrl = await getUrlCache(inReq.server);
  const qs = objToForm(params);
  const url = `${baseUrl}${path}${qs ? `?${qs}` : ""}`;
  const resp = await req_default.get(url, {
    headers: getSignedHeaders(baseUrl, params),
    timeout: 2e4,
    validateStatus: () => true
  });
  if (resp.status < 200 || resp.status >= 400) {
    throw new Error(`HTTP ${resp.status} @ ${url}`);
  }
  const data = typeof resp.data === "string" ? JSON.parse(resp.data || "{}") : resp.data || {};
  if (Number(data.code) && Number(data.code) !== 200) {
    throw new Error(data.msg || `API code=${data.code}`);
  }
  return data;
}
function mapVod(v = {}) {
  const pubdate = text(v.vodPubdate || "");
  const year = pubdate ? pubdate.split("-")[0] : "";
  return {
    vod_id: text(v.vodId),
    vod_name: text(v.vodName),
    vod_pic: text(v.vodPic),
    vod_remarks: [text(v.vodRemarks), text(v.vodDoubanScore)].filter(Boolean).join("_"),
    vod_year: year,
    type_id: text(v.typeId),
    type_name: text(v.typeName)
  };
}
function buildPlayId({ vodId = "", nid = "", episodeName = "", sourceName = "", title = "" } = {}) {
  return encodeURIComponent(JSON.stringify({
    vodId: text(vodId),
    nid: text(nid),
    episodeName: text(episodeName),
    sourceName: text(sourceName),
    title: text(title)
  }));
}
function parsePlayId(value = "") {
  const raw = text(value);
  if (!raw) return null;
  const candidates = [raw];
  try {
    const decoded = decodeURIComponent(raw);
    if (decoded && decoded !== raw) candidates.unshift(decoded);
  } catch (_) {
  }
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object") {
        return {
          vodId: text(parsed.vodId),
          nid: text(parsed.nid),
          episodeName: text(parsed.episodeName),
          sourceName: text(parsed.sourceName),
          title: text(parsed.title)
        };
      }
    } catch (_) {
    }
  }
  const legacy = raw.match(/^(.*?)@(.*)$/);
  if (legacy) {
    return {
      vodId: text(legacy[1]),
      nid: text(legacy[2]),
      episodeName: "",
      sourceName: "金牌线路",
      title: ""
    };
  }
  return null;
}
function pickEpisodeNumber(...values) {
  for (const value of values) {
    if (Number.isFinite(value) && value > 0) return value;
    const raw = text(value);
    if (!raw) continue;
    const direct = Number(raw);
    if (Number.isFinite(direct) && direct > 0) return direct;
    const match = raw.match(/^(?:第\s*)?(\d+)\s*(?:集|话|期)?(?:[\s.、:_-].*)?$/);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return null;
}
function formatEpisodeName(name = "", episodeNumber = null) {
  const rawName = text(name);
  const prefixed = rawName.match(/^(?:第\s*(\d+)\s*(?:集|话|期)\s*|(\d+)\s*[.、:_-]\s*)(.*)$/);
  const prefixedNumber = prefixed ? Number(prefixed[1] || prefixed[2]) : null;
  const finalNumber = Number.isFinite(episodeNumber) && episodeNumber > 0 ? episodeNumber : prefixedNumber;
  const episodeName = prefixed ? text(prefixed[3]) : rawName;
  if (!finalNumber) return episodeName || "正片";
  if (!episodeName) return `第${finalNumber}集`;
  return `第${finalNumber}集 ${episodeName}`;
}
function buildPageResult(page, pageSize, list) {
  return {
    page,
    pagecount: page + (list.length >= pageSize ? 1 : 0),
    limit: pageSize,
    total: (page - 1) * pageSize + list.length + (list.length >= pageSize ? 1 : 0),
    list
  };
}
function isTextQualityName(value = "") {
  const label = text(value);
  if (!label) return false;
  if (/^\d{3,4}\s*p?$/i.test(label)) return false;
  return /[a-z\u4e00-\u9fa5]/i.test(label);
}
function qualityNameFromResolution(value = "") {
  const match = text(value).match(/(\d{3,4})\s*p?/i);
  if (!match) return "";
  const resolution = Number.parseInt(match[1], 10);
  if (!Number.isFinite(resolution)) return "";
  if (resolution >= 4320) return "8K";
  if (resolution >= 2160) return "4K";
  if (resolution >= 1080) return "超清";
  if (resolution >= 720) return "高清";
  if (resolution >= 480) return "标清";
  if (resolution >= 360) return "流畅";
  return "";
}
function pickPlaybackQualityName(item = {}) {
  const candidates = [item.name, item.title, item.resolution].map(text).filter(Boolean);
  const textName = candidates.find(isTextQualityName);
  if (textName) return textName;
  const numericName = candidates.find((value) => /^\d{3,4}\s*p?$/i.test(value));
  return qualityNameFromResolution(numericName) || numericName || "播放";
}
function buildPlaybackUrlEntry(item = {}) {
  const url = text(item.url || item.playUrl || item.m3u8);
  if (!url) return null;
  const qualityLabel = [item.name, item.resolution, item.title].map(text).filter(Boolean).join(" ");
  const name = pickPlaybackQualityName(item);
  return {
    name,
    qualityLabel,
    url,
    headers: { "User-Agent": MOBILE_UA },
    priority: getQualityScore({ ...item, name, qualityLabel }) || 1
  };
}
function getQualityScore(item = {}) {
  const label = text(`${item.qualityLabel || ""} ${item.name || ""}`).toLowerCase();
  if (!label) return 0;
  if (/(?:原画|原盤|原盘)/i.test(label)) return 1e4;
  if (/(?:8k|4320)/i.test(label)) return 4320;
  if (/(?:4k|2160)/i.test(label)) return 2160;
  const numberMatch = label.match(/(\d{3,4})\s*p?/i);
  if (numberMatch) {
    const score = Number.parseInt(numberMatch[1], 10);
    if (Number.isFinite(score)) return score;
  }
  if (/(?:蓝光|藍光|超清)/i.test(label)) return 1080;
  if (/(?:高清)/i.test(label)) return 720;
  if (/(?:标清|標清)/i.test(label)) return 480;
  if (/(?:流畅|流暢)/i.test(label)) return 360;
  return 0;
}
function sortPlaybackUrlsByQuality(urls = []) {
  return urls.map((item, index) => ({ item, index, score: getQualityScore(item) })).sort((a, b) => b.score - a.score || a.index - b.index).map(({ item }) => item);
}
async function buildFilters(inReq) {
  const classes = [];
  const filters = {};
  const typeRes = await fetchJson(inReq, "/api/mw-movie/anonymous/get/filer/type");
  const typeList = Array.isArray(typeRes.data) ? typeRes.data : [];
  for (const item of typeList) {
    const typeId = text(item.typeId);
    const typeName = text(item.typeName);
    if (!typeId || !typeName) continue;
    classes.push({ type_id: typeId, type_name: typeName });
  }
  const filterRes = await fetchJson(inReq, "/api/mw-movie/anonymous/v1/get/filer/list");
  const filterData = filterRes.data || {};
  for (const cls of classes) {
    const tid = cls.type_id;
    filters[tid] = [];
    for (const [rawKey, [key, name]] of Object.entries(CLASS_NAME_MAP)) {
      const values = rawKey === "serialList" ? [...SORT_VALUES] : [{ n: "全部", v: "" }];
      if (rawKey !== "serialList") {
        const items = filterData?.[tid]?.[rawKey] || [];
        for (const it of items) {
          const itemName = text(it.itemText);
          if (!itemName) continue;
          values.push({
            n: itemName,
            v: rawKey === "typeList" ? text(it.itemValue) : itemName
          });
        }
      }
      if (values.length > 1) {
        filters[tid].push({ key, name, init: rawKey === "serialList" ? "2" : "", value: values });
      }
    }
  }
  return { classes, filters };
}
async function init(_inReq, _outResp) {
  return {};
}
async function home(inReq, _outResp) {
  try {
    const { classes, filters } = await buildFilters(inReq);
    return { class: classes, filters };
  } catch (error) {
    console.error("jinpai home failed:", error.message);
    return { class: [], filters: {} };
  }
}
async function category(inReq, _outResp) {
  const tid = text(inReq.body?.id || "1");
  const page = Math.max(1, Number.parseInt(inReq.body?.page || 1, 10));
  const f = inReq.body?.filters || {};
  const pageSize = 30;
  try {
    const params = {
      area: f.area || "",
      lang: f.lang || "",
      pageNum: String(page),
      pageSize: String(pageSize),
      sort: f.by || "2",
      sortBy: "1",
      type: f.type || "",
      type1: tid,
      v_class: f.class || "",
      year: f.year || ""
    };
    const res = await fetchJson(inReq, "/api/mw-movie/anonymous/video/list", params);
    const list = (res?.data?.list || []).map(mapVod).filter((v) => v.vod_id && v.vod_name);
    return buildPageResult(page, pageSize, list);
  } catch (error) {
    console.error("jinpai category failed:", error.message);
    return { page, pagecount: page, limit: pageSize, total: 0, list: [] };
  }
}
async function detail(inReq, _outResp) {
  const ids = !Array.isArray(inReq.body?.id) ? [inReq.body?.id] : inReq.body.id;
  const videos = [];
  for (const rawId of ids) {
    const id = text(rawId);
    if (!id) continue;
    try {
      const res = await fetchJson(inReq, "/api/mw-movie/anonymous/video/detail", { id });
      const vodData = res.data || {};
      if (!Object.keys(vodData).length) continue;
      const vodId = text(vodData.vodId || id);
      const sourceName = text(vodData.sourceName || "金牌线路");
      const rawEpisodes = Array.isArray(vodData.episodeList) ? vodData.episodeList : [];
      const episodes = rawEpisodes.map((item, index) => {
        const nid = text(item.nid || item.episodeId || item.id);
        if (!nid) return "";
        const episodeNumber = pickEpisodeNumber(item.episodeNumber, item.name, index + 1);
        const episodeName = formatEpisodeName(item.name || `第${episodeNumber || index + 1}集`, episodeNumber);
        const playId = buildPlayId({
          vodId,
          nid,
          episodeName,
          sourceName,
          title: vodData.vodName
        });
        return `${episodeName}$${playId}`;
      }).filter(Boolean);
      videos.push({
        vod_id: vodId,
        vod_name: text(vodData.vodName),
        vod_pic: text(vodData.vodPic),
        type_name: text(vodData.vodClass || vodData.typeName),
        vod_remarks: text(vodData.vodRemarks),
        vod_year: text(vodData.vodYear || text(vodData.vodPubdate).slice(0, 4)),
        vod_area: text(vodData.vodArea),
        vod_lang: text(vodData.vodLang),
        vod_director: text(vodData.vodDirector),
        vod_actor: text(vodData.vodActor),
        vod_content: stripHtml(vodData.vodContent || vodData.content || ""),
        vod_play_from: episodes.length ? sourceName : "",
        vod_play_url: episodes.join("#")
      });
    } catch (error) {
      console.error("jinpai detail failed:", id, error.message);
    }
  }
  return { list: videos };
}
async function play(inReq, _outResp) {
  const rawPlayId = text(inReq.body?.id);
  const playMeta = parsePlayId(rawPlayId);
  if (!playMeta?.vodId || !playMeta?.nid) {
    return { parse: 0, url: "", header: {} };
  }
  try {
    const params = { clientType: "3", id: playMeta.vodId, nid: playMeta.nid };
    const res = await fetchJson(inReq, "/api/mw-movie/anonymous/v2/video/episode/url", params);
    const data = res?.data || {};
    const rawList = Array.isArray(data.list) ? data.list : [];
    const urls = sortPlaybackUrlsByQuality(rawList.map(buildPlaybackUrlEntry).filter(Boolean));
    const header = { "User-Agent": MOBILE_UA };
    if (!urls.length) {
      const single = buildPlaybackUrlEntry(data);
      if (single) urls.push(single);
    }
    if (!urls.length) return { parse: 0, url: "", data: "", urls: [], header };
    return {
      parse: 0,
      url: urls[0].url,
      data: urls[0].url,
      urls,
      header
    };
  } catch (error) {
    console.error("jinpai play failed:", error.message);
    return { parse: 0, url: "", header: { "User-Agent": MOBILE_UA } };
  }
}
async function search(inReq, _outResp) {
  const keyword = text(inReq.body?.wd);
  const page = Math.max(1, Number.parseInt(inReq.body?.page || 1, 10));
  const pageSize = 30;
  if (!keyword) return { page, pagecount: page, limit: pageSize, total: 0, list: [] };
  try {
    const params = { keyword, pageNum: String(page), pageSize: String(pageSize) };
    const res = await fetchJson(inReq, "/api/mw-movie/anonymous/video/searchByWordPageable", params);
    const list = (res?.data?.list || []).map(mapVod).filter((v) => v.vod_id && v.vod_name);
    return buildPageResult(page, pageSize, list);
  } catch (error) {
    console.error("jinpai search failed:", error.message);
    return { page, pagecount: page, limit: pageSize, total: 0, list: [] };
  }
}
var jinpai_default = {
  meta: {
    key: "jinpai",
    name: "金牌",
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
module.exports = jinpai_default;
  return module.exports;
})();

module.exports = __wrapSite(__site);
runner.run(module.exports);
