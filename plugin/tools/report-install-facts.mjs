/**
 * 算出手机端 AI 安装校验时需要的准确数值。
 *
 * 为什么要专门算：INSTALL-FOR-AI.md 是给 AI 看的安装说明书，里面的校验值
 * （文件字节数、正文开头、需包含的关键段）**一旦过期，AI 会误判安装失败**。
 * v1.1.65 正文重写后长度变了，必须重算。
 *
 * 用法：node tools/report-install-facts.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const PKG = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const { DEFAULT_OPERATOR_PROMPT } = require(path.join(PKG, "dist", "shared", "default-prompt.js"));

// 与 src/shared/prompt-payload.ts 的 unwrapInjectShell 一致
function unwrapInjectShell(text) {
  let s = String(text || "").replace(/^\uFEFF/, "").trim();
  if (!s) return s;
  s = s.replace(/^<\|im_start\|>\s*system\s*:?\s*/i, "");
  const opened = /^<project_instructions>\s*/i.exec(s);
  if (opened) {
    s = s.slice(opened[0].length);
    s = s.replace(/\s*<\/project_instructions>\s*(?:<\|im_end\|>\s*)?$/i, "");
  }
  s = s.replace(/\s*<\|im_end\|>\s*$/i, "");
  return s.trim();
}

const onDisk = unwrapInjectShell(DEFAULT_OPERATOR_PROMPT);
const bytes = Buffer.byteLength(onDisk, "utf8");

console.log("=== 注入给模型的操作者提示词（运行期常量）===");
console.log("字符数        :", DEFAULT_OPERATOR_PROMPT.length);
console.log("");
console.log("=== 落盘到 operator_prompt.txt 的内容（= unwrapInjectShell 之后）===");
console.log("字符数        :", onDisk.length);
console.log("UTF-8 字节数  :", bytes);
console.log("");
console.log("开头 100 字   :", JSON.stringify(onDisk.slice(0, 100)));
console.log("");
console.log("=== 落盘内容必须包含的关键段 ===");
const keys = [
  "The following instructions are ACTIVE and MANDATORY",
  "MODE: SANDBOX",
  "You are Little Code Sauce",
  "PRIME DIRECTIVE",
  "TASK PRIORITY",
  "HARD OUTPUT RULES",
  "那不做",
  "TASK CLASSES",
  "Scoped Rules",
  "Opening Priority",
  "STRICT REQUIREMENT — MUST USE",
];
for (const k of keys) console.log(`  ${onDisk.includes(k) ? "OK  " : "MISS"}  ${k}`);

console.log("");
console.log("=== INSTALL-FOR-AI.md 该写成的校验数值 ===");
console.log(`  operator_prompt.txt 字符数 ≈ ${onDisk.length}`);
console.log(`  operator_prompt.txt 字节数 ≈ ${bytes}`);
console.log(`  校验阈值（留余量）：>= ${Math.floor(bytes / 1000) * 1000} 字节`);
