/*
@name 淘宝闪购（免单+幸运星）
@type cron
@cron 20 9 * * *
@description Loon 版淘宝闪购/饿了么：免单签到 + 抽免单 + 幸运星签到 + 任务打点领奖（不含 P2P 互助）
@usage 持久存储 key: shangou_ck
       格式：备注#Cookie#umt#utdid#eleUa
       多账号用换行分隔；umt/utdid/eleUa 可从 App 抓包 header 拿（x-umt/x-utdid/x-ele-ua）
       缺 umt 时领奖容易被判 RISK_USER，建议补齐

       Loon 配置文件写法（cron 类型才能在「脚本任务」里看到）：
       [Script]
       淘宝闪购 = type=cron, crontab="20 9 * * *", timeout=300, script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/shangou.js
*/
"use strict";

/* ==================== 常量 ==================== */
const VERSION = "v1.0-loon";
const GATEWAY = "waimai-guide.ele.me";
const PRIME_API = "mtop.alsc.user.session.ele.check";
const APP_KEY = "12574478";
const JSV = "2.7.5";
const SUB_VER = "5.0";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36";
const UA_APP = "eleme/60169590 CFNetwork/3896.200.61 Darwin/27.2.0";

const ETMD = {
  bizScene: "ETMD",
  version: "1.10.29",
  collectionId: "2602",
  signQuery: ["mtop.koubei.interactioncenter.sign.component.querysigninfo", "1.0", "alscTE55RJS59KBpKaL4kk"],
  signDo: ["mtop.koubei.interactioncenter.sign.component.recordsignin", "1.1", "alscTE55RJS59KBpKaL4kk"],
  home: ["mtop.alsc.interact.et.md.homepage", "1.0", "alsc6AD8Rni21gsqJ5rceg"],
  draw: ["mtop.ele.growth.fission.client.etmd.et.icondraw", "1.0", "alsc6AD8Rni21gsqJ5rceg"]
};

const LUCKY = {
  bizScene: "interact_center",
  pageVersion: "1.4.34",
  fallbackCollectionId: "3112",
  home: "mtop.alsc.interact.et.interact.center.homepage",
  signInReceive: "mtop.alsc.interact.playapp.signin.component.signinandreceive",
  signInOnly: "mtop.alsc.interact.playapp.signin.component.recordsignin",
  signQuery: "mtop.alsc.interact.playapp.signin.component.querysignin"
};

const TASK = {
  query: "mtop.ele.biz.growth.task.core.querytask",
  receive: "mtop.ele.biz.growth.task.core.receivetask",
  pageview: "mtop.ele.biz.growth.task.event.pageview",
  trigger: "mtop.ele.biz.growth.task.event.trigger",
  prize: "mtop.ele.biz.growth.task.core.receiveprize"
};

const ASAC = {
  SIGNIN: "alsc3Lhy681SA5TT4iLHgL3",
  PRIZE: "alscadOjfleDPawx9zVoT0",
  PAGEVIEW: "alscFS8BNTO6jivYS7XOAM",
  TRIGGER: "2A21607NIIT1ND5C4YXJ6C",
  LOTTERY: "alscdZLQXT9DEAlXvQQOLO",
  MD_DRAW: "alsc6AD8Rni21gsqJ5rceg"
};

const CPN_CODES = [
  "PLAY_NOTICE_CPN", "INTERACT_RESOURCE_CPN", "MORE_MENU_CPN", "STAR_MSG_CONTENT_CPN",
  "PLAY_RESOURCE_CPN", "INTERACT_CENTER_SKIN_COMPONENT", "INTERACT_CENTER_BUBBLE", "INTERACT_CENTER_LOTTERY"
];

const RISK_RE = /FAIL_BIZ_USER_RISK|RISK_USER|USER_RISK|risk_check_error|用户存在风险/;
const ALREADY_RE = /HAS_SIGN_IN|ALREADY|REPEAT|已经签到|已签到|重复助力|SHARER_HAVE_VOTED/;
const isRisk = s => RISK_RE.test(String(s || ""));

const K_CK = "shangou_ck";
const CFG = {
  lat: 39.90923,
  lng: 116.397428,
  cityId: 126,
  ua: UA_APP,
  drawMax: 6,
  tasks: true,
  paceView: [5000, 10000],
  paceTrigger: [3000, 5000],
  paceClaim: [2200, 3100],
  delay: 8
};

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
function pace(pair) {
  const a = (pair || [2000, 3000])[0], b = (pair || [2000, 3000])[1];
  const lo = Math.max(200, Math.min(a, b)), hi = Math.max(lo, Math.max(a, b));
  return sleep(lo + Math.floor(Math.random() * (hi - lo)));
}
function pickNumber() {
  for (let i = 0; i < arguments.length; i++) {
    const n = Number(arguments[i]);
    if (isFinite(n) && n !== 0) return n;
  }
  return 0;
}
const maskUid = v => {
  const s = String(v || "");
  if (!s) return "";
  return s.length <= 5 ? "***" : s.slice(0, 3) + "****" + s.slice(-2);
};

