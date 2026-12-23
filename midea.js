//2026/12/20
/*
@Name：美的服务签到（自动获取与刷新 CK）
@Author：TG@ZenMoFiShi
@Version：1.0.2 (Loon 版 · 已同步上游 2026-12-22 修订)
@Note：由 Quantumult X 版转换（原版：https://github.com/ZenmoFeiShi/Qx/blob/main/midea.js）
       原版 rewrite_local → Loon [Script]；task_local → Loon cron；require-devices 已去除
       1.0.2：日志分级（步骤/成功/警告/错误）、耗时统计、CK 脱敏、状态值语义化，成功时不再打印整段 body

==================== Loon 配置 ====================
[Script]
http-response ^https:\/\/mcsp\.midea\.com\/api\/cms_bff\/mcsp-uc-mvip-bff\/app\/login\/wx\/mini\/getLoginInfo\.do script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/midea.js, requires-body=true, tag=美的抓CK-登录, timeout=20
http-request ^https:\/\/mcsp\.midea\.com\/api\/ script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/midea.js, requires-body=false, tag=美的抓CK, timeout=20
http-request ^https:\/\/mcsp-api\.midea\.com\/api\/ script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/midea.js, requires-body=false, tag=美的抓CK-API, timeout=20
cron "10 9 * * *" script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/midea.js, tag=美的服务签到, timeout=300, enabled=true

[Mitm]
hostname = %APPEND% mcsp.midea.com, mcsp-api.midea.com
=================================================

[接口要点]
- 状态：POST /api/cms_api/activity-center-im-service/im-svr/cmimp/activity/initData?apikey=...
        → data[].playId=28 的活动，rollSignList 里 isToday=true 的 signStatus（0=未签，非 0=已签）
        → totalScore 为积分，signStyleContentDetail.signedDays 为已签天数
- 签到：POST /api/cms_api/activity-center-im-service/im-svr/im/game/page/sign?apikey=...
        → data.result=true 为成功，data.dailyRewardInfo 为奖励，consecutiveDays 为连续天数
- 鉴权：请求头 ucAccessToken（或 userKey），失效码 40302 / 401
- 刷新：POST https://mcsp.midea.com/api/cms_bff/mcsp-uc-mvip-bff/app/login/refreshUcToken.do
*/

const MD_VERSION = "1.0.2";
const MD_NAME = "美的服务签到";
const MD_STATE_KEY = "midea_service_loon_v1";
const MD_APIKEY = "b6db9d5cf2d449538d3a0dd5d77b2e35";
const MD_APPID = "ee07f27990db48109efcccd322d3a873";
const MD_APPSECRET = "2646746f07bb46199aff49002e6dce81";
const MD_MINI_VERSION = "3.0.383";
const MD_WX_APPID = "wx49a622805968d156";
const MD_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x18005130) NetType/WIFI Language/zh_CN";
const MD_INIT_URL = "https://mcsp-api.midea.com/api/cms_api/activity-center-im-service/im-svr/cmimp/activity/initData?apikey=" + MD_APIKEY;
const MD_SIGN_URL = "https://mcsp-api.midea.com/api/cms_api/activity-center-im-service/im-svr/im/game/page/sign?apikey=" + MD_APIKEY;
const MD_ACTV_ID = "401670810827462661";
const MD_GAME_ID = "28";
const MD_ROOT_CODE = "DJ";
const MD_APP_CODE = "DJ_WX";
const MD_TEMPLATE_ID = "2";
const MD_CHANNEL_ID = "401670810907154451";

/* ================= 日志工具 ================= */
const MD_T0 = Date.now();

