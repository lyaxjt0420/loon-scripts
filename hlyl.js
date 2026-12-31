// 2026-12-31 · Loon 版（对齐上游 ZenmoFeiShi/Qx hlyl.js v1.0.0）
/*
@Name：活力伊利签到（Loon）
@Desc：微信「伊利之家」小程序每日签到。抓登录态后按北京时间复查签到记录，
       显示日签/连签奖励、连续天数、本月已签天数、积分与成长值。
       登录态只能靠打开小程序刷新，脚本不能独立续期。
@Note：首次使用或提示 CK 失效时，打开「伊利之家」小程序进入首页一次即可自动抓取。

==================== Loon 配置（仅本地自测时临时粘贴，装了插件就删掉这段） ====================
[Script]
http-request ^https?://msmarket\.msx\.digitalyili\.com/gateway/api/ script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/hlyl.js, timeout=20, tag=伊利抓CK请求
http-response ^https?://msmarket\.msx\.digitalyili\.com/gateway/api/auth/ requires-body=true script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/hlyl.js, timeout=20, tag=伊利抓CK响应
cron "23 8 * * *" script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/hlyl.js, timeout=120, tag=活力伊利签到

[Mitm]
hostname = %APPEND% msmarket.msx.digitalyili.com
=========================================================================================

[日志档位] 简洁(1) / 标准(2) / 详细(3) / 静默(0)，在插件参数里调
*/
const HLYL_VER = "1.0.0";
const HLYL_NAME = "活力伊利";
const HLYL_KEY = "hlyl_loon_state_v1";
const HLYL_TIMEOUT = 12000;
let HLYL_LV = 2;
const HLYL_HOST = "https://msmarket.msx.digitalyili.com";
const HLYL_API = HLYL_HOST + "/gateway/api";
const HLYL_TENANT = "1559474730809618433";
const HLYL_APPID = "wx06af0ef532292cd3";
const HLYL_DEFAULT_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x18005131) NetType/WIFI Language/zh_CN";
const HLYL_CAP_NOTIFY_GAP = 10 * 60 * 1000;
let hlylDoneCalled = false;

function hlylDone(v) {
    if (hlylDoneCalled) return;
    hlylDoneCalled = true;
    if (typeof $done !== "function") return;
    if (v !== undefined) $done(v);
    else $done();
}

function hlylSleep(ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
}

function hlylArgs() {
    const out = {};
    try {
        const raw = typeof $argument !== "undefined" ? $argument : null;
        if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw;
        if (typeof raw === "string" && raw) raw.split("&").forEach(function (p) {
            const i = p.indexOf("=");
            if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
        });
    } catch (e) {}
    return out;
}
function hlylLevelPick() {
    const v = String(hlylArgs().level || "标准");
    if (v.indexOf("简洁") === 0) return 1;
    if (v.indexOf("详细") === 0) return 3;
    if (v.indexOf("静默") === 0) return 0;
    return 2;
}
function hlylPrefsRead(key) {
    try {
        if (typeof $persistentStore !== "undefined" && $persistentStore.read) return $persistentStore.read(key) || "";
        if (typeof $prefs !== "undefined" && $prefs.valueForKey) return $prefs.valueForKey(key) || "";
    } catch (e) {}
    return "";
}
function hlylPrefsWrite(value, key) {
    try {
        if (typeof $persistentStore !== "undefined" && $persistentStore.write) { $persistentStore.write(value, key); return true; }
        if (typeof $prefs !== "undefined" && $prefs.setValueForKey) { $prefs.setValueForKey(value, key); return true; }
    } catch (e) {}
    return false;
}

function hlylLoad() {
    try {
        const raw = hlylPrefsRead(HLYL_KEY);
        const o = raw ? JSON.parse(raw) : {};
        return (o && typeof o === "object") ? o : {};
    } catch (e) {
        return {};
    }
}

function hlylSave(st) {
    try {
        const clean = {
            token: st.token || "",
            tenantId: st.tenantId || HLYL_TENANT,
            ua: st.ua || "",
            referer: st.referer || "",
            mobile: st.mobile || "",
            updatedAt: st.updatedAt || Date.now(),
            lastCaptureNotifyAt: st.lastCaptureNotifyAt || 0,
            lastAuthNotifyDate: st.lastAuthNotifyDate || ""
        };
        if (!hlylPrefsWrite(JSON.stringify(clean), HLYL_KEY)) hlylWarn("凭证写入失败（存储不可用）");
    } catch (e) {}
}

