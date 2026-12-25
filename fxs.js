/**
 * 粉象生活每日任务 · Loon 版
 * v1.0.0（转换自 Doraemon-6/Doraemon-ql 的 fxs_renwu.py）
 * ---------------------------------------------------------------
 * 保留：象币签到 / 象币任务（含看视频循环、502 等待型任务）/ 天天乐签到 / 奖码任务 / 天天乐领奖 / 可选提现
 * 去掉：青龙专属逻辑（--update 自更新、公告、SQLite 备注同步、终端宽表排版）
 * 去掉：作者内置的「自动绑定上级邀请码」——不把账号绑到别人名下
 *
 * ⚠️ 关键依赖：粉象的原生/H5 接口都需要 sign，上游把这个算法交给外部签名服务算
 *    （默认 https://api.tfapi.cn，算法名 fxs_native_sign / fxs_h5_sign）。
 *    所以本脚本也必须能连到一个可用的签名服务，签名服务不通就整个跑不了。
 *    签名地址与 Key 都在插件参数里可改。
 */

const FXS_NAME = "粉象生活";
const FXS_STORE = "fxs_loon_accounts_v1";
const FXS_STATE = "fxs_loon_state_v1";
const FXS_APP_VERSION = "7.2.6";
const FXS_VER_CODE = 726;
const FXS_H5_VERSION = "1.0.0";
const FXS_API_BASE = "https://api.fenxianglife.com/njia";
const FXS_LOTTERY_BASE = "https://fenxiang-lottery-api.fenxianglife.com/fenxiang-lottery";
const FXS_H5_ORIGIN = "https://m.fenxianglife.com";
const FXS_H5_REFERER = "https://m.fenxianglife.com/";
const FXS_SIGN_BASE_DEFAULT = "https://api.tfapi.cn";
const FXS_NS_URL = "6ba7b811-9dad-11d1-80b4-00c04fd430c8";
const FXS_TIMEOUT = 20000;
const FXS_VERBOSE = false;

const FXS_UA = [
    "Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro Build/AP2A.240805.005; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36",
    "Mozilla/5.0 (Linux; Android 14; 23127PN0CC Build/UKQ1.230804.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/128.0.6613.127 Mobile Safari/537.36",
    "Mozilla/5.0 (Linux; Android 13; 2211133C Build/TKQ1.221114.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.6478.186 Mobile Safari/537.36"
];

/* 已实测可上报拿象币的事件码 */
const FXS_COIN_EVENT_CODES = ["view_new_user_tutorial", "browse_billion", "copy_goods_title",
    "view_commission_order", "watch_video", "shareGoods", "share_free_goods",
    "fx_wechat_subscribe", "ruichuan_ad_daily", "DIRECT_JUMP_94"];
const FXS_COIN_AD_CODES = ["md_advert"];
const FXS_LOTTERY_NON_AUTO_IDS = [1, 3];
const FXS_LOTTERY_DIRECT_FINISH_IDS = [10];
const FXS_WITHDRAW_ENDPOINTS = {
    12: ["order/withdraw/v5/create", "order/withdraw/v2/submit"],
    5: ["order/withdraw/v4/create", "order/withdraw/submit"]
};
const FXS_WITHDRAW_NAMES = { 12: "推广佣金", 5: "活动奖励" };

/* ================= 日志 ================= */
function fxsLog(t) { console.log("[" + FXS_NAME + "] " + String(t === undefined || t === null ? "" : t)); }
function fxsBanner(t) { fxsLog("════════ " + t + " ════════"); }
function fxsSec(t) { fxsLog("── " + t + " ──"); }
function fxsStep(t) { fxsLog("▶ " + t); }
function fxsOK(t) { fxsLog("  ✓ " + t); }
function fxsWarn(t) { fxsLog("  ! " + t); }
function fxsFail(t) { fxsLog("  ✗ " + t); }
function fxsKV(k, v) { fxsLog("  " + k + "：" + v); }
function fxsDbg(t) { if (FXS_VERBOSE) fxsLog("  · " + t); }
function fxsMs(t) { const d = Date.now() - Number(t || 0); return d < 1000 ? d + "ms" : (d / 1000).toFixed(1) + "s"; }
function fxsPad(n) { return n < 10 ? "0" + n : String(n); }
function fxsStamp() {
    const d = new Date();
    return d.getFullYear() + "-" + fxsPad(d.getMonth() + 1) + "-" + fxsPad(d.getDate()) + " " +
        fxsPad(d.getHours()) + ":" + fxsPad(d.getMinutes()) + ":" + fxsPad(d.getSeconds());
}
function fxsSleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function fxsRand(n, chars) {
    const c = chars || "abcdefghijklmnopqrstuvwxyz0123456789";
    let s = "";
    for (let i = 0; i < n; i++) s += c.charAt(Math.floor(Math.random() * c.length));
    return s;
}

/* ================= MD5（用于 traceid / md5(uid) / finger 派生） ================= */
function fxsMd5(str) {
    function rotl(x, c) { return (x << c) | (x >>> (32 - c)); }
    function toBytes(s) {
        const out = [];
        for (let i = 0; i < s.length; i++) {
            let c = s.charCodeAt(i);
            if (c < 0x80) out.push(c);
            else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
            else if (c < 0xd800 || c >= 0xe000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
            else {
                i++;
                c = 0x10000 + (((c & 0x3ff) << 10) | (s.charCodeAt(i) & 0x3ff));
                out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
            }
        }
        return out;
    }
    const bytes = toBytes(String(str));
    const bitLen = bytes.length * 8;
    const hi = Math.floor(bitLen / 4294967296) >>> 0;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    bytes.push(bitLen & 255, (bitLen >>> 8) & 255, (bitLen >>> 16) & 255, (bitLen >>> 24) & 255,
        hi & 255, (hi >>> 8) & 255, (hi >>> 16) & 255, (hi >>> 24) & 255);
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    const shifts = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
        5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
        4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
        6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
    const K = [];
    for (let i = 0; i < 64; i++) K.push(Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296));
    for (let off = 0; off < bytes.length; off += 64) {
        const M = [];
        for (let j = 0; j < 16; j++) {
            const p = off + j * 4;
            M[j] = (bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16) | (bytes[p + 3] << 24)) >>> 0;
        }
        let A = a0, B = b0, C = c0, D = d0;
        for (let k = 0; k < 64; k++) {
            let F, g;
            if (k < 16) { F = (B & C) | (~B & D); g = k; }
            else if (k < 32) { F = (D & B) | (~D & C); g = (5 * k + 1) % 16; }
            else if (k < 48) { F = B ^ C ^ D; g = (3 * k + 5) % 16; }
            else { F = C ^ (B | ~D); g = (7 * k) % 16; }
            const tmp = D;
            D = C;
            C = B;
            B = (B + rotl((A + F + K[k] + M[g]) >>> 0, shifts[k])) >>> 0;
            A = tmp;
        }
        a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    function leHex(n) {
        let s = "";
        for (let q = 0; q < 4; q++) {
            const b = (n >>> (q * 8)) & 0xff;
            s += (b < 16 ? "0" : "") + b.toString(16);
        }
        return s;
    }
    return leHex(a0) + leHex(b0) + leHex(c0) + leHex(d0);
}

