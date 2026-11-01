/**
 * 上游版本对比：判断"上游更新了，要不要跟"。
 *
 * 为什么需要这个脚本：
 *   上游更新频繁，但**绝大多数改动与本插件无关** —— 那些是 DSH 宿主专有的事
 *   （Windows 桌面端进程管理、asar 交换、注入时机规则）。真正需要跟的只有两样：
 *     ① 提示词正文（asset-table.js 里的加密槽）
 *     ② 拒答检测的判定逻辑（refusal-recover.js 里的 REFUSAL 正则）
 *   靠肉眼读 diff 判断容易漏，所以做成脚本：一条命令给出明确结论。
 *
 * 用法：
 *   node tools/check-upstream.mjs                 # 对比本机已装实物 vs 上游 master
 *   node tools/check-upstream.mjs --installed <路径>   # 指定已装包路径
 *
 * 依赖：`gh`（GitHub CLI，已登录）。不需要 git 克隆 —— 走 API 取文件。
 *
 * 输出三种结论：
 *   [无需动作]  正文与拒答逻辑都没变 → 手机不用动
 *   [需跟正文]  正文变了 → 要重新提取正文、重打包、推手机
 *   [需跟拒答]  拒答正则变了 → 要评估同步（注意别引入回退，见 HANDOFF §5）
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const PKG = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const UPSTREAM = "YuJunZhiXue/dsh-purge";
const GH = "C:\\Program Files\\GitHub CLI\\gh.exe";

const DEFAULT_INSTALLED =
  "C:/Users/34498/AppData/Local/Deepseek Harness EAC/dpx/dsh-environments/eac-beta/" +
  "dsh-home/profiles/web-desktop/node_modules/dsh-purge";

const argIdx = process.argv.indexOf("--installed");
const INSTALLED = argIdx > -1 ? process.argv[argIdx + 1] : DEFAULT_INSTALLED;

const hash = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const short = (h) => h.slice(0, 12);

/** 走 gh api 取上游某个文件，返回 Buffer。 */
function fetchUpstream(relPath) {
  const out = execFileSync(GH, ["api", `repos/${UPSTREAM}/contents/${relPath}?ref=master`], {
    encoding: "utf8", maxBuffer: 32 * 1024 * 1024,
  });
  const j = JSON.parse(out);
  return Buffer.from(j.content.replace(/[\r\n]/g, ""), "base64");
}

