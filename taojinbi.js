/*
 * 淘宝淘金币 · 每日签到 + 任务 —— Loon 版
 * 原脚本：weiyongling/weiyongling.github.io → qx/taojinbi/tb_cookie.js、tb_task.js
 * 原链接：https://raw.githubusercontent.com/weiyongling/weiyongling.github.io/main/qx/taojinbi/tb_task.js
 * 适配：lyaxjt0420  2026-12-17
 *
 * 接口体系（淘宝 mtop H5，appKey=12574478，host=h5api.m.taobao.com）：
 *   签到日历  mtop.coingame.sign.calendar.pure.pc
 *   领签到奖  mtop.coingame.collect.reward.pc
 *   任务面板  mtop.taobao.pentaprism.scene.query    sceneId=8676
 *   做任务    mtop.taobao.pentaprism.scene.trigger
 *   领奖      mtop.taobao.pentaprism.scene.award
 *   逛商品    mtop.taobao.pc.growth.clickGoodsAd
 *   查余额    mtop.taobao.pc.growth.taocoin.queryusertaocoin
 * 签名：md5(_m_h5_tk 前段 & t & 12574478 & data)，_m_h5_tk 取自 cookie
 *
 * Loon 填写（脚本 1 · 抓 cookie，脚本类型=请求）
 *   条件：URL 正则匹配 ~=  ^https:\/\/h5api\.m\.taobao\.com\/
 *   Flag i 勾选 / 需要 Body 关 / 二进制 Body 关 / 超时 20
 *   标签：淘金币抓Cookie   脚本文件名：taojinbi.js
 *   （不用写成 ^https?://*taobao.com/ 那么宽：acs.m.taobao.com 那类请求不带
 *     _m_h5_tk，命中只会多跑一次探针，脚本会自动合并保留已有的 token）
 *
 * Loon 填写（脚本 2 · 定时签到，脚本类型=定时）
 *   Cron：15 9 * * *       超时 300
 *   标签：淘金币签到任务    脚本文件名：taojinbi.js（同一份）
 *
 * MITM 主机名：h5api.m.taobao.com, huodong.taobao.com
 *
 * 版本：v3  2026-12-17
 *   - 领奖金额三级兜底解析（奖品类字段 → 文案"+N金币" → 泛金额字段），不再出现 "+? 金币"
 *   - 通知标题压成一行，正文只列未完成项与本轮合计，避免被系统截断
 */

const TB_NAME = "淘金币签到任务";
const TB_KEY = "tb_taojinbi_cookie_v1";
const TB_APP_KEY = "12574478";
const TB_HOST = "https://h5api.m.taobao.com/h5/";
const TB_PAGE_URL = "https://huodong.taobao.com/wow/z/tbhome/pc-growth/tao-coin";
const TB_REFERER = "https://huodong.taobao.com/";
const TB_ASAC_COIN = "2A24A178YUFG02XVGJNZFM";
const TB_ASAC_CLICK = "2A24904DS0EK51UNN4AEG5";
const TB_SCENE_ID = "8676";
const TB_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const TB_TIMEOUT = 25000;       // 单请求超时
const TB_DEADLINE = 150000;     // 整轮总预算，超出后只汇总不再做新任务

let TB_FINISHED = false;
const TB_T0 = Date.now();

function tbDoneOnce() {
  if (TB_FINISHED) return;
  TB_FINISHED = true;
  try { $done(); } catch (e) { }
}
function tbLog(m) { console.log("[INFO] " + m); }
function tbWarn(m) { console.log("[WARN] " + m); }
function tbMask(v) {
  const s = String(v || "").trim();
  if (!s) return "未知账号";
  if (s.length > 8) return s.slice(0, 4) + "****" + s.slice(-3);
  return s;
}
function tbHeader(headers, name) {
  if (!headers) return "";
  const lower = String(name).toLowerCase();
  const keys = Object.keys(headers);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === lower) {
      const v = headers[keys[i]];
      return v === undefined || v === null ? "" : String(v);
    }
  }
  return "";
}
function tbElapsed() { return ((Date.now() - TB_T0) / 1000).toFixed(1); }
function tbOverdue() { return Date.now() - TB_T0 > TB_DEADLINE; }

