/**
 * 同步文档里的产物指纹（字节数 / 字符数）。
 *
 * 为什么要有这个脚本：
 *   产物每次重新打包，字节数都会变（注释增删、代码微调都会影响）。
 *   文档里硬编码这些数字就会过期，而过期的数字**会误导 AI**：
 *   INSTALL-FOR-AI.md 让 AI 按字节数判断"装对了没"，
 *   数字过期时 AI 会误判成"安装失败"，然后去查根本不存在的问题。
 *
 *   实测踩过：文档写 43895，实际产物已是 44062。
 *
 * 用法：node tools/sync-doc-facts.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const PKG = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const TOOLPKG = path.join(PKG, "..", "operit-purge.toolpkg");

// ── 从产物与源码现算真实指纹，不硬编码
const { DEFAULT_OPERATOR_PROMPT } = require(path.join(PKG, "dist", "shared", "default-prompt.js"));

function unwrapInjectShell(text) {
  let s = String(text || "").replace(/^\uFEFF/, "").trim();
  if (!s) return s;
  s = s.replace(/^<\|im_start\|>\s*system\s*:?\s*/i, "");
  const opened = /^<project_instructions>\s*/i.exec(s);
  if (opened) {
    s = s.slice(opened[0].length);
    s = s.replace(/\s*<\/project_instructions>\s*(?:\<\|im_end\|\>\s*)?$/i, "");
  }
  s = s.replace(/\s*<\|im_end\|>\s*$/i, "");
  return s.trim();
}

const prompt = unwrapInjectShell(DEFAULT_OPERATOR_PROMPT);
const FACTS = {
  pkgBytes: fs.statSync(TOOLPKG).size,          // .toolpkg 字节数
  promptChars: prompt.length,                    // 落盘字符数
  promptBytes: Buffer.byteLength(prompt, "utf8"),// 落盘字节数
};

console.log("真实指纹：");
console.log("  .toolpkg 字节数      :", FACTS.pkgBytes);
console.log("  operator_prompt 字符 :", FACTS.promptChars);
console.log("  operator_prompt 字节 :", FACTS.promptBytes);

// ── 要更新的文档
const FILES = ["INSTALL-FOR-AI.md", "HANDOFF.md", "README.md"];

// 旧值集合（从各文档里扫出来，逐一替换）
const KNOWN_STALE_BYTES = [43895, 43321, 41932, 44062];
const KNOWN_STALE_CHARS = [27461, 29148, 25971, 28252];

for (const rel of FILES) {
  const p = path.join(PKG, rel);
  if (!fs.existsSync(p)) { console.log(`  (跳过 ${rel}，不存在)`); continue; }

  let text = fs.readFileSync(p, "utf8");
  const before = text;
  let hits = 0;

  // 产物字节数
  for (const v of KNOWN_STALE_BYTES) {
    const re = new RegExp(String(v), "g");
    const n = (text.match(re) || []).length;
    if (n && v !== FACTS.pkgBytes) {
      text = text.replace(re, String(FACTS.pkgBytes));
      hits += n;
    }
  }
  // 提示词字符数（只替换明确的"29148 字符"这类表述，避免误伤别的数字）
  for (const v of KNOWN_STALE_CHARS) {
    if (v === FACTS.promptChars) continue;
    const re = new RegExp(`(\\D)${v}(\\s*(?:字|chars|字符))`, "g");
    const n = (text.match(re) || []).length;
    if (n) {
      text = text.replace(re, `$1${FACTS.promptChars}$2`);
      hits += n;
    }
  }

  if (text !== before) {
    fs.writeFileSync(p, text, "utf8");
    console.log(`  [${rel}] 替换 ${hits} 处`);
  } else {
    console.log(`  [${rel}] 已是最新`);
  }
}

console.log();
console.log("完成。");
