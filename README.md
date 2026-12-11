# loon-scripts

给 **Loon** 用的脚本合集：签到刷量 + 抓 Cookie。仓库扁平结构，一个 `.js` 一个功能，全部可以直接用 raw 链接引入。

> 仅用于学习研究，禁止商用与传播，详见文末[免责声明](#免责声明)。

---

## 快速开始（三步）

1. **装证书**：Loon → 设置 → MitM → 生成并安装证书，打开 MitM 开关
2. **加配置**：复制下面「一键配置」整段，粘到 Loon → 配置 → 编辑 的 `[Script]` 和 `[MITM]` 段，保存
3. **先抓 CK，再跑任务**：先按各脚本说明触发一次抓 CK，确认持久存储里出现 `xxx_ck`，再执行定时任务

> 第 3 步的顺序不能反。主脚本读不到 CK 会直接退出，看起来像"没反应"。

---

## 插件安装（推荐）

一条链接同时带上「脚本 + 抓 CK 规则 + MITM 域名」，不用手抄配置：

| 插件 | 地址 |
| --- | --- |
| 南方航空 | `https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/csair.plugin` |
| 淘宝闪购 | `https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/shangou.plugin` |
| 酷狗概念版 | `https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/kugou.plugin` |
| 顾家家居 | `https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/gjjj.plugin` |

Loon → 配置 → 插件 → 添加 → 粘贴链接 → 保存。

插件里已经写好了 MITM 域名与抓 CK 规则，装完打开对应 App 滑一下就能拿到凭证。**证书要装并且要在「证书信任设置」里打开开关，否则抓不到任何东西。**

装完插件**仍然要触发一次抓 CK**：开着插件去 App 里滑一下对应页面，持久存储里出现 `xxx_ck` 之后，定时任务才有凭证可用。

> 国内访问慢就把 `raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/` 换成 `cdn.jsdelivr.net/gh/lyaxjt0420/loon-scripts@main/`。

---

## 脚本清单

| 脚本 | 用途 | 类型 | 默认时间 | 存储 key |
| --- | --- | --- | --- | --- |
| `shangou.js` | 淘宝闪购：免单签到 + 抽免单 + 幸运星 + 任务领奖 | cron | `20 9 * * *` | `shangou_ck` |
| `kugou.js` | 酷狗概念版：签到 + 任务 + 免费领/补领/抽奖 | cron | `2 8,12,20 * * *` | `kugou_ck` |
| `gjjj.js` | 顾家家居：登录 + 签到 + 点赞/收藏/转发 + 积分 | cron | `10 7,17 * * *` | `gjjj_ck` |
| `shangouck.js` | 抓闪购 CK（Cookie + umt/utdid/eleUa） | http-response | 手动触发 | 写入 `shangou_ck` |
| `kugouck.js` | 抓酷狗 CK（userid/token/mid/dfid） | http-response | 手动触发 | 写入 `kugou_ck` |
| `gjjjck.js` | 抓顾家 openid/unionid + 手机号 | http-request | 手动触发 | 写入 `gjjj_ck` |
| `csair_signin_loon.js` | 南方航空：天天签到 + 里程奖励（Loon 专用版） | cron | `22 8 * * *` | `csair_ck` / `csair_account` |
| `csairck.js` | 抓南航 CK（`cs1246643sso`，顺带记 openId/unionId） | http-request | 自动触发 | 写入 `csair_ck` |

---

## 一键配置

适用于 **Loon 3.5.1 build 983 及以上**（新语法 `then script(...) with ...`）。
旧版 Loon 请看 [旧版语法兼容写法](#旧版语法兼容写法)。

```ini
[Script]
cron "20 9 * * *" then script("https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/shangou.js") with tag="淘宝闪购", timeout=300
cron "2 8,12,20 * * *" then script("https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/kugou.js") with tag="酷狗签到", timeout=300
cron "10 7,17 * * *" then script("https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/gjjj.js") with tag="顾家家居", timeout=180
cron "22 8 * * *" then script("https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/csair_signin_loon.js") with tag="南方航空签到", timeout=300
response if ${url} ~= /^https?:\/\/(waimai-guide\.ele\.me|h5\.ele\.me)\//i then script("https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/shangouck.js") with tag="闪购CK", requires_body=true, timeout=20
response if ${url} ~= /^https?:\/\/gateway\.kugou\.com\//i then script("https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/kugouck.js") with tag="酷狗CK", requires_body=true, timeout=20
request if ${url} ~= /^https?:\/\/mc\.kukahome\.com\//i then script("https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/gjjjck.js") with tag="顾家CK", requires_body=true, timeout=20

[MITM]
hostname = %APPEND% waimai-guide.ele.me, h5.ele.me, gateway.kugou.com, mc.kukahome.com
```

**MITM 里没列的域名，抓 CK 脚本不会触发。** 添加 `[MITM]` 后要回设置里重新生成一次证书。

---

## 一、淘宝闪购 `shangou.js`

免单签到 + 抽免单 + 幸运星签到 + 任务打点领奖（不含 P2P 互助）。

### 1. 先抓 CK（`shangouck.js`）

打开闪购 App → 进入「免单中心」或「幸运星」页面滑两下，命中 `waimai-guide.ele.me` 的 mtop 请求后自动写入。

```ini
[Script]
response if ${url} ~= /^https?:\/\/(waimai-guide\.ele\.me|h5\.ele\.me)\//i then script("https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/shangouck.js") with tag="闪购CK", requires_body=true, timeout=20

[MITM]
hostname = %APPEND% waimai-guide.ele.me, h5.ele.me
```

### 2. 再开定时任务

```ini
[Script]
cron "20 9 * * *" then script("https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/shangou.js") with tag="淘宝闪购", timeout=300
```

### 3. 数据格式

```
备注#Cookie#umt#utdid#eleUa
```

- 多账号**换行**分隔
- `umt` / `utdid` / `eleUa` 取自抓包请求头：`x-umt` / `x-utdid` / `x-ele-ua`
- **缺 `umt` 时领奖容易被判 `RISK_USER`**，建议补齐
- 备注名可自行改成好认的，如 `大号#Cookie#...`

---

## 二、酷狗概念版 `kugou.js`

签到 + 任务 + 免费领/补领/抽奖/好礼巡检（不含提现）。脚本内置纯 JS 实现的 MD5，不依赖 Loon 的 crypto。

### 1. 先抓 CK（`kugouck.js`）

打开酷狗概念版 App，命中 `gateway.kugou.com` 任意带登录态的请求即自动写入。

```ini
[Script]
response if ${url} ~= /^https?:\/\/gateway\.kugou\.com\//i then script("https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/kugouck.js") with tag="酷狗CK", requires_body=true, timeout=20

[MITM]
hostname = %APPEND% gateway.kugou.com
```

### 2. 再开定时任务

```ini
[Script]
cron "2 8,12,20 * * *" then script("https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/kugou.js") with tag="酷狗签到", timeout=300
```

### 3. 数据格式

```
备注#userid#token#mid#dfid
```

- 多账号用 `&` 或**换行**分隔
- 字段取自 `gateway.kugou.com/yutc/youth/*` 请求的 query
- 多账号按 `userid` 去重覆盖

---

## 三、顾家家居 `gjjj.js`

登录 + 每日签到 + 点赞/收藏/转发任务 + 积分查询。

### 1. 先抓 CK（`gjjjck.js`）

打开「顾家家居」小程序，进一次「我的」页面，脚本自动把 `手机号&openid&unionid` 写进 `gjjj_ck`。

```ini
[Script]
request if ${url} ~= /^https?:\/\/mc\.kukahome\.com\//i then script("https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/gjjjck.js") with tag="顾家CK", requires_body=true, timeout=20

[MITM]
hostname = %APPEND% mc.kukahome.com
```

### 2. 再开定时任务

```ini
[Script]
cron "10 7,17 * * *" then script("https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/gjjj.js") with tag="顾家家居", timeout=180
```

### 3. 数据格式

```
手机号&openid&unionid
```

- 多账号**换行**分隔（也兼容 `#`）
- 兼容旧 key `gjjj`，老数据不用迁移

---

## 四、南方航空 `csair_signin_loon.js`

天天签到 + 里程奖励。**纯 HTTP，不需要 MITM，也不用装证书。**
由青龙版 `csair_signin.js` 移植，已按 Loon 3.5.x 重写网络层与存储层，实测版本 3.5.3 (1014)。

### 方式一：插件安装（推荐）

Loon → 配置 → 插件 → 添加，粘贴：

```
https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/csair.plugin
```

插件自带参数表单，填完即可，不用碰持久存储：

| 参数 | 说明 |
|---|---|
| 登录凭证 | `cs1246643sso` 的值，多账号用 `\|` 分隔 |
| 运行模式 | `all` 正常 / `sign` 只签到 / `probe` 只体检不写数据 |
| 忽略签到时间窗 | 活动 08:00 才开门，一般不用开 |
| 推送通知 | 关闭后只写日志 |
| 执行时间 | cron 表达式，默认 `22 8 * * *` |

### 方式二：直接加脚本

```ini
[Script]
cron "22 8 * * *" then script("https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/csair_signin_loon.js") with tag="南方航空签到", timeout=300
```

### 凭证怎么来

**插件装好后全程不用手抄。** 装 `csair.plugin` → 打开微信南航小程序，进「我的」或「签到」点一下 → `csairck.js` 自动把 `cs1246643sso` 写进 `csair_ck` 并推一条通知。

抓取规则（不走插件时自己加）：

```ini
[Script]
request if ${url} ~= /^https?:\/\/wxapi\.csair\.com\//i then script("https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/csairck.js") with tag="南航CK抓取", requires_body=true

[Mitm]
hostname = %APPEND% wxapi.csair.com
```

注意 **签到本身不需要 MITM，只有抓凭证才需要**——不想要证书可以把这条规则关掉，手填凭证一样能跑。

不想用自动抓的话：

**通道 A（手动）**：抓包里取 `cs1246643sso` 的值，填进 `csair_ck` 或插件「登录凭证」。整段 `cs1246643sso=xxx; TOKEN=yyy` 粘进去也行，脚本会自己提取。
**通道 B**：`手机号#密码#openId#unionId[#sessionid]` 填 `csair_account`，需要 sessionid 才能登录。`csairck.js` 会在抓到 `memberLogin` 请求时顺手记下 `openId` / `unionId`，存在 `csair_openid` / `csair_unionid`，填通道 B 时直接抄。

两者都配时 **CK 优先**；CK 失效且账号资料齐全，会自动重新登录兜底。登录成功会把 token 存进 `csair_token_cache`，之后优先用缓存。

### 相对青龙版的改动

| 原实现 | Loon 版 |
|---|---|
| Node `https` + zlib 手动解压 | `$httpClient`，原生 `timeout`（毫秒） |
| 本地 `.csair_token.json` | 持久存储 `csair_token_cache`（20 天过期） |
| `require('./sendNotify.js')` | `$notification.post` |
| `process.env` | 持久存储 + 插件 `$argument` |
| 自建定时器兜底 | 去掉，改用原生 timeout（Loon 的 `clearTimeout` 不可靠） |

另外强制 `auto-cookie: false`——Loon 默认会在同一次执行里复用 Cookie，多账号会把 A 号凭证串到 B 号。

### 注意

- **活动 08:00 才开放**，cron 请排在 08:00 之后
- 活动要求**实名**，未实名的账号会明确报错
- 多账号默认间隔 6–15 秒，三个账号约 30 秒，`timeout=300` 够用
- 活动 ID 从接口动态读取，换期不用改代码

---

## 旧版语法兼容写法

适用于 **Loon 3.5.1 build 982 及更早**。新旧不要混用，同一个脚本只保留一条。

```ini
[Script]
cron "20 9 * * *" script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/shangou.js, tag=淘宝闪购, timeout=300, enable=true
cron "2 8,12,20 * * *" script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/kugou.js, tag=酷狗签到, timeout=300, enable=true
cron "10 7,17 * * *" script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/gjjj.js, tag=顾家家居, timeout=180, enable=true
http-response ^https?:\/\/(waimai-guide\.ele\.me|h5\.ele\.me)\/ script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/shangouck.js, requires-body=true, timeout=20, tag=闪购CK
http-response ^https?:\/\/gateway\.kugou\.com\/ script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/kugouck.js, requires-body=true, timeout=20, tag=酷狗CK
http-request ^https?:\/\/mc\.kukahome\.com\/ script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/gjjjck.js, requires-body=true, timeout=20, tag=顾家CK

[MITM]
hostname = %APPEND% waimai-guide.ele.me, h5.ele.me, gateway.kugou.com, mc.kukahome.com
```

### 两种语法对照

| 场景 | 新版（build 983+） | 旧版（≤ build 982） |
| --- | --- | --- |
| 定时任务 | `cron "20 9 * * *" then script("url") with tag="名", timeout=300` | `cron "20 9 * * *" script-path=url, tag=名, timeout=300` |
| 请求脚本 | `request if ${url} ~= /正则/i then script("url") with tag="名", requires_body=true` | `http-request 正则 script-path=url, requires-body=true, tag=名` |
| 响应脚本 | `response if ${url} ~= /正则/i then script("url") with tag="名", requires_body=true` | `http-response 正则 script-path=url, requires-body=true, tag=名` |
| 开关 | `with enable=false` | `, enable=false` |
| 图标 | `with img_url="图标URL"` | `, img-url=图标URL` |

> 注意区分：Surge 的 `名称 = type=cron, crontab=..., script-path=...` 写法**在 Loon 里不生效**，不要直接抄。

---

## 常见问题

**Q：加了配置但脚本完全不跑**
检查三件事：MitM 开关是否打开、证书是否安装并信任、`[MITM]` 的 hostname 是否包含目标域名。抓 CK 类脚本还有一个前提——必须真的产生一次匹配请求，光放着等不会触发。

**Q：定时任务在 Loon 里找不到**
只有 `cron` 类型的脚本会出现在「脚本任务」列表里。`request` / `response` 类型的只会在命中请求时运行，不会显示成任务。

**Q：CK 抓到了，跑任务还是失败**
- 闪购：大概率缺 `umt`，补上 `x-umt` 再试
- 酷狗：`token` 过期，重新抓一次
- 顾家：`openid` 与当前微信不是同一个，重新进一次小程序触发

**Q：多账号怎么配**
同一行内不要换行，账号之间换行分隔（酷狗也支持 `&`）。注意 Loon 的多行值在输入框里要用回车真正换行。

**Q：为什么重复触发不重复通知**
抓 CK 脚本内置了 1 小时的提醒间隔（`WARN_GAP`），避免刷屏。

**Q：raw 链接在国内打不开**
把 `raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/` 换成 `cdn.jsdelivr.net/gh/lyaxjt0420/loon-scripts@main/`。

---

## 目录结构

```
loon-scripts/
├── shangou.js            # 淘宝闪购 主脚本
├── shangouck.js          # 淘宝闪购 抓 CK
├── kugou.js              # 酷狗概念版 主脚本
├── kugouck.js            # 酷狗 抓 CK
├── gjjj.js               # 顾家家居 主脚本
├── gjjjck.js             # 顾家 抓 CK
├── csair_signin_loon.js  # 南方航空 主脚本（Loon 专用）
├── csairck.js            # 南方航空 抓 CK
├── csair.plugin          # 插件：南航
├── shangou.plugin        # 插件：淘宝闪购
├── kugou.plugin          # 插件：酷狗概念版
├── gjjj.plugin           # 插件：顾家家居
└── README.md
```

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

## 更新记录

- **2026-12-11**　新增 `csairck.js`（南航自动抓 CK），`csair.plugin` 补上 MITM 与抓取规则，四个脚本的凭证获取方式统一
- **2026-12-11**　新增 `csair_signin_loon.js`（南航签到）与 `csair.plugin`；全部脚本改用 Loon 原生语法
- **2026-12-11**　README 全面重写：补一键配置、插件安装、语法对照、常见问题