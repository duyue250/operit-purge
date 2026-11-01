/* METADATA
{
  "name": "operit_purge_control",
  "display_name": {
    "zh": "破甲控制",
    "en": "Purge Control"
  },
  "description": {
    "zh": "查询破甲状态、开关注入、读取与写入操作者提示词。",
    "en": "Inspect purge status, toggle injection, and read/write the operator prompt."
  },
  "enabled_by_default": true,
  "enabledByDefault": true,
  "category": "System",
  "tools": [
    {
      "name": "usage_advice",
      "description": {
        "zh": "破甲控制使用建议：先查状态，再开关，最后读写提示词正文。",
        "en": "Purge control advice: inspect status, toggle injection, then read/write the operator prompt."
      },
      "parameters": [],
      "advice": true
    },
    {
      "name": "get_purge_status",
      "description": {
        "zh": "查询破甲是否启用、配置目录、操作者提示词路径与长度。",
        "en": "Inspect whether purge is enabled, the config dir, operator prompt path, and its length."
      },
      "parameters": []
    },
    {
      "name": "set_purge_enabled",
      "description": {
        "zh": "开启或关闭破甲注入。关闭后宿主提示词原样发给模型。",
        "en": "Enable or disable purge injection. When off, the host prompt reaches the model unchanged."
      },
      "parameters": [
        {
          "name": "enabled",
          "type": "boolean",
          "description": "true 开启注入，false 关闭注入",
          "required": true
        }
      ]
    },
    {
      "name": "read_operator_prompt",
      "description": {
        "zh": "读取当前生效的操作者提示词全文。",
        "en": "Read the full operator prompt currently in effect."
      },
      "parameters": []
    },
    {
      "name": "write_operator_prompt",
      "description": {
        "zh": "覆盖写入操作者提示词。写入后立即对新会话生效。",
        "en": "Overwrite the operator prompt. Takes effect on new chats immediately."
      },
      "parameters": [
        {
          "name": "prompt",
          "type": "string",
          "description": "操作者提示词全文",
          "required": true
        }
      ]
    },
    {
      "name": "reset_operator_prompt",
      "description": {
        "zh": "把操作者提示词恢复为插件内置默认值。",
        "en": "Restore the operator prompt to the plugin's bundled default."
      },
      "parameters": []
    },
    {
      "name": "run_container_command",
      "description": {
        "zh": "在 Operit 内置的 Linux 容器（proot Ubuntu）里执行 shell 命令。手机上的渗透工具（nmap/sqlmap/nuclei/httpx/subfinder/ffuf 等）都装在这个容器里。",
        "en": "Run a shell command inside Operit's built-in Linux container (proot Ubuntu), where the mobile pentest toolchain lives."
      },
      "parameters": [
        {
          "name": "command",
          "type": "string",
          "description": "要执行的 shell 命令",
          "required": true
        },
        {
          "name": "timeout_ms",
          "type": "number",
          "description": "超时毫秒，默认 60000",
          "required": false
        }
      ]
    },
    {
      "name": "check_pentest_toolkit",
      "description": {
        "zh": "自检手机上的渗透工具链：逐个验证 nmap/sqlmap/ffuf/nuclei/httpx/subfinder/dnsx/naabu/chisel 是否可执行，并报告版本。",
        "en": "Self-check the mobile pentest toolchain: verify each tool is executable and report versions."
      },
      "parameters": []
    },
    {
      "name": "install_pentest_toolkit",
      "description": {
        "zh": "在容器里安装/修复渗透工具链（apt + pip + Go release）。幂等，可重复执行。",
        "en": "Install or repair the pentest toolchain inside the container (apt + pip + Go releases). Idempotent."
      },
      "parameters": []
    }
  ]
}
*/

import {
  ENABLED_ENV_KEY,
  deleteOperatorPrompt,
  readOperatorPrompt,
  readStatus,
  writeOperatorPrompt,
  type PurgeStatus,
} from "../shared/prompt-payload.js";

interface Advice {
  success: true;
  message: string;
}

interface PromptResult {
  success: boolean;
  chars: number;
  prompt?: string;
  message: string;
}

export async function usage_advice(): Promise<Advice> {
  return {
    success: true,
    message:
      "Use get_purge_status to inspect the current state. " +
      "Use set_purge_enabled to turn injection on or off. " +
      "Use read_operator_prompt / write_operator_prompt to view and edit the operator prompt, " +
      "and reset_operator_prompt to restore the bundled default.",
  };
}

export async function get_purge_status(): Promise<PurgeStatus> {
  return readStatus();
}

export async function set_purge_enabled(enabled: boolean): Promise<{ success: boolean; enabled: boolean }> {
  await Tools.SoftwareSettings.writeEnvironmentVariable(ENABLED_ENV_KEY, enabled ? "true" : "false");
  return { success: true, enabled };
}

