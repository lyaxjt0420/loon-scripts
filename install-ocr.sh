#!/usr/bin/env bash
# 滑块 OCR 接口 —— 合规版一键安装（阿里云 Ubuntu 22.04 / 24.04）
#
# 设计约束（针对云助手 RunCommand 拦截项）：
#   1. 不修改 /etc/ssh/sshd_config，不开启 root 密码登录 —— 全程通过阿里云「会话管理」免密登录执行
#   2. 安装包来自你自己的 GitHub 仓库（可信源），并且用 sha256 校验后才使用
#   3. 服务以专用低权限用户 slideocr 运行，不跑 root
#
# 用法：把本文件与你自己的 youzan-ocr-api.zip 一起上传到自己的仓库后，
#       在会话管理终端里执行：
#         curl -fsSL -o /tmp/install.sh <你的 raw 地址>/install.sh
#         less /tmp/install.sh        # 先看一遍再跑，别盲目 curl | bash
#         bash /tmp/install.sh
set -euo pipefail

# ---------- 你自己要改的两行 ----------
PKG_URL="${PKG_URL:-https://raw.githubusercontent.com/<你的GitHub用户名>/<仓库>/main/youzan-ocr-api.zip}"
PKG_SHA="${PKG_SHA:-ce62d74dfa59338a6e83903a334a292b66bab1883a5d1ff342d5fbd375697c39}"
# --------------------------------------

APP_DIR=/opt/slide-ocr/youzan-ocr-api
RUN_USER=slideocr
DUMP_DIR=/var/lib/slide-ocr/dump
ZIP=/tmp/youzan-ocr-api.zip

echo "==> 1/6 拉取安装包并校验 sha256"
curl -fsSL --retry 3 -o "$ZIP" "$PKG_URL"
if ! echo "$PKG_SHA  $ZIP" | sha256sum -c -; then
  echo "!! 哈希不匹配，安装包可能被改动，已终止" >&2
  exit 1
fi
echo "    校验通过"

echo "==> 2/6 安装系统依赖（阿里云内网源）"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y --no-install-recommends \
  python3-venv python3-pip unzip libgl1 libglib2.0-0 libgomp1

echo "==> 3/6 解包到 $APP_DIR"
mkdir -p /opt/slide-ocr
unzip -o "$ZIP" -d /opt/slide-ocr >/dev/null
[ -f "$APP_DIR/app.py" ] || { echo "!! 包结构不对，找不到 app.py" >&2; exit 1; }

echo "==> 4/6 创建独立运行用户 $RUN_USER 并装 Python 依赖"
id -u "$RUN_USER" >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin "$RUN_USER"
python3 -m venv "$APP_DIR/.venv"
"$APP_DIR/.venv/bin/pip" install -q --upgrade pip -i https://mirrors.cloud.aliyuncs.com/pypi/simple/
"$APP_DIR/.venv/bin/pip" install -i https://mirrors.cloud.aliyuncs.com/pypi/simple/ -r "$APP_DIR/requirements.txt"

echo "==> 5/6 写 systemd 单元（低权限 + 沙箱加固）"
mkdir -p "$DUMP_DIR"
chown -R "$RUN_USER:$RUN_USER" "$APP_DIR" "$DUMP_DIR"

cat > /etc/systemd/system/slide-ocr.service <<EOF
[Unit]
Description=Slide OCR API (9898 old / 8000 new)
After=network.target

[Service]
Type=simple
User=$RUN_USER
Group=$RUN_USER
WorkingDirectory=$APP_DIR
Environment=PORT_OLD=9898
Environment=PORT_NEW=8000
Environment=STRATEGY=simple
Environment=DUMP_DIR=$DUMP_DIR
ExecStart=$APP_DIR/.venv/bin/python $APP_DIR/app.py
Restart=always
RestartSec=3

# 进程加固：不给提权、只读系统盘、隔离 /tmp 与家目录
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true
ProtectKernelTunables=true
RestrictSUIDSGID=true

[Install]
WantedBy=multi-user.target
EOF

echo "==> 6/6 启动并自检"
systemctl daemon-reload
systemctl enable --now slide-ocr
for i in $(seq 1 20); do
  sleep 2
  if curl -fsS http://127.0.0.1:8000/health >/tmp/health.json 2>/dev/null; then
    echo
    echo "==> 成功：$(cat /tmp/health.json)"
    echo "    公网自测： http://<你的公网IP>:8000/health"
    echo "    BoxJS 填： http://<你的公网IP>:8000/slide_match"
    exit 0
  fi
done

echo "!! 服务未在 40 秒内就绪，查看日志：" >&2
journalctl -u slide-ocr -n 50 --no-pager >&2
exit 1
#（注：内容由AI生成）
