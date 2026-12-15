/* 本文件由 build.js 自动生成（src/server.js + src/sites/*.js），请勿直接修改。
 * 改源码后运行 node build.js 重新生成，并把 index.js、index.js.md5、
 * index.config.js、index.config.js.md5 四个文件一起提交。 */
"use strict";
/**
 * CatVod Node.js 爬虫服务（干净版骨架，原创实现，非从打包文件提取）
 *
 * 协议：
 *   GET  /config 或 /full-config        -> 原包 CatVod 分类型结构
 *     {video:{sites,danmuSearchUrl},read:{sites},comic:{sites},
 *      music:{sites},pan:{sites},color:[]}（无顶层 sites/parses/lives；
 *     站点 key 带 nodejs_ 前缀，api 为相对路径 /spider/<key>/<type>；
 *     /config 过滤 meta.enable===false 的源，/full-config 包含并带
 *     enable:false）
 *   POST /spider/:key/:type/:action     -> action ∈ init|home|category|detail|play|search|proxy
 *   也兼容 POST /spider/:key/:action
 * 顶层导出 start/stop；模块一被加载（直接 node 运行或被播放器
 * require）就自动启动监听（默认 9988 或环境变量 PORT，
 * CATVOD_DISABLE_AUTOSTART=1 时禁用自动启动）。这样宿主就算不调
 * start()，服务也已就绪，不会 startupTimeout。只用 Node 内置
 * 模块（Node >= 14，不用全局 fetch，兼容播放器内嵌的旧版 Node）。
 * start 可选传参：start() 默认端口、start(端口数字)、
 * start({port, host})、start(callback)、start(端口, callback)；
 * 已在监听时直接返回现有 server，不重复 listen。返回
 * Promise<http.Server>。监听成功后除本服务就绪行外，还会单独
 * 打印与原包一致的 CatVodSpiderios listening on http://host:port，
 * 供只解析 stdout 判定就绪/取端口的宿主使用；端口被占用时
 * 自动换随机端口重试一次，就绪行打印实际端口。宿主若注入
 * globalThis.catServerFactory(handler)，创建 HTTP server 时会
 * 优先用它（失败回退内置 http.createServer），且仍自动启动。
 * stop() 关闭服务，关闭后可再次 start()。
 *
 * 本文件是可维护源码。仓库根目录的 index.js 由 build.js 从本文件 +
 * src/sites/*.js 打包生成（供播放器加载），不要直接改根目录 index.js。
 * 本地开发可直接运行：node src/server.js（自动加载 src/sites/ 下站点）。
 * 加自己的站：在 src/sites/ 下放一个 .js 文件（见 src/sites/_template.js），
 * 文件名以下划线开头的不会被加载/打包。改完运行 node build.js 重新打包。
 */
const http = require("http");
const querystring = require("querystring");

const ACTIONS = ["init", "home", "category", "detail", "play", "search", "proxy"];

const sites = new Map();
let server = null;

function registerSite(site) {
  if (!site || !site.meta || !site.meta.key) {
    console.warn("[catvod] 跳过一个站点：缺少 meta.key");
    return;
  }
  sites.set(site.meta.key, site);
  console.log(`[catvod] 已加载站点 ${site.meta.key} (${site.meta.name || site.meta.key})`);
}