/* ===== 日志：Loon 的 console.log 只输出第一个参数，统一单参拼接 ===== */
function hlylOut(t) { try { console.log("[" + HLYL_NAME + "] " + String(t === undefined || t === null ? "" : t)); } catch (e) {} }
function hlylLog(t) { if (HLYL_LV >= 1) hlylOut(t); }
function hlylDbg(t) { if (HLYL_LV >= 3) hlylOut("  · " + t); }
function hlylBanner(t) { if (HLYL_LV >= 1) hlylOut("════════ " + t + " ════════"); }
function hlylSec(t) { if (HLYL_LV >= 2) hlylOut("── " + t + " ──"); }
function hlylOK(t) { if (HLYL_LV >= 1) hlylOut("  ✓ " + t); }
function hlylWarn(t) { if (HLYL_LV >= 1) hlylOut("  ! " + t); }
function hlylFail(t) { if (HLYL_LV >= 1) hlylOut("  ✗ " + t); }
function hlylKV(k, v) { if (HLYL_LV >= 2) hlylOut("  " + k + "：" + v); }
function hlylNotify(sub, body) {
    const t = String(sub || "");
    const b = String(body || "");
    if (HLYL_LV >= 1) {
        hlylOut("🔔 「" + t + "」");
        b.split("\n").forEach(function (line) { if (line) hlylOut("    " + line); });
    }
    try {
        if (typeof $notification !== "undefined" && $notification.post) $notification.post(HLYL_NAME, t, b);
        else if (typeof $notify === "function") $notify(HLYL_NAME, t, b);
    } catch (e) { hlylDbg("通知发送失败：" + hlylSafeText(e, "")); }
}
function hlylMs(t) { const d = Date.now() - Number(t || 0); return d < 1000 ? d + "ms" : (d / 1000).toFixed(1) + "s"; }
function hlylStamp() {
    const d = new Date();
    const p = function (n) { return n < 10 ? "0" + n : String(n); };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
}

function hlylHdr(h, name) {
    if (!h) return "";
    const keys = Object.keys(h);
    for (let i = 0; i < keys.length; i++) {
        if (keys[i].toLowerCase() === name.toLowerCase()) return String(h[keys[i]] || "");
    }
    return "";
}

function hlylMaskMobile(m) {
    const s = String(m || "").trim();
    const mt = s.match(/^(\d{3})\d{4}(\d{4})$/);
    return mt ? (mt[1] + "****" + mt[2]) : (s ? s.slice(0, 3) + "****" : "");
}

function hlylSafeText(e, tok) {
    let s = String((e && (e.message || e.error)) || e || "未知错误");
    if (tok && s.indexOf(tok) !== -1) s = s.split(tok).join("***");
    return s.length > 180 ? s.slice(0, 180) : s;
}

function hlylStoreToken(token, extra) {
    let tok = String(token || "").trim();
    if (tok.indexOf("Bearer ") === 0) tok = tok.slice(7).trim();
    if (tok.length < 20) return;
    const st = hlylLoad();
    const had = !!st.token;
    const changed = tok !== st.token;
    if (extra) {
        if (extra.tenantId) st.tenantId = extra.tenantId;
        if (extra.ua) st.ua = extra.ua;
        if (extra.referer) st.referer = extra.referer;
        if (extra.mobile) st.mobile = hlylMaskMobile(extra.mobile) || extra.mobile;
    }
    if (changed) {
        st.token = tok;
        st.updatedAt = Date.now();
        st.lastAuthNotifyDate = "";
    }
    if (changed) hlylOK("CK 已更新（长度 " + tok.length + "）" + (st.mobile ? "｜" + st.mobile : ""));
    else hlylDbg("CK 未变化（长度 " + tok.length + "）");
    const now = Date.now();
    if (changed && now - Number(st.lastCaptureNotifyAt || 0) > HLYL_CAP_NOTIFY_GAP) {
        st.lastCaptureNotifyAt = now;
        hlylSave(st);
        hlylNotify(had ? "CK 已自动刷新" : "CK 已自动获取", (st.mobile ? st.mobile + " · " : "") + "登录态已自动保存");
    } else {
        hlylSave(st);
    }
}

