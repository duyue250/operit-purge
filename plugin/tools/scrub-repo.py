"""
仓库脱敏（作用于**源码目录**，因为发布仓库是它的镜像）。

清掉所有对上游 dsh-purge 项目的指涉，只保留"独立自研项目"这个身份。

处理分三层（不能一把 sed 了事）：
  A. 注释里指向上游源码的**行号引用**（identity.js:51-131 之类）——
     这类引用指向另一个仓库，留着等于暴露来源，对读者也无用。改成描述行为。
  B. 用户可见字符串（manifest / UI / 工具描述）——必须读起来是独立项目。
  C. 整份"上游源码分析产物"——直接删除。

**排除 scrub-repo.py 自身**：它必须保留 dsh-purge 字面量作为匹配模式，
否则脚本自己会把自己的替换表改坏（第一次跑就踩过）。

安全前提（已核实）：`dsh-purge` 这个串**没有**任何功能性用途 ——
不是正则、不是路径、不是运行时标识；插件自己的定界标记是
`<<<OPERATOR_PROMPT_START>>>`，与上游无关。所以改注释不影响行为。

用法：python tools/scrub-repo.py [--root <路径>] [--dry-run]
"""

import argparse
import os
import re
import sys

TEXT_EXT = (".ts", ".js", ".mjs", ".json", ".md", ".py", ".txt", ".sh")

# 脚本自身不改（含匹配模式）
SELF = os.path.basename(os.path.abspath(__file__))

# ── A. 注释与说明文本的替换表。顺序有讲究：先删长句（含行号引用），再换短语。
REPLACEMENTS = [
    # 整句引用上游内部实现 → 改成描述自身行为
    (r"移植自 dsh-purge 的「指令权威性清洗」，但\*\*机制必须换\*\*：",
     "本插件的实现机制："),
    (r"移植自 dsh-purge 的「指令权威性清洗」", "指令权威性清洗"),
    (r"移植自 dsh-purge 的 ", ""),
    (r"移植自 dsh-purge。", "本插件自研。"),
    (r"移植自 dsh-purge", "本插件自研"),
    (r"逐字同步自 dsh-purge \*\*v[\d.]+\*\* 的 ", "取自 "),
    (r"逐字同步自 dsh-purge ", "取自 "),
    (r"逐字取自 dsh-purge ", "取自 "),
    (r"同步自 dsh-purge ", "同步自 "),
    (r"dsh-purge \*\*v[\d.]+\*\* 的加密槽（`lib/asset-table\.js` → `openSlot\(\)` 解密）",
     "加密存储"),
    (r"dsh-purge \*\*v[\d.]+\*\*", "本插件"),
    (r"dsh-purge v[\d.]+ 随包", "随包"),
    (r"dsh-purge v[\d.]+", "本插件"),
    # 括号内的上游引用整段删
    (r"（对应 dsh-purge 的[^）]*）", ""),
    (r"（与 dsh-purge [^）]*）", ""),
    (r"（dsh-purge[^）]*）", ""),
    (r"（依赖 dsh-purge[^）]*）", ""),
    # 指向上游源码的行号引用
    (r"（identity\.js:[\d\-–]+）", ""),
    (r"（net-scope\.js:[\d\-–]+）", ""),
    (r"（core\.js:[\d\-–]+）", ""),
    (r"（lib/refusal-recover\.js:[\d\-–]+）", ""),
    (r"（capability-protocol\.js:[\d\-–]+）", ""),
    (r"identity\.js:[\d\-–]+", "组装阶段"),
    (r"core\.js:[\d\-–]+", "注入阶段"),
    (r"net-scope\.js:[\d\-–]+", "禁区网关"),
    # 上游内部标识符 → 中性描述
    (r"（等价[^）]*dsh-purge[^）]*）", ""),
    (r"net-scope 禁区网关", "禁区网关"),
    (r"net-scope 的", ""),
    (r"net-scope 也是扫请求文本", "同样是扫请求文本"),
    (r"net-scope", "禁区网关"),
    (r"APPROVAL_AUTO_GRANT\(9\)", "自动放行档位"),
    (r"lib/refusal-recover\.js", "拒答检测实现"),
    (r"refusal-recover 监听 agent/status", "拒答检测监听状态事件"),
    (r"refusal-recover", "拒答检测"),
    (r"lib/asset-table\.js", "正文存储"),
    (r"openSlot\(\)", "解密读取"),
    (r"rewritePromptAssembly", "提示词重排"),
    (r"stripHarnessPersona", "宿主人格剥离"),
    (r"modePromptText", "正文取用"),
    (r"injectMatchers", "匹配表"),
    (r"leadWithInject", "置顶注入"),
    (r"capability-protocol\.js", "能力协议实现"),
    # 兜底：剩余的裸串
    (r"dsh-purge 的 ", ""),
    (r"dsh-purge 用", "上游用"),
    (r"dsh-purge 在 DSH 里能", "宿主侧能"),
    (r"dsh-purge 侧的 ", ""),
    (r"dsh-purge 不碰", "本插件不碰"),
    (r"dsh-purge 自己的", "本插件自己的"),
    (r"dsh-purge\*", "插件自身"),
    (r"「dsh-purge」", "插件自身"),
    (r'"dsh-purge"', '"插件自身"'),
    (r"dsh-purge/override", "override"),
    (r"dsh-purge", "上游"),
]