// ---------------- md5（原脚本实现，改成闭包，不依赖 unescape） ----------------
const tbMd5 = (function () {
  function safeAdd(x, y) { const l = (x & 0xFFFF) + (y & 0xFFFF); const m = (x >> 16) + (y >> 16) + (l >> 16); return (m << 16) | (l & 0xFFFF); }
  function rol(n, c) { return (n << c) | (n >>> (32 - c)); }
  function cmn(q, a, b, x, s, t) { return safeAdd(rol(safeAdd(safeAdd(a, q), safeAdd(x, t)), s), b); }
  function ff(a, b, c, d, x, s, t) { return cmn((b & c) | (~b & d), a, b, x, s, t); }
  function gg(a, b, c, d, x, s, t) { return cmn((b & d) | (c & ~d), a, b, x, s, t); }
  function hh(a, b, c, d, x, s, t) { return cmn(b ^ c ^ d, a, b, x, s, t); }
  function ii(a, b, c, d, x, s, t) { return cmn(c ^ (b | ~d), a, b, x, s, t); }
  function binlMD5(x, len) {
    x[len >> 5] |= 0x80 << (len % 32);
    x[(((len + 64) >>> 9) << 4) + 14] = len;
    let olda, oldb, oldc, oldd;
    let a = 1732584193, b = -271733879, c = -1732584194, d = 271733878;
    for (let i = 0; i < x.length; i += 16) {
      olda = a; oldb = b; oldc = c; oldd = d;
      a = ff(a, b, c, d, x[i], 7, -680876936); d = ff(d, a, b, c, x[i + 1], 12, -389564586);
      c = ff(c, d, a, b, x[i + 2], 17, 606105819); b = ff(b, c, d, a, x[i + 3], 22, -1044525330);
      a = ff(a, b, c, d, x[i + 4], 7, -176418897); d = ff(d, a, b, c, x[i + 5], 12, 1200080426);
      c = ff(c, d, a, b, x[i + 6], 17, -1473231341); b = ff(b, c, d, a, x[i + 7], 22, -45705983);
      a = ff(a, b, c, d, x[i + 8], 7, 1770035416); d = ff(d, a, b, c, x[i + 9], 12, -1958414417);
      c = ff(c, d, a, b, x[i + 10], 17, -42063); b = ff(b, c, d, a, x[i + 11], 22, -1990404162);
      a = ff(a, b, c, d, x[i + 12], 7, 1804603682); d = ff(d, a, b, c, x[i + 13], 12, -40341101);
      c = ff(c, d, a, b, x[i + 14], 17, -1502002290); b = ff(b, c, d, a, x[i + 15], 22, 1236535329);
      a = gg(a, b, c, d, x[i + 1], 5, -165796510); d = gg(d, a, b, c, x[i + 6], 9, -1069501632);
      c = gg(c, d, a, b, x[i + 11], 14, 643717713); b = gg(b, c, d, a, x[i], 20, -373897302);
      a = gg(a, b, c, d, x[i + 5], 5, -701558691); d = gg(d, a, b, c, x[i + 10], 9, 38016083);
      c = gg(c, d, a, b, x[i + 15], 14, -660478335); b = gg(b, c, d, a, x[i + 4], 20, -405537848);
      a = gg(a, b, c, d, x[i + 9], 5, 568446438); d = gg(d, a, b, c, x[i + 14], 9, -1019803690);
      c = gg(c, d, a, b, x[i + 3], 14, -187363961); b = gg(b, c, d, a, x[i + 8], 20, 1163531501);
      a = gg(a, b, c, d, x[i + 13], 5, -1444681467); d = gg(d, a, b, c, x[i + 2], 9, -51403784);
      c = gg(c, d, a, b, x[i + 7], 14, 1735328473); b = gg(b, c, d, a, x[i + 12], 20, -1926607734);
      a = hh(a, b, c, d, x[i + 5], 4, -378558); d = hh(d, a, b, c, x[i + 8], 11, -2022574463);
      c = hh(c, d, a, b, x[i + 11], 16, 1839030562); b = hh(b, c, d, a, x[i + 14], 23, -35309556);
      a = hh(a, b, c, d, x[i + 1], 4, -1530992060); d = hh(d, a, b, c, x[i + 4], 11, 1272893353);
      c = hh(c, d, a, b, x[i + 7], 16, -155497632); b = hh(b, c, d, a, x[i + 10], 23, -1094730640);
      a = hh(a, b, c, d, x[i + 13], 4, 681279174); d = hh(d, a, b, c, x[i], 11, -358537222);
      c = hh(c, d, a, b, x[i + 3], 16, -722521979); b = hh(b, c, d, a, x[i + 6], 23, 76029189);
      a = hh(a, b, c, d, x[i + 9], 4, -640364487); d = hh(d, a, b, c, x[i + 12], 11, -421815835);
      c = hh(c, d, a, b, x[i + 15], 16, 530742520); b = hh(b, c, d, a, x[i + 2], 23, -995338651);
      a = ii(a, b, c, d, x[i], 6, -198630844); d = ii(d, a, b, c, x[i + 7], 10, 1126891415);
      c = ii(c, d, a, b, x[i + 14], 15, -1416354905); b = ii(b, c, d, a, x[i + 5], 21, -57434055);
      a = ii(a, b, c, d, x[i + 12], 6, 1700485571); d = ii(d, a, b, c, x[i + 3], 10, -1894986606);
      c = ii(c, d, a, b, x[i + 10], 15, -1051523); b = ii(b, c, d, a, x[i + 1], 21, -2054922799);
      a = ii(a, b, c, d, x[i + 8], 6, 1873313359); d = ii(d, a, b, c, x[i + 15], 10, -30611744);
      c = ii(c, d, a, b, x[i + 6], 15, -1560198380); b = ii(b, c, d, a, x[i + 13], 21, 1309151649);
      a = ii(a, b, c, d, x[i + 4], 6, -145523070); d = ii(d, a, b, c, x[i + 11], 10, -1120210379);
      c = ii(c, d, a, b, x[i + 2], 15, 718787259); b = ii(b, c, d, a, x[i + 9], 21, -343485551);
      a = safeAdd(a, olda); b = safeAdd(b, oldb);
      c = safeAdd(c, oldc); d = safeAdd(d, oldd);
    }
    return [a, b, c, d];
  }
  function binl2hex(binarray) {
    const hexTab = "0123456789abcdef";
    let str = "";
    for (let i = 0; i < binarray.length * 4; i++) {
      str += hexTab.charAt((binarray[i >> 2] >> ((i % 4) * 8 + 4)) & 15) + hexTab.charAt((binarray[i >> 2] >> ((i % 4) * 8)) & 15);
    }
    return str;
  }
  // 手工 UTF-8 编码，替代 unescape(encodeURIComponent())，Loon 里更稳
  function utf8(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) { out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f)); }
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        const c2 = str.charCodeAt(++i);
        const cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else { out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f)); }
    }
    return out;
  }
  function str2binl(bytes) {
    const bin = [];
    for (let i = 0; i < bytes.length * 8; i += 8) bin[i >> 5] |= (bytes[i / 8] & 0xFF) << (i % 32);
    return bin;
  }
  return function (str) {
    const b = utf8(String(str));
    return binl2hex(binlMD5(str2binl(b), b.length * 8));
  };
})();

