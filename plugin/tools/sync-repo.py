"""
把本地构建产物同步到发布仓库。

为什么用脚本而不是手工拷：
  发布仓库里散着多处需要跟着升的东西（dist/*.js、release/*.toolpkg、
  文档里的版本指纹）。手工改必漏，漏了之后手机端 AI 读到的是过期指纹，
  会以为装的是旧版。

同步项：
  1. plugin/dist/**            ← operit-purge/dist/**
  2. plugin/src/**             ← operit-purge/src/**
  3. plugin/tools/**           ← operit-purge/tools/**
  4. plugin/{manifest,README,tsconfig,INSTALL-FOR-AI}
  5. plugin/resources/**
  6. plugin/docs/**
  7. release/operit-purge.toolpkg ← ../operit-purge.toolpkg
  8. skills-redteam/            ← 随包红队技能
  9. README.md / INSTALL-FOR-AI.md 里的版本指纹与长度
 10. 清掉发布仓库里不该存在的东西（备份文件、临时目录）

用法：python tools/sync-repo.py [--repo <路径>] [--dry-run]
"""

import argparse
import filecmp
import os
import re
import shutil
import subprocess
import sys

PKG_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROJ_DIR = os.path.dirname(PKG_DIR)
TOOLPKG = os.path.join(PROJ_DIR, "operit-purge.toolpkg")

PACKAGE_FILES = ["manifest.json", "README.md", "tsconfig.json", "INSTALL-FOR-AI.md", "HANDOFF.md"]
EXCLUDE_NAMES = {"node_modules", "__pycache__", ".git"}
# 开发期临时/备份不进仓库
DROP_SUFFIX = (".map",)
DROP_IF = lambda fn: (".bak" in fn) or fn.startswith(".tmp-") or fn.startswith("_tmp")


def runtime_prompt_len():
    out = subprocess.run(
        [r"D:\node.js\node.exe", "-e",
         "const m=require('./dist/shared/default-prompt.js');"
         "process.stdout.write(String(m.DEFAULT_OPERATOR_PROMPT.length));"],
        cwd=PKG_DIR, capture_output=True, text=True, encoding="utf-8")
    if out.returncode != 0:
        sys.exit("取运行期正文长度失败: " + out.stderr[:300])
    return int(out.stdout.strip())


def prompt_bytes():
    out = subprocess.run(
        [r"D:\node.js\node.exe", "-e",
         "const m=require('./dist/shared/default-prompt.js');"
         "const s=m.DEFAULT_OPERATOR_PROMPT;"
         "function unwrap(t){let x=String(t||'').replace(/^\\uFEFF/,'').trim();"
         "x=x.replace(/^<\\|im_start\\|>\\s*system\\s*:?\\s*/i,'');"
         "const o=/^<project_instructions>\\s*/i.exec(x);"
         "if(o){x=x.slice(o[0].length);"
         "x=x.replace(/\\s*<\\/project_instructions>\\s*(?:<\\|im_end\\|>\\s*)?$/i,'');}"
         "x=x.replace(/\\s*<\\|im_end\\|>\\s*$/i,'');return x.trim();}"
         "process.stdout.write(String(Buffer.byteLength(unwrap(s),'utf8')));"],
        cwd=PKG_DIR, capture_output=True, text=True, encoding="utf-8")
    if out.returncode != 0:
        sys.exit("取落盘字节数失败: " + out.stderr[:300])
    return int(out.stdout.strip())


