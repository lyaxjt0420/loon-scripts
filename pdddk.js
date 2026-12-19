//2026/12/19
/*
@Name：拼多多打卡（自动获取 CK）
@Author：TG@ZenMoFiShi
@Version：1.0.1 (Loon 版 · 日志排版优化)
@Note：由 Quantumult X 版转换（原版：https://github.com/ZenmoFeiShi/Qx）

==================== Loon 配置 ====================
[Script]
http-request ^https:\/\/m\.pinduoduo\.net\/ script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/pdddk.js, requires-body=false, tag=拼多多抓CK, timeout=20
http-request ^https:\/\/api\.pinduoduo\.com\/api\/ script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/pdddk.js, requires-body=false, tag=拼多多抓CK-API, timeout=20
http-request ^https:\/\/mobile\.yangkeduo\.com\/ script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/pdddk.js, requires-body=false, tag=拼多多抓CK-YKD, timeout=20
cron "18 8 * * *" script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/pdddk.js, tag=拼多多打卡, timeout=300, enabled=true

[Mitm]
hostname = %APPEND% m.pinduoduo.net, api.pinduoduo.com, mobile.yangkeduo.com
=================================================

[日志排版说明]
- 键值行统一为 “标签(10列) : 值”，中文按 2 列宽计算，冒号竖向对齐
- 长内容自动在逗号处折行，续行缩进到值列，不顶屏幕边缘
- 分节用 ──── 标题 ──── 分隔；响应 JSON 默认只在失败时美化打印
*/
const PDD_NAME = "拼多多打卡";
const PDD_STATE_KEY = "pdd_qx_state_v1";
const PDD_API_BASE = "https://m.pinduoduo.net/proxy/api/api";
const PDD_DEFAULT_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Model/iPhone15,3 phh_ios_version/8.35.0 phh_ios_build/202612071710 pversion/0";
const PDD_PAGE_URL = "https://m.pinduoduo.net/tandy_vase.html?__rp_name=xbrand_points_landing&_pdd_fs=1&_pdd_tc=ffffff&_pdd_sbs=1&access_from=home&anchor_module=point_sign_module";

// ── 日志排版参数 ──
const PDD_LOG_LABEL = 10;   // 标签列宽（中文按 2 列）
const PDD_LOG_VALUE = 32;   // 值列折行宽度（列）
const PDD_LOG_RULE = 42;    // 分节线总宽（列）
const PDD_LOG_BODY = 320;   // 响应体最多打印字符数
const PDD_LOG_BODY_LINES = 40; // 美化后最多打印行数
const PDD_LOG_BODY_MODE = "auto"; // always=每次打印响应体 / auto=仅失败时打印 / never=不打印

