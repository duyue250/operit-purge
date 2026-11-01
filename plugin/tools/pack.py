"""
打包 operit-purge 为 .toolpkg。

为什么不直接用 7z / Compress-Archive：
宿主按 POSIX 路径解析 zip entry（ToolPkgParser.kt:1538-1544 用 as_posix()，
manifestBasePath = entryName.substringBeforeLast('/')）。Windows 版 7-Zip 会把
条目名写成 `dist\main.js`（反斜杠），宿主匹配不到 `main`，直接报
"Cannot find manifest.main entry"。所以这里强制 forward slash。

manifest.json 必须在 zip 根目录（ToolPkgParser.kt:420）——
包一层目录会让 main 解析成 `<dir>/dist/main.js` 而找不到。
"""

import os
import sys
import zipfile

PKG_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(os.path.dirname(PKG_DIR), "operit-purge.toolpkg")

INCLUDE_FILES = ["manifest.json"]
INCLUDE_DIRS = ["dist"]
EXCLUDE_SUFFIX = (".map",)
# 开发期文件不进包：src / tsconfig / node_modules / 临时目录 / 测试
EXCLUDE_DIR_PARTS = {"node_modules", "src", ".tmp-e2e", ".tmp-config", "tools", "types"}


def collect():
    files = []
    for name in INCLUDE_FILES:
        p = os.path.join(PKG_DIR, name)
        if not os.path.isfile(p):
            sys.exit("缺少必需文件: %s" % name)
        files.append(p)
    for d in INCLUDE_DIRS:
        root = os.path.join(PKG_DIR, d)
        if not os.path.isdir(root):
            sys.exit("缺少必需目录: %s（先跑 tsc 编译）" % d)
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [x for x in dirnames if x not in EXCLUDE_DIR_PARTS]
            for fn in filenames:
                if fn.endswith(EXCLUDE_SUFFIX):
                    continue
                files.append(os.path.join(dirpath, fn))
    return files


def main():
    files = collect()
    if os.path.exists(OUT):
        os.remove(OUT)
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as zf:
        for path in files:
            arc = os.path.relpath(path, PKG_DIR).replace(os.sep, "/")
            zf.write(path, arc)

    # 打包后自检：manifest 必须在根、main 必须存在、条目不得含反斜杠
    with zipfile.ZipFile(OUT) as zf:
        names = zf.namelist()
        problems = []
        if "manifest.json" not in names:
            problems.append("manifest.json 不在 zip 根目录")
        if any("\\" in n for n in names):
            problems.append("存在反斜杠条目名（宿主无法解析）")
        import json

        manifest = json.loads(zf.read("manifest.json").decode("utf-8"))
        main_entry = manifest.get("main", "")
        if main_entry not in names:
            problems.append("manifest.main=%r 在 zip 里不存在" % main_entry)
        for sub in manifest.get("subpackages", []):
            entry = sub.get("entry", "")
            if entry and entry not in names:
                problems.append("subpackage %s 的 entry=%r 不存在" % (sub.get("id"), entry))

    print("输出: %s" % OUT)
    print("条目数: %d" % len(names))
    for n in sorted(names):
        print("  " + n)
    if problems:
        print("\n自检失败:")
        for p in problems:
            print("  - " + p)
        sys.exit(1)
    print("\n自检通过：manifest 在根 / 无反斜杠 / main 与 subpackage entry 均存在")


if __name__ == "__main__":
    main()
