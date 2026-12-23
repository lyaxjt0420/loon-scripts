/**
 * 今日油价 · Loon 版（插件参数版）
 * v1.1.0
 * ---------------------------------------------------------------
 * 地区、展示城市、日志详细程度、推送时间全部在 Loon 插件的「参数」里改，
 * 不用动脚本。参数从 $argument 读取（Loon ≥ 3.5.1 插件参数），
 * 也兼容 argument="province=陕西&level=简洁" 这种字符串写法。
 *
 * 数据源：汽油价格网各省页 http://www.qiyoujiage.com/<slug>.shtml
 * 回退顺序：在线页面 → 本地缓存 → 内置参考价（仅陕西有内置值，其它地区标「暂无」）
 *
 * 口径：省级最高零售价（发改委指导价），加油站实际挂牌可能更低；
 *      调价窗口以国家发改委公告为准，页面「预计涨跌」仅为机构预测。
 */

const OIL_VERSION = "1.1.0";
const OIL_STORE_PREFIX = "oil_price_loon_v2_";
const OIL_TIMEOUT = 12000;
const OIL_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

/* 省份 → 汽油价格网页（2026-12-23 实测全部 HTTP 200） */
const OIL_REGIONS = {
    "北京": "beijing", "上海": "shanghai", "天津": "tianjin", "重庆": "chongqing",
    "河北": "hebei", "山西": "shanxi", "内蒙古": "neimenggu", "辽宁": "liaoning",
    "吉林": "jilin", "黑龙江": "heilongjiang", "江苏": "jiangsu", "浙江": "zhejiang",
    "安徽": "anhui", "福建": "fujian", "江西": "jiangxi", "山东": "shandong",
    "河南": "henan", "湖北": "hubei", "湖南": "hunan", "广东": "guangdong",
    "广西": "guangxi", "海南": "hainan", "四川": "sichuan", "贵州": "guizhou",
    "云南": "yunnan", "西藏": "xizang", "陕西": "shanxi-3", "甘肃": "gansu",
    "青海": "qinghai", "宁夏": "ningxia", "新疆": "xinjiang"
};

/* 省级站默认展示城市（用户可在参数里覆盖） */
const OIL_DEFAULT_CITY = {
    "北京": "北京", "上海": "上海", "天津": "天津", "重庆": "重庆",
    "河北": "石家庄", "山西": "太原", "内蒙古": "呼和浩特", "辽宁": "沈阳",
    "吉林": "长春", "黑龙江": "哈尔滨", "江苏": "南京", "浙江": "杭州",
    "安徽": "合肥", "福建": "福州", "江西": "南昌", "山东": "济南",
    "河南": "郑州", "湖北": "武汉", "湖南": "长沙", "广东": "广州",
    "广西": "南宁", "海南": "海口", "四川": "成都", "贵州": "贵阳",
    "云南": "昆明", "西藏": "拉萨", "陕西": "西安", "甘肃": "兰州",
    "青海": "西宁", "宁夏": "银川", "新疆": "乌鲁木齐"
};

/* 内置兜底：仅陕西有实测参考值，其它地区宁可显示「暂无」也不编数据 */
const OIL_FALLBACK = {
    "陕西": { prices: { "92#": "7.90", "95#": "8.35", "98#": "9.54", "0#": "7.58" }, next: { m: 12, d: 24, hour: 24 }, tip: "内置参考价（未取到在线数据）" }
};

