/*
@name 酷狗概念版（签到+任务）
@type cron
@cron 2 8,12,20 * * *
@description Loon 版酷狗概念版任务中心：签到 + 任务 + 免费领补领/抽奖/好礼巡检（不含提现）
@usage 持久存储 key: kugou_ck，格式：备注#userid#token#mid#dfid
       多账号用 & 或换行分隔；字段取自抓包 gateway.kugou.com/yutc/youth/* 的 query
*/
"use strict";

/* ==================== 内置 MD5（Loon 无自带 md5，纯 JS 实现，已校验） ==================== */
var MD5 = (function () {
  var hexArray = ['0','1','2','3','4','5','6','7','8','9','a','b','c','d','e','f'];
  function md5cycle(x, k) {
    var a = x[0], b = x[1], c = x[2], d = x[3];
    a = ff(a, b, c, d, k[0], 7, -680876936);
    d = ff(d, a, b, c, k[1], 12, -389564586);
    c = ff(c, d, a, b, k[2], 17, 606105819);
    b = ff(b, c, d, a, k[3], 22, -1044525330);
    a = ff(a, b, c, d, k[4], 7, -176418897);
    d = ff(d, a, b, c, k[5], 12, 1200080426);
    c = ff(c, d, a, b, k[6], 17, -1473231341);
    b = ff(b, c, d, a, k[7], 22, -45705983);
    a = ff(a, b, c, d, k[8], 7, 1770035416);
    d = ff(d, a, b, c, k[9], 12, -1958414417);
    c = ff(c, d, a, b, k[10], 17, -42063);
    b = ff(b, c, d, a, k[11], 22, -1990404162);
    a = ff(a, b, c, d, k[12], 7, 1804603682);
    d = ff(d, a, b, c, k[13], 12, -40341101);
    c = ff(c, d, a, b, k[14], 17, -1502002290);
    b = ff(b, c, d, a, k[15], 22, 1236535329);
    a = gg(a, b, c, d, k[1], 5, -165796510);
    d = gg(d, a, b, c, k[6], 9, -1069501632);
    c = gg(c, d, a, b, k[11], 14, 643717713);
    b = gg(b, c, d, a, k[0], 20, -373897302);
    a = gg(a, b, c, d, k[5], 5, -701558691);
    d = gg(d, a, b, c, k[10], 9, 38016083);
    c = gg(c, d, a, b, k[15], 14, -660478335);
    b = gg(b, c, d, a, k[4], 20, -405537848);
    a = gg(a, b, c, d, k[9], 5, 568446438);
    d = gg(d, a, b, c, k[14], 9, -1019803690);
    c = gg(c, d, a, b, k[3], 14, -187363961);
    b = gg(b, c, d, a, k[8], 20, 1163531501);
    a = gg(a, b, c, d, k[13], 5, -1444681467);
    d = gg(d, a, b, c, k[2], 9, -51403784);
    c = gg(c, d, a, b, k[7], 14, 1735328473);
    b = gg(b, c, d, a, k[12], 20, -1926607734);
    a = hh(a, b, c, d, k[5], 4, -378558);
    d = hh(d, a, b, c, k[8], 11, -2022574463);
    c = hh(c, d, a, b, k[11], 16, 1839030562);
    b = hh(b, c, d, a, k[14], 23, -35309556);
    a = hh(a, b, c, d, k[1], 4, -1530992060);
    d = hh(d, a, b, c, k[4], 11, 1272893353);
    c = hh(c, d, a, b, k[7], 16, -155497632);
    b = hh(b, c, d, a, k[10], 23, -1094730640);
    a = hh(a, b, c, d, k[13], 4, 681279174);
    d = hh(d, a, b, c, k[0], 11, -358537222);
    c = hh(c, d, a, b, k[3], 16, -722521979);
    b = hh(b, c, d, a, k[6], 23, 76029189);
    a = hh(a, b, c, d, k[9], 4, -640364487);
    d = hh(d, a, b, c, k[12], 11, -421815835);
    c = hh(c, d, a, b, k[15], 16, 530742520);
    b = hh(b, c, d, a, k[2], 23, -995338651);
    a = ii(a, b, c, d, k[0], 6, -198630844);
    d = ii(d, a, b, c, k[7], 10, 1126891415);
    c = ii(c, d, a, b, k[14], 15, -1416354905);
    b = ii(b, c, d, a, k[5], 21, -57434055);
    a = ii(a, b, c, d, k[12], 6, 1700485571);
    d = ii(d, a, b, c, k[3], 10, -1894986606);
    c = ii(c, d, a, b, k[10], 15, -1051523);
    b = ii(b, c, d, a, k[1], 21, -2054922799);
    a = ii(a, b, c, d, k[8], 6, 1873313359);
    d = ii(d, a, b, c, k[15], 10, -30611744);
    c = ii(c, d, a, b, k[6], 15, -1560198380);
    b = ii(b, c, d, a, k[13], 21, 1309151649);
    a = ii(a, b, c, d, k[4], 6, -145523070);
    d = ii(d, a, b, c, k[11], 10, -1120210379);
    c = ii(c, d, a, b, k[2], 15, 718787259);
    b = ii(b, c, d, a, k[9], 21, -343485551);
    x[0] = a + x[0] & 0xFFFFFFFF;
    x[1] = b + x[1] & 0xFFFFFFFF;
    x[2] = c + x[2] & 0xFFFFFFFF;
    x[3] = d + x[3] & 0xFFFFFFFF;
  }
  function cmn(q, a, b, x, s, t) {
    a = (a + q & 0xFFFFFFFF) + (x + t & 0xFFFFFFFF) & 0xFFFFFFFF;
    return (a << s | a >>> (32 - s)) + b & 0xFFFFFFFF;
  }
  function ff(a, b, c, d, x, s, t) { return cmn(b & c | ~b & d, a, b, x, s, t); }
  function gg(a, b, c, d, x, s, t) { return cmn(b & d | c & ~d, a, b, x, s, t); }
  function hh(a, b, c, d, x, s, t) { return cmn(b ^ c ^ d, a, b, x, s, t); }
  function ii(a, b, c, d, x, s, t) { return cmn(c ^ (b | ~d), a, b, x, s, t); }
  function md51(s) {
    var n = s.length;
    var state = [1732584193, -271733879, -1732584194, 271733878];
    var tail = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0];
    var i = 64;
    for (; i <= n; i += 64) { md5cycle(state, md5blk(s.substring(i - 64, i))); }
    s = s.substring(i - 64);
    i = 0;
    var o = s.length;
    for (; i < o; i++) { tail[i >> 2] |= s.charCodeAt(i) << (i % 4 << 3); }
    tail[i >> 2] |= 0x80 << (i % 4 << 3);
    if (i > 55) { md5cycle(state, tail); for (i = 0; i < 16; i++) tail[i] = 0; }
    tail[14] = n * 8;
    md5cycle(state, tail);
    return state;
  }
  function md5blk(s) {
    var md5blks = [], i = 0;
    for (; i < 64; i += 4) {
      md5blks[i >> 2] = s.charCodeAt(i) + (s.charCodeAt(i + 1) << 8) + (s.charCodeAt(i + 2) << 16) + (s.charCodeAt(i + 3) << 24);
    }
    return md5blks;
  }
  function rhex(n) {
    var s = '';
    s += hexArray[n >> 4 & 0x0F] + hexArray[n >> 0 & 0x0F];
    s += hexArray[n >> 12 & 0x0F] + hexArray[n >> 8 & 0x0F];
    s += hexArray[n >> 20 & 0x0F] + hexArray[n >> 16 & 0x0F];
    s += hexArray[n >> 28 & 0x0F] + hexArray[n >> 24 & 0x0F];
    return s;
  }
  function hex(x) {
    for (var i = 0; i < x.length; i++) x[i] = rhex(x[i]);
    return x.join('');
  }
  return function (s) {
    s = unescape(encodeURIComponent(s));
    return hex(md51(s));
  };
})();

