/*
------------------------------------------
@Author: Xhy333
@Name: 汤小嘟养成记 · CK 抓取（Loon）
@Adapt: lyaxjt0420（QX → Loon）
@Source: https://raw.githubusercontent.com/Xhy333/QuantumultX/refs/heads/main/ZDH/Tangdaren.js
@Date: 2026.12.19
------------------------------------------
作用：从小程序 /h5/ 接口里取 wid + token，写进 Loon 持久化，供 tangdaren.js 定时任务读取。
  · 请求分支：从 URL / Referer / body / x-wid 头里找 wid，配合 token 头入库
  · 响应分支：从返回 JSON 里找 wid 与 token（登录接口最稳）
  · 认不出 wid 但拿到了 token，就先按 token 模式存起来，下次抓到 wid 会自动补全
共用存储：
  QH_TDR            → 账号列表，wid 用 & 分隔，token 模式写成 #token
  QH_TDR_CK_<wid>   → 单账号明细 {wid, token, savedAt}
  QH_TDR_DEBUG      → 填 true 打开调试日志
------------------------------------------
*/

const PREFS_KEY = 'QH_TDR';
const CK_PREFIX = 'QH_TDR_CK_';

const pref = (k) => { try { return $persistentStore.read(k); } catch (e) { return null; } };
const prefBool = (k, d) => {
  const v = pref(k);
  if (v === null || v === undefined || v === '') return d;
  return String(v) === 'true' || String(v) === '1';
};
const prefSet = (k, v) => { $persistentStore.write(String(v), k); };
const notify = (t, s, b) => $notification.post(t, s, b || '');

const DBG = prefBool('QH_TDR_DEBUG', false);
const hasResponse = typeof $response !== 'undefined' && !!$response;
const hasRequest = typeof $request !== 'undefined' && !!$request;

function listRead() {
  return (pref(PREFS_KEY) || '').split('&').map(s => s.trim()).filter(Boolean);
}
function listWrite(arr) { prefSet(PREFS_KEY, arr.join('&')); }

function saveCk(wid, token, from) {
  if (!wid || !/\d{4,}/.test(String(wid))) return false;
  let old = {};
  try { old = JSON.parse(pref(CK_PREFIX + wid) || '{}') || {}; } catch (e) { old = {}; }
  const finalToken = token || old.token || '';
  prefSet(CK_PREFIX + wid, JSON.stringify({ wid: String(wid), token: finalToken, savedAt: Date.now() }));

  let list = listRead();
  if (finalToken) {
    // token 模式入库过就先摘掉，避免同一账号留两份
    const cleaned = list.filter(x => !(x.charAt(0) === '#' && x.slice(1) === finalToken));
    if (cleaned.length !== list.length) { list = cleaned; listWrite(list); }
  }
  if (list.indexOf(String(wid)) < 0) {
    list.push(String(wid));
    listWrite(list);
    notify('汤小嘟 · CK', '抓取成功', `🟢 新增账号 wid=${wid}\n共 ${list.length} 个账号`);
    console.log(`🟢 新增 wid=${wid} token=${finalToken ? '有' : '无'} 来源=${from}`);
  } else {
    console.log(`🟢 更新 wid=${wid} token=${finalToken ? '有' : '无'} 来源=${from}`);
  }
  return true;
}

function saveTokenOnly(token) {
  if (!token || String(token).length < 12) return false;
  const list = listRead();
  const tag = '#' + token;
  if (list.indexOf(tag) >= 0) return false;
  const keep = list.filter(x => x.charAt(0) !== '#');
  keep.push(tag);
  listWrite(keep);
  notify('汤小嘟 · CK', '抓到 token', '没认出 wid，先按 token 模式入库\n' + String(token).slice(0, 18) + '…\n下次进游戏出现 wid 会自动补全');
  console.log('🟡 仅抓到 token，已按 token 模式入库');
  return true;
}

