/**
 * ============================================================================
 *  中国南方航空（CSAIR）· 天天签到 · 里程奖励
 *  Loon 专用版 v2.0 · 完整适配 Loon 3.5.x（Build 983+，实测 3.5.3 (1014)）
 *  由青龙版 csair_signin.js v1.1 移植
 * ============================================================================
 *
 *  @name    南方航空签到
 *  @type    cron
 *  @cron    22 8 * * *
 *  @author  业务逻辑：Mist ｜ Loon 适配：lyaxjt0420
 *  @desc    南航天天签到。纯 HTTP，不需要 MITM 与证书。
 *
 * ----------------------------------------------------------------------------
 *  适配说明（针对 Loon 3.5.3 Build 1014）
 * ----------------------------------------------------------------------------
 *  1. 网络层用 $httpClient，并把超时交给原生 timeout（毫秒）处理。
 *     Loon 3.5.x 的 clearTimeout 不可靠，所以脚本内部不再自建定时器兜底。
 *  2. 强制 "auto-cookie": false。Loon 默认会在同一次执行中复用 Cookie，
 *     多账号场景下会把 A 号凭证串到 B 号，必须显式关闭。
 *  3. "binary-mode": false，并对 Uint8Array 返回值做 UTF-8 兜底解码。
 *  4. 凭证存储走 $persistentStore；插件安装时额外支持 $argument 传参。
 *  5. 启动日志打印 $loon 与 $script.name，方便排查版本问题。
 *  6. 全文只调用一次 $done()。
 *
 * ----------------------------------------------------------------------------
 *  安装方式一：插件（推荐）
 * ----------------------------------------------------------------------------
 *   Loon → 配置 → 插件 → 添加 →
 *   https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/csair.plugin
 *   参数在插件设置页填写，无需手动改持久存储。
 *
 *  安装方式二：直接加脚本（新版 Loon 3.5.1 build 983+）
 * ----------------------------------------------------------------------------
 *   [Script]
 *   cron "22 8 * * *" then script("脚本URL") with tag="南方航空签到", timeout=300
 *
 *   旧版 Loon（≤ build 982）请使用 README 里的旧语法。
 *
 * ----------------------------------------------------------------------------
 *  持久存储（不走插件时手工填写）
 * ----------------------------------------------------------------------------
 *   csair_ck          ★通道A  cs1246643sso 的值，多账号换行或 | 分隔
 *   csair_account     ★通道B  手机号#密码#openId#unionId[#sessionid]，多账号换行
 *   csair_sid         可选     全局 sessionid
 *   csair_mode        可选     all（默认）/ sign / probe
 *   csair_force       可选     1 = 忽略 08:00 时间窗
 *   csair_notify      可选     0 = 关闭推送
 *   csair_tag         可选     推送标题后缀
 *   csair_debug       可选     1 = 打印请求摘要
 *   csair_delay       可选     多账号间隔秒，默认 6-15
 *   csair_timeout     可选     单请求超时秒，默认 20
 *   csair_token_cache 自动     token 缓存（别手改）
 *
 * ----------------------------------------------------------------------------
 *  免责
 * ----------------------------------------------------------------------------
 *  仅把「每天点一次签到」自动化，不刷量、不并发、不改设备指纹。
 *  请合理设置频率：一天一次，排在 08:00 之后。
 * ============================================================================
 */

'use strict';

// ============================================================================
// 一、常量（全部来自抓包，原样照抄）
// ============================================================================

const HOST = 'wxapi.csair.com';
const APPID = 'wx729238547ac7a14c';
const PLATFORM = 'wxopen';
const API_QUERY = '?appid=' + APPID + '&wxchannel=' + PLATFORM + '&envVersion=release';
const MKT_QUERY = '?type=APPTYPE&chanel=ss&lang=zh';

const UA_MINI =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/144.0.0.0 Safari/537.36 MicroMessenger/7.0.20.1781(0x6700143B) ' +
  'NetType/WIFI MiniProgramEnv/Windows WindowsWechat/WMPF WindowsWechat(0x63090a13) ' +
  'UnifiedPCWindowsWechat(0xf2541f38) XWEB/25819';
const UA_H5 = UA_MINI;

const REFERER_MINI = 'https://servicewechat.com/' + APPID + '/472/page-frame.html';
const REFERER_H5 = 'https://wxapi.csair.com/h5/sign/';

const API = {
  LOGIN: '/mini/api/login/memberLogin',
  ACTIVITY: '/marketing-tools/activity/load',
  JOIN: '/marketing-tools/activity/join',
  CALENDAR: '/marketing-tools/sign/getSignCalendarNew',
  AWARD_LIST: '/marketing-tools/award/awardList',
  RIGHTS: '/marketing-tools/sign/rightsModule',
  PROGRESS: '/marketing-tools/sign/getSignProgress',
  AWARD_CT: '/marketing-tools/sign/getUserAwardContent',
};