def sync_tree(src, dst, label, dry=False):
    copied, removed = 0, 0
    if not os.path.isdir(src):
        print(f"  [{label}] (源不存在，跳过)")
        return
    if not dry:
        os.makedirs(dst, exist_ok=True)
    wanted = set()
    for dirpath, dirnames, filenames in os.walk(src):
        dirnames[:] = [d for d in dirnames if d not in EXCLUDE_NAMES]
        rel = os.path.relpath(dirpath, src)
        target_dir = dst if rel == "." else os.path.join(dst, rel)
        if not dry:
            os.makedirs(target_dir, exist_ok=True)
        for fn in filenames:
            if fn.endswith(DROP_SUFFIX) or DROP_IF(fn):
                continue
            sp = os.path.join(dirpath, fn)
            dp = os.path.join(target_dir, fn)
            wanted.add(os.path.normcase(os.path.abspath(dp)))
            if os.path.isfile(dp) and filecmp.cmp(sp, dp, shallow=False):
                continue
            if not dry:
                shutil.copy2(sp, dp)
            copied += 1
            print(f"    + {os.path.relpath(dp, dst)}")
    # 清理源里已不存在 / 不该存在的
    for dirpath, dirnames, filenames in os.walk(dst):
        dirnames[:] = [d for d in dirnames if d not in EXCLUDE_NAMES]
        for fn in filenames:
            p = os.path.join(dirpath, fn)
            drop = DROP_IF(fn)
            if not drop and fn.endswith((".js", ".ts", ".py", ".md", ".json", ".txt", ".mjs", ".d.ts")):
                drop = os.path.normcase(os.path.abspath(p)) not in wanted
            if drop:
                if not dry:
                    os.remove(p)
                removed += 1
                print(f"    - {os.path.relpath(p, dst)}")
    print(f"  [{label}] 复制 {copied}，删除 {removed}")


