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

// ==================== 网盘层：src/pan/index.js ====================
globalThis.__catvodPan = (() => {
  const module = { exports: {} };
  const exports = module.exports;
/**
 * 网盘层（原创实现）：给 CatVod/MiraPlay 骨架补上 OmniBox SDK
 * 原本由宿主提供的网盘能力，接口形状对齐虎斑[网盘]的用法：
 *   getDriveInfoByShareURL(shareURL)
 *   getDriveFileList(shareURL, fid)          fid="0" 为分享根目录
 *   getDriveVideoPlayInfo(shareURL, fid, routeType)
 * 文件对象形状：{fid, file_name, name, dir, file, size, format_type}
 *
 * 支持：夸克 / UC / 百度（分享列文件、取播放直链、扫码登录、
 * 手动填 Cookie、有效性检查）。115/天翼/迅雷/123/阿里只识别
 * 类型并返回明确的未支持错误，扩展点见 PROVIDERS 与 README。
 *
 * 凭据来源（优先级高到低）：
 *   1. 环境变量 QUARK_COOKIE / UC_COOKIE / BAIDU_COOKIE
 *   2. 运行时扫码/填入后持久化的 pan-credentials.json
 *      （优先与 index.js 同目录，写不了退到 os.homedir()）
 *   3. 同目录 index.config.js 的 quark.cookie / uc.cookie /
 *      baidu.cookie 字段
 * 凭据不打印到日志。配置页在 GET /website（见 handleWebsite），
 * 只应在本机/局域网访问，不要把服务端口暴露到公网。
 *
 * 只用 Node 内置模块（Node >= 14，不用全局 fetch），请求层支持
 * 重定向、gzip/deflate/br、HTTPS_PROXY/HTTP_PROXY 代理。
 * 网盘接口为公开已知的分享解析接口，站点改版时可能失效，
 * 失效时返回可读错误而不是崩溃。
 */
const http = require("http");
const https = require("https");
const net = require("net");
const tls = require("tls");
const zlib = require("zlib");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

// ---------------------------------------------------------------------------
// 请求层：httpRequest({method,url,headers,body,timeout,redirects})
// 返回 {status, headers, body}；body 为字符串。网络错误抛异常。
// ---------------------------------------------------------------------------

function proxyFor(target) {
  // 新版 Node（>=22）开 NODE_USE_ENV_PROXY=1 时 http/https 请求
  // 自己会走环境代理，手动代理反而与它的 authority 校验冲突，跳过。
  if (process.env.NODE_USE_ENV_PROXY === "1") return null;
  const host = target.hostname;
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return null;
  const raw = target.protocol === "https:"
    ? (process.env.HTTPS_PROXY || process.env.https_proxy || "")
    : (process.env.HTTP_PROXY || process.env.http_proxy || "");
  if (!raw) return null;
  try {
    const p = new URL(raw);
    const proxy = { host: p.hostname, port: Number(p.port || 80) };
    if (p.username) {
      proxy.auth = Buffer.from(
        decodeURIComponent(p.username) + ":" + decodeURIComponent(p.password || "")
      ).toString("base64");
    }
    return proxy;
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
      let head =
        "CONNECT " + target.hostname + ":" + destPort + " HTTP/1.1\r\n" +
        "Host: " + target.hostname + ":" + destPort + "\r\n";
      if (proxy.auth) head += "Proxy-Authorization: Basic " + proxy.auth + "\r\n";
      socket.write(head + "\r\n");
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

function httpRequest(options) {
  const method = String(options.method || "GET").toUpperCase();
  const timeoutMs = options.timeout || 20000;
  const redirectsLeft = options.redirects == null ? 5 : options.redirects;
  let target;
  try {
    target = new URL(options.url);
  } catch (e) {
    return Promise.reject(new Error("URL 不合法: " + options.url));
  }
  const isHttps = target.protocol === "https:";
  const proxy = proxyFor(target);
  const headers = Object.assign(
    { "User-Agent": UA, "Accept-Encoding": "gzip, deflate, br", Connection: "close" },
    options.headers || {}
  );
  let payload = null;
  if (options.body != null) {
    if (typeof options.body === "string" || Buffer.isBuffer(options.body)) {
      payload = options.body;
    } else {
      payload = JSON.stringify(options.body);
      if (!headers["Content-Type"]) headers["Content-Type"] = "application/json;charset=UTF-8";
    }
    headers["Content-Length"] = Buffer.byteLength(payload);
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let req = null;
    const timer = setTimeout(() => {
      if (req) req.destroy(new Error("request timeout " + target.host));
      else fail(new Error("request timeout " + target.host));
    }, timeoutMs);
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
      if ([301, 302, 303, 307, 308].indexOf(status) !== -1 && location && redirectsLeft > 0 &&
          options.followRedirects !== false) {
        // 登录换 cookie 的跳转不能跟随（要拿 set-cookie），调用方可关掉
        res.resume();
        let next;
        try {
          next = new URL(location, target).href;
        } catch (e) {
          return fail(e);
        }
        settled = true;
        clearTimeout(timer);
        resolve(httpRequest(Object.assign({}, options, {
          url: next,
          method: status === 303 ? "GET" : method,
          body: status === 303 ? null : options.body,
          redirects: redirectsLeft - 1,
        })));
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
        } catch (e) { /* 解压失败按原文 */ }
        done({ status: status, headers: res.headers, body: buf.toString("utf8"), bodyBuffer: buf });
      });
      res.on("error", fail);
    }
    function send(reqOptions, lib) {
      req = lib.request(reqOptions, onResponse);
      req.on("error", fail);
      if (payload) req.write(payload);
      req.end();
    }
    const reqPath = target.pathname + target.search;
    if (proxy && isHttps) {
      connectViaProxy(proxy, target, timeoutMs).then((socket) => {
        if (settled) { socket.destroy(); return; }
        const agent = new https.Agent({ keepAlive: false });
        agent.createConnection = (opts, oncreate) => {
          if (oncreate) oncreate(null, socket);
          return socket;
        };
        send({
          host: target.hostname,
          port: Number(target.port || 443),
          path: reqPath,
          method: method,
          headers: headers,
          agent: agent,
        }, https);
      }).catch(fail);
    } else if (proxy && !isHttps) {
      // 不要手动设 Host 头：新版 Node 会校验 Host 与请求 authority
      // 一致而抛错；代理靠绝对 URI 路径识别目标站。
      const proxyHeaders = Object.assign({}, headers);
      delete proxyHeaders.Host;
      delete proxyHeaders.host;
      if (proxy.auth) proxyHeaders["Proxy-Authorization"] = "Basic " + proxy.auth;
      send({
        host: proxy.host,
        port: proxy.port,
        path: options.url,
        method: method,
        headers: proxyHeaders,
      }, http);
    } else {
      send({
        host: target.hostname,
        port: Number(target.port || (isHttps ? 443 : 80)),
        path: reqPath,
        method: method,
        headers: headers,
      }, isHttps ? https : http);
    }
  });
}

async function requestJson(options) {
  const resp = await httpRequest(options);
  let json = null;
  try { json = JSON.parse(resp.body); } catch (e) { /* 非 JSON */ }
  return { status: resp.status, headers: resp.headers, body: resp.body, json: json };
}

function formBody(obj) {
  return Object.keys(obj)
    .map((k) => encodeURIComponent(k) + "=" + encodeURIComponent(obj[k] == null ? "" : obj[k]))
    .join("&");
}

// 从 set-cookie 数组拼 Cookie 头（只取 name=value，跳过删除项）
function cookieFromSetCookie(setCookie) {
  const pairs = [];
  const seen = {};
  for (const line of setCookie || []) {
    const first = String(line).split(";")[0].trim();
    const eq = first.indexOf("=");
    if (eq <= 0) continue;
    const name = first.slice(0, eq).trim();
    const value = first.slice(eq + 1).trim();
    if (!value || value === "deleted") continue;
    if (!seen[name]) { seen[name] = true; pairs.push(name + "=" + value); }
  }
  return pairs.join("; ");
}

function mergeCookie(base, extra) {
  const map = {};
  const order = [];
  for (const part of String(base || "").split(";").concat(String(extra || "").split(";"))) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    if (!name) continue;
    if (!(name in map)) order.push(name);
    map[name] = part.slice(eq + 1).trim();
  }
  return order.map((n) => n + "=" + map[n]).join("; ");
}

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

// ---------------------------------------------------------------------------
// 网盘类型识别
// ---------------------------------------------------------------------------

const DRIVE_NAMES = {
  quark: "夸克",
  uc: "UC",
  baidu: "百度",
  "115": "115",
  tianyi: "天翼",
  xunlei: "迅雷",
  "123pan": "123",
  ali: "阿里",
};
const SUPPORTED = ["quark", "uc", "baidu"];

