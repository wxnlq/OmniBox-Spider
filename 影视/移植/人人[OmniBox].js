/**
 * 人人（key: rrdyw）
 * OmniBox JavaScript 源：新建 JavaScript 类型源后整文件贴入。
 * 由 tools/gen-omnibox-from-vendor.js 从 vendor/spiders/人人.js 生成，改站请改 vendor 原文件后重新生成。
 * 可选环境变量：RRDYW_URLS=地址1,地址2（覆盖站点默认地址）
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
const { load: load2 } = __requireShim("cheerio");
const { ua, init: panInit, detail: panDetail, proxy, play: panPlay } = __requireShim("@catpaw/pan");
const { load } = __requireShim("cheerio");
var DEFAULT_URL = "https://www.rrdynb.com";
var CAPTCHA_TTL_MS = 5 * 60 * 1e3;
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
var readSettings = (server) => server.db.getObjectDefault("/rrdyw", {});
var siteConfig = (obj) => ({
  url: normalizeUrl(obj?.url || DEFAULT_URL),
  cookie: String(obj?.cookie || "").trim()
});
var getSiteCache = async (server) => siteConfig(await readSettings(server));
var getUrlCache = async (server) => (await getSiteCache(server)).url;
var PAGE_SIZE = 10;
var DETAIL_PATH_RE = /\/(?:movie|dianshiju|zongyi|dongman)\/\d{4}\/\d{4}\/\d+\.html$/i;
var PAN_URL_RE = /https?:\/\/(?:pan\.quark\.cn|drive\.uc\.cn|www\.uc\.cn|pan\.baidu\.com|pan\.xunlei\.com|www\.aliyundrive\.com|www\.alipan\.com|115\.com|anxia\.com|www\.123pan\.com|www\.123865\.com|www\.123684\.com)[^\s\"'<>，。；、)）\]}】]+/gi;
var classes = [
  { type_id: "2", type_name: "电影" },
  { type_id: "6", type_name: "电视剧" },
  { type_id: "10", type_name: "老电影" },
  { type_id: "13", type_name: "动漫" }
];
var classIds = new Set(classes.map((item) => item.type_id));
var categoryPaths = {
  "2": "movie",
  "6": "dianshiju",
  "10": "zongyi",
  "13": "dongman"
};
function trim(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}
function normalizeHtml(value) {
  let html = String(value || "");
  const normalized = html.trim();
  if (normalized.startsWith('"') && normalized.endsWith('"')) {
    try {
      const parsed = JSON.parse(normalized);
      if (typeof parsed === "string") html = parsed;
    } catch (_) {
    }
  }
  return html;
}
function absUrl(value, base) {
  const url = trim(value);
  if (!url) return "";
  try {
    const parsed = new URL(url, base);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : "";
  } catch (_) {
    return "";
  }
}
function parseVodTitle(value) {
  const raw = trim(value).replace(/\s*免费电影下载\s*$/i, "");
  return trim(raw.match(/^《([^》]+)》/)?.[1] || raw);
}
function isDetailUrl(url, host) {
  try {
    const parsed = new URL(url, host);
    if (parsed.origin !== new URL(host).origin) return false;
    const isLegacyView = parsed.pathname.toLowerCase() === "/plus/view.php" && /^\d+$/.test(parsed.searchParams.get("aid") || "");
    return DETAIL_PATH_RE.test(parsed.pathname) || isLegacyView;
  } catch (_) {
    return false;
  }
}
function parseList(html, host) {
  const $ = load2(normalizeHtml(html));
  const list = [];
  const seen = new Set();
  $("#movielist > li, .list li.pure-g.shadow").each((_, element) => {
    const item = $(element);
    const anchor = item.find("h2 a[href], a[title][href]").first();
    const vodId = absUrl(anchor.attr("href"), host);
    if (!vodId || !isDetailUrl(vodId, host) || seen.has(vodId)) return;
    const titleNode = anchor.clone();
    titleNode.children().remove();
    const title = parseVodTitle(anchor.attr("title") || titleNode.text());
    if (!title) return;
    const image = item.find("img").first();
    seen.add(vodId);
    list.push({
      vod_id: vodId,
      vod_name: title,
      vod_pic: absUrl(image.attr("data-original") || image.attr("data-src") || image.attr("src"), host)
    });
  });
  return { $, list };
}
function parsePageInfo($, currentPage) {
  let pagecount = currentPage;
  let total = 0;
  $("a[href]").each((_, element) => {
    const href = $(element).attr("href") || "";
    const page = Number.parseInt(
      href.match(/[?&]PageNo=(\d+)/i)?.[1] || href.match(/list_\d+_(\d+)\.html/i)?.[1] || "",
      10
    );
    const resultCount = Number.parseInt(href.match(/[?&]TotalResult=(\d+)/i)?.[1] || "", 10);
    if (Number.isFinite(page)) pagecount = Math.max(pagecount, page);
    if (Number.isFinite(resultCount)) total = Math.max(total, resultCount);
  });
  return { pagecount, total };
}
function collectPanUrls(content) {
  const urls = new Set();
  const html = String(content || "").replace(/&amp;/g, "&");
  for (const match of html.match(PAN_URL_RE) || []) {
    urls.add(match.replace(/[.,;]+$/, ""));
  }
  return [...urls];
}
function panLinkName(url, index) {
  const host = new URL(url).hostname.toLowerCase();
  if (host.includes("quark")) return "夸克网盘";
  if (host.includes("baidu")) return "百度网盘";
  if (host.includes("xunlei")) return "迅雷云盘";
  if (host.includes("aliyundrive") || host.includes("alipan")) return "阿里云盘";
  if (host.includes("uc.cn")) return "UC网盘";
  if (host.includes("115.com")) return "115网盘";
  if (/123(?:pan|865|684)/.test(host)) return "123网盘";
  return `网盘链接${index + 1}`;
}
function categoryUrl(typeId, page, host) {
  const selectedTypeId = classIds.has(typeId) ? typeId : classes[0].type_id;
  const path = categoryPaths[selectedTypeId];
  const pathname = page > 1 ? `/${path}/list_${selectedTypeId}_${page}.html` : `/${path}/`;
  return new URL(pathname, host).toString();
}
async function request(url, cookie = "") {
  const referer = `${new URL(url).origin}/`;
  const response = await req_default.get(url, {
    headers: {
      "User-Agent": ua,
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
      Referer: referer,
      ...cookie ? { Cookie: cookie } : {}
    },
    maxRedirects: 5,
    validateStatus: () => true
  });
  const status = Number(response.status || 200);
  if (status >= 400) {
    throw new Error(`上游请求失败: HTTP ${status}`);
  }
  return { html: normalizeHtml(response.data) };
}
async function attachPanPlay(vod, panUrls, inReq) {
  if (!panUrls.length) return;
  vod.vod_links = panUrls.map((url, index) => ({ name: panLinkName(url, index), url }));
  if (!Array.isArray(globalThis.Pans) || globalThis.Pans.length === 0) return;
  try {
    const parsed = await panDetail(panUrls, inReq);
    if (!parsed?.froms || !parsed?.urls) return;
    vod.vod_play_from = parsed.froms;
    vod.vod_play_url = parsed.urls;
  } catch (error) {
    console.warn("[rrdyw][detail] 网盘解析失败:", error.message);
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
  const host = await getUrlCache(inReq.server);
  const typeId = String(inReq.body.id || classes[0].type_id);
  const page = Math.max(Number.parseInt(inReq.body.page, 10) || 1, 1);
  try {
    const { html } = await request(categoryUrl(typeId, page, host));
    const { $, list } = parseList(html, host);
    const pageInfo = parsePageInfo($, page);
    return {
      page,
      pagecount: pageInfo.pagecount,
      limit: PAGE_SIZE,
      total: pageInfo.total || pageInfo.pagecount * PAGE_SIZE,
      list
    };
  } catch (error) {
    console.error("[rrdyw][category]", error.message);
    return { page, pagecount: 0, limit: PAGE_SIZE, total: 0, list: [] };
  }
}
async function detail(inReq, _outResp) {
  const { url: host, cookie } = await getSiteCache(inReq.server);
  const ids = Array.isArray(inReq.body.id) ? inReq.body.id : [inReq.body.id];
  const videos = [];
  for (const id of ids) {
    const detailUrl = absUrl(id, host);
    if (!detailUrl || !isDetailUrl(detailUrl, host)) continue;
    try {
      const { html } = await request(detailUrl, cookie);
      const $ = load2(html);
      const title = parseVodTitle($(".movie-des h1, h1").first().text() || $("title").text());
      const content = $(".movie-txt").first();
      const image = content.find("img[src], img[data-original]").first();
      const description = trim($('meta[name="description"]').attr("content"));
      const contentText = trim(content.text());
      const panUrls = collectPanUrls(content.html());
      const loginRequired = !panUrls.length && /这篇文档需要.*才能访问/.test(contentText);
      const vod = {
        vod_id: detailUrl,
        vod_name: title,
        vod_pic: absUrl(image.attr("data-original") || image.attr("src"), detailUrl),
        vod_content: loginRequired ? `${cookie ? "人人登录已失效或当前账号无权访问。" : "该影片需要登录人人电影网。"}请在 Web 管理的人人源设置中使用账号密码和验证码登录。` : description && !/\{dede:/i.test(description) ? description : contentText
      };
      await attachPanPlay(vod, panUrls, inReq);
      videos.push(vod);
    } catch (error) {
      console.error("[rrdyw][detail]", error.message);
    }
  }
  return { list: videos };
}
async function searchRecent(wd, page, host) {
  const urls = classes.map((category2) => categoryUrl(category2.type_id, page, host));
  const responses = await Promise.allSettled(urls.map((url) => request(url)));
  const keyword = wd.toLocaleLowerCase("zh-CN");
  const seen = new Set();
  const list = [];
  let hasMore = false;
  responses.forEach((result) => {
    if (result.status !== "fulfilled") return;
    const { $, list: currentList } = parseList(result.value.html, host);
    const pageInfo = parsePageInfo($, page);
    if (pageInfo.pagecount > page) hasMore = true;
    currentList.forEach((vod) => {
      if (seen.has(vod.vod_id)) return;
      if (!vod.vod_name.toLocaleLowerCase("zh-CN").includes(keyword)) return;
      seen.add(vod.vod_id);
      list.push(vod);
    });
  });
  return {
    page,
    pagecount: hasMore ? page + 1 : page,
    limit: PAGE_SIZE * classes.length,
    total: list.length,
    list
  };
}
async function search(inReq, _outResp) {
  const host = await getUrlCache(inReq.server);
  const wd = trim(inReq.body.wd);
  const page = Math.max(Number.parseInt(inReq.body.page, 10) || 1, 1);
  if (!wd) return { page, pagecount: 0, limit: PAGE_SIZE, total: 0, list: [] };
  return await searchRecent(wd, page, host);
}
async function play(inReq, outResp) {
  return await panPlay(inReq, outResp) || { parse: 0, url: "" };
}
var rrdyw_default = {
  meta: {
    key: "rrdyw",
    name: "人人",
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
module.exports = rrdyw_default;
  return module.exports;
})();

module.exports = __wrapSite(__site);
runner.run(module.exports);
