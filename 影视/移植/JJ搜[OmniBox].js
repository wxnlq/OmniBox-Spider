/**
 * JJ搜（key: jjsou）
 * OmniBox JavaScript 源：新建 JavaScript 类型源后整文件贴入。
 * 由 tools/gen-omnibox-from-vendor.js 从 vendor/spiders/JJ搜.js 生成，改站请改 vendor 原文件后重新生成。
 * 可选环境变量：JJSOU_URLS=地址1,地址2（覆盖站点默认地址）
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
const { parseExpressionAt } = __requireShim("acorn");
const { init, detail: panDetail, play, proxy, getPanInfos } = __requireShim("@catpaw/pan");
var BASE_URL = "https://www.jjsou.com";
var SEARCH_URL = "https://duanjutv.top/api/other/web_search";
var ID_PREFIX = "jjsou:";
var SEARCH_TIMEOUT_MS = 15e3;
var LOCAL_SEARCH_TIMEOUT_MS = 5e3;
var LOCAL_PAGINATION_TTL_MS = 5 * 60 * 1e3;
var MAX_LOCAL_SEARCHES = 30;
var localPaginationCache = new Map();
var MAX_RESULTS_PER_PAN = 20;
var MAX_STREAM_BYTES = 1024 * 1024;
var PANS = [
  { type: 0, key: "quark", name: "夸克", host: "pan.quark.cn" },
  { type: 2, key: "baidu", name: "百度", host: "pan.baidu.com" },
  { type: 3, key: "uc", name: "UC", host: "drive.uc.cn" }
];
var HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36",
  Referer: `${BASE_URL}/`
};
var NON_VIDEO_TITLE = /\.(?:mp3|flac|wav|epub|pdf|mobi|azw3)(?:\b|$)|[【\[](?:音乐|小说|电子书|有声书|教材|题库|游戏|FLAC|MP3)[】\]]/i;
function shareUrl(value, pan) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === pan.host && !url.port && !url.username && !url.password && /^\/s\/[^/]+/.test(url.pathname) ? url.href : "";
  } catch (_) {
    return "";
  }
}
function resourceItem(item, pan) {
  const title = typeof item?.title === "string" ? item.title.replace(/\s+/g, " ").trim() : "";
  let url = typeof item?.url === "string" ? item.url.trim() : "";
  if (!title || title.length > 1e3 || !url || url.length > 4096) return null;
  if (NON_VIDEO_TITLE.test(title)) return null;
  if (!shareUrl(url, pan) && !/^[A-Za-z0-9+/]+={0,2}$/.test(url)) return null;
  if (pan.key === "baidu" && item.code && shareUrl(url, pan)) {
    const share = new URL(url);
    if (!share.searchParams.has("pwd")) share.searchParams.set("pwd", String(item.code));
    url = share.href;
  }
  return { kind: "share", type: pan.type, title, url };
}
function encodeId(resource) {
  return ID_PREFIX + Buffer.from(JSON.stringify(resource), "utf8").toString("base64url");
}
function decodeId(id) {
  if (typeof id !== "string" || !id.startsWith(ID_PREFIX) || id.length > 16384) return null;
  try {
    const value = JSON.parse(Buffer.from(id.slice(ID_PREFIX.length), "base64url").toString("utf8"));
    const pan = PANS.find((item) => item.type === value?.type);
    return pan && value.kind === "share" ? resourceItem(value, pan) : null;
  } catch (_) {
    return null;
  }
}
function toVod(resource) {
  const pan = PANS.find((item) => item.type === resource.type);
  return {
    vod_id: encodeId(resource),
    vod_name: resource.title,
    vod_pic: getPanInfos().find((item) => item.key === pan.key)?.pic || "",
    vod_remarks: pan.name
  };
}
async function readLocalPage(keyword, page, pans, timeoutMs) {
  const suffix = page > 1 ? `-${page}` : "";
  const response = await req_default.get(`${BASE_URL}/s/${encodeURIComponent(keyword)}${suffix}.html`, {
    headers: HEADERS,
    timeout: timeoutMs,
    signal: AbortSignal.timeout(timeoutMs),
    maxContentLength: 2 * MAX_STREAM_BYTES
  });
  const html = String(response.data || "");
  const match = /\bvar\s+jsonData\s*=\s*/.exec(html);
  if (!match) return null;
  const literal = parseExpressionAt(html, match.index + match[0].length, { ecmaVersion: "latest" });
  if (literal.type !== "Literal" || typeof literal.value !== "string") return null;
  const items = JSON.parse(literal.value.replace(/[\x00-\x1F\x7F]/g, ""));
  if (!Array.isArray(items)) return null;
  const resources = new Map();
  for (const item of items) {
    const pan = pans.find((pan2) => shareUrl(item?.url, pan2));
    const resource = pan && resourceItem(item, pan);
    if (resource && !resources.has(resource.url)) resources.set(resource.url, resource);
  }
  const total = Number(html.match(/:total\s*=\s*["'](\d+)["']/)?.[1]) || items.length;
  const limit = Number(html.match(/:default-page-size\s*=\s*["'](\d+)["']/)?.[1]) || 10;
  return { page, pagecount: Math.max(1, Math.ceil(total / limit)), total, list: [...resources.values()].map(toVod) };
}
async function searchLocal(keyword, page, pans, deadline) {
  const key = JSON.stringify([keyword, pans.map((pan) => pan.key)]);
  let state = localPaginationCache.get(key);
  if (!state || state.expiresAt <= Date.now()) {
    state = { starts: new Map([[1, 1]]), lastPage: null, total: 0, expiresAt: Date.now() + LOCAL_PAGINATION_TTL_MS };
    localPaginationCache.delete(key);
    localPaginationCache.set(key, state);
    if (localPaginationCache.size > MAX_LOCAL_SEARCHES) localPaginationCache.delete(localPaginationCache.keys().next().value);
  }
  const empty = () => ({ page, pagecount: Math.max(1, state.lastPage || 1), total: state.total, list: [] });
  if (state.lastPage !== null && page > state.lastPage) return empty();
  let visiblePage = 1;
  for (const knownPage of state.starts.keys()) {
    if (knownPage <= page && knownPage > visiblePage) visiblePage = knownPage;
  }
  let upstreamPage = state.starts.get(visiblePage);
  for (; ; ) {
    const timeoutMs = Math.min(LOCAL_SEARCH_TIMEOUT_MS, deadline - Date.now());
    if (timeoutMs <= 0) throw Object.assign(new Error("本地搜索超时"), { code: "ETIMEDOUT" });
    const local = await readLocalPage(keyword, upstreamPage, pans, timeoutMs);
    if (!local) return null;
    state.total = local.total;
    const last = upstreamPage >= local.pagecount;
    if (last) state.lastPage = visiblePage - (local.list.length ? 0 : 1);
    if (local.list.length) {
      state.starts.set(visiblePage, upstreamPage);
      state.starts.set(visiblePage + 1, upstreamPage + 1);
      if (visiblePage === page) {
        return { ...local, page, pagecount: state.lastPage ?? page + local.pagecount - upstreamPage };
      }
      visiblePage++;
    }
    if (last) return empty();
    upstreamPage++;
  }
}
async function searchPan(keyword, pan, timeoutMs) {
  const items = new Map();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let stream;
  const addEvent = (block) => {
    const data = block.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).replace(/^ /, "")).join("\n");
    if (data.trim() === "[DONE]") return true;
    try {
      const resource = resourceItem(JSON.parse(data), pan);
      if (resource) items.set(resource.url, resource);
    } catch (_) {
    }
    return items.size >= MAX_RESULTS_PER_PAN;
  };
  try {
    const response = await req_default.get(SEARCH_URL, {
      params: { title: keyword, is_type: pan.type },
      headers: { ...HEADERS, Accept: "text/event-stream" },
      responseType: "stream",
      timeout: timeoutMs,
      signal: controller.signal
    });
    stream = response.data;
    stream.setEncoding("utf8");
    let buffer = "";
    let bytes = 0;
    for await (const chunk of stream) {
      bytes += Buffer.byteLength(chunk);
      if (bytes > MAX_STREAM_BYTES) break;
      buffer += chunk;
      let boundary;
      while (boundary = /\r?\n\r?\n/.exec(buffer)) {
        const block = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        if (addEvent(block)) return [...items.values()];
      }
    }
    if (buffer) addEvent(buffer);
  } catch (error) {
    if (!controller.signal.aborted) {
      console.warn("[jjsou][search]", pan.key, error.response?.status || error.code || "upstream_error");
    }
  } finally {
    clearTimeout(timer);
    stream?.destroy();
    controller.abort();
  }
  return [...items.values()];
}
async function home() {
  return { class: [], filters: {} };
}
async function category() {
  return { page: 1, pagecount: 1, list: [] };
}
async function search(inReq) {
  const started = Date.now();
  const page = Math.max(1, Number.parseInt(inReq.body?.page, 10) || 1);
  const keyword = String(inReq.body?.wd || "").trim();
  if (!keyword) return { page, pagecount: 1, list: [] };
  const pans = PANS.filter((pan) => !globalThis.getPanEnabled || globalThis.getPanEnabled(pan.key));
  if (!pans.length) return { page, pagecount: 1, list: [] };
  try {
    const local = await searchLocal(keyword, page, pans, started + SEARCH_TIMEOUT_MS);
    if (local && (local.list.length || page > 1)) return local;
  } catch (error) {
    console.warn("[jjsou][local-search]", error.response?.status || error.code || "upstream_error");
  }
  if (page > 1) return { page, pagecount: 1, list: [] };
  const remainingMs = Math.max(1, SEARCH_TIMEOUT_MS - (Date.now() - started));
  const results = await Promise.all(pans.map((pan) => searchPan(keyword, pan, remainingMs)));
  const list = results.flat().map(toVod);
  return { page: 1, pagecount: 1, total: list.length, list };
}
async function resolveShare(resource, pan) {
  const direct = shareUrl(resource.url, pan);
  if (direct) return direct;
  const response = await req_default.post(`${BASE_URL}/api/other/save_url`, {
    url: encodeURIComponent(resource.url),
    title: resource.title
  }, { headers: HEADERS, timeout: 15e3 });
  const url = shareUrl(response.data?.data?.url, pan);
  if (Number(response.data?.code) !== 200 || !url) throw new Error("分享链接暂不可用，请稍后重试");
  return url;
}
async function detail(inReq) {
  const ids = Array.isArray(inReq.body?.id) ? inReq.body.id : [inReq.body?.id];
  const list = [];
  for (const id of ids) {
    const resource = decodeId(id);
    if (!resource) continue;
    const pan = PANS.find((item) => item.type === resource.type);
    const vod = { ...toVod(resource), vod_play_from: "", vod_play_url: "" };
    try {
      const url = await resolveShare(resource, pan);
      vod.vod_links = [{ name: pan.name, url }];
      const parsed = await panDetail(url, inReq);
      if (parsed?.froms && parsed?.urls) {
        vod.vod_play_from = parsed.froms;
        vod.vod_play_url = parsed.urls;
        vod.vod_links = parsed.links?.length ? parsed.links : vod.vod_links;
      } else {
        vod.vod_content = "未找到可播放视频，请检查分享是否有效及对应网盘配置。";
      }
    } catch (error) {
      console.warn("[jjsou][detail]", pan.key, error.response?.status || error.code || "upstream_error");
      vod.vod_content = "资源解析失败，请稍后重试并检查对应网盘配置。";
    }
    list.push(vod);
  }
  return { list };
}
var jjsou_default = {
  meta: { key: "jjsou", name: "JJ搜", type: 3 },
  api: async (fastify) => {
    fastify.post("/init", init);
    fastify.post("/home", home);
    fastify.post("/category", category);
    fastify.post("/search", search);
    fastify.post("/detail", detail);
    fastify.post("/play", play);
    fastify.get("/proxy/:site/:what/:flag/:shareId/:fileId/:end", proxy);
  },
  check: async () => BASE_URL
};
module.exports = jjsou_default;
  return module.exports;
})();

module.exports = __wrapSite(__site);
runner.run(module.exports);
