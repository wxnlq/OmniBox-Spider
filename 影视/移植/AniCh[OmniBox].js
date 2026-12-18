/**
 * AniCh（key: anich）
 * OmniBox JavaScript 源：新建 JavaScript 类型源后整文件贴入。
 * 由 tools/gen-omnibox-from-vendor.js 从 vendor/spiders/AniCh.js 生成，改站请改 vendor 原文件后重新生成。
 * 可选环境变量：ANICH_URLS=地址1,地址2（覆盖站点默认地址）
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
var HOSTS = ["https://anich.sends.eu.org", "https://eo.api.anich.sends.eu.org.cdn.cloudflare.net"];
var UA = "app.anich Android 1.5.23";
var LIMIT = 30;
var fail = (message) => new Error("AniCh：" + message);
var text = (value) => String(value ?? "").trim();
var label = (value) => text(value).replace(/[$#]/g, " ").trim();
var positive = (value) => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : 1;
var httpUrl = (value) => {
  try {
    const url = new URL(text(value));
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
};
function readFields(input) {
  const bytes = Buffer.from(input);
  const fields = new Map();
  let offset = 0;
  const uint = () => {
    let value = 0;
    for (let shift = 0; shift <= 49; shift += 7) {
      if (offset >= bytes.length) throw fail("Protobuf 数据截断");
      const byte = bytes[offset++];
      value += (byte & 127) * 2 ** shift;
      if (!Number.isSafeInteger(value)) throw fail("Protobuf 整数超出范围");
      if (!(byte & 128)) return value;
    }
    throw fail("Protobuf 整数超出范围");
  };
  while (offset < bytes.length) {
    const tag = uint();
    const field = Math.floor(tag / 8);
    const wire = tag % 8;
    if (!field || field > 536870911) throw fail("Protobuf 字段无效");
    let value;
    if (wire === 0) value = uint();
    else {
      const length = wire === 2 ? uint() : wire === 1 ? 8 : wire === 5 ? 4 : -1;
      if (length < 0) throw fail("不支持的 Protobuf 字段类型");
      if (length > bytes.length - offset) throw fail("Protobuf 数据截断");
      value = bytes.subarray(offset, offset + length);
      offset += length;
    }
    if (!fields.has(field)) fields.set(field, []);
    fields.get(field).push(value);
  }
  return fields;
}
var first = (fields, key) => fields.get(key)?.[0];
var str = (fields, key) => Buffer.isBuffer(first(fields, key)) ? first(fields, key).toString("utf8") : "";
var num = (fields, key) => typeof first(fields, key) === "number" ? first(fields, key) : 0;
var items = (bytes) => (readFields(bytes).get(1) || []).filter(Buffer.isBuffer).map(readFields);
var unique = (list) => [...new Map(list.filter((item) => item.vod_id && item.vod_name).map((item) => [item.vod_id, item])).values()];
function cards(bytes, latest = false) {
  return unique(items(bytes).map((fields) => ({
    vod_id: String(num(fields, latest ? 2 : 1) || ""),
    vod_name: str(fields, latest ? 7 : 2) || (latest ? str(fields, 8) : ""),
    vod_pic: httpUrl(str(fields, latest ? 6 : 7)),
    vod_remarks: latest ? num(fields, 3) ? `更新至${num(fields, 3)}话` : "" : str(fields, 8) || str(fields, 5) || (num(fields, 4) ? `全${num(fields, 4)}话` : "")
  })));
}
function pageResult(list, page) {
  return { page, pagecount: Math.max(1, Math.ceil(list.length / LIMIT)), limit: LIMIT, total: list.length, list: list.slice((page - 1) * LIMIT, page * LIMIT) };
}
function playbackLines(bytes) {
  return items(bytes).flatMap((fields) => {
    const encoded = str(fields, 1);
    const url = httpUrl(Buffer.from(encoded.slice(0, 3) + encoded.slice(4), "base64url").toString("utf8"));
    const slug = str(fields, 5);
    return url && slug ? [{ url, slug, caption: str(fields, 4) }] : [];
  });
}
var anich_default = {
  meta: { key: "anich", name: "AniCh", type: 3 },
  api: async (fastify) => {
    let hostIndex = 0;
    const cache = new Map();
    async function api(route, params = {}, binary = false) {
      for (let attempt = 0; attempt < HOSTS.length; attempt++) {
        const index = (hostIndex + attempt) % HOSTS.length;
        const url = new URL(route, HOSTS[index]);
        for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
        try {
          const response = await req_default.get(url.href, {
            headers: { "User-Agent": UA },
            timeout: 12e3,
            maxContentLength: 4 * 1024 * 1024,
            responseType: binary ? "arraybuffer" : "json",
            validateStatus: () => true
          });
          if (response.status !== 200) continue;
          let data = response.data;
          if (binary) data = Buffer.from(data);
          else if (typeof data === "string") data = JSON.parse(data);
          if (data?.error) continue;
          hostIndex = index;
          return data;
        } catch {
        }
      }
      throw fail("上游接口不可用，请稍后重试");
    }
    async function collection(id) {
      if (!["recommend", "latest", "catalog"].includes(id)) throw fail("分类无效");
      const cached = cache.get(id);
      if (cached?.expires > Date.now()) return cached.list;
      let list;
      if (id === "recommend") {
        const data = await api("/bangumi/recommend", { nsfw: false, res: true });
        list = unique((Array.isArray(data?.data) ? data.data : []).flatMap((section) => (Array.isArray(section.list) ? section.list : []).map((item) => ({
          vod_id: text(item.id),
          vod_name: text(item.title),
          vod_pic: httpUrl(item.image),
          vod_remarks: text(item.tagline)
        }))));
      } else {
        const latest = id === "latest";
        const bytes = await api(latest ? "/bangumi/latest" : "/bangumi/list", latest ? { nsfw: false, res: true } : { skip: 0, res: true }, true);
        list = cards(bytes, latest);
      }
      cache.set(id, { list, expires: Date.now() + 6e4 });
      return list;
    }
    async function vodLines(id, sort) {
      const data = await api(`/vod/${id}/${sort}`);
      if (!Array.isArray(data) || data.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) throw fail("播放响应格式异常");
      return playbackLines(Buffer.from(data));
    }
    fastify.post("/init", async () => {
      cache.clear();
      hostIndex = 0;
      return {};
    });
    fastify.post("/home", async () => ({
      class: [
        { type_id: "recommend", type_name: "推荐" },
        { type_id: "latest", type_name: "最近更新" },
        { type_id: "catalog", type_name: "最新收录" }
      ],
      filters: {},
      list: (await collection("recommend")).slice(0, LIMIT)
    }));
    fastify.post("/category", async (request) => pageResult(await collection(text(request.body?.id) || "recommend"), positive(request.body?.page)));
    fastify.post("/search", async (request) => {
      const keyword = text(request.body?.wd);
      const page = positive(request.body?.page);
      if (!keyword) return pageResult([], page);
      const bytes = await api("/bangumi/search", { keyword, skip: 0, nsfw: false, res: true }, true);
      return pageResult(cards(bytes), page);
    });
    fastify.post("/detail", async (request) => {
      const ids = Array.isArray(request.body?.id) ? request.body.id : [request.body?.id];
      const list = [];
      for (const raw of ids) {
        const id = text(raw);
        if (!/^\d{1,12}$/.test(id)) continue;
        const data = await api("/bangumi/detail/" + id);
        if (!data?.title) continue;
        const bytes = await api("/bangumi/episodes/" + id, {}, true);
        const episodes = [...new Map(items(bytes).filter((fields) => num(fields, 1) && num(fields, 2)).map((fields) => [num(fields, 2), { sort: num(fields, 2), name: label(`第${num(fields, 2)}集 ${str(fields, 8)}`) }])).values()].sort((a, b) => a.sort - b.sort);
        const lines = episodes.length ? await vodLines(id, episodes[0].sort) : [];
        const slugs = [...new Set(lines.map((line) => line.slug))];
        const year = data.airdate ? new Date(data.airdate).getUTCFullYear() : NaN;
        list.push({
          vod_id: id,
          vod_name: text(data.title),
          vod_pic: httpUrl(data.image),
          vod_content: text(data.overview),
          vod_year: Number.isFinite(year) ? String(year) : "",
          vod_area: Array.isArray(data.region) ? data.region.join(" / ") : text(data.region),
          type_name: Array.isArray(data.genres) ? data.genres.join(" / ") : "",
          vod_remarks: data.episodes_total ? `全${data.episodes_total}话` : "",
          vod_play_from: slugs.map(label).join("$$$"),
          vod_play_url: slugs.map((slug) => episodes.map((episode) => episode.name + "$anich:" + Buffer.from(JSON.stringify({ id, sort: episode.sort, slug })).toString("base64url")).join("#")).join("$$$")
        });
      }
      return { list };
    });
    fastify.post("/play", async (request) => {
      let payload;
      try {
        const id = text(request.body?.id);
        if (!id.startsWith("anich:") || id.length > 2048) throw fail("ID 无效");
        payload = JSON.parse(Buffer.from(id.slice(6), "base64url").toString());
        if (!/^\d{1,12}$/.test(payload.id) || !Number.isSafeInteger(payload.sort) || payload.sort < 1 || typeof payload.slug !== "string" || !payload.slug || payload.slug.length > 128) throw fail("ID 无效");
      } catch {
        throw fail("播放 ID 无效，请重新打开详情");
      }
      const lines = (await vodLines(payload.id, payload.sort)).filter((line) => line.slug === payload.slug);
      const choices = [...new Map(lines.map((line) => [line.url, line])).values()];
      if (!choices.length) throw fail("当前集没有所选线路，请切换线路");
      return {
        parse: 0,
        url: choices.length === 1 ? choices[0].url : choices.flatMap((line, index) => [label(line.caption) || `地址${index + 1}`, line.url])
      };
    });
  }
};
module.exports = anich_default;
  return module.exports;
})();

module.exports = __wrapSite(__site);
runner.run(module.exports);
