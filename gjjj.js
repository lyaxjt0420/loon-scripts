/*
@name 顾家家居
@type cron
@cron 10 7,17 * * *
@description Loon 版顾家家居：免登录（直接用 token+memberId）+ 每日签到 + 点赞/收藏/转发任务 + 积分查询
@usage 持久存储 key: gjjj_ck
       格式：memberId&token（由抓取脚本 gjjjck 自动写入）
       多账号用换行分隔（也兼容 # 分隔）
       说明：顾家小程序 openid/unionid 由服务端解密，前端不下发，故只抓 token+memberId。

       Loon 配置写法（3.5.1 Build 983+ 新语法）：
       [Script]
       cron "10 7,17 * * *" then script("https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/gjjj.js") with timeout=180, tag="顾家家居", enable=true

       Loon 旧语法（3.5.1 Build 982 及更早）：
       [Script]
       cron "10 7,17 * * *" script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/gjjj.js,tag=顾家家居,timeout=180,enable=true

       注：Loon 不支持 type=xxx / pattern=xxx 这种 Surge 写法。
*/
"use strict";

/* ==================== 常量 ==================== */
const VERSION = "v1.0-loon";
const HOST = "mc.kukahome.com";
const APPID = "667516";
const SECRET = "FH3yRrHG2RfexND8";
const BRAND = "K001";
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/107.0.0.0 Safari/537.36 MicroMessenger/6.8.0(0x16080000) NetType/WIFI MiniProgramEnv/Mac MacWechat/WMPF MacWechat/3.8.7(0x13080712) XWEB/1191";
const REFERER = "https://servicewechat.com/wx0770280d160f09fe/196/page-frame.html";

const K_CK = "gjjj_ck";
const K_CK_OLD = "gjjj";
const PACE = { between: [1200, 2600], account: 8 };

