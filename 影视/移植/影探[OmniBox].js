/**
 * 影探（key: 影探）
 * OmniBox JavaScript 源：新建 JavaScript 类型源后整文件贴入。
 * 由 tools/gen-omnibox-from-vendor.js 从 vendor/spiders/影探.js 生成，改站请改 vendor 原文件后重新生成。
 * 可选环境变量：影探_URLS=地址1,地址2（覆盖站点默认地址）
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
const { createDecipheriv } = __requireShim("node:crypto");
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
var KEY = "yingtan";
var NAME = "影探";
var DEFAULT_HOST = "http://cms.lyyytv.cn";
var CMS_KEY = "wP5bvxoc3yv7FoBQENFZuAF0EUYr4LTy";
var PARSERS_WEB = [["fys", 13], ["yjy", 9], ["fys", 7], ["yjy", 7], ["fys", 5], ["yjy", 5], ["fys", 8], ["yjy", 8]];
var PARSERS_4K = [["4kzj", 10], ["fys", 16]];
var HEADERS = { "User-Agent": "okhttp/4.12.0" };
var PARSE_HEADERS = { "User-Agent": "okhttp/4.12.0", "Accept-Encoding": "identity" };
var PLAYER_UA = "Mozilla/5.0 (Linux; Android 13; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
var DESKTOP_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
var DEC_PREFIX = "https://baidu.con/";
var PAGE_LIMIT = 20;
var FILTER_NAMES = {
  class: "类型",
  area: "地区",
  lang: "语言",
  year: "年份",
  letter: "字母",
  by: "排序",
  sort: "顺序"
};
var HOME_CACHE_TTL = 6 * 3600 * 1e3;
var PLAY_CACHE_TTL = 120 * 1e3;
var PLAY_ID_PREFIX = "yt:";
function text(value) {
  return value == null ? "" : String(value).trim();
}
function pageOf(value) {
  const match = /^\s*[+-]?\d+/.exec(value == null ? "" : String(value));
  const page = match ? Number.parseInt(match[0], 10) : 0;
  return Number.isFinite(page) && page > 0 ? page : 1;
}
function listOf(value) {
  return Array.isArray(value) ? value : [];
}
function objectOf(value) {
  if (value && typeof value === "object" && !Array.isArray(value) && !Buffer.isBuffer(value)) return value;
  try {
    const parsed = JSON.parse(String(value || ""));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
function base64Decode(value) {
  const clean = text(value).replace(/\s+/g, "");
  if (!clean || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(clean)) return null;
  try {
    return Buffer.from(clean, "base64");
  } catch {
    return null;
  }
}
function decryptCbc(value, key, iv) {
  const decipher = createDecipheriv("aes-128-cbc", Buffer.from(key), Buffer.from(iv));
  return Buffer.concat([decipher.update(value), decipher.final()]);
}
function decryptLvdou(value, secret = CMS_KEY) {
  const original = text(value);
  if (!original.startsWith("lvdou+") || !secret) return original;
  try {
    const encrypted = base64Decode(original.slice(6));
    if (!encrypted) return original;
    const key = secret.slice(0, 16);
    const iv = secret.length >= 32 ? secret.slice(16, 32) : key;
    const result = decryptCbc(encrypted, key, iv).toString("utf8").trim();
    return result.startsWith("http") ? result : original;
  } catch {
    return original;
  }
}
function isHttpUrl(value) {
  try {
    const url = new URL(text(value));
    return ["http:", "https:"].includes(url.protocol) && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}
function isWebPageUrl(value) {
  const url = new URL(value);
  return /\.html?$/i.test(url.pathname) || /(?:^|\.)bilibili\.com$/i.test(url.hostname) && /^\/(?:video|bangumi)\//i.test(url.pathname);
}
function isPlayableUrl(value) {
  if (!isHttpUrl(value)) return false;
  const url = new URL(text(value));
  return !["baidu.con", "ldmax.cooom"].includes(url.hostname.toLowerCase()) && !isWebPageUrl(value);
}
function isMediaUrl(value) {
  return isPlayableUrl(value) && /\.(?:m3u8?|mpd|mp4|flv|avi|mkv|ts|mov|wmv|webm|m4v)$/i.test(new URL(value).pathname);
}
function is4kSource(value) {
  const url = new URL(value);
  return /(?:^|\.)(?:ym4kjx|hd4kjx|sd4kjx|mm4kjx|mv4kjx|vk4kjx)\.lyyyt[vw]\.cn$/i.test(url.hostname);
}
function normalizeCloudUrl(value) {
  if (!is4kSource(value)) return value;
  const url = new URL(value);
  const match = /^\/d\/file\/([0-9a-f]{32,34})\//i.exec(url.pathname);
  if (!match) return value;
  url.hostname = url.hostname.replace(/\.lyyytw\.cn$/i, ".lyyytv.cn");
  url.pathname = "/d/file/" + match[1].slice(-32) + "/v.mp4";
  url.search = "";
  url.hash = "";
  return url.toString();
}
function isLdmaxUrl(value) {
  return /^https?:\/\/ldmax\.cooom\//i.test(text(value));
}
function decryptLdmax(value, depth = 0) {
  if (depth > 5) return "";
  let url = text(value);
  const decoded = base64Decode(url);
  if (decoded) url = decoded.toString("utf8").replace(/\s+/g, "");
  if (!isLdmaxUrl(url)) return url;
  const path = url.replace(/^https?:\/\/ldmax\.cooom\//i, "");
  if (path.length <= 16) return "";
  try {
    const key = path.slice(0, 16).split("").reverse().join("");
    const encrypted = base64Decode(path.slice(16));
    if (!encrypted || encrypted.length % 16) return "";
    const result = decryptCbc(encrypted, key, key).toString("utf8").replace(/[\x01-\x10]+$/g, "").trim();
    return isLdmaxUrl(result) ? decryptLdmax(result, depth + 1) : result;
  } catch {
    return "";
  }
}
function findUrl(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  for (const key of ["url", "playUrl", "link"]) {
    if (value[key]) return text(value[key]);
  }
  return findUrl(value.data);
}
function resolveParse(body) {
  const raw = typeof body === "object" ? findUrl(body) : text(body);
  if (!raw) return "";
  let candidate = raw;
  if (raw.startsWith("{")) {
    const found = findUrl(objectOf(raw));
    if (!found) return "";
    candidate = found;
  }
  if (!candidate.startsWith(DEC_PREFIX)) return isPlayableUrl(candidate) ? candidate : "";
  const rest = candidate.slice(DEC_PREFIX.length);
  if (rest.length <= 16) return "";
  const key = rest.slice(0, 16);
  const cipherText = rest.slice(16);
  for (const encrypted of [base64Decode(cipherText), Buffer.from(cipherText, "latin1")]) {
    if (!encrypted || encrypted.length % 16) continue;
    try {
      const result = decryptCbc(encrypted, key, key).toString("utf8").trim();
      if (isPlayableUrl(result)) return result;
    } catch {
    }
  }
  return "";
}
async function parseUrl(raw, parsers, mediaHeaders) {
  if (!raw) return "";
  const encoded = encodeURIComponent(raw).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  const deadline = Date.now() + 24e3;
  const signal = AbortSignal.timeout(24e3);
  let echoChecked = false;
  for (let round = 0; round < 2; round += 1) {
    if (round) await new Promise((resolve) => setTimeout(resolve, round * 350));
    for (const [host, parserId] of parsers) {
      const timeout = Math.min(8e3, deadline - Date.now());
      if (timeout <= 0) return "";
      try {
        const target = `http://${host}.lyyytv.cn/api/index?appid=10001&videoUrl=${encoded}&parsesId=${parserId}`;
        const response = await req_default.get(target, { headers: PARSE_HEADERS, timeout, signal, responseType: "text", maxContentLength: 256 * 1024 });
        if (response?.status >= 200 && response.status < 300 && response.data) {
          const resolved = resolveParse(response.data);
          if (!resolved || is4kSource(resolved)) continue;
          if (resolved !== raw) return resolved;
          if (echoChecked) continue;
          echoChecked = true;
          const probeTimeout = Math.min(5e3, deadline - Date.now());
          if (probeTimeout <= 0) return "";
          const probe = await req_default.head(resolved, { headers: mediaHeaders, timeout: probeTimeout, signal, validateStatus: () => true });
          const contentType = text(probe.headers?.["content-type"]).split(";")[0].trim();
          if ([200, 206].includes(probe.status) && /^(?:(?:video|audio)\/[\w.+-]+|application\/(?:octet-stream|vnd\.apple\.mpegurl|x-mpegurl|dash\+xml))$/i.test(contentType)) return resolved;
        }
      } catch {
      }
    }
  }
  return "";
}
function headersOf(value) {
  return Object.fromEntries(Object.entries(objectOf(value)).filter(([key, val]) => /^[\w-]+$/.test(key) && !/^(host|content-length|connection)$/i.test(key) && typeof val === "string" && !/[\r\n]/.test(val)));
}
function playbackHeaders(url, original, supplied) {
  const header = { ...PARSE_HEADERS };
  if (isWebPageUrl(original)) header["User-Agent"] = PLAYER_UA;
  const host = new URL(url).hostname;
  if (/(?:^|\.)(?:bilivideo\.(?:com|cn)|hdslb\.com)$/i.test(host)) {
    header["User-Agent"] = DESKTOP_UA;
    header.Referer = "https://www.bilibili.com/";
  } else if (/(?:^|\.)youku\.com$/i.test(host)) {
    header.Referer = "https://v.youku.com/";
  }
  for (const [key, value] of Object.entries(supplied)) {
    const existing = Object.keys(header).find((name) => name.toLowerCase() === key.toLowerCase());
    if (existing) delete header[existing];
    header[key] = value;
  }
  return header;
}
function makeCms(host) {
  return async function cms(path, params = {}) {
    const url = new URL(`${host}/api.php/app/${path}`);
    Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, String(value)));
    const response = await req_default.get(url.toString(), { headers: HEADERS, timeout: 15e3, responseType: "json" });
    const data = objectOf(response?.data);
    if (!Object.keys(data).length) throw new Error("影探：接口未返回有效 JSON");
    if (data.code !== void 0 && ![1, 200].includes(Number(data.code))) throw new Error("影探：CMS 请求失败");
    return data;
  };
}
function paginated(data, requestedPage) {
  const result = { ...data || {} };
  const list = listOf(result.list);
  const page = pageOf(result.page ?? requestedPage);
  const limitRaw = Number.parseInt(result.limit, 10);
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : PAGE_LIMIT;
  const pagecountRaw = Number.parseInt(result.pagecount, 10);
  const hasPagecount = Number.isFinite(pagecountRaw) && pagecountRaw > 0;
  const pagecount = hasPagecount ? pagecountRaw : page + (list.length >= limit ? 1 : 0);
  const totalRaw = result.total;
  const totalNumber = Number.parseInt(totalRaw, 10);
  const hasTotal = totalRaw !== void 0 && Number.isFinite(totalNumber) && totalNumber >= 0;
  const total = hasPagecount && hasTotal ? totalNumber : (page - 1) * limit + list.length + (pagecount > page ? 1 : 0);
  return { page, pagecount, limit, total, list };
}
function normalizeExtend(request) {
  const body = request?.body || {};
  const raw = body.filters ?? body.extend ?? body.ext ?? body.filter ?? {};
  if (typeof raw === "string") return objectOf(raw);
  return raw && typeof raw === "object" ? raw : {};
}
function createHandlers(host) {
  const cms = makeCms(host);
  const homeCache = new Map();
  const playCache = new Map();
  async function init() {
    homeCache.clear();
    playCache.clear();
    return {};
  }
  async function home() {
    const cacheKey = `${KEY}_home_${host}`;
    const cached = homeCache.get(cacheKey);
    if (cached && cached.expires > Date.now()) return cached.value;
    const data = await cms("nav", { token: "" });
    const classes = [];
    const filters = {};
    for (const item of listOf(data.list)) {
      if (!item || item.type_id == null || !text(item.type_name)) continue;
      const tid = text(item.type_id);
      classes.push({ type_id: tid, type_name: text(item.type_name) });
      const ext = objectOf(item.type_extend);
      const groups = [];
      for (const [key, name] of Object.entries(FILTER_NAMES)) {
        const values = [...new Set(text(ext[key]).split(",").map(text).filter(Boolean))];
        if (values.length) groups.push({ key, name, init: "", value: [{ n: "全部", v: "" }, ...values.map((v) => ({ n: v, v }))] });
      }
      if (groups.length) filters[tid] = groups;
    }
    const value = { class: classes, filters, list: [] };
    if (classes.length) homeCache.set(cacheKey, { expires: Date.now() + HOME_CACHE_TTL, value });
    return value;
  }
  async function homeVod() {
    const data = await cms("index_video", { token: "" });
    return { list: listOf(data.list).flatMap((item) => listOf(item?.vlist)) };
  }
  async function category(request) {
    const body = request?.body || {};
    const page = pageOf(body.page);
    const tid = text(body.id ?? body.type_id);
    if (!tid) return paginated({ list: [] }, page);
    const params = { tid, pg: String(page), limit: String(PAGE_LIMIT) };
    const ext = normalizeExtend(request);
    for (const key of Object.keys(FILTER_NAMES)) {
      const value = text(ext[key]);
      if (value && value !== "all") params[key] = value;
    }
    return paginated(await cms("video", params), page);
  }
  function playlist(value, source) {
    const header = headersOf(source.headers);
    if (text(source.user_agent) && !/[\r\n]/.test(source.user_agent)) header["User-Agent"] = text(source.user_agent);
    return text(value).split("#").map((entry) => {
      const split = entry.indexOf("$");
      if (split <= 0 || !text(entry.slice(split + 1))) return "";
      const payload = { url: decryptLvdou(entry.slice(split + 1)), header };
      const id = PLAY_ID_PREFIX + Buffer.from(JSON.stringify(payload)).toString("base64url");
      return `${text(entry.slice(0, split)).replace(/[$#]/g, " ")}$${id}`;
    }).filter(Boolean).join("#");
  }
  async function detail(request) {
    const ids = Array.isArray(request?.body?.id) ? request.body.id : [request?.body?.id];
    const list = [];
    for (const rawId of ids.filter(Boolean)) {
      const vid = text(rawId);
      const data = (await cms("video_detail", { id: vid })).data;
      if (!data || typeof data !== "object" || Array.isArray(data)) continue;
      const players = data.vod_url_with_player;
      const vod = Object.fromEntries(Object.entries(data).filter(([key]) => key !== "vod_url_with_player"));
      const names = text(vod.vod_play_from).split("$$$");
      const sources = Array.isArray(players) ? players : text(vod.vod_play_url).split("$$$").map((url, index) => ({ name: names[index] || "", url }));
      const froms = [];
      const urls = [];
      sources.forEach((source, index) => {
        if (!source || typeof source !== "object") return;
        const url = playlist(source.url, source);
        if (!url) return;
        const name = text(source.name) || text(source.code) || `线路${index + 1}`;
        froms.push(name.replace(/[$#]/g, " "));
        urls.push(url);
      });
      list.push({ ...vod, vod_id: vod.vod_id ?? vid, vod_play_from: froms.join("$$$"), vod_play_url: urls.join("$$$") });
    }
    return { list };
  }
  async function search(request) {
    const body = request?.body || {};
    const page = pageOf(body.page);
    const wd = text(body.wd ?? body.key);
    if (!wd) return paginated({ list: [] }, page);
    const data = await cms("search", { text: wd, pg: String(page) });
    return paginated({ ...data, list: listOf(data.list).filter((item) => item && typeof item === "object").map((item) => {
      const { type, ...rest } = item;
      return rest;
    }) }, page);
  }
  async function play(request) {
    const empty = { parse: 0, url: "", header: { ...PARSE_HEADERS }, msg: "影探：播放地址无效" };
    const id = text(request?.body?.id);
    let payload;
    try {
      if (!id.startsWith(PLAY_ID_PREFIX) || id.length > 65536) return empty;
      payload = JSON.parse(Buffer.from(id.slice(PLAY_ID_PREFIX.length), "base64url").toString("utf8"));
    } catch {
      return empty;
    }
    if (!payload || typeof payload.url !== "string") return empty;
    let original = decryptLvdou(payload.url);
    if (isLdmaxUrl(original)) original = decryptLdmax(original);
    if (!isHttpUrl(original)) return empty;
    const supplied = headersOf(payload.header);
    const header = playbackHeaders(original, original, supplied);
    const cacheKey = JSON.stringify([original, supplied]);
    const cached = playCache.get(cacheKey);
    if (cached && cached.expires > Date.now()) return { parse: 0, url: cached.url, header: playbackHeaders(cached.url, original, supplied) };
    const fourK = is4kSource(original);
    let resolved = !fourK && isMediaUrl(original) ? original : await parseUrl(normalizeCloudUrl(original), fourK ? PARSERS_4K : PARSERS_WEB, header);
    let msg = "影探：解析失败，请切换其他线路重试";
    if (!resolved && fourK && isMediaUrl(original)) {
      try {
        const response = await req_default.head(original, { headers: header, timeout: 5e3, signal: AbortSignal.timeout(5e3), validateStatus: () => true });
        const contentType = text(response.headers?.["content-type"]);
        if (response.status >= 200 && response.status < 300 && !/(?:text\/html|image\/|application\/json)/i.test(contentType)) resolved = original;
        else if ([404, 410].includes(response.status)) msg = `影探：该线路视频已失效（HTTP ${response.status}），请切换其他线路`;
      } catch {
      }
    }
    if (!resolved) return { ...empty, header, msg };
    if (playCache.size >= 100) playCache.delete(playCache.keys().next().value);
    playCache.set(cacheKey, { expires: Date.now() + PLAY_CACHE_TTL, url: resolved });
    return { parse: 0, url: resolved, header: playbackHeaders(resolved, original, supplied) };
  }
  return { init, home, homeVod, category, detail, search, play };
}
var yingtan_default = {
  meta: { key: KEY, name: NAME, type: 3 },
  api: async (fastify) => {
    const handlers = createHandlers(DEFAULT_HOST);
    fastify.post("/init", handlers.init);
    fastify.post("/home", handlers.home);
    fastify.post("/homeVod", handlers.homeVod);
    fastify.post("/category", handlers.category);
    fastify.post("/detail", handlers.detail);
    fastify.post("/play", handlers.play);
    fastify.post("/search", handlers.search);
  },
  check: async () => {
    try {
      return (await createHandlers(DEFAULT_HOST).home()).class.length > 0;
    } catch {
      return false;
    }
  }
};
module.exports = yingtan_default;
  return module.exports;
})();

module.exports = __wrapSite(__site);
runner.run(module.exports);
