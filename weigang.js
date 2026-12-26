/**
 * 卫岗牛奶 · 微信小程序每日签到（Loon 版）
 * v1.0.0 —— 转换自 ZenmoFeiShi/Qx 的 weigang.js (1.0.0, 2026/12/26)
 * ------------------------------------------------------------------
 * 链路：抓登录态（uic passport 响应 / 请求头 / h5 请求）→ get-webview-ticket 续期
 *       → h5 校验 hasLogin → 动态取 checkInId → 查活动 → 提交签到 → 回读核对
 *       → 连签档位明细 + 本月已签天数 + 当前积分 → 通知
 * 店铺隔离：appId=wx4aecbcde2d174feb、kdt_id=93047526，任一不匹配的请求一律不采凭证
 * 与 QX 版的差异：见 README 的「卫岗牛奶」章节（$task.fetch→$httpClient、$prefs→$persistentStore、
 * 跳转由 Loon 自动跟随、校验以 Extra-Data.sid 为准）
 */

const WG_NAME = "卫岗牛奶";
const WG_VER = "1.0.0";
const WG_KEY = "weigang_loon_auth_v1";
const WG_SEEN_KEY = "weigang_loon_seen_v1";
const WG_META_KEY = "weigang_loon_meta_v1";
const WG_SNAP_KEY = "weigang_loon_reqsnap_v1";
const WG_APPID = "wx4aecbcde2d174feb";
const WG_KDT = "93047526";
const WG_CHECKIN_FALLBACK = "2889270";
const WG_MP_VER = "2.256.7";
const WG_UIC = "https://uic.youzan.com";
const WG_H5 = "https://h5.youzan.com";
const WG_TIMEOUT = 20000;
const WG_UA_UIC = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x18005131) NetType/WIFI Language/zh_CN";
const WG_UA_H5 = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x18005131) NetType/WIFI Language/zh_CN miniProgram/" + WG_APPID;

/* ================= 参数 / 日志 ================= */
let WG_LV = 2; // 1=简洁 2=标准 3=详细
let WG_CFG = null;

