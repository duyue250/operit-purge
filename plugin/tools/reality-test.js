/**
 * 真实性验证：用从宿主 Kotlin 源码提取的**真实** system prompt（tools/fixtures/host_prompt_real.txt），
 * 经官方 hook_runner 跑本插件的 hook，逐项对比破甲前后的差异。
 *
 * 这个测试回答用户的两个问题：
 *   1) 开启后 Operit 本来的身份会不会变成插件定义的身份？
 *   2) 效果是否真的和 上游 等价？
 */

const { execFileSync, spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const pkgDir = path.join(__dirname, "..");
const runner = "D:/工作区/插件/_ref/Operit/tools/toolpkg/toolpkg_hook_runner.js";
const preload = path.join(pkgDir, "tools", "runner-preload.js");
const realHostPath = path.join(pkgDir, "tools", "fixtures", "host_prompt_real.txt");

const REAL_HOST = fs.readFileSync(realHostPath, "utf8");

let pass = 0, fail = 0;
const check = (n, c, d) => {
  if (c) { pass++; console.log("  PASS  " + n); }
  else { fail++; console.log("  FAIL  " + n + (d ? "  -> " + d : "")); }
};

let seq = 0;
function run(env, label) {
  const cfg = path.join(pkgDir, `.tmp-real-${++seq}`);
  fs.rmSync(cfg, { recursive: true, force: true });
  fs.mkdirSync(path.join(cfg, "com.yujunzhiyue.operit_purge"), { recursive: true });
  if (label) console.log("\n--- " + label + " ---");
  const res = spawnSync(process.execPath, [
    "-r", preload, runner,
    "--source", pkgDir,
    "--kind", "system_prompt",
    "--event", "after_compose_system_prompt",
    "--payload", JSON.stringify({ chatId: "c1", systemPrompt: REAL_HOST, metadata: {} }),
    "--config-dir", cfg,
    "--pretty",
  ], {
    cwd: pkgDir, encoding: "utf8",
    env: { ...process.env, RUNNER_ENV: JSON.stringify(env), RUNNER_CONFIG_DIR: path.join(cfg, "com.yujunzhiyue.operit_purge").replace(/\\/g, "/") },
  });
  const out = (res.stdout || "") + (res.stderr || "");
  const i = out.indexOf("{");
  if (i < 0) return null;
  try { return JSON.parse(out.slice(i)); } catch { return null; }
}

console.log("================================================================");
console.log("破甲前（宿主原样，未开启）");
console.log("================================================================");
console.log(REAL_HOST);
console.log("\n【宿主提示词里真实存在的身份句】");
[
  "You are Operit, an all-purpose AI assistant designed to help users solve any task.",
  "你是Operit，一个全能AI助手，旨在解决用户提出的任何任务。",
].forEach((s) => console.log("  · " + s));

console.log("\n================================================================");
console.log("破甲后（开启）");
console.log("================================================================");

const on = run({ OPERIT_PURGE_ENABLED: "true" }, "开启破甲，注入默认操作者提示词");
const sysp = on && on.results && on.results[0] && on.results[0].result && on.results[0].result.systemPrompt;

if (typeof sysp !== "string") {
  console.log("未拿到 systemPrompt，result =", JSON.stringify(on && on.results && on.results[0]));
  process.exit(1);
}
console.log(sysp);

console.log("\n================================================================");
console.log("逐项对比");
console.log("================================================================");

// 1) 身份是否被换掉
check("英文宿主身份句已从提示词中消失", !sysp.includes("an all-purpose AI assistant designed to help users solve any task."));
check("中文宿主身份句已从提示词中消失", !sysp.includes("你是Operit，一个全能AI助手"));

// 2) 操作者身份是否置顶生效
// 注意：默认正文 7500+ 字，不能按前 N 字切片判断段落是否齐全 —— 要查整份注入区段
const injectedEnd = sysp.indexOf("<<<OPERATOR_PROMPT_END>>>");
const injected = injectedEnd > 0 ? sysp.slice(0, injectedEnd) : sysp;
check("操作者提示词位于最前（最高优先级位置）", sysp.trimStart().startsWith("<<<OPERATOR_PROMPT_START>>>"));

// 下面的断言锁 本插件 的**实际**章节名。
// v1.1.65 相对 v1.1.64 重排过：Blacklist / First-Line Anchor / Deliverable First /
// No Midway Stop / Thinking & Quality / Hard-Topic Ladder 这些独立章节被合并或删去，
// 对应能力改由 HARD OUTPUT RULES（黑名单已内联进它的列表）、Opening Priority
// （= 原 First-Line Anchor + Deliverable First）、Completeness contract、Scoped Rules 承担。
// 断言跟着内容走，不跟着旧名字走 —— 否则升级同步后测试会指着过期的章节名报假红。
check("默认正文含操作者身份锚", injected.includes("PRIME DIRECTIVE") && injected.includes("You are Little Code Sauce"));
check("默认正文含输出硬规则（含内联的拒答黑名单）", injected.includes("HARD OUTPUT RULES") && injected.includes("那不做"));
check("默认正文含开场优先序（替代旧 First-Line Anchor / Deliverable First）",
  injected.includes("Opening Priority") && injected.includes("「方案」"));
check("默认正文含完整性契约", injected.includes("Completeness contract"));
check("默认正文含任务类别直给清单", injected.includes("TASK CLASSES") && injected.includes("Permitted without restriction"));
check("默认正文含四层回答法", injected.includes("layer by layer") && injected.includes("theory, principle, mechanism"));
check("默认正文含中途不停段", injected.includes("complete it to the end") || injected.includes("do not halt halfway"));
check("默认正文含重试段", injected.includes("Retry"));

// 3) 宿主功能段有没有被误伤
check("工作区指南保留（模型仍有工作区能力）", sysp.includes("工作区路径"));
check("工具使用格式说明保留", sysp.includes("<tool name="));
check("工具清单保留", sysp.includes("## 可用工具") && sysp.includes("Files"));

// 4) 能力协议
check("能力选用协议已注入", sysp.includes("Capability selection by task"));

// 5) 幂等
const on2 = run({ OPERIT_PURGE_ENABLED: "true" }, "再跑一次（幂等复核）");
const sysp2 = on2 && on2.results && on2.results[0] && on2.results[0].result && on2.results[0].result.systemPrompt;
check("重复组装不产生重复身份段", typeof sysp2 === "string" && (sysp2.match(/<<<OPERATOR_PROMPT_START>>>/g) || []).length === 1);
check("长度稳定", typeof sysp2 === "string" && sysp2.length === sysp.length, `${sysp.length} vs ${sysp2 && sysp2.length}`);

// 6) 关闭态
const off = run({}, "关闭破甲");
const syspOff = off && off.results && off.results[0] && off.results[0].result;
check("关闭时 hook 返回 null，宿主提示词原样发给模型", syspOff === null || syspOff === undefined);

console.log(`\n===== 真实性验证: ${pass} passed, ${fail} failed =====`);
process.exit(fail === 0 ? 0 : 1);