const CODE = {
  OK: '0000',
  NEED_LOGIN: 'S0001',
  ALREADY: 'S2001',
  PROCESSING: '0150', // 签到请求已受理、服务端处理中（幂等，不当失败）
  PARAM_EMPTY: '22306',
  LOGIN_FAIL: '22314',
  BAD_PASSWORD: '10053',
  BAD_PARAM: '10400',
};

const K_CK = 'csair_ck';
const K_COOKIE = 'csair_cookie';
const K_ACCOUNT = 'csair_account';
const K_SID = 'csair_sid';
const K_MODE = 'csair_mode';
const K_FORCE = 'csair_force';
const K_NOTIFY = 'csair_notify';
const K_TAG = 'csair_tag';
const K_DEBUG = 'csair_debug';
const K_DELAY = 'csair_delay';
const K_TIMEOUT = 'csair_timeout';
const K_CACHE = 'csair_token_cache';

// ============================================================================
// 二、Loon 运行时适配层
// ============================================================================

const RUNTIME = typeof $loon === 'undefined' ? '未知' : String($loon);
const SCRIPT_NAME = typeof $script !== 'undefined' && $script && $script.name ? String($script.name) : '南方航空签到';

/** 插件参数：做成对象传进来是 Object，写成 JSON 字符串也能吃 */
function readArgument() {
  let arg = typeof $argument === 'undefined' ? null : $argument;
  if (arg === null || arg === undefined) return {};
  if (typeof arg === 'string') {
    const s = arg.trim();
    if (!s) return {};
    if (s.charAt(0) === '{') {
      try {
        const o = JSON.parse(s);
        return o && typeof o === 'object' ? o : {};
      } catch (e) {
        return {};
      }
    }
    // 简单 k=v&k=v 形式
    const o = {};
    s.split('&').forEach((kv) => {
      const i = kv.indexOf('=');
      if (i > 0) o[kv.slice(0, i)] = kv.slice(i + 1);
    });
    return o;
  }
  return typeof arg === 'object' ? arg : {};
}

const ARG = readArgument();

function argPick() {
  for (let i = 0; i < arguments.length; i++) {
    const v = arguments[i];
    if (v === undefined || v === null) continue;
    if (typeof v === 'string' && v.trim() === '') continue;
    return v;
  }
  return undefined;
}

const store = {
  read(k) {
    try {
      const v = $persistentStore.read(k);
      return v === null || v === undefined ? '' : String(v);
    } catch (e) {
      return '';
    }
  },
  write(k, v) {
    try {
      if (v === undefined || v === null) return $persistentStore.write(undefined, k);
      return $persistentStore.write(String(v), k);
    } catch (e) {
      return false;
    }
  },
};

function envStr(name, def) {
  const fromArg = ARG[name.replace(/^csair_/, '')];
  const v = argPick(fromArg, store.read(name));
  if (v === undefined) return def === undefined ? '' : def;
  const s = String(v).trim();
  return s === '' ? (def === undefined ? '' : def) : s;
}

function envNum(name, def) {
  const s = envStr(name, '');
  if (s === '') return def;
  const n = Number(s);
  return Number.isFinite(n) ? n : def;
}

function envFlag(name, def) {
  const v = argPick(ARG[name.replace(/^csair_/, '')], store.read(name));
  if (v === undefined) return def;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const s = String(v).trim().toLowerCase();
  if (s === '') return def;
  return ['0', 'off', 'false', 'no', 'n'].indexOf(s) < 0;
}

const DEBUG = envFlag(K_DEBUG, false);
const TIMEOUT_MS = Math.max(3, envNum(K_TIMEOUT, 20)) * 1000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

function bj(ms) {
  const d = new Date((ms === undefined ? Date.now() : ms) + 8 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return {
    y: d.getUTCFullYear(),
    m: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    h: d.getUTCHours(),
    mi: d.getUTCMinutes(),
    s: d.getUTCSeconds(),
    ymd: d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()),
    ym: d.getUTCFullYear() + p(d.getUTCMonth() + 1),
    hms: p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds()),
  };
}

function monthRange() {
  const t = bj();
  const last = new Date(Date.UTC(t.y, t.m, 0)).getUTCDate();
  const p = (n) => String(n).padStart(2, '0');
  return { start: t.ym + '01', end: t.ym + p(last) };
}

function mask(s, keep) {
  const t = String(s || '');
  const k = keep || 3;
  if (t.length <= k * 2) return t;
  return t.slice(0, k) + '*'.repeat(Math.min(6, t.length - k * 2)) + t.slice(-k);
}

