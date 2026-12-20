/*
 * 易行蜀道 · 每日签到 —— Loon 版
 * 原作：Doraemon-6/Doraemon-ql yixingshudao.py
 * 原链接：https://github.com/Doraemon-6/Doraemon-ql/blob/main/yixingshudao.py
 * 适配：lyaxjt0420
 * 主页：https://github.com/lyaxjt0420/loon-scripts
 *
 * 接口（主机 sdjtsjf.shudaodsj.com，微信小程序，appid=wxae3aa873b2dfd3b9）：
 *   用户资料  GET  /api/app/appuser/info
 *   签到概览  GET  /api/benefit/check-in/user/overview
 *   提交签到  POST /api/benefit/check-in/user/submit   body={}
 *   当前积分  GET  /api/benefit/user-points/current
 *
 * 持久化键：SDJTSJF_TOKEN —— 由 yixingshudaoCK.js 自动抓取，多账号用 @ 分隔
 * 可选键：  SDJ_DELAY_MIN / SDJ_DELAY_MAX（账号间隔秒，默认 8~25）/ SDJ_TIMEOUT（毫秒，默认 20000）
 *
 * 注意：请求头字段必须是 ASCII 半角连字符（TENANT-ID / CLIENT-TOC / hwup-version），
 *       误写成排版用的软连字符 U+2011 会让请求发不出去，日志表现为 HTTP 0。
 */

const YX_NAME = "易行蜀道签到";
const YX_KEY = "SDJTSJF_TOKEN";
const YX_API = "https://sdjtsjf.shudaodsj.com/api";
const YX_APPID = "wxae3aa873b2dfd3b9";
const YX_HWUP = "2026-12-10";
const YX_TENANT = "1";

const YX_DELAY_MIN = parseFloat($persistentStore.read("SDJ_DELAY_MIN")) || 8;
const YX_DELAY_MAX = parseFloat($persistentStore.read("SDJ_DELAY_MAX")) || 25;
const YX_TIMEOUT = parseInt($persistentStore.read("SDJ_TIMEOUT")) || 20000;

const YX_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36 MicroMessenger/7.0.20.1781(0x6700143B) NetType/WIFI MiniProgramEnv/Windows WindowsWechat/WMPF WindowsWechat(0x63090a13) UnifiedPCWindowsWechat(0xf254210b) XWEB/26318";

const YX_T0 = Date.now();

function yxLog(s) {
  console.log("[" + YX_NAME + "] " + s);
}

// 解析 JWT payload（不验签，只取 openid / exp / sub）
function yxParseJwt(token) {
  try {
    const part = token.split(".")[1];
    const pad = "=".repeat((4 - part.length % 4) % 4);
    const b64 = (part + pad).replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(b64));
  } catch (e) {
    return {};
  }
}

function yxSleep(ms) {
  return new Promise(function (r) { setTimeout(r, ms); });
}

function yxRandomDelay(min, max) {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return (Math.random() * (hi - lo) + lo) * 1000;
}

function yxHeaders(token, openid) {
  const h = {
    "appid": YX_APPID,
    "Authorization": "Bearer " + token,
    "TENANT-ID": YX_TENANT,
    "CLIENT-TOC": "Y",
    "hwup-version": YX_HWUP,
    "xweb_xhr": "1",
    "Accept": "*/*",
    "Referer": "https://servicewechat.com/" + YX_APPID + "/57/page-frame.html",
    "User-Agent": YX_UA,
    "Accept-Language": "zh-CN,zh;q=0.9"
  };
  if (openid) h["openid"] = openid;
  return h;
}