/* ================= SHA-1（用于 uuid5 派生 android_id） ================= */
function fxsSha1Hex(bytes) {
    const msg = bytes.slice();
    const bitLen = msg.length * 8;
    msg.push(0x80);
    while (msg.length % 64 !== 56) msg.push(0);
    msg.push(0, 0, 0, 0, (bitLen >>> 24) & 255, (bitLen >>> 16) & 255, (bitLen >>> 8) & 255, bitLen & 255);
    let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
    const w = new Array(80);
    for (let off = 0; off < msg.length; off += 64) {
        for (let i = 0; i < 16; i++) {
            const p = off + i * 4;
            w[i] = ((msg[p] << 24) | (msg[p + 1] << 16) | (msg[p + 2] << 8) | msg[p + 3]) >>> 0;
        }
        for (let i = 16; i < 80; i++) {
            const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16];
            w[i] = ((x << 1) | (x >>> 31)) >>> 0;
        }
        let a = h0, b = h1, c = h2, d = h3, e = h4;
        for (let i = 0; i < 80; i++) {
            let f, k;
            if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
            else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
            else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
            else { f = b ^ c ^ d; k = 0xca62c1d6; }
            const t = ((((a << 5) | (a >>> 27)) >>> 0) + (f >>> 0) + e + k + w[i]) >>> 0;
            e = d; d = c; c = ((b << 30) | (b >>> 2)) >>> 0; b = a; a = t;
        }
        h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
    }
    const out = [];
    [h0, h1, h2, h3, h4].forEach(function (h) {
        out.push((h >>> 24) & 255, (h >>> 16) & 255, (h >>> 8) & 255, h & 255);
    });
    let s = "";
    out.forEach(function (b) { s += (b < 16 ? "0" : "") + b.toString(16); });
    return s;
}

function fxsUtf8Bytes(str) {
    const s = String(str);
    const out = [];
    for (let i = 0; i < s.length; i++) {
        let c = s.charCodeAt(i);
        if (c < 0x80) out.push(c);
        else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
        else if (c < 0xd800 || c >= 0xe000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
        else {
            i++;
            c = 0x10000 + (((c & 0x3ff) << 10) | (s.charCodeAt(i) & 0x3ff));
            out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
        }
    }
    return out;
}

function fxsUuid4() {
    const hex = "0123456789abcdef";
    let s = "";
    for (let i = 0; i < 32; i++) s += hex.charAt(Math.floor(Math.random() * 16));
    return s.slice(0, 8) + "-" + s.slice(8, 12) + "-" + s.slice(12, 16) + "-" + s.slice(16, 20) + "-" + s.slice(20);
}

/* uuid5(namespace, name).hex 的前 16 位（= Python uuid.uuid5(...).hex[:16]） */
function fxsUuid5Hex16(nsUuid, name) {
    const nsHex = nsUuid.replace(/-/g, "");
    const nsBytes = [];
    for (let i = 0; i < 16; i++) nsBytes.push(parseInt(nsHex.substr(i * 2, 2), 16));
    const hashHex = fxsSha1Hex(nsBytes.concat(fxsUtf8Bytes(name)));
    const bytes = [];
    for (let i = 0; i < 16; i++) bytes.push(parseInt(hashHex.substr(i * 2, 2), 16));
    bytes[6] = (bytes[6] & 0x0f) | 0x50;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    let s = "";
    bytes.forEach(function (b) { s += (b < 16 ? "0" : "") + b.toString(16); });
    return s.slice(0, 16);
}

/* ================= 平台层 ================= */
function fxsPrefsRead(k) {
    try {
        if (typeof $persistentStore !== "undefined" && $persistentStore.read) return $persistentStore.read(k) || "";
        if (typeof $prefs !== "undefined" && $prefs.valueForKey) return $prefs.valueForKey(k) || "";
    } catch (e) {}
    return "";
}
function fxsPrefsWrite(v, k) {
    try {
        if (typeof $persistentStore !== "undefined" && $persistentStore.write) { $persistentStore.write(v, k); return true; }
        if (typeof $prefs !== "undefined" && $prefs.setValueForKey) { $prefs.setValueForKey(v, k); return true; }
    } catch (e) {}
    return false;
}
function fxsPush(sub, body) {
    const text = String(body === undefined || body === null ? "" : body);
    fxsLog("🔔 「" + (sub || "") + "」" + (text ? "：" + text.split("\n").join(" / ") : ""));
    try {
        if (typeof $notification !== "undefined" && $notification.post) $notification.post(FXS_NAME, String(sub || ""), text);
        else if (typeof $notify === "function") $notify(FXS_NAME, String(sub || ""), text);
    } catch (e) { fxsFail("通知发送失败 " + String(e)); }
}
function fxsHttp(method, url, headers, body, timeoutMs) {
    return new Promise(function (resolve, reject) {
        let settled = false;
        const finish = function (status, data) {
            if (settled) return;
            settled = true;
            resolve({ status: Number(status) || 0, body: typeof data === "string" ? data : String(data === undefined || data === null ? "" : data) });
        };
        const fail = function (err) {
            if (settled) return;
            settled = true;
            reject(new Error(String((err && (err.error || err.message)) || err || "网络异常").slice(0, 100)));
        };
        try {
            const isGet = String(method).toUpperCase() === "GET";
            const opt = { url: url, headers: headers, timeout: timeoutMs || FXS_TIMEOUT };
            if (!isGet && body !== undefined && body !== null) opt.body = body;
            const cb = function (err, resp, data) {
                if (err) return fail(err);
                finish((resp && (resp.status || resp.statusCode)) || 0, data === undefined || data === null ? (resp && resp.body) : data);
            };
            if (typeof $httpClient !== "undefined" && ($httpClient.get || $httpClient.post)) {
                if (isGet && $httpClient.get) $httpClient.get(opt, cb);
                else if ($httpClient.post) $httpClient.post(opt, cb);
                else $httpClient.get(opt, cb);
                return;
            }
            if (typeof $task !== "undefined" && $task.fetch) {
                $task.fetch({ url: opt.url, method: String(method).toUpperCase(), headers: headers, body: opt.body }).then(
                    function (r) { finish((r && (r.statusCode || r.status)) || 0, (r && r.body) || ""); }, fail);
                return;
            }
            fail(new Error("当前环境不支持网络请求"));
        } catch (e) { fail(e); }
    });
}
function fxsEncode(obj) {
    const parts = [];
    Object.keys(obj).forEach(function (k) {
        const v = obj[k];
        parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(v === undefined || v === null ? "" : String(v)).replace(/%20/g, "+"));
    });
    return parts.join("&");
}

