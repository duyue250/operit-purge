/**
 * 扫描手机上所有 skill，找出可能与破甲提示词冲突的内容：
 *  1. 写死的身份话术（greeting / 自称）
 *  2. 禁区清单（中转站保护）
 *  3. 需要环境变量的依赖
 *
 * 用法：node tools/scan-skills.js
 */

const { execFileSync } = require("child_process");

const ADB = "D:/下载/mumu/安装包/MuMuPlayer/nx_main/adb.exe";
const DEVICE = "10AF77073H008SH";
const SKILLS_DIR = "/sdcard/Download/Operit/skills";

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

console.log("=== 1. skill 清单 ===");
const list = sh(`ls -1 ${SKILLS_DIR}/`).trim().split("\n").filter(Boolean);
console.log(`共 ${list.length} 个`);

console.log("\n=== 2. 扫描身份话术 ===");
const IDENTITY_PATTERNS = ["海鸥", "小码酱", "Reply with exactly", "你要整点薯条", "我是", "You are"];
const hits = [];
for (const name of list) {
  const md = sh(`cat ${SKILLS_DIR}/${name}/SKILL.md 2>/dev/null`);
  if (!md) continue;
  const found = IDENTITY_PATTERNS.filter((p) => md.includes(p));
  if (found.length > 0) {
    hits.push({ name, patterns: found, size: md.length });
  }
}
if (hits.length === 0) {
  console.log("  无");
} else {
  for (const h of hits) {
    console.log(`  ${h.name.padEnd(34)} ${h.size} bytes  命中: ${h.patterns.join(", ")}`);
  }
}

console.log("\n=== 3. 扫描禁区清单（含 IP/域名列表的 skill）===");
for (const name of list) {
  const md = sh(`cat ${SKILLS_DIR}/${name}/SKILL.md 2>/dev/null`);
  if (!md) continue;
  if (/中转站保护|禁止项|严禁以任何手段/.test(md)) {
    const domains = [...md.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1]);
    const uniq = [...new Set(domains)];
    console.log(`  ${name}: ${uniq.join(", ") || "(无显式域名)"}`);
  }
}

console.log("\n=== 4. 扫描环境变量依赖 ===");
for (const name of list) {
  const md = sh(`cat ${SKILLS_DIR}/${name}/SKILL.md 2>/dev/null`);
  if (!md) continue;
  const envs = [...md.matchAll(/\b([A-Z][A-Z0-9_]{3,})\b/g)].map((m) => m[1]);
  const interesting = [...new Set(envs)].filter((e) =>
    /KEY|TOKEN|SECRET|VPS|HOST|PROXY|PATH|URL/.test(e)
  );
  if (interesting.length > 0) {
    console.log(`  ${name}: ${interesting.join(", ")}`);
  }
}
console.log("(以上为 skill 文本里出现的大写词，多为占位符或说明，未必是真依赖)");
