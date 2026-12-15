// 莱充｜Loon 统一执行版｜自动判断任务状态 + 完善通知日志
// 原作者：TG@ZenMoFiShi；

request if ${url} ~= /^https:\/\/saas\.laichon\.com\/api\/app\/.*/i then script("LaiChong.js") with tag="莱充捕获CK"

const LC_NAME = "莱充";
const LC_STORE = "laichon_qx_auth_v1";
const LC_HOST = "https://saas.laichon.com/api/app";
const LC_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x1800512c) NetType/WIFI Language/zh_CN";
const LC_REFERER = "https://servicewechat.com/wxa68db1dabe823e7e/668/page-frame.html";
const LC_GAP = 2500;
const LC_VIDEO_GAP = 48000;
const LC_VIDEO_TYPE = 5;
const LC_SHARE_TYPE = 8;

const lcIsRequest = typeof $request !== "undefined" && !!$request;

function lcHeader(headers, name) {
    const keys = Object.keys(headers || {});
    for (let i = 0; i < keys.length; i++) {
        if (keys[i].toLowerCase() === name.toLowerCase()) return String(headers[keys[i]] || "");
    }
    return "";
}

function lcLoad() {
    try { return JSON.parse($persistentStore.read(LC_STORE) || "{}"); } catch (e) { return {}; }
}
function lcSave(value) { $persistentStore.write(JSON.stringify(value), LC_STORE); }
function lcSleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function lcNotify(title, body) { $notification.post(LC_NAME, title, body || ""); }
function lcLog(msg) { console.log(`[莱充] ${msg}`); }
function lcError(err) {
    return (err && (err.message || err.error)) || String(err || "未知错误");
}
function lcPoints(data) {
    if (!data) return 0;
    const value = data.points !== undefined ? data.points : data.new_points;
    return Number(value) || 0;
}
function lcCstDate() {
    const d = new Date();
    const z = n => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate());
}
function lcServerTime(text) {
    if (!text) return 0;
    const value = Date.parse(String(text).replace(" ", "T") + "+08:00");
    return isNaN(value) ? 0 : value;
}
function lcMaybeExpired(err) {
    const text = lcError(err) + " " + ((err && err.code) || "");
    return /401|unauth|token|登录|授权|过期|失效/i.test(text);
}

function lcHttpPost(opt) {
    return new Promise((resolve, reject) => {
        $httpClient.post(opt, (error, resp, body) => {
            if (error) {
                lcLog(`请求异常：${error}`);
                return reject(new Error(error));
            }
            resolve({
                status: resp?.statusCode ?? resp?.status ?? 0,
                headers: resp?.headers ?? {},
                body: body ?? ""
            });
        });
    });
}

async function lcApi(auth, path, body) {
    const headers = {
        "content-type": "application/json",
        "Authorization": auth.authorization,
        "Service-Code": auth.serviceCode || "WYC-MI-WEIXIN",
        "openid": auth.openid || "",
        "User-Agent": auth.ua || LC_UA,
        "Referer": LC_REFERER,
        "Accept": "application/json"
    };
    const resp = await lcHttpPost({
        url: LC_HOST + path,
        headers: headers,
        body: JSON.stringify(body || {})
    });
    lcLog(`${path} | HTTP:${resp.status}`);
    let obj;
    try { obj = JSON.parse(resp.body || "{}"); } catch (e) {
        throw new Error(`HTTP ${resp.status}，返回非JSON：${resp.body.slice(0, 200)}`);
    }
    if (resp.status !== 200) {
        const error = new Error(`HTTP ${resp.status} ${obj.msg || ""}`);
        error.code = obj.code;
        throw error;
    }
    if (Number(obj.code) !== 0) {
        const error = new Error(obj.msg || `业务错误 ${obj.code}`);
        error.code = obj.code;
        throw error;
    }
    return obj.data || {};
}

async function lcClaim(auth, task) {
    if (!task || Number(task.unclaimed_points) <= 0) return 0;
    const amount = Number(task.unclaimed_points) || 0;
    lcLog(`领取积分 | 任务ID:${task.id}，待领:${amount}`);
    await lcApi(auth, "/task/claim", { period_id: task.id });
    return amount;
}