/* ==================== 纯 JS MD5（Loon 无 crypto） ==================== */
const md5 = (function () {
  const hex = "0123456789abcdef".split("");
  function cycle(x, k) {
    let a = x[0], b = x[1], c = x[2], d = x[3];
    a = ff(a, b, c, d, k[0], 7, -680876936); d = ff(d, a, b, c, k[1], 12, -389564586);
    c = ff(c, d, a, b, k[2], 17, 606105819); b = ff(b, c, d, a, k[3], 22, -1044525330);
    a = ff(a, b, c, d, k[4], 7, -176418897); d = ff(d, a, b, c, k[5], 12, 1200080426);
    c = ff(c, d, a, b, k[6], 17, -1473231341); b = ff(b, c, d, a, k[7], 22, -45705983);
    a = ff(a, b, c, d, k[8], 7, 1770035416); d = ff(d, a, b, c, k[9], 12, -1958414417);
    c = ff(c, d, a, b, k[10], 17, -42063); b = ff(b, c, d, a, k[11], 22, -1990404162);
    a = ff(a, b, c, d, k[12], 7, 1804603682); d = ff(d, a, b, c, k[13], 12, -40341101);
    c = ff(c, d, a, b, k[14], 17, -1502002290); b = ff(b, c, d, a, k[15], 22, 1236535329);
    a = gg(a, b, c, d, k[1], 5, -165796510); d = gg(d, a, b, c, k[6], 9, -1069501632);
    c = gg(c, d, a, b, k[11], 14, 643717713); b = gg(b, c, d, a, k[0], 20, -373897302);
    a = gg(a, b, c, d, k[5], 5, -701558691); d = gg(d, a, b, c, k[10], 9, 38016083);
    c = gg(c, d, a, b, k[15], 14, -660478335); b = gg(b, c, d, a, k[4], 20, -405537848);
    a = gg(a, b, c, d, k[9], 5, 568446438); d = gg(d, a, b, c, k[14], 9, -1019803690);
    c = gg(c, d, a, b, k[3], 14, -187363961); b = gg(b, c, d, a, k[8], 20, 1163531501);
    a = gg(a, b, c, d, k[13], 5, -1444681467); d = gg(d, a, b, c, k[2], 9, -51403784);
    c = gg(c, d, a, b, k[7], 14, 1735328473); b = gg(b, c, d, a, k[12], 20, -1926607734);
    a = hh(a, b, c, d, k[5], 4, -378558); d = hh(d, a, b, c, k[8], 11, -2022574463);
    c = hh(c, d, a, b, k[11], 16, 1839030562); b = hh(b, c, d, a, k[14], 23, -35309556);
    a = hh(a, b, c, d, k[1], 4, -1530992060); d = hh(d, a, b, c, k[4], 11, 1272893353);
    c = hh(c, d, a, b, k[7], 16, -155497632); b = hh(b, c, d, a, k[10], 23, -1094730640);
    a = hh(a, b, c, d, k[13], 4, 681279174); d = hh(d, a, b, c, k[0], 11, -358537222);
    c = hh(c, d, a, b, k[3], 16, -722521979); b = hh(b, c, d, a, k[6], 23, 76029189);
    a = hh(a, b, c, d, k[9], 4, -640364487); d = hh(d, a, b, c, k[12], 11, -421815835);
    c = hh(c, d, a, b, k[15], 16, 530742520); b = hh(b, c, d, a, k[2], 23, -995338651);
    a = ii(a, b, c, d, k[0], 6, -198630844); d = ii(d, a, b, c, k[7], 10, 1126891415);
    c = ii(c, d, a, b, k[14], 15, -1416354905); b = ii(b, c, d, a, k[5], 21, -57434055);
    a = ii(a, b, c, d, k[12], 6, 1700485571); d = ii(d, a, b, c, k[3], 10, -1894986606);
    c = ii(c, d, a, b, k[10], 15, -1051523); b = ii(b, c, d, a, k[1], 21, -2054922799);
    a = ii(a, b, c, d, k[8], 6, 1873313359); d = ii(d, a, b, c, k[15], 10, -30611744);
    c = ii(c, d, a, b, k[6], 15, -1560198380); b = ii(b, c, d, a, k[13], 21, 1309151649);
    a = ii(a, b, c, d, k[4], 6, -145523070); d = ii(d, a, b, c, k[11], 10, -1120210379);
    c = ii(c, d, a, b, k[2], 15, 718787259); b = ii(b, c, d, a, k[9], 21, -343485551);
    x[0] = (a + x[0]) & 0xFFFFFFFF; x[1] = (b + x[1]) & 0xFFFFFFFF;
    x[2] = (c + x[2]) & 0xFFFFFFFF; x[3] = (d + x[3]) & 0xFFFFFFFF;
  }
  function cmn(q, a, b, x, s, t) {
    a = ((a + q) & 0xFFFFFFFF) + ((x + t) & 0xFFFFFFFF) & 0xFFFFFFFF;
    return (((a << s) | (a >>> (32 - s))) + b) & 0xFFFFFFFF;
  }
  const ff = (a, b, c, d, x, s, t) => cmn((b & c) | (~b & d), a, b, x, s, t);
  const gg = (a, b, c, d, x, s, t) => cmn((b & d) | (c & ~d), a, b, x, s, t);
  const hh = (a, b, c, d, x, s, t) => cmn(b ^ c ^ d, a, b, x, s, t);
  const ii = (a, b, c, d, x, s, t) => cmn(c ^ (b | ~d), a, b, x, s, t);
  function blk(s) {
    const out = [];
    for (let i = 0; i < 64; i += 4) {
      out[i >> 2] = s.charCodeAt(i) + (s.charCodeAt(i + 1) << 8) + (s.charCodeAt(i + 2) << 16) + (s.charCodeAt(i + 3) << 24);
    }
    return out;
  }
  function core(s) {
    const n = s.length;
    const state = [1732584193, -271733879, -1732584194, 271733878];
    const tail = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    let i = 64;
    for (; i <= n; i += 64) cycle(state, blk(s.substring(i - 64, i)));
    s = s.substring(i - 64);
    i = 0;
    const len = s.length;
    for (; i < len; i++) tail[i >> 2] |= s.charCodeAt(i) << ((i % 4) << 3);
    tail[i >> 2] |= 0x80 << ((i % 4) << 3);
    if (i > 55) { cycle(state, tail); for (i = 0; i < 16; i++) tail[i] = 0; }
    tail[14] = n * 8;
    cycle(state, tail);
    return state;
  }
  function rhex(n) {
    let s = "";
    for (let i = 0; i < 4; i++) s += hex[(n >> (i * 8 + 4)) & 0x0F] + hex[(n >> (i * 8)) & 0x0F];
    return s;
  }
  return function (input) {
    const s = unescape(encodeURIComponent(String(input)));
    return core(s).map(rhex).join("");
  };
})();