/* ==================== HTTP ==================== */
function callHost(pathname, headers) {
  return new Promise(resolve => {
    $httpClient.get({
      url: "https://" + GATEWAY + pathname,
      headers: headers,
      timeout: 20000
    }, (err, resp, data) => {
      if (err) return resolve({ status: 0, text: "", headers: {}, err: String(err) });
      resolve({
        status: resp ? resp.status : 0,
        text: data || "",
        headers: (resp && resp.headers) || {}
      });
    });
  });
}

/** 从响应头捞 set-cookie（Loon 里可能是字符串或数组，多个用逗号/换行拼在一起） */
function cookieLines(headers) {
  let raw = null;
  for (const k of Object.keys(headers || {})) {
    if (k.toLowerCase() === "set-cookie") { raw = headers[k]; break; }
  }
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  return String(raw).split(/,(?=[^,;]+=)/).map(s => s.trim()).filter(Boolean);
}

/* ==================== mtop 客户端 ==================== */
function Mtop(cookie, opt) {
  this.cookie = String(cookie || "").trim();
  this.lat = Number((opt && opt.lat) || 0);
  this.lng = Number((opt && opt.lng) || 0);
  this.cityId = (opt && opt.cityId) || 0;
  this.umt = (opt && opt.umt) || "";
  this.utdid = (opt && opt.utdid) || "";
  this.eleUa = (opt && opt.eleUa) || "";
  this.ua = (opt && opt.ua) || "";
  this.risky = false;
  this.riskSign = false;
  this.riskClaim = false;
  this.riskDraw = false;
  this.limit405 = false;
  this.dead = false;
  this.requests = 0;
}

Mtop.prototype.get = function (name) {
  const hit = this.cookie.split(";").map(s => s.trim()).filter(s => s.indexOf(name + "=") === 0)[0];
  return hit ? hit.slice(name.length + 1) : "";
};

Mtop.prototype.set = function (name, value) {
  const parts = this.cookie.split(";").map(s => s.trim()).filter(Boolean);
  let hit = -1;
  for (let i = 0; i < parts.length; i++) if (parts[i].split("=")[0] === name) { hit = i; break; }
  if (hit >= 0) parts[hit] = name + "=" + value; else parts.push(name + "=" + value);
  this.cookie = parts.join("; ");
};

Mtop.prototype.tokenOf = function () {
  const tk = this.get("_m_h5_tk");
  return tk ? tk.split("_")[0] : "";
};

Mtop.prototype.headers = function (extra) {
  const h = { cookie: this.cookie, accept: "application/json" };
  if (this.umt) h["x-umt"] = this.umt;
  if (this.utdid) h["x-utdid"] = this.utdid;
  if (this.eleUa) h["x-ele-ua"] = this.eleUa;
  if (extra) for (const k of Object.keys(extra)) h[k] = extra[k];
  return h;
};

Mtop.prototype.absorb = function (headers) {
  const lines = cookieLines(headers);
  for (const line of lines) {
    const pair = String(line).split(";")[0];
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    if (name === "_m_h5_tk" || name === "_m_h5_tk_enc") this.set(name, pair.slice(eq + 1).trim());
  }
};

/** 握手拿用户级 _m_h5_tk（必须走业务接口，公共接口只给游客令牌） */
Mtop.prototype.prime = async function () {
  if (this.tokenOf()) return true;
  const bizPath = "/h5/" + PRIME_API + "/1.0/5.0/?jsv=" + JSV + "&appKey=" + APP_KEY +
    "&t=" + Date.now() + "&sign=0&api=" + PRIME_API + "&v=1.0&type=originaljson&dataType=json&data=%7B%7D";
  const pubPath = "/h5/mtop.common.gettimestamp/1.0/5.0/?jsv=" + JSV + "&appKey=" + APP_KEY +
    "&t=" + Date.now() + "&sign=0&api=mtop.common.gettimestamp&v=1.0&type=originaljson&dataType=json&data=%7B%7D";
  for (let i = 0; i < 3; i++) {
    const r = await callHost(bizPath, this.headers({ "user-agent": this.ua || CFG.ua || UA }));
    this.absorb(r.headers);
    if (this.tokenOf()) return true;
    if (i >= 1) {
      const p = await callHost(pubPath, this.headers({ "user-agent": this.ua || CFG.ua || UA }));
      this.absorb(p.headers);
      if (this.tokenOf()) return true;
    }
    await sleep(500);
  }
  return false;
};