function pddHeader(headers, name) {
    const keys = Object.keys(headers || {});
    const target = String(name).toLowerCase();
    for (let i = 0; i < keys.length; i++) {
        if (keys[i].toLowerCase() === target) return String(headers[keys[i]] || "");
    }
    return "";
}
function pddLoad() {
    try {
        const raw = $persistentStore.read(PDD_STATE_KEY);
        const obj = JSON.parse(raw || "{}");
        return obj && typeof obj === "object" ? obj : {};
    } catch (e) {
        return {};
    }
}
function pddSave(state) {
    $persistentStore.write(JSON.stringify(state), PDD_STATE_KEY);
}
function pddNotify(title, body) {
    const subtitle = String(title === undefined || title === null ? "" : title);
    const content = String(body === undefined || body === null ? "" : body);
    try {
        if (typeof $notification !== "undefined" && $notification && typeof $notification.post === "function") {
            $notification.post(PDD_NAME, subtitle, content);
            return;
        }
    } catch (e) { }
    try {
        if (typeof $notify === "function") {
            $notify(PDD_NAME, subtitle, content);
            return;
        }
    } catch (e) { }
    pddLog("通知（无可用通知接口）：" + subtitle + " - " + content.replace(/\n/g, " / "));
}
/* ───────── 日志排版核心 ───────── */
// 计算字符串显示宽度：CJK / 全角字符按 2 列
function pddWidth(str) {
    const s = String(str === undefined || str === null ? "" : str);
    let w = 0;
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        const wide = (c >= 0x1100 && c <= 0x115F) ||
            (c >= 0x2E80 && c <= 0xA4CF) ||
            (c >= 0xAC00 && c <= 0xD7A3) ||
            (c >= 0xF900 && c <= 0xFAFF) ||
            (c >= 0xFE30 && c <= 0xFE6F) ||
            (c >= 0xFF00 && c <= 0xFF60) ||
            (c >= 0xFFE0 && c <= 0xFFE6);
        w += wide ? 2 : 1;
    }
    return w;
}
function pddPadRight(str, width) {
    const s = String(str === undefined || str === null ? "" : str);
    const diff = width - pddWidth(s);
    return diff > 0 ? s + " ".repeat(diff) : s;
}
function pddLog(text) {
    console.log("[拼多多打卡] " + text);
}
// 分节线：──── 标题 ────────────
function pddRule(title) {
    const head = "──── " + String(title || "") + " ";
    const fill = Math.max(2, PDD_LOG_RULE - pddWidth(head));
    return head + "─".repeat(fill);
}
// 按显示宽度折行（尽量在逗号/空格处断行，避免把 JSON 字段名拆开）
function pddWrapLine(line, width) {
    const out = [];
    let rest = line;
    while (pddWidth(rest) > width) {
        let idx = 0;
        let w = 0;
        while (idx < rest.length) {
            const cw = pddWidth(rest[idx]);
            if (w + cw > width) break;
            w += cw;
            idx++;
        }
        let cut = -1;
        for (let i = idx - 1; i >= 0 && i >= idx - 14; i--) {
            const ch = rest[i];
            if (ch === "," || ch === "}" || ch === "]" || ch === " " || ch === "；" || ch === "，") { cut = i + 1; break; }
        }
        if (cut <= 0) cut = idx;
        out.push(rest.slice(0, cut));
        rest = rest.slice(cut);
    }
    out.push(rest);
    return out;
}
function pddWrap(text, width) {
    const lines = [];
    String(text === undefined || text === null ? "" : text).split("\n").forEach(line => {
        if (line === "") { lines.push(""); return; }
        pddWrapLine(line, width).forEach(l => lines.push(l));
    });
    return lines.length ? lines : [""];
}
// 键值行：标签补到固定列宽，值折行后缩进对齐到值列
function pddKV(label, value) {
    const head = pddPadRight(label, PDD_LOG_LABEL) + " : ";
    const indent = " ".repeat(PDD_LOG_LABEL + 3);
    const lines = pddWrap(value, PDD_LOG_VALUE);
    pddLog(head + lines[0]);
    for (let i = 1; i < lines.length; i++) pddLog(indent + lines[i]);
}
// 段落块：首行带标签，后续行缩进
function pddBlock(label, text) {
    const lines = pddWrap(text, PDD_LOG_VALUE);
    pddLog(pddPadRight(label, PDD_LOG_LABEL) + " : " + lines[0]);
    const indent = " ".repeat(PDD_LOG_LABEL + 3);
    for (let i = 1; i < lines.length; i++) pddLog(indent + lines[i]);
}
// 响应体：压缩 JSON → 截断 → 折行（仅调试用）
function pddBodyText(body) {
    let text = "";
    if (typeof body === "string") text = body;
    else if (body === undefined || body === null) text = "";
    else { try { text = JSON.stringify(body); } catch (e) { text = String(body); } }
    text = text.trim();
    if (!text) return "（空）";
    if (text.length > PDD_LOG_BODY) text = text.slice(0, PDD_LOG_BODY) + "…(" + text.length + " 字符)";
    return text;
}
// 响应体按 JSON 缩进美化后逐行返回（便于排错阅读）
function pddBodyLines(body) {
    let text = "";
    if (typeof body === "string") text = body;
    else if (body === undefined || body === null) text = "";
    else { try { text = JSON.stringify(body); } catch (e) { text = String(body); } }
    text = text.trim();
    if (!text) return ["（空）"];
    let json = null;
    try { json = JSON.parse(text); } catch (e) { json = null; }
    if (json && typeof json === "object") {
        try {
            const pretty = JSON.stringify(json, null, 2).split("\n");
            return pretty.slice(0, PDD_LOG_BODY_LINES);
        } catch (e) { }
    }
    return pddWrap(text, PDD_LOG_VALUE);
}
/* ───────── 基础工具 ───────── */
function pddError(err) {
    if (!err) return "未知错误";
    if (typeof err === "string") return err;
    return err.message || err.error || String(err);
}
function pddSleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}
function pddNow() {
    const d = new Date();
    const p = n => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " +
        p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
}
function pddStateText(state) {
    const map = {
        can: "can（可打卡）",
        signed: "signed（已打卡）",
        draw: "draw（抽奖日）",
        notSign: "notSign（未开始）",
        unknown: "unknown（未知）"
    };
    return map[state] || String(state);
}
/**
 * Loon 适配层：用 $httpClient 包装出统一的返回结构
 * 返回 { statusCode, status, headers, body }
 */