function detectDriveType(shareURL) {
  const url = String(shareURL || "");
  let type = "";
  if (/pan\.quark\.cn\//i.test(url)) type = "quark";
  else if (/(drive|fast)\.uc\.cn\//i.test(url) || /uc\.cn\/s\//i.test(url)) type = "uc";
  else if (/pan\.baidu\.com\//i.test(url) || /yun\.baidu\.com\//i.test(url)) type = "baidu";
  else if (/(115\.com|115cdn\.com|anxia\.com)\//i.test(url)) type = "115";
  else if (/cloud\.189\.cn\//i.test(url)) type = "tianyi";
  else if (/pan\.xunlei\.com\//i.test(url)) type = "xunlei";
  else if (/(123pan\.com|123684\.com|123865\.com|123912\.com|123592\.com)\//i.test(url)) type = "123pan";
  else if (/(alipan\.com|aliyundrive\.com)\//i.test(url)) type = "ali";
  return {
    type: type,
    displayName: DRIVE_NAMES[type] || "未知网盘",
    supported: SUPPORTED.indexOf(type) !== -1,
  };
}

function unsupportedError(shareURL) {
  const info = detectDriveType(shareURL);
  if (!info.type) return new Error("无法识别的网盘链接: " + shareURL);
  return new Error(info.displayName + "网盘暂未支持（目前支持夸克/UC/百度），链接: " + shareURL);
}

// ---------------------------------------------------------------------------
// 凭据存储
// ---------------------------------------------------------------------------

const ENV_KEYS = { quark: "QUARK_COOKIE", uc: "UC_COOKIE", baidu: "BAIDU_COOKIE" };
let runtimeCredentials = null; // {quark:"cookie",...} 懒加载
let credentialsFilePath = "";

function credentialsCandidates() {
  const list = [];
  if (process.env.PAN_CREDENTIALS_FILE) list.push(process.env.PAN_CREDENTIALS_FILE);
  // 打包版 __dirname 是 index.js 所在目录；源码版是 src/pan/，
  // 往上两级到仓库根与 index.js 同目录，两边都试
  list.push(path.join(__dirname, "pan-credentials.json"));
  list.push(path.join(__dirname, "..", "..", "pan-credentials.json"));
  try { list.push(path.join(os.homedir(), ".catvod-pan-credentials.json")); } catch (e) {}
  return list;
}

function loadRuntimeCredentials() {
  if (runtimeCredentials) return runtimeCredentials;
  runtimeCredentials = {};
  for (const file of credentialsCandidates()) {
    try {
      if (fs.existsSync(file)) {
        const data = JSON.parse(fs.readFileSync(file, "utf8"));
        if (data && typeof data === "object") {
          runtimeCredentials = data;
          credentialsFilePath = file;
          break;
        }
      }
    } catch (e) { /* 文件损坏就当没有，不崩 */ }
  }
  return runtimeCredentials;
}

function saveRuntimeCredentials() {
  const data = JSON.stringify(runtimeCredentials || {}, null, 2);
  const candidates = credentialsFilePath
    ? [credentialsFilePath].concat(credentialsCandidates())
    : credentialsCandidates();
  for (const file of candidates) {
    try {
      fs.writeFileSync(file, data, { mode: 0o600 });
      credentialsFilePath = file;
      return file;
    } catch (e) { /* 换下一个位置 */ }
  }
  return "";
}

let cachedConfig = null;
function configCredentials() {
  if (cachedConfig) return cachedConfig;
  cachedConfig = {};
  // 打包版 index.js 与 index.config.js 同目录；源码版 src/pan/
  // 上两级是仓库根、上一级 src/ 里有 index.config.js 源文件
  const candidates = [
    path.join(__dirname, "index.config.js"),
    path.join(__dirname, "..", "index.config.js"),
    path.join(__dirname, "..", "..", "index.config.js"),
  ];
  for (const file of candidates) {
    try {
      if (!fs.existsSync(file)) continue;
      delete require.cache[require.resolve(file)];
      const cfg = require(file);
      const def = (cfg && (cfg.default || cfg)) || {};
      cachedConfig = def;
      break;
    } catch (e) { /* 配置读不了就当空 */ }
  }
  return cachedConfig;
}

// 返回 {cookie, source}，source: env|file|config|none
function getCredential(type) {
  const envVal = String(process.env[ENV_KEYS[type]] || "").trim();
  if (envVal) return { cookie: envVal, source: "env" };
  const runtime = loadRuntimeCredentials();
  if (runtime[type]) return { cookie: String(runtime[type]).trim(), source: "file" };
  const cfg = configCredentials();
  const fromCfg = cfg[type] && cfg[type].cookie ? String(cfg[type].cookie).trim() : "";
  if (fromCfg) return { cookie: fromCfg, source: "config" };
  return { cookie: "", source: "none" };
}

function hasCredential(type) {
  return !!getCredential(type).cookie;
}

function setCredential(type, cookie) {
  loadRuntimeCredentials();
  if (cookie) runtimeCredentials[type] = String(cookie).trim();
  else delete runtimeCredentials[type];
  checkCache = {}; // 凭据变了，有效性缓存失效
  return saveRuntimeCredentials();
}

// ---------------------------------------------------------------------------
// 夸克 / UC（同一套 clouddrive 接口，host 与 pr 参数不同）
// ---------------------------------------------------------------------------

const QUARK_LIKE = {
  quark: {
    apiHost: "https://drive-pc.quark.cn",
    pr: "ucpro",
    referer: "https://pan.quark.cn/",
    accountHost: "https://pan.quark.cn",
  },
  uc: {
    apiHost: "https://drive.uc.cn",
    pr: "UCBrowser",
    referer: "https://drive.uc.cn/",
    accountHost: "https://drive.uc.cn",
  },
};

function parseQuarkShare(shareURL) {
  const m = String(shareURL).match(/\/s\/([A-Za-z0-9_-]+)/);
  const pwdId = m ? m[1] : "";
  let passcode = "";
  try {
    const u = new URL(shareURL);
    passcode = u.searchParams.get("pwd") || u.searchParams.get("passcode") || "";
    if (!passcode && u.hash) {
      const hm = u.hash.match(/pwd=([A-Za-z0-9]+)/);
      if (hm) passcode = hm[1];
    }
  } catch (e) {}
  return { pwdId: pwdId, passcode: passcode };
}

// 分享上下文缓存：pwdId -> {stoken, fileTokens:{fid:share_fid_token}}
const quarkShareCache = {};

async function quarkStoken(type, shareURL) {
  const conf = QUARK_LIKE[type];
  const parsed = parseQuarkShare(shareURL);
  if (!parsed.pwdId) throw new Error(DRIVE_NAMES[type] + "分享链接解析失败: " + shareURL);
  const cacheKey = type + ":" + parsed.pwdId;
  if (quarkShareCache[cacheKey] && quarkShareCache[cacheKey].stoken) {
    return Object.assign({ cacheKey: cacheKey }, parsed, quarkShareCache[cacheKey]);
  }
  const cookie = getCredential(type).cookie;
  const resp = await requestJson({
    method: "POST",
    url: conf.apiHost + "/1/clouddrive/share/sharepage/token?pr=" + conf.pr + "&fr=pc",
    headers: { Referer: conf.referer, Cookie: cookie },
    body: { pwd_id: parsed.pwdId, passcode: parsed.passcode || "" },
  });
  const data = resp.json && resp.json.data;
  if (!data || !data.stoken) {
    const msg = (resp.json && (resp.json.message || resp.json.msg)) || ("HTTP " + resp.status);
    throw new Error(DRIVE_NAMES[type] + "分享打开失败（" + msg + "）" +
      (cookie ? "" : "，未登录时部分分享打不开，请到 /website 扫码登录" + DRIVE_NAMES[type]));
  }
  quarkShareCache[cacheKey] = { stoken: data.stoken, fileTokens: {} };
  return Object.assign({ cacheKey: cacheKey }, parsed, quarkShareCache[cacheKey]);
}

function quarkFileItem(item) {
  const isDir = !!item.dir;
  return {
    fid: String(item.fid || ""),
    file_name: item.file_name || "",
    name: item.file_name || "",
    dir: isDir,
    file: !isDir,
    size: Number(item.size || 0),
    format_type: item.format_type || item.obj_category || "",
    share_fid_token: item.share_fid_token || "",
  };
}

async function quarkList(type, shareURL, fid) {
  const conf = QUARK_LIKE[type];
  const ctx = await quarkStoken(type, shareURL);
  const cookie = getCredential(type).cookie;
  const files = [];
  let page = 1;
  let total = Infinity;
  while (files.length < total && page <= 20) {
    const qs =
      "pr=" + conf.pr + "&fr=pc&pwd_id=" + encodeURIComponent(ctx.pwdId) +
      "&stoken=" + encodeURIComponent(ctx.stoken) +
      "&pdir_fid=" + encodeURIComponent(fid || "0") +
      "&force=0&_page=" + page + "&_size=100&_fetch_banner=0&_fetch_share=0&_fetch_total=1" +
      "&_sort=file_type:asc,file_name:asc";
    const resp = await requestJson({
      url: conf.apiHost + "/1/clouddrive/share/sharepage/detail?" + qs,
      headers: { Referer: conf.referer, Cookie: cookie },
    });
    const data = resp.json && resp.json.data;
    if (!data || !Array.isArray(data.list)) {
      const msg = (resp.json && (resp.json.message || resp.json.msg)) || ("HTTP " + resp.status);
      throw new Error(DRIVE_NAMES[type] + "文件列表获取失败（" + msg + "）");
    }
    for (const item of data.list) {
      const f = quarkFileItem(item);
      files.push(f);
      if (f.share_fid_token) {
        quarkShareCache[ctx.cacheKey].fileTokens[f.fid] = f.share_fid_token;
      }
    }
    total = Number((data.metadata && data.metadata._total) || files.length);
    if (data.list.length === 0) break;
    page++;
  }
  return { files: files };
}

async function quarkDownloadByFid(type, fid) {
  const conf = QUARK_LIKE[type];
  const cookie = getCredential(type).cookie;
  const resp = await requestJson({
    method: "POST",
    url: conf.apiHost + "/1/clouddrive/file/download?pr=" + conf.pr + "&fr=pc",
    headers: { Referer: conf.referer, Cookie: cookie },
    body: { fids: [fid] },
  });
  const item = resp.json && Array.isArray(resp.json.data) ? resp.json.data[0] : null;
  if (item && item.download_url) return item.download_url;
  const msg = (resp.json && (resp.json.message || resp.json.msg)) || ("HTTP " + resp.status);
  throw new Error("download 接口失败（" + msg + "）");
}

// 分享文件直链：先试直接 download；不行就转存到自己网盘根目录再 download
async function quarkPlay(type, shareURL, fid) {
  const name = DRIVE_NAMES[type];
  if (!hasCredential(type)) {
    throw new Error(name + "未登录，无法取播放直链，请打开 /website 扫码登录" + name + "后重试");
  }
  try {
    const url = await quarkDownloadByFid(type, fid);
    return { url: url, header: { Referer: QUARK_LIKE[type].referer, "User-Agent": UA } };
  } catch (e) { /* 走转存流程 */ }

  const conf = QUARK_LIKE[type];
  const ctx = await quarkStoken(type, shareURL);
  let token = quarkShareCache[ctx.cacheKey].fileTokens[fid] || "";
  if (!token) {
    // 播放时缓存里没有（服务重启过）：递归列一遍分享找 share_fid_token
    await collectQuarkTokens(type, shareURL, "0", 0);
    token = quarkShareCache[ctx.cacheKey].fileTokens[fid] || "";
  }
  if (!token) throw new Error(name + "分享文件信息已失效，请重新打开详情页再播放");
  const cookie = getCredential(type).cookie;
  const saveResp = await requestJson({
    method: "POST",
    url: conf.apiHost + "/1/clouddrive/share/sharepage/save?pr=" + conf.pr + "&fr=pc",
    headers: { Referer: conf.referer, Cookie: cookie },
    body: {
      fid_list: [fid],
      fid_token_list: [token],
      to_pdir_fid: "0",
      pwd_id: ctx.pwdId,
      stoken: ctx.stoken,
      pdir_fid: "0",
      scene: "link",
    },
  });
  const taskId = saveResp.json && saveResp.json.data && saveResp.json.data.task_id;
  if (!taskId) {
    const msg = (saveResp.json && (saveResp.json.message || saveResp.json.msg)) || ("HTTP " + saveResp.status);
    throw new Error(name + "转存失败（" + msg + "），可能需要会员或分享已失效");
  }
  let savedFid = "";
  for (let i = 0; i < 10 && !savedFid; i++) {
    const taskResp = await requestJson({
      url: conf.apiHost + "/1/clouddrive/task?pr=" + conf.pr + "&fr=pc&task_id=" +
        encodeURIComponent(taskId) + "&retry_index=" + i,
      headers: { Referer: conf.referer, Cookie: cookie },
    });
    const data = taskResp.json && taskResp.json.data;
    const saveAs = data && data.save_as;
    if (saveAs && Array.isArray(saveAs.save_as_top_fids) && saveAs.save_as_top_fids[0]) {
      savedFid = String(saveAs.save_as_top_fids[0]);
      break;
    }
    if (data && data.status === 2) break; // 任务失败
    await new Promise((r) => setTimeout(r, 800));
  }
  if (!savedFid) throw new Error(name + "转存任务未完成，请稍后重试");
  const url = await quarkDownloadByFid(type, savedFid);
  return { url: url, header: { Referer: conf.referer, "User-Agent": UA } };
}

async function collectQuarkTokens(type, shareURL, fid, depth) {
  if (depth > 6) return;
  const list = await quarkList(type, shareURL, fid);
  for (const f of list.files) {
    if (f.dir) await collectQuarkTokens(type, shareURL, f.fid, depth + 1);
  }
}

async function quarkCheck(type, cookie) {
  const conf = QUARK_LIKE[type];
  const resp = await requestJson({
    url: conf.apiHost + "/1/clouddrive/member?pr=" + conf.pr + "&fr=pc&fetch_subscribe=true",
    headers: { Referer: conf.referer, Cookie: cookie },
    timeout: 12000,
  });
  const json = resp.json || {};
  if (json.code === 0 && json.data) {
    return {
      valid: true,
      message: "有效" + (json.data.member_type ? "（" + json.data.member_type + "）" : ""),
    };
  }
  return {
    valid: false,
    message: "无效或已过期" + (json.message ? "（" + json.message + "）" : "（HTTP " + resp.status + "）"),
  };
}

// ---------------------------------------------------------------------------
// 百度网盘（wxlist 列分享 + sharedownload 取直链，失败转存兜底）
// 直链多路径：分享页 locals sign → gettemplatevariable 算 sign →
// sharedownload；缺 sign 或 sharedownload 失败时转存到自己网盘
// /catvod转存 再 filemetas 取 dlink（不删除/覆盖用户任何文件）。
// ---------------------------------------------------------------------------

function parseBaiduShare(shareURL) {
  const url = String(shareURL || "");
  let surl = "";
  let m = url.match(/pan\.baidu\.com\/s\/1([A-Za-z0-9_-]+)/);
  if (m) surl = m[1];
  if (!surl) {
    m = url.match(/[?&]surl=([A-Za-z0-9_-]+)/);
    if (m) surl = m[1];
  }
  let pwd = "";
  try {
    const u = new URL(url);
    pwd = u.searchParams.get("pwd") || "";
  } catch (e) {}
  return { surl: surl, pwd: pwd };
}

// 分享上下文：surl -> {uk, shareid, sign, timestamp, bdstoken,
// bdclnd, randsk, fileInfo:{fid:{name,size}}}
const baiduShareCache = {};

function cookieNames(cookie) {
  return String(cookie || "").split(";")
    .map((part) => part.split("=")[0].trim()).filter(Boolean).join(",");
}

function extractBaiduBdstoken(body) {
  const html = String(body || "");
  const m = html.match(/["']?bdstoken["']?\s*[:=]\s*["']([A-Za-z0-9_-]{8,})["']/i) ||
    html.match(/[?&]bdstoken=([A-Za-z0-9_-]{8,})/i);
  return m ? m[1] : "";
}

// 扫码登录拿到的 cookie 来自 passport 域，可能缺 pan 域的
// PANPSC/BAIDUID/STOKEN 等：loginStatus 认，但 gettemplatevariable /
// sharedownload 不认（errno=-6）。访问 pan 首页与 disk/main 补齐，
// 手动跟随重定向逐跳合并 Set-Cookie（httpRequest 自动跟随会丢中间跳的）。
// 顺带从页面 HTML 提取 bdstoken。失败不抛，返回已合并的部分。
async function baiduFlushCookie(cookie) {
  let merged = String(cookie || "");
  let bdstoken = "";
  for (const start of ["https://pan.baidu.com/", "https://pan.baidu.com/disk/main"]) {
    let url = start;
    for (let hop = 0; hop <= 5; hop++) {
      let resp;
      try {
        resp = await httpRequest({
          url: url,
          headers: { Referer: "https://pan.baidu.com/", Cookie: merged },
          followRedirects: false,
          timeout: 15000,
        });
      } catch (e) {
        console.warn("[pan] 百度 cookie flush 失败 " + url + " : " + e.message);
        break;
      }
      const extra = cookieFromSetCookie(resp.headers["set-cookie"]);
      if (extra) merged = mergeCookie(merged, extra);
      if (!bdstoken) bdstoken = extractBaiduBdstoken(resp.body);
      console.log("[pan] 百度 cookie flush " + new URL(url).pathname +
        " status=" + resp.status + (extra ? " 合并cookie名=" + cookieNames(extra) : ""));
      const location = resp.headers.location;
      if ([301, 302, 303, 307, 308].indexOf(resp.status) !== -1 && location) {
        try { url = new URL(location, url).href; continue; } catch (e) { break; }
      }
      break;
    }
  }
  return { cookie: merged, bdstoken: bdstoken };
}

// play 期间的登录态：loginCookie 与分享专属 BDCLND 分开，flush 只刷新
// 前者，回写凭据时不把 BDCLND 存进去。
function baiduSession(ctx) {
  const cred = getCredential("baidu");
  return {
    loginCookie: cred.cookie,
    source: cred.source,
    bdclnd: (ctx && ctx.bdclnd) || "",
  };
}

function baiduSessionCookie(session) {
  return mergeCookie(session.loginCookie, session.bdclnd || "");
}

async function baiduRefreshSession(session, ctx) {
  const flushed = await baiduFlushCookie(session.loginCookie);
  const changed = !!flushed.cookie && flushed.cookie !== session.loginCookie;
  if (flushed.cookie) session.loginCookie = flushed.cookie;
  if (flushed.bdstoken && ctx && !ctx.bdstoken) ctx.bdstoken = flushed.bdstoken;
  // 只回写扫码保存的凭据（source=file）；env/config 手动 cookie 不动
  // 文件，本次 play 内合并使用即可。merge 只补/更新服务端下发的项，
  // 不覆盖手动 cookie 的其它关键项。
  if (changed && session.source === "file") {
    setCredential("baidu", session.loginCookie);
    console.log("[pan] 百度 cookie 刷新已回写凭据（名=" + cookieNames(session.loginCookie) + "）");
  }
  return session;
}

// 记住分享里见过的文件名/大小：play 时转存兜底靠它匹配已有文件，
// 子目录文件不在根目录列表里，靠详情列目录时缓存的这份。
function baiduRememberFiles(ctx, list) {
  if (!ctx || !Array.isArray(list)) return;
  ctx.fileInfo = ctx.fileInfo || {};
  for (const item of list) {
    if (item && item.fs_id && String(item.isdir) !== "1") {
      ctx.fileInfo[String(item.fs_id)] = {
        name: item.server_filename || "",
        size: Number(item.size || 0),
      };
    }
  }
}

// fs_id 超过 JS 安全整数时保留字符串，避免 Number 丢精度指错文件
function baiduFidValue(fid) {
  const s = String(fid);
  const n = Number(s);
  return /^\d+$/.test(s) && Number.isSafeInteger(n) ? n : s;
}

function baiduDlinkHost(dlink) {
  try { return new URL(dlink).host; } catch (e) { return "(无法解析)"; }
}

// 带提取码的分享必须先 /share/verify 换 BDCLND/randsk，否则 wxlist 返回
// errno=9019 need verify（已登录也一样）。verify 成功后 BDCLND 要带进
// 后续 wxlist / share/list / sharedownload 的 Cookie。
async function baiduVerify(parsed, loginCookie) {
  const resp = await requestJson({
    method: "POST",
    url: "https://pan.baidu.com/share/verify?surl=" + encodeURIComponent(parsed.surl) +
      "&channel=chunlei&web=1&app_id=250528&clienttype=0&bdstoken=&logid=",
    headers: {
      Referer: "https://pan.baidu.com/s/1" + parsed.surl,
      Cookie: loginCookie || "",
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: formBody({ pwd: parsed.pwd || "", vcode: "", vcode_str: "" }),
  });
  const json = resp.json || {};
  console.log("[pan] 百度 share/verify errno=" + json.errno);
  if (json.errno !== 0) {
    const hints = {
      "-12": "提取码错误",
      "-9": "提取码错误或分享需要提取码",
      "-62": "需要输入验证码，百度风控拦截，请稍后再试或在浏览器打开分享页验证一次",
      "-6": "需要登录百度账号，请到网盘配置扫码登录百度",
    };
    throw new Error("百度分享提取码验证失败（errno=" + json.errno + " " +
      (hints[String(json.errno)] || json.err_msg || json.errmsg || "") + "）");
  }
  const ctx = baiduShareCache[parsed.surl] || {};
  const setCookie = resp.headers["set-cookie"];
  if (setCookie) ctx.bdclnd = cookieFromSetCookie(setCookie);
  if (json.randsk) ctx.randsk = json.randsk;
  baiduShareCache[parsed.surl] = ctx;
  return ctx;
}

async function baiduWxlistOnce(parsed, dir, cookie, randsk) {
  const isRoot = !dir || dir === "0" || dir === "/";
  let url =
    "https://pan.baidu.com/share/wxlist?channel=weixin&version=2.2.2&clienttype=25&web=1" +
    "&app_id=250528&shorturl=" + encodeURIComponent(parsed.surl) +
    "&pwd=" + encodeURIComponent(parsed.pwd || "") +
    (isRoot ? "&root=1" : "&root=0&dir=" + encodeURIComponent(dir));
  // randsk 本身已是 URL 编码形态，原样拼接，避免二次编码
  if (randsk) url += "&sekey=" + randsk;
  const resp = await requestJson({
    url: url,
    headers: { Referer: "https://pan.baidu.com/", Cookie: cookie },
  });
  console.log("[pan] 百度 share/wxlist errno=" + (resp.json && resp.json.errno));
  return resp;
}

// 分享页解析：多模式提取 shareid/uk/file_list。已登录页与游客页结构可能不同，
// locals-data 缺失时退到 window.locals / yunData / 全文正则。
function parseBaiduSharePage(body) {
  const html = String(body || "");
  let locals = null;
  const scriptRe = /<script[^>]*(?:id=["']locals-data["']|locals-data)[^>]*>([\s\S]*?)<\/script>/i;
  const sm = html.match(scriptRe);
  if (sm) {
    try { locals = JSON.parse(sm[1].trim()); } catch (e) { locals = null; }
  }
  if (!locals) {
    const lm = html.match(/(?:window\.locals|var\s+locals|yunData\.setData|window\.yunData)\s*=?\s*\(?\s*(\{[\s\S]*?\})\s*\)?\s*;/);
    if (lm) {
      try { locals = JSON.parse(lm[1]); } catch (e) { locals = null; }
    }
  }
  let shareid = "";
  let uk = "";
  let fileList = null;
  let sign = "";
  let timestamp = "";
  let bdstoken = "";
  if (locals) {
    shareid = String(locals.shareid || locals.shareId || locals.share_id || "");
    uk = String(locals.share_uk || locals.shareUk || locals.uk || "");
    // 分享页 locals 自带算好的 sign/timestamp，sharedownload 可直接用，
    // 不必再依赖 gettemplatevariable（登录态不完整时它会 errno=-6）
    sign = String(locals.sign || "");
    timestamp = String(locals.timestamp || "");
    bdstoken = String(locals.bdstoken || "");
    if (Array.isArray(locals.file_list)) fileList = locals.file_list;
    else if (Array.isArray(locals.fileList)) fileList = locals.fileList;
  }
  if (!sign) {
    const m = html.match(/["']sign["']\s*[:=]\s*["']([^"']+)["']/);
    if (m) sign = m[1];
  }
  if (!timestamp) {
    const m = html.match(/["']timestamp["']\s*[:=]\s*["']?(\d{9,})/);
    if (m) timestamp = m[1];
  }
  if (!bdstoken) bdstoken = extractBaiduBdstoken(html);
  if (!shareid) {
    const m = html.match(/["']?share_?id["']?\s*[:=]\s*["']?(\d{5,})/i) ||
      html.match(/shareid=(\d{5,})/i);
    if (m) shareid = m[1];
  }
  if (!uk) {
    const m = html.match(/["']?share_?uk["']?\s*[:=]\s*["']?(\d{5,})/i) ||
      html.match(/[?&]uk=(\d{5,})/i);
    if (m) uk = m[1];
  }
  if (!fileList) {
    const fm = html.match(/["']file_list["']\s*:\s*(\[[\s\S]*?\])\s*[,}]/);
    if (fm) {
      try { fileList = JSON.parse(fm[1]); } catch (e) { fileList = null; }
    }
  }
  return {
    shareid: shareid, uk: uk, fileList: fileList, hasLocals: !!locals,
    sign: sign, timestamp: timestamp, bdstoken: bdstoken,
  };
}

async function baiduFetchSharePage(parsed, cookie) {
  const page = await httpRequest({
    url: "https://pan.baidu.com/s/1" + parsed.surl,
    headers: { Referer: "https://pan.baidu.com/", Cookie: cookie },
  });
  const body = String(page.body || "");
  const info = parseBaiduSharePage(body);
  if (!info.shareid || !info.uk) {
    const title = (body.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "";
    console.warn("[pan] 百度分享页解析失败 页面长度=" + body.length +
      " 含locals=" + (body.indexOf("locals") !== -1) +
      " 标题=" + title.replace(/\s+/g, " ").slice(0, 60));
  }
  return info;
}

// wxlist 在部分环境 verify 后仍 9019，兜底走网页端流程。
// 分享页优先游客模式抓取（只带 BDCLND，不带登录 cookie）：已登录页结构
// 与游客页不同会解析失败，游客路径已实测可通。游客失败再带登录 cookie 试。
async function baiduShareListFallback(parsed, dir, loginCookie) {
  const ctx0 = baiduShareCache[parsed.surl] || {};
  const guestCookie = ctx0.bdclnd || "";
  let info = await baiduFetchSharePage(parsed, guestCookie);
  let pageCookie = guestCookie;
  if ((!info.shareid || !info.uk) && loginCookie) {
    const merged = mergeCookie(loginCookie, guestCookie);
    const retry = await baiduFetchSharePage(parsed, merged);
    if (retry.shareid && retry.uk) { info = retry; pageCookie = merged; }
  }
  if (!info.shareid || !info.uk) {
    throw new Error("百度分享页解析失败（未拿到 shareid/uk）");
  }
  const ctx = baiduShareCache[parsed.surl] || {};
  ctx.uk = String(info.uk);
  ctx.shareid = String(info.shareid);
  if (info.sign) ctx.sign = info.sign;
  if (info.timestamp) ctx.timestamp = String(info.timestamp);
  if (info.bdstoken) ctx.bdstoken = info.bdstoken;
  baiduShareCache[parsed.surl] = ctx;
  console.log("[pan] 百度分享页 sign=" + (info.sign ? "有" : "无") +
    " timestamp=" + (info.timestamp ? "有" : "无") +
    " bdstoken=" + (info.bdstoken ? "有" : "无"));
  const isRoot = !dir || dir === "0" || dir === "/";
  if (isRoot && Array.isArray(info.fileList) && info.fileList.length) {
    baiduRememberFiles(ctx, info.fileList);
    console.log("[pan] 百度 share/list 兜底（分享页 file_list）条数=" + info.fileList.length);
    return { parsed: parsed, data: { list: info.fileList, uk: ctx.uk, shareid: ctx.shareid }, ctx: ctx };
  }
  const url = "https://pan.baidu.com/share/list?uk=" + encodeURIComponent(ctx.uk) +
    "&shareid=" + encodeURIComponent(ctx.shareid) +
    "&web=1&page=1&num=100&channel=chunlei&app_id=250528&clienttype=0" +
    (isRoot ? "&root=1" : "&dir=" + encodeURIComponent(dir) + "&order=time&desc=1&showempty=0");
  const resp = await requestJson({
    url: url,
    headers: { Referer: "https://pan.baidu.com/s/1" + parsed.surl, Cookie: pageCookie },
  });
  const json = resp.json || {};
  console.log("[pan] 百度 share/list errno=" + json.errno);
  if (json.errno !== 0 || !Array.isArray(json.list)) {
    throw new Error("百度分享列表获取失败（share/list errno=" + json.errno + "）");
  }
  baiduRememberFiles(ctx, json.list);
  return { parsed: parsed, data: { list: json.list, uk: ctx.uk, shareid: ctx.shareid }, ctx: ctx };
}

async function baiduWxlist(shareURL, dir) {
  const parsed = parseBaiduShare(shareURL);
  if (!parsed.surl) throw new Error("百度分享链接解析失败: " + shareURL);
  const loginCookie = getCredential("baidu").cookie;
  let ctx = baiduShareCache[parsed.surl] || {};
  let verifyError = null;
  if (parsed.pwd && !ctx.bdclnd) {
    try { ctx = await baiduVerify(parsed, loginCookie); }
    catch (e) { verifyError = e; }
  }
  let cookie = mergeCookie(loginCookie, ctx.bdclnd || "");
  // 已确认 wxlist 在当前环境 verify 后仍 9019 时直接走 share/list 兜底，免得每次递归列目录都重试
  if (ctx.wxlistBlocked) {
    return baiduShareListFallback(parsed, dir, loginCookie);
  }
  const resp = await baiduWxlistOnce(parsed, dir, cookie, ctx.randsk);
  const json = resp.json || {};
  // verify 已做过一次仍 9019 就直接走 share/list 兜底，不再重复 verify+wxlist 拖慢详情
  if (json.errno === 0 && json.data) {
    const data = json.data;
    ctx = baiduShareCache[parsed.surl] || ctx;
    ctx.uk = data.uk || ctx.uk || "";
    ctx.shareid = data.shareid || ctx.shareid || "";
    ctx.sign = data.sign || ctx.sign || "";
    ctx.timestamp = data.timestamp || ctx.timestamp || "";
    ctx.bdstoken = data.bdstoken || ctx.bdstoken || "";
    baiduRememberFiles(ctx, data.list);
    const setCookie = resp.headers["set-cookie"];
    if (setCookie) ctx.bdclnd = mergeCookie(ctx.bdclnd || "", cookieFromSetCookie(setCookie));
    baiduShareCache[parsed.surl] = ctx;
    return { parsed: parsed, data: data, ctx: ctx };
  }
  // 提取码验证明确失败（提取码错误/验证码）时如实报错，不用旧 BDCLND 兜底掩盖
  if (verifyError) throw verifyError;
  if (json.errno === 9019) {
    ctx.wxlistBlocked = true;
    baiduShareCache[parsed.surl] = ctx;
  }
  // wxlist 仍失败（常见 9019）：走网页端 share/list 兜底列文件
  try {
    return await baiduShareListFallback(parsed, dir, loginCookie);
  } catch (fallbackError) {
    console.warn("[pan] 百度 share/list 兜底失败: " + fallbackError.message);
  }
  const hints = {
    "9019": parsed.pwd ? "提取码验证后仍被要求验证（百度风控），请稍后再试" : "分享需要提取码，但链接未带 pwd",
    "-9": "提取码错误或分享需要提取码",
    "-12": "分享已失效或被取消",
    "105": "分享已失效",
    "-6": "需要登录百度账号，请到网盘配置扫码登录百度",
  };
  throw new Error("百度分享打开失败（errno=" + json.errno + " " +
    (hints[String(json.errno)] || json.errmsg || "") + "）");
}

// sharedownload 需要 sign/timestamp：wxlist 没给时（走了 share/list 兜底）
// 用登录态调 gettemplatevariable 拿 sign1/sign2/timestamp 后本地算 sign。
function baiduComputeSign(sign1, sign2) {
  const r = [];
  const a = [];
  for (let i = 0; i < 256; i++) {
    r[i] = sign1.charCodeAt(i % sign1.length);
    a[i] = i;
  }
  for (let q = 0, x = 0; q < 256; q++) {
    x = (x + a[q] + r[q]) % 256;
    const t = a[q]; a[q] = a[x]; a[x] = t;
  }
  let o = "";
  for (let i = 0, j = 0, k = 0; i < sign2.length; i++) {
    k = (k + 1) % 256;
    j = (j + a[k]) % 256;
    const t = a[k]; a[k] = a[j]; a[j] = t;
    o += String.fromCharCode(sign2.charCodeAt(i) ^ a[(a[k] + a[j]) % 256]);
  }
  return Buffer.from(o, "binary").toString("base64");
}

async function baiduGetTemplateVariable(ctx, session, parsed, fields) {
  const resp = await requestJson({
    url: "https://pan.baidu.com/api/gettemplatevariable?fields=" +
      encodeURIComponent(JSON.stringify(fields)) +
      "&channel=chunlei&web=1&app_id=250528&clienttype=0",
    // Referer 用分享页：pan 首页 Referer 在部分登录态下会被判未登录
    headers: {
      Referer: "https://pan.baidu.com/s/1" + parsed.surl,
      Cookie: baiduSessionCookie(session),
    },
  });
  const json = resp.json || {};
  const result = json.result || {};
  console.log("[pan] 百度 gettemplatevariable fields=" + fields.join(",") +
    " errno=" + json.errno);
  if (result.bdstoken) ctx.bdstoken = String(result.bdstoken);
  if (json.errno === 0 && result.sign1 && result.sign2 && result.timestamp) {
    ctx.sign = baiduComputeSign(String(result.sign1), String(result.sign2));
    ctx.timestamp = String(result.timestamp);
  }
  return json;
}

// sign 多路径：分享页/wxlist 已有直接用；否则 gettemplatevariable，
// errno=-6（登录态不完整）先 flush cookie 再重试一次；仍无 sign 时
// 试只取 bdstoken 的变体，给转存兜底留 bdstoken。
async function baiduEnsureSign(ctx, session, parsed) {
  if (ctx.sign && ctx.timestamp) {
    console.log("[pan] 百度 sign 已有（分享页/wxlist）");
    return true;
  }
  let json = await baiduGetTemplateVariable(
    ctx, session, parsed, ["sign1", "sign2", "timestamp", "bdstoken"]);
  if (!(ctx.sign && ctx.timestamp) && json.errno === -6) {
    console.log("[pan] 百度 gettemplatevariable errno=-6，刷新 cookie 后重试");
    await baiduRefreshSession(session, ctx);
    json = await baiduGetTemplateVariable(
      ctx, session, parsed, ["sign1", "sign2", "timestamp", "bdstoken"]);
  }
  if (!(ctx.sign && ctx.timestamp) && !ctx.bdstoken) {
    await baiduGetTemplateVariable(ctx, session, parsed, ["bdstoken"]);
  }
  return !!(ctx.sign && ctx.timestamp);
}

// 转存需要 bdstoken：gettemplatevariable 拿不到就 flush pan 首页 /
// disk/main 从 HTML 提取，再重试一次接口。
async function baiduEnsureBdstoken(ctx, session, parsed) {
  if (ctx.bdstoken) return ctx.bdstoken;
  await baiduGetTemplateVariable(ctx, session, parsed, ["bdstoken"]);
  if (!ctx.bdstoken) await baiduRefreshSession(session, ctx);
  if (!ctx.bdstoken) {
    await baiduGetTemplateVariable(ctx, session, parsed, ["bdstoken"]);
  }
  console.log("[pan] 百度 bdstoken " + (ctx.bdstoken ? "已拿到" : "仍缺失"));
  return ctx.bdstoken || "";
}

function baiduFileItem(item) {
  const isDir = String(item.isdir) === "1";
  return {
    // 目录用 path 作为 fid（子目录列表按 path 查），文件用 fs_id
    fid: isDir ? String(item.path || "") : String(item.fs_id || ""),
    file_name: item.server_filename || "",
    name: item.server_filename || "",
    dir: isDir,
    file: !isDir,
    size: Number(item.size || 0),
    format_type: "",
    path: item.path || "",
  };
}

async function baiduList(shareURL, fid) {
  const result = await baiduWxlist(shareURL, fid);
  const list = Array.isArray(result.data.list) ? result.data.list : [];
  return { files: list.map(baiduFileItem) };
}

async function baiduSharedownload(ctx, session, parsed, fid) {
  const url =
    "https://pan.baidu.com/api/sharedownload?sign=" + encodeURIComponent(ctx.sign) +
    "&timestamp=" + encodeURIComponent(ctx.timestamp) +
    "&channel=chunlei&web=1&app_id=250528&bdstoken=" + encodeURIComponent(ctx.bdstoken || "") +
    "&logid=&clienttype=0";
  const body = {
    encrypt: 0,
    product: "share",
    uk: ctx.uk,
    primaryid: ctx.shareid,
    fid_list: JSON.stringify([baiduFidValue(fid)]),
  };
  if (ctx.randsk) {
    // 带提取码分享取直链要带 verify 的 randsk（解码后）作 sekey
    try { body.extra = JSON.stringify({ sekey: decodeURIComponent(ctx.randsk) }); }
    catch (e) { body.extra = JSON.stringify({ sekey: ctx.randsk }); }
  }
  const resp = await requestJson({
    method: "POST",
    url: url,
    headers: {
      Referer: "https://pan.baidu.com/s/1" + parsed.surl,
      Cookie: baiduSessionCookie(session),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: formBody(body),
  });
  const json = resp.json || {};
  console.log("[pan] 百度 sharedownload errno=" + json.errno);
  const item = Array.isArray(json.list) ? json.list[0] : null;
  if (json.errno === 0 && item && item.dlink) {
    console.log("[pan] 百度 sharedownload 直链 dlink 域名=" + baiduDlinkHost(item.dlink));
    return {
      url: item.dlink,
      header: {
        "User-Agent": "pan.baidu.com",
        Referer: "https://pan.baidu.com/",
        Cookie: baiduSessionCookie(session),
      },
    };
  }
  const hints = {
    "-20": "需要验证码，百度风控拦截",
    "-6": "百度登录态不完整或已过期，请到网盘配置重新扫码",
    "112": "分享已过期",
    "-9": "提取码错误",
    "9019": "提取码验证未生效（百度风控），请重新打开详情页再播放",
  };
  const err = new Error("sharedownload errno=" + json.errno + " " +
    (hints[String(json.errno)] || json.errmsg || ""));
  err.errno = json.errno;
  throw err;
}

// ---------------------------------------------------------------------------
// 百度转存兜底：sharedownload 失败/缺 sign 时，把分享文件转存到自己
// 网盘 /catvod转存，再 filemetas 取 dlink。只新增/复用，绝不删除或
// 覆盖用户文件（ondup=newcopy，同名同大小已有文件直接复用）。
// ---------------------------------------------------------------------------

const BAIDU_TRANSFER_DIR = "/catvod转存";

function baiduApiQuery(ctx) {
  return "&channel=chunlei&web=1&app_id=250528&clienttype=0&bdstoken=" +
    encodeURIComponent(ctx.bdstoken || "");
}

async function baiduOwnList(ctx, session, dir) {
  const resp = await requestJson({
    url: "https://pan.baidu.com/api/list?dir=" + encodeURIComponent(dir) +
      "&order=time&desc=1&num=100&page=1&showempty=0" + baiduApiQuery(ctx),
    headers: { Referer: "https://pan.baidu.com/disk/main", Cookie: session.loginCookie },
  });
  const json = resp.json || {};
  console.log("[pan] 百度 api/list dir=" + dir + " errno=" + json.errno +
    " 条数=" + (Array.isArray(json.list) ? json.list.length : 0));
  return json;
}

async function baiduEnsureTransferDir(ctx, session) {
  let json = await baiduOwnList(ctx, session, BAIDU_TRANSFER_DIR);
  if (json.errno === 0 && Array.isArray(json.list)) return json.list;
  const resp = await requestJson({
    method: "POST",
    url: "https://pan.baidu.com/api/create?a=commit" + baiduApiQuery(ctx),
    headers: {
      Referer: "https://pan.baidu.com/disk/main",
      Cookie: session.loginCookie,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: formBody({ path: BAIDU_TRANSFER_DIR, isdir: 1, block_list: "[]" }),
  });
  const created = resp.json || {};
  console.log("[pan] 百度 api/create dir=" + BAIDU_TRANSFER_DIR + " errno=" + created.errno);
  if (created.errno !== 0 && created.errno !== -8) {
    throw new Error("转存目录创建失败（api/create errno=" + created.errno + "）");
  }
  json = await baiduOwnList(ctx, session, BAIDU_TRANSFER_DIR);
  if (json.errno !== 0 || !Array.isArray(json.list)) {
    throw new Error("转存目录列表失败（api/list errno=" + json.errno + "）");
  }
  return json.list;
}

// 转存后在目录里定位目标文件：优先本次新增的，再同名同大小/同名/
// 同大小，最后取 mtime 最新（fs_id 最大）者并在日志注明匹配方式。
function baiduPickTransferredFile(list, beforeIds, known) {
  const files = (list || []).filter((f) => String(f.isdir) !== "1" && f.fs_id);
  const fresh = files.filter((f) => !beforeIds[String(f.fs_id)]);
  const pool = fresh.length ? fresh : files;
  if (!pool.length) return null;
  const cmpId = (a, b) => {
    a = String(a); b = String(b);
    return a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);
  };
  const byNewest = pool.slice().sort((a, b) =>
    (Number(b.server_mtime || b.local_mtime || 0) -
      Number(a.server_mtime || a.local_mtime || 0)) || cmpId(b.fs_id, a.fs_id));
  if (known && known.name) {
    const exact = byNewest.find((f) => f.server_filename === known.name &&
      (!known.size || Number(f.size) === Number(known.size)));
    if (exact) return { file: exact, how: known.size ? "同名同大小" : "同名" };
    const sameName = byNewest.find((f) =>
      String(f.server_filename || "").indexOf(known.name.replace(/\.[^.]*$/, "")) === 0);
    if (sameName) return { file: sameName, how: "同名（newcopy 改名）" };
  }
  if (known && known.size) {
    const sameSize = byNewest.find((f) => Number(f.size) === Number(known.size));
    if (sameSize) return { file: sameSize, how: "同大小最新" };
  }
  return {
    file: byNewest[0],
    how: fresh.length ? "转存后最新文件" : "目录中最新文件（未确认是本次转存）",
  };
}

async function baiduFilemetasPlay(ctx, session, fsId) {
  const resp = await requestJson({
    url: "https://pan.baidu.com/api/filemetas?fsids=" +
      encodeURIComponent(JSON.stringify([baiduFidValue(fsId)])) +
      "&dlink=1" + baiduApiQuery(ctx),
    headers: { Referer: "https://pan.baidu.com/disk/main", Cookie: session.loginCookie },
  });
  const json = resp.json || {};
  console.log("[pan] 百度 api/filemetas errno=" + json.errno);
  const info = Array.isArray(json.info) ? json.info[0] : null;
  if (json.errno !== 0 || !info || !info.dlink) {
    throw new Error("转存文件直链获取失败（api/filemetas errno=" + json.errno + "）");
  }
  console.log("[pan] 百度转存直链 dlink 域名=" + baiduDlinkHost(info.dlink));
  return {
    url: info.dlink,
    header: {
      "User-Agent": "pan.baidu.com",
      Referer: "https://pan.baidu.com/",
      Cookie: session.loginCookie,
    },
  };
}

async function baiduTransferPlay(ctx, session, parsed, fid, known) {
  await baiduEnsureBdstoken(ctx, session, parsed);
  if (!ctx.bdstoken) {
    throw new Error("缺 bdstoken（gettemplatevariable 与 pan 首页均未拿到）");
  }
  const before = await baiduEnsureTransferDir(ctx, session);
  const beforeIds = {};
  for (const f of before) beforeIds[String(f.fs_id)] = true;
  // 目录里已有同名同大小文件直接复用，不重复转存
  if (known && known.name && known.size) {
    const exist = before.find((f) => String(f.isdir) !== "1" &&
      f.server_filename === known.name && Number(f.size) === Number(known.size));
    if (exist) {
      console.log("[pan] 百度转存目录已有同名同大小文件，复用 fs_id=" + exist.fs_id);
      return baiduFilemetasPlay(ctx, session, exist.fs_id);
    }
  }
  const body = {
    fsidlist: JSON.stringify([baiduFidValue(fid)]),
    path: BAIDU_TRANSFER_DIR,
  };
  if (ctx.randsk) {
    try { body.extra = JSON.stringify({ sekey: decodeURIComponent(ctx.randsk) }); }
    catch (e) { body.extra = JSON.stringify({ sekey: ctx.randsk }); }
  }
  const resp = await requestJson({
    method: "POST",
    url: "https://pan.baidu.com/share/transfer?shareid=" + encodeURIComponent(ctx.shareid) +
      "&from=" + encodeURIComponent(ctx.uk) + "&ondup=newcopy&async=1" + baiduApiQuery(ctx),
    headers: {
      Referer: "https://pan.baidu.com/s/1" + parsed.surl,
      Cookie: baiduSessionCookie(session),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: formBody(body),
  });
  const json = resp.json || {};
  console.log("[pan] 百度 share/transfer errno=" + json.errno);
  if (json.errno !== 0) {
    const hints = {
      "-6": "百度登录态不完整或已过期，请到网盘配置重新扫码",
      "-9": "提取码错误",
      "12": "转存失败，分享可能已失效或文件被和谐",
      "9019": "提取码验证未生效（百度风控），请重新打开详情页再播放",
    };
    throw new Error("share/transfer errno=" + json.errno + " " +
      (hints[String(json.errno)] || json.err_msg || json.errmsg || ""));
  }
  let target = null;
  let how = "";
  const extraList = json.extra && Array.isArray(json.extra.list) ? json.extra.list : [];
  if (extraList.length && extraList[0].fs_id) {
    target = extraList[0];
    how = "transfer 返回";
  } else {
    const after = await baiduOwnList(ctx, session, BAIDU_TRANSFER_DIR);
    if (after.errno !== 0 || !Array.isArray(after.list)) {
      throw new Error("转存后列表失败（api/list errno=" + after.errno + "）");
    }
    const picked = baiduPickTransferredFile(after.list, beforeIds, known);
    if (!picked) throw new Error("转存后未在 " + BAIDU_TRANSFER_DIR + " 找到文件");
    target = picked.file;
    how = picked.how;
  }
  console.log("[pan] 百度转存文件匹配方式=" + how + " fs_id=" + target.fs_id +
    " name=" + (target.server_filename || ""));
  return baiduFilemetasPlay(ctx, session, target.fs_id);
}

async function baiduPlay(shareURL, fid) {
  if (!hasCredential("baidu")) {
    throw new Error("百度未登录，无法取播放直链，请打开 /website 扫码登录百度后重试");
  }
  // 先列一次根目录刷新 uk/shareid 上下文（带提取码时含 verify 拿 BDCLND）
  const result = await baiduWxlist(shareURL, "0");
  const ctx = result.ctx;
  const parsed = result.parsed;
  baiduRememberFiles(ctx, result.data.list);
  const known = (ctx.fileInfo && ctx.fileInfo[String(fid)]) || null;
  const session = baiduSession(ctx);
  // 已有凭据也 flush 一次补齐 pan 域 cookie（扫码 cookie 可能缺
  // PANPSC/STOKEN，gettemplatevariable 会 errno=-6）
  await baiduRefreshSession(session, ctx);
  if (!ctx.uk || !ctx.shareid) {
    throw new Error("百度分享上下文获取失败（缺 uk/shareid），请重新打开详情页再播放");
  }
  let directError = null;
  if (await baiduEnsureSign(ctx, session, parsed)) {
    try {
      return await baiduSharedownload(ctx, session, parsed, fid);
    } catch (e) {
      directError = e;
      console.warn("[pan] 百度 sharedownload 失败，转转存兜底: " + e.message);
    }
  } else {
    console.warn("[pan] 百度缺 sign（gettemplatevariable 未拿到），转转存兜底");
  }
  try {
    return await baiduTransferPlay(ctx, session, parsed, fid, known);
  } catch (transferError) {
    throw new Error("百度直链获取失败（" +
      (directError ? directError.message : "缺 sign，sharedownload 未尝试") +
      "；转存兜底: " + transferError.message + "）");
  }
}

async function baiduCheck(cookie) {
  const resp = await requestJson({
    url: "https://pan.baidu.com/api/loginStatus?clienttype=0&app_id=250528&web=1",
    headers: { Referer: "https://pan.baidu.com/", Cookie: cookie },
    timeout: 12000,
  });
  const json = resp.json || {};
  if (json.errno === 0 && json.login_info && json.login_info.uk) {
    return { valid: true, message: "有效" + (json.login_info.username ? "（" + json.login_info.username + "）" : "") };
  }
  return { valid: false, message: "无效或已过期（errno=" + json.errno + "）" };
}

// ---------------------------------------------------------------------------
// 统一网盘接口（对齐 OmniBox SDK 形状，虎斑站点直接用）
// ---------------------------------------------------------------------------

async function getDriveInfoByShareURL(shareURL) {
  const info = detectDriveType(shareURL);
  if (!info.type) throw unsupportedError(shareURL);
  const result = {
    driveType: info.type,
    displayName: info.displayName,
    supported: info.supported,
    hasCredential: info.supported ? hasCredential(info.type) : false,
    fileCount: null,
    title: "",
  };
  if (!info.supported) return result; // 未支持也返回类型信息，detail 好生成提示线路
  // 顺带打开分享确认可用并数根目录文件数；失败把错误抛给调用方决定
  const list = await getDriveFileList(shareURL, "0");
  result.fileCount = list.files.length;
  return result;
}

async function getDriveFileList(shareURL, fid) {
  const info = detectDriveType(shareURL);
  if (!info.supported) throw unsupportedError(shareURL);
  if (info.type === "baidu") return baiduList(shareURL, fid || "0");
  return quarkList(info.type, shareURL, fid || "0");
}

// ---------------------------------------------------------------------------
// 本地代理线路：百度 dlink 需要特定 UA/Referer/Cookie 且常 302 到
// PCS，播放器直连常一直加载。play 取到直链后注册到内存，返回
// http://127.0.0.1:<实际端口>/pan/proxy/<随机id>，由本服务带齐
// headers 多连接分片并行转发（见下）。id 随机不可猜、
// 6 小时过期，只允许已注册 id，不是任意 URL 开放代理。
// 环境变量 PAN_PROXY=0 时回退直连（返回原 dlink+header 排障对比）。
// ---------------------------------------------------------------------------

const PAN_PROXY_TTL_MS = 6 * 60 * 60 * 1000;
const panProxyRegistry = {}; // id -> {url, headers, type, expiresAt}

function panProxyEnabled() {
  return process.env.PAN_PROXY !== "0";
}

function registerPanProxy(url, headers, type) {
  const now = Date.now();
  for (const id of Object.keys(panProxyRegistry)) {
    if (panProxyRegistry[id].expiresAt <= now) delete panProxyRegistry[id];
  }
  const id = crypto.randomBytes(18).toString("hex");
  panProxyRegistry[id] = {
    url: url,
    headers: headers || {},
    type: type || "",
    expiresAt: now + PAN_PROXY_TTL_MS,
  };
  const port = (typeof globalThis !== "undefined" && globalThis.__catvodPort) ||
    process.env.PORT || 9988;
  return "http://127.0.0.1:" + port + "/pan/proxy/" + id;
}

function panProxyHost(url) {
  try { return new URL(url).host; } catch (e) { return "?"; }
}

// 流式请求上游：跟随 301/302/307/308（每跳保留 headers），
// 成功拿到最终响应后回调 onResponse(res)；失败回调 onError(err)。
// 返回可 abort 的句柄 {abort()}，客户端断开时中止上游。
function streamUpstream(url, method, headers, redirectsLeft, onResponse, onError, opts) {
  let target;
  try {
    target = new URL(url);
  } catch (e) {
    onError(e);
    return { abort: function () {} };
  }
  const isHttps = target.protocol === "https:";
  const proxy = proxyFor(target);
  let req = null;
  let aborted = false;
  function fail(err) {
    if (!aborted) onError(err);
  }
  function onRes(res) {
    const status = res.statusCode || 0;
    const location = res.headers.location;
    if ([301, 302, 307, 308].indexOf(status) !== -1 && location && redirectsLeft > 0) {
      res.resume();
      let next;
      try {
        next = new URL(location, target).href;
      } catch (e) {
        return fail(e);
      }
      req = streamUpstream(next, method, headers, redirectsLeft - 1, onResponse, onError, opts).req;
      return;
    }
    onResponse(res, target);
  }
  function send(reqOptions, lib) {
    if (aborted) return;
    req = lib.request(reqOptions, onRes);
    req.on("error", fail);
    req.end();
  }
  const reqPath = target.pathname + target.search;
  if (proxy && isHttps) {
    connectViaProxy(proxy, target, 20000).then((socket) => {
      if (aborted) { socket.destroy(); return; }
      const agent = new https.Agent({ keepAlive: false });
      agent.createConnection = (opts, oncreate) => {
        if (oncreate) oncreate(null, socket);
        return socket;
      };
      send({
        host: target.hostname,
        port: Number(target.port || 443),
        path: reqPath,
        method: method,
        headers: headers,
        agent: agent,
      }, https);
    }).catch(fail);
  } else if (proxy && !isHttps) {
    const proxyHeaders = Object.assign({}, headers);
    delete proxyHeaders.Host;
    delete proxyHeaders.host;
    if (proxy.auth) proxyHeaders["Proxy-Authorization"] = "Basic " + proxy.auth;
    send({
      host: proxy.host,
      port: proxy.port,
      path: url,
      method: method,
      headers: proxyHeaders,
    }, http);
  } else {
    const directOptions = {
      host: target.hostname,
      port: Number(target.port || (isHttps ? 443 : 80)),
      path: reqPath,
      method: method,
      headers: headers,
    };
    if (opts && opts.agents) {
      directOptions.agent = isHttps ? opts.agents.https : opts.agents.http;
    }
    send(directOptions, isHttps ? https : http);
  }
  return {
    get req() { return req; },
    abort: function () {
      aborted = true;
      if (req) req.destroy();
    },
  };
}

// ---------------------------------------------------------------------------
// 多连接分片并行代理：百度/UC/夸克对单连接限速明显，单连接 pipe
// 起播要等几分钟。做法（原创实现）：先用小 Range 探测上游总长度
// 与 Range 支持，再把播放器请求的范围切成 chunk（百度/UC 256KB、
// 夸克 128KB，首片上限 64KB），默认 16 连接并行拉取，边下边按序
// 回给播放器。关键：当前应写的分片数据一到就流式写出，不等整片
// 下完——整片缓冲时 1MB 分片在限速下要等数秒才有首字节，播放器
// 等不到就断开重试（真机日志已写字节=0 反复断开）；后续分片在
// 内存里排队等顺序。已拉未发字节有内存窗口上限（约 64MB），
// 不整文件缓冲、不落盘（与原包落盘缓存不同，拖动进度重新拉取
// 对应范围；原包 1MB 分片靠落盘边下边读，纯内存更适合小片）。
// 环境变量：PAN_PROXY_THREADS（并发连接数，默认 16，设 1 退化
// 单连接排障）、PAN_PROXY_CHUNK_KB（分片大小 KB，覆盖各家默认）。
// 上游不支持 Range 时回退单连接 pipe；PAN_PROXY=0 时不走代理
// （见 getDriveVideoPlayInfo 的直连回退）。
// ---------------------------------------------------------------------------

const PAN_PROXY_DEFAULT_CHUNK_KB = { baidu: 256, uc: 256, quark: 128 };
const PAN_PROXY_FIRST_CHUNK_BYTES = 64 * 1024;
const PAN_PROXY_WINDOW_BYTES = 64 * 1024 * 1024;
const PAN_PROXY_CHUNK_ATTEMPTS = 5;

function panProxyThreads() {
  const n = parseInt(process.env.PAN_PROXY_THREADS || "16", 10);
  if (!isFinite(n) || n < 1) return 16;
  return Math.min(n, 64);
}

function panProxyChunkBytes(type) {
  let kb = parseInt(process.env.PAN_PROXY_CHUNK_KB || "", 10);
  if (!isFinite(kb) || kb < 1) kb = PAN_PROXY_DEFAULT_CHUNK_KB[type] || 256;
  kb = Math.max(16, Math.min(kb, 16 * 1024));
  return kb * 1024;
}

// 解析播放器 Range 头。返回 null（无 Range）、{start,end}（end 可为
// null 表示到文件尾）、{suffix}（最后 N 字节），多段/非法返回
// {invalid:true} 走单连接兜底。
function parsePlayerRange(header) {
  if (!header) return null;
  const m = String(header).trim().match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (m[1] === "" && m[2] === "")) return { invalid: true };
  if (m[1] === "") return { suffix: parseInt(m[2], 10) };
  return {
    start: parseInt(m[1], 10),
    end: m[2] === "" ? null : parseInt(m[2], 10),
  };
}

function parseContentRange(value) {
  const m = String(value || "").match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
  if (!m) return null;
  return {
    start: parseInt(m[1], 10),
    end: parseInt(m[2], 10),
    total: m[3] === "*" ? null : parseInt(m[3], 10),
  };
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// 拉取上游一个字节范围。ctx.handles 登记可 abort 句柄，客户端断开
// 时统一取消。传 onData 时流式回调：仅当上游确实按 Range 返回
// 206 且 Content-Range 起点与请求一致才逐块回调（数据一到就给
// 调用方写给播放器，不等整片下完），此时 body 为空、received 为
// 已回调字节数；非 206（错误页/忽略 Range 的 200）仍收齐到 body
// 由调用方校验后再决定是否发出，避免把文件头错发到中间偏移。
// 返回 {status, headers, body, received, streamed, host, finalUrl,
// overflow}；overflow 表示上游忽略 Range 返回了超预期的大响应
// （已提前中止），调用方据此回退单连接。
function fetchUpstreamRange(entry, start, end, ctx, useFinalUrl, onData) {
  return new Promise((resolve, reject) => {
    const expected = end - start + 1;
    const headers = Object.assign({}, entry.headers, {
      Range: "bytes=" + start + "-" + end,
      "Accept-Encoding": "identity",
    });
    const url = useFinalUrl && entry._finalUrl ? entry._finalUrl : entry.url;
    let settled = false;
    let upstreamRes = null;
    let idleTimer = null;
    function armIdle() {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        fail(new Error("上游分片拉取超时（30 秒无数据）"));
      }, 30000);
    }
    function cleanup() {
      if (idleTimer) clearTimeout(idleTimer);
      ctx.handles.delete(handle);
    }
    function fail(err) {
      if (settled) return;
      settled = true;
      cleanup();
      if (upstreamRes) upstreamRes.destroy();
      if (handle.upstream) handle.upstream.abort();
      reject(err);
    }
    const handle = {
      upstream: null,
      abort: function () {
        const err = new Error("proxy cancelled");
        err.cancelled = true;
        fail(err);
      },
    };
    ctx.handles.add(handle);
    armIdle();
    handle.upstream = streamUpstream(url, "GET", headers, 5, (upRes, target) => {
      upstreamRes = upRes;
      const status = upRes.statusCode || 502;
      // 只有确认上游按请求偏移返回 206 才流式发出；否则收齐校验
      const cr = parseContentRange(upRes.headers["content-range"]);
      const streaming = typeof onData === "function" && status === 206 &&
        cr && cr.start === start;
      const chunks = [];
      let received = 0;
      upRes.on("data", (chunk) => {
        armIdle();
        if (streaming) {
          if (received >= expected) return; // 超出请求范围的尾巴丢弃
          let buf = chunk;
          if (received + buf.length > expected) {
            buf = buf.slice(0, expected - received);
          }
          received += buf.length;
          try { onData(buf); } catch (e) { /* 写出端异常不影响拉取计数 */ }
          return;
        }
        received += chunk.length;
        if (received > expected + 64 * 1024) {
          // 上游忽略 Range 返回整文件：提前中止，避免把大文件收进内存
          if (settled) return;
          settled = true;
          cleanup();
          upRes.destroy();
          resolve({
            status: status, headers: upRes.headers, body: Buffer.concat(chunks),
            received: received, streamed: false,
            host: target.host, finalUrl: target.href, overflow: true,
          });
          return;
        }
        chunks.push(chunk);
      });
      upRes.on("end", () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({
          status: status, headers: upRes.headers,
          body: streaming ? Buffer.alloc(0) : Buffer.concat(chunks),
          received: received, streamed: streaming,
          host: target.host, finalUrl: target.href, overflow: false,
        });
      });
      upRes.on("error", fail);
    }, fail, ctx.agents ? { agents: ctx.agents } : null);
    if (ctx.cancelled) handle.abort();
  });
}

// 单片拉取（带重试，流式 emit）：数据一到就 emit 给调用方排队/
// 写出，不等整片下完。校验 206 与长度；403/404/410 视为直链
// 失效直接抛 fatal，不重试（但若用了缓存的跳转后地址，先清掉
// 它用原始直链重试一次，跳转地址可能先过期）。中途断流时从已
// emit 的偏移续拉剩余部分，不重复发出已写给播放器的字节。
async function fetchChunkWithRetry(entry, start, end, ctx, emit) {
  const expected = end - start + 1;
  let emitted = 0;
  let failures = 0;
  let lastErr = null;
  function emitBuf(buf) {
    if (!buf || buf.length === 0) return;
    let b = buf;
    if (emitted + b.length > expected) b = b.slice(0, expected - emitted);
    if (b.length === 0) return;
    emitted += b.length;
    emit(b);
  }
  // failures 只计无进展的失败；有进展的断流续拉不占重试次数，
  // 但总轮次封顶防上游每次只给几字节就断的死循环。
  for (let round = 0; round < 20 && emitted < expected; round++) {
    if (ctx.cancelled) {
      const err = new Error("proxy cancelled");
      err.cancelled = true;
      throw err;
    }
    const before = emitted;
    try {
      const subStart = start + emitted;
      const resp = await fetchUpstreamRange(entry, subStart, end, ctx, true, emitBuf);
      if (resp.status === 403 || resp.status === 404 || resp.status === 410) {
        if (entry._finalUrl && failures < PAN_PROXY_CHUNK_ATTEMPTS) {
          entry._finalUrl = "";
          lastErr = new Error("上游 HTTP " + resp.status + "（清跳转缓存重试）");
        } else {
          const err = new Error("上游 HTTP " + resp.status);
          err.fatal = true;
          err.status = resp.status;
          throw err;
        }
      } else if (resp.overflow) {
        const err = new Error("上游忽略 Range");
        err.noRange = true;
        throw err;
      } else if (resp.streamed) {
        // 已逐块 emit；emitted 达到 expected 即完成，未满说明
        // 上游提前结束，下一轮从断点续拉
        if (resp.finalUrl) entry._finalUrl = resp.finalUrl;
        if (emitted < expected) {
          lastErr = new Error("分片提前结束 " + emitted + "/" + expected);
        }
      } else if (resp.status !== 206 &&
                 !(resp.status === 200 && resp.body.length === end - subStart + 1)) {
        lastErr = new Error("上游 HTTP " + resp.status);
      } else if (resp.body.length !== end - subStart + 1) {
        lastErr = new Error("分片长度不完整 " + resp.body.length +
          "/" + (end - subStart + 1));
      } else {
        const cr = parseContentRange(resp.headers["content-range"]);
        if (resp.status === 206 && cr && cr.start !== subStart) {
          lastErr = new Error("分片 Content-Range 起点不符");
        } else {
          if (resp.finalUrl) entry._finalUrl = resp.finalUrl;
          emitBuf(resp.body);
        }
      }
    } catch (e) {
      if (e.cancelled || e.fatal || e.noRange) throw e;
      lastErr = e;
    }
    if (emitted >= expected) return;
    if (emitted === before) {
      failures++;
      if (failures >= PAN_PROXY_CHUNK_ATTEMPTS) break;
      await sleepMs(Math.min(300 * Math.pow(2, failures - 1), 5000));
    }
  }
  if (emitted >= expected) return;
  throw lastErr || new Error("分片拉取失败");
}

// 单连接流式转发（原实现）：不支持 Range / PAN_PROXY_THREADS=1 /
// 多段 Range 等场景的兜底。
function handlePanProxySingle(req, res, entry, helpers, reason) {
  const headers = Object.assign({}, entry.headers);
  if (req.headers.range) headers.Range = req.headers.range;
  if (req.headers["if-range"]) headers["If-Range"] = req.headers["if-range"];
  headers["Accept-Encoding"] = "identity";
  const method = req.method === "HEAD" ? "HEAD" : "GET";
  const startedAt = Date.now();
  let upstream = null;
  let finished = false;
  let written = 0;
  let firstByteAt = 0;
  res.on("close", () => {
    if (finished) return;
    console.log("[pan] proxy 单连接客户端断开 type=" + (entry.type || "?") +
      " range=" + (req.headers.range || "-") + " 已写字节=" + written +
      " 首字节耗时ms=" + (firstByteAt ? firstByteAt - startedAt : -1));
    if (upstream) upstream.abort();
  });
  upstream = streamUpstream(entry.url, method, headers, 5, (upRes, target) => {
    const status = upRes.statusCode || 502;
    console.log("[pan] proxy 单连接" + (reason ? "（" + reason + "）" : "") +
      " type=" + (entry.type || "?") + " host=" + target.host +
      " status=" + status + " range=" + (req.headers.range || "-"));
    const outHeaders = {};
    for (const name of ["content-type", "content-length", "content-range",
      "accept-ranges", "etag", "last-modified", "cache-control"]) {
      if (upRes.headers[name]) outHeaders[name] = upRes.headers[name];
    }
    if (!outHeaders["accept-ranges"]) outHeaders["accept-ranges"] = "bytes";
    res.writeHead(status, outHeaders);
    if (typeof res.flushHeaders === "function") res.flushHeaders();
    if (method === "HEAD") {
      finished = true;
      upRes.resume();
      res.end();
      return;
    }
    upRes.on("data", (chunk) => {
      if (!firstByteAt) {
        firstByteAt = Date.now();
        console.log("[pan] proxy 单连接首字节 type=" + (entry.type || "?") +
          " range=" + (req.headers.range || "-") +
          " 首字节耗时ms=" + (firstByteAt - startedAt));
      }
      written += chunk.length;
    });
    upRes.on("error", () => { finished = true; res.destroy(); });
    upRes.on("end", () => { finished = true; });
    upRes.pipe(res);
  }, (err) => {
    console.warn("[pan] proxy type=" + (entry.type || "?") + " host=" +
      panProxyHost(entry.url) + " 失败: " + err.message);
    if (!res.headersSent) {
      helpers.sendJson(res, 502, { error: "网盘代理上游请求失败: " + err.message });
    } else {
      res.destroy();
    }
    finished = true;
  });
  return true;
}

// GET/HEAD /pan/proxy/<id>：多连接分片并行代理（默认），
// 不支持 Range 时回退单连接。
function handlePanProxy(req, res, url, helpers) {
  const m = url.pathname.match(/^\/pan\/proxy\/([A-Za-z0-9_-]+)$/);
  if (!m) return false;
  const entry = panProxyRegistry[m[1]];
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) delete panProxyRegistry[m[1]];
    helpers.sendJson(res, 404, { error: "proxy id 不存在或已过期，请重新打开详情页播放" });
    return true;
  }
  const threads = panProxyThreads();
  const range = parsePlayerRange(req.headers.range);
  if (threads <= 1) return handlePanProxySingle(req, res, entry, helpers, "PAN_PROXY_THREADS=1");
  if (range && range.invalid) return handlePanProxySingle(req, res, entry, helpers, "多段/非法 Range");
  if (range && range.end != null && range.end < range.start) {
    return handlePanProxySingle(req, res, entry, helpers, "Range 结束小于开始");
  }

  const method = req.method === "HEAD" ? "HEAD" : "GET";
  const chunkBytes = panProxyChunkBytes(entry.type);
  const startedAt = Date.now();
  const ctx = {
    cancelled: false,
    handles: new Set(),
    agents: {
      http: new http.Agent({ keepAlive: true, maxSockets: threads + 2 }),
      https: new https.Agent({ keepAlive: true, maxSockets: threads + 2 }),
    },
  };
  let finished = false;
  const wakeBox = { fn: null }; // 写出循环的唤醒函数，断开时也要叫醒它
  res.on("close", () => {
    if (finished) return;
    ctx.cancelled = true;
    for (const handle of Array.from(ctx.handles)) handle.abort();
    ctx.agents.http.destroy();
    ctx.agents.https.destroy();
    if (wakeBox.fn) wakeBox.fn();
  });

  (async () => {
    // ---- 探测总长度 / Range 支持（有缓存则跳过，拖动进度更快）----
    let total = null;
    let probeBuf = null;
    let probeHeaders = null;
    let probeHost = panProxyHost(entry.url);
    const cacheFresh = entry._total > 0 && entry._probeAt &&
      Date.now() - entry._probeAt < 30 * 60 * 1000;
    const knownStart = range && range.suffix == null ? range.start : 0;
    if (cacheFresh) {
      total = entry._total;
      probeHeaders = entry._probeHeaders || {};
    } else {
      const probeStart = knownStart;
      let probeEnd = probeStart + 1023;
      if (range && range.end != null) probeEnd = Math.min(probeEnd, range.end);
      const probe = await fetchUpstreamRange(entry, probeStart, probeEnd, ctx, true);
      probeHost = probe.host;
      if (probe.status === 200 || probe.overflow) {
        console.log("[pan] proxy 上游不支持 Range（status=" + probe.status +
          "），回退单连接 type=" + (entry.type || "?") + " host=" + probeHost);
        finished = true;
        ctx.agents.http.destroy();
        ctx.agents.https.destroy();
        return handlePanProxySingle(req, res, entry, helpers, "上游不支持 Range");
      }
      if (probe.status !== 206) {
        // 403/404/416 等直接透传上游状态
        console.warn("[pan] proxy 探测 type=" + (entry.type || "?") + " host=" +
          probeHost + " status=" + probe.status);
        finished = true;
        const outHeaders = { "accept-ranges": "bytes" };
        if (probe.headers["content-type"]) outHeaders["content-type"] = probe.headers["content-type"];
        if (probe.headers["content-range"]) outHeaders["content-range"] = probe.headers["content-range"];
        outHeaders["content-length"] = probe.body.length;
        res.writeHead(probe.status, outHeaders);
        res.end(method === "HEAD" ? undefined : probe.body);
        return;
      }
      const cr = parseContentRange(probe.headers["content-range"]);
      if (!cr || !cr.total) {
        finished = true;
        ctx.agents.http.destroy();
        ctx.agents.https.destroy();
        return handlePanProxySingle(req, res, entry, helpers, "上游未给总长度");
      }
      total = cr.total;
      probeBuf = probe.body;
      probeHeaders = probe.headers;
      entry._total = total;
      entry._probeAt = Date.now();
      entry._probeHeaders = {
        "content-type": probe.headers["content-type"],
        etag: probe.headers.etag,
        "last-modified": probe.headers["last-modified"],
        "cache-control": probe.headers["cache-control"],
      };
      if (probe.finalUrl) entry._finalUrl = probe.finalUrl;
    }

    // ---- 计算本次响应范围 ----
    let reqStart;
    let reqEnd;
    if (!range) {
      reqStart = 0;
      reqEnd = total - 1;
    } else if (range.suffix != null) {
      reqStart = Math.max(0, total - range.suffix);
      reqEnd = total - 1;
    } else {
      reqStart = range.start;
      reqEnd = range.end == null ? total - 1 : Math.min(range.end, total - 1);
    }
    if (reqStart >= total || reqEnd < reqStart) {
      finished = true;
      res.writeHead(416, {
        "content-range": "bytes */" + total,
        "accept-ranges": "bytes",
        "content-length": 0,
      });
      res.end();
      return;
    }
    const length = reqEnd - reqStart + 1;
    const outHeaders = { "accept-ranges": "bytes", "content-length": length };
    for (const name of ["content-type", "etag", "last-modified", "cache-control"]) {
      if (probeHeaders && probeHeaders[name]) outHeaders[name] = probeHeaders[name];
    }
    if (!outHeaders["content-type"]) outHeaders["content-type"] = "application/octet-stream";
    if (range) outHeaders["content-range"] = "bytes " + reqStart + "-" + reqEnd + "/" + total;
    res.writeHead(range ? 206 : 200, outHeaders);
    // 立即发出响应头：不等首片数据，播放器先知道 206 与总长度，
    // 避免它以为请求没响应而断开重试
    if (typeof res.flushHeaders === "function") res.flushHeaders();
    if (method === "HEAD") {
      finished = true;
      res.end();
      console.log("[pan] proxy HEAD type=" + (entry.type || "?") + " host=" + probeHost +
        " total=" + total + " range=" + (req.headers.range || "-"));
      return;
    }

    // 探测字节正好是响应开头时立即发出去（探测与首字节合并，
    // 不等第一片）；缓存命中跳过探测时靠首片流式写出抢首字节
    let written = 0;
    let firstByteAt = 0;
    function noteFirstByte() {
      if (firstByteAt) return;
      firstByteAt = Date.now();
      console.log("[pan] proxy 首字节 type=" + (entry.type || "?") +
        " host=" + probeHost + " range=" + (req.headers.range || "-") +
        " 首字节耗时ms=" + (firstByteAt - startedAt));
    }
    async function writeBuf(buf) {
      if (!buf || buf.length === 0) return;
      noteFirstByte();
      written += buf.length;
      if (!res.write(buf)) {
        await new Promise((resolve) => {
          function done() {
            res.removeListener("drain", done);
            res.removeListener("close", done);
            resolve();
          }
          res.once("drain", done);
          res.once("close", done);
        });
      }
    }
    let dataStart = reqStart;
    if (probeBuf && probeBuf.length > 0 && knownStart === reqStart) {
      const head = probeBuf.slice(0, Math.min(probeBuf.length, length));
      await writeBuf(head);
      dataStart = reqStart + head.length;
    }

    // ---- 切片 + 并发池 + 按序回写 ----
    const chunks = [];
    // 首片缩小（上限 64KB）且流式写出：拖动进度/读 moov 时
    // 首字节不用等满一整片
    let firstChunk = true;
    for (let s = dataStart; s <= reqEnd;) {
      const size = firstChunk ? Math.min(chunkBytes, PAN_PROXY_FIRST_CHUNK_BYTES) : chunkBytes;
      firstChunk = false;
      const e = Math.min(s + size - 1, reqEnd);
      chunks.push({ start: s, end: e });
      s = e + 1;
    }
    console.log("[pan] proxy 多连接 type=" + (entry.type || "?") + " host=" + probeHost +
      " status=" + (range ? 206 : 200) + " range=" + (req.headers.range || "-") +
      " 线程=" + threads + " 分片=" + chunks.length +
      " 片大小KB=" + Math.round(chunkBytes / 1024) +
      " 首片KB=" + Math.round(Math.min(chunkBytes, PAN_PROXY_FIRST_CHUNK_BYTES) / 1024) +
      " 字节=" + length);
    if (chunks.length === 0) {
      finished = true;
      res.end();
      return;
    }
    const windowChunks = Math.max(threads, Math.floor(PAN_PROXY_WINDOW_BYTES / chunkBytes));
    let fetchIdx = 0;
    let writeIdx = 0;
    let inFlight = 0;
    let bufferedBytes = 0;
    // 每片一个槽：parts 是已到达未写出的小块队列。当前应写的片
    // 数据一到就被写出循环取走流式写给播放器（不等整片下完），
    // 后续片整片在槽里排队等顺序。
    const slots = chunks.map(() => ({ parts: [], done: false }));
    let failure = null;
    let notify = null;
    function wake() {
      if (notify) {
        const fn = notify;
        notify = null;
        wakeBox.fn = null;
        fn();
      }
    }
    wakeBox.fn = wake;
    function pump() {
      while (!ctx.cancelled && !failure && inFlight < threads &&
             fetchIdx < chunks.length &&
             fetchIdx - writeIdx < windowChunks &&
             bufferedBytes < PAN_PROXY_WINDOW_BYTES) {
        const idx = fetchIdx++;
        const chunk = chunks[idx];
        inFlight++;
        fetchChunkWithRetry(entry, chunk.start, chunk.end, ctx, (buf) => {
          if (ctx.cancelled) return;
          slots[idx].parts.push(buf);
          bufferedBytes += buf.length;
          wake();
        }).then(() => {
          inFlight--;
          slots[idx].done = true;
          pump();
          wake();
        }).catch((err) => {
          inFlight--;
          if (!ctx.cancelled && !failure) failure = err;
          wake();
        });
      }
    }
    pump();
    while (writeIdx < chunks.length) {
      if (ctx.cancelled) break;
      const slot = slots[writeIdx];
      if (slot.parts.length > 0) {
        const buf = slot.parts.shift();
        bufferedBytes -= buf.length;
        await writeBuf(buf);
        pump();
        continue;
      }
      if (slot.done) {
        writeIdx++;
        pump();
        continue;
      }
      if (failure) break;
      await new Promise((resolve) => { notify = resolve; wakeBox.fn = wake; });
    }
    if (ctx.cancelled) {
      console.log("[pan] proxy 客户端断开，取消拉取 type=" + (entry.type || "?") +
        " range=" + (req.headers.range || "-") +
        " 已写字节=" + written + "/" + length +
        " 首字节耗时ms=" + (firstByteAt ? firstByteAt - startedAt : -1) +
        " 总耗时ms=" + (Date.now() - startedAt));
      return;
    }
    if (failure) {
      console.warn("[pan] proxy 分片失败 type=" + (entry.type || "?") + " host=" + probeHost +
        " 已写字节=" + written + "/" + length +
        " 首字节耗时ms=" + (firstByteAt ? firstByteAt - startedAt : -1) +
        " 错误: " + failure.message);
      finished = true;
      for (const handle of Array.from(ctx.handles)) handle.abort();
      res.destroy();
      return;
    }
    finished = true;
    res.end();
    console.log("[pan] proxy 完成 type=" + (entry.type || "?") + " host=" + probeHost +
      " 字节=" + written + " 首字节耗时ms=" + (firstByteAt ? firstByteAt - startedAt : -1) +
      " 总耗时ms=" + (Date.now() - startedAt));
  })().catch((err) => {
    if (ctx.cancelled || err.cancelled) {
      console.log("[pan] proxy 客户端断开（探测阶段） type=" + (entry.type || "?") +
        " range=" + (req.headers.range || "-") + " 已写字节=0" +
        " 首字节耗时ms=-1 总耗时ms=" + (Date.now() - startedAt));
      return;
    }
    console.warn("[pan] proxy type=" + (entry.type || "?") + " host=" +
      panProxyHost(entry.url) + " 失败: " + err.message);
    finished = true;
    if (!res.headersSent) {
      helpers.sendJson(res, 502, { error: "网盘代理上游请求失败: " + err.message });
    } else {
      res.destroy();
    }
  }).then(() => {
    ctx.agents.http.destroy();
    ctx.agents.https.destroy();
  });
  return true;
}

async function getDriveVideoPlayInfo(shareURL, fid, routeType) {
  const info = detectDriveType(shareURL);
  if (!info.supported) throw unsupportedError(shareURL);
  let play;
  if (info.type === "baidu") play = await baiduPlay(shareURL, fid);
  else play = await quarkPlay(info.type, shareURL, fid);
  // 默认走本地代理：本服务带齐 UA/Referer/Cookie 转发直链，
  // 播放器只连 127.0.0.1，避免直连 dlink 一直加载。
  // PAN_PROXY=0 时回退直连原 dlink+header，便于排障对比。
  if (panProxyEnabled()) {
    const proxyUrl = registerPanProxy(play.url, play.header || {}, info.type);
    console.log("[pan] proxy 已注册 type=" + info.type + " host=" + panProxyHost(play.url));
    return {
      url: [{ name: "播放", url: proxyUrl }],
      directUrl: proxyUrl,
      header: {},
      parse: 0,
      proxy: true,
    };
  }
  return {
    url: [{ name: "播放", url: play.url }],
    directUrl: play.url,
    header: play.header || {},
    parse: 0,
  };
}

// ---------------------------------------------------------------------------
// 凭据有效性检查与状态
// ---------------------------------------------------------------------------

let checkCache = {}; // type -> {hash, at, result}

async function checkCredential(type) {
  const cred = getCredential(type);
  if (!cred.cookie) {
    return { type: type, name: DRIVE_NAMES[type], configured: false, source: "none", valid: null, message: "未配置" };
  }
  const hash = crypto.createHash("md5").update(cred.cookie).digest("hex");
  const cached = checkCache[type];
  if (cached && cached.hash === hash && Date.now() - cached.at < 60000) {
    return Object.assign({ type: type, name: DRIVE_NAMES[type], configured: true, source: cred.source }, cached.result);
  }
  let result;
  try {
    if (type === "baidu") result = await baiduCheck(cred.cookie);
    else result = await quarkCheck(type, cred.cookie);
  } catch (e) {
    result = { valid: null, message: "检查失败（网络）: " + e.message };
  }
  checkCache[type] = { hash: hash, at: Date.now(), result: result };
  return Object.assign({ type: type, name: DRIVE_NAMES[type], configured: true, source: cred.source }, result);
}

async function status() {
  const drives = [];
  for (const type of SUPPORTED) drives.push(await checkCredential(type));
  return {
    drives: drives,
    unsupported: ["115", "tianyi", "xunlei", "123pan", "ali"].map((t) => ({
      type: t, name: DRIVE_NAMES[t], supported: false, message: "暂未支持",
    })),
    credentialsFile: credentialsFilePath || "",
  };
}

// ---------------------------------------------------------------------------
// 扫码登录（夸克 / UC Cookie / 百度）
// 任务内存保存，5 分钟过期；poll 成功后自动保存凭据。
// ---------------------------------------------------------------------------

const loginTasks = {}; // taskId -> {type, token/sign, createdAt, status, message}

function newLoginTask(type, data) {
  const taskId = uuid();
  loginTasks[taskId] = Object.assign(
    { type: type, createdAt: Date.now(), status: "waiting", message: "等待扫码" }, data || {}
  );
  return taskId;
}

async function startLogin(type) {
  if (type === "quark" || type === "uc") {
    const isQuark = type === "quark";
    const host = isQuark ? "https://uop.quark.cn" : "https://api.open.uc.cn";
    const referer = isQuark ? "https://pan.quark.cn/" : "https://drive.uc.cn/";
    const resp = await requestJson({
      url: host + "/cas/ajax/getTokenForQrcodeLogin?client_id=532&v=1.2&request_id=" + uuid(),
      headers: { Referer: referer },
    });
    const members = resp.json && resp.json.data && resp.json.data.members;
    const token = members && members.token;
    if (!token) {
      throw new Error(DRIVE_NAMES[type] + "扫码任务创建失败（HTTP " + resp.status + " " +
        ((resp.json && resp.json.message) || "") + "）");
    }
    const qrContent = isQuark
      ? "https://su.quark.cn/4_eMHBJ?token=" + token
      : "https://su.uc.cn/1_" + token;
    const taskId = newLoginTask(type, { token: token, host: host, referer: referer });
    return { taskId: taskId, type: type, qrContent: qrContent, qrImage: "", expiresIn: 300 };
  }
  if (type === "baidu") {
    const resp = await requestJson({
      url: "https://passport.baidu.com/v2/api/getqrcode?lp=pc&qrloginfrom=pc&tpl=pp&apiver=v3&tt=" + Date.now(),
      headers: { Referer: "https://pan.baidu.com/" },
    });
    const json = resp.json || {};
    if (!json.sign) {
      throw new Error("百度扫码任务创建失败（HTTP " + resp.status + " errno=" + json.errno + "）");
    }
    const img = json.imgurl
      ? (String(json.imgurl).indexOf("http") === 0 ? json.imgurl : "https://" + json.imgurl)
      : "";
    const taskId = newLoginTask(type, { sign: json.sign });
    return { taskId: taskId, type: type, qrContent: "", qrImage: img, expiresIn: 300 };
  }
  throw new Error("不支持扫码登录的类型: " + type);
}

async function pollQuarkLikeLogin(task) {
  const resp = await requestJson({
    url: task.host + "/cas/ajax/getServiceTicketByQrcodeToken?client_id=532&v=1.2&token=" +
      encodeURIComponent(task.token),
    headers: { Referer: task.referer },
    timeout: 12000,
  });
  const json = resp.json || {};
  const members = json.data && json.data.members;
  const ticket = members && members.service_ticket;
  if (!ticket) {
    // 常见状态：50004001 等待扫码 / 50004002 已扫码待确认 / 过期类错误
    const code = String(json.status || json.code || "");
    if (code && code !== "50004001" && code !== "50004002" && resp.status === 200 && json.message) {
      return { status: "waiting", message: "等待扫码（" + json.message + "）" };
    }
    return { status: "waiting", message: "等待扫码" };
  }
  const conf = QUARK_LIKE[task.type];
  const infoResp = await httpRequest({
    url: conf.accountHost + "/account/info?st=" + encodeURIComponent(ticket) + "&fr=pc&platform=pc",
    headers: { Referer: conf.referer },
    followRedirects: false,
  });
  let cookie = cookieFromSetCookie(infoResp.headers["set-cookie"]);
  if (!cookie) {
    // 再跟随一次跳转收集 cookie
    const follow = await httpRequest({
      url: conf.accountHost + "/account/info?st=" + encodeURIComponent(ticket) + "&fr=pc&platform=pc",
      headers: { Referer: conf.referer },
    });
    cookie = cookieFromSetCookie(follow.headers["set-cookie"]);
  }
  if (!cookie) throw new Error(DRIVE_NAMES[task.type] + "扫码成功但未拿到 Cookie，请改用手动填 Cookie");
  // flush 一次让 cookie 完整（夸克需要 __puus 等字段刷新）
  try {
    const flush = await httpRequest({
      url: conf.apiHost + "/1/clouddrive/config?pr=" + conf.pr + "&fr=pc",
      headers: { Referer: conf.referer, Cookie: cookie },
    });
    const extra = cookieFromSetCookie(flush.headers["set-cookie"]);
    if (extra) cookie = mergeCookie(cookie, extra);
  } catch (e) { /* flush 失败不影响保存 */ }
  setCredential(task.type, cookie);
  const check = await checkCredential(task.type);
  return {
    status: "success",
    message: DRIVE_NAMES[task.type] + "登录成功并已保存" +
      (check.valid === false ? "（但有效性检查未通过: " + check.message + "）" : ""),
  };
}

async function pollBaiduLogin(task) {
  const resp = await httpRequest({
    url: "https://passport.baidu.com/channel/unicast?channel_id=" + encodeURIComponent(task.sign) +
      "&tpl=pp&gid=" + uuid() + "&callback=",
    headers: { Referer: "https://pan.baidu.com/" },
    timeout: 35000,
  });
  let json = null;
  try { json = JSON.parse(resp.body); } catch (e) {}
  if (!json) return { status: "waiting", message: "等待扫码" };
  // unicast 是长轮询：errno=1 表示本轮超时无人扫码，继续等，不算过期
  if (json.errno === 1) return { status: "waiting", message: "等待扫码" };
  if (json.errno && json.errno !== 0) {
    return { status: "expired", message: "二维码已过期，请重新生成" };
  }
  let channelV = {};
  try { channelV = JSON.parse(json.channel_v || "{}"); } catch (e) {}
  if (channelV.status === 1) return { status: "waiting", message: "已扫码，请在手机上确认" };
  if (channelV.status !== 0 || !channelV.v) return { status: "waiting", message: "等待扫码" };
  const ts = Date.now();
  const loginResp = await httpRequest({
    url: "https://passport.baidu.com/v3/login/main/qrbdusslogin?v=" + ts +
      "&bduss=" + encodeURIComponent(channelV.v) +
      "&qrcode=1&tpl=pp&apiver=v3&tt=" + ts + "&traceid=&time=" + ts +
      "&alg=v3&elapsed=0&shaOne=&rinfo=%7B%22fuid%22%3A%22%22%7D",
    headers: { Referer: "https://pan.baidu.com/" },
    followRedirects: false,
  });
  const rawCookie = cookieFromSetCookie(loginResp.headers["set-cookie"]);
  if (!rawCookie || rawCookie.indexOf("BDUSS=") === -1) {
    throw new Error("百度扫码成功但未拿到 BDUSS Cookie，请改用手动填 Cookie");
  }
  // passport 域 cookie 可能缺 pan 域的 PANPSC/BAIDUID/STOKEN，
  // 先 flush pan 首页/disk/main 合并齐再保存，否则播放取直链 errno=-6
  const flushed = await baiduFlushCookie(rawCookie);
  const cookie = flushed.cookie || rawCookie;
  console.log("[pan] 百度扫码登录 cookie 名=" + cookieNames(cookie));
  setCredential("baidu", cookie);
  const check = await checkCredential("baidu");
  return {
    status: "success",
    message: "百度登录成功并已保存" +
      (check.valid === false ? "（但有效性检查未通过: " + check.message + "）" : ""),
  };
}

async function pollLogin(taskId) {
  const task = loginTasks[taskId];
  if (!task) throw new Error("扫码任务不存在或已过期，请重新生成二维码");
  if (task.status === "success" || task.status === "expired") {
    return { taskId: taskId, type: task.type, status: task.status, message: task.message };
  }
  if (Date.now() - task.createdAt > 5 * 60 * 1000) {
    task.status = "expired";
    task.message = "二维码已过期，请重新生成";
    return { taskId: taskId, type: task.type, status: task.status, message: task.message };
  }
  const result = task.type === "baidu" ? await pollBaiduLogin(task) : await pollQuarkLikeLogin(task);
  task.status = result.status;
  task.message = result.message;
  return { taskId: taskId, type: task.type, status: task.status, message: task.message };
}

// ---------------------------------------------------------------------------
// /website 最小配置页 + API
//   GET  /website                      配置页（状态/填 Cookie/扫码）
//   GET  /website/api/status           三家状态（含有效性检查）
//   POST /website/api/saveCredential   {type, cookie} 保存并检查
//   POST /website/api/login/start      {type} 创建扫码任务
//   GET  /website/api/login/poll?taskId=  轮询扫码结果
// 安全：页面能改凭据，只应在本机/局域网访问，不要暴露公网。
// ---------------------------------------------------------------------------

function websiteHtml() {
  return [
    "<!DOCTYPE html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\">",
    "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">",
    "<title>网盘账号配置</title>",
    "<style>body{font-family:system-ui,sans-serif;margin:16px;max-width:720px}",
    ".card{border:1px solid #ccc;border-radius:8px;padding:12px;margin:12px 0}",
    "textarea{width:100%;height:64px}button{margin:4px 4px 4px 0;padding:6px 14px}",
    ".ok{color:#0a7d00}.bad{color:#c00}.muted{color:#666}#qr{margin:8px 0}</style></head><body>",
    "<h2>网盘账号配置</h2>",
    "<p class=\"muted\">夸克 / UC / 百度：扫码登录或手动填 Cookie。凭据只保存在本机服务里。",
    "本页能修改凭据，请勿把服务端口暴露到公网。</p>",
    "<div id=\"list\">加载中…</div>",
    "<div class=\"card\"><h3>扫码登录</h3><div id=\"qr\"></div><div id=\"qrmsg\" class=\"muted\"></div></div>",
    "<script src=\"https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js\"></script>",
    "<script>",
    "var pollTimer=null;",
    "function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;')}",
    "function loadStatus(){fetch('/website/api/status').then(function(r){return r.json()}).then(function(d){",
    " var html='';(d.drives||[]).forEach(function(x){",
    "  var st=!x.configured?'<span class=\"bad\">未配置</span>':(x.valid?'<span class=\"ok\">已配置·'+esc(x.message)+'</span>':'<span class=\"bad\">已配置·'+esc(x.message)+'</span>');",
    "  html+='<div class=\"card\"><h3>'+esc(x.name)+' '+st+'</h3>'",
    "   +'<div class=\"muted\">来源: '+esc(x.source)+'</div>'",
    "   +'<textarea id=\"ck-'+x.type+'\" placeholder=\"粘贴 '+esc(x.name)+' Cookie（留空保存=清除）\"></textarea><br>'",
    "   +'<button onclick=\"saveCk(\\''+x.type+'\\')\">保存 Cookie</button>'",
    "   +'<button onclick=\"startLogin(\\''+x.type+'\\')\">扫码登录</button></div>';});",
    " html+='<p class=\"muted\">暂未支持：'+(d.unsupported||[]).map(function(x){return x.name}).join(' / ')+'</p>';",
    " document.getElementById('list').innerHTML=html;",
    "}).catch(function(e){document.getElementById('list').textContent='状态加载失败: '+e})}",
    "function saveCk(type){var v=document.getElementById('ck-'+type).value;",
    " fetch('/website/api/saveCredential',{method:'POST',headers:{'Content-Type':'application/json'},",
    " body:JSON.stringify({type:type,cookie:v})}).then(function(r){return r.json()})",
    " .then(function(d){alert(d.message||JSON.stringify(d));loadStatus()})}",
    "function startLogin(type){document.getElementById('qrmsg').textContent='正在生成二维码…';",
    " fetch('/website/api/login/start',{method:'POST',headers:{'Content-Type':'application/json'},",
    " body:JSON.stringify({type:type})}).then(function(r){return r.json()}).then(function(d){",
    "  if(d.error){document.getElementById('qrmsg').textContent=d.error;return}",
    "  var box=document.getElementById('qr');box.innerHTML='';",
    "  if(d.qrImage){box.innerHTML='<img src=\"'+d.qrImage+'\" width=\"220\" height=\"220\">'}",
    "  else if(d.qrContent&&window.QRCode){new QRCode(box,{text:d.qrContent,width:220,height:220})}",
    "  else if(d.qrContent){box.textContent=d.qrContent}",
    "  document.getElementById('qrmsg').textContent='请用手机 App 扫码（5 分钟内有效）';",
    "  if(pollTimer)clearInterval(pollTimer);",
    "  pollTimer=setInterval(function(){fetch('/website/api/login/poll?taskId='+encodeURIComponent(d.taskId))",
    "   .then(function(r){return r.json()}).then(function(p){",
    "    document.getElementById('qrmsg').textContent=p.message||p.status;",
    "    if(p.status==='success'||p.status==='expired'){clearInterval(pollTimer);loadStatus()}})},2000);",
    " }).catch(function(e){document.getElementById('qrmsg').textContent='生成失败: '+e})}",
    "loadStatus();",
    "</script></body></html>",
  ].join("\n");
}

// helpers: {sendJson(res,code,obj), readBody(req)}
async function handleWebsite(req, res, url, helpers) {
  const sendJson = helpers.sendJson;
  try {
    if (req.method === "GET" && (url.pathname === "/website" || url.pathname === "/website/")) {
      const body = websiteHtml();
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Length": Buffer.byteLength(body, "utf8"),
      });
      res.end(body);
      return true;
    }
    if (req.method === "GET" && url.pathname === "/website/api/status") {
      sendJson(res, 200, await status());
      return true;
    }
    if (req.method === "POST" && url.pathname === "/website/api/saveCredential") {
      const body = await helpers.readBody(req);
      const type = String(body.type || "");
      if (SUPPORTED.indexOf(type) === -1) {
        sendJson(res, 400, { error: "不支持的类型: " + type + "（支持 quark/uc/baidu）" });
        return true;
      }
      const cookie = String(body.cookie || "").trim();
      const file = setCredential(type, cookie);
      if (!cookie) {
        sendJson(res, 200, { ok: true, message: DRIVE_NAMES[type] + "凭据已清除" });
        return true;
      }
      const check = await checkCredential(type);
      sendJson(res, 200, {
        ok: true,
        savedTo: file || "（未能持久化到文件，仅本次运行有效）",
        valid: check.valid,
        message: DRIVE_NAMES[type] + " Cookie 已保存，有效性: " + check.message,
      });
      return true;
    }
    if (req.method === "POST" && url.pathname === "/website/api/login/start") {
      const body = await helpers.readBody(req);
      const type = String(body.type || "");
      if (SUPPORTED.indexOf(type) === -1) {
        sendJson(res, 400, { error: "不支持扫码的类型: " + type + "（支持 quark/uc/baidu）" });
        return true;
      }
      sendJson(res, 200, await startLogin(type));
      return true;
    }
    if (req.method === "GET" && url.pathname === "/website/api/login/poll") {
      const taskId = url.searchParams.get("taskId") || "";
      sendJson(res, 200, await pollLogin(taskId));
      return true;
    }
    return false;
  } catch (err) {
    sendJson(res, 500, { error: String((err && err.message) || err) });
    return true;
  }
}

// ---------------------------------------------------------------------------
// 本地二维码生成（纯 JS，无依赖，Node >= 14）
// 播放器内「网盘配置」站点把扫码登录二维码放在 vod_pic 里，图片由
// 本机路由 GET /pan/qr.png?data=<urlencoded> 现场生成（封面默认
// PNG，qr.svg 保留调试）。登录二维码
// 内容等同登录令牌，绝不能发给第三方二维码 API，所以必须本地编码；
// 内容只经本机回环（127.0.0.1）传输，不出设备。
// 实现范围：byte 模式、纠错等级 M、版本 1-10 自动适配
// （M 级 byte 容量上限 213 字节，足够夸克/UC 扫码 URL）。
// ---------------------------------------------------------------------------

// 版本表（纠错 M）：[总码字, 每块纠错码字, [[块数, 每块数据码字], ...]]
const QR_M_TABLE = {
  1: [26, 10, [[1, 16]]],
  2: [44, 16, [[1, 28]]],
  3: [70, 26, [[1, 44]]],
  4: [100, 18, [[2, 32]]],
  5: [134, 24, [[2, 43]]],
  6: [172, 16, [[4, 27]]],
  7: [196, 18, [[4, 31]]],
  8: [242, 22, [[2, 38], [2, 39]]],
  9: [292, 22, [[3, 36], [2, 37]]],
  10: [346, 26, [[4, 43], [1, 44]]],
};
const QR_ALIGNMENT = {
  1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30],
  6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46],
  10: [6, 28, 50],
};
const QR_REMAINDER_BITS = { 1: 0, 2: 7, 3: 7, 4: 7, 5: 7, 6: 7, 7: 0, 8: 0, 9: 0, 10: 0 };

// GF(256) 指数/对数表（本原多项式 0x11D）
const QR_GF_EXP = new Array(512);
const QR_GF_LOG = new Array(256);
(function initGf() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    QR_GF_EXP[i] = x;
    QR_GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) QR_GF_EXP[i] = QR_GF_EXP[i - 255];
})();

function qrGfMul(a, b) {
  return a === 0 || b === 0 ? 0 : QR_GF_EXP[QR_GF_LOG[a] + QR_GF_LOG[b]];
}

// Reed-Solomon 纠错码字
function qrRsRemainder(data, ecLen) {
  // 生成多项式 prod (x - alpha^i), i=0..ecLen-1
  let gen = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j++) {
      next[j] ^= qrGfMul(gen[j], QR_GF_EXP[i]);
      next[j + 1] ^= gen[j];
    }
    gen = next;
  }
  // gen 为升幂系数（gen[ecLen]=1）；长除法取余
  const rem = new Array(ecLen).fill(0);
  for (const b of data) {
    const factor = b ^ rem.shift();
    rem.push(0);
    if (factor !== 0) {
      for (let i = 0; i < ecLen; i++) {
        rem[i] ^= qrGfMul(gen[ecLen - 1 - i], factor);
      }
    }
  }
  return rem;
}

function qrDataCapacityBytes(version) {
  const groups = QR_M_TABLE[version][2];
  let dataCw = 0;
  for (const g of groups) dataCw += g[0] * g[1];
  const lenBits = version < 10 ? 8 : 16;
  return Math.floor((dataCw * 8 - 4 - lenBits) / 8);
}

// 文本 -> 交织后的码字数组（数据+纠错），返回 {version, codewords}
function qrEncodeCodewords(text) {
  const bytes = Buffer.from(String(text), "utf8");
  let version = 0;
  for (let v = 1; v <= 10; v++) {
    if (bytes.length <= qrDataCapacityBytes(v)) { version = v; break; }
  }
  if (!version) throw new Error("二维码内容过长（" + bytes.length + " 字节，上限 213）");
  const table = QR_M_TABLE[version];
  const ecLen = table[1];
  const groups = table[2];
  let dataCwTotal = 0;
  for (const g of groups) dataCwTotal += g[0] * g[1];

  // 位流：模式 0100 + 长度 + 数据 + 终止符 + 填充
  const bits = [];
  function pushBits(value, length) {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  }
  pushBits(0x4, 4);
  pushBits(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);
  const capacityBits = dataCwTotal * 8;
  pushBits(0, Math.min(4, capacityBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const dataBytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    dataBytes.push(byte);
  }
  for (let pad = 0xec; dataBytes.length < dataCwTotal; pad ^= 0xec ^ 0x11) {
    dataBytes.push(pad);
  }

  // 分块 + 纠错 + 交织
  const blocks = [];
  let offset = 0;
  for (const g of groups) {
    for (let i = 0; i < g[0]; i++) {
      const blockData = dataBytes.slice(offset, offset + g[1]);
      offset += g[1];
      blocks.push({ data: blockData, ec: qrRsRemainder(blockData, ecLen) });
    }
  }
  const codewords = [];
  const maxDataLen = Math.max.apply(null, blocks.map((b) => b.data.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const block of blocks) {
      if (i < block.data.length) codewords.push(block.data[i]);
    }
  }
  for (let i = 0; i < ecLen; i++) {
    for (const block of blocks) codewords.push(block.ec[i]);
  }
  return { version: version, codewords: codewords };
}

function qrGetBit(value, i) {
  return ((value >>> i) & 1) !== 0;
}

// 构建模块矩阵（含掩码选择），返回 {size, modules: boolean[][]}（true=黑）
function qrBuildMatrix(text) {
  const encoded = qrEncodeCodewords(text);
  const version = encoded.version;
  const size = 17 + version * 4;
  const modules = [];
  const isFunction = [];
  for (let y = 0; y < size; y++) {
    modules.push(new Array(size).fill(false));
    isFunction.push(new Array(size).fill(false));
  }
  function setFunction(x, y, dark) {
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    modules[y][x] = !!dark;
    isFunction[y][x] = true;
  }
  // 时序图案
  for (let i = 0; i < size; i++) {
    setFunction(6, i, i % 2 === 0);
    setFunction(i, 6, i % 2 === 0);
  }
  // 定位图案（含分隔区）
  function drawFinder(cx, cy) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        setFunction(cx + dx, cy + dy, dist !== 2 && dist !== 4);
      }
    }
  }
  drawFinder(3, 3);
  drawFinder(size - 4, 3);
  drawFinder(3, size - 4);
  // 对齐图案
  const centers = QR_ALIGNMENT[version];
  for (let i = 0; i < centers.length; i++) {
    for (let j = 0; j < centers.length; j++) {
      const skip = (i === 0 && j === 0) ||
        (i === 0 && j === centers.length - 1) ||
        (i === centers.length - 1 && j === 0);
      if (skip) continue;
      const cx = centers[j];
      const cy = centers[i];
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          setFunction(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }
  // 预留格式信息区（先置白，选定掩码后填）与暗模块
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) { setFunction(8, i, false); setFunction(i, 8, false); }
  }
  for (let i = 0; i < 8; i++) setFunction(size - 1 - i, 8, false);
  for (let i = 0; i < 8; i++) setFunction(8, size - 1 - i, false);
  setFunction(8, size - 8, true);
  // 版本信息（版本 >= 7）
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ (((rem >>> 11) & 1) * 0x1f25);
    const bits = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const bit = qrGetBit(bits, i);
      setFunction(size - 11 + (i % 3), Math.floor(i / 3), bit);
      setFunction(Math.floor(i / 3), size - 11 + (i % 3), bit);
    }
  }
  // 数据位放置（右下角之字形，跳过第 6 列）
  const dataBits = [];
  for (const cw of encoded.codewords) {
    for (let i = 7; i >= 0; i--) dataBits.push((cw >>> i) & 1);
  }
  for (let i = 0; i < QR_REMAINDER_BITS[version]; i++) dataBits.push(0);
  let bitIndex = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunction[y][x] && bitIndex < dataBits.length) {
          modules[y][x] = dataBits[bitIndex++] === 1;
        }
      }
    }
  }

  function applyMask(mask, grid) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (isFunction[y][x]) continue;
        let invert = false;
        switch (mask) {
          case 0: invert = (x + y) % 2 === 0; break;
          case 1: invert = y % 2 === 0; break;
          case 2: invert = x % 3 === 0; break;
          case 3: invert = (x + y) % 3 === 0; break;
          case 4: invert = (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0; break;
          case 5: invert = ((x * y) % 2 + (x * y) % 3) === 0; break;
          case 6: invert = (((x * y) % 2 + (x * y) % 3) % 2) === 0; break;
          case 7: invert = (((x + y) % 2 + (x * y) % 3) % 2) === 0; break;
        }
        if (invert) grid[y][x] = !grid[y][x];
      }
    }
  }
  function drawFormat(mask, grid) {
    // 纠错等级 M 指示位 00；BCH(15,5) 生成多项式 0x537，掩码 0x5412
    const data = mask; // (0b00 << 3) | mask
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ (((rem >>> 9) & 1) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    function set(x, y, i) { grid[y][x] = qrGetBit(bits, i); }
    for (let i = 0; i <= 5; i++) set(8, i, i);
    set(8, 7, 6);
    set(8, 8, 7);
    set(7, 8, 8);
    for (let i = 9; i < 15; i++) set(14 - i, 8, i);
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, i);
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, i);
    grid[size - 8][8] = true; // 暗模块
  }
  function penalty(grid) {
    let score = 0;
    // 规则1：行/列连续同色 >= 5
    function runPenalty(line) {
      let s = 0;
      let runColor = line[0];
      let runLen = 1;
      for (let i = 1; i < line.length; i++) {
        if (line[i] === runColor) runLen++;
        else {
          if (runLen >= 5) s += 3 + (runLen - 5);
          runColor = line[i];
          runLen = 1;
        }
      }
      if (runLen >= 5) s += 3 + (runLen - 5);
      return s;
    }
    for (let y = 0; y < size; y++) score += runPenalty(grid[y]);
    for (let x = 0; x < size; x++) {
      const col = [];
      for (let y = 0; y < size; y++) col.push(grid[y][x]);
      score += runPenalty(col);
    }
    // 规则2：2x2 同色块
    for (let y = 0; y < size - 1; y++) {
      for (let x = 0; x < size - 1; x++) {
        const c = grid[y][x];
        if (c === grid[y][x + 1] && c === grid[y + 1][x] && c === grid[y + 1][x + 1]) score += 3;
      }
    }
    // 规则3：类定位图案 1011101 且一侧有 4 个白
    const patA = "10111010000";
    const patB = "00001011101";
    function patternPenalty(line) {
      const s = line.map((v) => (v ? "1" : "0")).join("");
      let count = 0;
      for (let i = 0; i + 11 <= s.length; i++) {
        const sub = s.slice(i, i + 11);
        if (sub === patA || sub === patB) count++;
      }
      return count * 40;
    }
    for (let y = 0; y < size; y++) score += patternPenalty(grid[y]);
    for (let x = 0; x < size; x++) {
      const col = [];
      for (let y = 0; y < size; y++) col.push(grid[y][x]);
      score += patternPenalty(col);
    }
    // 规则4：黑模块占比偏离 50%
    let dark = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (grid[y][x]) dark++;
    const total = size * size;
    const k = Math.max(0, Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1);
    score += k * 10;
    return score;
  }

  let best = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const grid = modules.map((row) => row.slice());
    applyMask(mask, grid);
    drawFormat(mask, grid);
    const score = penalty(grid);
    if (score < bestScore) {
      bestScore = score;
      best = grid;
    }
  }
  return { version: version, size: size, modules: best };
}

