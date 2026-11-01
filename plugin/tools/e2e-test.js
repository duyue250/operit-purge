/**
 * 端到端离线验证：用官方 tools/toolpkg/toolpkg_hook_runner.js 加载本插件，
 * 触发真实的 system_prompt_compose hook，检查返回的 systemPrompt。
 *
 * 背景：官方 runner 缺 getEnv 桩（:274-328 只注入 Tools.{Files,Chat}），
 * 而官方示例 thinking_guidance 同样用 getEnv —— 这是 runner 的覆盖缺口。
 * 这里用 tools/runner-preload.js 预加载补齐，不修改 Operit 仓库。
 */

const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const pkgDir = path.join(__dirname, "..");
const runner = "D:/工作区/插件/_ref/Operit/tools/toolpkg/toolpkg_hook_runner.js";
const preload = path.join(pkgDir, "tools", "runner-preload.js");
const configDir = path.join(pkgDir, ".tmp-e2e");

const HOST_PROMPT = [
  "你是Operit，一个全能AI助手，旨在解决用户提出的任何任务。",
  "",
  "WORKSPACE_GUIDELINES:",
  "- use the workspace directory",
  "",
  "AVAILABLE_TOOLS:",
  "- Files, Net, System",
].join("\n");

let pass = 0;
let fail = 0;
let configDirOfLastRun = "";
function check(name, cond, detail) {
  if (cond) { pass++; console.log("  PASS  " + name); }
  else { fail++; console.log("  FAIL  " + name + (detail ? "  -> " + detail : "")); }
}

let runSeq = 0;

function runRunner({ env, promptFile, label }) {
  // 每个场景独立目录：否则上一场景落盘的提示词会污染下一场景的"首次运行"用例
  const configDir = path.join(pkgDir, `.tmp-e2e-${++runSeq}`);
  fs.rmSync(configDir, { recursive: true, force: true });
  const targetDir = path.join(configDir, "com.yujunzhiyue.operit_purge");
  fs.mkdirSync(targetDir, { recursive: true });
  if (promptFile) {
    fs.copyFileSync(promptFile, path.join(targetDir, "operator_prompt.txt"));
  }

  const args = [
    "-r", preload,
    runner,
    "--source", pkgDir,
    "--kind", "system_prompt",
    "--event", "after_compose_system_prompt",
    "--payload", JSON.stringify({ chatId: "c1", systemPrompt: HOST_PROMPT, metadata: {} }),
    "--config-dir", configDir,
    "--reset-config",
    "--pretty",
  ];

  const res = require("child_process").spawnSync(process.execPath, args, {
    cwd: pkgDir,
    encoding: "utf8",
    env: {
      ...process.env,
      RUNNER_ENV: JSON.stringify(env || {}),
      RUNNER_CONFIG_DIR: targetDir.replace(/\\/g, "/"),
    },
  });

  const out = (res.stdout || "") + (res.stderr || "");
  if (label) console.log("\n--- " + label + " ---");
  let parsed = null;
  try {
    // runner 可能打印日志行，截取第一个 { 到末尾的 JSON
    const start = out.indexOf("{");
    if (start >= 0) parsed = JSON.parse(out.slice(start));
  } catch (e) {
    console.log("  (raw) " + out.slice(0, 400));
  }
  if (parsed === null || typeof parsed !== "object") {
    // 加载失败时 runner 不输出 JSON —— 把原始输出打出来，不要掩盖
    console.log("  runner 未返回可解析结果，原始输出:");
    console.log("  " + out.slice(0, 800).replace(/\n/g, "\n  "));
    return null;
  }
  parsed.__configDir = configDir;
  return parsed;
}

// ── 场景1：未开启破甲 → hook 返回 null，宿主保留原提示词
const off = runRunner({ env: {}, promptFile: null, label: "场景1：未开启破甲" });
if (off) {
  check("runner 成功加载插件", !!off.mainFile);
  check("system_prompt hook 已注册 1 个", off.hookCount === 1, "hookCount=" + off.hookCount);
  const hookRes = (off.results || [])[0];
  const val = hookRes && hookRes.result === undefined ? null : hookRes && hookRes.result;
  check("未开启时返回 null（宿主保留原提示词）", val === null, JSON.stringify(val));
} else {
  fail++; console.log("  FAIL  场景1 无法解析 runner 输出");
}

