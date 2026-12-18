/**
 * 蜗牛（key: woniu）
 * OmniBox JavaScript 源：新建 JavaScript 类型源后整文件贴入。
 * 由 tools/gen-omnibox-from-vendor.js 从 vendor/spiders/蜗牛.js 生成，改站请改 vendor 原文件后重新生成。
 * 可选环境变量：WONIU_URLS=地址1,地址2（覆盖站点默认地址）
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
const { createHash } = __requireShim("node:crypto");
const { load } = __requireShim("cheerio");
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
const { init: panInit, detail: panDetail, getPanInfos, play: panPlay, proxy } = __requireShim("@catpaw/pan");
var defaultUrl = "https://wn4k.com";
function normalizeUrl(value) {
  return String(value || "").trim().replace(/\/+$/, "") || defaultUrl;
}
function normalizeText(value) {
  return String(value || "").trim();
}
var getSettingCache = async (server) => {
  const setting = await server.db.getObjectDefault("/woniu", {}) || {};
  return {
    url: normalizeUrl(setting.url),
    username: normalizeText(setting.username),
    password: String(setting.password || "")
  };
};
var getUrlCache = async (server) => (await getSettingCache(server)).url;
var DEFAULT_BASE_URL = "https://wn4k.com";
var USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
var CATEGORY_PAGE_SIZE = 36;
var SEARCH_PAGE_SIZE = 24;
var PAN_GROUP_PAGE_SIZE = 30;
var RESOURCE_GROUP_CACHE_TTL_MS = 5 * 60 * 1e3;
var RESOURCE_GROUP_CACHE_MAX_SIZE = 30;
var VIDEO_ID_PREFIX = "woniu_video@@@";
var GROUP_ID_PREFIX = "woniu_group@@@";
var LINK_ID_PREFIX = "woniu_link@@@";
var classes = [
  { type_id: "1", type_name: "电影" },
  { type_id: "2", type_name: "连续剧" },
  { type_id: "3", type_name: "综艺" },
  { type_id: "4", type_name: "动漫" }
];
var sessionStates = new WeakMap();
var resourceGroupCache = new Map();
function normalizeText2(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}
function normalizeUrl2(value) {
  return String(value || "").trim().replace(/\/+$/, "") || DEFAULT_BASE_URL;
}
function resolveUrl(value, baseUrl = DEFAULT_BASE_URL) {
  try {
    return new URL(String(value || "/"), baseUrl).toString();
  } catch (_) {
    return "";
  }
}
function mergeSetCookies(cookieJar, setCookieHeaders) {
  const headers = Array.isArray(setCookieHeaders) ? setCookieHeaders : [setCookieHeaders];
  headers.filter(Boolean).forEach((header) => {
    const pair = String(header).split(";")[0]?.trim();
    const index = pair.indexOf("=");
    if (index <= 0) return;
    const key = pair.slice(0, index);
    const value = pair.slice(index + 1);
    if (value) cookieJar.set(key, value);
    else cookieJar.delete(key);
  });
}
function cookieHeader(cookieJar) {
  return [...cookieJar.entries()].map(([key, value]) => `${key}=${value}`).join("; ");
}
function buildHeaders(setting, referer = "", cookieJar = null) {
  const headers = {
    "User-Agent": USER_AGENT,
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,application/json,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    Referer: referer || setting.baseUrl
  };
  const cookies = cookieJar ? cookieHeader(cookieJar) : "";
  if (cookies) headers.Cookie = cookies;
  return headers;
}
function sessionKey(setting) {
  return createHash("sha256").update(`${setting.baseUrl}
${setting.username}
${setting.password}`).digest("hex");
}
function getSessionState(server, key) {
  let state = sessionStates.get(server);
  if (!state || state.key !== key) {
    state = {
      key,
      cookieJar: new Map(),
      loginPromise: null,
      generation: 0
    };
    sessionStates.set(server, state);
  }
  return state;
}
async function getSiteSetting(server, requireCredentials = false) {
  const stored = await getSettingCache(server).catch(() => ({
    url: DEFAULT_BASE_URL,
    username: "",
    password: ""
  }));
  const setting = {
    baseUrl: normalizeUrl2(stored.url),
    username: normalizeText2(stored.username),
    password: String(stored.password || "")
  };
  setting.sessionKey = sessionKey(setting);
  if (requireCredentials && (!setting.username || !setting.password)) {
    throw new Error("请先在 Web 后台填写蜗牛账号和密码");
  }
  return setting;
}
function resourceGroupCacheKey(setting, videoId) {
  const id = String(videoId || "").trim();
  return setting?.sessionKey && id ? `${setting.sessionKey}
${id}` : "";
}
function getCachedResourceGroups(setting, videoId) {
  const key = resourceGroupCacheKey(setting, videoId);
  if (!key) return null;
  const cached = resourceGroupCache.get(key);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    resourceGroupCache.delete(key);
    return null;
  }
  resourceGroupCache.delete(key);
  resourceGroupCache.set(key, cached);
  return cached.groups;
}
function setCachedResourceGroups(setting, videoId, groups) {
  const key = resourceGroupCacheKey(setting, videoId);
  if (!key || !Array.isArray(groups)) return;
  resourceGroupCache.delete(key);
  resourceGroupCache.set(key, {
    groups,
    expiresAt: Date.now() + RESOURCE_GROUP_CACHE_TTL_MS
  });
  while (resourceGroupCache.size > RESOURCE_GROUP_CACHE_MAX_SIZE) {
    const oldestKey = resourceGroupCache.keys().next().value;
    resourceGroupCache.delete(oldestKey);
  }
}
function parseLoginResult(data) {
  if (data && typeof data === "object") return data;
  try {
    return JSON.parse(String(data || ""));
  } catch (_) {
    return {};
  }
}
async function performLogin(setting, state) {
  const loginCookies = new Map();
  const loginUrl = resolveUrl("/user/login/", setting.baseUrl);
  const loginPage = await req_default.get(loginUrl, {
    headers: buildHeaders(setting, setting.baseUrl)
  });
  mergeSetCookies(loginCookies, loginPage.headers?.["set-cookie"]);
  const $ = load(String(loginPage.data || ""));
  if ($('#verify, input[name="verify"]').length > 0) {
    throw new Error("蜗牛登录当前要求验证码，暂时无法自动登录");
  }
  const body = new URLSearchParams();
  $("#fm input[name]").each((_, input) => {
    const name = String($(input).attr("name") || "").trim();
    const type = String($(input).attr("type") || "").toLowerCase();
    if (!name || ["submit", "button", "file"].includes(type)) return;
    const value = String($(input).attr("value") || "");
    if (value) body.set(name, value);
  });
  body.set("user_name", setting.username);
  body.set("user_pwd", setting.password);
  const response = await req_default.post(resolveUrl("/user/login.html", setting.baseUrl), body.toString(), {
    headers: {
      ...buildHeaders(setting, loginUrl, loginCookies),
      "Content-Type": "application/x-www-form-urlencoded",
      "X-Requested-With": "XMLHttpRequest"
    }
  });
  mergeSetCookies(loginCookies, response.headers?.["set-cookie"]);
  const result = parseLoginResult(response.data);
  if (Number(result.code) !== 1) {
    throw new Error(`蜗牛登录失败：${normalizeText2(result.msg) || "未知错误"}`);
  }
  state.cookieJar = loginCookies;
  state.generation += 1;
}
function hasUsableSession(state) {
  return Boolean(cookieHeader(state.cookieJar));
}
async function ensureLogin(server, observedSession = null) {
  const setting = await getSiteSetting(server, true);
  const state = getSessionState(server, setting.sessionKey);
  if (state.loginPromise) {
    await state.loginPromise;
  }
  if (observedSession && (observedSession.state !== state || observedSession.generation !== state.generation) && hasUsableSession(state)) {
    return { setting, state };
  }
  if (!observedSession && hasUsableSession(state)) return { setting, state };
  if (!state.loginPromise) {
    const currentLogin = performLogin(setting, state);
    state.loginPromise = currentLogin;
    currentLogin.finally(() => {
      if (state.loginPromise === currentLogin) state.loginPromise = null;
    }).catch(() => {
    });
  }
  await state.loginPromise;
  return { setting, state };
}
function isLoginHtml(html) {
  if (typeof html !== "string") return false;
  const $ = load(html);
  return $('[name="user_name"]').length > 0 && $('[name="user_pwd"]').length > 0;
}
function isLockedHtml(html) {
  if (typeof html !== "string") return false;
  const $ = load(html);
  return $(".pan-lock-box").length > 0 || $(".pan-link-item.is-locked").length > 0;
}
async function requestPublic(server, path) {
  const setting = await getSiteSetting(server);
  const response = await req_default.get(resolveUrl(path, setting.baseUrl), {
    headers: buildHeaders(setting)
  });
  return {
    html: String(response.data || ""),
    setting
  };
}
async function requestAuthenticated(server, path, retry = true) {
  const { setting, state } = await ensureLogin(server);
  const requestGeneration = state.generation;
  const requestCookies = new Map(state.cookieJar);
  let response;
  try {
    response = await req_default.get(resolveUrl(path, setting.baseUrl), {
      headers: buildHeaders(setting, setting.baseUrl, requestCookies)
    });
  } catch (error) {
    const status = Number(error?.response?.status || 0);
    if (retry && (status === 401 || status === 403)) {
      await ensureLogin(server, { state, generation: requestGeneration });
      return requestAuthenticated(server, path, false);
    }
    throw error;
  }
  if (state.generation === requestGeneration) {
    mergeSetCookies(state.cookieJar, response.headers?.["set-cookie"]);
  }
  const html = String(response.data || "");
  const responseUrl = String(response.request?.res?.responseUrl || "");
  const expired = responseUrl.includes("/user/login") || isLoginHtml(html) || isLockedHtml(html);
  if (expired && retry) {
    await ensureLogin(server, { state, generation: requestGeneration });
    return requestAuthenticated(server, path, false);
  }
  if (expired) throw new Error("蜗牛登录状态无效，网盘资源仍处于锁定状态");
  return {
    html,
    setting
  };
}
function extractVodId(value) {
  const text = String(value || "").trim();
  const matched = text.match(/\/voddetail\/(\d+)\/?/);
  if (matched) return matched[1];
  return /^\d+$/.test(text) ? text : "";
}
function encodePayload(prefix, payload) {
  return `${prefix}${Buffer.from(JSON.stringify(payload), "utf8").toString("base64url")}`;
}
function decodePayload(prefix, value) {
  const id = String(value || "").trim();
  if (!id.startsWith(prefix)) return null;
  try {
    return JSON.parse(Buffer.from(id.slice(prefix.length), "base64url").toString("utf8"));
  } catch (_) {
    return null;
  }
}
function encodeVideoId(vod) {
  return encodePayload(VIDEO_ID_PREFIX, {
    id: String(vod?.vod_id || ""),
    name: normalizeText2(vod?.vod_name)
  });
}
function decodeVideoId(value) {
  const payload = decodePayload(VIDEO_ID_PREFIX, value);
  const id = extractVodId(payload?.id);
  return id ? { ...payload, id } : null;
}
function videoFolderItem(vod) {
  const vodId = encodeVideoId(vod);
  return {
    ...vod,
    vod_id: vodId,
    vod_tag: "folder",
    type_id: "woniu_pan_video",
    type_name: "网盘分组",
    cate: { id: vodId, name: vod.vod_name || "网盘分组" }
  };
}
function encodeGroupId(video, panKey) {
  return encodePayload(GROUP_ID_PREFIX, {
    id: String(video?.id || ""),
    name: normalizeText2(video?.name),
    panKey
  });
}
function decodeGroupId(value) {
  const payload = decodePayload(GROUP_ID_PREFIX, value);
  const id = extractVodId(payload?.id);
  const panKey = String(payload?.panKey || "").trim();
  return id && panKey ? { ...payload, id, panKey } : null;
}
function encodeLinkId(resource) {
  return encodePayload(LINK_ID_PREFIX, {
    url: resource?.url || "",
    title: normalizeText2(resource?.title),
    groupName: normalizeText2(resource?.groupName),
    panKey: resource?.panKey || ""
  });
}
function decodeLinkId(value) {
  return decodePayload(LINK_ID_PREFIX, value);
}
function parseMetaText(value) {
  const parts = normalizeText2(value).split(/\s*·\s*/).filter(Boolean);
  return {
    year: parts[0] || "",
    area: parts.length > 2 ? parts.slice(1, -1).join(" / ") : parts[1] || "",
    typeName: parts.length > 2 ? parts.at(-1) : ""
  };
}
function parseVideoList(html, baseUrl = DEFAULT_BASE_URL) {
  const $ = load(String(html || ""));
  return $(".video-card").map((_, card) => {
    const href = String($(card).attr("href") || "");
    const vodId = extractVodId(href);
    if (!vodId) return null;
    const meta = parseMetaText($(card).find(".video-meta").text());
    const score = normalizeText2($(card).find(".video-score").text());
    const episode = normalizeText2($(card).find(".video-episode").text());
    return {
      vod_id: vodId,
      vod_name: normalizeText2($(card).find(".video-title").text()) || normalizeText2($(card).attr("title")),
      vod_pic: resolveUrl($(card).find(".video-poster img").attr("src"), baseUrl),
      vod_remarks: episode || (score ? `评分 ${score}` : ""),
      vod_year: meta.year,
      vod_area: meta.area,
      type_name: meta.typeName,
      ...score ? { vod_score: score } : {}
    };
  }).get().filter(Boolean);
}
function pageNumberFromHref(href) {
  const text = String(href || "");
  const category2 = text.match(/\/vodtype\/\d+-(\d+)\/?/);
  if (category2) return Number(category2[1]);
  const search2 = text.match(/----------(\d+)---\/?/);
  if (search2) return Number(search2[1]);
  return 0;
}
function parsePageCount(html, currentPage) {
  const $ = load(String(html || ""));
  let pagecount = currentPage;
  $(".pagination a").each((_, link) => {
    const hrefPage = pageNumberFromHref($(link).attr("href"));
    const textPage = Number.parseInt(normalizeText2($(link).text()), 10) || 0;
    pagecount = Math.max(pagecount, hrefPage, textPage);
  });
  return pagecount;
}
function buildPageResult(html, baseUrl, page, fallbackLimit) {
  const list = parseVideoList(html, baseUrl).map(videoFolderItem);
  const pagecount = parsePageCount(html, page);
  const limit = fallbackLimit;
  const total = pagecount <= 1 ? list.length : Math.max(list.length, (pagecount - 1) * limit + (page === pagecount ? list.length : limit));
  return { page, pagecount, limit, total, list };
}
function categoryPath(typeId, page) {
  return page > 1 ? `/vodtype/${typeId}-${page}/` : `/vodtype/${typeId}/`;
}
function searchPath(keyword, page) {
  const encoded = encodeURIComponent(keyword);
  return page > 1 ? `/vodsearch/${encoded}----------${page}---/` : `/vodsearch/-------------/?wd=${encoded}`;
}
function isWebShareUrl(value) {
  return /^https?:\/\//i.test(String(value || "").trim());
}
function isMaskedShareValue(value) {
  return /\*{2,}|登录后可见|资源已锁定/i.test(String(value || ""));
}
function parseResources($) {
  const resources = [];
  const seen = new Set();
  $(".pan-group").each((_, group) => {
    const groupName = normalizeText2($(group).find(".pan-group-title").first().text()) || "网盘资源";
    $(group).find(".pan-link-item").each((__, item) => {
      if ($(item).is(".is-locked, .is-disabled") || $(item).attr("aria-disabled") === "true") return;
      const title = normalizeText2($(item).find(".pan-link-title").text()) || groupName;
      const meta = normalizeText2($(item).find(".pan-link-meta").text());
      const href = normalizeText2($(item).find("a.pan-link-btn").attr("href"));
      const url = isWebShareUrl(href) && !isMaskedShareValue(href) ? href : isWebShareUrl(meta) && !isMaskedShareValue(meta) ? meta : "";
      if (!url || seen.has(url)) return;
      seen.add(url);
      resources.push({ groupName, title, url });
    });
  });
  return resources;
}
function parseResourceDocument(html) {
  const $ = load(String(html || ""));
  return {
    resources: parseResources($),
    locked: isLockedHtml(String(html || ""))
  };
}
function ensurePanGlobals() {
  if (Array.isArray(globalThis.Pans)) return;
  globalThis.Pans = getPanInfos().map((pan) => ({
    key: pan.key,
    name: pan.name,
    pic: pan.pic,
    enable: true
  }));
}
function getPanInfoByUrl(url) {
  if (!isWebShareUrl(url)) return void 0;
  return getPanInfos().find((pan) => {
    try {
      return pan.validator(url);
    } catch (_) {
      return false;
    }
  });
}
function getPanInfoByKey(key) {
  return getPanInfos().find((pan) => pan.key === key) || { key, name: key || "网盘", pic: "" };
}
function collectGroupedResources(resources) {
  const groups = new Map();
  for (const resource of resources || []) {
    const panInfo = getPanInfoByUrl(resource.url);
    if (!panInfo?.key) continue;
    if (!groups.has(panInfo.key)) {
      groups.set(panInfo.key, { panInfo, resources: [] });
    }
    groups.get(panInfo.key).resources.push({
      ...resource,
      panKey: panInfo.key
    });
  }
  return [...groups.values()];
}
async function loadGroupedResources(inReq, videoId) {
  const currentSetting = await getSiteSetting(inReq.server);
  const cached = getCachedResourceGroups(currentSetting, videoId);
  if (cached) return cached;
  const path = `/voddetail/${videoId}/`;
  let page;
  let authenticatedError = null;
  try {
    page = await requestAuthenticated(inReq.server, path);
  } catch (error) {
    authenticatedError = error;
    page = await requestPublic(inReq.server, path);
  }
  const parsed = parseResourceDocument(page.html);
  if (parsed.locked) {
    if (authenticatedError) {
      console.warn("[woniu] 网盘资源加载失败:", normalizeText2(authenticatedError?.message || authenticatedError));
    }
    return [];
  }
  const groups = collectGroupedResources(parsed.resources);
  setCachedResourceGroups(page.setting, videoId, groups);
  return groups;
}
async function panGroupsForVideo(inReq, video) {
  const groups = await loadGroupedResources(inReq, video.id);
  return {
    page: 1,
    pagecount: 1,
    limit: PAN_GROUP_PAGE_SIZE,
    total: groups.length,
    list: groups.map(({ panInfo, resources }) => {
      const vodId = encodeGroupId(video, panInfo.key);
      return {
        vod_id: vodId,
        vod_name: panInfo.name || panInfo.key,
        vod_pic: panInfo.pic || "",
        vod_remarks: `${resources.length}条资源`,
        vod_tag: "folder",
        type_id: "woniu_pan_category",
        type_name: "网盘分组",
        panType: panInfo.key,
        cate: { id: vodId, name: panInfo.name || panInfo.key }
      };
    })
  };
}
async function panLinksForGroup(inReq, group) {
  const page = Math.max(1, Number.parseInt(inReq.body?.page, 10) || 1);
  const groups = await loadGroupedResources(inReq, group.id);
  const hit = groups.find(({ panInfo: panInfo2 }) => panInfo2.key === group.panKey);
  const resources = hit?.resources || [];
  const pagecount = Math.max(1, Math.ceil(resources.length / PAN_GROUP_PAGE_SIZE));
  const start = (page - 1) * PAN_GROUP_PAGE_SIZE;
  const pageResources = page <= pagecount ? resources.slice(start, start + PAN_GROUP_PAGE_SIZE) : [];
  const panInfo = hit?.panInfo || getPanInfoByKey(group.panKey);
  return {
    page,
    pagecount,
    limit: PAN_GROUP_PAGE_SIZE,
    total: resources.length,
    list: pageResources.map((resource, index) => {
      const title = resource.title || `${panInfo.name || "网盘"}资源${start + index + 1}`;
      return {
        vod_id: encodeLinkId({ ...resource, title, panKey: panInfo.key }),
        vod_name: title,
        vod_pic: panInfo.pic || "",
        vod_remarks: panInfo.name || "",
        type_name: resource.groupName || panInfo.name || ""
      };
    })
  };
}
async function attachPanResource(vod, resource, inReq, parsePanDetail = panDetail) {
  if (!resource?.url) return;
  vod.vod_links = [{
    name: resource.title || resource.groupName || resource.panKey || "网盘资源",
    url: resource.url
  }];
  ensurePanGlobals();
  try {
    const parsed = await parsePanDetail([resource.url], inReq);
    if (parsed?.froms && parsed?.urls) {
      vod.vod_play_from = parsed.froms;
      vod.vod_play_url = parsed.urls;
    }
  } catch (error) {
    console.warn("[woniu] 网盘解析失败:", String(error?.message || "unknown error"));
  }
}
async function init(inReq, outResp) {
  await panInit(inReq, outResp);
  return {};
}
async function home(_inReq, _outResp) {
  return { class: classes };
}
async function category(inReq, _outResp) {
  const requestedId = String(inReq.body?.id || inReq.body?.type_id || inReq.body?.categoryId || classes[0].type_id);
  const video = decodeVideoId(requestedId);
  if (video?.id) return await panGroupsForVideo(inReq, video);
  const group = decodeGroupId(requestedId);
  if (group?.id && group?.panKey) return await panLinksForGroup(inReq, group);
  const typeId = classes.some((item) => item.type_id === requestedId) ? requestedId : classes[0].type_id;
  const page = Math.max(1, Number.parseInt(inReq.body?.page, 10) || 1);
  const { html, setting } = await requestPublic(inReq.server, categoryPath(typeId, page));
  return buildPageResult(html, setting.baseUrl, page, CATEGORY_PAGE_SIZE);
}
async function search(inReq, _outResp) {
  const keyword = normalizeText2(inReq.body?.wd);
  const page = Math.max(1, Number.parseInt(inReq.body?.page, 10) || 1);
  if (!keyword) return { page, pagecount: 1, limit: SEARCH_PAGE_SIZE, total: 0, list: [] };
  const { html, setting } = await requestPublic(inReq.server, searchPath(keyword, page));
  return buildPageResult(html, setting.baseUrl, page, SEARCH_PAGE_SIZE);
}
async function detail(inReq, _outResp) {
  const ids = Array.isArray(inReq.body?.id) ? inReq.body.id : [inReq.body?.id];
  const videos = [];
  for (const rawId of ids) {
    const resource = decodeLinkId(rawId);
    const panInfo = getPanInfoByUrl(resource?.url);
    if (!resource?.url || !panInfo?.key) continue;
    const vod = {
      vod_id: String(rawId || ""),
      vod_name: resource.title || resource.groupName || panInfo.name,
      vod_pic: panInfo.pic || "",
      vod_remarks: panInfo.name || "",
      type_name: resource.groupName || panInfo.name || ""
    };
    await attachPanResource(vod, { ...resource, panKey: panInfo.key }, inReq);
    videos.push(vod);
  }
  return { list: videos };
}
async function play(inReq, outResp) {
  return await panPlay(inReq, outResp);
}
var woniu_default = {
  meta: {
    key: "woniu",
    name: "蜗牛",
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
module.exports = woniu_default;
  return module.exports;
})();

module.exports = __wrapSite(__site);
runner.run(module.exports);
