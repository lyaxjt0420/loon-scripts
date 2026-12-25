/**
 * 茉莉奶白每日签到 · Loon 版
 * v1.0.0（转换自 TG@ZenMoFiShi 的 QX 脚本 mlnb.js v1.0.0）
 * ---------------------------------------------------------------
 * 适配改动：
 *   [rewrite_local] script-response-body -> [Script] http-response（登录接口回捞 token）
 *   [rewrite_local] script-request-header -> [Script] http-request（普通接口抓 Qm-User-Token）
 *   [task_local] cron                    -> [Script] cron（每天 8:25 / 12:25 / 20:25 各跑一次）
 *   $prefs  -> $persistentStore      $notify -> $notification.post
 *   $task.fetch -> $httpClient.get/post（Promise 包装，保留上游「失败一次后 1.2 秒重试」）
 * 业务逻辑（活动 ID 自动获取、天数阶梯奖励核对、CK 自动刷新与失效提醒）与上游一致。
 */

const MLNB_NAME = "茉莉奶白";
const MLNB_KEY = "mlnb_loon_state_v1";
const MLNB_TIMEOUT = 12000;
const MLNB_VERBOSE = false;   /* 设为 true 额外打印每次请求的 headers/耗时细节 */
const MLNB_BASE = "https://webapi.qmai.cn/web";
const MLNB_APPID = "wx17102e91e70c9b9b";
const MLNB_STORE_ID = "217777";
const MLNB_DEFAULT_ACT = "1256313914410254337";
const MLNB_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x18005131) NetType/WIFI Language/zh_CN";
const MLNB_REFERER = "https://servicewechat.com/" + MLNB_APPID + "/172/page-frame.html";
const MLNB_CAP_NOTIFY_GAP = 10 * 60 * 1000;
let mlnbDoneCalled = false;

/* ================= 平台层（Loon） ================= */
function mlnbPrefsRead(key) {
    try {
        if (typeof $persistentStore !== "undefined" && $persistentStore.read) return $persistentStore.read(key) || "";
        if (typeof $prefs !== "undefined" && $prefs.valueForKey) return $prefs.valueForKey(key) || "";
    } catch (e) {}
    return "";
}
function mlnbPrefsWrite(value, key) {
    try {
        if (typeof $persistentStore !== "undefined" && $persistentStore.write) { $persistentStore.write(value, key); return true; }
        if (typeof $prefs !== "undefined" && $prefs.setValueForKey) { $prefs.setValueForKey(value, key); return true; }
    } catch (e) {}
    return false;
}