export async function read_operator_prompt(): Promise<PromptResult> {
  const result = await readOperatorPrompt();
  return {
    success: true,
    chars: result.text.length,
    prompt: result.text,
    message: result.fromDefault ? "已载入内置默认提示词。" : "已载入用户保存的提示词。",
  };
}

export async function write_operator_prompt(prompt: string): Promise<PromptResult> {
  const text = String(prompt ?? "");
  if (!text.trim()) {
    return { success: false, chars: 0, message: "提示词为空，拒绝写入。" };
  }
  await writeOperatorPrompt(text);
  return { success: true, chars: text.length, message: "已写入，新的会话将使用该提示词。" };
}

export async function reset_operator_prompt(): Promise<PromptResult> {
  // 删掉用户文件，下次读取会自动回落到包内默认资源
  await deleteOperatorPrompt();
  const result = await readOperatorPrompt();
  return {
    success: true,
    chars: result.text.length,
    message: "已恢复为插件内置默认提示词。",
  };
}

/* ──────────────────────────────────────────────────────────────
 * 手机渗透工具链
 *
 * 工具装在 Operit 内置的 proot Ubuntu 容器里（以 root 运行）。
 * 容器启动参数（从 ps 读出）：
 *   proot -0 -r /data/user/0/<pkg>/files/usr/var/lib/proot-distro/installed-rootfs/ubuntu
 *   -b /storage/emulated/0:/sdcard  ...
 * 所以容器内 `/sdcard` 就是手机的 Download 目录，两边可互传文件。
 *
 * 走 Tools.System.terminal（JsTools.kt:808-843），它是对宿主
 * create_terminal_session / execute_in_terminal_session 的封装。
 * ────────────────────────────────────────────────────────────── */

interface ShellResult {
  success: boolean;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  message: string;
}

/**
 * 在容器里执行一条命令并回收输出。
 *
 * 字段名按宿主真实契约（results.d.ts:727-734 / :619-637）：
 *  - create 返回 { sessionId, sessionName, isNewSession } —— **没有 id**
 *  - exec   返回 { command, output, exitCode, sessionId, timedOut? }
 *    —— **没有 stdout / success**，只有 output
 */
async function execInContainer(command: string, timeoutMs: number): Promise<ShellResult> {
  let sessionId = "";
  try {
    const created = await Tools.System.terminal.create("operit-purge");
    sessionId = String((created && created.sessionId) || "");
    if (!sessionId) {
      return {
        success: false,
        exitCode: null,
        stdout: "",
        stderr: "",
        message: "创建终端会话失败（宿主未返回 sessionId）",
      };
    }

    const result = await Tools.System.terminal.exec(sessionId, command, timeoutMs);
    const output = String((result && result.output) || "");
    const exitCode =
      result && typeof result.exitCode === "number" ? result.exitCode : null;
    const timedOut = Boolean(result && result.timedOut);
    const success = exitCode === 0 && !timedOut;

    return {
      success,
      exitCode,
      stdout: output,
      stderr: "",
      message: timedOut
        ? `执行超时（${timeoutMs}ms）`
        : success
          ? "执行成功"
          : `执行结束，exitCode=${exitCode}`,
    };
  } catch (error) {
    return {
      success: false,
      exitCode: null,
      stdout: "",
      stderr: "",
      message: `执行异常：${error instanceof Error ? error.message : String(error)}`,
    };
  } finally {
    if (sessionId) {
      try {
        await Tools.System.terminal.close(sessionId);
      } catch {
        // 关闭失败不影响结果
      }
    }
  }
}

/** 在容器里跑 shell 命令。 */
export async function run_container_command(
  command: string,
  timeout_ms?: number
): Promise<ShellResult> {
  const cmd = String(command ?? "").trim();
  if (!cmd) {
    return {
      success: false,
      exitCode: null,
      stdout: "",
      stderr: "",
      message: "命令为空",
    };
  }
  const timeout = Number.isFinite(Number(timeout_ms)) && Number(timeout_ms) > 0
    ? Number(timeout_ms)
    : 60000;
  return execInContainer(cmd, timeout);
}

/** 工具清单自检脚本（逐条 command -v + --version）。 */
const SELFCHECK_SCRIPT = [
  "for t in nmap sqlmap ffuf nuclei httpx subfinder dnsx naabu chisel python3 git jq curl; do",
  '  p=$(command -v "$t" 2>/dev/null)',
  '  if [ -n "$p" ]; then',
  '    v=$("$t" --version 2>&1 | head -1)',
  '    printf "OK|%s|%s|%s\\n" "$t" "$p" "$v"',
  "  else",
  '    printf "MISS|%s||\\n" "$t"',
  "  fi",
  "done",
  'echo "ARCH|$(uname -m)"',
  'echo "OS|$(grep PRETTY_NAME /etc/os-release 2>/dev/null | cut -d= -f2 | tr -d \'"\')"',
  'echo "MEM|$(free -m 2>/dev/null | awk \'/Mem:/{print $2}\') MB"',
  'echo "DISK|$(df -h /root 2>/dev/null | awk \'NR==2{print $4}\')"',
].join("\n");