function hlylCaptureRequest() {
    const url = String(($request && $request.url) || "");
    if (url.indexOf("msmarket.msx.digitalyili.com") === -1 || url.indexOf("/gateway/api/") === -1) return;
    const headers = $request.headers || {};
    const tok = hlylHdr(headers, "access-token");
    if (tok) {
        hlylStoreToken(tok, {
            tenantId: hlylHdr(headers, "tenant-id") || undefined,
            ua: hlylHdr(headers, "User-Agent") || undefined,
            referer: hlylHdr(headers, "Referer") || undefined
        });
    }
}

function hlylCaptureResponse() {
    let j = null;
    try { j = JSON.parse(String(($response && $response.body) || "")); } catch (e) { return; }
    if (!j || typeof j !== "object" || j.status === false) return;
    const d = j.data && typeof j.data === "object" ? j.data : null;
    if (!d) return;
    const tok = d.accessToken || d.access_token || d.token || (typeof d.loginToken === "string" ? d.loginToken : "");
    if (!tok) return;
    const ui = d.userInfo && typeof d.userInfo === "object" ? d.userInfo : {};
    hlylStoreToken(tok, { mobile: d.mobile || ui.mobile || undefined });
}

function hlylIsAuthErr(j) {
    return !!(j && j.status === false && j.error && Number(j.error.code) === 401);
}

function hlylDayStartMs(tsMs) {
    const d = new Date(Number(tsMs) + 8 * 3600 * 1000);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 8 * 3600 * 1000;
}

function hlylDateStr(tsMs) {
    return new Date(Number(tsMs) + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

function hlylHttp(method, url, headers, body) {
    return new Promise(function (resolve, reject) {
        let settled = false;
        const ok = function (status, data) {
            if (settled) return;
            settled = true;
            resolve({ statusCode: Number(status) || 0, body: data === undefined || data === null ? "" : String(data) });
        };
        const bad = function (err) { if (settled) return; settled = true; reject(new Error(hlylSafeText(err, ""))); };
        try {
            if (typeof $httpClient === "undefined") return bad(new Error("当前环境不支持网络请求"));
            const cb = function (err, resp, data) {
                if (err) return bad(err);
                ok((resp && (resp.status || resp.statusCode)) || 0, data === undefined || data === null ? (resp && resp.body) : data);
            };
            if (method === "GET") {
                $httpClient.get({ url: url, headers: headers, timeout: HLYL_TIMEOUT }, cb);
            } else {
                $httpClient.post({ url: url, headers: headers, body: body || "{}", timeout: HLYL_TIMEOUT }, cb);
            }
        } catch (e) { bad(e); }
    });
}

async function hlylFetch(st, method, pathOrUrl, bodyObj) {
    const url = pathOrUrl.indexOf("http") === 0 ? pathOrUrl : (HLYL_API + pathOrUrl);
    const headers = {
        "content-type": "application/json",
        "tenant-id": String(st.tenantId || HLYL_TENANT),
        "access-token": String(st.token || ""),
        "scene": "1106",
        "User-Agent": st.ua || HLYL_DEFAULT_UA,
        "Referer": st.referer || ("https://servicewechat.com/" + HLYL_APPID + "/944/page-frame.html")
    };
    const payload = method !== "GET" ? JSON.stringify(bodyObj !== undefined && bodyObj !== null ? bodyObj : {}) : null;
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const res = await hlylHttp(method, url, headers, payload);
            if (!res || Number(res.statusCode) !== 200) throw new Error("HTTP " + (res && res.statusCode));
            const j = JSON.parse(String(res.body || ""));
            return j;
        } catch (e) {
            lastErr = e;
            if (attempt === 0) await hlylSleep(1000);
        }
    }
    throw lastErr || new Error("请求失败");
}

async function hlylAuthCall(st, method, pathOrUrl, bodyObj) {
    let cur = st;
    for (let round = 0; round < 2; round++) {
        const j = await hlylFetch(cur, method, pathOrUrl, bodyObj);
        if (!hlylIsAuthErr(j)) return { st: cur, j: j };
        const fresh = hlylLoad();
        if (round === 0 && fresh.token && fresh.token !== cur.token) {
            cur = fresh;
            continue;
        }
        const err = new Error((j.error && j.error.msg) ? String(j.error.msg) : "登录态失效");
        err.authFail = true;
        throw err;
    }
    throw new Error("登录态校验失败");
}

