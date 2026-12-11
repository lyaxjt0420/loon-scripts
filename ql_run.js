/*
@name 青龙任务触发（雨云签到等浏览器类脚本）
@type cron
@description Loon 端只做定时触发，真正的执行交给青龙面板。
             适用于 puppeteer/Chromium 类脚本（如 rainyun_signin.js），
             这类脚本无法在 Loon 沙箱内运行，只能远程触发。

@usage 参数（$argument 或持久存储 key: ql_run_cfg）：
       url=http://你的青龙:5700;client_id=xxx;client_secret=yyy;id=12
       - url            青龙面板地址，带 http(s)，不要带结尾斜杠
       - client_id      青龙「系统设置 → 应用设置」创建应用后得到
       - client_secret  同上
       - id             要运行的任务 ID，多个用英文逗号 12,13

       Loon 配置（3.5.1 Build 983+ 新语法）：
       [Script]
       cron "10 0 * * *" then script("https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/ql_run.js", "url=http://1.2.3.4:5700;client_id=xx;client_secret=yy;id=12") with timeout=60, tag="青龙触发", enable=true

       Loon 旧语法（3.5.1 Build 982 及更早）：
       [Script]
       cron "10 0 * * *" script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/ql_run.js,tag=青龙触发,timeout=60,argument="url=http://1.2.3.4:5700;client_id=xx;client_secret=yy;id=12",enable=true

       不需要 MitM，不需要证书。
*/
"use strict";

const K_CFG = "ql_run_cfg";
const TAG = "青龙触发";

/* ---------- 参数 ---------- */
function getCfg() {
  let s = "";
  try {
    if (typeof $argument !== "undefined" && $argument) {
      s = typeof $argument === "string" ? $argument : JSON.stringify($argument);
    }
  } catch (e) { }
  if (!s) s = String($persistentStore.read(K_CFG) || "");
  const o = {};
  s.split(/[;\n&]+/).forEach(function (kv) {
    const i = kv.indexOf("=");
    if (i > 0) o[kv.slice(0, i).trim()] = kv.slice(i + 1).trim();
  });
  return o;
}

/* ---------- 请求封装（PUT 兼容处理） ---------- */
function req(method, url, headers, body) {
  return new Promise(function (resolve) {
    const h = headers || {};
    const payload = body === undefined ? undefined
      : (typeof body === "string" ? body : JSON.stringify(body));

    const done = function (err, resp, data) {
      if (err) return resolve({ ok: false, msg: String((err && err.message) || err) });
      let json = null;
      try { json = JSON.parse(String(data)); } catch (e) { }
      resolve({ ok: true, status: (resp && (resp.status || resp.statusCode)) || 0, json: json, text: String(data == null ? "" : data) });
    };

    if (method === "GET") { $httpClient.get({ url: url, headers: h }, done); return; }
    if (method === "POST") { $httpClient.post({ url: url, headers: h, body: payload }, done); return; }

    if (typeof $httpClient.put === "function") {
      $httpClient.put({ url: url, headers: h, body: payload }, done);
      return;
    }
    if (typeof $task !== "undefined" && $task && $task.fetch) {
      $task.fetch({ url: url, method: method, headers: h, body: payload })
        .then(function (r) { done(null, { status: r.statusCode }, r.body); },
          function (e) { done(e); });
      return;
    }
    resolve({ ok: false, msg: "当前环境不支持 " + method + " 请求" });
  });
}

function notify(sub, body) {
  $notification.post(TAG, sub, body);
}

/* ---------- 主流程 ---------- */
(async function main() {
  const cfg = getCfg();
  const base = String(cfg.url || "").replace(/\/+$/, "");
  const cid = cfg.client_id || cfg.clientId || "";
  const sec = cfg.client_secret || cfg.clientSecret || "";
  const ids = String(cfg.id || cfg.ids || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean);

  if (!base || !cid || !sec || !ids.length) {
    console.log("[" + TAG + "] 配置不完整：url/client_id/client_secret/id 都要填");
    notify("⚠️ 配置不完整", "需要 url、client_id、client_secret、id 四项\n可写进持久存储 " + K_CFG);
    $done(); return;
  }

  const taskIds = ids.map(function (s) { return Number(s); }).filter(function (n) { return !isNaN(n); });
  if (!taskIds.length) {
    notify("⚠️ 任务 ID 无效", "id 需要是数字，多个用英文逗号分隔");
    $done(); return;
  }

  /* 1. 换应用 token */
  const tkRes = await req("GET",
    base + "/open/auth/token?client_id=" + encodeURIComponent(cid) +
    "&client_secret=" + encodeURIComponent(sec), {});

  if (!tkRes.ok) {
    console.log("[" + TAG + "] 连接青龙失败：" + tkRes.msg);
    notify("❌ 连接青龙失败", base + "\n" + tkRes.msg + "\n检查地址、端口、面板是否在线");
    $done(); return;
  }
  const tk = (tkRes.json && tkRes.json.data && tkRes.json.data.token) || "";
  if (!tk) {
    console.log("[" + TAG + "] 换取 token 失败：" + tkRes.text.slice(0, 160));
    notify("❌ 应用授权失败", "请检查 client_id / client_secret\n" + tkRes.text.slice(0, 120));
    $done(); return;
  }
  console.log("[" + TAG + "] 取得应用 token 成功");

  /* 2. 触发任务 */
  const runRes = await req("PUT",
    base + "/open/crons/run?t=" + Date.now(),
    { "Authorization": "Bearer " + tk, "Content-Type": "application/json" },
    taskIds);

  if (!runRes.ok) {
    console.log("[" + TAG + "] 触发失败：" + runRes.msg);
    notify("❌ 触发失败", "任务 " + taskIds.join(",") + "\n" + runRes.msg);
    $done(); return;
  }

  const code = runRes.json ? runRes.json.code : 0;
  if (code !== 200) {
    console.log("[" + TAG + "] 触发返回异常：" + runRes.text.slice(0, 200));
    notify("❌ 触发被拒绝", "HTTP " + runRes.status + "\n" + runRes.text.slice(0, 140) +
      "\n常见原因：应用没勾选「定时任务」权限");
    $done(); return;
  }

  console.log("[" + TAG + "] 已触发任务 " + taskIds.join(","));
  notify("✅ 已触发任务", "任务 ID：" + taskIds.join(", ") +
    "\n执行在青龙上，约 1~2 分钟后到面板看日志");
  $done();
})().catch(function (e) {
  console.log("[" + TAG + "] FATAL " + ((e && e.message) || e));
  $notification.post(TAG, "💥 异常", String((e && e.message) || e));
  $done();
});