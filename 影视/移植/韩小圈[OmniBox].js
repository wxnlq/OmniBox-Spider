/**
 * 韩小圈（key: hanxiaoquan）
 * OmniBox JavaScript 源：新建 JavaScript 类型源后整文件贴入。
 * 由 tools/gen-omnibox-from-vendor.js 从 vendor/spiders/韩小圈.js 生成，改站请改 vendor 原文件后重新生成。
 * 可选环境变量：HANXIAOQUAN_URLS=地址1,地址2（覆盖站点默认地址）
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
var url = "https://hanxiaoquan.hanju.workers.dev";
var ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36";
var classes = [
  { type_id: "0", type_name: "韩剧" },
  { type_id: "1", type_name: "韩影" },
  { type_id: "2", type_name: "日韩综" },
  { type_id: "3", type_name: "日韩漫" },
  { type_id: "100", type_name: "热门" }
];
function trimTrailingSlash(value) {
  return String(value || "").replace(/\/+$/, "");
}
function normalizeText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}
function safeUrl(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  if (text.startsWith("//")) return "https:" + text;
  if (/^https?:\/\//i.test(text)) return text;
  return trimTrailingSlash(url) + (text.startsWith("/") ? text : "/" + text);
}
function headers() {
  const baseUrl = trimTrailingSlash(url);
  return {
    "User-Agent": ua,
    Accept: "application/json, text/plain, */*",
    "Content-Type": "application/json",
    Origin: baseUrl,
    Referer: baseUrl + "/"
  };
}
async function requestApi(path, data, timeout = 3e4) {
  const resp = await req_default(trimTrailingSlash(url) + path, {
    method: "post",
    headers: headers(),
    data: data || {},
    timeout,
    responseType: "json"
  });
  return typeof resp.data === "string" ? JSON.parse(resp.data) : resp.data || {};
}
function buildListItem(item) {
  return {
    vod_id: String(item?.vod_id || ""),
    vod_name: normalizeText(item?.vod_name),
    vod_pic: safeUrl(item?.vod_pic),
    vod_remarks: normalizeText(item?.vod_remarks || item?.vod_class),
    vod_year: normalizeText(item?.vod_year),
    vod_director: normalizeText(item?.vod_director),
    vod_actor: normalizeText(item?.vod_actor),
    vod_content: normalizeText(item?.vod_content)
  };
}
function normalizeSearchKey(value) {
  return String(value || "").toLowerCase().replace(/\s+/g, "").replace(/[·•・\-—_:：,，.。'"“”‘’!?！？()（）\[\]【】]/g, "");
}
function searchTitle(value) {
  return normalizeText(value).replace(/^(.+?)\s*(?:\((?:19|20)\d{2}\)|（(?:19|20)\d{2}）)$/, "$1").trim();
}
function scoreSearchItem(item, keyword) {
  const query = normalizeSearchKey(searchTitle(keyword));
  const name = normalizeSearchKey(item?.vod_name);
  const remarks = normalizeSearchKey(item?.vod_remarks);
  const actor = normalizeSearchKey(item?.vod_actor);
  const director = normalizeSearchKey(item?.vod_director);
  const content = normalizeSearchKey(item?.vod_content);
  if (!query) return 0;
  if (name === query) return 1e4;
  if (name.startsWith(query)) return 8e3 - name.length;
  if (name.includes(query)) return 6e3 - name.indexOf(query);
  if (remarks.includes(query)) return 2500 - remarks.indexOf(query);
  if (actor.includes(query)) return 1800 - actor.indexOf(query);
  if (director.includes(query)) return 1500 - director.indexOf(query);
  if (content.includes(query)) return 500 - content.indexOf(query);
  return 0;
}
function collectSearchItems(raw, keyword, existedIds) {
  const list = [];
  const items = Array.isArray(raw) ? raw : [];
  for (const item of items) {
    const video = buildListItem(item);
    if (!video.vod_id || !video.vod_name || existedIds[video.vod_id]) continue;
    const score = scoreSearchItem(video, keyword);
    if (score <= 0) continue;
    existedIds[video.vod_id] = true;
    video._searchScore = score;
    list.push(video);
  }
  return list;
}
function buildDetail(vod) {
  const video = buildListItem(vod);
  video.type_name = normalizeText(vod?.vod_class);
  video.vod_area = normalizeText(vod?.vod_area) || "韩国";
  const episodes = Array.isArray(vod?.vod_play_url) ? vod.vod_play_url : [];
  const playUrls = episodes.map((episode, index) => {
    const name = normalizeText(episode?.t || episode?.name) || "第" + (index + 1) + "集";
    const playUrl = String(episode?.u || episode?.url || "").trim();
    return playUrl ? name + "$" + playUrl : "";
  }).filter(Boolean).join("#");
  video.vod_play_from = playUrls ? "默认线路" : "";
  video.vod_play_url = playUrls;
  return video;
}
function toPageCount(data, page, list) {
  const pageCount = Number(data?.pagecount || data?.pageCount || data?.totalPage || 0);
  if (Number.isFinite(pageCount) && pageCount > 0) return pageCount;
  return list.length > 0 ? page + 1 : page;
}
async function init(_inReq, _outResp) {
  return {};
}
async function home(_inReq, _outResp) {
  return { class: classes };
}
async function category(inReq, _outResp) {
  const categoryId = String(inReq.body?.id || "0");
  let page = Number.parseInt(inReq.body?.page || 1, 10);
  if (!page || page < 1) page = 1;
  const data = await requestApi("/api/list", { c_id: categoryId, page: String(page) });
  const list = (Array.isArray(data?.data) ? data.data : []).map(buildListItem).filter((item) => item.vod_id && item.vod_name);
  return {
    page,
    pagecount: toPageCount(data, page, list),
    total: data?.total || list.length,
    list
  };
}
async function detail(inReq, _outResp) {
  const ids = !Array.isArray(inReq.body?.id) ? [inReq.body?.id] : inReq.body.id;
  const videos = [];
  for (const id of ids) {
    const vodId = String(id || "").trim();
    if (!vodId) continue;
    const data = await requestApi("/api/detail", { b_id: vodId });
    if (data?.data) videos.push(buildDetail(data.data));
  }
  return { list: videos };
}
async function play(inReq, _outResp) {
  const playUrl = String(inReq.body?.id || "").trim();
  if (!playUrl) return { parse: 1, url: "" };
  return {
    parse: 0,
    url: playUrl,
    header: headers()
  };
}
async function search(inReq, _outResp) {
  const keyword = normalizeText(inReq.body?.wd);
  let page = Number.parseInt(inReq.body?.page || 1, 10);
  if (!page || page < 1) page = 1;
  if (!keyword) return { page, pagecount: page, list: [] };
  const apiKeyword = searchTitle(keyword);
  const existedIds = {};
  const list = [];
  const maxScanPage = page === 1 ? 5 : page;
  for (let currentPage = page; currentPage <= maxScanPage; currentPage++) {
    const data = await requestApi("/api/search", { keyword: apiKeyword, page: String(currentPage) }, 6e4);
    const pageList = collectSearchItems(data?.data, keyword, existedIds);
    list.push(...pageList);
    if (!Array.isArray(data?.data) || data.data.length < 20) break;
    if (page > 1) break;
  }
  list.sort((left, right) => {
    const diff = Number(right._searchScore || 0) - Number(left._searchScore || 0);
    if (diff !== 0) return diff;
    return left.vod_name.localeCompare(right.vod_name, "zh-CN");
  });
  list.forEach((item) => {
    delete item._searchScore;
  });
  return {
    page,
    pagecount: list.length > 0 ? page + 1 : page,
    list
  };
}
var hanxiaoquan_default = {
  meta: {
    key: "hanxiaoquan",
    name: "韩小圈",
    type: 3
  },
  api: async (fastify) => {
    fastify.post("/init", init);
    fastify.post("/home", home);
    fastify.post("/category", category);
    fastify.post("/detail", detail);
    fastify.post("/play", play);
    fastify.post("/search", search);
  }
};
module.exports = hanxiaoquan_default;
  return module.exports;
})();

module.exports = __wrapSite(__site);
runner.run(module.exports);
