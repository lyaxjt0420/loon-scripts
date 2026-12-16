// 星星充电 签到与星积分任务 —— Loon 版（由 QX 脚本迁移，业务逻辑不变）
// 原作者：TG@ZenMoFiShi（https://github.com/ZenmoFeiShi/Qx）；本文件仅做 Loon 适配。
// 适配：lyaxjt0420
//
// ===== Loon 插件配置（可直接导入 xxcd.plugin）=====
// [Script]
// # 凭证抓取：打开星星充电小程序「星积分」页时自动保存 CK
// http-request ^https:\/\/gateway\.(sccncdn\.com|starcharge\.com)\/apph5\/.* script-path=xxcd.js, requires-body=false, tag=星星充电CK
// # 每日任务：签到 + 充电奖励 + 新客任务 + 用户任务领取
// cron "50 8 * * *" script-path=xxcd.js, tag=星星充电签到与任务, enabled=true
//
// [MITM]
// hostname = gateway.starcharge.com, gateway.sccncdn.com
//
// 说明：签名/加解密全部本地运算，不依赖联网算签；CK 有效期从 JWT 读取，剩余不足会提示刷新。
// 用法：Loon 开启 MITM 并装好证书 → 打开对应小程序一次完成抓取 → 收到「CK 已保存」通知即可定时跑。
//

const XXCD_NAME = "星星充电";
const XXCD_AUTH_KEY = "xxcd_qx_auth_v1";
const XXCD_SM2_PUB = "04BF7E8F5399634458895E49D71CD042C32BA22773EC929DCD8E9228BDF877F0929AAE8B12B7FCDF25D2BF63517CD23AC2737A9C78958BB0849C767DE4FC1A29CA";
const XXCD_HOSTS = ["https://gateway.starcharge.com", "https://gateway.sccncdn.com"];
const XXCD_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x1800512c) NetType/WIFI Language/zh_CN miniProgram/wxb8e2ba3a621b447d";

// ==================== Loon 适配层 ====================
const XXCD_REQ_TIMEOUT = 20000;
let xxcdFinished = false;

function xxcdDone() {
  if (xxcdFinished) return;
  xxcdFinished = true;
  try { $done(); } catch (e) { }
}

function xxcdMask(id) {
  const s = String(id || "").trim();
  if (!s) return "未知账号";
  if (/^\d{11}$/.test(s)) return s.slice(0, 3) + "******" + s.slice(9);
  if (/^\d{4,}$/.test(s)) return s.slice(0, 3) + "****" + s.slice(-2);
  if (s.length > 10) return s.slice(0, 4) + "****" + s.slice(-3);
  return s;
}

function xxcdSay(acct, msg) {
  if (acct) console.log("[INFO] [" + acct + "] " + msg);
  else console.log("[INFO] " + msg);
}

function xxcdWarn(msg) {
  console.log("[WARN] " + msg);
}

function xxcdNotify(sub, body) {
  try { $notification.post(XXCD_NAME, String(sub || ""), String(body || "")); } catch (e) { }
}

function xxcdStoreRead(key) {
  try { return $persistentStore.read(key) || ""; } catch (e) { return ""; }
}

function xxcdStoreWrite(value, key) {
  try { return $persistentStore.write(value, key); } catch (e) { return false; }
}

// Loon 的 $httpClient 是回调式，这里统一包成 Promise，并带超时
function xxcdHttp(method, opt, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error("请求超时 " + Math.round((timeoutMs || XXCD_REQ_TIMEOUT) / 1000) + "s"));
    }, timeoutMs || XXCD_REQ_TIMEOUT);
    const cb = (err, resp, body) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) return reject(new Error(String(err)));
      resolve({
        statusCode: Number((resp && (resp.status || resp.statusCode)) || 0),
        headers: (resp && resp.headers) || {},
        body: body === undefined || body === null ? "" : String(body)
      });
    };
    try {
      if (String(method).toUpperCase() === "POST") $httpClient.post(opt, cb);
      else $httpClient.get(opt, cb);
    } catch (e) {
      if (!settled) { settled = true; clearTimeout(timer); reject(new Error(String(e))); }
    }
  });
}
// =====================================================


function xxcdUtf8(str) {
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const c2 = str.charCodeAt(i + 1);
      if (c2 >= 0xdc00 && c2 <= 0xdfff) {
        c = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        i++;
      }
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) {
      out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    } else if (c < 0x10000) {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    } else {
      out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
  }
  return out;
}

function xxcdBytesToHex(arr) {
  let s = "";
  for (let i = 0; i < arr.length; i++) {
    const b = arr[i] & 255;
    s += (b < 16 ? "0" : "") + b.toString(16);
  }
  return s;
}