/* ==================== 常量 ==================== */
const VERSION = "v1.2-loon";
const STORE_KEY_CK = "kugou_ck";
const HOST = "gateway.kugou.com";
const SALT = "NVPh5oo715z5DIWAeQlhMDsWXXQV4hwt";
const APPID = "3114";
const SRCAPPID = "2919";
const CLIENTVER = "12530";
const UA = "IPhone-12530-WebACKGetData";
const UNI_UA = "iOS27.2-Phone12530-1008-0-WiFi";
const KG_THASH = "000000010dc79eac";

const P = {
  userInfo: "/yutc/youth/v1/user/info",
  signState: "/yutc/youth/v1/task/sign_state",
  signon: "/yutc/youth/v1/task/signon",
  infos: "/yutc/youth/v1/system/infos",
  checkRisk: "/yutc/youth/v1/task/check_risk",
  submit: "/yutc/youth/v1/task/submit",
  taskInfo: "/yutc/youth/v1/task/info",
  report: "/yutc/youth/v1/task/report",
  lotteryInfo: "/yutc/youth/v1/lottery/info",
  giftList: "/yutc/youth/v1/gift/list"
};

/* ==================== 开关 ==================== */
const CFG = {
  // 签到是否强制带广告双倍标记（无票据时带上可能被拒，默认关）
  signUseAdFlag: false,
  // 2191 进度已满时自动补领
  claimFreeGift: true,
  // 只读巡检：抽奖机会 / 好礼列表
  showLottery: true,
  showGift: true
};