function mdElapsed(since) {
    const ms = Date.now() - (since || MD_T0);
    return ms >= 1000 ? (ms / 1000).toFixed(1) + "s" : ms + "ms";
}
function mdPad(n) {
    return String(n).length < 2 ? "0" + n : String(n);
}
function mdStamp(ts) {
    const d = new Date(ts || Date.now());
    return d.getFullYear() + "-" + mdPad(d.getMonth() + 1) + "-" + mdPad(d.getDate()) + " " +
        mdPad(d.getHours()) + ":" + mdPad(d.getMinutes()) + ":" + mdPad(d.getSeconds());
}
function mdMask(val) {
    const s = String(val || "");
    if (!s) return "空";
    if (s.length <= 10) return s.slice(0, 2) + "***" + s.slice(-2) + "（" + s.length + " 位）";
    return s.slice(0, 4) + "…" + s.slice(-4) + "（" + s.length + " 位）";
}
function mdBrief(text) {
    const s = String(text === undefined || text === null ? "" : text).replace(/\s+/g, " ").trim();
    if (!s) return "空";
    return s.length > 240 ? s.slice(0, 240) + "…（共 " + s.length + " 字）" : s;
}
function mdUrlBrief(url) {
    const s = String(url || "");
    const m = s.match(/^(https?:\/\/[^\/?#]+)([^?#]*)/i);
    if (!m) return s.split("?")[0];
    const host = m[1].replace(/^https?:\/\//i, "");
    const path = m[2] || "/";
    return host + (path.length > 46 ? path.slice(0, 46) + "…" : path);
}
function mdLog(text) {
    console.log("[美的服务签到] " + text);
}
function mdStep(text) {
    mdLog("▶ " + text);
}
function mdOK(text) {
    mdLog("  ✓ " + text);
}
function mdWarn(text) {
    mdLog("  ! " + text);
}
function mdErr(text) {
    mdLog("  ✗ " + text);
}
function mdBanner(text) {
    mdLog("━━━ " + text + " ━━━");
}

/* ================= 宿主适配层：Loon 优先，兼容 QX ================= */
function mdPrefsRead(key) {
    try {
        if (typeof $persistentStore !== "undefined" && $persistentStore.read) {
            return $persistentStore.read(key) || "";
        }
        if (typeof $prefs !== "undefined" && $prefs.valueForKey) {
            return $prefs.valueForKey(key) || "";
        }
    } catch (e) {}
    return "";
}
function mdPrefsWrite(val, key) {
    try {
        if (typeof $persistentStore !== "undefined" && $persistentStore.write) {
            $persistentStore.write(String(val), key);
            return;
        }
        if (typeof $prefs !== "undefined" && $prefs.setValueForKey) {
            $prefs.setValueForKey(String(val), key);
        }
    } catch (e) {}
}
function mdNotify(title, body) {
    const sub = String(title || "");
    const content = String(body || "");
    try {
        if (typeof $notification !== "undefined" && $notification.post) {
            $notification.post(MD_NAME, sub, content);
        } else if (typeof $notify === "function") {
            $notify(MD_NAME, sub, content);
        } else {
            mdWarn("当前环境不支持通知，跳过后台推送");
            return;
        }
        mdLog("🔔 通知：" + sub + (content ? "｜" + content.replace(/\n/g, "；") : ""));
    } catch (e) {
        mdWarn("通知发送失败：" + mdError(e));
    }
}

/* ================= 通用工具 ================= */
function mdHeader(headers, name) {
    const keys = Object.keys(headers || {});
    const target = String(name).toLowerCase();
    for (let i = 0; i < keys.length; i++) {
        if (keys[i].toLowerCase() === target) return String(headers[keys[i]] || "");
    }
    return "";
}
function mdJson(text) {
    try { return JSON.parse(text || "{}") || {}; } catch (e) { return {}; }
}
function mdLoad() {
    let st = {};
    try { st = JSON.parse(mdPrefsRead(MD_STATE_KEY) || "{}") || {}; } catch (e) { st = {}; }
    if (typeof st !== "object" || Array.isArray(st)) st = {};
    return st;
}
function mdSave(st) {
    mdPrefsWrite(JSON.stringify(st), MD_STATE_KEY);
}
function mdError(err) {
    return (err && (err.message || err.error)) || String(err || "未知错误");
}
function mdSleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}
function mdDateKey(ts) {
    const d = new Date((ts || Date.now()) + 28800000);
    return String(d.getUTCFullYear()) + String(d.getUTCMonth() + 1).padStart(2, "0") + String(d.getUTCDate()).padStart(2, "0");
}
function mdDayText(ts) {
    const d = new Date((ts || Date.now()) + 28800000);
    return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0") + "-" + String(d.getUTCDate()).padStart(2, "0");
}
function mdCode(json) {
    if (!json || typeof json !== "object") return "";
    const c = json.code !== undefined ? json.code : json.errorCode;
    return c === undefined || c === null ? "" : String(c);
}
function mdMsg(json) {
    if (!json || typeof json !== "object") return "";
    return String(json.message || json.msg || json.msgTemp || "");
}
function mdMsgBrief(json) {
    const s = mdMsg(json);
    return s.length > 40 ? s.slice(0, 40) + "…" : s;
}
function mdAuthFail(json) {
    const code = mdCode(json);
    const msg = mdMsg(json);
    return code === "40302" || code === "401" || /登录.*(过期|失效)|未登录|重新登录|请登录/.test(msg);
}
function mdExpireText(ts) {
    const n = Number(ts || 0);
    if (!isFinite(n) || n <= 0) return "未知";
    return mdStamp(n);
}

/* ================= 网络请求：Loon $httpClient 优先，回退 $task.fetch ================= */
function mdRequest(opts) {
    return new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            reject(new Error("请求超时（20s）"));
        }, 20000);
        const ok = (statusCode, body) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve({ statusCode: statusCode, body: body });
        };
        const fail = (err) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(new Error(mdError(err)));
        };
        try {
            if (typeof $httpClient !== "undefined" && $httpClient.post) {
                $httpClient.post({ url: opts.url, headers: opts.headers, body: opts.body }, (err, resp, data) => {
                    if (err) return fail(err);
                    const status = (resp && (resp.status || resp.statusCode)) || 0;
                    const body = typeof data === "string" ? data : String((resp && resp.body) || "");
                    ok(status, body);
                });
            } else if (typeof $task !== "undefined" && $task.fetch) {
                $task.fetch(opts).then(res => {
                    ok((res && (res.statusCode || res.status)) || 0, (res && res.body) || "");
                }, err => fail(err));
            } else {
                fail(new Error("当前环境不支持网络请求"));
            }
        } catch (e) {
            fail(e);
        }
    });
}

