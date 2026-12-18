/**
 * 剧透社（key: jutoushe）
 * OmniBox JavaScript 源：新建 JavaScript 类型源后整文件贴入。
 * 由 tools/gen-omnibox-from-vendor.js 从 vendor/spiders/剧透社.js 生成，改站请改 vendor 原文件后重新生成。
 * 可选环境变量：JUTOUSHE_URLS=地址1,地址2（覆盖站点默认地址）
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
const { load } = __requireShim("cheerio");
const { ua, init: _init, detail: _detail, proxy, play: panPlay } = __requireShim("@catpaw/pan");
var DEFAULT_URL = "https://1.star2.cn";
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
  const obj = await server.db.getObjectDefault("/jutoushe", {});
  return normalizeUrl(obj?.url || DEFAULT_URL);
};
var resolvePublicServerBaseUrl = (request2, options = {}) => {
  const includePrefix = options.includePrefix !== false;
  const forwardedHost = String(request2.headers?.["x-forwarded-host"] || "").split(",")[0].trim();
  const host = forwardedHost || String(request2.headers?.host || "").split(",")[0].trim();
  const forwardedProto = String(request2.headers?.["x-forwarded-proto"] || "").split(",")[0].trim();
  const proto = forwardedProto || String(request2.protocol || "").trim() || (request2.socket?.encrypted ? "https" : "http");
  const prefix = includePrefix ? String(request2.server?.prefix || "").replace(/\/$/, "") : "";
  if (host) return `${proto}://${host}${prefix}`;
  const address = request2.server?.address?.();
  if (address?.url) return `${String(address.url).replace(/\/$/, "")}${prefix}`;
  if (address?.port) return `http://127.0.0.1:${address.port}${prefix}`;
  return prefix || "";
};
var PAGE_SIZE = 15;
var COVER_PNG = Buffer.from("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", "base64");
var PAN_URL_RE = /https?:\/\/(?:pan\.quark\.cn|pan\.baidu\.com|pan\.xunlei\.com|www\.aliyundrive\.com|www\.alipan\.com|drive\.uc\.cn|www\.uc\.cn|115\.com|anxia\.com|www\.123pan\.com|www\.123865\.com|www\.123684\.com)[^\s"'<>，。；、)）\]}】]+/gi;
var classes = [
  { type_id: "mv", type_name: "电影" },
  { type_id: "ju", type_name: "国剧" },
  { type_id: "dj", type_name: "短剧" },
  { type_id: "zy", type_name: "综艺" },
  { type_id: "rh", type_name: "韩日" },
  { type_id: "ym", type_name: "英美" },
  { type_id: "wj", type_name: "外剧" },
  { type_id: "dm", type_name: "动漫" }
];
function trim(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}
function cleanVodName(name) {
  return trim(name).replace(/^【[^】]+】\s*/, "");
}
function absUrl(url, base) {
  if (!url) return "";
  return new URL(url, base).toString();
}
async function request(url) {
  let lastError;
  for (let i = 0; i < 3; i++) {
    try {
      const referer = new URL(url).origin;
      const resp = await req_default.get(url, {
        headers: {
          "User-Agent": ua,
          Referer: referer
        }
      });
      return resp.data;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 300 * (i + 1)));
    }
  }
  throw lastError;
}
function parseList(html, host, defaultPic) {
  const $ = load(html);
  const list = [];
  const seen = new Set();
  $(".item").each((_, el) => {
    const item = $(el);
    const a = item.find('a.main[href], a[href*=".html"]').first();
    const href = a.attr("href") || "";
    if (!/^\/[a-z]+\/\d+\.html$/.test(href)) return;
    const vodId = absUrl(href, host);
    if (seen.has(vodId)) return;
    seen.add(vodId);
    list.push({
      vod_id: vodId,
      vod_name: cleanVodName(a.text()),
      vod_pic: absUrl(item.find("img").attr("data-src") || item.find("img").attr("src") || "", host) || defaultPic,
      vod_remarks: trim(item.find(".time").text())
    });
  });
  return { $, list };
}
function parsePagecount($, currentPage) {
  let pagecount = currentPage;
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") || "";
    const page = Number.parseInt(href.match(/_([0-9]+)\/$/)?.[1] || "", 10);
    if (Number.isFinite(page)) pagecount = Math.max(pagecount, page);
  });
  return pagecount;
}
function collectPanUrls($) {
  const urls = new Set();
  $("a[href]").each((_, el) => {
    const href = ($(el).attr("href") || "").replace(/&amp;/g, "&");
    if (PAN_URL_RE.test(href)) urls.add(href);
    PAN_URL_RE.lastIndex = 0;
  });
  for (const match of $.html().match(PAN_URL_RE) || []) {
    urls.add(match.replace(/&amp;/g, "&"));
  }
  return [...urls];
}
function rawPlayFromLinks(panUrls) {
  return {
    vod_play_from: "网盘链接",
    vod_play_url: panUrls.map((url, index) => `链接${index + 1}$${url}`).join("#"),
    vod_links: panUrls.map((url, index) => ({ name: `链接${index + 1}`, url }))
  };
}
async function attachPanPlay(vod, panUrls, inReq) {
  if (!panUrls.length) return;
  const vodFromUrl = await _detail(panUrls, inReq);
  if (vodFromUrl?.froms && vodFromUrl?.urls) {
    vod.vod_play_from = vodFromUrl.froms;
    vod.vod_play_url = vodFromUrl.urls;
    vod.vod_links = vodFromUrl.links;
    return;
  }
  Object.assign(vod, rawPlayFromLinks(panUrls));
}
async function init(inReq, outResp) {
  await _init(inReq, outResp);
  return {};
}
async function home(_inReq, _outResp) {
  return { class: classes };
}
async function category(inReq, _outResp) {
  const host = await getUrlCache(inReq.server);
  const id = String(inReq.body.id || classes[0].type_id);
  const page = Number.parseInt(inReq.body.page, 10) || 1;
  const html = await request(`${host}/${id}_${page}/`);
  const { $, list } = parseList(html, host, `${resolvePublicServerBaseUrl(inReq)}/logo.png`);
  return {
    page,
    pagecount: parsePagecount($, page),
    limit: PAGE_SIZE,
    total: list.length,
    list
  };
}
async function detail(inReq, _outResp) {
  const host = await getUrlCache(inReq.server);
  const ids = Array.isArray(inReq.body.id) ? inReq.body.id : [inReq.body.id];
  const videos = [];
  for (const id of ids) {
    const detailUrl = absUrl(id, host);
    const html = await request(detailUrl);
    const $ = load(html);
    const title = cleanVodName($("h1, .article-title, .title").first().text() || $("title").text().replace(/-剧透社.*/, ""));
    const vod = {
      vod_id: detailUrl,
      vod_name: title,
      vod_pic: absUrl($('meta[property="og:image"]').attr("content") || $(".content img, article img").first().attr("src") || "", detailUrl) || `${resolvePublicServerBaseUrl(inReq)}/logo.png`,
      vod_content: trim($(".entry-content, .article-content, .content").first().text()) || trim($('meta[name="description"]').attr("content") || "")
    };
    const panUrls = collectPanUrls($);
    await attachPanPlay(vod, panUrls, inReq);
    if (!vod.vod_content && panUrls.length) vod.vod_content = `共发现${panUrls.length}个网盘链接`;
    videos.push(vod);
  }
  return { list: videos };
}
async function play(inReq, outResp) {
  if (inReq.body.flag === "网盘链接") {
    return { parse: 0, url: inReq.body.id };
  }
  return await panPlay(inReq, outResp);
}
async function search(inReq, _outResp) {
  const host = await getUrlCache(inReq.server);
  const wd = trim(inReq.body.wd);
  const page = Number.parseInt(inReq.body.page, 10) || 1;
  if (!wd) return { page, pagecount: 0, limit: PAGE_SIZE, total: 0, list: [] };
  const html = await request(`${host}/search.html?keyword=${encodeURIComponent(wd)}${page > 1 ? `&page=${page}` : ""}`);
  const { $, list } = parseList(html, host, `${resolvePublicServerBaseUrl(inReq)}/logo.png`);
  return {
    page,
    pagecount: parsePagecount($, page),
    limit: PAGE_SIZE,
    total: list.length,
    list
  };
}
var jutoushe_default = {
  meta: {
    key: "jutoushe",
    name: "剧透社",
    type: 3
  },
  api: async (fastify) => {
    fastify.post("/init", init);
    fastify.post("/home", home);
    fastify.post("/category", category);
    fastify.post("/detail", detail);
    fastify.post("/play", play);
    fastify.post("/search", search);
    fastify.get("/logo.png", async (_request, reply) => reply.type("image/png").header("Cache-Control", "public, max-age=86400").send(COVER_PNG));
    fastify.get("/proxy/:site/:what/:flag/:shareId/:fileId/:end", proxy);
  },
  check: getUrlCache
};
module.exports = jutoushe_default;
  return module.exports;
})();

module.exports = __wrapSite(__site);
runner.run(module.exports);
