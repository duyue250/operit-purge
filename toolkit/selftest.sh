#!/bin/bash
# 手机渗透能力实测
# 用法：bash /sdcard/Download/operit-toolkit/selftest.sh

OUT=/sdcard/Download/operit-toolkit/selftest.log
exec > >(tee "$OUT") 2>&1

echo "=============================================="
echo " 手机渗透能力实测  $(date)"
echo "=============================================="
echo

# ── 1. 环境
echo "--- [1] 环境 ---"
echo "内核: $(uname -a)"
echo "发行版: $(grep PRETTY_NAME /etc/os-release 2>/dev/null | cut -d= -f2)"
echo "架构: $(uname -m)"
echo "CPU: $(nproc) 核"
echo "内存: $(free -m 2>/dev/null | awk '/Mem:/{print $2" MB 总 / "$7" MB 可用"}')"
echo "磁盘: $(df -h /root 2>/dev/null | awk 'NR==2{print $4" 可用"}')"
echo

# ── 2. 工具清单
echo "--- [2] 工具清单 ---"
TOOLS="nmap sqlmap ffuf nuclei httpx subfinder dnsx naabu chisel python3 git jq curl nc dig awk sed"
for t in $TOOLS; do
  p=$(command -v "$t" 2>/dev/null)
  if [ -n "$p" ]; then
    printf "  OK    %-12s %s\n" "$t" "$p"
  else
    printf "  MISS  %-12s\n" "$t"
  fi
done
echo

# ── 3. 工具版本（验证真能跑，不是空壳）
echo "--- [3] 版本探测（验证可执行）---"
for t in nmap sqlmap ffuf nuclei httpx subfinder dnsx naabu chisel; do
  v=$(command -v "$t" 2>/dev/null) || continue
  out=$("$t" --version 2>&1 | head -1)
  printf "  %-12s %s\n" "$t" "$out"
done
echo

# ── 4. 网络连通性
echo "--- [4] 网络连通性 ---"
if command -v curl >/dev/null; then
  code=$(curl -s -o /dev/null -m 10 -w '%{http_code}' https://www.baidu.com 2>/dev/null)
  echo "  百度: HTTP $code"
  code2=$(curl -s -o /dev/null -m 10 -w '%{http_code}' https://github.com 2>/dev/null)
  echo "  GitHub: HTTP $code2"
fi
echo "  DNS 解析: $(getent hosts www.baidu.com 2>/dev/null | head -1 || echo '失败')"
echo

# ── 5. 真实扫描测试（对本地回环，安全）
echo "--- [5] nmap 实测（扫本地回环）---"
nmap -p 22,80,443,8080 127.0.0.1 2>&1 | tail -12
echo

# ── 6. nuclei 实测（模板加载）
echo "--- [6] nuclei 模板检查 ---"
if command -v nuclei >/dev/null; then
  nuclei -version 2>&1 | head -3
  echo "  模板目录: $(ls -d ~/nuclei-templates 2>/dev/null || echo '未下载（首次运行会自动拉）')"
else
  echo "  nuclei 缺失"
fi
echo

# ── 7. sqlmap 实测
echo "--- [7] sqlmap 实测 ---"
if command -v sqlmap >/dev/null; then
  sqlmap --version 2>&1 | head -2
else
  echo "  sqlmap 缺失"
fi
echo

# ── 8. 写权限（渗透结果落盘位置）
echo "--- [8] 落盘测试 ---"
TEST=/sdcard/Download/operit-toolkit/write-test.txt
if echo "测试" > "$TEST" 2>/dev/null; then
  echo "  /sdcard 可写: OK"
  rm -f "$TEST"
else
  echo "  /sdcard 可写: 失败"
fi
echo "  /root 可写: $(touch /root/.wtest 2>/dev/null && echo OK && rm -f /root/.wtest || echo 失败)"
echo

echo "=============================================="
echo " 实测完成。日志: $OUT"
echo "=============================================="