const TASK_NOTE = {
  '1': '每日签到（走 signon，taskid=1 也接受 submit）',
  '9': '刷创意视频（广告流）',
  '45': '直达广告任务（广告）',
  '1105': '定时领取金币（限时窗口）',
  '1107': '概念版抽奖（lottery）',
  '1139': '首页激励（一次性大额）',
  '1194': '下载试玩（应用下载回调）',
  '2001': '导入歌单（一次性）',
  '2002': '收藏3首歌曲',
  '2003': '分享3首歌曲',
  '2005': '生成AI音色（一次性）',
  '2006': '听歌60分钟',
  '2007': '绑定手机号（一次性）',
  '2008': '发布音乐故事',
  '2022': '我页入口广告激励（广告）',
  '2023': '打开消息提醒（一次性）',
  '2191': '惊喜好礼随心选（投放流）'
};

/* ==================== 工具 ==================== */
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function now() { return Date.now(); }
function money(coins, rate) { return coins / (rate || 10000); }
function maskUid(u) { u = String(u || ''); return u.length > 7 ? u.slice(0, 4) + '***' + u.slice(-3) : u; }

/** 实证签名：md5(SALT + sort(k=v)拼接 + body + SALT) */
function signWeb(params, bodyStr) {
  const keys = Object.keys(params).filter(k => k !== 'signature').sort();
  const s = keys.map(k => k + '=' + params[k]).join('');
  return MD5(SALT + s + (bodyStr || '') + SALT);
}

function baseParams(acc, extra) {
  const p = {
    srcappid: SRCAPPID,
    clientver: CLIENTVER,
    clienttime: String(now()),
    mid: acc.mid,
    uuid: acc.mid,
    dfid: acc.dfid,
    appid: APPID,
    userid: acc.userid,
    token: acc.token,
    from: 'client'
  };
  if (extra) for (const k of Object.keys(extra)) p[k] = extra[k];
  return p;
}