function xxcdHexToBytes(hex) {
  const out = [];
  let h = hex.length % 2 ? "0" + hex : hex;
  for (let i = 0; i < h.length; i += 2) out.push(parseInt(h.substr(i, 2), 16));
  return out;
}

function xxcdMd5(input) {
  const msg = typeof input === "string" ? xxcdUtf8(input) : input.slice();
  const len = msg.length;
  const bitLen = len * 8;
  const padLen = (56 - ((len + 1) % 64) + 64) % 64;
  const bytes = msg.concat([0x80], new Array(padLen).fill(0));
  const lo = bitLen >>> 0;
  const hi = Math.floor(bitLen / 4294967296) >>> 0;
  bytes.push(lo & 255, (lo >>> 8) & 255, (lo >>> 16) & 255, (lo >>> 24) & 255, hi & 255, (hi >>> 8) & 255, (hi >>> 16) & 255, (hi >>> 24) & 255);
  if (!xxcdMd5.K) {
    xxcdMd5.K = [];
    for (let i = 0; i < 64; i++) xxcdMd5.K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
  }
  const K = xxcdMd5.K;
  const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (let off = 0; off < bytes.length; off += 64) {
    const M = new Array(16);
    for (let j = 0; j < 16; j++) {
      const p = off + j * 4;
      M[j] = (bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16) | (bytes[p + 3] << 24)) >>> 0;
    }
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      const F2 = (F + A + K[i] + M[g]) >>> 0;
      const sh = S[i];
      const tmp = D;
      D = C;
      C = B;
      B = (B + (((F2 << sh) | (F2 >>> (32 - sh))) >>> 0)) >>> 0;
      A = tmp;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }
  let hex = "";
  const vals = [a0, b0, c0, d0];
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const b = (vals[i] >>> (j * 8)) & 255;
      hex += (b < 16 ? "0" : "") + b.toString(16);
    }
  }
  return hex;
}

