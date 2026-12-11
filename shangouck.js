/*
@name 淘宝闪购 CK 抓取
@type http-response
@description 命中 ele.me 请求时，抽取 Cookie + x-umt/x-utdid/x-ele-ua，
             写入持久存储 shangou_ck。格式：备注#Cookie#umt#utdid#eleUa
             多账号按 cookie 里的 unb 去重，新账号换行追加。

[Script]
闪购CK = type=http-response, pattern=^https?:\/\/(waimai-guide\.ele\.me|h5\.ele\.me)\/, requires-body=true, max-size=0, timeout=20, script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/shangouck.js

[MITM]
hostname = %APPEND% waimai-guide.ele.me, h5.ele.me

  抓取动作：打开闪购 App →「免单中心」或「幸运星」页面滑两下（走 waimai-guide.ele.me 的 mtop 请求）。
  抓到后到持久存储看 shangou_ck，备注名可自行改成好认的。

*/

"use strict";

const STORE_KEY = "shangou_ck";
const WARN_KEY = "shangou_collect_warn";
const WARN_GAP = 3600 * 1000;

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

function kvOf(str) {
  const out = {};
  if (!str) return out;
  String(str).split(/[;&]/).forEach(p => {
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

const mask = s => {
  const v = String(s || "");
  return v.length <= 6 ? v.slice(0, 2) + "****" : v.slice(0, 3) + "****" + v.slice(-2);
};

function readLines() {
  const raw = String($persistentStore.read(STORE_KEY) || "").trim();
  if (!raw) return [];
  return raw.split(/[&\n\r]+/).map(s => s.trim()).filter(Boolean);
}

function upsert(line, unb) {
  const lines = readLines();
  let prev = null;
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    const jar = kvOf(lines[i].split("#")[1] || "");
    if ((jar.unb || "") === unb) { prev = lines[i]; idx = i; break; }
  }
  if (idx >= 0) lines[idx] = line; else lines.push(line);
  $persistentStore.write(lines.join("\n"), STORE_KEY);
  return { prev, added: idx < 0, total: lines.length };
}

/* ---------- 主流程 ---------- */
(function main() {
  const req = $request || {};
  const url = req.url || "";
  const path = (url.split("?")[0] || "").replace(/^https?:\/\/[^\/]+/, "");

  const cookie = hget(req.headers, "cookie");
  if (!cookie) {
    console.log("[闪购抓取] 命中但无 cookie，跳过 path=" + path.slice(0, 60));
    $done({}); return;
  }

  const jar = kvOf(cookie);
  const unb = jar.unb || "";
  if (!unb) {
    console.log("[闪购抓取] cookie 里没有 unb（未登录态）path=" + path.slice(0, 60));
    const last = Number($persistentStore.read(WARN_KEY) || 0);
    if (Date.now() - last > WARN_GAP) {
      $persistentStore.write(String(Date.now()), WARN_KEY);
      $notification.post("🛒 淘宝闪购 CK", "拿到了 cookie，但没有 unb",
        "说明这个请求是未登录态。\n做法：确认 App 已登录，再打开「免单中心」页面滑两下重试。");
    }
    $done({}); return;
  }

  const umt = hget(req.headers, "x-umt");
  const utdid = hget(req.headers, "x-utdid");
  const eleUa = hget(req.headers, "x-ele-ua");
  const sid = jar.SID || jar.sid || "";

  const line = ["闪购" + unb, cookie, umt, utdid, eleUa].join("#");
  const r = upsert(line, unb);

  const prevJar = r.prev ? kvOf(r.prev.split("#")[1] || "") : {};
  const changed = r.added || (prevJar.SID || prevJar.sid || "") !== sid ||
    (r.prev ? (r.prev.split("#")[2] || "") : "") !== umt;

  console.log("[闪购抓取] " + (r.added ? "新增" : changed ? "更新" : "刷新") +
    " unb=" + unb + " umt=" + (umt ? "有" : "无") + " utdid=" + (utdid ? "有" : "无") +
    " cookie=" + cookie.length + "字符 共 " + r.total + " 个账号");

  if (changed) {
    $notification.post("🛒 淘宝闪购 CK", r.added ? "✅ 已捕获账号 " + mask(unb) : "🔄 已更新账号 " + mask(unb),
      "unb=" + unb +
      "\numt：" + (umt ? "已带上" : "缺失（领奖易被判风控）") +
      "\nutdid：" + (utdid ? "已带上" : "缺失") +
      "\n已写入 shangou_ck，共 " + r.total + " 个账号");
  }
  $done({});
})();