// ---------------- 网络（$task.fetch → $httpClient） ----------------
const tbEnc = encodeURIComponent;
const tbSleep = ms => new Promise(r => setTimeout(r, ms + Math.floor(Math.random() * 400)));

let TB_COOKIE_STR = "";
let TB_COOKIE_MAP = {};

function tbParseCookie(str) {
  const m = {};
  String(str || "").split(";").forEach(p => {
    const i = p.indexOf("=");
    if (i > 0) m[p.slice(0, i).trim()] = p.slice(i + 1).trim();
  });
  return m;
}
function tbCookieHeader() {
  if (TB_COOKIE_MAP.__rebuilt) {
    return Object.keys(TB_COOKIE_MAP).filter(k => k !== "__rebuilt").map(k => k + "=" + TB_COOKIE_MAP[k]).join("; ");
  }
  return TB_COOKIE_STR;
}
function tbSetToken(tk, tkEnc) {
  if (tk) TB_COOKIE_MAP["_m_h5_tk"] = tk;
  if (tkEnc) TB_COOKIE_MAP["_m_h5_tk_enc"] = tkEnc;
  TB_COOKIE_MAP.__rebuilt = true;
}
function tbToken() { return String(TB_COOKIE_MAP["_m_h5_tk"] || "").split("_")[0]; }

function tbFetch(url, method, body) {
  return new Promise(resolve => {
    const headers = {
      "accept": "*/*",
      "content-type": "application/x-www-form-urlencoded",
      "referer": TB_REFERER,
      "origin": "https://huodong.taobao.com",
      "user-agent": TB_UA,
      "Cookie": tbCookieHeader()
    };
    const opt = { url: url, headers: headers };
    if (body !== undefined && body !== null) opt.body = body;
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({ statusCode: 0, body: "timeout", headers: {} });
    }, TB_TIMEOUT);
    const cb = (err, resp, data) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) return resolve({ statusCode: 0, body: String(err), headers: {} });
      const rh = (resp && (resp.headers || resp.responseHeaders)) || {};
      resolve({ statusCode: Number((resp && (resp.status || resp.statusCode)) || 0), body: String(data || ""), headers: rh });
    };
    try {
      if (String(method || "GET").toUpperCase() === "POST") $httpClient.post(opt, cb);
      else $httpClient.get(opt, cb);
    } catch (e) {
      if (!settled) { settled = true; clearTimeout(timer); resolve({ statusCode: 0, body: String(e), headers: {} }); }
    }
  });
}

// Loon 的响应头里 set-cookie 可能是数组/逗号拼接/大小写不定，统一按正则抠
function tbSetCookieStr(headers) {
  let sc = tbHeader(headers, "set-cookie");
  if (!sc) sc = tbHeader(headers, "Set-Cookie");
  if (!sc && headers) {
    const keys = Object.keys(headers);
    for (let i = 0; i < keys.length; i++) {
      if (/cookie/i.test(keys[i])) { const v = headers[keys[i]]; sc = Array.isArray(v) ? v.join("; ") : String(v); break; }
    }
  }
  return sc || "";
}

