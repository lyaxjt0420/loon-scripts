// 2027-01-01 · Loon 版（对齐上游 MaYIHEI/paperclip app/amap/amap.js r4，活动换期更新）
/**
 * 高德地图 · 打车福利中心签到领里程 + 会员成长值签到
 *
 * 抓取①: 打开高德地图 App → 打车 → 进「福利中心」，抓 sessionid/uid/adiu 与里程余额
 * 抓取②: 打开高德地图 App →「我的」→ 点头像旁的会员等级小字，抓成长值签到
 * 签到: 定时打车每日签到、领成长值，通知带里程余额
 *
 * 2027-01-01 改动：
 *   · 活动换新期：【2026】福利中心签到活动 actID=5Xb6fVEpEXs / playID=5Xb6fVQMzVS
 *   · 签到接口 alice/activity/daily_sign/do_sign → car-place/activity/daily_sign/do_sign
 *   · 打车接口默认走 m5-zb.amap.com，失败自动回退 m5.amap.com
 *   · 换期/错活动时直接把接口返回的真实 actID/playID 打出来，便于下次更新
 *   · 新增日志档位（简洁/标准/详细/静默）与插件参数化
 *
 * @Author: MaYIHEI <https://github.com/MaYIHEI/paperclip>
 * @Updated: 2027-01-01（Loon 适配 lyaxjt0420）
 *
 * ============ Loon 配置（仅本地自测时临时粘贴，装了插件就删掉这段） ============
 * [Script]
 * http-response ^https://m5(-zb)?\.amap\.com/ws/yuece/openapi/activity/current/query requires-body=true script-path=<你的 amap.js 路径>, tag=高德Cookie响应, timeout=20
 * http-request ^https://m5(-zb)?\.amap\.com/ws/(vip/marketing-center/member-card|user/mileage/signin/calendar|member/growth-value/auto/receive) requires-body=true script-path=<你的 amap.js 路径>, tag=高德Cookie请求, timeout=20
 * cron "10 9 * * *" script-path=<你的 amap.js 路径>, timeout=90, tag=高德地图签到
 * [Mitm]
 * hostname = %APPEND% m5.amap.com, m5-zb.amap.com
 * ==========================================================================
 */
const $ = new Env("高德地图");

// 签到合集开启「统一通知」时不单独弹通知,结果由签到汇总统一发送
$.merge = typeof $argument === "string" ? /(^|&)merge=true(&|$)/.test($argument) : typeof $argument === "object" && !!$argument && $argument.merge === true; // Surge 传字符串,Loon 传对象
// 签到明细:签到时把要弹的通知原文存进 amap_detail(一次运行弹多条就拼在一起),签到战报点开时显示;抓 Cookie 时不存;再跑只得到「今日已签」时战报仍显示上次的明细
{
    const post = $.msg.bind($), sent = [], run = Date.now(), capture = typeof $request !== "undefined" && !/^http:\/\/1\.1\.1\.1\/checkin\//.test($request.url);
    $.msg = (t = "", s = "", b = "", ...o) => {
        if (!capture) {
            sent.push([s, b].filter(Boolean).join("\n"));
            const get = (k) => { try { return JSON.parse($.getdata(k) || "null"); } catch (e) { return null; } };
            const old = get("amap_detail"), st = get("amap_status");
            // 上一次运行的明细留作 prev:再跑一次只得到「今日已签」、状态保留了上次的奖励时,战报显示 prev
            const prev = old && old.r !== run ? (st && st.t >= (old.r || 0) ? { t: old.t, r: old.r, text: old.text } : old.prev) : old && old.prev;
            $.setdata(JSON.stringify({ t: Date.now(), r: run, text: sent.join("\n\n").slice(0, 4000), prev }), "amap_detail");
        }
        return $.merge ? console.log([t, s, b].filter((x) => typeof x === "string" && x).join("\n")) : post(t, s, b, ...o);
    };
}

// 补签入口:请求 http://1.1.1.1/checkin/amap 时现跑一次签到,跑完把本脚本的签到状态作为响应返回
const CHECKIN_RUN = typeof $request !== "undefined" && /^http:\/\/1\.1\.1\.1\/checkin\//.test($request.url);
if (CHECKIN_RUN) { const end = $.done.bind($); $.done = () => end({ response: { status: 200, headers: { "Content-Type": "application/json; charset=utf-8" }, body: $.getdata("amap_status") || "{}" } }); }