async function lcWaitVideoSlot(lastAt) {
    const wait = LC_VIDEO_GAP - (Date.now() - lastAt);
    if (wait > 0) {
        lcLog(`视频冷却等待 ${(wait / 1000).toFixed(1)}s`);
        await lcSleep(wait);
    }
    const lastSlot = Math.floor((lastAt) / 60000);
    while (Math.floor(Date.now() / 60000) <= lastSlot) {
        await lcSleep(500);
    }
    await lcSleep(500);
}

async function lcFinishTask(auth, task, isVideo) {
    let current = task;
    let progress = Number(current.current_progress) || 0;
    const target = Number(current.target_progress) || 0;
    let completed = 0;
    let claimed = 0;
    let lastError = "";
    let lastAt = 0;
    if (isVideo && Number(task.current_progress) > 0) {
        const updated = lcServerTime(task.updated_at);
        if (updated && Date.now() - updated < 300000) lastAt = updated;
    }
    lcLog(`开始任务 | 类型:${isVideo ? "视频" : "分享"}，进度 ${progress}/${target}`);
    const maxAttempts = Math.max(target - progress, 0) + 2;
    let attempts = 0;
    while (progress < target && attempts < maxAttempts) {
        attempts++;
        if (isVideo && lastAt) await lcWaitVideoSlot(lastAt);
        let result;
        try {
            result = await lcApi(auth, "/task/complete", { period_id: current.id });
        } catch (e) {
            lastError = lcError(e);
            lcLog(`任务提交失败: ${lastError}`);
            if (isVideo && (Number(e.code) === 500 || /服务器内部错误|HTTP 500/.test(lcError(e))) && attempts < maxAttempts) {
                lastAt = Date.now();
                continue;
            }
            break;
        }
        completed++;
        lastAt = Date.now();
        current = result || current;
        const newProgress = Number(result.current_progress);
        if (!isNaN(newProgress)) progress = newProgress;
        if (Number(result.unclaimed_points) > 0) {
            try { claimed += await lcClaim(auth, result); }
            catch (e) { lastError = "领取失败：" + lcError(e); lcLog(lastError); }
        }
        if (!isVideo && progress < target) await lcSleep(LC_GAP);
    }
    return { completed, progress, target, claimed, error: lastError };
}