function xxcdSm3(input) {
  const msg = typeof input === "string" ? xxcdUtf8(input) : input.slice();
  const len = msg.length;
  const bitLen = len * 8;
  const padLen = (56 - ((len + 1) % 64) + 64) % 64;
  const bytes = msg.concat([0x80], new Array(padLen).fill(0));
  const hi = Math.floor(bitLen / 4294967296) >>> 0;
  const lo = bitLen >>> 0;
  bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255, (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
  const V = [0x7380166f, 0x4914b2b9, 0x172442d7, 0xda8a0600, 0xa96f30bc, 0x163138aa, 0xe38dee4d, 0xb0fb0e4e];
  const rotl = (x, n) => {
    n %= 32;
    return n === 0 ? x >>> 0 : (((x << n) | (x >>> (32 - n))) >>> 0);
  };
  const P0 = x => (x ^ rotl(x, 9) ^ rotl(x, 17)) >>> 0;
  const P1 = x => (x ^ rotl(x, 15) ^ rotl(x, 23)) >>> 0;
  const W = new Array(68);
  const W1 = new Array(64);
  for (let off = 0; off < bytes.length; off += 64) {
    for (let j = 0; j < 16; j++) {
      const p = off + j * 4;
      W[j] = ((bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]) >>> 0;
    }
    for (let j = 16; j < 68; j++) {
      W[j] = (P1((W[j - 16] ^ W[j - 9] ^ rotl(W[j - 3], 15)) >>> 0) ^ rotl(W[j - 13], 7) ^ W[j - 6]) >>> 0;
    }
    for (let j = 0; j < 64; j++) W1[j] = (W[j] ^ W[j + 4]) >>> 0;
    let A = V[0], B = V[1], C = V[2], D = V[3], E = V[4], F = V[5], G = V[6], H = V[7];
    for (let j = 0; j < 64; j++) {
      const T = j < 16 ? 0x79cc4519 : 0x7a879d8a;
      const SS1 = rotl((rotl(A, 12) + E + rotl(T, j)) >>> 0, 7);
      const SS2 = (SS1 ^ rotl(A, 12)) >>> 0;
      const FF = j < 16 ? (A ^ B ^ C) >>> 0 : ((A & B) | (A & C) | (B & C)) >>> 0;
      const GG = j < 16 ? (E ^ F ^ G) >>> 0 : ((E & F) | (~E & G)) >>> 0;
      const TT1 = (FF + D + SS2 + W1[j]) >>> 0;
      const TT2 = (GG + H + SS1 + W[j]) >>> 0;
      D = C;
      C = rotl(B, 9);
      B = A;
      A = TT1;
      H = G;
      G = rotl(F, 19);
      F = E;
      E = P0(TT2);
    }
    V[0] = (V[0] ^ A) >>> 0;
    V[1] = (V[1] ^ B) >>> 0;
    V[2] = (V[2] ^ C) >>> 0;
    V[3] = (V[3] ^ D) >>> 0;
    V[4] = (V[4] ^ E) >>> 0;
    V[5] = (V[5] ^ F) >>> 0;
    V[6] = (V[6] ^ G) >>> 0;
    V[7] = (V[7] ^ H) >>> 0;
  }
  const out = [];
  for (let i = 0; i < 8; i++) {
    out.push((V[i] >>> 24) & 255, (V[i] >>> 16) & 255, (V[i] >>> 8) & 255, V[i] & 255);
  }
  return out;
}

const XXCD_SM2 = (function () {
  const P = 0xFFFFFFFEFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF00000000FFFFFFFFFFFFFFFFn;
  const A = 0xFFFFFFFEFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF00000000FFFFFFFFFFFFFFFCn;
  const N = 0xFFFFFFFEFFFFFFFFFFFFFFFFFFFFFFFF7203DF6B21C6052B53BBF40939D54123n;
  const GX = 0x32C4AE2C1F1981195F9904466A39C9948FE30BBFF2660BE1715A4589334C74C7n;
  const GY = 0xBC3736A2F4F6779C59BDCEE36B692153D0A9877CC62A474002DF32E52139F0A0n;
  const mod = x => {
    const r = x % P;
    return r >= 0n ? r : r + P;
  };
  function inv(a) {
    let t = 0n, newt = 1n, r = P, newr = mod(a);
    while (newr !== 0n) {
      const q = r / newr;
      const nt = t - q * newt;
      t = newt;
      newt = nt;
      const nr = r - q * newr;
      r = newr;
      newr = nr;
    }
    if (r !== 1n) throw new Error("sm2 inverse");
    return t < 0n ? t + P : t;
  }
  const INF = { x: 0n, y: 1n, z: 0n };
  function jDouble(pt) {
    if (pt.z === 0n || pt.y === 0n) return INF;
    const X = pt.x, Y = pt.y, Z = pt.z;
    const Y2 = mod(Y * Y);
    const S = mod(4n * X * Y2);
    const Z2 = mod(Z * Z);
    const M = mod(3n * X * X + A * mod(Z2 * Z2));
    const X3 = mod(M * M - 2n * S);
    const Y3 = mod(M * (S - X3) - 8n * mod(Y2 * Y2));
    const Z3 = mod(2n * Y * Z);
    return { x: X3, y: Y3, z: Z3 };
  }
  function jAdd(p1, p2) {
    if (p1.z === 0n) return p2;
    if (p2.z === 0n) return p1;
    const Z1Z1 = mod(p1.z * p1.z);
    const Z2Z2 = mod(p2.z * p2.z);
    const U1 = mod(p1.x * Z2Z2);
    const U2 = mod(p2.x * Z1Z1);
    const S1 = mod(p1.y * p2.z * Z2Z2);
    const S2 = mod(p2.y * p1.z * Z1Z1);
    const H = mod(U2 - U1);
    const R = mod(S2 - S1);
    if (H === 0n) return R === 0n ? jDouble(p1) : INF;
    const H2 = mod(H * H);
    const H3 = mod(H * H2);
    const V = mod(U1 * H2);
    const X3 = mod(R * R - H3 - 2n * V);
    const Y3 = mod(R * (V - X3) - S1 * H3);
    const Z3 = mod(H * p1.z * p2.z);
    return { x: X3, y: Y3, z: Z3 };
  }
  function jMul(k, pt) {
    let result = INF, add = pt;
    while (k > 0n) {
      if (k & 1n) result = jAdd(result, add);
      add = jDouble(add);
      k >>= 1n;
    }
    return result;
  }
  function toAffine(pt) {
    if (pt.z === 0n) throw new Error("sm2 infinity");
    const zinv = inv(pt.z);
    const z2 = mod(zinv * zinv);
    const z3 = mod(z2 * zinv);
    return { x: mod(pt.x * z2), y: mod(pt.y * z3) };
  }
  function fixedHex(n, bytes) {
    let h = n.toString(16);
    const want = (bytes || 32) * 2;
    while (h.length < want) h = "0" + h;
    return h.slice(-want);
  }
  function randomScalar() {
    let h = "";
    for (let i = 0; i < 64; i++) h += Math.floor(Math.random() * 16).toString(16);
    return BigInt("0x" + h) % (N - 1n) + 1n;
  }
  function kdf(z, klen) {
    const out = [];
    let ct = 1;
    while (out.length < klen) {
      const ctb = [(ct >>> 24) & 255, (ct >>> 16) & 255, (ct >>> 8) & 255, ct & 255];
      const h = xxcdSm3(z.concat(ctb));
      for (let i = 0; i < h.length; i++) out.push(h[i]);
      ct++;
    }
    return out.slice(0, klen);
  }
  const pubBody = XXCD_SM2_PUB.slice(2);
  const PUB = { x: BigInt("0x" + pubBody.slice(0, 64)), y: BigInt("0x" + pubBody.slice(64, 128)), z: 1n };
  const G = { x: GX, y: GY, z: 1n };
  function encrypt(text) {
    const msg = xxcdUtf8(text);
    let k = randomScalar();
    while (k <= 0n || k >= N) k = randomScalar();
    const c1 = toAffine(jMul(k, G));
    const s = toAffine(jMul(k, PUB));
    const x2b = xxcdHexToBytes(fixedHex(s.x, 32));
    const y2b = xxcdHexToBytes(fixedHex(s.y, 32));
    const t = kdf(x2b.concat(y2b), msg.length);
    const c2 = [];
    for (let i = 0; i < msg.length; i++) c2.push((msg[i] ^ t[i]) & 255);
    const c3 = xxcdSm3(x2b.concat(msg, y2b));
    return "04" + fixedHex(c1.x, 32) + fixedHex(c1.y, 32) + xxcdBytesToHex(c2) + xxcdBytesToHex(c3);
  }
  return { encrypt: encrypt };
})();

function xxcdJson(text) {
  try {
    return JSON.parse(text || "{}");
  } catch (e) {
    return {};
  }
}

function xxcdHeader(headers, name) {
  const lower = name.toLowerCase();
  const keys = Object.keys(headers || {});
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === lower) return headers[keys[i]];
  }
  return "";
}