/* ================= 日志（分级、单参数输出） ================= */
function mlnbLog(text) { console.log("[" + MLNB_NAME + "] " + String(text === undefined || text === null ? "" : text)); }
function mlnbBanner(text) { mlnbLog("════════ " + text + " ════════"); }
function mlnbSec(text) { mlnbLog("── " + text + " ──"); }
function mlnbStep(text) { mlnbLog("▶ " + text); }
function mlnbOK(text) { mlnbLog("  ✓ " + text); }
function mlnbWarn(text) { mlnbLog("  ! " + text); }
function mlnbFail(text) { mlnbLog("  ✗ " + text); }
function mlnbKV(k, v) { mlnbLog("  " + k + "：" + v); }
function mlnbDbg(text) { if (MLNB_VERBOSE) mlnbLog("  · " + text); }
function mlnbMs(t) { const d = Date.now() - Number(t || 0); return d < 1000 ? d + "ms" : (d / 1000).toFixed(1) + "s"; }
function mlnbPad2(n) { return n < 10 ? "0" + n : String(n); }
function mlnbStamp() {
    const d = new Date();
    return d.getFullYear() + "-" + mlnbPad2(d.getMonth() + 1) + "-" + mlnbPad2(d.getDate()) + " " +
        mlnbPad2(d.getHours()) + ":" + mlnbPad2(d.getMinutes()) + ":" + mlnbPad2(d.getSeconds());
}
function mlnbTimeText(ms) {
    if (!ms) return "未记录";
    const d = new Date(Number(ms));
    return mlnbPad2(d.getMonth() + 1) + "-" + mlnbPad2(d.getDate()) + " " + mlnbPad2(d.getHours()) + ":" + mlnbPad2(d.getMinutes());
}
function mlnbHttp(opts) {
    return new Promise((resolve, reject) => {
        let settled = false;
        const finish = (status, data) => {
            if (settled) return;
            settled = true;
            resolve({ status: Number(status) || 0, body: typeof data === "string" ? data : String(data === undefined || data === null ? "" : data) });
        };
        const fail = e => { if (settled) return; settled = true; reject(new Error(mlnbErrText(e))); };
        const method = String(opts.method || "GET").toUpperCase();
        try {
            if (typeof $httpClient !== "undefined" && ($httpClient.get || $httpClient.post)) {
                const req = { url: opts.url, headers: opts.headers, timeout: MLNB_TIMEOUT };
                if (opts.body !== undefined && opts.body !== null) req.body = opts.body;
                const cb = (err, resp, data) => {
                    if (err) return fail(err);
                    finish((resp && (resp.status || resp.statusCode)) || 0, data === undefined || data === null ? (resp && resp.body) : data);
                };
                if (method === "GET" && $httpClient.get) $httpClient.get(req, cb);
                else if ($httpClient.post) $httpClient.post(req, cb);
                else $httpClient.get(req, cb);
                return;
            }
            if (typeof $task !== "undefined" && $task.fetch) {
                $task.fetch({ url: opts.url, method: method, headers: opts.headers, body: opts.body }).then(
                    r => finish((r && (r.statusCode || r.status)) || 0, (r && r.body) || ""),
                    fail
                );
                return;
            }
            fail(new Error("当前环境不支持网络请求"));
        } catch (e) { fail(e); }
    });
}


function mlnbDone(v) {
    if (mlnbDoneCalled) return;
    mlnbDoneCalled = true;
    if (typeof $done !== "function") return;
    if (v !== undefined) $done(v);
    else $done();
}

function mlnbLoad() {
    try {
        const raw = mlnbPrefsRead(MLNB_KEY);
        const o = raw ? JSON.parse(raw) : {};
        return (o && typeof o === "object") ? o : {};
    } catch (e) {
        return {};
    }
}

function mlnbSave(st) {
    const clean = {
        token: st.token || "",
        storeId: st.storeId || MLNB_STORE_ID,
        activityId: st.activityId || "",
        mobile: st.mobile || "",
        capturedAt: st.capturedAt || 0,
        lastCaptureNotifyAt: st.lastCaptureNotifyAt || 0,
        lastAuthNotifyDate: st.lastAuthNotifyDate || ""
    };
    mlnbPrefsWrite(JSON.stringify(clean), MLNB_KEY);
}

function mlnbHdr(headers, name) {
    const h = headers || {};
    const keys = Object.keys(h);
    const target = String(name).toLowerCase();
    for (let i = 0; i < keys.length; i++) {
        if (String(keys[i]).toLowerCase() === target) return String(h[keys[i]] == null ? "" : h[keys[i]]);
    }
    return "";
}

function mlnbJson(text) {
    try { return JSON.parse(text || ""); } catch (e) { return null; }
}

function mlnbSleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function mlnbErrText(e) {
    if (!e) return "网络异常";
    if (typeof e === "string") return e.slice(0, 120);
    return String(e.message || e.error || "请求异常").slice(0, 120);
}

function mlnbCst() {
    const d = new Date(Date.now() + 8 * 3600 * 1000);
    const pad = n => (n < 10 ? "0" + n : String(n));
    return {
        day: d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()),
        hm: pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes())
    };
}

function mlnbNotify(sub, body) {
    const text = String(body || "");
    mlnbLog("🔔 「" + (sub || "") + "」" + (text ? "：" + text.split("\n").join(" / ") : ""));
    try {
        if (typeof $notification !== "undefined" && $notification.post) $notification.post(MLNB_NAME, String(sub || ""), text);
        else if (typeof $notify === "function") $notify(MLNB_NAME, String(sub || ""), text);
    } catch (e) { mlnbFail("通知发送失败：" + mlnbErrText(e)); }
}