function pddFetch(opts) {
    return new Promise((resolve, reject) => {
        const method = String((opts && opts.method) || "GET").toUpperCase();
        const conf = {
            url: opts.url,
            headers: opts.headers || {},
            body: opts.body
        };
        const handler = (err, resp, data) => {
            if (err) {
                reject(new Error(pddError(err)));
                return;
            }
            let body = "";
            if (typeof data === "string") {
                body = data;
            } else if (data === undefined || data === null) {
                body = "";
            } else if (typeof data === "object") {
                try { body = JSON.stringify(data); } catch (e) { body = String(data); }
            } else {
                body = String(data);
            }
            const status = (resp && (resp.status || resp.statusCode)) || 0;
            resolve({ statusCode: status, status: status, headers: (resp && resp.headers) || {}, body: body });
        };
        if (method === "POST") {
            $httpClient.post(conf, handler);
        } else if (method === "PUT") {
            $httpClient.put(conf, handler);
        } else if (method === "DELETE") {
            $httpClient.delete(conf, handler);
        } else {
            $httpClient.get(conf, handler);
        }
    });
}
function pddParseCookie(str) {
    const map = {};
    String(str || "").split(";").forEach(part => {
        const idx = part.indexOf("=");
        if (idx <= 0) return;
        const key = part.slice(0, idx).trim();
        const val = part.slice(idx + 1).trim();
        if (key) map[key] = val;
    });
    return map;
}
function pddCookieLine(map) {
    return Object.keys(map || {}).filter(k => map[k] !== undefined && map[k] !== "").map(k => k + "=" + map[k]).join("; ");
}
function pddMergeCookies(dst, src) {
    let changed = false;
    Object.keys(src || {}).forEach(key => {
        const val = String(src[key] === undefined ? "" : src[key]);
        if (!val) return;
        if (String(dst[key] === undefined ? "" : dst[key]) !== val) {
            dst[key] = val;
            changed = true;
        }
    });
    return changed;
}
function pddNum(val, fallback) {
    const n = Number(val);
    return isFinite(n) ? n : fallback;
}
/* ───────── 请求钩子：抓 CK ───────── */
function pddCaptureRequest(req) {
    const url = String((req && req.url) || "");
    const headers = (req && req.headers) || {};
    const st = pddLoad();
    const isApiHost = /^https?:\/\/api\.pinduoduo\.com\//i.test(url);
    const bucketName = isApiHost ? "apiCookies" : "cookies";
    if (!st[bucketName] || typeof st[bucketName] !== "object") st[bucketName] = {};
    let dirty = false;
    const oldToken = st.token || "";
    const cookieMap = pddParseCookie(pddHeader(headers, "cookie"));
    if (Object.keys(cookieMap).length && pddMergeCookies(st[bucketName], cookieMap)) dirty = true;
    const hdrToken = pddHeader(headers, "accesstoken").trim();
    const web = st.cookies || {};
    if (hdrToken) {
        if (hdrToken !== oldToken) {
            st.token = hdrToken;
            st.cookies = st.cookies || {};
            st.cookies.PDDAccessToken = hdrToken;
            dirty = true;
        }
    } else if (!oldToken && web.PDDAccessToken) {
        st.token = web.PDDAccessToken;
        dirty = true;
    }
    const uidMatch = url.match(/[?&]pdduid=(\d+)/);
    const uidCandidate = (uidMatch && uidMatch[1] !== "0" ? uidMatch[1] : "") || (web.pdd_user_id && web.pdd_user_id !== "0" ? web.pdd_user_id : "");
    if (uidCandidate && uidCandidate !== "0" && uidCandidate !== st.uid) {
        st.uid = uidCandidate;
        dirty = true;
    }
    if (web.pdd_user_uin && web.pdd_user_uin !== st.uin) {
        st.uin = web.pdd_user_uin;
        dirty = true;
    }
    const anti = pddHeader(headers, "anti-token").trim();
    if (anti && anti.length >= 20 && anti !== st.antiToken) {
        st.antiToken = anti;
        dirty = true;
    }
    const ua = pddHeader(headers, "user-agent").trim();
    if (ua && !isApiHost && /iPhone|iPad|Android/i.test(ua) && ua !== st.ua) {
        st.ua = ua;
        dirty = true;
    }
    const referer = pddHeader(headers, "referer").trim();
    if (referer && /xbrand_points_landing|tandy_vase/i.test(referer) && referer !== st.pageUrl) {
        st.pageUrl = referer;
        dirty = true;
    }
    const tokenChanged = !!(st.token && st.token !== oldToken);
    if (dirty) {
        st.updatedAt = Date.now();
        pddSave(st);
        if (tokenChanged) {
            pddLog(pddRule(oldToken ? "CK 已更新" : "CK 已获取"));
            pddKV("来源", isApiHost ? "api.pinduoduo.com" : (url.indexOf("mobile.yangkeduo") >= 0 ? "mobile.yangkeduo.com" : "m.pinduoduo.net"));
            pddKV("uid", st.uid || "未捕获");
            pddKV("token", st.token ? st.token.length + " 字符" : "未捕获");
            pddKV("Cookie", Object.keys(st[bucketName] || {}).length + " 项");
            pddKV("anti-token", st.antiToken ? "有" : "无");
            pddKV("UA", st.ua ? "已捕获" : "默认");
            pddLog(pddRule("结束"));
            if (!oldToken) {
                pddNotify("CK 获取成功", "登录凭证已自动保存，每日自动打卡");
            } else {
                pddNotify("CK 已更新", "已捕获新的登录凭证");
            }
        }
    }
}
/* ───────── 业务请求 ───────── */
function pddBuildCookie(st) {
    const map = Object.assign({}, st.cookies || {});
    if (st.token) map.PDDAccessToken = st.token;
    if (st.uid) map.pdd_user_id = st.uid;
    if (st.uin) map.pdd_user_uin = st.uin;
    return pddCookieLine(map);
}
function pddPost(st, path, payload) {
    const url = PDD_API_BASE + path + (path.indexOf("?") >= 0 ? "&" : "?") + "pdduid=" + encodeURIComponent(st.uid || "0");
    const headers = {
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "zh-CN,zh-Hans;q=0.9",
        "Content-Type": "application/json;charset=UTF-8",
        "Origin": "https://m.pinduoduo.net",
        "Referer": st.pageUrl || PDD_PAGE_URL,
        "User-Agent": st.ua || PDD_DEFAULT_UA,
        "Cookie": pddBuildCookie(st),
        "p-mode": "1"
    };
    if (st.antiToken) headers["anti-token"] = st.antiToken;
    const opts = {
        url: url,
        method: "POST",
        headers: headers,
        body: JSON.stringify(payload || {})
    };
    return new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            reject(new Error("请求超时"));
        }, 20000);
        pddFetch(opts).then(res => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            let json = null;
            try { json = JSON.parse((res && res.body) || ""); } catch (e) { json = null; }
            resolve({ status: res && res.statusCode, json: json, body: (res && res.body) || "" });
        }, err => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(new Error(pddError(err)));
        });
    });
}
/* ───────── 响应解析 ───────── */
function pddRespCode(json) {
    if (!json || typeof json !== "object") return null;
    if (json.error_code !== undefined && json.error_code !== null) return pddNum(json.error_code, null);
    if (json.errorCode !== undefined && json.errorCode !== null) return pddNum(json.errorCode, null);
    return null;
}
function pddRespMsg(json) {
    if (!json || typeof json !== "object") return "";
    return String(json.error_msg || json.errorMsg || json.message || json.toast || "");
}
function pddIsAuthFail(json) {
    const code = pddRespCode(json);
    return code === 40001 || code === 40003 || code === 43058;
}
function pddIsRisk(json) {
    const code = pddRespCode(json);
    const msg = pddRespMsg(json);
    return code === 54001 || code === 54002 || code === 54003 || code === 43042 || code === 10018 || /风控|验证|拦截|频繁|异常|anti/i.test(msg);
}
function pddAnalyzeIndex(json) {
    const root = (json && (json.result || json.data)) || {};
    const signIn = root.signIn || root.sign_in || {};
    const rawList = signIn.sevenSignItemList || signIn.seven_sign_item_list || [];
    const list = Array.isArray(rawList) ? rawList : [];
    const btn = signIn.signBtnStatus !== undefined ? pddNum(signIn.signBtnStatus, -1) : pddNum(signIn.sign_btn_status, -1);
    let today = null;
    for (let i = 0; i < list.length; i++) {
        const it = list[i];
        if (it && (it.todayItem === true || it.today_item === true)) { today = it; break; }
    }
    if (!today) {
        for (let i = 0; i < list.length; i++) {
            const it = list[i];
            if (it && (pddNum(it.status, -1) === 0 || pddNum(it.status, -1) === 3)) { today = it; break; }
        }
    }
    const status = today ? pddNum(today.status, -1) : -1;
    const isDraw = !!(today && (today.isDraw === true || today.is_draw === true));
    let state = "unknown";
    if (isDraw) state = "draw";
    else if (today && status === 0) state = "can";
    else if (today && (status === 1 || status === 3)) state = "signed";
    else if (!today && btn === 0) state = "can";
    else if (!today && btn > 0) state = "signed";
    else if (status === 4) state = "notSign";
    const daysRaw = signIn.signInStatus !== undefined ? signIn.signInStatus : signIn.sign_in_status;
    const days = daysRaw !== undefined && daysRaw !== null && daysRaw !== "" && isFinite(Number(daysRaw)) ? Number(daysRaw) : null;
    const pointRaw = root.point !== undefined ? root.point : root.userPoint;
    const point = pointRaw !== undefined && pointRaw !== null && pointRaw !== "" && isFinite(Number(pointRaw)) ? Number(pointRaw) : null;
    return {
        state: state,
        status: status,
        btn: btn,
        isDraw: isDraw,
        days: days,
        point: point,
        hasSignModule: !!(root.signIn || root.sign_in)
    };
}
function pddSummary(info) {
    const parts = [];
    if (info && info.point !== null && info.point !== undefined) parts.push("积分：" + info.point);
    if (info && info.days !== null && info.days !== undefined) parts.push("连续打卡：" + info.days + " 天");
    return parts.join("\n");
}
// 打印一次接口调用：状态行 + 错误信息 +（按模式）响应体
function pddLogApi(tag, res) {
    const ok = res.json && res.json.success !== false;
    const state = res.json ? (ok ? "成功" : "失败") : "非 JSON";
    pddKV(tag, "HTTP " + res.status + " · " + state);
    if (!ok) {
        const code = pddRespCode(res.json);
        if (code !== null) pddKV("错误码", code);
        const msg = pddRespMsg(res.json);
        if (msg) pddKV("错误信息", msg);
    }
    if (PDD_LOG_BODY_MODE === "never") return;
    if (PDD_LOG_BODY_MODE === "auto" && ok) return;
    const lines = pddBodyLines(res.body);
    pddLog(pddPadRight("响应", PDD_LOG_LABEL) + " : " + lines[0]);
    const indent = " ".repeat(PDD_LOG_LABEL + 3);
    for (let i = 1; i < lines.length; i++) pddLog(indent + lines[i]);
}
/* ───────── 主流程 ───────── */
async function pddCron() {
    const t0 = Date.now();
    const st = pddLoad();
    pddLog(pddRule("开始打卡"));
    if (!st.token && !st.uid) {
        pddKV("状态", "未获取到 CK");
        pddKV("时间", pddNow());
        pddLog(pddRule("结束"));
        pddNotify("未获取到 CK", "请先打开拼多多 → 百亿补贴会员页（打卡页）一次，自动获取登录凭证");
        return;
    }
    if (!st.token || !st.uid) {
        pddKV("状态", "CK 不完整");
        pddKV("缺失", !st.token ? "PDDAccessToken" : "pdd_user_id");
        pddKV("时间", pddNow());
        pddLog(pddRule("结束"));
        pddNotify("CK 不完整", "缺少 " + (!st.token ? "PDDAccessToken" : "pdd_user_id") + "，请打开拼多多百亿补贴会员页一次");
        return;
    }
    pddKV("uid", st.uid);
    pddKV("token", st.token.length + " 字符");
    pddKV("anti-token", st.antiToken ? "有" : "无");
    pddKV("UA", st.ua ? "已捕获" : "默认");
    pddKV("上次结果", st.lastRunDate ? (st.lastRunDate + " · " + (st.lastResult || "-")) : "无记录");

    let indexRes;
    try {
        indexRes = await pddPost(st, "/brand-burberry/bybt_point/index", { access_from: "home", isPostRisk: true });
    } catch (e) {
        pddKV("index", "请求失败");
        pddKV("错误", pddError(e));
        pddKV("时间", pddNow());
        pddLog(pddRule("结束"));
        pddNotify("打卡失败", "网络请求失败：" + pddError(e));
        return;
    }
    pddLogApi("index", indexRes);
    if (pddIsAuthFail(indexRes.json)) {
        pddKV("结论", "CK 已失效");
        pddKV("时间", pddNow());
        pddLog(pddRule("结束"));
        pddNotify("拼多多 CK 已失效", "请打开拼多多 App 或百亿补贴会员打卡页一次，自动捕获新的 CK");
        return;
    }
    if (!indexRes.json || indexRes.json.success === false) {
        const msg = pddRespMsg(indexRes.json) || ("HTTP " + indexRes.status);
        const code = pddRespCode(indexRes.json);
        const risk = pddIsRisk(indexRes.json);
        pddKV("结论", risk ? "被风控" : "查询失败");
        pddKV("时间", pddNow());
        pddLog(pddRule("结束"));
        pddNotify(risk ? "打卡被风控" : "打卡失败", (code !== null ? "错误码：" + code + "\n" : "") + msg);
        return;
    }

    const before = pddAnalyzeIndex(indexRes.json);
    pddKV("状态", pddStateText(before.state));
    pddKV("按钮", before.btn);
    pddKV("今日状态码", before.status);
    pddKV("积分", before.point === null ? "-" : before.point);
    pddKV("连续打卡", before.days === null ? "-" : before.days + " 天");

    if (before.state === "signed") {
        pddKV("结论", "今日已打卡");
        pddKV("时间", pddNow());
        pddLog(pddRule("结束"));
        pddNotify("今日已打卡", pddSummary(before) || "明日可继续打卡");
        st.lastRunDate = pddToday();
        st.lastResult = "signed";
        pddSave(st);
        return;
    }
    if (before.state === "draw") {
        pddKV("结论", "抽奖日，已跳过");
        pddKV("时间", pddNow());
        pddLog(pddRule("结束"));
        pddNotify("今日为打卡抽奖日", "已跳过，不自动抽奖" + (pddSummary(before) ? "\n" + pddSummary(before) : ""));
        st.lastRunDate = pddToday();
        st.lastResult = "draw";
        pddSave(st);
        return;
    }
    if (before.state !== "can") {
        pddKV("结论", before.hasSignModule ? "未找到可打卡状态" : "页面未返回打卡模块");
        pddKV("时间", pddNow());
        pddLog(pddRule("结束"));
        pddNotify("今日暂不可打卡", (before.hasSignModule ? "未找到可打卡状态" : "页面未返回打卡模块") + (pddSummary(before) ? "\n" + pddSummary(before) : ""));
        st.lastRunDate = pddToday();
        st.lastResult = "unknown";
        pddSave(st);
        return;
    }

    let signRes;
    try {
        signRes = await pddPost(st, "/brand-burberry/bybt_point/manual_sign", { is_draw: false, isPostRisk: true });
    } catch (e) {
        pddKV("sign", "请求失败");
        pddKV("错误", pddError(e));
        pddKV("时间", pddNow());
        pddLog(pddRule("结束"));
        pddNotify("打卡失败", "签到请求失败：" + pddError(e));
        return;
    }
    pddLogApi("sign", signRes);
    if (pddIsAuthFail(signRes.json)) {
        pddKV("结论", "CK 已失效");
        pddKV("时间", pddNow());
        pddLog(pddRule("结束"));
        pddNotify("拼多多 CK 已失效", "请打开拼多多 App 或百亿补贴会员打卡页一次，自动捕获新的 CK");
        return;
    }
    if (!signRes.json || signRes.json.success === false) {
        const msg = pddRespMsg(signRes.json) || ("HTTP " + signRes.status);
        const code = pddRespCode(signRes.json);
        if (/已打卡|已签到|已签|重复/.test(msg)) {
            pddKV("结论", "今日已打卡");
            pddKV("说明", msg);
            pddKV("时间", pddNow());
            pddLog(pddRule("结束"));
            pddNotify("今日已打卡", (pddSummary(before) ? pddSummary(before) + "\n" : "") + msg);
            return;
        }
        const risk = pddIsRisk(signRes.json);
        pddKV("结论", risk ? "被风控" : "签到失败");
        pddKV("时间", pddNow());
        pddLog(pddRule("结束"));
        pddNotify(risk ? "打卡被风控" : "打卡失败", (code !== null ? "错误码：" + code + "\n" : "") + msg);
        return;
    }

    const signResult = (signRes.json && (signRes.json.result || {})) || {};
    const toast = String(signResult.toast || signRes.json.toast || "").trim();
    await pddSleep(1000);
    let after = before;
    try {
        const again = await pddPost(st, "/brand-burberry/bybt_point/index", { access_from: "home", isPostRisk: true });
        if (again.json && again.json.success !== false && !pddIsAuthFail(again.json)) {
            after = pddAnalyzeIndex(again.json);
            pddKV("复查", "HTTP " + again.status + " · 已刷新");
        } else {
            pddKV("复查", "HTTP " + again.status + " · 未刷新，沿用原数据");
        }
    } catch (e) {
        pddKV("复查", "失败：" + pddError(e));
    }

    pddLog(pddRule("打卡完成"));
    pddKV("结果", toast || "打卡成功");
    if (after.point !== null && before.point !== null && after.point !== before.point) {
        pddKV("积分", before.point + " → " + after.point + "（+" + (after.point - before.point) + "）");
    } else if (after.point !== null) {
        pddKV("积分", after.point);
    } else {
        pddKV("积分", "-");
    }
    pddKV("连续打卡", (after.days === null || after.days === undefined) ? "-" : after.days + " 天");
    pddKV("耗时", ((Date.now() - t0) / 1000).toFixed(1) + " 秒");
    pddKV("完成时间", pddNow());
    pddLog(pddRule("结束"));

    const lines = [];
    if (toast) lines.push(toast);
    if (after.point !== null && before.point !== null && after.point !== before.point) {
        lines.push("积分：" + before.point + " → " + after.point + "（+" + (after.point - before.point) + "）");
    } else if (after.point !== null) {
        lines.push("积分：" + after.point);
    }
    if (after.days !== null && after.days !== undefined) lines.push("连续打卡：" + after.days + " 天");
    pddNotify("拼多多打卡成功", lines.join("\n") || "打卡完成");
    st.lastRunDate = pddToday();
    st.lastResult = "signed";
    pddSave(st);
}
function pddToday() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

const pddIsRequest = typeof $request !== "undefined" && $request !== null;
if (pddIsRequest) {
    try {
        pddCaptureRequest($request);
    } catch (e) {
        pddLog("hook 异常：" + pddError(e));
    }
    $done({});
} else {
    pddCron().catch(e => {
        pddLog("cron 异常：" + pddError(e));
        pddNotify("打卡异常", pddError(e));
    }).then(() => {
        if (typeof $done === "function") $done({});
    });
}