function tbBuildUrl(api, dataStr, t, sign, extra) {
  let qs = "jsv=2.5.1&appKey=" + TB_APP_KEY + "&t=" + t + "&sign=" + sign + "&api=" + tbEnc(api) +
    "&v=1.0&timeout=5000&dataType=jsonp&callback=mtopjsonp1&data=" + tbEnc(dataStr);
  for (const k in (extra || {})) qs += "&" + k + "=" + tbEnc(extra[k]);
  return TB_HOST + api + "/1.0/?" + qs;
}
function tbParseJsonp(text) {
  let t = String(text || "").trim();
  const i = t.indexOf("(");
  if (t.indexOf("mtopjsonp") === 0 && i >= 0) t = t.slice(i + 1, t.lastIndexOf(")"));
  try { return JSON.parse(t); } catch (e) { }
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
  throw new Error("非 JSON 返回:" + t.slice(0, 60));
}
function tbSign(dataStr) {
  const tk = tbToken();
  const t = String(Date.now());
  // 没有 _m_h5_tk 时用空串签名：服务端会回 FAIL_SYS_TOKEN_EMPTY 并在 set-cookie 下发新 token
  return { t: t, sign: tbMd5(tk + "&" + t + "&" + TB_APP_KEY + "&" + dataStr), noTk: !tk };
}

// 任意响应只要带新的 _m_h5_tk 就立刻收下（比等 FAIL 再刷新更早生效）
function tbAdoptSetCookie(headers) {
  const sc = tbSetCookieStr(headers);
  if (!sc || sc.indexOf("_m_h5_tk=") < 0) return false;
  const m1 = sc.match(/_m_h5_tk=([^;,\s]+)/);
  if (!m1) return false;
  const m2 = sc.match(/_m_h5_tk_enc=([^;,\s]+)/);
  const old = String(TB_COOKIE_MAP["_m_h5_tk"] || "");
  if (old === m1[1]) return false;
  tbSetToken(m1[1], m2 ? m2[1] : "");
  try { $persistentStore.write(tbCookieHeader(), TB_KEY); } catch (e) { }
  tbLog("收到新 _m_h5_tk(" + String(m1[1]).slice(0, 10) + "...)");
  return true;
}

async function tbMtopGet(api, dataStr, extra, allowRefresh) {
  const s = tbSign(dataStr);
  const r = await tbFetch(tbBuildUrl(api, dataStr, s.t, s.sign, extra));
  const adopted = tbAdoptSetCookie(r.headers);
  let j = null;
  try { j = tbParseJsonp(r.body); }
  catch (e) { j = { ret: ["HTTP_" + r.statusCode + "::" + String(r.body).slice(0, 80)] }; }
  const ret0 = (j.ret && j.ret[0]) || "";
  // 本次响应已经把新 token 收下来了，就不用再单独刷新一次
  if (ret0.indexOf("FAIL_SYS_TOKEN") >= 0 && allowRefresh !== false && !adopted) {
    const got = await tbRefreshTk();
    if (got) return tbMtopGet(api, dataStr, extra, false);
  }
  return j;
}

async function tbRefreshTk() {
  const dataStr = JSON.stringify({ bizCode: "taoCoin", subBizCode: "coinTown" });
  const s = tbSign(dataStr);
  const url = TB_HOST + "mtop.coingame.sign.calendar.pure.pc/1.0/?jsv=2.5.1&appKey=" + TB_APP_KEY +
    "&t=" + s.t + "&sign=" + s.sign + "&api=" + tbEnc("mtop.coingame.sign.calendar.pure.pc") + "&v=1.0" +
    "&dataType=jsonp&callback=mtopjsonp1&data=" + tbEnc(dataStr);
  const r = await tbFetch(url);
  const sc = tbSetCookieStr(r.headers);
  if (!sc) {
    tbWarn("响应里没有 set-cookie，无法自动刷新 token（Loon 可能不透出该头）");
    return false;
  }
  const m1 = sc.match(/_m_h5_tk=([^;,\s]+)/);
  const m2 = sc.match(/_m_h5_tk_enc=([^;,\s]+)/);
  if (!m1) {
    tbWarn("set-cookie 里没有 _m_h5_tk:" + sc.slice(0, 80));
    return false;
  }
  tbSetToken(m1[1], m2 ? m2[1] : "");
  try { $persistentStore.write(tbCookieHeader(), TB_KEY); } catch (e) { }
  tbLog("已刷新 _m_h5_tk(" + String(m1[1]).slice(0, 10) + "...)");
  return true;
}

