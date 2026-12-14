/* ---------------------------------------------------------------------------
 *  项目名称：蔚来签到与惊喜商城
 *  脚本文件：nio_catch.js
 *  更新说明：
 *    2026‑12‑14  lyaxjt0420 Loon适配：拦截请求保存Authorization、User‑Agent
 *  功能：
 *    http‑request脚本，访问蔚来福利中心时抓取登录凭证持久化存储
 *  运行方式：Loon http‑request 脚本
 *  依赖：Loon 3.5.3+，MITM开启 app.nio.com, gateway‑front‑external.nio.com
 * --------------------------------------------------------------------------- */
const NIO_AUTH = "nio_authorization";
const NIO_UA = "nio_user_agent";

function notify(title, sub, content) {
  console.log(`${title}\n${sub}\n${content}`);
  $notification.post(title, sub, content);
}

function nioHeader(headers, name) {
  const key = Object.keys(headers || {}).find(k => k.toLowerCase() === name.toLowerCase());
  return key ? headers[key] : "";
}

try {
  const auth = nioHeader($request.headers, "Authorization");
  const ua = nioHeader($request.headers, "User‑Agent");
  if (auth) {
    const oldAuth = $persistentStore.read(NIO_AUTH);
    const changed = oldAuth !== auth;
    $persistentStore.write(auth, NIO_AUTH);
    if (ua) $persistentStore.write(ua, NIO_UA);
    if (changed) {
      notify("蔚来签到与惊喜商城", "✅ 凭据获取成功", "已保存 Authorization，可执行自动任务");
    }
  }
} catch (e) {
  console.log("蔚来签到与惊喜商城 凭据保存失败：" + (e.message || e));
}
$done();