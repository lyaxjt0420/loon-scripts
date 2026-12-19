/*
------------------------------------------
@Author: Xhy333
@Name: 汤小嘟养成记 · 每日互动签到（Loon）
@Adapt: lyaxjt0420（QX → Loon）
@Source: https://raw.githubusercontent.com/Xhy333/QuantumultX/refs/heads/main/ZDH/Tangdaren.js
@Date: 2026.12.19
------------------------------------------
流程：登录 → 用户信息 → 四项互动（打扫/喂食/抚摸/喂水） → 分享 → 满级小猪留养（图鉴没收录） → 空栏自动开盲盒 → 图鉴统计 → 兑换商品只读列示
说明：
  · 账号来自 tangdarenck.js 抓到的 wid/token（QH_TDR / QH_TDR_CK_<wid>）
  · Loon 没有 crypto.subtle，原版 RSA-OAEP + AES-GCM 加密自动降级明文，接口实测可跑
  · 通知分行拼在一个 message 里，Loon 会自动换行
------------------------------------------
*/

const HOST = 'https://31536475456-tangdaren-pod.app.weimobcloud.com';
const APP_ID = '31536475456-tangdaren-pod';

const PREFS_KEY = 'QH_TDR';
const CK_PREFIX = 'QH_TDR_CK_';
const SEEN_PREFIX = 'QH_TDR_SEEN_';

const pref = (k) => { try { return $persistentStore.read(k); } catch (e) { return null; } };
const prefSet = (k, v) => { $persistentStore.write(String(v), k); };
const cfgBool = (k, d) => {
  const v = pref(k);
  if (v === null || v === undefined || v === '') return d;
  return String(v) === 'true' || String(v) === '1';
};
const cfgNum = (k, d) => {
  const v = parseInt(pref(k), 10);
  return isNaN(v) ? d : v;
};
const notify = (t, s, b) => $notification.post(t, s, b || '');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* ---------- 开关 ---------- */
const CFG = {
  autoInteract: cfgBool('QH_TDR_autoInteract', true),
  autoShare: cfgBool('QH_TDR_autoShare', true),
  autoCollectFull: cfgBool('QH_TDR_autoCollectFull', true),
  autoDrawBox: cfgBool('QH_TDR_autoDrawBox', true),
  showExchange: cfgBool('QH_TDR_showExchange', true),
  concurrency: Math.max(1, Math.min(5, cfgNum('QH_TDR_concurrency', 1))),
  debug: cfgBool('QH_TDR_DEBUG', false)
};

/* ---------- HTTP 封装：Loon 没有 $httpClient.request，按 method 分发 ---------- */
function buildHeaders(extra) {
  const base = {
    'Content-Type': 'application/json',
    'Accept': 'application/json, text/plain, */*',
    'Origin': HOST,
    'Referer': HOST + '/',
    'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.50',
    'cloud-app-id': APP_ID
  };
  return Object.assign({}, base, extra || {});
}

function request(method, url, headers, body) {
  return new Promise((resolve) => {
    const m = String(method || 'GET').toUpperCase();
    const fnName = m.toLowerCase();
    const opts = { headers: buildHeaders(headers), timeout: 15000 };
    if (body !== undefined && body !== null && m !== 'GET' && m !== 'HEAD') {
      opts.body = (typeof body === 'string') ? body : JSON.stringify(body);
    }
    const fn = $httpClient[fnName];
    if (typeof fn !== 'function') {
      resolve({ ok: false, status: 0, body: '', err: 'unsupported method ' + m });
      return;
    }
    fn(url, opts, (err, resp, data) => {
      if (err) {
        resolve({ ok: false, status: 0, body: '', err: String(err) });
        return;
      }
      const status = (resp && (resp.status || resp.statusCode)) || 0;
      resolve({ ok: status >= 200 && status < 300, status, body: String(data || ''), err: '' });
    });
  });
}

function parseBody(txt) {
  try { return JSON.parse(txt); } catch (e) { return null; }
}