// ==================== 站点：kkb.js ====================
registerSite((() => {
  const module = { exports: {} };
  const exports = module.exports;
/**
 * 小穴生（kkb2.sixnicexxs.cc）—— CatVod Node 服务骨架的第一个真站。
 *
 * 移植自 OmniBox JavaScript 版 v1.1.0（~/workspace/your_files/kkb2_spider.js，
 * 原文件未改动）。解析逻辑原样保留，只换了接口外壳和请求层：
 *   - OmniBox.request -> Node 内置 http/https（无 npm 依赖，Node >= 14；
 *     不用全局 fetch/AbortSignal，兼容播放器内嵌的旧版 Node；
 *     支持重定向跟随、15 秒超时、gzip/deflate/br 解压，
 *     以及 HTTPS_PROXY/HTTP_PROXY 环境变量代理）
 *   - OmniBox.log     -> console.log/warn
 *   - 入参改骨架契约：category {tid, pg}、detail {ids}、search {wd, pg}、play {flag, id}
 *   - detail 返回 TVBox 风格 vod_play_from / vod_play_url（多线路 $$$、多集 # 分隔）
 *   - play 返回 {parse, url, header}（直链 parse=0，兜底嗅探 parse=1）
 *
 * 站点实测结论（2026-12-04，移植时未重新猜测）：
 *   - MacCMS，模板 xxs，标题后缀 " - 小穴生"，27 个分类（见 CATEGORIES）。
 *   - 分类分页 /index.php/vod/type/id/{id}/page/{n}.html，每页 24 条；首页 64 条。
 *   - 详情页是 JS 跳转存根，detail 改抓播放页取标题；封面由列表卡片
 *     经 vod_id "{id}@@{URL编码后的封面}" 带入。
 *   - 单线路、单集；playId 格式 "{vod_id}|{sid}|{nid}"（兼容纯数字 id）。
 *   - 搜索 /index.php/vod/search.html?wd={关键词}&page={n}，每页 24 条。
 *   - 播放页 var player_data={...}，encrypt=0，url 为 v155p.com 的 .m3u8
 *     直链 parse=0；提取顺序 player_data.url -> 页面直搜 .m3u8/.mp4 -> parse=1 兜底。
 *   - 域名自动按 kkb3->kkb2->kkb1->www->裸域顺序尝试，任一 200 且有正文即锁定；
 *     环境变量 KKB_BASE_URL 若设置则排最前（域名轮换时改它，不用改代码）。
 *   - 注意：2026-12-04 用户 OmniBox 网络被本站在 TLS 握手阶段拒绝
 *     （alert 40，Python/JS 两版均然）。本服务若跑在同一网络出口，
 *     同样可能连不上——那是服务器按出口拦截，脚本层改不了，只能换出口。
 */

const http = require("http");
const https = require("https");
const net = require("net");
const tls = require("tls");
const zlib = require("zlib");

// 同站域名（2026-12-04 核实，顺序即自动切换顺序）：
// kkb3 为站内自设主域名，kkb2 为用户原 URL，其余为备用。
const DEFAULT_HOSTS = [
  "https://kkb3.sixnicexxs.cc",
  "https://kkb2.sixnicexxs.cc",
  "https://kkb1.sixnicexxs.cc",
  "https://www.sixnicexxs.cc",
  "https://sixnicexxs.cc",
];

function hostList() {
  const hosts = [];
  const envHost = String(process.env.KKB_BASE_URL || "").trim().replace(/\/$/, "");
  if (envHost) hosts.push(envHost);
  for (const host of DEFAULT_HOSTS) {
    if (!hosts.includes(host)) hosts.push(host);
  }
  return hosts;
}

const HOSTS = hostList();
const BASE_URL = HOSTS[0];
let activeBase = ""; // 本次运行中已验证可用的域名，fetchHtml 成功后锁定

function base() {
  return activeBase || BASE_URL;
}

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  Referer: BASE_URL + "/",
  "Accept-Language": "zh-CN,zh;q=0.9",
};

// 分类 id -> 分类名（2026-12-04 首页导航实测）
const CATEGORIES = [
  { type_id: "1", type_name: "必射精选" },
  { type_id: "6", type_name: "国产自拍" },
  { type_id: "7", type_name: "网爆黑料" },
  { type_id: "8", type_name: "无码专区" },
  { type_id: "9", type_name: "熟女人妻" },
  { type_id: "10", type_name: "欧美无码" },
  { type_id: "11", type_name: "麻豆传媒" },
  { type_id: "12", type_name: "萝莉少女" },
  { type_id: "20", type_name: "女优明星" },
  { type_id: "2", type_name: "精品资源" },
  { type_id: "13", type_name: "制服诱惑" },
  { type_id: "14", type_name: "女同性爱" },
  { type_id: "15", type_name: "SM调教" },
  { type_id: "16", type_name: "三级伦理" },
  { type_id: "21", type_name: "多人群交" },
  { type_id: "22", type_name: "AV解说" },
  { type_id: "23", type_name: "AI换脸" },
  { type_id: "24", type_name: "美乳巨乳" },
  { type_id: "3", type_name: "特色仓库" },
  { type_id: "25", type_name: "中文字幕" },
  { type_id: "26", type_name: "强奸乱伦" },
  { type_id: "27", type_name: "卡通动漫" },
  { type_id: "28", type_name: "抖音视频" },
  { type_id: "29", type_name: "欧美系列" },
  { type_id: "30", type_name: "韩国主播" },
  { type_id: "31", type_name: "美女主播" },
  { type_id: "32", type_name: "网红头条" },
];
const CATEGORY_NAMES = {};
for (const c of CATEGORIES) CATEGORY_NAMES[c.type_id] = c.type_name;

const PAGE_SIZE = 24; // 分类/搜索页实测每页 24 条

// ---------------------------------------------------------------------------
// 正则（与 OmniBox 版一致）
// ---------------------------------------------------------------------------

const CARD_RE = /<a\b([^>]*href="\/index\.php\/vod\/play\/id\/(\d+)\/sid\/(\d+)\/nid\/(\d+)\.html"[^>]*)>([\s\S]*?)<\/a>/g;
const TITLE_ATTR_RE = /title=["']([^"']*)["']/;
const IMG_TAG_RE = /<img\b[^>]*>/;
const STRONG_RE = /<strong[^>]*>([^<]+)<\/strong>/;
const CARD_CAT_RE = /<i[^>]*>([^<]+)<\/i>/;
const TITLE_TAG_RE = /<title>([^<]+)<\/title>/;
const DATE_RE = /(20\d{2}-\d{1,2}-\d{1,2})/;
const M3U8_RE = /https?:\/\/[^"'\s<>\\]+\.m3u8(?:\?[^"'\s<>\\]*)?/gi;
const MP4_RE = /https?:\/\/[^"'\s<>\\]+\.mp4(?:\?[^"'\s<>\\]*)?/gi;

// ---------------------------------------------------------------------------
// 通用工具
// ---------------------------------------------------------------------------

function clean(text) {
  if (!text) return "";
  return String(text)
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function absUrl(url) {
  if (!url) return "";
  url = String(url).trim().replace(/\\\//g, "/").replace(/&amp;/g, "&");
  if (url.startsWith("data:") || url.startsWith("javascript:")) return "";
  if (url.startsWith("//")) return "https:" + url;
  try {
    return new URL(url, base() + "/").href;
  } catch (e) {
    return url;
  }
}

function imgPic(imgTag) {
  for (const attr of ["data-original", "data-src", "data-lazy-src", "data-url", "src"]) {
    const m = imgTag.match(new RegExp(attr + "=[\"']([^\"']+)[\"']"));
    if (m) {
      const url = absUrl(m[1]);
      if (url && !url.toLowerCase().includes("nopic")) return url;
    }
  }
  return "";
}

function pathOf(urlOrPath) {
  const text = String(urlOrPath || "/");
  if (text.startsWith("http://") || text.startsWith("https://")) {
    const rest = text.split("://", 2)[1] || "";
    const idx = rest.indexOf("/");
    return idx >= 0 ? rest.slice(idx) : "/";
  }
  return text.startsWith("/") ? text : "/" + text;
}

// ---------------------------------------------------------------------------
// 请求层：Node 内置 http/https（不用全局 fetch，兼容旧版内嵌 Node）
// 支持重定向跟随、15 秒超时、gzip/deflate/br 解压、
// HTTPS_PROXY/HTTP_PROXY 环境变量代理（https 走 CONNECT 隧道）。
// ---------------------------------------------------------------------------

function proxyFor(target) {
  const host = target.hostname;
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return null;
  const raw = target.protocol === "https:"
    ? (process.env.HTTPS_PROXY || process.env.https_proxy || "")
    : (process.env.HTTP_PROXY || process.env.http_proxy || "");
  if (!raw) return null;
  try {
    const p = new URL(raw);
    return { host: p.hostname, port: Number(p.port || 80) };
  } catch (e) {
    return null;
  }
}

function connectViaProxy(proxy, target, timeoutMs) {
  return new Promise((resolve, reject) => {
    const destPort = Number(target.port || 443);
    const socket = net.connect(proxy.port, proxy.host);
    let settled = false;
    const timer = setTimeout(() => fail(new Error("proxy connect timeout")), timeoutMs);
    function fail(err) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      reject(err);
    }
    socket.on("error", fail);
    socket.on("connect", () => {
      socket.write(
        "CONNECT " + target.hostname + ":" + destPort + " HTTP/1.1\r\n" +
        "Host: " + target.hostname + ":" + destPort + "\r\n\r\n"
      );
    });
    let buf = Buffer.alloc(0);
    socket.on("data", function onData(chunk) {
      buf = Buffer.concat([buf, chunk]);
      const idx = buf.indexOf("\r\n\r\n");
      if (idx === -1) return;
      socket.removeListener("data", onData);
      const head = buf.slice(0, idx).toString("latin1");
      const status = Number(head.split(" ")[1] || "0");
      if (status !== 200) return fail(new Error("proxy CONNECT status=" + status));
      const rest = buf.slice(idx + 4);
      if (rest.length) socket.unshift(rest);
      const secure = tls.connect({ socket: socket, servername: target.hostname });
      secure.on("error", fail);
      secure.on("secureConnect", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(secure);
      });
    });
  });
}

// GET 请求，返回 {status, body}；网络错误/超时抛异常。
function httpGet(urlStr, headers, redirectsLeft) {
  if (redirectsLeft == null) redirectsLeft = 5;
  return new Promise((resolve, reject) => {
    let target;
    try {
      target = new URL(urlStr);
    } catch (e) {
      return reject(e);
    }
    const isHttps = target.protocol === "https:";
    const proxy = proxyFor(target);
    const reqHeaders = Object.assign({}, headers, {
      "Accept-Encoding": "gzip, deflate, br",
      Connection: "close",
    });

    let settled = false;
    let req = null;
    const timer = setTimeout(() => {
      if (req) req.destroy(new Error("request timeout"));
      else fail(new Error("request timeout"));
    }, 15000);
    function fail(err) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    }
    function done(value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    }

    function onResponse(res) {
      const status = res.statusCode || 0;
      const location = res.headers.location;
      if ([301, 302, 303, 307, 308].indexOf(status) !== -1 && location && redirectsLeft > 0) {
        res.resume();
        let next;
        try {
          next = new URL(location, target).href;
        } catch (e) {
          return fail(e);
        }
        settled = true;
        clearTimeout(timer);
        resolve(httpGet(next, headers, redirectsLeft - 1));
        return;
      }
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        let buf = Buffer.concat(chunks);
        const enc = String(res.headers["content-encoding"] || "").toLowerCase();
        try {
          if (enc.indexOf("gzip") !== -1) buf = zlib.gunzipSync(buf);
          else if (enc.indexOf("deflate") !== -1) buf = zlib.inflateSync(buf);
          else if (enc.indexOf("br") !== -1 && zlib.brotliDecompressSync) buf = zlib.brotliDecompressSync(buf);
        } catch (e) {
          // 解压失败就按原文解码
        }
        done({ status: status, body: buf.toString("utf8") });
      });
      res.on("error", fail);
    }

    function send(options, lib) {
      req = lib.request(options, onResponse);
      req.on("error", fail);
      req.end();
    }

    const path = target.pathname + target.search;
    if (proxy && isHttps) {
      connectViaProxy(proxy, target, 15000).then((socket) => {
        if (settled) {
          socket.destroy();
          return;
        }
        // https.Agent 会覆盖 options.createConnection，必须用 agent 实例
        // 覆盖 createConnection 把已建好的 TLS 隧道 socket 交给它
        const agent = new https.Agent({ keepAlive: false });
        agent.createConnection = (options, oncreate) => {
          if (oncreate) oncreate(null, socket);
          return socket;
        };
        send({
          host: target.hostname,
          port: Number(target.port || 443),
          path: path,
          method: "GET",
          headers: reqHeaders,
          agent: agent,
        }, https);
      }).catch(fail);
    } else if (proxy && !isHttps) {
      send({
        host: proxy.host,
        port: proxy.port,
        path: urlStr,
        method: "GET",
        headers: Object.assign({}, reqHeaders, { Host: target.host }),
      }, http);
    } else {
      send({
        host: target.hostname,
        port: Number(target.port || (isHttps ? 443 : 80)),
        path: path,
        method: "GET",
        headers: reqHeaders,
      }, isHttps ? https : http);
    }
  });
}

// 按 HOSTS 顺序逐个域名重试同一路径（已锁定的域名优先）。
// 任一域名返回 200 且正文非空即锁定为 activeBase；全部失败才返回 ""。
async function fetchHtml(urlOrPath) {
  const path = pathOf(urlOrPath);
  let hosts = HOSTS.slice();
  if (activeBase && hosts.indexOf(activeBase) !== -1) {
    hosts = [activeBase].concat(hosts.filter((h) => h !== activeBase));
  }
  for (const host of hosts) {
    const url = host + path;
    try {
      const resp = await httpGet(url, Object.assign({}, HEADERS, { Referer: host + "/" }));
      const ok = resp.status >= 200 && resp.status < 300;
      const body = ok ? resp.body : "";
      if (!ok || !body) {
        console.warn("[kkb] 请求失败 " + url + " status=" + resp.status + "，试下一个域名");
        continue;
      }
      if (activeBase !== host) {
        activeBase = host;
        console.log("[kkb] 小穴生已锁定可用域名 " + host);
      }
      return body;
    } catch (exc) {
      console.warn("[kkb] 请求异常 " + url + ": " + (exc && exc.message) + "，试下一个域名");
      continue;
    }
  }
  console.warn("[kkb] 小穴生全部域名均失败 path=" + path);
  return "";
}

function lastPage(htmlText, pattern) {
  let max = 0;
  for (const m of String(htmlText || "").matchAll(pattern)) {
    const n = parseInt(m[1], 10);
    if (n > max) max = n;
  }
  return max || null;
}

// ---------------------------------------------------------------------------
// 列表解析（首页 / 分类 / 搜索共用同一卡片结构）
// ---------------------------------------------------------------------------

function parseVodList(htmlText, defaultTypeId = "", defaultTypeName = "") {
  const items = [];
  const seen = new Set();
  for (const m of String(htmlText || "").matchAll(CARD_RE)) {
    const attrs = m[1];
    const vodId = m[2];
    const body = m[5];
    if (seen.has(vodId)) continue;
    seen.add(vodId);

    let title = "";
    const tm = attrs.match(TITLE_ATTR_RE);
    if (tm) title = clean(tm[1]);
    if (!title) {
      const sm = body.match(STRONG_RE);
      if (sm) title = clean(sm[1]);
    }
    if (!title) continue;

    let pic = "";
    const imgM = body.match(IMG_TAG_RE);
    if (imgM) pic = imgPic(imgM[0]);

    let typeName = defaultTypeName;
    const cm = body.match(CARD_CAT_RE);
    if (cm) typeName = clean(cm[1]) || typeName;

    const item = {
      vod_id: pic ? `${vodId}@@${encodeURIComponent(pic)}` : vodId,
      vod_name: title,
      vod_pic: pic,
      vod_remarks: "",
    };
    if (defaultTypeId) item.type_id = defaultTypeId;
    if (typeName) item.type_name = typeName;
    const dateM = body.match(DATE_RE);
    if (dateM) {
      item.vod_year = dateM[1].slice(0, 4);
      item.vod_subtitle = dateM[1];
    }
    items.push(item);
  }
  return items;
}

// ---------------------------------------------------------------------------
// 播放地址解析
// ---------------------------------------------------------------------------

function decodePlayerUrl(url, encrypt) {
  if (!url) return "";
  url = String(url).trim();
  try {
    if (encrypt === 1 || encrypt === "1") return decodeURIComponent(url);
    if (encrypt === 2 || encrypt === "2") return Buffer.from(url, "base64").toString("utf-8");
  } catch (e) {
    // 解码失败则回落明文
  }
  return url;
}

function playerDataJson(htmlText) {
  const text = String(htmlText || "");
  const m = text.match(/player_data\s*=\s*\{/);
  if (!m) return "";
  const start = m.index + m[0].length - 1;
  let depth = 0;
  let inStr = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') {
      inStr = true;
    } else if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return "";
}

function playerDataUrls(htmlText) {
  const direct = [];
  const rawJson = playerDataJson(htmlText);
  if (!rawJson) return direct;
  let data;
  try {
    data = JSON.parse(rawJson);
  } catch (e) {
    return direct;
  }
  const encrypt = data.encrypt == null ? 0 : data.encrypt;
  for (const key of ["url", "url_next"]) {
    let url = decodePlayerUrl(data[key] || "", encrypt);
    if (!url) continue;
    url = absUrl(url);
    for (const part of url.split(/[\$#]+/)) {
      const p = part.trim();
      if (p.startsWith("http") && !direct.includes(p)) direct.push(p);
    }
  }
  return direct;
}

function extractStreamUrls(htmlText) {
  const found = [];
  const seen = new Set();
  const text = String(htmlText || "").replace(/\\\//g, "/");
  for (const pattern of [M3U8_RE, MP4_RE]) {
    for (const raw of text.match(pattern) || []) {
      const url = absUrl(raw);
      if (url && !seen.has(url)) {
        seen.add(url);
        found.push(url);
      }
    }
  }
  return found;
}

function resolvePlayUrls(playPageHtml) {
  const urls = playerDataUrls(playPageHtml);
  for (const url of extractStreamUrls(playPageHtml)) {
    if (!urls.includes(url)) urls.push(url);
  }
  return urls;
}

// ---------------------------------------------------------------------------
// 骨架 spider 接口：meta + init/home/category/detail/play/search
// 入参：category {tid, pg}、detail {ids}、search {wd, pg}、play {flag, id}
// ---------------------------------------------------------------------------

async function init() {
  return {};
}

async function home() {
  const htmlText = await fetchHtml(BASE_URL + "/");
  return {
    class: CATEGORIES,
    list: parseVodList(htmlText),
  };
}

async function category(params) {
  const categoryId = String(params.tid || params.categoryId || "1");
  const page = parseInt(params.pg || params.page || 1, 10) || 1;
  const typeName = CATEGORY_NAMES[categoryId] || "";

  const url = `${BASE_URL}/index.php/vod/type/id/${categoryId}` +
    (page <= 1 ? ".html" : `/page/${page}.html`);
  const pagePattern = new RegExp(`/vod/type/id/${categoryId}/page/(\\d+)\\.html`, "g");

  const htmlText = await fetchHtml(url);
  const pagecount = lastPage(htmlText, pagePattern) || page;
  return {
    page,
    pagecount,
    limit: PAGE_SIZE,
    total: pagecount * PAGE_SIZE,
    list: parseVodList(htmlText, categoryId, typeName),
  };
}

async function detail(params) {
  const rawId = String(params.ids || params.id || params.videoId || "").trim();
  const m = rawId.match(/(\d+)/);
  if (!m) return { list: [] };
  const videoId = m[1];
  let pic = "";
  if (rawId.includes("@@")) {
    try {
      pic = decodeURIComponent(rawId.split("@@")[1]);
    } catch (e) {
      pic = "";
    }
  }

  // 详情页是 JS 跳转存根，改抓播放页取标题/线路
  const playPageUrl = `${BASE_URL}/index.php/vod/play/id/${videoId}/sid/1/nid/1.html`;
  const htmlText = await fetchHtml(playPageUrl);
  if (!htmlText) return { list: [] };

  let name = "";
  const titleM = htmlText.match(TITLE_TAG_RE);
  if (titleM) {
    name = clean(titleM[1])
      .replace(/\s*-\s*小穴生\s*$/, "")
      .replace(/\s*第\d+集\s*$/, "")
      .trim();
  }

  if (!pic) {
    const imgM = htmlText.match(IMG_TAG_RE);
    if (imgM) pic = imgPic(imgM[0]);
  }

  const dateM = htmlText.match(DATE_RE);

  const sources = new Map();
  const epRe = new RegExp(`/index\\.php/vod/play/id/${videoId}/sid/(\\d+)/nid/(\\d+)\\.html`, "g");
  for (const pm of htmlText.matchAll(epRe)) {
    if (!sources.has(pm[1])) sources.set(pm[1], new Set());
    sources.get(pm[1]).add(pm[2]);
  }
  if (sources.size === 0) sources.set("1", new Set(["1"]));

  // TVBox 风格：线路名 $$$ 分隔，集 "集名$playId" 以 # 分隔
  const sortedSids = [...sources.keys()].sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
  const vodPlayFrom = sortedSids.map((s) => `线路${s}`).join("$$$");
  const vodPlayUrl = sortedSids
    .map((s) =>
      [...sources.get(s)]
        .sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
        .map((n) => `第${n}集$${videoId}|${s}|${n}`)
        .join("#")
    )
    .join("$$$");

  const item = {
    vod_id: rawId,
    vod_name: name || rawId,
    vod_pic: pic,
    vod_content: "",
    vod_remarks: "",
    vod_play_from: vodPlayFrom,
    vod_play_url: vodPlayUrl,
  };
  if (dateM) item.vod_year = dateM[1].slice(0, 4);
  return { list: [item] };
}

async function search(params) {
  const keyword = String(params.wd || params.keyword || "").trim();
  const page = parseInt(params.pg || params.page || 1, 10) || 1;
  if (!keyword) return { page: 1, pagecount: 0, limit: PAGE_SIZE, total: 0, list: [] };

  const url = `${BASE_URL}/index.php/vod/search.html?wd=${encodeURIComponent(keyword)}&page=${page}`;
  const htmlText = await fetchHtml(url);
  const pagecount = lastPage(htmlText, /\/vod\/search[^"']*?page[=/](\d+)/g) || page;
  return {
    page,
    pagecount,
    limit: PAGE_SIZE,
    total: pagecount * PAGE_SIZE,
    list: parseVodList(htmlText),
  };
}

async function play(params) {
  const rawId = String(params.id || params.playId || "").trim();
  if (!rawId) return { parse: 1, url: "", header: HEADERS };

  const m = rawId.match(/(\d+)/);
  if (!m) return { parse: 1, url: rawId, header: HEADERS };
  const videoId = m[1];
  const sidM = rawId.match(/\|(\d+)\|(\d+)/);
  const sid = sidM ? sidM[1] : "1";
  const nid = sidM ? sidM[2] : "1";
  const playPageUrl = `${BASE_URL}/index.php/vod/play/id/${videoId}/sid/${sid}/nid/${nid}.html`;

  const htmlText = await fetchHtml(playPageUrl);
  if (htmlText) {
    const urls = resolvePlayUrls(htmlText);
    if (urls.length > 0) {
      return { parse: 0, url: urls[0], header: HEADERS };
    }
  }

  // 用已锁定的可用域名拼嗅探地址，避免把握手失败的域名交回去
  const sniffUrl = `${base()}/index.php/vod/play/id/${videoId}/sid/${sid}/nid/${nid}.html`;
  console.warn(`[kkb] play 未提取到直链，回落嗅探 ${sniffUrl}`);
  return { parse: 1, url: sniffUrl, header: HEADERS };
}

module.exports = {
  meta: { key: "kkb", name: "小穴生", type: 3, searchable: true, quickSearch: true, filterable: true },
  init,
  home,
  category,
  detail,
  play,
  search,
};
  return module.exports;
})());

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  // 带 Content-Length（与 Fastify 默认一致），避免 chunked 传输
  // 让部分播放器解析响应时失败（responseSerializationFailed）。
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body, "utf8"),
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8").trim();
      if (!text) return resolve({});
      try { resolve(JSON.parse(text)); }
      catch (e) { resolve(querystring.parse(text)); }
    });
    req.on("error", () => resolve({}));
  });
}

