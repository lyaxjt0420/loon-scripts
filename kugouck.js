/*
@name 酷狗概念版 CK 抓取
@description 打开酷狗概念版 App，命中 gateway.kugou.com 任意带登录态的请求时，
             自动提取 userid/token/mid/dfid，写入持久存储 kugou_ck。
             格式：备注#userid#token#mid#dfid（多账号按 userid 去重覆盖）。
             响应类型脚本；token 优先取 URL query，缺失时从请求头/请求体兜底。

*/

"use strict";

// 持久存储 key，与主脚本保持一致
const STORE_KEY = "kugou_ck";
const WARN_KEY = "kugou_collect_warn";
const WARN_GAP = 3600 * 1000; // 字段全缺的提醒 1 小时最多一次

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
  return v.length <= 6 ? v.slice(0, 2) + "****" : v.slice(0, 4) + "****" + v.slice(-2);
};

/* ---------- 存储：历史数据可能用 & 或换行分隔，读时都认，写时统一换行 ---------- */
function readLines(key) {
  const raw = String($persistentStore.read(key) || "").trim();
  if (!raw) return [];
  return raw.split(/[&\n\r]+/).map(s => s.trim()).filter(Boolean);
}

function upsert(line, userid) {
  const lines = readLines(STORE_KEY);
  let prev = null;
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    if ((lines[i].split("#")[1] || "") === userid) { prev = lines[i]; idx = i; break; }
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

  let bodyText = "";
  if (req.body) bodyText = typeof req.body === "string" ? req.body : "";
  else if (typeof $response !== "undefined" && $response && $response.body) bodyText = String($response.body);

  // 1) query 优先
  const c = {
    userid: qget(url, "userid"),
    token: qget(url, "token"),
    mid: qget(url, "mid"),
    dfid: qget(url, "dfid")
  };

  // 2) 请求头兜底（对象形式）
  if (!c.userid) c.userid = hget(req.headers, "userid");
  if (!c.token) c.token = hget(req.headers, "token");
  if (!c.mid) c.mid = hget(req.headers, "mid");
  if (!c.dfid) c.dfid = hget(req.headers, "dfid");

  // 3) 请求体兜底：JSON 或表单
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

  console.log("[酷狗抓取] 命中 " + path.slice(0, 70) +
    " | uid=" + (c.userid ? mask(c.userid) : "-") +
    " token=" + (c.token ? c.token.slice(0, 6) + "…(" + c.token.length + ")" : "-") +
    " mid=" + (c.mid ? c.mid.slice(0, 8) + "…" : "-") +
    " dfid=" + (c.dfid ? c.dfid.slice(0, 8) + "…" : "-"));

  const miss = [];
  if (!c.userid) miss.push("userid");
  if (!c.token) miss.push("token");
  if (!c.mid) miss.push("mid");
  if (!c.dfid) miss.push("dfid");

  // 四个字段齐全才写入
  if (miss.length || String(c.token).length < 8) {
    console.log("[酷狗抓取] 字段不全，跳过。缺：" + (miss.join(",") || "token 过短"));
    if (miss.length === 4) {
      const last = Number($persistentStore.read(WARN_KEY) || 0);
      if (Date.now() - last > WARN_GAP) {
        $persistentStore.write(String(Date.now()), WARN_KEY);
        $notification.post("🎵 酷狗概念版 CK", "这条请求不带登录态",
          "命中的接口一个字段都没有：" + path.slice(0, 50) +
          "\n继续在「我的」或任务中心页面刷两下，脚本会自动等下一个请求。");
      }
    }
    $done({});
    return;
  }

  const line = ["酷狗" + c.userid, c.userid, c.token, c.mid, c.dfid].join("#");
  const r = upsert(line, c.userid);
  const prevToken = r.prev ? (r.prev.split("#")[2] || "") : "";
  const changed = r.added || prevToken !== c.token;

  console.log("[酷狗抓取] " + (r.added ? "新增" : changed ? "更新" : "无变化") +
    " userid=" + c.userid + " 共 " + r.total + " 个账号 → 已写入 kugou_ck");

  if (changed) {
    $notification.post("🎵 酷狗概念版 CK", r.added ? "✅ 已捕获账号" : "🔄 Token 已更新",
      "userid=" + c.userid + "\ntoken=" + c.token.slice(0, 8) + "…" +
      "\n来源：" + path.slice(0, 48) +
      "\n已写入 kugou_ck，共 " + r.total + " 个账号");
  }
  $done({});
})();