/* ================= 参数 ================= */
function oilParseArgString(raw) {
    const out = {};
    String(raw || "").split("&").forEach(pair => {
        const i = pair.indexOf("=");
        if (i > 0) {
            const k = pair.slice(0, i).trim();
            const v = pair.slice(i + 1).trim();
            try { out[k] = decodeURIComponent(v); } catch (e) { out[k] = v; }
        }
    });
    return out;
}
function oilReadCfg() {
    let arg = null;
    try { arg = typeof $argument === "undefined" ? null : $argument; } catch (e) { arg = null; }

    if (typeof arg === "string" && arg.trim()) arg = oilParseArgString(arg);
    else if (arg && typeof arg === "object" && !Array.isArray(arg)) arg = arg;
    else arg = null;

    if (!arg) {
        try {
            const raw = oilPrefsRead("oil_price_loon_cfg");
            if (raw) arg = JSON.parse(raw) || null;
        } catch (e) { arg = null; }
    }
    arg = arg || {};

    const provinceRaw = String(arg.province || arg.region || "陕西").trim();
    let cityRaw = String(arg.city || "").trim();
    if (/^(自动|默认|auto)$/i.test(cityRaw)) cityRaw = "";
    const levelRaw = String(arg.level || arg.log || "标准").trim();
    const sourceRaw = String(arg.source || arg.sourceUrl || "").trim();

    const province = OIL_REGIONS[provinceRaw] ? provinceRaw : "陕西";
    const slug = OIL_REGIONS[province] || "shanxi-3";
    const city = cityRaw || OIL_DEFAULT_CITY[province] || province;

    let level = "standard";
    if (/详|debug|full/i.test(levelRaw)) level = "debug";
    else if (/简|compact|short|min/i.test(levelRaw)) level = "compact";
    else if (/静|quiet|silent|off/i.test(levelRaw)) level = "quiet";
    else level = "standard";

    const unknownProvince = !!provinceRaw && !OIL_REGIONS[provinceRaw];

    return { province, slug, city, level, sourceUrl: sourceRaw, unknownProvince, provinceRaw };
}

/* ================= 日志（按级别过滤，统一单参数输出） ================= */
let OIL_LEVEL = "standard";
function oilOut(text) { console.log("[油价] " + String(text === undefined || text === null ? "" : text)); }
function oilBanner(text) { if (OIL_LEVEL !== "quiet") oilOut("════════ " + text + " ════════"); }
function oilLine(text) { if (OIL_LEVEL === "compact" || OIL_LEVEL === "standard" || OIL_LEVEL === "debug") oilOut(text); }
function oilSection(text) { if (OIL_LEVEL === "standard" || OIL_LEVEL === "debug") oilOut("── " + text + " ──"); }
function oilStep(text) { if (OIL_LEVEL === "standard" || OIL_LEVEL === "debug") oilOut("▶ " + text); }
function oilOK(text) { if (OIL_LEVEL === "standard" || OIL_LEVEL === "debug") oilOut("  ✓ " + text); }
function oilWarn(text) { if (OIL_LEVEL !== "quiet") oilOut("  ! " + text); }
function oilKV(k, v) { if (OIL_LEVEL === "compact" || OIL_LEVEL === "standard" || OIL_LEVEL === "debug") oilOut("  " + k + "：" + v); }
function oilBlock(lines) { if (OIL_LEVEL === "standard" || OIL_LEVEL === "debug") { for (let i = 0; i < lines.length; i++) oilOut("│ " + lines[i]); } }
function oilDebug(text) { if (OIL_LEVEL === "debug") oilOut("  · " + text); }
function oilErr(text) { oilOut("  ✗ " + text); }   /* 任何级别都输出 */

