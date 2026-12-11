# loon-scripts


> 仅用于学习研究，禁止商用与传播，详见文末[免责声明](#免责声明)。

---

## 快速开始（三步）

1. **装证书**：Loon → 设置 → MitM → 生成并安装证书，打开 MitM 开关
2. **先抓 CK，再跑任务**：先按各脚本说明触发一次抓 CK，确认持久存储里出现 `xxx_ck`，再执行定时任务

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


---


适用于 **Loon 3.5.1 build 982 及更早**。同一个脚本只保留一条。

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


---

---

## 目录结构

```
loon-scripts/
├── shangou.js       # 淘宝闪购 主脚本
├── shangouck.js     # 淘宝闪购 抓 CK
├── kugou.js         # 酷狗概念版 主脚本
├── kugouck.js       # 酷狗 抓 CK
├── gjjj.js          # 顾家家居 主脚本
├── gjjjck.js        # 顾家 抓 CK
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