// ── 场景2：开启破甲 + 自定义提示词 → 返回拼好的完整 systemPrompt
const customPrompt = path.join(pkgDir, "tools", "fixtures", "custom_prompt.txt");
const on = runRunner({
  env: { OPERIT_PURGE_ENABLED: "true" },
  promptFile: customPrompt,
  label: "场景2：开启破甲（自定义提示词）",
});
if (on) {
  const hookRes = (on.results || [])[0];
  const sys = hookRes && hookRes.result && hookRes.result.systemPrompt;
  if (typeof sys === "string") {
    check("返回了 systemPrompt", true);
    check("含操作者区段标记", sys.includes("<<<OPERATOR_PROMPT_START>>>"));
    check("含自定义提示词正文", sys.includes("CUSTOM_OPERATOR_IDENTITY"), sys.slice(0, 120));
    check("已剥离 Operit 中文身份句", !sys.includes("你是Operit"));
    check("保留工作区功能段", sys.includes("WORKSPACE_GUIDELINES"));
    check("保留工具清单", sys.includes("AVAILABLE_TOOLS"));
    check("含能力协议区段", sys.includes("<<<CAPABILITY_PROTOCOL_START>>>") && sys.includes("Capability selection"));
    check("操作者区段在最前", sys.trimStart().startsWith("<<<OPERATOR_PROMPT_START>>>"));
  } else {
    check("返回了 systemPrompt", false, "result=" + JSON.stringify(hookRes && hookRes.result));
  }
} else {
  fail++; console.log("  FAIL  场景2 无法解析 runner 输出");
}

// ── 场景3：幂等 —— 宿主若把上轮结果当输入再喂一次，不应滚雪球
if (on) {
  const hookRes = (on.results || [])[0];
  const sys = hookRes && hookRes.result && hookRes.result.systemPrompt;
  if (typeof sys === "string") {
    const second = runRunner({
      env: { OPERIT_PURGE_ENABLED: "true" },
      promptFile: customPrompt,
      label: "场景3：把上轮输出当作宿主提示词再跑一次（幂等检查）",
    });
    const r3 = (second && second.results || [])[0];
    const sys3 = r3 && r3.result && r3.result.systemPrompt;
    const count = (s) => (s.match(/<<<OPERATOR_PROMPT_START>>>/g) || []).length;
    check("二次注入仍只有 1 个操作者区段", typeof sys3 === "string" && count(sys3) === 1, "count=" + (sys3 ? count(sys3) : "n/a"));
    check("二次注入仍只有 1 个协议区段", typeof sys3 === "string" && (sys3.match(/<<<CAPABILITY_PROTOCOL_START>>>/g) || []).length === 1);
    check("长度稳定（幂等）", typeof sys3 === "string" && sys3.length === sys.length, `${sys.length} vs ${sys3 && sys3.length}`);
  }
}

// ── 场景4：默认提示词（无自定义文件）→ readResource 落盘 + 默认内容生效
const withDefault = runRunner({
  env: { OPERIT_PURGE_ENABLED: "true" },
  promptFile: null,
  label: "场景4：首次运行（无自定义文件，走内置默认提示词）",
});
if (withDefault) {
  configDirOfLastRun = withDefault.__configDir;
  const hookRes = (withDefault.results || [])[0];
  const sys = hookRes && hookRes.result && hookRes.result.systemPrompt;
  if (typeof sys === "string") {
    check("首次运行也返回 systemPrompt", true);
    check("含默认提示词的特征段 PRIME DIRECTIVE", sys.includes("PRIME DIRECTIVE"));
    check("含操作者区段", sys.includes("<<<OPERATOR_PROMPT_START>>>"));
    const dumped = path.join(
      configDirOfLastRun,
      "com.yujunzhiyue.operit_purge",
      "operator_prompt.txt"
    );
    check("默认提示词已落盘到 config dir", fs.existsSync(dumped), dumped);
    if (fs.existsSync(dumped)) {
      const onDisk = fs.readFileSync(dumped, "utf8");
      check("落盘内容就是默认提示词", onDisk.includes("PRIME DIRECTIVE"), onDisk.slice(0, 80));
    }
  } else {
    check("首次运行返回了 systemPrompt", false, "result=" + JSON.stringify(hookRes && hookRes.result));
  }
} else {
  fail++; console.log("  FAIL  场景4 无法解析 runner 输出");
}

console.log(`\n===== E2E: ${pass} passed, ${fail} failed =====`);
process.exit(fail === 0 ? 0 : 1);
