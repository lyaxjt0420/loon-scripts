/*
@name 顾家家居 CK 抓取（token + memberId）
@type http-response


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

/** 从任意嵌套对象里按候选键取值，命中即返回 */
function pickField(obj, keys, depth) {
  depth = depth || 0;
  if (obj == null || typeof obj !== "object" || depth > 6) return "";
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && String(obj[k]) !== "") return String(obj[k]).trim();
  }
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (v && typeof v === "object") {
      const r = pickField(v, keys, depth + 1);
      if (r) return r;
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

/** 以 memberId 为账号主键去重，写一行 memberId&token */
function writeLine(memberId, token) {
  const lines = readLines();
  const newLine = [memberId, token].join("&");
  let prev = null;
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    const m = (lines[i].split("&")[0] || "").trim();
    if (m === memberId) { prev = lines[i]; idx = i; break; }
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

/* ---------- 主流程（响应类型脚本，读 $response.body） ---------- */
(function main() {
  const resp = $response || {};
  const url = (resp.url || ($request && $request.url) || "");
  const path = (url.split("?")[0] || "").replace(/^https?:\/\/[^\/]+/, "");

  let bodyText = "";
  if (typeof resp.body === "string" && resp.body) bodyText = resp.body;
  else if (typeof $request !== "undefined" && $request && typeof $request.body === "string") bodyText = $request.body;

  let token = "", memberId = "";

  // 1) 响应体 JSON 解析
  let o = null;
  try { o = JSON.parse(bodyText); } catch (e) { o = null; }
  if (o && typeof o === "object") {
    // 响应体里 data.token / data.memberId 优先
    token = pickField(o, ["token", "AccessToken", "accessToken"]);
    memberId = pickField(o, ["memberId", "memberID", "customerId", "userId"]);
  }

  // 2) 响应头兜底（个别接口把 token/memberId 放在头里）
  if (!token) token = hget(resp.headers, "AccessToken") || hget(resp.headers, "token");
  if (!memberId) memberId = hget(resp.headers, "X-Customer") || hget(resp.headers, "memberId");

  console.log("[顾家抓取] 命中 " + path.slice(0, 60) +
    " | memberId=" + (memberId ? memberId.slice(0, 8) + "…" : "-") +
    " token=" + (token ? token.slice(0, 8) + "…" : "-"));

  if (!token || !memberId) {
    console.log("[顾家抓取] 这条响应没带 token/memberId，跳过");
    $done({});
    return;
  }

  const r = writeLine(memberId, token);
  const prevToken = r.prev ? (r.prev.split("&")[1] || "") : "";
  const changed = r.added || prevToken !== token;

  console.log("[顾家抓取] " + (r.added ? "新增" : changed ? "更新" : "无变化") +
    " memberId=" + memberId.slice(0, 8) + "… 共 " + r.total + " 个账号 → 已写入 gjjj_ck");

  if (changed) {
    $notification.post("🏠 顾家家居 CK", r.added ? "✅ 已自动获取账号" : "🔄 token 已更新",
      "memberId：" + memberId.slice(0, 8) + "…" +
      "\ntoken：已获取" +
      "\n已写入 gjjj_ck，共 " + r.total + " 个账号，主脚本可直接运行");
  }
  $done({});
})();