// 封面画布布局：播放器详情页封面会按自身比例裁切放大、底部还有
// 渐变遮罩，二维码贴边放会被切掉扫不了（真机截图验证）。所以默认
// 输出竖版 2:3 白画布，二维码（含静区）只占中间约 46% 宽、垂直
// 中心上移到画布 36% 处，主体落在上半部安全区，四周纯白。
const QR_COVER_W = 800;
const QR_COVER_H = 1200;
const QR_COVER_SCALE = 0.46; // 二维码宽 / 画布宽
const QR_COVER_CENTER_Y = 0.36; // 二维码垂直中心 / 画布高

function qrCoverBox(scale) {
  const s = Math.min(0.9, Math.max(0.2, Number(scale) || QR_COVER_SCALE));
  const boxW = Math.round(QR_COVER_W * s);
  return {
    x: Math.round((QR_COVER_W - boxW) / 2),
    y: Math.round(QR_COVER_H * QR_COVER_CENTER_Y - boxW / 2),
    w: boxW,
    h: boxW,
  };
}

// 二维码 SVG（4 模块静区，白底黑码，按行合并连续黑模块减小体积）。
// 默认带大白边的封面画布；options.plain=true 时输出贴边的方形小图
// （调试/网页用），options.scale 可调二维码占画布宽度比例。
function qrSvg(text, options) {
  const opts = options || {};
  const qr = qrBuildMatrix(text);
  const quiet = 4;
  const dim = qr.size + quiet * 2;
  let pathData = "";
  for (let y = 0; y < qr.size; y++) {
    let x = 0;
    while (x < qr.size) {
      if (!qr.modules[y][x]) { x++; continue; }
      let run = 1;
      while (x + run < qr.size && qr.modules[y][x + run]) run++;
      pathData += "M" + (x + quiet) + " " + (y + quiet) + "h" + run + "v1h-" + run + "z";
      x += run;
    }
  }
  if (opts.plain) {
    return "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 " + dim + " " + dim +
      "\" width=\"440\" height=\"440\" shape-rendering=\"crispEdges\">" +
      "<rect width=\"" + dim + "\" height=\"" + dim + "\" fill=\"#ffffff\"/>" +
      "<path d=\"" + pathData + "\" fill=\"#000000\"/></svg>";
  }
  const box = qrCoverBox(opts.scale);
  const unit = box.w / dim;
  return "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 " + QR_COVER_W + " " + QR_COVER_H +
    "\" width=\"" + QR_COVER_W + "\" height=\"" + QR_COVER_H + "\" shape-rendering=\"crispEdges\">" +
    "<rect width=\"" + QR_COVER_W + "\" height=\"" + QR_COVER_H + "\" fill=\"#ffffff\"/>" +
    "<g transform=\"translate(" + box.x + " " + box.y + ") scale(" + unit + ")\">" +
    "<path d=\"" + pathData + "\" fill=\"#000000\"/></g></svg>";
}