function wgBool(v, dflt) {
    if (v === undefined || v === null || v === "") return dflt;
    const s = String(v).toLowerCase();
    return !(s === "false" || s === "0" || s === "off" || s === "no" || s === "关" || s === "否");
}
function wgArgs() {
    let raw = null;
    try { raw = (typeof $argument === "undefined") ? null : $argument; } catch (e) { raw = null; }
    if (typeof raw === "string" && raw.trim()) {
        const out = {};
        raw.split(/[&\n;]/).forEach(function (p) {
            const i = p.indexOf("=");
            if (i <= 0) return;
            let v = p.slice(i + 1).trim();
            try { v = decodeURIComponent(v); } catch (e) {}
            out[p.slice(0, i).trim()] = v;
        });
        return out;
    }
    if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw;
    return {};
}
function wgCfg() {
    const a = wgArgs();
    const lv = String(a.level || "标准");
    const level = lv.indexOf("简洁") === 0 ? 1 : lv.indexOf("详细") === 0 ? 3 : lv.indexOf("静默") === 0 ? 0 : 2;
    return {
        level: level,
        refresh: wgBool(a.refreshCk, true),
        detail: wgBool(a.detail, true),
        full: wgBool(a.fullNotify, false)
    };
}
function wgSafeText(s) {
    let out = String(s === undefined || s === null ? "" : s);
    out = out.replace(/YZ[0-9A-Za-z]{20,}/g, "YZ***");
    out = out.replace(/\b[0-9a-fA-F]{28,40}\b/g, "<hex>");
    out = out.replace(/1[3-9]\d{9}/g, function (m) { return m.slice(0, 3) + "****" + m.slice(7); });
    out = out.replace(/([?&](?:access_token|accessToken|login_ticket|ticket|sid)=)[^&#\s]+/gi, "$1***");
    return out;
}
function wgOut(line) { try { console.log("[" + WG_NAME + "] " + wgSafeText(line)); } catch (e) {} }
function wgLog(line) { if (WG_LV >= 1) wgOut(line); }
function wgV(line) { if (WG_LV >= 3) wgOut(line); }
function wgQuiet(line) { wgOut(line); }
function wgBanner(t) { wgLog("════════ " + t + " ════════"); }
function wgSec(t) { wgLog("── " + t + " ──"); }
function wgStep(t) { wgLog("▶ " + t); }
function wgOK(t) { wgLog("  ✓ " + t); }
function wgWarn(t) { wgLog("  ! " + t); }
function wgFail(t) { wgLog("  ✗ " + t); }
function wgKV(k, v) { wgLog("  " + k + "：" + v); }
function wgMs(t) { const d = Date.now() - Number(t || 0); return d < 1000 ? d + "ms" : (d / 1000).toFixed(1) + "s"; }
function wgPad(n) { return n < 10 ? "0" + n : String(n); }
function wgStamp() {
    const d = new Date();
    return d.getFullYear() + "-" + wgPad(d.getMonth() + 1) + "-" + wgPad(d.getDate()) + " " + wgPad(d.getHours()) + ":" + wgPad(d.getMinutes()) + ":" + wgPad(d.getSeconds());
}
function wgErrText(e) {
    if (!e) return "未知错误";
    if (typeof e === "string") return e;
    return String(e.message || e.error || "请求异常").slice(0, 120);
}
function wgSleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function wgTail(v) { const s = String(v || ""); return s ? ("尾号" + s.slice(-4)) : "无"; }
function wgMaskMobile(m) {
    const s = String(m || "");
    if (/^\d{11}$/.test(s)) return s.slice(0, 3) + "****" + s.slice(7);
    if (s.length >= 7) return s.slice(0, 2) + "****" + s.slice(-2);
    return "";
}

/* ================= 平台层 ================= */
function wgRead(k) {
    try {
        if (typeof $persistentStore !== "undefined" && $persistentStore.read) return $persistentStore.read(k) || "";
        if (typeof $prefs !== "undefined" && $prefs.valueForKey) return $prefs.valueForKey(k) || "";
    } catch (e) {}
    return "";
}
function wgWrite(v, k) {
    try {
        if (typeof $persistentStore !== "undefined" && $persistentStore.write) { $persistentStore.write(v, k); return true; }
        if (typeof $prefs !== "undefined" && $prefs.setValueForKey) { $prefs.setValueForKey(v, k); return true; }
    } catch (e) { wgWarn("写入存储失败：" + k + " -> " + wgErrText(e)); }
    return false;
}
function wgLoad(key) {
    try {
        const raw = wgRead(key);
        if (!raw) return {};
        const o = JSON.parse(raw);
        return (o && typeof o === "object") ? o : {};
    } catch (e) {
        wgWarn("读取存储失败：" + key + " -> " + wgErrText(e));
        return {};
    }
}
function wgSave(key, obj) { return wgWrite(JSON.stringify(obj || {}), key); }
function wgNotify(title, subtitle, body) {
    const lines = String(body || "").split("\n");
    wgLog("🔔 「" + title + "」" + subtitle + (lines[0] ? "｜" + lines[0] : ""));
    for (let i = 1; i < lines.length; i++) if (lines[i]) wgLog("    " + lines[i]);
    try {
        if (typeof $notification !== "undefined" && $notification.post) $notification.post(String(title), String(subtitle || ""), String(body || ""));
        else if (typeof $notify === "function") $notify(String(title), String(subtitle || ""), String(body || ""));
    } catch (e) { wgWarn("通知发送失败：" + wgErrText(e)); }
}
function wgHttp(url, headers, label) {
    return new Promise(function (resolve, reject) {
        let settled = false;
        const ok = function (status, hdrs, body) {
            if (settled) return;
            settled = true;
            wgV("网络：" + label + " -> HTTP " + status + "，长度=" + String(body || "").length);
            resolve({ status: Number(status) || 0, headers: hdrs || {}, body: String(body === undefined || body === null ? "" : body) });
        };
        const no = function (err) {
            if (settled) return;
            settled = true;
            wgWarn("网络异常：" + label + " -> " + wgErrText(err));
            reject(new Error(wgErrText(err)));
        };
        try {
            const opt = { url: String(url), headers: headers || {}, timeout: WG_TIMEOUT };
            if (typeof $httpClient !== "undefined" && $httpClient.get) {
                $httpClient.get(opt, function (err, resp, data) {
                    if (err) return no(err);
                    const hd = (resp && resp.headers) || {};
                    const st = (resp && (resp.status || resp.statusCode)) || 0;
                    ok(st, hd, data === undefined || data === null ? (resp && resp.body) : data);
                });
                return;
            }
            if (typeof $task !== "undefined" && $task.fetch) {
                $task.fetch({ url: opt.url, headers: opt.headers }).then(function (r) {
                    ok((r && (r.statusCode || r.status)) || 0, (r && r.headers) || {}, (r && r.body) || "");
                }, no);
                return;
            }
            no(new Error("当前环境不支持网络请求"));
        } catch (e) { no(e); }
    });
}
async function wgGetJson(url, headers, label) {
    const r = await wgHttp(url, headers, label || "GET");
    return { status: r.status, headers: r.headers, obj: wgParseJson(r.body), raw: r.body };
}
function wgParseJson(s) {
    try { return JSON.parse(String(s || "")); }
    catch (e) { return null; }
}

/* ================= 通用小工具 ================= */
function wgHdr(headers, name) {
    const h = headers || {};
    const keys = Object.keys(h);
    for (let i = 0; i < keys.length; i++) if (keys[i].toLowerCase() === String(name).toLowerCase()) return h[keys[i]];
    return undefined;
}
function wgPathOf(url) {
    try {
        const m = String(url || "").match(/^https?:\/\/([^\/]+)(\/[^?#]*)?/i);
        return m ? m[1] + (m[2] || "/") : String(url || "").split("?")[0];
    } catch (e) { return "unknown"; }
}
function wgCkParse(str) {
    const out = {};
    String(str || "").split(";").forEach(function (part) {
        const p = part.trim();
        const i = p.indexOf("=");
        if (i > 0) {
            const k = p.slice(0, i).trim();
            if (k) out[k] = p.slice(i + 1).trim();
        }
    });
    return out;
}
function wgCkStr(obj) { return Object.keys(obj || {}).map(function (k) { return k + "=" + obj[k]; }).join("; "); }
function wgCkNames(str) { return Object.keys(wgCkParse(String(str || ""))).join(",") || "无"; }
function wgSetCookieList(headers) {
    const raw = wgHdr(headers, "Set-Cookie");
    if (!raw) return [];
    if (Array.isArray(raw)) return raw.map(function (x) { return String(x); }).filter(Boolean);
    return String(raw).split(/,\s*(?=[A-Za-z0-9_][A-Za-z0-9_.-]*=)/).map(function (x) { return x.trim(); }).filter(Boolean);
}
function wgMergeSetCookies(cookieStr, headers) {
    const obj = wgCkParse(cookieStr);
    wgSetCookieList(headers).forEach(function (line) {
        const semi = line.indexOf(";");
        const kv = (semi >= 0 ? line.slice(0, semi) : line).trim();
        const eq = kv.indexOf("=");
        if (eq <= 0) return;
        const k = kv.slice(0, eq).trim();
        const v = kv.slice(eq + 1);
        if ((v === "" && /Max-Age\s*=\s*0|1970/i.test(line)) || k === "guide-relation-params-order") delete obj[k];
        else obj[k] = v;
    });
    return obj;
}
function wgPinSessionCookie(cookieObj, sid) {
    const out = {};
    Object.keys(cookieObj || {}).forEach(function (k) { out[k] = cookieObj[k]; });
    if (sid) out["KDTWEAPPSESSIONID"] = sid;
    return out;
}
function wgDropSessionCookies(cookieObj) {
    const out = {};
    Object.keys(cookieObj || {}).forEach(function (k) {
        if (["KDTSESSIONID", "nobody_sign", "KDTWEAPPSESSIONID"].indexOf(k) < 0) out[k] = cookieObj[k];
    });
    return out;
}
function wgPinKdtCookie(cookieStr) {
    const obj = wgCkParse(cookieStr || "");
    obj["_kdt_id_"] = WG_KDT;
    return wgCkStr(obj);
}
function wgQuery(url) {
    const out = {};
    const i = String(url || "").indexOf("?");
    if (i < 0) return out;
    const qs = String(url).slice(i + 1).split("#")[0];
    qs.split("&").forEach(function (kv) {
        if (!kv) return;
        const eq = kv.indexOf("=");
        const k = eq >= 0 ? kv.slice(0, eq) : kv;
        const v = eq >= 0 ? kv.slice(eq + 1) : "";
        try { out[decodeURIComponent(k.replace(/\+/g, " "))] = decodeURIComponent(v.replace(/\+/g, " ")); }
        catch (e) { out[k] = v; }
    });
    return out;
}
function wgBuildQs(params) {
    return Object.keys(params || {}).filter(function (k) {
        return params[k] !== undefined && params[k] !== null && params[k] !== "";
    }).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(String(params[k])); }).join("&");
}
function wgBodyParams(body) {
    if (!body) return {};
    if (typeof body === "object") return body;
    const str = String(body);
    try {
        const o = JSON.parse(str);
        if (o && typeof o === "object") return o;
    } catch (e) {}
    const out = {};
    str.split("&").forEach(function (kv) {
        const i = kv.indexOf("=");
        if (i > 0) {
            try { out[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); }
            catch (e) { out[kv.slice(0, i)] = kv.slice(i + 1); }
        }
    });
    return out;
}
function wgRefererAppId(headers) {
    const ref = String(wgHdr(headers, "Referer") || "");
    const m = ref.match(/servicewechat\.com\/([^\/]+)\//i);
    return m ? m[1] : "";
}

/* ================= 店铺隔离 ================= */
function wgIsOurShop(url, headers, body, respData, ed) {
    const q = wgQuery(url);
    const bp = wgBodyParams(body);
    const reqCkObj = wgCkParse(String(wgHdr(headers, "Cookie") || ""));
    const refApp = wgRefererAppId(headers);
    if (refApp && refApp !== WG_APPID) return false;
    const apps = [refApp, q.app_id, q.appId, bp.app_id, bp.appId, ed && ed.app_id, ed && ed.appId, respData && respData.app_id, respData && respData.appId]
        .map(function (x) { return String(x || ""); }).filter(Boolean);
    const kdts = [q.kdt_id, q.kdtId, bp.kdt_id, bp.kdtId, ed && ed.kdt_id, ed && ed.kdtId, respData && respData.kdtId, respData && respData.kdt_id, reqCkObj._kdt_id_]
        .map(function (x) { return String(x || ""); }).filter(Boolean);
    if (apps.indexOf(WG_APPID) >= 0) return true;
    if (kdts.indexOf(WG_KDT) >= 0) return true;
    return false;
}
function wgExtraDataObj(st, bizEnv) {
    const base = (st.extraData && typeof st.extraData === "object") ? st.extraData : {};
    const ed = {
        sid: st.sid || "",
        version: st.version || base.version || WG_MP_VER,
        clientType: "weapp-miniprogram",
        client: "weapp",
        bizEnv: bizEnv !== undefined ? bizEnv : (base.bizEnv || "wsc"),
        ftime: Date.now()
    };
    if (base.uuid) ed.uuid = base.uuid;
    return ed;
}
function wgBaseParams(st) {
    const p = { app_id: WG_APPID, kdt_id: WG_KDT, appId: WG_APPID, kdtId: WG_KDT };
    if (st.accessToken) p.access_token = st.accessToken;
    return p;
}
function wgHeaders(st, isH5, useCookie, withEd, bizEnv) {
    const appId = st.appId || WG_APPID;
    const h = {
        "User-Agent": isH5 ? WG_UA_H5 : WG_UA_UIC,
        "Accept": "application/json, text/plain, */*",
        "Referer": "https://servicewechat.com/" + appId + "/107/page-frame.html"
    };
    if (withEd !== false && st.sid) h["Extra-Data"] = JSON.stringify(wgExtraDataObj(st, bizEnv));
    if (useCookie && st.cookie) h["Cookie"] = wgPinKdtCookie(st.cookie);
    return h;
}
function wgMergeIntoJar(st, headers) {
    const merged = wgMergeSetCookies(st.cookie || "", headers);
    st.cookie = wgCkStr(wgPinSessionCookie(merged, st.sid));
}
function wgIsAuthMsg(code, msg) {
    const m = String(msg || "");
    if (Number(code) === 1000000002 || /已达最大参与次数|已签|已经签/i.test(m)) return false;
    return /token.*(?:invalid|expired|error)|未登录|请先登录|登录失效|登录过期|session.*(?:invalid|expired)|invalid.*session|未授权|授权过期/i.test(m);
}
function wgShouldNotifySid(meta, sid, field, cooldownMs) {
    const now = Date.now();
    if (sid && meta[field + "Sid"] === sid) return false;
    if (now - Number(meta[field + "At"] || 0) < (cooldownMs || 60000)) return false;
    meta[field + "Sid"] = sid || "";
    meta[field + "At"] = now;
    return true;
}

/* ================= 抓包 ================= */
function wgSnapSave(req) {
    try {
        wgSave(WG_SNAP_KEY, {
            url: String(req.url || ""),
            method: String(req.method || "GET"),
            headers: { cookie: String(wgHdr(req.headers, "Cookie") || ""), referer: String(wgHdr(req.headers, "Referer") || ""), ed: String(wgHdr(req.headers, "Extra-Data") || "") },
            at: Date.now()
        });
    } catch (e) {}
}
function wgSnapLoad() {
    const s = wgLoad(WG_SNAP_KEY);
    if (!s || !s.url) return null;
    if (Date.now() - Number(s.at || 0) > 30000) return null;
    return s;
}

function wgCapture() {
    const hasReq = (typeof $request !== "undefined" && $request) ? true : false;
    const hasResp = (typeof $response !== "undefined" && $response) ? true : false;
    if (!hasReq && !hasResp) return;

    let req = hasReq ? $request : null;
    if (!hasReq) {
        // 个别 Loon 版本 response 脚本里没有 $request，用请求阶段留的 30 秒快照兜底
        const snap = wgSnapLoad();
        if (snap) req = { url: snap.url, method: snap.method, headers: { Cookie: snap.headers.cookie, Referer: snap.headers.referer, "Extra-Data": snap.headers.ed }, body: "" };
        else { wgWarn("response 阶段拿不到 $request 也无可复用快照，跳过本次抓包"); return; }
    }
    if (String(req.method || "GET").toUpperCase() === "OPTIONS") return;

    const url = String(req.url || "");
    const hm = url.match(/^https?:\/\/([^\/]+)/i);
    const host = hm ? hm[1].toLowerCase() : "";
    const path = url.split("?")[0].replace(/^https?:\/\/[^\/]+/i, "") || "/";
    const q = wgQuery(url);
    const reqHeaders = req.headers || {};
    const reqCk = String(wgHdr(reqHeaders, "Cookie") || "");
    const reqCkObj = wgCkParse(reqCk);
    let ed = {};
    const edRaw = wgHdr(reqHeaders, "Extra-Data");
    if (edRaw) {
        const parsed = typeof edRaw === "string" ? wgParseJson(edRaw) : edRaw;
        if (parsed && typeof parsed === "object") ed = parsed;
    }

    const state = wgLoad(WG_KEY);
    const meta = wgLoad(WG_META_KEY);
    const isResp = hasResp && typeof $response.body !== "undefined";
    wgLog("捕获命中：" + (isResp ? "response" : "request") + " " + String(req.method || "GET").toUpperCase() + " " + wgPathOf(url));

    /* ---- uic passport ---- */
    if (host === "uic.youzan.com" && path.indexOf("/passport/") === 0) {
        if (isResp && $response.body) {
            const obj = wgParseJson($response.body);
            const d = (obj && Number(obj.code) === 0) ? obj.data : null;
            if (!wgIsOurShop(url, reqHeaders, req && req.body, d, ed)) {
                wgLog("auth 响应非卫岗店铺（appId/kdtId 不匹配），忽略以防串店");
                return;
            }
            wgV("auth 响应：code=" + (obj && obj.code) + "，hasSessionId=" + Boolean(d && d.sessionId) + "，hasAccessToken=" + Boolean(d && d.accessToken));
            if (!d || !d.sessionId || !d.accessToken) return;
            const sid = String(d.sessionId);
            wgLog("捕获到登录态：sid=" + wgTail(sid) + "，手机号=" + (wgMaskMobile(d.mobile) || "未返回") +
                "，较原存储是否变化=" + (state.sid !== sid));
            let jar = {};
            if (state.sid && state.sid !== sid) jar = wgDropSessionCookies(wgCkParse(state.cookie || ""));
            else jar = wgCkParse(state.cookie || "");
            jar = wgMergeSetCookies(wgCkStr(jar), ($response && $response.headers) || {});
            jar["KDTWEAPPSESSIONID"] = sid;
            const next = {
                sid: sid,
                accessToken: String(d.accessToken || ""),
                refreshToken: d.refreshToken ? String(d.refreshToken) : (state.refreshToken || ""),
                appId: q.app_id || q.appId || state.appId || WG_APPID,
                kdtId: String(d.kdtId || q.kdt_id || q.kdtId || state.kdtId || WG_KDT),
                version: ed.version || state.version || WG_MP_VER,
                extraData: ed.sid !== undefined ? ed : (state.extraData || {}),
                cookie: wgCkStr(jar),
                mobile: d.mobile || state.mobile || "",
                nickname: d.nickName || d.nickname || state.nickname || "",
                userId: d.userId || state.userId || "",
                checkInId: state.checkInId || "",
                updatedAt: Date.now(),
                source: "auth"
            };
            wgSave(WG_KEY, next);
            wgSave(WG_SEEN_KEY, next);
            if (!state.sid || state.sid !== sid) {
                if (wgShouldNotifySid(meta, sid, "ckNotify", 5 * 60 * 1000)) {
                    wgSave(WG_META_KEY, meta);
                    wgNotify(WG_NAME, "登录凭证已自动获取", (next.mobile ? "账号 " + wgMaskMobile(next.mobile) + "\n" : "") + "已自动保存并开启会话续期");
                } else {
                    wgLog("新 sid 已保存，距上次通知不足冷却，本次只更新存储");
                }
            } else {
                wgLog("同一 sid 再次登录响应，静默刷新 accessToken/Cookie");
            }
            return;
        }

        if (!wgIsOurShop(url, reqHeaders, req && req.body, null, ed)) {
            wgLog("UIC 请求非卫岗店铺，忽略凭证捕获");
            return;
        }
        const at = String(q.access_token || q.accessToken || "");
        const sid = String(ed.sid || reqCkObj.KDTWEAPPSESSIONID || "");
        wgV("UIC 请求：sid=" + wgTail(sid) + "，accessToken长度=" + at.length + "，Cookie键=[" + wgCkNames(reqCk) + "]");
        if (!sid || sid.length < 20) {
            wgLog("未携带有效 sid，原样放行");
            return;
        }
        const seenJar = wgCkStr(wgPinSessionCookie(reqCkObj, sid));
        const seen = {
            sid: sid,
            accessToken: at || (state.sid === sid ? state.accessToken || "" : ""),
            appId: q.app_id || q.appId || WG_APPID,
            kdtId: String(q.kdt_id || q.kdtId || state.kdtId || WG_KDT),
            version: ed.version || state.version || WG_MP_VER,
            extraData: ed,
            cookie: seenJar,
            checkInId: state.checkInId || "",
            capturedAt: Date.now()
        };
        wgSave(WG_SEEN_KEY, seen);
        if (!state.sid) {
            wgSave(WG_KEY, Object.assign({}, seen, { mobile: "", nickname: "", userId: "", updatedAt: Date.now(), source: "header" }));
            if (wgShouldNotifySid(meta, sid, "ckNotify", 5 * 60 * 1000)) {
                wgSave(WG_META_KEY, meta);
                wgNotify(WG_NAME, "登录凭证已自动获取", "已自动保存，每日自动签到与续期");
            } else wgOK("凭证已保存（通知冷却中，不重复弹窗）");
        } else if (state.sid === sid) {
            const mergedCk = {};
            const a = wgCkParse(state.cookie || "");
            Object.keys(a).forEach(function (k) { mergedCk[k] = a[k]; });
            Object.keys(reqCkObj).forEach(function (k) { if (reqCkObj[k] !== "") mergedCk[k] = reqCkObj[k]; });
            wgSave(WG_KEY, Object.assign({}, state, {
                accessToken: at || state.accessToken || "",
                cookie: wgCkStr(wgPinSessionCookie(mergedCk, sid)),
                version: ed.version || state.version || WG_MP_VER,
                extraData: Object.keys(ed).length ? ed : (state.extraData || {}),
                updatedAt: Date.now()
            }));
            wgLog("UIC 同 sid 请求：已合并最新 Cookie/Token");
        } else {
            wgLog("UIC 新 sid 与主存储不同：存为候选（待任务校验 hasLogin 后切换）");
        }
        return;
    }

    /* ---- h5 ---- */
    if (host === "h5.youzan.com") {
        if (!wgIsOurShop(url, reqHeaders, req && req.body, null, ed)) return;
        const at = String(q.accessToken || q.access_token || "");
        const sid = String(ed.sid || reqCkObj.KDTWEAPPSESSIONID || "");
        const cid = q.checkinId || q.checkin_id || "";
        if (!sid || sid.length < 20) {
            if (cid && state.sid) {
                wgSave(WG_KEY, Object.assign({}, state, { checkInId: String(cid) }));
                wgLog("H5 请求无 sid，但更新到 checkInId=" + cid);
            } else {
                wgV("H5 请求无有效 sid，忽略");
            }
            return;
        }
        const seen = {
            sid: sid,
            accessToken: at.length >= 20 ? at : (state.sid === sid ? state.accessToken || "" : ""),
            appId: q.app_id || q.appId || WG_APPID,
            kdtId: String(q.kdt_id || q.kdtId || reqCkObj._kdt_id_ || state.kdtId || WG_KDT),
            version: ed.version || state.version || WG_MP_VER,
            extraData: Object.keys(ed).length ? ed : (state.extraData || {}),
            cookie: wgCkStr(wgPinSessionCookie(reqCkObj, sid)),
            checkInId: String(cid || state.checkInId || ""),
            capturedAt: Date.now()
        };
        wgSave(WG_SEEN_KEY, seen);
        if (!state.sid) {
            wgSave(WG_KEY, Object.assign({}, seen, { mobile: "", nickname: "", userId: "", updatedAt: Date.now(), source: "h5" }));
            if (wgShouldNotifySid(meta, sid, "ckNotify", 5 * 60 * 1000)) {
                wgSave(WG_META_KEY, meta);
                wgNotify(WG_NAME, "登录凭证已自动获取", "已自动保存，每日自动签到与续期");
            } else wgOK("凭证已保存（通知冷却中）");
        } else if (state.sid === sid) {
            const mergedCk = wgCkParse(state.cookie || "");
            Object.keys(reqCkObj).forEach(function (k) {
                if (["KDTSESSIONID", "KDTWEAPPSESSIONID", "nobody_sign", "_kdt_id_", "acw_tc"].indexOf(k) >= 0 || mergedCk[k] === undefined) mergedCk[k] = reqCkObj[k];
            });
            wgSave(WG_KEY, Object.assign({}, state, {
                accessToken: at.length >= 20 ? at : state.accessToken || "",
                cookie: wgCkStr(wgPinSessionCookie(mergedCk, sid)),
                checkInId: String(cid || state.checkInId || ""),
                updatedAt: Date.now()
            }));
            wgLog("H5 同 sid 请求：已合并会话 Cookie（键=[" + wgCkNames(reqCk) + "]）");
        } else {
            wgLog("H5 新 sid 与主存储不同：存为候选 sid=" + wgTail(sid));
        }
    }
}

/* ================= 登录态续期与校验 ================= */
async function wgCheckLogin(st, useCookie) {
    try {
        const u = WG_H5 + "/wscaccount/api/authorize/data.json?" + wgBuildQs(wgBaseParams(st));
        const r = await wgGetJson(u, wgHeaders(st, true, useCookie !== false && !!st.cookie, true, "wsc"), "GET authorize/data");
        const objCk = wgCkParse(st.cookie || "");
        const hasWeappCk = objCk.KDTWEAPPSESSIONID === st.sid;
        wgMergeIntoJar(st, r.headers);
        if (st.sid && !hasWeappCk) st.cookie = wgCkStr(wgPinSessionCookie(wgCkParse(st.cookie), st.sid));
        const ui = (r.obj && Number(r.obj.code) === 0 && r.obj.data) ? r.obj.data.userInfo : null;
        if (ui && ui.hasLogin === true) {
            st.mobile = ui.mobile || st.mobile || "";
            st.nickname = ui.nickname || st.nickname || "";
            st.userId = ui.userId || st.userId || "";
            wgOK("登录态校验通过 hasLogin=true（账号 " + (wgMaskMobile(st.mobile) || "已登录") + "，sid " + wgTail(st.sid) + "）");
            return { ok: true, user: ui };
        }
        wgWarn("登录态校验未通过：code=" + (r.obj && r.obj.code) + "，hasLogin=" + (ui ? ui.hasLogin : "无") +
            "，msg=" + ((r.obj && r.obj.msg) || ("HTTP " + r.status)));
        return { ok: false, msg: (r.obj && r.obj.msg) || ("HTTP " + r.status) };
    } catch (e) {
        wgWarn("登录态校验异常：" + wgErrText(e));
        return { ok: false, netError: true, msg: wgErrText(e) };
    }
}

async function wgRefreshCk(st) {
    wgLog("CK 续期：sid=" + wgTail(st.sid) + "，Cookie键=[" + wgCkNames(st.cookie) + "]");
    let ticket = "";
    try {
        const u = WG_UIC + "/passport/api/get-webview-ticket?" + wgBuildQs({
            app_id: st.appId || WG_APPID,
            kdt_id: st.kdtId || WG_KDT,
            access_token: st.accessToken || ""
        });
        const r = await wgGetJson(u, wgHeaders(st, false, true, true, ""), "GET get-webview-ticket");
        if (r.headers) wgMergeIntoJar(st, r.headers);
        if (r.obj && Number(r.obj.code) === 0 && r.obj.data && r.obj.data.ticket) {
            ticket = String(r.obj.data.ticket);
            wgOK("get-webview-ticket 成功：已拿到新 login_ticket（服务端同时滚续 30 天 KDTWEAPPSESSIONID）");
        } else {
            wgWarn("get-webview-ticket 未返回票据：code=" + (r.obj && r.obj.code) + "，msg=" + ((r.obj && r.obj.msg) || "空返回"));
        }
    } catch (e) {
        wgWarn("get-webview-ticket 请求失败：" + wgErrText(e));
    }

    // 票据本身已让服务端滚续了 30 天会话，先用 sid 直接校验；只有校验不通过才去跑 missioncenter 跳转
    let chk = await wgCheckLogin(st, true);
    if (chk.ok) {
        if (ticket) wgV("票据已由服务端滚续，missioncenter 跳转本次跳过（sid 校验已通过）");
    } else if (ticket) {
        wgWarn("sid 校验未通过，尝试 missioncenter 票据跳转后再校验一次");
        try {
            const params = {
                login_ticket: ticket,
                weappType: "share",
                weappVersion: st.version || WG_MP_VER,
                mpVersion: st.version || WG_MP_VER,
                bizEnv: "wsc",
                accessToken: st.accessToken || "",
                kdt_id: st.kdtId || WG_KDT,
                isWeapp: 1
            };
            if (!st.accessToken && st.sid) params.sid = st.sid;
            const u = WG_H5 + "/wscuser/scrm/missioncenter?" + wgBuildQs(params);
            const r = await wgHttp(u, wgHeaders(st, true, true, true, "wsc"), "GET missioncenter(续期)");
            if (r.headers) wgMergeIntoJar(st, r.headers);
            const scNames = (wgSetCookieList(r.headers) || []).map(function (x) { return String(x).split("=")[0]; }).join(",");
            wgLog("missioncenter 跳转：HTTP " + r.status + (scNames ? "，下发 Cookie 键：" + scNames : "，未下发新 Cookie"));
        } catch (e) {
            // Loon 会自动跟随 3xx，该跳转目标偶发不是合法 URL（报 Invalid url），属跳转地址问题，不是凭证问题
            const t = wgErrText(e);
            if (/Invalid url|invalid url|Can not find host/i.test(t)) wgLog("missioncenter 跳转地址 Loon 无法解析（该 hop 可省，会话已由 sid 保证）");
            else wgWarn("missioncenter 跳转失败（不影响 sid 鉴权）：" + t);
        }
        chk = await wgCheckLogin(st, true);
        chk.recheck = true;
    }
    chk.ticket = !!ticket;
    wgLog("本轮续期校验：ok=" + chk.ok + "｜票据=" + (ticket ? "已取到" : "未取到") + (chk.ok ? "" : "｜原因=" + (chk.msg || "")));
    return chk;
}

async function wgEnsureCk(st, seen) {
    if (st.sid || (st.cookie && st.cookie.indexOf("KDTSESSIONID=") >= 0)) {
        const r = await wgRefreshCk(st);
        if (r.ok) {
            st.lastRefreshAt = Date.now();
            return { ok: true, ckStatus: r.ticket ? "已自动续期（票据已刷新）" : "会话有效（票据未取到，已校验）" };
        }
        if (!r.netError && !r.recheck) {
            wgLog("续期校验未通过，再用现有凭证直连校验一次");
            const direct = await wgCheckLogin(st, true);
            if (direct.ok) { st.lastRefreshAt = Date.now(); return { ok: true, ckStatus: "会话有效" }; }
        } else if (r.netError) {
            wgWarn("CK 校验遇到网络错误，本轮不判定凭证失效");
            return { ok: false, network: true, msg: r.msg || "网络请求失败" };
        }
    } else {
        wgLog("本地无主 sid 且无 KDTSESSIONID，进入候选凭证检查");
    }

    if (seen && seen.sid && seen.sid !== st.sid && (!seen.kdtId || String(seen.kdtId) === WG_KDT)) {
        const cand = Object.assign({}, st, {
            sid: seen.sid,
            accessToken: seen.accessToken || "",
            appId: WG_APPID,
            kdtId: WG_KDT,
            cookie: wgPinKdtCookie(seen.cookie || ""),
            version: seen.version || st.version || WG_MP_VER,
            extraData: seen.extraData || {}
        });
        wgLog("尝试候选 sid " + wgTail(seen.sid) + " 续期并切换");
        const r = await wgRefreshCk(cand);
        const chk = r.ok ? r : await wgCheckLogin(cand, true);
        if (chk.ok) {
            st.sid = cand.sid;
            st.accessToken = cand.accessToken;
            st.cookie = cand.cookie;
            st.version = cand.version;
            st.extraData = cand.extraData;
            st.mobile = cand.mobile || st.mobile || "";
            st.nickname = cand.nickname || st.nickname || "";
            st.userId = cand.userId || st.userId || "";
            st.lastRefreshAt = Date.now();
            wgOK("候选 sid 通过校验，已切换为主凭证");
            return { ok: true, ckStatus: "已自动更新登录凭证", switched: true };
        }
        wgWarn("候选 sid 也未通过校验");
    }
    wgFail("主凭证与候选凭证均未通过 hasLogin 校验");
    return { ok: false, network: false, msg: "登录态已失效" };
}

function wgPersistTaskState(st, startAt) {
    try {
        const cur = wgLoad(WG_KEY);
        if (cur.sid && st.sid && cur.sid !== st.sid && Number(cur.updatedAt || 0) > Number(startAt || 0)) {
            cur.checkInId = cur.checkInId || st.checkInId || "";
            wgSave(WG_KEY, cur);
            wgLog("任务期间捕获到更新的 sid，保留新凭证不被本次旧 sid 覆盖");
            return;
        }
        const next = Object.assign({}, cur, {
            sid: st.sid || cur.sid || "",
            accessToken: st.accessToken || cur.accessToken || "",
            refreshToken: st.refreshToken || cur.refreshToken || "",
            appId: st.appId || cur.appId || WG_APPID,
            kdtId: st.kdtId || cur.kdtId || WG_KDT,
            version: st.version || cur.version || WG_MP_VER,
            extraData: st.extraData || cur.extraData || {},
            cookie: st.cookie || cur.cookie || "",
            mobile: st.mobile || cur.mobile || "",
            nickname: st.nickname || cur.nickname || "",
            userId: st.userId || cur.userId || "",
            checkInId: st.checkInId || cur.checkInId || "",
            lastRefreshAt: st.lastRefreshAt || cur.lastRefreshAt || 0,
            updatedAt: Date.now()
        });
        wgSave(WG_KEY, next);
        if (next.sid) {
            const seen = wgLoad(WG_SEEN_KEY);
            if (!seen.sid || seen.sid === next.sid) wgSave(WG_SEEN_KEY, next);
        }
    } catch (e) {
        wgWarn("保存任务状态异常：" + wgErrText(e));
    }
}

/* ================= 业务接口 ================= */
async function wgFetchCheckinId(st) {
    try {
        const u = WG_H5 + "/wscump/checkin/check-in-info.json?" + wgBuildQs(wgBaseParams(st));
        const r = await wgGetJson(u, wgHeaders(st, true, true, true, "wsc"), "GET check-in-info");
        if (r.headers) wgMergeIntoJar(st, r.headers);
        if (r.obj && Number(r.obj.code) === 0 && r.obj.data && r.obj.data.checkInId) {
            const cid = String(r.obj.data.checkInId);
            wgOK("动态获取 checkInId：" + cid);
            return cid;
        }
        wgWarn("动态获取 checkInId 未成功：code=" + (r.obj && r.obj.code));
    } catch (e) {
        wgWarn("获取 checkInId 异常：" + wgErrText(e));
    }
    return "";
}
async function wgFetchActivity(st, cid) {
    try {
        const u = WG_H5 + "/wscump/checkin/get_activity_by_yzuid_v2.json?" + wgBuildQs(Object.assign({}, wgBaseParams(st), { checkinId: cid }));
        const r = await wgGetJson(u, wgHeaders(st, true, true, true, "wsc"), "GET get_activity");
        if (r.headers) wgMergeIntoJar(st, r.headers);
        if (r.obj) { r.obj._httpStatus = r.status; return r.obj; }
        return { code: -999, _httpStatus: r.status, msg: r.status ? "HTTP " + r.status : "网络返回为空" };
    } catch (e) {
        wgWarn("查询签到状态异常：" + wgErrText(e));
        return { code: -1, _httpStatus: 0, msg: "网络异常：" + wgErrText(e) };
    }
}
async function wgSubmitCheckin(st, cid) {
    try {
        wgStep("提交签到：GET checkinV2.json，checkInId=" + cid);
        const u = WG_H5 + "/wscump/checkin/checkinV2.json?" + wgBuildQs(Object.assign({}, wgBaseParams(st), { checkinId: cid }));
        const r = await wgHttp(u, wgHeaders(st, true, true, true, "wsc"), "GET checkinV2");
        if (r.headers) wgMergeIntoJar(st, r.headers);
        const o = wgParseJson(r.body);
        if (o) { o._httpStatus = r.status; return o; }
        return { code: -999, _httpStatus: r.status, msg: r.status ? "HTTP " + r.status : "网络返回为空" };
    } catch (e) {
        wgWarn("签到请求网络异常：" + wgErrText(e) + "，稍后回读状态确认");
        return { code: -1, _networkError: true, _httpStatus: 0, msg: "网络异常：" + wgErrText(e) };
    }
}
async function wgFetchMonth(st, cid) {
    try {
        const now = new Date(Date.now() + 8 * 3600 * 1000);
        const u = WG_H5 + "/wscump/checkin/find_checkin_info_by_month.json?" + wgBuildQs(Object.assign({}, wgBaseParams(st), {
            checkin_id: cid,
            year: now.getUTCFullYear(),
            month: now.getUTCMonth() + 1
        }));
        const r = await wgGetJson(u, wgHeaders(st, true, true, true, "wsc"), "GET by_month");
        if (r.headers) wgMergeIntoJar(st, r.headers);
        if (r.obj && Number(r.obj.code) === 0 && r.obj.data) return r.obj.data;
        wgV("月历查询未成功：code=" + (r.obj && r.obj.code));
    } catch (e) {
        wgWarn("月历查询异常：" + wgErrText(e));
    }
    return null;
}
async function wgFetchPoints(st) {
    try {
        const u = WG_H5 + "/wscump/integral/user_points.json?" + wgBuildQs(wgBaseParams(st));
        const r = await wgGetJson(u, wgHeaders(st, true, true, true, "wsc"), "GET user_points");
        if (r.headers) wgMergeIntoJar(st, r.headers);
        if (r.obj && Number(r.obj.code) === 0 && r.obj.data) {
            const d = r.obj.data;
            if (d.current_points !== undefined && d.current_points !== null) return Number(d.current_points);
            if (d.real_points !== undefined && d.real_points !== null) return Number(d.real_points);
        }
        wgV("积分查询未成功：code=" + (r.obj && r.obj.code));
    } catch (e) {
        wgWarn("积分查询异常：" + wgErrText(e));
    }
    return null;
}

/* ================= 文案 ================= */
function wgPrizeText(prizes) {
    if (!Array.isArray(prizes) || !prizes.length) return "";
    const parts = [];
    prizes.forEach(function (p) {
        if (!p || typeof p !== "object") return;
        const d = p.desc;
        if (d && typeof d === "object") {
            const mid = d.middle !== undefined ? d.middle : (d.amount !== undefined ? d.amount : "");
            const s = String(d.left || "") + String(mid) + String(d.right || "");
            if (s.trim()) parts.push(s.trim());
        } else if (typeof d === "string" && d.trim()) parts.push(d.trim());
        else {
            const s = p.title || p.name || "";
            if (s) parts.push(String(s));
        }
    });
    return parts.join("、");
}
function wgItemLabel(item) {
    if (!item || typeof item !== "object") return "";
    const infos = (item.infos && typeof item.infos === "object") ? item.infos : {};
    const kind = typeof item.type === "string" ? item.type : "";
    const title = (typeof infos.title === "string" && infos.title.trim()) ? infos.title.trim()
        : (typeof item.title === "string" ? item.title.trim() : (typeof item.desc === "string" ? item.desc.trim() : ""));
    const amount = (infos.amount !== undefined && infos.amount !== null && infos.amount !== "") ? infos.amount
        : (item.amount !== undefined ? item.amount : "");
    const unit = infos.copyWriting || infos.unit || (kind === "credit" ? "积分" : "");
    let label = "";
    if (title) label = (/^\d+(?:\.\d+)?$/.test(title) && unit) ? title + unit : title;
    else if (amount !== "") label = String(amount) + String(unit || "");
    else if (item.points !== undefined && item.points !== null) label = String(item.points) + "积分";
    else label = kind === "credit" ? "积分" : kind === "coupon" ? "优惠券" : kind === "bonus" ? "赠品" : "奖励";
    if (item.isSuccess === false) {
        const why = String(item.msg || item.failMsg || item.sendFailInfo || "").slice(0, 30);
        label += why ? "（发放失败：" + why + "）" : "（发放失败）";
    }
    return label;
}
function wgExtractEarned(d) {
    const out = [];
    if (!d || typeof d !== "object") return out;
    if (Array.isArray(d.list)) d.list.forEach(function (item) { const s = wgItemLabel(item); if (s) out.push(s); });
    if (!out.length && Array.isArray(d.prizes)) {
        d.prizes.forEach(function (p) {
            if (p && p.points !== undefined) out.push(String(p.points) + "积分");
            else { const s = wgItemLabel(p || {}); if (s) out.push(s); }
        });
    }
    if (!out.length && (d.point || d.points)) out.push("+" + String(d.point || d.points) + "积分");
    return out;
}
function wgMilestoneLines(act) {
    const lines = [];
    const list = (act && Array.isArray(act.rewards)) ? act.rewards.slice() : [];
    list.sort(function (a, b) { return (Number(a.duration) || 0) - (Number(b.duration) || 0); });
    const days = (act && typeof act.continuesDay === "number" && !isNaN(act.continuesDay)) ? act.continuesDay : null;
    list.slice(0, 6).forEach(function (r) {
        const dur = Number(r.duration) || 0;
        const pt = wgPrizeText(r.prize) || r.name || r.title || "";
        const head = dur + "天" + (pt ? " " + pt : "");
        let stTxt = "";
        const fail = typeof r.sendFailInfo === "string" ? r.sendFailInfo.trim() : "";
        if (fail) stTxt = "发放异常（" + fail.slice(0, 24) + "）";
        else if (r.fetched === true || (r.receivedMark && !fail)) stTxt = "已发放";
        else if (days !== null && days >= dur) stTxt = "已达门槛";
        else if (days !== null) stTxt = "差 " + Math.max(0, dur - days) + " 天";
        lines.push(stTxt ? head + "：" + stTxt : head);
    });
    return lines;
}

/* ================= 主流程 ================= */
async function wgRunTask() {
    const t0 = Date.now();
    WG_CFG = wgCfg();
    WG_LV = WG_CFG.level;
    wgBanner(WG_NAME + "签到 v" + WG_VER);
    wgStep("触发：定时任务（CRON）｜" + wgStamp());
    try {
        await wgRunTaskInner(t0);
    } catch (e) {
        wgFail("任务未捕获异常：" + wgErrText(e));
        wgNotify(WG_NAME, "执行异常", wgErrText(e));
    } finally {
        if (WG_LV >= 1) wgQuiet("════════ 结束｜总耗时 " + wgMs(t0) + " ════════");
    }
}

async function wgRunTaskInner(t0) {
    const startAt = Date.now();
    const saved = wgLoad(WG_KEY);
    const seen = wgLoad(WG_SEEN_KEY);
    const st = {
        sid: saved.sid || "",
        accessToken: saved.accessToken || "",
        cookie: saved.cookie || "",
        appId: WG_APPID,
        kdtId: WG_KDT,
        version: saved.version || WG_MP_VER,
        extraData: saved.extraData || {},
        mobile: saved.mobile || "",
        nickname: saved.nickname || "",
        userId: saved.userId || "",
        checkInId: saved.checkInId || ""
    };
    st.cookie = wgPinKdtCookie(st.cookie);

    if (!st.sid && seen.sid && (!seen.kdtId || String(seen.kdtId) === WG_KDT)) {
        st.sid = seen.sid;
        st.accessToken = seen.accessToken || st.accessToken;
        st.cookie = seen.cookie || st.cookie;
        st.extraData = seen.extraData || st.extraData;
        wgLog("主存储无 sid，先用候选缓存启动");
    }
    wgKV("凭证", "sid " + wgTail(st.sid) + "｜token " + (st.accessToken ? "有" : "无") + "｜Cookie 长度 " + (st.cookie || "").length + "｜候选 sid " + wgTail(seen.sid));

    if (!st.sid && !/KDTSESSIONID=/.test(String(st.cookie || ""))) {
        wgFail("没有登录态：打开「卫岗牛奶」微信小程序进「我的」或签到页一次，脚本会自动捕获");
        wgNotify(WG_NAME, "未获取到登录凭证", "打开「卫岗牛奶」微信小程序进入「我的」或签到页，脚本会自动捕获凭证");
        return;
    }

    wgSec("步骤1 · 检查并续期登录态");
    const ck = WG_CFG.refresh ? await wgEnsureCk(st, seen) : await wgCheckLogin(st, true).then(function (r) { return { ok: r.ok, ckStatus: r.ok ? "会话有效（跳过续期）" : "", msg: r.msg }; });
    wgKV("CK 结论", "ok=" + ck.ok + "｜" + (ck.ckStatus || ck.msg || ""));
    if (!ck.ok) {
        wgPersistTaskState(st, startAt);
        if (ck.network) wgNotify(WG_NAME, "网络请求失败", "登录态校验暂时连不上服务器：" + (ck.msg || "") + "\n请稍后重跑");
        else wgNotify(WG_NAME, "登录凭证已失效", "已尝试续期与候选切换均未通过校验。\n请打开「卫岗牛奶」微信小程序进入「我的」或签到页，脚本会自动获取新凭证");
        return;
    }

    wgSec("步骤2 · 取签到活动 ID 与当前状态");
    let cid = await wgFetchCheckinId(st);
    if (cid) st.checkInId = cid;
    else {
        cid = st.checkInId || WG_CHECKIN_FALLBACK;
        wgKV("checkInId", "动态获取失败，用" + (st.checkInId ? "缓存" : "内置默认") + "值 " + cid);
    }
    st.checkInId = cid;
    wgKV("checkInId", cid);

    let actRes = await wgFetchActivity(st, cid);
    if (Number(actRes.code) === 160540418) {
        wgLog("状态查询返回 160540418，刷新 checkInId 后重查");
        cid = (await wgFetchCheckinId(st)) || cid;
        st.checkInId = cid;
        actRes = await wgFetchActivity(st, cid);
    }
    if (actRes && Number(actRes.code) !== 0 && (wgIsAuthMsg(actRes.code, actRes.msg) || actRes._httpStatus === 401 || actRes._httpStatus === 403)) {
        wgWarn("状态查询提示登录态异常，刷新 CK 后重查一次");
        await wgRefreshCk(st);
        actRes = await wgFetchActivity(st, cid);
    }
    wgKV("活动状态", "code=" + (actRes && actRes.code) + "｜msg=" + ((actRes && actRes.msg) || "无"));
    if (actRes && actRes.data) {
        wgKV("活动字段", "isOpen=" + actRes.data.isOpen + "｜isCheckin=" + actRes.data.isCheckin + "｜连签=" + actRes.data.continuesDay +
            "｜周期=" + actRes.data.cycleTimes + "｜档位=" + (Array.isArray(actRes.data.rewards) ? actRes.data.rewards.length : 0));
    }
    if (!actRes || Number(actRes.code) !== 0 || !actRes.data) {
        wgPersistTaskState(st, startAt);
        wgFail("获取签到信息失败");
        wgNotify(WG_NAME, "获取签到信息失败", (actRes && actRes.msg ? actRes.msg : "未知返回") + (actRes ? "（code=" + actRes.code + "）" : ""));
        return;
    }

    let act = actRes.data;
    let signLine = "";
    let earned = [];

    wgSec("步骤3 · 执行签到");
    if (act.isOpen === false) {
        wgLog("活动 isOpen=false，跳过签到");
        signLine = "签到活动未开启或已结束";
    } else if (act.isCheckin === true) {
        wgOK("服务端 isCheckin=true，今日已签，跳过重复提交");
        signLine = "今日已签到";
    } else {
        wgLog("服务端 isCheckin=false，开始签到");
        let res = await wgSubmitCheckin(st, cid);
        if (res && res._networkError) {
            wgWarn("签到请求网络异常，800ms 后回读 isCheckin 确认");
            await wgSleep(800);
            const chk2 = await wgFetchActivity(st, cid);
            if (chk2 && Number(chk2.code) === 0 && chk2.data) {
                act = chk2.data;
                if (act.isCheckin === true) {
                    res = { code: 0, data: { success: true, list: [] } };
                    wgLog("回读确认服务端已签到成功（网络异常但实际生效）");
                }
            }
        }
        if (res && Number(res.code) === 160540418) {
            wgLog("签到返回 160540418，刷新 checkInId 重试一次");
            cid = (await wgFetchCheckinId(st)) || cid;
            st.checkInId = cid;
            actRes = await wgFetchActivity(st, cid);
            if (actRes && Number(actRes.code) === 0 && actRes.data) {
                act = actRes.data;
                if (act.isCheckin === true) { signLine = "今日已签到"; }
            }
            if (!signLine) res = await wgSubmitCheckin(st, cid);
        }
        if (res && Number(res.code) !== 0 && (wgIsAuthMsg(res.code, res.msg) || res._httpStatus === 401 || res._httpStatus === 403)) {
            wgWarn("签到返回登录态异常，刷新 CK 后重试一次");
            await wgRefreshCk(st);
            res = await wgSubmitCheckin(st, cid);
        }
        wgKV("签到返回", "code=" + (res && res.code) + "｜success=" + (res && res.data ? res.data.success : "无") +
            "｜msg=" + ((res && (res.msg || res.message)) || "无") + "｜list=" + (res && res.data && Array.isArray(res.data.list) ? res.data.list.length : 0));

        if (signLine) {
            earned = [];
        } else if (res && Number(res.code) === 0) {
            const d = res.data || {};
            earned = wgExtractEarned(d);
            await wgSleep(500);
            try {
                const after = await wgFetchActivity(st, cid);
                if (after && Number(after.code) === 0 && after.data) {
                    act = after.data;
                    if (d.success === false && act.isCheckin !== true) signLine = "签到未生效（" + (res.msg || "请稍后重试") + "）";
                    else {
                        signLine = "签到成功";
                        if (!earned.length && Array.isArray(act.dailyRewards) && act.dailyRewards[0] && act.dailyRewards[0].desc) {
                            earned.push(String(act.dailyRewards[0].desc).replace(/^\+/, ""));
                        }
                    }
                } else if (d.success !== false) signLine = "签到成功";
                else signLine = "签到未成功：" + (d.msg || res.msg || "服务端未确认");
            } catch (e) {
                wgWarn("签到后即时复核异常：" + wgErrText(e));
                signLine = d.success !== false ? "签到成功" : "签到未成功";
            }
        } else {
            const msg = (res && (res.msg || res.message)) || ("code=" + (res ? res.code : -1));
            if (/已签|已经签|签到过|已达最大参与次数|重复签到/i.test(String(msg))) {
                signLine = "今日已签到";
            } else if (Number(res && res.code) === 1000000002 || /userId must be|未注册|注册会员|开通会员/i.test(String(msg))) {
                signLine = "当前账号未开通该店会员（请先在小程序开通）";
            } else {
                signLine = "签到失败：" + String(msg).slice(0, 60);
            }
        }
    }
    if (/签到成功/.test(signLine)) wgOK(signLine); else if (/今日已签到/.test(signLine)) wgKV("签到", signLine); else wgFail(signLine);

    wgSec("步骤4 · 汇总核对");
    const extra = await Promise.all([
        wgFetchActivity(st, cid).catch(function () { return null; }),
        wgFetchMonth(st, cid),
        wgFetchPoints(st)
    ]);
    const freshAct = (extra[0] && Number(extra[0].code) === 0 && extra[0].data) ? extra[0].data : null;
    const finalAct = freshAct || act;
    const month = extra[1];
    const points = extra[2];

    wgPersistTaskState(st, startAt);

    const ms = wgMilestoneLines(finalAct);
    const monthDays = (month && Array.isArray(month.checkin_date)) ? month.checkin_date.length : null;
    wgKV("连签档位", ms.length ? ms.join("；") : "无");
    wgKV("本月已签", monthDays !== null ? monthDays + " 天" : "月历未取到");
    wgKV("当前积分", points !== null ? String(points) : "未取到");
    wgKV("本次获得", earned.length ? earned.join("、") : "无明细");

    const cont = (finalAct && typeof finalAct.continuesDay === "number" && !isNaN(finalAct.continuesDay)) ? finalAct.continuesDay : null;
    const signOk = /签到成功|今日已签到/.test(signLine);
    let sub = signOk ? (signLine.indexOf("签到成功") === 0 ? "签到成功" : "今日已签到") : "签到未完成";
    if (cont !== null) sub += " · 连签 " + cont + " 天";

    const lines = [];
    lines.push("签到：" + signLine.replace(/^签到：/, ""));
    if (earned.length) lines.push("本次获得：" + earned.slice(0, 6).join("、"));
    if (ms.length) lines.push("天数奖励：" + ms.join("；"));
    const tail = [];
    if (monthDays !== null) tail.push("本月已签 " + monthDays + " 天");
    if (typeof points === "number" && !isNaN(points)) tail.push("当前积分 " + points);
    if (tail.length) lines.push(tail.join(" · "));
    lines.push("CK：" + (ck.ckStatus || "有效"));

    wgNotify(WG_NAME, sub, lines.join("\n"));
}

/* ================= 入口 ================= */
(function main() {
    const hasReq = (typeof $request !== "undefined" && $request);
    const hasResp = (typeof $response !== "undefined" && $response);
    if (hasReq || hasResp) {
        try {
            WG_LV = wgCfg().level;
            if (hasReq && !hasResp) wgSnapSave($request);
            wgCapture();
        } catch (e) {
            wgWarn("捕获处理异常：" + wgErrText(e));
        }
        try { if (typeof $done === "function") $done({}); } catch (e) {}
        return;
    }
    wgRunTask().catch(function (e) {
        wgFail("任务兜底异常：" + wgErrText(e));
        wgNotify(WG_NAME, "执行异常", wgErrText(e));
    }).then(function () {
        try { if (typeof $done === "function") $done(); } catch (e) {}
    });
})();
