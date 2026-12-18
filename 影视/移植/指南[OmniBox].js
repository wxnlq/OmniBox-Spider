/**
 * 指南（key: 4kzn）
 * OmniBox JavaScript 源：新建 JavaScript 类型源后整文件贴入。
 * 由 tools/gen-omnibox-from-vendor.js 从 vendor/spiders/指南.js 生成，改站请改 vendor 原文件后重新生成。
 * 可选环境变量：4KZN_URLS=地址1,地址2（覆盖站点默认地址）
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
const { ua, init, detail: panDetail, proxy, play } = __requireShim("@catpaw/pan");
var defaultUrl = "https://4kzn.cc";
function normalizeUrl(value) {
  const text = String(value || "").trim();
  if (!text) return defaultUrl;
  try {
    const url = new URL(text.includes("://") ? text : `https://${text}`);
    return ["http:", "https:"].includes(url.protocol) && url.hostname ? url.origin : defaultUrl;
  } catch {
    return defaultUrl;
  }
}
var getUrlCache = async (server) => {
  const obj = await server.db.getObjectDefault("/4kzn", {});
  return normalizeUrl(obj?.url || server.config["4kzn"]?.url || defaultUrl);
};
var BASE_HEADERS = {
  "User-Agent": ua,
  "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
};
function getHeaders(host) {
  return {
    ...BASE_HEADERS,
    Referer: `${host}/`
  };
}
var BY_FILTER = {
  key: "by",
  name: "",
  init: "date",
  value: [
    { n: "发布", v: "date" },
    { n: "更新", v: "modified" },
    { n: "浏览", v: "views" },
    { n: "点赞", v: "like" }
  ]
};
var CLASS_LIST = [
  { type_id: "books/zuixin", type_name: "影视" },
  { type_id: "books/top250", type_name: "TOP250" },
  { type_id: "books/juji", type_name: "剧集" },
  { type_id: "books/dianying", type_name: "电影" },
  { type_id: "books/xiliehj", type_name: "系列合集" },
  { type_id: "books/manwei", type_name: "漫威电影系列合集" },
  { type_id: "books/mztkn", type_name: "名侦探柯南剧场版合集" },
  { type_id: "books/hanniba", type_name: "汉尼拔合集" }
];
var FILTERS = {};
for (const c of CLASS_LIST) {
  FILTERS[c.type_id] = [BY_FILTER];
}
FILTERS["books/juji"] = [
  {
    key: "class",
    name: "",
    init: "",
    value: [
      { n: "全部", v: "" },
      { n: "剧情", v: "juq" },
      { n: "惊悚", v: "jings" },
      { n: "犯罪", v: "fanzuii" },
      { n: "动作", v: "jjdongzuo" },
      { n: "历史", v: "jjlishi" },
      { n: "战争", v: "jjzhanzheng" },
      { n: "冒险", v: "jjmaoxian" },
      { n: "古装", v: "古装" },
      { n: "爱情", v: "爱情" },
      { n: "喜剧", v: "喜剧" },
      { n: "最新", v: "zuixin-juji" },
      { n: "科幻", v: "科幻" },
      { n: "悬疑", v: "悬疑" },
      { n: "奇幻", v: "奇幻" },
      { n: "家庭", v: "家庭" },
      { n: "恐怖", v: "恐怖" },
      { n: "西部", v: "西部" },
      { n: "动画", v: "动画" }
    ]
  },
  BY_FILTER
];
FILTERS["books/dianying"] = [
  {
    key: "class",
    name: "",
    init: "",
    value: [
      { n: "全部", v: "" },
      { n: "喜剧", v: "xiju" },
      { n: "爱情", v: "aiqing" },
      { n: "剧情", v: "juqing" },
      { n: "悬疑", v: "xuanyi" },
      { n: "传记", v: "zhuanji" },
      { n: "动作", v: "dongzuo" },
      { n: "科幻", v: "kehuan" },
      { n: "犯罪", v: "fanzui" },
      { n: "奇幻", v: "qihuan" },
      { n: "冒险", v: "maoxian" },
      { n: "家庭", v: "jiating" },
      { n: "运动", v: "yundong" },
      { n: "歌舞", v: "gewu" },
      { n: "战争", v: "zhanzheng" },
      { n: "惊悚", v: "jingsong" },
      { n: "西部", v: "xibu" },
      { n: "动画", v: "donghua" },
      { n: "灾难", v: "zainan" },
      { n: "恐怖", v: "kongbu" },
      { n: "历史", v: "lishi" },
      { n: "音乐", v: "yinyue" },
      { n: "同性", v: "tongxing" },
      { n: "纪录片", v: "jilupian" },
      { n: "古装", v: "guzhuang" },
      { n: "儿童", v: "ertong" },
      { n: "武侠", v: "武侠" }
    ]
  },
  BY_FILTER
];
async function request(reqUrl, host) {
  const resp = await req_default.get(reqUrl, { headers: getHeaders(host) });
  return resp.data;
}
function absUrl(url, host) {
  const value = String(url || "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith("//")) return `https:${value}`;
  if (value.startsWith("/")) return `${host}${value}`;
  return `${host}/${value.replace(/^\/+/, "")}`;
}
function cleanText(text) {
  return String(text || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
}
function extractItems(html, host) {
  const $ = load(html);
  const list = [];
  const seen = new Set();
  $("article.posts-item").each((_, el) => {
    const a = $(el).find('a.item-image, h3.item-title a, a[target="_blank"]').first();
    const href = absUrl(a.attr("href") || "", host);
    const title = cleanText(
      $(el).find(".item-title a").first().text() || a.text() || $(el).attr("data-title") || ""
    );
    if (!href || !title || seen.has(href)) return;
    seen.add(href);
    const img = absUrl(
      $(el).find("img").first().attr("data-src") || $(el).find("img").first().attr("src") || "",
      host
    );
    const desc = cleanText(
      $(el).find(".line1.text-muted.text-xs, .book-info, .item-desc, .sub-title").first().text()
    );
    list.push({
      vod_id: href,
      vod_name: title,
      vod_pic: img,
      vod_remarks: desc
    });
  });
  return list;
}
function extractPager(html) {
  const pagecountMatch = html.match(/\/books\/[^"']+\/page\/(\d+)/g);
  const pages = pagecountMatch ? pagecountMatch.map((s) => Number((s.match(/(\d+)$/) || [0, 1])[1] || 1)) : [];
  const maxPage = pages.length ? Math.max(...pages) : 1;
  const hasNext = /class="next-page[^>]*>\s*<a[^>]*href="[^"]+\/page\/\d+"/i.test(html);
  return { pagecount: Math.max(maxPage, hasNext ? maxPage + 1 : 1) };
}
async function home(_inReq, _outResp) {
  return { class: CLASS_LIST, filters: FILTERS };
}
async function category(inReq, _outResp) {
  try {
    const host = await getUrlCache(inReq.server);
    const tid = String(inReq.body.id || "books/zuixin").replace(/^\/+/, "");
    const pg = inReq.body.page;
    const extend = inReq.body.filters || {};
    let page = parseInt(pg, 10);
    if (!page || page < 1) page = 1;
    let path = tid;
    if (extend.class) {
      path = `books/${encodeURIComponent(extend.class)}`;
    }
    let url = page > 1 ? `${host}/${path}/page/${page}` : `${host}/${path}`;
    if (extend.by) {
      url += `?orderby=${extend.by}`;
    }
    const html = await request(url, host);
    const list = extractItems(html, host);
    const { pagecount } = extractPager(html);
    return { page, pagecount, limit: 72, total: pagecount * Math.max(list.length, 1), list };
  } catch (e) {
    console.error("[4kzn][category]", e.message);
    return { page: 1, pagecount: 0, limit: 72, total: 0, list: [] };
  }
}
async function detail(inReq, _outResp) {
  try {
    const host = await getUrlCache(inReq.server);
    const id = String(inReq.body.id || "").trim();
    if (!id) return { list: [] };
    const detailUrl = /^https?:\/\//i.test(id) ? id : absUrl(id, host);
    const html = await request(detailUrl, host);
    const $ = load(html);
    const title = cleanText($("h1, h2, .book-title").first().text()) || cleanText($("meta[property='og:title']").attr("content") || "");
    const pic = absUrl(
      $('.book-cover img, meta[property="og:image"]').first().attr("data-src") || $('.book-cover img, meta[property="og:image"]').first().attr("content") || $(".book-cover img").first().attr("src") || "",
      host
    );
    const desc = cleanText(
      $("meta[name='description']").attr("content") || $(".panel-body.single").text()
    );
    const shareLinks = [];
    const seenLinks = new Set();
    const linkSelector = [
      ".site-go a[target='_blank']",
      "a[target='_blank'][href*='pan.quark.cn']",
      "a[href*='quark.cn']",
      "a[href*='uc.cn']",
      "a[href*='aliyundrive.com']",
      "a[href*='115.com']"
    ].join(", ");
    $(linkSelector).each((_, el) => {
      const href = absUrl($(el).attr("href") || "", host);
      if (!href || seenLinks.has(href)) return;
      seenLinks.add(href);
      shareLinks.push(href);
    });
    if (!shareLinks.length) {
      const fallbackLink = $(
        "a.external[href*='pan.quark.cn'], a[href*='pan.quark.cn'], a[href*='quark.cn']"
      ).first();
      const href = absUrl(fallbackLink.attr("href") || "", host);
      if (href) shareLinks.push(href);
    }
    const vod = {
      vod_id: detailUrl,
      vod_name: title,
      vod_pic: pic,
      vod_content: desc
    };
    if (shareLinks.length) {
      const vodFromUrl = await panDetail(shareLinks, inReq);
      if (vodFromUrl?.froms && vodFromUrl?.urls) {
        vod.vod_play_from = vodFromUrl.froms;
        vod.vod_play_url = vodFromUrl.urls;
        vod.vod_links = vodFromUrl.links;
      }
    }
    return { list: [vod] };
  } catch (e) {
    console.error("[4kzn][detail]", e.message);
    return { list: [] };
  }
}
async function search(inReq, _outResp) {
  try {
    const host = await getUrlCache(inReq.server);
    const wd = inReq.body.wd;
    const pg = inReq.body.page;
    let page = parseInt(pg, 10);
    if (!page || page < 1) page = 1;
    if (!wd) return { page, pagecount: 0, limit: 72, total: 0, list: [] };
    const url = `${host}/?s=${encodeURIComponent(wd)}`;
    const html = await request(url, host);
    let list = extractItems(html, host);
    if (!list.length) {
      const $ = load(html);
      list = [];
      $("a[href*='/book/'], a[href*='/sites/']").each((_, el) => {
        const a = $(el);
        const href = absUrl(a.attr("href") || "", host);
        const title = cleanText(a.text());
        if (!href || !title) return;
        if (!title.includes(wd)) return;
        list.push({ vod_id: href, vod_name: title, vod_pic: "", vod_remarks: "" });
      });
    }
    return { page, pagecount: 1, limit: 72, total: list.length, list };
  } catch (e) {
    console.error("[4kzn][search]", e.message);
    return { page: 1, pagecount: 0, limit: 72, total: 0, list: [] };
  }
}
var kzn_default = {
  meta: {
    key: "4kzn",
    name: "指南",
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
module.exports = kzn_default;
  return module.exports;
})();

module.exports = __wrapSite(__site);
runner.run(module.exports);
