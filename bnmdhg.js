/*
 * 巴奴毛肚火锅 · 自然农场（每日照料 / 能量）—— Loon 版 v6
 * 逆向依据：94_1797417727606.har（farm.binguo.me / bn-farm.binguo.me）
 *          95_/96_ HAR 中的 bps.banu.cn 明文埋点事件流
 * 适配：lyaxjt0420  2026-12-16
 *
 * 接口要点：
 *   POST /api/farm/user/login        body=明文JSON{member_id,unionid,pid,source}
 *                                    → data.token(64位hex) + data.oid(农场订单ID) + data.uid
 *   GET  /api/farm/order/status?id=<oid>   ← 必须带 id，缺了会报 "id" 是必需的
 *   POST /api/farm/order/daily       body={id:<oid>,type:1,act:1~4}  每 act 冷却 3 小时
 *   鉴权：请求头 authorization: <token>
 *
 * v6 变更：
 *   1. 修 status 必须带 ?id=<oid>（v5 没带，导致 "id" 是必需的）
 *   2. CK 结构升级为 {token,oid,mid,unionid,name}，按 member_id 去重
 *      （每次 login 都会签发新 token，按 token 去重会把同一账号存成多个）
 *   3. 账号名改用 member_id / oid 脱敏显示，不再显示 token 片段
 *   4. token 失效时用 member_id+unionid 自动换新 token 重试一次
 *   5. 无 oid 的陈旧 CK 自动清理，避免每次跑都失败
 *
 * Loon 填写（脚本类型：请求）：
 *   条件：URL 正则匹配 ~=  ^https:\/\/bps\.banu\.cn\/api\/event
 *   Flag i 勾选 / 需要 Body 开 / 二进制 Body 关 / 超时 20
 *   标签：巴奴毛豆火锅抓取   脚本文件名：bnmdhg.js
 *   定时脚本：0 * / 3 * * *（每 3 小时，与 cold=10800 对齐；无空格）
 *             写成 0 0,3,6,9,12,15,18,21 * * * 也可以
 *             标签：巴奴农场每日照料（共用同一份脚本）
 *   MITM 主机名：bps.banu.cn, farm.binguo.me, bn-farm.binguo.me
 */

const BN_NAME = "巴奴自然农场";
const BN_CK_KEY = "binguo_farm_ck";
const BN_UID_KEY = "binguo_farm_uid";
const BN_HOST = "https://farm.binguo.me";
const BN_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_5_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.44(0x18002c2c) NetType/WIFI Language/zh_CN";
const BN_REFERER = "https://bn-farm.binguo.me/";
const BN_TIMEOUT = 20000;
const BN_MAX_ACCOUNTS = 20;
const BN_COLD = 10800;        // 每个照料动作的冷却：3 小时（HAR 里 cold:10800）
const BN_WAIT_MAX = 90;       // 冷却只差 90 秒以内就等它到期，避免整轮被跳过
const BN_SILENT_IDLE = true;  // 全部冷却中（什么都没做）时不弹通知，只写日志

let BN_FINISHED = false;

function bnDoneOnce() {
  if (BN_FINISHED) return;
  BN_FINISHED = true;
  try { $done(); } catch (e) { }
}

function bnLog(msg) { console.log("[INFO] " + msg); }
function bnWarn(msg) { console.log("[WARN] " + msg); }

function bnMask(v) {
  const s = String(v || "").trim();
  if (!s) return "未知账号";
  if (/^\d{11}$/.test(s)) return s.slice(0, 3) + "******" + s.slice(9);
  if (s.length > 8) return s.slice(0, 4) + "****" + s.slice(-3);
  return s;
}

function bnHeader(headers, name) {
  const lower = String(name).toLowerCase();
  const keys = Object.keys(headers || {});
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === lower) return String(headers[keys[i]] || "");
  }
  return "";
}

// 仅用于 body 的 base64 编解码（内容都是 ASCII 的 id/数字，安全）
const BN_B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function bnB64Encode(str) {
  const s = String(str);
  let out = "";
  for (let i = 0; i < s.length; i += 3) {
    const c1 = s.charCodeAt(i);
    const c2 = i + 1 < s.length ? s.charCodeAt(i + 1) : NaN;
    const c3 = i + 2 < s.length ? s.charCodeAt(i + 2) : NaN;
    out += BN_B64.charAt(c1 >> 2);
    out += BN_B64.charAt(((c1 & 3) << 4) | (isNaN(c2) ? 0 : c2 >> 4));
    out += isNaN(c2) ? "=" : BN_B64.charAt(((c2 & 15) << 2) | (isNaN(c3) ? 0 : c3 >> 6));
    out += isNaN(c3) ? "=" : BN_B64.charAt(c3 & 63);
  }
  return out;
}

