/**
 * ============================================================================
 *  中国南方航空（CSAIR）· 登录凭证自动抓取  v2
 *  Loon 3.5.x（实测 3.5.3 (1014)）
 * ============================================================================
 *
 *  @name    南方航空 CK 抓取
 *  @type    http-request
 *  @author  lyaxjt0420
 *  @desc    命中 wxapi.csair.com 请求时：
 *           1) 从 Cookie 抽出 cs1246643sso，写入持久存储 csair_ck（签到脚本 A 通道用）；
 *           2) 同时把整套原始 Cookie 写入 csair_cookie，签到脚本原样带上，
 *              避免只带 cs1246643sso 被风控（实测缺 openid/unionId/SESSION-ID 会鉴权失败）。
 *
 * ----------------------------------------------------------------------------
 *  用法：不需要手动点任何按钮
 * ----------------------------------------------------------------------------
 *   装好插件（或加下面的规则）→ 打开微信南航小程序 → 进「我的」或「签到」
 *   → 脚本自动把凭证写进 csair_ck / csair_cookie，并推送一条通知。
 *
 *   纯脚本安装（不走插件）：
 *
 *   [Script]
 *   request if ${url} ~= /^https?:\/\/wxapi\.csair\.com\//i then script("https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/csairck.js") with tag="南航CK抓取", requires_body=true
 *
 *   [MITM]
 *   hostname = %APPEND% wxapi.csair.com
 *
 * ----------------------------------------------------------------------------
 *  写入的 key
 * ----------------------------------------------------------------------------
 *   csair_ck        每行一个 cs1246643sso 的值（不含 "cs1246643sso=" 前缀）
 *                   —— 与 csair_signin_loon.js 的 A 通道完全对齐
 *   csair_cookie    每行一套完整原始 Cookie（与 csair_ck 同下标），签到脚本原样带上
 *   csair_openid    可选，抓到 memberLogin 请求体时记录
 *   csair_unionid   可选，同上
 *
 *   已存在相同凭证时不重复写入、不重复推送，避免每天刷屏。
 *   多账号：换号登录后各点一次，凭证会逐行追加（最多保留 8 条）。
 *
 * ----------------------------------------------------------------------------
 *  免责
 * ----------------------------------------------------------------------------
 *  只读取你自己设备上产生的请求头，不修改、不转发、不上传任何数据。
 * ============================================================================
 */

'use strict';

const STORE_KEY = 'csair_ck';
const COOKIE_KEY = 'csair_cookie';
const OPENID_KEY = 'csair_openid';
const UNIONID_KEY = 'csair_unionid';
const MAX_LINES = 8;
const TOKEN_RE = /cs1246643sso=([^;\s"',]+)/i;

// ---------------------------------------------------------------------------
// 工具
// ---------------------------------------------------------------------------

function hget(headers, name) {
  if (!headers) return '';
  const want = String(name).toLowerCase();
  if (Array.isArray(headers)) {
    for (let i = 0; i < headers.length; i++) {
      const h = headers[i];
      if (h && h.name && String(h.name).toLowerCase() === want) {
        return String(h.value == null ? '' : h.value);
      }
    }
    return '';
  }
  const keys = Object.keys(headers);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === want) {
      const v = headers[keys[i]];
      return Array.isArray(v) ? String(v[0] || '') : String(v == null ? '' : v);
    }
  }
  return '';
}

// 把 HAR / 请求头里分散的多条 cookie 头合并成一条 "k=v; k=v"
function joinCookie(headers) {
  const parts = [];
  const push = function (raw) {
    String(raw || '').split(/;\s*/).forEach(function (kv) {
      kv = kv.trim();
      if (kv && parts.indexOf(kv) < 0) parts.push(kv);
    });
  };
  if (Array.isArray(headers)) {
    headers.forEach(function (h) {
      if (h && h.name && String(h.name).toLowerCase() === 'cookie') push(h.value);
    });
  } else if (headers && typeof headers === 'object') {
    Object.keys(headers).forEach(function (k) {
      if (String(k).toLowerCase() === 'cookie') push(headers[k]);
    });
  }
  return parts.join('; ');
}

function mask(s) {
  const v = String(s || '');
  if (v.length <= 8) return v.slice(0, 2) + '****';
  return v.slice(0, 4) + '****' + v.slice(-4);
}

function readLines(key) {
  const raw = String($persistentStore.read(key) || '').trim();
  if (!raw) return [];
  return raw
    .split(/[\n\r|]+/)
    .map(function (s) { return s.trim(); })
    .filter(Boolean)
    .map(function (s) {
      const m = s.match(TOKEN_RE);
      return m ? m[1] : s;
    });
}

