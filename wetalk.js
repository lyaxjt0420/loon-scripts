//2026/12/23
/*
@Name：WeTalk 每日签到与视频奖励 · Loon 版
@Author：TG@ZenMoFiShi（原作 QX） | 转换适配：lyaxjt0420
@Version：1.0.1 (Loon)
@Desc：$prefs → $persistentStore、$task.fetch → $httpClient（Promise 包装）、$notify → $notification.post；
       [rewrite_local] 拆成 [Script] http-request / http-response，[task_local] 换成 [Script] cron（require-devices Loon 不支持已去掉）
       Loon 插件：https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/wetalk.plugin
@Notes：Loon 没有 QX 的 policy 出口概念，脚本一律走默认路由；首次需打开 WeTalk「我的」页抓一次 CK
*/

function wtUtf8(str) {
  const s = String(str);
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) {
      out += String.fromCharCode(c);
    } else if (c < 0x800) {
      out += String.fromCharCode(0xC0 | (c >> 6), 0x80 | (c & 0x3F));
    } else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
      const c2 = s.charCodeAt(++i);
      const cp = 0x10000 + ((c - 0xD800) << 10) + (c2 - 0xDC00);
      out += String.fromCharCode(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3F), 0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F));
    } else {
      out += String.fromCharCode(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
    }
  }
  return out;
}
function MD5Raw(string) {
  function RotateLeft(lValue, iShiftBits) { return (lValue << iShiftBits) | (lValue >>> (32 - iShiftBits)); }
  function AddUnsigned(lX, lY) {
    const lX4 = lX & 0x40000000, lY4 = lY & 0x40000000, lX8 = lX & 0x80000000, lY8 = lY & 0x80000000;
    const lResult = (lX & 0x3FFFFFFF) + (lY & 0x3FFFFFFF);
    if (lX4 & lY4) return lResult ^ 0x80000000 ^ lX8 ^ lY8;
    if (lX4 | lY4) return (lResult & 0x40000000) ? (lResult ^ 0xC0000000 ^ lX8 ^ lY8) : (lResult ^ 0x40000000 ^ lX8 ^ lY8);
    return lResult ^ lX8 ^ lY8;
  }
  function F(x, y, z) { return (x & y) | ((~x) & z); }
  function G(x, y, z) { return (x & z) | (y & (~z)); }
  function H(x, y, z) { return x ^ y ^ z; }
  function I(x, y, z) { return y ^ (x | (~z)); }
  function FF(a, b, c, d, x, s, ac) { a = AddUnsigned(a, AddUnsigned(AddUnsigned(F(b, c, d), x), ac)); return AddUnsigned(RotateLeft(a, s), b); }
  function GG(a, b, c, d, x, s, ac) { a = AddUnsigned(a, AddUnsigned(AddUnsigned(G(b, c, d), x), ac)); return AddUnsigned(RotateLeft(a, s), b); }
  function HH(a, b, c, d, x, s, ac) { a = AddUnsigned(a, AddUnsigned(AddUnsigned(H(b, c, d), x), ac)); return AddUnsigned(RotateLeft(a, s), b); }
  function II(a, b, c, d, x, s, ac) { a = AddUnsigned(a, AddUnsigned(AddUnsigned(I(b, c, d), x), ac)); return AddUnsigned(RotateLeft(a, s), b); }
  function ConvertToWordArray(str) {
    const lMessageLength = str.length;
    const lNumberOfWords_temp1 = lMessageLength + 8;
    const lNumberOfWords_temp2 = (lNumberOfWords_temp1 - (lNumberOfWords_temp1 % 64)) / 64;
    const lNumberOfWords = (lNumberOfWords_temp2 + 1) * 16;
    const lWordArray = Array(lNumberOfWords - 1).fill(0);
    let lBytePosition = 0, lByteCount = 0;
    while (lByteCount < lMessageLength) {
      const lWordCount = (lByteCount - (lByteCount % 4)) / 4;
      lBytePosition = (lByteCount % 4) * 8;
      lWordArray[lWordCount] |= str.charCodeAt(lByteCount) << lBytePosition;
      lByteCount++;
    }
    const lWordCount = (lByteCount - (lByteCount % 4)) / 4;
    lBytePosition = (lByteCount % 4) * 8;
    lWordArray[lWordCount] |= 0x80 << lBytePosition;
    lWordArray[lNumberOfWords - 2] = lMessageLength << 3;
    lWordArray[lNumberOfWords - 1] = lMessageLength >>> 29;
    return lWordArray;
  }
  function WordToHex(lValue) {
    let WordToHexValue = '';
    for (let lCount = 0; lCount <= 3; lCount++) {
      const lByte = (lValue >>> (lCount * 8)) & 255;
      const WordToHexValue_temp = '0' + lByte.toString(16);
      WordToHexValue += WordToHexValue_temp.substr(WordToHexValue_temp.length - 2, 2);
    }
    return WordToHexValue;
  }
  const x = ConvertToWordArray(string);
  let a = 0x67452301, b = 0xEFCDAB89, c = 0x98BADCFE, d = 0x10325476;
  const S11 = 7, S12 = 12, S13 = 17, S14 = 22, S21 = 5, S22 = 9, S23 = 14, S24 = 20;
  const S31 = 4, S32 = 11, S33 = 16, S34 = 23, S41 = 6, S42 = 10, S43 = 15, S44 = 21;
  for (let k = 0; k < x.length; k += 16) {
    const AA = a, BB = b, CC = c, DD = d;
    a = FF(a,b,c,d,x[k+0],S11,0xD76AA478); d = FF(d,a,b,c,x[k+1],S12,0xE8C7B756); c = FF(c,d,a,b,x[k+2],S13,0x242070DB); b = FF(b,c,d,a,x[k+3],S14,0xC1BDCEEE);
    a = FF(a,b,c,d,x[k+4],S11,0xF57C0FAF); d = FF(d,a,b,c,x[k+5],S12,0x4787C62A); c = FF(c,d,a,b,x[k+6],S13,0xA8304613); b = FF(b,c,d,a,x[k+7],S14,0xFD469501);
    a = FF(a,b,c,d,x[k+8],S11,0x698098D8); d = FF(d,a,b,c,x[k+9],S12,0x8B44F7AF); c = FF(c,d,a,b,x[k+10],S13,0xFFFF5BB1); b = FF(b,c,d,a,x[k+11],S14,0x895CD7BE);
    a = FF(a,b,c,d,x[k+12],S11,0x6B901122); d = FF(d,a,b,c,x[k+13],S12,0xFD987193); c = FF(c,d,a,b,x[k+14],S13,0xA679438E); b = FF(b,c,d,a,x[k+15],S14,0x49B40821);
    a = GG(a,b,c,d,x[k+1],S21,0xF61E2562); d = GG(d,a,b,c,x[k+6],S22,0xC040B340); c = GG(c,d,a,b,x[k+11],S23,0x265E5A51); b = GG(b,c,d,a,x[k+0],S24,0xE9B6C7AA);
    a = GG(a,b,c,d,x[k+5],S21,0xD62F105D); d = GG(d,a,b,c,x[k+10],S22,0x02441453); c = GG(c,d,a,b,x[k+15],S23,0xD8A1E681); b = GG(b,c,d,a,x[k+4],S24,0xE7D3FBC8);
    a = GG(a,b,c,d,x[k+9],S21,0x21E1CDE6); d = GG(d,a,b,c,x[k+14],S22,0xC33707D6); c = GG(c,d,a,b,x[k+3],S23,0xF4D50D87); b = GG(b,c,d,a,x[k+8],S24,0x455A14ED);
    a = GG(a,b,c,d,x[k+13],S21,0xA9E3E905); d = GG(d,a,b,c,x[k+2],S22,0xFCEFA3F8); c = GG(c,d,a,b,x[k+7],S23,0x676F02D9); b = GG(b,c,d,a,x[k+12],S24,0x8D2A4C8A);
    a = HH(a,b,c,d,x[k+5],S31,0xFFFA3942); d = HH(d,a,b,c,x[k+8],S32,0x8771F681); c = HH(c,d,a,b,x[k+11],S33,0x6D9D6122); b = HH(b,c,d,a,x[k+14],S34,0xFDE5380C);
    a = HH(a,b,c,d,x[k+1],S31,0xA4BEEA44); d = HH(d,a,b,c,x[k+4],S32,0x4BDECFA9); c = HH(c,d,a,b,x[k+7],S33,0xF6BB4B60); b = HH(b,c,d,a,x[k+10],S34,0xBEBFBC70);
    a = HH(a,b,c,d,x[k+13],S31,0x289B7EC6); d = HH(d,a,b,c,x[k+0],S32,0xEAA127FA); c = HH(c,d,a,b,x[k+3],S33,0xD4EF3085); b = HH(b,c,d,a,x[k+6],S34,0x04881D05);
    a = HH(a,b,c,d,x[k+9],S31,0xD9D4D039); d = HH(d,a,b,c,x[k+12],S32,0xE6DB99E5); c = HH(c,d,a,b,x[k+15],S33,0x1FA27CF8); b = HH(b,c,d,a,x[k+2],S34,0xC4AC5665);
    a = II(a,b,c,d,x[k+0],S41,0xF4292244); d = II(d,a,b,c,x[k+7],S42,0x432AFF97); c = II(c,d,a,b,x[k+14],S43,0xAB9423A7); b = II(b,c,d,a,x[k+5],S44,0xFC93A039);
    a = II(a,b,c,d,x[k+12],S41,0x655B59C3); d = II(d,a,b,c,x[k+3],S42,0x8F0CCC92); c = II(c,d,a,b,x[k+10],S43,0xFFEFF47D); b = II(b,c,d,a,x[k+1],S44,0x85845DD1);
    a = II(a,b,c,d,x[k+8],S41,0x6FA87E4F); d = II(d,a,b,c,x[k+15],S42,0xFE2CE6E0); c = II(c,d,a,b,x[k+6],S43,0xA3014314); b = II(b,c,d,a,x[k+13],S44,0x4E0811A1);
    a = II(a,b,c,d,x[k+4],S41,0xF7537E82); d = II(d,a,b,c,x[k+11],S42,0xBD3AF235); c = II(c,d,a,b,x[k+2],S43,0x2AD7D2BB); b = II(b,c,d,a,x[k+9],S44,0xEB86D391);
    a = AddUnsigned(a,AA); b = AddUnsigned(b,BB); c = AddUnsigned(c,CC); d = AddUnsigned(d,DD);
  }
  return (WordToHex(a) + WordToHex(b) + WordToHex(c) + WordToHex(d)).toLowerCase();
}