function baseUrl(req) {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/$/, "");
  const host = req.headers.host || "127.0.0.1:9988";
  return `http://${host}`;
}

// color 透传播放器配置（index.config.js 的 default.color）。
// 打包后 index.js 与 index.config.js 同目录；本地源码版
// src/server.js 与 src/index.config.js 同目录，所以相对
// require("./index.config.js") 两种形态都能找到。找不到或
// 格式不对时回退空数组，不影响 /config 本身。
let cachedColor = null;
function configColor() {
  if (cachedColor) return cachedColor;
  try {
    const cfg = require("./index.config.js");
    const def = (cfg && (cfg.default || cfg)) || {};
    cachedColor = Array.isArray(def.color) ? def.color : [];
  } catch (e) {
    cachedColor = [];
  }
  return cachedColor;
}

// searchable/quickSearch/filterable：数字 0/1，默认 1，meta 可覆盖
// （meta 里写 true/false 或 1/0 都认）。
function flag01(value) {
  return value === false || value === 0 || value === "0" ? 0 : 1;
}

// 原包 CatVod /config 结构：顶层只有 video/read/comic/music/pan/color，
// 按站点 type 分桶（<10 video、<20 read、<30 comic、<40 music、
// <50 pan、>=50 丢弃）。站点 api 是相对路径（不带 host 前缀），
// 播放器用服务地址拼。includeDisabled 为 true 时（/full-config）
// 包含 meta.enable===false 的源并在元素上带 enable:false；
// /config 则把禁用源过滤掉。
function buildConfig(req, includeDisabled) {
  const buckets = { video: [], read: [], comic: [], music: [], pan: [] };
  for (const site of sites.values()) {
    const meta = site.meta || {};
    const disabled = meta.enable === false;
    if (disabled && !includeDisabled) continue;
    const type = Number(meta.type == null ? 3 : meta.type);
    let bucket = null;
    if (type < 10) bucket = buckets.video;
    else if (type < 20) bucket = buckets.read;
    else if (type < 30) bucket = buckets.comic;
    else if (type < 40) bucket = buckets.music;
    else if (type < 50) bucket = buckets.pan;
    if (!bucket) continue; // type >= 50 的源原包直接丢弃
    const item = {
      key: "nodejs_" + meta.key,
      name: meta.name || meta.key,
      type: type,
      api: "/spider/" + meta.key + "/" + type,
      searchable: flag01(meta.searchable),
      quickSearch: flag01(meta.quickSearch),
      filterable: flag01(meta.filterable),
    };
    // meta 里的这些字段原样透传（没写就不带）
    for (const field of ["changeable", "style", "indexs", "ext"]) {
      if (meta[field] !== undefined) item[field] = meta[field];
    }
    if (disabled) item.enable = false;
    bucket.push(item);
  }
  // danmuSearchUrl 是绝对地址：x-forwarded-proto（缺省 http）+
  // host（缺省 127.0.0.1:实际监听端口）+ /danmusearch
  const proto = String(req.headers["x-forwarded-proto"] || "http").split(",")[0].trim() || "http";
  let host = req.headers.host;
  if (!host) {
    const addr = server && typeof server.address === "function" ? server.address() : null;
    host = "127.0.0.1:" + ((addr && addr.port) || process.env.PORT || 9988);
  }
  return {
    video: { sites: buckets.video, danmuSearchUrl: proto + "://" + host + "/danmusearch" },
    read: { sites: buckets.read },
    comic: { sites: buckets.comic },
    music: { sites: buckets.music },
    pan: { sites: buckets.pan },
    color: configColor(),
  };
}

