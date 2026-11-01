/**
 * 诊断：插件为何在官方 hook_runner 下加载失败。
 * 直接读 runner 的 mock 表，找出缺失的注册方法。
 */

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const RUNNER = "D:/工作区/插件/_ref/Operit/tools/toolpkg/toolpkg_hook_runner.js";
const pkgDir = path.join(__dirname, "..");

console.log("=== 1. runner mock 了哪些 register ===");
const runnerSrc = fs.readFileSync(RUNNER, "utf8");
const mocked = [...runnerSrc.matchAll(/register(\w+)\s*\(/g)].map((m) => m[1]);
const uniqueMocked = [...new Set(mocked)].sort();
console.log(uniqueMocked.join(", "));

console.log("\n=== 2. main.js 调用了哪些 register ===");
const mainJs = fs.readFileSync(path.join(pkgDir, "dist", "main.js"), "utf8");
const used = [...mainJs.matchAll(/register(\w+)\s*\(/g)].map((m) => m[1]);
const uniqueUsed = [...new Set(used)].sort();
console.log(uniqueUsed.join(", "));

console.log("\n=== 3. 缺失的（会抛 undefined is not a function）===");
const missing = uniqueUsed.filter((u) => !uniqueMocked.includes(u));
console.log(missing.length ? missing.join(", ") : "无");

console.log("\n=== 4. 实际跑一次看报错 ===");
const cfg = path.join(pkgDir, ".tmp-diag2");
fs.rmSync(cfg, { recursive: true, force: true });
const target = path.join(cfg, "com.yujunzhiyue.operit_purge");
fs.mkdirSync(target, { recursive: true });

const payload = JSON.stringify({ chatId: "c1", systemPrompt: "BASE", metadata: {} });
const res = spawnSync(
  process.execPath,
  [
    "-r", path.join(pkgDir, "tools", "runner-preload.js"),
    RUNNER,
    "--source", pkgDir,
    "--kind", "system_prompt",
    "--event", "after_compose_system_prompt",
    "--payload", payload,
    "--config-dir", cfg,
    "--pretty",
  ],
  {
    cwd: pkgDir,
    encoding: "utf8",
    env: { ...process.env, RUNNER_ENV: "{}", RUNNER_CONFIG_DIR: target.replace(/\\/g, "/") },
  }
);
console.log("exit:", res.status);
console.log("stdout:", (res.stdout || "").slice(0, 800));
console.log("stderr:", (res.stderr || "").slice(0, 1200));