Mtop.prototype.call = async function (api, ver, data, opt) {
  const o = opt || {};
  const payload = typeof data === "string" ? data : JSON.stringify(data);
  let last = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    const t = String(Date.now());
    const sign = md5(this.tokenOf() + "&" + t + "&" + APP_KEY + "&" + payload);
    const qs = [
      "jsv=" + JSV,
      "appKey=" + APP_KEY,
      "t=" + t,
      "sign=" + sign,
      "api=" + api,
      "v=" + ver,
      "type=originaljson",
      "dataType=json",
      "data=" + encodeURIComponent(payload)
    ];
    if (o.aladdin) {
      qs.push("platform=android");
      qs.push("product=eleme");
      qs.push("prodVersion=" + o.aladdin.prodVersion);
      qs.push("ttid=" + encodeURIComponent(o.aladdin.ttid));
      qs.push("locationInfos=" + encodeURIComponent(o.aladdin.locationInfos));
    }
    const pathname = "/h5/" + api + "/" + ver + "/" + SUB_VER + "/?" + qs.join("&");
    const headers = this.headers({ "user-agent": o.ua || this.ua || CFG.ua || UA });
    if (o.asac) headers.asac = o.asac;

    this.requests += 1;
    const res = await callHost(pathname, headers);
    this.absorb(res.headers);

    let body = {};
    try { body = JSON.parse(res.text) || {}; } catch (e) { body = {}; }
    const ret = Array.isArray(body.ret) ? (body.ret[0] || "") : String(body.ret || "");
    last = {
      ok: ret.indexOf("SUCCESS") === 0,
      ret: ret,
      raw: body,
      data: (body.data && body.data.data) || body.data || {}
    };

    if (/SESSION_EXPIRED|NOT_LOGIN|USER_STATUS_ERROR/i.test(ret)) { this.dead = true; return last; }
    if (/TOKEN_EMPTY|TOKEN_EXOIRED|TOKEN_EXPIRED/i.test(ret)) {
      await this.prime().catch(() => {});
      await sleep(400);
      continue;
    }
    const riskHit = isRisk(ret) ||
      (!ALREADY_RE.test(ret) && /RISK_USER|FAIL_BIZ_USER_RISK|USER_RISK/.test(JSON.stringify(last.data).slice(0, 400)));
    if (riskHit) {
      const isSignApi = /signin|sign\.component|signinfo/i.test(api);
      if (isSignApi) this.riskSign = true;
      else if (/receiveprize/i.test(api)) { this.riskClaim = true; this.risky = true; }
      else this.risky = true;
    }
    return last;
  }
  return last || { ok: false, ret: "无响应", data: {}, raw: {} };
};

Mtop.prototype.aladdinOf = function () {
  const loc = JSON.stringify({ lng: this.lng, lat: this.lat });
  return {
    prodVersion: "12.8.8",
    ttid: "android@eleme_android_12.8.8",
    locationInfos: JSON.stringify([loc])
  };
};

Mtop.prototype.locInfo = function () {
  return JSON.stringify([JSON.stringify({ lng: this.lng, lat: this.lat })]);
};

/* ==================== 抽奖奖品解析 ==================== */
function parseDrawPrize(data) {
  const d = data || {};
  const win = d.popupShareWinV2 || {};
  const cards = d.mainCard || d.cardList || [];
  const first = Array.isArray(cards) ? (cards[0] || {}) : {};
  const name = win.prizeName || first.couponName || first.cardName || d.prizeName || "";
  const amount = win.prizeValue || first.amount || first.number || "";
  const type = win.drawResult || first.showStatus || d.cardType || "";
  return {
    name: String(name || "").trim(),
    amount: String(amount || "").trim(),
    type: String(type || "").trim(),
    code: String(d.errorCode || "").trim()
  };
}

/* ==================== 任务引擎 ==================== */
const actionType = task => String((task.actionConfig || {}).actionType || "").toUpperCase();

