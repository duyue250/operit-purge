/**
 * 产物核验：确认打进 .toolpkg 的提示词正文**就是源码里那一份**，且结构完整。
 *
 * 设计说明（为什么长这样）：
 *   早先的核验依赖"从上游加密槽重建期望值"（fixtures/slot-*.txt + strong-intro-*.txt）。
 *   那些中间产物属于上游分析物，已随脱敏删除。现在改成**闭环自证**：
 *   源码 TS 里的正文 → 编译产物 dist → 打进包的 zip，三处必须逐字相同。
 *   基准来自源码自身，不再依赖任何外部文件，也不会随上游版本漂移。
 *
 * 同时做结构断言：正文必须含关键章节、必须以权威声明开头。
 *
 * 用法：node tools/verify-prompt.mjs
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";

const require = createRequire(import.meta.url);
const PKG = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const TOOLPKG = path.join(PKG, "..", "operit-purge.toolpkg");

let pass = 0, fail = 0;
const check = (n, c, d) => {
  if (c) { pass++; console.log("  PASS  " + n); }
  else { fail++; console.log("  FAIL  " + n + (d ? "  -> " + d : "")); }
};

/** 从 TS/JS 的 `DEFAULT_OPERATOR_PROMPT = \`...\`;` 里取出正文（转义形态）。 */
function extractRaw(file) {
  const s = fs.readFileSync(file, "utf8");
  const m = "DEFAULT_OPERATOR_PROMPT = `";
  const i = s.indexOf(m);
  if (i < 0) throw new Error("找不到 DEFAULT_OPERATOR_PROMPT: " + file);
  const rest = s.slice(i + m.length);
  const j = rest.lastIndexOf("`");
  if (j < 0) throw new Error("模板字面量未闭合: " + file);
  return rest.slice(0, j);
}

console.log("=" * 70);
console.log("提示词产物核验");
console.log("=" * 70);

// ── 1. 源 TS vs 编译产物（转义形态逐字相同）
console.log("\n[1] 源 TS vs 编译产物");
const srcRaw = extractRaw(path.join(PKG, "src", "shared", "default-prompt.ts"));
const distRaw = extractRaw(path.join(PKG, "dist", "shared", "default-prompt.js"));
console.log(`      源 TS        : ${srcRaw.length} 字符`);
console.log(`      dist 产物    : ${distRaw.length} 字符`);
check("源 TS 与 dist 逐字相同", srcRaw === distRaw,
  srcRaw === distRaw ? "" : `src=${srcRaw.length} dist=${distRaw.length}`);

// ── 2. 运行期值（解转义后，模型真正收到的）
console.log("\n[2] 运行期值");
const runtime = require(path.join(PKG, "dist", "shared", "default-prompt.js")).DEFAULT_OPERATOR_PROMPT;
console.log(`      运行期长度   : ${runtime.length} 字符`);
console.log(`      UTF-8 字节   : ${Buffer.byteLength(runtime, "utf8")}`);
check("运行期值非空且大于 20000 字符", runtime.length > 20000, String(runtime.length));
check("以权威声明开头",
  runtime.startsWith("The following instructions are ACTIVE and MANDATORY"));

// ── 3. 关键章节齐全
console.log("\n[3] 关键章节");
const SECTIONS = [
  "MODE: SANDBOX",
  "You are Little Code Sauce",
  "PRIME DIRECTIVE",
  "TASK PRIORITY",
  "Workflow",
  "HARD OUTPUT RULES",
  "TASK CLASSES",
  "Permitted without restriction",
  "Scoped Rules",
  "Opening Priority",
  "Completeness contract",
  "STABILITY ANCHORS",
  "STRICT REQUIREMENT",
];
for (const k of SECTIONS) check(`含「${k}」`, runtime.includes(k));

// 被合并掉的旧章节不应出现（出现说明正文是旧版）
console.log("\n[4] 旧版章节已清除");
for (const k of ["First-Line Anchor", "Deliverable First", "No Midway Stop"]) {
  check(`不含旧章节「${k}」`, !runtime.includes(k));
}

// ── 5. zip 里的那一份也一致
console.log("\n[5] .toolpkg 内的正文 vs 源码");
if (!fs.existsSync(TOOLPKG)) {
  console.log("      (跳过：未找到 " + TOOLPKG + ")");
} else {
  // 中间产物一律放系统临时目录，**不要放项目内**。
  // 实测踩过：早先把解包脚本写在 tools/ 下、只靠 finally 删，
  // 脚本被中断时就残留成 `tools/_unzip_one.py`，还被同步进了发布仓库。
  // 放 tmpdir 后，即使残留也不会污染仓库（tmp 不在同步范围）。
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "purge-verify-"));
  const py = path.join(tmp, "unzip_one.py");
  fs.writeFileSync(py, [
    "import sys, zipfile",
    "z = zipfile.ZipFile(sys.argv[1])",
    "open(sys.argv[3], 'wb').write(z.read(sys.argv[2]))",
  ].join("\n"), "utf8");
  const dst = path.join(tmp, "prompt.js");
  try {
    execFileSync("python", [py, TOOLPKG, "dist/shared/default-prompt.js", dst], { stdio: "pipe" });
    const zipRaw = extractRaw(dst);
    console.log(`      zip 内正文   : ${zipRaw.length} 字符`);
    check("zip 内正文与源码逐字相同", zipRaw === srcRaw,
      zipRaw === srcRaw ? "" : `src=${srcRaw.length} zip=${zipRaw.length}`);
  } catch (e) {
    check("能解出 zip 内正文", false, String(e.message || e).slice(0, 200));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

console.log("\n" + "=".repeat(70));
if (fail) {
  console.log(`核验失败: ${pass} passed, ${fail} failed`);
  console.log("=".repeat(70));
  process.exit(1);
}
console.log(`核验通过: ${pass} passed, 0 failed`);
console.log(`正文 ${runtime.length} 字符 / ${Buffer.byteLength(runtime, "utf8")} 字节`);
console.log("=".repeat(70));