async function handle(req, res) {
  const url = new URL(req.url, "http://localhost");
  const parts = url.pathname.split("/").filter(Boolean);

  if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
    return sendJson(res, 200, { ok: true, sites: [...sites.keys()] });
  }
  if (req.method === "GET" && url.pathname === "/config") {
    return sendJson(res, 200, buildConfig(req, false));
  }
  if (req.method === "GET" && url.pathname === "/full-config") {
    return sendJson(res, 200, buildConfig(req, true));
  }

  // POST /spider/:key/:type/:action  或  /spider/:key/:action
  if (parts[0] === "spider" && parts.length >= 3) {
    const key = decodeURIComponent(parts[1]);
    const action = parts[parts.length - 1];
    const site = sites.get(key);
    if (!site) return sendJson(res, 404, { error: `unknown site: ${key}` });
    if (!ACTIONS.includes(action) || typeof site[action] !== "function") {
      return sendJson(res, 404, { error: `unknown action: ${action}` });
    }
    const body = req.method === "POST" ? await readBody(req) : {};
    const params = {};
    url.searchParams.forEach((value, key) => { params[key] = value; });
    Object.assign(params, body);
    try {
      const result = await site[action](params, { req, baseUrl: baseUrl(req) });
      return sendJson(res, 200, result == null ? {} : result);
    } catch (err) {
      console.error(`[catvod] ${key}/${action} 出错:`, err);
      return sendJson(res, 500, { error: String((err && err.message) || err) });
    }
  }

  return sendJson(res, 404, { error: "not found" });
}