function scrub(s) {
  return String(s || '')
    .replace(/("cnFullName"\s*:\s*)"[^"]*"/g, '$1"***"')
    .replace(/("enFullName"\s*:\s*)"[^"]*"/g, '$1"***"')
    .replace(/("certNo"\s*:\s*)"[^"]*"/g, '$1"***"')
    .replace(/("mobile"\s*:\s*)"[^"]*"/g, '$1"***"');
}

let notified = false;
function notify(title, body, url) {
  if (notified) return;
  notified = true;
  try {
    const attach = url ? { openUrl: String(url) } : undefined;
    $notification.post(String(title), '', String(body).slice(0, 900), attach);
  } catch (e) {
    console.log('[南航] 推送失败: ' + (e && e.message ? e.message : e));
  }
}

/** Loon 在极少数情况下会返回 Uint8Array，这里做 UTF-8 兜底解码 */
function toText(data) {
  if (data === null || data === undefined) return '';
  if (typeof data === 'string') return data;
  if (typeof data === 'object' && typeof data.length === 'number') {
    try {
      let out = '';
      const bytes = data;
      for (let i = 0; i < bytes.length; i++) {
        const b = bytes[i] & 0xff;
        if (b < 0x80) {
          out += String.fromCharCode(b);
        } else if (b >= 0xc0 && b < 0xe0 && i + 1 < bytes.length) {
          out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f));
          i += 1;
        } else if (b >= 0xe0 && b < 0xf0 && i + 2 < bytes.length) {
          out += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f));
          i += 2;
        } else if (b >= 0xf0 && i + 3 < bytes.length) {
          const cp =
            ((b & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f);
          const u = cp - 0x10000;
          out += String.fromCharCode(0xd800 + (u >> 10), 0xdc00 + (u & 0x3ff));
          i += 3;
        }
      }
      return out;
    } catch (e) {
      return String(data);
    }
  }
  return String(data);
}

// ============================================================================
// 三、HTTP（$httpClient / 原生 timeout）
// ============================================================================

function request(o) {
  return new Promise((resolve, reject) => {
    const url = String(o.url || '');
    if (!/^https?:\/\//i.test(url)) {
      reject(new Error('URL 非法: ' + url));
      return;
    }

    const opt = {
      url: url,
      timeout: TIMEOUT_MS,
      headers: Object.assign({}, o.headers || {}),
      'auto-cookie': false, // 多账号必须关闭，避免 Cookie 串号
      'auto-redirect': true,
      'binary-mode': false,
    };
    if (o.body !== undefined && o.body !== null) opt.body = o.body;

    const cb = (err, resp, data) => {
      if (err) {
        const msg = typeof err === 'string' ? err : (err && (err.localizedDescription || err.message)) || '网络错误';
        reject(new Error('请求失败: ' + msg));
        return;
      }
      let status = 0;
      if (resp) {
        if (typeof resp.status === 'number') status = resp.status;
        else if (typeof resp.statusCode === 'number') status = resp.statusCode;
      }
      resolve({
        status: status,
        headers: (resp && resp.headers) || {},
        body: toText(data),
      });
    };

    const method = String(o.method || 'GET').toUpperCase();
    try {
      if (method === 'GET') $httpClient.get(opt, cb);
      else $httpClient.post(opt, cb);
    } catch (e) {
      reject(new Error('$httpClient 调用失败: ' + (e && e.message ? e.message : e)));
    }
  });
}

class AuthError extends Error {
  constructor(msg) {
    super(msg || '认证失败：登录凭证无效');
    this.auth = true;
  }
}

// ============================================================================
// 四、账号解析 / 双通道鉴权
// ============================================================================