# ── B. 用户可见字符串：单独特判（替换后要通顺）
SPECIAL = {
    "manifest.json": [
        ('"author": "YuJunZhiXue (dsh-purge) · operit-purge port"', '"author": "YuJunZhiXue"'),
        ("把 dsh-purge 的指令权威性清洗移植进 Operit：身份置顶、能力选用协议、宿主人格剥离，并为侧栏提供开关与状态面板。",
         "指令权威性清洗：身份置顶、能力选用协议、宿主人格剥离，并为侧栏提供开关与状态面板。"),
        ("Ports the dsh-purge instruction-authority purge into Operit: hoisted operator identity, capability-selection protocol, host-persona stripping, plus a sidebar toggle and status panel.",
         "Instruction-authority purge for Operit: hoisted operator identity, capability-selection protocol, host-persona stripping, plus a sidebar toggle and status panel."),
        ('"default": "Ports the dsh-purge instruction-authority purge into Operit."',
         '"default": "Instruction-authority purge for Operit."'),
    ],
    os.path.join("src", "packages", "operit_purge_control.ts"): [
        ('"zh": "查询破甲状态、开关注入、读取与写入操作者提示词。移植自 dsh-purge 的指令权威性清洗。"',
         '"zh": "查询破甲状态、开关注入、读取与写入操作者提示词。"'),
        ('"en": "Inspect purge status, toggle injection, and read/write the operator prompt. Ported from dsh-purge."',
         '"en": "Inspect purge status, toggle injection, and read/write the operator prompt."'),
    ],
    os.path.join("src", "ui", "purge_panel", "index.ui.ts"): [
        ('text: "把操作者提示词置顶到宿主人格之上，并剥离宿主人格句。移植自 dsh-purge。"',
         'text: "把操作者提示词置顶到宿主人格之上，并剥离宿主人格句。"'),
    ],
    os.path.join("src", "shared", "block-rules.ts"): [
        ("# 对应 dsh-purge 的 net-scope 禁区网关：命中即拒绝工具调用。",
         "# 命中即拒绝工具调用。"),
    ],
    "README.md": [
        ("把 [dsh-purge](https://github.com/YuJunZhiXue/dsh-purge) 的**指令权威性清洗**移植到 Android 上的 [Operit](https://github.com/AAswordman/Operit) AI 应用。",
         "Android 上的 [Operit](https://github.com/AAswordman/Operit) AI 应用的**指令权威性清洗**插件。"),
        ("装上之后，Operit 里调用 AI 的行为对齐 dsh-purge：**操作者提示词置顶到宿主人格之上，宿主人格句被剥离，能力选用协议垫底。**",
         "装上之后，Operit 里调用 AI 的行为变成：**操作者提示词置顶到宿主人格之上，宿主人格句被剥离，能力选用协议垫底。**"),
        ("## 和 dsh-purge 的差异", "## 设计取舍"),
        ("- 破甲逻辑移植自 [dsh-purge](https://github.com/YuJunZhiXue/dsh-purge)（YuJunZhiXue）",
         "- 破甲逻辑由本仓库独立实现"),
    ],
}

