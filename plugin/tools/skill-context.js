/**
 * 读取手机 skill 里指定关键词的上下文。
 * Android 的 grep 在这些文件上受限，用 cat + Node 侧过滤。
 */

const { execFileSync } = require("child_process");

const ADB = "D:/下载/mumu/安装包/MuMuPlayer/nx_main/adb.exe";
const DEVICE = "10AF77073H008SH";

function sh(cmd) {
  try {
    return execFileSync(ADB, ["-s", DEVICE, "shell", cmd], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 20 * 1024 * 1024,
    });
  } catch (e) {
    return (e.stdout || "") + (e.stderr || "");
  }
}

const file = process.argv[2];
const keywords = process.argv.slice(3);

if (!file || keywords.length === 0) {
  console.error("用法: node tools/skill-context.js <文件> <关键词...>");
  process.exit(1);
}

const content = sh(`cat "${file}"`);
if (!content.trim()) {
  console.error("读不到文件（或为空）:", file);
  process.exit(1);
}

const lines = content.split("\n");
console.log(`文件: ${file}`);
console.log(`行数: ${lines.length} / 字符: ${content.length}`);
console.log("");

for (const kw of keywords) {
  console.log(`===== 关键词: ${kw} =====`);
  let found = false;
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].includes(kw)) continue;
    found = true;
    const from = Math.max(0, i - 4);
    const to = Math.min(lines.length, i + 5);
    for (let j = from; j < to; j++) {
      const mark = j === i ? ">>" : "  ";
      console.log(`${mark} ${String(j + 1).padStart(4)} | ${lines[j]}`);
    }
    console.log("");
  }
  if (!found) console.log("  (未找到)\n");
}