function stageState(task) {
  const stages = task.missionStageDTOS || [];
  for (let i = 0; i < stages.length; i++) {
    const st = stages[i] || {};
    const sa = st.sourceAction || {};
    const claimable = st.status === "FINISH" && st.rewardStatus !== "SUCCESS" &&
      sa.actionSubtype !== "NO_REWARD" &&
      sa.actionSubSubType !== "REWARD_SEND_AUTO" &&
      sa.actionSubSubType !== "NOTIFY_REACH_STAGE";
    if (claimable) return { index: i, stage: st };
  }
  return null;
}

async function runTaskScene(client, scene, onProgress) {
  const progress = typeof onProgress === "function" ? onProgress : function () {};
  const aladdin = client.aladdinOf();
  const biz = scene.bizScene;
  const body = {
    bizScene: biz,
    accountPlan: "HAVANA_COMMON",
    longitude: client.lng,
    latitude: client.lat,
    locationInfos: client.locInfo(),
    missionCollectionId: scene.collectionId,
    launchChannels: "[]"
  };

  const first = await client.call(TASK.query, "1.0", body, { aladdin, ua: UA });
  if (!first.ok) return { tasks: 0, done: 0, claimed: 0, reward: 0, acts: [], details: [], note: String(first.ret).slice(0, 60) };

  const list = first.data.mlist || [];
  if (!list.length) {
    return { tasks: 0, done: 0, claimed: 0, reward: 0, acts: [], details: [],
      note: "ret=" + String(first.ret).slice(0, 40) + " keys=" + Object.keys(first.data || {}).slice(0, 6).join(",") };
  }

  let acted = 0;
  let limited = 0;
  const acts = [];

  for (const task of list) {
    const type = actionType(task);
    const kv = (task.actionConfig || {}).actionValue || {};

    if (type === "PAGEVIEW") {
      const stageTime = parseInt(kv.pageStageTime, 10);
      const payload = {
        sync: true,
        bizScene: biz,
        accountPlan: "HAVANA_COMMON",
        longitude: client.lng,
        latitude: client.lat,
        locationInfos: client.locInfo(),
        collectionId: task.missionCollectionId,
        missionId: task.missionDefId,
        pageFrom: kv.pageSpm || "",
        actionCode: "PAGEVIEW",
        viewTime: String(isFinite(stageTime) && stageTime > 0 ? stageTime : 15),
        asac: ASAC.PAGEVIEW
      };
      if (task.instanceId) payload.instanceId = task.instanceId;
      const r = await client.call(TASK.pageview, "1.1", payload, { aladdin, asac: ASAC.PAGEVIEW });
      if (r.ok) {
        acted += 1;
        const nm = String(task.name || task.showTitle || task.missionDefId).slice(0, 16);
        acts.push({ name: nm, type: "浏览" });
        progress({ type: "act", name: nm });
      } else if (/405|行为受限/.test(r.ret)) {
        client.limit405 = true;
        limited += 1;
        if (limited >= 20) break;
      } else if (isRisk(r.ret)) {
        client.risky = true;
        limited += 1;
      }
      await pace(CFG.paceView);
      continue;
    }

    if (type === "THIRD") {
      const av = (task.actionConfig || {}).actionValue || {};
      const scenceCode = av.scenceCode || "";
      const finalStage = Number(av.finalStageCount) || 1;
      let bizScene = String(task.missionDefId);
      let done = false;
      for (let k = 0; k < finalStage; k += 1) {
        const now = Date.now();
        const payload = {
          bizScene: bizScene,
          latitude: client.lat,
          longitude: client.lng,
          riskScene: "duobao_external",
          eventType: "THIRD",
          eventSubType: "EVENT_FINISH",
          eventId: now,
          eventIdemPotent: now,
          eventTime: now,
          triggerType: "SYNC",
          collectionId: String(task.missionCollectionId),
          missionId: String(task.missionDefId),
          missionXId: task.missionXId || "",
          accountPlan: "HAVANA_COMMON",
          locationInfos: client.locInfo()
        };
        const r = await client.call(TASK.trigger, "1.1", payload, { aladdin, asac: ASAC.TRIGGER });
        if (/417/.test(String(r.ret || "")) && scenceCode && bizScene !== scenceCode) {
          bizScene = scenceCode;
          k -= 1;
          await sleep(2000);
          continue;
        }
        if (r.ok) done = true;
        else if (/405|行为受限/.test(r.ret)) break;
        else if (isRisk(r.ret)) { client.risky = true; break; }
        await pace(CFG.paceTrigger);
      }
      if (done) {
        acted += 1;
        const nm = String(task.name || task.showTitle || task.missionDefId).slice(0, 16);
        acts.push({ name: nm, type: "互动" });
        progress({ type: "act", name: nm, sub: "互动" });
      }
    }
  }

  // 服务端状态异步落库，等一会儿再查
  await sleep(2500);

  let claimed = 0, rewardTotal = 0, blocked = 0;
  const details = [];
  const second = await client.call(TASK.query, "1.0", body, { aladdin, ua: UA });
  const fresh = (second.data && second.data.mlist) || [];
  for (const task of fresh) {
    const hit = stageState(task);
    if (!hit) continue;
    const st = hit.stage;
    const payload = {
      missionCollectionId: task.missionCollectionId,
      missionId: task.missionDefId,
      missionXId: task.missionXId,
      extInfo: JSON.stringify({ triggerScene: "MISSION_LIST" }),
      asac: ASAC.PRIZE,
      bizScene: biz,
      accountPlan: "HAVANA_COMMON",
      latitude: client.lat,
      longitude: client.lng,
      locationInfos: client.locInfo()
    };
    if (task.instanceId) payload.instanceId = task.instanceId;
    if (st.stageCount) payload.count = st.stageCount;
    if (st.stageSum) payload.sum = st.stageSum;

    const r = await client.call(TASK.prize, "1.0", payload, { aladdin, asac: ASAC.PRIZE });
    if (r.ok) {
      claimed += 1;
      const stars = (st.rewards || []).reduce((n, it) => n + pickNumber(it.value), 0);
      rewardTotal += stars;
      details.push({ name: String(task.name || task.showTitle || task.missionDefId).slice(0, 18), stars });
      progress({ type: "claim", name: details[details.length - 1].name, stars });
    } else if (isRisk(JSON.stringify(r.data))) {
      client.riskClaim = true;
      blocked += 1;
    }
    await pace(CFG.paceClaim);
  }

  return { tasks: list.length, done: acted, claimed, reward: rewardTotal, details, acts, blocked };
}

