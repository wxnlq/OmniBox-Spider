/**
 * 动漫巴士（key: dmbus）
 * OmniBox JavaScript 源：新建 JavaScript 类型源后整文件贴入。
 * 由 tools/gen-omnibox-from-vendor.js 从 vendor/spiders/动漫巴士.js 生成，改站请改 vendor 原文件后重新生成。
 * 可选环境变量：DMBUS_URLS=地址1,地址2（覆盖站点默认地址）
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
const { load: loadHtml } = __requireShim("cheerio");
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
function createHtmlSession(headers) {
  const cookies = new Map();
  const cookieHeader = (target) => {
    const url = new URL(target);
    return [...cookies.values()].filter((item) => item.expires > Date.now() && (url.hostname === item.domain || item.subdomains && url.hostname.endsWith("." + item.domain)) && (url.pathname === item.path || url.pathname.startsWith(item.path) && (item.path.endsWith("/") || url.pathname[item.path.length] === "/")) && (!item.secure || url.protocol === "https:")).sort((a, b) => b.path.length - a.path.length).map((item) => item.name + "=" + item.value).join("; ");
  };
  return {
    clear() {
      cookies.clear();
    },
    cookieHeader,
    async request(target, options = {}) {
      const deadline = Date.now() + 15e3;
      let method = options.method || "GET", data = options.data;
      for (let attempt = 0; attempt < 6; attempt++) {
        const url = new URL(target), cookie = cookieHeader(target), timeout = Math.min(1e4, deadline - Date.now());
        if (timeout <= 0) throw new Error("站点请求超时");
        const response = await req_default.request({
          url: target,
          method,
          data,
          headers: { ...headers, ...options.headers, ...cookie ? { Cookie: cookie } : {} },
          responseType: "text",
          timeout,
          maxRedirects: 0,
          maxContentLength: 4 * 1024 * 1024,
          validateStatus: () => true
        });
        const setCookie = response.headers?.["set-cookie"];
        for (const line of Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : []) {
          const parts = line.split(";").map((item) => item.trim()), at = parts[0].indexOf("=");
          if (at < 1) continue;
          const attrs = Object.fromEntries(parts.slice(1).map((item) => {
            const split = item.indexOf("=");
            return [item.slice(0, split < 0 ? void 0 : split).toLowerCase(), split < 0 ? true : item.slice(split + 1)];
          }));
          const domain = String(attrs.domain || url.hostname).replace(/^\./, "").toLowerCase();
          if (url.hostname !== domain && !url.hostname.endsWith("." + domain)) continue;
          const name = parts[0].slice(0, at), path = String(attrs.path || "").startsWith("/") ? attrs.path : url.pathname.slice(0, url.pathname.lastIndexOf("/")) || "/";
          const maxAge = Number(attrs["max-age"]), parsedExpiry = Date.parse(attrs.expires);
          const expires = attrs["max-age"] != null && Number.isFinite(maxAge) ? Date.now() + maxAge * 1e3 : Number.isFinite(parsedExpiry) ? parsedExpiry : Date.now() + 2 * 60 * 60 * 1e3;
          const key = JSON.stringify([domain, path, name]);
          if (expires <= Date.now()) cookies.delete(key);
          else cookies.set(key, { name, value: parts[0].slice(at + 1), domain, path, subdomains: !!attrs.domain, secure: !!attrs.secure, expires });
        }
        if ([301, 302, 303, 307, 308].includes(response.status) && response.headers?.location) {
          target = new URL(response.headers.location, target).href;
          if (response.status === 303 || [301, 302].includes(response.status) && method === "POST") {
            method = "GET";
            data = void 0;
          }
          continue;
        }
        if (response.status !== 200) throw new Error("站点返回 HTTP " + response.status);
        return String(response.data);
      }
      throw new Error("站点重定向次数过多");
    }
  };
}
var SITE = "https://dmbus.cc";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
var text = (value) => String(value ?? "").trim();
var label = (value) => text(value).replace(/[$#]/g, " ");
var pageOf = (value) => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : 1;
var absolute = (value, base = SITE) => {
  try {
    const url = new URL(text(value), base);
    return value && /^https?:$/.test(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
};
function listing(html, page) {
  const $ = loadHtml(html), seen = new Map();
  for (const node of $(".v_list li").toArray()) {
    const anchor = $(node).find("a.title").first(), id = anchor.attr("href")?.match(/^\/v\/(\d+)\.html$/)?.[1];
    if (!id) continue;
    seen.set(id, { vod_id: id, vod_name: text(anchor.attr("title") || anchor.text()), vod_pic: absolute($(node).find(".cover").attr("data-bg")), vod_remarks: text($(node).find(".desc").first().text()) });
  }
  const list = [...seen.values()].filter((item) => item.vod_name);
  const pages = $(".pages a, .page a, .pagination a").toArray().map((node) => Number($(node).text())).filter(Number.isSafeInteger);
  return { page, pagecount: Math.max(page, list.length >= 36 ? page + 1 : page, ...pages), limit: 36, list };
}
var dmbus_default = {
  meta: { key: "dmbus", name: "动漫巴士", type: 3 },
  api: async (fastify) => {
    const headers = { "User-Agent": UA, Referer: SITE + "/" };
    const session = createHtmlSession(headers);
    let home, homeExpires = 0;
    fastify.post("/init", async () => ({}));
    fastify.post("/home", async () => {
      if (home && homeExpires > Date.now()) return home;
      const classes = [["1", "国漫"], ["2", "日漫"], ["3", "欧美"], ["4", "电影"]].map(([type_id, type_name]) => ({ type_id, type_name }));
      const filters = {};
      await Promise.all(classes.map(async (item) => {
        const $ = loadHtml(await session.request(SITE + "/list-" + item.type_id + ".html"));
        const options = { sort: new Map(), class: new Map([["", "全部"]]), year: new Map([["", "全部"]]) };
        for (const node of $(`a[href^="/show-${item.type_id}-"]`).toArray()) {
          const parts = ($(node).attr("href") || "").replace(/^\/show-/, "").replace(/\.html$/, "").split("-");
          for (const [key, index] of [["sort", 2], ["class", 3], ["year", 5]]) {
            if (!parts[index]) continue;
            const value = decodeURIComponent(parts[index]);
            if (!options[key].has(value)) options[key].set(value, value);
          }
        }
        const sortNames = { time: "最新", hits: "最热", score: "评分" };
        filters[item.type_id] = Object.entries(options).filter(([, value]) => value.size > 1).map(([key, values]) => ({
          key,
          name: "",
          init: key === "sort" && values.has("time") ? "time" : "",
          value: [...values].map(([v, n]) => ({ n: key === "sort" ? sortNames[v] || n : n, v }))
        }));
      }));
      home = { class: classes, filters };
      homeExpires = Date.now() + 5 * 60 * 1e3;
      return home;
    });
    fastify.post("/category", async (request) => {
      const body = request.body || {}, page = pageOf(body.page), filters = body.filters || {}, id = text(body.id);
      if (!/^[1-4]$/.test(id)) return listing("", page);
      const selected = [text(filters.sort), text(filters.class), text(filters.year)];
      const path = selected.some(Boolean) ? "/show-" + [id, "", selected[0], encodeURIComponent(selected[1]), "", selected[2], page > 1 ? page : ""].join("-") + ".html" : "/list-" + id + (page > 1 ? "-" + page : "") + ".html";
      return listing(await session.request(SITE + path), page);
    });
    fastify.post("/search", async (request) => {
      const keyword = text(request.body?.wd), page = pageOf(request.body?.page);
      if (!keyword) return listing("", page);
      const query = new URLSearchParams({ wd: keyword });
      if (page > 1) query.set("page", String(page));
      return listing(await session.request(SITE + "/s----------.html?" + query), page);
    });
    fastify.post("/detail", async (request) => {
      const raw = request.body?.id, id = text(Array.isArray(raw) ? raw[0] : raw);
      if (!/^\d+$/.test(id)) return { list: [] };
      const $ = loadHtml(await session.request(SITE + "/v/" + id + ".html"));
      const vod = {
        vod_id: id,
        vod_name: text($(".v_title a").first().text()),
        vod_pic: absolute($('meta[property="og:image"]').attr("content")),
        vod_content: text($("#intro p").text() || $('meta[property="og:description"]').attr("content")),
        vod_year: text($('meta[property="og:video:release_date"]').attr("content")),
        vod_remarks: text($(".v_desc .desc").first().text())
      };
      const names = $(".play_from li").toArray().map((node) => label($(node).text()));
      const groups = new Map(), seen = new Set();
      for (const node of $('a[href^="/p/"]').toArray()) {
        const anchor = $(node), path = anchor.attr("href"), match = path?.match(new RegExp("^/p/" + id + "-(\\d+)-(\\d+)\\.html$"));
        if (!match || seen.has(path)) continue;
        seen.add(path);
        if (!groups.has(match[1])) groups.set(match[1], []);
        groups.get(match[1]).push({ number: Number(match[2]), name: label(anchor.text() || match[2]), path });
      }
      if (!vod.vod_name || !groups.size) return { list: [] };
      return { list: [{
        ...vod,
        vod_play_from: [...groups.keys()].map((line, i) => names[i] || "线路" + line).join("$$$"),
        vod_play_url: [...groups.values()].map((items) => items.sort((a, b) => a.number - b.number).map((item) => item.name + "$dbs:" + Buffer.from(item.path).toString("base64url")).join("#")).join("$$$")
      }] };
    });
    fastify.post("/play", async (request) => {
      const empty = { parse: 0, url: "", header: {} }, id = text(request.body?.id);
      try {
        if (!id.startsWith("dbs:") || id.length > 8192) return empty;
        const path = Buffer.from(id.slice(4), "base64url").toString();
        if (!/^\/p\/\d+-\d+-\d+\.html$/.test(path)) return empty;
        const $ = loadHtml(await session.request(SITE + path));
        const iframe = absolute($("iframe").first().attr("src"));
        if (!iframe) return { parse: 1, url: SITE + path, header: headers };
        const response = await req_default.get(iframe, { headers, responseType: "text", timeout: 8e3, maxContentLength: 1024 * 1024 });
        const raw = String(response.data).match(/window\.__HHJX_BOOTSTRAP__\s*=\s*(\{[\s\S]*?\});?\s*<\/script>/)?.[1];
        if (!raw) return { parse: 1, url: iframe, header: headers };
        const boot = JSON.parse(raw);
        const body = { url: boot.url, t: boot.t, key: boot.key, client_fallback: false };
        if (boot.act === 99) body.act = 99;
        const parsed = await req_default.post(new URL("/api/parse", iframe).href, JSON.stringify(body), {
          headers: { ...headers, Referer: iframe, Origin: new URL(iframe).origin, "Content-Type": "application/json" },
          timeout: 8e3,
          maxContentLength: 256 * 1024
        });
        const data = typeof parsed.data === "string" ? JSON.parse(parsed.data) : parsed.data;
        const url = absolute(data.url, iframe);
        if (Number(data.code) !== 200 || !url) return empty;
        return { parse: data.ext === "link" ? 1 : 0, url, header: { "User-Agent": UA, ...data.referer === "never" ? {} : { Referer: data.referer || SITE + "/" } } };
      } catch {
        return empty;
      }
    });
  }
};
module.exports = dmbus_default;
  return module.exports;
})();

module.exports = __wrapSite(__site);
runner.run(module.exports);