/* ==================== Loon HTTP 封装（Promise） ==================== */
function request(acc, method, apiPath, extra, body) {
  return new Promise(resolve => {
    const params = baseParams(acc, extra);
    const bodyStr = body ? JSON.stringify(body) : '';
    params.signature = signWeb(params, bodyStr);
    const qs = Object.keys(params).map(k => k + '=' + encodeURIComponent(params[k])).join('&');
    const url = 'https://' + HOST + apiPath + '?' + qs;
    const headers = {
      'User-Agent': UA,
      'KG-THash': KG_THASH,
      'KG-Rec': '1',
      'KG-RC': '1',
      'KG-RFB': '0',
      'KG-FAKE': acc.userid,
      'UNI-UserAgent': UNI_UA,
      Accept: '*/*'
    };
    if (body) headers['Content-Type'] = 'application/json';
    if (method === 'GET') {
      $httpClient.get({ url, headers }, (err, resp, data) => {
        if (err) return resolve({ http: 0, json: null, raw: 'ERR ' + err });
        let json = null;
        try { json = JSON.parse(data); } catch (e) {}
        resolve({ http: resp ? resp.status : 0, json, raw: (data || '').slice(0, 4000) });
      });
    } else {
      $httpClient.post({ url, headers, body: bodyStr }, (err, resp, data) => {
        if (err) return resolve({ http: 0, json: null, raw: 'ERR ' + err });
        let json = null;
        try { json = JSON.parse(data); } catch (e) {}
        resolve({ http: resp ? resp.status : 0, json, raw: (data || '').slice(0, 4000) });
      });
    }
  });
}
const get = (acc, p, extra) => request(acc, 'GET', p, extra, null);
const post = (acc, p, body, extra) => request(acc, 'POST', p, extra, body);
const dataOf = r => (r && r.json && r.json.data) || null;
const errOf = r => {
  if (!r) return 'no response';
  if (r.http === 0) return r.raw;
  const j = r.json || {};
  return j.error || j.errmsg || j.msg || ('errcode=' + j.errcode + ' http=' + r.http);
};
const okOf = r => !!(r && r.json && (r.json.errcode === 0 || r.json.status === 1));

/* ==================== 账号解析（沿用 备注#userid#token#mid#dfid） ==================== */
function parseAccounts() {
  const raw = String($persistentStore.read(STORE_KEY_CK) || '').trim();
  if (!raw) return [];
  return raw.split(/[&\n\r]+/).map(s => s.trim()).filter(Boolean).map((line, idx) => {
    const p = line.split('#').map(s => s.trim());
    if (p.length < 5) { console.log('[跳过] 第' + (idx + 1) + '行 CK 格式错误（需要 备注#userid#token#mid#dfid）'); return null; }
    const [remark, userid, token, mid, dfid] = p;
    if (!/^\d+$/.test(userid)) { console.log('[跳过] ' + remark + ' 的 userid 不是纯数字'); return null; }
    return { remark: remark || ('账号' + (idx + 1)), userid, token, mid, dfid };
  }).filter(Boolean);
}

/* ==================== 业务动作 ==================== */
async function fetchUserInfo(acc) {
  const r = await get(acc, P.userInfo, { spec: '31', h5: '1' });
  const d = dataOf(r);
  return {
    ok: okOf(r),
    balance: d && d.account ? Number(d.account.balance_coins || 0) : 0,
    cash: d && d.account ? Number(d.account.cash || 0) : 0,
    rate: (d && Number(d.coin_rmb_rate)) || 10000,
    nickname: (d && d.base && d.base.nickname) || '',
    err: errOf(r)
  };
}

async function fetchSignState(acc) {
  const r = await get(acc, P.signState, {});
  const d = dataOf(r);
  const list = (d && d.list) || [];
  const today = list.find(x => Number(x.today) === 1) || null;
  return { ok: okOf(r), list, today, err: errOf(r) };
}