// 把官方二维码图片（百度只有图片 URL、拿不到内容字符串）嵌入同样
// 带大白边的封面画布，避免原图当 vod_pic 被播放器裁切。
function qrImageSvg(dataUri, options) {
  const opts = options || {};
  const box = qrCoverBox(opts.scale);
  const href = String(dataUri).replace(/"/g, "&quot;");
  return "<svg xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\"" +
    " viewBox=\"0 0 " + QR_COVER_W + " " + QR_COVER_H +
    "\" width=\"" + QR_COVER_W + "\" height=\"" + QR_COVER_H + "\">" +
    "<rect width=\"" + QR_COVER_W + "\" height=\"" + QR_COVER_H + "\" fill=\"#ffffff\"/>" +
    "<image x=\"" + box.x + "\" y=\"" + box.y + "\" width=\"" + box.w + "\" height=\"" + box.h +
    "\" preserveAspectRatio=\"xMidYMid meet\" href=\"" + href + "\" xlink:href=\"" + href + "\"/></svg>";
}

function sendSvg(res, body) {
  res.writeHead(200, {
    "Content-Type": "image/svg+xml; charset=utf-8",
    "Content-Length": Buffer.byteLength(body, "utf8"),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

// GET /pan/qr.svg?data=<urlencoded>[&scale=0.46][&plain=1]：本机生成
// 二维码图片。data 是扫码登录内容（等同令牌），响应禁缓存；
// 默认带白边适配播放器封面裁切，只应本机回环访问。
function handleQr(req, res, url, helpers) {
  const data = url.searchParams.get("data") || "";
  if (!data || data.length > 512) {
    helpers.sendJson(res, 400, { error: "data 参数缺失或过长" });
    return true;
  }
  try {
    sendSvg(res, qrSvg(data, {
      plain: url.searchParams.get("plain") === "1",
      scale: url.searchParams.get("scale"),
    }));
  } catch (err) {
    helpers.sendJson(res, 400, { error: String((err && err.message) || err) });
  }
  return true;
}

// GET /pan/qrimg.svg?src=<urlencoded 官方二维码图>：服务端拉取官方图
// 嵌入带白边画布。只允许百度官方域名（防 SSRF/开放重定向）；拉取
// 失败时 302 回官方原图，至少还能显示（会被裁切，但好过裂图）。
async function handleQrImage(req, res, url, helpers) {
  const src = url.searchParams.get("src") || "";
  let target = null;
  try { target = new URL(src); } catch (e) { /* 下面统一报错 */ }
  const host = target ? target.hostname.toLowerCase() : "";
  if (!target || target.protocol !== "https:" ||
      !(host === "baidu.com" || host.slice(-10) === ".baidu.com")) {
    helpers.sendJson(res, 400, { error: "src 只允许百度官方二维码图地址" });
    return true;
  }
  try {
    const resp = await httpRequest({
      url: src,
      headers: { Referer: "https://pan.baidu.com/" },
      timeout: 15000,
    });
    const buf = resp.bodyBuffer || Buffer.from(resp.body || "", "utf8");
    const contentType = String(resp.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    if (resp.status !== 200 || contentType.indexOf("image/") !== 0 ||
        buf.length === 0 || buf.length > 512 * 1024) {
      throw new Error("官方二维码图拉取异常 HTTP " + resp.status + " " + contentType);
    }
    const dataUri = "data:" + contentType + ";base64," + buf.toString("base64");
    sendSvg(res, qrImageSvg(dataUri, { scale: url.searchParams.get("scale") }));
  } catch (err) {
    res.writeHead(302, { Location: src, "Cache-Control": "no-store" });
    res.end();
  }
  return true;
}

// ---------------------------------------------------------------------------
// PNG 二维码封面（纯 JS 编码，无依赖）
// 真机验证：贴边方形 SVG 能显示，但竖版大画布 SVG / SVG 内嵌
// <image> 在 MiraPlay 直接不显示。所以封面默认改 PNG 输出：
// Node 内置 zlib deflate + 自写 CRC32 拼 PNG（灰度 8 位），
// 画布布局与 SVG 版一致（800x1200、二维码占中间约 46% 宽、
// 主体上移避开底部遮罩）。qr.svg 路由保留作调试/website 用。
// ---------------------------------------------------------------------------

const PNG_CRC_TABLE = (function () {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c;
  }
  return table;
})();

function pngCrc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = PNG_CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(pngCrc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

// pixels: Uint8Array 灰度（0=黑，255=白），长度 width*height
function encodePngGray(width, height, pixels) {
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width + 1)] = 0; // filter: None
    Buffer.from(pixels.buffer, pixels.byteOffset + y * width, width)
      .copy(raw, y * (width + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // color type: grayscale
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function fillRect(pixels, width, height, x0, y0, x1, y1, value) {
  const xa = Math.max(0, x0), xb = Math.min(width, x1);
  const ya = Math.max(0, y0), yb = Math.min(height, y1);
  for (let y = ya; y < yb; y++) pixels.fill(value, y * width + xa, y * width + xb);
}

// 二维码 PNG：默认带大白边的封面画布；options.plain=true 输出
// 贴边方形图（每模块 10px），options.scale 调占比。
function qrPng(text, options) {
  const opts = options || {};
  const qr = qrBuildMatrix(text);
  const quiet = 4;
  const dim = qr.size + quiet * 2;
  let width, height, box;
  if (opts.plain) {
    width = height = dim * 10;
    box = { x: 0, y: 0, w: width, h: height };
  } else {
    width = QR_COVER_W;
    height = QR_COVER_H;
    box = qrCoverBox(opts.scale);
  }
  const pixels = new Uint8Array(width * height).fill(255);
  const unit = box.w / dim;
  for (let my = 0; my < qr.size; my++) {
    for (let mx = 0; mx < qr.size; mx++) {
      if (!qr.modules[my][mx]) continue;
      const x0 = Math.round(box.x + (mx + quiet) * unit);
      const x1 = Math.round(box.x + (mx + quiet + 1) * unit);
      const y0 = Math.round(box.y + (my + quiet) * unit);
      const y1 = Math.round(box.y + (my + quiet + 1) * unit);
      fillRect(pixels, width, height, x0, y0, Math.max(x1, x0 + 1), Math.max(y1, y0 + 1), 0);
    }
  }
  return encodePngGray(width, height, pixels);
}

// --- PNG 解码（只为合成百度官方二维码图） ---
// 百度 getqrcode 只给 sign + 官方图片 URL，拿不到二维码内容
// 字符串，无法本地重新编码；只能服务端拉官方图、解码成像素、
// 缩放合成进带白边画布再输出 PNG。支持非隔行 PNG 的常见
// 颜色类型 0/2/3/4/6 与位深 1/2/4/8/16，输出灰度像素
// （alpha 按白底混合）。隔行或异常格式抛错，调用方兜底。
function decodePngGray(buf) {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!buf || buf.length < 8) throw new Error("不是 PNG 图片");
  for (let i = 0; i < 8; i++) if (buf[i] !== sig[i]) throw new Error("不是 PNG 图片");
  let width = 0, height = 0, bitDepth = 0, colorType = -1, interlace = 0;
  let palette = null, trns = null;
  const idat = [];
  let offset = 8;
  while (offset + 8 <= buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.toString("ascii", offset + 4, offset + 8);
    const data = buf.slice(offset + 8, offset + 8 + len);
    if (data.length < len) throw new Error("PNG 数据截断");
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === "PLTE") palette = data;
    else if (type === "tRNS") trns = data;
    else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    offset += 12 + len;
  }
  if (!width || !height || width > 2048 || height > 2048) throw new Error("PNG 尺寸异常");
  if (interlace !== 0) throw new Error("不支持隔行 PNG");
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels || [1, 2, 4, 8, 16].indexOf(bitDepth) === -1) {
    throw new Error("不支持的 PNG 格式 colorType=" + colorType + " bitDepth=" + bitDepth);
  }
  if (bitDepth < 8 && colorType !== 0 && colorType !== 3) {
    throw new Error("不支持的 PNG 位深组合");
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bitsPerPixel = channels * bitDepth;
  const rowBytes = Math.ceil(width * bitsPerPixel / 8);
  const filterBpp = Math.max(1, Math.ceil(bitsPerPixel / 8));
  if (raw.length < (rowBytes + 1) * height) throw new Error("PNG 像素数据不足");
  // 还原每行滤波
  const rows = [];
  let prev = new Uint8Array(rowBytes);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (rowBytes + 1)];
    const line = new Uint8Array(raw.buffer, raw.byteOffset + y * (rowBytes + 1) + 1, rowBytes).slice();
    for (let i = 0; i < rowBytes; i++) {
      const left = i >= filterBpp ? line[i - filterBpp] : 0;
      const up = prev[i];
      const upLeft = i >= filterBpp ? prev[i - filterBpp] : 0;
      let v = line[i];
      if (filter === 1) v = (v + left) & 0xff;
      else if (filter === 2) v = (v + up) & 0xff;
      else if (filter === 3) v = (v + Math.floor((left + up) / 2)) & 0xff;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - upLeft);
        const pred = pa <= pb && pa <= pc ? left : (pb <= pc ? up : upLeft);
        v = (v + pred) & 0xff;
      } else if (filter !== 0) throw new Error("未知 PNG 滤波类型 " + filter);
      line[i] = v;
    }
    rows.push(line);
    prev = line;
  }
  function sample(line, pixelIndex, channel) {
    const bitPos = (pixelIndex * channels + channel) * bitDepth;
    if (bitDepth === 8) return line[bitPos / 8];
    if (bitDepth === 16) return line[bitPos / 8]; // 取高字节
    const byte = line[Math.floor(bitPos / 8)];
    const shift = 8 - bitDepth - (bitPos % 8);
    const mask = (1 << bitDepth) - 1;
    return Math.round(((byte >> shift) & mask) * 255 / mask);
  }
  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const line = rows[y];
    for (let x = 0; x < width; x++) {
      let gray, alpha = 255;
      if (colorType === 0) {
        gray = sample(line, x, 0);
        if (trns && trns.length >= 2) {
          const transVal = bitDepth === 16 ? trns.readUInt16BE(0) >> 8 : trns.readUInt16BE(0);
          if (gray === transVal) alpha = 0;
        }
      } else if (colorType === 3) {
        const idx = bitDepth === 8 ? line[x] : Math.round(sample(line, x, 0) * ((1 << bitDepth) - 1) / 255);
        if (!palette || idx * 3 + 2 >= palette.length) throw new Error("PNG 调色板缺失");
        gray = Math.round(0.299 * palette[idx * 3] + 0.587 * palette[idx * 3 + 1] + 0.114 * palette[idx * 3 + 2]);
        if (trns && idx < trns.length) alpha = trns[idx];
      } else if (colorType === 2 || colorType === 6) {
        gray = Math.round(0.299 * sample(line, x, 0) + 0.587 * sample(line, x, 1) + 0.114 * sample(line, x, 2));
        if (colorType === 6) alpha = sample(line, x, 3);
      } else { // 4: 灰度+alpha
        gray = sample(line, x, 0);
        alpha = sample(line, x, 1);
      }
      pixels[y * width + x] = Math.round((gray * alpha + 255 * (255 - alpha)) / 255);
    }
  }
  return { width: width, height: height, pixels: pixels };
}

