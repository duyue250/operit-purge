#!/bin/bash
# 手机容器武器库安装脚本（对应电脑端 D:/软件/pentest-toolkit 的等价物）
#
# 用法：在 Operit 的 Linux 终端里执行
#   bash /sdcard/Download/operit-toolkit/install.sh
#
# 设计原则：
#  - 优先 apt 源（Ubuntu 官方，最稳）
#  - Go 工具走 GitHub release（apt 里没有）
#  - 全部装到 /usr/local/bin，与电脑端 PATH 习惯一致
#  - 幂等：重复跑不会出错

set -u

LOG=/sdcard/Download/operit-toolkit/install.log
mkdir -p /sdcard/Download/operit-toolkit
exec > >(tee -a "$LOG") 2>&1

echo "===== 手机武器库安装 $(date) ====="
echo "系统: $(uname -a)"
echo "架构: $(uname -m)"

ARCH=$(uname -m)
case "$ARCH" in
  aarch64|arm64) GOARCH=arm64 ;;
  x86_64|amd64)  GOARCH=amd64 ;;
  *) echo "未知架构 $ARCH，部分工具会跳过"; GOARCH="" ;;
esac
echo "Go 架构: $GOARCH"

# ── 1. apt 基础包
echo
echo "--- [1/4] apt 安装基础工具 ---"
export DEBIAN_FRONTEND=noninteractive

# 换源（提升速度），失败不阻断
if [ -f /etc/apt/sources.list ]; then
  cp /etc/apt/sources.list /etc/apt/sources.list.bak 2>/dev/null || true
  cat > /etc/apt/sources.list <<'EOF'
deb http://mirrors.tuna.tsinghua.edu.cn/ubuntu/ noble main restricted universe multiverse
deb http://mirrors.tuna.tsinghua.edu.cn/ubuntu/ noble-updates main restricted universe multiverse
deb http://mirrors.tuna.tsinghua.edu.cn/ubuntu/ noble-security main restricted universe multiverse
EOF
  echo "已切换到清华源"
fi

apt-get update -qq || echo "apt update 有警告，继续"
apt-get install -y --no-install-recommends \
  nmap \
  curl wget git \
  python3 python3-pip python3-venv \
  jq unzip zip \
  dnsutils netcat-openbsd \
  openssl ca-certificates \
  build-essential \
  || echo "部分 apt 包失败，继续"

echo "--- apt 阶段完成 ---"

# ── 2. Python 工具
echo
echo "--- [2/4] Python 工具 ---"
pip3 install --break-system-packages -q \
  sqlmap \
  requests \
  || echo "pip 部分失败，继续"

# ── 3. Go 工具（GitHub release 直装）
echo
echo "--- [3/4] Go 工具 ---"
if [ -n "$GOARCH" ]; then
  install_go_tool() {
    local name="$1" repo="$2" pattern="$3"
    echo "  -> $name"
    local url
    url=$(curl -sL "https://api.github.com/repos/$repo/releases/latest" \
      | grep -oE '"browser_download_url": *"[^"]*'"$pattern"'[^"]*"' \
      | grep -F "$GOARCH" | head -1 | sed 's/.*"\(http[^"]*\)".*/\1/')
    if [ -z "$url" ]; then
      echo "     未找到 $name 的 $GOARCH 包，跳过"
      return
    fi
    local tmp="/tmp/$name.tgz"
    if curl -sL --retry 3 -o "$tmp" "$url"; then
      tar -xzf "$tmp" -C /tmp 2>/dev/null || true
      # 找到解出来的二进制
      local bin
      bin=$(find /tmp -maxdepth 2 -type f -name "$name" 2>/dev/null | head -1)
      if [ -n "$bin" ]; then
        chmod +x "$bin"
        mv "$bin" /usr/local/bin/
        echo "     已安装: $name"
      else
        echo "     解包后未找到二进制"
      fi
      rm -f "$tmp"
    else
      echo "     下载失败"
    fi
  }

  install_go_tool nuclei    projectdiscovery/nuclei    linux_
  install_go_tool httpx     projectdiscovery/httpx     linux_
  install_go_tool subfinder projectdiscovery/subfinder linux_
  install_go_tool dnsx      projectdiscovery/dnsx      linux_
  install_go_tool naabu     projectdiscovery/naabu     linux_
  install_go_tool ffuf      ffuf/ffuf                  linux_
  install_go_tool chisel    jpillora/chisel            linux_
else
  echo "架构不支持 Go 工具，跳过"
fi

# ── 4. 验证
echo
echo "--- [4/4] 安装结果 ---"
for t in nmap sqlmap python3 curl git jq nuclei httpx subfinder dnsx naabu ffuf chisel; do
  p=$(command -v "$t" 2>/dev/null)
  if [ -n "$p" ]; then
    printf "  OK    %-12s %s\n" "$t" "$p"
  else
    printf "  MISS  %-12s\n" "$t"
  fi
done

echo
echo "===== 完成。日志: $LOG ====="