// 兼容三种返回：code 为对象(errcode/errmsg)、code 为数字(200 成功)、无 code 看 data/token
function bizOk(d) {
  if (!d || typeof d !== 'object') return false;
  const c = d.code;
  if (c && typeof c === 'object') {
    const ec = c.errcode !== undefined ? Number(c.errcode) : 0;
    return ec === 0 || ec === 200;
  }
  if (typeof c === 'number') return c === 200 || c === 0;
  if (typeof c === 'string' && c !== '') return c === '200' || c === '0' || c === 'success';
  return !!(d.data || d.token || d.success);
}

function bizMsg(d) {
  if (!d) return '';
  const c = d.code;
  if (c && typeof c === 'object') return c.errmsg || c.msg || '';
  return d.message || d.msg || d.errmsg || '';
}

/* ---------- 业务接口 ---------- */
async function login(wid, token) {
  const r = await request('POST', HOST + '/h5/open/login', { token: token || '' }, { wid: wid });
  const d = parseBody(r.body);
  if (!bizOk(d)) return { ok: false, msg: r.err || ('HTTP ' + r.status + ' ' + bizMsg(d)) };
  const data = (d && d.data) || d || {};
  const newToken = data.token || data.accessToken || token || '';
  const info = data.userInfo || data.user || data.widInfo || {};
  if (newToken) {
    const old = JSON.parse(pref(CK_PREFIX + wid) || '{}') || {};
    prefSet(CK_PREFIX + wid, JSON.stringify({
      wid: String(wid),
      token: String(newToken),
      savedAt: Date.now(),
      nickname: info.nickName || info.nickname || old.nickname || '',
      level: (info.level !== undefined ? info.level : old.level)
    }));
  }
  return { ok: true, token: newToken, info };
}

async function getUserInfo(token, wid) {
  const r = await request('GET', HOST + '/h5/user/info?wid=' + encodeURIComponent(wid), { token: token || '' }, null);
  const d = parseBody(r.body);
  if (!bizOk(d)) return null;
  const data = (d && d.data) || d || {};
  return data.userInfo || data.user || data;
}

async function completeTask(token, taskType) {
  const r = await request('POST', HOST + '/h5/task/complete', { token: token || '' }, { taskType });
  const d = parseBody(r.body);
  return { ok: bizOk(d), msg: r.err || bizMsg(d), data: (d && d.data) || {} };
}

async function collectPig(token, pigId) {
  const r = await request('POST', HOST + '/h5/pig/collect', { token: token || '' }, { pigId });
  const d = parseBody(r.body);
  return { ok: bizOk(d), msg: r.err || bizMsg(d) };
}

async function getStatistics(token) {
  const r = await request('GET', HOST + '/h5/collection/statistics', { token: token || '' }, null);
  const d = parseBody(r.body);
  if (!bizOk(d)) return null;
  return (d && d.data) || d || {};
}

// 猪栏列表：优先 /h5/pig/list，接口不存在时从 user/info 里的猪栏字段兜底
async function getPigList(token, info) {
  const r = await request('GET', HOST + '/h5/pig/list', { token: token || '' }, null);
  const d = parseBody(r.body);
  if (bizOk(d)) {
    const data = (d && d.data) || d || {};
    const arr = data.list || data.pigs || data.records;
    if (Array.isArray(arr)) return arr;
  }
  const src = info || {};
  const alt = src.pigs || src.pigList || src.pigPen || src.penList;
  return Array.isArray(alt) ? alt : [];
}

async function drawBox(token) {
  const r = await request('POST', HOST + '/h5/blindBox/draw', { token: token || '' }, {});
  const d = parseBody(r.body);
  return { ok: bizOk(d), msg: r.err || bizMsg(d), data: (d && d.data) || {} };
}

async function getExchangePage(token) {
  const r = await request('GET', HOST + '/h5/exchange-product/page?pageNum=1&pageSize=10', { token: token || '' }, null);
  const d = parseBody(r.body);
  if (!bizOk(d)) return null;
  const data = (d && d.data) || d || {};
  return data.list || data.records || [];
}