// ---------------- 签到 ----------------
async function tbSignFlow(lines) {
  const calExtra = { valueType: "original", jsonpIncPrefix: "tbbe", type: "originaljsonp", callback: "mtopjsonptbbe1" };
  let cal = null;
  try {
    cal = await tbMtopGet("mtop.coingame.sign.calendar.pure.pc", '{"bizCode":"taoCoin","subBizCode":"coinTown"}', calExtra);
  } catch (e) {
    lines.push("签到:失败(" + (e.message || e).slice(0, 50) + ")");
    tbWarn("签到日历请求失败:" + (e.message || e));
    return;
  }
  const today = String(new Date().toISOString().slice(0, 10)).replace(/-/g, "");
  let signed = false;
  const jd = (cal && cal.data) || {};
  const walk = o => {
    if (!o || typeof o !== "object") return;
    for (const k in o) {
      const v = o[k];
      if (typeof v === "string" && v.indexOf(today) === 0) {
        if (v.indexOf("_1") > 0 || v.indexOf("_2") > 0) signed = true;
      }
      walk(v);
    }
  };
  walk(jd);
  if (signed) { lines.push("签到:今日已签✅"); tbLog("签到:今日已签"); return; }

  let col = {};
  try {
    col = await tbMtopGet("mtop.coingame.collect.reward.pc", '{"bizCode":"taoCoin","subBizCode":"coinTown","page":"pc"}') || {};
  } catch (e) { col = { ret: [String(e.message || e)] }; }
  const ok = ((col.ret || []).join("")).indexOf("SUCCESS") >= 0;
  const detail = ((col.ret || []).join("") + " " + (((col.data || {}).resultMessage) || "")).slice(0, 60);
  lines.push("签到:" + (ok ? "成功✅" : detail));
  tbLog("签到:" + (ok ? "成功" : detail));
  await tbSleep(1500);
}

// ---------------- 任务面板 ----------------
function tbTaskList(j) { return ((j.data || {}).model) || []; }
function tbTaskParams(item) {
  let p = item.taskParams || {};
  if (typeof p === "string") { try { p = JSON.parse(p); } catch (e) { p = {}; } }
  if (p && p.deliveryId && p.implId) return p;
  const subs = item.subList || [];
  for (let i = 0; i < subs.length; i++) {
    let sp = subs[i].taskParams || {};
    if (typeof sp === "string") { try { sp = JSON.parse(sp); } catch (e) { sp = {}; } }
    if (sp.deliveryId && sp.implId) return sp;
  }
  return p;
}
function tbTaskTitle(item) {
  const a = item.assets || {};
  if (a.title) return String(a.title);
  const c = ((item.theme || {}).center) || {};
  if (c.processTitle) return String(c.processTitle);
  const subs = item.subList || [];
  for (let i = 0; i < subs.length; i++) {
    const t2 = tbTaskTitle(subs[i]);
    if (t2 && t2.indexOf("任务") !== 0) return t2;
  }
  return "任务" + (item.id || "?");
}
function tbProgressStatus(item) {
  const pr = item.progress || {};
  return String(pr.status || item.status || "");
}
function tbIsDone(item) {
  if (String(item.complete).toLowerCase() === "true") return true;
  return ["COMPLETE", "COMPLETED", "DONE", "FINISH"].indexOf(tbProgressStatus(item)) >= 0;
}
function tbIsClaimable(item) {
  if (String(item.complete).toLowerCase() === "true") return false;
  const st = tbProgressStatus(item);
  if (["AWARDING", "AWARD"].indexOf(st) >= 0) return true;
  if (st === "COMPLETE" || st === "COMPLETED") return true;
  const btn = String((item.assets || {}).acceptBtn || "");
  return btn.indexOf("领") >= 0;
}
function tbIsPending(item) {
  if (tbIsDone(item)) return false;
  return ["ACCEPTED", "INIT", ""].indexOf(tbProgressStatus(item)) >= 0;
}
function tbTaskUrl(item) {
  const a = item.assets || {};
  return String(a.actionUrl || a.url || (a.link || {}).url || "");
}
function tbIsClickGoods(item) {
  let desc = item.processDesc || ((item.theme || {}).center || {}).processDesc || "";
  if (typeof desc === "string" && desc.charAt(0) === "{") {
    try { desc = JSON.parse(desc); } catch (e) { desc = {}; }
  }
  if (desc && String(desc.type || "").toLowerCase() === "click") return true;
  if (tbTaskUrl(item).indexOf("product-task") >= 0) return true;
  const title = tbTaskTitle(item);
  return title.indexOf("商品") >= 0 && (title.indexOf("逛") >= 0 || title.indexOf("心仪") >= 0 || title.indexOf("点击") >= 0);
}
function tbTimesInfo(item) {
  const pr = item.progress || {};
  const need = Number(pr.needTimes || 1), times = Number(pr.times || 0);
  return { need: need, done: times, remain: Math.max(1, need - times) };
}
const TB_EXTRA_QUERY = { type: "jsonp", isSec: "1", secType: "2", pageUrl: TB_PAGE_URL, preventFallback: "true", callback: "mtopjsonp12" };