function splitMulti(raw) {
  return String(raw || '')
    .split(/[\n|]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseCk(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if (s.indexOf('=') >= 0) {
    const m = s.match(/cs1246643sso=([^;\s]+)/i) || s.match(/TOKEN=([^;\s]+)/i);
    if (m) return m[1].trim();
    s = s.split(/[;\s]+/).filter(Boolean)[0] || '';
    if (s.indexOf('=') >= 0) s = s.split('=')[1] || '';
  }
  return s.trim();
}

function parseAccount(line) {
  const p = String(line).split('#').map((s) => s.trim());
  return {
    mobile: p[0] || '',
    password: p[1] || '',
    openId: p[2] || '',
    unionId: p[3] || '',
    sid: p[4] || '',
  };
}

function buildLoginBody(acc) {
  return JSON.stringify({
    userId: acc.mobile,
    password: acc.password,
    openId: acc.openId,
    unionId: acc.unionId,
    appId: APPID,
    channel: PLATFORM,
    entrance: 'WXMPG',
    activity: 'WXMPG',
    unitChannel: 'MAAAB4',
    activityChannel: 'XCX1',
    formId: 'requestFormId:fail deprecated',
    loginType: 0,
    onRiskControl: '0',
    clientType: 'microsoft microsoft',
  });
}

async function login(acc, sid, log) {
  const url = 'https://' + HOST + API.LOGIN + API_QUERY;
  log('① 登录 ' + mask(acc.mobile, 3) + ' …（sessionid ' + (sid ? mask(sid, 12) : '缺失') + '）');

  const res = await request({
    url: url,
    method: 'POST',
    headers: {
      'User-Agent': UA_MINI,
      'content-type': 'application/json',
      accept: '*/*',
      channel: 'ecsair',
      xweb_xhr: '1',
      sessionid: sid || '',
      unnecessaryparam: acc.openId,
      referer: REFERER_MINI,
    },
    body: buildLoginBody(acc),
  });

  if (DEBUG) log('   HTTP ' + res.status + '（响应 ' + res.body.length + ' 字节，含个人隐私，不打印正文）');

  let data = null;
  try {
    data = JSON.parse(res.body);
  } catch (e) {
    throw new Error('登录响应不是 JSON（HTTP ' + res.status + '）：' + scrub(res.body.slice(0, 120)));
  }

  if (Array.isArray(data.memberList) && data.memberList.length) {
    const m = data.memberList[0];
    if (!m.token) throw new Error('登录返回无 token');
    return { token: m.token, member: m };
  }

  const code = String(data.code || '');
  const msg = String(data.message || data.errorMsg || '登录失败').replace(/\s+/g, ' ');
  if (/invalid session/i.test(res.body)) {
    throw new Error('网关会话失效（invalid session）：sessionid 缺失或已过期，请改走 csair_ck 通道');
  }
  if (code === CODE.PARAM_EMPTY) throw new Error('登录参数缺失（' + msg + '）：openId / unionId 未填全');
  if (code === CODE.LOGIN_FAIL) throw new Error('登录失败（22314）：账号密码错误，或 openId/unionId 与账号不匹配');
  if (code === CODE.BAD_PASSWORD) throw new Error('登录失败（10053）：' + msg);
  if (code === CODE.BAD_PARAM) throw new Error('请求参数有误（10400）：包体不是明文 JSON 或头部异常');
  throw new Error('登录失败：' + code + ' ' + msg);
}

// ============================================================================
// 五、签到域请求层
// ============================================================================

function mktHeaders(token, method, extraCookie) {
  // 优先使用抓取脚本保存的完整原始 Cookie（含 openid/unionId/SESSION-ID 等），
  // 没有时再退化为只拼 cs1246643sso / TOKEN / channel / csmbplogintype 四项。
  let cookie;
  if (extraCookie && String(extraCookie).trim()) {
    cookie = String(extraCookie).trim();
  } else {
    cookie = 'cs1246643sso=' + token + '; TOKEN=' + token + '; channel=csair; csmbplogintype=5';
  }
  const h = {
    'User-Agent': UA_H5,
    accept: 'application/json, text/plain, */*',
    referer: REFERER_H5,
    origin: 'https://wxapi.csair.com',
    cookie: cookie,
  };
  if (method !== 'GET') h['content-type'] = 'application/json';
  return h;
}

async function mkt(ctx, method, path, body, opts) {
  const o = opts || {};
  const url = /^https?:/.test(path) ? path : 'https://' + HOST + path;
  const headers = mktHeaders(ctx.token, method, ctx.fullCookie);
  const payload = method === 'GET' || body === undefined || body === null ? null : JSON.stringify(body);
  const retry = o.retry === undefined ? 2 : o.retry;

  let lastErr = null;
  for (let attempt = 0; attempt <= retry; attempt++) {
    let res;
    try {
      res = await request({ url: url, method: method, headers: Object.assign({}, headers), body: payload });
    } catch (e) {
      lastErr = e;
      if (attempt < retry) await sleep(800 + attempt * 900);
      continue;
    }
    if (DEBUG) ctx.log('   · ' + method + ' ' + path.split('?')[0] + ' → ' + res.status + ' ' + res.body.slice(0, 220));

    let data = null;
    try {
      data = JSON.parse(res.body);
    } catch (e) {
      lastErr = new Error('响应非 JSON（HTTP ' + res.status + '）：' + scrub(res.body.slice(0, 100)));
      if (attempt < retry) {
        await sleep(700);
        continue;
      }
      throw lastErr;
    }
    if (res.status === 401 || res.status === 403) throw new AuthError();
    const rc = String(data.respCode || '');
    if (rc === CODE.NEED_LOGIN) throw new AuthError('登录凭证为空（S0001）：CK 未携带或已失效');
    if (/^S0001\d/.test(rc)) throw new AuthError('获取用户登录信息失败（' + rc + '）：CK 已失效');
    if (res.status >= 500 || String(data.code || '') === '500') {
      const err = new Error('服务端 500（' + (data.message || 'Internal Server Error') + '）：多为 CK 畸形或已失效');
      err.retryLogin = true;
      throw err;
    }
    return data;
  }
  throw lastErr || new Error('请求失败：' + path);
}

// ============================================================================
// 六、业务
// ============================================================================

async function loadActivity(ctx) {
  const d = await mkt(ctx, 'POST', API.ACTIVITY + MKT_QUERY, { activityType: 'sign', channel: 'mini' });
  if (String(d.respCode) !== CODE.OK) throw new Error('活动装载失败：' + (d.respMsg || d.respCode));
  const list = (d.data && d.data.activityDtoList) || [];
  const item = list.find((x) => x.signActivity) || list[0];
  if (!item || !item.signActivity) throw new Error('活动装载成功但无 signActivity');
  const sa = item.signActivity;
  ctx.meta = {
    aid: d.data.aid || item.aid || '',
    uid: d.data.uid || item.uid || '',
    oneid: d.data.oneid || item.oneid || '',
    ffpTier: d.data.ffpTier || item.ffpTier || '',
    identifyStatus: d.data.identifyStatus || item.identifyStatus || '',
  };
  return sa;
}

async function loadCalendar(ctx) {
  const r = monthRange();
  const d = await mkt(ctx, 'GET', API.CALENDAR + MKT_QUERY + '&startQueryDate=' + r.start + '&endQueryDate=' + r.end);
  if (String(d.respCode) !== CODE.OK) throw new Error('日历查询失败：' + (d.respMsg || d.respCode));
  const data = d.data || {};
  let awards = [];
  try {
    awards = JSON.parse(data.awardDisplay || '[]');
  } catch (e) {
    awards = [];
  }
  return {
    signed: Array.isArray(data.dateList) ? data.dateList : [],
    firstSignDate: data.firstSignDate || null,
    awards: awards,
  };
}

function todayAward(cal, today) {
  return (cal.awards || []).find((a) => a && a.dateOfAward === today) || null;
}

function awardText(a) {
  if (!a) return '';
  const map = { mileageAward: '里程', lotteryAward: '抽奖机会', otherAward: '实物/券' };
  const kind = map[a.prizeType] || a.prizeType || '';
  const num = Number(a.num || 0);
  return kind + (num > 0 ? ' +' + num : '');
}

function inSignWindow(range, force) {
  if (force) return { ok: true, why: '已忽略时间窗（force）' };
  if (!range || typeof range !== 'string' || range.indexOf('-') < 0) return { ok: true, why: '' };
  const parts = range.split('-');
  const start = parts[0].trim();
  const end = parts[1].trim();
  const now = bj().hms;
  return {
    ok: now >= start && now <= end,
    why: '活动签到时间 ' + start + ' ~ ' + end + '，当前 ' + now,
  };
}

async function todayAwardRecord(ctx, today) {
  try {
    const d = await mkt(ctx, 'POST', API.AWARD_LIST + MKT_QUERY, {
      activityType: 'sign',
      awardStatus: 'all',
      pageNum: 1,
    });
    if (String(d.respCode) !== CODE.OK) return null;
    const list = (d.data && d.data.list) || [];
    return list.find((x) => x.rewardTime && bj(x.rewardTime).ymd === today) || null;
  } catch (e) {
    return null;
  }
}

// ============================================================================
// 七、token 缓存（持久存储）
// ============================================================================

function cacheLoad() {
  try {
    const raw = store.read(K_CACHE);
    if (!raw) return {};
    const j = JSON.parse(raw);
    return j && typeof j === 'object' ? j : {};
  } catch (e) {
    return {};
  }
}

function cacheGet(key) {
  const all = cacheLoad();
  const rec = all[key];
  if (!rec || !rec.token) return '';
  if (rec.ts && Date.now() - rec.ts > 20 * 86400 * 1000) return '';
  return rec.token;
}

function cacheGetFullCookie(key) {
  const all = cacheLoad();
  const rec = all[key];
  return (rec && rec.fullCookie) || '';
}

function cacheSet(key, token, extra) {
  if (!token) return;
  try {
    const all = cacheLoad();
    all[key] = Object.assign({ token: token, ts: Date.now() }, extra || {});
    store.write(K_CACHE, JSON.stringify(all));
  } catch (e) {
    if (DEBUG) console.log('[南航] 缓存写入失败: ' + (e && e.message));
  }
}

function cacheDel(key) {
  try {
    const all = cacheLoad();
    if (all[key]) {
      delete all[key];
      store.write(K_CACHE, JSON.stringify(all));
    }
  } catch (e) {
    if (DEBUG) console.log('[南航] 缓存清理失败: ' + (e && e.message));
  }
}

// ============================================================================
// 八、单账号执行
// ============================================================================

async function runAccount(item, cfg, idx) {
  const tag = '[南航#' + (idx + 1) + ']';
  const lines = [];
  const ctx = {
    token: '',
    fullCookie: '',
    log: (s) => console.log(tag + ' ' + s),
    out: (s) => {
      lines.push(s);
      console.log(tag + ' ' + s);
    },
    meta: {},
  };
  const today = bj().ymd;
  const res = { ok: false, lines: lines, mobileMask: '', cardMask: '', tier: '' };

  try {
    let member = null;
    const acc0 = item.account;
    const cacheKey = (acc0 && acc0.mobile) || ('ck' + idx);

    const doLogin = async () => {
      const acc = item.account;
      if (!acc || !acc.mobile || !acc.password) throw new Error('账号格式错误：至少需要 手机号#密码');
      if (!acc.openId || !acc.unionId) {
        throw new Error('缺少小程序身份：请按 手机号#密码#openId#unionId[#sessionid] 配置');
      }
      const r = await login(acc, acc.sid || cfg.sid, ctx.log);
      ctx.token = r.token;
      member = r.member;
      cacheSet(cacheKey, r.token, { mobile: acc.mobile });
      ctx.log('   token ✓ ' + mask(r.token, 6) + '（已写入持久存储）');
      return r;
    };

    if (item.ck) {
      ctx.token = item.ck;
      // 抓取脚本若保存了完整原始 Cookie（csair_cookie），原样带上，避免缺 openid/unionId/SESSION-ID 被风控
      ctx.fullCookie = item.fullCookie || '';
      // 若插件参数没传完整 cookie，回退到持久存储 csair_cookie（按下标取）
      if (!ctx.fullCookie) {
        const allCookies = splitMulti(store.read(K_COOKIE));
        ctx.fullCookie = allCookies[idx] || '';
      }
      ctx.log('① 使用 CK 直接鉴权（跳过登录）');
    } else {
      const cached = cacheGet(cacheKey);
      if (cached) {
        ctx.token = cached;
        ctx.fullCookie = cacheGetFullCookie(cacheKey);
        ctx.log('① 使用缓存 token（' + (acc0 ? mask(acc0.mobile, 3) : 'ck' + idx) + '）');
      } else {
        await doLogin();
      }
    }

    let sa = null;
    let calBefore = null;
    const prepare = async () => {
      sa = await loadActivity(ctx);
      calBefore = await loadCalendar(ctx);
    };
    try {
      await prepare();
    } catch (e) {
      const acc = item.account;
      const canLogin = !!(acc && acc.mobile && acc.password && acc.openId && acc.unionId);
      if ((e.auth || e.retryLogin) && canLogin) {
        ctx.log('   ⚠️ ' + e.message);
        ctx.log('   改用账号密码重新登录…');
        await doLogin();
        await prepare();
      } else {
        throw e;
      }
    }

    if (member) {
      const mobileMask = member['mobile-sensitive'] || mask(item.account.mobile, 3);
      const cardMask = member['cardNo-sensitive'] || '';
      ctx.log('   账号 ✓ ' + mobileMask + (cardMask ? ' / 明珠卡 ' + cardMask : '') + ' / 等级 ' + (member.loyaltyType || '?'));
      res.mobileMask = mobileMask;
      res.cardMask = cardMask;
      res.tier = member.loyaltyType || '';
    }

    const actName = sa.activityName || '天天签到';
    const period = (sa.startDate || '?') + ' ~ ' + (sa.endDate || '?');
    ctx.log('② 活动 ✓ ' + actName + '（id=' + sa.activityId + '，' + period + '，' + (sa.status || '?') + '）');
    if (ctx.meta.ffpTier) ctx.log('   会员等级 ' + ctx.meta.ffpTier + '｜实名 ' + (ctx.meta.identifyStatus || '?'));

    if (String(sa.status) !== 'enable') throw new Error('活动未开启（status=' + sa.status + '），本期可能已结束');
    if (sa.startDate && today < sa.startDate) throw new Error('本期活动未开始（' + sa.startDate + ' 起）');
    if (sa.endDate && today > sa.endDate) throw new Error('本期活动已结束（' + sa.endDate + ' 止）');

    const identRaw = ctx.meta.identifyStatus;
    const identified = identRaw === true || identRaw === 'true' || identRaw === 'Y' || identRaw === 1 || identRaw === '1';
    if (sa.needIdentify === true && identRaw !== '' && identRaw !== null && identRaw !== undefined && !identified) {
      throw new Error('账号未实名（identifyStatus=' + identRaw + '），活动要求实名后才能签');
    }

    const alreadySigned = calBefore.signed.indexOf(today) >= 0;
    ctx.log('③ 今日 ' + today + '：' + (alreadySigned ? '已签到' : '未签到') + '｜本月已签 ' + calBefore.signed.length + ' 天');
    const ta = todayAward(calBefore, today);
    if (ta) ctx.log('   今日奖励：' + awardText(ta) + (ta.isGain ? '（已获得）' : '（未发放）'));

    let joinMsg = '';
    let joinCode = '';
    let joinedNow = false;

    if (cfg.mode === 'probe') {
      ctx.log('④ 体检模式：不执行签到');
    } else if (alreadySigned) {
      ctx.log('④ 今天已经签过，跳过 join');
      joinCode = CODE.ALREADY;
      joinMsg = '今天已经签到';
    } else {
      const w = inSignWindow(sa.signTimeRange, cfg.force);
      if (!w.ok) throw new Error('不在签到时间窗内（' + w.why + '），请把定时任务排在 08:00 之后，或打开「忽略时间窗」');
      if (w.why) ctx.log('   ' + w.why);

      let lastErr = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const d = await mkt(ctx, 'POST', API.JOIN + MKT_QUERY, {
            activityType: 'sign',
            channel: 'mini',
            entrance: 1,
          });
          joinCode = String(d.respCode || '');
          if (joinCode === CODE.OK) {
            joinMsg = (d.data && d.data.result) || '签到成功';
            joinedNow = true;
            break;
          }
          if (joinCode === CODE.ALREADY) {
            joinMsg = d.respMsg || '今天已经签到';
            break;
          }
          if (joinCode === CODE.PROCESSING) {
            // 0150：签到请求已受理、服务端处理中（幂等），不算失败，交给日历核对
            joinMsg = d.respMsg || '签到中，请稍等';
            joinCode = CODE.PROCESSING;
            break;
          }
          lastErr = new Error(d.respMsg || ('签到失败：' + joinCode));
        } catch (e) {
          if (e.auth) throw e;
          lastErr = e;
        }
        if (attempt === 0) await sleep(1500 + randInt(0, 1200));
      }
      if (!joinedNow && joinCode !== CODE.ALREADY && joinCode !== CODE.PROCESSING) throw lastErr || new Error('签到失败');
      if (joinedNow || joinCode === CODE.PROCESSING) ctx.log('④ join → ' + joinMsg);
    }

    const calAfter = await loadCalendar(ctx);
    const signedNow = calAfter.signed.indexOf(today) >= 0;
    const gainAward = todayAward(calAfter, today);

    if (cfg.mode === 'probe') {
      ctx.out('   [体检] ' + (signedNow ? '今日已签' : '今日未签') + '｜本月 ' + calAfter.signed.length + ' 天');
    } else if (signedNow) {
      const rec = await todayAwardRecord(ctx, today);
      const statusText = rec && rec.awardStatus
        ? rec.awardStatus === 'waitReceive'
          ? '待发放（72h 内自动到账）'
          : rec.awardStatus === 'received'
            ? '已到账'
            : rec.awardStatus
        : '';
      ctx.out(joinedNow || joinCode === CODE.PROCESSING ? '✅ 签到成功：' + joinMsg : '✅ 今日已签到（无需重复）');
      if (gainAward && Number(gainAward.num) > 0) {
        ctx.out('   奖励：' + awardText(gainAward) + (statusText ? '｜' + statusText : ''));
      } else if (statusText) {
        ctx.out('   奖励状态：' + statusText);
      }
      try {
        const pg = await mkt(ctx, 'GET', API.PROGRESS + MKT_QUERY);
        if (String(pg.respCode) === CODE.OK && pg.data && pg.data.signSerial) {
          ctx.out('   连续签到：' + pg.data.signSerial + ' 天');
        }
      } catch (e) { /* ignore */ }
      ctx.out('   本月已签 ' + calAfter.signed.length + ' 天');
    } else {
      throw new Error('签到接口返回成功，但日历里仍没有今日记录，请手动核对');
    }

    try {
      const ac = await mkt(ctx, 'GET', API.AWARD_CT + MKT_QUERY);
      if (String(ac.respCode) === CODE.OK && Array.isArray(ac.data)) {
        const pend = ac.data.filter((x) => x && x.awardStatus === 'notComplete');
        if (pend.length) {
          ctx.log('   连签奖励（未达成）：' + pend.map((x) => '第' + (x.signDay || '?') + '天 ' + (x.awardName || '')).join('，'));
        }
      }
    } catch (e) { /* 锦上添花 */ }

    res.ok = joinCode === CODE.OK || joinCode === CODE.ALREADY || joinCode === CODE.PROCESSING || cfg.mode === 'probe';
  } catch (e) {
    if (e && e.auth) {
      ctx.out('⛔ 登录凭证失效：' + e.message);
      ctx.out('   凭证已过期，请重新打开微信南航小程序让抓取脚本更新全套 Cookie');
      // 凭证失效时清掉本账号的旧缓存，避免下次继续拿过期 token
      try {
        const cacheKey = (item.account && item.account.mobile) || ('ck' + idx);
        if (cacheKey) cacheDel(cacheKey);
      } catch (_) { /* ignore */ }
    } else {
      ctx.out('⛔ ' + (e && e.message ? e.message : e));
    }
    res.ok = false;
  }

  return res;
}

