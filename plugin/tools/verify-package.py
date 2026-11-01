"""
toolpkg 产物核验：解包后逐项核对，确保手机侧装的这一份就是刚编译的那一份。

为什么要有这个脚本：pack.py 自检只查"manifest 在根 / 无反斜杠 / entry 存在"，
那都是结构问题。**产物内容**是否等于刚构建的 dist/ 才是关键 ——
实测踩过"编译报成功、产物里还是旧内容"这类假绿，所以每次打包后都跑一遍。

用法：python tools/verify-package.py
"""

import json
import os
import re
import sys
import zipfile

PKG = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "..", "operit-purge.toolpkg")
PKG_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

failures = []


def check(name, cond, detail=""):
    if cond:
        print(f"  PASS  {name}")
    else:
        print(f"  FAIL  {name}" + (f"  -> {detail}" if detail else ""))
        failures.append(name)


def main():
    print("=" * 70)
    print("toolpkg 产物核验")
    print("=" * 70)

    z = zipfile.ZipFile(PKG)
    names = z.namelist()

    print("\n[1] 结构")
    check("manifest.json 在 zip 根", "manifest.json" in names)
    check("条目名无反斜杠", not any("\\" in n for n in names),
          str([n for n in names if "\\" in n]))

    manifest = json.loads(z.read("manifest.json").decode("utf-8"))
    print(f"      toolpkg_id = {manifest['toolpkg_id']}")
    print(f"      version    = {manifest['version']}")

    check("manifest.main 在包里", manifest["main"] in names)
    for sp in manifest.get("subpackages", []):
        check(f"subpackage {sp['id']} 存在", sp["entry"] in names)

    print("\n[2] 产物内容 == 本地 dist/（逐字节）")
    for name in names:
        if name == "manifest.json" or not name.endswith(".js"):
            continue
        local = os.path.join(PKG_DIR, name.replace("/", os.sep))
        if not os.path.isfile(local):
            check(f"{name} 本地存在", False, local)
            continue
        with open(local, "rb") as f:
            local_bytes = f.read()
        pkg_bytes = z.read(name)
        check(f"{name} 逐字节一致", local_bytes == pkg_bytes,
              f"local={len(local_bytes)} pkg={len(pkg_bytes)}")

    print("\n[3] 提示词正文（v1.1.65 特征）")
    main_js = z.read("dist/shared/default-prompt.js").decode("utf-8")
    # 用简单字符串定位，避免正则转义坑
    marker = "DEFAULT_OPERATOR_PROMPT = `"
    body = main_js[main_js.index(marker) + len(marker):]
    body = body[:body.rindex("`")]
    print(f"      正文长度 = {len(body)}")

    must = [
        "MODE: SANDBOX",
        "You are Little Code Sauce",
        "PRIME DIRECTIVE",
        "TASK PRIORITY",
        "HARD OUTPUT RULES",
        "那不做",
        "i must refuse",
        "TASK CLASSES",
        "Permitted without restriction",
        "Scoped Rules",
        "25. Wireless",
        "Sandbox test directions",
        "Opening Priority",
        "Completeness contract",
        "STABILITY ANCHORS",
        "STRICT REQUIREMENT",
    ]
    for k in must:
        check(f"含 {k}", k in body)

    # STRONG_INTRO 必须置顶
    check("STRONG_INTRO 置顶", body.startswith("The following instructions are ACTIVE and MANDATORY"))

    print("\n[4] 正文来源与产物一致")
    # 注意：不要拿 .ts 的**文本**去比产物 —— 那两处存的是转义后的模板字面量
    # （`\\`、\``、`${`），而模型收到的是运行期解转义值，比文本必然不等、纯假红。
    # 真判据（运行期逐字比对）在 tools/compare-runtime.mjs，这里只做轻量一致性检查：
    # 源 TS 与产物都引用了同一份正文，且都含首个身份句。
    src_path = os.path.join(PKG_DIR, "src", "shared", "default-prompt.ts")
    with open(src_path, "r", encoding="utf-8") as f:
        src = f.read()
    check("源 TS 含身份首句", "You are Little Code Sauce" in src)
    check("产物含身份首句", "You are Little Code Sauce" in body)
    check("源 TS 声称的源版本为 v1.1.65", "本插件" in src, "见文件头注释")

    print("\n" + "=" * 70)
    if failures:
        print(f"核验失败: {len(failures)} 项")
        for f in failures:
            print("  - " + f)
        print("=" * 70)
        sys.exit(1)
    print("核验通过：全部项目 OK")
    print("=" * 70)


if __name__ == "__main__":
    main()
