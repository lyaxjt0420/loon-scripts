/*
@name 淘宝闪购 + 酷狗 概念版 CK 抓取
@type http-response
@description 一条脚本同时抓两个站点的登录态：
             ① 淘宝闪购/饿了么 → 抽 cookie + x-umt/x-utdid/x-ele-ua，写 shangou_ck
             ② 酷狗概念版 → 抽 userid/token/mid/dfid，写 kugou_ck
             按账号去重覆盖，多账号自动追加；重复命中不重复推送通知。

@usage Loon 配置（推荐写进配置文件，比「添加脚本」稳）：

[Script]
CK抓取 = type=http-response, pattern=^https?:\/\/(gateway\.kugou\.com|waimai-guide\.ele\.me|h5\.ele\.me)\/, requires-body=true, max-size=0, timeout=20, script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/cookie_collect.js

[MITM]
hostname = %APPEND% gateway.kugou.com, waimai-guide.ele.me, h5.ele.me

  抓取动作：
  - 淘宝闪购：打开 App →「免单中心 / 幸运星」任意页面，滑动几下即可（走 waimai-guide.ele.me 的 mtop 请求）
  - 酷狗概念版：打开 App →「我的」或任务中心，随便刷两下
  - 抓到后到「持久存储」看 shangou_ck / kugou_ck，备注名可自行改成好认的

  注意：MITM 里没列的域名脚本根本不会触发，这是之前抓不到的常见原因。
*/

"use strict";

const K_SHANGOU = "shangou_ck";
const K_KUGOU = "kugou_ck";
const K_WARN = "collect_warn_ts";
const WARN_GAP = 3600 * 1000; // 字段不全提醒 1 小时最多一次

/* ==================== header / query 读取（对象、数组都兼容） ==================== */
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