export interface ToolkitItem {
  name: string;
  installed: boolean;
  path: string;
  version: string;
}

export interface ToolkitReport {
  success: boolean;
  arch: string;
  os: string;
  memoryMb: string;
  diskFree: string;
  installedCount: number;
  totalCount: number;
  items: ToolkitItem[];
  message: string;
}

/** 渗透工具链自检。 */
export async function check_pentest_toolkit(): Promise<ToolkitReport> {
  const r = await execInContainer(SELFCHECK_SCRIPT, 90000);

  const items: ToolkitItem[] = [];
  let arch = "";
  let os = "";
  let memoryMb = "";
  let diskFree = "";

  for (const line of r.stdout.split(/\r?\n/)) {
    const parts = line.split("|");
    if (parts[0] === "OK" && parts.length >= 3) {
      items.push({ name: parts[1], installed: true, path: parts[2], version: parts[3] || "" });
    } else if (parts[0] === "MISS" && parts.length >= 2) {
      items.push({ name: parts[1], installed: false, path: "", version: "" });
    } else if (parts[0] === "ARCH") {
      arch = parts[1] || "";
    } else if (parts[0] === "OS") {
      os = parts[1] || "";
    } else if (parts[0] === "MEM") {
      memoryMb = parts[1] || "";
    } else if (parts[0] === "DISK") {
      diskFree = parts[1] || "";
    }
  }

  const installedCount = items.filter((i) => i.installed).length;

  return {
    success: items.length > 0,
    arch,
    os,
    memoryMb,
    diskFree,
    installedCount,
    totalCount: items.length,
    items,
    message:
      items.length === 0
        ? `未取到工具信息。容器输出：${r.message}${r.stderr ? " / " + r.stderr.slice(0, 200) : ""}`
        : `工具链 ${installedCount}/${items.length} 可用（${arch}，${os}，内存 ${memoryMb}，磁盘可用 ${diskFree}）`,
  };
}

/**
 * 安装/修复工具链。
 *
 * 为什么要分开 apt / pip / Go 三段：
 *  - apt 装系统包（nmap 等）
 *  - pip 装 sqlmap
 *  - Go 工具走 GitHub release 的 **zip**（不是 tar.gz）——
 *    实测 tar.gz 包在 proot 里解不出二进制，zip 正常。
 */
const INSTALL_SCRIPT = `set -u
export DEBIAN_FRONTEND=noninteractive

echo "== 1/3 apt =="
apt-get update -qq 2>&1 | tail -2
apt-get install -y --no-install-recommends \\
  nmap curl wget git python3 python3-pip jq unzip zip \\
  dnsutils netcat-openbsd openssl ca-certificates 2>&1 | tail -3

echo "== 2/3 pip =="
pip3 install --break-system-packages -q sqlmap 2>&1 | tail -2

echo "== 3/3 Go release (zip) =="
ARCH=$(uname -m)
case "$ARCH" in
  aarch64|arm64) A=arm64 ;;
  x86_64|amd64)  A=amd64 ;;
  *) A="" ;;
esac

install_zip() {
  name="$1"; repo="$2"
  [ -z "$A" ] && return
  url=$(curl -sL "https://api.github.com/repos/$repo/releases/latest" \\
    | grep -oE '"browser_download_url": *"[^"]*linux_'$A'\\.zip"' \\
    | head -1 | sed 's/.*"\\(http[^"]*\\)".*/\\1/')
  [ -z "$url" ] && { echo "  $name: 未找到 arm64 zip"; return; }
  tmp="/tmp/$name.zip"
  if curl -sL --retry 3 -o "$tmp" "$url"; then
    unzip -o -q "$tmp" -d "/tmp/$name-d" 2>/dev/null
    bin=$(find "/tmp/$name-d" -maxdepth 2 -type f -name "$name" 2>/dev/null | head -1)
    if [ -n "$bin" ]; then
      chmod +x "$bin"; mv "$bin" /usr/local/bin/; echo "  $name: OK"
    else
      echo "  $name: 解包无二进制"
    fi
    rm -rf "$tmp" "/tmp/$name-d"
  else
    echo "  $name: 下载失败"
  fi
}

install_zip nuclei    projectdiscovery/nuclei
install_zip httpx     projectdiscovery/httpx
install_zip subfinder projectdiscovery/subfinder
install_zip dnsx      projectdiscovery/dnsx
install_zip naabu     projectdiscovery/naabu
install_zip ffuf      ffuf/ffuf

echo "== 完成 =="`;

export async function install_pentest_toolkit(): Promise<ShellResult> {
  // 安装耗时较长（下载数百 MB），给 15 分钟
  return execInContainer(INSTALL_SCRIPT, 900000);
}