// 统一请求封装：返回 {err, status, data}
function yxReq(method, url, headers, body) {
  return new Promise(function (resolve) {
    const opt = {
      url: url,
      headers: headers || {},
      timeout: YX_TIMEOUT,
      policy: "ignore"
    };
    if (body !== null && body !== undefined) {
      opt.body = typeof body === "string" ? body : JSON.stringify(body);
      opt.headers["Content-Type"] = "application/json";
    }
    yxLog("  → " + method + " " + url.replace(YX_API, ""));
    try {
      $httpClient[method.toLowerCase()](opt, function (err, resp, data) {
        if (err) {
          yxLog("  ✗ 请求错误：" + String(err));
          return resolve({ err: String(err), status: 0, data: "" });
        }
        const st = (resp && resp.status) || 0;
        yxLog("  ← HTTP " + st);
        resolve({ err: null, status: st, data: data || "" });
      });
    } catch (e) {
      yxLog("  ✗ 请求异常：" + String(e));
      resolve({ err: String(e), status: 0, data: "" });
    }
  });
}

function yxJson(d) {
  try { return JSON.parse(d); } catch (e) { return null; }
}

async function yxProfile(token, openid) {
  const r = await yxReq("GET", YX_API + "/app/appuser/info", yxHeaders(token, openid));
  if (r.status !== 200) return {};
  const j = yxJson(r.data);
  return (j && j.data && j.data.appUser) || {};
}

async function yxOverview(token, openid) {
  const r = await yxReq("GET", YX_API + "/benefit/check-in/user/overview", yxHeaders(token, openid));
  if (r.status !== 200) return {};
  const j = yxJson(r.data);
  return (j && j.data) || {};
}

async function yxPoints(token, openid) {
  const r = await yxReq("GET", YX_API + "/benefit/user-points/current", yxHeaders(token, openid));
  if (r.status !== 200) return null;
  const j = yxJson(r.data);
  return (j && j.data) || null;
}

// 单账号签到
async function yxSignOne(token, idx, total) {
  const res = {
    name: "账号" + idx,
    ok: false,
    msg: "",
    roundDay: null,
    continuousDays: null,
    addPoints: null,
    balance: null
  };

  const payload = yxParseJwt(token);
  const openid = payload.open_id || payload.openid || payload.sub || "";

  yxLog("▶ 账号 " + idx + "/" + total + "｜token " + token.slice(0, 12) + "…（" + token.length + " 位）");

  if (payload.exp && payload.exp * 1000 < Date.now()) {
    const t = new Date(payload.exp * 1000).toLocaleString();
    res.msg = "令牌已过期（" + t + "），重进小程序抓一次";
    yxLog("  ✗ " + res.msg);
    return res;
  }

  const profile = await yxProfile(token, openid);
  let nick = String(profile.nickname || "").trim();
  let phone = String(profile.phone || profile.username || "").trim();
  if (/^\d{7,}$/.test(phone)) phone = phone.slice(0, 3) + "****" + phone.slice(-4);
  if (nick && phone) res.name = nick + "·" + phone;
  else if (nick) res.name = nick;
  else if (phone) res.name = phone;
  else if (payload.sub) res.name = String(payload.sub);

  if (nick || phone) yxLog("  账号：" + res.name);

  // 先看今天签没签，避免无谓请求
  const ov = await yxOverview(token, openid);
  if (ov && ov.checkedIn === true) {
    res.ok = true;
    res.already = true;
    res.continuousDays = ov.continuousDays != null ? ov.continuousDays : null;
    res.roundDay = ov.roundDay != null ? ov.roundDay : null;
    res.msg = "今日已签到";
    const pt = await yxPoints(token, openid);
    res.balance = pt && pt.totalBalance != null ? pt.totalBalance : null;
    yxLog("  ✓ 今日已签到｜连续 " + res.continuousDays + " 天｜积分 " + res.balance);
    return res;
  }

  const sr = await yxReq("POST", YX_API + "/benefit/check-in/user/submit", yxHeaders(token, openid), {});

  if (sr.status === 0) {
    res.msg = "网络异常 HTTP 0" + (sr.err ? "（" + sr.err + "）" : "") + "，多为 MITM/代理或请求头非法字符";
    yxLog("  ✗ " + res.msg);
    return res;
  }
  if (sr.status === 401 || sr.status === 424 || sr.status === 403) {
    res.msg = "令牌失效 HTTP " + sr.status + "，重进小程序抓一次";
    yxLog("  ✗ " + res.msg);
    return res;
  }
  if (sr.status !== 200) {
    res.msg = "请求异常 HTTP " + sr.status + "｜" + String(sr.data).slice(0, 100);
    yxLog("  ✗ " + res.msg);
    return res;
  }

  const sj = yxJson(sr.data);
  if (!sj) {
    res.msg = "签到返回非 JSON｜" + String(sr.data).slice(0, 100);
    yxLog("  ✗ " + res.msg);
    return res;
  }

  if (sj.code !== 0 || !(sj.data && sj.data.success)) {
    res.msg = "签到未成功 code=" + sj.code + "｜" + (sj.msg || "");
    yxLog("  ✗ " + res.msg);
    return res;
  }

  res.ok = true;
  const rw = (sj.data && sj.data.reward) || {};
  res.roundDay = rw.roundDay != null ? rw.roundDay : null;
  res.addPoints = rw.pointsAmount != null ? rw.pointsAmount : null;

  await yxSleep(yxRandomDelay(1, 3));
  const ov2 = await yxOverview(token, openid);
  res.continuousDays = ov2 && ov2.continuousDays != null ? ov2.continuousDays : null;

  await yxSleep(yxRandomDelay(1, 2));
  const pt = await yxPoints(token, openid);
  res.balance = pt && pt.totalBalance != null ? pt.totalBalance : null;

  yxLog("  ✓ 签到成功｜第 " + res.roundDay + " 天｜连续 " + res.continuousDays + " 天｜+" + res.addPoints + "｜余额 " + res.balance);
  return res;
}