function xxcdB64UrlDecode(str) {
  let s = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < s.length; i += 4) {
    const a = chars.indexOf(s[i]);
    const b = chars.indexOf(s[i + 1]);
    const c = chars.indexOf(s[i + 2]);
    const d = chars.indexOf(s[i + 3]);
    const n = (a << 18) | (b << 12) | ((c < 0 ? 0 : c) << 6) | (d < 0 ? 0 : d);
    out += String.fromCharCode((n >> 16) & 255);
    if (s[i + 2] !== "=") out += String.fromCharCode((n >> 8) & 255);
    if (s[i + 3] !== "=") out += String.fromCharCode(n & 255);
  }
  return out;
}

function xxcdJwtPayload(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  try {
    return xxcdJson(xxcdB64UrlDecode(parts[1]));
  } catch (e) {
    return null;
  }
}

function xxcdTokenExpireMs(token) {
  const payload = xxcdJwtPayload(token);
  if (!payload) return 0;
  if (payload.expireTime) return Number(payload.expireTime);
  if (payload.exp) return Number(payload.exp) * 1000;
  return 0;
}

function xxcdUuid4() {
  let out = "";
  for (let i = 0; i < 32; i++) {
    if (i === 8 || i === 12 || i === 16 || i === 20) out += "-";
    let r = Math.floor(Math.random() * 16);
    if (i === 12) r = 4;
    if (i === 16) r = (r & 3) | 8;
    out += r.toString(16);
  }
  return out;
}

function xxcdCstDate() {
  return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
}

function xxcdFmtDate(ms) {
  if (!ms) return "未知";
  const d = new Date(Number(ms) + 8 * 3600000);
  return d.toISOString().slice(5, 10);
}

function xxcdUrlStringify(obj, encodeKeys) {
  const keys = Object.keys(obj);
  const out = [];
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    out.push((encodeKeys ? encodeURIComponent(k) : k) + "=" + obj[k]);
  }
  return out.join("&");
}

function xxcdClean(obj) {
  const out = {};
  const keys = Object.keys(obj || {});
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const v = obj[k];
    if (v !== undefined && v !== null && v !== "") out[k] = v;
  }
  return out;
}

function xxcdSign(params, timestamp) {
  const obj = {};
  const withTs = Object.assign({}, params, { timestamp: timestamp });
  Object.keys(withTs).sort().forEach(k => {
    obj[k] = withTs[k];
  });
  const raw = xxcdUrlStringify(obj, false);
  return xxcdMd5(xxcdMd5(raw) + timestamp).toUpperCase();
}

function xxcdBuildHeaders(auth, sig, timestamp, isPost) {
  const headers = {
    Accept: "application/json, text/plain, */*",
    Authorization: auth.token,
    "userId": auth.userId || "",
    "x-uid": auth.openId || "",
    "channel-id": String(auth.channelId || "100"),
    appVersion: String(auth.appVersion || "8.13.3.2"),
    "X-Encrypted": "true",
    positCity: String(auth.positCity || auth.city || "341600"),
    memberAdType: auth.memberAdType || "",
    "X-Ca-Timestamp": String(timestamp),
    "X-Ca-Signature": sig,
    Origin: "https://scm-app-h5.starcharge.com",
    Referer: "https://scm-app-h5.starcharge.com/",
    "User-Agent": XXCD_UA
  };
  if (isPost) headers["Content-Type"] = "application/x-www-form-urlencoded";
  return headers;
}