function MD5(raw) { return MD5Raw(wtUtf8(raw)); }


const WT_NAME = 'WeTalk';
const WT_VER = '1.0.1';
const WT_STORE = 'wetalk_loon_accounts_v3';
const WT_INVITER = 'wetalk_loon_inviter';
const WT_SECRET = '0fOiukQq7jXZV2GRi9LGlO';
const WT_HOST = 'https://api.wetalkapp.com/app/';
const WT_VIDEO_COUNT = 5;
const WT_VIDEO_GAP = 30000;
const WT_HTTP_TIMEOUT = 15000;   // 单请求超时（毫秒）
const WT_HARD_TIMEOUT = 20000;   // JS 兜底硬超时（毫秒）
const wtIsRequest = typeof $request !== 'undefined' && !!$request;
const wtIsResponse = typeof $response !== 'undefined' && !!$response;

function wtDecode(value) {
  try { return decodeURIComponent(String(value || '')); } catch (_) { return String(value || ''); }
}
function wtParse(text) {
  const result = {};
  String(text || '').split('&').forEach(pair => {
    if (!pair) return;
    const i = pair.indexOf('=');
    if (i > 0) result[pair.slice(0, i)] = pair.slice(i + 1);
  });
  return result;
}
function wtCapture(request) {
  const url = String(request.url || '');
  if (url.indexOf('?') >= 0) return wtParse(url.split('?')[1].split('#')[0]);
  return wtParse(request.body || '');
}
function wtSignDate() {
  const d = new Date();
  const z = n => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${z(d.getUTCMonth() + 1)}-${z(d.getUTCDate())} ${z(d.getUTCHours())}:${z(d.getUTCMinutes())}:${z(d.getUTCSeconds())}`;
}
function wtSigned(account, extra) {
  const p = {};
  Object.keys(account.raw).forEach(k => {
    if (k !== 'sign' && k !== 'signDate') p[k] = wtDecode(account.raw[k]);
  });
  Object.keys(extra || {}).forEach(k => { p[k] = extra[k]; });
  p.signDate = wtSignDate();
  const plain = Object.keys(p).sort().map(k => `${k}=${p[k]}`).join('&');
  p.sign = MD5(plain + WT_SECRET);
  return p;
}
function wtHeaders(account) {
  const h = {};
  Object.keys(account.headers || {}).forEach(k => {
    const lower = k.toLowerCase();
    if (['content-length', 'host', ':authority', ':method', ':path', ':scheme', 'cookie'].indexOf(lower) < 0) h[k] = account.headers[k];
  });
  h.Host = 'api.wetalkapp.com';
  h.Accept = 'application/json';
  if (!h['User-Agent'] && !h['user-agent']) h['User-Agent'] = account.ua || 'WeTalk/1.9.4 Alamofire/5.11.2';
  return h;
}
function wtLog(text) { console.log('[WeTalk] ' + text); }
function wtBanner(text) { wtLog('━━━ ' + text + ' ━━━'); }
function wtStep(text) { wtLog('▶ ' + text); }
function wtOK(text) { wtLog('  ✓ ' + text); }
function wtWarn(text) { wtLog('  ! ' + text); }
function wtElapsed(t) {
  const ms = Date.now() - Number(t || 0);
  return ms < 1000 ? ms + 'ms' : (ms / 1000).toFixed(1) + 's';
}
function wtMask(s) {
  s = String(s || '');
  if (!s) return '无';
  return s.length <= 8 ? s + '（' + s.length + ' 位）' : s.slice(0, 4) + '…' + s.slice(-4) + '（' + s.length + ' 位）';
}
function wtPrefsRead(k) {
  try {
    if (typeof $persistentStore !== 'undefined' && $persistentStore.read) return $persistentStore.read(k) || '';
    if (typeof $prefs !== 'undefined' && $prefs.valueForKey) return $prefs.valueForKey(k) || '';
  } catch (e) {}
  return '';
}
function wtPrefsWrite(v, k) {
  try {
    if (typeof $persistentStore !== 'undefined' && $persistentStore.write) { $persistentStore.write(v, k); return true; }
    if (typeof $prefs !== 'undefined' && $prefs.setValueForKey) { $prefs.setValueForKey(v, k); return true; }
  } catch (e) {}
  return false;
}
/* Loon $httpClient 优先，$task.fetch 回退；统一返回 { statusCode, body } */
function wtFetch(opt) {
  opt = opt || {};
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('请求超时（' + (WT_HARD_TIMEOUT / 1000) + 's）'));
    }, WT_HARD_TIMEOUT);
    const done = (statusCode, body) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ statusCode: statusCode, body: body });
    };
    const fail = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(wtError(err)));
    };
    const method = String(opt.method || 'GET').toUpperCase();
    const cfg = { url: opt.url, headers: opt.headers || {}, timeout: WT_HTTP_TIMEOUT };
    if (opt.body !== undefined && opt.body !== null) cfg.body = opt.body;
    try {
      if (typeof $httpClient !== 'undefined') {
        const fn = method === 'GET' ? $httpClient.get : ($httpClient.post || $httpClient.get);
        if (fn) {
          fn.call($httpClient, cfg, (err, resp, data) => {
            if (err) return fail(err);
            const status = (resp && (resp.status || resp.statusCode)) || 0;
            const body = typeof data === 'string' ? data : String((resp && resp.body) || '');
            done(status, body);
          });
          return;
        }
      }
      if (typeof $task !== 'undefined' && $task.fetch) {
        $task.fetch(opt).then(
          r => done((r && (r.statusCode || r.status)) || 0, (r && r.body) || ''),
          fail
        );
        return;
      }
      fail(new Error('当前环境不支持网络请求'));
    } catch (e) {
      fail(e);
    }
  });
}

function wtError(err) {
  return (err && (err.error || err.message)) || String(err || '未知错误');
}
/* Loon 不支持 QX 的 policy 出口选择，这里只保留标签与降级标记，实际一律走 Loon 默认路由 */
function wtUserPolicy() {
  try {
    const value = wtPrefsRead('wetalk_loon_policy') || '';
    return String(value || '').trim();
  } catch (_) { return ''; }
}
function wtPolicyLabel(account) {
  if (account && account.policy === 'direct') return '直连（Loon 实际仍走默认路由）';
  const policy = wtUserPolicy();
  return policy ? `策略 ${policy}` : '默认路由';
}
function wtRequest(account, path, extra) {
  const p = wtSigned(account, extra);
  const query = Object.keys(p).map(k => `${encodeURIComponent(k)}=${encodeURIComponent(p[k])}`).join('&');
  const t = Date.now();
  return wtFetch({ url: WT_HOST + path + '?' + query, method: 'GET', headers: wtHeaders(account) }).then(resp => {
    let obj;
    try { obj = JSON.parse(resp.body || '{}'); } catch (_) { throw new Error(`HTTP ${resp.statusCode}，响应不是 JSON`); }
    if (resp.statusCode !== 200) throw new Error(`HTTP ${resp.statusCode}`);
    wtLog(path + ' -> HTTP ' + resp.statusCode + '｜retcode=' + (obj && obj.retcode !== undefined ? obj.retcode : '无') + '｜' + wtElapsed(t));
    if (obj.retcode !== undefined && obj.retcode !== 0) {
      const error = new Error(obj.retmsg || '业务请求失败');
      error.code = obj.retcode;
      throw error;
    }
    return obj.result !== undefined ? obj.result : obj;
  });
}
function wtLoad() {
  try { return JSON.parse(wtPrefsRead(WT_STORE) || '{}'); } catch (_) { return {}; }
}
function wtSave(store) { wtPrefsWrite(JSON.stringify(store), WT_STORE); }
function wtSleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function wtNotify(title, body) {
  const text = String(body || '');
  wtLog('🔔 通知：' + title + '｜' + text.replace(/\n/g, ' / '));
  try {
    if (typeof $notification !== 'undefined' && $notification.post) $notification.post(WT_NAME, title, text);
    else if (typeof $notify === 'function') $notify(WT_NAME, title, text);
  } catch (e) {
    wtLog('通知发送失败：' + wtError(e));
  }
}
function wtAccountId(raw) { return MD5((raw.callpin || '') + '|' + (raw.uniquedeviceid || '')).slice(0, 12); }
function wtAmount(result, fallback) {
  if (result.bonus !== undefined) return result.bonus;
  if (result.checkinbonus !== undefined) return result.checkinbonus;
  if (result.videobonus !== undefined) return result.videobonus;
  return fallback;
}

async function wtBalance(id, account, store) {
  try {
    return await wtRequest(account, 'queryBalanceAndBonus');
  } catch (e) {
    if (e.code !== 100008 || account.policy === 'direct') throw e;
    account.policy = 'direct';
    store[id].policy = 'direct';
    wtSave(store);
    return wtRequest(account, 'queryBalanceAndBonus');
  }
}
async function wtExecute(id, account, store) {
  const label = account.label || id;
  const messages = [];
  const before = await wtBalance(id, account, store);
  messages.push(`出口：${wtPolicyLabel(account)}`);
  messages.push(`余额：${before.balance} Coins`);
  if (before.isallowcheckin) {
    try {
      const result = await wtRequest(account, 'checkIn');
      messages.push(`签到：成功，+${wtAmount(result, before.checkinbonus)} Coins`);
    } catch (e) { messages.push(`签到：${wtError(e)}`); }
  } else messages.push(`签到：${before.notallowcheckinreason || '今日已完成'}`);
  let videoOK = 0;
  let videoCoins = 0;
  if (before.isallowvideobonus === false) {
    messages.push(`视频：${before.notallowvideobonusreason || '当前不可领取，跳过无效请求'}`);
  } else for (let i = 1; i <= WT_VIDEO_COUNT; i++) {
    try {
      const result = await wtRequest(account, 'videoBonus');
      const amount = Number(wtAmount(result, before.videobonus)) || 0;
      videoOK++;
      videoCoins += amount;
      messages.push(`视频 ${i}/5：+${amount} Coins`);
    } catch (e) {
      messages.push(`视频 ${i}/5：${wtError(e)}`);
      break;
    }
    if (i < WT_VIDEO_COUNT) await wtSleep(WT_VIDEO_GAP);
  }
  messages.push(`视频合计：成功 ${videoOK}/5，+${videoCoins.toFixed(4)} Coins`);
  const code = wtPrefsRead(WT_INVITER) || '';
  if (before.canSetInviter && code) {
    try { await wtRequest(account, 'setInviter', { inviteCode: code }); messages.push('邀请码：回填成功'); }
    catch (e) { messages.push(`邀请码：${wtError(e)}`); }
  }
  const after = await wtRequest(account, 'queryBalanceAndBonus');
  const delta = Number(after.balance) - Number(before.balance);
  messages.push(`最新余额：${after.balance} Coins（${delta >= 0 ? '+' : ''}${delta.toFixed(4)}）`);
  return `${label}\n${messages.join('\n')}`;
}
async function wtTask() {
  const store = wtLoad();
  const ids = Object.keys(store);
  if (!ids.length) { wtNotify('需要重新获取 CK', '打开「我的」页，等待余额加载完成'); return; }
  const output = [];
  for (let i = 0; i < ids.length; i++) {
    const account = store[ids[i]];
    try { output.push(await wtExecute(ids[i], account, store)); }
    catch (e) {
      let reason = e && e.code
        ? `请求失败（retcode ${e.code}）：${wtError(e)}`
        : `网络请求失败：${wtError(e)}（检查 Loon 运行状态与节点，非 CK 失效）`;
      if (e && e.code === 100008) reason += '\n提示：出口 IP 被风控（100008），Loon 不能按请求切直连，请把 api.wetalkapp.com 的规则换到其它节点再跑';
      output.push(`${account.label || ids[i]}\n出口：${wtPolicyLabel(account)}\n${reason}`);
    }
    if (i + 1 < ids.length) await wtSleep(3000);
  }
  wtNotify(`执行完成（${ids.length} 个账号）`, output.join('\n——————\n'));
}
async function wtMain() {
  if (wtIsResponse) {
    try {
      const obj = JSON.parse($response.body || '{}');
      const code = obj && obj.result && obj.result.inviteCode;
      if (code && wtPrefsRead(WT_INVITER) !== code) {
        wtPrefsWrite(code, WT_INVITER);
        wtNotify('邀请码已保存', '允许绑定邀请人的账号会在任务中自动回填');
      }
    } catch (e) { wtLog('邀请码解析失败：' + wtError(e)); }
    $done({});
    return;
  }
  if (wtIsRequest) {
    try {
      const raw = wtCapture($request);
      if (!raw.callpin || !raw.uniquedeviceid || !raw.email) throw new Error('缺少账号、设备或邮箱参数');
      const headers = {};
      let ua = '';
      Object.keys($request.headers || {}).forEach(k => {
        headers[k] = $request.headers[k];
        if (k.toLowerCase() === 'user-agent') ua = $request.headers[k];
      });
      const store = wtLoad();
      const id = wtAccountId(raw);
      const old = store[id];
      const account = { raw, headers, ua, label: wtDecode(raw.email), updatedAt: Date.now() };
      if (old && old.policy) account.policy = old.policy;
      store[id] = account;
      wtSave(store);
      if (!old) wtNotify('CK 已获取', account.label + '\n账号数：' + Object.keys(store).length);
      else wtLog('CK 已静默更新：' + account.label);
    } catch (e) { wtNotify('CK 获取失败', wtError(e)); }
    $done({});
    return;
  }
  const t0 = Date.now();
  wtBanner('WeTalk 签到与视频奖励 v' + WT_VER + ' 开始');
  wtLog('触发：定时任务（CRON）｜日期：' + wtSignDate());
  try {
    await wtTask();
  } catch (e) {
    wtLog('  ✗ 任务异常：' + wtError(e));
    wtNotify('任务异常', wtError(e));
  }
  wtBanner('结束（总耗时 ' + wtElapsed(t0) + '）');
  if (typeof $done === 'function') $done({});
}

wtMain().catch(e => {
  wtLog('异常：' + wtError(e));
  try { if (typeof $done === 'function') $done({}); } catch (x) {}
});