/* ==================== 工具 ==================== */
const sleep = ms => new Promise(r => setTimeout(r, ms));
function rand(pair) {
  const lo = Math.min(pair[0], pair[1]), hi = Math.max(pair[0], pair[1]);
  return lo + Math.floor(Math.random() * (hi - lo));
}
const maskPhone = s => {
  const v = String(s || "");
  return /^\d{7,}$/.test(v) ? v.slice(0, 3) + "****" + v.slice(-4) : v.slice(0, 4) + "***";
};
const num = (...args) => {
  for (const a of args) {
    const n = Number(a);
    if (isFinite(n) && n !== 0) return n;
  }
  return 0;
};

/* ==================== 签名 ==================== */
/** sign = md5(appid + secret + timestamp) */
const signOf = ts => md5(APPID + SECRET + String(ts));

/** parameterSign = md5(md5(body) + timestamp 的第 5~10 位) */
const paramSignOf = (bodyStr, ts) => md5(md5(bodyStr) + String(ts).substring(4, 10));

/* ==================== 请求 ==================== */
function rawRequest(method, pathname, headers, body) {
  return new Promise(resolve => {
    const opt = { url: "https://" + HOST + pathname, headers: headers, timeout: 20000 };
    const cb = (err, resp, data) => {
      if (err) return resolve({ status: 0, text: "", err: String(err) });
      resolve({ status: resp ? (resp.status || resp.statusCode || 0) : 0, text: data || "" });
    };
    if (String(method).toUpperCase() === "GET") $httpClient.get(opt, cb);
    else { opt.body = body; $httpClient.post(opt, cb); }
  });
}

function Client() {
  this.token = "";
  this.memberId = "";
}

Client.prototype.api = async function (method, pathname, payload) {
  const bodyStr = payload === undefined || payload === null
    ? ""
    : (typeof payload === "string" ? payload : JSON.stringify(payload));
  const ts = Date.now();

  const headers = {
    "content-type": "application/json",
    "timestamp": String(ts),
    "brandCode": BRAND,
    "versionNumber": "2.0.270",
    "xweb_xhr": "1",
    "accept": "*/*",
    "user-agent": UA,
    "referer": REFERER,
    "accept-language": "zh-CN,zh;q=0.9"
  };
  if (bodyStr) headers.parameterSign = paramSignOf(bodyStr, ts);
  if (this.token) headers.AccessToken = this.token;
  if (this.memberId) headers["X-Customer"] = String(this.memberId);

  const res = await rawRequest(method, pathname, headers, bodyStr);
  let body = {};
  try { body = JSON.parse(res.text) || {}; } catch (e) {
    return { code: -1, message: "响应非 JSON：" + String(res.text).slice(0, 60), data: null };
  }
  return {
    code: body.code === undefined ? -1 : body.code,
    message: body.message || body.msg || "",
    data: body.data === undefined ? null : body.data
  };
};

/* ==================== 业务（免登录：直接用抓到的 token+memberId） ==================== */
/**
 * 顾家小程序登录走 encryptedData/iv 服务端解密，前端不下发 openid/unionid，
 * 因此主脚本不再调用 automaticLogin，直接用持久存储里的 token+memberId 请求业务接口。
 * 这里保留一个轻量校验：用 token 调 user/info，失败则提示 token 过期需重抓。
 */
async function verifySession(c) {
  const r = await c.api("POST", "/club-server/api/user/info", {});
  if (r.code !== 0) return { ok: false, msg: r.message || ("code=" + r.code) };
  const d = r.data || {};
  return { ok: true, memberId: d.memberId || c.memberId, nickName: d.nickName || "" };
}

async function signIn(c) {
  const r = await c.api("POST", "/integral-server/scenePoint/scene/point", {
    scene: "sign", memberId: c.memberId, brandCode: BRAND
  });
  if (r.code === 0) {
    const d = r.data;
    const pts = typeof d === "number" ? d : num(d && d.point, d && d.score, d && d.pointValue);
    const streak = (d && typeof d === "object") ? num(d.spanSumDays) : 0;
    return { ok: true, points: pts, streak };
  }
  const m = String(r.message || "");
  if (/已签到|重复|SIGNED|REPEAT/i.test(m)) return { ok: true, done: true, msg: "今日已签到" };
  return { ok: false, msg: m || ("code=" + r.code) };
}

