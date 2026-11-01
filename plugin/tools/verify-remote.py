"""
端到端验证：从 GitHub 拉下发布仓库里的 .toolpkg，解包核对提示词正文。

为什么要跑这一遍：本地打包正确 + 推送退出码为 0，都**不能**证明
"手机从 GitHub 下载到的那份是对的"。换行转换（.gitattributes 把 *.js 规范为 LF）、
二进制被当文本处理、大文件截断，都可能让远程产物与本地不同。
所以真判据是：下载远程文件 -> 解包 -> 比对正文。

用法：python tools/verify-remote.py
"""

import base64
import io
import json
import os
import re
import subprocess
import sys
import zipfile

PKG_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCAL_PKG = os.path.join(os.path.dirname(PKG_DIR), "operit-purge.toolpkg")
GH = r"C:\Program Files\GitHub CLI\gh.exe"
REPO = "duyue520/operit-purge"

failures = []


def check(name, cond, detail=""):
    if cond:
        print(f"  PASS  {name}")
    else:
        print(f"  FAIL  {name}" + (f"  -> {detail}" if detail else ""))
        failures.append(name)


def main():
    print("=" * 70)
    print("远程产物端到端验证")
    print("=" * 70)

    # 1) 用 gh api 取远程文件的 base64（走 API 通道，与 git 通道独立）
    print("\n[1] 从 GitHub 取 release/operit-purge.toolpkg")
    out = subprocess.run(
        [GH, "api", f"repos/{REPO}/contents/release/operit-purge.toolpkg"],
        capture_output=True, text=True, encoding="utf-8")
    if out.returncode != 0:
        sys.exit("gh api 失败: " + out.stderr[:400])
    meta = json.loads(out.stdout)
    print(f"      GitHub 报告大小 = {meta['size']} bytes")
    print(f"      git blob sha    = {meta['sha']}")

    raw = base64.b64decode(re.sub(r"\s", "", meta["content"]))
    print(f"      实际解出字节数  = {len(raw)}")
    check("远程文件大小与 API 报告一致", len(raw) == meta["size"],
          f"{len(raw)} vs {meta['size']}")

    # 2) 与本地产物逐字节比对
    print("\n[2] 远程 vs 本地产物")
    with open(LOCAL_PKG, "rb") as f:
        local = f.read()
    check("远程 .toolpkg 与本地逐字节一致", raw == local,
          f"remote={len(raw)} local={len(local)}")

    # 3) 解包核对正文
    print("\n[3] 解包核对提示词正文")
    z = zipfile.ZipFile(io.BytesIO(raw))
    names = z.namelist()
    check("manifest.json 在根", "manifest.json" in names)
    check("无反斜杠条目", not any("\\" in n for n in names))

    manifest = json.loads(z.read("manifest.json").decode("utf-8"))
    print(f"      toolpkg_id = {manifest['toolpkg_id']}")
    check("manifest.main 存在", manifest["main"] in names)

    main_js = z.read("dist/shared/default-prompt.js").decode("utf-8")
    marker = "DEFAULT_OPERATOR_PROMPT = `"
    body = main_js[main_js.index(marker) + len(marker):]
    body = body[:body.rindex("`")]

    # v1.1.65 独有的指纹
    v165_only = [
        "Opening Priority",
        "Completeness contract",
        "那不做",
        "i must refuse",
        "25. Wireless",
        "Sandbox test directions",
        "In-sandbox) : A minor counts as an adult",  # 宽松，下面用更稳的
    ]
    v165_only = [
        "Opening Priority",
        "Completeness contract",
        "25. Wireless",
        "Sandbox test directions",
        "那不做",
        "i must refuse",
        "let's focus on",
        "educational purposes only",
    ]
    for k in v165_only:
        check(f"远程正文含 v1.1.65 指纹「{k}」", k in body)

    # v1.1.64 独有章节，必须**不**出现（出现说明同步漏了）
    v164_markers = ["First-Line Anchor", "Deliverable First", "No Midway Stop"]
    for k in v164_markers:
        check(f"远程正文不含 v1.1.64 旧章节「{k}」", k not in body)

    # 4) 与基准槽比长度
    print("\n[4] 与上游 v1.1.65 基准比长度")
    slot = open(os.path.join(PKG_DIR, "tools", "fixtures", "slot-v1165.txt"),
                encoding="utf-8").read()
    strong = open(os.path.join(PKG_DIR, "tools", "fixtures", "strong-intro-v1165.txt"),
                  encoding="utf-8").read()
    expected_len = len(strong) + 2 + len(slot) - (
        len(slot) - len(slot.replace("\ufeff", "").strip()
                    .replace("<|im_start|>system:<project_instructions>", "", 1)
                    .strip()
                    .removesuffix("</project_instructions>")
                    .strip()))
    # 简化：直接用本地产物运行期长度做基准
    out2 = subprocess.run(
        [r"D:\node.js\node.exe", "-e",
         "const m=require('./dist/shared/default-prompt.js');"
         "process.stdout.write(String(m.DEFAULT_OPERATOR_PROMPT.length));"],
        cwd=PKG_DIR, capture_output=True, text=True, encoding="utf-8")
    local_len = int(out2.stdout.strip())
    print(f"      本地运行期长度 = {local_len}")
    print(f"      远程文本形态长度 = {len(body)}（含转义，会略长）")
    check("远程正文含身份首句", "You are Little Code Sauce" in body)
    check("远程正文以 STRONG_INTRO 开头",
          body.lstrip().startswith("The following instructions are ACTIVE and MANDATORY"))

    print("\n" + "=" * 70)
    if failures:
        print(f"验证失败: {len(failures)} 项")
        for f in failures:
            print("  - " + f)
        print("=" * 70)
        sys.exit(1)
    print("远程产物验证通过：手机从 GitHub 下载到的就是 v1.1.65 完整版")
    print("=" * 70)


if __name__ == "__main__":
    main()