// ─── 参数与日志 ───────────────────────────────────────────────────────────────
function argOf(name) {
    try {
        const raw = typeof $argument !== "undefined" ? $argument : null;
        if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw[name];
        if (typeof raw === "string") {
            const m = raw.match(new RegExp("(?:^|[&{,])" + name + "=([^&,}]*)"));
            if (m) return decodeURIComponent(m[1]);
        }
    } catch (e) {}
    return undefined;
}
const LV = (function () {
    const v = String(argOf("level") || "标准");
    if (v.indexOf("简洁") === 0) return 1;
    if (v.indexOf("详细") === 0) return 3;
    if (v.indexOf("静默") === 0) return 0;
    return 2;
})();
function log(text) { if (LV >= 1) console.log("[高德地图] " + String(text === undefined || text === null ? "" : text)); }
function dbg(text) { if (LV >= 3) console.log("[高德地图]   · " + String(text)); }
function banner(text) { if (LV >= 1) console.log("[高德地图] ════════ " + text + " ════════"); }
function sec(text) { if (LV >= 2) console.log("[高德地图] ── " + text + " ──"); }
function ok(text) { if (LV >= 1) console.log("[高德地图]   ✓ " + text); }
function warn(text) { if (LV >= 1) console.log("[高德地图]   ! " + text); }
function fail(text) { if (LV >= 1) console.log("[高德地图]   ✗ " + text); }
function kv(k, v) { if (LV >= 2) console.log("[高德地图]   " + k + "：" + v); }
function stamp() {
    const d = new Date();
    const p = (n) => (n < 10 ? "0" + n : String(n));
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
}

const SCRIPT_VERSION = "2027-01-01.r5"; // 改一次 +1,确认拉到最新版
dbg(`脚本版本 ${SCRIPT_VERSION}`);

const KEY_COOKIE = "amap_cookie"; // JSON:{ sessionid, adiu, userId }
const KEY_REPLAY = "amap_replay"; // JSON:{ card, calendar, growth },每项是 App 发过的一条请求 { url, headers, body, t },签到时原样重发
const CLEAR_KEY = "amap_clear";
const DEBUG_KEY = "amap_debug";
const STATUS_KEY = "amap_status";
const API_HOSTS = ["https://m5-zb.amap.com/ws/", "https://m5.amap.com/ws/"]; // 打车接口优先 zb，失败回退
const API = API_HOSTS[0];
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 amap/17.06.0.1365 AliApp(amap/17.06.0.1365) NetType/WiFi";
// 打车福利中心「每日签到」活动;活动换期后 show 查不到,通知会提示
const ACT_ID = "5Xb6fVEpEXs"; // 【2026】福利中心签到活动
const PLAY_ID = "5Xb6fVQMzVS"; // 每日签到玩法
const SIGN_PATH = "car-place/activity/daily_sign/do_sign"; // 换期前是 alice/activity/daily_sign/do_sign
const CHANNEL = "amap";
const NODE = "Amap";
const SALT = "@oEEln6dQJK7lRfGxQjlyGthZ4loXcRHR";
const RSA_N = BigInt("0xbef300cfa40f68ae05c916b6595e36c44d5a5d688955dba02eab8ebe577a254a29b2401a537ca10a2942dc680f9c679a1750167ba35683563ec811a74128e1f67820d4c9d7c9f4f00180b76e5baebcb3c8eb6ea415336bf330ee85dac5bfdb759ce2f6acd117b3f7d3825a0aa712722f9b142e33896b28ed3072f5f4dba89cd9");
const RSA_E = 65537n;