async function pickArticle(c) {
  const r = await c.api("POST", "/club-server/applet/waterfall/newWaterfall", {
    pageNum: 1, pageSize: 6, source: 1
  });
  if (r.code !== 0) return { ok: false, msg: r.message || ("code=" + r.code) };
  const d = r.data;
  const list = Array.isArray(d) ? d : ((d && (d.list || d.records || d.rows)) || []);
  const ids = list.map(x => x && x.id).filter(Boolean);
  if (!ids.length) return { ok: false, msg: "文章列表为空" };
  return { ok: true, id: ids[Math.floor(Math.random() * ids.length)], count: ids.length };
}

/** 点赞/收藏/转发 + 领奖励，成对调用 */
async function act(c, pathname, payload) {
  const r = await c.api("POST", pathname, payload);
  return { ok: r.code === 0, msg: r.message || ("code=" + r.code) };
}

async function queryPoints(c) {
  const r = await c.api("GET", "/club-server/front/member/userCenterScore");
  if (r.code !== 0) return { ok: false, msg: r.message || ("code=" + r.code) };
  const d = r.data || {};
  return { ok: true, point: num(d.point, d.score, d.totalPoint) };
}

/* ==================== 单账号 ==================== */
async function runAccount(acc, idx) {
  const c = new Client();
  const N = [];
  const log = s => console.log("[账号" + idx + "] " + s);

  /* 免登录：直接使用持久存储里的 token + memberId */
  c.token = acc.token;
  c.memberId = acc.memberId;
  if (!c.token || !c.memberId) {
    log("缺少 token/memberId，跳过");
    N.push("❌ 缺少 token/memberId，请先用抓取脚本获取");
    return N;
  }

  /* 校验会话：调 user/info 确认 token 仍有效 */
  const vf = await verifySession(c);
  if (!vf.ok) {
    log("会话校验失败：" + vf.msg + "（token 可能过期，重新打开小程序授权即可）");
    N.push("❌ 会话失效：" + vf.msg + "，请重新抓取 token");
    return N;
  }
  log("会话有效 memberId=" + c.memberId + (vf.nickName ? "（" + vf.nickName + "）" : ""));
  await sleep(rand(PACE.between));

  /* 签到 */
  const sg = await signIn(c);
  if (sg.ok && sg.done) {
    log("签到：" + sg.msg);
    N.push("📅 " + sg.msg);
  } else if (sg.ok) {
    log("签到成功 +" + sg.points + " 积分" + (sg.streak ? "，连签 " + sg.streak + " 天" : ""));
    N.push("📅 签到成功 +" + sg.points + " 积分" + (sg.streak ? "（连签 " + sg.streak + " 天）" : ""));
  } else {
    log("签到失败：" + sg.msg);
    N.push("📅 签到失败：" + sg.msg);
  }
  await sleep(rand(PACE.between));

  /* 文章 */
  const art = await pickArticle(c);
  if (!art.ok) {
    log("取文章失败：" + art.msg + "，跳过互动任务");
    N.push("📝 文章获取失败：" + art.msg);
    const q = await queryPoints(c);
    if (q.ok) N.push("💰 总积分 " + q.point);
    return N;
  }
  log("取到文章 id=" + art.id + "（列表 " + art.count + " 条）");
  await sleep(rand(PACE.between));

  /* 点赞 → 领 → 取消 */
  let likeOk = false, likeMsg = "";
  let r = await act(c, "/club-server/front/postOrder/like", { id: art.id });
  if (r.ok) {
    likeOk = true;
    await sleep(rand(PACE.between));
    r = await act(c, "/club-server/front/member/likeSendPoint", {
      postOrderId: art.id, triggerType: 1, content: "点赞"
    });
    likeMsg = r.msg;
    await sleep(rand(PACE.between));
    await act(c, "/club-server/front/postOrder/like", { id: art.id });
  } else {
    likeMsg = r.msg;
  }
  log("点赞任务：" + (likeOk ? likeMsg || "成功" : "失败 " + likeMsg));
  N.push("👍 点赞" + (likeOk ? "：" + (likeMsg || "完成") : "失败：" + likeMsg));
  await sleep(rand(PACE.between));

  /* 收藏 → 领 → 取消 */
  let colOk = false, colMsg = "";
  r = await act(c, "/club-server/front/postOrder/collect", { id: art.id });
  if (r.ok) {
    colOk = true;
    await sleep(rand(PACE.between));
    r = await act(c, "/club-server/front/member/likeSendPoint", {
      postOrderId: art.id, triggerType: 2, content: "收藏"
    });
    colMsg = r.msg;
    await sleep(rand(PACE.between));
    await act(c, "/club-server/front/postOrder/collect", { id: art.id });
  } else {
    colMsg = r.msg;
  }
  log("收藏任务：" + (colOk ? colMsg || "成功" : "失败 " + colMsg));
  N.push("⭐ 收藏" + (colOk ? "：" + (colMsg || "完成") : "失败：" + colMsg));
  await sleep(rand(PACE.between));

  /* 转发 → 领 */
  let shOk = false, shMsg = "";
  r = await act(c, "/club-server/front/postOrder/share", { id: art.id });
  if (r.ok) {
    shOk = true;
    await sleep(rand(PACE.between));
    r = await act(c, "/club-server/front/member/likeSendPoint", {
      postOrderId: art.id, triggerType: 3, content: "微信好友转发", forwardType: 2
    });
    shMsg = r.msg;
  } else {
    shMsg = r.msg;
  }
  log("转发任务：" + (shOk ? shMsg || "成功" : "失败 " + shMsg));
  N.push("📤 转发" + (shOk ? "：" + (shMsg || "完成") : "失败：" + shMsg));
  await sleep(rand(PACE.between));

  /* 积分 */
  const q = await queryPoints(c);
  if (q.ok) {
    log("总积分 " + q.point);
    N.push("💰 总积分 " + q.point);
  } else {
    N.push("💰 查询失败：" + q.msg);
  }
  return N;
}