function hlylAuthFailNotify(st) {
    const fresh = hlylLoad();
    const day = hlylDateStr(Date.now());
    const useSt = fresh.token ? fresh : st;
    if (useSt.lastAuthNotifyDate === day) {
        hlylWarn("CK 仍失效（今日已提醒过，不重复打扰）");
        return;
    }
    useSt.lastAuthNotifyDate = day;
    hlylSave(useSt);
    hlylNotify("CK 已失效", "登录态已过期或在其他端重新登录。打开伊利之家小程序进入首页一次即可自动恢复（无需手动复制）");
}

async function hlylFetchSignMap(st, todayTs, backDays) {
    const dates = [];
    for (let i = backDays; i >= 0; i--) dates.push(todayTs - i * 86400000);
    const r = await hlylAuthCall(st, "POST", "/member//sign/list", { signDates: dates, useNewLogic: true });
    const j = r.j;
    if (!j || j.status !== true || !Array.isArray(j.data)) {
        const msg = (j && j.error && j.error.msg) ? String(j.error.msg) : "签到状态查询失败";
        throw new Error(msg);
    }
    const map = {};
    j.data.forEach(function (it) {
        if (it && it.signDate !== undefined && it.signDate !== null) map[String(Number(it.signDate))] = it;
    });
    return { map: map, raw: j.data, st: r.st };
}

function hlylStreak(map, todayTs, todaySigned) {
    let cur = todaySigned ? todayTs : (todayTs - 86400000);
    let n = 0;
    while (n < 400) {
        const it = map[String(cur)];
        if (!it || it.signed !== true) break;
        n++;
        cur -= 86400000;
    }
    return n;
}

function hlylRewardParts(obj, pKey, gKey) {
    const out = [];
    const p = Number(obj && obj[pKey] || 0);
    const g = Number(obj && obj[gKey] || 0);
    if (isFinite(p) && p > 0) out.push("+" + p + "积分");
    if (isFinite(g) && g > 0) out.push("+" + g + "成长值");
    return out;
}

async function hlylSafeGet(st, path, fallbackPath) {
    try {
        const r = await hlylAuthCall(st, "GET", path, null);
        return r.j && r.j.status === true ? r.j.data : null;
    } catch (e) {
        if (fallbackPath) {
            try {
                const r2 = await hlylAuthCall(st, "GET", fallbackPath, null);
                return r2.j && r2.j.status === true ? r2.j.data : null;
            } catch (e2) { return null; }
        }
        return null;
    }
}

