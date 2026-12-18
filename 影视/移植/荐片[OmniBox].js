/**
 * 荐片（key: jianpian）
 * OmniBox JavaScript 源：新建 JavaScript 类型源后整文件贴入。
 * 由 tools/gen-omnibox-from-vendor.js 从 vendor/spiders/荐片.js 生成，改站请改 vendor 原文件后重新生成。
 * 可选环境变量：JIANPIAN_URLS=地址1,地址2（覆盖站点默认地址）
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
var jianpianConfig = {
  host: "https://api.ztcgi.com",
  headers: {
    "User-Agent": "Mozilla/5.0 (Linux; Android 9; V2196A Build/PQ3A.190705.08211809; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/91.0.4472.114 Mobile Safari/537.36;webank/h5face;webank/1.0;netType:NETWORK_WIFI;appVersion:416;packageName:com.jp3.xg3",
    "Referer": "https://api.ztcgi.com",
    "Accept": "application/json"
  },
  imgHost: "https://img.ztfgh.com"
};
function getClasses() {
  return [
    { type_id: "1", type_name: "电影" },
    { type_id: "2", type_name: "电视剧" },
    { type_id: "3", type_name: "动漫" },
    { type_id: "4", type_name: "综艺" }
  ];
}
function normalizeImage(path) {
  const imagePath = String(path || "").trim();
  if (!imagePath) return "";
  if (/^https?:\/\//i.test(imagePath)) return imagePath;
  if (imagePath.startsWith("//")) return `https:${imagePath}`;
  return `${jianpianConfig.imgHost}${imagePath.startsWith("/") ? imagePath : `/${imagePath}`}`;
}
async function init(_inReq, _outResp) {
  return {};
}
async function home(_inReq, _outResp) {
  return {
    class: getClasses()
  };
}
async function category(inReq, _outResp) {
  const tid = inReq.body.id;
  const pg = inReq.body.page;
  let page = pg || 1;
  if (page == 0) page = 1;
  try {
    const url = `${jianpianConfig.host}/api/crumb/list?fcate_pid=${tid}&category_id=&area=&year=&type=&sort=&page=${page}`;
    const response = await req_default.get(url, { headers: jianpianConfig.headers });
    const jsonData = response.data;
    const items = Array.isArray(jsonData.data) ? jsonData.data : [];
    const videos = items.map((item) => ({
      vod_id: String(item.id),
      vod_name: item.title || "",
      vod_pic: normalizeImage(item.path || ""),
      vod_remarks: item.mask || ""
    })).filter((v) => v.vod_id && v.vod_name);
    const pageNum = parseInt(page, 10) || 1;
    const hasMore = videos.length > 0;
    const pagecount = hasMore ? pageNum + 1 : pageNum;
    const pageSize = Number(jsonData?.per_page || 0) || videos.length || 20;
    const rawTotal = Number(jsonData?.total || 0);
    const estimatedTotal = (pageNum - 1) * pageSize + videos.length + (hasMore ? 1 : 0);
    return {
      page: pageNum,
      pagecount,
      limit: pageSize,
      total: rawTotal > 0 ? rawTotal : estimatedTotal,
      list: videos
    };
  } catch (error) {
    return { list: [], page: parseInt(page, 10) || 1, pagecount: 1, limit: 20, total: 0 };
  }
}
async function detail(inReq, _outResp) {
  const ids = !Array.isArray(inReq.body.id) ? [inReq.body.id] : inReq.body.id;
  const videos = [];
  for (const id of ids) {
    try {
      const url = `${jianpianConfig.host}/api/video/detailv2?id=${id}`;
      const response = await req_default.get(url, { headers: jianpianConfig.headers });
      const res = response.data.data;
      const vod = {
        vod_id: String(res.id || id),
        vod_name: res.title || "",
        vod_pic: normalizeImage(res.thumbnail || res.path || res.tvimg || ""),
        type_name: (res.types || []).map((t) => t.name).join("/") || "",
        vod_year: res.year || "",
        vod_area: res.area || "",
        vod_remarks: res.mask || "",
        vod_actor: (res.actors || []).map((a) => a.name).join("/") || "",
        vod_director: (res.directors || []).map((d) => d.name).join("/") || "",
        vod_content: res.description || "",
        vod_play_from: "",
        vod_play_url: ""
      };
      const sourceBlocks = Array.isArray(res.source_list_source) ? res.source_list_source : [];
      const playFromList = [];
      const playUrlList = [];
      sourceBlocks.forEach((source, sourceIndex) => {
        const fromName = source.name || source.source_name || `线路${sourceIndex + 1}`;
        if (fromName === "常规线路") return;
        const sourceList = Array.isArray(source.source_list) ? source.source_list : [];
        const episodes = [];
        sourceList.forEach((item, itemIndex) => {
          const epName = item.source_name || item.name || `第${itemIndex + 1}集`;
          const epUrl = item.url || item.play_url || "";
          if (epUrl) {
            episodes.push(`${epName}$${epUrl}`);
          }
        });
        if (episodes.length > 0) {
          playFromList.push(fromName);
          playUrlList.push(episodes.join("#"));
        }
      });
      vod.vod_play_from = playFromList.join("$$$");
      vod.vod_play_url = playUrlList.join("$$$");
      videos.push(vod);
    } catch (error) {
    }
  }
  return { list: videos };
}
async function play(inReq, _outResp) {
  const id = inReq.body.id;
  const playUrl = id.startsWith("//") ? `https:${id}` : id;
  if (playUrl.includes(".m3u8") || playUrl.includes(".mp4")) {
    return {
      parse: 0,
      url: playUrl,
      header: jianpianConfig.headers
    };
  }
  return {
    parse: 1,
    url: playUrl
  };
}
async function search(inReq, _outResp) {
  const pg = inReq.body.page;
  const wd = inReq.body.wd;
  let page = pg || 1;
  if (page == 0) page = 1;
  try {
    const url = `${jianpianConfig.host}/api/v2/search/videoV2?key=${encodeURIComponent(wd)}&category_id=88&page=${page}&pageSize=20`;
    const response = await req_default.get(url, { headers: jianpianConfig.headers });
    const jsonData = response.data;
    const items = Array.isArray(jsonData.data) ? jsonData.data : [];
    const videos = items.map((item) => ({
      vod_id: String(item.id),
      vod_name: item.title || "",
      vod_pic: normalizeImage(item.thumbnail || item.path || ""),
      vod_remarks: item.mask || ""
    })).filter((v) => v.vod_id && v.vod_name);
    const total = jsonData.total || 0;
    return {
      page: parseInt(page),
      pagecount: videos.length > 0 ? parseInt(page) + 1 : parseInt(page),
      total,
      list: videos
    };
  } catch (error) {
    return { list: [], page: parseInt(page), pagecount: 1 };
  }
}
async function test(inReq, outResp) {
  try {
    const prefix = inReq.server.prefix;
    const dataResult = {};
    let resp = await inReq.server.inject().post(`${prefix}/init`);
    dataResult.init = resp.json();
    resp = await inReq.server.inject().post(`${prefix}/home`);
    dataResult.home = resp.json();
    if (dataResult.home.class.length > 0) {
      resp = await inReq.server.inject().post(`${prefix}/category`).payload({
        id: dataResult.home.class[0].type_id,
        page: 1
      });
      dataResult.category = resp.json();
      if (dataResult.category.list.length > 0) {
        resp = await inReq.server.inject().post(`${prefix}/detail`).payload({
          id: dataResult.category.list[0].vod_id
        });
        dataResult.detail = resp.json();
        if (dataResult.detail.list && dataResult.detail.list.length > 0) {
          dataResult.play = [];
          for (const vod of dataResult.detail.list) {
            const flags = vod.vod_play_from.split("$$$");
            const ids = vod.vod_play_url.split("$$$");
            for (let j = 0; j < flags.length; j++) {
              const flag = flags[j];
              const urls = ids[j].split("#");
              for (let i = 0; i < urls.length && i < 2; i++) {
                resp = await inReq.server.inject().post(`${prefix}/play`).payload({
                  flag,
                  id: urls[i].split("$")[1]
                });
                dataResult.play.push(resp.json());
              }
            }
          }
        }
      }
    }
    resp = await inReq.server.inject().post(`${prefix}/search`).payload({
      wd: "爱",
      page: 1
    });
    dataResult.search = resp.json();
    return dataResult;
  } catch (err) {
    outResp.code(500);
    return { err: err.message, tip: "check debug console output" };
  }
}
var jianpian_default = {
  meta: {
    key: "jianpian",
    name: "荐片",
    type: 3
  },
  api: async (fastify) => {
    fastify.post("/init", init);
    fastify.post("/home", home);
    fastify.post("/category", category);
    fastify.post("/detail", detail);
    fastify.post("/play", play);
    fastify.post("/search", search);
    fastify.get("/test", test);
  }
};
module.exports = jianpian_default;
  return module.exports;
})();

module.exports = __wrapSite(__site);
runner.run(module.exports);