/* ---------- 账号 ---------- */
function readAccounts() {
  const raw = (pref(PREFS_KEY) || '').split('&').map(s => s.trim()).filter(Boolean);
  const out = [];
  raw.forEach((item) => {
    if (item.charAt(0) === '#') {
      out.push({ wid: '', token: item.slice(1), label: 'token-' + item.slice(1, 10) });
    } else {
      let ck = {};
      try { ck = JSON.parse(pref(CK_PREFIX + item) || '{}') || {}; } catch (e) { ck = {}; }
      out.push({ wid: item, token: ck.token || '', label: ck.nickname || item });
    }
  });
  return out;
}

/* ---------- 单账号流程 ---------- */
async function runAccount(acc, idx, total, report) {
  const tag = `[账号${idx}/${total} ${acc.wid || acc.label}]`;
  const log = (s) => console.log(tag + ' ' + s);

  const lg = await login(acc.wid, acc.token);
  if (!lg.ok) {
    log('登录失败 ' + lg.msg);
    report.push(`❌ ${tag} 登录失败 ${lg.msg}`);
    return;
  }
  const token = lg.token || acc.token;
  const wid = acc.wid || (lg.info && (lg.info.wid || lg.info.wxWid)) || '';
  if (!wid) {
    log('登录成功但拿不到 wid');
    report.push(`❌ ${tag} 登录成功但未返回 wid`);
    return;
  }
  log('登录成功 wid=' + wid);

  const info = (await getUserInfo(token, wid)) || lg.info || {};
  const lvBefore = (info.level !== undefined) ? info.level : '-';
  const coinBefore = (info.coin !== undefined ? info.coin : (info.coins !== undefined ? info.coins : '-'));
  log(`Lv.${lvBefore} 币${coinBefore}`);

  // 四项互动
  const tasks = [
    { type: 'CLEAN', name: '打扫' },
    { type: 'FEED', name: '喂食' },
    { type: 'STROKE', name: '抚摸' },
    { type: 'WATER', name: '喂水' }
  ];
  let doneCnt = 0;
  const doneList = [];
  if (CFG.autoInteract) {
    for (const t of tasks) {
      const r = await completeTask(token, t.type);
      if (r.ok) { doneCnt += 1; doneList.push(t.name); log(`${t.name} ✅`); }
      else { log(`${t.name} ✗ ${r.msg}`); }
      await sleep(400);
    }
  } else {
    log('互动已关闭');
  }

  // 分享
  let shareOk = false;
  if (CFG.autoShare) {
    const r = await completeTask(token, 'SHARE');
    shareOk = r.ok;
    log('分享 ' + (r.ok ? '✅' : '✗ ' + r.msg));
    if (r.data) {
      const add = r.data.coin || r.data.coins || r.data.reward || '';
      if (add) log('分享奖励 +' + add);
    }
    await sleep(400);
  }

  // 小猪列表：满级留养 / 空栏开盲盒
  let collected = 0;
  let fullKept = 0;
  let pigCnt = 0;
  if (CFG.autoCollectFull || CFG.autoDrawBox) {
    const pigs = await getPigList(token, info);
    pigCnt = pigs.length;
    const full = pigs.filter(p => Number(p.pigStatus) === 2 && !p.collected);
    const empty = pigs.filter(p => !p.pigId || p.pigId === 0 || Number(p.pigStatus) === 0);
    log(`猪栏 ${pigs.length} 只，满级 ${full.length} 只，空栏 ${empty.length} 个`);

    if (CFG.autoCollectFull) {
      for (const p of full) {
        const r = await collectPig(token, p.pigId || p.id);
        if (r.ok) { collected += 1; log(`留养 ${p.pigId || p.id} ✅`); }
        else { fullKept += 1; log(`留养 ${p.pigId || p.id} 跳过 ${r.msg}`); }
        await sleep(400);
      }
    }
    if (CFG.autoDrawBox) {
      for (let i = 0; i < empty.length; i++) {
        const r = await drawBox(token);
        if (!r.ok) { log('开盲盒 ✗ ' + r.msg); break; }
        const nm = (r.data && (r.data.pigName || r.data.name)) || '新猪';
        log('开盲盒 ✅ ' + nm);
        await sleep(500);
      }
    }
  }

  // 图鉴
  let statLine = '';
  const st = await getStatistics(token);
  if (st) {
    const total = st.total !== undefined ? st.total : (st.totalCount !== undefined ? st.totalCount : '?');
    const own = st.owned !== undefined ? st.owned : (st.ownCount !== undefined ? st.ownCount : (st.collected !== undefined ? st.collected : '?'));
    statLine = `图鉴 ${own}/${total}`;
    log(statLine);
  }

  // 兑换（只读）
  let exLine = '';
  if (CFG.showExchange) {
    const list = await getExchangePage(token);
    if (list && list.length) {
      const first = list[0];
      const price = first.price !== undefined ? first.price : (first.coin || first.cost || '?');
      const nm = first.productName || first.name || '商品';
      exLine = `兑换最低 ${price} 币（${nm}）`;
      log(exLine + ` 共${list.length}条`);
    }
  }

  // 刷新最终状态
  const after = (await getUserInfo(token, wid)) || {};
  const lvAfter = (after.level !== undefined) ? after.level : lvBefore;
  const coinAfter = (after.coin !== undefined ? after.coin : (after.coins !== undefined ? after.coins : coinBefore));

  report.push([
    `👤 ${acc.wid || acc.label}  Lv.${lvBefore}→${lvAfter}`,
    `💰 币 ${coinBefore} → ${coinAfter}`,
    `🎮 互动 ${doneCnt}/4${doneList.length ? '（' + doneList.join('·') + '）' : ''}`,
    `📤 分享 ${CFG.autoShare ? (shareOk ? '完成' : '失败') : '关闭'}`,
    `🐷 猪栏 ${pigCnt} 只｜留养 ${collected}${fullKept ? '｜留养失败 ' + fullKept : ''}`,
    statLine ? '📖 ' + statLine : '',
    exLine ? '🎁 ' + exLine : ''
  ].filter(Boolean).join('\n'));
  log('完成');
}

