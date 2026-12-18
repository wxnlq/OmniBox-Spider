/**
 * PanSou（key: pansou）
 * OmniBox JavaScript 源：新建 JavaScript 类型源后整文件贴入。
 * 由 tools/gen-omnibox-from-vendor.js 从 vendor/spiders/PanSou.js 生成，改站请改 vendor 原文件后重新生成。
 * 可选环境变量：PANSOU_URLS=地址1,地址2（覆盖站点默认地址）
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
const axios = (() => { const m = __requireShim("axios"); return m && m.default ? m.default : m; })();
const { init: _init, detail: _detail, proxy, play, getPanInfos } = __requireShim("@catpaw/pan");
var getCache = async (server, key, defaultValue) => {
  const obj = await server.db.getObjectDefault(`/pansou`, {});
  return obj?.[key] || server.config.pansou?.[key] || defaultValue;
};
var getUrlCache = async (server) => {
  return getCache(server, "url", "https://so.111651.xyz");
};
var getChannelsCache = async (server) => {
  const value = await getCache(server, "channels", "");
  if (!value) return [];
  return value.split(",").map((s) => s.trim()).filter((s) => s);
};
var getPluginsCache = async (server) => {
  const value = await getCache(server, "plugins", "");
  if (!value) return [];
  return value.split(",").map((s) => s.trim()).filter((s) => s);
};
var getCloudTypesCache = async (server) => {
  const value = await getCache(server, "cloudTypes", "");
  if (!value) return [];
  return value.split(",").map((s) => s.trim()).filter((s) => s);
};
var vodNameCache = {};
var GROUP_ID_PREFIX = "pansou_group@@@";
var SEARCH_RESULT_CACHE_TTL_MS = 5 * 60 * 1e3;
var SEARCH_RESULT_CACHE_MAX_SIZE = 30;
var searchResultCache = new Map();
var PANSOU_CLOUD_TYPE_ALIASES = {
  ali: "aliyun",
  aliyun: "aliyun",
  alipan: "aliyun",
  a189: "tianyi",
  189: "tianyi",
  tianyi: "tianyi",
  yidong: "mobile",
  mobile: "mobile",
  a139: "mobile",
  cmcc: "mobile",
  "123": "123",
  pan123: "123",
  "123pan": "123",
  a115: "115",
  pan115: "115",
  thunder: "xunlei",
  guangyapan: "guangya"
};
var LOCAL_PAN_KEY_BY_CLOUD_TYPE = {
  aliyun: "ali",
  mobile: "yidong",
  "123": "123",
  "115": "115",
  guangya: "guangyapan"
};
function normalizePansouCloudType(value) {
  const raw = String(value || "").trim().toLowerCase();
  return PANSOU_CLOUD_TYPE_ALIASES[raw] || raw;
}
function normalizePansouCloudTypes(values) {
  return [...new Set((values || []).map(normalizePansouCloudType).filter(Boolean))];
}
function encodeGroupId(cloudType, keyword, searchToken = "") {
  const parts = [cloudType, keyword, searchToken].map((value) => encodeURIComponent(value || ""));
  return `${GROUP_ID_PREFIX}${parts.join("@@@")}`;
}
function decodeGroupId(value) {
  const id = String(value || "").trim();
  if (!id) return null;
  if (id.startsWith(GROUP_ID_PREFIX)) {
    const parts = id.slice(GROUP_ID_PREFIX.length).split("@@@");
    if (parts.length < 2) return null;
    return {
      cloudType: decodeURIComponent(parts[0] || ""),
      keyword: decodeURIComponent(parts[1] || ""),
      searchToken: decodeURIComponent(parts[2] || "")
    };
  }
  return null;
}
function getPanInfoByCloudType(cloudType) {
  const normalized = normalizePansouCloudType(cloudType);
  const localType = LOCAL_PAN_KEY_BY_CLOUD_TYPE[normalized] || normalized;
  return getPanInfos().find((pan) => pan.key === localType || normalizePansouCloudType(pan.key) === normalized);
}
function getItemUrl(item) {
  return String(item?.url || item?.URL || "").replace(/\s+/g, "");
}
function getDisplayPanInfo(cloudType, panInfo = null) {
  const normalized = normalizePansouCloudType(cloudType);
  const localPanInfo = panInfo || getPanInfoByCloudType(normalized);
  return {
    key: normalized,
    name: localPanInfo?.name || normalized,
    pic: localPanInfo?.pic || ""
  };
}
async function getPansouSearchContext(server) {
  return {
    apiUrl: await getUrlCache(server),
    channels: await getChannelsCache(server),
    plugins: await getPluginsCache(server),
    cloudTypes: await getCloudTypesCache(server)
  };
}
function buildPansouRequestBody(wd, context, targetCloudType = "") {
  const requestBody = { kw: wd };
  if (context.channels.length > 0) requestBody.channels = context.channels;
  if (context.plugins.length > 0) requestBody.plugins = context.plugins;
  if (targetCloudType) {
    requestBody.cloud_types = normalizePansouCloudTypes([targetCloudType]);
  } else if (context.cloudTypes.length > 0) {
    requestBody.cloud_types = normalizePansouCloudTypes(context.cloudTypes);
  }
  return requestBody;
}
function createSearchResultCacheKey() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}
function getCachedSearchResult(cacheKey) {
  const cached = searchResultCache.get(cacheKey);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    searchResultCache.delete(cacheKey);
    return null;
  }
  return cached.mergedByType;
}
function setCachedSearchResult(mergedByType) {
  if (!mergedByType || typeof mergedByType !== "object") return "";
  const cacheKey = createSearchResultCacheKey();
  searchResultCache.set(cacheKey, {
    mergedByType,
    expiresAt: Date.now() + SEARCH_RESULT_CACHE_TTL_MS
  });
  while (searchResultCache.size > SEARCH_RESULT_CACHE_MAX_SIZE) {
    const oldestKey = searchResultCache.keys().next().value;
    searchResultCache.delete(oldestKey);
  }
  return cacheKey;
}
function parseSource(source) {
  if (!source) return null;
  if (source.startsWith("tg:")) {
    return source.substring(3);
  } else if (source.startsWith("plugin:")) {
    return source.substring(7);
  }
  return source;
}
function cleanTitle(title) {
  if (!title) return "";
  return title.replace(/^(名称[：:])/, "").replace(/\s+/g, " ").trim();
}
function parseAPIResults(mergedByType, searchWord, targetCloudType = "") {
  const normalizedTarget = normalizePansouCloudType(targetCloudType);
  const messageMap = new Map();
  for (const [cloudType, items] of Object.entries(mergedByType)) {
    if (normalizedTarget && normalizePansouCloudType(cloudType) !== normalizedTarget) continue;
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      const cleanLink = getItemUrl(item);
      if (!cleanLink) continue;
      const panInfo = getPanInfos().find((pan) => pan.validator(cleanLink));
      if (!panInfo) continue;
      const displayPanInfo = getDisplayPanInfo(cloudType, panInfo);
      const hasRealImage = item.images && Array.isArray(item.images) && item.images.length > 0;
      const picUrl = hasRealImage ? item.images[0] : displayPanInfo.pic;
      const messageKey = hasRealImage ? picUrl : cleanLink;
      if (!messageMap.has(messageKey)) {
        messageMap.set(messageKey, {
          links: [],
          panInfos: [],
          sources: [],
          pic: picUrl,
          title: cleanTitle(item.note || searchWord)
        });
      }
      const entry = messageMap.get(messageKey);
      if (!entry.links.includes(cleanLink)) {
        entry.links.push(cleanLink);
        entry.panInfos.push(displayPanInfo);
        if (item.source) {
          const sourceInfo = parseSource(item.source);
          if (sourceInfo && !entry.sources.includes(sourceInfo)) {
            entry.sources.push(sourceInfo);
          }
        }
      }
    }
  }
  const videoList = [];
  for (const [, entry] of messageMap.entries()) {
    const panNames = [...new Set(entry.panInfos.map((p) => p.name))].join("/");
    const sourceStr = entry.sources.length > 0 ? `:${entry.sources[0]}` : "";
    videoList.push({
      vod_id: entry.links.join("|"),
      vod_name: entry.title,
      vod_pic: entry.pic,
      vod_remarks: `${panNames}${sourceStr}`
    });
  }
  return videoList;
}
function parseGroupedResults(mergedByType, searchWord, searchToken = "") {
  const groupMap = new Map();
  for (const [cloudType, items] of Object.entries(mergedByType || {})) {
    if (!Array.isArray(items)) continue;
    const requestCloudType = String(cloudType || "").trim();
    const groupCloudType = normalizePansouCloudType(requestCloudType);
    if (!groupCloudType) continue;
    const groupPanInfo = getPanInfoByCloudType(groupCloudType);
    if (!groupPanInfo) continue;
    const displayPanInfo = getDisplayPanInfo(groupCloudType, groupPanInfo);
    for (const item of items) {
      const cleanLink = getItemUrl(item);
      if (!cleanLink) continue;
      if (!groupMap.has(groupCloudType)) {
        groupMap.set(groupCloudType, {
          cloudType: groupCloudType,
          requestCloudType: requestCloudType || groupCloudType,
          name: displayPanInfo.name,
          pic: displayPanInfo.pic,
          links: new Set()
        });
      }
      groupMap.get(groupCloudType).links.add(cleanLink);
    }
  }
  return [...groupMap.values()].map((group) => {
    const vodId = encodeGroupId(group.requestCloudType, searchWord, searchToken);
    return {
      vod_id: vodId,
      vod_name: group.name || group.cloudType,
      vod_pic: group.pic || "",
      vod_remarks: `${group.links.size}条结果`,
      vod_tag: "folder",
      type_id: "pan_category",
      type_name: "网盘分类",
      panType: group.cloudType,
      cate: { id: vodId, name: group.name || group.cloudType }
    };
  });
}
async function requestPansouSearch(server, wd, targetCloudType = "", context = null) {
  context = context || await getPansouSearchContext(server);
  const requestBody = buildPansouRequestBody(wd, context, targetCloudType);
  return axios.post(`${context.apiUrl}/api/search`, requestBody);
}
function cacheVodNames(videoList) {
  videoList.forEach((v) => {
    if (v.vod_name && v.vod_id) {
      vodNameCache[v.vod_id] = v.vod_name;
    }
  });
}
async function init(inReq, _outResp) {
  await _init(inReq, _outResp);
  return {};
}
async function home(_inReq, _outResp) {
  return {
    class: []
  };
}
async function category(inReq, _outResp) {
  const group = decodeGroupId(inReq.body?.id || inReq.body?.type_id || inReq.body?.categoryId);
  if (group?.cloudType && group?.keyword) {
    return searchSpecificPan(inReq, group.keyword, group.cloudType, group.searchToken);
  }
  return {
    page: 1,
    pagecount: 1,
    list: []
  };
}
async function detail(inReq, _outResp) {
  const ids = !Array.isArray(inReq.body.id) ? [inReq.body.id] : inReq.body.id;
  const videos = [];
  for (const id of ids) {
    if (decodeGroupId(id)) continue;
    const links = id.includes("|") ? id.split("|") : [id];
    const vodFromUrl = await _detail(links, inReq);
    const vod = {};
    vod.vod_name = vodNameCache[id] || "";
    if (vodFromUrl) {
      vod.vod_play_from = vodFromUrl.froms;
      vod.vod_play_url = vodFromUrl.urls;
      vod.vod_links = vodFromUrl.links;
    }
    videos.push(vod);
  }
  return {
    list: videos
  };
}
async function searchSpecificPan(inReq, wd, cloudType, searchToken = "") {
  try {
    const keyword = String(wd || "").trim();
    const page = parseInt(inReq.body?.page || "1", 10) || 1;
    if (!keyword) {
      return {
        page,
        pagecount: 1,
        list: []
      };
    }
    if (page > 1) {
      return {
        page,
        pagecount: 1,
        list: []
      };
    }
    const context = await getPansouSearchContext(inReq.server);
    let mergedByType = searchToken ? getCachedSearchResult(searchToken) : null;
    if (!mergedByType) {
      const res = await requestPansouSearch(inReq.server, keyword, cloudType, context);
      mergedByType = res.data?.data?.merged_by_type;
    }
    if (mergedByType) {
      const videoList = parseAPIResults(mergedByType, keyword, cloudType);
      cacheVodNames(videoList);
      return {
        page: 1,
        pagecount: 1,
        list: videoList
      };
    }
  } catch (error) {
    console.error("PanSou category search error:", error);
  }
  return {
    page: 1,
    pagecount: 1,
    list: []
  };
}
async function search(inReq, _outResp) {
  try {
    const wd = String(inReq.body.wd || "").trim();
    const page = parseInt(inReq.body?.page || "1", 10) || 1;
    if (!wd) {
      return {
        page,
        pagecount: 1,
        list: []
      };
    }
    if (page > 1) {
      return {
        page,
        pagecount: 1,
        list: []
      };
    }
    const context = await getPansouSearchContext(inReq.server);
    const res = await requestPansouSearch(inReq.server, wd, "", context);
    if (res.data && res.data.data && res.data.data.merged_by_type) {
      const mergedByType = res.data.data.merged_by_type;
      const searchToken = setCachedSearchResult(mergedByType);
      const videoList = parseGroupedResults(mergedByType, wd, searchToken);
      return {
        page: 1,
        pagecount: 1,
        list: videoList
      };
    }
    return {
      page: 1,
      pagecount: 1,
      list: []
    };
  } catch (error) {
    console.error("PanSou search error:", error);
    return {
      page: 1,
      pagecount: 1,
      list: []
    };
  }
}
var pansou_default = {
  meta: {
    key: "pansou",
    name: "PanSou",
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
  }
};
module.exports = pansou_default;
  return module.exports;
})();

module.exports = __wrapSite(__site);
runner.run(module.exports);