// ─── 抓 Cookie ───────────────────────────────────────────────────────────────
// 福利中心页面加载时的活动查询:请求头带 sessionid,响应里有 uid 和 adiu
function getCookie() {
    log(`[INFO] 抓取钩子触发 ${$request.url}`);
    const h = $request.headers || {};
    const header = (name) => Object.keys(h).filter((k) => k.toLowerCase() === name).map((k) => h[k]).join("; ");
    let sessionid = header("sessionid");
    if (!sessionid) {
        // Loon 走 HTTP/2 时 Cookie 会拆成多个头,全部拼起来再找
        const m = header("cookie").match(/(?:^|[;,\s])sessionid=([^;,\s]+)/);
        sessionid = m ? m[1] : "";
    }
    const body = parseJSON($response.body);
    const c = (body && body.content) || {};
    if (!sessionid || !c.uid || !c.adiu) {
        log(`[WARN] 没拿全 sessionid/uid/adiu,跳过: sessionid=${!!sessionid} 响应=${String($response.body).slice(0, 200)}`);
        return;
    }
    const ck = { sessionid, adiu: String(c.adiu), userId: String(c.uid) };
    const old = parseJSON($.getdata(KEY_COOKIE));
    // 页面会连发几次同一请求,凭据没变就不重复通知
    if (old && old.sessionid === ck.sessionid && old.userId === ck.userId) {
        log("[INFO] Cookie 未变化");
        return;
    }
    $.setdata(JSON.stringify(ck), KEY_COOKIE);
    $.setdata("", STATUS_KEY); // 新 Cookie 待签到验证,先撤掉旧的结果
    $.msg($.name, "✅ 高德地图 Cookie 获取成功", `sessionid: ${mask(sessionid)}`);
    $.setdata(String(Date.now()), "amap_ck"); // Cookie 抓取时间(变了才记),签到战报显示 Cookie 已用几天
}

// 里程余额、成长值这几个接口的请求自己构造不出来,存下 App 发过的那条,签到时原样重发;每次进页面都会刷新
const REPLAYS = { card: /\/vip\/marketing-center\/member-card/, calendar: /\/user\/mileage\/signin\/calendar/, growth: /\/member\/growth-value\/auto\/receive/ };
const REPLAY_NAME = { card: "里程余额", calendar: "成长值签到", growth: "成长值签到" };
function saveReplay() {
    const name = Object.keys(REPLAYS).find((k) => REPLAYS[k].test($request.url));
    log(`[INFO] 抓取钩子触发 ${name} ${$request.url.split("?")[0]}`);
    if (!name) return;
    const headers = {};
    for (const k in $request.headers || {}) if (!/^(content-length|host|connection|accept-encoding)$/i.test(k)) headers[k] = $request.headers[k];
    const all = parseJSON($.getdata(KEY_REPLAY)) || {};
    const first = !Object.keys(all).some((k) => REPLAY_NAME[k] === REPLAY_NAME[name]);
    all[name] = { url: $request.url, method: $request.method || "POST", headers, body: $request.body || "", t: Date.now() };
    $.setdata(JSON.stringify(all), KEY_REPLAY);
    if (first) $.msg($.name, `✅ 高德地图 Cookie 获取成功`, `ℹ️ 已抓到${REPLAY_NAME[name]}`);
}

