/**
 * 用官方 tools/toolpkg/toolpkg_hook_runner.js 做端到端离线验证。
 * 直接 spawn node，绕开 PowerShell 的引号与编码问题。
 */

const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const pkgDir = path.join(__dirname, "..");
const runner = "D:/工作区/插件/_ref/Operit/tools/toolpkg/toolpkg_hook_runner.js";
const configDir = path.join(pkgDir, ".tmp-config");

const payload = {
  chatId: "c1",
  systemPrompt:
    "你是Operit，一个全能AI助手，旨在解决用户提出的任何任务。\n\nWORKSPACE_GUIDELINES:\n- use the workspace\n\nAVAILABLE_TOOLS:\n- Files, Net, System",
  metadata: {},
};

function run(args, label) {
  process.stdout.write(`\n===== ${label} =====\n`);
  try {
    const out = execFileSync(process.execPath, [runner, ...args], {
      cwd: pkgDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { code: 0, out };
  } catch (error) {
    return { code: error.status ?? 1, out: (error.stdout || "") + (error.stderr || "") };
  }
}

const base = [
  "--source", pkgDir,
  "--kind", "system_prompt",
  "--config-dir", configDir,
  "--reset-config",
  "--pretty",
];

// 场景 1：破甲未开启（env 没设）→ hook 应返回 null，宿主保留原提示词
const off = run([...base, "--event", "after_compose_system_prompt", "--payload", JSON.stringify(payload)], "场景1：未开启破甲");
process.stdout.write(off.out.slice(0, 1200) + "\n");

// 场景 2：开启破甲 → hook 应返回拼好的完整 systemPrompt
fs.rmSync(configDir, { recursive: true, force: true });
fs.mkdirSync(path.join(configDir, "com.yujunzhiyue.operit_purge"), { recursive: true });
// runner 的 getConfigDir 会解析到 configDir/<packageId>
const cfgFile = path.join(configDir, "com.yujunzhiyue.operit_purge", "operator_prompt.txt");
fs.writeFileSync(cfgFile, "## 测试操作者提示词\nYou are 测试身份。", "utf8");

const on = run([...base, "--event", "after_compose_system_prompt", "--payload", JSON.stringify(payload)], "场景2：已写入提示词文件（env 未开）");
process.stdout.write(on.out.slice(0, 1500) + "\n");

// 解析场景2结果，检查 systemPrompt 字段
try {
  const json = JSON.parse(on.out);
  const results = json.results || [];
  const first = results.find((r) => r.id === "operit_purge_system_prompt") || results[0];
  if (first) {
    const sys = first.result && first.result.systemPrompt;
    process.stdout.write("\n===== 断言 =====\n");
    if (typeof sys === "string") {
      process.stdout.write("hook 返回了 systemPrompt\n");
      process.stdout.write("含操作者区段: " + sys.includes("<<<OPERATOR_PROMPT_START>>>") + "\n");
      process.stdout.write("含用户提示词: " + sys.includes("测试身份") + "\n");
      process.stdout.write("已剥Operit身份句: " + !sys.includes("你是Operit") + "\n");
      process.stdout.write("保留功能段: " + sys.includes("AVAILABLE_TOOLS") + "\n");
      process.stdout.write("含能力协议: " + sys.includes("Capability selection") + "\n");
    } else {
      process.stdout.write("hook 未返回 systemPrompt（env 未开启时符合预期），result=" + JSON.stringify(first.result) + "\n");
    }
    process.stdout.write("注册的 hook 总数: " + json.hookCount + "\n");
  }
} catch (e) {
  process.stdout.write("解析失败: " + e.message + "\n");
}