function bnB64Decode(str) {
  const s = String(str || "").replace(/[\s\r\n]/g, "");
  const bytes = [];
  for (let i = 0; i < s.length; i += 4) {
    const c1 = BN_B64.indexOf(s.charAt(i));
    const c2 = BN_B64.indexOf(s.charAt(i + 1));
    const c3 = BN_B64.indexOf(s.charAt(i + 2));
    const c4 = BN_B64.indexOf(s.charAt(i + 3));
    if (c1 < 0 || c2 < 0) break;
    bytes.push((c1 << 2) | (c2 >> 4));
    if (c3 >= 0) bytes.push(((c2 & 15) << 4) | (c3 >> 2));
    if (c4 >= 0) bytes.push(((c3 & 3) << 6) | c4);
  }
  let out = "", i = 0;
  while (i < bytes.length) {
    const b = bytes[i++];
    if (b < 0x80) out += String.fromCharCode(b);
    else if (b >= 0xc0 && b < 0xe0 && i < bytes.length) out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i++] & 0x3f));
    else if (b >= 0xe0 && b < 0xf0 && i + 1 < bytes.length) out += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f));
    else if (b >= 0xf0 && i + 2 < bytes.length) {
      const cp = ((b & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
      const v = cp - 0x10000;
      out += String.fromCharCode(0xd800 + (v >> 10), 0xdc00 + (v & 0x3ff));
    }
  }
  return out;
}

function bnHttp(method, path, payload, token, timeoutMs) {
  return new Promise((resolve, reject) => {
    const headers = {
      "Accept": "application/json, text/plain, */*",
      "Content-Type": "application/json",
      "User-Agent": BN_UA,
      "Referer": BN_REFERER,
      "Origin": "https://bn-farm.binguo.me"
    };
    if (token) headers["authorization"] = token;
    const opt = { url: BN_HOST + path, headers: headers };
    if (payload !== undefined && payload !== null) opt.body = JSON.stringify(payload);
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error("请求超时 " + Math.round((timeoutMs || BN_TIMEOUT) / 1000) + "s"));
    }, timeoutMs || BN_TIMEOUT);
    const cb = (err, resp, body) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) return reject(new Error(String(err)));
      let json = null;
      try { json = JSON.parse(body || "{}"); } catch (e) { json = null; }
      resolve({ status: Number((resp && (resp.status || resp.statusCode)) || 0), json: json, raw: String(body || "") });
    };
    try {
      if (String(method).toUpperCase() === "POST") $httpClient.post(opt, cb);
      else $httpClient.get(opt, cb);
    } catch (e) {
      if (!settled) { settled = true; clearTimeout(timer); reject(new Error(String(e))); }
    }
  });
}

// ---------- 账号存储 ----------

function bnLoadAccounts() {
  let raw = "";
  try { raw = $persistentStore.read(BN_CK_KEY) || ""; } catch (e) { raw = ""; }
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) return arr.filter(x => x && x.token);
  } catch (e) { }
  // 兼容手工填写：token@token 或换行
  return String(raw).split(/[@\n\r]+/).map(t => t.trim()).filter(t => t).map(t => ({ token: t }));
}

function bnSaveAccounts(list) {
  const uniq = [];
  const index = {};
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!a || !a.token) continue;
    const key = (a.mid ? "m:" + a.mid : (a.oid ? "o:" + a.oid : "t:" + a.token));
    if (index[key] !== undefined) {
      uniq[index[key]] = a;   // 同一账号后写覆盖前写
      continue;
    }
    index[key] = uniq.length;
    uniq.push(a);
  }
  const keep = uniq.slice(-BN_MAX_ACCOUNTS);
  try { $persistentStore.write(JSON.stringify(keep), BN_CK_KEY); } catch (e) { }
  return keep;
}

function bnAccKey(a) {
  if (!a) return "";
  if (a.mid) return "m:" + a.mid;
  if (a.oid) return "o:" + a.oid;
  return "t:" + a.token;
}