// ─── 签到 ────────────────────────────────────────────────────────────────────
async function main() {
    banner("高德地图签到 v" + SCRIPT_VERSION);
    log("▶ 触发：定时任务（CRON）｜" + stamp());
    const ck = parseJSON($.getdata(KEY_COOKIE));
    if (!ck || !ck.sessionid) {
        warn("还没抓到 Cookie：开启重写后进一次 App 打车「福利中心」");
        saveStatus("none", "未抓取 Cookie");
        $.msg($.name, "🚫 缺少 Cookie", "ℹ️ 抓取:开启重写规则,打开高德地图 App → 打车 → 进「福利中心」");
        return;
    }

    sec("1/4 查询签到活动");
    kv("活动", ACT_ID + " / " + PLAY_ID);
    kv("账号", "adiu " + String(ck.adiu).slice(0, 6) + "…｜uid " + ck.userId);
    const show = await apiAny(ck, "car-place/show", { playTypes: "dailySign", playIDs: PLAY_ID });
    if (!show) {
        fail("签到查询无响应（两条线路都没回）");
        saveStatus("fail", "签到查询无响应");
        $.msg($.name, "❌ 网络无响应", "❌ 签到查询:无响应,稍后手动运行一次");
        return;
    }
    if (String(show.code) !== "1") {
        if (isAuthFail(show)) {
            saveStatus("cookie", "登录已失效");
            $.msg($.name, "🚫 Cookie 已失效", `❌ 登录:${show.message || "已失效"}\nℹ️ 重新抓取:打开高德地图 App → 打车 → 进「福利中心」`);
        } else {
            saveStatus("fail", `签到查询失败:${show.message || show.code}`);
            $.msg($.name, "❌ 签到查询失败", `❌ 签到查询:${show.message || `code=${show.code}`}`);
        }
        return;
    }
    const data = show.data || {};
    const ds = data.playMap && data.playMap.dailySign;
    const actGot = String(data.actID || "");
    const playGot = String((ds && ds.playID) || "");
    if (!ds || (actGot && actGot !== ACT_ID) || (playGot && playGot !== PLAY_ID)) {
        log(`[ERROR] 活动数据: ${JSON.stringify(data).slice(0, 500)}`);
        fail(`活动已不是 ${ACT_ID}/${PLAY_ID}，接口返回 actID=${actGot || "(空)"} playID=${playGot || "(空)"}`);
        saveStatus("fail", "签到活动已换期,等脚本更新");
        $.msg($.name, "❌ 签到活动已换期",
            `❌ 每日签到:接口返回的活动已换期\nℹ️ 当前活动:actID=${actGot || "(空)"} playID=${playGot || "(空)"}\nℹ️ 把这两个值交给作者，改一行常量即可更新`);
        return;
    }
    ok(`活动在期：${data.actName || "每日签到"}｜连签 ${ds.continuousDays || 0} 天 · 第 ${ds.signTerm || 1} 期`);
    const today = ds && (ds.signList || []).find((x) => sameDay(x.date, todayCN()));
    if (!today) {
        fail("活动在期但签到列表里没有今天，可能跨期，稍后重试");
        saveStatus("fail", "签到列表没有今天");
        $.msg($.name, "❌ 签到列表异常", "❌ 每日签到:活动在期但列表里没有今天，可能刚跨期，稍后重跑一次");
        return;
    }

    const lines = [];
    let gain = 0, days = ds.continuousDays;
    sec("2/4 每日签到");
    kv("今日", today.date + "｜第 " + today.day + " 天｜奖励 " + ((today.award && today.award.amount) || 0) + " 里程");
    if (today.isSign === 1) {
        ok("今日已签到");
        lines.push("✅ 每日签到:今日已签");
    } else {
        log("  · 今日未签，提交签到");
        const r = await apiAny(ck, SIGN_PATH, { playID: PLAY_ID, signTerm: ds.signTerm, signType: "1", signDay: today.day, div: "" });
        if (r && String(r.code) === "1" && r.data && r.data.signResult === 1) {
            gain = (r.data.award && r.data.award.amount) || 0;
            days = r.data.continuousDays || days;
            ok(`签到成功 +${gain} 里程｜连续 ${days} 天`);
            lines.push(`✅ 每日签到:+${gain} 里程`);
        } else {
            log(`[ERROR] 签到: ${JSON.stringify(r).slice(0, 300)}`);
            const why = !r ? "无响应" : r.message || `code=${r.code}`;
            fail("签到失败：" + why);
            saveStatus(r && isAuthFail(r) ? "cookie" : "fail", `签到失败:${why}`);
            $.msg($.name, "❌ 签到失败", `❌ 每日签到:${why}`);
            return;
        }
    }
    if (days) lines.push(`ℹ️ 连续签到:${days} 天`);

    const parts = [gain ? `+${gain} 里程` : "今日已签"];
    if (days) parts.push(`连签 ${days} 天`);
    const undone = [];
    const rp = parseJSON($.getdata(KEY_REPLAY)) || {};

    sec("3/4 成长值签到");
    // 成长值:先查签到日历(连签天数),再领取成长值
    if (rp.calendar || rp.growth) {
        const cal = rp.calendar && (await replay("calendar", rp.calendar));
        const got = rp.growth && (await replay("growth", rp.growth));
        const cd = cal && String(cal.code) === "1" && cal.data;
        const gv = got && String(got.code) === "1" && got.data ? got.data.growth_value || 0 : null;
        // 是否签上只看签到日历:领取接口没签到也会返回成功、领到 0
        if (cd && cd.today_signed && gv !== null) {
            ok(`成长值签到：连签 ${cd.continuity_days} 天 · ${gv ? "领取 +" + gv : "没有可领的"}`);
            lines.push(`✅ 成长值签到:已签 连签 ${cd.continuity_days} 天 · ${gv ? `领取 +${gv}` : "没有可领的"}`);
        } else {
            const why = cd ? (cd.today_signed ? "已签,成长值没领到" : "今天没签上") : !rp.calendar ? "没抓到签到日历" : cal ? `请求已过期 code=${cal.code}` : "无响应";
            warn("成长值签到未完成：" + why);
            lines.push(`❌ 成长值签到:${why},打开一次 App 点「我的」头像旁的会员等级`);
            undone.push(`成长值签到(${why})`);
        }
        if (gv) parts.push(`成长值 +${gv}`);
    } else {
        lines.push("ℹ️ 成长值签到:未抓取,打开 App 点「我的」头像旁的会员等级即可");
    }

    sec("4/4 里程余额");
    let mileage;
    if (rp.card) {
        const card = await replay("card", rp.card);
        const d = card && String(card.code) === "1" && card.data;
        if (d) {
            mileage = d.mileage;
            ok(`余额 ${d.memberTitle || "会员"} · 里程 ${d.mileage}`);
            lines.push(`${d.memberTitle || "会员"} · 里程 ${d.mileage}`);
        } else {
            lines.push("⚠️ 里程余额:请求已过期,进一次打车「福利中心」重新抓取");
        }
    }

    if (undone.length) parts.push(`没完成:${undone.join("、")}`);
    banner("结束｜" + parts.join(" · "));
    saveStatus(undone.length ? "fail" : "ok", parts.join(" · "), mileage); // 有一项没签上就算失败,签到战报才会提醒
    $.msg($.name, undone.length ? "⚠️ 部分没完成" : gain ? "✅ 签到成功" : "✨ 今日已签到", lines.join("\n"));
}

