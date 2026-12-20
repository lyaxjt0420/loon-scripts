/*
 * 易行蜀道 · 抓取 Authorization Token —— Loon 版
 * 适配：lyaxjt0420
 * 主页：https://github.com/lyaxjt0420/loon-scripts
 *
 * 说明：
 *   微信小程序「易行蜀道」的接口全部带 Authorization: Bearer <JWT>，
 *   本脚本挂在该域任意 /api/ 请求上，从请求头取 Bearer token，
 *   去重后追加写入持久化键 SDJTSJF_TOKEN（多账号用 @ 分隔）。
 *
 * MITM 主机名：sdjtsjf.shudaodsj.com
 * 抓不到时：确认 MITM 已开、证书已信任，并真实触发一次业务请求（签到/进积分页）
 */

const YX_KEY = "SDJTSJF_TOKEN";

function yxLog(s) {
  console.log("[易行蜀道抓CK] " + s);
}

// 大小写不敏感地取头
function yxGetHeader(headers, name) {
  if (!headers) return "";
  const lower = name.toLowerCase();
  const keys = Object.keys(headers);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === lower) return String(headers[keys[i]] || "");
  }
  return "";
}

function yxRun() {
  try {
    const headers = (typeof $request !== "undefined" && $request && $request.headers) ? $request.headers : {};
    const auth = yxGetHeader(headers, "authorization");

    if (!auth) {
      yxLog("未找到 Authorization，可能不是登录态请求，跳过");
      return;
    }

    let token = /^bearer\s+/i.test(auth) ? auth.replace(/^bearer\s+/i, "").trim() : auth.trim();

    // 粗校验：JWT 至少两段，避免把空值或垃圾写进存储
    if (!token || token.split(".").length < 2) {
      yxLog("Authorization 不是 JWT，跳过");
      return;
    }

    const old = $persistentStore.read(YX_KEY) || "";
    const list = old.split(/[@\n]/).map(function (s) { return s.trim(); }).filter(function (s) { return !!s; });

    if (list.indexOf(token) >= 0) {
      yxLog("token 已存在，跳过（当前 " + list.length + " 个账号）");
      return;
    }

    list.push(token);
    const saved = $persistentStore.write(list.join("@"), YX_KEY);

    if (saved) {
      yxLog("保存成功：" + token.slice(0, 12) + "…（当前 " + list.length + " 个账号）");
      $notification.post("易行蜀道 · 抓CK成功", "已保存 Token", "当前账号数：" + list.length);
    } else {
      yxLog("写入持久化存储失败");
      $notification.post("易行蜀道 · 抓CK失败", "写入持久化存储失败", "");
    }
  } catch (e) {
    yxLog("异常：" + String(e));
    try { $notification.post("易行蜀道 · 抓CK异常", String(e), ""); } catch (err) { }
  }
}

yxRun();
try { $done({}); } catch (e) { }