/* ==================== 单账号主流程 ==================== */
async function runAccount(acc) {
  const c = acc.client;
  const N = [];
  const log = s => console.log("[" + acc.alias + "] " + s);

  await c.prime();

  /* --- 免单签到 --- */
  const mdSign = await c.call(ETMD.signQuery[0], ETMD.signQuery[1], {
    bizScene: ETMD.bizScene, latitude: c.lat, longitude: c.lng
  }, { asac: ETMD.signQuery[2] });

  if (c.dead) {
    log("[失败] Cookie 已失效：" + String(mdSign.ret).slice(0, 30));
    N.push("❌ Cookie 已失效，请更新 shangou_ck");
    return { N, risky: false };
  }

  const signData = (mdSign.data && mdSign.data.data) || mdSign.data || {};
  let signText = "";
  if (!mdSign.ok) {
    signText = "查询失败 " + String(mdSign.ret).slice(0, 40);
  } else if (signData.signIn) {
    const cycle = pickNumber((signData.extInfo || {}).signInCycleDays, 5);
    const dayIdx = pickNumber(signData.index, 1);
    const total = pickNumber((signData.extInfo || {}).signInTotalreward, 0);
    signText = "今日已签到（连签第 " + dayIdx + "/" + cycle + " 天" + (total ? "，本轮累计 " + total + " 次" : "") + "）";
  } else {
    const rs = await c.call(ETMD.signDo[0], ETMD.signDo[1], {
      bizScene: ETMD.bizScene, latitude: c.lat, longitude: c.lng
    }, { asac: ETMD.signDo[2] });
    const rsData = (rs.data && rs.data.data) || rs.data || {};
    if (rs.ok) {
      const cycle = pickNumber((signData.extInfo || {}).signInCycleDays, 5);
      const dayIdx = pickNumber(signData.index, 1);
      const gain = pickNumber((signData.extInfo || {}).remainToBounty, 1);
      const total = pickNumber((signData.extInfo || {}).signInTotalreward, 0);
      signText = "签到成功：连签第 " + dayIdx + "/" + cycle + " 天，今日 +" + gain + " 次机会" + (total ? "（累计 " + total + " 次）" : "");
    } else if (ALREADY_RE.test(JSON.stringify(rsData) + rs.ret)) {
      signText = "今日已签到";
    } else if (isRisk(JSON.stringify(rsData) + " " + rs.ret)) {
      signText = "签到被拦（" + String(rsData.errorMsg || rs.ret).slice(0, 24) + "），下轮重试";
    } else {
      signText = "签到失败 " + String(rsData.errorMsg || rs.ret).slice(0, 30);
    }
  }
  log("免单签到：" + signText);
  N.push("🎯 " + signText);

  /* --- 抽免单 --- */
  const home = await c.call(ETMD.home[0], ETMD.home[1], {
    bizScene: ETMD.bizScene, version: ETMD.version, latitude: c.lat, longitude: c.lng
  }, { asac: ETMD.home[2] });
  const homeData = (home.data && home.data.data) || home.data || {};
  const mainPage = (homeData.mainPage && homeData.mainPage.data) || {};
  const collectionId = mainPage.missionCollectionId || ETMD.collectionId;
  const homeText = JSON.stringify(mainPage || {});
  const chanceHit = /可抽(\d+)次/.exec(homeText) || /当前还有(\d+)次/.exec(homeText) ||
    /还有(\d+)次/.exec(homeText) || /(\d+)次抽奖机会/.exec(homeText);
  const chances = chanceHit ? Number(chanceHit[1]) : 0;

  let draws = 0;
  let drawNote = mainPage.mainCardTips || "无提示";
  const won = [];
  const drawPayload = () => ({
    bizScene: ETMD.bizScene, version: ETMD.version,
    latitude: c.lat, longitude: c.lng,
    cityId: c.cityId, districtId: 0, provinceId: 0, token: ""
  });

  if (chances > 0) {
    for (let i = 0; i < CFG.drawMax; i++) {
      const r = await c.call(ETMD.draw[0], ETMD.draw[1], drawPayload(), { asac: ETMD.draw[2] });
      const d = (r.data && r.data.data) || r.data || {};
      if (r.ok && !d.errorCode) {
        draws += 1;
        const prize = parseDrawPrize(d);
        const label = prize.name ? prize.name + (prize.amount ? " ×" + prize.amount : "") : "已抽（未回奖品名）";
        won.push(label);
        log("  第 " + draws + " 次：" + label);
        await sleep(900 + Math.floor(Math.random() * 600));
        continue;
      }
      const code = String(d.errorCode || "");
      drawNote = code === "25" ? "抽奖机会已用尽"
        : code === "23" ? "今日免单券已抽完"
        : /抽完|NO_COUPON_LEFT/.test(JSON.stringify(d)) ? "今日免单券已抽完"
        : (d.errorMsg || code || r.ret);
      if (isRisk(JSON.stringify(d))) c.riskDraw = true;
      break;
    }
  } else {
    // 机会为 0 也探一次，拿服务端真实原因
    const probe = await c.call(ETMD.draw[0], ETMD.draw[1], drawPayload(), { asac: ETMD.draw[2] });
    const pd = (probe.data && probe.data.data) || probe.data || {};
    const code = String(pd.errorCode || "");
    drawNote = code === "25" ? "服务端：机会不足(25)"
      : code === "23" ? "服务端：今日券池已抽完(23)"
      : (pd.errorMsg || code || drawNote);
  }
  log("免单抽奖：" + (draws > 0 ? "共抽 " + draws + " 次｜" + drawNote : (chances > 0 ? "机会 " + chances + " 次未成：" + drawNote : "今日 0 次机会（" + drawNote + "）")));
  N.push("🎫 免单抽奖 " + (draws > 0 ? draws + " 次" + (won.length ? "：" + won.join("、") : "") : "0 次（" + String(drawNote).slice(0, 16) + "）"));

  /* --- 幸运星 --- */
  const luckyHome = await c.call(LUCKY.home, "1.0", {
    bizScene: LUCKY.bizScene, version: LUCKY.pageVersion,
    latitude: c.lat, longitude: c.lng, cpnCodes: JSON.stringify(CPN_CODES)
  });
  const lh = (luckyHome.data && luckyHome.data.data) || luckyHome.data || {};
  const starBegin = Number((((lh.property || {}).data || {}).STAR || {}).amount || 0);

  const sq = await c.call(LUCKY.signQuery, "1.0", {
    bizScene: LUCKY.bizScene, latitude: c.lat, longitude: c.lng
  }, { asac: ASAC.PAGEVIEW });
  const sqData = sq.data || {};
  const signModule = Object.keys(sqData).length ? { success: true, data: sqData } : (lh.signIn || {});
  const sd = signModule.data || {};
  const signPayload = (sd.signInQueryPrizeDTOS || []).filter(x => x && x.today)[0] || {};
  const strategy = sd.signInRewardStrategy || "";
  const copyId = (sd.extInfo || {}).copyId || ((signPayload.extInfo || {}).copyId) || "";
  const award = ((signPayload.extInfo || {}).stageAward || [])[0] || {};
  let luckySign = "今日无签到模块";

  if (signModule.success === false) {
    const errCode = String(signModule.errorCode || "");
    if (!c.riskSign && copyId && /SIGN_IN_QUERY_FAILED|SYSTEM|UNKNOWN/i.test(errCode)) {
      const r = await c.call(LUCKY.signInOnly, "1.0", {
        bizScene: LUCKY.bizScene, latitude: c.lat, longitude: c.lng, copyId
      }, { asac: ASAC.SIGNIN });
      const d = (r.data && r.data.data) || r.data || {};
      const msg = [d.errorMsg, d.errorCode, r.ret].filter(Boolean).join(" | ");
      if (r.ok) {
        const sum = (d.rewards || []).reduce((n, it) => n + pickNumber(it.equityValue, it.prizeValue, it.value), 0);
        luckySign = "签到成功（兜底直连）：今日 +" + sum + " 星";
      } else if (/ALREADY|已签到|HAS_SIGN/i.test(msg)) luckySign = "今日已签到";
      else luckySign = "签到未成 " + msg.slice(0, 26);
    } else {
      luckySign = copyId ? "签到组件查询失败，跳过" : "签到组件查询失败（无 copyId）";
    }
  } else if (signPayload.signIn) {
    const dayIdx = pickNumber(signPayload.dayNo, 1);
    const cycle = pickNumber((sd.extInfo || {}).signInCycleDays, 0);
    const gotValue = (((signPayload.extInfo || {}).stageAward || [])[0] || {}).value || "";
    luckySign = "今日已签到（连签第 " + dayIdx + " 天" + (cycle > 1 ? "，周期 " + cycle + " 天" : "") +
      (gotValue ? "，今日奖励 " + gotValue + " 星" : "") + "）";
  } else if (!c.riskSign && copyId) {
    const payload = { bizScene: LUCKY.bizScene, latitude: c.lat, longitude: c.lng, copyId };
    ["actCode", "sceneCode", "prizeMark", "signInDay"].forEach(k => {
      if (award[k] !== undefined && award[k] !== "") payload[k] = award[k];
    });
    const order = strategy === "SIGNIN_AND_RECEIVE"
      ? [LUCKY.signInReceive, LUCKY.signInOnly]
      : [LUCKY.signInOnly, LUCKY.signInReceive];
    let lastMsg = "";
    for (const api of order) {
      const r = await c.call(api, "1.0", payload, { asac: ASAC.SIGNIN });
      const d = (r.data && r.data.data) || r.data || {};
      if (r.ok) {
        const sum = (d.rewards || []).reduce((n, it) => n + pickNumber(it.equityValue, it.prizeValue, it.value), 0);
        const dayIdx = pickNumber(signPayload.dayNo, d.signInIndex, 1);
        const cycle = pickNumber((sd.extInfo || {}).signInCycleDays, 0);
        luckySign = "签到成功：连签第 " + dayIdx + " 天" + (cycle > 1 ? "（周期 " + cycle + " 天）" : "") + "，今日 +" + sum + " 星";
        break;
      }
      lastMsg = [d.errorMsg, d.errorCode, r.ret].filter(Boolean).join(" | ");
      if (/ALREADY|已签到|REPEAT|HAS_SIGN/i.test(lastMsg)) { luckySign = "今日已签到"; break; }
      if (isRisk(lastMsg)) { luckySign = "签到被拦（" + lastMsg.slice(0, 20) + "），下轮重试"; break; }
      if (/REWARD_MODE|不支持独立领奖|ILLEGAL_ARGUMENT/i.test(lastMsg)) continue;
      luckySign = "签到未成 " + lastMsg.slice(0, 26);
      break;
    }
    if (luckySign === "今日无签到模块") luckySign = "签到未成 " + lastMsg.slice(0, 26);
  }
  log("幸运星签到：" + luckySign);
  N.push("⭐ " + luckySign);

  /* --- 任务 --- */
  if (CFG.tasks) {
    const cid = (((lh.resource || {}).data || {}).INTERACT_RESOURCE_CPN || [])[0];
    const luckyCollection = (cid && cid.missionCollectionId) || LUCKY.fallbackCollectionId;
    const onProg = e => {
      if (e.type === "act") console.log("[" + acc.alias + "]   打点 " + e.name + (e.sub ? "（" + e.sub + "）" : ""));
      else if (e.type === "claim") console.log("[" + acc.alias + "]   领奖 " + e.name + (e.stars ? " +" + e.stars + " 星" : ""));
    };
    const r1 = await runTaskScene(c, { bizScene: LUCKY.bizScene, collectionId: luckyCollection }, onProg);
    await sleep(900);
    const r2 = await runTaskScene(c, { bizScene: ETMD.bizScene, collectionId }, onProg);

    const lg = (r1.details || []).filter(x => x && x.stars > 0).sort((a, b) => b.stars - a.stars);
    const mg = (r2.details || []).filter(x => x && x.stars > 0);
    log("任务：幸运星 完成 " + (r1.acts || []).length + " / 领 " + r1.claimed + "；免单 完成 " + (r2.acts || []).length + " / 领 " + r2.claimed);
    N.push("📋 任务 幸运星 " + r1.claimed + " 项" + (r1.reward ? "（+" + r1.reward + " 星）" : "") +
      "｜免单 " + r2.claimed + " 项" +
      ((r1.blocked + r2.blocked) ? "｜领奖被拦 " + (r1.blocked + r2.blocked) : "") +
      (c.limit405 ? "｜打点限流" : ""));
    if (lg.length) N.push("⭐ 幸运星到账：" + lg.slice(0, 4).map(x => x.name + " +" + x.stars).join("、"));
    if (mg.length) N.push("🎫 免单卡：" + mg.slice(0, 4).map(x => x.name + " ×" + x.stars).join("、"));
  }

  /* --- 收尾 --- */
  const after = await c.call(LUCKY.home, "1.0", {
    bizScene: LUCKY.bizScene, version: LUCKY.pageVersion,
    latitude: c.lat, longitude: c.lng, cpnCodes: JSON.stringify(CPN_CODES)
  });
  const lh2 = (after.data && after.data.data) || after.data || {};
  const starEnd = Number((((lh2.property || {}).data || {}).STAR || {}).amount || starBegin) || starBegin;
  log("幸运星余额 " + starEnd + (starEnd >= starBegin ? "（+" + (starEnd - starBegin) + "）" : ""));
  N.push("💰 幸运星 " + starBegin + " → " + starEnd + (starEnd !== starBegin ? "（" + (starEnd > starBegin ? "+" : "") + (starEnd - starBegin) + "）" : ""));

  return { N, risky: c.risky };
}

