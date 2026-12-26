// @name 囧次元
// @author
// @description OmniBox 影视源（key: jiong）
// @dependencies: axios, cheerio
// @version 1.0.1
// @downloadURL https://gh-proxy.org/https://github.com/wxnlq/OmniBox-Spider/raw/refs/heads/main/影视/移植/囧次元[影视].js

/**
 * 囧次元（key: jiong）
 * OmniBox JavaScript 源：新建 JavaScript 类型源后整文件贴入。
 * 由 tools/gen-omnibox-from-vendor.js 从 vendor/spiders/囧次元.js 生成，改站请改 vendor 原文件后重新生成。
 * 可选环境变量：JIONG_URLS=地址1,地址2（覆盖站点默认地址）
 */
/**
 * 囧次元（key: jiong）
 * OmniBox JavaScript 源：新建 JavaScript 类型源后整文件贴入。
 * 由 tools/gen-omnibox-from-vendor.js 从 vendor/spiders/囧次元.js 生成，改站请改 vendor 原文件后重新生成。
 * 可选环境变量：JIONG_URLS=地址1,地址2（覆盖站点默认地址）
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
  ["115", "115", /(?:115\.com|anxia\.com)/i],
  ["123", "123", /123(?:pan|684|865|912|pan\.cn)/i],
  ["tianyi", "天翼", /cloud\.189\.cn/i],
  ["yidong", "移动", /(?:yun\.139\.com|caiyun)/i],
  ["guangyapan", "光鸭", /guangya/i],
  ["xunlei", "迅雷", /pan\.xunlei\.com/i],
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
  if (idx < 0) return { parse: 0, urls: [], header: {} };
  const shareURL = id.slice(0, idx), fid = id.slice(idx + 1).split("|")[0];
  // OmniBox 宿主 flag 是线路类型（直连/本地代理/服务端代理），
  // 不是网盘名（夸克/百度）；传网盘名宿主无法识别
  let routeType = "直连";
  const flag = String(body.flag || "");
  for (const r of ["本地代理", "服务端代理", "直连"]) {
    if (flag.indexOf(r) >= 0) routeType = r;
  }
  const info = await OmniBox.getDriveVideoPlayInfo(shareURL, fid, routeType);
  if (!info) return { parse: 0, urls: [], header: {} };
  // 宿主返回 {url:[{name,url}], header, danmaku}；OmniBox play 期望 urls 数组
  let urls = [];
  if (Array.isArray(info.url)) {
    urls = info.url.map((u) => typeof u === "string"
      ? { name: "播放", url: u } : { name: u.name || "播放", url: u.url });
  } else if (typeof info.url === "string" && info.url) {
    urls = [{ name: "播放", url: info.url }];
  } else if (Array.isArray(info.urls)) {
    urls = info.urls.map((u) => typeof u === "string"
      ? { name: "播放", url: u } : { name: u.name || "播放", url: u.url });
  }
  return { parse: 0, urls: urls.filter((u) => u.url),
    header: info.header || info.headers || {},
    danmaku: info.danmaku || [] };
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
// OmniBox 环境未必有 dayjs/tough-cookie/crypto-js/acorn（已证实有的只有
// axios/cheerio），这四个模块 require 失败时用内置最小实现兜底，
// 免得豆瓣/厂长/金牌/JJ搜整站加载失败；环境里有真模块时优先用真的。
function __fallbackModule(name) {
  if (name === "dayjs") {
    return function (input) {
      const d = input ? new Date(input) : new Date();
      return {
        unix: () => Math.floor(d.getTime() / 1000),
        valueOf: () => d.getTime(),
        toISOString: () => d.toISOString(),
        format: () => d.toISOString(),
      };
    };
  }
  if (name === "tough-cookie") {
    class CookieJar {
      constructor() { this.__jar = new Map(); }
      setCookieSync(cookie) {
        const first = String(cookie || "").split(";")[0];
        const eq = first.indexOf("=");
        if (eq < 0) return;
        const k = first.slice(0, eq).trim();
        const v = first.slice(eq + 1).trim();
        if (/max-age\s*=\s*0/i.test(String(cookie))) this.__jar.delete(k);
        else if (k) this.__jar.set(k, v);
      }
      getCookieStringSync() {
        return [...this.__jar.entries()]
          .map(([k, v]) => k + "=" + v).join("; ");
      }
      async setCookie(cookie) { this.setCookieSync(cookie); }
      async getCookieString() { return this.getCookieStringSync(); }
    }
    return { CookieJar };
  }
  if (name === "crypto-js") {
    const crypto = require("node:crypto");
    const wrap = (buf) => ({
      __buf: buf,
      toString: () => buf.toString("hex"),
    });
    const hash = (algo) => (msg) =>
      wrap(crypto.createHash(algo).update(String(msg)).digest());
    return {
      MD5: hash("md5"),
      SHA1: hash("sha1"),
      SHA256: hash("sha256"),
      HmacSHA1: (msg, key) => wrap(crypto.createHmac("sha1", String(key))
        .update(String(msg)).digest()),
      HmacSHA256: (msg, key) => wrap(crypto.createHmac("sha256", String(key))
        .update(String(msg)).digest()),
      enc: {
        Base64: { stringify: (w) => w.__buf.toString("base64") },
        Hex: { stringify: (w) => w.__buf.toString("hex") },
        Utf8: {
          stringify: (w) => w.__buf.toString("utf8"),
          parse: (s) => wrap(Buffer.from(String(s), "utf8")),
        },
      },
    };
  }
  if (name === "acorn") {
    // 只需 JJ搜 用到的 parseExpressionAt 解析字符串字面量
    return {
      parseExpressionAt(input, pos) {
        const s = String(input);
        let i = pos;
        while (i < s.length && /\s/.test(s[i])) i++;
        const quote = s[i];
        if (quote !== "'" && quote !== '"' && quote !== String.fromCharCode(96))
          throw new Error("acorn 兜底只支持字符串字面量");
        let j = i + 1;
        while (j < s.length) {
          if (s[j] === "\\") { j += 2; continue; }
          if (s[j] === quote) { j++; break; }
          j++;
        }
        const literal = s.slice(i, j);
        const value = Function('"use strict"; return (' + literal + ");")();
        return { type: "Literal", value, start: i, end: j };
      },
    };
  }
  return null;
}
function __requireShim(name) {
  if (__shimModules[name]) return __shimModules[name];
  if (name.indexOf("@catpaw/") === 0) return __stubModule(name);
  try {
    const m = require(name);
    if (name === "axios") {
      // CatPawOpen 宿主给 axios.defaults 预置了 httpsAgent，OmniBox 的
      // 裸 axios 没有；厂长加载时读 defaults.httpsAgent.options 会直接崩
      const ax = (m && m.default) || m;
      if (ax) {
        ax.defaults = ax.defaults || {};
        if (!ax.defaults.httpsAgent) ax.defaults.httpsAgent = { options: {} };
        if (!ax.defaults.httpAgent) ax.defaults.httpAgent = { options: {} };
      }
    }
    return m;
  } catch (e) {
    const fb = __fallbackModule(name);
    if (fb) return fb;
    throw e;
  }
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
      // push 是写回（如豆瓣持久化 device），不能空转，否则每次都换新 device
      push: async (pathKey, val) => {
        try { await OmniBox.setCache("catpaw:" + key + ":" + pathKey, val, 2592000); }
        catch (e) { /* 忽略 */ }
      },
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