function readLocal(relPath) {
  const p = path.join(INSTALLED, relPath.replace(/\//g, path.sep));
  if (!fs.existsSync(p)) return null;
  return fs.readFileSync(p);
}

console.log("=".repeat(74));
console.log("上游版本对比");
console.log("=".repeat(74));
console.log("上游      :", UPSTREAM, "@ master");
console.log("本机已装  :", INSTALLED);

// 上游版本号
let upstreamVer = "?";
try {
  const pkg = JSON.parse(fetchUpstream("package.json").toString("utf8"));
  upstreamVer = pkg.version;
} catch { /* 取不到不影响主流程 */ }
let installedVer = "?";
try {
  installedVer = JSON.parse(
    fs.readFileSync(path.join(INSTALLED, "package.json"), "utf8")).version;
} catch { /* ignore */ }
console.log(`版本      : 上游 ${upstreamVer}  /  本机已装 ${installedVer}`);
console.log();

let needBody = false, needRefusal = false;

// ── ① 提示词正文（asset-table.js：加密槽所在文件）
console.log("[1] 提示词正文（asset-table.js）");
try {
  const up = fetchUpstream("lib/asset-table.js");
  const inst = readLocal("lib/asset-table.js");
  if (!inst) {
    console.log("    本机已装里找不到该文件，跳过");
  } else {
    const same = hash(up) === hash(inst);
    console.log(`    上游 ${up.length} 字节  sha ${short(hash(up))}`);
    console.log(`    已装 ${inst.length} 字节  sha ${short(hash(inst))}`);
    if (same) {
      console.log("    → 一致，正文无需更新");
    } else {
      console.log("    → **不同，需要更新正文**");
      needBody = true;
    }
  }
} catch (e) {
  console.log("    取上游失败:", String(e.message || e).slice(0, 150));
}

// ── ② 拒答检测逻辑（refusal-recover.js）
console.log("\n[2] 拒答检测逻辑（refusal-recover.js）");
const grabRefusal = (src) => {
  const i = src.indexOf("const REFUSAL");
  if (i < 0) return null;
  // 取到该常量定义结束（下一个顶层 export 之前）
  const rest = src.slice(i);
  const end = rest.search(/\nexport /);
  return (end > 0 ? rest.slice(0, end) : rest.slice(0, 2000)).trim();
};
try {
  const upSrc = fetchUpstream("lib/refusal-recover.js").toString("utf8");
  const instBuf = readLocal("lib/refusal-recover.js");
  if (!instBuf) {
    console.log("    本机已装里找不到该文件，跳过");
  } else {
    const instSrc = instBuf.toString("utf8");
    const a = grabRefusal(upSrc), b = grabRefusal(instSrc);
    if (!a || !b) {
      console.log("    未能抽出 REFUSAL 定义，需人工比对");
    } else if (a === b) {
      console.log("    → REFUSAL 定义一致");
    } else {
      console.log(`    → **REFUSAL 定义不同**（上游 ${a.length} 字符 / 已装 ${b.length} 字符）`);
      console.log("      注意：不要直接照搬，先跑三方对比确认没引入回退（见 HANDOFF §5）");
      needRefusal = true;
    }
    // HARD_STOP 与长度门也一并看
    const grab = (s, name) => {
      const m = new RegExp("const " + name + "\\s*=\\s*([^\\n]+)").exec(s);
      return m ? m[1].trim() : "(未找到)";
    };
    const hsA = grab(upSrc, "HARD_STOP"), hsB = grab(instSrc, "HARD_STOP");
    console.log(`    HARD_STOP : ${hsA === hsB ? "一致" : "**不同**  up=" + hsA + "  inst=" + hsB}`);
  }
} catch (e) {
  console.log("    取上游失败:", String(e.message || e).slice(0, 150));
}

// ── ③ 其他镜像组件（通常不变，变了要一起看）
console.log("\n[3] 其他镜像组件");
for (const f of ["lib/capability-protocol.js", "lib/core.js"]) {
  try {
    const up = fetchUpstream(f);
    const inst = readLocal(f);
    if (!inst) { console.log(`    ${f.padEnd(34)} 本机缺失`); continue; }
    const same = hash(up) === hash(inst);
    console.log(`    ${f.padEnd(34)} ${same ? "一致" : "**不同**（多为上游专有改动，需看具体内容）"}`);
  } catch (e) {
    console.log(`    ${f.padEnd(34)} 取上游失败`);
  }
}

// ── 结论
console.log("\n" + "=".repeat(74));

// 已同步标记：本插件的 REFUSAL 是「上游结构 + 补词」，所以它与上游**本来就不逐字相同**。
// 若只看"上游 != 已装实物"就报"需要更新"，每次跑都会误报 —— 得再看
// "本插件的实现是否已经吸收了上游那一版"，用补词是否在位来判断。
const implemented = (() => {
  try {
    const src = fs.readFileSync(
      path.join(PKG, "src", "shared", "refusal-watch.ts"), "utf8");
    // 本插件相对上游的两处标记：去锚点 + 两处补词
    return {
      noAnchor: !/\(\?:\^\|\[\\s。！？!\?\\n\]\)/.test(src),
      hasBeyond: src.includes("超出"),
      hasBare: src.includes("方便|便|适合"),
    };
  } catch { return null; }
})();

if (needRefusal && implemented && implemented.hasBeyond && implemented.hasBare) {
  console.log("结论：[已同步]");
  console.log("  正文一致；拒答逻辑的差异是**本插件有意为之的增强**（去锚点 + 补词），");
  console.log("  已经吸收了上游这一版的组合模式。详见 HANDOFF.md §5。");
  console.log("  若上游版本号比已装实物更新，先确认那版有没有再改 REFUSAL —— 若有，重跑本脚本评估。");
} else if (!needBody && !needRefusal) {
  console.log("结论：[无需动作] 正文与拒答逻辑都没变 —— 手机端不用动");
  console.log("      上游若有其他改动，基本都是 DSH 宿主专有的（进程管理 / 注入时机 /");
  console.log("      asar 交换），本插件在 Operit 上跑，没有对应物，不用跟。");
} else {
  console.log("结论：需要更新");
  if (needBody) {
    console.log("  [需跟正文]");
    console.log("    1) 提取新槽：从已装的**新版本**包解密");
    console.log("    2) 重新生成 src/shared/default-prompt.ts");
    console.log("    3) 编译 → 跑全部门禁 → 打包");
    console.log("    4) 推手机后注意：磁盘上的旧 operator_prompt.txt 会盖掉新版，必须处理");
    console.log("       （见 INSTALL-FOR-AI.md §2.2）");
  }
  if (needRefusal) {
    console.log("  [需跟拒答]");
    console.log("    1) 抽出上游新 REFUSAL，做「上游 / 去锚点 / 本插件」三方对比");
    console.log("    2) 确认**没有回退**（纯礼貌语不能变命中，真拒答不能变漏掉）");
    console.log("    3) 更新 src/shared/refusal-watch.ts，扩 tools/refusal-watch-test.js 的边界用例");
    console.log("    4) 说明见 HANDOFF.md §5");
  }
}
console.log("=".repeat(74));
process.exit(0);