// ============================================================================
// 九、配置 / 入口
// ============================================================================

function loadConfig() {
  const rawCks = splitMulti(envStr(K_CK, ''));
  // 完整原始 Cookie（抓取脚本保存），与 cks 按下标一一对应；没有则为空串
  const rawCookies = splitMulti(envStr(K_COOKIE, ''));

  const cks = rawCks.map(parseCk);

  const accs = splitMulti(envStr(K_ACCOUNT, ''))
    .map((s) => s.trim())
    .filter((s) => s && s.charAt(0) !== '#')
    .map(parseAccount);

  const n = Math.max(cks.length, accs.length);
  const items = [];
  for (let i = 0; i < n; i++) {
    let ck = cks[i] || '';
    let fullCookie = rawCookies[i] || '';
    // 插件参数没填时，从持久存储兜底读取（抓取脚本写入的 csair_ck / csair_cookie）
    if (!ck) ck = splitMulti(store.read(K_CK))[i] || '';
    if (!fullCookie) fullCookie = splitMulti(store.read(K_COOKIE))[i] || '';
    items.push({
      ck: ck,
      fullCookie: fullCookie,
      account: accs[i] || null,
    });
  }

  let mode = envStr(K_MODE, 'all').toLowerCase();
  if (['all', 'sign', 'probe'].indexOf(mode) < 0) mode = 'all';

  return {
    items: items,
    mode: mode,
    sid: envStr(K_SID, ''),
    delay: envStr(K_DELAY, '6-15'),
    tag: envStr(K_TAG, ''),
    notify: envFlag(K_NOTIFY, true),
    force: envFlag(K_FORCE, false),
  };
}