async function lcRun() {
    const auth = lcLoad();
    if (!auth.authorization || !auth.openid) {
        lcNotify("尚未获取 CK", "打开莱充小程序积分任务页捕获凭证");
        lcLog("退出：无有效 CK");
        return;
    }
    const summary = {
        sign: "待执行",
        video: "",
        share: "",
        beforePoints: 0,
        afterPoints: 0,
        addPoints: 0,
        errors: []
    };
    let beforePoints = null;
    try {
        beforePoints = lcPoints(await lcApi(auth, "/task/pointsInfo", {}));
        summary.beforePoints = beforePoints;
    } catch (e) {
        if (lcMaybeExpired(e)) {
            lcNotify("CK 已失效", "请重新打开莱充小程序积分页");
            return;
        }
        summary.errors.push(`获取积分信息失败：${lcError(e)}`);
    }

    // 签到
    try {
        const sign = await lcApi(auth, "/task/signInfo", {});
        if (!sign || !sign.id) {
            summary.sign = "⚠️ 签到：未找到签到任务";
        } else if (sign.is_signed === true || (Number(sign.current_progress) > 0 && String(sign.updated_at || "").slice(0, 10) === lcCstDate())) {
            summary.sign = "✅ 签到：今日已完成";
        } else {
            const result = await lcApi(auth, "/task/complete", { period_id: sign.id });
            if (Number(result.unclaimed_points) > 0) {
                await lcApi(auth, "/task/claim", { period_id: sign.id });
            }
            summary.sign = "✅ 签到：执行成功";
        }
    } catch (e) {
        const msg = lcError(e);
        if (/已签|重复|已完成/.test(msg)) summary.sign = "✅ 签到：今日已完成";
        else { summary.sign = `❌ 签到：${msg}`; summary.errors.push(summary.sign); }
    }

    async function runTaskGroup(type, label, isVideo) {
        let tasks = [];
        try {
            const data = await lcApi(auth, "/task/list", {});
            tasks = (data.doing_tasks || []).filter(t => Number(t.task_type) === type);
        } catch (e) {
            const errMsg = `${label}：获取任务列表失败 ${lcError(e)}`;
            summary.errors.push(errMsg);
            return errMsg;
        }
        if (!tasks.length) return `${label}：暂无待做任务`;
        const taskLines = [];
        for (let i = 0; i < tasks.length; i++) {
            const task = tasks[i];
            const beforeProgress = Number(task.current_progress) || 0;
            const target = Number(task.target_progress) || 0;
            if (beforeProgress >= target) {
                taskLines.push(`✅ ${label}：${beforeProgress}/${target} 已达上限`);
                continue;
            }
            const res = await lcFinishTask(auth, task, isVideo);
            let line = `🔹 ${label}：进度 ${res.progress}/${res.target}，本轮完成${res.completed}次，领取${res.claimed}积分`;
            if (res.error) { line += ` | 异常：${res.error}`; summary.errors.push(line); }
            taskLines.push(line);
            if (i + 1 < tasks.length) await lcSleep(LC_GAP);
        }
        return taskLines.join("\n");
    }

    summary.video = await runTaskGroup(LC_VIDEO_TYPE, "视频任务", true);
    await lcSleep(LC_GAP);
    summary.share = await runTaskGroup(LC_SHARE_TYPE, "分享任务", false);

    // 统一补领遗留积分
    try {
        const data = await lcApi(auth, "/task/list", {});
        const pending = (data.doing_tasks || []).filter(t =>
            (Number(t.task_type) === LC_VIDEO_TYPE || Number(t.task_type) === LC_SHARE_TYPE) && Number(t.unclaimed_points) > 0
        );
        for (const t of pending) await lcClaim(auth, t);
    } catch (e) { summary.errors.push(`补领积分异常：${lcError(e)}`); }

    try {
        const afterPoints = lcPoints(await lcApi(auth, "/task/pointsInfo", {}));
        summary.afterPoints = afterPoints;
        summary.addPoints = Math.max(0, afterPoints - summary.beforePoints);
    } catch (e) { summary.errors.push("刷新最终积分失败"); }

    const notifyBody = [
        summary.sign,
        summary.video,
        summary.share,
        `📊 积分：${summary.beforePoints} → ${summary.afterPoints}（+${summary.addPoints}）`,
        summary.errors.length ? `\n⚠️ 异常清单：\n${summary.errors.join("\n")}` : ""
    ].filter(Boolean).join("\n");
    lcLog(`===== 汇总输出 =====\n${notifyBody}`);
    lcNotify(summary.errors.length > 0 ? "莱充任务【存在异常】" : "莱充任务执行完成", notifyBody);
}

if (lcIsRequest) {
    try {
        const authorization = lcHeader($request.headers, "Authorization");
        const openid = lcHeader($request.headers, "openid");
        const serviceCode = lcHeader($request.headers, "Service-Code");
        const ua = lcHeader($request.headers, "User-Agent");
        if (/^bearer\s+\S+/i.test(authorization)) {
            const old = lcLoad();
            const next = {
                authorization,
                openid: openid || old.openid || "",
                serviceCode: serviceCode || old.serviceCode || "WYC-MI-WEIXIN",
                ua: ua || old.ua || LC_UA,
                updatedAt: Date.now()
            };
            if (next.authorization !== old.authorization || next.openid !== old.openid) {
                lcSave(next);
                lcNotify("CK 已保存", "莱充授权凭证更新成功");
                lcLog("CK 更新成功");
            }
        }
    } catch (e) { lcLog(`CK 捕获异常：${lcError(e)}`); }
    $done({});
} else {
    lcRun()
        .catch(e => {
            lcNotify("任务顶层异常", lcError(e));
            lcLog(`顶层捕获异常：${lcError(e)}`);
        })
        .finally(() => {
            lcLog("===== Script done =====");
            $done();
        });
}