/* ================= 基础工具 ================= */
function oilElapsed(t) { const ms = Date.now() - Number(t || 0); return ms < 1000 ? ms + "ms" : (ms / 1000).toFixed(1) + "s"; }
function oilPad(n) { return (n < 10 ? "0" : "") + n; }
function oilWeek(n) { return ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"][n]; }
function oilPrefsRead(k) {
    try {
        if (typeof $persistentStore !== "undefined" && $persistentStore.read) return $persistentStore.read(k) || "";
        if (typeof $prefs !== "undefined" && $prefs.valueForKey) return $prefs.valueForKey(k) || "";
    } catch (e) {}
    return "";
}
function oilPrefsWrite(v, k) {
    try {
        if (typeof $persistentStore !== "undefined" && $persistentStore.write) { $persistentStore.write(v, k); return true; }
        if (typeof $prefs !== "undefined" && $prefs.setValueForKey) { $prefs.setValueForKey(v, k); return true; }
    } catch (e) {}
    return false;
}
function oilNotify(title, body) {
    const text = String(body || "");
    const rows = text ? text.split("\n").length : 0;
    if (OIL_LEVEL !== "quiet") oilOut("🔔 通知已发送：「" + title + "」（" + rows + " 行）");
    try {
        if (typeof $notification !== "undefined" && $notification.post) $notification.post("今日油价", title, text);
        else if (typeof $notify === "function") $notify("今日油价", title, text);
    } catch (e) { oilErr("通知发送失败：" + String(e)); }
}
function oilFetch(opt) {
    return new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            reject(new Error("请求超时（" + (OIL_TIMEOUT / 1000) + "s）"));
        }, OIL_TIMEOUT + 3000);
        const done = (status, body) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve({ status: status, body: body });
        };
        const fail = (err) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(new Error(String((err && (err.message || err.error)) || err || "请求失败")));
        };
        try {
            if (typeof $httpClient !== "undefined" && $httpClient.get) {
                $httpClient.get(opt, (err, resp, data) => {
                    if (err) return fail(err);
                    done((resp && (resp.status || resp.statusCode)) || 0, typeof data === "string" ? data : String((resp && resp.body) || ""));
                });
                return;
            }
            if (typeof $task !== "undefined" && $task.fetch) {
                $task.fetch({ url: opt.url, headers: opt.headers, method: "GET" }).then(
                    r => done((r && (r.statusCode || r.status)) || 0, (r && r.body) || ""),
                    fail
                );
                return;
            }
            fail(new Error("当前环境不支持网络请求"));
        } catch (e) { fail(e); }
    });
}

/* ================= 解析 ================= */
function oilParsePrices(html) {
    const out = {};
    const re = /<dt>[^<]*?(92|95|98|0)#\s*(?:汽油|柴油)[^<]*<\/dt>\s*<dd[^>]*>([\d.]+)<\/dd>/g;
    let m;
    while ((m = re.exec(html)) !== null) out[m[1] + "#"] = String(m[2]);
    if (Object.keys(out).length < 2) {
        const loose = /<dt>[^<]*?(92|95|98|0)\s*#[\s\S]{0,120}?<dd[^>]*>([\d.]+)<\/dd>/g;
        while ((m = loose.exec(html)) !== null) if (!out[m[1] + "#"]) out[m[1] + "#"] = String(m[2]);
    }
    return out;
}
function oilParseNext(html) {
    const m = html.match(/下次油价\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*(\d{1,2})\s*时/);
    if (!m) return null;
    return { m: Number(m[1]), d: Number(m[2]), hour: Number(m[3]) };
}
function oilParseTip(html) {
    const m = html.match(/目前(预计(?:下调|上调|搁浅)[^,，。；;<]*)/);
    return m ? m[1].replace(/\s+/g, "").replace(/（/g, "(").replace(/）/g, ")").trim() : "";
}

/* ================= 日期 ================= */
function oilToday() { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), w: d.getDay() }; }
function oilNextDate(next) {
    if (!next) return null;
    const mo = Number(next.m !== undefined ? next.m : next.month);
    const day = Number(next.d !== undefined ? next.d : next.day);
    if (!(mo >= 1 && mo <= 12) || !(day >= 1 && day <= 31)) return null;
    const t = oilToday();
    let y = t.y;
    const today0 = new Date(t.y, t.m - 1, t.d, 0, 0, 0, 0);
    const cand = new Date(y, mo - 1, day, 0, 0, 0, 0);
    if (cand.getTime() < today0.getTime() - 40 * 86400000) y += 1;
    const target = new Date(y, mo - 1, day, 0, 0, 0, 0);
    return {
        y: y, m: mo, d: day,
        hour: Number(next.hour !== undefined ? next.hour : 24) || 24,
        days: Math.round((target.getTime() - today0.getTime()) / 86400000)
    };
}