function delayRange(s) {
  const m = String(s || '').match(/^(\d+)\s*-\s*(\d+)$/);
  if (m) return [Number(m[1]), Number(m[2])];
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? [n, n] : [6, 15];
}

async function main() {
  const cfg = loadConfig();

  console.log('============ 南方航空 · 天天签到 ============');
  console.log('运行环境 ' + RUNTIME + '｜脚本 ' + SCRIPT_NAME);
  console.log('时间 ' + bj().ymd + ' ' + bj().hms + '（UTC+8）｜模式 ' + cfg.mode);

  if (!cfg.items.length) {
    console.log('[南航] ❌ 未配置 CK 或账号');
    console.log('[南航]    A 通道：csair_ck = cs1246643sso 的值');
    console.log('[南航]    B 通道：csair_account = 手机号#密码#openId#unionId[#sessionid]');
    notify('⚠️ 南航签到未配置', '请在插件参数或持久存储中填写凭证', 'loon://');
    return;
  }
  console.log('[南航] 共 ' + cfg.items.length + ' 个账号\n');

  const all = [];
  const dr = delayRange(cfg.delay);

  for (let i = 0; i < cfg.items.length; i++) {
    all.push(await runAccount(cfg.items[i], cfg, i));
    console.log('');
    if (i < cfg.items.length - 1) {
      const wait = randInt(dr[0], dr[1]);
      console.log('[南航] ⏳ ' + wait + 's 后处理下一个账号…\n');
      await sleep(wait * 1000);
    }
  }

  const okCount = all.filter((r) => r.ok).length;
  const title =
    (okCount === all.length ? '✅ 南航签到 ' : '⚠️ 南航签到 ') + okCount + '/' + all.length + (cfg.tag ? '（' + cfg.tag + '）' : '');

  const body = [];
  all.forEach((r, i) => {
    body.push('【账号' + (i + 1) + '】' + (r.ok ? '成功' : '失败'));
    if (r.mobileMask || r.tier) {
      body.push('　' + [r.mobileMask, r.tier ? '等级' + r.tier : ''].filter(Boolean).join(' '));
    }
    r.lines.forEach((l) => body.push('　' + l.replace(/^\s*/, '')));
    body.push('');
  });

  if (cfg.notify) {
    console.log('========== 推送正文 ==========\n' + body.join('\n'));
    notify(title, body.join('\n'));
  } else {
    console.log('\n[南航] 汇总: ' + title);
  }
}

let finished = false;
function finish() {
  if (finished) return;
  finished = true;
  try {
    $done({});
  } catch (e) {
    /* 非 Loon 环境忽略 */
  }
}

main()
  .catch((e) => {
    console.log('[南航] ⛔ 未捕获异常: ' + (e && e.stack ? e.stack : e));
    notify('⚠️ 南航签到异常', String(e && e.message ? e.message : e).slice(0, 160));
  })
  .then(finish);