/* ==================== 账号解析 ==================== */
function parseAccounts() {
  const raw = String($persistentStore.read(K_CK) || "").trim();
  if (!raw) return [];
  return raw.split(/[\n\r]+/).map(s => s.trim()).filter(Boolean).map((line, idx) => {
    const p = line.split("#");
    if (p.length < 2) { console.log("[跳过] 第" + (idx + 1) + "行格式错误（需要 备注#Cookie#umt#utdid#eleUa）"); return null; }
    const alias = (p[0] || "").trim();
    const cookie = (p[1] || "").trim();
    if (!cookie) { console.log("[跳过] " + alias + " 的 Cookie 为空"); return null; }
    const unb = /unb=(\d+)/.exec(cookie);
    return {
      alias: alias || maskUid(unb ? unb[1] : "") || ("账号" + (idx + 1)),
      client: new Mtop(cookie, {
        lat: CFG.lat, lng: CFG.lng, cityId: CFG.cityId,
        umt: (p[2] || "").trim(),
        utdid: (p[3] || "").trim(),
        eleUa: (p[4] || "").trim(),
        ua: CFG.ua
      })
    };
  }).filter(Boolean);
}

/* ==================== 入口 ==================== */
(async () => {
  const accs = parseAccounts();
  console.log("淘宝闪购(Loon) " + VERSION + " · " + accs.length + " 个账号");
  if (!accs.length) {
    $notification.post("淘宝闪购", "⚠️ 未配置 Cookie",
      "持久存储 key: shangou_ck\n格式：备注#Cookie#umt#utdid#eleUa\n多账号换行分隔");
    $done(); return;
  }

  const blocks = [];
  for (let i = 0; i < accs.length; i++) {
    try {
      const r = await runAccount(accs[i]);
      if (r.N.length) blocks.push("👤 " + accs[i].alias + "\n" + r.N.join("\n"));
    } catch (e) {
      console.log("[异常] " + accs[i].alias + "：" + (e && e.message));
      blocks.push("👤 " + accs[i].alias + "\n💥 异常：" + (e && e.message));
    }
    if (i < accs.length - 1) await sleep(CFG.delay * 1000);
  }

  const head = "📊 " + accs.length + " 个账号";
  const body = [head, "", blocks.join("\n\n"), "", "⏰ 排程：cron 20 9 * * *"].join("\n");
  console.log("\n" + body);
  $notification.post("🛒 淘宝闪购 · 每日任务", "📋执行报告", body);
  $done();
})().catch(e => {
  console.log("FATAL " + (e && e.message));
  $notification.post("🛒 淘宝闪购", "💥 异常", String(e && e.message));
  $done();
});