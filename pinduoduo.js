// 2026-12-28 · Loon 版（源：ZenmoFeiShi/Qx Pinduoduo.js，上游更新 2026-11-04）
/*
@Name：拼多多净化（底栏 / 弹窗 / 首页横幅）
@Desc：打开拼多多时改写接口响应——
       · 首页 hub：底栏只保留「首页 / 聊天 / 我的」，去掉多余 Tab
       · hungary global：清空活动弹窗列表
       · nagato index gather：首页横幅置 valid_data=false
@Note：只改 api.pinduoduo.com 的响应体，不碰账号与订单数据
       日志默认只打改动行；需要排查时把插件参数 level 调成「详细」
*/

const PDD_TAG = "拼多多净化";
const PDD_VER = "1.0.0";
const PDD_KEEP_TABS = ["index.html", "chat_list.html", "personal.html"];
const PDD_TAB_NAME = { "index.html": "首页", "chat_list.html": "聊天", "personal.html": "我的" };

let PDD_LV = 2;

function pddArgs() {
    const out = {};
    try {
        const raw = typeof $argument !== "undefined" ? $argument : null;
        if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw;
        if (typeof raw === "string" && raw) {
            raw.split("&").forEach(function (p) {
                const i = p.indexOf("=");
                if (i > 0) out[p.slice(0, i).trim()] = p.slice(i + 1).trim();
            });
        }
    } catch (e) {}
    return out;
}

function pddLevel() {
    const v = String(pddArgs().level || "标准");
    if (v.indexOf("简洁") === 0) return 1;
    if (v.indexOf("详细") === 0) return 3;
    if (v.indexOf("静默") === 0) return 0;
    return 2;
}

/* console.log 在 Loon 只输出第一个参数，统一单参拼接 */
function pddOut(t) { try { console.log("[" + PDD_TAG + "] " + String(t)); } catch (e) {} }
function pddLog(t) { if (PDD_LV >= 1) pddOut(t); }
function pddV(t) { if (PDD_LV >= 3) pddOut(t); }
function pddOK(t) { pddLog("  ✓ " + t); }
function pddInfo(t) { pddV("  · " + t); }
function pddWarn(t) { pddLog("  ! " + t); }
function pddErr(e) { return String((e && (e.message || e.error)) || e || "未知错误").slice(0, 120); }

/* 在 JSON 文本里按深度定位目标字段的值区间（避免整体 parse 大响应） */
function scanFields(s, depthWant, keys) {
    const found = {};
    let depth = 0, i = 0, n = s.length, lastKey = null, keyDepth = -1;
    while (i < n) {
        const c = s[i];
        if (c === '"') {
            let j = i + 1;
            while (j < n && s[j] !== '"') j += s[j] === "\\" ? 2 : 1;
            const str = s.slice(i + 1, j);
            let k = j + 1;
            while (k < n && /\s/.test(s[k])) k++;
            if (s[k] === ":" && depth === depthWant && keys.indexOf(str) >= 0) {
                // 同名嵌套字段（例如 other.bottom_tabs）会覆盖已定位区间，导致区间错位，这里只认第一次
                const seen = found[str] && found[str].end !== undefined;
                if (!seen) {
                    lastKey = str;
                    keyDepth = depth;
                    k++;
                    while (k < n && /\s/.test(s[k])) k++;
                    found[str] = { start: k };
                    i = k;
                    continue;
                }
            }
            i = j + 1;
            continue;
        }
        if (c === "{" || c === "[") depth++;
        else if (c === "}" || c === "]") {
            depth--;
            if (lastKey && depth === keyDepth && found[lastKey].end === undefined) {
                found[lastKey].end = i + 1;
                lastKey = null;
            }
        } else if (lastKey && depth === keyDepth && c === ",") {
            if (found[lastKey].end === undefined) found[lastKey].end = i;
            lastKey = null;
        }
        i++;
    }
    return found;
}

