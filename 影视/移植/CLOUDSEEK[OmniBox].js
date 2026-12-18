/**
 * CLOUDSEEK（key: cloudseekr）
 * OmniBox JavaScript 源：新建 JavaScript 类型源后整文件贴入。
 * 由 tools/gen-omnibox-from-vendor.js 从 vendor/spiders/CLOUDSEEK.js 生成，改站请改 vendor 原文件后重新生成。
 * 可选环境变量：CLOUDSEEKR_URLS=地址1,地址2（覆盖站点默认地址）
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
const { randomBytes } = __requireShim("node:crypto");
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
const { detail: panDetail, init: panInit, play: panPlay, proxy } = __requireShim("@catpaw/pan");
var DEFAULT_URL = "https://vidsite.cloudseekr.com";
function normalizeUrl(value) {
  let text2 = String(value || "").trim();
  if (!text2) return DEFAULT_URL;
  if (!/^https?:\/\//i.test(text2)) text2 = `https://${text2}`;
  try {
    const url = new URL(text2);
    return ["http:", "https:"].includes(url.protocol) && url.hostname ? url.origin : DEFAULT_URL;
  } catch {
    return DEFAULT_URL;
  }
}
var getUrlCache = async (server) => {
  const obj = await server.db.getObjectDefault("/cloudseekr", {});
  return normalizeUrl(obj?.url || DEFAULT_URL);
};
var PAGE_SIZE = 12;
var SEARCH_PAGE_SIZE = 10;
var FINGERPRINT = randomBytes(16).toString("hex");
var visitorHost = "";
var visitorPromise = null;
var visitorPromiseHost = "";
function text(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}
function asArray(value) {
  return Array.isArray(value) ? value : [];
}
function pageNumber(value) {
  return Math.max(Number.parseInt(value, 10) || 1, 1);
}
function categoryId(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}
async function postApi(path, data = {}, host) {
  const response = await req_default.post(`${host}${path}`, data, {
    headers: {
      Accept: "application/json, text/plain, */*",
      "Content-Type": "application/json",
      Referer: `${host}/vid/pc/`
    }
  });
  const body = response.data || {};
  if (body.code !== "000000") {
    throw new Error(text(body.message) || `CloudSeekr 接口返回 ${body.code || "未知错误"}`);
  }
  return body.data;
}
async function ensureVisitor(host) {
  if (visitorHost === host) return;
  if (!visitorPromise || visitorPromiseHost !== host) {
    visitorPromiseHost = host;
    const promise = postApi("/vidsite/vs/addAccessRecord", {
      fprint: FINGERPRINT,
      deviceType: 2
    }, host).then(() => {
      if (visitorPromise === promise) visitorHost = host;
    }).finally(() => {
      if (visitorPromise === promise) {
        visitorPromise = null;
        visitorPromiseHost = "";
      }
    });
    visitorPromise = promise;
  }
  await visitorPromise;
}
function filterValues(items) {
  return [
    { n: "全部", v: "0" },
    ...asArray(items).map((item) => ({ n: text(item.name), v: String(item.id ?? "") })).filter((item) => item.n && item.v)
  ];
}
function buildFilters(categoryData) {
  const groups = [
    { key: "time", items: categoryData?.timeCate },
    { key: "type", items: categoryData?.typeCate },
    { key: "region", items: categoryData?.regionCate }
  ];
  return groups.filter((group) => asArray(group.items).length > 0).map((group) => ({
    key: group.key,
    name: "",
    init: "0",
    value: filterValues(group.items)
  }));
}
function vodItem(item = {}) {
  return {
    vod_id: String(item.id ?? ""),
    vod_name: text(item.title),
    vod_pic: text(item.appCoverUrl || item.pcCoverUrl),
    vod_remarks: item.score == null ? "" : `${item.score}分`
  };
}
function pageResult(data, page, limit) {
  const list = asArray(data?.list).map(vodItem).filter((item) => item.vod_id && item.vod_name);
  return {
    page,
    pagecount: Math.max(Number(data?.pages) || 1, 1),
    limit: Number(data?.pageSize) || limit,
    total: Number(data?.total) || list.length,
    list
  };
}
async function init(inReq, outResp) {
  await panInit(inReq, outResp);
  try {
    await ensureVisitor(await getUrlCache(inReq.server));
  } catch (error) {
    console.warn("[cloudseekr][init]", error.message || error);
  }
  return {};
}
async function home(inReq, _outResp) {
  try {
    const host = await getUrlCache(inReq.server);
    await ensureVisitor(host);
    const columns = asArray(await postApi("/vidsite/vs/qryColumn", { fprint: FINGERPRINT }, host));
    const classes = columns.map((item) => ({ type_id: String(item.id ?? ""), type_name: text(item.name) })).filter((item) => item.type_id && item.type_name);
    const settled = await Promise.allSettled(
      classes.map((item) => postApi("/vidsite/vs/qryColumnCategory", { columnId: Number(item.type_id) }, host))
    );
    const filters = {};
    settled.forEach((result, index) => {
      if (result.status !== "fulfilled") return;
      const groups = buildFilters(result.value);
      if (groups.length) filters[classes[index].type_id] = groups;
    });
    return { class: classes, filters };
  } catch (error) {
    console.error("[cloudseekr][home]", error.message || error);
    return { class: [], filters: {} };
  }
}
async function category(inReq, _outResp) {
  const page = pageNumber(inReq.body?.page);
  try {
    const host = await getUrlCache(inReq.server);
    const filters = inReq.body?.filters || inReq.body?.extend || {};
    const data = await postApi("/vidsite/vs/qryPageColumnVideo", {
      columnId: categoryId(inReq.body?.id),
      cateIdList: [categoryId(filters.time), categoryId(filters.type), categoryId(filters.region)],
      pageIndex: page,
      pageSize: PAGE_SIZE
    }, host);
    return pageResult(data, page, PAGE_SIZE);
  } catch (error) {
    console.error("[cloudseekr][category]", error.message || error);
    return { page, pagecount: 1, limit: PAGE_SIZE, total: 0, list: [] };
  }
}
async function detail(inReq, _outResp) {
  try {
    const host = await getUrlCache(inReq.server);
    await ensureVisitor(host);
    const rawId = Array.isArray(inReq.body?.id) ? inReq.body.id[0] : inReq.body?.id;
    const id = categoryId(rawId);
    if (!id) return { list: [] };
    const data = await postApi("/vidsite/vs/qryVideoDetail", {
      videoId: id,
      fprint: FINGERPRINT
    }, host);
    if (!data) return { list: [] };
    const categories = asArray(data.cateNameList).map(text).filter(Boolean);
    const vod = {
      vod_id: String(data.id ?? id),
      vod_name: text(data.title),
      vod_pic: text(data.appCoverUrl || data.pcCoverUrl),
      vod_year: categories.find((item) => /^\d{4}$/.test(item)) || "",
      type_name: categories.join("/"),
      vod_actor: text(data.actor),
      vod_director: text(data.director),
      vod_remarks: data.score == null ? "" : `${data.score}分`,
      vod_content: text(data.remark)
    };
    const resourceUrl = text(data.resUrl);
    if (resourceUrl) {
      let parsed = null;
      try {
        parsed = await panDetail(resourceUrl, inReq);
      } catch (error) {
        console.warn("[cloudseekr][pan-detail]", error.message || error);
      }
      if (parsed?.froms && parsed?.urls) {
        vod.vod_play_from = parsed.froms;
        vod.vod_play_url = parsed.urls;
      }
      vod.vod_links = asArray(parsed?.links).length ? parsed.links : [{ name: "资源地址", url: resourceUrl }];
    }
    return { list: [vod] };
  } catch (error) {
    console.error("[cloudseekr][detail]", error.message || error);
    return { list: [] };
  }
}
async function play(inReq, outResp) {
  return await panPlay(inReq, outResp);
}
async function search(inReq, _outResp) {
  const page = pageNumber(inReq.body?.page);
  const keyword = text(inReq.body?.wd);
  if (!keyword) return { page, pagecount: 1, limit: SEARCH_PAGE_SIZE, total: 0, list: [] };
  try {
    const host = await getUrlCache(inReq.server);
    const data = await postApi("/vidsite/vs/qryPageColumnVideo", {
      columnId: 0,
      cateIdList: [0, 0, 0],
      pageIndex: page,
      pageSize: SEARCH_PAGE_SIZE,
      searchKey: keyword
    }, host);
    return pageResult(data, page, SEARCH_PAGE_SIZE);
  } catch (error) {
    console.error("[cloudseekr][search]", error.message || error);
    return { page, pagecount: 1, limit: SEARCH_PAGE_SIZE, total: 0, list: [] };
  }
}
var cloudseekr_default = {
  meta: {
    key: "cloudseekr",
    name: "CLOUDSEEK",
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
module.exports = cloudseekr_default;
  return module.exports;
})();

module.exports = __wrapSite(__site);
runner.run(module.exports);
