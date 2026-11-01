/**
 * 阻断规则测试。
 *
 * 也顺便锁住一条**能力边界**：本 hook 只能阻断，不能免授权。
 * 那条边界的依据是宿主源码 ToolExecutionManager.kt:577-586 ——
 * Block 直接返回，Allow 之后才走 checkToolPermission。
 */

const path = require("path");

let pass = 0, fail = 0;
const check = (n, c, d) => {
  if (c) { pass++; console.log("  PASS  " + n); }
  else { fail++; console.log("  FAIL  " + n + (d ? "\n         -> " + d : "")); }
};

const mod = require(path.join(__dirname, "..", "dist", "shared", "block-rules.js"));
const { parseBlockRules, matchBlockRule, DEFAULT_BLOCK_RULES } = mod;

console.log("=".repeat(70));
console.log("阻断规则测试");
console.log("=".repeat(70));

console.log("\n[1] 规则解析");
{
  const rules = parseBlockRules(
    "# 注释行\n\nyuyu520.top\nxiaomi78.top\n  spaced.example  \n# 又一行注释\n",
    "user"
  );
  check("跳过空行与注释", rules.length === 3, "count=" + rules.length);
  check("trim 掉两侧空白", rules.some((r) => r.pattern === "spaced.example"));
  check("标记来源为 user", rules.every((r) => r.source === "user"));
}

console.log("\n[2] 内置规则默认为空（不影响用户正常使用）");
{
  const builtin = parseBlockRules(DEFAULT_BLOCK_RULES, "builtin");
  check("内置规则不含任何实际条目", builtin.length === 0, "count=" + builtin.length);
  check("内置内容全是注释与说明", DEFAULT_BLOCK_RULES.split("\n").every((l) => !l.trim() || l.trim().startsWith("#")));
}

console.log("\n[3] 命中判定");
{
  const rules = parseBlockRules("yuyu520.top\nxiaomi78.top", "user");

  check("工具名命中", matchBlockRule(rules, "visit_web", { url: "https://yuyu520.top/x" }) !== null);
  check("参数值命中", matchBlockRule(rules, "http_request", { url: "http://xiaomi78.top" }) !== null);
  check("大小写不敏感", matchBlockRule(rules, "visit_web", { url: "HTTPS://YUYU520.TOP" }) !== null);
  check("未命中返回 null", matchBlockRule(rules, "visit_web", { url: "https://example.com" }) === null);
  check("空规则列表不匹配", matchBlockRule([], "visit_web", { url: "https://yuyu520.top" }) === null);
  check("空参数不炸", matchBlockRule(rules, "some_tool", undefined) === null);
  check("非字符串参数安全转换", matchBlockRule(rules, "t", { n: 123, b: true }) === null);
  check("null 参数被跳过", matchBlockRule(rules, "t", { a: null, b: undefined }) === null);
}

console.log("\n[4] 多参数扫描（任一命中即拦）");
{
  const rules = parseBlockRules("169.254.169.254", "user");
  check(
    "扫描全部参数值",
    matchBlockRule(rules, "http_request", { method: "GET", url: "http://169.254.169.254/latest/meta-data/" }) !== null
  );
  check(
    "参数顺序无关",
    matchBlockRule(rules, "http_request", { url: "http://safe.example", headers: "Host: 169.254.169.254" }) !== null
  );
}

console.log("\n[5] 能力边界（锁住「只能拦不能放行」这条事实）");
{
  const mainJs = require("fs").readFileSync(
    path.join(__dirname, "..", "dist", "main.js"),
    "utf8"
  );
  check("注册了 tool_lifecycle hook", /registerToolLifecycleHook/.test(mainJs));
  check("只返回 block，不返回 allow（allow 免不了授权）", /action:\s*"block"/.test(mainJs) && !/action:\s*"allow"/.test(mainJs));
  check("拦截在关闭时不生效（受 env 开关控制）", /tool_call_intercept[\s\S]{0,400}isEnabled/.test(mainJs));
}

console.log("\n" + "=".repeat(70));
console.log(`阻断规则测试: ${pass} passed, ${fail} failed`);
console.log("=".repeat(70));
process.exit(fail === 0 ? 0 : 1);