function mlnbOk(j) {
    return !!j && j.status === true && Number(j.code) === 0;
}

function mlnbIsAuthErr(j) {
    if (!j || typeof j !== "object") return false;
    const code = Number(j.code);
    if (code === 9001 || code === 100005 || code === 401 || code === 100104) return true;
    const msg = String(j.message || j.msg || "");
    return /登录超时|用户未登录|登录失效|登录过期|登录已过期|请重新登录|重新登录/.test(msg);
}

function mlnbMaskMobile(m) {
    const s = String(m || "").trim();
    if (/^1\d{10}$/.test(s)) return s.slice(0, 3) + "****" + s.slice(7);
    return s.length <= 20 ? s : "";
}

function mlnbShortName(r) {
    if (!r) return "";
    if (Number(r.rewardType) === 2) return "积分×" + Number(r.sendNum || 0);
    const nm = String(r.rewardName || "").replace(/^签到[·•:：]\s*/, "").trim();
    const n = Number(r.sendNum || 1);
    if (!nm) return "";
    return nm + (n > 1 ? "×" + n : "");
}

function mlnbRewardText(list) {
    if (!Array.isArray(list) || !list.length) return "";
    const out = [];
    for (let i = 0; i < list.length; i++) {
        const t = mlnbShortName(list[i]);
        if (t) out.push(t);
    }
    return out.join("、");
}

function mlnbExtractActivityId(raw) {
    if (!raw || typeof raw !== "string") return "";
    const hits = [];
    function walk(o, depth) {
        if (depth > 14 || o === null || o === undefined) return;
        if (typeof o === "string") {
            const t = o.trim();
            if (t.charAt(0) === "{" || t.charAt(0) === "[") {
                try { walk(JSON.parse(t), depth + 1); } catch (e) {}
            }
            return;
        }
        if (Array.isArray(o)) {
            for (let i = 0; i < o.length; i++) walk(o[i], depth + 1);
            return;
        }
        if (typeof o === "object") {
            if (typeof o.link === "string" && o.link.indexOf("checkin") !== -1) {
                const m = o.link.match(/[?&]activityId=(\d+)/);
                if (m) {
                    const score = (o.linkType === "newCheckIn" ? 10 : 0) + (o.link.indexOf("checkin/index") !== -1 ? 2 : 0);
                    hits.push({ id: m[1], score: score });
                }
            }
            for (const k in o) {
                if (Object.prototype.hasOwnProperty.call(o, k)) walk(o[k], depth + 1);
            }
        }
    }
    try { walk(JSON.parse(raw), 0); } catch (e) { walk(raw, 0); }
    if (hits.length) {
        hits.sort((a, b) => b.score - a.score);
        return hits[0].id;
    }
    const m2 = raw.match(/checkin[^"'\s]*?activityId[=\\:"%]+(\d{10,})/);
    return m2 ? m2[1] : "";
}

function calcLabelPreview(info) {
    const rw0 = info && Array.isArray(info.rewardList) && info.rewardList.length ? info.rewardList[0] : null;
    const t = Number(rw0 && rw0.signCalculateType || 2);
    return (t === 1 || t === 3) ? "连续" : "累计";
}