// m5-zb 与 m5 互为备份：存下的请求换线路再试一次
function altHost(url) {
    const u = String(url || "");
    if (u.indexOf("//m5-zb.amap.com/") >= 0) return u.replace("//m5-zb.amap.com/", "//m5.amap.com/");
    if (u.indexOf("//m5.amap.com/") >= 0) return u.replace("//m5.amap.com/", "//m5-zb.amap.com/");
    return "";
}

// 原样重发存下的 App 请求
function replay(name, r) {
    return new Promise((resolve) => {
        const once = (url, done) => $[r.method === "GET" ? "get" : "post"]({ url: url, headers: r.headers, body: r.body }, (err, resp, res) => {
            if (err) {
                log(`[ERROR] 重放 ${name} ${err}`);
                return done(null);
            }
            debug(`重放 ${name} → ${String(res).slice(0, 500)}`);
            const j = parseJSON(res);
            if (!j || String(j.code) !== "1") log(`[ERROR] 重放 ${name}: ${String(res).slice(0, 300)}`);
            done(j);
        });
        once(r.url, (j) => {
            if (j) return resolve(j);
            const alt = altHost(r.url);
            if (!alt) return resolve(null);
            warn(`重放 ${name} 原线路失败，换线路再试一次`);
            once(alt, resolve);
        });
    });
}

// 登录失效时返回 code 14「Not login.」
function isAuthFail(r) {
    return String(r.code) === "14";
}

