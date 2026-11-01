/**
 * 判断手机上那份 operator_prompt.txt 的**真实来源**，决定能否安全替换。
 *
 * 为什么不能用"重建期望值"来比（前一版脚本的错）：
 *   重建（STRONG_INTRO + 剥壳槽正文）依赖 strip/拼接细节，任何一处偏差都会
 *   得到错误基准 —— 实测重建出 27770 字，而权威产物是 27461 字，
 *   于是脚本对同一份文件同时报出"逐字一致"和"长度不符"两个矛盾结论。
 *
 * 正确做法：拿**实际发布过的产物**当基准。
 *   手机上装的 toolpkg 是仓库提交 f9c65d3 里那个（41932 字节），
 *   所以基准 = 该提交的 plugin/dist/shared/default-prompt.js 运行期值。
 *   这是唯一权威、可复现的对照物。
 *
 * 用法：
 *   node tools/check-phone-prompt.mjs <手机文件> <基准产物 default-prompt.js>
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const PKG = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const phonePath = process.argv[2];
const basePath = process.argv[3];
if (!phonePath || !basePath) {
  console.error("用法: node tools/check-phone-prompt.mjs <手机文件> <基准 default-prompt.js>");
  process.exit(2);
}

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

const actualRaw = fs.readFileSync(phonePath, "utf8");
const actual = unwrapInjectShell(actualRaw);

// 基准：某一版产物的运行期常量（再剥壳，与插件落盘时同一算法）
const base = unwrapInjectShell(require(basePath).DEFAULT_OPERATOR_PROMPT);

// 当前版（本地刚构建的）
const now = unwrapInjectShell(require(path.join(PKG, "dist/shared/default-prompt.js")).DEFAULT_OPERATOR_PROMPT);

const norm = (s) => s.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
const eq = (a, b) => norm(a) === norm(b);

console.log("手机文件           :", phonePath);
console.log("  字符数           :", actual.length, " 字节数:", Buffer.byteLength(actualRaw, "utf8"));
console.log("基准产物（旧版）    :", basePath);
console.log("  字符数           :", base.length);
console.log("当前产物（新版）    :", path.join(PKG, "dist/shared/default-prompt.js"));
console.log("  字符数           :", now.length);
console.log("");

console.log("=== 比对 ===");
console.log("  手机 == 旧版基准 :", eq(actual, base) ? "YES ✓（就是旧版自动副本）" : "NO");
console.log("  手机 == 新版产物 :", eq(actual, now) ? "YES（已经升级过）" : "NO");
console.log("");

const f = (k) => actual.includes(k);
console.log("=== 手机文件的版本指纹 ===");
console.log("  First-Line Anchor    (1.1.64) :", f("First-Line Anchor") ? "有" : "无");
console.log("  Deliverable First    (1.1.64) :", f("Deliverable First") ? "有" : "无");
console.log("  Blacklist            (1.1.64) :", f("Blacklist") ? "有" : "无");
console.log("  Opening Priority     (1.1.65) :", f("Opening Priority") ? "有" : "无");
console.log("  Completeness contract(1.1.65) :", f("Completeness contract") ? "有" : "无");
console.log("  那不做               (1.1.65) :", f("那不做") ? "有" : "无");
console.log("  i must refuse        (1.1.65) :", f("i must refuse") ? "有" : "无");
console.log("");

console.log("=== 判定 ===");
if (eq(actual, base)) {
  console.log("  原始旧版自动副本，**没被用户改过** → 可安全替换为新版。");
} else if (eq(actual, now)) {
  console.log("  已是当前新版，无需处理。");
} else {
  console.log("  与新旧两版都不一致 → **有人改过**。不要静默覆盖，先给用户看差异。");
  console.log("");
  console.log("  手机 开头 100 :", JSON.stringify(actual.slice(0, 100)));
  console.log("  旧版 开头 100 :", JSON.stringify(base.slice(0, 100)));
  console.log("  手机 结尾 100 :", JSON.stringify(actual.slice(-100)));
  console.log("  旧版 结尾 100 :", JSON.stringify(base.slice(-100)));
  // 找第一处差异
  const a = norm(actual), b = norm(base);
  let i = 0;
  const n = Math.min(a.length, b.length);
  while (i < n && a[i] === b[i]) i += 1;
  console.log("");
  console.log("  首处差异位置 :", i, "（手机长度", a.length, "基准长度", b.length, "）");
  console.log("    手机 :", JSON.stringify(a.slice(Math.max(0, i - 50), i + 50)));
  console.log("    基准 :", JSON.stringify(b.slice(Math.max(0, i - 50), i + 50)));
}