function bnAccName(a) {
  if (!a) return "未知账号";
  if (a.name) return a.name;
  if (a.mid) return bnMask(a.mid);
  if (a.oid) return bnMask(a.oid);
  return bnMask(a.token);
}

// 保存/更新单个账号（按 member_id 优先去重）
function bnUpsert(acc) {
  const list = bnLoadAccounts();
  const key = bnAccKey(acc);
  let hit = -1;
  for (let i = 0; i < list.length; i++) {
    if (bnAccKey(list[i]) === key) { hit = i; break; }
    // 老数据没有 mid 时，用 token / oid 兜底匹配
    if (acc.mid && list[i].mid === acc.mid) { hit = i; break; }
    if (acc.oid && list[i].oid === acc.oid) { hit = i; break; }
    if (list[i].token === acc.token) { hit = i; break; }
  }
  if (hit >= 0) list[hit] = Object.assign({}, list[hit], acc);
  else list.push(acc);
  return bnSaveAccounts(list);
}

function bnRemoveByKey(key) {
  const list = bnLoadAccounts().filter(a => bnAccKey(a) !== key);
  bnSaveAccounts(list);
}

// ---------- 抓取侧 ----------

// 从事件体里挖 member_id / unionid（兼容正文、base64、再套一层的 base64）
function bnPickIdentity(txt) {
  const idRe = /\\?"(?:member_id|memberId|memberid|memberID)\\?"\s*:\s*\\?"([A-Za-z0-9_\-]{6,})/;
  const unRe = /\\?"unionid\\?"\s*:\s*\\?"([A-Za-z0-9_\-]{10,})/;
  let m = idRe.exec(txt);
  if (m) return { id: m[1], unionid: (unRe.exec(txt) || [])[1] || "" };
  const inner = /"body"\s*:\s*"([A-Za-z0-9+\/=\-_]{40,})"/.exec(txt);
  if (inner) {
    let t2 = "";
    try { t2 = bnB64Decode(inner[1]); } catch (e) { t2 = ""; }
    if (t2) {
      const m2 = idRe.exec(t2);
      if (m2) return { id: m2[1], unionid: (unRe.exec(t2) || [])[1] || "" };
    }
  }
  return { id: "", unionid: "" };
}

// 登录：member_id + unionid → {token, oid, uid, nickname}
function bnLoginRaw(memberId, unionid) {
  return bnHttp("POST", "/api/farm/user/login", {
    member_id: memberId,
    unionid: unionid || "",
    pid: "",
    source: ""
  }, null).then(res => {
    const j = res.json || {};
    if (Number(j.code) !== 1000 || !j.data || !j.data.token) {
      const msg = (j && (j.message || j.msg)) || ("HTTP " + res.status + " " + String(res.raw || "").slice(0, 120));
      return { err: msg };
    }
    return {
      token: String(j.data.token),
      oid: String(j.data.oid || ""),
      uid: String(j.data.uid || j.data._id || ""),
      mid: String(j.data.member_id || memberId || ""),
      unionid: String(j.data.unionid || unionid || ""),
      name: j.data.nickname || ""
    };
  });
}

// 换 token 并落库（抓取分支 / Cron 补 oid 共用）
function bnLoginAndSave(memberId, unionid) {
  return bnLoginRaw(memberId, unionid).then(d => {
    if (d.err) {
      bnWarn("[" + bnMask(memberId) + "] 换 token 失败:" + d.err);
      return null;
    }
    const saved = bnUpsert({
      token: d.token,
      oid: d.oid,
      mid: d.mid,
      unionid: d.unionid,
      name: d.name,
      at: Date.now()
    });
    bnLog("[" + bnMask(d.mid) + "] CK 已保存,当前共 " + saved.length + " 个账号");
    return saved;
  });
}

function bnNotify(sub, body) {
  try { $notification.post(BN_NAME, String(sub || ""), String(body || "")); } catch (e) { }
}

function bnCode(res) {
  return res && res.json ? Number(res.json.code) : 0;
}

function bnAuthExpired(res) {
  if (!res) return false;
  if (res.status === 401 || res.status === 403) return true;
  const j = res.json || {};
  const msg = String(j.message || "") + String(j.msg || "");
  return /token|令牌|授权|失效|过期|unauthor|登录|登陆/i.test(msg);
}