async function hlylRunTask() {
    HLYL_LV = hlylLevelPick();
    const t0 = Date.now();
    hlylBanner("活力伊利签到 v" + HLYL_VER);
    hlylLog("▶ 触发：定时任务（CRON）｜" + hlylStamp());
    let st = hlylLoad();
    if (!st.token) {
        hlylWarn("还没有登录态：请打开伊利之家小程序首页一次");
        hlylNotify("未获取 CK", "打开伊利之家小程序进入首页一次即可自动获取登录态（无需手动复制）");
        hlylBanner("结束｜总耗时 " + hlylMs(t0));
        return;
    }
    try {
        hlylSec("1/4 登录态");
        hlylKV("凭证", "token 长度 " + String(st.token).length + (st.mobile ? "｜" + st.mobile : ""));
        const ui = await hlylSafeGet(st, "/auth/account/user/info", null);
        if (ui && typeof ui === "object") {
            if (ui.mobile) st.mobile = hlylMaskMobile(ui.mobile);
            if (ui.expiredFlag === true) {
                hlylFail("接口标记登录态已过期");
                hlylAuthFailNotify(st);
                return;
            }
            if (ui.mobile) hlylOK("登录态有效｜" + hlylMaskMobile(ui.mobile));
            hlylSave(st);
        }

        hlylSec("2/4 查询签到记录（近 63 天）");
        const todayTs = hlylDayStartMs(Date.now());
        let ctx = await hlylFetchSignMap(st, todayTs, 62);
        st = ctx.st || st;
        let map = ctx.map;
        let todayItem = map[String(todayTs)];
        let todaySigned = !!(todayItem && todayItem.signed === true);
        const lines = [];
        let sub = "";

        let cfg = null;
        try {
            const cr = await hlylAuthCall(st, "GET", "/member/sign/config", null);
            cfg = cr.j && cr.j.status === true ? cr.j.data : null;
        } catch (e) { cfg = null; }

        if (!todaySigned) {
            hlylLog("  · 今日未签到，提交签到");
            const sr = await hlylAuthCall(st, "POST", "/member//daily/sign?isUseNewLogic=1", {});
            const sj = sr.j || {};
            st = sr.st || st;
            ctx = await hlylFetchSignMap(st, todayTs, 62);
            map = ctx.map;
            todayItem = map[String(todayTs)];
            const confirmed = !!(todayItem && todayItem.signed === true);

            if (confirmed) {
                sub = sj.status === true ? "签到成功" : "今日已签到";
                const dayParts = hlylRewardParts(sj.data && sj.data.dailySign, "bonusPoint", "bonusGrowth");
                const contParts = hlylRewardParts(sj.data && sj.data.continuationSign, "bonusPoint", "bonusGrowth");
                if (dayParts.length) lines.push("签到奖励：" + dayParts.join("、"));
                if (contParts.length) lines.push("连续天数奖励：" + contParts.join("、"));
                if (!dayParts.length && !contParts.length) {
                    const recParts = hlylRewardParts(todayItem, "bonusPoints", "bonusGrowths");
                    if (recParts.length) lines.push("今日奖励记录：" + recParts.join("、"));
                }
            } else if (sj.status === false && sj.error) {
                sub = "签到未完成";
                lines.push("原因：" + String(sj.error.msg || ("code " + sj.error.code)));
            } else {
                sub = "签到结果待确认";
                lines.push("签到接口已返回，但状态复核仍未显示今日已签");
            }
        } else {
            sub = "今日已签到";
            const recParts = hlylRewardParts(todayItem, "bonusPoints", "bonusGrowths");
            if (recParts.length) lines.push("今日奖励：" + recParts.join("、"));
        }
        if (/成功|已签到/.test(sub)) hlylOK(sub); else hlylWarn(sub);
        lines.forEach(function (l) { if (!/^连续签到/.test(l)) hlylLog("  · " + l); });

        const streak = hlylStreak(map, todayTs, !!(map[String(todayTs)] && map[String(todayTs)].signed === true));
        const ym = hlylDateStr(todayTs).slice(0, 7);
        let monthCount = 0;
        Object.keys(map).forEach(function (k) {
            const it = map[k];
            if (it && it.signed === true && hlylDateStr(Number(it.signDate)).slice(0, 7) === ym) monthCount++;
        });

        let condText = "";
        if (cfg && cfg.dailySignConfig && Number(cfg.dailySignConfig.condition) > 0) {
            condText = " · 连续周期 " + Number(cfg.dailySignConfig.condition) + " 天";
        }
        lines.push("连续签到 " + streak + " 天 · 本月已签 " + monthCount + " 天" + condText);

        hlylSec("3/4 汇总数据");
        hlylKV("签到", "连续 " + streak + " 天｜本月 " + monthCount + " 天" + condText);
        const pt = await hlylSafeGet(st, "/member//point/info", null);
        const lv = await hlylSafeGet(st, "/member//level/info", null);
        const tail = [];
        if (pt && pt.totalPoint !== undefined && pt.totalPoint !== null) tail.push("积分 " + pt.totalPoint);
        if (lv && lv.currentLevel !== undefined && lv.currentLevel !== null) tail.push("L" + lv.currentLevel + "（成长 " + (lv.totalGrowth || 0) + "）");
        tail.push("CK 正常");
        lines.push(tail.join(" · "));
        hlylKV("资产", tail.join("｜"));

        hlylSec("4/4 推送");
        hlylNotify(sub, lines.join("\n"));
        hlylBanner("结束｜总耗时 " + hlylMs(t0));
    } catch (e) {
        if (e && e.authFail) {
            hlylAuthFailNotify(st);
        } else {
            hlylFail("执行异常：" + hlylSafeText(e, st.token));
            hlylNotify("执行异常", hlylSafeText(e, st.token));
        }
        hlylBanner("结束｜总耗时 " + hlylMs(t0));
    }
}

const hlylHasResp = (typeof $response !== "undefined" && $response);
const hlylHasReq = (typeof $request !== "undefined" && $request);

if (hlylHasResp || hlylHasReq) {
    HLYL_LV = hlylLevelPick();
    try {
        if (hlylHasResp) hlylCaptureResponse();
        else hlylCaptureRequest();
    } catch (e) {
        hlylFail("抓取异常：" + hlylSafeText(e, ""));
    }
    hlylDone({});
} else {
    hlylRunTask().then(function () {
        hlylDone();
    }, function (e) {
        try { hlylNotify("签到异常", hlylSafeText(e, "")); } catch (e2) {}
        hlylDone();
    });
}