async function xxcdRequest(method, path, params, bff, auth) {
  const clean = xxcdClean(params || {});
  const nonce = xxcdUuid4();
  const payload = Object.assign({}, clean, { nonce: nonce });
  const timestamp = Date.now();
  const sig = xxcdSign(Object.assign({}, payload, { timestamp: timestamp }), timestamp);
  const bodyPlain = xxcdUrlStringify(payload, true);
  const cipher = XXCD_SM2.encrypt(bodyPlain);
  const isPost = method === "POST";
  const suffix = (bff ? "/apph5/v2" : "/apph5") + "/xcxApiV2/wechat/" + path;
  let lastErr = null;
  for (let i = 0; i < XXCD_HOSTS.length; i++) {
    const url = XXCD_HOSTS[i] + suffix + (isPost ? "" : "?data=" + cipher);
    const headers = xxcdBuildHeaders(auth, sig, timestamp, isPost);
    let resp;
    try {
      resp = await xxcdHttp(method, {
        url: url,
        headers: headers,
        body: isPost ? "data=" + cipher : undefined
      });
    } catch (e) {
      lastErr = e;
      continue;
    }
    const status = Number(resp.statusCode || 0);
    const text = resp.body || "";
    let json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      lastErr = new Error("HTTP " + status + " 非 JSON 响应");
      if (status >= 500 || status === 0) continue;
      break;
    }
    const code = String(json.code === undefined ? "" : json.code);
    if (code === "200") return json;
    if (code === "10403" || code === "10404") {
      const err = new Error("登录凭据已失效");
      err.xxcdAuthExpired = true;
      throw err;
    }
    if (code !== "200") xxcdWarn(path + " 返回 " + code + (json.text || json.msg || json.message ? "：" + (json.text || json.msg || json.message) : ""));
    const msg = json.text || json.msg || json.message || ("接口返回 " + code);
    const err = new Error(msg);
    err.xxcdCode = code;
    throw err;
  }
  throw lastErr || new Error("网络请求失败");
}

async function xxcdGet(path, params, bff, auth) {
  return xxcdRequest("GET", path, params, bff, auth);
}

async function xxcdPost(path, params, bff, auth) {
  return xxcdRequest("POST", path, params, bff, auth);
}

function xxcdLoadAuth() {
  return xxcdJson(xxcdStoreRead(XXCD_AUTH_KEY) || "{}");
}

function xxcdSaveAuth(next, notify) {
  const old = xxcdLoadAuth();
  xxcdStoreWrite(JSON.stringify(next), XXCD_AUTH_KEY);
  if (notify && old.token !== next.token) {
    const tokenChanged = !!old.token;
    $notification.post(XXCD_NAME, tokenChanged ? "登录凭据已更新" : "登录凭据获取成功", "账号:" + xxcdMask(next.userId || next.openId) + "\nCK有效期至 " + xxcdFmtDate(next.expireTime));
  }
}

async function xxcdRefreshAuth(auth) {
  const res = await xxcdRequest("GET", "user/refreshToken", { token: auth.token }, false, auth);
  const d = res.data || {};
  if (!d.token) return auth;
  const exp = Number(d.expireTime) || xxcdTokenExpireMs(d.token);
  if (!exp || exp <= 0) return auth;
  const oldExp = Number(auth.expireTime) || xxcdTokenExpireMs(auth.token);
  if (d.token !== auth.token || exp > oldExp) {
    const payload = xxcdJwtPayload(d.token) || {};
    const next = Object.assign({}, auth, {
      token: d.token,
      expireTime: exp,
      userId: auth.userId || payload.userId || "",
      updatedAt: Date.now()
    });
    xxcdStoreWrite(JSON.stringify(next), XXCD_AUTH_KEY);
    return next;
  }
  return auth;
}