function bnFmtHours(sec) {
  const s = Number(sec || 0);
  if (s <= 0) return "已就绪";
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return (h > 0 ? h + "小时" : "") + (m > 0 ? m + "分" : "");
}

// ---------- 运行侧 ----------

function bnStatus(acc) {
  return bnHttp("GET", "/api/farm/order/status?id=" + encodeURIComponent(acc.oid), null, acc.token);
}

function bnSleep(ms) { return new Promise(done => setTimeout(done, ms)); }

function bnPickActs(data) {
  const actsObj = (data && data.acts) || {};
  return Object.keys(actsObj).map(k => actsObj[k]).filter(a => a && a.val !== undefined);
}

async function bnRunAccount(acc) {
  const r = { ok: true, skip: false, name: bnAccName(acc), lines: [], tags: [], acts: 0, diff: 0 };

  // 没有 oid（老版本抓到的纯 token）→ 用 member_id 重新登录补全
  if (!acc.oid) {
    if (acc.mid) {
      const d = await bnLoginRaw(acc.mid, acc.unionid || "");
      if (d.err) {
        r.ok = false;
        r.reason = "CK 缺订单ID且换 token 失败:" + d.err;
        return r;
      }
      Object.assign(acc, { token: d.token, oid: d.oid, mid: d.mid, unionid: d.unionid, name: d.name });
      bnUpsert(acc);
      bnLog("[" + r.name + "] 已补全订单ID");
    } else {
      r.ok = false;
      r.reason = "CK 缺少订单ID";
      return r;
    }
  }

  let st = await bnStatus(acc);
  // token 失效 → 用 member_id 重登一次
  if (bnAuthExpired(st) && acc.mid) {
    const d = await bnLoginRaw(acc.mid, acc.unionid || "");
    if (!d.err) {
      Object.assign(acc, { token: d.token, oid: d.oid || acc.oid, mid: d.mid, unionid: d.unionid, name: d.name });
      bnUpsert(acc);
      bnLog("[" + r.name + "] CK 已过期,已自动换新");
      st = await bnStatus(acc);
    }
  }
  if (!st.json || bnCode(st) !== 1000) {
    r.ok = false;
    r.reason = "状态查询失败：" + ((st.json && (st.json.message || st.json.msg)) || ("HTTP " + st.status));
    return r;
  }

  let data = st.json.data || {};
  let order = data.order || {};
  if (order._id && order._id !== acc.oid) {
    acc.oid = order._id;
    bnUpsert(acc);
  }
  const oid = acc.oid;
  const energyBefore = Number(order.val || 0);
  bnLog("[" + r.name + "] 能量:" + energyBefore + " (" + (order.level_name || "未知阶段") + ")");

  // acts: task_1..task_4  {name,val,cold,lock}  cold=10800(3小时), lock=剩余冷却秒
  let acts = bnPickActs(data);
  let ready = acts.filter(a => Number(a.lock || 0) <= 0);

  // 冷却只剩几秒（cron 触发时刻的抖动）→ 等它到期再查一次，避免整轮被白白跳过
  if (!ready.length) {
    const soon = acts.filter(a => Number(a.lock || 0) > 0 && Number(a.lock || 0) <= BN_WAIT_MAX);
    if (soon.length) {
      const waitSec = Math.min.apply(null, soon.map(a => Number(a.lock || 0))) + 3;
      bnLog("[" + r.name + "] 照料:差 " + Math.ceil(waitSec) + " 秒到期,稍等后就绪");
      await bnSleep(waitSec * 1000);
      const stW = await bnStatus(acc);
      if (bnCode(stW) === 1000) {
        data = stW.json.data || {};
        order = data.order || {};
        acts = bnPickActs(data);
        ready = acts.filter(a => Number(a.lock || 0) <= 0);
      }
    }
  }
  ready.sort((a, b) => Number(a.val) - Number(b.val));

  if (!ready.length) {
    const minLock = acts.reduce((m, a) => Math.min(m, Number(a.lock || 0)), 999999);
    bnLog("[" + r.name + "] 照料:全部冷却中,最快 " + bnFmtHours(minLock) + "后可再做");
    r.idle = true;
    r.tags.push("全部冷却中");
  } else {
    for (let i = 0; i < ready.length; i++) {
      const a = ready[i];
      let res;
      try {
        res = await bnHttp("POST", "/api/farm/order/daily", { id: oid, type: 1, act: Number(a.val) }, acc.token);
      } catch (e) {
        bnWarn("[" + r.name + "] " + (a.name || "照料") + " 请求失败:" + (e.message || e));
        continue;
      }
      if (bnCode(res) === 1000) {
        r.acts++;
        bnLog("[" + r.name + "] " + (a.name || "照料") + ":成功");
        r.tags.push(a.name || "照料");
      } else {
        const msg = (res.json && (res.json.message || res.json.msg)) || ("HTTP " + res.status);
        bnLog("[" + r.name + "] " + (a.name || "照料") + ":失败(" + msg + ")");
        if (bnAuthExpired(res)) { r.ok = false; r.reason = "CK 已失效"; return r; }
      }
      await new Promise(done => setTimeout(done, 1200 + Math.floor(Math.random() * 800)));
    }
  }

  // 复查能量
  try {
    const st2 = await bnStatus(acc);
    if (bnCode(st2) === 1000) {
      const o2 = (st2.json.data || {}).order || {};
      const energyAfter = Number(o2.val || energyBefore);
      r.diff = energyAfter - energyBefore;
      bnLog("[" + r.name + "] 能量:" + energyAfter + (r.diff ? " (" + (r.diff > 0 ? "+" : "") + r.diff + ")" : ""));
      const tip = Array.isArray(o2.tip) && o2.tip.length ? o2.tip[0] : "";
      if (tip) bnLog("[" + r.name + "] 进度:" + tip);
      r.energyAfter = energyAfter;
      r.tip = tip;
      r.level = o2.level_name || order.level_name || "";
    }
  } catch (e) {
    bnWarn("[" + r.name + "] 复查能量失败:" + (e.message || e));
  }
  r.energyBefore = energyBefore;
  return r;
}

