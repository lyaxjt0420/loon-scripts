# loon-scripts.
本仓库目前仅用于测试,测试成功后将删除
免责声明

本仓库中涉及任何解锁和解密分析的脚本仅用于资源共享和学习研究，不能保证其合法性，准确性，完整性和有效性，请根据情况自行判断。

本仓库内的任何内容禁止在中华人民共和国境内平台公开传播。

请勿将本仓库内的任何内容用于商业或非法目的，否则后果自负。

如果任何单位或个人认为该项目的脚本可能涉嫌侵犯其权利，则应及时通知并提供身份证明，所有权证明，我将在收到认证文件后删除相关脚本。

对任何本仓库中包含的脚本在使用中可能出现的问题概不负责，包括但不限于由任何脚本错误导致的任何损失或损害.

您必须在下载后的24小时内从计算机或手机中完全删除以上内容。

以任何方式查看此项目的人或直接或间接使用该项目的任何脚本的使用者都应仔细阅读此声明。保留随时更改或补充此免责声明的权利。一旦使用并复制了任何本仓库相关脚本或其他内容，则视为您已接受此免责声明。

补充说明

本仓库内的脚本不允许商业用途，但是可以用于学习和研究，转载请保留原作者署名信息！

## 脚本清单

| 文件 | 用途 | 持久存储 key |
| --- | --- | --- |
| `kugou.js` | 酷狗概念版 签到 + 任务（不含提现） | `kugou_ck` |
| `shangou.js` | 淘宝闪购 免单签到 / 抽免单 / 幸运星 / 任务 | `shangou_ck` |
| `gjjj.js` | 顾家家居 登录 + 签到 + 点赞/收藏/转发任务 + 积分 | `gjjj_ck` |
| `gjjjck` | 抓包取 **顾家家居** openid/unionid（连同手机号） | 写入 `gjjj_ck` |
| `kugouck` | 抓包取 **酷狗** CK | 写入 `kugou_ck` |
| `shangouck` | 抓包取 **淘宝闪购** CK | 写入 `shangou_ck` |

### shangou.js 配置

```
[Script]
淘宝闪购 = type=cron, crontab="20 9 * * *", timeout=300, script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/shangou.js
```

`shangou_ck` 格式：`备注#Cookie#umt#utdid#eleUa`，多账号换行分隔。

### kugouck 配置（抓酷狗 CK）

```
[Script]
酷狗CK = type=http-response, pattern=^https?:\/\/gateway\.kugou\.com\/, requires-body=true, max-size=0, timeout=20, script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/kugouck.js

[MITM]
hostname = %APPEND% gateway.kugou.com
```

### shangouck 配置（抓闪购 CK）

```
[Script]
闪购CK = type=http-response, pattern=^https?:\/\/(waimai-guide\.ele\.me|h5\.ele\.me)\/, requires-body=true, max-size=0, timeout=20, script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/shangouck.js

[MITM]
hostname = %APPEND% waimai-guide.ele.me, h5.ele.me
```

MITM 里没列的域名脚本不会触发。抓到后重复命中不会重复推送通知。

### gjjj.js 配置

```
[Script]
顾家家居 = type=cron, crontab="10 7,17 * * *", timeout=180, script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/gjjj.js
```

`gjjj_ck` 格式：`手机号&openid&unionid`，多账号换行分隔（兼容 `#`）。

### gjjjck 配置（自动抓 openid/unionid）

```
[Script]
顾家CK = type=http-request, pattern=^https?:\/\/mc\.kukahome\.com\/, requires-body=true, max-size=0, timeout=20, script-path=https://raw.githubusercontent.com/lyaxjt0420/loon-scripts/main/gjjjck.js

[MITM]
hostname = %APPEND% mc.kukahome.com
```

打开「顾家家居」小程序进一次「我的」页面，脚本会自动把 `手机号&openid&unionid` 写进 `gjjj_ck`，主脚本直接可跑。