/* ================= 取数 ================= */
function oilLoadCache(slug) {
    try {
        const raw = oilPrefsRead(OIL_STORE_PREFIX + slug);
        if (!raw) return null;
        const obj = JSON.parse(raw);
        return obj && typeof obj === "object" ? obj : null;
    } catch (e) { oilWarn("缓存读取失败：" + String(e)); return null; }
}
function oilSaveCache(slug, data) {
    if (oilPrefsWrite(JSON.stringify(data), OIL_STORE_PREFIX + slug)) oilOK("缓存已更新（" + OIL_STORE_PREFIX + slug + "）");
    else oilWarn("缓存写入失败");
}

async function oilLoadData(cfg) {
    const url = cfg.sourceUrl || ("http://www.qiyoujiage.com/" + cfg.slug + ".shtml");
    const cache = oilLoadCache(cfg.slug);

    oilSection("1/3 抓取数据");
    oilStep("数据源：" + (cfg.sourceUrl ? "自定义" : "汽油价格网 · " + cfg.province + "页"));
    oilDebug("URL：" + url);

    let res = null;
    const tReq = Date.now();
    try {
        res = await oilFetch({ url: url, headers: { "User-Agent": OIL_UA, "Accept-Language": "zh-CN,zh;q=0.9" }, timeout: OIL_TIMEOUT });
        oilOK("HTTP " + res.status + "｜" + Math.round(String(res.body || "").length / 1024) + "KB｜" + oilElapsed(tReq));
    } catch (e) {
        oilWarn("请求失败：" + String(e && e.message ? e.message : e));
    }

    if (res && res.status === 200 && res.body) {
        const prices = oilParsePrices(res.body);
        const next = oilParseNext(res.body);
        const tip = oilParseTip(res.body);
        const count = Object.keys(prices).length;

        if (count >= 2) {
            oilOK("解析成功｜" + count + " 档价格｜下次调价 " + (next ? (next.m + "月" + next.d + "日" + next.hour + "时") : "未解析到"));
            if (tip) oilOK("页面预测：" + tip);
            oilDebug("档位：" + JSON.stringify(prices));
            const data = { prices: prices, next: next, tip: tip, source: "汽油价格网（" + cfg.province + "）", fetchedAt: Date.now(), slug: cfg.slug };
            oilSaveCache(cfg.slug, data);
            return data;
        }
        oilWarn("页面已返回但未解析到价格（结构可能变了）");
    } else {
        oilWarn("未拿到有效响应");
    }

    if (cache && cache.prices && Object.keys(cache.prices).length) {
        oilWarn("改用本地缓存（" + (cache.source || "上次成功数据") + "）");
        return { prices: cache.prices, next: cache.next || null, tip: cache.tip || "", source: "本地缓存", fetchedAt: cache.fetchedAt || 0, slug: cfg.slug };
    }

    const fb = OIL_FALLBACK[cfg.province];
    if (fb) {
        oilWarn("改用内置参考价（可能过期）");
        return { prices: fb.prices, next: fb.next, tip: fb.tip, source: "内置参考价", fetchedAt: 0, slug: cfg.slug };
    }
    oilWarn("该地区无内置参考价，价格显示为「暂无」");
    return { prices: {}, next: null, tip: "", source: "无可用数据", fetchedAt: 0, slug: cfg.slug };
}