// start 可选传参（兼容播放器宿主的各种调用方式）：
//   start()                    -> 环境变量 PORT 或默认 9988
//   start(端口数字)             -> 指定端口（0 表示随机空闲端口）
//   start({port, host})        -> 对象形式，port/host 均可选
//   start(callback)            -> 回调形式 callback(err, server)
//   start(端口或对象, callback) -> 同上，带回调
// 返回 Promise<http.Server>；已在监听（或正在启动）时直接返回
// 现有 server/Promise，不重复 listen、不报错。指定端口被占用时
// 自动换随机端口重试一次并打印实际端口，不直接崩。
let startPromise = null;

// 宿主可选注入 globalThis.catServerFactory(handler) 接管底层
// HTTP server 创建（原包契约）。注入存在时优先用它；返回对象
// 无 listen 方法或调用抛错时回退内置 http.createServer。
// 无论是否注入，模块加载后都保持自动启动 + listen。
function createHttpServer(handler) {
  const factory = typeof globalThis !== "undefined" ? globalThis.catServerFactory : null;
  if (typeof factory === "function") {
    try {
      const srv = factory(handler);
      if (srv && typeof srv.listen === "function") return srv;
      console.warn("[catvod] catServerFactory 返回值缺少 listen 方法，回退 http.createServer");
    } catch (err) {
      console.warn("[catvod] catServerFactory 创建 server 失败，回退 http.createServer:", err && err.message);
    }
  }
  return http.createServer(handler);
}