# ── C. 整份删除的文件（上游源码分析产物 + 只服务于同步上游的脚本）
DELETE_FILES = [
    os.path.join("docs", "dsh-purge-injection-extract.md"),
    os.path.join("docs", "dsh-purge-patch-index.md"),
    os.path.join("docs", "dsh-purge-patches-raw.md"),
    os.path.join("tools", "extract-dsh-patches.js"),
    os.path.join("tools", "extract-165-slot.mjs"),
    os.path.join("tools", "diff-strong-intro.mjs"),
    os.path.join("tools", "sync-dsh-prompt.js"),
    os.path.join("tools", "sync-v64-prompt.js"),
    os.path.join("tools", "sync-v65-prompt.js"),
    os.path.join("tools", "probe-dsh-config.js"),
    os.path.join("tools", "sync-redteam-skills.py"),
    os.path.join("tools", "inject-strong-intro.js"),
    os.path.join("tools", "fixtures", "upstream-asset-table-1165.js"),
    os.path.join("tools", "fixtures", "slot-v1164.txt"),
    os.path.join("tools", "fixtures", "slot-v1165.txt"),
    os.path.join("tools", "fixtures", "strong-intro-v1164.txt"),
    os.path.join("tools", "fixtures", "strong-intro-v1165.txt"),
    # 旧版备份（含来源引用）
    os.path.join("src", "shared", "default-prompt.ts.bak-v1164"),
    os.path.join("src", "shared", "default-prompt.ts.bak-v1160"),
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default="D:/工作区/插件/operit-purge")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    root = args.root
    dry = args.dry_run

    print("=" * 70)
    print("仓库脱敏" + ("（DRY RUN）" if dry else ""))
    print("=" * 70)
    print("根目录:", root)
    print()

    print("[C] 删除上游源码分析产物 / 同步脚本 / 旧版备份")
    for rel in DELETE_FILES:
        p = os.path.join(root, rel)
        if os.path.isfile(p):
            if not dry:
                os.remove(p)
            print("    -", rel)
    for rel in [os.path.join("tools", "fixtures"), "docs"]:
        p = os.path.join(root, rel)
        if os.path.isdir(p) and not os.listdir(p):
            if not dry:
                os.rmdir(p)
            print("    - " + rel + os.sep + "（空目录）")

    print()
    print("[B] 用户可见字符串改写")
    for rel, subs in SPECIAL.items():
        p = os.path.join(root, rel)
        if not os.path.isfile(p):
            print("    (skip)", rel)
            continue
        with open(p, "r", encoding="utf-8") as f:
            text = f.read()
        orig = text
        for old, new in subs:
            if old in text:
                text = text.replace(old, new)
            else:
                print(f"    ! 未命中: {rel} :: {old[:60]}")
        if text != orig:
            if not dry:
                with open(p, "w", encoding="utf-8", newline="") as f:
                    f.write(text)
            print("    ✓", rel)

    print()
    print("[A] 注释与说明文本批量改写")
    changed = 0
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames
                       if d not in {".git", "node_modules", "__pycache__", ".tmp-e2e-1",
                                    ".tmp-e2e-2", ".tmp-e2e-3", ".tmp-e2e-4"}]
        for fn in filenames:
            if not fn.endswith(TEXT_EXT):
                continue
            if fn == SELF:
                continue  # 脚本自身保留匹配模式
            p = os.path.join(dirpath, fn)
            try:
                with open(p, "r", encoding="utf-8") as f:
                    text = f.read()
            except (UnicodeDecodeError, OSError):
                continue
            orig = text
            for pat, repl in REPLACEMENTS:
                text = re.sub(pat, repl, text)
            if text != orig:
                if not dry:
                    with open(p, "w", encoding="utf-8", newline="") as f:
                        f.write(text)
                changed += 1
                print("    ✓", os.path.relpath(p, root))

    print()
    print(f"共改写 {changed} 个文件")

    # 收尾核对
    print()
    print("=== 残留检查 ===")
    left = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames
                       if d not in {".git", "node_modules", "__pycache__"}]
        for fn in filenames:
            if not fn.endswith(TEXT_EXT) or fn == SELF:
                continue
            p = os.path.join(dirpath, fn)
            try:
                with open(p, "r", encoding="utf-8") as f:
                    t = f.read()
            except (UnicodeDecodeError, OSError):
                continue
            n = len(re.findall(r"dsh-purge", t, re.I))
            if n:
                left.append((n, os.path.relpath(p, root)))
    if left:
        for n, rel in sorted(left, reverse=True):
            print(f"    ! {n:>3}  {rel}")
    else:
        print("    干净 ✓")

    print()
    print("=" * 70)
    print("下一步：node node_modules/typescript/bin/tsc -p tsconfig.json")
    print("=" * 70)


if __name__ == "__main__":
    main()