/* ================= CK 抓取 ================= */
function mdCaptureLogin() {
    const url = String(($request && $request.url) || ($response && $response.url) || "");
    if (url && url.indexOf("/app/login/wx/mini/getLoginInfo.do") < 0) return;
    const raw = $response && typeof $response.body === "string" ? $response.body : "";
    if (!raw) {
        mdWarn("登录响应体为空，未取到 CK（检查 MITM 与 requires-body=true）");
        return;
    }
    const json = mdJson(raw);
    const data = (json && json.data) || {};
    const token = String(data.ucAccessToken || "").trim();
    if (!token) {
        mdWarn("登录响应中无 ucAccessToken（code=" + (mdCode(json) || "无") + "），未保存 CK");
        return;
    }
    const st = mdLoad();
    const old = String(st.token || "");
    const expRaw = Number(data.ucAccessTokenExpireTime);
    st.token = token;
    if (data.openId) st.openId = String(data.openId);
    if (data.unionId) st.unionId = String(data.unionId);
    if (data.uid) st.uid = String(data.uid);
    if (data.c4aUid) st.c4aUid = String(data.c4aUid);
    if (data.sukey) st.sukey = String(data.sukey);
    if (data.ucRefreshToken) st.refreshToken = String(data.ucRefreshToken);
    if (data.ucRefreshTokenExpireTime) {
        const rexp = Number(data.ucRefreshTokenExpireTime);
        if (isFinite(rexp) && rexp > 0) st.refreshExpireAt = rexp > 1e12 ? rexp : rexp * 1000;
    }
    if (isFinite(expRaw) && expRaw > 0) st.expireAt = expRaw > 1e12 ? expRaw : expRaw * 1000;
    st.updatedAt = Date.now();
    mdSave(st);
    if (token === old) return;
    if (old) {
        mdLog("登录响应：CK 已自动刷新 " + mdMask(token) + "｜有效期：" + mdExpireText(st.expireAt));
    } else {
        mdLog("登录响应：CK 获取成功 " + mdMask(token) + "｜有效期：" + mdExpireText(st.expireAt));
        mdNotify("CK 获取成功", "登录态已保存，每日自动签到");
    }
}
function mdCaptureRequest(req) {
    const url = String((req && req.url) || "");
    if (!/^https?:\/\/(?:mcsp|mcsp-api)\.midea\.com\//i.test(url)) return;
    const headers = (req && req.headers) || {};
    const token = (mdHeader(headers, "ucAccessToken") || mdHeader(headers, "userKey")).trim();
    if (!token || token.length < 16) return;
    const st = mdLoad();
    if (token === st.token) return;
    const old = String(st.token || "");
    st.token = token;
    st.updatedAt = Date.now();
    st.expireAt = 0;
    mdSave(st);
    if (old) {
        mdLog("请求头：" + mdUrlBrief(url) + " → CK 已自动刷新 " + mdMask(token));
    } else {
        mdLog("请求头：" + mdUrlBrief(url) + " → CK 获取成功 " + mdMask(token));
        mdNotify("CK 获取成功", "登录态已保存，每日自动签到");
    }
}

/* ================= 业务请求 ================= */
function mdPost(url, payload, st) {
    const headers = {
        "Content-Type": "application/json",
        "apikey": MD_APIKEY,
        "ucAccessToken": st.token,
        "userKey": st.token,
        "appId": MD_APPID,
        "appsecret": MD_APPSECRET,
        "miniAppVersion": MD_MINI_VERSION,
        "Referer": "https://servicewechat.com/" + MD_WX_APPID + "/588/page-frame.html",
        "User-Agent": MD_UA
    };
    const opts = { url: url, method: "POST", headers: headers, body: JSON.stringify(payload || {}) };
    return mdRequest(opts).then(res => {
        const body = (res && res.body) || "";
        let json = null;
        try { json = JSON.parse(body); } catch (e) { json = null; }
        return { status: res && res.statusCode, json: json, body: body };
    });
}
function mdInitPayload(st) {
    const rest = {
        actvId: MD_ACTV_ID,
        rootCode: MD_ROOT_CODE,
        appCode: MD_APP_CODE,
        userType: 1,
        templateId: MD_TEMPLATE_ID,
        channelId: MD_CHANNEL_ID,
        wasLogin: true
    };
    if (st.openId) rest.openId = String(st.openId);
    return { restParams: rest };
}
function mdParseInit(json) {
    const root = json && json.data;
    const arr = Array.isArray(root) ? root : (root ? [root] : []);
    let item = null;
    for (let i = 0; i < arr.length; i++) {
        if (arr[i] && String(arr[i].playId) === MD_GAME_ID) { item = arr[i]; break; }
    }
    if (!item) {
        for (let i = 0; i < arr.length; i++) {
            if (arr[i] && Array.isArray(arr[i].rollSignList) && arr[i].rollSignList.length) { item = arr[i]; break; }
        }
    }
    if (!item) item = arr[0] || {};
    const list = Array.isArray(item.rollSignList) ? item.rollSignList : [];
    const day = mdDateKey();
    let today = null;
    for (let i = 0; i < list.length; i++) {
        const it = list[i] || {};
        if (it.isToday === true || String(it.signDate) === day) {
            if (!today || it.isToday === true) today = it;
            if (it.isToday === true) break;
        }
    }
    const status = today ? String(today.signStatus === undefined || today.signStatus === null ? "0" : today.signStatus) : "0";
    const totalRaw = item.totalScore;
    const total = totalRaw !== undefined && totalRaw !== null && totalRaw !== "" && isFinite(Number(totalRaw)) ? Number(totalRaw) : null;
    const detail = item.signStyleContentDetail && typeof item.signStyleContentDetail === "object" ? item.signStyleContentDetail : {};
    const daysRaw = detail.signedDays;
    const days = daysRaw !== undefined && daysRaw !== null && daysRaw !== "" && isFinite(Number(daysRaw)) ? Number(daysRaw) : null;
    const dayPrize = detail.daySignPrize && typeof detail.daySignPrize === "object" ? detail.daySignPrize : {};
    const prize = String(dayPrize.prizeName || dayPrize.points || "").trim();
    return {
        hasData: arr.length > 0,
        isLoad: item.isLoad !== false && arr.length > 0,
        signed: status === "3",
        status: status,
        total: total,
        days: days,
        prize: prize,
        plays: arr.length
    };
}
function mdSummary(info) {
    const lines = [];
    if (info && info.total !== null) lines.push("当前积分：" + info.total);
    if (info && info.days !== null) lines.push("已签到：" + info.days + " 天");
    return lines.join("\n");
}
function mdStateLine(info, json) {
    const parts = [];
    const code = mdCode(json) || "无";
    const msg = mdMsgBrief(json);
    parts.push("code=" + code + (msg ? "(" + msg + ")" : ""));
    parts.push("isLoad=" + String(info.isLoad));
    parts.push("今日=" + (info.signed ? "已签到" : "未签到") + "（signStatus=" + info.status + "）");
    parts.push("积分=" + (info.total === null ? "-" : info.total));
    parts.push("已签=" + (info.days === null ? "-" : info.days + " 天"));
    if (info.prize) parts.push("今日奖励=" + info.prize);
    parts.push("活动数=" + info.plays);
    return parts.join("｜");
}
async function mdRefreshToken(st) {
    const uid = String(st.uid || st.c4aUid || "");
    const key = String(st.refreshToken || st.sukey || "");
    if (!uid || !key) {
        mdWarn("缺少 uid / refreshToken，无法自动刷新 CK");
        return false;
    }
    mdStep("尝试用 refreshToken 刷新 CK…");
    const t = Date.now();
    try {
        const res = await mdPost("https://mcsp.midea.com/api/cms_bff/mcsp-uc-mvip-bff/app/login/refreshUcToken.do", {
            uid: uid,
            suKey: key,
            platformType: st.platformType || "WX_MVIP_MINI"
        }, st);
        const data = (res.json && res.json.data) || {};
        const token = String(data.ucAccessToken || "").trim();
        if (!token) {
            mdWarn("刷新接口未返回 token（HTTP " + res.status + "｜code=" + (mdCode(res.json) || "无") + "｜" + mdElapsed(t) + "）");
            return false;
        }
        st.token = token;
        if (data.uid) st.uid = String(data.uid);
        if (data.sukey) st.sukey = String(data.sukey);
        if (data.ucRefreshToken) st.refreshToken = String(data.ucRefreshToken);
        const exp = Number(data.ucAccessTokenExpireTime);
        if (isFinite(exp) && exp > 0) st.expireAt = exp > 1e12 ? exp : exp * 1000;
        st.updatedAt = Date.now();
        mdSave(st);
        mdOK("CK 刷新成功 " + mdMask(st.token) + "｜有效期：" + mdExpireText(st.expireAt) + "｜" + mdElapsed(t));
        return true;
    } catch (e) {
        mdWarn("CK 刷新失败：" + mdError(e));
        return false;
    }
}
function mdHandleExpired(st) {
    st.lastRunDate = mdDateKey();
    st.lastResult = "expired";
    mdSave(st);
    mdErr("CK 已失效，请重新打开「美的服务」小程序登录一次以更新 CK");
}

/* ================= 签到主流程 ================= */
async function mdTask() {
    const t0 = Date.now();
    const day = mdDateKey();
    const st = mdLoad();

    mdBanner("美的服务签到 v" + MD_VERSION + " 开始");
    mdLog("触发：定时任务（CRON）｜日期：" + mdDayText());

    if (!st.token) {
        mdErr("本地无 CK，无法签到");
        mdLog("提示：请在微信打开「美的服务」小程序登录一次，脚本会自动抓取并保存 CK");
        mdBanner("结束：缺少 CK（耗时 " + mdElapsed(t0) + "）");
        return;
    }
    mdLog("CK：" + mdMask(st.token) + "｜有效期：" + mdExpireText(st.expireAt) + "｜上次更新：" +
        (st.updatedAt ? mdStamp(st.updatedAt) : "未知") + "｜上次结果：" + (st.lastResult || "无"));
    if (st.lastRunDate === day) {
        mdLog("提示：今天已执行过一次（" + st.lastRunDate + "），本次为重复触发，继续检查签到状态");
    }

    /* ---- 步骤 1：拉取签到状态 ---- */
    let initRes = null;
    for (let attempt = 0; attempt < 2; attempt++) {
        const t = Date.now();
        mdStep("步骤 1/2 拉取签到状态（initData）" + (attempt > 0 ? "，第 2 次尝试" : "") + "…");
        try {
            initRes = await mdPost(MD_INIT_URL, mdInitPayload(st), st);
        } catch (e) {
            mdErr("网络请求失败：" + mdError(e) + "（" + mdElapsed(t) + "）");
            mdNotify("签到失败", "网络请求失败：" + mdError(e));
            mdBanner("结束：请求失败（耗时 " + mdElapsed(t0) + "）");
            return;
        }
        mdOK("HTTP " + initRes.status + "｜code=" + (mdCode(initRes.json) || "无") + "｜" + mdElapsed(t));
        if (!initRes.json) {
            mdErr("响应不是合法 JSON：" + mdBrief(initRes.body));
            mdNotify("签到失败", "接口返回异常（HTTP " + initRes.status + "），请稍后再试");
            mdBanner("结束：响应异常（耗时 " + mdElapsed(t0) + "）");
            return;
        }
        if (mdAuthFail(initRes.json)) {
            mdWarn("CK 校验失败：code=" + mdCode(initRes.json) + "｜msg=" + (mdMsg(initRes.json) || "无"));
            if (attempt === 0 && await mdRefreshToken(st)) continue;
            mdHandleExpired(st);
            mdBanner("结束：CK 失效（耗时 " + mdElapsed(t0) + "）");
            return;
        }
        if (mdCode(initRes.json) !== "000000") {
            mdErr("接口返回失败：code=" + (mdCode(initRes.json) || "无") + "｜msg=" + (mdMsg(initRes.json) || "无") + "｜body=" + mdBrief(initRes.body));
            mdNotify("签到失败", (mdCode(initRes.json) ? "错误码：" + mdCode(initRes.json) + "\n" : "") + (mdMsg(initRes.json) || ("HTTP " + initRes.status)));
            mdBanner("结束：接口报错（耗时 " + mdElapsed(t0) + "）");
            return;
        }
        const probe = mdParseInit(initRes.json);
        if (!probe.isLoad) {
            mdWarn("isLoad=false，活动数据未加载（活动可能未开始或 CK 异常）");
            if (attempt === 0 && await mdRefreshToken(st)) continue;
            mdHandleExpired(st);
            mdBanner("结束：数据未加载（耗时 " + mdElapsed(t0) + "）");
            return;
        }
        break;
    }

    const before = mdParseInit(initRes.json);
    mdStep("签到状态：" + mdStateLine(before, initRes.json));

    if (before.signed) {
        mdLog("今日已签到，跳过签到请求");
        st.lastRunDate = day;
        st.lastResult = "signed";
        mdSave(st);
        mdNotify("今日已签到", mdSummary(before) || "明日可继续签到");
        mdBanner("结束：今日已签到（总耗时 " + mdElapsed(t0) + "）");
        return;
    }

    /* ---- 步骤 2：发起签到 ---- */
    const signPayload = {
        restParams: { gameId: MD_GAME_ID, actvId: MD_ACTV_ID, rootCode: MD_ROOT_CODE, appCode: MD_APP_CODE }
    };
    let signRes = null;
    let tSign = Date.now();
    mdStep("步骤 2/2 发起签到请求（sign）…");
    try {
        signRes = await mdPost(MD_SIGN_URL, signPayload, st);
    } catch (e) {
        mdErr("签到请求失败：" + mdError(e) + "（" + mdElapsed(tSign) + "）");
        mdNotify("签到失败", "签到请求失败：" + mdError(e));
        mdBanner("结束：签到请求失败（耗时 " + mdElapsed(t0) + "）");
        return;
    }
    mdOK("HTTP " + signRes.status + "｜code=" + (mdCode(signRes.json) || "无") + "｜" + mdElapsed(tSign));

    if (mdAuthFail(signRes.json)) {
        mdWarn("签到接口报 CK 失效：code=" + mdCode(signRes.json) + "｜msg=" + (mdMsg(signRes.json) || "无"));
        if (await mdRefreshToken(st)) {
            tSign = Date.now();
            mdStep("使用新 CK 重新签到…");
            try {
                signRes = await mdPost(MD_SIGN_URL, signPayload, st);
            } catch (e) {
                mdErr("重试签到失败：" + mdError(e));
                mdNotify("签到失败", "签到请求失败：" + mdError(e));
                mdBanner("结束：重试失败（耗时 " + mdElapsed(t0) + "）");
                return;
            }
            mdOK("HTTP " + signRes.status + "｜code=" + (mdCode(signRes.json) || "无") + "｜" + mdElapsed(tSign));
        } else {
            mdHandleExpired(st);
            mdBanner("结束：CK 失效（耗时 " + mdElapsed(t0) + "）");
            return;
        }
    }

    if (!signRes.json || mdCode(signRes.json) !== "000000") {
        mdErr("签到接口返回失败：code=" + (mdCode(signRes.json) || "无") + "｜msg=" + (mdMsg(signRes.json) || "无") + "｜body=" + mdBrief(signRes.body));
        mdNotify("签到失败", (mdCode(signRes.json) ? "错误码：" + mdCode(signRes.json) + "\n" : "") + (mdMsg(signRes.json) || ("HTTP " + signRes.status)));
        mdBanner("结束：接口报错（耗时 " + mdElapsed(t0) + "）");
        return;
    }

    const sd = signRes.json.data && typeof signRes.json.data === "object" ? signRes.json.data : {};
    if (sd.result !== true) {
        const tip = String(sd.tips || mdMsg(signRes.json) || "").trim();
        if (/已签|重复|已经签到|already/i.test(tip)) {
            mdOK("服务端判定已签到：" + tip);
            mdNotify("今日已签到", mdSummary(before) || "明日可继续签到");
            st.lastRunDate = day;
            st.lastResult = "signed";
            mdSave(st);
            mdBanner("结束：今日已签到（耗时 " + mdElapsed(t0) + "）");
            return;
        }
        mdWarn("服务端未返回成功：result=" + String(sd.result) + "｜tips=" + (tip || "无"));
        mdNotify("今日未签到成功", tip ? "服务器返回：" + tip : "服务器未返回成功，请稍后再试");
        st.lastRunDate = day;
        st.lastResult = "fail";
        mdSave(st);
        mdBanner("结束：签到未成功（耗时 " + mdElapsed(t0) + "）");
        return;
    }

    const reward = sd.dailyRewardInfo && typeof sd.dailyRewardInfo === "object" ? sd.dailyRewardInfo : {};
    const rewardTitle = String(reward.name || reward.prizeName || "").trim();
    const rewardPoints = reward.points !== undefined && reward.points !== null ? String(reward.points).trim() : "";
    let rewardName = rewardTitle;
    if (rewardPoints && rewardName.indexOf(rewardPoints) < 0) {
        rewardName = rewardName ? rewardName + "（+" + rewardPoints + "积分）" : "+" + rewardPoints + "积分";
    }
    mdOK("签到成功｜奖励=" + (rewardName || "未返回") + "｜连续=" + (sd.consecutiveDays === undefined || sd.consecutiveDays === null ? "-" : sd.consecutiveDays + " 天"));

    /* ---- 复查 ---- */
    let after = null;
    const tCheck = Date.now();
    mdStep("复查签到结果…");
    try {
        await mdSleep(600);
        const recheck = await mdPost(MD_INIT_URL, mdInitPayload(st), st);
        if (recheck.json && mdCode(recheck.json) === "000000") {
            after = mdParseInit(recheck.json);
            mdOK("复查完成｜" + mdStateLine(after, recheck.json) + "｜" + mdElapsed(tCheck));
        } else {
            mdWarn("复查返回异常：HTTP " + recheck.status + "｜code=" + (mdCode(recheck.json) || "无") + "｜" + mdElapsed(tCheck));
        }
    } catch (e) {
        mdWarn("复查失败：" + mdError(e));
    }

    const lines = [];
    if (rewardName) lines.push("获得：" + rewardName);
    if (sd.consecutiveDays !== undefined && sd.consecutiveDays !== null) lines.push("连续签到：" + sd.consecutiveDays + " 天");
    if (after && after.total !== null) lines.push("当前积分：" + after.total);
    if (after && after.days !== null) lines.push("已签到：" + after.days + " 天");
    mdNotify("签到成功", lines.join("\n") || "签到完成");

    st.lastRunDate = day;
    st.lastSignDate = day;
    st.lastResult = "signed";
    st.lastReward = rewardName;
    mdSave(st);
    mdBanner("结束：签到成功（总耗时 " + mdElapsed(t0) + "）");
}

/* ================= 入口调度 ================= */
(async function mdMain() {
    try {
        if (typeof $response !== "undefined" && $response) {
            try {
                mdCaptureLogin();
            } catch (e) {
                mdErr("登录响应保存失败：" + mdError(e));
            }
            if (typeof $done === "function") $done({});
            return;
        }
        if (typeof $request !== "undefined" && $request) {
            try {
                mdCaptureRequest($request);
            } catch (e) {
                mdErr("请求保存失败：" + mdError(e));
            }
            if (typeof $done === "function") $done({});
            return;
        }
        try {
            await mdTask();
        } catch (e) {
            mdErr("任务异常：" + mdError(e));
            mdBanner("结束：异常中断（耗时 " + mdElapsed(MD_T0) + "）");
            mdNotify("签到异常", mdError(e));
        }
        if (typeof $done === "function") $done({});
    } catch (e) {
        if (typeof $done === "function") $done({});
    }
})();