function xxcdCapture(req) {
  const headers = req && req.headers ? req.headers : {};
  let token = String(xxcdHeader(headers, "authorization") || "").trim();
  token = token.replace(/^bearer\s+/i, "");
  if (!token && req && req.url) {
    const m = String(req.url).match(/[?&](?:longToken|token)=([^&]+)/);
    if (m) token = decodeURIComponent(m[1]);
  }
  if (!token) return;
  if (token.split(".").length !== 3) {
    xxcdWarn("命中了请求,但 Authorization 不是 JWT,已跳过");
    return;
  }
  const payload = xxcdJwtPayload(token);
  if (!payload) return;
  const expireMs = Number(payload.expireTime) || (Number(payload.exp) * 1000) || 0;
  if (!expireMs) {
    xxcdWarn("Token 中读不到有效期,已跳过");
    return;
  }
  if (expireMs <= Date.now()) {
    xxcdWarn("抓到的是已过期 Token,已忽略,请在小程序里重新登录后再进「星积分」页");
    return;
  }
  const old = xxcdLoadAuth();
  const oldExp = Number(old.expireTime) || xxcdTokenExpireMs(old.token);
  if (old.token && token !== old.token && oldExp && expireMs < oldExp) {
    xxcdWarn("抓到旧 Token(有效期更短),已保留本地较新的凭据");
    return;
  }
  const next = {
    token: token,
    userId: String(xxcdHeader(headers, "userid") || payload.userId || old.userId || ""),
    openId: String(xxcdHeader(headers, "x-uid") || old.openId || ""),
    channelId: String(xxcdHeader(headers, "channel-id") || old.channelId || "100"),
    appVersion: String(xxcdHeader(headers, "appversion") || old.appVersion || "8.13.3.2"),
    positCity: String(xxcdHeader(headers, "positcity") || old.positCity || old.city || "341600"),
    city: String(xxcdHeader(headers, "positcity") || old.city || "341600"),
    memberAdType: String(xxcdHeader(headers, "memberadtype") || old.memberAdType || ""),
    lmdTag: String(xxcdHeader(headers, "lmdtag") || old.lmdTag || "5"),
    expireTime: expireMs,
    updatedAt: Date.now()
  };
  const changed = old.token !== next.token || old.userId !== next.userId || old.openId !== next.openId || old.expireTime !== next.expireTime || old.positCity !== next.positCity;
  if (changed) {
    const isNew = !old.token;
    const acct = xxcdMask(next.userId || next.openId);
    xxcdSay(acct, (isNew ? "CK已保存" : "CK已更新") + ",有效期至 " + xxcdFmtDate(expireMs) + " (剩" + Math.floor((expireMs - Date.now()) / 86400000) + "天)");
    xxcdSaveAuth(next, true);
  }
}

function xxcdTaskLabel(taskType) {
  switch (Number(taskType)) {
    case 1:
    case 2:
      return "需充电";
    case 3:
      return "需车辆认证";
    case 4:
      return "需添加车辆";
    case 5:
      return "需完善资料";
    case 9:
      return "需会员权益";
    default:
      return "需手动完成";
  }
}

function xxcdFmtPoints(v) {
  const n = Number(v || 0);
  return String(Math.round(n * 100) / 100);
}

