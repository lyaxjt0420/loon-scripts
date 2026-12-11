/*
@name 顾家家居 CK 抓取（openid/unionid）
@type http-request
@description 命中 mc.kukahome.com 的请求时，从请求体/URL 里抽出
             手机号(identityValue)、openid、unionid，写入持久存储 gjjj_ck。
             格式：手机号&openid&unionid，多账号换行分隔。
             抓到后主脚本 gjjj.js 直接可用，不用再手填。


*/

"use strict";

const K_CK = "gjjj_ck";
const K_WARN = "gjjj_collect_warn";
const WARN_GAP = 3600 * 1000;

/* ---------- 取值工具 ---------- */
function hget(headers, name) {
  if (!headers) return "";
  const want = String(name).toLowerCase();
  if (Array.isArray(headers)) {
    for (let i = 0; i < headers.length; i++) {
      const h = headers[i];
      if (h && h.name && String(h.name).toLowerCase() === want) return String(h.value == null ? "" : h.value);
    }
    return "";
  }
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === want) {
      const v = headers[k];
      return Array.isArray(v) ? String(v[0] || "") : String(v == null ? "" : v);
    }
  }
  return "";
}

function qget(url, key) {
  const m = new RegExp("[?&]" + key + "=([^&#]*)", "i").exec(url || "");
  if (!m) return "";
  try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
}

function kvOf(str) {
  const out = {};
  if (!str) return out;
  String(str).split(/[&;]/).forEach(p => {
    const eq = p.indexOf("=");
    if (eq > 0) {
      const k = p.slice(0, eq).trim();
      let v = p.slice(eq + 1).trim();
      try { v = decodeURIComponent(v); } catch (e) {}
      if (k && out[k] === undefined) out[k] = v;
    }
  });
  return out;
}

const maskPhone = s => {
  const v = String(s || "");
  return /^\d{7,}$/.test(v) ? v.slice(0, 3) + "****" + v.slice(-4) : v.slice(0, 4) + "***";
};

/* ---------- 从任意对象里翻字段（含嵌套一层 data/params/body/result） ---------- */
function pickField(obj, keys) {
  const pools = [obj];
  ["data", "params", "body", "result", "memberInfo", "userInfo"].forEach(k => {
    if (obj && obj[k] && typeof obj[k] === "object") pools.push(obj[k]);
  });
  for (const p of pools) {
    for (const k of keys) {
      if (p && p[k] !== undefined && p[k] !== null && String(p[k]) !== "") return String(p[k]).trim();
    }
  }
  return "";
}

/* ---------- 存储 ---------- */
function readLines() {
  const raw = String($persistentStore.read(K_CK) || "").trim();
  if (!raw) return [];
  return raw.split(/[\n\r]+/).map(s => s.trim()).filter(Boolean);
}

function writeLine(identityValue, openid, unionid) {
  const lines = readLines();
  const newLine = [identityValue, openid, unionid].join("&");
  let prev = null;
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    if ((lines[i].split("&")[0] || "") === identityValue) { prev = lines[i]; idx = i; break; }
  }
  if (idx >= 0) lines[idx] = newLine; else lines.push(newLine);
  $persistentStore.write(lines.join("\n"), K_CK);
  return { prev, added: idx < 0, total: lines.length };
}

function warnOnce(content) {
  const last = Number($persistentStore.read(K_WARN) || 0);
  if (Date.now() - last < WARN_GAP) return;
  $persistentStore.write(String(Date.now()), K_WARN);
  $notification.post("🏠 顾家家居 CK", "抓取未完成（1 小时只提示一次）", content);
}

/* ---------- 主流程 ---------- */
(function main() {
  const req = $request || {};
  const url = req.url || "";
  const path = (url.split("?")[0] || "").replace(/^https?:\/\/[^\/]+/, "");

  // 请求体（请求类型脚本能拿到；若被配成响应脚本则试 $response.body 兜底）
  let bodyText = "";
  if (typeof req.body === "string" && req.body) bodyText = req.body;
  else if (typeof $response !== "undefined" && $response && typeof $response.body === "string") bodyText = $response.body;

  let identityValue = "", openid = "", unionid = "";

  // 1) URL query
  identityValue = qget(url, "identityValue");
  openid = qget(url, "openid");
  unionid = qget(url, "unionid");

  // 2) 请求体 JSON
  if (!openid || !unionid || !identityValue) {
    let o = null;
    try { o = JSON.parse(bodyText); } catch (e) { o = null; }
    if (o && typeof o === "object") {
      if (!identityValue) identityValue = pickField(o, ["identityValue", "mobile", "phone", "mobilePhone"]);
      if (!openid) openid = pickField(o, ["openid", "openId"]);
      if (!unionid) unionid = pickField(o, ["unionid", "unionId"]);
    } else if (bodyText) {
      // 3) 表单
      const f = kvOf(bodyText);
      if (!identityValue) identityValue = f.identityValue || f.mobile || "";
      if (!openid) openid = f.openid || f.openId || "";
      if (!unionid) unionid = f.unionid || f.unionId || "";
    }
  }

  // 4) 请求头兜底
  if (!openid) openid = hget(req.headers, "openid");
  if (!unionid) unionid = hget(req.headers, "unionid");

  console.log("[顾家抓取] 命中 " + path.slice(0, 60) +
    " | 手机=" + (identityValue ? maskPhone(identityValue) : "-") +
    " openid=" + (openid ? openid.slice(0, 6) + "…" : "-") +
    " unionid=" + (unionid ? unionid.slice(0, 6) + "…" : "-"));

  if (!openid && !unionid) {
    console.log("[顾家抓取] 这条请求没带 openid/unionid，跳过（登录相关接口才会有）");
    if (/automaticLogin|member\/login|memberLogin|wxLogin|code2session/i.test(path)) {
      warnOnce("命中了登录相关接口，但请求体里没有 openid/unionid。\n" +
        "可能是 Loon 没拿到请求体：确认 [Script] 里写了 requires-body=true。");
    }
    $done({});
    return;
  }

  if (!identityValue) {
    // 只有 openid/unionid，缺手机号：用 openid 前缀占位，主脚本仍需手机号才能跑
    console.log("[顾家抓取] 有 openid/unionid 但没有手机号，等登录接口再抓一次");
    warnOnce("抓到了 openid/unionid，但没拿到手机号。\n" +
      "请在微信里打开「顾家家居」小程序，进「我的」页面让它走一次登录。");
    $done({});
    return;
  }

  const r = writeLine(identityValue, openid, unionid);
  const prevOpenid = r.prev ? (r.prev.split("&")[1] || "") : "";
  const changed = r.added || prevOpenid !== openid;

  console.log("[顾家抓取] " + (r.added ? "新增" : changed ? "更新" : "无变化") +
    " " + maskPhone(identityValue) + " 共 " + r.total + " 个账号 → 已写入 gjjj_ck");

  if (changed) {
    $notification.post("🏠 顾家家居 CK", r.added ? "✅ 已自动获取账号" : "🔄 openid 已更新",
      "手机号：" + maskPhone(identityValue) +
      "\nopenid：" + (openid ? "已获取" : "缺失") +
      "\nunionid：" + (unionid ? "已获取" : "缺失") +
      "\n已写入 gjjj_ck，共 " + r.total + " 个账号，主脚本可直接运行");
  }
  $done({});
})();