async function mapLimit(items, limit, fn) {
  const out = [];
  let cursor = 0;
  const workers = new Array(Math.min(limit, items.length || 1)).fill(0).map(async () => {
    while (cursor < items.length) {
      const i = cursor;
      cursor += 1;
      try { out[i] = await fn(items[i], i); } catch (e) { out[i] = null; }
    }
  });
  await Promise.all(workers);
  return out;
}

/* ---------- 入口 ---------- */
(async () => {
  const t0 = Date.now();
  console.log('🔔开始 汤小嘟养成记');
  const accounts = readAccounts();
  if (!accounts.length) {
    console.log('没有账号，先打开小程序抓一次');
    notify('汤小嘟 · 未配置', '先抓 CK', '打开「汤小嘟养成记」小程序进「我的」页，tangdarenck.js 会自动抓 wid/token');
    $done();
    return;
  }
  console.log(`共 ${accounts.length} 个账号，并发 ${CFG.concurrency}`);

  const report = [];
  await mapLimit(accounts, CFG.concurrency, async (acc, i) => {
    try {
      await runAccount(acc, i + 1, accounts.length, report);
    } catch (e) {
      const msg = (e && e.message) || String(e);
      console.log(`[账号${i + 1}] 异常 ${msg}`);
      report.push(`⚠️ 账号${i + 1} ${acc.wid || acc.label} 异常\n${msg}`);
    }
    if (accounts.length > 1) await sleep(800);
  });

  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const head = `共 ${accounts.length} 个账号 · 成功 ${report.filter(x => x.indexOf('❌') !== 0 && x.indexOf('⚠️') !== 0).length}`;
  const body = report.join('\n\n');
  console.log('================ 🔔系统通知🔔 ================');
  console.log(body || '无输出');
  console.log(`🔔完成! ⏱ ${secs} 秒`);
  notify('汤小嘟 · 签到完成', head, body || '无输出');
  $done();
})();