function start(options, callback) {
  if (typeof options === "function") {
    callback = options;
    options = null;
  }
  const done = (err, srv) => {
    if (typeof callback === "function") {
      try { callback(err, srv); } catch (e) { /* 宿主回调出错不影响服务 */ }
    }
  };
  if (startPromise) {
    // 已在监听或正在启动：复用同一次启动结果
    return startPromise.then(
      (srv) => { done(null, srv); return srv; },
      (err) => { done(err); throw err; }
    );
  }

  let port = Number(process.env.PORT || 9988);
  let host;
  if (typeof options === "number" || typeof options === "string") {
    port = Number(options);
  } else if (options && typeof options === "object") {
    if (options.port != null) port = Number(options.port);
    if (options.host) host = String(options.host);
  }
  if (!isFinite(port) || port < 0) port = 9988;

  server = createHttpServer((req, res) => {
    handle(req, res).catch((err) => sendJson(res, 500, { error: String(err) }));
  });

  startPromise = new Promise((resolve, reject) => {
    let retried = false;
    const onError = (err) => {
      if (!retried && port !== 0 && err && err.code === "EADDRINUSE") {
        // 端口被占（播放器里可能已有其他源在用）：换随机端口重试一次
        retried = true;
        console.warn("[catvod] 端口 " + port + " 被占用，改用随机端口重试");
        if (host) server.listen(0, host, onListening);
        else server.listen(0, onListening);
        return;
      }
      console.error("[catvod] 监听失败:", err && err.message);
      server = null;
      startPromise = null;
      reject(err);
    };
    let listening = false;
    const onListening = () => {
      // 端口占用重试时首次 listen 的回调也会触发，用守卫避免重复打印
      if (listening) return;
      listening = true;
      server.removeListener("error", onError);
      const addr = server.address();
      const shownHost = !addr || addr.address === "::" ? "127.0.0.1" : addr.address;
      console.log("[catvod] 服务已就绪，监听 http://" + shownHost + ":" + (addr && addr.port) + "，/config 可用");
      // 与原包完全一致的就绪行（单独一行）：宿主可能靠解析
      // stdout 这一行判定就绪并取实际 host:port，不要改格式。
      console.log("CatVodSpiderios listening on http://" + shownHost + ":" + (addr && addr.port));
      resolve(server);
    };
    server.once("error", onError);
    if (host) server.listen(port, host, onListening);
    else server.listen(port, onListening);
  });

  return startPromise.then(
    (srv) => { done(null, srv); return srv; },
    (err) => { done(err); throw err; }
  );
}

function stop() {
  return new Promise((resolve) => {
    if (!server) { startPromise = null; return resolve(); }
    const srv = server;
    server = null;
    startPromise = null;
    srv.close(() => resolve());
  });
}

module.exports = { start, stop };

// 模块加载即自动启动：播放器 worker 以 require 方式加载 index.js 时
// require.main !== module，若只在直接运行时启动、宿主又不调 start()，
// 服务永远不监听，宿主会 startupTimeout。所以这里不设 require.main
// 门槛，只要没禁用自动启动就立刻监听；宿主随后调 start() 会命中
// 上面的防重复守卫，直接返回已就绪的 server。
if (process.env.CATVOD_DISABLE_AUTOSTART !== "1") {
  start().catch((err) => {
    // 与原包一致的失败日志前缀；但不 process.exit，避免宿主进程被带退出
    console.error("Failed to start CatVodSpiderios: " + ((err && err.message) || err));
  });
}
