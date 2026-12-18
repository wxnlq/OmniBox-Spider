/**
 * 全盘搜（key: quanpansou）
 * OmniBox JavaScript 源：新建 JavaScript 类型源后整文件贴入。
 * 由 tools/gen-omnibox-from-vendor.js 从 vendor/spiders/全盘搜.js 生成，改站请改 vendor 原文件后重新生成。
 * 可选环境变量：QUANPANSOU_URLS=地址1,地址2（覆盖站点默认地址）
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
var PC_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/95.0.4638.54 Safari/537.36";
const { init, detail: panDetail, play, proxy, getPanInfos } = __requireShim("@catpaw/pan");
var BASE_URL = "https://quanpan.xyz";
var HEADERS = { "User-Agent": PC_UA, Referer: `${BASE_URL}/`, Accept: "application/json" };
var PAGE_SIZE = 30;
var CACHE_TTL_MS = 5 * 60 * 1e3;
var searchCache = new Map();
var PAN_NAMES = {
  quark: "夸克网盘",
  baidu: "百度网盘",
  xunlei: "迅雷网盘",
  uc: "UC网盘",
  yidong: "移动云盘",
  guangyapan: "光鸭云盘",
  ali: "阿里云盘",
  tianyi: "天翼云盘",
  "115": "115网盘",
  "123": "123网盘"
};
var token = "";
var tokenExpiresAt = 0;
var tokenPromise = null;
async function send(path, options = {}) {
  try {
    return await req_default.request({
      url: `${BASE_URL}${path}`,
      timeout: 3e4,
      validateStatus: () => true,
      ...options,
      headers: { ...HEADERS, ...options.headers }
    });
  } catch (_) {
    throw new Error("全盘搜网络请求失败，请稍后重试");
  }
}
function unwrap(response) {
  const json = response.data;
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`全盘搜接口返回 HTTP ${response.status}`);
  }
  if (!json || typeof json !== "object" || Array.isArray(json) || json.code !== void 0 && json.code !== 0 && json.code !== 200) {
    throw new Error("全盘搜接口返回异常");
  }
  return json.data && typeof json.data === "object" ? json.data : json;
}
async function ensureToken(rejectedToken = "") {
  if (token && token !== rejectedToken && Date.now() < tokenExpiresAt) return token;
  if (tokenPromise) return tokenPromise;
  tokenPromise = (async () => {
    const data = unwrap(await send("/api/auth/token"));
    if (typeof data.token !== "string" || !data.token) throw new Error("全盘搜匿名认证失败");
    const ttl = Number(data.ttl_ms) > 0 ? Number(data.ttl_ms) : 9e5;
    token = data.token;
    tokenExpiresAt = Date.now() + ttl - Math.min(18e4, ttl / 5);
    return token;
  })();
  try {
    return await tokenPromise;
  } finally {
    tokenPromise = null;
  }
}
async function api(path, options = {}) {
  let currentToken = await ensureToken();
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await send(path, { ...options, headers: { "X-QP-K": currentToken } });
    if (attempt === 0 && (response.status === 403 || response.data?.code === 403)) {
      currentToken = await ensureToken(currentToken);
      continue;
    }
    return unwrap(response);
  }
}
async function getResults(keyword) {
  const now = Date.now();
  for (const [key, entry2] of searchCache) {
    if (!entry2.promise && entry2.expiresAt <= now) searchCache.delete(key);
  }
  const cached = searchCache.get(keyword);
  if (cached) return cached.promise || cached.records;
  const entry = { promise: null, records: [], expiresAt: 0 };
  entry.promise = (async () => {
    const results = await Promise.allSettled([
      api("/api/resources", { params: { kw: keyword } }).then((data) => {
        if (!Array.isArray(data.list)) throw new Error("全盘搜收录结果格式异常");
        return data.list;
      }),
      api("/api/search", { method: "POST", data: { kw: keyword, res: "merge", src: "all" } }).then((data) => {
        if (!data.merged_by_type || typeof data.merged_by_type !== "object") {
          throw new Error("全盘搜聚合结果格式异常");
        }
        return Object.values(data.merged_by_type).filter(Array.isArray).flat();
      })
    ]);
    const failure = results.find((result) => result.status === "rejected");
    entry.records = results.flatMap((result) => result.status === "fulfilled" ? result.value : []);
    if (failure && !entry.records.length) throw failure.reason;
    entry.expiresAt = Date.now() + (failure ? 3e4 : CACHE_TTL_MS);
    return entry.records;
  })();
  searchCache.set(keyword, entry);
  while (searchCache.size > 30) searchCache.delete(searchCache.keys().next().value);
  try {
    return await entry.promise;
  } catch (error) {
    if (searchCache.get(keyword) === entry) searchCache.delete(keyword);
    throw error;
  } finally {
    entry.promise = null;
  }
}
function encodeId(kind, data) {
  return `quanpansou_${kind}:` + Buffer.from(JSON.stringify(data), "utf8").toString("base64url");
}
function decodeId(kind, id) {
  const prefix = `quanpansou_${kind}:`;
  if (typeof id !== "string" || !id.startsWith(prefix)) return null;
  try {
    const data = JSON.parse(Buffer.from(id.slice(prefix.length), "base64url").toString("utf8"));
    return data && typeof data === "object" && !Array.isArray(data) ? data : null;
  } catch (_) {
    return null;
  }
}
function cleanText(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}
function normalizeItem(item, keyword = "") {
  try {
    const url = new URL(cleanText(item?.url));
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
    url.protocol = "https:";
    const pan = getPanInfos().find((info) => info.validator(`${url.origin}${url.pathname}`));
    if (!pan) return null;
    const password = url.searchParams.get("pwd") || url.searchParams.get("password") || cleanText(item.password);
    const passwordKey = pan.key === "115" ? "password" : "pwd";
    if (password && ["baidu", "123", "115", "xunlei"].includes(pan.key)) {
      url.searchParams.set(passwordKey, password);
    }
    return {
      url: url.href,
      panKey: pan.key,
      password,
      title: cleanText(item.title || item.note || keyword).replace(/^名称[：:]\s*/, ""),
      time: cleanText(item.time || item.datetime)
    };
  } catch (_) {
    return null;
  }
}
function groupResults(records, keyword) {
  const groups = new Map();
  for (const record of records) {
    const item = normalizeItem(record, keyword);
    if (!item) continue;
    const identity = new URL(item.url);
    identity.searchParams.delete("pwd");
    identity.searchParams.delete("password");
    identity.searchParams.sort();
    if (!groups.has(item.panKey)) groups.set(item.panKey, new Map());
    const group = groups.get(item.panKey);
    const previous = group.get(identity.href);
    if (!previous || !previous.password && item.password) group.set(identity.href, item);
  }
  return groups;
}
function displayPan(key) {
  const pan = getPanInfos().find((info) => info.key === key);
  return { name: pan?.name && pan.name !== key ? pan.name : PAN_NAMES[key] || key, pic: pan?.pic || "" };
}
function pageNumber(body) {
  return Math.max(1, Number.parseInt(body?.page, 10) || 1);
}
function pageResult(page, items, limit = PAGE_SIZE) {
  return {
    page,
    pagecount: Math.max(1, Math.ceil(items.length / limit)),
    limit,
    total: items.length,
    list: items.slice((page - 1) * limit, page * limit)
  };
}
function videoItem(item) {
  const pan = displayPan(item.panKey);
  const date = /^\d{4}-\d{2}-\d{2}/.exec(item.time)?.[0];
  return {
    vod_id: encodeId("resource", item),
    vod_name: item.title || pan.name,
    vod_pic: pan.pic,
    vod_remarks: [pan.name, date && !date.startsWith("0001") ? date : "", item.password ? `码:${item.password}` : ""].filter(Boolean).join(" / "),
    type_name: pan.name
  };
}
async function home() {
  return { class: [], filters: {} };
}
async function search(inReq) {
  const keyword = cleanText(inReq.body?.wd);
  const page = pageNumber(inReq.body);
  if (!keyword || page > 1) return pageResult(page, []);
  const groups = groupResults(await getResults(keyword), keyword);
  const list = getPanInfos().filter((pan) => groups.has(pan.key)).map((pan) => {
    const { name, pic } = displayPan(pan.key);
    const id = encodeId("group", { keyword, panKey: pan.key });
    return {
      vod_id: id,
      vod_name: name,
      vod_pic: pic,
      vod_remarks: `${groups.get(pan.key).size}条结果`,
      vod_tag: "folder",
      type_id: "pan_category",
      type_name: "网盘分类",
      panType: pan.key,
      cate: { id, name }
    };
  });
  return pageResult(page, list);
}
async function category(inReq) {
  const body = inReq.body || {};
  const page = pageNumber(body);
  const group = decodeId("group", body.id || body.type_id || body.categoryId);
  const keyword = cleanText(group?.keyword);
  if (!keyword || !getPanInfos().some((pan) => pan.key === group?.panKey)) return pageResult(page, []);
  const groups = groupResults(await getResults(keyword), keyword);
  const items = [...groups.get(group.panKey)?.values() || []];
  const result = pageResult(page, items);
  result.list = result.list.map(videoItem);
  return result;
}
async function detail(inReq) {
  const ids = Array.isArray(inReq.body?.id) ? inReq.body.id : [inReq.body?.id];
  const list = [];
  for (const id of ids) {
    const payload = decodeId("resource", id);
    const item = payload && normalizeItem(payload);
    if (!item || item.panKey !== payload.panKey) continue;
    const url = item.panKey === "tianyi" && item.password ? `${item.url} 访问码:${item.password}` : item.url;
    const result = await panDetail([url], inReq);
    list.push({
      ...videoItem(item),
      vod_id: id,
      vod_play_from: result.froms,
      vod_play_url: result.urls,
      vod_links: result.links
    });
  }
  return { list };
}
var quanpansou_default = {
  meta: { key: "quanpansou", name: "全盘搜", type: 3 },
  api: async (fastify) => {
    fastify.post("/init", init);
    fastify.post("/home", home);
    fastify.post("/category", category);
    fastify.post("/search", search);
    fastify.post("/detail", detail);
    fastify.post("/play", play);
    fastify.get("/proxy/:site/:what/:flag/:shareId/:fileId/:end", proxy);
  }
};
module.exports = quanpansou_default;
  return module.exports;
})();

module.exports = __wrapSite(__site);
runner.run(module.exports);