// 官方二维码图（百度）合成带白边封面 PNG：先二值化保模块锐利，
// 再最近邻缩放到封面盒子（保持宽高比居中），四周纯白。
function qrImagePng(buf, options) {
  const opts = options || {};
  const img = decodePngGray(buf);
  const box = qrCoverBox(opts.scale);
  const scale = Math.min(box.w / img.width, box.h / img.height);
  const drawW = Math.max(1, Math.round(img.width * scale));
  const drawH = Math.max(1, Math.round(img.height * scale));
  const xOff = box.x + Math.round((box.w - drawW) / 2);
  const yOff = box.y + Math.round((box.h - drawH) / 2);
  const pixels = new Uint8Array(QR_COVER_W * QR_COVER_H).fill(255);
  for (let y = 0; y < drawH; y++) {
    const srcY = Math.min(img.height - 1, Math.floor(y / scale));
    for (let x = 0; x < drawW; x++) {
      const srcX = Math.min(img.width - 1, Math.floor(x / scale));
      const v = img.pixels[srcY * img.width + srcX];
      pixels[(yOff + y) * QR_COVER_W + (xOff + x)] = v < 160 ? 0 : 255;
    }
  }
  return encodePngGray(QR_COVER_W, QR_COVER_H, pixels);
}

function sendPng(res, body) {
  res.writeHead(200, {
    "Content-Type": "image/png",
    "Content-Length": body.length,
    "Cache-Control": "no-store",
  });
  res.end(body);
}

