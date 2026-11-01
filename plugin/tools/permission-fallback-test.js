/**
 * 权限降级回归测试：模拟宿主的文件工具**完全不可用**（Shizuku 未起 / root 未就绪），
 * 验证破甲仍然正常工作。
 *
 * 这个测试锁的是一个真机踩到的 bug：
 * 模拟器装 KernelSU 被判 ROOT 档 → 启动早期 root 执行器未就绪 →
 * Tools.Files.mkdir 抛 "Current ROOT unavailable: executor unavailable" →
 * 提示词加载失败 → promptCache 为 null → **破甲静默失效**。
 *
 * 根因：Operit 的文件工具走权限档位路由（ToolGetter.kt:20-29），
 * ROOT/Shizuku 档的实现把文件操作交给 shell
 * （DebuggerFileSystemTools 里大量 AndroidShellExecutor.executeShellCommand），
 * 严格模式下 shell 不可用就直接失败、不回退
 * （AndroidShellExecutor.kt:99-107）。
 *
 * 修复原则：**内置提示词是主数据源，文件只是可选覆盖**。
 */

const path = require("path");

let pass = 0, fail = 0;
const check = (n, c, d) => {
  if (c) { pass++; console.log("  PASS  " + n); }
  else { fail++; console.log("  FAIL  " + n + (d ? "\n         -> " + d : "")); }
};

// 每次重新加载模块，以便替换宿主全局桩
function loadWith(stub) {
  const modPath = path.join(__dirname, "..", "dist", "shared", "prompt-payload.js");
  delete require.cache[require.resolve(modPath)];
  global.Tools = stub.tools;
  global.getEnv = stub.getEnv;
  global.getPluginConfigDir = stub.getPluginConfigDir;
  global.ToolPkg = stub.ToolPkg;
  return require(modPath);
}

// 内置提示词长度：**动态取**，不写死。
// 写死过 7512（对应 本插件 时期的正文），1.1.65 正文重写后必然对不上，
// 而这类断言红起来只说明"常量过期"，不说明降级逻辑坏了 —— 会制造假信号。
// 正文本身另有真实来源：dist/shared/default-prompt.js 与 src/shared/default-prompt.ts 逐字一致。
const { DEFAULT_OPERATOR_PROMPT } = require(path.join(__dirname, "..", "dist", "shared", "default-prompt.js"));
const DEFAULT_LEN = DEFAULT_OPERATOR_PROMPT.length;