// ---- 列表返回归一：保证 {page,pagecount,limit,total,list[]} 形状 ----
// 豆瓣等站 search/detail 直接 return {}（无此功能），原样透传会让
// OmniBox 拿到缺 list 的结果；这里统一补齐，extra 字段保留。
function __alignListResult(result, pg) {
  const r = result && typeof result === "object" && !Array.isArray(result)
    ? result : {};
  if (!Array.isArray(r.list)) r.list = [];
  if (r.page == null) r.page = pg || 1;
  if (r.pagecount == null) r.pagecount = r.list.length ? (pg || 1) : 0;
  if (r.limit == null) r.limit = r.list.length;
  if (r.total == null) r.total = r.list.length;
  return r;
}
// ---- detail 返回对齐：vod_play_from/url -> vod_play_sources ----
function __alignDetail(result, reqId) {
  const r = result && typeof result === "object" && !Array.isArray(result)
    ? result : {};
  if (!Array.isArray(r.list)) r.list = [];
  for (const vod of r.list) {
    if (!vod || typeof vod !== "object") continue;
    if (!vod.vod_play_sources) {
      const froms = String(vod.vod_play_from || "").split("$$$").filter(Boolean);
      const groups = String(vod.vod_play_url || "").split("$$$");
      if (froms.length) {
        vod.vod_play_sources = froms.map((name, i) => ({
          name,
          episodes: String(groups[i] || "").split("#").filter(Boolean).map((ep) => {
            const j = ep.indexOf("$");
            return j < 0 ? { name: ep, playId: ep }
              : { name: ep.slice(0, j), playId: ep.slice(j + 1) };
          }),
        })).filter((s) => s.episodes.length);
      }
    }
    // PanSou/TG搜² 等网盘站 detail 不带 vod_id、vod_name 靠搜索缓存，
    // 缓存 miss（重启后直达详情）时为空；补请求 id 与首集名兜底
    if (vod.vod_id == null || vod.vod_id === "") vod.vod_id = reqId || "";
    if (!vod.vod_name) {
      const s0 = Array.isArray(vod.vod_play_sources) && vod.vod_play_sources[0];
      const ep0 = s0 && Array.isArray(s0.episodes) && s0.episodes[0];
      vod.vod_name = (ep0 && ep0.name) || (s0 && s0.name) || "详情";
    }
  }
  return r;
}
function __alignPlay(result) {
  if (!result || typeof result !== "object")
    return { parse: 0, urls: [], header: {} };
  if (Array.isArray(result.urls) && result.urls.length) {
    result.urls = result.urls.map((u) => typeof u === "string"
      ? { name: "播放", url: u } : u).filter((u) => u && u.url);
    if (result.parse == null) result.parse = 0;
    if (!result.header) result.header = {};
    return result;
  }
  // CatVod 形状 {parse,url,header} -> OmniBox {urls:[{name,url}],header,parse}
  let urls = [];
  if (Array.isArray(result.url)) {
    urls = result.url.map((u) => typeof u === "string"
      ? { name: "播放", url: u } : { name: u.name || "播放", url: u.url });
  } else if (typeof result.url === "string" && result.url) {
    urls = [{ name: "播放", url: result.url }];
  }
  return { parse: result.parse != null ? result.parse : 0,
    urls: urls.filter((u) => u.url),
    header: result.header || result.headers || {},
    danmaku: result.danmaku || [] };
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
    try {
      return await handler(inReq, outResp);
    } catch (e) {
      // TG搜² 等需配置站点地址的站，未配置时抛裸 TypeError: Invalid URL，
      // 用户看不懂；换成带环境变量名的提示（key 见文件头注释）
      if (e && /Invalid URL/.test(String(e.message || e))) {
        const k = ((site && site.meta && site.meta.key) || "site").toUpperCase();
        throw new Error("站点地址未配置或无效，可在 OmniBox 环境变量设置 " +
          k + "_URLS=地址 后重试（原错误：" + e.message + "）");
      }
      throw e;
    }
  }
  const num = (v, d) => { const n = Number(v); return isFinite(n) && n > 0 ? n : d; };
  return {
    home: async (params) => {
      let r = await call("home", Object.assign({}, params));
      // 影探 home 返回 list:[]、推荐在 homeVod；空数组也要合并，
      // 只判 !r.list 会漏掉（立播无 list、影探空 list 两种都要覆盖）
      if (r && (!Array.isArray(r.list) || !r.list.length) &&
          handlers["/homeVod"]) {
        try {
          const hv = await call("homeVod", Object.assign({}, params));
          if (hv && hv.list) r.list = hv.list;
        } catch (e) { /* 忽略 */ }
      }
      r = r || { class: [], list: [] };
      // 搜索型站 home 返回空 class、无 list，OmniBox 打开即空白；
      // 补占位分类让站点能打开并使用搜索
      if (!Array.isArray(r.class) || !r.class.length) {
        r.class = [{ type_id: "__omnibox_search__", type_name: "搜索" }];
      }
      if (!Array.isArray(r.list)) r.list = [];
      return r;
    },
    category: async (params) => {
      params = params || {};
      const tid = params.categoryId != null ? params.categoryId
        : params.tid != null ? params.tid
        : params.type_id != null ? params.type_id
        : params.id != null ? params.id : "";
      const pg = num(params.page || params.pg, 1);
      if (String(tid) === "__omnibox_search__") {
        return { page: pg, pagecount: 1, limit: 0, total: 0, list: [] };
      }
      // 筛选参数宿主可能叫 filters/extend/ext/filter（对象），全认；
      // 旧版只认前两个且把 filter 覆盖成 true，ext/filter 形式会丢筛选
      let filters = params.filters || params.extend || params.ext ||
        (params.filter && typeof params.filter === "object"
          ? params.filter : {}) || {};
      if (typeof filters === "string") {
        try { filters = JSON.parse(filters); } catch (e) { filters = {}; }
      }
      if (!filters || typeof filters !== "object" || Array.isArray(filters))
        filters = {};
      const r = await call("category", Object.assign({}, params, {
        id: String(tid), tid: String(tid), categoryId: String(tid),
        page: pg, pg, filters, extend: filters, ext: filters, filter: true,
      }));
      return __alignListResult(r, pg);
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
      return __alignDetail(r, String(id));
    },
    search: async (params) => {
      params = params || {};
      const wd = params.keyword != null ? params.keyword
        : params.wd != null ? params.wd : "";
      const pg = num(params.page || params.pg, 1);
      await ensure();
      // 推送站（type 4）没有 /search、/home、/category，只有
      // detail/play 处理分享链接；OmniBox 里搜链接时合成一条结果，
      // 点进去走 detail 网盘展开，否则该站在 OmniBox 里完全打不开
      if (!handlers["/search"] && /^https?:\/\/\S+$/i.test(String(wd).trim())) {
        const link = String(wd).trim();
        return { page: 1, pagecount: 1, limit: 1, total: 1, list: [{
          vod_id: link, vod_name: link, vod_pic: "",
          vod_remarks: "推送链接",
        }] };
      }
      let r = await call("search", Object.assign({}, params, {
        wd: String(wd), keyword: String(wd), page: pg, pg,
      }));
      r = __alignListResult(r, pg);
      // CatVod 文件夹分组（vod_tag=folder）OmniBox 不识别，点击进 detail
      // 会空；展开为各分组的真实结果列表
      if (Array.isArray(r.list) && r.list.length &&
          r.list.every((v) => v && v.vod_tag === "folder")) {
        const merged = [];
        for (const folder of r.list) {
          try {
            const sub = await call("category", {
              id: String(folder.vod_id), tid: String(folder.vod_id),
              categoryId: String(folder.vod_id), page: 1, pg: 1,
            });
            if (sub && Array.isArray(sub.list)) merged.push(...sub.list);
          } catch (e) { /* 单组失败不影响其他组 */ }
        }
        if (merged.length) r.list = merged;
      }
      return r;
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
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var require_bignumber = __commonJS({
  "node_modules/bignumber.js/bignumber.js"(exports, module) {
    (function(globalObject) {
      "use strict";
      var BigNumber, isNumeric = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i, mathceil = Math.ceil, mathfloor = Math.floor, bignumberError = "[BigNumber Error] ", tooManyDigits = bignumberError + "Number primitive has more than 15 significant digits: ", BASE = 1e14, LOG_BASE = 14, MAX_SAFE_INTEGER = 9007199254740991, POWS_TEN = [1, 10, 100, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13], SQRT_BASE = 1e7, MAX = 1e9;
      function clone(configObject) {
        var div, convertBase, parseNumeric, P = BigNumber2.prototype = { constructor: BigNumber2, toString: null, valueOf: null }, ONE = new BigNumber2(1), DECIMAL_PLACES = 20, ROUNDING_MODE = 4, TO_EXP_NEG = -7, TO_EXP_POS = 21, MIN_EXP = -1e7, MAX_EXP = 1e7, CRYPTO = false, MODULO_MODE = 1, POW_PRECISION = 0, FORMAT = {
          prefix: "",
          groupSize: 3,
          secondaryGroupSize: 0,
          groupSeparator: ",",
          decimalSeparator: ".",
          fractionGroupSize: 0,
          fractionGroupSeparator: " ",
          // non-breaking space
          suffix: ""
        }, ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz", alphabetHasNormalDecimalDigits = true;
        function BigNumber2(v, b) {
          var alphabet, c, caseChanged, e, i, isNum, len, str, x = this;
          if (!(x instanceof BigNumber2)) return new BigNumber2(v, b);
          if (b == null) {
            if (v && v._isBigNumber === true) {
              x.s = v.s;
              if (!v.c || v.e > MAX_EXP) {
                x.c = x.e = null;
              } else if (v.e < MIN_EXP) {
                x.c = [x.e = 0];
              } else {
                x.e = v.e;
                x.c = v.c.slice();
              }
              return;
            }
            if ((isNum = typeof v == "number") && v * 0 == 0) {
              x.s = 1 / v < 0 ? (v = -v, -1) : 1;
              if (v === ~~v) {
                for (e = 0, i = v; i >= 10; i /= 10, e++) ;
                if (e > MAX_EXP) {
                  x.c = x.e = null;
                } else {
                  x.e = e;
                  x.c = [v];
                }
                return;
              }
              str = String(v);
            } else {
              if (!isNumeric.test(str = String(v))) return parseNumeric(x, str, isNum);
              x.s = str.charCodeAt(0) == 45 ? (str = str.slice(1), -1) : 1;
            }
            if ((e = str.indexOf(".")) > -1) str = str.replace(".", "");
            if ((i = str.search(/e/i)) > 0) {
              if (e < 0) e = i;
              e += +str.slice(i + 1);
              str = str.substring(0, i);
            } else if (e < 0) {
              e = str.length;
            }
          } else {
            intCheck(b, 2, ALPHABET.length, "Base");
            if (b == 10 && alphabetHasNormalDecimalDigits) {
              x = new BigNumber2(v);
              return round(x, DECIMAL_PLACES + x.e + 1, ROUNDING_MODE);
            }
            str = String(v);
            if (isNum = typeof v == "number") {
              if (v * 0 != 0) return parseNumeric(x, str, isNum, b);
              x.s = 1 / v < 0 ? (str = str.slice(1), -1) : 1;
              if (BigNumber2.DEBUG && str.replace(/^0\.0*|\./, "").length > 15) {
                throw Error(tooManyDigits + v);
              }
            } else {
              x.s = str.charCodeAt(0) === 45 ? (str = str.slice(1), -1) : 1;
            }
            alphabet = ALPHABET.slice(0, b);
            e = i = 0;
            for (len = str.length; i < len; i++) {
              if (alphabet.indexOf(c = str.charAt(i)) < 0) {
                if (c == ".") {
                  if (i > e) {
                    e = len;
                    continue;
                  }
                } else if (!caseChanged) {
                  if (str == str.toUpperCase() && (str = str.toLowerCase()) || str == str.toLowerCase() && (str = str.toUpperCase())) {
                    caseChanged = true;
                    i = -1;
                    e = 0;
                    continue;
                  }
                }
                return parseNumeric(x, String(v), isNum, b);
              }
            }
            isNum = false;
            str = convertBase(str, b, 10, x.s);
            if ((e = str.indexOf(".")) > -1) str = str.replace(".", "");
            else e = str.length;
          }
          for (i = 0; str.charCodeAt(i) === 48; i++) ;
          for (len = str.length; str.charCodeAt(--len) === 48; ) ;
          if (str = str.slice(i, ++len)) {
            len -= i;
            if (isNum && BigNumber2.DEBUG && len > 15 && (v > MAX_SAFE_INTEGER || v !== mathfloor(v))) {
              throw Error(tooManyDigits + x.s * v);
            }
            if ((e = e - i - 1) > MAX_EXP) {
              x.c = x.e = null;
            } else if (e < MIN_EXP) {
              x.c = [x.e = 0];
            } else {
              x.e = e;
              x.c = [];
              i = (e + 1) % LOG_BASE;
              if (e < 0) i += LOG_BASE;
              if (i < len) {
                if (i) x.c.push(+str.slice(0, i));
                for (len -= LOG_BASE; i < len; ) {
                  x.c.push(+str.slice(i, i += LOG_BASE));
                }
                i = LOG_BASE - (str = str.slice(i)).length;
              } else {
                i -= len;
              }
              for (; i--; str += "0") ;
              x.c.push(+str);
            }
          } else {
            x.c = [x.e = 0];
          }
        }
        BigNumber2.clone = clone;
        BigNumber2.ROUND_UP = 0;
        BigNumber2.ROUND_DOWN = 1;
        BigNumber2.ROUND_CEIL = 2;
        BigNumber2.ROUND_FLOOR = 3;
        BigNumber2.ROUND_HALF_UP = 4;
        BigNumber2.ROUND_HALF_DOWN = 5;
        BigNumber2.ROUND_HALF_EVEN = 6;
        BigNumber2.ROUND_HALF_CEIL = 7;
        BigNumber2.ROUND_HALF_FLOOR = 8;
        BigNumber2.EUCLID = 9;
        BigNumber2.config = BigNumber2.set = function(obj) {
          var p, v;
          if (obj != null) {
            if (typeof obj == "object") {
              if (obj.hasOwnProperty(p = "DECIMAL_PLACES")) {
                v = obj[p];
                intCheck(v, 0, MAX, p);
                DECIMAL_PLACES = v;
              }
              if (obj.hasOwnProperty(p = "ROUNDING_MODE")) {
                v = obj[p];
                intCheck(v, 0, 8, p);
                ROUNDING_MODE = v;
              }
              if (obj.hasOwnProperty(p = "EXPONENTIAL_AT")) {
                v = obj[p];
                if (v && v.pop) {
                  intCheck(v[0], -MAX, 0, p);
                  intCheck(v[1], 0, MAX, p);
                  TO_EXP_NEG = v[0];
                  TO_EXP_POS = v[1];
                } else {
                  intCheck(v, -MAX, MAX, p);
                  TO_EXP_NEG = -(TO_EXP_POS = v < 0 ? -v : v);
                }
              }
              if (obj.hasOwnProperty(p = "RANGE")) {
                v = obj[p];
                if (v && v.pop) {
                  intCheck(v[0], -MAX, -1, p);
                  intCheck(v[1], 1, MAX, p);
                  MIN_EXP = v[0];
                  MAX_EXP = v[1];
                } else {
                  intCheck(v, -MAX, MAX, p);
                  if (v) {
                    MIN_EXP = -(MAX_EXP = v < 0 ? -v : v);
                  } else {
                    throw Error(bignumberError + p + " cannot be zero: " + v);
                  }
                }
              }
              if (obj.hasOwnProperty(p = "CRYPTO")) {
                v = obj[p];
                if (v === !!v) {
                  if (v) {
                    if (typeof crypto != "undefined" && crypto && (crypto.getRandomValues || crypto.randomBytes)) {
                      CRYPTO = v;
                    } else {
                      CRYPTO = !v;
                      throw Error(bignumberError + "crypto unavailable");
                    }
                  } else {
                    CRYPTO = v;
                  }
                } else {
                  throw Error(bignumberError + p + " not true or false: " + v);
                }
              }
              if (obj.hasOwnProperty(p = "MODULO_MODE")) {
                v = obj[p];
                intCheck(v, 0, 9, p);
                MODULO_MODE = v;
              }
              if (obj.hasOwnProperty(p = "POW_PRECISION")) {
                v = obj[p];
                intCheck(v, 0, MAX, p);
                POW_PRECISION = v;
              }
              if (obj.hasOwnProperty(p = "FORMAT")) {
                v = obj[p];
                if (typeof v == "object") FORMAT = v;
                else throw Error(bignumberError + p + " not an object: " + v);
              }
              if (obj.hasOwnProperty(p = "ALPHABET")) {
                v = obj[p];
                if (typeof v == "string" && !/^.?$|[+\-.\s]|(.).*\1/.test(v)) {
                  alphabetHasNormalDecimalDigits = v.slice(0, 10) == "0123456789";
                  ALPHABET = v;
                } else {
                  throw Error(bignumberError + p + " invalid: " + v);
                }
              }
            } else {
              throw Error(bignumberError + "Object expected: " + obj);
            }
          }
          return {
            DECIMAL_PLACES,
            ROUNDING_MODE,
            EXPONENTIAL_AT: [TO_EXP_NEG, TO_EXP_POS],
            RANGE: [MIN_EXP, MAX_EXP],
            CRYPTO,
            MODULO_MODE,
            POW_PRECISION,
            FORMAT,
            ALPHABET
          };
        };
        BigNumber2.isBigNumber = function(v) {
          if (!v || v._isBigNumber !== true) return false;
          if (!BigNumber2.DEBUG) return true;
          var i, n, c = v.c, e = v.e, s = v.s;
          out: if ({}.toString.call(c) == "[object Array]") {
            if ((s === 1 || s === -1) && e >= -MAX && e <= MAX && e === mathfloor(e)) {
              if (c[0] === 0) {
                if (e === 0 && c.length === 1) return true;
                break out;
              }
              i = (e + 1) % LOG_BASE;
              if (i < 1) i += LOG_BASE;
              if (String(c[0]).length == i) {
                for (i = 0; i < c.length; i++) {
                  n = c[i];
                  if (n < 0 || n >= BASE || n !== mathfloor(n)) break out;
                }
                if (n !== 0) return true;
              }
            }
          } else if (c === null && e === null && (s === null || s === 1 || s === -1)) {
            return true;
          }
          throw Error(bignumberError + "Invalid BigNumber: " + v);
        };
        BigNumber2.maximum = BigNumber2.max = function() {
          return maxOrMin(arguments, -1);
        };
        BigNumber2.minimum = BigNumber2.min = function() {
          return maxOrMin(arguments, 1);
        };
        BigNumber2.random = (function() {
          var pow2_53 = 9007199254740992;
          var random53bitInt = Math.random() * pow2_53 & 2097151 ? function() {
            return mathfloor(Math.random() * pow2_53);
          } : function() {
            return (Math.random() * 1073741824 | 0) * 8388608 + (Math.random() * 8388608 | 0);
          };
          return function(dp) {
            var a, b, e, k, v, i = 0, c = [], rand = new BigNumber2(ONE);
            if (dp == null) dp = DECIMAL_PLACES;
            else intCheck(dp, 0, MAX);
            k = mathceil(dp / LOG_BASE);
            if (CRYPTO) {
              if (crypto.getRandomValues) {
                a = crypto.getRandomValues(new Uint32Array(k *= 2));
                for (; i < k; ) {
                  v = a[i] * 131072 + (a[i + 1] >>> 11);
                  if (v >= 9e15) {
                    b = crypto.getRandomValues(new Uint32Array(2));
                    a[i] = b[0];
                    a[i + 1] = b[1];
                  } else {
                    c.push(v % 1e14);
                    i += 2;
                  }
                }
                i = k / 2;
              } else if (crypto.randomBytes) {
                a = crypto.randomBytes(k *= 7);
                for (; i < k; ) {
                  v = (a[i] & 31) * 281474976710656 + a[i + 1] * 1099511627776 + a[i + 2] * 4294967296 + a[i + 3] * 16777216 + (a[i + 4] << 16) + (a[i + 5] << 8) + a[i + 6];
                  if (v >= 9e15) {
                    crypto.randomBytes(7).copy(a, i);
                  } else {
                    c.push(v % 1e14);
                    i += 7;
                  }
                }
                i = k / 7;
              } else {
                CRYPTO = false;
                throw Error(bignumberError + "crypto unavailable");
              }
            }
            if (!CRYPTO) {
              for (; i < k; ) {
                v = random53bitInt();
                if (v < 9e15) c[i++] = v % 1e14;
              }
            }
            k = c[--i];
            dp %= LOG_BASE;
            if (k && dp) {
              v = POWS_TEN[LOG_BASE - dp];
              c[i] = mathfloor(k / v) * v;
            }
            for (; c[i] === 0; c.pop(), i--) ;
            if (i < 0) {
              c = [e = 0];
            } else {
              for (e = -1; c[0] === 0; c.splice(0, 1), e -= LOG_BASE) ;
              for (i = 1, v = c[0]; v >= 10; v /= 10, i++) ;
              if (i < LOG_BASE) e -= LOG_BASE - i;
            }
            rand.e = e;
            rand.c = c;
            return rand;
          };
        })();
        BigNumber2.sum = function() {
          var i = 1, args = arguments, sum = new BigNumber2(args[0]);
          for (; i < args.length; ) sum = sum.plus(args[i++]);
          return sum;
        };
        convertBase = (function() {
          var decimal = "0123456789";
          function toBaseOut(str, baseIn, baseOut, alphabet) {
            var j, arr = [0], arrL, i = 0, len = str.length;
            for (; i < len; ) {
              for (arrL = arr.length; arrL--; arr[arrL] *= baseIn) ;
              arr[0] += alphabet.indexOf(str.charAt(i++));
              for (j = 0; j < arr.length; j++) {
                if (arr[j] > baseOut - 1) {
                  if (arr[j + 1] == null) arr[j + 1] = 0;
                  arr[j + 1] += arr[j] / baseOut | 0;
                  arr[j] %= baseOut;
                }
              }
            }
            return arr.reverse();
          }
          return function(str, baseIn, baseOut, sign, callerIsToString) {
            var alphabet, d, e, k, r, x, xc, y, i = str.indexOf("."), dp = DECIMAL_PLACES, rm = ROUNDING_MODE;
            if (i >= 0) {
              k = POW_PRECISION;
              POW_PRECISION = 0;
              str = str.replace(".", "");
              y = new BigNumber2(baseIn);
              x = y.pow(str.length - i);
              POW_PRECISION = k;
              y.c = toBaseOut(
                toFixedPoint(coeffToString(x.c), x.e, "0"),
                10,
                baseOut,
                decimal
              );
              y.e = y.c.length;
            }
            xc = toBaseOut(str, baseIn, baseOut, callerIsToString ? (alphabet = ALPHABET, decimal) : (alphabet = decimal, ALPHABET));
            e = k = xc.length;
            for (; xc[--k] == 0; xc.pop()) ;
            if (!xc[0]) return alphabet.charAt(0);
            if (i < 0) {
              --e;
            } else {
              x.c = xc;
              x.e = e;
              x.s = sign;
              x = div(x, y, dp, rm, baseOut);
              xc = x.c;
              r = x.r;
              e = x.e;
            }
            d = e + dp + 1;
            i = xc[d];
            k = baseOut / 2;
            r = r || d < 0 || xc[d + 1] != null;
            r = rm < 4 ? (i != null || r) && (rm == 0 || rm == (x.s < 0 ? 3 : 2)) : i > k || i == k && (rm == 4 || r || rm == 6 && xc[d - 1] & 1 || rm == (x.s < 0 ? 8 : 7));
            if (d < 1 || !xc[0]) {
              str = r ? toFixedPoint(alphabet.charAt(1), -dp, alphabet.charAt(0)) : alphabet.charAt(0);
            } else {
              xc.length = d;
              if (r) {
                for (--baseOut; ++xc[--d] > baseOut; ) {
                  xc[d] = 0;
                  if (!d) {
                    ++e;
                    xc = [1].concat(xc);
                  }
                }
              }
              for (k = xc.length; !xc[--k]; ) ;
              for (i = 0, str = ""; i <= k; str += alphabet.charAt(xc[i++])) ;
              str = toFixedPoint(str, e, alphabet.charAt(0));
            }
            return str;
          };
        })();
        div = (function() {
          function multiply(x, k, base) {
            var m, temp, xlo, xhi, carry = 0, i = x.length, klo = k % SQRT_BASE, khi = k / SQRT_BASE | 0;
            for (x = x.slice(); i--; ) {
              xlo = x[i] % SQRT_BASE;
              xhi = x[i] / SQRT_BASE | 0;
              m = khi * xlo + xhi * klo;
              temp = klo * xlo + m % SQRT_BASE * SQRT_BASE + carry;
              carry = (temp / base | 0) + (m / SQRT_BASE | 0) + khi * xhi;
              x[i] = temp % base;
            }
            if (carry) x = [carry].concat(x);
            return x;
          }
          function compare2(a, b, aL, bL) {
            var i, cmp;
            if (aL != bL) {
              cmp = aL > bL ? 1 : -1;
            } else {
              for (i = cmp = 0; i < aL; i++) {
                if (a[i] != b[i]) {
                  cmp = a[i] > b[i] ? 1 : -1;
                  break;
                }
              }
            }
            return cmp;
          }
          function subtract(a, b, aL, base) {
            var i = 0;
            for (; aL--; ) {
              a[aL] -= i;
              i = a[aL] < b[aL] ? 1 : 0;
              a[aL] = i * base + a[aL] - b[aL];
            }
            for (; !a[0] && a.length > 1; a.splice(0, 1)) ;
          }
          return function(x, y, dp, rm, base) {
            var cmp, e, i, more, n, prod, prodL, q, qc, rem, remL, rem0, xi, xL, yc0, yL, yz, s = x.s == y.s ? 1 : -1, xc = x.c, yc = y.c;
            if (!xc || !xc[0] || !yc || !yc[0]) {
              return new BigNumber2(
                // Return NaN if either NaN, or both Infinity or 0.
                !x.s || !y.s || (xc ? yc && xc[0] == yc[0] : !yc) ? NaN : (
                  // Return ±0 if x is ±0 or y is ±Infinity, or return ±Infinity as y is ±0.
                  xc && xc[0] == 0 || !yc ? s * 0 : s / 0
                )
              );
            }
            q = new BigNumber2(s);
            qc = q.c = [];
            e = x.e - y.e;
            s = dp + e + 1;
            if (!base) {
              base = BASE;
              e = bitFloor(x.e / LOG_BASE) - bitFloor(y.e / LOG_BASE);
              s = s / LOG_BASE | 0;
            }
            for (i = 0; yc[i] == (xc[i] || 0); i++) ;
            if (yc[i] > (xc[i] || 0)) e--;
            if (s < 0) {
              qc.push(1);
              more = true;
            } else {
              xL = xc.length;
              yL = yc.length;
              i = 0;
              s += 2;
              n = mathfloor(base / (yc[0] + 1));
              if (n > 1) {
                yc = multiply(yc, n, base);
                xc = multiply(xc, n, base);
                yL = yc.length;
                xL = xc.length;
              }
              xi = yL;
              rem = xc.slice(0, yL);
              remL = rem.length;
              for (; remL < yL; rem[remL++] = 0) ;
              yz = yc.slice();
              yz = [0].concat(yz);
              yc0 = yc[0];
              if (yc[1] >= base / 2) yc0++;
              do {
                n = 0;
                cmp = compare2(yc, rem, yL, remL);
                if (cmp < 0) {
                  rem0 = rem[0];
                  if (yL != remL) rem0 = rem0 * base + (rem[1] || 0);
                  n = mathfloor(rem0 / yc0);
                  if (n > 1) {
                    if (n >= base) n = base - 1;
                    prod = multiply(yc, n, base);
                    prodL = prod.length;
                    remL = rem.length;
                    while (compare2(prod, rem, prodL, remL) == 1) {
                      n--;
                      subtract(prod, yL < prodL ? yz : yc, prodL, base);
                      prodL = prod.length;
                      cmp = 1;
                    }
                  } else {
                    if (n == 0) {
                      cmp = n = 1;
                    }
                    prod = yc.slice();
                    prodL = prod.length;
                  }
                  if (prodL < remL) prod = [0].concat(prod);
                  subtract(rem, prod, remL, base);
                  remL = rem.length;
                  if (cmp == -1) {
                    while (compare2(yc, rem, yL, remL) < 1) {
                      n++;
                      subtract(rem, yL < remL ? yz : yc, remL, base);
                      remL = rem.length;
                    }
                  }
                } else if (cmp === 0) {
                  n++;
                  rem = [0];
                }
                qc[i++] = n;
                if (rem[0]) {
                  rem[remL++] = xc[xi] || 0;
                } else {
                  rem = [xc[xi]];
                  remL = 1;
                }
              } while ((xi++ < xL || rem[0] != null) && s--);
              more = rem[0] != null;
              if (!qc[0]) qc.splice(0, 1);
            }
            if (base == BASE) {
              for (i = 1, s = qc[0]; s >= 10; s /= 10, i++) ;
              round(q, dp + (q.e = i + e * LOG_BASE - 1) + 1, rm, more);
            } else {
              q.e = e;
              q.r = +more;
            }
            return q;
          };
        })();
        function format(n, i, rm, id) {
          var c0, e, ne, len, str;
          if (rm == null) rm = ROUNDING_MODE;
          else intCheck(rm, 0, 8);
          if (!n.c) return n.toString();
          c0 = n.c[0];
          ne = n.e;
          if (i == null) {
            str = coeffToString(n.c);
            str = id == 1 || id == 2 && (ne <= TO_EXP_NEG || ne >= TO_EXP_POS) ? toExponential(str, ne) : toFixedPoint(str, ne, "0");
          } else {
            n = round(new BigNumber2(n), i, rm);
            e = n.e;
            str = coeffToString(n.c);
            len = str.length;
            if (id == 1 || id == 2 && (i <= e || e <= TO_EXP_NEG)) {
              for (; len < i; str += "0", len++) ;
              str = toExponential(str, e);
            } else {
              i -= ne + (id === 2 && e > ne);
              str = toFixedPoint(str, e, "0");
              if (e + 1 > len) {
                if (--i > 0) for (str += "."; i--; str += "0") ;
              } else {
                i += e - len;
                if (i > 0) {
                  if (e + 1 == len) str += ".";
                  for (; i--; str += "0") ;
                }
              }
            }
          }
          return n.s < 0 && c0 ? "-" + str : str;
        }
        function maxOrMin(args, n) {
          var k, y, i = 1, x = new BigNumber2(args[0]);
          for (; i < args.length; i++) {
            y = new BigNumber2(args[i]);
            if (!y.s || (k = compare(x, y)) === n || k === 0 && x.s === n) {
              x = y;
            }
          }
          return x;
        }
        function normalise(n, c, e) {
          var i = 1, j = c.length;
          for (; !c[--j]; c.pop()) ;
          for (j = c[0]; j >= 10; j /= 10, i++) ;
          if ((e = i + e * LOG_BASE - 1) > MAX_EXP) {
            n.c = n.e = null;
          } else if (e < MIN_EXP) {
            n.c = [n.e = 0];
          } else {
            n.e = e;
            n.c = c;
          }
          return n;
        }
        parseNumeric = (function() {
          var basePrefix = /^(-?)0([xbo])(?=\w[\w.]*$)/i, dotAfter = /^([^.]+)\.$/, dotBefore = /^\.([^.]+)$/, isInfinityOrNaN = /^-?(Infinity|NaN)$/, whitespaceOrPlus = /^\s*\+(?=[\w.])|^\s+|\s+$/g;
          return function(x, str, isNum, b) {
            var base, s = isNum ? str : str.replace(whitespaceOrPlus, "");
            if (isInfinityOrNaN.test(s)) {
              x.s = isNaN(s) ? null : s < 0 ? -1 : 1;
            } else {
              if (!isNum) {
                s = s.replace(basePrefix, function(m, p1, p2) {
                  base = (p2 = p2.toLowerCase()) == "x" ? 16 : p2 == "b" ? 2 : 8;
                  return !b || b == base ? p1 : m;
                });
                if (b) {
                  base = b;
                  s = s.replace(dotAfter, "$1").replace(dotBefore, "0.$1");
                }
                if (str != s) return new BigNumber2(s, base);
              }
              if (BigNumber2.DEBUG) {
                throw Error(bignumberError + "Not a" + (b ? " base " + b : "") + " number: " + str);
              }
              x.s = null;
            }
            x.c = x.e = null;
          };
        })();
        function round(x, sd, rm, r) {
          var d, i, j, k, n, ni, rd, xc = x.c, pows10 = POWS_TEN;
          if (xc) {
            out: {
              for (d = 1, k = xc[0]; k >= 10; k /= 10, d++) ;
              i = sd - d;
              if (i < 0) {
                i += LOG_BASE;
                j = sd;
                n = xc[ni = 0];
                rd = mathfloor(n / pows10[d - j - 1] % 10);
              } else {
                ni = mathceil((i + 1) / LOG_BASE);
                if (ni >= xc.length) {
                  if (r) {
                    for (; xc.length <= ni; xc.push(0)) ;
                    n = rd = 0;
                    d = 1;
                    i %= LOG_BASE;
                    j = i - LOG_BASE + 1;
                  } else {
                    break out;
                  }
                } else {
                  n = k = xc[ni];
                  for (d = 1; k >= 10; k /= 10, d++) ;
                  i %= LOG_BASE;
                  j = i - LOG_BASE + d;
                  rd = j < 0 ? 0 : mathfloor(n / pows10[d - j - 1] % 10);
                }
              }
              r = r || sd < 0 || // Are there any non-zero digits after the rounding digit?
              // The expression  n % pows10[d - j - 1]  returns all digits of n to the right
              // of the digit at j, e.g. if n is 908714 and j is 2, the expression gives 714.
              xc[ni + 1] != null || (j < 0 ? n : n % pows10[d - j - 1]);
              r = rm < 4 ? (rd || r) && (rm == 0 || rm == (x.s < 0 ? 3 : 2)) : rd > 5 || rd == 5 && (rm == 4 || r || rm == 6 && // Check whether the digit to the left of the rounding digit is odd.
              (i > 0 ? j > 0 ? n / pows10[d - j] : 0 : xc[ni - 1]) % 10 & 1 || rm == (x.s < 0 ? 8 : 7));
              if (sd < 1 || !xc[0]) {
                xc.length = 0;
                if (r) {
                  sd -= x.e + 1;
                  xc[0] = pows10[(LOG_BASE - sd % LOG_BASE) % LOG_BASE];
                  x.e = -sd || 0;
                } else {
                  xc[0] = x.e = 0;
                }
                return x;
              }
              if (i == 0) {
                xc.length = ni;
                k = 1;
                ni--;
              } else {
                xc.length = ni + 1;
                k = pows10[LOG_BASE - i];
                xc[ni] = j > 0 ? mathfloor(n / pows10[d - j] % pows10[j]) * k : 0;
              }
              if (r) {
                for (; ; ) {
                  if (ni == 0) {
                    for (i = 1, j = xc[0]; j >= 10; j /= 10, i++) ;
                    j = xc[0] += k;
                    for (k = 1; j >= 10; j /= 10, k++) ;
                    if (i != k) {
                      x.e++;
                      if (xc[0] == BASE) xc[0] = 1;
                    }
                    break;
                  } else {
                    xc[ni] += k;
                    if (xc[ni] != BASE) break;
                    xc[ni--] = 0;
                    k = 1;
                  }
                }
              }
              for (i = xc.length; xc[--i] === 0; xc.pop()) ;
            }
            if (x.e > MAX_EXP) {
              x.c = x.e = null;
            } else if (x.e < MIN_EXP) {
              x.c = [x.e = 0];
            }
          }
          return x;
        }
        function valueOf(n) {
          var str, e = n.e;
          if (e === null) return n.toString();
          str = coeffToString(n.c);
          str = e <= TO_EXP_NEG || e >= TO_EXP_POS ? toExponential(str, e) : toFixedPoint(str, e, "0");
          return n.s < 0 ? "-" + str : str;
        }
        P.absoluteValue = P.abs = function() {
          var x = new BigNumber2(this);
          if (x.s < 0) x.s = 1;
          return x;
        };
        P.comparedTo = function(y, b) {
          return compare(this, new BigNumber2(y, b));
        };
        P.decimalPlaces = P.dp = function(dp, rm) {
          var c, n, v, x = this;
          if (dp != null) {
            intCheck(dp, 0, MAX);
            if (rm == null) rm = ROUNDING_MODE;
            else intCheck(rm, 0, 8);
            return round(new BigNumber2(x), dp + x.e + 1, rm);
          }
          if (!(c = x.c)) return null;
          n = ((v = c.length - 1) - bitFloor(this.e / LOG_BASE)) * LOG_BASE;
          if (v = c[v]) for (; v % 10 == 0; v /= 10, n--) ;
          if (n < 0) n = 0;
          return n;
        };
        P.dividedBy = P.div = function(y, b) {
          return div(this, new BigNumber2(y, b), DECIMAL_PLACES, ROUNDING_MODE);
        };
        P.dividedToIntegerBy = P.idiv = function(y, b) {
          return div(this, new BigNumber2(y, b), 0, 1);
        };
        P.exponentiatedBy = P.pow = function(n, m) {
          var half, isModExp, i, k, more, nIsBig, nIsNeg, nIsOdd, y, x = this;
          n = new BigNumber2(n);
          if (n.c && !n.isInteger()) {
            throw Error(bignumberError + "Exponent not an integer: " + valueOf(n));
          }
          if (m != null) m = new BigNumber2(m);
          nIsBig = n.e > 14;
          if (!x.c || !x.c[0] || x.c[0] == 1 && !x.e && x.c.length == 1 || !n.c || !n.c[0]) {
            y = new BigNumber2(Math.pow(+valueOf(x), nIsBig ? n.s * (2 - isOdd(n)) : +valueOf(n)));
            return m ? y.mod(m) : y;
          }
          nIsNeg = n.s < 0;
          if (m) {
            if (m.c ? !m.c[0] : !m.s) return new BigNumber2(NaN);
            isModExp = !nIsNeg && x.isInteger() && m.isInteger();
            if (isModExp) x = x.mod(m);
          } else if (n.e > 9 && (x.e > 0 || x.e < -1 || (x.e == 0 ? x.c[0] > 1 || nIsBig && x.c[1] >= 24e7 : x.c[0] < 8e13 || nIsBig && x.c[0] <= 9999975e7))) {
            k = x.s < 0 && isOdd(n) ? -0 : 0;
            if (x.e > -1) k = 1 / k;
            return new BigNumber2(nIsNeg ? 1 / k : k);
          } else if (POW_PRECISION) {
            k = mathceil(POW_PRECISION / LOG_BASE + 2);
          }
          if (nIsBig) {
            half = new BigNumber2(0.5);
            if (nIsNeg) n.s = 1;
            nIsOdd = isOdd(n);
          } else {
            i = Math.abs(+valueOf(n));
            nIsOdd = i % 2;
          }
          y = new BigNumber2(ONE);
          for (; ; ) {
            if (nIsOdd) {
              y = y.times(x);
              if (!y.c) break;
              if (k) {
                if (y.c.length > k) y.c.length = k;
              } else if (isModExp) {
                y = y.mod(m);
              }
            }
            if (i) {
              i = mathfloor(i / 2);
              if (i === 0) break;
              nIsOdd = i % 2;
            } else {
              n = n.times(half);
              round(n, n.e + 1, 1);
              if (n.e > 14) {
                nIsOdd = isOdd(n);
              } else {
                i = +valueOf(n);
                if (i === 0) break;
                nIsOdd = i % 2;
              }
            }
            x = x.times(x);
            if (k) {
              if (x.c && x.c.length > k) x.c.length = k;
            } else if (isModExp) {
              x = x.mod(m);
            }
          }
          if (isModExp) return y;
          if (nIsNeg) y = ONE.div(y);
          return m ? y.mod(m) : k ? round(y, POW_PRECISION, ROUNDING_MODE, more) : y;
        };
        P.integerValue = function(rm) {
          var n = new BigNumber2(this);
          if (rm == null) rm = ROUNDING_MODE;
          else intCheck(rm, 0, 8);
          return round(n, n.e + 1, rm);
        };
        P.isEqualTo = P.eq = function(y, b) {
          return compare(this, new BigNumber2(y, b)) === 0;
        };
        P.isFinite = function() {
          return !!this.c;
        };
        P.isGreaterThan = P.gt = function(y, b) {
          return compare(this, new BigNumber2(y, b)) > 0;
        };
        P.isGreaterThanOrEqualTo = P.gte = function(y, b) {
          return (b = compare(this, new BigNumber2(y, b))) === 1 || b === 0;
        };
        P.isInteger = function() {
          return !!this.c && bitFloor(this.e / LOG_BASE) > this.c.length - 2;
        };
        P.isLessThan = P.lt = function(y, b) {
          return compare(this, new BigNumber2(y, b)) < 0;
        };
        P.isLessThanOrEqualTo = P.lte = function(y, b) {
          return (b = compare(this, new BigNumber2(y, b))) === -1 || b === 0;
        };
        P.isNaN = function() {
          return !this.s;
        };
        P.isNegative = function() {
          return this.s < 0;
        };
        P.isPositive = function() {
          return this.s > 0;
        };
        P.isZero = function() {
          return !!this.c && this.c[0] == 0;
        };
        P.minus = function(y, b) {
          var i, j, t, xLTy, x = this, a = x.s;
          y = new BigNumber2(y, b);
          b = y.s;
          if (!a || !b) return new BigNumber2(NaN);
          if (a != b) {
            y.s = -b;
            return x.plus(y);
          }
          var xe = x.e / LOG_BASE, ye = y.e / LOG_BASE, xc = x.c, yc = y.c;
          if (!xe || !ye) {
            if (!xc || !yc) return xc ? (y.s = -b, y) : new BigNumber2(yc ? x : NaN);
            if (!xc[0] || !yc[0]) {
              return yc[0] ? (y.s = -b, y) : new BigNumber2(xc[0] ? x : (
                // IEEE 754 (2008) 6.3: n - n = -0 when rounding to -Infinity
                ROUNDING_MODE == 3 ? -0 : 0
              ));
            }
          }
          xe = bitFloor(xe);
          ye = bitFloor(ye);
          xc = xc.slice();
          if (a = xe - ye) {
            if (xLTy = a < 0) {
              a = -a;
              t = xc;
            } else {
              ye = xe;
              t = yc;
            }
            t.reverse();
            for (b = a; b--; t.push(0)) ;
            t.reverse();
          } else {
            j = (xLTy = (a = xc.length) < (b = yc.length)) ? a : b;
            for (a = b = 0; b < j; b++) {
              if (xc[b] != yc[b]) {
                xLTy = xc[b] < yc[b];
                break;
              }
            }
          }
          if (xLTy) {
            t = xc;
            xc = yc;
            yc = t;
            y.s = -y.s;
          }
          b = (j = yc.length) - (i = xc.length);
          if (b > 0) for (; b--; xc[i++] = 0) ;
          b = BASE - 1;
          for (; j > a; ) {
            if (xc[--j] < yc[j]) {
              for (i = j; i && !xc[--i]; xc[i] = b) ;
              --xc[i];
              xc[j] += BASE;
            }
            xc[j] -= yc[j];
          }
          for (; xc[0] == 0; xc.splice(0, 1), --ye) ;
          if (!xc[0]) {
            y.s = ROUNDING_MODE == 3 ? -1 : 1;
            y.c = [y.e = 0];
            return y;
          }
          return normalise(y, xc, ye);
        };
        P.modulo = P.mod = function(y, b) {
          var q, s, x = this;
          y = new BigNumber2(y, b);
          if (!x.c || !y.s || y.c && !y.c[0]) {
            return new BigNumber2(NaN);
          } else if (!y.c || x.c && !x.c[0]) {
            return new BigNumber2(x);
          }
          if (MODULO_MODE == 9) {
            s = y.s;
            y.s = 1;
            q = div(x, y, 0, 3);
            y.s = s;
            q.s *= s;
          } else {
            q = div(x, y, 0, MODULO_MODE);
          }
          y = x.minus(q.times(y));
          if (!y.c[0] && MODULO_MODE == 1) y.s = x.s;
          return y;
        };
        P.multipliedBy = P.times = function(y, b) {
          var c, e, i, j, k, m, xcL, xlo, xhi, ycL, ylo, yhi, zc, base, sqrtBase, x = this, xc = x.c, yc = (y = new BigNumber2(y, b)).c;
          if (!xc || !yc || !xc[0] || !yc[0]) {
            if (!x.s || !y.s || xc && !xc[0] && !yc || yc && !yc[0] && !xc) {
              y.c = y.e = y.s = null;
            } else {
              y.s *= x.s;
              if (!xc || !yc) {
                y.c = y.e = null;
              } else {
                y.c = [0];
                y.e = 0;
              }
            }
            return y;
          }
          e = bitFloor(x.e / LOG_BASE) + bitFloor(y.e / LOG_BASE);
          y.s *= x.s;
          xcL = xc.length;
          ycL = yc.length;
          if (xcL < ycL) {
            zc = xc;
            xc = yc;
            yc = zc;
            i = xcL;
            xcL = ycL;
            ycL = i;
          }
          for (i = xcL + ycL, zc = []; i--; zc.push(0)) ;
          base = BASE;
          sqrtBase = SQRT_BASE;
          for (i = ycL; --i >= 0; ) {
            c = 0;
            ylo = yc[i] % sqrtBase;
            yhi = yc[i] / sqrtBase | 0;
            for (k = xcL, j = i + k; j > i; ) {
              xlo = xc[--k] % sqrtBase;
              xhi = xc[k] / sqrtBase | 0;
              m = yhi * xlo + xhi * ylo;
              xlo = ylo * xlo + m % sqrtBase * sqrtBase + zc[j] + c;
              c = (xlo / base | 0) + (m / sqrtBase | 0) + yhi * xhi;
              zc[j--] = xlo % base;
            }
            zc[j] = c;
          }
          if (c) {
            ++e;
          } else {
            zc.splice(0, 1);
          }
          return normalise(y, zc, e);
        };
        P.negated = function() {
          var x = new BigNumber2(this);
          x.s = -x.s || null;
          return x;
        };
        P.plus = function(y, b) {
          var t, x = this, a = x.s;
          y = new BigNumber2(y, b);
          b = y.s;
          if (!a || !b) return new BigNumber2(NaN);
          if (a != b) {
            y.s = -b;
            return x.minus(y);
          }
          var xe = x.e / LOG_BASE, ye = y.e / LOG_BASE, xc = x.c, yc = y.c;
          if (!xe || !ye) {
            if (!xc || !yc) return new BigNumber2(a / 0);
            if (!xc[0] || !yc[0]) return yc[0] ? y : new BigNumber2(xc[0] ? x : a * 0);
          }
          xe = bitFloor(xe);
          ye = bitFloor(ye);
          xc = xc.slice();
          if (a = xe - ye) {
            if (a > 0) {
              ye = xe;
              t = yc;
            } else {
              a = -a;
              t = xc;
            }
            t.reverse();
            for (; a--; t.push(0)) ;
            t.reverse();
          }
          a = xc.length;
          b = yc.length;
          if (a - b < 0) {
            t = yc;
            yc = xc;
            xc = t;
            b = a;
          }
          for (a = 0; b; ) {
            a = (xc[--b] = xc[b] + yc[b] + a) / BASE | 0;
            xc[b] = BASE === xc[b] ? 0 : xc[b] % BASE;
          }
          if (a) {
            xc = [a].concat(xc);
            ++ye;
          }
          return normalise(y, xc, ye);
        };
        P.precision = P.sd = function(sd, rm) {
          var c, n, v, x = this;
          if (sd != null && sd !== !!sd) {
            intCheck(sd, 1, MAX);
            if (rm == null) rm = ROUNDING_MODE;
            else intCheck(rm, 0, 8);
            return round(new BigNumber2(x), sd, rm);
          }
          if (!(c = x.c)) return null;
          v = c.length - 1;
          n = v * LOG_BASE + 1;
          if (v = c[v]) {
            for (; v % 10 == 0; v /= 10, n--) ;
            for (v = c[0]; v >= 10; v /= 10, n++) ;
          }
          if (sd && x.e + 1 > n) n = x.e + 1;
          return n;
        };
        P.shiftedBy = function(k) {
          intCheck(k, -MAX_SAFE_INTEGER, MAX_SAFE_INTEGER);
          return this.times("1e" + k);
        };
        P.squareRoot = P.sqrt = function() {
          var m, n, r, rep, t, x = this, c = x.c, s = x.s, e = x.e, dp = DECIMAL_PLACES + 4, half = new BigNumber2("0.5");
          if (s !== 1 || !c || !c[0]) {
            return new BigNumber2(!s || s < 0 && (!c || c[0]) ? NaN : c ? x : 1 / 0);
          }
          s = Math.sqrt(+valueOf(x));
          if (s == 0 || s == 1 / 0) {
            n = coeffToString(c);
            if ((n.length + e) % 2 == 0) n += "0";
            s = Math.sqrt(+n);
            e = bitFloor((e + 1) / 2) - (e < 0 || e % 2);
            if (s == 1 / 0) {
              n = "5e" + e;
            } else {
              n = s.toExponential();
              n = n.slice(0, n.indexOf("e") + 1) + e;
            }
            r = new BigNumber2(n);
          } else {
            r = new BigNumber2(s + "");
          }
          if (r.c[0]) {
            e = r.e;
            s = e + dp;
            if (s < 3) s = 0;
            for (; ; ) {
              t = r;
              r = half.times(t.plus(div(x, t, dp, 1)));
              if (coeffToString(t.c).slice(0, s) === (n = coeffToString(r.c)).slice(0, s)) {
                if (r.e < e) --s;
                n = n.slice(s - 3, s + 1);
                if (n == "9999" || !rep && n == "4999") {
                  if (!rep) {
                    round(t, t.e + DECIMAL_PLACES + 2, 0);
                    if (t.times(t).eq(x)) {
                      r = t;
                      break;
                    }
                  }
                  dp += 4;
                  s += 4;
                  rep = 1;
                } else {
                  if (!+n || !+n.slice(1) && n.charAt(0) == "5") {
                    round(r, r.e + DECIMAL_PLACES + 2, 1);
                    m = !r.times(r).eq(x);
                  }
                  break;
                }
              }
            }
          }
          return round(r, r.e + DECIMAL_PLACES + 1, ROUNDING_MODE, m);
        };
        P.toExponential = function(dp, rm) {
          if (dp != null) {
            intCheck(dp, 0, MAX);
            dp++;
          }
          return format(this, dp, rm, 1);
        };
        P.toFixed = function(dp, rm) {
          if (dp != null) {
            intCheck(dp, 0, MAX);
            dp = dp + this.e + 1;
          }
          return format(this, dp, rm);
        };
        P.toFormat = function(dp, rm, format2) {
          var str, x = this;
          if (format2 == null) {
            if (dp != null && rm && typeof rm == "object") {
              format2 = rm;
              rm = null;
            } else if (dp && typeof dp == "object") {
              format2 = dp;
              dp = rm = null;
            } else {
              format2 = FORMAT;
            }
          } else if (typeof format2 != "object") {
            throw Error(bignumberError + "Argument not an object: " + format2);
          }
          str = x.toFixed(dp, rm);
          if (x.c) {
            var i, arr = str.split("."), g1 = +format2.groupSize, g2 = +format2.secondaryGroupSize, groupSeparator = format2.groupSeparator || "", intPart = arr[0], fractionPart = arr[1], isNeg = x.s < 0, intDigits = isNeg ? intPart.slice(1) : intPart, len = intDigits.length;
            if (g2) {
              i = g1;
              g1 = g2;
              g2 = i;
              len -= i;
            }
            if (g1 > 0 && len > 0) {
              i = len % g1 || g1;
              intPart = intDigits.substr(0, i);
              for (; i < len; i += g1) intPart += groupSeparator + intDigits.substr(i, g1);
              if (g2 > 0) intPart += groupSeparator + intDigits.slice(i);
              if (isNeg) intPart = "-" + intPart;
            }
            str = fractionPart ? intPart + (format2.decimalSeparator || "") + ((g2 = +format2.fractionGroupSize) ? fractionPart.replace(
              new RegExp("\\d{" + g2 + "}\\B", "g"),
              "$&" + (format2.fractionGroupSeparator || "")
            ) : fractionPart) : intPart;
          }
          return (format2.prefix || "") + str + (format2.suffix || "");
        };
        P.toFraction = function(md) {
          var d, d0, d1, d2, e, exp, n, n0, n1, q, r, s, x = this, xc = x.c;
          if (md != null) {
            n = new BigNumber2(md);
            if (!n.isInteger() && (n.c || n.s !== 1) || n.lt(ONE)) {
              throw Error(bignumberError + "Argument " + (n.isInteger() ? "out of range: " : "not an integer: ") + valueOf(n));
            }
          }
          if (!xc) return new BigNumber2(x);
          d = new BigNumber2(ONE);
          n1 = d0 = new BigNumber2(ONE);
          d1 = n0 = new BigNumber2(ONE);
          s = coeffToString(xc);
          e = d.e = s.length - x.e - 1;
          d.c[0] = POWS_TEN[(exp = e % LOG_BASE) < 0 ? LOG_BASE + exp : exp];
          md = !md || n.comparedTo(d) > 0 ? e > 0 ? d : n1 : n;
          exp = MAX_EXP;
          MAX_EXP = 1 / 0;
          n = new BigNumber2(s);
          n0.c[0] = 0;
          for (; ; ) {
            q = div(n, d, 0, 1);
            d2 = d0.plus(q.times(d1));
            if (d2.comparedTo(md) == 1) break;
            d0 = d1;
            d1 = d2;
            n1 = n0.plus(q.times(d2 = n1));
            n0 = d2;
            d = n.minus(q.times(d2 = d));
            n = d2;
          }
          d2 = div(md.minus(d0), d1, 0, 1);
          n0 = n0.plus(d2.times(n1));
          d0 = d0.plus(d2.times(d1));
          n0.s = n1.s = x.s;
          e = e * 2;
          r = div(n1, d1, e, ROUNDING_MODE).minus(x).abs().comparedTo(
            div(n0, d0, e, ROUNDING_MODE).minus(x).abs()
          ) < 1 ? [n1, d1] : [n0, d0];
          MAX_EXP = exp;
          return r;
        };
        P.toNumber = function() {
          return +valueOf(this);
        };
        P.toPrecision = function(sd, rm) {
          if (sd != null) intCheck(sd, 1, MAX);
          return format(this, sd, rm, 2);
        };
        P.toString = function(b) {
          var str, n = this, s = n.s, e = n.e;
          if (e === null) {
            if (s) {
              str = "Infinity";
              if (s < 0) str = "-" + str;
            } else {
              str = "NaN";
            }
          } else {
            if (b == null) {
              str = e <= TO_EXP_NEG || e >= TO_EXP_POS ? toExponential(coeffToString(n.c), e) : toFixedPoint(coeffToString(n.c), e, "0");
            } else if (b === 10 && alphabetHasNormalDecimalDigits) {
              n = round(new BigNumber2(n), DECIMAL_PLACES + e + 1, ROUNDING_MODE);
              str = toFixedPoint(coeffToString(n.c), n.e, "0");
            } else {
              intCheck(b, 2, ALPHABET.length, "Base");
              str = convertBase(toFixedPoint(coeffToString(n.c), e, "0"), 10, b, s, true);
            }
            if (s < 0 && n.c[0]) str = "-" + str;
          }
          return str;
        };
        P.valueOf = P.toJSON = function() {
          return valueOf(this);
        };
        P._isBigNumber = true;
        if (configObject != null) BigNumber2.set(configObject);
        return BigNumber2;
      }
      function bitFloor(n) {
        var i = n | 0;
        return n > 0 || n === i ? i : i - 1;
      }
      function coeffToString(a) {
        var s, z, i = 1, j = a.length, r = a[0] + "";
        for (; i < j; ) {
          s = a[i++] + "";
          z = LOG_BASE - s.length;
          for (; z--; s = "0" + s) ;
          r += s;
        }
        for (j = r.length; r.charCodeAt(--j) === 48; ) ;
        return r.slice(0, j + 1 || 1);
      }
      function compare(x, y) {
        var a, b, xc = x.c, yc = y.c, i = x.s, j = y.s, k = x.e, l = y.e;
        if (!i || !j) return null;
        a = xc && !xc[0];
        b = yc && !yc[0];
        if (a || b) return a ? b ? 0 : -j : i;
        if (i != j) return i;
        a = i < 0;
        b = k == l;
        if (!xc || !yc) return b ? 0 : !xc ^ a ? 1 : -1;
        if (!b) return k > l ^ a ? 1 : -1;
        j = (k = xc.length) < (l = yc.length) ? k : l;
        for (i = 0; i < j; i++) if (xc[i] != yc[i]) return xc[i] > yc[i] ^ a ? 1 : -1;
        return k == l ? 0 : k > l ^ a ? 1 : -1;
      }
      function intCheck(n, min, max, name) {
        if (n < min || n > max || n !== mathfloor(n)) {
          throw Error(bignumberError + (name || "Argument") + (typeof n == "number" ? n < min || n > max ? " out of range: " : " not an integer: " : " not a primitive number: ") + String(n));
        }
      }
      function isOdd(n) {
        var k = n.c.length - 1;
        return bitFloor(n.e / LOG_BASE) == k && n.c[k] % 2 != 0;
      }
      function toExponential(str, e) {
        return (str.length > 1 ? str.charAt(0) + "." + str.slice(1) : str) + (e < 0 ? "e" : "e+") + e;
      }
      function toFixedPoint(str, e, z) {
        var len, zs;
        if (e < 0) {
          for (zs = z + "."; ++e; zs += z) ;
          str = zs + str;
        } else {
          len = str.length;
          if (++e > len) {
            for (zs = z, e -= len; --e; zs += z) ;
            str += zs;
          } else if (e < len) {
            str = str.slice(0, e) + "." + str.slice(e);
          }
        }
        return str;
      }
      BigNumber = clone();
      BigNumber["default"] = BigNumber.BigNumber = BigNumber;
      if (typeof define == "function" && define.amd) {
        define(function() {
          return BigNumber;
        });
      } else if (typeof module != "undefined" && module.exports) {
        module.exports = BigNumber;
      } else {
        if (!globalObject) {
          globalObject = typeof self != "undefined" && self ? self : window;
        }
        globalObject.BigNumber = BigNumber;
      }
    })(exports);
  }
});
var require_stringify = __commonJS({
  "node_modules/json-bigint/lib/stringify.js"(exports, module) {
    var BigNumber = require_bignumber();
    var JSON2 = module.exports;
    (function() {
      "use strict";
      function f(n) {
        return n < 10 ? "0" + n : n;
      }
      var cx = /[\u0000\u00ad\u0600-\u0604\u070f\u17b4\u17b5\u200c-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff0-\uffff]/g, escapable = /[\\\"\x00-\x1f\x7f-\x9f\u00ad\u0600-\u0604\u070f\u17b4\u17b5\u200c-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff0-\uffff]/g, gap, indent, meta = {
        // table of character substitutions
        "\b": "\\b",
        "	": "\\t",
        "\n": "\\n",
        "\f": "\\f",
        "\r": "\\r",
        '"': '\\"',
        "\\": "\\\\"
      }, rep;
      function quote(string) {
        escapable.lastIndex = 0;
        return escapable.test(string) ? '"' + string.replace(escapable, function(a) {
          var c = meta[a];
          return typeof c === "string" ? c : "\\u" + ("0000" + a.charCodeAt(0).toString(16)).slice(-4);
        }) + '"' : '"' + string + '"';
      }
      function str(key, holder) {
        var i, k, v, length, mind = gap, partial, value = holder[key], isBigNumber = value != null && (value instanceof BigNumber || BigNumber.isBigNumber(value));
        if (value && typeof value === "object" && typeof value.toJSON === "function") {
          value = value.toJSON(key);
        }
        if (typeof rep === "function") {
          value = rep.call(holder, key, value);
        }
        switch (typeof value) {
          case "string":
            if (isBigNumber) {
              return value;
            } else {
              return quote(value);
            }
          case "number":
            return isFinite(value) ? String(value) : "null";
          case "boolean":
          case "null":
          case "bigint":
            return String(value);
          // If the type is 'object', we might be dealing with an object or an array or
          // null.
          case "object":
            if (!value) {
              return "null";
            }
            gap += indent;
            partial = [];
            if (Object.prototype.toString.apply(value) === "[object Array]") {
              length = value.length;
              for (i = 0; i < length; i += 1) {
                partial[i] = str(i, value) || "null";
              }
              v = partial.length === 0 ? "[]" : gap ? "[\n" + gap + partial.join(",\n" + gap) + "\n" + mind + "]" : "[" + partial.join(",") + "]";
              gap = mind;
              return v;
            }
            if (rep && typeof rep === "object") {
              length = rep.length;
              for (i = 0; i < length; i += 1) {
                if (typeof rep[i] === "string") {
                  k = rep[i];
                  v = str(k, value);
                  if (v) {
                    partial.push(quote(k) + (gap ? ": " : ":") + v);
                  }
                }
              }
            } else {
              Object.keys(value).forEach(function(k2) {
                var v2 = str(k2, value);
                if (v2) {
                  partial.push(quote(k2) + (gap ? ": " : ":") + v2);
                }
              });
            }
            v = partial.length === 0 ? "{}" : gap ? "{\n" + gap + partial.join(",\n" + gap) + "\n" + mind + "}" : "{" + partial.join(",") + "}";
            gap = mind;
            return v;
        }
      }
      if (typeof JSON2.stringify !== "function") {
        JSON2.stringify = function(value, replacer, space) {
          var i;
          gap = "";
          indent = "";
          if (typeof space === "number") {
            for (i = 0; i < space; i += 1) {
              indent += " ";
            }
          } else if (typeof space === "string") {
            indent = space;
          }
          rep = replacer;
          if (replacer && typeof replacer !== "function" && (typeof replacer !== "object" || typeof replacer.length !== "number")) {
            throw new Error("JSON.stringify");
          }
          return str("", { "": value });
        };
      }
    })();
  }
});
var require_parse = __commonJS({
  "node_modules/json-bigint/lib/parse.js"(exports, module) {
    var BigNumber = null;
    var suspectProtoRx = /(?:_|\\u005[Ff])(?:_|\\u005[Ff])(?:p|\\u0070)(?:r|\\u0072)(?:o|\\u006[Ff])(?:t|\\u0074)(?:o|\\u006[Ff])(?:_|\\u005[Ff])(?:_|\\u005[Ff])/;
    var suspectConstructorRx = /(?:c|\\u0063)(?:o|\\u006[Ff])(?:n|\\u006[Ee])(?:s|\\u0073)(?:t|\\u0074)(?:r|\\u0072)(?:u|\\u0075)(?:c|\\u0063)(?:t|\\u0074)(?:o|\\u006[Ff])(?:r|\\u0072)/;
    var json_parse = function(options) {
      "use strict";
      var _options = {
        strict: false,
        // not being strict means do not generate syntax errors for "duplicate key"
        storeAsString: false,
        // toggles whether the values should be stored as BigNumber (default) or a string
        alwaysParseAsBig: false,
        // toggles whether all numbers should be Big
        useNativeBigInt: false,
        // toggles whether to use native BigInt instead of bignumber.js
        protoAction: "error",
        constructorAction: "error"
      };
      if (options !== void 0 && options !== null) {
        if (options.strict === true) {
          _options.strict = true;
        }
        if (options.storeAsString === true) {
          _options.storeAsString = true;
        }
        _options.alwaysParseAsBig = options.alwaysParseAsBig === true ? options.alwaysParseAsBig : false;
        _options.useNativeBigInt = options.useNativeBigInt === true ? options.useNativeBigInt : false;
        if (typeof options.constructorAction !== "undefined") {
          if (options.constructorAction === "error" || options.constructorAction === "ignore" || options.constructorAction === "preserve") {
            _options.constructorAction = options.constructorAction;
          } else {
            throw new Error(
              `Incorrect value for constructorAction option, must be "error", "ignore" or undefined but passed ${options.constructorAction}`
            );
          }
        }
        if (typeof options.protoAction !== "undefined") {
          if (options.protoAction === "error" || options.protoAction === "ignore" || options.protoAction === "preserve") {
            _options.protoAction = options.protoAction;
          } else {
            throw new Error(
              `Incorrect value for protoAction option, must be "error", "ignore" or undefined but passed ${options.protoAction}`
            );
          }
        }
      }
      var at, ch, escapee = {
        '"': '"',
        "\\": "\\",
        "/": "/",
        b: "\b",
        f: "\f",
        n: "\n",
        r: "\r",
        t: "	"
      }, text2, error = function(m) {
        throw {
          name: "SyntaxError",
          message: m,
          at,
          text: text2
        };
      }, next = function(c) {
        if (c && c !== ch) {
          error("Expected '" + c + "' instead of '" + ch + "'");
        }
        ch = text2.charAt(at);
        at += 1;
        return ch;
      }, number = function() {
        var number2, string2 = "";
        if (ch === "-") {
          string2 = "-";
          next("-");
        }
        while (ch >= "0" && ch <= "9") {
          string2 += ch;
          next();
        }
        if (ch === ".") {
          string2 += ".";
          while (next() && ch >= "0" && ch <= "9") {
            string2 += ch;
          }
        }
        if (ch === "e" || ch === "E") {
          string2 += ch;
          next();
          if (ch === "-" || ch === "+") {
            string2 += ch;
            next();
          }
          while (ch >= "0" && ch <= "9") {
            string2 += ch;
            next();
          }
        }
        number2 = +string2;
        if (!isFinite(number2)) {
          error("Bad number");
        } else {
          if (BigNumber == null) BigNumber = require_bignumber();
          if (string2.length > 15)
            return _options.storeAsString ? string2 : _options.useNativeBigInt ? BigInt(string2) : new BigNumber(string2);
          else
            return !_options.alwaysParseAsBig ? number2 : _options.useNativeBigInt ? BigInt(number2) : new BigNumber(number2);
        }
      }, string = function() {
        var hex, i, string2 = "", uffff;
        if (ch === '"') {
          var startAt = at;
          while (next()) {
            if (ch === '"') {
              if (at - 1 > startAt) string2 += text2.substring(startAt, at - 1);
              next();
              return string2;
            }
            if (ch === "\\") {
              if (at - 1 > startAt) string2 += text2.substring(startAt, at - 1);
              next();
              if (ch === "u") {
                uffff = 0;
                for (i = 0; i < 4; i += 1) {
                  hex = parseInt(next(), 16);
                  if (!isFinite(hex)) {
                    break;
                  }
                  uffff = uffff * 16 + hex;
                }
                string2 += String.fromCharCode(uffff);
              } else if (typeof escapee[ch] === "string") {
                string2 += escapee[ch];
              } else {
                break;
              }
              startAt = at;
            }
          }
        }
        error("Bad string");
      }, white = function() {
        while (ch && ch <= " ") {
          next();
        }
      }, word = function() {
        switch (ch) {
          case "t":
            next("t");
            next("r");
            next("u");
            next("e");
            return true;
          case "f":
            next("f");
            next("a");
            next("l");
            next("s");
            next("e");
            return false;
          case "n":
            next("n");
            next("u");
            next("l");
            next("l");
            return null;
        }
        error("Unexpected '" + ch + "'");
      }, value, array = function() {
        var array2 = [];
        if (ch === "[") {
          next("[");
          white();
          if (ch === "]") {
            next("]");
            return array2;
          }
          while (ch) {
            array2.push(value());
            white();
            if (ch === "]") {
              next("]");
              return array2;
            }
            next(",");
            white();
          }
        }
        error("Bad array");
      }, object2 = function() {
        var key, object3 = Object.create(null);
        if (ch === "{") {
          next("{");
          white();
          if (ch === "}") {
            next("}");
            return object3;
          }
          while (ch) {
            key = string();
            white();
            next(":");
            if (_options.strict === true && Object.hasOwnProperty.call(object3, key)) {
              error('Duplicate key "' + key + '"');
            }
            if (suspectProtoRx.test(key) === true) {
              if (_options.protoAction === "error") {
                error("Object contains forbidden prototype property");
              } else if (_options.protoAction === "ignore") {
                value();
              } else {
                object3[key] = value();
              }
            } else if (suspectConstructorRx.test(key) === true) {
              if (_options.constructorAction === "error") {
                error("Object contains forbidden constructor property");
              } else if (_options.constructorAction === "ignore") {
                value();
              } else {
                object3[key] = value();
              }
            } else {
              object3[key] = value();
            }
            white();
            if (ch === "}") {
              next("}");
              return object3;
            }
            next(",");
            white();
          }
        }
        error("Bad object");
      };
      value = function() {
        white();
        switch (ch) {
          case "{":
            return object2();
          case "[":
            return array();
          case '"':
            return string();
          case "-":
            return number();
          default:
            return ch >= "0" && ch <= "9" ? number() : word();
        }
      };
      return function(source, reviver) {
        var result;
        text2 = source + "";
        at = 0;
        ch = " ";
        result = value();
        white();
        if (ch) {
          error("Syntax error");
        }
        return typeof reviver === "function" ? (function walk(holder, key) {
          var k, v, value2 = holder[key];
          if (value2 && typeof value2 === "object") {
            Object.keys(value2).forEach(function(k2) {
              v = walk(value2, k2);
              if (v !== void 0) {
                value2[k2] = v;
              } else {
                delete value2[k2];
              }
            });
          }
          return reviver.call(holder, key, value2);
        })({ "": result }, "") : result;
      };
    };
    module.exports = json_parse;
  }
});
var require_json_bigint = __commonJS({
  "node_modules/json-bigint/index.js"(exports, module) {
    var json_stringify = require_stringify().stringify;
    var json_parse = require_parse();
    module.exports = function(options) {
      return {
        parse: json_parse(options),
        stringify: json_stringify
      };
    };
    module.exports.parse = json_parse();
    module.exports.stringify = json_stringify;
  }
});
var import_json_bigint = __toESM(require_json_bigint(), 1);
const crypto3 = (() => { const m = __requireShim("node:crypto"); return m && m.default ? m.default : m; })();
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
const buffer = (() => { const m = __requireShim("node:buffer"); return m && m.default ? m.default : m; })(); const { Buffer: Buffer2 } = __requireShim("node:buffer");
const { types } = __requireShim("node:util");
var isUtf8 = buffer.isUtf8 ?? ((bytes2) => Buffer2.from(bytes2.toString("utf8")).equals(bytes2));
var CompatTextDecoder = class {
  constructor(encoding, options = {}) {
    const NativeTextDecoder = globalThis.TextDecoder;
    let decoder;
    try {
      return new NativeTextDecoder(encoding, options);
    } catch (error) {
      if (error?.code !== "ERR_NO_ICU" || !options?.fatal) throw error;
      decoder = new NativeTextDecoder(encoding, { fatal: false, ignoreBOM: Boolean(options.ignoreBOM) });
      if (decoder.encoding !== "utf-8") throw error;
    }
    return {
      encoding: decoder.encoding,
      fatal: true,
      ignoreBOM: decoder.ignoreBOM,
      decode(input, decodeOptions = {}) {
        if (decodeOptions?.stream) throw new TypeError("无 ICU 的 UTF-8 回退仅支持完整输入");
        let bytes2;
        if (ArrayBuffer.isView(input)) bytes2 = Buffer2.from(input.buffer, input.byteOffset, input.byteLength);
        else if (types.isAnyArrayBuffer(input)) bytes2 = Buffer2.from(input);
        else return decoder.decode(input, decodeOptions);
        if (types.isSharedArrayBuffer(bytes2.buffer)) bytes2 = Buffer2.from(bytes2);
        if (!isUtf8(bytes2)) {
          throw Object.assign(new TypeError("The encoded data was not valid for encoding utf-8"), { code: "ERR_ENCODING_INVALID_ENCODED_DATA" });
        }
        return decoder.decode(bytes2, decodeOptions);
      }
    };
  }
};
function decodeStrictUtf8(bytes2) {
  return new CompatTextDecoder("utf-8", { fatal: true }).decode(bytes2);
}
const crypto2 = (() => { const m = __requireShim("node:crypto"); return m && m.default ? m.default : m; })();
var MAX_PACKET_BYTES = 16 * 1024 * 1024;
var MAX_PLAINTEXT_BYTES = 4 * 1024 * 1024;
var MAX_BOOTSTRAP_BYTES = 8 * 1024 * 1024;
var MAX_SECRET_BYTES = 4096;
var CODE_SLOT_SECONDS = 3600;
var WIRE_MASK_DOMAIN = "wire-code-mask";
var INTEGRITY_DOMAIN = "payload-integrity";
var BOOTSTRAP_MASK = Buffer.from("21caab4890ce93bbb7a4231991fff4ddb434ed91730345e330f13b6a3c670fbf", "hex");
var BOOTSTRAP_VERSION_MASK = Buffer.from("9b538b48", "hex");
var V3_ALGORITHMS = [
  { fp: 25, mcId: 2, keyLength: 16 },
  { fp: 59, mcId: 5, keyLength: 44 },
  { fp: 117, mcId: 6, keyLength: 16 },
  { fp: 130, mcId: 3, keyLength: 0 },
  { fp: 154, mcId: 4, keyLength: 16 },
  { fp: 228, mcId: 1, keyLength: 8 }
];
var ALGORITHM_FPS = V3_ALGORITHMS.map((algorithm) => algorithm.fp);
var SBOX = Buffer.from("637c777bf26b6fc53001672bfed7ab76ca82c97dfa5947f0add4a2af9ca472c0b7fd9326363ff7cc34a5e5f171d8311504c723c31896059a071280e2eb27b27509832c1a1b6e5aa0523bd6b329e32f8453d100ed20fcb15b6acbbe394a4c58cfd0efaafb434d338545f9027f503c9fa851a3408f929d38f5bcb6da2110fff3d2cd0c13ec5f974417c4a77e3d645d197360814fdc222a908846eeb814de5e0bdbe0323a0a4906245cc2d3ac629195e479e7c8376d8dd54ea96c56f4ea657aae08ba78252e1ca6b4c6e8dd741f4bbd8b8a703eb5664803f60e613557b986c11d9ee1f8981169d98e949b1e87e9ce5528df8ca1890dbfe6426841992d0fb054bb16", "hex");
function boundedBuffer(value, name, limit) {
  requireBuffer(value, name);
  if (value.length > limit) throw new RangeError(name + " exceeds the protocol size limit");
  return value;
}
function protocolSecret(value) {
  const secret2 = boundedBuffer(value, "secret", MAX_SECRET_BYTES);
  if (!secret2.length) throw new RangeError("Secret must not be empty");
  return secret2;
}
var BASE64_ALPHABET = Buffer.from("ghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/abcdef", "ascii");
var BASE64_REVERSE = new Int16Array(256).fill(-1);
for (let index = 0; index < BASE64_ALPHABET.length; index++) {
  BASE64_REVERSE[BASE64_ALPHABET[index]] = index;
}
function requireBuffer(value, name) {
  if (!Buffer.isBuffer(value)) throw new TypeError(`${name} must be a Buffer`);
}
function requireKey(key, length) {
  requireBuffer(key, "key");
  if (key.length !== length) throw new RangeError(`key must contain ${length} bytes`);
}
function magicXor(input, key, decrypt = false) {
  requireBuffer(input, "input");
  requireKey(key, 8);
  const output = Buffer.alloc(input.length);
  let feedback = 90;
  for (let index = 0; index < input.length; index++) {
    const value = input[index];
    const mask = key[index & 7] ^ index + feedback & 255;
    if (decrypt) {
      output[index] = (value >>> 3 | value << 5) ^ mask;
      feedback = value;
    } else {
      const mixed = value ^ mask;
      output[index] = mixed << 3 | mixed >>> 5;
      feedback = output[index];
    }
  }
  return output;
}
function magicRc4(input, key, _decrypt = false) {
  requireBuffer(input, "input");
  requireKey(key, 16);
  const state = Buffer.alloc(256);
  for (let index = 0; index < 256; index++) state[index] = index + 13 & 255;
  let j = 0;
  for (let i2 = 0; i2 < 256; i2++) {
    j = j + state[i2] + key[i2 & 15] + (i2 ^ 170) & 255;
    [state[i2], state[j]] = [state[j], state[i2]];
  }
  const output = Buffer.alloc(input.length);
  let i = 17;
  j = 34;
  for (let index = 0; index < input.length; index++) {
    i = i + j + 1 & 255;
    j = j + state[i] & 255;
    [state[i], state[j]] = [state[j], state[i]];
    const position = (state[i] + state[j] ^ key[index & 15]) & 255;
    output[index] = input[index] ^ state[position];
  }
  return output;
}
function magicBase64Encode(input) {
  requireBuffer(input, "input");
  const remaining = input.length % 3;
  const output = Buffer.alloc(Math.floor(input.length / 3) * 4 + (remaining ? remaining + 1 : 0));
  let read = 0;
  let write = 0;
  while (read + 2 < input.length) {
    const packed = input[read] << 16 | input[read + 1] << 8 | input[read + 2];
    output[write++] = BASE64_ALPHABET[packed >>> 18 & 63];
    output[write++] = BASE64_ALPHABET[packed >>> 12 & 63];
    output[write++] = BASE64_ALPHABET[packed >>> 6 & 63];
    output[write++] = BASE64_ALPHABET[packed & 63];
    read += 3;
  }
  if (remaining) {
    const first = input[read];
    const second = remaining === 2 ? input[read + 1] : 0;
    output[write++] = BASE64_ALPHABET[first >>> 2];
    output[write++] = BASE64_ALPHABET[(first & 3) << 4 | second >>> 4];
    if (remaining === 2) output[write] = BASE64_ALPHABET[(second & 15) << 2];
  }
  return output;
}
function magicBase64Decode(input) {
  requireBuffer(input, "input");
  const output = Buffer.alloc(Math.floor(input.length / 4) * 3 + Math.max(0, input.length % 4 - 1));
  let read = 0;
  let write = 0;
  while (read + 3 < input.length) {
    const packed = BASE64_REVERSE[input[read]] << 18 | BASE64_REVERSE[input[read + 1]] << 12 | BASE64_REVERSE[input[read + 2]] << 6 | BASE64_REVERSE[input[read + 3]];
    output[write++] = packed >>> 16 & 255;
    output[write++] = packed >>> 8 & 255;
    output[write++] = packed & 255;
    read += 4;
  }
  const remaining = input.length - read;
  if (remaining >= 2) {
    let packed = BASE64_REVERSE[input[read]] << 18 | BASE64_REVERSE[input[read + 1]] << 12;
    if (remaining === 3) packed |= BASE64_REVERSE[input[read + 2]] << 6;
    output[write++] = packed >>> 16 & 255;
    if (remaining === 3) output[write] = packed >>> 8 & 255;
  }
  return output;
}
function magicBase64(input, _key, decrypt = false) {
  return decrypt ? magicBase64Decode(input) : magicBase64Encode(input);
}
var teaDelta = 3084996963;
var rotateLeft = (value, bits) => (value << bits | value >>> 32 - bits) >>> 0;
function paddedBlock8(input, decrypt) {
  const data = Buffer.from(input);
  if (decrypt) {
    if (!data.length || data.length % 8) throw new Error("密文长度无效");
    return data;
  }
  const count = 8 - data.length % 8;
  return Buffer.concat([data, Buffer.alloc(count, count)]);
}
function unpadBlock8(data) {
  const count = data.at(-1);
  if (!count || count > 8 || !data.subarray(-count).every((byte) => byte === count)) throw new Error("填充无效");
  return data.subarray(0, -count);
}
function magicTea(input, key, decrypt = false) {
  key = Buffer.from(key);
  if (key.length !== 16) throw new Error("TEA密钥长度无效");
  const k = Array.from({ length: 4 }, (_, index) => key.readUInt32BE(index * 4));
  const data = paddedBlock8(input, decrypt);
  const result = Buffer.alloc(data.length);
  for (let offset = 0; offset < data.length; offset += 8) {
    let left = data.readUInt32BE(offset);
    let right = data.readUInt32BE(offset + 4);
    let sum = decrypt ? Math.imul(teaDelta, 32) >>> 0 : 0;
    for (let round = 0; round < 32; round++) {
      if (decrypt) {
        right = right - ((left << 5) + k[2] ^ (left >>> 3) + k[3] ^ left + sum) >>> 0;
        left = left - ((right << 5) + k[0] ^ (right >>> 3) + k[1] ^ right + sum) >>> 0;
        sum = sum - teaDelta >>> 0;
      } else {
        sum = sum + teaDelta >>> 0;
        left = left + ((right << 5) + k[0] ^ (right >>> 3) + k[1] ^ right + sum) >>> 0;
        right = right + ((left << 5) + k[2] ^ (left >>> 3) + k[3] ^ left + sum) >>> 0;
      }
    }
    result.writeUInt32BE(left, offset);
    result.writeUInt32BE(right, offset + 4);
  }
  return decrypt ? unpadBlock8(result) : result;
}
function magicChaCha20(input, key) {
  key = Buffer.from(key);
  if (key.length !== 44) throw new Error("ChaCha20密钥长度无效");
  const data = Buffer.from(input);
  const result = Buffer.alloc(data.length);
  const initial = new Uint32Array([
    1768374637,
    1212358755,
    1634222913,
    1968132640,
    ...Array.from({ length: 8 }, (_, index) => key.readUInt32LE(index * 4)),
    1,
    ...Array.from({ length: 3 }, (_, index) => key.readUInt32LE(32 + index * 4))
  ]);
  for (let offset = 0; offset < data.length; offset += 64) {
    const state = Uint32Array.from(initial);
    const quarter = (a, b, c, d) => {
      state[a] += state[b];
      state[d] = rotateLeft(state[d] ^ state[a], 15);
      state[c] += state[d];
      state[b] = rotateLeft(state[b] ^ state[c], 11);
      state[a] += state[b];
      state[d] = rotateLeft(state[d] ^ state[a], 9);
      state[c] += state[d];
      state[b] = rotateLeft(state[b] ^ state[c], 6);
    };
    for (let round = 0; round < 10; round++) {
      quarter(0, 4, 8, 12);
      quarter(1, 5, 9, 13);
      quarter(2, 6, 10, 14);
      quarter(3, 7, 11, 15);
      quarter(0, 5, 10, 15);
      quarter(1, 6, 11, 12);
      quarter(2, 7, 8, 13);
      quarter(3, 4, 9, 14);
    }
    const block = Buffer.alloc(64);
    for (let index = 0; index < 16; index++) block.writeUInt32LE(state[index] + initial[index] >>> 0, index * 4);
    for (let index = 0; index < Math.min(64, data.length - offset); index++) result[offset + index] = data[offset + index] ^ block[index];
    initial[12]++;
  }
  return result;
}
var blowfishSeed = Buffer.from(
  "rBmk/jAo1uaiPSWijOX8znamwElYsmJILUiKbk1FrVhsumQj1e2k0iazIoSncByHRRYhIMEGRVsjjcepSiuo9GoUxDTOlDLZRKADDgRzS0oMNdoQ+wO90mSeFU7rd9s4Co0WkkQbBADp/N3xT6lKB//g28PthwpnbDMrtnQqUeC77DibR2aK9y9tLDtvjTUKzPYx9NFnyVPUoU6t24Y5sHANSenu7N17DQomHnL2J3o4WxFbEAXwNMZJ4H6BAlbkrF6iSY+uNkb32ffPAf78H3e90ZSNhSf7LJIMxa3nbam3EOLJHa5CUpblAoSzflwPEbKgcCh9sPEGISoTiY1R/g2OTZN3DKgb9UkCb9wdgb2hN0cP1PRmkB5YGhMLDDAS2hGBqrFLAJ5NI1g7dckcfxndWJfVBuRv2YPHdL4wo9DRTkwl2V78j/dTuVTMKkeIvP1tWshT8NdGJWSg/W5QwdzHhYJZib4M7d075y9oJYVVlk3paWYaj0r5Pzcc4LzcnvkPdTQJoNVah/QGjzWTKj7VVFYo4FugrRtxpk8spjI00WUWIF9qBE13EtYyj3JRUV6s7O+ahX7245itol6k7rbH/3ZL/sqSZZ7t9xYWri7wVD5w9ecLikDiVWPUzpMX2dfku5u6zFelSxNs1kWjH95K0fl80kDjV7QfZX18j1PfWCaj9+3q9seYvW2JqB57FYoq+KDcKBMtvJArRpzW3d2Nonva+VAAIcKRUzg91tRlvB0+W5wRaAlN3i3hJQxWfUhOGFL/Vdmsc9PAoMAPM8y+8g5mjrNCY3+S2rL3ZbA9D6rdTJvRmNhdvQ8cGGHf6cPow7HckoR168DlXsCeLYHvpm5xcxKe3KO6fsv9n0BrKlYrlXcwZPf8dgrvo8pceX5q1/0f0k76hois/MFqnkh00kjWBhacvpj1K49g+zPKqWHvMoQXGuZApXdv3DSCakpJU0JjuywBOvuFFWG+agw5D/D1ISbDoNmGUrywiysLncTKpfRM4UU+KL4KD8q0kRtltrGXZ3uK+ke7SynCqZXaL7ckYBuQ9EdJPjfuyQ80EWh7vwu5IWnVXzkUTtaEn8HbyTJbB1uzxJkRWGaZ4yL8jSqLzRlIFnw4eNp3ucG2SjbCW521CM9zaAqeMIrZXtdMHO5UJ+uJCSd2nXQZ4D/3DwPOu11fxPdWsKNPwknrNTNx2Jh3vleBhTJoLUUXo5eedd5I/XlRjmyG9k0QoKxU7ONI1IwiWoGOLud5Zx0msH2ZI/hIR1Uk0XqN7u3LDCOcmPdhySk/5GKuMtCazuON8UbKLsTBiWIrm8PtIfZ4GHe5SaU7WQZY4d+fVu95mSB+NDzo7qjsU9kb/xwAnBcPLjHCj9KPOV9zu+sw2atELtb7AISpkf4hIzfqZPNsix7WWzG5sBpNbJlkwbK5xV6XlkDchegyBAK1aeOu8FUG3atGdeL3fHoTF42SgbG8n3v0uuGL2CuQjYN7mSHf/nTO9b3pLmIYhzLZOQ5S8zrEbdnT/MgKSr8lYZ9hGUq4HrIs7kGxwyRxQ1kVudj8DFyzfpPbYBRJSinc62iu0ZRewVYcC2wJiRKnez2v8ncLjklL4mJQCh81Z4+rnMARPX5OK6BZyclsqQKAaO9rCrxOl2Uav5nwWnXsumiTKk0Bv2x65+hL8WqqNpJTkskqR4+U4NDNS6ElfqjHct3PaaOdFAx8Ueyx0ffyByizRT14K83VbHXoHx/RgkELA9P4CiIPv/X2eGArEyRx/GRHEpqgHE6plMI9yhkeyM2jOdKT4/O5+tVu38AMZBlYc71qKd70CPDDWeLt6kSzj4hrKYE04yS5hjAUVl1UtJntlQrk2Rbv1eU4oyPu2ot3etguoEIl1faST/omJukIYlVz4uhvNQNGTJ+T6jrT8hJDfAVwKcq1QyJsMoRJQOnQdHHfFxhq5VDjJ/FDJUdT0vEAWYAf5bFE5zQKWAOufNjhw2jKc9ZlOCuOJio3OHwMYxJYVa/59wuDw9XqOVaQbPdn92gcjMCaNLdrYDpgJ+SMNJ6QKvPk3qDFG+EU5qjp7LE3Ll3LIrnMFgc8jY550ii9FQamC+CC4OE//c/liPiNC9UJew0BNaICfR5nwRHEKBFqfKswoVgo5W/R2URza2xpd0sz3OGkTbK9NAmpVYtN0M0S05RbZ8vHAqs17hdBiYvb1V6TxwJRConbv/9XXxYs8SEBRIVX3rzGMN7C6dqURYJke/NDaZZ2QG8MvpITggVQlOox1T5UnSfzC1kDPSBIc2LhZM5SH8V404UCiScdGjTYv/YIcj8XGNJKsqw1hfIL5yDgNBFjqLBYu0NGgn9uaDbnRtZYdbf0k1gsZn8GigWqMihNFDscZc/E4BP78UJQ4J0kxxAxeud6+d7wglEZYsRVRkgTsoo+eSSr8zFzEAwEnJln5qE+6Aj42FDpnZunolv4QheoB9iBD1RNnNZfNy8/QH5q+jEpRgk/fJJCURzXSSRYdkvCQkjUeX+7w1lf++Wkq6ZL2oo9Ht4zyEb9LzftLsXOQbxu+5uCF/aus1A+oddG6dPPJZftqYc1OFA1SzBW64MPc/dHRHCF5U/B5U44/xcy9MswY/B/acMeUHdbC1z/5BaZY/kYBKtkediirHx/593//PT1YUSfbKefMU+n1JzUlTC245u1mbE5dlBfkQWgMOVS8EnseoRYFO41yf3+M1detQq8QADBFe1Cx5M6EdquCdN8dSwrqDMwsZRH6zRHGCgzhmdcxuplKAGvhPtf53NWUiuOsSDcrwfe57Z94P6xiJ4V9LdIhaqma7NW8a+Ul7ZVx9mIYZSoaSaY8o7fHdvy7m3pjYUPRqqGopov0VuQdTydFOmBbB1QYEu+xkiVduibH9iBOz0JYiKEcB/rs0yD/NYuXyFUAO00NQ10Xve/DIjR9CZH8mg6WfIQF/pxfW0LXhPzAF9eFjfW28ussNn4x+6nsjAt6AVPD4kgGgE1d+Ypx+NLVjWCk6PAEirEYVjP4tRdJ/KEE7MR3OuJbWkP9iOOzoLpDbi0q9LuxyAveHkg+vtl0sqlfX3ypihrPb2bKy+R5xFsY+k/RaSZPIU2SKEhs+NzeJXngchuJtVfuf/8PoROMV4xwIlz2/85nDSy2gBrmQzJ55NsOZqlRM4Ni9HvMDo77i4CUEA98b/FUAk7bNCdpI87bjHxIZ84+Q5+M04C/rS+dyng9uZk7yIg0jErjPqDvMY3bMzUYah6hjHfnGFU3I+CCtqhzG/NcQw9k14Qn49GVv8Xs11ZzlNblkc9LqEw3aNq1bmunE8//aO2fy9kSxhY70+sSW1heYbF2ASWwkVxMh7jclB3n7vT0xiUOBdvI0VgCaWIlwlwE8eTNXIVfYtJIcWUYvnpfoWdEAdYUkIk4DOMbTln43dOUt5/VsI/YtCkrsyyKzIeSHi05QcVYNqoRcX1Uv810bwDHir1uf1kcbGhxwdt553j1aAZtbnBROe+yS0b49TWIs3crqHDGAGMo3p+eTdfKYpdL355/nTlRJ9bnEZrWFg98eIGk2CcDOGXKWm1iIX7gS4rSCuQzhx1T19Xnx0SmKB6o8cFA/GOeny6ekFe3ttSNPy3Wb7tRuS61jX/G86wIbizokGRHypPy3DYX5K/RTgXj3cPOyyskU6khPCK7bH4lz6sq+cNuZvAVzVdmXI8whioCZPlkDDohRiW244OodcPESaDBU14YO9QJoqujfErXg6KPKU1sCT8mJxRI9StGX79eM5Mq/yJhwGMrtJnh877pbez1FaL7xSsmJ/N0jo0vugup0Zn5amKEmz1JIsoKAzmwd56Cb56qBNyPEEbcwPDtAhIkJWp6jMv80cBbk6VKJ52h1nSkP6C2O0Py9hbQeV6UneEiyjXIyLjGm7ohbKsYnwlhGfV7qxzP81NIiYH2TvYhNpHwR7JporiLUXqduDooZJeGSayByI3nVOw+wdnPfqDF2EShJpRBqGZQZ/2e6P8IuJ6URnLZQ4Bs6YXTksaqnOQNcq6aHpEnt7ojZTVfV7Cal34gn8vw5tct+cRXdVBEOSRQtpDUofQLArggUfAynVZAiea81HT60u1SlgjolzK+pQ2zW71lzwXYrOe0RPfhNSAQBU0BIk2liKui4wo3eIUW+g071ah6vRLZbuXKYPtFQbwC6oiBR/H3q0gUn8meK+x95d18YZzFFB07W5Cnj6URNJo//lVHiPVR5w5bsYSA7e5vL2geqzSNJjCHidwkq3fqEhk6mBYAxvSfKrcUgF/iYMePMRfjoazgoInZxkq3Tf5wZZ3wWmSW7yZprvJiopzmYlDSOeCu1IZeg0viEECubujN8sz7u+duDVn7MRedJDwFmyKwknS6hVE0l/Kq7hbzoQeP4Uorhn8oQOZ8wqAd/Mz+G5h5PIzO4+kB4qcF7HxnWZgWd3nhkd3m4Zn3xNv3obj9Kph3KA6ZLgw6E8d83QJfN5oW4ee/kYL/Jf2b4ur9DJnp9ys9BlD7PGpBWgOxgiJbmOd30Yc5gzO6+9rxv11dQOzLRgEBy38ZyD5NcMXLPzqMd+MvSF1frY/WVbsuB1vr5JtqHgcyFMTuDTP2pyCqDr6qiM/ydQEuIn4u6qbdWgR6i+G+dE7E+P8Om4u2Vy8eutsJ+ILbwvSXc8w7RNhlUv/VK/IKetmpIwEgSKBktcvAzwaZElOdb8HGbOQWQHQ0EpklrLNXP1Q7aZecl2FbYUEQC56y+WLp41q6Dp48w4KsZ8z4ANtwrDeXr0AOE0WeAaaoBPRu7C6jj+e1RHzdcQEDn/3u5uge6c7guooltjFP1HMEi6bPoWtwrkLQQBfyG2rcc+zl2B5KiFeIkTXoG3EOv1V2uNpY+A+vug7pFmlfJA+nycoGO2G26IB58aB2sGQkbZg/TXIJE/NSHGFTt41P/1C7YUVrxDApQq9Us7NwDire/8S1tz+1RIaJ82Q7m0BjJqdSrqgNI4wKImcDTTbOxi8x1mPyVShOPWgNH3qtXZaZzPPpk3JJWj92w+EiBdLvj4Yq4Er8BQ4DvHk9/l+PdacaCujkWvanyU5jaESAGrr6otdcIJKDk6+hhuoDgA0BBT8Tm1LvbLvvRdRYAGjI56eqxZ09hNNCyGVGh0R/+hf6x+YbGVPBpWtebyvRnQL8koaJc/3cUyB8D2cbzLJRBdCaq/14MMdX2cKXIrn9Asxo/RV0VCG+0FmQ0IjETW0FSi25QrkkzIO/gxizk6XctiBg9kjY6crJuCXxNIngN1BfswwhbIMtECEUglu7pwabi9TUSfEXO907DamW7hitko2L9SP5yC+5bN8LmWyE95kGOvfsGFUzvBPXPKRjF15Jp8Bgi/6Sdq9zPjQtAguF5LjEKeSlZF0QrMjuLYpZmt7ZL/r1pp1xLC2tGXzdI1+zyTi00HIPJDyGNDiqigV1aTa4WGZmf4NqJQeJCYAqfeHLD/gdZDy4pCcDu+DeTNQ37qzqpx7oRfbzfKsnDI31xxXtqa1uiQxpUik8khglfkIy1pVL5MHn2H0ojRQC5nZCmqlNf5hgA==",
  "base64"
);
var blowfishInitial = Uint32Array.from({ length: 1042 }, (_, i) => blowfishSeed.readUInt32LE(i * 4));
function magicBlowfish(input, key, decrypt = false) {
  key = Buffer.from(key);
  if (key.length !== 16) throw new Error("Blowfish密钥长度无效");
  const box = Uint32Array.from(blowfishInitial);
  const f = (value) => (box[18 + (value >>> 24)] + box[274 + (value >>> 16 & 255)] ^ box[530 + (value >>> 8 & 255)]) + box[786 + (value & 255)] >>> 0;
  const block = (left2, right2, reverse = false) => {
    for (let index = 0; index < 16; index++) {
      left2 = (left2 ^ box[reverse ? 17 - index : index]) >>> 0;
      right2 = (right2 ^ f(left2)) >>> 0;
      [left2, right2] = [right2, left2];
    }
    return [(right2 ^ box[reverse ? 0 : 17]) >>> 0, (left2 ^ box[reverse ? 1 : 16]) >>> 0];
  };
  for (let index = 0; index < 18; index++) box[index] ^= key.readUInt32BE(index * 4 % 16);
  let left = 0, right = 0;
  for (let index = 0; index < 1042; index += 2) {
    [left, right] = block(left, right);
    box[index] = left;
    box[index + 1] = right;
  }
  const data = paddedBlock8(input, decrypt);
  const result = Buffer.alloc(data.length);
  for (let offset = 0; offset < data.length; offset += 8) {
    const [first, second] = block(data.readUInt32BE(offset), data.readUInt32BE(offset + 4), decrypt);
    result.writeUInt32BE(first, offset);
    result.writeUInt32BE(second, offset + 4);
  }
  return decrypt ? unpadBlock8(result) : result;
}
function transpose(input) {
  const result = Buffer.alloc(input.length);
  for (let offset = 0; offset < input.length; offset += 16) {
    for (let row = 0; row < 4; row++) for (let column = 0; column < 4; column++) result[offset + row * 4 + column] = input[offset + row + column * 4];
  }
  return result;
}
function streamXor(input, key) {
  const state = Buffer.from(SBOX), result = Buffer.alloc(input.length);
  let j = 0;
  for (let i2 = 0; i2 < 256; i2++) {
    j = j + state[i2] + key[i2 % key.length] & 255;
    [state[i2], state[j]] = [state[j], state[i2]];
    state[j] ^= 102;
  }
  let i = 0;
  j = 0;
  for (let n = 0; n < input.length; n++) {
    i = i + 1 & 255;
    j = j + state[i] & 255;
    [state[i], state[j]] = [state[j], state[i]];
    result[n] = input[n] ^ state[state[i] + state[j] & 255] ^ n + 52 & 255;
  }
  return result;
}
function maes(input, key, iv, decrypt = false) {
  input = boundedBuffer(input, "input", decrypt ? MAX_PACKET_BYTES : MAX_PLAINTEXT_BYTES);
  key = protocolSecret(key);
  iv = boundedBuffer(iv, "iv", 16);
  if (key.length < 16 || iv.length !== 16) throw new Error("MAES 输入长度或填充无效");
  let bytes2 = Buffer.from(input);
  if (decrypt) {
    if (!bytes2.length || bytes2.length % 16) throw new Error("MAES 密文长度无效");
    bytes2 = streamXor(bytes2, key);
  } else {
    const padding2 = 16 - bytes2.length % 16;
    bytes2 = Buffer.concat([bytes2, Buffer.alloc(padding2, padding2)]);
  }
  const cipher = decrypt ? crypto2.createDecipheriv("aes-128-cbc", key.subarray(0, 16), transpose(iv)) : crypto2.createCipheriv("aes-128-cbc", key.subarray(0, 16), transpose(iv));
  cipher.setAutoPadding(false);
  const result = transpose(Buffer.concat([cipher.update(transpose(bytes2)), cipher.final()]));
  if (!decrypt) return streamXor(result, key);
  const padding = result.at(-1);
  if (!padding || padding > 16 || !result.subarray(-padding).every((byte) => byte === padding)) throw new Error("MAES 填充无效");
  return result.subarray(0, -padding);
}
var sha256 = (...parts) => parts.reduce((hash, part) => hash.update(part), crypto2.createHash("sha256")).digest();
var hmac = (key, message) => crypto2.createHmac("sha256", key).update(message).digest();
var be64 = (value) => {
  const bytes2 = Buffer.alloc(8);
  bytes2.writeBigInt64BE(BigInt(value));
  return bytes2;
};
function nativeAliasedHmacSha256(key, message) {
  const bytes2 = Buffer.from(key);
  if (bytes2.length !== 32) throw new Error("Aliased HMAC state must be 32 bytes");
  const pad = (value) => Buffer.concat([value, Buffer.alloc(32)]);
  const inner = sha256(Buffer.from(pad(bytes2).map((byte) => byte ^ 54)), message);
  return sha256(Buffer.from(pad(inner).map((byte) => byte ^ 92)), inner);
}
function makeCode(seed, nodeCount = 0) {
  if (!Number.isInteger(nodeCount)) throw new Error("Invalid node count");
  const count = Math.max(2, Math.min(8, nodeCount > 0 ? nodeCount : 2 + seed[1] % 3));
  const code = Buffer.alloc(count + 1);
  code[0] = count;
  let state = seed;
  for (let index = 0; index < count; index++) {
    code[index + 1] = ALGORITHM_FPS[state[0] % ALGORITHM_FPS.length];
    state = nativeAliasedHmacSha256(state, Buffer.from([index]));
  }
  return code;
}
function secondsOf(value) {
  if (!Number.isSafeInteger(value)) throw new Error("Invalid timestamp");
  return value;
}
function deriveCode(secret2, timeSeconds, nodeCount = 0) {
  secret2 = protocolSecret(secret2);
  const slot = Math.trunc(secondsOf(timeSeconds) / CODE_SLOT_SECONDS);
  return makeCode(hmac(secret2, be64(slot)), nodeCount);
}
function deriveWireMask(secret2, slot) {
  secret2 = protocolSecret(secret2);
  return hmac(secret2, Buffer.concat([be64(secondsOf(slot)), Buffer.from(WIRE_MASK_DOMAIN)]));
}
function assembleBootstrapVersion(payloadBuffer) {
  requireKey(payloadBuffer, 4);
  return Buffer.from(payloadBuffer.map((value, index) => value ^ BOOTSTRAP_VERSION_MASK[index])).readUInt32BE();
}
function deriveBootstrapKeys(payloadBuffers, appId, timeSeconds) {
  if (!Array.isArray(payloadBuffers) || payloadBuffers.length !== 4 || !Number.isSafeInteger(timeSeconds)) throw new Error("Invalid bootstrap inputs");
  payloadBuffers.forEach((payload) => requireKey(payload, 8));
  if (typeof appId !== "string" && typeof appId !== "number") throw new Error("Invalid bootstrap app ID");
  const identifier2 = Buffer.from(String(appId), "utf8");
  if (!identifier2.length || identifier2.length > 256 || identifier2.includes(0)) throw new Error("Invalid bootstrap app ID");
  const packed = Buffer.concat(payloadBuffers);
  const key = Buffer.from(packed.map((value, index) => value ^ BOOTSTRAP_MASK[index]));
  const slot = Math.trunc(timeSeconds / 2592e3);
  return [0, -1, 1].map((offset) => crypto2.createHmac("sha512", key).update("bootstrap:" + String(appId) + ":" + String(slot + offset), "utf8").digest());
}
function parseBootstrapImage(input) {
  const bytes2 = boundedBuffer(input, "bootstrap image", MAX_BOOTSTRAP_BYTES);
  if (bytes2.length < 2 || bytes2[0] !== 255 || bytes2[1] !== 216) throw new Error("Bootstrap 缺少 JPEG 起始标记");
  let at = 2, scan = false, tail = -1;
  while (at < bytes2.length) {
    if (scan) while (at < bytes2.length && bytes2[at] !== 255) at++;
    else if (bytes2[at] !== 255) throw new Error("Bootstrap JPEG 标记损坏");
    while (at < bytes2.length && bytes2[at] === 255) at++;
    if (at >= bytes2.length) throw new Error("Bootstrap JPEG 标记被截断");
    const marker = bytes2[at++];
    if (marker === 217) {
      tail = at;
      break;
    }
    if (marker === 0 || marker >= 208 && marker < 216) {
      if (!scan) throw new Error("Bootstrap JPEG 扫描区外存在转义标记");
      continue;
    }
    if (marker === 1) continue;
    if (marker < 192 || marker >= 255 || marker === 216 || bytes2.length - at < 2) throw new Error("Bootstrap JPEG 段头损坏");
    const length2 = bytes2.readUInt16BE(at);
    if (length2 < 2 || length2 > bytes2.length - at) throw new Error("Bootstrap JPEG 段长度无效");
    at += length2;
    scan = marker === 218 || scan && marker === 220;
  }
  if (tail < 0 || bytes2.length - tail < 56 || !bytes2.subarray(tail, tail + 4).equals(Buffer.from([137, 80, 67, 71]))) {
    throw new Error("Bootstrap 配置尾部缺失");
  }
  const length = bytes2.readUInt32BE(tail + 4);
  if (!length || length % 16 || length !== bytes2.length - tail - 56) throw new Error("Bootstrap 密文长度无效");
  return {
    iv: bytes2.subarray(tail + 8, tail + 24),
    ciphertext: bytes2.subarray(tail + 24, tail + 24 + length),
    hmac: bytes2.subarray(tail + 24 + length)
  };
}
function decodeBootstrapImage(input, candidates) {
  if (!Array.isArray(candidates) || !candidates.length || candidates.length > 3) throw new Error("Invalid bootstrap candidates");
  candidates.forEach((candidate) => requireKey(candidate, 64));
  const payload = parseBootstrapImage(input);
  for (const candidate of candidates) {
    const key = candidate;
    const digest = crypto2.createHmac("sha256", key.subarray(32)).update(payload.iv).update(payload.ciphertext).digest();
    if (!crypto2.timingSafeEqual(digest, payload.hmac)) continue;
    const decipher = crypto2.createDecipheriv("aes-256-cbc", key.subarray(0, 32), payload.iv);
    const plain = Buffer.concat([decipher.update(payload.ciphertext), decipher.final()]);
    boundedBuffer(plain, "bootstrap plaintext", MAX_PLAINTEXT_BYTES);
    return JSON.parse(decodeStrictUtf8(plain));
  }
  throw new Error("Bootstrap HMAC 未匹配任何候选密钥");
}
var CHUNK_SIZE = 65536;
var CHUNK_MAGIC = Buffer.from("ECSM", "ascii");
var bytes = (value) => Buffer.isBuffer(value) ? value : Buffer.from(value);
function createV3Codec() {
  const domain = Buffer.from(INTEGRITY_DOMAIN);
  const byFp = new Map(V3_ALGORITHMS.map((algorithm) => [algorithm.fp, algorithm]));
  const tag = (secret2, packet) => crypto2.createHmac("sha256", secret2).update(domain).update(packet).digest();
  function nodesOf(code) {
    if (code.length < 2 || code.length > 9 || code[0] !== code.length - 1) throw new Error("Invalid V3 code length");
    return [...code.subarray(1)].map((fp) => {
      const algorithm = byFp.get(fp);
      if (!algorithm) throw new Error("Unknown V3 algorithm fingerprint");
      return algorithm;
    });
  }
  function maskOf(secret2, slot) {
    const mask = bytes(deriveWireMask(secret2, slot));
    if (mask.length !== 32) throw new Error("Invalid V3 wire mask length");
    return mask;
  }
  function run(input, nodes, keys, decrypt2 = false) {
    let result = input;
    for (let step = 0; step < nodes.length; step++) {
      const index = decrypt2 ? nodes.length - step - 1 : step;
      result = magicCipher(nodes[index].mcId, result, keys[index], decrypt2);
    }
    return result;
  }
  function encrypt(secretValue, inputValue, { timeSeconds = Math.trunc(Date.now() / 1e3), nodeCount = 0 } = {}) {
    const secret2 = bytes(secretValue), input = bytes(inputValue);
    if (!Number.isSafeInteger(timeSeconds)) throw new Error("Invalid V3 timestamp");
    const slot = Math.trunc(timeSeconds / CODE_SLOT_SECONDS);
    const code = deriveCode(secret2, timeSeconds, nodeCount);
    const nodes = nodesOf(code);
    const totalKeyLength = nodes.reduce((length, node) => length + node.keyLength, 0);
    const random = totalKeyLength ? crypto2.randomBytes(totalKeyLength) : Buffer.alloc(0);
    if (random.length !== totalKeyLength) throw new Error("Invalid V3 random material length");
    let keyOffset = 0;
    const keys = nodes.map((node) => {
      const key = random.subarray(keyOffset, keyOffset + node.keyLength);
      keyOffset += node.keyLength;
      return key;
    });
    const metadata = Buffer.alloc(totalKeyLength + nodes.length * 2);
    let metadataOffset = 0;
    keys.forEach((key) => {
      metadata.writeUInt16BE(key.length, metadataOffset);
      metadataOffset += 2;
      key.copy(metadata, metadataOffset);
      metadataOffset += key.length;
    });
    const chunked = input.length > CHUNK_SIZE;
    let payload;
    if (chunked) {
      const chunkCount = Math.ceil(input.length / CHUNK_SIZE);
      const chunkHeader = Buffer.alloc(12);
      CHUNK_MAGIC.copy(chunkHeader);
      chunkHeader.writeUInt16BE(1, 4);
      chunkHeader.writeUInt32BE(chunkCount, 8);
      const parts = [chunkHeader];
      let payloadLength = chunkHeader.length;
      for (let offset = 0; offset < input.length; offset += CHUNK_SIZE) {
        const encrypted = run(input.subarray(offset, offset + CHUNK_SIZE), nodes, keys);
        const length = Buffer.alloc(4);
        length.writeUInt32BE(encrypted.length);
        payloadLength += length.length + encrypted.length;
        if (payloadLength > MAX_PACKET_BYTES) throw new RangeError("V3 payload exceeds the protocol size limit");
        parts.push(length, encrypted);
      }
      payload = Buffer.concat(parts);
    } else {
      payload = run(input, nodes, keys);
    }
    const mask = maskOf(secret2, slot);
    const wireCode = Buffer.from(code);
    for (let index = 1; index < wireCode.length; index++) wireCode[index] ^= mask[index - 1 & 31];
    const header = Buffer.alloc(13 + code.length);
    header[0] = 3;
    header[1] = Number(chunked);
    header.writeBigInt64BE(BigInt(slot), 2);
    header[10] = code.length;
    wireCode.copy(header, 11);
    header.writeUInt16BE(metadata.length, 11 + code.length);
    if (header.length + metadata.length + payload.length + 32 > MAX_PACKET_BYTES) throw new RangeError("V3 envelope exceeds the protocol size limit");
    const packet = Buffer.concat([header, metadata, payload]);
    return Buffer.concat([packet, tag(secret2, packet)]);
  }
  function decrypt(secretValue, packetValue) {
    const secret2 = bytes(secretValue), packet = bytes(packetValue);
    if (packet.length < 47) throw new Error("Invalid V3 envelope");
    const content = packet.subarray(0, -32);
    if (!crypto2.timingSafeEqual(packet.subarray(-32), tag(secret2, content))) throw new Error("V3 integrity verification failed");
    if (packet[0] !== 3 || packet[1] > 1) throw new Error("Invalid V3 envelope");
    const slot = Number(content.readBigInt64BE(2));
    if (!Number.isSafeInteger(slot)) throw new Error("Invalid V3 time slot");
    const codeLength = content[10];
    if (13 + codeLength > content.length) throw new Error("Truncated V3 code");
    const code = Buffer.from(content.subarray(11, 11 + codeLength));
    const mask = maskOf(secret2, slot);
    for (let index = 1; index < code.length; index++) code[index] ^= mask[index - 1 & 31];
    const nodes = nodesOf(code);
    const metadataLength = content.readUInt16BE(11 + codeLength);
    let cursor = 13 + codeLength;
    const metadataEnd = cursor + metadataLength;
    if (metadataEnd > content.length) throw new Error("Truncated V3 metadata");
    const keys = nodes.map((node) => {
      if (cursor + 2 > metadataEnd) throw new Error("Truncated V3 key length");
      const length = content.readUInt16BE(cursor);
      cursor += 2;
      if (length !== node.keyLength || cursor + length > metadataEnd) throw new Error("Invalid V3 node key length");
      const key = content.subarray(cursor, cursor + length);
      cursor += length;
      return key;
    });
    if (cursor !== metadataEnd) throw new Error("Unexpected V3 metadata bytes");
    const payload = content.subarray(metadataEnd);
    if (packet[1] === 0) return boundedBuffer(run(payload, nodes, keys, true), "plaintext", MAX_PLAINTEXT_BYTES);
    if (payload.length < 12 || !payload.subarray(0, 4).equals(CHUNK_MAGIC) || payload.readUInt16BE(4) !== 1 || payload.readUInt16BE(6) !== 0) {
      throw new Error("Invalid V3 chunk header");
    }
    const count = payload.readUInt32BE(8);
    if (count === 0 || count > Math.floor((payload.length - 12) / 4)) throw new Error("Invalid V3 chunk count");
    const chunks = [];
    let plaintextLength = 0;
    cursor = 12;
    for (let index = 0; index < count; index++) {
      if (cursor + 4 > payload.length) throw new Error("Truncated V3 chunk length");
      const length = payload.readUInt32BE(cursor);
      cursor += 4;
      if (cursor + length > payload.length) throw new Error("Truncated V3 chunk");
      const chunk = run(payload.subarray(cursor, cursor + length), nodes, keys, true);
      if (chunk.length > CHUNK_SIZE) throw new Error("Invalid V3 plaintext chunk size");
      plaintextLength += chunk.length;
      if (plaintextLength > MAX_PLAINTEXT_BYTES) throw new RangeError("V3 plaintext exceeds the protocol size limit");
      chunks.push(chunk);
      cursor += length;
    }
    if (cursor !== payload.length) throw new Error("Unexpected V3 trailing bytes");
    return Buffer.concat(chunks);
  }
  return { encrypt, decrypt };
}
var primitives = [magicXor, magicRc4, magicBase64, magicTea, magicChaCha20, magicBlowfish];
function magicCipher(mcId, input, key, decrypt = false) {
  const algorithm = V3_ALGORITHMS.find((value) => value.mcId === mcId);
  if (!algorithm) throw new Error("Unknown MC primitive");
  boundedBuffer(input, "input", MAX_PACKET_BYTES);
  requireKey(key, algorithm.keyLength);
  const expectedLength = decrypt ? input.length : mcId === 3 ? Math.ceil(input.length / 3) * 4 : [4, 6].includes(mcId) ? (Math.floor(input.length / 8) + 1) * 8 : input.length;
  if (expectedLength > MAX_PACKET_BYTES) throw new RangeError("Primitive output exceeds the protocol size limit");
  return boundedBuffer(primitives[mcId - 1](input, key, decrypt), "output", MAX_PACKET_BYTES);
}
var v3Codec = createV3Codec();
function encryptV3(secretBuffer, inputBuffer, options = {}) {
  const secret2 = protocolSecret(secretBuffer);
  const input = boundedBuffer(inputBuffer, "plaintext", MAX_PLAINTEXT_BYTES);
  const { timeSeconds, nodeCount } = options;
  return v3Codec.encrypt(secret2, input, { timeSeconds, nodeCount });
}
function decryptV3(secretBuffer, packetBuffer) {
  const secret2 = protocolSecret(secretBuffer);
  const packet = boundedBuffer(packetBuffer, "packet", MAX_PACKET_BYTES);
  return v3Codec.decrypt(secret2, packet);
}
var REQUEST_TIMEOUT_MS = 12e3;
var INIT_TIMEOUT_MS = 3e4;
var MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
var CONNECTION_ERROR_CODES = new Set(["ECONNRESET", "ECONNREFUSED", "ECONNABORTED", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "ENETUNREACH", "EHOSTUNREACH", "EPIPE"]);
var BASE64_ALPHABET2 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
var addressingJson = (0, import_json_bigint.default)({ useNativeBigInt: true, strict: true });
var businessJson = (0, import_json_bigint.default)({ storeAsString: true, strict: true });
var protocolDefaults = Object.freeze({
  addressingAppId: "2090640174649008128",
  appId: "316890437103771648",
  seeds: ["http://101.32.65.111:8080", "http://43.162.221.241:8080", "http://43.162.187.126:8080", "http://42.194.164.97:8080"],
  signingPublicKey: "tlAeDqChUICsCyAEd7dKa3y3ilvgPUQZD7saJdl/ZMY=",
  payloads: ["3a881c742789416a", "997ade9f1b84679a", "60b97b4906521e31", "859a046e3fe1b4ab"],
  payloadVersion: "9b538b49",
  certificate: "MIIDRzCCAi+gAwIBAgIEOZfzfDANBgkqhkiG9w0BAQsFADBTMQswCQYDVQQGEwJjbjELMAkGA1UECBMCYnYxCzAJBgNVBAcTAnBrMQ0wCwYDVQQKEwR0amF4MQ0wCwYDVQQLEwR0amF4MQwwCgYDVQQDEwN5enMwIBcNMjQwOTExMDEyODQ3WhgPMjA2MzAxMTAwMTI4NDdaMFMxCzAJBgNVBAYTAmNuMQswCQYDVQQIEwJidjELMAkGA1UEBxMCcGsxDTALBgNVBAoTBHRqYXgxDTALBgNVBAsTBHRqYXgxDDAKBgNVBAMTA3l6czCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBAKbcaD5vhksvYyvUvtLQvvacGv129oQE0dgTwxdfOHQAN1V3lcayud6BM3nY7Nr8YOUAWxS90fp9XhR3izmIXhYvH2ZvhsLaboICdmI1SAR35/rvOlxCeuzo5GEFF1e3ZcjU/BDUc/rgDU1jcoX6X5Kadhy/oo1mxr2fwRmVnU2ttvk5H8tMQjn/g6ReLnhfgyd866kdkyGC3BxMcER6P3dyEKNdqxBQseS8lxkWuPbi4V9hVcX6xAg4OMsxCXhp3BhmM7K2IJo73O1qXbKL3VltUHAMO8Sj6BLU4e+ZAUAChppQlJ2X3Pbdy+q5wFSWukOX7SZMjZonBW64FtKcVKsCAwEAAaMhMB8wHQYDVR0OBBYEFH+FmOVzIiG1d8ynjKIWUhaUo01dMA0GCSqGSIb3DQEBCwUAA4IBAQAg6UheCCOipgyP7gBHxQfI1gpClvXyFZg0MQz62hLnDzW4XQZNm3dw5t/FMb8f3FHT+JQ92GAw1kcu8a+ZyhDITMsalEToc/VUnwt1D7OTGIQsq6YABpxCvGOewZb1U/jxInB0U725CIurNab8Y1aspbZUiohKQ/qjwXmmZph1UMmXX5I4bXtsh0ueZlI3pdKCyH+nX1HhZiz3UtV2U9hljmm0PGvcyTv2S/1Zw2HLJkXS6NS/Or5JsiiIdwJeor3Fns57Ui9ENrLZyert1h8UP24W+AZfOIMTrl1x+OUd5cy5WC7J2VypY6VI+hgy1NsPb8EqTXahznIVqRZ6irhO"
});
var JiongError = class extends Error {
  constructor(message, refreshable = false) {
    super(message);
    this.name = "JiongError";
    this.refreshable = refreshable;
  }
};
var fail = (message, refreshable = false) => new JiongError("囧次元" + message, refreshable);
var object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
var version = (value) => /^(0|[1-9]\d{0,15})$/.test(String(value ?? "")) && Number.isSafeInteger(Number(value));
var secret = (value) => typeof value === "string" && value.length > 0 && Buffer.byteLength(value) <= 4096;
var bytesOf = (value) => Buffer.isBuffer(value) ? value : Buffer.from(value);
function canonicalJson(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (object(value)) return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + canonicalJson(value[key])).join(",") + "}";
  if (typeof value === "bigint") return value.toString();
  return JSON.stringify(value);
}
function parseJson(bytes2, parser) {
  try {
    return parser.parse(decodeStrictUtf8(bytesOf(bytes2)));
  } catch {
    throw fail("响应 JSON 无效");
  }
}
function verifyAddressing(data, protocol) {
  if (!object(data) || data.signed !== true || String(data.app_id) !== protocol.addressingAppId || typeof data.signature !== "string") {
    throw fail("寻址签名无效");
  }
  const unsigned = Object.fromEntries(Object.entries(data).filter(([key]) => !["signature", "signed", "key_id"].includes(key)));
  try {
    const rawKey = Buffer.from(protocol.signingPublicKey, "base64");
    const signature = Buffer.from(data.signature, "base64");
    if (rawKey.length !== 32 || signature.length !== 64) throw new Error("invalid signing input");
    const key = crypto3.createPublicKey({ format: "der", type: "spki", key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), rawKey]) });
    if (!crypto3.verify(null, Buffer.from(canonicalJson(unsigned)), key, signature)) throw new Error("invalid signature");
  } catch {
    throw fail("寻址签名校验失败");
  }
  const candidates = Array.isArray(data.endpoints?.polyvision) ? data.endpoints.polyvision : [];
  const endpoints = candidates.filter((item) => object(item) && ["https", "http"].includes(item.protocol)).sort((left, right) => Number(right.protocol === "https") - Number(left.protocol === "https") || Number(left.priority || 0) - Number(right.priority || 0));
  const bases = [];
  for (const endpoint2 of endpoints) {
    const host = endpoint2.host || endpoint2.ip, port = Number(endpoint2.port);
    if (typeof host !== "string" || !/^[a-zA-Z0-9.:[\]_-]+$/.test(host) || !Number.isInteger(port) || port < 1 || port > 65535) continue;
    try {
      const url = new URL(endpoint2.protocol + "://" + host + ":" + port);
      if (!bases.includes(url.origin)) bases.push(url.origin);
    } catch {
    }
  }
  if (!bases.length) throw fail("寻址未返回可用节点");
  return { bases: bases.slice(0, 4), ttl: Math.max(60, Math.min(3600, Number(data.ttl) || 600)) };
}
function validateBootstrap(config) {
  const table = config?.mbase64Table?.tableStr, hmacSecret = config?.fpAlgo?.hmacSecret;
  if (!object(config) || !secret(config.masterSecret) || !secret(config.signSecret) || !version(config.keyVersion) || !version(config.fpAlgo?.version) || typeof hmacSecret !== "string" || !/^[a-fA-F0-9]{64}$/.test(hmacSecret) || typeof table !== "string" || !/^[\x21-\x7e]{64}$/.test(table) || table.includes("=") || new Set(table).size !== 64) {
    throw fail("Bootstrap 配置无效");
  }
  return config;
}
function fingerprintHeaders(config, deviceId, timestamp, certificate) {
  const flags = 16, marker = (bit) => String.fromCharCode(flags & 1 << bit ? 8288 : 8203);
  const context = {
    fp: deviceId,
    dn: "Pixel 8",
    dm: "Pixel 8",
    os: "Android",
    osv: "15",
    av: "1.0.20",
    avc: 121,
    pkg: "com.dskiow.cjsq.p1",
    asig: crypto3.createHash("sha256").update(Buffer.from(certificate, "base64")).digest("hex"),
    hv: "",
    pt: "Android",
    dt: 1,
    sw: 1080,
    sh: 2400,
    lang: "zh-CN",
    tz: "Asia/Shanghai",
    net: "wifi",
    ts: timestamp,
    bi: [7, 6, 5, 4].map(marker).join("") + "1.0.20-121" + [3, 2, 1, 0].map(marker).join(""),
    acert: certificate
  };
  const key = Buffer.from(config.fpAlgo.hmacSecret, "hex");
  const ciphertext = maes(Buffer.from(JSON.stringify(context)), key.subarray(0, 16), key.subarray(16));
  const fingerprint = [...ciphertext.toString("base64")].map((char) => char === "=" ? char : config.mbase64Table.tableStr[BASE64_ALPHABET2.indexOf(char)]).join("");
  return {
    "X-Device-Id": deviceId,
    "X-Device-Fingerprint": fingerprint,
    "X-FP-Sign": crypto3.createHmac("sha256", key).update(fingerprint).digest("hex"),
    "X-FP-Algo": String(config.fpAlgo.version)
  };
}
function responseEnvelope(response, key) {
  if (response.status !== 200) throw fail("接口 HTTP " + response.status, [401, 403].includes(response.status));
  const packet = bytesOf(response.data);
  if (packet[0] !== 3) {
    let plain;
    try {
      plain = parseJson(packet, businessJson);
    } catch {
      throw fail("响应解密失败", true);
    }
    if (object(plain) && [401, 403].includes(Number(plain.code))) throw fail("接口鉴权失效", true);
    throw fail("接口未返回加密响应");
  }
  let envelope;
  try {
    envelope = parseJson(decryptV3(key, packet), businessJson);
  } catch {
    throw fail("响应解密或完整性校验失败", true);
  }
  if (!object(envelope) || Number(envelope.code) !== 200 || !Object.hasOwn(envelope, "data")) {
    throw fail("接口业务校验失败", [401, 403].includes(Number(envelope?.code)));
  }
  if (envelope.data?.success === false) throw fail("接口业务返回失败");
  return envelope.data;
}
function createJiongClient({ protocol: overrides = {} } = {}) {
  const protocol = { ...protocolDefaults, ...overrides };
  if (typeof protocol.appId !== "string" || typeof protocol.addressingAppId !== "string" || !Array.isArray(protocol.seeds) || !protocol.seeds.length) {
    throw fail("公开协议配置无效");
  }
  const deviceId = crypto3.randomUUID().replace(/-/g, "");
  const baseHeaders = { "X-App-Id": protocol.appId, "X-Platform": "Android", "User-Agent": "okhttp/4.12.0" };
  const requestOptions = {
    timeout: REQUEST_TIMEOUT_MS,
    responseType: "arraybuffer",
    maxContentLength: MAX_RESPONSE_BYTES,
    maxBodyLength: MAX_RESPONSE_BYTES,
    transformResponse: [(data) => data],
    validateStatus: () => true
  };
  const payloads = protocol.payloads.map((payload) => Buffer.from(payload, "hex"));
  const bootstrapVersion = assembleBootstrapVersion(Buffer.from(protocol.payloadVersion, "hex"));
  let session, pendingInit;
  function initOptions(deadline, headers) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw fail("初始化超时");
    return { ...requestOptions, timeout: Math.min(REQUEST_TIMEOUT_MS, remaining), headers };
  }
  async function discover(deadline) {
    let lastError;
    for (const seed of protocol.seeds.slice(0, 4)) {
      try {
        const url = new URL("/api/v1/resolve", seed);
        url.searchParams.set("app_id", protocol.addressingAppId);
        const response = await req_default.get(url.href, initOptions(deadline, { "User-Agent": baseHeaders["User-Agent"] }));
        if (response.status !== 200) throw fail("寻址 HTTP " + response.status);
        const envelope = parseJson(response.data, addressingJson);
        return verifyAddressing(envelope.data, protocol);
      } catch (error) {
        lastError = error;
        if (deadline <= Date.now()) break;
      }
    }
    throw lastError instanceof JiongError ? lastError : fail("寻址服务暂时不可用");
  }
  async function initialize(excludedBases) {
    const deadline = Date.now() + INIT_TIMEOUT_MS, { bases, ttl } = await discover(deadline);
    let lastError;
    for (const base of bases) {
      if (excludedBases.has(base)) continue;
      try {
        const now = Date.now(), url = new URL("/api/v1/app/client/auth/bootstrap.jpg", base);
        url.searchParams.set("appId", protocol.appId);
        url.searchParams.set("sv", String(bootstrapVersion));
        url.searchParams.set("_t", String(now));
        const response = await req_default.get(url.href, initOptions(deadline, baseHeaders));
        if (excludedBases.has(base)) continue;
        if (response.status !== 200) throw fail("Bootstrap HTTP " + response.status);
        const serverDate = Date.parse(response.headers?.date), serverTime = Number.isFinite(serverDate) ? serverDate : now;
        const config = validateBootstrap(decodeBootstrapImage(bytesOf(response.data), deriveBootstrapKeys(payloads, protocol.appId, Math.trunc(serverTime / 1e3))));
        const clockOffset = serverTime - now, masterKey = Buffer.from(config.masterSecret);
        const negotiate = await req_default.post(
          new URL("/api/v1/app/client/auth/negotiate", base).href,
          encryptV3(masterKey, Buffer.from(JSON.stringify({ deviceId, platform: "Android" })), { timeSeconds: Math.trunc((Date.now() + clockOffset) / 1e3) }),
          initOptions(deadline, { ...baseHeaders, "X-Key-Version": String(config.keyVersion), "Content-Type": "application/octet-stream" })
        );
        const data = responseEnvelope(negotiate, masterKey);
        if (!object(data) || !secret(data.deviceSecret) || !version(data.keyVersion) || data.deviceId != null && data.deviceId !== deviceId) {
          throw fail("设备协商响应无效");
        }
        if (excludedBases.has(base)) continue;
        session = { base, config, key: Buffer.from(data.deviceSecret), keyVersion: String(data.keyVersion), clockOffset, expiresAt: Date.now() + ttl * 1e3 };
        return session;
      } catch (error) {
        lastError = error;
        if (deadline <= Date.now()) break;
      }
    }
    throw lastError instanceof JiongError ? lastError : fail("匿名初始化暂时不可用");
  }
  async function ensureSession(excludedBase) {
    if (session && session.expiresAt > Date.now()) return session;
    if (!pendingInit) {
      const excludedBases = new Set(excludedBase ? [excludedBase] : []);
      pendingInit = { excludedBases, promise: initialize(excludedBases).finally(() => {
        pendingInit = void 0;
      }) };
    } else if (excludedBase) {
      pendingInit.excludedBases.add(excludedBase);
    }
    return pendingInit.promise;
  }
  async function send(current, path, params) {
    const timestamp = Date.now() + current.clockOffset, nonce = crypto3.randomUUID().replace(/-/g, "");
    const signature = crypto3.createHash("md5").update(String(timestamp) + nonce + protocol.appId + current.config.signSecret).digest("hex");
    const body = encryptV3(current.key, Buffer.from(JSON.stringify(params)), { timeSeconds: Math.trunc(timestamp / 1e3) });
    const response = await req_default.post(new URL(path, current.base).href, body, { ...requestOptions, headers: {
      ...baseHeaders,
      "X-Key-Version": current.keyVersion,
      "Content-Type": "application/octet-stream",
      "X-Signature": signature,
      "X-Timestamp": String(timestamp),
      "X-Nonce": nonce,
      ...fingerprintHeaders(current.config, deviceId, timestamp, protocol.certificate)
    } });
    return responseEnvelope(response, current.key);
  }
  async function request(path, params = {}) {
    if (typeof path !== "string" || !/^\/api\/v1\/app\/client\/[a-zA-Z0-9_./-]+$/.test(path) || path.split("/").some((part) => part === "." || part === "..") || !object(params)) {
      throw fail("请求参数无效");
    }
    let failedBase;
    for (let attempt = 0; attempt < 2; attempt++) {
      const current = await ensureSession(failedBase);
      try {
        return await send(current, path, params);
      } catch (error) {
        const connectionFailure = !error?.response && (CONNECTION_ERROR_CODES.has(error?.code) || CONNECTION_ERROR_CODES.has(error?.cause?.code));
        const refreshable = connectionFailure || (error instanceof JiongError ? error.refreshable : [401, 403].includes(error?.response?.status));
        if (session === current && (connectionFailure || !attempt && refreshable)) session = void 0;
        if (attempt || !refreshable) throw error;
        if (connectionFailure) failedBase = current.base;
      }
    }
  }
  return { async init() {
    await ensureSession();
    return {};
  }, request };
}
var spider = { meta: { key: "jiong", name: "囧次元", type: 3 }, api: (fastify) => createJiongSource().api(fastify) };
var sortValues = { comprehensive: "", newest: "latest", hottest: "hottest", top_rated: "score", most_discussed: "discuss" };
var text = (value) => String(value ?? "").trim();
var label = (value) => text(value).replace(/[$#]/g, " ");
var pageOf = (value) => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : 1;
var fail2 = () => new Error("囧次元接口或解析暂时不可用");
var endpoint = (path) => "/api/v1/app/client/" + path;
var identifier = (value) => {
  if (typeof value !== "string" && typeof value !== "number") return "";
  const result = text(value);
  return result.length <= 256 && !/[\x00-\x1f\x7f]/.test(result) ? result : "";
};
var episodeNumber = (value) => Number.isInteger(value) && value >= -2147483648 && value <= 2147483647;
var enabled = (value) => value === true || value === 1 || value === "1" || value === "true";
var httpUrl = (value) => {
  try {
    const source = text(value), url = new URL(source);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password ? source : "";
  } catch {
    return "";
  }
};
function card(item) {
  const current = Number(item.currentEpisodes), total = Number(item.totalEpisodes);
  const progress = enabled(item.isFinished) && total > 0 ? "全" + total + "集" : current > 0 ? "更新至" + current + "集" : "";
  return {
    vod_id: identifier(item.id ?? item.vid ?? item.cid),
    vod_name: text(item.title || item.name || item.vname || item.vod_name),
    vod_pic: httpUrl(item.coverUrl || item.posterUrl || item.pic || item.cover || item.vod_pic),
    vod_remarks: text(item.customText || item.remarks || item.remark || item.note || item.vod_remarks || progress)
  };
}
function pageResult(data, page, size = 25) {
  if (!Array.isArray(data.videos)) throw fail2();
  const list = data.videos.filter((item) => item && typeof item === "object").map(card).filter((item) => item.vod_id && item.vod_name);
  const info = data.pageinfo || {}, current = pageOf(info.pageIndex ?? info.page ?? page), limit = pageOf(info.pageSize ?? size);
  const total = info.total == null ? NaN : Number(info.total), pages = info.pages == null ? NaN : Number(info.pages);
  const count = Number.isFinite(pages) && pages >= 0 ? pages : Number.isFinite(total) && total >= 0 ? Math.ceil(total / limit) : list.length >= limit ? current + 1 : current;
  return { page: current, pagecount: Math.max(current, count, 1), limit, ...Number.isFinite(total) && total >= 0 ? { total } : {}, list };
}
function filtersOf(dimensions) {
  if (!Array.isArray(dimensions)) throw fail2();
  const result = [], seen = new Set();
  for (const dimension of dimensions) {
    const code = text(dimension?.code || dimension?.canonicalCode), kind = text(dimension?.canonicalCode || code).toLowerCase();
    const special = kind === "sort" || kind === "billing", key = special ? kind : code;
    if (!key || seen.has(key)) continue;
    const options = special ? dimension[kind + "Options"] : dimension.options;
    const values = [], used = new Set();
    let initial = "";
    for (const option of Array.isArray(options) ? options : []) {
      const value = text(special ? option.key ?? option.code ?? option.value : option.id), name = text(option.label || option.name);
      if (!name || !value || used.has(value)) continue;
      used.add(value);
      values.push({ n: name, v: value });
      if (enabled(option.isDefault)) initial = value;
    }
    if (!values.length) continue;
    if (!special) values.unshift({ n: "全部", v: "" });
    else initial ||= values[0].v;
    result.push({ key, name: "", init: initial, value: values });
    seen.add(key);
  }
  return result;
}
function headersOf(value) {
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  return Object.fromEntries(Object.entries(value || {}).filter(([key, val]) => /^[\w-]+$/.test(key) && !/^(host|content-length|connection)$/i.test(key) && typeof val === "string" && !/[\r\n]/.test(val)));
}
function playHeaders(data) {
  const header = headersOf(data.parseHeader), ua = text(data.parseUa);
  if (ua && !/[\r\n]/.test(ua)) {
    for (const key of Object.keys(header)) if (/^user-agent$/i.test(key)) delete header[key];
    header["User-Agent"] = ua;
  }
  return header;
}
function qualityScore(item) {
  const name = text(item.quality) + " " + text(item.label);
  return Math.max(
    Number(item.height) || 0,
    Math.floor((Number(item.width) || 0) * 9 / 16),
    /\b8k\b/i.test(name) ? 4320 : /\b4k\b/i.test(name) ? 2160 : 0,
    Number(name.match(/(\d{3,4})\s*p/i)?.[1]) || 0
  );
}
function playResult(data) {
  const header = playHeaders(data), mode = text(data.playMode);
  const unavailable = (type, msg) => ({ parse: 0, url: "", header, msg, extra: { jiong: { mode: type } } });
  if (/inject/i.test(mode) || text(data.clientScript) || Array.isArray(data.injectedHttp) && data.injectedHttp.length) {
    return unavailable("ClientInject", "囧次元此线路需要客户端注入，暂不支持");
  }
  if (data.playlist != null) return unavailable("ServerPlaylist", "囧次元此线路的服务端播放列表暂不支持");
  if (enabled(data.isClientParse) || /client_?parse/i.test(mode)) {
    const url2 = httpUrl(data.originalUrl);
    return url2 ? { parse: 1, url: url2, header } : unavailable("ClientParse", "囧次元此线路需要客户端解析，未返回可用页面");
  }
  const url = httpUrl(data.playUrl);
  return url ? { parse: 0, url, header } : { parse: 0, url: "", header, msg: "囧次元未返回可用播放地址" };
}
async function mapLimit(items, run) {
  const result = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(3, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      result[index] = await run(items[index], index);
    }
  }));
  return result;
}
function createJiongSource({ client } = {}) {
  return {
    meta: spider.meta,
    api: async (fastify) => {
      const transport = client ?? createJiongClient();
      let home, homeExpires = 0, homePending;
      async function business(path, params = {}) {
        try {
          const data = await transport.request(endpoint(path), params);
          if (!data || typeof data !== "object" || data.success === false || data.unchanged === true) throw fail2();
          return data;
        } catch {
          throw fail2();
        }
      }
      fastify.post("/init", async () => ({}));
      fastify.post("/home", async () => {
        if (home && homeExpires > Date.now()) return home;
        if (homePending) return homePending;
        homePending = (async () => {
          const data = await business("type/listActive", { pageIndex: 1, pageSize: 100, withChannel: "1" });
          if (!Array.isArray(data.types)) throw fail2();
          const classes = [], ids = new Set();
          for (const item of data.types) {
            const id = identifier(item?.id), name = text(item?.name).replace(/國/g, "国").replace(/動漫/g, "动漫").replace(/電影/g, "电影");
            if (!id || !name || ids.has(id)) continue;
            ids.add(id);
            classes.push({ type_id: id, type_name: name });
          }
          let failed = false;
          const entries = await mapLimit(classes, async (item) => {
            try {
              return [item.type_id, filtersOf((await business("filter/dimensions", { channelId: item.type_id })).dimensions)];
            } catch {
              failed = true;
              return [item.type_id, []];
            }
          });
          const result = { class: classes, filters: Object.fromEntries(entries) };
          home = result;
          homeExpires = failed ? 0 : Date.now() + 5 * 60 * 1e3;
          return result;
        })();
        try {
          return await homePending;
        } finally {
          homePending = void 0;
        }
      });
      fastify.post("/category", async (request) => {
        const body = request.body || {}, id = identifier(body.id), page = pageOf(body.page);
        if (!id) return pageResult({ videos: [], pageinfo: { total: 0, pages: 1 } }, page);
        const selected = body.filters && typeof body.filters === "object" && !Array.isArray(body.filters) ? body.filters : {};
        const filters = Object.entries(selected).filter(([key, value]) => !["sort", "billing"].includes(key) && key.length <= 128 && (typeof value === "string" || typeof value === "number") && text(value)).map(([dimensionCode, optionId]) => ({ dimensionCode, optionId: text(optionId) }));
        const groups = home?.filters[id];
        const defaultSort = (Array.isArray(groups) ? groups.find((item) => item.key === "sort")?.init : "") || "newest";
        const sort = text(selected.sort) || defaultSort;
        return pageResult(await business("video/categoryList", {
          pageIndex: page,
          pageSize: 25,
          categoryId: id,
          filters,
          sort: Object.hasOwn(sortValues, sort) ? sortValues[sort] : "",
          billing: text(selected.billing),
          seriesMerge: 0
        }), page);
      });
      fastify.post("/search", async (request) => {
        const keyword = text(request.body?.wd), page = pageOf(request.body?.page);
        if (!keyword) return pageResult({ videos: [], pageinfo: { total: 0, pages: 1 } }, page, 10);
        return pageResult(await business("video/search", { keyword, pageIndex: page, pageSize: 10, categoryId: "", tags: "", seriesMerge: 0 }), page, 10);
      });
      fastify.post("/detail", async (request) => {
        const raw = request.body?.id, id = identifier(Array.isArray(raw) ? raw[0] : raw);
        if (!id) return { list: [] };
        const detail = (await business("video/detail", { videoId: id })).video;
        if (!detail || typeof detail !== "object" || Array.isArray(detail)) return { list: [] };
        const meta = (value) => Array.isArray(value) ? value.map(text).filter(Boolean).join("、") : text(value);
        const vod = {
          ...card(detail),
          vod_content: text(detail.description || detail.desc || detail.content || detail.intro),
          vod_year: meta(detail.year),
          vod_area: meta(detail.area || detail.areas),
          vod_actor: meta(detail.actors || detail.actor),
          vod_director: meta(detail.director || detail.directors),
          type_name: meta(detail.categoryName || detail.types || detail.type_name)
        };
        if (!vod.vod_name || vod.vod_id && vod.vod_id !== id) return { list: [] };
        const players = [], codes = new Set();
        for (const player of Array.isArray(detail.player) ? detail.player : []) {
          const code = identifier(player?.playerCode);
          if (!code || codes.has(code)) continue;
          codes.add(code);
          players.push({ code, name: label(player.playerName || code) });
        }
        const groups = await mapLimit(players, async (player) => {
          try {
            const data = await business("resolve/episodes", { videoId: id, code: player.code });
            if (!Array.isArray(data.episodes)) throw fail2();
            const episodes = [], numbers = new Set();
            for (const episode of data.episodes) {
              if (!episode || !episodeNumber(episode.episodeNum) || numbers.has(episode.episodeNum) || text(episode.code) && text(episode.code) !== player.code) continue;
              numbers.add(episode.episodeNum);
              const payload = { videoId: id, code: player.code, episodeNum: episode.episodeNum };
              episodes.push(label(episode.displayName || episode.episodeName || episode.episodeNum) + "$jcy:" + Buffer.from(JSON.stringify(payload)).toString("base64url"));
            }
            return { name: player.name, episodes };
          } catch {
            return { name: player.name, episodes: [], failed: true };
          }
        });
        const playable = groups.filter((group) => group.episodes.length);
        if (!playable.length) {
          if (groups.some((group) => group.failed)) throw fail2();
          return { list: [] };
        }
        const names = new Set();
        const lineNames = playable.map((group, index) => {
          const base = playable.filter((item) => item.name === group.name).length > 1 ? group.name + "（" + (index + 1) + "）" : group.name;
          let name = base, suffix = 1;
          while (names.has(name)) name = base + "（" + suffix++ + "）";
          names.add(name);
          return name;
        });
        return { list: [{
          ...vod,
          vod_id: id,
          vod_play_from: lineNames.join("$$$"),
          vod_play_url: playable.map((group) => group.episodes.join("#")).join("$$$")
        }] };
      });
      fastify.post("/play", async (request) => {
        const empty = { parse: 0, url: "", header: {} }, id = text(request.body?.id);
        try {
          if (id.length > 4096 || !/^jcy:[\w-]+$/.test(id)) return empty;
          const encoded = id.slice(4), bytes2 = Buffer.from(encoded, "base64url");
          if (bytes2.toString("base64url") !== encoded) return empty;
          const flag = JSON.parse(bytes2.toString("utf8"));
          if (!flag || typeof flag !== "object" || Array.isArray(flag) || typeof flag.videoId !== "string" || !flag.videoId || identifier(flag.videoId) !== flag.videoId || typeof flag.code !== "string" || !flag.code || identifier(flag.code) !== flag.code || !episodeNumber(flag.episodeNum)) return empty;
          const params = { videoId: flag.videoId, code: flag.code, episodeNum: flag.episodeNum };
          const info = await business("resolve/qualities", params);
          const available = (Array.isArray(info.qualities) ? info.qualities : []).filter((item) => item && text(item.quality) && !enabled(item.isVipOnly) && (!text(item.requiredLevelId) || text(item.requiredLevelId) === "0")).sort((a, b) => qualityScore(b) - qualityScore(a));
          const token = text(info.exchangeToken), selected = available[0];
          if (!selected || !token) {
            if (enabled(info.isClientParse) || /inject|client_?parse/i.test(text(info.playMode))) return playResult(info);
            return { ...empty, msg: "囧次元未返回可用的免费画质" };
          }
          return playResult(await business("resolve/exchange", { ...params, quality: text(selected.quality), exchangeToken: token }));
        } catch {
          return { ...empty, msg: fail2().message };
        }
      });
    }
  };
}
var jiong_default = spider;
module.exports = jiong_default;
  return module.exports;
})();

module.exports = __wrapSite(__site);
runner.run(module.exports);