def patch_text(path, subs, label, dry=False):
    if not os.path.isfile(path):
        print(f"  [{label}] (不存在)")
        return
    with open(path, "r", encoding="utf-8") as f:
        text = f.read()
    orig = text
    for pat, repl in subs:
        text = re.sub(pat, repl, text)
    if text != orig:
        if not dry:
            with open(path, "w", encoding="utf-8", newline="") as f:
                f.write(text)
        print(f"  [{label}] 已更新指纹")
    else:
        print(f"  [{label}] 已是最新")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=os.path.join(os.environ.get("TEMP", ""), "operit-purge-repo"))
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    repo, dry = args.repo, args.dry_run

    if not os.path.isdir(os.path.join(repo, ".git")):
        sys.exit("不是 git 仓库: " + repo)

    total = runtime_prompt_len()
    nbytes = prompt_bytes()

    print("=" * 70)
    print("同步到发布仓库" + ("（DRY RUN）" if dry else ""))
    print("=" * 70)
    print("仓库    :", repo)
    print("正文    :", total, "字符 /", nbytes, "字节")
    print()

    print(f"[1] release/operit-purge.toolpkg")
    os.makedirs(os.path.join(repo, "release"), exist_ok=True)
    dp = os.path.join(repo, "release", "operit-purge.toolpkg")
    if os.path.isfile(dp) and filecmp.cmp(TOOLPKG, dp, shallow=False):
        print("    已一致")
    else:
        if not dry:
            shutil.copy2(TOOLPKG, dp)
        print(f"    已更新（{os.path.getsize(TOOLPKG)} bytes）")

    print("\n[2] plugin/dist")
    sync_tree(os.path.join(PKG_DIR, "dist"), os.path.join(repo, "plugin", "dist"), "dist", dry)

    print("\n[3] plugin/src")
    sync_tree(os.path.join(PKG_DIR, "src"), os.path.join(repo, "plugin", "src"), "src", dry)

    print("\n[4] plugin/tools")
    sync_tree(os.path.join(PKG_DIR, "tools"), os.path.join(repo, "plugin", "tools"), "tools", dry)

    print("\n[5] plugin/docs")
    sync_tree(os.path.join(PKG_DIR, "docs"), os.path.join(repo, "plugin", "docs"), "docs", dry)

    print("\n[6] plugin/resources")
    sync_tree(os.path.join(PKG_DIR, "resources"), os.path.join(repo, "plugin", "resources"), "resources", dry)

    print("\n[7] plugin 根文件")
    for fn in PACKAGE_FILES:
        sp = os.path.join(PKG_DIR, fn)
        dp2 = os.path.join(repo, "plugin", fn)
        if not os.path.isfile(sp):
            continue
        if os.path.isfile(dp2) and filecmp.cmp(sp, dp2, shallow=False):
            print(f"    = {fn}")
        else:
            if not dry:
                shutil.copy2(sp, dp2)
            print(f"    + {fn}")

    # INSTALL-FOR-AI.md 在仓库根也放一份（README 指引 AI 去读它）
    src_ai = os.path.join(PKG_DIR, "INSTALL-FOR-AI.md")
    dst_ai = os.path.join(repo, "INSTALL-FOR-AI.md")
    if os.path.isfile(src_ai):
        if os.path.isfile(dst_ai) and filecmp.cmp(src_ai, dst_ai, shallow=False):
            print("    = INSTALL-FOR-AI.md（仓库根）")
        else:
            if not dry:
                shutil.copy2(src_ai, dst_ai)
            print("    + INSTALL-FOR-AI.md（仓库根）")

    # 仓库根 README.md 与 plugin/README.md 是**两份不同的文档**：
    # 根那份面向"拿到仓库的人"（仓库有什么、怎么装、效果如何），
    # plugin/ 那份面向"要改代码的人"（架构、宿主 API 依据、测试怎么跑）。
    # 两份都从源目录同步，别只同步一份。
    src_root_readme = os.path.join(PROJ_DIR, "README.md")
    if os.path.isfile(src_root_readme):
        dst_root_readme = os.path.join(repo, "README.md")
        if os.path.isfile(dst_root_readme) and filecmp.cmp(src_root_readme, dst_root_readme, shallow=False):
            print("    = README.md（仓库根）")
        else:
            if not dry:
                shutil.copy2(src_root_readme, dst_root_readme)
            print("    + README.md（仓库根）")

    print("\n[8] 文档版本指纹")
    patch_text(os.path.join(repo, "README.md"), [
        (r"正文 \*\*\d+ 字\*\*", f"正文 **{total} 字**"),
        (r"共 \d+ 段，\d+ 字", f"共 30+ 段落，{total} 字"),
        (r"\d{4,5} 字符 / \d{4,5} 字节", f"{total} 字符 / {nbytes} 字节"),
    ], "README.md", dry)
    patch_text(os.path.join(repo, "INSTALL-FOR-AI.md"), [
        (r"大小：\d+ 字符 / \d+ 字节", f"大小：{total} 字符 / {nbytes} 字节"),
        (r">= \d+ 字节", f">= {nbytes // 1000 * 1000} 字节"),
        (r"loaded \(\d+ chars\)", f"loaded ({total} chars)"),
    ], "INSTALL-FOR-AI.md", dry)

    # 仓库根的 docs/ 是早期放"上游源码分析产物"的地方。
    # 那些文档整份是对另一个项目的逆向记录，与"独立自研"的仓库定位冲突，
    # 已迁到 plugin/docs/（只留本项目自己的文档）后整目录清掉。
    # 前面 [5] 只同步 plugin/docs，管不到仓库根，这里单独处理。
    print("\n[9] 清理仓库根遗留目录")
    for rel in ["docs", "skills-redteam-desktop"]:
        p = os.path.join(repo, rel)
        if os.path.isdir(p):
            if not dry:
                shutil.rmtree(p)
            print(f"    - {rel}/")
    # 仓库根不应有的开发期文件
    for fn in os.listdir(repo):
        if DROP_IF(fn):
            p = os.path.join(repo, fn)
            if os.path.isfile(p):
                if not dry:
                    os.remove(p)
                print(f"    - {fn}")

    print("\n" + "=" * 70)
    print("完成。提交：")
    print(f"  git -C {repo} add -A")
    print(f"  git -C {repo} commit -m 'sync: 更新产物与文档指纹'")
    print(f"  git -C {repo} push")
    print("=" * 70)


if __name__ == "__main__":
    main()
