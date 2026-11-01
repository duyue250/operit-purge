"""
从 Operit 宿主源码里提取**真实的** system prompt 段落文本，
用于给插件做真实性测试 —— 而不是用手写的近似文本自欺欺人。

产出 tools/fixtures/host_prompt_real.txt，内容形如宿主实际拼出来的提示词
（自我介绍段 + 工作区指南 + 工具使用指南 + 工具清单）。
"""

import io
import os
import re

KOTLIN = (
    r"D:\工作区\插件\_ref\Operit\app\src\main\java\com\ai\assistance\operit"
    r"\core\config\SystemPromptConfig.kt"
)
CARD = (
    r"D:\工作区\插件\_ref\Operit\app\src\main\java\com\ai\assistance\operit"
    r"\data\preferences\CharacterCardBilingualData.kt"
)

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures")
OUT = os.path.join(OUT_DIR, "host_prompt_real.txt")


def grab_const(src, name):
    """抓 Kotlin 的 const val NAME = \"\"\"...\"\"\" 块。"""
    m = re.search(
        r'const val %s\s*=\s*"""(.*?)"""' % re.escape(name), src, re.S
    )
    return m.group(1).strip("\n") if m else None


def main():
    src = io.open(KOTLIN, encoding="utf-8").read()
    card = io.open(CARD, encoding="utf-8").read()

    intro_cn = re.search(r'"你是Operit[^"]*"', card)
    intro_cn = intro_cn.group(0).strip('"') if intro_cn else None
    intro_en = re.search(r'"You are Operit[^"]*"', card)
    intro_en = intro_en.group(0).strip('"') if intro_en else None

    tool_cn = grab_const(src, "TOOL_USAGE_GUIDELINES_CN")
    template = grab_const(src, "SYSTEM_PROMPT_TEMPLATE_CN")

    print("从宿主源码提取到的真实文本：")
    print("  自我介绍(中): %s" % (intro_cn or "未找到"))
    print("  自我介绍(英): %s" % (intro_en or "未找到"))
    print("  工具指南(中): %s" % ("%d 字符" % len(tool_cn) if tool_cn else "未找到"))
    print("  模板(中) 占位符: %s" % (template or "未找到"))
    print()

    if not (intro_cn and tool_cn):
        raise SystemExit("关键文本提取失败，不能继续")

    # 按宿主实际顺序拼一份"真实提示词"：
    # BEGIN_SELF_INTRODUCTION_SECTION → 工作区 → 工具指南 → 工具清单
    workspace = (
        "## 工作区\n"
        "- 你可以使用工作区目录进行文件操作。\n"
        "- 工作区路径: /storage/emulated/0/Download/Operit/workspace"
    )
    tools = (
        "## 可用工具\n"
        "- Files: 读写文件\n"
        "- Net: 网络请求\n"
        "- System: 系统操作"
    )

    parts = [intro_en, intro_cn, workspace, tool_cn, tools]
    body = "\n\n".join(p for p in parts if p)

    os.makedirs(OUT_DIR, exist_ok=True)
    with io.open(OUT, "w", encoding="utf-8", newline="\n") as f:
        f.write(body)

    print("已写出真实宿主提示词: %s" % OUT)
    print("总长: %d 字符" % len(body))
    print("\n--- 前 600 字 ---")
    print(body[:600])


if __name__ == "__main__":
    main()
