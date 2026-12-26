# loon-scripts

Loon用的脚本合集：签到刷量 + 抓 Cookie。仓库扁平结构，一个 `.js` 一个功能，全部可以直接用 raw 链接引入。

> 仅用于学习研究，禁止商用与传播，详见文末[免责声明](#免责声明)。

---

## 美的服务签到（`midea.js` / `midea.plugin`）

原版是 Quantumult X 脚本（[ZenmoFeiShi/Qx](https://github.com/ZenmoFeiShi/Qx) 的 `midea.js`），这里转成 Loon 版：`$prefs` → `$persistentStore`、`$task.fetch` → `$httpClient`（Promise 包装）、`$notify` → `$notification.post`；`[rewrite_local]` 拆成 `[Script] http-response / http-request`，`[task_local]` 换成 `[Script] cron`（QX 的 `require-devices` Loon 不支持，已去掉）。业务逻辑与原脚本一致，并已同步上游 `2026-12-22` 的修订（`signStatus` 严格判 `3`、奖励文案拼积分）。

| 功能 | 状态 | 说明 |
|---|---|---|
| 自动抓 CK | ✅ 支持 | 微信打开「美的服务」小程序登录即从 `getLoginInfo.do` 响应取 `ucAccessToken`（连同 `uid`/`sukey`/`refreshToken`）；任意 `mcsp*.midea.com/api/` 请求头里的 `ucAccessToken`/`userKey` 也会兜底捕获 |
| 每日自动签到 | ✅ 支持 | 每天 9:10 查状态 → 未签则签到 → 复查，通知给出奖励、连续天数、当前积分、已签天数 |
| 已签到识别 | ✅ 支持 | `signStatus === "3"` 判已签（与最新上游一致），直接提示不重复请求签到接口；若今日状态为其它值而签到接口回 `tips` 含「已签到/请勿重复」，也按已签处理，不误报失败 |
| CK 过期自动刷新 | ✅ 支持 | `40302`/`401` 或「登录过期/失效」判失效，先调 `refreshUcToken.do` 续期并重试，失败才提示重新登录 |
| 日志 | ✅ 分级 | `▶` 步骤 / `✓` 成功 / `!` 警告 / `✗` 错误 / `🔔` 通知 / `━━━` 收尾；带接口耗时与总耗时，CK 脱敏，成功时不再打印整段响应 body |

### 安装

1. Loon → 配置 → 插件 → 添加 `https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/midea.plugin`
2. 开启 MITM 并装好证书，微信打开「美的服务」小程序登录一次，收到「CK 获取成功」通知即完成
3. 之后每天 9:10 自动签到；也可以在插件页手动运行「美的服务签到」立刻跑一次

### 日志长这样

```
[美的服务签到] ━━━ 美的服务签到 v1.0.2 开始 ━━━
[美的服务签到] 触发：定时任务（CRON）｜日期：2026-12-20
[美的服务签到] CK：abcd…zzzz（64 位）｜有效期：2026-12-21 13:36:40｜上次更新：2026-12-20 13:36:40｜上次结果：signed
[美的服务签到] ▶ 步骤 1/2 拉取签到状态（initData）…
[美的服务签到]   ✓ HTTP 200｜code=000000｜81ms
[美的服务签到] ▶ 签到状态：code=000000(操作成功)｜isLoad=true｜今日=未签到（signStatus=0）｜积分=178｜已签=7 天｜今日奖励=2积分｜活动数=1
[美的服务签到] ▶ 步骤 2/2 发起签到请求（sign）…
[美的服务签到]   ✓ HTTP 200｜code=000000｜60ms
[美的服务签到]   ✓ 签到成功｜奖励=2积分｜连续=8 天
[美的服务签到] ▶ 复查签到结果…
[美的服务签到]   ✓ 复查完成｜今日=已签到（signStatus=3）｜积分=188｜已签=8 天｜681ms
[美的服务签到] 🔔 通知：签到成功｜获得：2积分；连续签到：8 天；当前积分：188；已签到：8 天
[美的服务签到] ━━━ 结束：签到成功（总耗时 827ms）━━━
```

### 持久化键

| 键 | 内容 |
|---|---|
| `midea_service_loon_v1` | `{token, openId, unionId, uid, c4aUid, sukey, refreshToken, expireAt, updatedAt, lastRunDate, lastResult, lastReward}`，全量状态都在这一个键里 |

### 排障要点

- **一直提示「缺少 CK」**：MITM 没生效或小程序没真正登录。确认 MITM 含 `mcsp.midea.com`、`mcsp-api.midea.com`，再进「美的服务」点一次登录或进活动页。
- **抓到 CK 但签到报 `40302`**：token 来自旧会话，删掉 `midea_service_loon_v1` 重新进小程序抓一次；有 `refreshToken` 时脚本会先自己续期。
- **提示「今日未签到成功」**：看通知里的 `tips`。多为活动未开始、当日次数用尽或账号被风控。
- **出现 `! 复查返回异常`**：只影响通知里的积分/天数展示，签到本身已经成功。
- **cron 偶尔超时**：插件里已给 cron 留 `timeout=300`；Loon 单脚本默认超时更短，改配置时别把这条改小。

---

## 拼多多百亿补贴打卡（`pdddk.js` / `pdddk.plugin`）

原版是 Quantumult X 脚本（[ZenmoFeiShi/Qx](https://github.com/ZenmoFeiShi/Qx) 的 `pdddk.js`），这里转成 Loon 版：`$prefs` → `$persistentStore`、`$task.fetch` → `$httpClient`（Promise 包装）、`$notify` → `$notification.post`，并把日志改成键值竖向对齐的排版。

| 功能 | 状态 | 说明 |
|---|---|---|
| 自动抓 CK | ✅ 支持 | 打开拼多多即从请求头取 `PDDAccessToken`、`anti-token`、`UA`、`pdduid`，不用手填 |
| 每日自动打卡 | ✅ 支持 | 每天 8:18 查状态 → 可打卡则签到 → 复查，通知里直接给 `积分 11 → 21（+10）` |
| 已打卡 / 抽奖日识别 | ✅ 支持 | 已签只提示不重复请求；抽奖日自动跳过，不代抽 |
| CK 失效 / 风控识别 | ✅ 支持 | `40001/40003/43058` 判为 CK 失效；`54001~54003/43042/10018` 或含「风控/验证/拦截/频繁」判为风控 |
| 日志排版 | ✅ 已对齐 | 标签固定 10 列、值列 32 列折行、`──── 标题 ────` 分节；响应 JSON 默认只在失败时美化打印 |

### 安装

1. Loon → 配置 → 插件 → 添加 `https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/pdddk.plugin`
2. 开启 MITM 并装好证书，用拼多多 App 打开一次「百亿补贴 → 会员/打卡页」，会收到「CK 获取成功」通知
3. 之后每天 8:18 自动打卡；也可以在插件页手动运行「拼多多打卡」这条脚本立刻跑一次

### 日志长这样

```
[拼多多打卡] ──── 开始打卡 ────────────────────────────
[拼多多打卡] uid        : 5291315000949
[拼多多打卡] token      : 59 字符
[拼多多打卡] anti-token : 无
[拼多多打卡] UA         : 已捕获
[拼多多打卡] index      : HTTP 200 · 成功
[拼多多打卡] 状态       : can（可打卡）
[拼多多打卡] 积分       : 11
[拼多多打卡] 连续打卡   : 0 天
[拼多多打卡] sign       : HTTP 200 · 成功
[拼多多打卡] 复查       : HTTP 200 · 已刷新
[拼多多打卡] ──── 打卡完成 ────────────────────────────
[拼多多打卡] 结果       : 恭喜获得10积分，明日可继续打卡
[拼多多打卡] 积分       : 11 → 21（+10）
[拼多多打卡] 连续打卡   : 1 天
[拼多多打卡] 耗时       : 1.0 秒
[拼多多打卡] 完成时间   : 2026-12-19 15:52:30
[拼多多打卡] ──── 结束 ────────────────────────────────
```

### 可调参数（`pdddk.js` 顶部）

| 变量 | 默认 | 说明 |
|---|---|---|
| `PDD_LOG_BODY_MODE` | `auto` | `always` 每次都打印响应体 / `auto` 仅失败时打印 / `never` 不打印 |
| `PDD_LOG_VALUE` | `32` | 值列折行宽度，字大调 28、字小调 36 |
| `PDD_LOG_LABEL` | `10` | 标签列宽，中文按 2 列算 |

### 持久化键

| 键 | 内容 |
|---|---|
| `pdd_qx_state_v1` | `cookies` / `apiCookies` / `token` / `uid` / `uin` / `antiToken` / `ua` / `pageUrl` / `lastRunDate` / `lastResult` |

### 排障要点

- **「未获取到 CK」**：MITM 没生效或还没打开过打卡页。确认证书已信任并启用，再进一次「百亿补贴 → 会员」页。
- **「CK 不完整」**：只抓到 token 没抓到 `pdduid`。把拼多多后台完全杀掉重开，再进一次打卡页。
- **「打卡被风控」**：多为短时间请求过密，隔几小时再跑；同时看日志里 `anti-token` 是否「有」，没有就重进页面抓一次。
- **`Can't find variable: $notify` / `$prefs`**：说明加载的仍是 QX 版脚本，检查 `script-path` 是否指向本仓库的 `pdddk.js`。
- **想看原始响应**：把 `PDD_LOG_BODY_MODE` 改成 `always`，成功时也会打印美化后的 JSON。

---

## 巴奴毛肚火锅 · 自然农场（`bnmdhg.js` / `bnmdhg.plugin`）

**当前只支持「自然农场照料」。会员每日签到不支持，脚本里也没有这部分逻辑。**

| 功能 | 状态 | 说明 |
|---|---|---|
| 自然农场照料（喂草 / 清洁 / 体检 / 喂水） | ✅ 支持 | 每个动作独立冷却 3 小时，+50 能量，一轮 4 个动作 = 200 能量 |
| 打开小程序自动抓 CK | ✅ 支持 | 从 `bps.banu.cn` 的明文埋点事件体里取 `member_id`/`unionid`，自动换 token，不用进农场页 |
| 会员每日签到 / 成长值 | ❌ 不支持 | 走微信云托管加密通道，Loon 侧无法复刻，原因见下 |

### 为什么会员签到做不了

签到接口（`GET https://cloud.banu.cn/api/sign-in/days`、`POST https://cloud.banu.cn/api/sign-in/growth/secure`）并不是直接调的，实际经由微信云托管网关转发：

1. **真实入口是加密网关**：`https://a1da47984-wx621112590b635086.sh.wxgateway.com/__wx__/call?token=110_...`。请求体和响应体都是 `0x0030` 开头的 AES 级密文，不是 JSON，长度均为 2+16 的倍数。
2. **直连一律被拒**：绕过网关直接请求 `cloud.banu.cn`，返回 `{"code":5005,"message":"INVALID CHANNEL","success":false}`；补上 `X-WX-SERVICE`、`X-WX-SOURCE: wx_client`、`X-WX-OPENID`、`channel=wxapp` 等各种组合结果相同；在网关上走明文路径 `/api/...` 直接 404。
3. **密文重放拿不到结果**：用抓包中的二进制 body 重放，网关返回 200 和正常长度的密文，说明服务端接受重放；但响应同样加密，且同一请求两次响应的字节不同（随机 IV），无法判读是否签到成功。
4. **密钥解不出来**：试过 `md5(token)`、`sha256(token)[:16]`、`md5(appid)`、`md5(host)`、token 片段、AES-128-CBC 配零 IV / 密文头作 IV 等 20 多种派生，全部失败——密钥在小程序运行时环境里动态下发。

结论：签到只能在微信小程序里手动点，脚本只负责自然农场。

### 安装

1. Loon → 配置 → 插件 → 添加 `https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/bnmdhg.plugin`
2. 打开一次「巴奴毛肚火锅」小程序（进农场页效果最好），脚本会自动抓 `member_id` 并换取 token，存到本地 `binguo_farm_ck`
3. 之后每 3 小时（0/3/6/9/12/15/18/21 点）自动照料一轮；全部冷却中时不弹通知，只写日志

> 抓不到包时的替代办法：编辑「巴奴农场抓取CK」这条脚本，在**字符串参数**里填 `member_id|unionid`，手动运行一次即可换到 token，之后清空参数也不影响。
> MITM 主机名只能包含 `bps.banu.cn, farm.binguo.me, bn-farm.binguo.me`，**不要**加 `cloud.banu.cn` 或 `*.sh.wxgateway.com`，否则小程序会被解密拦坏、页面报「请求失败，请稍后重试~7」。

---

## 汤小嘟养成记（`tangdaren.js` / `tangdarenck.js` / `tangdaren.plugin`）

微盟代管的小程序养成游戏，签到入口在 `*.weimobcloud.com/h5/*`。原版是 Quantumult X 脚本（[@Xhy333](https://raw.githubusercontent.com/Xhy333/QuantumultX/refs/heads/main/ZDH/Tangdaren.js)），这里改成 Loon 版并拆成「抓 CK」和「定时任务」两份。

| 功能 | 状态 | 说明 |
|---|---|---|
| 四项互动（打扫 / 喂食 / 抚摸 / 喂水） | ✅ 支持 | `/h5/task/complete`，`taskType` 取 `CLEAN/FEED/STROKE/WATER`，每项各加币 |
| 分享任务 | ✅ 支持 | 同一接口 `taskType=SHARE`，实测 +30 币，可在 BoxJS 关掉 |
| 满级小猪留养 | ✅ 支持 | `pigStatus===2` 的小猪调 `/h5/pig/collect` 收进图鉴 |
| 空栏自动开盲盒 | ✅ 支持 | 猪栏有空格时调 `/h5/blindBox/draw`，只补空位不硬抽 |
| 图鉴统计 / 兑换商品列示 | ✅ 支持 | `/h5/collection/statistics`、`/h5/exchange-product/page`，兑换只读不代兑 |
| 抓 wid + token | ✅ 支持 | 请求/响应双向兜底，认不出 wid 时先按 token 模式存，下次自动补全 |
| 原版请求加密（RSA-OAEP + AES-GCM） | ⚠️ 自动降级 | Loon 沙盒没有 `crypto.subtle`，走明文接口，实测登录与全部业务均可用 |

### 安装

1. Loon → 配置 → 插件 → 添加 `https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/tangdaren.plugin`
2. 打开一次「汤小嘟养成记」小程序，进「我的」页停两秒，脚本自动抓 `wid` + `token`
3. 之后每天 7:00 自动跑一轮（`cron "0 7 * * *"`），也可以手动点「汤小嘟签到」这条脚本立刻执行

### 持久化键

| 键 | 内容 |
|---|---|
| `QH_TDR` | 账号列表，`wid` 之间用 `&` 分隔；`#token` 表示只抓到 token 的模式 |
| `QH_TDR_CK_<wid>` | 单账号明细 `{wid, token, savedAt, nickname, level}` |
| `QH_TDR_autoInteract` | 四项互动开关，默认 `true` |
| `QH_TDR_autoShare` | 分享开关，默认 `true`；风控敏感时置 `false` |
| `QH_TDR_autoCollectFull` | 满级留养开关，默认 `true` |
| `QH_TDR_autoDrawBox` | 空栏开盲盒开关，默认 `true` |
| `QH_TDR_showExchange` | 通知里是否列兑换商品，默认 `true` |
| `QH_TDR_concurrency` | 账号并发数，默认 `1`（Loon 下高并发容易偶发只读报错，别超过 3） |
| `QH_TDR_DEBUG` | 填 `true` 打印抓包细节，排障用 |

### 排障要点

- **提示「未配置」**：说明 MITM 没生效或没进对页面。确认 MITM 里有 `*.weimobcloud.com`，且打开小程序后进的是「我的」或游戏首页（接口都在 `/h5/` 下）。
- **只抓到 token 没有 wid**：正常现象。保持 token 模式下先跑，登录成功后脚本会把响应里的 `wid` 补进 `QH_TDR_CK_`，下次就是完整账号。
- **登录失败 HTTP 200 但 `errcode` 非 0**：token 过期，把 `QH_TDR` 里对应 wid 删掉，重新进小程序抓一次。
- **报 `Attempted to assign to readonly property`**：脚本里所有 headers 都用新对象拼装（`Object.assign({}, base, extra)`），不会碰 Loon 内置只读对象；如果你自己改过脚本，注意别直接给 headers 字面量赋值。
- **分享容易黑号**：只想要币不要分享时，把 `QH_TDR_autoShare` 设 `false`。

---



## 易行蜀道签到（`yixingshudao.js` / `yixingshudaoCK.js` / `yixingshudao.plugin`）

原版是青龙 Python 脚本（[Doraemon-6/Doraemon-ql 的 `yixingshudao.py`](https://github.com/Doraemon-6/Doraemon-ql/blob/main/yixingshudao.py)），这里按 Loon 重写成两份 JS：一份抓 `Authorization`，一份定时签到。原脚本依赖 `notify.py` 推送和青龙环境，Loon 侧改为 `$notification.post` + `$persistentStore`。

接口全在 `sdjtsjf.shudaodsj.com`（微信小程序，`appid=wxae3aa873b2dfd3b9`），纯 JSON + Bearer JWT，没有签名和加密，属于比较好接的一类。

| 功能 | 状态 | 说明 |
|---|---|---|
| 自动抓 Token | ✅ 支持 | 任意 `/api/` 请求的 `Authorization: Bearer` 头自动落库，去重，多账号用 `@` 追加 |
| 每日自动签到 | ✅ 支持 | 每天 8:10 先查概览，已签则跳过；未签则 `POST /benefit/check-in/user/submit`（`body={}`） |
| 结果回填 | ✅ 支持 | 签到后复查概览与积分，通知给出「第 N 天｜连续 N 天｜+N 积分｜余额 N」 |
| 多账号 | ✅ 支持 | `SDJTSJF_TOKEN` 里用 `@` 分隔，账号之间随机间隔 8~25 秒，避免连击风控 |
| JWT 过期预判 | ✅ 支持 | 本地解 `payload.exp`，过期直接提示重抓，不发无效请求 |
| 手机号脱敏 | ✅ 支持 | 通知里显示为 `138****8888`，昵称优先 |
| 青龙推送通道（企微/TG/PushPlus） | ⚠️ 未移植 | Loon 只有系统通知，需要额外通道可自己接 Bark/Webhook |

### 安装

1. Loon → 配置 → 插件 → 添加 `https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/yixingshudao.plugin`
2. 开启 MITM 并装好证书（主机名 `sdjtsjf.shudaodsj.com`）
3. 微信打开「易行蜀道」小程序，手动点一次签到或进积分页，收到「抓CK成功」通知即完成
4. 之后每天 8:10 自动签到；也可以在插件页手动运行「易行蜀道签到」立刻跑一次

### 日志长这样

```
[易行蜀道签到] ━━━ 开始（2026-12-20 08:10:01）━━━
[易行蜀道签到] 账号数：1
[易行蜀道签到] ▶ 账号 1/1｜token eyJhbGciOiJ…（412 位）
[易行蜀道签到]   → GET /app/appuser/info
[易行蜀道签到]   ← HTTP 200
[易行蜀道签到]   账号：Y642q·138****8888
[易行蜀道签到]   → GET /benefit/check-in/user/overview
[易行蜀道签到]   ← HTTP 200
[易行蜀道签到]   → POST /benefit/check-in/user/submit
[易行蜀道签到]   ← HTTP 200
[易行蜀道签到]   ✓ 签到成功｜第 1 天｜连续 1 天｜+10｜余额 10
[易行蜀道签到] ━━━ 结束：1/1 成功（6.4 秒）━━━
```

### 持久化键

| 键 | 内容 |
|---|---|
| `SDJTSJF_TOKEN` | 账号 Token，多账号 `@` 分隔（抓 CK 脚本自动维护） |
| `SDJ_DELAY_MIN` | 账号间隔下限秒，默认 `8` |
| `SDJ_DELAY_MAX` | 账号间隔上限秒，默认 `25` |
| `SDJ_TIMEOUT` | 单请求超时毫秒，默认 `20000` |

### 排障要点

- **日志里全是 `HTTP 0`**：这是最典型的一个坑。十有八九是请求头字段用了**排版软连字符 `U+2011`**（`TENANT‑ID`、`CLIENT‑TOC`、`hwup‑version` 长得和半角一样，肉眼看不出来），Loon 构造请求时直接失败。确认这三处都是 ASCII 半角 `-`。改完仍为 0，再查 Cron 环境网络：把「易行蜀道签到」手动执行一次，手动通、定时不通就是后台网络权限/代理问题。
- **`401` / `424` / `403`**：Token 过期或换了登录态。回小程序触发一次请求，抓 CK 脚本会用新 Token 追加；旧的可直接在持久化里删掉。
- **提示「今日已签到」**：概览接口 `checkedIn=true`，属正常，不会重复调签到接口。
- **`签到未成功 code=…`**：接口通了但业务拒绝，多为活动未开放、当日次数用尽或账号风控，看通知里的 `msg`。
- **抓不到 Token**：MITM 没开或没信任证书；也可能只是打开了小程序首页，没触发 `/api/` 请求——进签到页点一下才行。
- **多账号追加不上**：抓 CK 脚本按 Token 去重，同一账号同一登录态不会重复写，属预期行为。

## 悦马星空签到（`ymxk.js` / `ymxk.plugin`）

原版是 Quantumult X 脚本（[ZenmoFeiShi/Qx 的 `ymxk.js` v1.0.0](https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/ymxk.js)），这里转成 Loon 版：`$prefs` → `$persistentStore`、`$task.fetch` → `$httpClient`（Promise 包装）、`$notify` → `$notification.post`；`[rewrite_local]` 拆成 `http-request` / `http-response`，`[task_local]` 换成 `cron`（QX 的 `require-devices` 设备锁 Loon 不支持，已去掉）。业务逻辑与原脚本一致。

长安马自达小程序（`appid=wxb3abba27d7a448ed`），接口在 `appapi.changan-mazda.com.cn`。这个脚本比较特别的是**CK 能自己续**：抓包时顺手存了 `phone` + `wxOpenid`，token 失效后直接用 `mobileLogin` 重新换一个，不用回小程序重新登录。

| 功能 | 状态 | 说明 |
|---|---|---|
| 自动抓 CK | ✅ 支持 | `http-request` 从任意 `Authorization: Bearer` 头取 token |
| 登录响应兜底 | ✅ 支持 | 解析 `mobileLogin(V2)` / `current/user` / `usernameForWxV2` 响应，补 `token`、`refresh_token`、`phone`、`openid`、`userId`、`memberId` |
| CK 自动续期 | ✅ 支持 | 401 或 `Invalid access token` 时用手机号 + openid 重新登录，成功后重放原请求，不打断任务 |
| 每日自动签到 | ✅ 支持 | 每天 8:30 查状态 → 未签则签到 → 复查，通知给出获得积分与当前积分 |
| 已签到识别 | ✅ 支持 | `checkUserSignin` 返回 `true` 即视为已签，只保活 CK 不重复签到 |
| 积分查询 | ✅ 支持 | `getUserPointInfo` 取 `usablePoint` |
| 防重复通知 | ✅ 支持 | 每天只在首次运行时推一次，`lastAuthNotify` / `lastNotifyDate` 按日去重 |
| QX 设备锁 | ⚠️ 未移植 | `require-devices` Loon 无对应能力，多设备会各自跑，靠入库时间与 CK 状态天然幂等 |

### 安装

1. Loon → 配置 → 插件 → 添加 `https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/ymxk.plugin`
2. 开启 MITM 并装好证书（主机名 `appapi.changan-mazda.com.cn`）
3. 微信打开「悦马星空」小程序，进「我的」页（会触发 `current/user`），收到「CK 获取成功」或「CK 已更新」通知即完成
4. 之后每天 8:30 自动签到；也可以在插件页手动运行「悦马星空签到」立刻跑一次

### 日志长这样

```
[悦马星空] ━━━ 开始（2026-12-21）━━━
[悦马星空] CK：a1b2c3d4…（312 位）｜有效期至 2026-12-21 13:54
[悦马星空] 用户：138****8000
[悦马星空] 签到状态：未签到
[悦马星空] 签到成功 +5
[悦马星空] ━━━ 结束：✅ 签到成功 +5 积分｜当前积分：1234.57｜CK 有效期至：2026-12-21 13:54 ━━━
```

CK 失效时：

```
[悦马星空] CK 校验失败：Invalid access token
[悦马星空] 自动刷新 CK 成功（新凭证）
[悦马星空] 签到状态：未签到
[悦马星空] 签到成功 +5
```

### 持久化键

| 键 | 内容 |
|---|---|
| `ymxk_qx_state_v1` | 全量状态：`token` / `tokenAt` / `expiresAt` / `refreshToken` / `phone` / `openid` / `userId` / `memberId` / `lastNotifyDate` / `lastSignedDate` / `lastAuthNotify` |

> 想换账号：直接删掉这个键，回小程序重新进「我的」页抓一次。

### 排障要点

- **提示「尚未获取 CK」**：MITM 没生效，或只是打开了小程序首页没触发 `/api/` 请求。确认证书已信任，进「我的」页停两秒。
- **「CK 已失效，请打开小程序重新登录」**：`phone`/`openid` 还没抓到，自动续期走不通。手动进一次小程序登录，这两个字段会被补上，之后就能自己续了。
- **一直提示「今日已签到」但小程序显示没签**：看日志里 `checkUserSignin` 的原始返回，多为 `userId` 与当前登录态不匹配（换过账号），删 `ymxk_qx_state_v1` 重抓。
- **「签到失败：xxx」**：接口拒绝的具体原因原样带在通知里，多为活动未开始或账号风控。
- **积分显示「查询失败」**：`memberId` 缺失或接口临时异常，不影响签到本身。
- **cron 偶尔超时**：插件里留了 `timeout=300`，脚本内部单请求 20 秒超时，别把 cron 这条改小。

## 中国移动签到（`cmcc_sign.js` / `cmcc_sign.plugin`）

原版是 Quantumult X 脚本（[ZenmoFeiShi/Qx 的 `cmcc_sign.js` v1.0.1](https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/cmcc_sign.js)），这里转成 Loon 版：`$prefs` → `$persistentStore`、`$task.fetch` → `$httpClient`（`cmccFetch` 包装，统一成 `statusCode/headers/body`）、`$notify` → `$notification.post`；`[rewrite_local]` 6 条拆成 `http-request` / `http-response`，`[task_local]` 换成 `cron`。加密部分（AES-128-CBC、MD5、Base64）是脚本自实现的，不依赖 WebCrypto，两边行为一致。

这是全部脚本里链路最长的一个：小程序侧的活动会话 + App 侧的加密自动登录，两条线都能自助续期，CK 失效基本不用手动管。

| 功能 | 状态 | 说明 |
|---|---|---|
| 抓活动 CK | ✅ 支持 | `qwhdhub/api/mark/*` 请求头取 `QWHD_SESSION_TOKEN`；`qwhdmark/*` 响应 `Set-Cookie` 兜底 |
| 抓 App 会话 | ✅ 支持 | `qwhdsso/appTokenLogin` 请求体取 `JSESSIONID token`、`jwtToken`、`provinceCode`、`userCheckId` 等基座参数 |
| 抓自动登录模板 | ✅ 支持 | `biz-orange/LN/*autoLogin` 请求体 AES 解密后存 `tpl` + `xk`，同时记下 UA 与手机号 |
| 每日自动签到 | ✅ 支持 | 每天 8:05 查 `markstatus` → 未签则 `domark` → 复查确认 |
| CK 失效自动刷新 | ✅ 支持 | 401/403 时按 `jwt` → `appToken` → 重新铸造模板 的顺序重建会话，成功后重放原请求 |
| 自动领奖 | ✅ 支持 | 扫 `taskAwardChance` 逐个调 `mark31/taskAward/{id}`，回报奖品名 |
| 风控静默 | ✅ 支持 | `214100`/`213245`/`420000` 静默 2 小时、`214103` 静默 24 小时、`233031` 静默 10 分钟，期间不重试 |
| 防重复通知 | ✅ 支持 | CK 通知 120 秒冷却，避免抓包时刷屏 |
| 加密 | ✅ 自实现 | `CM_AES` + `cmMd5` + `cmB64`，请求体/响应体加解密全在脚本内完成 |

### 安装

1. Loon → 配置 → 插件 → 添加 `https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/cmcc_sign.plugin`
2. 开启 MITM 并装好证书（`wx.10086.cn`、`client.app.coc.10086.cn`）
3. **冷启动中国移动 App** → 我的 → 签到有礼，进签到页停两秒。这一步会抓到活动 CK 和 App 登录模板，后者是自动续期的关键
4. 收到「CK 已获取」或「自动登录模板已保存，可自动刷新 CK」通知即完成
5. 之后每天 8:05 自动签到；也可以在插件页手动运行「中国移动签到」立刻跑一次

### 日志长这样

```
[中国移动签到] 现有 CK 失效，刷新 CK 后重试
[中国移动签到] 活动 CK 已刷新
[中国移动签到] 签到成功（累计 12 天），获得：100MB流量 | 领奖：5元话费
```

通知：

```
138****8000 · 签到成功（累计 12 天），获得：100MB流量
领奖：5元话费
```

### 持久化键

单键 `cmcc_sign_qx_v1`，主要字段：

| 字段 | 内容 |
|---|---|
| `h5Cookie` / `h5Token` / `referer` | 小程序活动会话与来源页 |
| `appToken` | App 侧 `JSESSIONID` 会话 |
| `jwt` | `appTokenLogin` 返回的 JWT |
| `tpl` / `xk` / `tplUrl` / `tplUa` | 自动登录模板（AES 解密后的明文与密钥） |
| `base` | `provinceCode` / `cityCode` / `userCheckId` / `carrierOperator` / `appVersionCode` |
| `activityId` / `channelId` | 从 URL 自动学习到的活动参数 |
| `blockedUntil` / `blockedCode` | 风控静默截止时间与触发码 |

### 排障要点

- **提示「尚未获取 CK」**：MITM 没生效，或没进签到页。确认证书已信任，冷启动 App 后进「我的 → 签到有礼」。
- **一直提示「CK 已失效，请重新获取」**：说明 `tpl`（自动登录模板）没抓到。只抓小程序侧会话的话，过期就必须重进页面；走过一次 App `autoLogin` 才能自助续期。
- **自动登录报 `214100` / `214103`**：触发了登录风控，脚本会写入 `blockedUntil` 自动静默，等窗口过了再跑，别连续重试。
- **签到成功但积分/累计天数没变**：`markstatus` 返回的 `accumulateTimes` 是累计签到天数，不是积分，属正常。
- **领奖失败**：`taskAward` 里的奖品可能有有效期或已领过，通知里会带接口原始 `msg`。
- **响应体是乱码**：说明 `autoLogin` 的响应没解密成功，检查 `Content-Type` 和 MITM 是否真的解开了 HTTPS；这条接口只走 App，小程序侧看不到。
- **cron 超时**：脚本内单请求 25 秒超时，领奖之间还有 1.2 秒间隔，插件里已给 `timeout=300`，别调小。

## T3打车签到与福气任务（`t3.js` / `t3.plugin`）

原版是 Quantumult X 脚本（[ZenmoFeiShi/Qx](https://github.com/ZenmoFeiShi/Qx) 的 `t3.js` v1.0.0），这里转成 Loon 版：`$prefs` → `$persistentStore`、`$task.fetch` → `$httpClient`（Promise 包装，20s 超时）、`$notify` → `$notification.post`；`[rewrite_local]` 拆成 `[Script] http-response / http-request`，`[task_local]` 换成 `[Script] cron`（QX 的 `require-devices` Loon 不支持，已去掉）。业务逻辑与原脚本一致。

| 功能 | 状态 | 说明 |
|---|---|---|
| 自动抓 CK | ✅ 支持 | `wpn/checkLogin` 响应里取 `token`/`refreshToken`/`uuid`/`mobile`；任意 `passenger.t3go.cn` 请求头里的 `token`、URL 里的 `miniToken`/`token` 也兜底捕获；请求体里的 `cityCode`/`lat`/`lng` 一并存下，用于签到定位 |
| 每日自动签到 | ✅ 支持 | 每天 9:18 先查 `sign/pageData`，未签则带风控 token 调 `sign/signIn`；`31000` 视为已签到不重复请求，`31001` 视为活动结束 |
| 访问任务 | ✅ 支持 | 自动 `queryTodayVisit` → 未上报则 `addVisit`（每日访问福气） |
| 任务中心 | ✅ 支持 | 按 `buttonStatus` 分流：`0` 领任务包、`1` 自动完成（仅 `SHARE_SOMETHING`/`INTEREST_T3_WE_CHAT_ACCOUNT`/`APP_OPEN_PUSH`/`BROWSE_PAGE`/`OPEN_FOOT_PRINT`）、`2` 领奖励；最多 4 轮，每轮间隔 1.5s |
| 待到账福气 | ✅ 支持 | 按 `journeyId` 逐笔 `receiveScore`，批量场景回退 `receiveAllScore` |
| 福气兑换查询 | ✅ 支持 | `scoreExchange` + 福利商城 `page/info`→`page/resource`，按所需福气升序列出可兑换项，余额不足时给差额 |
| CK 过期自动续期 | ✅ 支持 | `4012/4018/4019/4020/4021/4117` 判失效，依次尝试 4 个 `refreshToken` 端点，成功则重试一次 |
| 日志 | ✅ 分级 | `▶` 步骤 / `✓` 成功 / `!` 警告 / `✗` 错误 / `🔔` 通知 / `━━━` 收尾；每接口带耗时，CK 脱敏 |

### 安装

1. Loon → 配置 → 插件 → 添加 `https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/t3.plugin`
2. 开启 MITM 并装好证书，微信打开「T3打车」小程序进入「省钱中心」页一次，收到「CK 获取成功」通知即完成
3. 之后每天 9:18 自动签到并跑福气任务；也可以在插件页手动运行「T3打车签到」立刻跑一次

### 日志长这样

```
[T3打车] ━━━ T3打车签到与福气任务 v1.0.0 开始 ━━━
[T3打车] 触发：定时任务（CRON）｜日期：2026-12-23
[T3打车] /api/v1/sm/v3/pageCfg -> 200｜120ms
[T3打车] /api/integral/detail/queryAccount -> 200｜86ms
[T3打车] /api/v1/sign/pageData -> 200｜95ms
[T3打车] /api/v1/sign/signIn -> 200｜143ms
[T3打车] /api/v1/sign/queryTodayVisit -> 200｜72ms
[T3打车] /api/integral/detail/receiveScore -> 200｜78ms
[T3打车] /api/taskCenter/findTaskOrAcquiredListForTb -> 200｜110ms
[T3打车] /api/taskCenter/receive -> 200｜88ms
[T3打车] /api/taskCenter/reportEvent -> 200｜92ms
[T3打车] 签到：成功 +15 福气（连续 1 天） | 任务：领任务 6 个，完成 4 个 | 需手动：支付订单 | 当前余额：165 福气（本轮 +165）
[T3打车] 🔔 通知：今日 +165 福气｜签到：成功 +15 福气（连续 1 天） / 任务：领任务 6 个，完成 4 个 / 需手动：支付订单 / 当前余额：165 福气（本轮 +165）
[T3打车] ━━━ 结束（总耗时 5.3s） ━━━
```

### 持久化键

| 键 | 内容 |
|---|---|
| `t3_loon_state_v1` | `{token, refreshToken, uuid, mobile, cityCode, lat, lng, grayVersion, updatedAt, lastRun, lastResult, lastLoginNotify}`，全量状态都在这一个键里 |

### 排障要点

- **提示「未获取 CK」**：MITM 没生效或没真正登录。确认 MITM 含 `passenger.t3go.cn`，再进「T3打车」小程序「省钱中心」页，触发 `checkLogin` 请求。
- **提示「CK 已失效」**：4 个续期端点都没换到新 token，删掉 `t3_loon_state_v1` 重新进小程序抓一次。
- **一直报「需手动：支付订单」**：这类要真实下单的任务脚本不会代做，属正常，做一单后奖自动可领。
- **签到报「活动已结束」**（`31001`）：活动下线，等官方新一期。
- **cron 偶尔超时**：任务中心最多 4 轮、每轮间隔 1.5s，插件里已给 cron 留 `timeout=300`，别改小。

---

## WeTalk 签到与视频奖励（`wetalk.js` / `wetalk.plugin`）

原版是 Quantumult X 脚本（[ZenmoFeiShi/Qx](https://github.com/ZenmoFeiShi/Qx) 的 `wetalk.js` v1.0.1），这里转成 Loon 版：`$prefs` → `$persistentStore`、`$task.fetch` → `$httpClient`（Promise 包装）、`$notify` → `$notification.post`；`[rewrite_local]` 拆成 `[Script] http-request / http-response`，`[task_local]` 换成 `[Script] cron`（QX 的 `require-devices` Loon 不支持，已去掉）。业务逻辑与原脚本一致，多账号共用一份 CK 存储。

| 功能 | 状态 | 说明 |
|---|---|---|
| 自动抓 CK | ✅ 支持 | 从 `queryBalanceAndBonus`/`getProfile`/`getInviteCode`/`queryInviteInfo` 四个接口 URL 里取 `callpin`/`uniquedeviceid`/`email`，连同请求头一起按账号存下，支持多账号；Cookie 等敏感头会被剔除 |
| 每日自动签到 | ✅ 支持 | 先查余额与签到状态，`isallowcheckin=false` 时只提示 `notallowcheckinreason`，不发无效请求 |
| 5 次视频奖励 | ✅ 支持 | 每次间隔 30 秒（太快会判无效），单次失败立即停止并汇总「成功 N/5」；`isallowvideobonus=false` 时整体跳过 |
| 邀请码回填 | ✅ 支持 | 抓 `getInviteCode` 响应自动存邀请码，`canSetInviter=true` 的账号在任务中自动 `setInviter` |
| 出口策略 | ⚠️ 平台差异 | QX 的 `policy`/`direct` 在 Loon 无效，脚本一律走 Loon 默认路由；`retcode 100008` 会在通知里提示换节点 |
| 异常提示 | ✅ 分级 | `retcode` 业务错误与网络错误分开表述，避免误判成 CK 失效 |
| 日志 | ✅ 分级 | `▶` 步骤 / `✓` 成功 / `!` 警告 / `✗` 错误 / `🔔` 通知 / `━━━` 收尾；每接口带耗时与 `retcode`，账号邮箱脱敏 |

### 安装

1. Loon → 配置 → 插件 → 添加 `https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/wetalk.plugin`
2. 开启 MITM 并装好证书，打开 WeTalk App 进入「我的」页等余额加载完成，收到「CK 已获取」通知即完成（多账号就切账号各进一次）
3. 之后每天 8:55 自动签到并领 5 次视频奖励；也可以在插件页手动运行「WeTalk签到与5次视频」立刻跑一次

### 日志长这样

```
[WeTalk] ━━━ WeTalk 签到与视频奖励 v1.0.1 开始 ━━━
[WeTalk] 触发：定时任务（CRON）｜日期：2026-12-23 08:55:12
[WeTalk] queryBalanceAndBonus -> HTTP 200｜retcode=0｜131ms
[WeTalk] checkIn -> HTTP 200｜retcode=0｜142ms
[WeTalk] videoBonus -> HTTP 200｜retcode=0｜150ms
...
[WeTalk] 🔔 通知：执行完成（1 个账号）｜a@b.com / 出口：默认路由 / 余额：100 Coins / 签到：成功，+0.5 Coins / 视频 1/5：+0.3 Coins ... / 视频合计：成功 5/5，+1.5000 Coins / 最新余额：102 Coins（+2.0000）
[WeTalk] ━━━ 结束（总耗时 2.3s） ━━━
```

### 持久化键

| 键 | 内容 |
|---|---|
| `wetalk_loon_accounts_v3` | `{账号ID: {raw, headers, ua, label, updatedAt, policy}}`，多账号按 `MD5(callpin|uniquedeviceid)` 前 12 位分组 |
| `wetalk_loon_inviter` | 抓到的邀请码，供 `setInviter` 回填 |

### 排障要点

- **提示「需要重新获取 CK」**：MITM 没生效或没进过「我的」页。确认 MITM 含 `api.wetalkapp.com`，打开 App 等余额加载完成。
- **`retcode 100008`**：出口 IP 被风控。Loon 不能按请求切直连，把 `api.wetalkapp.com` 的规则换到其它节点再跑。
- **视频只成功一部分**：正常，隔 30 秒仍被拒说明当日额度已用完，通知里的「成功 N/5」即实领次数。
- **签名相关报错**：脚本已把 MD5 入口做 UTF-8 预处理（原版直接按 `charCodeAt` 取字节，参数带中文会算错），若仍报错请确认设备时间准确（`signDate` 用 UTC）。
- **cron 超时**：签到 + 5 次视频约 2 分半，插件里已给 cron 留 `timeout=300`，别改小。

---

## 今日油价（`oil_price.js` / `oil_price.plugin`）

每日推送「今天是几月几日、所选地区今日油价、距下次调价还剩几天、下次调价是哪天」。**纯信息类脚本，不需要 MITM、不需要登录、不需要抓包**，装上就能跑。

地区、展示城市、日志详细程度、推送时间全部做成插件参数，直接在 Loon 插件页改，不用改 JS。数据源是汽油价格网的省级页面（`http://www.qiyoujiage.com/<slug>.shtml`），31 个省级页均已实测可达。

| 功能 | 状态 | 说明 |
|---|---|---|
| 地区可改 | ✅ 参数 | 插件「地区」下拉选 31 个省份（默认陕西）；山西=`shanxi`、陕西=`shanxi-3`，两省 slug 不同已单独适配 |
| 城市可改 | ✅ 参数 | 「自动」按省份取默认城市（陕西→西安、广东→广州…），也可手填，只影响通知标题文案，不改数据口径 |
| 日志规格可改 | ✅ 参数 | 四档：标准 / 简洁 / 详细 / 静默（见下表） |
| 推送时间可改 | ✅ 参数 | 5 段 cron，默认每天 8:00 |
| 油价格式 | ✅ | 92# / 95# / 98# 汽油 + 0# 柴油，元/升 |
| 调价倒计时 | ✅ | 解析页面「下次油价 X 月 Y 日 Z 时调整」，算「还剩几天」；当天调价提示「今天 24:00 调价」 |
| 机构预测 | ✅ | 抓页面「预计下调/上调 N 元/吨(A 元/升-B 元/升)」，会注明是预测非公告 |
| 三级回退 | ✅ | 在线页面 → 本地缓存（按省份分开存）→ 内置参考价（**仅陕西有**，其它地区如实显示「暂无」，不编数） |
| 日志 | ✅ 分级 | `════════` 标题 / `── 1/3 2/3 3/3 ──` 分段 / `▶ ✓ ! ✗` 状态 / `│` 正文预览，全单参数 `console.log`（Loon 多参会丢内容） |

### 参数

| 参数 | 默认 | 说明 |
|---|---|---|
| 地区 `province` | 陕西 | 下拉 31 省，传中文省名 |
| 展示城市 `city` | 自动 | 填「自动」用省份默认城市 |
| 日志详细程度 `level` | 标准 | 标准=分段日志+正文预览；简洁=只关键 6 行；详细=额外打 URL/档位 JSON/调价原始字段/缓存键；静默=只推通知 |
| 推送时间 `cronExpr` | `0 8 * * *` | 分 时 日 月 周 |
| 启用 `enabled` | 开 | 临时停用 |

### 安装

1. Loon → 配置 → 插件 → 添加 `https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/oil_price.plugin`
2. 点插件右侧「参数」，按需改地区 / 城市 / 日志档位 / 推送时间
3. 保存后在插件页手动跑一次「今日油价」，看日志与通知是否符合预期

> 本插件用的是 Loon 新版参数语法（`[Argument]` + `${参数}` 传入 `$argument`），需 **Loon ≥ 3.5.1(983)**。老版本请改用 `argument="province=陕西&city=西安&level=标准"` 的旧写法（脚本两种都兼容）。

### 日志长这样（标准档）

```
[油价] ════════ 今日油价 v1.1.0 ════════
[油价]   参数：地区=陕西｜城市=西安｜日志=standard
[油价] ── 1/3 抓取数据 ──
[油价] ▶ 数据源：汽油价格网 · 陕西页
[油价]   ✓ HTTP 200｜7KB｜135ms
[油价]   ✓ 解析成功｜4 档价格｜下次调价 12月24日24时
[油价]   ✓ 页面预测：预计下调330元/吨(0.25元/升-0.30元/升)
[油价]   ✓ 缓存已更新（oil_price_loon_v2_shanxi-3）
[油价] ── 2/3 计算调价窗口 ──
[油价]   今日：2026年12月23日 星期三
[油价]   下次调价：2026年12月24日 24:00
[油价]   距离调价：还剩 1 天
[油价] ── 3/3 组装与推送 ──
[油价]   价格：92# 7.90｜95# 8.35｜98# 9.54｜0# 7.58
[油价]   数据来源：汽油价格网（陕西）
[油价] ── 通知正文预览 ──
[油价] │ 地区：陕西 · 西安
[油价] │ 日期：2026年12月23日 星期三
[油价] │ 今日油价（元/升）：
[油价] │ · 92# 汽油：7.90
[油价] │ · 95# 汽油：8.35
[油价] │ · 98# 汽油：9.54
[油价] │ · 0# 柴油：7.58
[油价] │ 下次调价：2026年12月24日 24:00
[油价] │ 距离调价：还剩 1 天
[油价] │ 机构预测：预计下调330元/吨(0.25元/升-0.30元/升)
[油价] │
[油价] │ 口径：陕西省最高零售价（发改委指导价），加油站实际挂牌可能更低
[油价] │ 数据：汽油价格网（陕西）（12-23 16:55 抓取）
[油价] │ 调价以国家发改委公告为准
[油价] 🔔 通知已发送：「2026年12月23日 西安油价」（14 行）
[油价] ════════ 完成｜总耗时 153ms ════════
```

### 持久化键

| 键 | 内容 |
|---|---|
| `oil_price_loon_v2_<slug>` | 每省一份 `{prices, next, tip, source, fetchedAt}`，如 `oil_price_loon_v2_shanxi-3`、`oil_price_loon_v2_beijing` |
| `oil_price_loon_cfg` | 可选，无插件参数时读它兜底配置 |

### 排障要点

- **价格显示「暂无」**：该省页面结构变了或没网且无缓存；内置参考价只给陕西留了值，别指望切到其它省还能兜出数字（有意不编数据）。
- **「下次调价：未获取到」**：页面里 `下次油价X月X日X时调整` 那句没抓到，多为页面改版；国内调价是 10 个工作日一次，东西没变就隔天再试。
- **日志一片空白只有 `[油价]`**：Loon 的 `console.log` 只输出第一个参数，自己改脚本时务必单参拼接，别写成 `console.log("[油价]", a, b)`。
- **想看更细**：日志档位切「详细」，会额外打印请求 URL、档位 JSON、调价原始字段、缓存键名。
- **口径提醒**：数据是省/直辖市最高零售价（发改委指导价），加油站实际挂牌常比它低；「预计涨跌多少」是机构预测，最终以国家发改委公告为准。

---

## 特来电签到与 CK 刷新（`teld.js` / `teld.plugin`）

原版是 Quantumult X 脚本（[ZenmoFeiShi/Qx](https://github.com/ZenmoFeiShi/Qx) 的 `teld.js` v1.0.0），这里转成 Loon 版：`$prefs` → `$persistentStore`、`$notify` → `$notification.post`、`$task.fetch` → `$httpClient.post`（Promise 包装，保留上游「失败一次后 1.2 秒重试」）；`[rewrite_local]` 拆成 `[Script] http-request`，`[task_local]` 换成 `[Script] cron`。业务逻辑与加解密（AES-CBC / RSA-PKCS1 / SHA-256 全是脚本内纯 JS 实现，不依赖 CryptoJS）与上游一致。

| 功能 | 状态 | 说明 |
|---|---|---|
| 自动抓 CK | ✅ 支持 | 从 `sgi.teld.cn` / `sgi.teld.cc` 的 `/api/invoke` 请求 Cookie 里取 `telda`/`teldb`/`teldc`/`teldz`，连同城市码 `cityCode` 一起存；`telda` 只有有效期更长才覆盖，避免旧令牌把新令牌顶掉 |
| 每日自动签到 | ✅ 支持 | 先查 `ProSrv-GetCheckInStatus`，按当日 `CheckInCalendar` 判断是否已签，已签则只推进度不重复请求 |
| 令牌到期自动刷新 | ✅ 支持 | 剩余 < 60 秒时用 `teldb` 刷 `UserAPI-WEBUI-SRefreshToken`，`sgi.teld.cc` 失败自动切 `sgi.teld.cn`，刷完立即回写存储 |
| 未选奖品提示 | ✅ 支持 | 接口返回 `12904` 或没有进行中的挑战时，列 6 个可选奖品并提示先去小程序选一个开始打卡 |
| 接口鉴权失败重试 | ✅ 支持 | 命中 `BIZ-User-0043`/`TTP-SG-2003`/token 类错误时强制刷新令牌后重取一次，仍失败才报错 |
| 日志 | ✅ 分级 | `════════` 标题 / `── 1/4 2/4 3/4 4/4 ──` 分段 / `▶ ✓ ! ✗` 状态 / 每个接口带 `state` 与耗时 / `🔔` 推送回显 |
| 出口策略 | ⚠️ 平台差异 | QX 的 `policy` 在 Loon 无效，一律走默认路由 |

### 安装

1. Loon → 配置 → 插件 → 添加 `https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/teld.plugin`
2. 开启 MITM 并装好证书，`hostname` 已给 `sgi.teld.cn, sgi.teld.cc`
3. 打开特来电小程序，先进「我的 → 签到」**选一个奖品并点开始打卡**，再进签到页停留几秒，收到「CK 获取成功」通知即完成
4. 之后每天 08:25 自动签这一个奖品；也能在插件页手动运行

> 签到只签「已在小程序开始打卡」的奖品：没有进行中的挑战时脚本只做提示，不会替你乱选。

### 日志长这样

```
[特来电] ════════ 特来电 签到与 CK 刷新 v1.0.0 ════════
[特来电] ▶ 触发：定时任务（CRON）｜2026-12-24 08:25:01
[特来电] ── 1/4 检查登录凭证 ──
[特来电]   ✓ 已读取本地凭证（抓取于 2026-12-23 21:40:12（UTC+8））
[特来电]   clientId：wx8d32…965d
[特来电]   城市码：029
[特来电]   ✓ 令牌有效，剩余约 47 分钟（2026-12-24 09:12:33（UTC+8））
[特来电] ── 2/4 查询签到状态 ──
[特来电]   ✓ ProSrv-GetCheckInStatus → state=1｜121ms
[特来电]   当前奖品：7天领5元
[特来电]   进度：连续签到 3 天 / 目标 7 天
[特来电] ── 3/4 执行签到 ──
[特来电]   ✓ ProSrv-CompleteCheckInTask → state=1｜130ms
[特来电]   ✓ 签到成功：连续签到 4 天 · 累计 4 天｜奖品：7天领5元
[特来电] ── 4/4 推送 ──
[特来电] 🔔 「签到成功」：连续签到 4 天 · 累计 4 天 / 奖品：7天领5元
[特来电] ════════ 完成｜总耗时 620ms ════════
```

### 持久化键

| 键 | 内容 |
|---|---|
| `teld_loon_auth_v1` | `{telda, teldaExp, teldb, teldbExp, teldc, teldz, cityCode, capturedAt, ckNotified, chosenId, chosenName, chosenDays}`；与 QX 版的 `teld_qx_auth_v1` 分开存，互不覆盖 |

### 排障要点

- **日志「请求里没有 Cookie」**：MITM 没生效或没进过签到页。确认 MITM 含 `sgi.teld.cn`、`sgi.teld.cc`，且 `requires-body=true` 没被改回 false。
- **日志「城市码：未记录」**：抓包时请求体里没带 `CityCode`，不影响签到（活动列表接口依赖它，建议重新进一次签到页）。
- **提示「请先在小程序选择打卡奖品」**：没选奖品或挑战已结束，去「我的 → 签到」重新选一个并开始打卡。
- **提示「CK 已失效」**：刷新票也过期了，重新进签到页抓一次即可。
- **报「当前运行环境不支持 BigInt」**：Loon 的 JS 引擎太老（需 iOS 14+），升级系统或 Loon 版本。
- **`console.log` 多参会丢内容**：Loon 只输出第一个参数，自己改脚本时务必单参拼接。

---

## 茉莉奶白签到（`mlnb.js` / `mlnb.plugin`）

原版是 Quantumult X 脚本（[ZenmoFeiShi/Qx](https://github.com/ZenmoFeiShi/Qx) 的 `mlnb.js` v1.0.0），Loon 版把 `script-response-body` / `script-request-header` 拆成 `[Script] http-response` / `http-request`，`[task_local]` 换成 cron，`$prefs` → `$persistentStore`、`$notify` → `$notification.post`、`$task.fetch` → `$httpClient.get/post`（保留上游「失败一次后 1.2 秒重试」）。业务逻辑（活动 ID 自动获取、连签阶梯奖励核对、CK 自动刷新）与上游一致。

| 功能 | 状态 | 说明 |
|---|---|---|
| 自动抓登录态 | ✅ 双路 | 登录接口 `oauth/mini-app-login`、`bind-mobile` 走 `http-response` 回捞 `data.token`；普通接口走 `http-request` 抓 `Qm-User-Token`，并用 body 里的 appid / store-id 判断是不是茉莉奶白的请求 |
| 每日自动签到 | ✅ 支持 | 每天 8:25 / 12:25 / 20:25 三次，先查 `userSignStatistics`，`signStatus=1` 时跳过签到请求只推进度 |
| 活动 ID 自动获取 | ✅ 支持 | 从 `design/config-profile` 的页面配置里挖 `checkin/index?activityId=…`，按月自动换，挖不到就沿用上次或默认值 |
| 阶梯奖励核对 | ✅ 支持 | 比对签到前后 `rewardList` / `nextRewardList`，通知里给「已领 N/M 档（哪几档）」+「下一档 X 天档 什么奖（还差 Y 天）」 |
| 今日实发核对 | ✅ 支持 | 签到后再查 `userReward`，按日期过滤出今天真正到账的奖励名，和签到接口返回的 `rewardDetailList` 交叉印证 |
| CK 失效提醒 | ✅ 每日一次 | `9001`/`100005`/`401`/`100104` 或「登录超时」类文案命中时提示重新进小程序，同一天只提醒一次 |
| 积分播报 | ✅ 支持 | 结尾附 `getCrmAvailablePoints` 的 CRM 可用积分 |
| 日志 | ✅ 分级 | `════════` 标题 / `── 1/4 2/4 3/4 4/4 ──` 分段 / 每个接口打 `✓ method → code=0｜耗时` / `🔔` 推送回显 |

### 安装

1. Loon → 配置 → 插件 → 添加 `https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/mlnb.plugin`
2. 开启 MITM（`hostname` 已给 `webapi.qmai.cn`），两条 Script 都是 `requires-body=true`，别改回 false（要读 body 里的 appid）
3. 打开茉莉奶白小程序进任意页面，收到「CK 已自动获取」即完成；之后每天三个时间点自动签到

### 日志长这样

```
[茉莉奶白] ════════ 茉莉奶白 签到 v1.0.0 ════════
[茉莉奶白] ▶ 触发：定时任务（CRON）｜2026-12-25 08:25:01
[茉莉奶白] ── 1/4 检查登录态 ──
[茉莉奶白]   ✓ 已读取本地 token（长度 64，抓取于 12-24 21:03）
[茉莉奶白]   账号：138****1111
[茉莉奶白] ── 2/4 刷新活动配置 ──
[茉莉奶白]   ✓ POST /account-center/design/config-profile → code=0｜221ms
[茉莉奶白]   活动 ID：1256313914410254999（页面配置）
[茉莉奶白] ── 3/4 查询与签到 ──
[茉莉奶白]   ✓ POST /cmk-center/sign/userSignStatistics → code=0｜180ms
[茉莉奶白]   签到状态：今日未签到（累计 3 天）
[茉莉奶白]   ✓ POST /cmk-center/sign/takePartInSign → code=0｜190ms
[茉莉奶白]   ✓ 签到请求成功
[茉莉奶白] ── 4/4 奖励核对与推送 ──
[茉莉奶白]   ✓ POST /cmk-center/sign/userReward → code=0｜120ms
[茉莉奶白]   ✓ GET /cmk-center/common/getCrmAvailablePoints?appid=… → code=0｜90ms
[茉莉奶白] 🔔 「签到成功 · 累计 4 天」：账号：138****1111 / 签到结果：签到成功 / 本次获得：奶茶券 / 天数奖励：已领 1/3 档 / 下一档奖励：7天档 5元券（还差 3 天） / 当前积分 128.5 · CK 状态正常
[茉莉奶白] ════════ 完成｜总耗时 1.2s ════════
```

### 持久化键

| 键 | 内容 |
|---|---|
| `mlnb_loon_state_v1` | `{token, storeId, activityId, mobile, capturedAt, lastCaptureNotifyAt, lastAuthNotifyDate}`；与 QX 版 `mlnb_qx_state_v1` 隔离 |

### 排障要点

- **日志「本地没有 token」**：还没抓到过登录态，打开小程序进任意页面一次。
- **日志「CK 仍失效（今日已提醒）」**：今天已经提醒过，明天首次运行会再提醒；重新进小程序即可恢复。
- **活动 ID 显示「默认值」**：页面配置里没挖到 `checkin` 链接，脚本会用内置默认 ID，通常不影响签到。
- **`state=12904`**：表示当前没有可参与的签到活动（活动未开始或已结束）。

---

## 一点点奶茶签到（`alittle.js` / `alittle.plugin`）

原版是 Quantumult X 脚本（[ZenmoFeiShi/Qx](https://github.com/ZenmoFeiShi/Qx) 的 `alittle_sign.js` v1.0.0），Loon 版把 `script-request-header` 换成 `[Script] http-request`、`[task_local]` 换成 cron，平台 API 换成 Loon 版；接口全是 `GET + MD5 签名`，走 `$httpClient.get`。上游的 `$argument` 开关继续保留，并做成插件参数（同时兼容新式 Object `${参数}` 与旧式 `argument="a=b&c=d"`）。

| 功能 | 状态 | 说明 |
|---|---|---|
| 自动抓 CK | ✅ 支持 | 从 `crmapi.alittle-group.cn` 请求的 URL / body 里取 `token`、`openid`、`unionid`，连同 UA/Referer 一起存 |
| CK 自动刷新 | ✅ 支持 | 用 `openid + unionid` 调 `crm.member.wechat.user.login` 换新 token；接口报 `10004 无效的token` 时自动刷新重试一次 |
| 每日签到 | ✅ 支持 | 查 `crm.activity.sign.in.config` → 判断今日 `is_sgin` → `crm.activity.sign.in.sign`，按返回 `type` 区分「普通签到 / 连签3天 / 连签7天 / 连签10天券 / 整月满签」 |
| 连签奖励核对 | ✅ 支持 | 签到前后比对 `task.sign_3/7/10/month`，告诉你是「随签到新发放」还是「已达成 N/4 档」 |
| 自动补签 | ✅ 开关控制 | 只消耗 `week_count` 本周已有的补签次数，逐日 `700ms` 间隔补，补完复签状态；**不会下单、不消耗积分兑换任何东西** |
| 资料 100 积分 | ✅ 开关控制 | 未完善时按参数里的昵称/生日提交 `crm.member.perfect`，用积分差值 + `is_bonus` 双条件确认是否真发了 100 分 |
| 订阅 50 积分 | ✅ 支持 | `msg.check50` 判断 `is_sign=2` 时领 `msg.get50`，已领过只播报 |
| 分享积分 | ✅ 开关 + 周上限 | `share.integral` 循环（每次间隔 700ms、用积分余额变化确认到账），按周累计封顶 `shareCap`（默认 100），命中「上限/最多/已达」即停并记住本周已满 |
| 日志 | ✅ 分级 | `── 1/5 … 5/5 ──` 五段，每个接口打 `✓ method → errCode=10000｜耗时`，汇总段逐条编号列出结论 |

### 参数（插件界面可改）

| 参数 | 默认 | 说明 |
|---|---|---|
| 自动补签 `autoResign` | 开 | 只用本周赠送的补签次数 |
| 资料100积分 `autoProfile` | 开 | 资料未完善时自动提交 |
| 分享积分 `shareTask` | 开 | 关闭则完全不碰分享接口 |
| 分享周上限 `shareCap` | 100 | 每周分享累加上限 |
| 生日 `birthday` | 2000-01-01 | 资料任务用 |
| 昵称 `nickName` | 空 | 留空用账号已有昵称，都没有就随机 |
| 签到时间 `cronExpr` | `38 8 * * *` | 5 段 cron |
| 启用 `enabled` | 开 | 临时停用 |

### 安装

1. Loon → 配置 → 插件 → 添加 `https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/alittle.plugin`
2. 开启 MITM（`hostname` 已给 `crmapi.alittle-group.cn`），`http-request` 那条 `requires-body=true` 别关
3. 打开「1点点 alittleTea+」小程序进「我的」页，收到「CK 已获取」即完成

> 插件用的是 Loon 新版参数语法（`[Argument]` + `${参数}`），需 **Loon ≥ 3.5.1(983)**；老版本可用 `argument="autoResign=true&shareCap=100"` 旧写法，脚本两种都兼容。

### 日志长这样

```
[一点点奶茶签到] ════════ 一点点奶茶签到 v1.0.0 ════════
[一点点奶茶签到] ▶ 触发：定时任务（CRON）｜2026-12-25 08:38:00
[一点点奶茶签到] ── 1/5 检查登录态 ──
[一点点奶茶签到]   开关：签到=开｜补签=开｜资料=开｜分享=开
[一点点奶茶签到]   ✓ crm.member.wechat.user.login → errCode=10000｜120ms
[一点点奶茶签到]   ✓ token 已用 openid+unionid 刷新（长度 32）
[一点点奶茶签到] ── 2/5 校验会员与签到状态 ──
[一点点奶茶签到]   ✓ crm.member.detail → errCode=10000｜140ms
[一点点奶茶签到]   ✓ 账号校验通过：138****1111｜当前积分 100｜连续 2 天
[一点点奶茶签到] ── 3/5 签到与补签 ──
[一点点奶茶签到]   ✓ crm.activity.sign.in.sign → errCode=10000｜130ms
[一点点奶茶签到] ── 4/5 资料 / 订阅 / 分享任务 ──
[一点点奶茶签到]   ✓ crm.member.perfect → errCode=10000｜110ms
[一点点奶茶签到] ── 5/5 汇总与推送 ──
[一点点奶茶签到]   1：签到：签到成功 +5积分
[一点点奶茶签到]   2：补签：成功补 1 天；本周剩 1 次
[一点点奶茶签到]   3：连签奖励：已达成 0/4 档（当前连签 2 天）
[一点点奶茶签到]   4：资料100积分：已自动完善资料并领取 +100积分
[一点点奶茶签到]   5：订阅保持奖励：50积分已领取
[一点点奶茶签到]   6：分享积分：完成 2 次，+20积分（本周 100 积分上限已达）
[一点点奶茶签到]   7：积分变动：+130（当前积分 230）
[一点点奶茶签到] 🔔 「138****1111」：签到成功 +5积分
[一点点奶茶签到] ════════ 完成｜总耗时 5.5s ════════
```

### 持久化键

| 键 | 内容 |
|---|---|
| `alittle_loon_auth_v1` | `{token, openid, unionid, memberId, mobile, isMember, ua, referer, updatedAt}` |
| `alittle_loon_state_v1` | `{lastCapNotify, shareWeek: {key, earned, capped}, lastRun, lastLines}`，分享积分按周（ISO 周号）累计 |

### 排障要点

- **日志「本地没有 token / openid / unionid」**：没抓到过登录态，打开小程序进「我的」页一次。
- **「登录态校验失败」**：token 与 openid/unionid 不匹配或都过期，重新进小程序抓一次。
- **「非正式会员」**：账号还没入会，先在小程序完成入会再加入签到。
- **签到显示「失败（无效的token）」**：脚本已自动刷新重试一次，仍失败就是刷新票过期，重新进小程序。
- **分享积分只涨了一点点**：周上限（默认 100）已到，状态里记了本周已满，下周一自动重置。
- **`console.log` 多参会丢内容**：Loon 只输出第一个参数，自己改脚本时务必单参拼接。

---

## 粉象生活每日任务（`fxs.js` / `fxs.plugin`）

原版是青龙面板用的 Python 脚本（[Doraemon-6/Doraemon-ql](https://github.com/Doraemon-6/Doraemon-ql) 的 `fxs_renwu.py`），Loon 版保留业务主线，去掉青龙专属设施（`--update` 自更新、公告、SQLite 备注同步、终端宽表排版），也去掉了作者内置的「未绑定上级就自动绑定邀请码」逻辑。**注意：粉象的原生/H5 接口都要先拿 `sign`，签名算法不在脚本里，而是由外部签名服务计算**（`fxs_native_sign` / `fxs_h5_sign`），所以本脚本必须能连到一个可用的签名服务，地址与 Key 都是插件参数。

| 功能 | 状态 | 说明 |
|---|---|---|
| 自动抓 CK | ✅ 支持 | 从 `api.fenxianglife.com` 请求头取 `token`、`h5-tk`（内含 `token/uid/did/finger`）、`did`，按 uid 合并多账号 |
| 登录校验 | ✅ 支持 | `GET users/info`，用手机号/昵称打码做账号头；`code 40003`、`20002+访问受限` 判登录失效 |
| 象币签到 | ✅ 支持 | `POST rewardPoints/V2/scoreIndex`，播报 `todaySignScore` |
| 象币任务 | ✅ 支持 | 事件上报类（`notifyGetScoreEvent`）、`taskId=63` 特殊游戏、`type=502` 等待类（按 `taskTime+delayTime` 等，封顶 120 秒） |
| 看视频任务 | ✅ 支持 | `watch_video` 每轮 +20 象币，`taskStatus` 仍为 0 就继续，默认最多 10 轮、每轮间隔 1 秒 |
| 天天乐签到 | ✅ 支持 | `home/data/V2` 里 `signInModule.status==1` 才签，`请勿重复签到` 按已签处理 |
| 奖码任务 | ✅ 支持 | 只做可自动完成的（`receiveType/type` 判定），要手点的 `handleType 1/3/5` 和不自动的 id 1/3 直接跳过 |
| 天天乐领奖 | ✅ 支持 | `periodical/open/result/receiveAll`，失败只记备注不影响整体判定 |
| 开奖播报 | ✅ 支持 | `home/open/window` 重试 3 次（间隔 1 秒），播报中奖金额（象钻/元两种口径） |
| 自动提现 | ✅ 开关，默认关 | 打开后按服务端可提金额真实提交（12 推广佣金 / 5 活动奖励）；默认关闭，避免手机端默默提现 |
| 签名自愈 | ✅ 支持 | 开跑前预热一次，签名失败按 1s/3s/6s 重试 4 次；仍失败就明确提示并结束，不逐个接口撞 |
| 日志 | ✅ 分级 | 账号头 → 象币 → 任务 → 天天乐 → 提现 → 汇总，逐条 `✓ / ! / ✗` |

### 参数（插件界面可改）

| 参数 | 默认 | 说明 |
|---|---|---|
| 账号 `config` | 空 | 留空用本地抓包；格式 `FXS_TOKEN=…&FXS_H5_TOKEN=…&FXS_UID=…&FXS_DID=njia…`，多账号用 `@` 分隔 |
| 签名服务 `signApiBase` | `https://api.tfapi.cn` | 原生/H5 接口都要先拿 sign；可换自建服务 |
| 签名 Key `signApiKey` | 空 | 签名服务要求 Bearer 鉴权时填 |
| 象币任务 `coinTasks` | 开 | 关掉只做签到 |
| 看视频 `watchVideo` / `watchVideoMax` | 开 / 10 | 每轮 +20 象币，上限 1–10 |
| 天天乐奖码 `lotteryTasks` | 开 | 关掉只做天天乐签到与领奖 |
| 自动提现 `withdraw` | **关** | 打开后真实提交提现 |
| 运行时间 `cronExpr` | `5 8 * * *` | 5 段 cron |
| 启用 `enabled` | 开 | 临时停用 |

### 安装

1. Loon → 配置 → 插件 → 添加 `https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/fxs.plugin`
2. 开启 MITM（`hostname` 已给 `api.fenxianglife.com`、`fenxiang-lottery-api.fenxianglife.com`、`m.fenxianglife.com`）
3. 打开「粉象生活」App 进「我的 → 象币中心」或「天天乐」页，收到「CK 已获取」即完成
4. 手动跑一次 cron，确认日志里「签名服务预热」是 `✓`；cron 的 `timeout` 别小于 `300`（等待类任务最多各等 120 秒）

> 用的是 Loon 新版参数语法（`[Argument]` + `${参数}`），需 **Loon ≥ 3.5.1(983)**；旧写法 `argument="coinTasks=true&withdraw=false"` 也兼容。

### 日志长这样

```
[粉象生活] ════════ 粉象生活每日任务 v1.0.0 ════════
[粉象生活] ▶ 触发：定时任务（CRON）｜2026-12-26 08:05:00
[粉象生活]   签名服务：https://api.tfapi.cn（未设 Key）
[粉象生活]   账号来源：本地抓包（1 个）
[粉象生活] ▶ 签名服务预热
[粉象生活]   ✓ 签名服务可用（957ms）
[粉象生活] ── 账号 1：138****8888 ──
[粉象生活]   ✓ 登录态正常
[粉象生活]   象币：1234（今日 +20）
[粉象生活]   待做任务：3 个 / 60 象币
[粉象生活]   天天乐：奖池 1.20 元｜本期 #123｜奖码 2 张 / 上期 1 张
[粉象生活] ── 象币签到与任务 ──
[粉象生活]   ✓ 象币签到：今日 +5 象币
[粉象生活]   ✓ 浏览百万好物：成功 +20 象币
[粉象生活]   ✓ 看视频得象币 第 1 次：+20 象币
[粉象生活]   ✓ 看视频得象币 第 2 次：+20 象币
[粉象生活]   ✓ 看视频得象币 第 3 次：+20 象币
[粉象生活]   ✓ 特殊游戏：成功
[粉象生活] ── 天天乐签到 / 奖码任务 / 领奖 ──
[粉象生活]   ✓ 天天乐签到：成功
[粉象生活]   ✓ 奖码任务「浏览商品」：成功
[粉象生活]   ✓ 天天乐领奖：成功
[粉象生活]   开奖结果：中奖 0.88 元
[粉象生活] ── 提现 ──
[粉象生活]   提现：未开启（要提交提现请在插件参数里打开 withdraw）
[粉象生活] ── 汇总 ──
[粉象生活]   138****8888：成功｜象币 1234（今日 +20）｜奖码 2｜动作 9/9
[粉象生活] 🔔 「每日任务 全部成功」：成功 1｜失败 0
[粉象生活] ════════ 完成｜总耗时 8.2s ════════
```

签名服务不可用时是这样（不会每个接口都去撞，直接说明并结束）：

```
[粉象生活] ▶ 签名服务预热
[粉象生活]   ✗ 签名服务不可用：签名接口返回 HTTP 503（https://api.tfapi.cn/v1/algorithms/fxs_native_sign）
[粉象生活]   → 原生与 H5 接口都必须先拿 sign，签名服务不通就一个任务都跑不了
[粉象生活]   → 处理：把插件参数 signApiBase 改成你自己的签名服务地址（算法名 fxs_native_sign / fxs_h5_sign）
[粉象生活] 🔔 「签名服务不可用」：签名接口返回 HTTP 503
[粉象生活] ════════ 结束｜耗时 10.0s ════════
```

### 持久化键

| 键 | 内容 |
|---|---|
| `fxs_loon_accounts_v1` | 账号数组 `[{token, h5token, uid, did, finger, mobile, nickname, source, capturedAt}]`，抓包按 uid 合并覆盖 |
| `fxs_loon_state_v1` | `{lastCapNotify}`，控制「CK 已获取」通知 60 秒内不重复弹 |

### 排障要点

- **「签名服务不可用：HTTP 503」**：上游 `api.tfapi.cn` 的后端按需缩容，睡下去就连不上（`/health` 也会 503），打一两次即恢复；脚本已做 1s/3s/6s 重试与预热。持续 503 时换 `signApiBase`，或在常开机器上加 `*/5 * * * * curl … /v1/algorithms/fxs_native_sign` 保活。
- **想彻底自持签名**：`sign` 是带密钥算法，无法从返回值反推，只能逆向 App 的签名实现；本脚本只做「把参数发给签名服务换 sign」的客户端部分。
- **「登录校验失败：登录态失效或受限」**：`token`/`h5token` 过期，重新打开 App 抓一次 CK。
- **账号头显示 `(1)` 而不是手机号**：接口没返回 `mobile`/`nickname`，不影响功能；抓到带手机号的响应后会补上。
- **看视频只加了一两次就停**：服务端当日次数已满（`scoreNum<=0`），属正常。
- **提现显示「未开启」**：默认关；插件参数 `withdraw` 打开后才会提交，金额取服务端 `maxWithdrawAmount` 全额。
- **`console.log` 多参会丢内容**：Loon 只输出第一个参数，自己改脚本时务必单参拼接。

---

## 图标订阅（`icons.json`）

一份给本仓库脚本配图标的订阅文件，格式与社区常见的 `xxx.icons.json` 一致（`{name, description, icons:[{name,url}]}`），可在 Loon / Surge / QX 的图标库或「资源图标」处直接引用：

```
https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/icons.json
```

| 图标 | 对应脚本 | 图标 | 对应脚本 |
|---|---|---|---|
| `midea.png` | 美的服务签到 | `pdddk.png` | 拼多多百亿补贴打卡 |
| `t3.png` | T3打车签到 | `shangou.png` | 淘宝闪购 |
| `wetalk.png` | WeTalk 签到 | `tangdaren.png` | 汤小嘟养成记 |
| `oil_price.png` | 今日油价 | `taojinbi.png` | 淘宝淘金币 |
| `teld.png` | 特来电签到 | `cmcc_sign.png` | 中国移动签到 |
| `mlnb.png` | 茉莉奶白签到 | `xxcd.png` | 星星充电 |
| `alittle.png` | 一点点奶茶签到 | `yixingshudao.png` | 易行蜀道 |
| `fxs.png` | 粉象生活每日任务 | `bnmdhg.png` | 巴奴毛肚火锅·自然农场 |
| `kugou.png` | 酷狗概念版 | | |

图标为**原创绘制**（512×512 PNG，统一「主题色渐变 + 白色符号」风格），不含任何官方 Logo，仅作脚本与 App 的示意对应；需要新增脚本时按同样文件名规则（`<脚本名>.png`）加图并在 `icons.json` 补一行即可。

---

## BoxJS 订阅（`lyaxjt0420.boxjs.json`）

一份把仓库 17 个脚本收成一条订阅的 BoxJS 配置文件，格式与社区常见的 `xxx.boxjs.json` 一致（`{id, name, icon, author, repo, apps:[{id, name, desc, icon, repo, script, keys, settings}]}`），App 图标直接引用本仓库 `icons/` 里的图：

```
https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/lyaxjt0420.boxjs.json
```

- 每个脚本一条 app：`id` 为 `lyaxjt0420.<脚本名>`，`script` 指向对应的 `https://…/main/<脚本名>.js`
- 带参数的脚本（`fxs`、`alittle`、`oil_price`）把 `[Argument]` 逐项翻译成 `settings`，包括 `val/type/desc`，省份与日志档位的可选项写进 `desc`
- 纯抓包型脚本（美的、T3、WeTalk 等）只有索引与说明，没有 `settings`

> 需要说明的是：这些脚本的参数**实际生效位置是 Loon 插件的 `[Argument]`**，BoxJS 里这份 `settings` 是参数速查与备份用，改这里不会改写 Loon 插件里的值。想让 BoxJS 真正生效，脚本得改成读 `$.getdata`，那是 QX/Surge 的玩法，Loon 没有这套 API。

---

## 免责声明

本仓库中涉及任何解锁和解密分析的脚本仅用于资源共享和学习研究，不能保证其合法性、准确性、完整性和有效性，请根据情况自行判断。

本仓库内的任何内容禁止在中华人民共和国境内平台公开传播。

请勿将本仓库内的任何内容用于商业或非法目的，否则后果自负。

如果任何单位或个人认为该项目的脚本可能涉嫌侵犯其权利，则应及时通知并提供身份证明、所有权证明，我将在收到认证文件后删除相关脚本。

对任何本仓库中包含的脚本在使用中可能出现的问题概不负责，包括但不限于由任何脚本错误导致的任何损失或损害。

您必须在下载后的 24 小时内从计算机或手机中完全删除以上内容。

以任何方式查看此项目的人或直接或间接使用该项目的任何脚本的使用者都应仔细阅读此声明。保留随时更改或补充此免责声明的权利。一旦使用并复制了任何本仓库相关脚本或其他内容，则视为您已接受此免责声明。

本仓库内的脚本不允许商业用途，可以用于学习和研究，转载请保留原作者署名信息。

---