function writeLines(key, lines) {
  const uniq = [];
  for (let i = 0; i < lines.length; i++) {
    if (uniq.indexOf(lines[i]) < 0) uniq.push(lines[i]);
  }
  const keep = uniq.slice(-MAX_LINES);
  $persistentStore.write(keep.join('\n'), key);
  return keep.length;
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

(function main() {
  const req = (typeof $request !== 'undefined' && $request) || null;
  if (!req) {
    console.log('[南航抓取] 非请求上下文，跳过');
    return $done({});
  }

  const url = String(req.url || '');
  if (!/wxapi\.csair\.com/i.test(url)) {
    console.log('[南航抓取] 非南航域名，跳过：' + url.slice(0, 80));
    return $done({});
  }

  const cookie = hget(req.headers, 'cookie');

  // 兜底：极少数情况凭证只出现在响应 Set-Cookie 里
  let token = '';
  const m1 = cookie.match(TOKEN_RE);
  if (m1) token = m1[1].trim();

  if (!token && typeof $response !== 'undefined' && $response) {
    const sc = hget($response.headers, 'set-cookie');
    const m2 = String(sc).match(TOKEN_RE);
    if (m2) token = m2[1].trim();
  }

  // 顺带记录 openId / unionId（memberLogin 的请求体里带）
  let capturedExtra = '';
  const body = typeof req.body === 'string' ? req.body : '';
  if (body && body.indexOf('openId') >= 0) {
    try {
      const j = JSON.parse(body);
      const oid = String(j.openId || j.openid || '').trim();
      const uid = String(j.unionId || j.unionid || '').trim();
      if (oid && !String($persistentStore.read(OPENID_KEY) || '').trim()) {
        $persistentStore.write(oid, OPENID_KEY);
        capturedExtra += '\nopenId 已记录：' + mask(oid);
      }
      if (uid && !String($persistentStore.read(UNIONID_KEY) || '').trim()) {
        $persistentStore.write(uid, UNIONID_KEY);
        capturedExtra += '\nunionId 已记录：' + mask(uid);
      }
    } catch (e) {
      // 请求体不是 JSON，忽略
    }
  }

  if (!token || token.length < 8) {
    // 未登录状态下 Cookie 里没有凭证，正常现象，不打扰
    console.log('[南航抓取] 该请求未携带 cs1246643sso（可能还没登录）');
    if (capturedExtra) {
      $notification.post('✈️ 南方航空 · 凭证', '已记录 openId / unionId', capturedExtra.replace(/^\n/, ''));
    }
    return $done({});
  }

  // 完整原始 Cookie（签到脚本原样带上，避免缺 openid/unionId/SESSION-ID 被风控）
  const fullCookie = joinCookie(req.headers);

  const ckLines = readLines(STORE_KEY);
  const ckExists = ckLines.indexOf(token) >= 0;

  // 同步维护 csair_cookie，与 csair_ck 同下标
  const cookieLines = readLines(COOKIE_KEY);
  if (ckExists) {
    // 已存在：把同下标的完整 Cookie 刷新为最新
    const ci = ckLines.indexOf(token);
    if (ci >= 0 && fullCookie) {
      cookieLines[ci] = fullCookie;
      writeLines(COOKIE_KEY, cookieLines);
    }
  } else if (fullCookie) {
    cookieLines.push(fullCookie);
    writeLines(COOKIE_KEY, cookieLines);
  }

  if (ckExists && !capturedExtra) {
    console.log('[南航抓取] 凭证已存在，无变化：' + mask(token));
    return $done({});
  }

  if (!ckExists) {
    ckLines.push(token);
    const total = writeLines(STORE_KEY, ckLines);
    console.log(
      '[南航抓取] ' + (ckLines.length > 1 ? '新增' : '首次捕获') +
      ' 凭证 ' + mask(token) + '（长度 ' + token.length + '）共 ' + total + ' 条'
    );
    $notification.post(
      '✈️ 南方航空 · 凭证已捕获',
      ckExists ? '🔄 已更新' : (total > 1 ? '➕ 已追加账号' : '✅ 首次捕获'),
      '凭证：' + mask(token) +
      '\n已写入 csair_ck / csair_cookie，共 ' + total + ' 个账号' +
      capturedExtra +
      '\n现在可以等定时任务自动签到了'
    );
  } else if (capturedExtra) {
    console.log('[南航抓取] 已补充 openId / unionId');
    $notification.post('✈️ 南方航空 · 附加信息', '已记录 openId / unionId', capturedExtra.replace(/^\n/, ''));
  }

  $done({});
})();