// ─── 工具函数 ─────────────────────────────────────────────────────────────────
// 调打车页 H5 接口:每次随机一个 16 位 key,RSA 加密后放 xck,参数和请求体用它 XXTEA 加密
function api(ck, path, extra, hostIdx) {
    const key = Array.from({ length: 16 }, () => KEY_CHARS[Math.floor(Math.random() * KEY_CHARS.length)]).join("");
    const sign = md5Hex(CHANNEL + SALT).toUpperCase();
    const query = form({ adiu: ck.adiu, node: NODE, env: "prod", xck_channel: "default", xck: encodeURIComponent(rsaEncrypt(key)), in: encodeURIComponent(xxtea(form({ channel: CHANNEL, sign }), key)) });
    const data = Object.assign({}, extra, {
        bizVersion: "080700", h5version: "8.87.10", platform: "ios", tid: ck.adiu, eId: "", adiu: ck.adiu, diu: ck.adiu, imei: ck.adiu, idfa: ck.adiu,
        enterprise: "0", ts: Date.now(), uid: ck.userId, userId: ck.userId, channel: CHANNEL, dip: "20020", adCode: "", actID: ACT_ID, node: NODE, sign,
    });
    const base = API_HOSTS[hostIdx || 0] || API;
    const req = {
        url: `${base}${path}?${query}`,
        headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": UA, "sessionid": ck.sessionid, "cookie": `sessionid=${ck.sessionid}`, "origin": "https://dache.amap.com", "referer": "https://dache.amap.com/" },
        body: `in=${encodeURIComponent(xxtea(form(data), key))}`,
    };
    return new Promise((resolve) => {
        $.post(req, (err, resp, res) => {
            if (err) {
                log(`[ERROR] ${path} ${err}`);
                return resolve(null);
            }
            debug(`${path} → ${String(res).slice(0, 500)}`);
            const j = parseJSON(res);
            if (!j) log(`[ERROR] ${path} 响应不是 JSON: ${String(res).slice(0, 300)}`);
            resolve(j || null);
        });
    });
}
// 先走 m5-zb，不通再回退 m5（新版 App 打车接口在 zb）
async function apiAny(ck, path, extra) {
    for (let i = 0; i < API_HOSTS.length; i++) {
        const j = await api(ck, path, extra, i);
        if (j) return j;
        if (i + 1 < API_HOSTS.length) warn(API_HOSTS[i].replace("https://", "").replace("/ws/", "") + " 无响应，换线路重试");
    }
    return null;
}
// 键按字母排序拼成 a=b&c=d
function form(o) {
    return Object.keys(o).sort().map((k) => `${k}=${o[k]}`).join("&");
}
// 今天的北京日期,格式和签到列表一致:12月09日
function todayCN() {
    const d = day(Date.now());
    return `${d.slice(5, 7)}月${d.slice(8, 10)}日`;
}
// 服务端日期偶有 "1月1日"/"01月01日" 两种写法,归一后比较
function sameDay(a, b) {
    const n = (v) => String(v || "").replace(/^(\d{1,2})月(\d{1,2})日$/, (m, x, y) => `${Number(x)}月${Number(y)}日`);
    return !!a && n(a) === n(b);
}
// 记录本次结果,供「签到汇总」:ok 正常 / cookie 需重新抓取 / fail 其他失败 / none 未使用
function saveStatus(s, msg, mileage) {
    msg = String(msg).slice(0, 100);
    const rec = { s, msg };
    if (mileage !== undefined && mileage !== null) rec.asset = `里程 ${mileage}`;
    // 同一天已有带奖励的成功记录时,再次运行得到的「今日已签」不覆盖它的奖励文字,只合并本次的资产等信息
    let keep = null;
    if (s === "ok" && /^今日已/.test(msg)) {
        const old = parseJSON($.getdata(STATUS_KEY));
        if (old && old.s === "ok" && !/^今日已/.test(old.msg) && day(old.t) === day(Date.now())) keep = old;
    }
    checkinReport(STATUS_KEY, keep ? keepReward(keep, rec) : rec, { name: "高德地图", author: "MaYIHEI", run: "http://1.1.1.1/checkin/amap", open: "https://apps.apple.com/app/id461703208" });
}
// 保留当天带奖励的旧记录(状态、奖励文字、时间),合并本次的其他字段;本次没有的沿用旧值
function keepReward(old, rec) {
    const out = { s: old.s, msg: old.msg, t: old.t, asset: old.asset, exp: old.exp };
    for (const k in rec) if (rec[k] !== undefined && k !== "s" && k !== "msg") out[k] = rec[k];
    return out;
}
// 北京时间 YYYY-MM-DD
function day(t) {
    return new Date(t + 8 * 3600 * 1000).toISOString().slice(0, 10);
}
function parseJSON(s) {
    try { return JSON.parse(s); } catch (e) { return null; }
}
function mask(s) {
    if (!s || s.length < 12) return "***";
    return s.slice(0, 6) + "..." + s.slice(-4);
}
// 调试日志:BoxJS 设 amap_debug=true 才打印接口原始响应
function debug(content) {
    if (LV < 3 && ($.getdata(DEBUG_KEY) || "false") !== "true") return;
    log(`[DEBUG] ${content}`);
}
// 签到状态协议 v1:写本次结果,并把自己登记进公共索引 checkin_registry(Loon/Surge/QX/Stash 通用,不依赖 Env)
function checkinReport(key, rec, info) {
    const read = (k) => (typeof $prefs !== "undefined" ? $prefs.valueForKey(k) : $persistentStore.read(k));
    const write = (v, k) => (typeof $prefs !== "undefined" ? $prefs.setValueForKey(v, k) : $persistentStore.write(v, k));
    const registry = () => { try { return JSON.parse(read("checkin_registry") || "{}") || {}; } catch (e) { return {}; } };
    write(JSON.stringify(Object.assign({ v: 1, t: Date.now(), name: info.name, author: info.author }, rec)), key);
    const reg = registry();
    if (JSON.stringify(reg[key]) === JSON.stringify(info)) return;
    reg[key] = info;
    write(JSON.stringify(reg), "checkin_registry");
    if (!registry()[key]) console.log(`[checkin] ${key} 登记没写上,下次运行再补`);
}