async function doSignon(acc, code, uniVerifyStr) {
  // 有广告票据才带双倍标记；没有就裸签，避免 use_view_ad_award=1 却缺票据被拒
  const body = { code: String(code), source: '1' };
  if (uniVerifyStr || CFG.signUseAdFlag) {
    body.use_view_ad_award = 1;
    body.use_uni_award = 1;
    body.uni_verify_str = uniVerifyStr || '';
  }
  const r = await post(acc, P.signon, body, {});
  const d = dataOf(r);
  const aw = d && d.awards;
  return {
    ok: okOf(r),
    coins: aw ? Number(aw.coins || 0) : 0,
    double: !!(d && d.is_double),
    err: errOf(r)
  };
}

async function fetchTasks(acc) {
  const r = await get(acc, P.infos, {
    with_top_cards: '1', spec: '15', channel: CLIENTVER, source: '1',
    appver: '1000', retain_task_count: '0', pagename: 'netearn'
  });
  const d = dataOf(r);
  return { ok: okOf(r), tasks: (d && d.tasks) || [], err: errOf(r) };
}

async function checkRisk(acc, taskid) {
  const r = await get(acc, P.checkRisk, { taskid: String(taskid) });
  const j = r.json || {};
  return { tk: j.tk || '', err: errOf(r) };
}

async function submitTask(acc, taskid, tk) {
  const body = { actionType: '1', taskid: String(taskid), tk: tk };
  const r = await post(acc, P.submit, body, {});
  const d = dataOf(r);
  const st = (d && d.state) || {};
  const aw = (d && d.awards) || {};
  return {
    ok: okOf(r),
    coins: Number(aw.coins || st.coins || 0),
    done: Number(st.done_count || 0),
    max: Number(st.max_done_count || 1),
    err: errOf(r)
  };
}

async function fetchTaskInfo(acc, taskid) {
  const r = await get(acc, P.taskInfo, { taskid: String(taskid) });
  const d = dataOf(r);
  return { ok: okOf(r), state: (d && d.state) || null, profile: (d && d.profile) || null, err: errOf(r) };
}

/**
 * 2191「惊喜好礼随心选 / 免费领」
 * state.award_2191_list[] 每项：req_view_ad_count / finish_view_ad_count、
 * req_download_ad_count / finish_download_ad_count、req_video_ad_count / finish_video_ad_count。
 * 广告进度只能由 /task/report(type=100) 推进，该接口校验广告平台签发的 uni_verify_str
 * （缺失 50092 / 失效 50069），纯协议侧拿不到票据。
 * 所以这里做两件事：① 算清楚每个奖品还差几次广告；② 进度已满但没领的自动补领。
 */
async function handleFreeGift(acc, task, tag) {
  const s = (task && task.state) || {};
  const list = s.award_2191_list || [];
  if (!list.length) return { need: 0, claimed: 0, coins: 0, pend: [], skipped: true };
  let need = 0, claimed = 0, coins = 0;
  const pend = [];
  for (const a of list) {
    const got = Number(a.finish || 0) === 1 || Number(a.award_status || 0) > 0;
    if (got) continue;
    const nv = Math.max(0, Number(a.req_view_ad_count || 0) - Number(a.finish_view_ad_count || 0));
    const nd = Math.max(0, Number(a.req_download_ad_count || 0) - Number(a.finish_download_ad_count || 0));
    const nvd = Math.max(0, Number(a.req_video_ad_count || 0) - Number(a.finish_video_ad_count || 0));
    const left = nv + nd + nvd;
    if (left > 0) {
      need += left;
      pend.push((a.id || '?') + ' ' + (a.name || '') + '（还差 ' +
        [nv ? nv + '次浏览' : '', nd ? nd + '次下载' : '', nvd ? nvd + '次视频' : ''].filter(Boolean).join(' + ') + '）');
      continue;
    }
    if (!CFG.claimFreeGift) { pend.push((a.id || '?') + ' 可补领（已关闭自动补领）'); continue; }
    // 进度已满但没领 —— 自动补领，报文按前端三种可能形状依次尝试
    for (const body of [
      { actionType: '1', taskid: '2191', award_id: a.id },
      { actionType: '1', taskid: '2191', gift_id: a.id },
      { actionType: '1', taskid: '2191' }
    ]) {
      const cr = await checkRisk(acc, '2191');
      if (!cr.tk) break;
      body.tk = cr.tk;
      const r = await post(acc, P.submit, body, {});
      if (okOf(r)) {
        const dd = dataOf(r) || {};
        const aw = dd.awards || {};
        claimed += 1;
        coins += Number(aw.coins || a.award_coins || 0);
        console.log(tag + ' [成功] 免费领补领 ' + (a.id || '') + ' ' + (a.name || '') + '  +' + Number(a.award_coins || 0) + ' 金币');
        break;
      }
      await sleep(300);
    }
    await sleep(300);
  }
  return { need, claimed, coins, pend, skipped: false };
}