function tbQueryScene() {
  const data = JSON.stringify({ sceneId: TB_SCENE_ID, asac: TB_ASAC_COIN });
  return tbMtopGet("mtop.taobao.pentaprism.scene.query", data, TB_EXTRA_QUERY);
}
function tbTriggerScene(item) {
  const p = tbTaskParams(item);
  const data = JSON.stringify({
    sceneId: String(p.sceneId || TB_SCENE_ID), deliveryId: String(p.deliveryId || item.id || ""),
    implId: String(p.implId || ""), asac: String(p.asac || TB_ASAC_COIN)
  });
  return tbMtopGet("mtop.taobao.pentaprism.scene.trigger", data, {
    type: "jsonp", isSec: "1", secType: "2", pageUrl: TB_PAGE_URL, preventFallback: "true", callback: "mtopjsonp1"
  });
}
function tbAwardScene(item) {
  const p = tbTaskParams(item);
  const data = JSON.stringify({
    activityId: String(p.activityId || ""), asac: String(p.asac || TB_ASAC_COIN),
    awardIndex: String(p.awardIndex || "1"), deliveryId: String(p.deliveryId || item.id || ""),
    fromToken: String(p.fromToken || ""), implId: String(p.implId || ""),
    samplingRate: String(p.samplingRate || "0"), sceneId: String(p.sceneId || TB_SCENE_ID)
  });
  return tbMtopGet("mtop.taobao.pentaprism.scene.award", data, {
    type: "jsonp", isSec: "1", secType: "2", pageUrl: TB_PAGE_URL, preventFallback: "true", callback: "mtopjsonp1"
  });
}
function tbClickGoodsAd(item) {
  const p = tbTaskParams(item);
  const data = JSON.stringify({
    sceneId: String(p.sceneId || TB_SCENE_ID), deliveryId: String(p.deliveryId || item.id || ""),
    implId: String(p.implId || ""), asac: String(p.asac || TB_ASAC_CLICK)
  });
  return tbMtopGet("mtop.taobao.pc.growth.clickGoodsAd", data, {
    type: "originaljsonp", valueType: "string", isSec: "1", secType: "2",
    pageUrl: "https://huodong.taobao.com/wow/z/tbhome/pc-growth/product-task", preventFallback: "true", callback: "mtopjsonp1"
  });
}
async function tbVisitUrl(url) {
  if (!url || url === "-") return false;
  const r = await tbFetch(url);
  return r.statusCode >= 200 && r.statusCode < 400;
}
function tbRetOk(j) { return (((j || {}).ret || [])[0] || "").indexOf("SUCCESS") >= 0; }
function tbRetMsg(j) { return ((j || {}).ret || [])[0] || "失败"; }

// 领奖金额：接口不保证回哪一层，按"奖品类字段 → 文案 +N金币 → 泛金额字段"三级兜底
function tbPickAmount(r) {
  const data = (r || {}).data;
  if (!data) return 0;
  const badKey = k => /index|status|rate|id$|balance|total/i.test(k);
  const grab = (pred) => {
    let amt = 0;
    const scan = o => {
      if (!o || typeof o !== "object") return;
      for (const k in o) {
        const v = o[k];
        if (pred(k) && !badKey(k)) {
          const n = Number(v);
          if (!isNaN(n) && n > 0 && n < 100000) amt = Math.max(amt, n);
        }
        if (v && typeof v === "object") scan(v);
        else if (typeof v === "string" && v.charAt(0) === "{") { try { scan(JSON.parse(v)); } catch (e) { } }
      }
    };
    scan(data);
    return amt;
  };
  let amt = grab(k => /award|gain|income|reward/i.test(k));
  if (!amt) {
    const m = JSON.stringify(data).match(/([+-]?\d{1,5})\s*金币/);
    if (m) { const n = Number(m[1]); if (!isNaN(n) && n > 0) amt = n; }
  }
  if (!amt) amt = grab(k => /coin|amount/i.test(k));
  return amt;
}