/* ================= 组装 ================= */
function oilBuild(cfg, data) {
    const t = oilToday();
    const nd = oilNextDate(data.next);
    const lines = [];

    lines.push("地区：" + cfg.province + " · " + cfg.city);
    lines.push("日期：" + t.y + "年" + t.m + "月" + t.d + "日 " + oilWeek(t.w));
    lines.push("今日油价（元/升）：");
    ["92#", "95#", "98#"].forEach(k => lines.push("· " + k + " 汽油：" + (data.prices[k] !== undefined ? data.prices[k] : "暂无")));
    lines.push("· 0# 柴油：" + (data.prices["0#"] !== undefined ? data.prices["0#"] : "暂无"));

    if (nd) {
        lines.push("下次调价：" + nd.y + "年" + nd.m + "月" + nd.d + "日 " + nd.hour + ":00");
        if (nd.days > 0) lines.push("距离调价：还剩 " + nd.days + " 天");
        else if (nd.days === 0) lines.push("距离调价：今天 24:00 调价，明天看新价");
        else lines.push("距离调价：窗口已过 " + Math.abs(nd.days) + " 天，需更新数据源");
    } else {
        lines.push("下次调价：未获取到（10 个工作日一调）");
    }
    if (data.tip) lines.push("机构预测：" + data.tip);

    lines.push("");
    const admin = /^(北京|上海|天津|重庆)$/.test(cfg.province) ? "市" : "省";
    lines.push("口径：" + cfg.province + admin + "最高零售价（发改委指导价），加油站实际挂牌可能更低");
    let src = data.source || "未知";
    if (data.fetchedAt) {
        const d = new Date(data.fetchedAt);
        src += "（" + oilPad(d.getMonth() + 1) + "-" + oilPad(d.getDate()) + " " + oilPad(d.getHours()) + ":" + oilPad(d.getMinutes()) + " 抓取）";
    }
    lines.push("数据：" + src);
    lines.push("调价以国家发改委公告为准");

    return { title: t.y + "年" + t.m + "月" + t.d + "日 " + cfg.city + "油价", body: lines.join("\n") };
}

/* ================= 入口 ================= */
async function oilMain() {
    const t0 = Date.now();
    const cfg = oilReadCfg();
    OIL_LEVEL = cfg.level;

    if (cfg.unknownProvince) oilWarn("地区「" + cfg.provinceRaw + "」不在内置列表，回落到陕西；可在插件参数里改");
    oilBanner("今日油价 v" + OIL_VERSION);
    oilLine("  参数：地区=" + cfg.province + "｜城市=" + cfg.city + "｜日志=" + cfg.level);

    try {
        const data = await oilLoadData(cfg);

        oilSection("2/3 计算调价窗口");
        const nd = oilNextDate(data.next);
        const t = oilToday();
        oilKV("今日", t.y + "年" + t.m + "月" + t.d + "日 " + oilWeek(t.w));
        if (nd) {
            oilKV("下次调价", nd.y + "年" + nd.m + "月" + nd.d + "日 " + nd.hour + ":00");
            oilKV("距离调价", nd.days > 0 ? ("还剩 " + nd.days + " 天") : (nd.days === 0 ? "今天 24:00 调价" : "窗口已过 " + Math.abs(nd.days) + " 天"));
        } else oilWarn("未解析到下次调价日期");

        oilSection("3/3 组装与推送");
        oilKV("价格", "92# " + (data.prices["92#"] || "暂无") + "｜95# " + (data.prices["95#"] || "暂无") +
            "｜98# " + (data.prices["98#"] || "暂无") + "｜0# " + (data.prices["0#"] || "暂无"));
        oilKV("数据来源", data.source || "未知");
        oilDebug("调价原始字段：" + JSON.stringify(data.next));

        const msg = oilBuild(cfg, data);
        if (OIL_LEVEL === "standard" || OIL_LEVEL === "debug") oilOut("── 通知正文预览 ──");
        oilBlock(msg.body.split("\n"));
        oilNotify(msg.title, msg.body);
        oilBanner("完成｜总耗时 " + oilElapsed(t0));
    } catch (e) {
        oilErr("执行异常：" + String(e && e.message ? e.message : e));
        oilNotify(cfg.city + "油价获取失败", "油价获取失败：" + String(e && e.message ? e.message : e));
        oilBanner("异常结束｜耗时 " + oilElapsed(t0));
    }

    if (typeof $done === "function") $done();
}

oilMain().catch(e => {
    oilOut("异常：" + String(e));
    try { if (typeof $done === "function") $done(); } catch (x) {}
});