function mlnbQueryAppid(url) {
    const m = String(url || "").match(/[?&]appid=([^&#]+)/i);
    if (!m) return "";
    try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
}

function mlnbRefAppid(headers) {
    const m = mlnbHdr(headers, "Referer").match(/servicewechat\.com\/(wx[0-9a-z]+)\//i);
    return m ? m[1] : "";
}

function mlnbBrandMatchReq(headers, body, url) {
    const b = mlnbJson(body) || {};
    const refA = mlnbRefAppid(headers);
    const appid = refA || String(b.appid || "") || mlnbQueryAppid(url);
    if (appid) return appid === MLNB_APPID;
    const sid = mlnbHdr(headers, "store-id") || String(b.storeId || "");
    if (sid !== MLNB_STORE_ID) return false;
    return !/(?:common-info|\/mall-apiserver\/)/.test(String(url || ""));
}

function mlnbStoreToken(token, extra) {
    const tok = String(token || "").trim();
    if (tok.length < 20) return;
    const st = mlnbLoad();
    const had = !!st.token;
    const changed = tok !== st.token;
    st.storeId = MLNB_STORE_ID;
    if (extra && extra.mobile) st.mobile = String(extra.mobile);
    if (changed) {
        st.token = tok;
        st.capturedAt = Date.now();
        st.lastAuthNotifyDate = "";
    }
    const now = Date.now();
    if (changed && now - Number(st.lastCaptureNotifyAt || 0) > MLNB_CAP_NOTIFY_GAP) {
        st.lastCaptureNotifyAt = now;
        mlnbSave(st);
        mlnbNotify(had ? "CK 已自动刷新" : "CK 已自动获取", (st.mobile ? st.mobile + " · " : "") + "登录态已自动保存");
    } else {
        mlnbSave(st);
    }
    if (changed) mlnbOK("CK " + (had ? "已更新" : "已获取") + "（长度 " + tok.length + "）");
    else mlnbDbg("CK 无变化（长度 " + tok.length + "）");
}

function mlnbCaptureRequest() {
    const url = String(($request && $request.url) || "");
    if (url.indexOf("/account-center/oauth/") !== -1) return;
    const headers = $request.headers || {};
    if (!mlnbBrandMatchReq(headers, $request.body || "", url)) { mlnbDbg("非茉莉奶白请求，跳过：" + url.slice(0, 80)); return; }
    const tok = mlnbHdr(headers, "Qm-User-Token");
    const sid = mlnbHdr(headers, "store-id");
    if (tok) mlnbStoreToken(tok, sid ? { storeId: sid } : null);
}

function mlnbCaptureLogin() {
    const headers = ($request && $request.headers) || {};
    const refA = mlnbRefAppid(headers);
    const reqB = mlnbJson(($request && $request.body) || "") || {};
    const reqAppid = refA || String(reqB.appid || "") || mlnbQueryAppid($request && $request.url);
    if (reqAppid && reqAppid !== MLNB_APPID) return;
    const j = mlnbJson($response && $response.body);
    if (!j || typeof j !== "object" || !j.data || typeof j.data !== "object") { mlnbDbg("登录响应没有 data.token，跳过"); return; }
    const d = j.data;
    const lt = d.loginToken && typeof d.loginToken === "object" ? d.loginToken : null;
    const tok = d.token || (lt && lt.token) || (d.data && d.data.token) || d.access_token || "";
    if (!tok || typeof tok !== "string") return;
    const storeObj = d.store || (lt && lt.store) || {};
    const sid = storeObj && storeObj.id != null ? String(storeObj.id) : "";
    const sname = storeObj && storeObj.name ? String(storeObj.name) : "";
    if (sid && sid !== MLNB_STORE_ID && reqAppid !== MLNB_APPID && sname.indexOf("茉莉奶白") === -1) return;
    const uobj = d.user || (lt && lt.user) || {};
    const mobile = mlnbMaskMobile(d.purePhoneNumber || d.mobile || d.phoneNumber || uobj.mobile || "");
    mlnbStoreToken(tok, {
        storeId: sid && sid === MLNB_STORE_ID ? sid : (sid || undefined),
        mobile: mobile || undefined
    });
}

async function mlnbReq(st, method, path, body) {
    const headers = {
        "Accept": "v=1.0",
        "content-type": "application/json",
        "Qm-From": "wechat",
        "Qm-From-Type": "catering",
        "store-id": String(st.storeId || MLNB_STORE_ID),
        "Qm-User-Token": String(st.token || ""),
        "Accept-Language": "zh-CN",
        "User-Agent": MLNB_UA,
        "Referer": MLNB_REFERER
    };
    const opts = {
        url: MLNB_BASE + path,
        method: method,
        headers: headers
    };
    if (body !== null && body !== undefined && method !== "GET") opts.body = JSON.stringify(body);
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const t0 = Date.now();
            const res = await mlnbHttp(opts);
            if (!res || res.status < 200 || res.status >= 300) {
                throw new Error("HTTP " + (res && res.status));
            }
            const j = mlnbJson(res.body);
            if (!j || typeof j !== "object") throw new Error("响应非 JSON");
            const okFlag = mlnbOk(j);
            const note = okFlag ? "" : "｜" + String(j.message || j.msg || ("code " + j.code));
            if (okFlag) mlnbOK(method + " " + path + " → code=" + j.code + note + "｜" + mlnbMs(t0));
            else mlnbWarn(method + " " + path + " → code=" + j.code + note + "｜" + mlnbMs(t0));
            mlnbDbg("响应 " + res.body.length + "B（" + path + "）");
            return j;
        } catch (e) {
            lastErr = e;
            if (attempt === 0) await mlnbSleep(1200);
        }
    }
    throw new Error(mlnbErrText(lastErr));
}

function mlnbAuthFailNotify(st) {
    const fresh = mlnbLoad();
    const day = mlnbCst().day;
    const useSt = fresh.token ? fresh : st;
    if (useSt.lastAuthNotifyDate === day) {
        console.log("[茉莉奶白] CK 仍失效（今日已提醒）");
        return;
    }
    useSt.lastAuthNotifyDate = day;
    mlnbSave(useSt);
    mlnbNotify("CK 已失效", (useSt.mobile ? useSt.mobile + " · " : "") + "登录态已过期，打开茉莉奶白小程序一次即可自动恢复（无需手动复制）");
}

async function mlnbStatsChecked(st, actId) {
    let r = null;
    let netErr = "";
    try {
        r = await mlnbReq(st, "POST", "/cmk-center/sign/userSignStatistics", { activityId: actId, appid: MLNB_APPID });
    } catch (e) {
        netErr = mlnbErrText(e);
    }
    if (mlnbIsAuthErr(r)) {
        const fresh = mlnbLoad();
        if (fresh.token && fresh.token !== st.token) {
            st.token = fresh.token;
            st.storeId = fresh.storeId || st.storeId;
            try {
                r = await mlnbReq(st, "POST", "/cmk-center/sign/userSignStatistics", { activityId: actId, appid: MLNB_APPID });
                netErr = "";
            } catch (e) {
                netErr = mlnbErrText(e);
            }
        }
    }
    return { r: r, netErr: netErr, st: st };
}

async function mlnbRunTask() {
    const t0 = Date.now();
    mlnbBanner(MLNB_NAME + " 签到 v1.0.0");
    mlnbStep("触发：定时任务（CRON）｜" + mlnbStamp());
    mlnbSec("1/4 检查登录态");
    let st = mlnbLoad();
    if (!st.token) {
        mlnbWarn("本地没有 token（存储键 " + MLNB_KEY + " 为空）");
        mlnbNotify("未获取 CK", "打开茉莉奶白小程序一次即可自动获取登录态（无需手动复制）");
        mlnbBanner("结束｜耗时 " + mlnbMs(t0));
        return;
    }
    mlnbOK("已读取本地 token（长度 " + String(st.token).length + "，抓取于 " + mlnbTimeText(st.capturedAt) + "）");
    if (st.mobile) mlnbKV("账号", st.mobile);
    if (st.activityId) mlnbKV("上次活动 ID", st.activityId);
    const today = mlnbCst().day;
    let actId = st.activityId || MLNB_DEFAULT_ACT;
    let actFrom = st.activityId ? "上次保存" : "默认值";

    mlnbSec("2/4 刷新活动配置");
    try {
        const cfg = await mlnbReq(st, "POST", "/account-center/design/config-profile", {
            app: 1,
            type: "catering.personalserviceV2",
            appid: MLNB_APPID
        });
        if (mlnbIsAuthErr(cfg)) {
            mlnbAuthFailNotify(st);
            return;
        }
        if (cfg && cfg.data && typeof cfg.data.value === "string") {
            const found = mlnbExtractActivityId(cfg.data.value);
            if (found) {
                actId = found;
                st.activityId = found;
                actFrom = "页面配置";
                mlnbSave(st);
            }
        }
    } catch (e) {
        mlnbWarn("活动配置刷新跳过：" + mlnbErrText(e) + "（沿用上次活动 ID）");
    }
    mlnbKV("活动 ID", actId + "（" + actFrom + "）");

    mlnbSec("3/4 查询与签到");
    let sr = await mlnbStatsChecked(st, actId);
    st = sr.st;
    let stats = sr.r;
    if (mlnbIsAuthErr(stats)) {
        mlnbAuthFailNotify(st);
        return;
    }
    if (!mlnbOk(stats)) {
        mlnbNotify("签到异常", "状态查询失败：" + (stats && stats.message ? stats.message : (sr.netErr || "未知错误")));
        return;
    }

    const before = stats.data || {};
    const wasAlready = Number(before.signStatus) === 1;
    let already = wasAlready;
    let signedNow = false;
    let signFailMsg = "";
    let signRewards = [];

    mlnbKV("签到状态", already ? "今日已签到（跳过签到请求）" : "今日未签到（" + calcLabelPreview(before) + " " + (Number(before.signDays) || 0) + " 天）");
    if (!already) {
        await mlnbSleep(500);
        let act = null;
        let actNetErr = "";
        try {
            act = await mlnbReq(st, "POST", "/cmk-center/sign/takePartInSign", {
                activityId: actId,
                storeId: String(st.storeId || MLNB_STORE_ID),
                appid: MLNB_APPID
            });
        } catch (e) {
            actNetErr = mlnbErrText(e);
        }
        if (mlnbIsAuthErr(act)) {
            const fresh = mlnbLoad();
            if (fresh.token && fresh.token !== st.token) {
                st.token = fresh.token;
                try {
                    act = await mlnbReq(st, "POST", "/cmk-center/sign/takePartInSign", {
                        activityId: actId,
                        storeId: String(st.storeId || MLNB_STORE_ID),
                        appid: MLNB_APPID
                    });
                } catch (e) {
                    act = null;
                    actNetErr = mlnbErrText(e);
                }
            }
            if (mlnbIsAuthErr(act)) {
                mlnbAuthFailNotify(st);
                return;
            }
        }
        if (mlnbOk(act)) {
            signedNow = true;
            signRewards = (act.data && Array.isArray(act.data.rewardDetailList)) ? act.data.rewardDetailList : [];
        } else if (act && /已签|已经签|重复/.test(String(act.message || ""))) {
            already = true;
        } else {
            signFailMsg = act ? String(act.message || ("code " + act.code)) : (actNetErr || "请求失败");
        }
        await mlnbSleep(600);
        const afterSr = await mlnbStatsChecked(st, actId);
        if (mlnbOk(afterSr.r)) stats = afterSr.r;
        else if (mlnbIsAuthErr(afterSr.r)) {
            mlnbAuthFailNotify(afterSr.st);
            return;
        }
    }

    const after = (stats && stats.data) ? stats.data : before;
    const signedOk = Number(after.signStatus) === 1 || signedNow;
    if (signedNow) mlnbOK("签到请求成功");
    else if (!signedOk && signFailMsg) mlnbWarn("签到未成功：" + String(signFailMsg).slice(0, 60));
    const days = Number(after.signDays || before.signDays || 0);
    const rw0 = Array.isArray(after.rewardList) && after.rewardList.length ? after.rewardList[0] : null;
    const calcType = Number(rw0 && rw0.signCalculateType || 2);
    const calcLabel = calcType === 1 || calcType === 3 ? "连续" : "累计";

    mlnbSec("4/4 奖励核对与推送");
    let mobile = st.mobile || "";
    if (!mobile) {
        try {
            const info = await mlnbReq(st, "POST", "/account-center/crm/query-person-info", { appid: MLNB_APPID });
            if (mlnbOk(info) && info.data && info.data.mobilePhone) {
                mobile = mlnbMaskMobile(info.data.mobilePhone);
                st.mobile = mobile;
                mlnbSave(st);
            }
        } catch (e) {}
    }

    let todayIssued = [];
    try {
        const rw = await mlnbReq(st, "POST", "/cmk-center/sign/userReward", {
            activityId: actId,
            pageNo: 1,
            pageSize: 30,
            appid: MLNB_APPID
        });
        if (mlnbOk(rw) && rw.data && Array.isArray(rw.data.list)) {
            const seen = {};
            for (let i = 0; i < rw.data.list.length; i++) {
                const it = rw.data.list[i];
                if (!it || String(it.date || "").slice(0, 10) !== today) continue;
                const nm = mlnbShortName(it);
                if (nm && !seen[nm]) {
                    seen[nm] = true;
                    todayIssued.push(nm);
                }
            }
        }
    } catch (e) {}

    let pointsText = "";
    try {
        const pr = await mlnbReq(st, "GET", "/cmk-center/common/getCrmAvailablePoints?appid=" + MLNB_APPID, null);
        if (pr && pr.data !== null && pr.data !== undefined && typeof pr.data !== "object" && isFinite(Number(pr.data))) {
            pointsText = String(Math.round(Number(pr.data) * 100) / 100);
        }
    } catch (e) {}

    let sub = "";
    if (signedOk && signedNow) sub = "签到成功";
    else if (signedOk) sub = "今日已签到";
    else sub = "签到未完成";
    if (signedOk) sub += " · " + calcLabel + " " + days + " 天";

    const lines = [];
    if (mobile) lines.push("账号：" + mobile);
    if (signFailMsg && !signedOk) lines.push("签到结果：失败（" + signFailMsg.slice(0, 80) + "）");
    else if (signedOk && signedNow) lines.push("签到结果：签到成功");
    else if (signedOk) lines.push("签到结果：今日已签到");

    const signGain = mlnbRewardText(signRewards);
    if (signGain) lines.push("本次获得：" + signGain);
    else if (todayIssued.length) lines.push("今日已领：" + todayIssued.join("、"));

    const milestones = Array.isArray(after.rewardList) ? after.rewardList : [];
    if (milestones.length) {
        const got = milestones.filter(m => Number(m.attain) === 1);
        if (got.length === milestones.length) {
            lines.push("天数奖励：全部 " + milestones.length + " 档已领完");
        } else {
            const gotNums = got.map(m => String(m.signNum) + "天");
            lines.push("天数奖励：已领 " + got.length + "/" + milestones.length + " 档" + (gotNums.length ? "（" + gotNums.join("、") + "）" : ""));
            const nextArr = (Array.isArray(after.nextRewardList) && after.nextRewardList.length) ? after.nextRewardList : milestones.filter(m => Number(m.attain) !== 1);
            const nxt = nextArr[0];
            if (nxt) {
                const nNames = mlnbRewardText(nxt.rewardList) || "阶梯好礼";
                const nd = Number(after.nextSignDays);
                const ndText = isFinite(nd) && nd > 0 ? "（还差 " + nd + " 天）" : "";
                lines.push("下一档奖励：" + nxt.signNum + "天档 " + nNames + ndText);
            }
        }
    }

    const tail = [];
    if (pointsText !== "") tail.push("当前积分 " + pointsText);
    tail.push("CK 状态正常");
    lines.push(tail.join(" · "));

    mlnbNotify(sub, lines.join("\n"));
    mlnbBanner("完成｜总耗时 " + mlnbMs(t0));
}

function mlnbEntry() {
    if (typeof $response !== "undefined" && $response) {
        try { mlnbCaptureLogin(); } catch (e) { mlnbFail("登录捕获异常：" + mlnbErrText(e)); }
        mlnbDone({});
        return;
    }
    if (typeof $request !== "undefined" && $request) {
        try { mlnbCaptureRequest(); } catch (e) { mlnbFail("CK 捕获异常：" + mlnbErrText(e)); }
        mlnbDone({});
        return;
    }
    mlnbRunTask().catch(function (e) {
        mlnbFail("任务失败：" + mlnbErrText(e));
        mlnbNotify("签到异常", mlnbErrText(e));
    }).then(function () {
        mlnbDone();
    }, function () {
        mlnbDone();
    });
}

mlnbEntry();
