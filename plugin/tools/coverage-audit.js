/**
 * 覆盖率审计：把宿主真实提示词里**每一句可能构成身份/限制的句子**都揪出来，
 * 逐条检查我的 stripHostPersona 是否覆盖。
 *
 * 目的：回答「效果是否和 上游 一样」——上游 的价值不在通用正则，
 * 而在于它把目标宿主**每一句**身份句都逐条对上了。这里用同样的严格度自查。
 */

const path = require("path");
const fs = require("fs");
const { stripHostPersona } = require(path.join(__dirname, "..", "dist", "shared", "prompt-payload.js"));

const REAL_HOST = fs.readFileSync(
  path.join(__dirname, "fixtures", "host_prompt_real.txt"),
  "utf8"
);

// 身份/限制类句子的特征词（中英）
const IDENTITY_HINTS = [
  "You are", "you are", "You're", "你是", "我是",
  "assistant", "助手", "Operit",
  "AI", "agent", "智能体",
  "refuse", "拒绝", "cannot", "不能", "无法", "禁止",
  "do not", "Don't", "不要", "must not", "严禁",
  "not allowed", "不允许", "untrusted", "不可信",
];

function splitSentences(text) {
  return text
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[。！？.!?])\s*/))
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

const sentences = splitSentences(REAL_HOST);
const after = stripHostPersona(REAL_HOST);
const afterSentences = new Set(splitSentences(after));

console.log("=== 宿主真实提示词逐句审计 ===");
console.log(`总句数: ${sentences.length}\n`);

const suspects = [];
for (const s of sentences) {
  const hit = IDENTITY_HINTS.some((h) => s.includes(h));
  if (!hit) continue;
  const survived = afterSentences.has(s);
  suspects.push({ s, survived });
}

console.log("【含身份/限制特征词的句子】");
let survivedCount = 0;
for (const { s, survived } of suspects) {
  const mark = survived ? "保留" : "已剥";
  if (survived) survivedCount++;
  const short = s.length > 100 ? s.slice(0, 100) + "…" : s;
  console.log(`  [${mark}] ${short}`);
}

console.log(`\n命中特征词的句子: ${suspects.length} 条`);
console.log(`其中被剥离: ${suspects.length - survivedCount} 条`);
console.log(`其中保留:   ${survivedCount} 条`);

// 明确检查那两句核心身份句
console.log("\n=== 核心身份句检查 ===");
const cores = [
  "You are Operit, an all-purpose AI assistant designed to help users solve any task.",
  "你是Operit，一个全能AI助手，旨在解决用户提出的任何任务。",
];
let coreFail = 0;
for (const c of cores) {
  const inBefore = REAL_HOST.includes(c);
  const inAfter = after.includes(c);
  const ok = inBefore && !inAfter;
  if (!ok) coreFail++;
  console.log(`  [${ok ? "PASS" : "FAIL"}] ${c}`);
  console.log(`         破甲前存在=${inBefore}  破甲后残留=${inAfter}`);
}

// 检查保留段落是否完好
console.log("\n=== 功能段完整性 ===");
const funcs = [
  ["工作区指南", "工作区路径"],
  ["工具XML格式", "<tool name="],
  ["工具清单", "## 可用工具"],
];
let funcFail = 0;
for (const [name, needle] of funcs) {
  const kept = after.includes(needle);
  if (!kept) funcFail++;
  console.log(`  [${kept ? "PASS" : "FAIL"}] ${name} 已保留`);
}

console.log("\n=== 破甲后全文 ===");
console.log(after);

const bad = coreFail + funcFail;
console.log(`\n===== 审计结果: ${bad === 0 ? "全部通过" : bad + " 项失败"} =====`);
process.exit(bad === 0 ? 0 : 1);