// 手工种子：$argument 或存储里放 member_id|unionid，没 CK 时自动换 token（不依赖抓包）
function bnReadSeed() {
  let raw = "";
  try { raw = String($argument || ""); } catch (e) { raw = ""; }
  if (!raw.trim()) { try { raw = $persistentStore.read(BN_UID_KEY) || ""; } catch (e) { raw = ""; } }
  raw = String(raw).trim();
  if (!raw) return null;
  const parts = raw.split(/[|,\s]+/).filter(x => x);
  if (!parts.length) return null;
  return { memberId: parts[0], unionid: parts[1] || "" };
}

async function bnRun() {
  const t0 = Date.now();
  console.log("🔔" + BN_NAME + ", 开始!");

  let accounts = bnLoadAccounts();

  // 只有 token 没有 oid 的旧 CK 先尝试补全，补不上的直接清掉
  const dirty = accounts.filter(a => !a.oid);
  if (dirty.length) {
    bnLog("发现 " + dirty.length + " 条缺少订单ID的旧 CK，正在补全");
    for (let i = 0; i < dirty.length; i++) {
      const a = dirty[i];
      if (!a.mid) {
        bnRemoveByKey(bnAccKey(a));
        bnWarn("有 1 条旧 CK 无法识别账号，已清理（请重新抓取一次）");
      }
    }
    accounts = bnLoadAccounts();
  }

  if (!accounts.length) {
    const seed = bnReadSeed();
    if (seed) {
      bnLog("没有 CK，用参数里的 member_id 换 token");
      await bnLoginAndSave(seed.memberId, seed.unionid);
      accounts = bnLoadAccounts();
    }
  }
  if (!accounts.length) {
    bnLog("未找到 CK");
    bnNotify("尚未获取 CK", "两个办法任选：\n1) 脚本字符串参数填 member_id|unionid\n2) 打开小程序进一次农场，Loon 自动抓取");
    return;
  }

  bnLog("检测到 " + accounts.length + " 个账号");
  const results = [];
  for (let i = 0; i < accounts.length; i++) {
    try {
      results.push(await bnRunAccount(accounts[i]));
    } catch (e) {
      bnWarn("账号 " + (i + 1) + " 异常:" + (e.message || e));
      results.push({ ok: false, name: bnAccName(accounts[i]), reason: (e.message || e), tags: [], acts: 0 });
    }
  }

  const okList = results.filter(r => r.ok);
  const failList = results.filter(r => !r.ok);
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    if (r.ok) bnLog(r.name + ":完成" + (r.acts ? " (" + r.tags.join("、") + ")" : " (无需操作)"));
    else bnLog(r.name + ":失败(" + r.reason + ")");
  }

  const sub = "共" + results.length + "个账号,成功" + okList.length + "个,失败" + failList.length + "个";
  const parts = [];
  for (let i = 0; i < okList.length; i++) {
    const r = okList[i];
    let line = r.name + ":";
    line += r.acts ? "完成" + r.acts + "次照料" : "无需操作";
    if (r.energyBefore !== undefined) line += ",能量" + r.energyBefore + " → " + (r.energyAfter !== undefined ? r.energyAfter : r.energyBefore) + (r.diff ? " (" + (r.diff > 0 ? "+" : "") + r.diff + ")" : "");
    if (r.level) line += "," + r.level;
    parts.push(line);
    if (r.tip) parts.push("进度:" + r.tip);
  }
  for (let i = 0; i < failList.length; i++) parts.push(failList[i].name + ":失败(" + failList[i].reason + ")");
  const body = parts.join("\n") || "无可用结果";

  console.log("================ 🔔系统通知🔔 ================");
  console.log(BN_NAME);
  console.log(sub);
  console.log(body);
  const didWork = okList.some(r => Number(r.acts) > 0);
  if (BN_SILENT_IDLE && !didWork && !failList.length) {
    console.log("(全部冷却中,本次不弹通知)");
  } else {
    bnNotify(sub, body);
  }
  const elapsed = ((Date.now() - t0) / 1000).toFixed(3);
  console.log("🔔" + BN_NAME + ", 结束! ⏱ " + elapsed + " 秒");
}