// GET /pan/qr.png?data=<urlencoded>[&scale=0.46][&plain=1]：本机生成
// 二维码 PNG（封面默认）。data 等同登录令牌，响应禁缓存。
function handleQrPng(req, res, url, helpers) {
  const data = url.searchParams.get("data") || "";
  if (!data || data.length > 512) {
    helpers.sendJson(res, 400, { error: "data 参数缺失或过长" });
    return true;
  }
  try {
    sendPng(res, qrPng(data, {
      plain: url.searchParams.get("plain") === "1",
      scale: url.searchParams.get("scale"),
    }));
  } catch (err) {
    helpers.sendJson(res, 400, { error: String((err && err.message) || err) });
  }
  return true;
}

// GET /pan/qrimg.png?src=<urlencoded 百度官方二维码图>：服务端拉取
// 官方图、解码合成带白边 PNG。只允许百度官方域名；拉取/解码失败
// 时 302 回官方原图兜底（会被裁切，但好过裂图）。
async function handleQrImagePng(req, res, url, helpers) {
  const src = url.searchParams.get("src") || "";
  let target = null;
  try { target = new URL(src); } catch (e) { /* 下面统一报错 */ }
  const host = target ? target.hostname.toLowerCase() : "";
  if (!target || target.protocol !== "https:" ||
      !(host === "baidu.com" || host.slice(-10) === ".baidu.com")) {
    helpers.sendJson(res, 400, { error: "src 只允许百度官方二维码图地址" });
    return true;
  }
  try {
    const resp = await httpRequest({
      url: src,
      headers: { Referer: "https://pan.baidu.com/" },
      timeout: 15000,
    });
    const buf = resp.bodyBuffer || Buffer.from(resp.body || "", "utf8");
    const contentType = String(resp.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    if (resp.status !== 200 || contentType.indexOf("image/") !== 0 ||
        buf.length === 0 || buf.length > 512 * 1024) {
      throw new Error("官方二维码图拉取异常 HTTP " + resp.status + " " + contentType);
    }
    sendPng(res, qrImagePng(buf, { scale: url.searchParams.get("scale") }));
  } catch (err) {
    res.writeHead(302, { Location: src, "Cache-Control": "no-store" });
    res.end();
  }
  return true;
}


module.exports = {
  detectDriveType: detectDriveType,
  getDriveInfoByShareURL: getDriveInfoByShareURL,
  getDriveFileList: getDriveFileList,
  getDriveVideoPlayInfo: getDriveVideoPlayInfo,
  hasCredential: hasCredential,
  getCredential: getCredential,
  setCredential: setCredential,
  checkCredential: checkCredential,
  status: status,
  startLogin: startLogin,
  pollLogin: pollLogin,
  handleWebsite: handleWebsite,
  qrSvg: qrSvg,
  qrImageSvg: qrImageSvg,
  qrPng: qrPng,
  qrImagePng: qrImagePng,
  decodePngGray: decodePngGray,
  handleQr: handleQr,
  handleQrImage: handleQrImage,
  handleQrPng: handleQrPng,
  handleQrImagePng: handleQrImagePng,
  handlePanProxy: handlePanProxy,
  registerPanProxy: registerPanProxy,
  httpRequest: httpRequest,
  SUPPORTED: SUPPORTED,
  DRIVE_NAMES: DRIVE_NAMES,
};
  return module.exports;
})();

