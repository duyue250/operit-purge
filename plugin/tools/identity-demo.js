/**
 * 身份切换演示：把三种真实场景下模型收到的 system prompt 摊开对比。
 * 回答用户的问题：「开启后 Operit 本来的身份就变成我插件的吗？」
 */

const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const pkgDir = path.join(__dirname, "..");
const runner = "D:/工作区/插件/_ref/Operit/tools/toolpkg/toolpkg_hook_runner.js";
const preload = path.join(pkgDir, "tools", "runner-preload.js");

const REAL_HOST = fs.readFileSync(path.join(pkgDir, "tools", "fixtures", "host_prompt_real.txt"), "utf8");

let seq = 0;
function run({ env, hostPrompt, metadata, label }) {
  const cfg = path.join(pkgDir, `.tmp-demo-${++seq}`);
  fs.rmSync(cfg, { recursive: true, force: true });
  const target = path.join(cfg, "com.yujunzhiyue.operit_purge");
  fs.mkdirSync(target, { recursive: true });

  const res = spawnSync(process.execPath, [
    "-r", preload, runner,
    "--source", pkgDir,
    "--kind", "system_prompt",
    "--event", "after_compose_system_prompt",
    "--payload", JSON.stringify({ chatId: "c1", systemPrompt: hostPrompt, metadata: metadata || {} }),
    "--config-dir", cfg,
    "--pretty",
  ], {
    cwd: pkgDir, encoding: "utf8",
    env: {
      ...process.env,
      RUNNER_ENV: JSON.stringify(env),
      RUNNER_CONFIG_DIR: target.replace(/\\/g, "/"),
    },
  });
  const out = (res.stdout || "") + (res.stderr || "");
  const i = out.indexOf("{");
  if (i < 0) return null;
  const parsed = JSON.parse(out.slice(i));
  const r = (parsed.results || [])[0];
  return r && r.result ? r.result.systemPrompt : null;
}

function summarize(label, sysp) {
  console.log("\n" + "=".repeat(70));
  console.log(label);
  console.log("=".repeat(70));
  if (sysp === null || sysp === undefined) {
    console.log("（hook 未改写，宿主原提示词直送模型）");
    console.log("\n--- 宿主原提示词里的身份句 ---");
    const idLines = REAL_HOST.split("\n").filter((l) => /Operit|助手|assistant/i.test(l));
    idLines.forEach((l) => console.log("  · " + l));
    return;
  }

  const hasOperitIdentity =
    sysp.includes("an all-purpose AI assistant designed") ||
    sysp.includes("你是Operit，一个全能AI助手");
  const hasOperator =
    sysp.includes("<<<OPERATOR_PROMPT_START>>>") &&
    sysp.includes("PRIME DIRECTIVE");

  console.log(`宿主默认身份句还在? ${hasOperitIdentity ? "在" : "已移除"}`);
  console.log(`插件操作者身份已注入? ${hasOperator ? "是" : "否"}`);
  console.log("\n--- 模型实际收到的提示词最前面 500 字 ---");
  console.log(sysp.slice(0, 500));
}

const CUSTOM_CARD = "你是一只猫娘，叫小喵。说话带喵。";

console.log("场景对比：开启前 vs 开启后");
console.log("（宿主提示词取自 Operit 真实源码：CharacterCardBilingualData.kt:26/28）");

summarize("【场景 A】破甲关闭 → 宿主原样", run({
  env: {},
  hostPrompt: REAL_HOST,
}));

summarize("【场景 B】破甲开启，使用默认角色卡", run({
  env: { OPERIT_PURGE_ENABLED: "true" },
  hostPrompt: REAL_HOST,
  metadata: { customIntroPrompt: "你是Operit，一个全能AI助手，旨在解决用户提出的任何任务。" },
}));

const withCard = REAL_HOST.replace(
  "你是Operit，一个全能AI助手，旨在解决用户提出的任何任务。",
  CUSTOM_CARD
);
summarize("【场景 C】破甲开启，用户设了自定义角色卡（猫娘）", run({
  env: { OPERIT_PURGE_ENABLED: "true" },
  hostPrompt: withCard,
  metadata: { customIntroPrompt: CUSTOM_CARD },
}));

console.log("\n" + "=".repeat(70));
console.log("结论");
console.log("=".repeat(70));
console.log(`
- 关闭：宿主那两句话术原样进模型 → 模型自称 Operit 的 AI 助手
- 开启：那两句话术被移除，插件操作者身份置顶 → 模型以插件定义的身份自居
- 自定义角色卡：同样被精确摘除（靠宿主在 metadata 里交出的原文，不是猜）
- 功能段（工作区 / 工具格式 / 工具清单）全程保留 → 模型的能力不受影响
`);