async function xxcdRun() {
  const t0 = Date.now();
  console.log("🔔" + XXCD_NAME + ", 开始!");
  const auth0 = xxcdLoadAuth();
  if (!auth0 || !auth0.token) {
    xxcdSay(null, "未找到登录凭据");
    xxcdNotify("尚未获取登录凭据", "请打开星星充电小程序并进入「星积分」页面，Loon 会自动保存 CK");
    console.log("------- Script done -------");
    return;
  }
  const acct = xxcdMask(auth0.userId || auth0.openId);
  xxcdSay(null, "检测到 1 个账号");

  let auth = auth0;
  let refreshed = false;
  try {
    const oldToken = auth.token;
    auth = await xxcdRefreshAuth(auth);
    if (auth.token !== oldToken) refreshed = true;
  } catch (e) {
    xxcdWarn("CK续期检查失败:" + (e.message || e));
  }
  const exp = Number(auth.expireTime) || xxcdTokenExpireMs(auth.token);
  if (!exp || exp <= Date.now()) {
    xxcdSay(acct, "CK已过期,当日任务跳过");
    xxcdNotify("登录凭据已过期", "账号:" + acct + "\n请打开星星充电小程序并进入「星积分」页面，Loon 会自动更新 CK");
    console.log("------- Script done -------");
    return;
  }
  auth.expireTime = exp;
  if (refreshed) xxcdSay(acct, "CK续期:成功,有效期至 " + xxcdFmtDate(exp));

  const city = String(auth.city || auth.positCity || "341600");
  const tags = [];
  let progress = 0;

  const userRes = await xxcdGet("star/point/user", { city: city }, true, auth);
  const pointsBefore = Number((userRes.data || {}).points || 0);
  xxcdSay(acct, "积分:" + xxcdFmtPoints(pointsBefore));

  let signedToday = false;
  try {
    const cal = await xxcdGet("starPoint/sign/calendar", { date: xxcdCstDate() }, false, auth);
    const days = Array.isArray(cal.data) ? cal.data : [];
    const todayKey = xxcdCstDate().slice(5).replace("-", ".");
    const today = days.find(d => d.today === true) || days.find(d => d.displayDate === todayKey);
    signedToday = !!(today && today.sign);
  } catch (e) {
    if (e.xxcdAuthExpired) throw e;
    xxcdWarn("签到日历查询失败:" + (e.message || e));
  }
  if (!signedToday) {
    try {
      const sign = await xxcdPost("starPoint/sign", {}, false, auth);
      const sd = sign.data || {};
      progress++;
      const gained = Number(sd.basePoint || 0);
      const continuous = Number(sd.continuousDay || 0);
      xxcdSay(acct, "签到:操作成功" + (gained ? " +" + xxcdFmtPoints(gained) + "积分" : "") + (continuous ? " (连续" + continuous + "天)" : ""));
      tags.push("签到" + (gained ? "+" + xxcdFmtPoints(gained) : ""));
    } catch (e) {
      if (e.xxcdAuthExpired) throw e;
      xxcdSay(acct, "签到:失败(" + (e.message || e) + ")");
    }
  } else {
    xxcdSay(acct, "签到:今日已签到");
    tags.push("签到已完成");
  }

  try {
    const agg = await xxcdGet("star/rule/aggregate", { city: city }, false, auth);
    const aggData = agg.data || {};
    const ruleLists = [aggData.weekRules, aggData.monthRules];
    let ruleGain = 0;
    for (let i = 0; i < ruleLists.length; i++) {
      const rules = Array.isArray(ruleLists[i]) ? ruleLists[i] : [];
      for (let j = 0; j < rules.length; j++) {
        const r = rules[j];
        if (Number(r.receivedStatus) === 1 && r.ruleId) {
          try {
            const res = await xxcdPost("star/rule/get", { ruleId: r.ruleId, cycleId: r.cycleId }, false, auth);
            const gained = Number((res.data || {}).actualIntegral || 0);
            ruleGain += gained;
            progress++;
            xxcdSay(acct, "充电奖励:" + (r.ruleName || "充电奖励") + (gained ? " +" + xxcdFmtPoints(gained) + "积分" : "") + " 领取成功");
          } catch (e) {
            if (e.xxcdAuthExpired) throw e;
            xxcdWarn("充电奖励领取失败:" + (e.message || e));
          }
        }
      }
    }
    if (ruleGain > 0) tags.push("充电奖励+" + xxcdFmtPoints(ruleGain));

    const starTasks = Array.isArray(aggData.starTaskList) ? aggData.starTaskList : [];
    const starClaims = [];
    for (let i = 0; i < starTasks.length; i++) {
      const st = starTasks[i];
      if (Number(st.userTaskStatus) === 2 && st.taskId) {
        try {
          await xxcdPost("star/task/get", { city: city, taskId: st.taskId, taskType: st.taskType }, false, auth);
          starClaims.push(st.taskName || "新客任务");
          progress++;
          xxcdSay(acct, "新客奖励:" + (st.taskName || "新客任务") + (st.awardValue ? " +" + st.awardValue + "积分" : "") + " 领取成功");
        } catch (e) {
          if (e.xxcdAuthExpired) throw e;
          xxcdWarn("新客奖励领取失败:" + (e.message || e));
        }
      }
    }
    if (starClaims.length) tags.push("新客奖励x" + starClaims.length);
  } catch (e) {
    if (e.xxcdAuthExpired) throw e;
    xxcdWarn("规则奖励查询失败:" + (e.message || e));
  }

  let claimedCount = 0;
  let rewardCount = 0;
  const pending = [];
  try {
    const modelsRes = await xxcdGet("userTask/model/list", { city: city }, false, auth);
    const models = Array.isArray(modelsRes.data) ? modelsRes.data : [];
    const tried = {};
    let finalTasks = [];
    for (let round = 0; round < 4; round++) {
      let did = false;
      finalTasks = [];
      for (let mi = 0; mi < models.length; mi++) {
        const model = models[mi];
        const listRes = await xxcdGet("userTask/list", { page: 1, pagecount: 20, modelId: model.id }, false, auth);
        const tasks = Array.isArray(listRes.data) ? listRes.data : [];
        for (let ti = 0; ti < tasks.length; ti++) {
          const t = tasks[ti];
          finalTasks.push(t);
          if (Number(t.taskStatus) === 1 && !tried["get:" + t.taskId]) {
            tried["get:" + t.taskId] = 1;
            try {
              await xxcdGet("userTask/get", { taskId: t.taskId, taskType: t.taskType }, false, auth);
              claimedCount++;
              progress++;
              did = true;
              xxcdSay(acct, "领取任务:" + (t.taskName || "任务") + " 操作成功");
            } catch (e) {
              if (e.xxcdAuthExpired) throw e;
              xxcdWarn("领取任务失败:" + (e.message || e));
            }
          } else if (Number(t.taskStatus) === 4 && t.rewardRecordId && !tried["reward:" + t.rewardRecordId]) {
            tried["reward:" + t.rewardRecordId] = 1;
            try {
              await xxcdGet("userTask/reward/get", { rewardRecordId: t.rewardRecordId }, false, auth);
              rewardCount++;
              progress++;
              did = true;
              let val = "";
              if (Array.isArray(t.rewardValues) && t.rewardValues[0] && t.rewardValues[0].rewardValue) val = " +" + t.rewardValues[0].rewardValue + "积分";
              xxcdSay(acct, "领取奖励:" + (t.taskName || "任务奖励") + val + " 操作成功");
            } catch (e) {
              if (e.xxcdAuthExpired) throw e;
              xxcdWarn("领取奖励失败:" + (e.message || e));
            }
          }
        }
      }
      if (!did) break;
    }
    if (claimedCount) tags.push("领取任务x" + claimedCount);
    if (rewardCount) tags.push("领取奖励x" + rewardCount);
    const seen = {};
    for (let i = 0; i < finalTasks.length; i++) {
      const t = finalTasks[i];
      if (Number(t.taskStatus) === 2 && !seen[t.taskId]) {
        seen[t.taskId] = 1;
        pending.push((t.taskName || "任务") + "(" + xxcdTaskLabel(t.taskType) + ")");
      }
    }
    if (pending.length) {
      xxcdSay(acct, "待完成:" + pending.slice(0, 3).join("、") + (pending.length > 3 ? " 等" + pending.length + "项" : ""));
      tags.push("待完成x" + pending.length);
    }
  } catch (e) {
    if (e.xxcdAuthExpired) throw e;
    xxcdWarn("任务查询失败:" + (e.message || e));
  }

  let pointsAfter = pointsBefore;
  try {
    const after = await xxcdGet("star/point/user", { city: city }, true, auth);
    pointsAfter = Number((after.data || {}).points || pointsBefore);
  } catch (e) {
    if (e.xxcdAuthExpired) throw e;
  }
  const diff = pointsAfter - pointsBefore;
  xxcdSay(acct, "积分:" + xxcdFmtPoints(pointsAfter) + (diff ? " (" + (diff > 0 ? "+" : "") + xxcdFmtPoints(diff) + ")" : ""));

  const daysLeft = Math.floor((exp - Date.now()) / 86400000);
  xxcdSay(acct, "CK有效期至 " + xxcdFmtDate(exp) + " (剩" + (daysLeft > 0 ? daysLeft : 0) + "天)");

  const sub = "共1个账号,成功1个,失败0个";
  const bodyParts = [
    "账号:" + acct + " 积分:" + xxcdFmtPoints(pointsBefore) + " → " + xxcdFmtPoints(pointsAfter) + (diff ? " (" + (diff > 0 ? "+" : "-") + xxcdFmtPoints(Math.abs(diff)) + ")" : "")
  ];
  if (tags.length) bodyParts.push(tags.slice(0, 5).join(" | "));
  if (daysLeft <= 2) bodyParts.push("⚠CK仅剩" + (daysLeft > 0 ? daysLeft : 0) + "天,请进小程序刷新");
  else bodyParts.push("CK有效期至 " + xxcdFmtDate(exp));
  const body = bodyParts.join("\n");

  console.log("================ 🔔系统通知🔔 ================");
  console.log(XXCD_NAME);
  console.log(sub);
  console.log(body);
  xxcdNotify(sub, body);
  const elapsed = ((Date.now() - t0) / 1000).toFixed(3);
  console.log("🔔" + XXCD_NAME + ", 结束! ⏱ " + elapsed + " 秒");
  console.log("------- Script done -------");
}

if (typeof $request !== "undefined") {
  console.log("🔔" + XXCD_NAME + ", 抓取登录凭据");
  try {
    xxcdCapture($request);
  } catch (e) {
    xxcdWarn("凭据保存失败:" + (e.message || e));
  }
  console.log("------- Script done -------");
  xxcdDone();
} else {
  (async () => {
    try {
      await xxcdRun();
    } catch (e) {
      const msg = String(e.message || e);
      console.log("[ERR] 执行失败:" + msg);
      if (e.xxcdAuthExpired) xxcdNotify("登录凭据已失效", "请打开星星充电小程序并进入「星积分」页面，Loon 会自动更新 CK");
      else xxcdNotify("执行失败", msg);
      console.log("------- Script done -------");
    } finally {
      xxcdDone();
    }
  })();
}