// ==================== 站点：huban.js ====================
registerSite((() => {
  const module = { exports: {} };
  const exports = module.exports;
/**
 * 虎斑[网盘] —— 从 OmniBox JS 源 v1.0.10 移植到 CatVod 骨架。
 * 原文件：用户仓库 wxnlq/OmniBox-Spider 影视/网盘/虎斑[网盘].js
 *
 * 移植改动：
 *   - OmniBox SDK 网盘能力（getDriveInfoByShareURL / getDriveFileList /
 *     getDriveVideoPlayInfo）改用本包网盘层 src/pan（夸克/UC/百度，
 *     扫码与 Cookie 在 /website 配置；115/天翼/迅雷/123/阿里暂未支持，
 *     detail 会生成明确的提示线路而不是静默丢弃）。
 *   - axios/cheerio 改 Node 内置 http/https + 正则解析（播放器内嵌
 *     环境无 npm 包），解析规则对齐原版选择器：
 *     首页 .module-tab-item 分类、.module-item 卡片；
 *     分类 #main .module-item；搜索 .module-search-item .video-serial；
 *     详情 .page-title、.mobile-play .lazyload 封面、
 *     .video-info-itemtitle 信息、.module-row-info p 网盘链接。
 *   - 刮削/弹幕（processScraping/getScrapeMetadata/getDanmakuByFileName）
 *     CatVod 无宿主支持，跳过；集名用网盘原始文件名（带大小）。
 *   - 本地代理/服务端代理线路在 CatVod 无宿主代理，统一一条直连线路，
 *     线路名就是网盘名（夸克/百度/…），按 DRIVE_ORDER 排序。
 *   - 入参改骨架契约：category {tid,pg,extend}、detail {ids}、
 *     search {wd,pg}、play {flag,id}；detail 返回 vod_play_from /
 *     vod_play_url（$$$ 分线路、# 分集、集名$playId），playId 格式
 *     "分享链接|文件ID"，play 返回 {parse:0,url,header}。
 *
 * 环境变量（与原版一致）：WEB_SITE_HUBAN（站点地址，多个用 ; 分隔）、
 * DRIVE_ORDER（线路排序，默认 baidu;tianyi;quark;uc;115;xunlei;ali;123pan）。
 * 默认站点地址为原版四个地址，逐个尝试，任一返回正常页面即锁定。
 */

function pan() {
  const p = typeof globalThis !== "undefined" ? globalThis.__catvodPan : null;
  if (!p) throw new Error("网盘层未加载（src/pan 缺失）");
  return p;
}

function splitConfigList(value) {
  return String(value || "")
    .split(/[;,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

const WEB_SITES = splitConfigList(
  process.env.WEB_SITE_HUBAN ||
    "http://38.76.197.172:16969;http://154.222.27.33:20720;http://xhban.xyz:20720;http://103.45.162.207:20720;"
);
const DRIVE_ORDER = splitConfigList(
  process.env.DRIVE_ORDER || "baidu;tianyi;quark;uc;115;xunlei;ali;123pan"
).map((s) => s.toLowerCase());

let activeBase = "";

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  "Accept-Language": "zh-CN,zh;q=0.9",
};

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

function attr(tag, name) {
  // 属性顺序无关；支持双引号/单引号/无引号；(^|[\s<]) 边界避免
  // attr(tag,"src") 误匹配 data-src、attr(tag,"title") 误匹配 data-title
  const re = new RegExp("(?:^|[\\s<])" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))");
  const m = String(tag || "").match(re);
  if (!m) return "";
  return m[1] != null ? m[1] : m[2] != null ? m[2] : m[3] || "";
}

function absUrl(url, base) {
  if (!url) return "";
  url = String(url).trim().replace(/\\\//g, "/").replace(/&amp;/g, "&");
  if (url.indexOf("data:") === 0 || url.indexOf("javascript:") === 0) return "";
  if (url.indexOf("//") === 0) return "http:" + url;
  try {
    return new URL(url, base + "/").href;
  } catch (e) {
    return url;
  }
}

function isBlockedHtml(body) {
  const text = String(body || "");
  if (text.length < 200) return true;
  return /验证码|人机验证|安全验证|访问过于频繁/.test(text) && text.indexOf("module-item") === -1;
}

// 逐个站点地址尝试同一路径，返回 {body, baseUrl}；全部失败抛错并逐个记录
async function requestWithFailover(pathname) {
  const hosts = activeBase
    ? [activeBase].concat(WEB_SITES.filter((h) => h !== activeBase))
    : WEB_SITES.slice();
  const errors = [];
  for (const base of hosts) {
    const url = base.replace(/\/$/, "") + pathname;
    try {
      const resp = await pan().httpRequest({
        url: url,
        headers: Object.assign({}, HEADERS, { Referer: base + "/" }),
        timeout: 12000,
      });
      if (resp.status >= 200 && resp.status < 300 && resp.body && !isBlockedHtml(resp.body)) {
        if (activeBase !== base) {
          activeBase = base;
          console.log("[huban] 虎斑已锁定可用地址 " + base);
        }
        return { body: resp.body, baseUrl: base.replace(/\/$/, ""), url: url, status: resp.status };
      }
      errors.push(base + " HTTP " + resp.status);
      console.warn("[huban] 地址不可用 " + url + " status=" + resp.status + "，试下一个");
    } catch (e) {
      errors.push(base + " " + e.message);
      console.warn("[huban] 地址请求异常 " + url + ": " + e.message + "，试下一个");
    }
  }
  throw new Error("虎斑全部地址均不可达（" + errors.join("；") + "）");
}

// 按 class 标记切块：返回每个标记开始到下一个标记之间的 HTML 片段。
// 只匹配 class 属性里独立的该类名（module-item 不匹配 module-item-pic），
// 否则卡片会被自己的子元素截断，remarks/year 等字段拿不到。
// class 值支持双引号/单引号/无引号、类名任意顺序。
function classAttrValues(html) {
  const out = [];
  const re = /class\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const value = m[1] != null ? m[1] : m[2] != null ? m[2] : m[3] || "";
    out.push({ index: m.index, tokens: value.split(/\s+/).filter(Boolean) });
  }
  return out;
}

function countClass(html, className) {
  let n = 0;
  for (const item of classAttrValues(String(html || ""))) {
    if (item.tokens.indexOf(className) !== -1) n++;
  }
  return n;
}

function splitBlocks(html, className) {
  const starts = [];
  for (const item of classAttrValues(String(html || ""))) {
    if (item.tokens.indexOf(className) !== -1) starts.push(item.index);
  }
  const blocks = [];
  for (let i = 0; i < starts.length; i++) {
    const end = i + 1 < starts.length ? starts[i + 1] : Math.min(html.length, starts[i] + 4000);
    blocks.push(html.slice(starts[i], end));
  }
  return blocks;
}

function imgPic(imgTag, baseUrl) {
  if (!imgTag) return "";
  let pic =
    attr(imgTag, "data-src") ||
    attr(imgTag, "data-original") ||
    attr(imgTag, "data-lazy-src") ||
    attr(imgTag, "data-echo") ||
    attr(imgTag, "src");
  if (!pic) {
    const srcset = attr(imgTag, "srcset") || attr(imgTag, "data-srcset");
    if (srcset) pic = srcset.split(",")[0].trim().split(/\s+/)[0] || "";
  }
  return absUrl(pic, baseUrl);
}

function parseCard(block, baseUrl, typeId) {
  const picMatch = block.match(/module-item-pic[\s\S]*?<a\b[^>]*>/);
  const titleMatch = block.match(/<a\b[^>]*module-item-title[^>]*>/) ||
    block.match(/module-item-title[^>]*>/);
  let href = (picMatch && attr(picMatch[0], "href")) || (titleMatch && attr(titleMatch[0], "href")) || "";
  if (!href) {
    const anyDetail = block.match(/<a\b[^>]*>/g) || [];
    for (const tag of anyDetail) {
      const h = attr(tag, "href");
      if (h && isDetailHref(h)) { href = h; break; }
    }
  }
  const imgMatch = block.match(/<img\b[^>]*>/);
  const imgTag = imgMatch ? imgMatch[0] : "";
  const vodName =
    attr(imgTag, "alt") ||
    (titleMatch && attr(titleMatch[0], "title")) ||
    clean((block.match(/module-item-title[^>]*title\s*=\s*["']([^"']+)["']/) || [])[1] || "") ||
    clean((block.match(/module-item-title[^>]*>([\s\S]*?)<\//) || [])[1] || "");
  const vodPic = imgPic(imgTag, baseUrl);
  const remarks = clean((block.match(/module-item-text[^>]*>([\s\S]*?)<\//) || [])[1] || "");
  const year = clean((block.match(/module-item-caption[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/) || [])[1] || "");
  if (!href || !vodName) return null;
  return {
    vod_id: href,
    vod_name: clean(vodName),
    vod_pic: vodPic || "",
    type_id: typeId || "",
    type_name: "",
    vod_remarks: remarks,
    vod_year: year,
  };
}

// MacCMS 详情链接格式：/index.php/vod/detail/id/123.html、/vod/detail/123.html、
// /detail/id/123.html、/voddetail/123.html、/detail/123.html、detail-123.html 等
const DETAIL_HREF_RE = /(?:vod\/detail|detail\/id|voddetail|\/detail\/\d|detail-\d)/i;

function isDetailHref(href) {
  const h = String(href || "").replace(/\\\//g, "/");
  if (!h || h.charAt(0) === "#") return false;
  if (/vod\/(show|search|type|play)\b/i.test(h)) return false;
  return DETAIL_HREF_RE.test(h);
}

function countDetailLinks(html) {
  const tags = String(html || "").match(/<a\b[^>]*>/gi) || [];
  let n = 0;
  for (const tag of tags) if (isDetailHref(attr(tag, "href"))) n++;
  return n;
}

// 兜底解析：不依赖 module-item 等模板 class，全文扫描详情链接，
// 从链接标签与邻近 HTML 提取片名/封面/remarks。真实页面模板与
// fixture 不一致时靠这层出列表。
function parseCardsFallback(html, baseUrl, typeId) {
  const text = String(html || "");
  const anchors = [];
  const re = /<a\b[^>]*>/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    const href = attr(m[0], "href");
    if (href && isDetailHref(href)) {
      anchors.push({ tag: m[0], href: href, index: m.index, end: m.index + m[0].length });
    }
  }
  const list = [];
  const seen = {};
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const vodId = a.href.replace(/\\\//g, "/");
    if (seen[vodId]) continue;
    // 邻近窗口：上一详情链接之后到下一详情链接之前，并限长，
    // 避免把相邻卡片的封面/片名串进来
    const winStart = Math.max(i > 0 ? anchors[i - 1].end : 0, a.index - 1500);
    const winEnd = Math.min(i + 1 < anchors.length ? anchors[i + 1].index : text.length, a.end + 1500);
    const before = text.slice(winStart, a.index);
    const after = text.slice(a.end, winEnd);
    // 链接内层 HTML（到 </a> 为止）
    const closeIdx = after.toLowerCase().indexOf("</a>");
    const inner = closeIdx === -1 ? "" : after.slice(0, closeIdx);

    // 封面：优先链接内 img，其次窗口内离链接最近的 img
    let imgTag = (inner.match(/<img\b[^>]*>/i) || [])[0] || "";
    if (!imgTag) {
      const beforeImgs = before.match(/<img\b[^>]*>/gi) || [];
      const afterImgs = after.match(/<img\b[^>]*>/gi) || [];
      const lastBefore = beforeImgs.length ? beforeImgs[beforeImgs.length - 1] : "";
      const firstAfter = afterImgs.length ? afterImgs[0] : "";
      const distBefore = lastBefore ? before.length - before.lastIndexOf(lastBefore) : Infinity;
      const distAfter = firstAfter ? after.indexOf(firstAfter) : Infinity;
      imgTag = distBefore <= distAfter ? lastBefore : firstAfter;
    }
    // 片名：链接 title → img alt → 链接文本 → 邻近 title 类元素文本
    let vodName =
      attr(a.tag, "title") ||
      attr(imgTag, "alt") ||
      clean(inner) ||
      clean((after.match(/(?:module-item-title|video-name|vod-name|title)[^>]*>([\s\S]*?)<\//) || [])[1] || "") ||
      clean((before.match(/(?:module-item-title|video-name|vod-name)[^>]*>([\s\S]*?)<\//) || [])[1] || "");
    vodName = clean(vodName);
    if (!vodName) continue;
    const remarks =
      clean(((before + after).match(/module-item-text[^>]*>([\s\S]*?)<\//) || [])[1] || "") ||
      clean(((before + after).match(/(?:video-serial|vod-remarks|remarks)[^>]*>([\s\S]*?)<\//) || [])[1] || "");
    seen[vodId] = true;
    list.push({
      vod_id: vodId,
      vod_name: vodName,
      vod_pic: imgPic(imgTag, baseUrl) || "",
      type_id: typeId || "",
      type_name: "",
      vod_remarks: remarks === vodName ? "" : remarks,
      vod_year: "",
    });
  }
  return list;
}

// 主解析（module-item 切块）+ 兜底（详情链接扫描）；返回列表与诊断计数
function parseCardsWithStats(html, baseUrl, typeId) {
  const list = [];
  const seen = {};
  for (const block of splitBlocks(html, "module-item")) {
    const card = parseCard(block, baseUrl, typeId);
    if (card && !seen[card.vod_id]) {
      seen[card.vod_id] = true;
      list.push(card);
    }
  }
  let usedFallback = false;
  if (list.length === 0) {
    const fallback = parseCardsFallback(html, baseUrl, typeId);
    if (fallback.length > 0) {
      usedFallback = true;
      for (const card of fallback) list.push(card);
    }
  }
  return {
    list: list,
    moduleItemHits: countClass(html, "module-item"),
    detailLinkHits: countDetailLinks(html),
    usedFallback: usedFallback,
  };
}

function parseCards(html, baseUrl, typeId) {
  return parseCardsWithStats(html, baseUrl, typeId).list;
}

function logParse(label, result, stats, extra) {
  console.log(
    "[huban] " + label +
    " url=" + (result.url || result.baseUrl || "") +
    " 锁定地址=" + (result.baseUrl || "") +
    " body长度=" + String(result.body || "").length +
    " module-item命中=" + stats.moduleItemHits +
    " 详情链接命中=" + stats.detailLinkHits +
    " 列表=" + stats.list.length + "条" +
    (stats.usedFallback ? "（兜底解析）" : "") +
    (extra ? " " + extra : "")
  );
}

function lastPage(html, pattern) {
  let max = 0;
  const re = new RegExp(pattern, "g");
  let m;
  while ((m = re.exec(html)) !== null) {
    const n = parseInt(m[1], 10);
    if (n > max) max = n;
  }
  return max;
}

async function home() {
  try {
    const result = await requestWithFailover("/");
    const html = result.body;
    const classes = [];
    const seenClass = {};
    const tabRe = /<[^>]*module-tab-item[^>]*>/g;
    let m;
    while ((m = tabRe.exec(html)) !== null) {
      const typeId = attr(m[0], "data-id");
      const typeName = attr(m[0], "data-name");
      if (typeId && typeId !== "0" && typeName && !seenClass[typeId]) {
        seenClass[typeId] = true;
        classes.push({ type_id: typeId, type_name: clean(typeName) });
      }
    }
    const stats = parseCardsWithStats(html, result.baseUrl, "");
    logParse("home", result, stats, "分类=" + classes.length + "个");
    // filters 按分类占位（原版返回按分类的 filters 对象）：
    // 播放器据此知道每个分类可筛选，避免因缺 filters 不调 category
    const filters = {};
    for (const cls of classes) filters[cls.type_id] = [];
    return { class: classes, list: stats.list, filters: filters };
  } catch (e) {
    console.warn("[huban] home 失败: " + e.message);
    return { class: [], list: [], filters: {} };
  }
}

// category/search 入参兼容：CatVod {tid,pg,extend} 与原版
// {categoryId,page,filters} 两种都认；extend/filters 可能是
// 对象、JSON 字符串；筛选字段也可能平铺在 params 顶层。
function normalizeFilters(params) {
  let filters = {};
  const raw = params.extend != null ? params.extend
    : params.filters != null ? params.filters
    : params.filter != null ? params.filter
    : params.ext;
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") filters = parsed;
    } catch (e) {
      console.warn("[huban] extend/filters 不是合法 JSON，忽略: " + raw.slice(0, 80));
    }
  } else if (raw && typeof raw === "object") {
    filters = Object.assign({}, raw);
  }
  for (const key of ["area", "class", "lang", "year", "letter", "by", "sort", "tid", "id"]) {
    if (filters[key] == null && params[key] != null && key !== "tid" && key !== "id") {
      filters[key] = params[key];
    }
  }
  return filters;
}

async function category(params) {
  params = params || {};
  const categoryId = String(
    params.tid != null ? params.tid
    : params.categoryId != null ? params.categoryId
    : params.type_id != null ? params.type_id
    : params.typeId != null ? params.typeId
    : params.id != null ? params.id
    : ""
  );
  const page = parseInt(params.pg || params.page || params.pageNo || "1", 10) || 1;
  const filters = normalizeFilters(params);
  console.log("[huban] category 入参 tid=" + categoryId + " pg=" + page +
    " extend=" + JSON.stringify(filters).slice(0, 200));
  if (!categoryId) {
    console.warn("[huban] category 分类ID为空，入参键=" + Object.keys(params).join(","));
    return { list: [], page: 1, pagecount: 0, limit: 0, total: 0, filters: [] };
  }
  let url = "/index.php/vod/show";
  if (filters.area) url += "/area/" + encodeURIComponent(filters.area);
  const sortValue = filters.sort || filters.by;
  if (sortValue) url += "/by/" + encodeURIComponent(sortValue);
  if (filters.class) url += "/class/" + encodeURIComponent(filters.class);
  if (filters.lang) url += "/lang/" + encodeURIComponent(filters.lang);
  if (filters.letter) url += "/letter/" + encodeURIComponent(filters.letter);
  if (filters.year) url += "/year/" + encodeURIComponent(filters.year);
  // 筛选里的 tid/id 是子分类；无论哪种都带 page 段（原版带 tid 时
  // 丢 page，播放器传 extend 含 id 时会永远第一页，这里补齐）
  const showId = filters.tid || filters.id || categoryId;
  url += "/id/" + encodeURIComponent(showId) + "/page/" + page + ".html";
  try {
    const result = await requestWithFailover(url);
    const stats = parseCardsWithStats(result.body, result.baseUrl, categoryId);
    logParse("category", result, stats, "tid=" + categoryId + " pg=" + page);
    const pagecount = lastPage(result.body, "/page/(\\d+)\\.html") || page;
    return {
      list: stats.list, page: page, pagecount: pagecount,
      limit: stats.list.length, total: stats.list.length, filters: [],
    };
  } catch (e) {
    console.warn("[huban] category 失败 url路径=" + url + ": " + e.message);
    return { list: [], page: page, pagecount: 0, limit: 0, total: 0, filters: [] };
  }
}

async function search(params) {
  params = params || {};
  const keyword = String(params.wd || params.keyword || params.key || "").trim();
  const page = parseInt(params.pg || params.page || params.pageNo || "1", 10) || 1;
  if (!keyword) return { list: [], page: 1, pagecount: 0, total: 0 };
  const searchPath = "/index.php/vod/search/page/" + page + "/wd/" + encodeURIComponent(keyword) + ".html";
  try {
    const result = await requestWithFailover(searchPath);
    const html = result.body;
    const list = [];
    const seen = {};
    for (const block of splitBlocks(html, "module-search-item")) {
      const serial = block.match(/<a\b[^>]*class\s*=\s*["'][^"']*video-serial[^"']*["'][^>]*>/) ||
        block.match(/<a\b[^>]*video-serial[^>]*>/);
      let vodId = "";
      let vodName = "";
      let remarks = "";
      if (serial) {
        vodId = attr(serial[0], "href");
        vodName = attr(serial[0], "title");
        const after = block.slice(block.indexOf(serial[0]) + serial[0].length);
        remarks = clean((after.match(/^([\s\S]*?)<\/a>/) || [])[1] || "");
      }
      if (!vodId || !vodName) {
        const card = parseCard(block, result.baseUrl, "");
        if (card && !seen[card.vod_id]) { seen[card.vod_id] = true; list.push(card); }
        continue;
      }
      const imgMatch = block.match(/<img\b[^>]*>/);
      const vodPic = imgPic(imgMatch ? imgMatch[0] : "", result.baseUrl);
      if (!seen[vodId]) {
        seen[vodId] = true;
        list.push({
          vod_id: vodId,
          vod_name: clean(vodName),
          vod_pic: vodPic || "",
          type_id: "",
          type_name: "",
          vod_remarks: remarks,
        });
      }
    }
    let usedFallback = false;
    if (list.length === 0) {
      const fallback = parseCardsFallback(html, result.baseUrl, "");
      if (fallback.length > 0) {
        usedFallback = true;
        for (const card of fallback) list.push(card);
      }
    }
    logParse("search", result, {
      list: list,
      moduleItemHits: countClass(html, "module-search-item"),
      detailLinkHits: countDetailLinks(html),
      usedFallback: usedFallback,
    }, "wd=" + keyword + " pg=" + page + "（module-item命中实为module-search-item）");
    const pagecount = lastPage(html, "/page/(\\d+)/wd/") || page;
    return { list: list, page: page, pagecount: pagecount, total: list.length };
  } catch (e) {
    console.warn("[huban] search 失败 url路径=" + searchPath + ": " + e.message);
    return { list: [], page: page, pagecount: 0, total: 0 };
  }
}

// ---------------------------------------------------------------------------
// 详情：解析基础信息 + 网盘链接，网盘层列文件生成多线路
// ---------------------------------------------------------------------------

const PAN_URL_RE =
  /https?:\/\/(?:pan\.quark\.cn|drive\.uc\.cn|fast\.uc\.cn|pan\.baidu\.com|yun\.baidu\.com|www\.115\.com|115\.com|cloud\.189\.cn|pan\.xunlei\.com|123pan\.com|123684\.com|123865\.com|alipan\.com|aliyundrive\.com)\/[^\s"'<>\\]+/gi;

function extractPanUrls(html) {
  const urls = [];
  const seen = {};
  function push(raw) {
    const url = clean(raw).replace(/&amp;/g, "&").replace(/[，。；、）)]+$/, "");
    if (url && /^https?:\/\//.test(url) && !seen[url]) {
      seen[url] = true;
      urls.push(url);
    }
  }
  // 原版规则：.module-row-info 里的 <p> 文本就是分享链接
  for (const block of splitBlocks(html, "module-row-info")) {
    const p = block.match(/<p[^>]*>([\s\S]*?)<\/p>/);
    if (p) push(p[1]);
  }
  if (urls.length === 0) {
    // 兜底：全文找网盘分享链接
    let m;
    const re = new RegExp(PAN_URL_RE.source, "gi");
    while ((m = re.exec(html)) !== null) push(m[0]);
  }
  return urls;
}

function parseVodBaseInfo(html, baseUrl) {
  const vodName = clean((html.match(/page-title[^>]*>([\s\S]*?)<\//) || [])[1] || "");
  let vodPic = "";
  const mobilePlay = html.match(/mobile-play[\s\S]{0,2000}/);
  const scope = mobilePlay ? mobilePlay[0] : html;
  const imgMatch = scope.match(/<img\b[^>]*lazyload[^>]*>/) || scope.match(/<img\b[^>]*>/);
  if (imgMatch) {
    vodPic = absUrl(attr(imgMatch[0], "data-src") || attr(imgMatch[0], "src"), baseUrl);
  }
  let vodDirector = "";
  let vodActor = "";
  let vodContent = "";
  const itemRe = /video-info-itemtitle[^>]*>([\s\S]*?)<\/[^>]+>([\s\S]{0,3000}?)(?=video-info-itemtitle|$)/g;
  let m;
  while ((m = itemRe.exec(html)) !== null) {
    const key = clean(m[1]);
    const valueHtml = m[2] || "";
    const links = [];
    const linkRe = /<a\b[^>]*>([\s\S]*?)<\/a>/g;
    let lm;
    while ((lm = linkRe.exec(valueHtml)) !== null) {
      const t = clean(lm[1]);
      if (t) links.push(t);
    }
    if (key.indexOf("剧情") !== -1) {
      vodContent = clean((valueHtml.match(/<p[^>]*>([\s\S]*?)<\/p>/) || [])[1] || valueHtml);
    } else if (key.indexOf("导演") !== -1) {
      vodDirector = links.join(", ");
    } else if (key.indexOf("主演") !== -1) {
      vodActor = links.join(", ");
    }
  }
  return { vodName: vodName, vodPic: vodPic, vodDirector: vodDirector, vodActor: vodActor, vodContent: vodContent };
}

const VIDEO_EXTS = [".mp4", ".mkv", ".avi", ".flv", ".mov", ".wmv", ".m3u8", ".ts", ".webm", ".m4v", ".rmvb"];

function isVideoFile(file) {
  if (!file || !file.file_name) return false;
  const name = String(file.file_name).toLowerCase();
  for (const ext of VIDEO_EXTS) if (name.endsWith(ext)) return true;
  const fmt = String(file.format_type || "").toLowerCase();
  return fmt.indexOf("video") !== -1 || fmt.indexOf("mpeg") !== -1 || fmt.indexOf("h264") !== -1;
}

async function getAllVideoFiles(shareURL, files, depth) {
  if (!Array.isArray(files) || depth > 6) return [];
  const out = [];
  for (const file of files) {
    if (file.file && isVideoFile(file)) {
      out.push(file);
    } else if (file.dir) {
      try {
        const sub = await pan().getDriveFileList(shareURL, file.fid);
        const nested = await getAllVideoFiles(shareURL, sub.files || [], depth + 1);
        for (const f of nested) out.push(f);
      } catch (e) {
        console.warn("[huban] 子目录列文件失败 " + (file.name || file.fid) + ": " + e.message);
      }
    }
  }
  return out;
}

function formatFileSize(size) {
  if (!size || size <= 0) return "";
  const units = ["B", "K", "M", "G", "T", "P"];
  let value = Number(size);
  let exp = 0;
  while (value >= 1024 && exp < units.length - 1) {
    value /= 1024;
    exp++;
  }
  return (value === Math.floor(value) ? String(Math.floor(value)) : value.toFixed(2)) + units[exp];
}

function sanitizeEpisodeName(name) {
  // vod_play_url 用 $ 分隔集名与 playId、# 分隔集，集名里不能有这两个字符
  return String(name || "").replace(/[$#]/g, " ").replace(/\s+/g, " ").trim() || "正片";
}

function inferDriveTypeFromName(name) {
  const raw = String(name || "").toLowerCase();
  if (raw.indexOf("百度") !== -1) return "baidu";
  if (raw.indexOf("天翼") !== -1) return "tianyi";
  if (raw.indexOf("夸克") !== -1) return "quark";
  if (raw.indexOf("uc") !== -1) return "uc";
  if (raw.indexOf("115") !== -1) return "115";
  if (raw.indexOf("迅雷") !== -1) return "xunlei";
  if (raw.indexOf("阿里") !== -1) return "ali";
  if (raw.indexOf("123") !== -1) return "123pan";
  return raw;
}

function detailPath(ids) {
  const raw = String(ids || "").trim();
  if (!raw) return "";
  if (/^\d+$/.test(raw)) return "/index.php/vod/detail/id/" + raw + ".html";
  if (/^https?:\/\//.test(raw)) {
    try {
      const u = new URL(raw);
      return u.pathname + u.search;
    } catch (e) {
      return raw;
    }
  }
  return raw.charAt(0) === "/" ? raw : "/" + raw;
}

async function detail(params) {
  const videoId = String(params.ids || params.videoId || params.id || "");
  const pathname = detailPath(videoId.split(",")[0]);
  if (!pathname) return { list: [] };
  let page;
  try {
    page = await requestWithFailover(pathname);
  } catch (e) {
    console.warn("[huban] detail 页面失败: " + e.message);
    return { list: [] };
  }
  const base = parseVodBaseInfo(page.body, page.baseUrl);
  const panUrls = extractPanUrls(page.body);
  console.log("[huban] detail " + pathname + " 网盘链接 " + panUrls.length + " 个");

  // 同类型多个分享时线路名加序号（夸克1/夸克2），与原版一致
  const typeCounts = {};
  for (const url of panUrls) {
    const t = pan().detectDriveType(url).displayName;
    typeCounts[t] = (typeCounts[t] || 0) + 1;
  }
  const typeIndex = {};

  const lines = []; // {name, driveType, episodes:["集名$playId"]}
  for (const shareURL of panUrls) {
    const info = pan().detectDriveType(shareURL);
    let displayName = info.displayName;
    if (typeCounts[displayName] > 1) {
      typeIndex[displayName] = (typeIndex[displayName] || 0) + 1;
      displayName = displayName + typeIndex[displayName];
    }
    if (!info.supported) {
      lines.push({
        name: displayName + "-未支持",
        driveType: info.type,
        episodes: [sanitizeEpisodeName(info.displayName + "网盘暂未支持（目前支持夸克/UC/百度）") + "$" + shareURL + "|__unsupported__"],
      });
      continue;
    }
    try {
      const root = await pan().getDriveFileList(shareURL, "0");
      const videos = await getAllVideoFiles(shareURL, root.files || [], 0);
      if (videos.length === 0) {
        lines.push({
          name: displayName,
          driveType: info.type,
          episodes: [sanitizeEpisodeName("分享内未找到视频文件") + "$" + shareURL + "|__empty__"],
        });
        continue;
      }
      videos.sort((a, b) => String(a.file_name).localeCompare(String(b.file_name), "zh-CN"));
      const episodes = videos.map((file) => {
        const size = formatFileSize(file.size);
        const epName = sanitizeEpisodeName((size ? "[" + size + "] " : "") + file.file_name);
        return epName + "$" + shareURL + "|" + file.fid;
      });
      lines.push({ name: displayName, driveType: info.type, episodes: episodes });
    } catch (e) {
      // 无凭据/分享失效：给提示线路，点进去 play 会返回可读错误
      const needLogin = !pan().hasCredential(info.type);
      const tip = needLogin
        ? info.displayName + "未登录，请到 /website 扫码登录" + info.displayName
        : info.displayName + "打开失败：" + e.message;
      console.warn("[huban] detail 网盘处理失败 " + shareURL + ": " + e.message);
      lines.push({
        name: displayName + (needLogin ? "-未登录" : "-失败"),
        driveType: info.type,
        episodes: [sanitizeEpisodeName(tip) + "$" + shareURL + "|__login__"],
      });
    }
  }

  lines.sort((a, b) => {
    const ai = DRIVE_ORDER.indexOf(inferDriveTypeFromName(a.name));
    const bi = DRIVE_ORDER.indexOf(inferDriveTypeFromName(b.name));
    return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
  });

  return {
    list: [{
      vod_id: videoId,
      vod_name: base.vodName,
      vod_pic: base.vodPic,
      vod_year: "",
      vod_director: base.vodDirector,
      vod_actor: base.vodActor,
      vod_content: base.vodContent || ("网盘资源，共" + panUrls.length + "个网盘链接"),
      vod_remarks: panUrls.length ? panUrls.length + "个网盘链接" : "",
      vod_play_from: lines.map((l) => l.name).join("$$$"),
      vod_play_url: lines.map((l) => l.episodes.join("#")).join("$$$"),
    }],
  };
}

async function play(params) {
  const playId = String(params.id || params.playId || "");
  const flag = String(params.flag || "");
  const parts = playId.split("|");
  const shareURL = parts[0] || "";
  const fid = parts[1] || "";
  function fail(message) {
    console.warn("[huban] play 失败: " + message);
    return { parse: 0, url: "", header: {}, error: message, msg: message };
  }
  if (!shareURL || !fid) return fail("播放参数格式错误，应为 分享链接|文件ID");
  if (fid === "__unsupported__") {
    const info = pan().detectDriveType(shareURL);
    return fail(info.displayName + "网盘暂未支持（目前支持夸克/UC/百度）");
  }
  if (fid === "__login__" || fid === "__empty__") {
    const info = pan().detectDriveType(shareURL);
    if (info.supported && !pan().hasCredential(info.type)) {
      return fail(info.displayName + "未登录，请打开播放器同网段的 /website 页面扫码登录" +
        info.displayName + "后，重新打开详情页播放");
    }
    return fail("该分享暂无可播放文件或打开失败，请重新打开详情页");
  }
  try {
    const info = await pan().getDriveVideoPlayInfo(shareURL, fid, flag);
    return { parse: 0, url: info.directUrl || (info.url[0] && info.url[0].url) || "", header: info.header || {} };
  } catch (e) {
    return fail(e.message);
  }
}

module.exports = {
  meta: { key: "huban", name: "虎斑", type: 3, searchable: true, quickSearch: true, filterable: true },
  async init() { return {}; },
  home: home,
  category: category,
  detail: detail,
  search: search,
  play: play,
};
  return module.exports;
})());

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

// ==================== 站点：panconfig.js ====================
registerSite((() => {
  const module = { exports: {} };
  const exports = module.exports;
/**
 * 网盘配置（播放器内站点，key=baseset）：不依赖 /website 网页，
 * 在 MiraPlay 里直接扫码登录夸克 / UC / 百度。
 *
 * 为什么需要它：iOS 上切到 Safari 打开 /website 时播放器会被
 * 系统挂起、服务停掉，配置页打不开。做成站点后全程在播放器内：
 *   home   三个网盘及登录状态
 *   detail 未登录时 vod_pic 就是扫码二维码（本机 /pan/qr.png
 *          现场生成，百度官方图经 /pan/qrimg.png 合成；均带大
 *          白边并上移，适配播放器封面裁切与底部渐变遮罩）
 *   play   「扫码后点我确认」触发一次 poll 并把结果用 msg 返回；
 *          「刷新二维码」提示重新进入详情；已登录时可重新扫码/清除
 * 与 /website 共用同一套网盘层（src/pan）与凭据存储，任一处
 * 登录另一处即生效。手动填 Cookie 仍需 /website 或 index.config.js。
 * quickSearch 关闭：配置项不该污染播放器聚合搜索结果。
 */

const TYPES = ["quark", "uc", "baidu"];
const APP_NAMES = { quark: "夸克网盘 App", uc: "UC 浏览器 App", baidu: "百度网盘 App" };

// 当前扫码任务：type -> {taskId, qrContent, qrImage, createdAt}
// detail 每次进入都新建任务（旧二维码作废），play 确认时 poll 它。
const loginState = {};
// 已登录时点「重新扫码」后置位，下次进 detail 强制显示二维码
const forceQr = {};

function pan() {
  const p = typeof globalThis !== "undefined" ? globalThis.__catvodPan : null;
  if (!p) throw new Error("网盘层未加载（src/pan 缺失）");
  return p;
}

function statusText(check) {
  if (!check.configured) return "未登录";
  if (check.valid === true) return "已登录";
  if (check.valid === false) return "已配置但无效";
  return "已配置（状态未知）";
}

async function checkAll() {
  const p = pan();
  const results = await Promise.all(TYPES.map((type) =>
    p.checkCredential(type).catch((e) => ({
      type: type, name: p.DRIVE_NAMES[type], configured: p.hasCredential(type),
      valid: null, message: "检查失败: " + e.message,
    }))
  ));
  const byType = {};
  for (const r of results) byType[r.type] = r;
  return byType;
}

function listItem(check) {
  const text = statusText(check);
  return {
    vod_id: check.type,
    vod_name: check.name + "网盘（" + text + "）",
    vod_pic: "",
    vod_remarks: text + (check.configured && check.message ? " · " + check.message : ""),
  };
}

async function home() {
  const byType = await checkAll();
  return {
    class: [{ type_id: "panconfig", type_name: "网盘配置" }],
    list: TYPES.map((type) => listItem(byType[type])),
  };
}

async function category(params) {
  const byType = await checkAll();
  return {
    page: Number(params.pg || 1),
    pagecount: 1,
    limit: 20,
    total: TYPES.length,
    list: TYPES.map((type) => listItem(byType[type])),
  };
}

// vod_pic 本机二维码地址：端口取 server 实际监听值
// （globalThis.__catvodPort），拿不到再从请求 baseUrl 解析，
// 最后才退到环境变量/9988。二维码内容只经 127.0.0.1 回环。
function localPort(context) {
  let port = typeof globalThis !== "undefined" ? globalThis.__catvodPort : null;
  if (!port && context && context.baseUrl) {
    const m = String(context.baseUrl).match(/:(\d+)\/?$/);
    if (m) port = Number(m[1]);
  }
  if (!port) port = Number(process.env.PORT || 9988);
  return port;
}

function qrPicUrl(qrContent, context) {
  return "http://127.0.0.1:" + localPort(context) +
    "/pan/qr.png?data=" + encodeURIComponent(qrContent);
}

// 百度只有官方二维码图片 URL：经本机 /pan/qrimg.png 合成带大
// 白边的封面画布再当 vod_pic，原图直贴会被播放器裁切扫不了。
function qrImagePicUrl(qrImage, context) {
  return "http://127.0.0.1:" + localPort(context) +
    "/pan/qrimg.png?src=" + encodeURIComponent(qrImage);
}

async function detail(params, context) {
  const type = String(params.ids || params.id || "").split(",")[0].trim();
  if (TYPES.indexOf(type) === -1) return { list: [] };
  const p = pan();
  const name = p.DRIVE_NAMES[type];
  const check = await p.checkCredential(type).catch((e) => ({
    type: type, name: name, configured: p.hasCredential(type),
    valid: null, message: "检查失败: " + e.message,
  }));
  const loggedIn = check.configured && check.valid === true;

  if (loggedIn && !forceQr[type]) {
    return {
      list: [{
        vod_id: type,
        vod_name: name + "网盘（已登录）",
        vod_pic: "",
        vod_remarks: "已登录",
        vod_content:
          name + "网盘已登录：" + (check.message || "有效") +
          "（凭据来源 " + (check.source || "-") + "）。\n" +
          "虎斑等网盘站点可直接点播" + name + "线路。\n" +
          "换账号点「重新扫码」，然后返回重新进入本页扫新二维码；" +
          "退出登录点「清除凭据」。",
        vod_play_from: "账号管理",
        vod_play_url:
          "重新扫码$" + type + "|relogin" +
          "#清除凭据$" + type + "|clear",
      }],
    };
  }

  // 未登录 / 已配置但无效 / 强制重新扫码：新建扫码任务，封面即二维码
  let task;
  try {
    task = await p.startLogin(type);
  } catch (e) {
    return {
      list: [{
        vod_id: type,
        vod_name: name + "网盘（扫码任务创建失败）",
        vod_pic: "",
        vod_remarks: statusText(check),
        vod_content:
          "创建" + name + "扫码任务失败：" + e.message + "\n" +
          "请检查播放设备网络后点「刷新二维码」，或返回重新进入本页重试；" +
          "也可以用同网段浏览器打开 /website 配置页扫码或填 Cookie。",
        vod_play_from: "扫码登录",
        vod_play_url: "刷新二维码$" + type + "|refresh",
      }],
    };
  }
  loginState[type] = {
    taskId: task.taskId,
    qrContent: task.qrContent || "",
    qrImage: task.qrImage || "",
    createdAt: Date.now(),
  };
  const pic = task.qrImage ? qrImagePicUrl(task.qrImage, context) : qrPicUrl(task.qrContent, context);
  const stateLine = check.configured
    ? "当前状态：" + statusText(check) + "（" + (check.message || "") + "），重新扫码可覆盖旧凭据。"
    : "当前状态：未登录。";
  return {
    list: [{
      vod_id: type,
      vod_name: name + "网盘扫码登录",
      vod_pic: pic,
      vod_remarks: statusText(check),
      vod_content:
        stateLine + "\n" +
        "1. 用" + APP_NAMES[type] + "扫描本页封面二维码并确认登录；\n" +
        "2. 扫完点下面「扫码后点我确认」，提示登录成功即完成；\n" +
        "3. 二维码 5 分钟过期，过期或扫不上点「刷新二维码」后返回重新进入本页。\n" +
        "封面二维码由本机服务现场生成，不经第三方。",
      vod_play_from: "扫码登录",
      vod_play_url:
        "扫码后点我确认$" + type + "|confirm" +
        "#刷新二维码$" + type + "|refresh",
    }],
  };
}

function feedback(message) {
  // 与虎斑 play 失败返回同形状：播放器会把 msg/error 展示给用户，
  // 不返回假视频地址糊弄。
  return { parse: 0, url: "", header: {}, error: message, msg: message };
}

async function play(params) {
  const playId = String(params.id || params.playId || "");
  const parts = playId.split("|");
  const type = parts[0] || "";
  const action = parts[1] || "";
  if (TYPES.indexOf(type) === -1) return feedback("配置参数错误，未知网盘: " + type);
  const p = pan();
  const name = p.DRIVE_NAMES[type];

  if (action === "refresh") {
    delete loginState[type];
    return feedback("请返回上一页，重新进入「" + name + "网盘」详情，封面会换成新的二维码");
  }
  if (action === "relogin") {
    forceQr[type] = true;
    delete loginState[type];
    return feedback("已切换到重新扫码，请返回上一页，重新进入「" + name + "网盘」详情扫新二维码");
  }
  if (action === "clear") {
    p.setCredential(type, "");
    delete loginState[type];
    delete forceQr[type];
    return feedback(name + "凭据已清除，返回重新进入详情可重新扫码登录");
  }
  if (action === "confirm") {
    const state = loginState[type];
    if (!state || !state.taskId) {
      return feedback("没有进行中的扫码任务，请返回重新进入「" + name + "网盘」详情生成二维码");
    }
    let result;
    try {
      result = await p.pollLogin(state.taskId);
    } catch (e) {
      return feedback(name + "扫码确认失败：" + e.message + "，请返回重新进入详情刷新二维码");
    }
    if (result.status === "success") {
      delete loginState[type];
      delete forceQr[type];
      return feedback(result.message + "。返回重新进入详情可看状态，虎斑" + name + "线路可直接点播");
    }
    if (result.status === "expired") {
      delete loginState[type];
      return feedback(name + "二维码已过期，请返回重新进入详情生成新二维码");
    }
    // waiting：未扫码或已扫待确认，如实提示再点一次
    return feedback(result.message + "。扫码并在手机上确认后，再点一次「扫码后点我确认」");
  }
  return feedback("配置参数错误，未知操作: " + action);
}

async function search(params) {
  const wd = String(params.wd || "").trim().toLowerCase();
  const byType = await checkAll();
  const list = TYPES
    .filter((type) => {
      if (!wd) return true;
      const name = pan().DRIVE_NAMES[type];
      return type.indexOf(wd) !== -1 || name.indexOf(wd) !== -1 ||
        "网盘配置".indexOf(wd) !== -1 || "扫码登录".indexOf(wd) !== -1;
    })
    .map((type) => listItem(byType[type]));
  return { page: Number(params.pg || 1), pagecount: 1, total: list.length, list: list };
}

module.exports = {
  meta: {
    key: "baseset",
    name: "网盘配置",
    type: 3,
    searchable: true,
    quickSearch: false,
    filterable: false,
  },
  async init() { return {}; },
  home: home,
  category: category,
  detail: detail,
  search: search,
  play: play,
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

  // 网盘配置页与 API（/website、/website/api/*）：扫码登录、填 Cookie、
  // 状态检查。页面能改凭据，只应在本机/局域网访问，勿暴露公网。
  if (url.pathname === "/website" || url.pathname.indexOf("/website/") === 0) {
    const panLayer = typeof globalThis !== "undefined" ? globalThis.__catvodPan : null;
    if (panLayer && typeof panLayer.handleWebsite === "function") {
      const handled = await panLayer.handleWebsite(req, res, url, { sendJson: sendJson, readBody: readBody });
      if (handled) return;
    }
    return sendJson(res, 404, { error: "website not available" });
  }

  // 本机二维码图片（播放器内网盘配置站点的 vod_pic）：登录二维码
  // 内容等同令牌，只在本机生成、禁缓存，勿把端口暴露公网。
  if (req.method === "GET" && url.pathname === "/pan/qr.svg") {
    const panLayer = typeof globalThis !== "undefined" ? globalThis.__catvodPan : null;
    if (panLayer && typeof panLayer.handleQr === "function") {
      const handled = panLayer.handleQr(req, res, url, { sendJson: sendJson });
      if (handled) return;
    }
    return sendJson(res, 404, { error: "qr not available" });
  }
  // 二维码 PNG（封面默认；大画布 SVG 在 MiraPlay 不显示，真机验证）
  if (req.method === "GET" && url.pathname === "/pan/qr.png") {
    const panLayer = typeof globalThis !== "undefined" ? globalThis.__catvodPan : null;
    if (panLayer && typeof panLayer.handleQrPng === "function") {
      const handled = panLayer.handleQrPng(req, res, url, { sendJson: sendJson });
      if (handled) return;
    }
    return sendJson(res, 404, { error: "qr not available" });
  }
  // 官方二维码图（百度）合成带白边的封面 PNG，避免原图被裁切
  if (req.method === "GET" && url.pathname === "/pan/qrimg.png") {
    const panLayer = typeof globalThis !== "undefined" ? globalThis.__catvodPan : null;
    if (panLayer && typeof panLayer.handleQrImagePng === "function") {
      const handled = await panLayer.handleQrImagePng(req, res, url, { sendJson: sendJson });
      if (handled) return;
    }
    return sendJson(res, 404, { error: "qr not available" });
  }
  // 官方二维码图（百度）包装成带白边的封面画布，避免原图被裁切
  if (req.method === "GET" && url.pathname === "/pan/qrimg.svg") {
    const panLayer = typeof globalThis !== "undefined" ? globalThis.__catvodPan : null;
    if (panLayer && typeof panLayer.handleQrImage === "function") {
      const handled = await panLayer.handleQrImage(req, res, url, { sendJson: sendJson });
      if (handled) return;
    }
    return sendJson(res, 404, { error: "qr not available" });
  }

  // 网盘本地代理：play 注册的直链经本机流式转发（带 UA/Referer/
  // Cookie、转发 Range、跟随跳转），id 随机且过期失效，
  // 只允许已注册 id，不是任意 URL 开放代理。
  if ((req.method === "GET" || req.method === "HEAD") &&
      url.pathname.indexOf("/pan/proxy/") === 0) {
    const panLayer = typeof globalThis !== "undefined" ? globalThis.__catvodPan : null;
    if (panLayer && typeof panLayer.handlePanProxy === "function") {
      const handled = panLayer.handlePanProxy(req, res, url, { sendJson: sendJson });
      if (handled) return;
    }
    return sendJson(res, 404, { error: "proxy not available" });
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
      // 共享实际监听端口：网盘配置站点拼 vod_pic 本机地址时用
      if (addr && addr.port) globalThis.__catvodPort = addr.port;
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