/* ================= 配置 ================= */
function fxsReadArg() {
    let raw = null;
    try { raw = (typeof $argument === "undefined") ? null : $argument; } catch (e) { raw = null; }
    if (typeof raw === "string" && raw.trim()) return fxsParseKV(raw);
    if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw;
    return {};
}
function fxsParseKV(text) {
    const out = {};
    String(text).split(/[&\n;]/).forEach(function (pair) {
        const i = pair.indexOf("=");
        if (i > 0) {
            const k = pair.slice(0, i).trim();
            let v = pair.slice(i + 1).trim();
            try { v = decodeURIComponent(v); } catch (e) {}
            if (k) out[k] = v;
        }
    });
    return out;
}
function fxsCfg() {
    const a = fxsReadArg();
    let signBase = String(a.signApiBase || a.sign_api_base || FXS_SIGN_BASE_DEFAULT).trim().replace(/\/+$/, "");
    if (!/^https?:\/\//.test(signBase)) signBase = FXS_SIGN_BASE_DEFAULT;
    const bool = function (v, dflt) {
        if (v === undefined || v === null || v === "") return dflt;
        const s = String(v).toLowerCase();
        return !(s === "false" || s === "0" || s === "off" || s === "no" || s === "关" || s === "否");
    };
    return {
        signBase: signBase,
        signKey: String(a.signApiKey || a.sign_api_key || "").trim(),
        config: String(a.config || a.accounts || "").trim(),
        coinTasks: bool(a.coinTasks, true),
        lotteryTasks: bool(a.lotteryTasks, true),
        withdraw: bool(a.withdraw, false),
        watchVideo: bool(a.watchVideo, true),
        watchVideoMax: Math.min(Math.max(parseInt(a.watchVideoMax || "10", 10) || 10, 1), 10),
        delayMin: Math.max(parseInt(a.delayMin || "2", 10) || 2, 0),
        delayMax: Math.max(parseInt(a.delayMax || "5", 10) || 5, 0)
    };
}
function fxsMaskMobile(m) {
    const s = String(m || "");
    return s.length >= 7 ? s.slice(0, 3) + "****" + s.slice(-4) : "";
}
function fxsMaskNick(n) {
    const s = String(n || "");
    if (!s) return "";
    return s.length <= 2 ? s + "*" : s.slice(0, 1) + "***" + s.slice(-1);
}
function fxsLoadAccounts() {
    try {
        const raw = fxsPrefsRead(FXS_STORE);
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
}
function fxsSaveAccounts(list) {
    fxsPrefsWrite(JSON.stringify(list), FXS_STORE);
}
function fxsMergeAccount(list, acc) {
    const key = String(acc.uid || acc.did || "");
    if (!key) return { list: list, changed: false, fresh: false };
    const idx = list.findIndex(function (x) { return String(x.uid || x.did || "") === key; });
    if (idx < 0) {
        acc.capturedAt = Date.now();
        list.push(acc);
        return { list: list, changed: true, fresh: true };
    }
    const old = list[idx];
    let changed = false;
    ["token", "h5token", "did", "finger", "uid"].forEach(function (k) {
        if (acc[k] && acc[k] !== old[k]) { old[k] = acc[k]; changed = true; }
    });
    if (acc.mobile && !old.mobile) old.mobile = acc.mobile;
    if (changed) {
        old.capturedAt = Date.now();
        list[idx] = old;
    }
    return { list: list, changed: changed, fresh: false };
}

/* 把 plugin 参数里的文本配置解析成账号（支持 FXS_TOKEN=... 或 token=...&h5token=... 形式） */
function fxsAccountsFromText(text) {
    if (!text) return [];
    const blocks = String(text).split(/\n\s*---\s*\n|@{1,}|#{1,}/).map(function (s) { return s.trim(); }).filter(Boolean);
    const out = [];
    blocks.forEach(function (block) {
        const kv = fxsParseKV(block.replace(/\s+/g, "&"));
        const token = kv.FXS_TOKEN || kv.token || "";
        const h5token = kv.FXS_H5_TOKEN || kv.h5token || "";
        const uid = kv.FXS_UID || kv.uid || "";
        const did = kv.FXS_DID || kv.did || "";
        const finger = kv.FXS_FINGER || kv.finger || "";
        if (!token && !h5token) return;
        out.push({ token: token, h5token: h5token, uid: uid, did: did, finger: finger, source: "参数配置" });
        if (did) return;
        out[out.length - 1].did = "";
    });
    return out;
}

/* ================= 签名服务 ================= */
async function fxsSignOnce(algorithm, params, headers) {
    const cfg = FXS_CFG;
    const url = cfg.signBase + "/v1/algorithms/" + algorithm;
    const payload = JSON.stringify({ params: params, headers: headers });
    const h = {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": FXS_UA[0]
    };
    if (cfg.signKey) h["Authorization"] = "Bearer " + cfg.signKey;
    let res;
    try {
        res = await fxsHttp("POST", url, h, payload, 30000);
    } catch (e) {
        throw new Error("签名接口请求失败（" + String(e && e.message ? e.message : e) + "）");
    }
    if (res.status === 401 || res.status === 403) throw new Error("签名接口鉴权失败（HTTP " + res.status + "），检查 signApiKey");
    if (res.status === 404) throw new Error("签名接口不存在（HTTP 404），确认服务已部署 " + algorithm);
    if (res.status !== 200) throw new Error("签名接口返回 HTTP " + res.status + "（" + url + "）");
    let data = null;
    try { data = JSON.parse(res.body); } catch (e) { data = null; }
    if (!data || data.ok !== true) throw new Error("签名接口返回失败" + (data && data.error ? "：" + data.error : ""));
    if (data.algorithm !== algorithm) throw new Error("签名接口返回算法名不匹配（" + data.algorithm + "）");
    const sign = data.result && data.result.sign;
    if (typeof sign !== "string" || !/^[0-9a-f]{32}$/.test(sign)) throw new Error("签名接口未返回合法 sign");
    return sign;
}

/* 签名服务冷启动会先回 503，这里带重试（1s / 3s / 6s） */
async function fxsSign(algorithm, params, headers) {
    const waits = [0, 1000, 3000, 6000];
    let last = null;
    for (let i = 0; i < waits.length; i++) {
        if (waits[i]) await fxsSleep(waits[i]);
        try {
            return await fxsSignOnce(algorithm, params, headers);
        } catch (e) {
            last = e;
            const msg = String(e && e.message ? e.message : e);
            if (/鉴权失败|不存在|算法名不匹配|未返回合法/.test(msg)) break;
            if (i < waits.length - 1) fxsDbg("签名第 " + (i + 1) + " 次失败（" + msg + "），稍后重试");
        }
    }
    throw new Error(String(last && last.message ? last.message : last));
}

/* 开跑前预热签名服务，一次失败就把话说清楚，别让每个接口都去撞 503 */
async function fxsSignWarmup() {
    const t0 = Date.now();
    await fxsSign("fxs_native_sign", { version: FXS_APP_VERSION }, {
        platform: "android", did: "njia" + fxsUuid4(), timestamp: String(Date.now()),
        noncestr: fxsRand(8, "abcdefghijklmnopqrstuvwxyz0123456789"),
        traceid: fxsMd5(String(Date.now()) + "/" + fxsUuid4()), version: FXS_APP_VERSION, oaid: "", imei: ""
    });
    return fxsMs(t0);
}

/* ================= 请求头 ================= */
function fxsMakeHeaders(acc, params, h5) {
    const did = acc.did || ("njia" + fxsUuid4());
    const uuidStr = (did.indexOf("njia") === 0 && did.length > 20) ? did.slice(4) : fxsUuid4();
    const androidId = fxsUuid5Hex16(FXS_NS_URL, "android_id:" + did);
    const ts = String(Date.now());
    const nonce = fxsRand(8, "abcdefghijklmnopqrstuvwxyz0123456789");
    const traceid = fxsMd5(ts + "/" + fxsUuid4());
    const signed = {
        traceid: traceid, platform: "android", noncestr: nonce, did: did,
        timestamp: ts, version: FXS_APP_VERSION, oaid: "", imei: ""
    };
    if (acc.token) signed.token = acc.token;
    return { signed: signed, uuidStr: uuidStr, androidId: androidId };
}

async function fxsNativeHeaders(acc, params) {
    const base = fxsMakeHeaders(acc, params, false);
    const sig = await fxsSign("fxs_native_sign", params, base.signed);
    const headers = {};
    Object.keys(base.signed).forEach(function (k) { headers[k] = String(base.signed[k]); });
    headers["sign"] = sig;
    headers["device"] = JSON.stringify({ chId: "nplus", debd: "Xiaomi_2201122C_13", debug: false, did: base.signed.did, dml: "2201122C", firm: "Xiaomi", sysver: "13", verCode: FXS_VER_CODE });
    headers["pdd-risk-token"] = "";
    headers["android_id"] = base.androidId;
    headers["meid"] = "";
    headers["serial"] = "";
    headers["uuid"] = base.uuidStr;
    const sti = {};
    const uid = String(acc.uid || "");
    if (/^\d+$/.test(uid) && Number(uid) > 0) sti.umId = fxsMd5(uid);
    headers["sti-data"] = JSON.stringify(sti);
    return headers;
}

async function fxsH5Headers(acc, params) {
    const did = acc.did || ("njia" + fxsUuid4());
    const finger = acc.finger || fxsMd5("fx:" + did);
    const ts = String(Date.now());
    const signed = {
        traceid: fxsMd5(ts + String(Math.random())),
        noncestr: fxsRand(8, "0123456789"),
        timestamp: ts,
        platform: "h5",
        did: did,
        version: FXS_H5_VERSION,
        finger: finger
    };
    if (acc.token) signed.token = acc.token;
    const sig = await fxsSign("fxs_h5_sign", params, signed);
    const headers = {};
    Object.keys(signed).forEach(function (k) { headers[k] = String(signed[k]); });
    headers["sign"] = sig;
    headers["Origin"] = FXS_H5_ORIGIN;
    headers["Referer"] = FXS_H5_REFERER;
    headers["X-Requested-With"] = "com.n_add.android";
    headers["Accept"] = "application/json, text/plain, */*";
    headers["Accept-Language"] = "zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7";
    return headers;
}

/* ================= 业务请求 ================= */
async function fxsRequest(acc, method, url, params, h5Signed) {
    let headers;
    try {
        headers = h5Signed ? await fxsH5Headers(acc, params || {}) : await fxsNativeHeaders(acc, params || {});
    } catch (e) {
        return { status: 0, text: String(e && e.message ? e.message : e), signErr: true };
    }
    headers["User-Agent"] = FXS_UA[Math.floor(Math.random() * FXS_UA.length)];
    headers["Accept-Encoding"] = "identity";
    let body = null;
    let finalUrl = url;
    const m = String(method).toUpperCase();
    if (m === "POST") {
        body = JSON.stringify(params || {});
        headers["Content-Type"] = h5Signed ? "application/json" : "application/json;charset=utf-8";
    } else if (params && Object.keys(params).length) {
        finalUrl = url + (url.indexOf("?") >= 0 ? "&" : "?") + fxsEncode(params);
    }
    const t0 = Date.now();
    try {
        const res = await fxsHttp(m, finalUrl, headers, body);
        fxsDbg(m + " " + finalUrl.replace(/^https:\/\//, "").slice(0, 70) + " → HTTP " + res.status + "｜" + fxsMs(t0));
        return { status: res.status, text: res.body, body: res.body };
    } catch (e) {
        return { status: 0, text: String(e && e.message ? e.message : e), netErr: true };
    }
}

async function fxsApi(acc, stage, method, base, path, params, h5Signed) {
    const url = base.replace(/\/+$/, "") + "/" + String(path).replace(/^\/+/, "");
    const r = await fxsRequest(acc, method, url, params || {}, !!h5Signed);
    if (r.status === 0) {
        if (r.signErr) return { ok: false, data: null, reason: stage + "失败：" + r.text };
        return { ok: false, data: null, reason: stage + "失败：网络异常（" + r.text + "）" };
    }
    let data = null;
    try { data = JSON.parse(r.text); } catch (e) { data = null; }
    if (r.status !== 200) {
        const msg = data && (data.message || data.msg) ? String(data.message || data.msg) : "";
        return { ok: false, data: data, reason: stage + "失败：HTTP " + r.status + (msg ? "：" + msg : "") };
    }
    if (!data || typeof data !== "object") return { ok: false, data: null, reason: stage + "失败：响应不是 JSON" };
    const code = data.code;
    if (Number(code) === 200 && data.success !== false) return { ok: true, data: data, reason: "" };
    const msg = String(data.message || data.msg || "");
    if (Number(code) === 40003 || (Number(code) === 20002 && /访问受限|登录|受限/.test(msg))) {
        return { ok: false, data: data, reason: stage + "失败：登录态失效或受限（业务码 " + code + "：" + msg + "）" };
    }
    return { ok: false, data: data, reason: stage + "失败：业务码 " + code + "：" + msg };
}

async function fxsApiRetry(acc, stage, method, base, path, params, h5Signed, tries) {
    const n = tries || 4;
    let last = { ok: false, data: null, reason: "" };
    for (let i = 0; i < n; i++) {
        last = await fxsApi(acc, stage, method, base, path, params, h5Signed);
        if (last.ok) return last;
        const t = last.reason || "";
        if (!/签名接口|网络异常|请求失败/.test(t)) return last;
        if (i < n - 1) await fxsSleep(1000 * (i + 1));
    }
    return last;
}

/* ================= 数据查询 ================= */
async function fxsFetchScore(acc) {
    const r = await fxsApiRetry(acc, "象币任务查询", "GET", FXS_API_BASE, "rewardPoints/scoreTask",
        { version: FXS_H5_VERSION, platform: "android" }, true);
    if (!r.ok) return { ok: false, reason: r.reason };
    const d = r.data.data || {};
    return {
        ok: true,
        state: {
            score: d.score, today: d.todayScore,
            uncompleted_num: d.uncompletedNum, uncompleted_score: d.uncompletedScore,
            tasks: d.scoreTaskInfoResultList || []
        }
    };
}
async function fxsFetchLottery(acc) {
    const r = await fxsApiRetry(acc, "天天乐首页查询", "POST", FXS_LOTTERY_BASE, "home/data/V2",
        { plateform: "android", version: FXS_APP_VERSION }, true);
    if (!r.ok) return { ok: false, reason: r.reason };
    const d = r.data.data || {};
    if (!d.userInfo) return { ok: false, reason: "天天乐首页未返回登录用户信息，可能登录态失效" };
    const pool = (d.rewardPoolModule || {}).rewardPool || 0;
    const ol = d.openLotteryModule || {};
    const now = ol.now || {};
    const prev = ol.prev || {};
    const sign = d.signInModule || {};
    const tasks = (d.taskModule || {}).taskResult || [];
    const state = {
        pool: (Number(pool) || 0) / 100,
        period: now.periodicalNum, date: now.dateStr,
        now_codes: (now.rewardCodes || []).length,
        prev_codes: (prev.rewardCodes || []).length,
        sign_status: sign.status, sign_text: sign.text || "", sign_days: sign.signDays,
        tasks: tasks, win_known: false, win_reason: ""
    };
    let rr = { ok: false, reason: "" };
    for (let i = 0; i < 3; i++) {
        rr = await fxsApi(acc, "天天乐开奖结果", "POST", FXS_LOTTERY_BASE, "home/open/window", {}, true);
        if (rr.ok) break;
        if (i < 2) await fxsSleep(1000);
    }
    if (rr.ok) {
        const x = rr.data.data || {};
        const winRaw = x.winning;
        state.win_known = true;
        state.winning = !!winRaw && !["false", "0", "none", "null", ""].includes(String(winRaw).trim().toLowerCase());
        state.win_amount = fxsInt(x.totalRewardAmount, 0);
        state.win_mode = fxsInt(x.rewardMode, 1);
        state.win_amount_text = state.win_mode === 2 ? (state.win_amount + " 象钻") : ((state.win_amount / 100).toFixed(2) + " 元");
        state.win_free = fxsInt(x.freeOrderCount, 0);
    } else {
        state.win_reason = rr.reason;
        state.winning = false;
    }
    return { ok: true, state: state };
}
function fxsInt(v, dflt) {
    const n = parseInt(v, 10);
    return isNaN(n) ? (dflt === undefined ? -1 : dflt) : n;
}
function fxsFmt(v) { return v === undefined || v === null || v === "" ? "-" : String(v); }

async function fxsFetchUser(acc, index) {
    const r = await fxsApiRetry(acc, "登录校验", "GET", FXS_API_BASE, "users/info", {}, false);
    if (!r.ok) return { ok: false, display: "(" + index + ")", reason: r.reason, user: {} };
    const d = r.data.data || {};
    const ui = d.userInfo || {};
    const mobile = String(ui.mobile || "").trim();
    const nick = String(ui.nickname || "").trim();
    const display = mobile ? fxsMaskMobile(mobile) : (nick ? fxsMaskNick(nick) : "(" + index + ")");
    if (mobile) acc.mobile = mobile;
    if (nick && !acc.nickname) acc.nickname = nick;
    let parentBound = d.parentIdBind;
    if (typeof parentBound !== "boolean") parentBound = String(ui.parentId || "0").trim() !== "0" && String(ui.parentId || "").trim() !== "";
    return { ok: true, display: display, reason: "", user: { parent_bound: parentBound, user_id: String(ui.id || acc.uid || "").trim() } };
}
async function fxsFetchWithdrawInfo(acc, types) {
    const states = {};
    for (let i = 0; i < types.length; i++) {
        const ot = types[i];
        const name = FXS_WITHDRAW_NAMES[ot] || String(ot);
        const createPath = FXS_WITHDRAW_ENDPOINTS[ot][0];
        const r = await fxsApiRetry(acc, "提现配置查询[" + name + "]", "POST", FXS_API_BASE, createPath, { orderType: ot }, false);
        if (!r.ok) { states[ot] = { ok: false, order_type: ot, reason: r.reason }; continue; }
        const d = r.data.data || {};
        const ai = d.alipayAccountInfo;
        const bound = !!ai && typeof ai === "object" && String(ai.alipayAccount || "").trim() !== "";
        const st = { ok: true, order_type: ot, account_bound: bound, withdraw_open: !!d.withdrawOpen, use_yun: !!d.useYunAccount, max: 0, min: 0, fee: 0 };
        if (ot === 12) {
            const items = d.withdrawList || [];
            let item = items.find(function (x) { return fxsInt(x.orderType, -1) === ot; });
            if (!item && items.length) item = items[0];
            if (item) {
                st.max = fxsInt(item.maxWithdrawAmount, 0);
                st.min = fxsInt(item.minWithdrawAmount, 0);
                st.fee = fxsInt(item.serviceChargeAmount, 0);
            }
        } else {
            st.max = fxsInt(d.maxWithdrawAmount, 0);
            st.min = fxsInt(d.minWithdrawAmount, 0);
            st.fee = fxsInt(d.serviceChargeAmount, 0);
        }
        states[ot] = st;
    }
    return states;
}

/* ================= 任务判定 ================= */
function fxsCoinTaskCapable(t) {
    const tid = String(t.taskId === undefined ? "" : t.taskId);
    const code = String(t.taskCode || "");
    const ttype = fxsInt(t.type, 0);
    const handle = fxsInt(t.handleType, -1);
    if (code === "signIn" || tid === "1") return true;
    if (tid === "63") return true;
    if (FXS_COIN_EVENT_CODES.indexOf(code) >= 0) return true;
    if (handle === 1 || handle === 3 || handle === 5) return false;
    if (ttype === 501) return !!code && FXS_COIN_AD_CODES.indexOf(code) < 0;
    if (ttype === 502) return true;
    return false;
}
function fxsCoinTaskAuto(t) {
    if (t.taskStatus) return false;
    const code = String(t.taskCode || "");
    if (code === "signIn" || String(t.taskId) === "1") return false;
    return fxsCoinTaskCapable(t);
}
function fxsLotteryTaskCapable(t) {
    if (t.show === false) return false;
    const tid = fxsInt(t.id, -1);
    const ts = fxsInt(t.taskStatus, 0);
    const rt = fxsInt(t.receiveType, 0);
    const ttype = fxsInt(t.type, 0);
    const handle = fxsInt(t.handleType, -1);
    if (handle === 1 || handle === 3 || handle === 5) return false;
    if (FXS_LOTTERY_NON_AUTO_IDS.indexOf(tid) >= 0) return false;
    if (FXS_LOTTERY_DIRECT_FINISH_IDS.indexOf(tid) >= 0) return true;
    if (ttype !== 1) return false;
    if (rt === 1) return true;
    return rt === 2 && ts === 2;
}
function fxsLotteryTaskAuto(t) {
    if (!fxsLotteryTaskCapable(t)) return false;
    return fxsInt(t.taskStatus, 0) !== 1;
}

/* ================= 执行动作 ================= */
async function fxsDoCoinSign(acc, actions) {
    const r = await fxsApi(acc, "象币签到", "POST", FXS_API_BASE, "rewardPoints/V2/scoreIndex", {}, true);
    if (!r.ok) {
        actions.push({ name: "象币签到", ok: false, detail: r.reason });
        fxsWarn("象币签到失败：" + r.reason);
        return false;
    }
    const d = r.data.data || {};
    let detail = "成功";
    if (d.todaySignScore !== undefined && d.todaySignScore !== null) detail = "今日 +" + d.todaySignScore + " 象币";
    actions.push({ name: "象币签到", ok: true, detail: detail });
    fxsOK("象币签到：" + detail);
    return true;
}
async function fxsNotifyCoinEvent(acc, name, code) {
    return fxsApiRetry(acc, "象币任务「" + name + "」", "POST", FXS_API_BASE, "rewardPoints/notifyGetScoreEvent", { eventCode: code }, true);
}
function fxsEventDetail(data) {
    const d = data && data.data;
    const n = d && d.scoreNum ? fxsInt(d.scoreNum, 0) : 0;
    return n > 0 ? ("成功 +" + n + " 象币") : "成功";
}
async function fxsDoWatchVideo(acc, name, actions, maxTimes) {
    const code = "watch_video";
    let done = 0, reason = "";
    for (let i = 0; i < (maxTimes || 10); i++) {
        const r = await fxsNotifyCoinEvent(acc, name, code);
        if (!r.ok) { reason = r.reason; break; }
        const n = fxsInt((r.data && r.data.data && r.data.data.scoreNum) || 0, 0);
        if (n <= 0) { reason = "服务端未再增加象币"; break; }
        done++;
        actions.push({ name: name + "(" + done + "/" + (maxTimes || 10) + ")", ok: true, detail: "成功 +" + n + " 象币" });
        fxsOK(name + " 第 " + done + " 次：+" + n + " 象币");
        await fxsSleep(1000);
        const s = await fxsFetchScore(acc);
        if (!s.ok) break;
        const cur = (s.state.tasks || []).find(function (x) { return String(x.taskCode || "") === code; });
        if (!cur || fxsInt(cur.taskStatus, 0) !== 0) break;
    }
    if (!done) {
        actions.push({ name: name, ok: false, detail: reason || "失败" });
        fxsWarn(name + "：" + (reason || "失败"));
    }
    return done;
}
async function fxsDoCoinTasks(acc, state, actions, cfg) {
    const tasks = (state && state.tasks) || [];
    for (let i = 0; i < tasks.length; i++) {
        const t = tasks[i];
        if (!fxsCoinTaskAuto(t)) continue;
        const tid = String(t.taskId);
        const code = String(t.taskCode || "");
        const ttype = fxsInt(t.type, 0);
        const name = t.taskName || ("象币任务" + tid);
        let r = null;
        if (tid === "63") {
            r = await fxsApi(acc, "象币任务「" + name + "」", "POST", FXS_API_BASE, "game/task/special/finish", {}, true);
            actions.push({ name: name, ok: r.ok, detail: r.ok ? "成功" : r.reason });
            (r.ok ? fxsOK : fxsWarn)(name + "：" + (r.ok ? "成功" : r.reason));
        } else if (code === "watch_video") {
            if (!cfg.watchVideo) { fxsKV("跳过", name + "（看视频开关已关）"); continue; }
            await fxsDoWatchVideo(acc, name, actions, cfg.watchVideoMax);
        } else if (FXS_COIN_EVENT_CODES.indexOf(code) >= 0 || ttype === 501) {
            if (!code) continue;
            r = await fxsNotifyCoinEvent(acc, name, code);
            actions.push({ name: name, ok: r.ok, detail: r.ok ? fxsEventDetail(r.data) : r.reason });
            (r.ok ? fxsOK : fxsWarn)(name + "：" + (r.ok ? fxsEventDetail(r.data) : r.reason));
        } else if (ttype === 502) {
            let waitS = (parseFloat(t.taskTime || 15) || 15) + (parseFloat(t.delayTime || 0) || 0);
            waitS = Math.min(Math.max(waitS, 0), 120);
            if (waitS) { fxsKV("等待", name + " 需要 " + waitS + " 秒"); await fxsSleep(waitS * 1000); }
            r = await fxsApi(acc, "象币任务「" + name + "」", "POST", FXS_API_BASE, "game/task/finish", { taskId: tid, gameType: "4" }, true);
            actions.push({ name: name, ok: r.ok, detail: r.ok ? "成功" : r.reason });
            (r.ok ? fxsOK : fxsWarn)(name + "：" + (r.ok ? "成功" : r.reason));
        } else {
            continue;
        }
        const last = actions[actions.length - 1];
        if (last && !last.ok && /登录态失效或受限/.test(last.detail || "")) return;
        await fxsSleep(1000);
    }
}
async function fxsDoLotterySign(acc, state, actions) {
    if (state.sign_status !== 1) { fxsKV("天天乐签到", "今日已签到或不需签到（" + (state.sign_text || "-") + "）"); return true; }
    const r = await fxsApi(acc, "天天乐签到", "POST", FXS_LOTTERY_BASE, "user/sign/reward", {}, true);
    let ok = r.ok, detail = r.ok ? "成功" : r.reason;
    if (!r.ok && /请勿重复签到/.test(r.reason || "")) { ok = true; detail = "今日已签到"; }
    actions.push({ name: "天天乐签到", ok: ok, detail: detail });
    (ok ? fxsOK : fxsWarn)("天天乐签到：" + detail);
    await fxsSleep(1200);
    return ok;
}
async function fxsDoLotteryTasks(acc, state, actions, cfg) {
    if (!cfg.lotteryTasks) { fxsKV("跳过", "奖码任务（开关已关）"); return; }
    const tasks = (state && state.tasks) || [];
    for (let i = 0; i < tasks.length; i++) {
        const t = tasks[i];
        if (!fxsLotteryTaskAuto(t)) continue;
        const tid = t.id;
        const ts = fxsInt(t.taskStatus, 0);
        const rt = fxsInt(t.receiveType, 0);
        const name = t.title || ("奖码任务" + tid);
        let waitS = 0;
        if (FXS_LOTTERY_DIRECT_FINISH_IDS.indexOf(fxsInt(tid, -1)) >= 0) waitS = 0;
        else if (rt === 2 && ts === 2) waitS = 0;
        else if (rt === 1 && ts !== 1) waitS = 3;
        else continue;
        if (waitS) await fxsSleep(waitS * 1000);
        const r = await fxsApi(acc, "奖码任务「" + name + "」", "POST", FXS_LOTTERY_BASE, "lotteryCode/task/finish", { taskId: tid }, true);
        actions.push({ name: name, ok: r.ok, detail: r.ok ? "成功" : r.reason });
        (r.ok ? fxsOK : fxsWarn)("奖码任务「" + name + "」：" + (r.ok ? "成功" : r.reason));
        if (!r.ok && /登录态失效或受限/.test(r.reason || "")) return;
        await fxsSleep(1000);
    }
}
async function fxsDoLotteryClaim(acc, actions, notes) {
    const r = await fxsApi(acc, "天天乐领奖", "POST", FXS_LOTTERY_BASE, "periodical/open/result/receiveAll", {}, true);
    if (r.ok) {
        actions.push({ name: "天天乐领奖", ok: true, detail: "成功" });
        fxsOK("天天乐领奖：成功");
    } else {
        notes.push("天天乐领奖未完成：" + r.reason);
        fxsWarn("天天乐领奖未完成：" + r.reason);
    }
}
async function fxsDoWithdraw(acc, states, actions) {
    const types = FXS_CFG.withdrawTypes;
    for (let i = 0; i < types.length; i++) {
        const ot = types[i];
        const st = (states && states[ot]) || {};
        const label = (FXS_WITHDRAW_NAMES[ot] || String(ot)) + "提现";
        const amount = Math.max(0, fxsInt(st.max, 0));
        const params = { orderType: ot, withdrawAmount: amount };
        if (ot === 5 && st.use_yun) params.useYunAccount = true;
        const submitPath = FXS_WITHDRAW_ENDPOINTS[ot][1];
        const r = await fxsApi(acc, label, "POST", FXS_API_BASE, submitPath, params, false);
        if (r.ok) {
            actions.push({ name: label, ok: true, detail: "已提交 " + (amount / 100).toFixed(2) + " 元" });
            fxsOK(label + "：已提交 " + (amount / 100).toFixed(2) + " 元");
        } else {
            actions.push({ name: label, ok: false, detail: (amount / 100).toFixed(2) + " 元提交失败" });
            fxsWarn(label + "：" + (amount / 100).toFixed(2) + " 元提交失败");
        }
        await fxsSleep(1200);
    }
}

/* ================= 单账号主流程 ================= */
async function fxsRunAccount(acc, index, cfg) {
    const t0 = Date.now();
    const actions = [];
    const notes = [];
    const result = { index: index, display: "(" + index + ")", ok: false, reason: "", actions: actions, notes: notes };

    const u = await fxsFetchUser(acc, index);
    result.display = u.display;
    fxsSec("账号 " + index + "：" + u.display);
    if (!u.ok) {
        fxsFail(u.reason);
        result.reason = u.reason;
        return result;
    }
    fxsOK("登录态正常");

    const s1 = await fxsFetchScore(acc);
    if (s1.ok) {
        result.score = s1.state.score; result.today = s1.state.today;
        result.uncompleted_num = s1.state.uncompleted_num; result.uncompleted_score = s1.state.uncompleted_score;
        fxsKV("象币", fxsFmt(s1.state.score) + "（今日 +" + fxsFmt(s1.state.today) + "）");
        fxsKV("待做任务", fxsFmt(s1.state.uncompleted_num) + " 个 / " + fxsFmt(s1.state.uncompleted_score) + " 象币");
    } else {
        fxsFail(s1.reason);
    }
    const l1 = await fxsFetchLottery(acc);
    if (l1.ok) {
        result.pool = l1.state.pool; result.period = l1.state.period; result.now_codes = l1.state.now_codes;
        fxsKV("天天乐", "奖池 " + (l1.state.pool || 0).toFixed(2) + " 元｜本期 #" + fxsFmt(l1.state.period) +
            "｜奖码 " + fxsFmt(l1.state.now_codes) + " 张 / 上期 " + fxsFmt(l1.state.prev_codes) + " 张");
    } else {
        fxsFail(l1.reason);
    }
    if (!s1.ok || !l1.ok) {
        result.reason = [s1.ok ? "" : s1.reason, l1.ok ? "" : l1.reason].filter(Boolean).join("；");
        return result;
    }

    fxsSec("象币签到与任务");
    await fxsDoCoinSign(acc, actions);
    if (actions.length && !actions[actions.length - 1].ok && /登录态失效或受限/.test(actions[actions.length - 1].detail || "")) {
        result.reason = actions[actions.length - 1].detail;
        return result;
    }
    if (cfg.coinTasks) {
        let s2 = await fxsFetchScore(acc);
        await fxsDoCoinTasks(acc, s2.ok ? s2.state : s1.state, actions, cfg);
        const s3 = await fxsFetchScore(acc);
        if (s3.ok) { result.score = s3.state.score; result.today = s3.state.today; }
    } else {
        fxsKV("跳过", "象币任务（开关已关）");
    }

    fxsSec("天天乐签到 / 奖码任务 / 领奖");
    let lNow = l1.state;
    await fxsDoLotterySign(acc, lNow, actions);
    await fxsDoLotteryTasks(acc, lNow, actions, cfg);
    const l2 = await fxsFetchLottery(acc);
    if (l2.ok) lNow = l2.state;
    await fxsDoLotteryClaim(acc, actions, notes);
    const l3 = await fxsFetchLottery(acc);
    if (l3.ok) lNow = l3.state;
    result.now_codes = lNow.now_codes;
    if (lNow.win_known) {
        if (lNow.winning) fxsKV("开奖结果", "中奖 " + (lNow.win_amount_text || "0.00 元"));
        else fxsKV("开奖结果", "未中奖");
    } else fxsKV("开奖结果", "未查询到" + (lNow.win_reason ? "（" + lNow.win_reason + "）" : ""));

    fxsSec("提现");
    if (!cfg.withdraw) {
        fxsKV("提现", "未开启（要提交提现请在插件参数里打开 withdraw）");
        try { result.withdraw_states = await fxsFetchWithdrawInfo(acc, cfg.withdrawTypes); } catch (e) { result.withdraw_states = {}; }
    } else {
        result.withdraw_states = await fxsFetchWithdrawInfo(acc, cfg.withdrawTypes);
        await fxsDoWithdraw(acc, result.withdraw_states, actions);
        result.withdraw_states = await fxsFetchWithdrawInfo(acc, cfg.withdrawTypes);
    }
    const wstates = result.withdraw_states || {};
    const unbound = Object.keys(wstates).some(function (k) { return wstates[k] && wstates[k].ok && !wstates[k].account_bound; });
    if (unbound) notes.push("提现账号未绑定，请在 App 里绑定支付宝提现账号");

    const failed = actions.filter(function (a) { return !a.ok; });
    if (failed.length) {
        result.reason = failed.slice(0, 3).map(function (a) { return a.detail; }).join("；");
    } else {
        result.ok = true;
    }
    result.elapsed = fxsMs(t0);
    return result;
}

/* ================= 抓包 ================= */
function fxsCapture() {
    const headers = ($request && $request.headers) || {};
    const pick = function (name) {
        const keys = Object.keys(headers);
        for (let i = 0; i < keys.length; i++) {
            if (keys[i].toLowerCase() === name.toLowerCase()) return String(headers[keys[i]] || "");
        }
        return "";
    };
    let token = pick("token").trim();
    let h5token = "", uid = "", did = pick("did").trim(), finger = "";
    const h5tkRaw = pick("h5-tk").trim();
    if (h5tkRaw) {
        try {
            const tk = JSON.parse(h5tkRaw);
            h5token = String(tk.token || "");
            uid = String(tk.uid || "");
            did = String(tk.did || did);
            finger = String(tk.finger || "");
        } catch (e) { fxsDbg("h5-tk 头解析失败"); }
    }
    const stiRaw = pick("sti-data").trim();
    if (!uid && stiRaw) {
        try { uid = String((JSON.parse(stiRaw) || {}).uid || ""); } catch (e) {}
    }
    if (!token && !h5token) { fxsDbg("该请求没有 token / h5-tk 头，跳过抓取"); return; }
    const list = fxsLoadAccounts();
    const merged = fxsMergeAccount(list, { token: token, h5token: h5token, uid: uid, did: did, finger: finger, source: "抓包" });
    if (!merged.changed) { fxsDbg("CK 无变化"); return; }
    fxsSaveAccounts(merged.list);
    const st = (function () { try { return JSON.parse(fxsPrefsRead(FXS_STATE) || "{}") || {}; } catch (e) { return {}; } })();
    const now = Date.now();
    fxsOK("CK " + (merged.fresh ? "已获取" : "已更新") + "（token " + (token ? "有" : "无") + "｜h5token " + (h5token ? "有" : "无") + "｜uid " + (uid || "无") + "）");
    if (now - (st.lastCapNotify || 0) > 60000) {
        st.lastCapNotify = now;
        fxsPrefsWrite(JSON.stringify(st), FXS_STATE);
        fxsPush("CK 已获取", "登录凭证已保存（账号 " + (merged.list.length) + " 个），签名服务可用时即可自动跑任务");
    }
}

/* ================= 入口 ================= */
let FXS_CFG = null;

async function fxsMain() {
    const t0 = Date.now();
    FXS_CFG = fxsCfg();
    FXS_CFG.withdrawTypes = [12, 5];

    if (typeof $request !== "undefined" && $request && $request.headers) {
        fxsCapture();
        if (typeof $done === "function") $done({});
        return;
    }

    fxsBanner(FXS_NAME + "每日任务 v1.0.0");
    fxsStep("触发：定时任务（CRON）｜" + fxsStamp());
    fxsKV("签名服务", FXS_CFG.signBase + (FXS_CFG.signKey ? "（带 Key）" : "（未设 Key）"));

    let accounts = fxsLoadAccounts();
    const fromText = fxsAccountsFromText(FXS_CFG.config);
    if (fromText.length) {
        accounts = fromText;
        fxsKV("账号来源", "插件参数 config（" + accounts.length + " 个）");
    } else {
        fxsKV("账号来源", "本地抓包（" + accounts.length + " 个）");
    }
    if (!accounts.length) {
        fxsFail("没有账号凭证：先在 App 里点一下任意页面抓包，或在插件参数 config 里粘贴 FXS_TOKEN=…");
        fxsPush("未获取 CK", "打开粉象生活 App 进任意页面一次（抓包）后重跑，或在插件参数里粘贴 token 配置");
        fxsBanner("结束｜耗时 " + fxsMs(t0));
        if (typeof $done === "function") $done();
        return;
    }

    fxsStep("签名服务预热");
    try {
        const w = await fxsSignWarmup();
        fxsOK("签名服务可用（" + w + "）");
    } catch (e) {
        const msg = String(e && e.message ? e.message : e);
        fxsFail("签名服务不可用：" + msg);
        fxsLog("  → 原生与 H5 接口都必须先拿 sign，签名服务不通就一个任务都跑不了");
        fxsLog("  → 处理：把插件参数 signApiBase 改成你自己的签名服务地址（算法名 fxs_native_sign / fxs_h5_sign）");
        fxsPush("签名服务不可用", msg.slice(0, 120));
        fxsBanner("结束｜耗时 " + fxsMs(t0));
        if (typeof $done === "function") $done();
        return;
    }

    const results = [];
    for (let i = 0; i < accounts.length; i++) {
        if (i > 0) {
            const d = FXS_CFG.delayMin + Math.random() * Math.max(FXS_CFG.delayMax - FXS_CFG.delayMin, 0);
            await fxsSleep(Math.round(d * 1000));
        }
        let r;
        try {
            r = await fxsRunAccount(accounts[i], i + 1, FXS_CFG);
        } catch (e) {
            r = { index: i + 1, display: accounts[i].mobile ? fxsMaskMobile(accounts[i].mobile) : "(" + (i + 1) + ")", ok: false, reason: "未处理异常：" + String(e && e.message ? e.message : e), actions: [], notes: [] };
            fxsFail(r.reason);
        }
        results.push(r);
    }
    fxsSaveAccounts(accounts);

    fxsSec("汇总");
    const okN = results.filter(function (r) { return r.ok; }).length;
    results.forEach(function (r) {
        fxsKV(r.display, (r.ok ? "成功" : "失败") + "｜象币 " + fxsFmt(r.score) + "（今日 +" + fxsFmt(r.today) + "）｜奖码 " + fxsFmt(r.now_codes) +
            "｜动作 " + (r.actions || []).filter(function (a) { return a.ok; }).length + "/" + (r.actions || []).length + (r.reason ? "｜" + r.reason : ""));
    });
    const lines = ["成功 " + okN + "｜失败 " + (results.length - okN)];
    results.forEach(function (r) {
        if (!r.ok) lines.push(r.display + "：" + (r.reason || "失败"));
    });
    fxsPush("每日任务 " + (okN === results.length ? "全部成功" : "部分失败"), lines.join("\n"));
    fxsBanner("完成｜总耗时 " + fxsMs(t0));
    if (typeof $done === "function") $done();
}

fxsMain().catch(function (e) {
    fxsFail("脚本异常：" + String(e && e.message ? e.message : e));
    fxsPush("脚本异常", String(e && e.message ? e.message : e).slice(0, 120));
    try { if (typeof $done === "function") $done(); } catch (x) {}
});