/* ==================== 账号解析 ==================== */
function parseAccounts() {
  let raw = String($persistentStore.read(K_CK) || "").trim();
  if (!raw) raw = String($persistentStore.read(K_CK_OLD) || "").trim();
  if (!raw) return [];
  return raw.split(/[\n\r#]+/).map(s => s.trim()).filter(Boolean).map((line, i) => {
    const p = line.split("&");
    const memberId = (p[0] || "").trim();
    const token = (p[1] || "").trim();
    if (!memberId || !token) {
      console.log("[跳过] 第" + (i + 1) + "行格式应为 memberId&token，缺少字段");
      return null;
    }
    return { alias: memberId.slice(0, 8) + "…", memberId, token };
  }).filter(Boolean);
}

/* ==================== 入口 ==================== */
(async () => {
  const accs = parseAccounts();
  console.log("顾家家居(Loon) " + VERSION + " · " + accs.length + " 个账号");
  if (!accs.length) {
    $notification.post("顾家家居", "⚠️ 未配置账号",
      "持久存储 key: gjjj_ck\n格式：memberId&token\n多账号换行分隔（由抓取脚本自动写入）");
    $done(); return;
  }

  const blocks = [];
  for (let i = 0; i < accs.length; i++) {
    console.log("\n========= 账号[" + (i + 1) + "] " + accs[i].alias + " =========");
    try {
      const N = await runAccount(accs[i], i + 1);
      blocks.push("👤 " + accs[i].alias + "\n" + N.join("\n"));
    } catch (e) {
      console.log("[异常] " + (e && e.message));
      blocks.push("👤 " + accs[i].alias + "\n💥 异常：" + (e && e.message));
    }
    if (i < accs.length - 1) await sleep(PACE.account * 1000);
  }

  const body = ["📊 " + accs.length + " 个账号", "", blocks.join("\n\n"), "", "⏰ cron 10 7,17 * * *"].join("\n");
  console.log("\n" + body);
  $notification.post("🏠 顾家家居 · 每日任务", "📋 执行报告", body);
  $done();
})().catch(e => {
  console.log("FATAL " + (e && e.message));
  $notification.post("🏠 顾家家居", "💥 异常", String(e && e.message));
  $done();
});