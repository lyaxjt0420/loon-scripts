# loon-scripts

Loon用的脚本合集：签到刷量 + 抓 Cookie。仓库扁平结构，一个 `.js` 一个功能，全部可以直接用 raw 链接引入。

> 仅用于学习研究，禁止商用与传播，详见文末[免责声明](#免责声明)。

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



## 淘宝淘金币（`taojinbi.js` / `taojinbi.plugin`）

淘金币每天签到 + 做任务 + 自动领奖，一份脚本两用：请求类型抓 cookie，定时类型跑任务。

| 功能 | 状态 | 说明 |
|---|---|---|
| 每日签到 + 领取签到奖励 | ✅ 支持 | `mtop.coingame.sign.calendar.pure.pc` / `mtop.coingame.collect.reward.pc` |
| 任务面板 / 做任务 / 领奖 | ✅ 支持 | `scene.query` → `scene.trigger` → `scene.award`，sceneId `8676` |
| 逛商品类任务（需点 3 次那种） | ✅ 支持 | `mtop.taobao.pc.growth.clickGoodsAd`，按 `needTimes` 补足次数 |
| 金币余额 | ✅ 支持 | `mtop.taobao.pc.growth.taousertaocoin` |
| 邀请好友 / 需真实下单的任务 | ❌ 不支持 | 服务端会回 SUCCESS 但状态不变，脚本会把它们列进「未完成」 |

### 逆向要点

1. **接口全在 mtop H5**：`https://h5api.m.taobao.com/h5/`，`appKey=12574478`，返回 JSONP（`mtopjsonp1({...})`），脚本按回调名剥壳。
2. **签名不含密钥**：`sign = md5(_m_h5_tk 的 "_" 前段 & t & appKey & data)`，纯前端算法，不需要令牌密钥。
3. **`_m_h5_tk` 是域专属 cookie**：只有 `h5api.m.taobao.com` 的请求才带。所以抓取脚本只匹配这个域；万一抓到的是别的域（比如 `acs.m.taobao.com`），脚本会用一个空 token 的探针请求换新 token（服务端回 `FAIL_SYS_TOKEN_EMPTY` 并下发 `set-cookie`），不会因此判成"无 cookie"直接退出。
4. **每轮响应都可能刷新 token**：`tbAdoptSetCookie()` 在每次响应里发现新的 `_m_h5_tk` 就立即更新内存+持久化，避免中途失效。

### 安装

1. Loon → 配置 → 插件 → 添加 `https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/taojinbi.plugin`
2. 打开淘宝 → 进「淘金币」页面刷两下，脚本自动抓 cookie 存到本地 `tb_taojinbi_cookie_v1`（日志会写 `收到新 _m_h5_tk(...)`）
3. 之后每天 9:15 自动跑签到+任务+领奖；通知标题一行给结论（签到 / 任务进度 / 领奖金额 / 余额），正文只列未完成项

> 手动验证：脚本列表里找到「淘金币签到任务」直接运行，不用等定时。
> 多账号：目前一份存储只保存一份 cookie，切换账号需要重新抓取覆盖。

### 排错

| 现象 | 原因 | 处理 |
|---|---|---|
| 抓取日志「cookie 已保存,长度 xxxx」，定时却「未找到可用 cookie」 | 命中的不是 h5api 域的请求，cookie 里没有 `_m_h5_tk` | 抓取正则改成 `^https:\/\/h5api\.m\.taobao\.com\/`；v3 已有探针兜底，一般不会再出现 |
| 领奖显示「已领取(接口未回金额)」 | 该账号服务端只回 `ret`，不回金额字段 | 正常现象，金额看余额变化即可 |
| 任务列表少几项 | 活动下线，`queryScene` 返回空数组 | 正常，脚本自动跳过 |
| 报 `FAIL_SYS_TOKEN_EXOIRED` / `TOKEN_EMPTY` | `_m_h5_tk` 过期 | 重新打开淘金币页抓一次，或等脚本探针自愈 |
| 「长时间未响应」 | Loon 单脚本超时 | 定时脚本超时设 300，脚本内部预算 150 秒会自动收尾 |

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