function hostOf(url) {
  const m = /^https?:\/\/([^\/:?#]+)/i.exec(url || "");
  return m ? m[1].toLowerCase() : "";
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

/* ==================== 存储读写 ==================== */
function readLines(key) {
  const raw = String($persistentStore.read(key) || "").trim();
  if (!raw) return [];
  // 历史数据可能用 & 或换行分隔，统一成行
  return raw.split(/[&\n\r]+/).map(s => s.trim()).filter(Boolean);
}

function writeLines(key, lines) {
  $persistentStore.write(lines.join("\n"), key);
}

const mask = s => {
  const v = String(s || "");
  return v.length <= 6 ? v.replace(/.(?=.{2})/g, "*") : v.slice(0, 4) + "****" + v.slice(-2);
};

/* ==================== 淘宝闪购 ==================== */
function grabShangou(url, headers) {
  const cookie = hget(headers, "cookie");
  if (!cookie) return null;

  const jar = kvOf(cookie);
  const unb = jar.unb || "";
  const sid = jar.SID || jar.sid || "";

  if (!unb) {
    console.log("[闪购] 命中但 cookie 里没有 unb（未登录态？）path=" + url.split("?")[0].slice(0, 80));
    return { incomplete: "缺 unb（Cookie 未登录）" };
  }

  const umt = hget(headers, "x-umt");
  const utdid = hget(headers, "x-utdid");
  const eleUa = hget(headers, "x-ele-ua");
  const line = ["闪购" + unb, cookie, umt, utdid, eleUa].join("#");

  return { uid: unb, line, umt, utdid, eleUa, sid, kind: "shangou" };
}

/* ==================== 酷狗 ==================== */
function collectKugouCandidates(req, bodyText) {
  const url = req.url || "";
  let c = {};
  c.userid = qget(url, "userid");
  c.token = qget(url, "token");
  c.mid = qget(url, "mid");
  c.dfid = qget(url, "dfid");

  const hs = req.headers;
  if (!c.userid) c.userid = hget(hs, "userid");
  if (!c.token) c.token = hget(hs, "token");
  if (!c.mid) c.mid = hget(hs, "mid");
  if (!c.dfid) c.dfid = hget(hs, "dfid");

  // 请求体兜底：JSON 或表单
  if ((!c.userid || !c.token || !c.mid || !c.dfid) && bodyText) {
    let o = null;
    try { o = JSON.parse(bodyText); } catch (e) { o = null; }
    if (o && typeof o === "object") {
      const pools = [o, o.data, o.params, o.body].filter(x => x && typeof x === "object");
      for (const p of pools) {
        if (!c.userid && p.userid) c.userid = String(p.userid);
        if (!c.token && p.token) c.token = String(p.token);
        if (!c.mid && p.mid) c.mid = String(p.mid);
        if (!c.dfid && p.dfid) c.dfid = String(p.dfid);
      }
    } else {
      const f = kvOf(bodyText);
      if (!c.userid && f.userid) c.userid = f.userid;
      if (!c.token && f.token) c.token = f.token;
      if (!c.mid && f.mid) c.mid = f.mid;
      if (!c.dfid && f.dfid) c.dfid = f.dfid;
    }
  }
  return c;
}

/* ==================== 落库 ==================== */
function upsert(key, match, line) {
  const lines = readLines(key);
  let prev = null;
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (match(lines[i])) { prev = lines[i]; idx = i; break; }
  }
  if (idx >= 0) lines[idx] = line; else lines.push(line);
  writeLines(key, lines);
  return { prev, added: idx < 0 };
}

function warnOnce(title, content) {
  const last = Number($persistentStore.read(K_WARN) || 0);
  if (Date.now() - last < WARN_GAP) {
    console.log("[提醒节流] 1 小时内已提示过一次，本次只记日志");
    return;
  }
  $persistentStore.write(String(Date.now()), K_WARN);
  $notification.post(title, "抓取未完成（1 小时内只提示一次）", content);
}

/* ==================== 主流程 ==================== */
(function main() {
  const req = $request || {};
  const url = req.url || "";
  const host = hostOf(url);
  const path = (url.split("?")[0] || "").replace(/^https?:\/\/[^\/]+/, "");
  const bodyText = (function () {
    if (req.body) return typeof req.body === "string" ? req.body : "";
    if (typeof $response !== "undefined" && $response && $response.body) return String($response.body);
    return "";
  })();

  /* ---- 淘宝闪购 ---- */
  if (/\.ele\.me$/i.test(host)) {
    const g = grabShangou(url, req.headers);
    if (g && g.incomplete) {
      console.log("[闪购] " + g.incomplete + " path=" + path.slice(0, 60));
      warnOnce("🛒 淘宝闪购 CK", "命中了 ele.me 请求但拿不到登录态：\n" + g.incomplete +
        "\n\n做法：先确保 App 已登录，再打开「免单中心」页面滑两下重试。");
      $done({}); return;
    }
    if (!g) { console.log("[闪购] 命中但无 cookie，跳过 path=" + path.slice(0, 60)); $done({}); return; }

    const r = upsert(K_SHANGOU, l => (kvOf((l.split("#")[1] || "")).unb || "") === g.uid, g.line);
    const prevSid = r.prev ? (kvOf(r.prev.split("#")[1] || "").SID || kvOf(r.prev.split("#")[1] || "").sid || "") : "";
    const prevUmt = r.prev ? (r.prev.split("#")[2] || "") : "";
    const changed = r.added || prevSid !== g.sid || prevUmt !== g.umt;

    console.log("[闪购] " + (r.added ? "新增" : changed ? "更新" : "刷新") + " unb=" + g.uid +
      " umt=" + (g.umt ? "有" : "无") + " utdid=" + (g.utdid ? "有" : "无") +
      " cookie=" + g.line.split("#")[1].length + "字符");

    if (changed) {
      $notification.post("🛒 淘宝闪购 CK", r.added ? "✅ 已捕获账号 " + mask(g.uid) : "🔄 已更新账号 " + mask(g.uid),
        "unb=" + g.uid + "\numt：" + (g.umt ? "已带上" : "缺失（领奖易被判风控）") +
        "\nutdid：" + (g.utdid ? "已带上" : "缺失") +
        "\n已写入 shangou_ck，共 " + readLines(K_SHANGOU).length + " 个账号");
    }
    $done({}); return;
  }

  /* ---- 酷狗概念版 ---- */
  if (/gateway\.kugou\.com$/i.test(host)) {
    const c = collectKugouCandidates(req, bodyText);
    const miss = [];
    ["userid", "token", "mid", "dfid"].forEach(k => { if (!c[k]) miss.push(k); });

    console.log("[酷狗] 命中 " + path.slice(0, 70) +
      " | uid=" + (c.userid ? mask(c.userid) : "-") +
      " token=" + (c.token ? c.token.slice(0, 6) + "…(" + c.token.length + ")" : "-") +
      " mid=" + (c.mid ? c.mid.slice(0, 6) + "…" : "-") +
      " dfid=" + (c.dfid ? c.dfid.slice(0, 6) + "…" : "-"));

    if (miss.length || String(c.token).length < 8) {
      console.log("[酷狗] 字段不全，跳过。缺：" + (miss.join(",") || "token 过短"));
      if (miss.join(",") === "userid,token,mid,dfid") {
        warnOnce("🎵 酷狗概念版 CK", "命中了 gateway.kugou.com 但四个字段一个都没有。\n" +
          "多半是这个接口本身不带登录态，继续在用「我的/任务中心」页面即可，脚本会自动等下一个请求。");
      }
      $done({}); return;
    }

    const line = ["酷狗" + c.userid, c.userid, c.token, c.mid, c.dfid].join("#");
    const r = upsert(K_KUGOU, l => (l.split("#")[1] || "") === c.userid, line);
    const prevToken = r.prev ? (r.prev.split("#")[2] || "") : "";
    const changed = r.added || prevToken !== c.token;

    console.log("[酷狗] " + (r.added ? "新增" : changed ? "更新" : "无变化") + " userid=" + c.userid +
      " 共 " + readLines(K_KUGOU).length + " 个账号");

    if (changed) {
      $notification.post("🎵 酷狗概念版 CK", r.added ? "✅ 已捕获账号" : "🔄 Token 已更新",
        "userid=" + c.userid + "\ntoken=" + c.token.slice(0, 8) + "…" +
        "\n已写入 kugou_ck，共 " + readLines(K_KUGOU).length + " 个账号");
    }
    $done({}); return;
  }

  console.log("[CK抓取] 未匹配的 host：" + host);
  $done({});
})();