/* 按值区间从后往前替换，返回新文本；全部无变化时返回 null */
function spliceFields(s, found, fn) {
    const items = Object.keys(found).map(function (k) {
        return { k: k, start: found[k].start, end: found[k].end };
    }).filter(function (x) { return x.end !== undefined && x.end > x.start; }).sort(function (a, b) { return b.start - a.start; });
    let changed = false;
    for (let idx = 0; idx < items.length; idx++) {
        const it = items[idx];
        const raw = s.slice(it.start, it.end);
        let rep = null;
        try { rep = fn(it.k, raw); } catch (e) { pddV("字段 " + it.k + " 解析失败，跳过：" + pddErr(e)); }
        if (rep !== null && rep !== undefined && rep !== raw) {
            s = s.slice(0, it.start) + rep + s.slice(it.end);
            changed = true;
        }
    }
    return changed ? s : null;
}

function pageOf(link) {
    return String(link || "").split("?")[0].split("#")[0];
}

function tabNames(arr) {
    return arr.map(function (t) {
        const p = pageOf(t && t.link);
        return PDD_TAB_NAME[p] || p || "未知";
    }).join(" / ");
}

(function () {
    const url = ($request && $request.url) || "";
    let body = ($response && $response.body) || "";
    PDD_LV = pddLevel();

    function finish(b) {
        try {
            if (typeof b === "string" && b.length) $done({ body: b });
            else $done({});
        } catch (e) {}
    }

    if (!url) { pddInfo("没有请求 URL，放行"); finish(null); return; }
    if (typeof body !== "string" || !body) { pddInfo("响应体为空，放行"); finish(null); return; }

    pddV("命中：" + url.split("?")[0].replace(/^https?:\/\/[^\/]+/, "") + "｜响应 " + body.length + " 字节");

    let out = null;
    try {
        if (/\/api\/alexa\/homepage\/hub/.test(url)) {
            const f = scanFields(body, 2, ["bottom_tabs", "buffer_bottom_tabs"]);
            out = spliceFields(body, f, function (k, raw) {
                const arr = JSON.parse(raw);
                if (!Array.isArray(arr) || !arr.length) return null;
                const kept = arr.filter(function (t) { return t && PDD_KEEP_TABS.indexOf(pageOf(t.link)) >= 0; });
                if (!kept.length || kept.length === arr.length) {
                    pddInfo("底栏 " + k + " 无需改动：" + tabNames(arr) + "（" + arr.length + " 个）");
                    return null;
                }
                pddOK("首页底栏 " + k + "：" + arr.length + " → " + kept.length + " 个（保留 " + tabNames(kept) + "）");
                return JSON.stringify(kept);
            });
        } else if (/\/hungary\/(window\/)?global\//.test(url)) {
            const f = scanFields(body, 1, ["list"]);
            out = spliceFields(body, f, function (k, raw) {
                const arr = JSON.parse(raw);
                if (!Array.isArray(arr) || !arr.length) {
                    pddInfo("弹窗列表已为空，跳过");
                    return null;
                }
                pddOK("活动弹窗：清空 " + arr.length + " 条");
                return "[]";
            });
        } else if (/\/api\/growth\/nagato\/app\/index\/gather/.test(url)) {
            const f = scanFields(body, 1, ["newer_index_banner", "push_banner"]);
            out = spliceFields(body, f, function (k, raw) {
                const o = JSON.parse(raw);
                if (o && typeof o === "object" && o.valid_data !== false) {
                    pddOK("首页横幅 " + k + "：置 valid_data=false");
                    return '{"valid_data":false}';
                }
                pddInfo("横幅 " + k + " 已关闭，跳过");
                return null;
            });
        } else {
            pddInfo("非目标接口，放行");
        }
    } catch (e) {
        pddWarn("解析异常已放行：" + pddErr(e));
        out = null;
    }

    if (out !== null) body = out;
    finish(body);
})();