// ============ 纯 JS 加密(XXTEA + RSA PKCS#1 v1.5 + MD5 + base64;Loon 等环境没有 crypto)============
const KEY_CHARS = "ABCDEFGHJKMNPQRSTWXYZabcdefhijkmnprstwxyz2345678";
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function utf8Bytes(s) {
    const out = [];
    for (const ch of unescape(encodeURIComponent(s))) out.push(ch.charCodeAt(0));
    return out;
}
function b64enc(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 3) {
        const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
        s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : "=") + (i + 2 < bytes.length ? B64[n & 63] : "=");
    }
    return s;
}
// 字节 → 32 位小端字数组;末尾按 4 字节补齐,补的字节值 = 补了几个
function toWords(bytes) {
    const pad = 4 - (bytes.length % 4);
    const v = [];
    for (let i = 0; i < Math.floor(bytes.length / 4) + 1; i++) v[i] = ((pad << 24) | (pad << 16) | (pad << 8) | pad) >>> 0;
    for (let i = 0; i < bytes.length; i++) {
        v[i >> 2] = (v[i >> 2] & ~(255 << ((i & 3) << 3))) >>> 0;
        v[i >> 2] = (v[i >> 2] | (bytes[i] << ((i & 3) << 3))) >>> 0;
    }
    return v;
}
// XXTEA 加密后 base64;明文和密钥都在 UTF-8 末尾多带一个 0 字节(和页面里的实现一致)
function xxtea(text, key) {
    const v = toWords(utf8Bytes(text).concat(0));
    const kb = utf8Bytes(key).concat(0);
    while (kb.length < 16) kb.push(0);
    const k = toWords(kb);
    const n = v.length, D = 0x9e3779b9;
    let z = v[n - 1], y, sum = 0;
    for (let q = Math.floor(6 + 52 / n); q > 0; q--) {
        sum = (sum + D) >>> 0;
        const e = (sum >>> 2) & 3;
        for (let p = 0; p < n; p++) {
            y = v[(p + 1) % n];
            const mx = ((((z >>> 5) ^ (y << 2)) + ((y >>> 3) ^ (z << 4))) ^ ((sum ^ y) + (k[(p & 3) ^ e] ^ z))) >>> 0;
            z = v[p] = (v[p] + mx) >>> 0;
        }
    }
    const out = [];
    for (let i = 0; i < n * 4; i++) out.push((v[i >> 2] >>> ((i & 3) << 3)) & 255);
    return b64enc(out);
}
// RSA-1024 公钥加密(PKCS#1 v1.5 随机填充)→ base64
function rsaEncrypt(msg) {
    const k = 128, m = utf8Bytes(msg);
    const block = [0x00, 0x02];
    for (let i = 0; i < k - 3 - m.length; i++) block.push(1 + Math.floor(Math.random() * 255));
    block.push(0x00, ...m);
    let x = 0n;
    for (const b of block) x = (x << 8n) | BigInt(b);
    let r = 1n, base = x % RSA_N, e = RSA_E;
    while (e > 0n) {
        if (e & 1n) r = (r * base) % RSA_N;
        e >>= 1n;
        base = (base * base) % RSA_N;
    }
    let hex = r.toString(16).padStart(k * 2, "0");
    const out = [];
    for (let i = 0; i < hex.length; i += 2) out.push(parseInt(hex.substr(i, 2), 16));
    return b64enc(out);
}
function md5Hex(str) {
    const rol = (n, c) => (n << c) | (n >>> (32 - c));
    const s = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
        5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
        4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
        6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
    const K = [];
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    const m = utf8Bytes(str);
    const origLen = m.length;
    m.push(0x80);
    while (m.length % 64 !== 56) m.push(0);
    const bitLen = origLen * 8;
    for (let i = 0; i < 8; i++) m.push(Math.floor(bitLen / Math.pow(2, 8 * i)) & 0xff);
    for (let off = 0; off < m.length; off += 64) {
        const M = [];
        for (let i = 0; i < 16; i++)
            M[i] = (m[off + i * 4]) | (m[off + i * 4 + 1] << 8) | (m[off + i * 4 + 2] << 16) | (m[off + i * 4 + 3] << 24);
        let A = a0, B = b0, C = c0, D = d0;
        for (let i = 0; i < 64; i++) {
            let F, g;
            if (i < 16) { F = (B & C) | (~B & D); g = i; }
            else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
            else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
            else { F = C ^ (B | ~D); g = (7 * i) % 16; }
            F = (F + A + K[i] + M[g]) >>> 0;
            A = D; D = C; C = B;
            B = (B + rol(F, s[i])) >>> 0;
        }
        a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    const hexLE = (n) => { let h = ""; for (let i = 0; i < 4; i++) h += ((n >>> (i * 8)) & 0xff).toString(16).padStart(2, "0"); return h; };
    return hexLE(a0) + hexLE(b0) + hexLE(c0) + hexLE(d0);
}

// ─── 入口(放在最后:加密常量要先初始化)──────────────────────────────────────
if (typeof $response !== "undefined") {
    getCookie();
    $.done({});
} else if (typeof $request !== "undefined" && !CHECKIN_RUN) {
    saveReplay();
    $.done({});
} else {
    (async () => {
        if (JSON.parse($.getdata(CLEAR_KEY) || "false")) {
            $.setdata("", KEY_COOKIE);
            $.setdata("", KEY_REPLAY);
            $.setdata("false", CLEAR_KEY);
            $.msg($.name, "", "✅ Cookie 已清除,请重新抓取");
            return;
        }
        try {
            await main();
        } catch (e) {
            saveStatus("fail", String(e).slice(0, 40));
            $.msg($.name, "❌ 运行异常", `❌ ${String(e).slice(0, 200)}`);
        }
    })().finally(() => $.done());
}

// ─── Env（轻量版，兼容 Loon / Surge / QX / Stash）────────────────────────────
function Env(s) {
    this.name = s;
    this.isSurge = () => typeof $httpClient !== 'undefined';
    this.isQuanX = () => typeof $task !== 'undefined';
    this.isLoon  = () => typeof $loon !== 'undefined';
    this.log = (...a) => console.log(a.join('\n'));
    this.msg = (t = this.name, s = '', b = '') => {
        if (this.isSurge() || this.isLoon()) $notification.post(t, s, b);
        else if (this.isQuanX()) $notify(t, s, b);
        console.log(['', '====📣' + t + '====', s, b].filter(Boolean).join('\n'));
    };
    this.getdata = (k) => {
        if (this.isSurge() || this.isLoon()) return $persistentStore.read(k);
        if (this.isQuanX()) return $prefs.valueForKey(k);
        return null;
    };
    this.setdata = (v, k) => {
        if (this.isSurge() || this.isLoon()) return $persistentStore.write(v, k);
        if (this.isQuanX()) return $prefs.setValueForKey(v, k);
        return false;
    };
    this.get  = (req, cb) => this.send(req, 'GET',  cb);
    this.post = (req, cb) => this.send(req, 'POST', cb);
    this.send = (req, method, cb) => {
        if (this.isSurge() || this.isLoon()) {
            const fn = method === 'POST' ? $httpClient.post : $httpClient.get;
            fn(req, (err, resp, data) => {
                if (resp) { resp.body = data; resp.statusCode = resp.status || resp.statusCode; }
                cb(err, resp, data);
            });
        } else if (this.isQuanX()) {
            req.method = method;
            $task.fetch(req).then(
                (r) => { r.status = r.statusCode; cb(null, r, r.body); },
                (e) => cb(e.error || e, null, null)
            );
        }
    };
    this.done = (v = {}) => { if (typeof $done !== 'undefined') $done(v); };
}