async function yxMain() {
  yxLog("━━━ 开始（" + new Date().toLocaleString() + "）━━━");

  const raw = $persistentStore.read(YX_KEY) || "";
  const list = raw.split(/[@\n]/).map(function (s) { return s.trim(); }).filter(function (s) { return !!s; });

  if (list.length === 0) {
    yxLog("✗ 未找到 " + YX_KEY);
    $notification.post(YX_NAME, "未获取到 Token", "打开「易行蜀道」小程序触发一次请求，抓 CK 脚本会自动保存");
    return $done();
  }

  yxLog("账号数：" + list.length);
  const results = [];

  for (let i = 0; i < list.length; i++) {
    if (i > 0) {
      const d = yxRandomDelay(YX_DELAY_MIN, YX_DELAY_MAX);
      yxLog("… 间隔 " + (d / 1000).toFixed(1) + " 秒");
      await yxSleep(d);
    } else {
      await yxSleep(yxRandomDelay(1, 3));
    }
    results.push(await yxSignOne(list[i], i + 1, list.length));
  }

  const okCnt = results.filter(function (r) { return r.ok; }).length;
  const failCnt = results.length - okCnt;

  const lines = ["成功 " + okCnt + " · 失败 " + failCnt];
  results.forEach(function (r) {
    if (r.ok && r.already) {
      lines.push("✓ " + r.name + "｜今日已签到｜连续" + r.continuousDays + "天｜余额" + r.balance);
    } else if (r.ok) {
      lines.push("✓ " + r.name + "｜第" + r.roundDay + "天｜连续" + r.continuousDays + "天｜+" + r.addPoints + "｜余额" + r.balance);
    } else {
      lines.push("✗ " + r.name + "｜" + r.msg);
    }
  });

  const body = lines.join("\n");
  yxLog("━━━ 结束：" + okCnt + "/" + results.length + " 成功（" + ((Date.now() - YX_T0) / 1000).toFixed(1) + " 秒）━━━");
  console.log(body);

  $notification.post(YX_NAME, failCnt === 0 ? "全部完成" : okCnt === 0 ? "全部失败" : "部分失败", body);
  $done();
}

yxMain().catch(function (e) {
  yxLog("✗ 脚本异常：" + String(e));
  $notification.post(YX_NAME, "脚本运行异常", String(e));
  $done();
});