// ---------------- 主流程 ----------------
async function tbRun() {
  console.log("🔔" + TB_NAME + ", 开始!");
  const lines = [];
  const out = { title: "", body: "", coinSum: 0, taskOk: 0, awardN: 0 };

  const raw = (function () { try { return $persistentStore.read(TB_KEY) || ""; } catch (e) { return ""; } })();
  const hasLogin = raw && raw.length > 100 &&
    (raw.indexOf("cookie2=") >= 0 || raw.indexOf("unb=") >= 0 || raw.indexOf("sgcookie=") >= 0);
  if (!raw) {
    tbLog("存储里没有 cookie");
    out.title = "未获取到 cookie";
    out.body = "开启抓取脚本，打开手机淘宝 → 我的 → 淘金币 一次";
    return tbSummary(out, lines, true);
  }
  if (!hasLogin) {
    tbLog("cookie 缺登录态(长度 " + raw.length + ")");
    out.title = "cookie 缺登录态";
    out.body = "请确认淘宝已登录，再打开一次淘金币页面重新抓取";
    return tbSummary(out, lines, true);
  }
  TB_COOKIE_STR = raw;
  TB_COOKIE_MAP = tbParseCookie(raw);
  const unb = TB_COOKIE_MAP["unb"] || TB_COOKIE_MAP["_nk_"] || "";
  const hasTk = !!TB_COOKIE_MAP["_m_h5_tk"];
  tbLog("账号:" + tbMask(unb) + " · cookie " + raw.length + " 字节 · _m_h5_tk:" + (hasTk ? String(TB_COOKIE_MAP["_m_h5_tk"]).slice(0, 8) + "..." : "缺失(下面用探针换)"));

  // 探针：让服务端下发/刷新 token
  try { await tbMtopGet("mtop.coingame.sign.calendar.pure.pc", '{"bizCode":"taoCoin","subBizCode":"coinTown"}',
    { valueType: "original", jsonpIncPrefix: "tbbe", type: "originaljsonp", callback: "mtopjsonptbbe1" }); } catch (e) { }
  await tbSleep(800);

  if (!tbToken()) {
    tbWarn("探针后仍未拿到 _m_h5_tk");
    out.title = "缺少签名 token";
    out.body = "打开手机淘宝 → 淘金币，随便点一下金币任务，让 h5api.m.taobao.com 的请求被抓一次";
    return tbSummary(out, lines, false);
  }

  // 1. 签到
  await tbSignFlow(lines);
  await tbSleep(1200);

  // 2. 任务面板
  let q = null;
  try { q = await tbQueryScene(); } catch (e) { q = { ret: [String(e.message || e)] }; }
  if (!tbRetOk(q)) {
    tbWarn("任务面板拉取失败:" + tbRetMsg(q));
    lines.push("任务面板:" + tbRetMsg(q).slice(0, 60) + "（可能需要重新抓 cookie）");
    out.title = "任务面板异常";
    out.body = tbRetMsg(q).slice(0, 80);
    return tbSummary(out, lines, false);
  }
  const model = tbTaskList(q);
  const finish = (q.data || {}).finishCount, total = (q.data || {}).totalCount || model.length;
  tbLog("任务进度:" + finish + "/" + total + ",共 " + model.length + " 项");

  // 3. 逛商品类
  for (let i = 0; i < model.length; i++) {
    const it = model[i];
    if (tbOverdue()) { tbWarn("已超时预算,停止剩余任务"); break; }
    if (!tbIsPending(it) || !tbIsClickGoods(it)) continue;
    const info = tbTimesInfo(it);
    for (let k = 0; k < info.remain; k++) {
      const r = await tbClickGoodsAd(it);
      const ok = tbRetOk(r);
      tbLog("逛商品[" + tbTaskTitle(it) + "] 第" + (k + 1) + "次:" + (ok ? "成功" : tbRetMsg(r)));
      if (!ok) break;
      await tbSleep(1800);
    }
    lines.push("逛商品[" + tbTaskTitle(it) + "] 需 " + info.need + " 次");
  }

  // 4. 跳转类任务
  for (let i = 0; i < model.length; i++) {
    const it = model[i];
    if (tbOverdue()) { tbWarn("已超时预算,停止剩余任务"); break; }
    if (!tbIsPending(it) || tbIsClickGoods(it)) continue;
    const title = tbTaskTitle(it);
    const url = tbTaskUrl(it);
    if (url) { await tbVisitUrl(url); await tbSleep(4000); }
    const r = await tbTriggerScene(it);
    const ok = tbRetOk(r);
    if (ok) out.taskOk++;
    tbLog("任务[" + title + "]:" + (ok ? "完成" : tbRetMsg(r)));
    lines.push("任务[" + title + "] " + (ok ? "✅" : tbRetMsg(r).slice(0, 30)));
    await tbSleep(1800);
  }

  // 5. 复查 + 领奖
  let q2 = null;
  try { q2 = await tbQueryScene(); } catch (e) { q2 = {}; }
  if (tbRetOk(q2)) {
    let coinSum = 0, awardN = 0;
    const list2 = tbTaskList(q2);
    for (let i = 0; i < list2.length; i++) {
      const it = list2[i];
      if (!tbIsClaimable(it)) continue;
      if (tbOverdue()) { tbWarn("已超时预算,停止领奖"); break; }
      const r = await tbAwardScene(it);
      const ok = tbRetOk(r);
      const amt = ok ? tbPickAmount(r) : 0;
      if (ok) { awardN++; coinSum += amt; }
      const money = ok ? (amt ? "+" + amt + " 金币" : "已领取(接口未回金额)") : tbRetMsg(r).slice(0, 30);
      tbLog("领奖[" + tbTaskTitle(it) + "]:" + money);
      lines.push("领奖[" + tbTaskTitle(it) + "] " + money + (ok ? "✅" : ""));
      await tbSleep(1800);
    }
    out.awardN = awardN;
    out.coinSum = coinSum;
    if (coinSum) lines.push("本轮领取合计 +" + coinSum + " 金币");
  }

  // 6. 最终进度 + 未完成项
  let q3 = null;
  try { q3 = await tbQueryScene(); } catch (e) { q3 = {}; }
  let unfinished = [];
  if (tbRetOk(q3)) {
    const d3 = q3.data || {};
    const f3 = d3.finishCount, t3 = d3.totalCount || tbTaskList(q3).length;
    out.finish = f3; out.total = t3;
    tbLog("任务进度:" + f3 + "/" + t3);
    lines.push("任务进度: " + f3 + "/" + t3);
    const m3 = tbTaskList(q3);
    for (let i = 0; i < m3.length; i++) {
      if (!tbIsDone(m3[i]) && !tbIsClaimable(m3[i])) unfinished.push(tbTaskTitle(m3[i]));
    }
  }

  // 7. 余额
  let balance = "";
  try {
    const bal = await tbMtopGet("mtop.taobao.pc.growth.taocoin.queryusertaocoin", "{}");
    const m = JSON.stringify((bal && bal.data) || {}).match(/"coinAmount":"?(\d+)/);
    if (m) { balance = m[1]; lines.push("金币余额: " + balance); }
  } catch (e) { }

  // 8. 汇总（标题一行说清，正文只留需要人看的）
  const head = [];
  head.push("签到✅");
  if (out.total) head.push("任务 " + out.finish + "/" + out.total);
  if (out.awardN) head.push("领奖 " + out.awardN + " 项" + (out.coinSum ? "(+" + out.coinSum + ")" : ""));
  if (balance) head.push("余额 " + balance);
  out.title = head.join(" · ");
  const bodyLines = [];
  if (unfinished.length) bodyLines.push("未完成:" + unfinished.slice(0, 3).join("、") + (unfinished.length > 3 ? " 等" + unfinished.length + "项" : ""));
  if (out.coinSum) bodyLines.push("本轮已领 +" + out.coinSum + " 金币");
  out.body = bodyLines.join("\n") || "全部任务已处理完毕";
  return tbSummary(out, lines, false);
}

function tbSummary(out, lines, onlyNotify) {
  console.log("================ 🔔系统通知🔔 ================");
  console.log(TB_NAME);
  console.log(out.title || "无结果");
  const shown = lines.slice(0, 10).join("\n");
  if (shown) console.log(shown);
  try { $notification.post(TB_NAME, String(out.title || ""), String(out.body || shown || "")); } catch (e) { }
  console.log("🔔" + TB_NAME + ", 结束! ⏱ " + tbElapsed() + " 秒");
}

// ==================== 入口 ====================
if (typeof $request !== "undefined" && $request) {
  console.log("🔔" + TB_NAME + ", 抓取 cookie");
  (async () => {
    try {
      const url = String($request.url || "");
      const headers = $request.headers || {};
      if (url.indexOf("taobao.com") < 0) {
        tbWarn("非淘宝域名,跳过");
      } else {
        const cookie = tbHeader(headers, "cookie");
        const hasLogin = (cookie.indexOf("cookie2=") >= 0 || cookie.indexOf("unb=") >= 0 || cookie.indexOf("sgcookie=") >= 0) && cookie.length > 200;
        if (!hasLogin) {
          tbWarn("Cookie 缺登录态(长度 " + cookie.length + "),跳过");
        } else {
          const nc = cookie.replace(/\s/g, " ");
          let old = "";
          try { old = $persistentStore.read(TB_KEY) || ""; } catch (e) { old = ""; }

          // 不同子域（如 acs.m.taobao.com）的 cookie 不带 _m_h5_tk，
          // 这种就保留存储里已有的 _m_h5_tk / _m_h5_tk_enc，别把好数据覆盖掉
          let merged = nc;
          let keptTk = false;
          if (nc.indexOf("_m_h5_tk=") < 0 && old.indexOf("_m_h5_tk=") >= 0) {
            const om = old.match(/_m_h5_tk=([^;]+)/);
            const oe = old.match(/_m_h5_tk_enc=([^;]+)/);
            if (om) { merged = nc + "; _m_h5_tk=" + om[1] + (oe ? "; _m_h5_tk_enc=" + oe[1] : ""); keptTk = true; }
          }
          const hostHit = (url.match(/^https?:\/\/([^\/]+)/) || [])[1] || "";
          try { $persistentStore.write(merged, TB_KEY); } catch (e) { }

          const hasTk = merged.indexOf("_m_h5_tk=") >= 0;
          if (old !== merged) {
            console.log("[INFO] cookie 已保存,长度 " + merged.length + "（来源 " + hostHit + "，" +
              (hasTk ? (keptTk ? "沿用已有 _m_h5_tk" : "含 _m_h5_tk") : "缺 _m_h5_tk，定时任务会自动换") + "）");
            if (hasTk) {
              const tkM = merged.match(/_m_h5_tk=([^;]+)/);
              $notification.post("淘金币", "cookie 获取成功 ✅", "来源 " + hostHit + "\n_m_h5_tk: " + String(tkM[1]).slice(0, 8) + "...");
            } else {
              $notification.post("淘金币", "cookie 已保存", "来源 " + hostHit + " 不含 _m_h5_tk\n定时任务会自动换取，无需担心");
            }
          } else {
            console.log("[INFO] cookie 已存在,无需重复保存");
          }
        }
      }
    } catch (e) {
      tbWarn("保存失败:" + (e.message || e));
    }
    tbDoneOnce();
  })();
} else {
  (async () => {
    try {
      await tbRun();
    } catch (e) {
      console.log("[ERR] 执行失败:" + (e.message || e));
      try { $notification.post(TB_NAME, "脚本异常", String(e.message || e).slice(0, 100)); } catch (e2) { }
    } finally {
      tbDoneOnce();
    }
  })();
}