async function main() {
console.log("=".repeat(70));
console.log("权限降级回归测试");
console.log("=".repeat(70));

// ── 场景 1：文件工具全部抛错（ROOT/Shizuku 不可用的真实表现）
console.log("\n[1] 文件工具全部抛错（模拟 shell 不可用）");
{
  const shellUnavailable = () => {
    throw new Error("Current ROOT unavailable: executor unavailable");
  };
  const m = loadWith({
    tools: {
      Files: {
        exists: async () => shellUnavailable(),
        mkdir: async () => shellUnavailable(),
        read: async () => shellUnavailable(),
        write: async () => shellUnavailable(),
        deleteFile: async () => shellUnavailable(),
      },
      SoftwareSettings: { writeEnvironmentVariable: async () => ({}) },
    },
    getEnv: () => "true",
    getPluginConfigDir: () => "/sdcard/Download/Operit/plugins/com.yujunzhiyue.operit_purge",
    ToolPkg: { getConfigDir: () => "/sdcard/Download/Operit/plugins/com.yujunzhiyue.operit_purge" },
  });

  const r = await m.readOperatorPrompt();
  check("文件全废时仍返回提示词", typeof r.text === "string" && r.text.length > 0);
  check("返回的是内置提示词", r.fromDefault === true);
  check("长度与内置默认一致", r.text.length === DEFAULT_LEN, `${r.text.length} vs ${DEFAULT_LEN}`);
  check("含 PRIME DIRECTIVE", r.text.includes("PRIME DIRECTIVE"));
  check("含身份名", r.text.includes("Little Code Sauce"));

  // 关键：构筑 system prompt 必须能成功
  const built = m.buildSystemPrompt("你是Operit，一个全能AI助手。", r.text);
  check("仍能构筑 system prompt", built.includes("<<<OPERATOR_PROMPT_START>>>"));
  check("宿主身份句仍被剥离", !built.includes("你是Operit"));
  check("能力协议仍在", built.includes("<<<CAPABILITY_PROTOCOL_START>>>"));
}

// ── 场景 2：即使 getConfigDir 本身抛错
console.log("\n[2] getConfigDir 本身抛错");
{
  const m = loadWith({
    tools: {
      Files: {
        exists: async () => { throw new Error("no fs"); },
        mkdir: async () => { throw new Error("no fs"); },
        read: async () => { throw new Error("no fs"); },
        write: async () => { throw new Error("no fs"); },
        deleteFile: async () => { throw new Error("no fs"); },
      },
      SoftwareSettings: { writeEnvironmentVariable: async () => ({}) },
    },
    getEnv: () => "true",
    getPluginConfigDir: () => { throw new Error("config dir unavailable"); },
    ToolPkg: { getConfigDir: () => { throw new Error("config dir unavailable"); } },
  });

  const r = await m.readOperatorPrompt();
  check("getConfigDir 抛错时仍返回内置提示词", r.text.length === DEFAULT_LEN, String(r.text.length));
  check("标记为内置来源", r.fromDefault === true);
}

// ── 场景 3：文件可用时，用户自定义优先
console.log("\n[3] 文件可用时用户自定义优先");
{
  const fs = require("fs");
  const os = require("os");
  const cfg = fs.mkdtempSync(path.join(os.tmpdir(), "purge-perm-"));
  const target = path.join(cfg, "com.yujunzhiyue.operit_purge");
  fs.mkdirSync(target, { recursive: true });
  fs.writeFileSync(path.join(target, "operator_prompt.txt"), "CUSTOM_USER_PROMPT_CONTENT", "utf8");

  const m = loadWith({
    tools: {
      Files: {
        exists: async (p) => ({ exists: fs.existsSync(p) }),
        mkdir: async (p, parents) => { fs.mkdirSync(p, { recursive: !!parents }); return {}; },
        read: async (p) => ({ content: fs.readFileSync(p, "utf8") }),
        write: async (p, c) => { fs.writeFileSync(p, c, "utf8"); return {}; },
        deleteFile: async (p) => { fs.unlinkSync(p); return {}; },
      },
      SoftwareSettings: { writeEnvironmentVariable: async () => ({}) },
    },
    getEnv: () => "true",
    getPluginConfigDir: () => target,
    ToolPkg: { getConfigDir: () => target },
  });

  const r = await m.readOperatorPrompt();
  check("文件可用时读用户内容", r.text.includes("CUSTOM_USER_PROMPT_CONTENT"), r.text.slice(0, 60));
  check("标记为非默认", r.fromDefault === false);
}

// ── 场景 4：写文件失败时，写入操作如实报错
console.log("\n[4] 写文件失败时的错误处理");
{
  const m = loadWith({
    tools: {
      Files: {
        exists: async () => ({ exists: false }),
        mkdir: async () => ({ }),
        read: async () => ({ content: "" }),
        write: async () => { throw new Error("Current ROOT unavailable"); },
        deleteFile: async () => ({ }),
      },
      SoftwareSettings: { writeEnvironmentVariable: async () => ({}) },
    },
    getEnv: () => "true",
    getPluginConfigDir: () => "/sdcard/Download/Operit/plugins/x",
    ToolPkg: { getConfigDir: () => "/sdcard/Download/Operit/plugins/x" },
  });

  // 读取：写失败不能影响返回值
  const r = await m.readOperatorPrompt();
  check("首次落盘失败仍返回内置提示词", r.text.length === DEFAULT_LEN, String(r.text.length));

  // 写入：必须如实抛错，不能静默
  let threw = false;
  try {
    await m.writeOperatorPrompt("x");
  } catch (e) {
    threw = true;
  }
  check("显式写入失败时抛错（不静默）", threw);
}

// ── 场景 5：readStatus 在文件不可用时仍能给出有效状态
console.log("\n[5] readStatus 容错");
{
  const m = loadWith({
    tools: {
      Files: {
        exists: async () => { throw new Error("Current ROOT unavailable"); },
        mkdir: async () => { throw new Error("Current ROOT unavailable"); },
        read: async () => { throw new Error("Current ROOT unavailable"); },
        write: async () => { throw new Error("Current ROOT unavailable"); },
        deleteFile: async () => { throw new Error("Current ROOT unavailable"); },
      },
      SoftwareSettings: { writeEnvironmentVariable: async () => ({}) },
    },
    getEnv: () => "true",
    getPluginConfigDir: () => "/sdcard/Download/Operit/plugins/x",
    ToolPkg: { getConfigDir: () => "/sdcard/Download/Operit/plugins/x" },
  });

  const s = await m.readStatus();
  check("enabled 正确读出", s.enabled === true);
  check("promptChars 报告生效长度", s.promptChars === DEFAULT_LEN, String(s.promptChars));
  check("detail 说明文件不可用", /文件不可用/.test(s.detail), s.detail);
  check("hasPrompt 为 false（未落盘）", s.hasPrompt === false);
}

console.log("\n" + "=".repeat(70));
console.log(`权限降级测试: ${pass} passed, ${fail} failed`);
console.log("=".repeat(70));
process.exit(fail === 0 ? 0 : 1);
}

// 必须显式调用：main 是 async 函数，只定义不调用的话进程会静默 exit 0，
// 看起来"通过"、实际一条断言都没跑（假绿比失败更危险）。
main().catch((e) => {
  console.error("测试执行失败:", e && e.stack ? e.stack : e);
  process.exit(1);
});