function findWidDeep(obj, depth) {
  if (!obj || depth > 5) return '';
  if (Array.isArray(obj)) {
    for (const it of obj) {
      const r = findWidDeep(it, depth + 1);
      if (r) return r;
    }
    return '';
  }
  if (typeof obj !== 'object') return '';
  const keys = ['wid', 'wxWid', 'userWid', 'wmWid', 'widStr'];
  for (const k of keys) {
    const v = obj[k];
    if (v !== undefined && v !== null && /^\d{4,}$/.test(String(v))) return String(v);
  }
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (v && typeof v === 'object') {
      const r = findWidDeep(v, depth + 1);
      if (r) return r;
    }
  }
  return '';
}

function pick(str, re) {
  const m = String(str || '').match(re);
  return m ? m[1] : '';
}

/* ---------------- 响应分支 ---------------- */
if (hasResponse) {
  try {
    const bodyStr = String($response.body || '');
    let d = null;
    try { d = JSON.parse(bodyStr); } catch (e) { d = null; }
    if (d) {
      const data = (d.data !== undefined && d.data !== null) ? d.data : d;
      const tkRes = data && (data.token || data.accessToken || data.access_token);
      const hdr = ($request && $request.headers) || {};
      const tkReq = hdr.token || hdr.Token || '';
      const wid = findWidDeep(d, 0);
      if (wid && (tkRes || tkReq)) {
        saveCk(wid, String(tkRes || tkReq), '响应体');
      } else if (DBG) {
        console.log('🎯 响应里没有 wid | ' + String(($request && $request.url) || '').slice(0, 90) + ' | ' + bodyStr.slice(0, 160));
      }
    } else if (DBG) {
      console.log('🎯 响应非 JSON: ' + bodyStr.slice(0, 120));
    }
  } catch (e) {
    console.log('响应抓取异常: ' + ((e && e.message) || e));
  }
  $done({});
} else if (hasRequest) {
  /* ---------------- 请求分支 ---------------- */
  try {
    const url = $request.url || '';
    const hdrs = $request.headers || {};
    const bodyStr = String($request.body || '');
    const ref = hdrs.Referer || hdrs.referer || '';
    const token = hdrs.token || hdrs.Token || hdrs.authorization || '';
    const host = (url.match(/^https?:\/\/([^/]+)/) || [])[1] || '';
    const bodyFlat = bodyStr.split(String.fromCharCode(92)).join('');

    let wid = pick(url, /[?&](?:wid|wxWid|userWid|wmWid)=(\d{4,})/i)
      || pick(ref, /[?&](?:wid|wxWid|userWid|wmWid)=(\d{4,})/i)
      || pick(bodyFlat, /"wid"\s*:\s*"?(\d{4,})"?/i)
      || pick(bodyFlat, /[?&]wid=(\d{4,})/i);

    if (!wid) {
      const hw = String(hdrs['x-wid'] || hdrs.wid || hdrs['x-wx-wid'] || '');
      if (/^\d{4,}$/.test(hw)) wid = hw;
    }
    if (!wid) {
      try { wid = pick(decodeURIComponent(url), /[?&]wid=(\d{4,})/i); } catch (e) { wid = ''; }
    }

    if (wid) {
      saveCk(wid, token, '请求头');
    } else if (/\/h5\//.test(url) || (token && /weimob/i.test(host))) {
      if (token) saveTokenOnly(token);
      if (DBG) {
        console.log('🎯 未取到 wid | ' + url + '\n headers=' + JSON.stringify(hdrs).slice(0, 400) + '\n body=' + bodyStr.slice(0, 200));
      }
    }
  } catch (e) {
    console.log('请求抓取异常: ' + ((e && e.message) || e));
  }
  $done({});
} else {
  // 手动运行（没有 $request / $response）时，打印当前账号，方便核对
  const list = listRead();
  const lines = list.map((item, i) => {
    if (item.charAt(0) === '#') return `账号${i + 1}: token 模式 ${item.slice(1, 17)}…`;
    let tk = '';
    try { tk = (JSON.parse(pref(CK_PREFIX + item) || '{}') || {}).token || ''; } catch (e) { tk = ''; }
    return `账号${i + 1}: wid=${item} token=${tk ? '有' : '无'}`;
  });
  const body = list.length ? lines.join('\n') : '还没有账号，打开小程序进「我的」页抓一次';
  console.log(body);
  notify('汤小嘟 · CK 状态', `${list.length} 个账号`, body);
  $done();
}