async function fetchLottery(acc) {
  const r = await get(acc, P.lotteryInfo, {});
  const d = dataOf(r);
  const st = (d && d.state) || {};
  const lty = st.lottery || {};
  return {
    ok: okOf(r),
    chances: Number(lty.chances || 0),
    done: Number(st.done_count || 0),
    max: Number(st.max_done_count || 0),
    err: errOf(r)
  };
}

async function fetchGifts(acc) {
  const r = await get(acc, P.giftList, {});
  const d = dataOf(r);
  const groups = (d && d.list) || [];
  const flat = [];
  for (const g of groups) for (const it of (g.gift_list || [])) flat.push(it);
  const can = flat.filter(x => x.can_excharge && Number(x.remain_num || 0) > 0);
  return { ok: okOf(r), total: flat.length, canList: can, err: errOf(r) };
}

/* ==================== 单账号主流程（只签到+任务，不含提现） ==================== */
async function runAccount(acc, idx, total) {
  const tag = '[' + acc.remark + ']';
  const N = [];
  let fgLine = '';
  N.push('👤 ' + acc.remark + ' · ' + maskUid(acc.userid));
  console.log('');
  console.log('='.repeat(56));

  // 1. 余额基线
  const u0 = await fetchUserInfo(acc);
  if (!u0.ok) {
    console.log(tag + ' [失败] user/info：' + u0.err + ' → token 可能已失效，跳过该账号');
    N.push(acc.remark + ' 登录态失效：' + u0.err);
    return { earn: 0, N };
  }
  const rate = u0.rate;
  console.log(tag + ' 初始金币 ' + u0.balance + '（≈¥' + money(u0.balance, rate).toFixed(4) + '）现金 ¥' + u0.cash + ' 汇率 ' + rate);

  // 2. 签到
  const ss = await fetchSignState(acc);
  const today = ss.today;
  if (!ss.ok) {
    console.log(tag + ' [警告] sign_state 读取失败：' + ss.err);
  } else if (!today) {
    console.log(tag + ' [警告] sign_state 未返回今日条目，跳过签到');
  } else if (Number(today.state) === 1) {
    console.log(tag + ' 今日已签到（' + today.code + '，' + today.award_coins + ' 金币），跳过');
    N.push('📅 签到 今日已完成（' + today.award_coins + ' 金币）');
  } else {
    const sg = await doSignon(acc, today.code, null);
    if (sg.ok) {
      console.log(tag + ' [成功] 签到 ' + today.code + '  +' + sg.coins + ' 金币' + (sg.double ? '（双倍）' : ''));
      N.push('📅 签到 ' + today.code + '  +' + sg.coins + ' 金币' + (sg.double ? ' ✨双倍' : ''));
    } else {
      console.log(tag + ' [跳过] 签到未成功：' + sg.err + '（广告票据 uni_verify_str 由广告 SDK 签发，纯协议无法构造）');
      N.push('📅 签到未成功：' + String(sg.err).slice(0, 40));
    }
    await sleep(600);
  }

  // 3. 任务扫描
  let doneTasks = 0;
  let taskCoins = 0;
  const skipped = [];
  const ti = await fetchTasks(acc);
  if (!ti.ok) {
    console.log(tag + ' [失败] system/infos：' + ti.err);
  } else {
    console.log(tag + ' 任务总数 ' + ti.tasks.length);
    for (const t of ti.tasks) {
      const p = t.profile || {};
      const s = t.state || {};
      const taskid = String(p.taskid);
      const name = p.name || taskid;
      const max = Number(s.max_done_count || 1);
      const done = Number(s.done_count || 0);
      const note = TASK_NOTE[taskid] ? '  « ' + TASK_NOTE[taskid] : '';
      if (max > 0 && done >= max) { console.log(tag + ' 跳过 ' + name + '(' + taskid + ') 已完成 ' + done + '/' + max); continue; }
      if (p.open === 0) { console.log(tag + ' 跳过 ' + name + '（未开放）'); continue; }

      // 2191 免费领：算广告缺口 + 进度满了自动补领
      if (taskid === '2191') {
        const fg = await handleFreeGift(acc, t, tag);
        if (fg.skipped) continue;
        if (fg.claimed) {
          doneTasks += fg.claimed; taskCoins += fg.coins;
          console.log(tag + ' [成功] 免费领补领 ×' + fg.claimed + '  +' + fg.coins + ' 金币');
          fgLine = '🎁 免费领 补领 ×' + fg.claimed + '  +' + fg.coins + ' 金币';
        }
        if (fg.need) {
          console.log(tag + ' [跳过] 惊喜好礼(2191) 还差 ' + fg.need + ' 次广告（票据由广告平台签发，协议侧无法伪造）');
          for (const line of fg.pend.slice(0, 6)) console.log(tag + '        · ' + line);
          skipped.push('惊喜好礼(2191)：还差 ' + fg.need + ' 次广告');
          fgLine = '🎁 免费领 还差 ' + fg.need + ' 次广告（需真机观看）';
        }
        continue;
      }

      // 1105 定时领取金币：按 next_award_time 判断是否到点
      if (taskid === '1105') {
        const tiInfo = await fetchTaskInfo(acc, '1105');
        const st = tiInfo.state || {};
        if (st.next_award_time && st.server_time && Number(st.next_award_time) > Number(st.server_time)) {
          console.log(tag + ' [等待] 定时领取金币(1105) 还差 ' + (Number(st.next_award_time) - Number(st.server_time)) +
            ' 秒（每 ' + ((tiInfo.profile || {}).interval || 6) + ' 分钟一次，' + done + '/' + max + '）');
          continue;
        }
      }

      const remain = max > 0 ? max - done : 1;
      let got = 0, gotCoins = 0, lastErr = '';
      for (let i = 0; i < remain; i++) {
        const cr = await checkRisk(acc, taskid);
        if (!cr.tk) { lastErr = 'check_risk 无 tk（' + cr.err + '）'; break; }
        const sub = await submitTask(acc, taskid, cr.tk);
        if (sub.ok) { got += 1; gotCoins += sub.coins; }
        else { lastErr = sub.err; break; }
        await sleep(300);
      }
      if (got > 0) {
        doneTasks += got; taskCoins += gotCoins;
        console.log(tag + ' [成功] ' + name + '(' + taskid + ') ×' + got + '  +' + gotCoins + ' 金币' + note);
      } else {
        const short = String(lastErr).slice(0, 48);
        console.log(tag + ' [跳过] ' + name + '(' + taskid + ') ' + short + note);
        skipped.push(name + '(' + taskid + ')：' + short);
      }
      await sleep(600);
    }
  }

  if (doneTasks > 0) N.push('🎯 任务 ' + doneTasks + ' 次  +' + taskCoins + ' 金币');
  else N.push('🎯 任务 0 次（当日额度已满或未到点）');
  if (fgLine) N.push(fgLine);
  if (skipped.length) {
    N.push('😴 待完成 ' + skipped.length + ' 项：' + skipped.slice(0, 3).map(s => String(s).split('：')[0]).join('、') + (skipped.length > 3 ? ' …' : ''));
  }

  // 3.5 只读巡检：抽奖机会 / 好礼兑换
  if (CFG.showLottery) {
    const lot = await fetchLottery(acc);
    if (lot.ok) {
      console.log(tag + ' 抽奖机会 ' + lot.chances + '（本日已抽 ' + lot.done + '/' + lot.max + '）');
      if (lot.chances > 0) N.push('🎰 抽奖机会 ' + lot.chances + ' 次（需 App 内抽）');
    } else {
      console.log(tag + ' [警告] lottery/info：' + lot.err);
    }
  }
  if (CFG.showGift) {
    const gf = await fetchGifts(acc);
    if (gf.ok) {
      const cheapest = gf.canList.slice().sort((a, b) => Number(a.coins || 0) - Number(b.coins || 0))[0];
      console.log(tag + ' 可兑换好礼 ' + gf.canList.length + ' 项 / 共 ' + gf.total + ' 项' +
        (cheapest ? '，最低 ' + cheapest.coins + ' 金币换「' + cheapest.name + '」' : ''));
      if (cheapest) N.push('🎁 好礼可兑 ' + cheapest.coins + ' 金币换「' + cheapest.name + '」');
    } else {
      console.log(tag + ' [警告] gift/list：' + gf.err);
    }
  }

  // 4. 结算
  await sleep(800);
  const u1 = await fetchUserInfo(acc);
  const bal1 = u1.ok ? u1.balance : u0.balance;
  const earn = bal1 - u0.balance;
  console.log(tag + ' 结束金币 ' + bal1 + '（≈¥' + money(bal1, rate).toFixed(4) + '）本轮 +' + earn + '  任务 ' + doneTasks + ' 次 / 任务金币 +' + taskCoins);
  N.push('💰 金币 ' + u0.balance + ' → ' + bal1 + '（' + (earn >= 0 ? '+' : '') + earn + '） ≈¥' + money(bal1, rate).toFixed(2));

  return { earn, N };
}