// ==================== 入口 ====================
if (typeof $request !== "undefined" && $request) {
  console.log("🔔" + BN_NAME + ", 抓取 CK");
  (async () => {
    try {
      const url = String($request.url || "");
      const headers = $request.headers || {};
      if (url.indexOf("bps.banu.cn/api/event") >= 0) {
        // 明文埋点事件流里带 member_id / unionid，可直接换 token（全自动，不用进农场页）
        const raw = String($request.body || "");
        let txt = raw;
        if (txt && txt.trim().charAt(0) !== "{") {
          try { txt = bnB64Decode(txt.trim()); } catch (e) { txt = raw; }
        }
        const names = (txt.match(/"event_name"\s*:\s*"([^"]+)"/g) || [])
          .map(x => (/"([^"]+)"$/.exec(x) || [])[1] || "?").join(",");
        const picked = bnPickIdentity(txt);
        if (!picked.id) {
          bnWarn("事件体里没有 member_id" + (names ? "（本次事件:" + names + "）" : "") + "，冷启动一次小程序可触发 weapp_login");
        } else {
          bnLog("[" + bnMask(picked.id) + "] 事件流拿到 member_id，正在换 token");
          await bnLoginAndSave(picked.id, picked.unionid);
        }
      } else if (url.indexOf("farm.binguo.me") >= 0) {
        // 兜底：直接抓农场接口上的 authorization（这种只能拿到 token，拿不到订单ID）
        const token = bnHeader(headers, "authorization").trim().replace(/^bearer\s+/i, "");
        if (!token) {
          bnWarn("命中请求但没有 authorization（登录接口本身不带，抓它之后的任意农场接口即可）");
        } else if (!/^[A-Za-z0-9]{16,128}$/.test(token)) {
          bnWarn("authorization 格式不符合预期，已跳过");
        } else {
          const list = bnLoadAccounts();
          const exist = list.filter(a => a.token === token)[0];
          if (exist) {
            bnLog("[" + bnAccName(exist) + "] CK 已存在,无需重复保存");
          } else {
            bnUpsert({ token: token, at: Date.now() });
            bnWarn("已保存 token，但缺订单ID（建议用 bps 事件流抓取，可自动补齐）");
          }
        }
      }
    } catch (e) {
      bnWarn("保存失败:" + (e.message || e));
    }
    bnDoneOnce();
  })();
} else {
  (async () => {
    try {
      await bnRun();
    } catch (e) {
      console.log("[ERR] 执行失败:" + (e.message || e));
      bnNotify("执行失败", String(e.message || e));
    } finally {
      bnDoneOnce();
    }
  })();
}