/* ==================== 入口 ==================== */
(async () => {
  const accs = parseAccounts();
  console.log('酷狗概念版任务中心(Loon) ' + VERSION + ' · ' + accs.length + ' 个账号');
  if (!accs.length) {
    $notification.post('酷狗概念版', '⚠️未配置CK', '持久存储 key:kugou_ck，格式 备注#userid#token#mid#dfid');
    $done(); return;
  }
  let totalEarn = 0;
  const blocks = [];
  for (let i = 0; i < accs.length; i++) {
    try {
      const r = await runAccount(accs[i], i, accs.length);
      totalEarn += r.earn;
      if (r.N && r.N.length) blocks.push(r.N.join('\n'));
    } catch (e) {
      console.log('[异常] ' + accs[i].remark + '：' + (e && e.message));
      blocks.push('⚠️ ' + accs[i].remark + ' · ' + maskUid(accs[i].userid) + '\n💥 异常：' + (e && e.message));
    }
    if (i < accs.length - 1) await sleep(8000);
  }
  console.log('');
  console.log('='.repeat(56));
  console.log('全部完成：' + accs.length + ' 个账号，本轮合计 +' + totalEarn + ' 金币');

  const head = '📊 ' + accs.length + ' 个账号 · 本轮合计 ' + (totalEarn >= 0 ? '+' : '') + totalEarn + ' 金币';
  const tail = '⏰ 排程：cron 2 8,12,20 * * *（仅签到+任务，未启用提现）';
  const body = [head, '', blocks.join('\n\n'), '', tail].join('\n');
  console.log(body);
  $notification.post('🎵 酷狗概念版 · 任务中心', '📋执行报告', body);
  $done();
})().catch(e => {
  console.log('FATAL', e);
  $notification.post('🎵 酷狗概念版', '💥异常', String(e && e.message));
  $done();
});
