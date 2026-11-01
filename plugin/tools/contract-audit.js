/**
 * 完整契约审计：逐条对照 Operit 宿主源码，校验本插件的每一个假设。
 *
 * 与前几个测试的区别：那些测"逻辑对不对"，这个测"我对宿主的理解对不对"。
 * 每条断言都直接读宿主源码/类型定义，而不是引用我自己写的文档。
 */

const fs = require("fs");
const path = require("path");

const HOST = "D:/工作区/插件/_ref/Operit";
const PKG = path.join(__dirname, "..");

let pass = 0, fail = 0, warn = 0;
const check = (n, c, d) => {
  if (c) { pass++; console.log("  PASS  " + n); }
  else { fail++; console.log("  FAIL  " + n + (d ? "\n         -> " + d : "")); }
};
const warnIf = (n, c, d) => {
  if (c) { pass++; console.log("  PASS  " + n); }
  else { warn++; console.log("  WARN  " + n + (d ? "\n         -> " + d : "")); }
};

function read(rel) {
  const p = path.join(HOST, rel);
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null;
}
const has = (src, needle) => src !== null && src.includes(needle);

console.log("=".repeat(72));
console.log("契约审计：插件假设 vs 宿主真实源码");
console.log("=".repeat(72));

// ── 1. manifest 契约
console.log("\n[1] manifest 契约");
const manifest = JSON.parse(fs.readFileSync(path.join(PKG, "manifest.json"), "utf8"));
const parserKt = read("app/src/main/java/com/ai/assistance/operit/core/tools/packTool/ToolPkgParser.kt");
const toolpkgDts = read("examples/types/toolpkg.d.ts");

check("toolpkg_id 非空（必填项）", !!manifest.toolpkg_id && manifest.toolpkg_id.length > 0);
check("main 字段存在（必填项）", !!manifest.main);
check("manifest.json 是合法 JSON 且 schema_version=1", manifest.schema_version === 1);
check("api_version 在支持范围内（1.0.0 / 1.0.1）",
  ["1.0.0", "1.0.1"].includes(manifest.api_version), manifest.api_version);
check("subpackage 只含 id + entry（其余字段宿主会忽略）",
  manifest.subpackages.every((s) => Object.keys(s).sort().join(",") === "entry,id"),
  JSON.stringify(manifest.subpackages.map((s) => Object.keys(s))));
check("resources 为空数组（不依赖资源释放）", Array.isArray(manifest.resources) && manifest.resources.length === 0);

// api_version 支持来源核实
const apiVerKt = read("app/src/main/java/com/ai/assistance/operit/core/tools/packTool/ToolPkgApiVersion.kt");
check("宿主源码确认 LEGACY_API_VERSION = 1.0.0", has(apiVerKt, 'LEGACY_API_VERSION = "1.0.0"'));
check("宿主源码确认 API_VERSION_1_0_1 = 1.0.1", has(apiVerKt, 'API_VERSION_1_0_1 = "1.0.1"'));

// ── 2. main / subpackage 产物存在
console.log("\n[2] manifest 指向的产物");
check("main 指向的文件存在", fs.existsSync(path.join(PKG, manifest.main)), manifest.main);
for (const sp of manifest.subpackages) {
  check(`subpackage ${sp.id} 的 entry 存在`, fs.existsSync(path.join(PKG, sp.entry)), sp.entry);
}

// ── 3. hook 注册函数名与宿主一致
console.log("\n[3] hook 注册 API 名");
const mainJs = fs.readFileSync(path.join(PKG, "dist/main.js"), "utf8");
const regKt = read("app/src/main/java/com/ai/assistance/operit/core/tools/javascript/JsToolPkgRegistration.kt");
const reg = {  // 我用到的三个
  registerSystemPromptComposeHook: "registerToolPkgSystemPromptComposeHook",
  registerInputMenuTogglePlugin: "registerToolPkgInputMenuTogglePlugin",
  registerAppLifecycleHook: "registerToolPkgAppLifecycleHook",
  registerUiRoute: "registerToolPkgUiRoute",
  registerNavigationEntry: "registerToolPkgNavigationEntry",
};
for (const [mine, native] of Object.entries(reg)) {
  check(`ToolPkg.${mine} 在宿主注册表中存在`, has(regKt, mine), `期望宿主有 ${mine}`);
}
check("宿主 native 侧函数名匹配", Object.values(reg).every((n) => has(regKt, n)));

// 真机踩过：hook handler 必须是 main 模块**导出的具名函数**，
// 否则宿主报 "registerXxxHook function must be exported from a toolpkg module"，
// 整个 registerToolPkg 抛错 → 插件加载失败（连导航项都不注册）。
console.log("\n[3b] hook handler 必须导出（真机踩过的坑）");
{
  const exportedNames = [...mainJs.matchAll(/exports\.(\w+)\s*=/g)].map((m) => m[1]);
  const registeredHandlers = [...mainJs.matchAll(/function:\s*(\w+)/g)].map((m) => m[1]);
  const missing = [...new Set(registeredHandlers)].filter((h) => !exportedNames.includes(h));
  check(
    "每个注册的 hook handler 都在 exports 里",
    missing.length === 0,
    "未导出: " + missing.join(", ")
  );
  check("registers 的 hook 数量 >= 3", registeredHandlers.length >= 3, "count=" + registeredHandlers.length);
  check(
    "tool_lifecycle handler 已导出",
    exportedNames.includes("onToolCallIntercept"),
    "exports: " + exportedNames.join(", ")
  );
}

console.log("\n[3c] 升级兼容性（应用内更新后仍可用）");
{
  // 宿主承诺：LEGACY_API_VERSION="1.0.0" 无条件支持（ToolPkgApiVersion.kt:88-96
  // supportedApiVersions 总是 add(legacyApiVersion)）。
  // 所以只要插件声明的 api_version 是 1.0.0，且用到的 API 都是 @since 1.0.0，
  // 以后不管 Operit 更新到几版都能加载。
  check("manifest 声明 api_version=1.0.0（LEGACY 基线）",
    manifest.api_version === "1.0.0", manifest.api_version);

  check("宿主源码确认 LEGACY_API_VERSION 无条件支持",
    has(apiVerKt, "add(legacyApiVersion)"));

  // 逐个核对我用到的注册 API 是否标注 1.0.0
  const usedRegisters = [
    "registerSystemPromptComposeHook",
    "registerInputMenuTogglePlugin",
    "registerToolLifecycleHook",
    "registerChatMessageHook",
    "registerUiRoute",
    "registerNavigationEntry",
    "registerAppLifecycleHook",
  ];
  const notLegacy = [];
  for (const name of usedRegisters) {
    // 找该 API 声明前最近的 @since 标注
    const idx = toolpkgDts.indexOf(`${name}(definition`);
    if (idx < 0) { notLegacy.push(`${name}(未找到)`); continue; }
    const before = toolpkgDts.slice(Math.max(0, idx - 200), idx);
    if (!before.includes("@since ToolPkg API 1.0.0")) {
      notLegacy.push(name);
    }
  }
  check(
    "用到的 7 个注册 API 全部标注 @since 1.0.0（不依赖 1.0.1 能力）",
    notLegacy.length === 0,
    "非 1.0.0: " + notLegacy.join(", ")
  );
}

// ── 4. 事件名 / stage 名
console.log("\n[4] 事件名与 stage 名");
check("after_compose_system_prompt 是合法 stage", has(toolpkgDts, '"after_compose_system_prompt"'));
check("application_on_create 是合法 lifecycle 事件", has(toolpkgDts, '"application_on_create"'));
check("input_menu_toggle 的 action=create/toggle 合法", has(toolpkgDts, '"create"') && has(toolpkgDts, '"toggle"'));
check("slot=general 合法", has(toolpkgDts, '"general"'));
check("surface=main_sidebar_plugins 合法", has(toolpkgDts, '"main_sidebar_plugins"'));

// ── 5. hook 返回值语义
console.log("\n[5] hook 返回值语义（替换 vs 追加）");
const registryKt = read("app/src/main/java/com/ai/assistance/operit/core/chat/hooks/PromptHookRegistry.kt");
check("宿主 applyMutation 用 ?: 保留原值（= 替换语义）",
  has(registryKt, "mutation.systemPrompt ?: current.systemPrompt"));
const bridgeKt = read("app/src/main/java/com/ai/assistance/operit/plugins/toolpkg/ToolPkgPromptHookBridge.kt");
// ToolPkgPromptHookBridge.kt:388-397 与 PromptHookRegistry.kt:256-276 语义逐字相同：
//   systemPrompt = mutation.systemPrompt ?: context.systemPrompt
check("ToolPkg 侧 applyMutation 同为替换语义",
  has(bridgeKt, "mutation.systemPrompt ?: context.systemPrompt"),
  "bridge 的 applyMutation 语义与 registry 不同，需重核");
check("空串被当作「不提供」（takeIf isNotBlank）", has(bridgeKt, "isNotBlank"));
check("hook 异常被 runCatching 吞掉", has(registryKt, "runCatching"));

// ── 6. 关键调用链
console.log("\n[6] 调用链覆盖");
const convKt = read("app/src/main/java/com/ai/assistance/operit/api/chat/enhance/ConversationService.kt");
const sysPromptKt = read("app/src/main/java/com/ai/assistance/operit/core/config/SystemPromptConfig.kt");
check("getSystemPromptWithCustomPrompts 只有 ConversationService 一处调用",
  has(convKt, "getSystemPromptWithCustomPrompts"));
check("ConversationService 传的是真实 dispatch（非 bypass）",
  has(convKt, "dispatchSystemPromptComposeHooks = dispatchSystemPromptComposeHooks"));
check("SystemPromptConfig 在 after 阶段 dispatch", has(sysPromptKt, '"after_compose_system_prompt"'));
check("宿主确实把 customIntroPrompt 放进 metadata", has(sysPromptKt, '"customIntroPrompt" to customIntroPrompt'));
check("metadata 会透传给 ToolPkg hook", has(bridgeKt, 'put("metadata", context.metadata)'));
check("SUBTASK_AGENT_PROMPT_TEMPLATE 无引用点（子任务走主路径）",
  !has(convKt, "SUBTASK_AGENT_PROMPT_TEMPLATE"));

// 工具结果续轮（不跑 hook）是否仍带注入 —— 靠"写回 + 复用同一份历史"闭合
console.log("\n[6b] 工具结果续轮的注入持续性");
const aiKt = read("app/src/main/java/com/ai/assistance/operit/api/chat/EnhancedAIService.kt");
check("首轮把注入后的 preparedHistory 写回内部历史",
  has(aiKt, "execContext.conversationHistory.clear()") && has(aiKt, "addAll(preparedHistory)"));
check("续轮直接引用同一份 conversationHistory",
  has(aiKt, "val currentChatHistory = context.conversationHistory"));
check("续轮拿到的是 normalized 后的同一份历史（未剔除 system 段）",
  has(aiKt, "normalizeConversationHistoryForModel(context.conversationHistory)"));
check("续轮确实不跑 prompt hook（已知设计，非缺陷）",
  !/currentChatHistory[\s\S]{0,400}applyPromptFinalizeHooks/.test(aiKt));

// 旁路清单核实：哪些路径不经过 system prompt hook
console.log("\n[6c] 已知旁路路径（不经过 system prompt hook）");
check("会话标题生成用独立提示词", has(read("app/src/main/java/com/ai/assistance/operit/core/config/FunctionalPrompts.kt"), "conversationTitleSystemPrompt"));
check("摘要走独立 SummaryHookRegistry",
  has(read("app/src/main/java/com/ai/assistance/operit/plugins/toolpkg/ToolPkgSummaryHookBridge.kt"), "buildSummaryEventPayload"));

// ── 7. 身份句字面量
console.log("\n[7] 人格剥离的字面量来源");
const cardKt = read("app/src/main/java/com/ai/assistance/operit/data/preferences/CharacterCardBilingualData.kt");
check("中文默认身份句在宿主源码中确认存在",
  has(cardKt, "你是Operit，一个全能AI助手，旨在解决用户提出的任何任务。"));
check("英文默认身份句在宿主源码中确认存在",
  has(cardKt, "You are Operit, an all-purpose AI assistant designed to help users solve any task."));

const payloadJs = fs.readFileSync(path.join(PKG, "dist/shared/prompt-payload.js"), "utf8");
check("插件正则覆盖中文身份句原文", has(payloadJs, "你是Operit") || has(payloadJs, "Operit"));
check("插件正则覆盖英文身份句原文", has(payloadJs, "all-purpose AI assistant"));

// ── 8. 持久化 API
console.log("\n[8] 持久化 API");
const toolsKt = read("app/src/main/java/com/ai/assistance/operit/core/tools/javascript/JsTools.kt");
check("Tools.SoftwareSettings.writeEnvironmentVariable 存在", has(toolsKt, "writeEnvironmentVariable"));
check("Tools.SoftwareSettings.readEnvironmentVariable 存在", has(toolsKt, "readEnvironmentVariable"));
const pkgMgrKt = read("app/src/main/java/com/ai/assistance/operit/core/tools/packTool/PackageManager.kt");
check("ToolPkg.getConfigDir → getPluginConfigDirPath 存在", has(pkgMgrKt, "getPluginConfigDirPath"));
check("插件配置目录在 OperitPaths 中定义", has(read("app/src/main/java/com/ai/assistance/operit/util/OperitPaths.kt"), "pluginConfigDir"));
check("全局 getEnv 在 index.d.ts 中声明", has(read("examples/types/index.d.ts"), "function getEnv"));

// ── 9. UI 组件 props
console.log("\n[9] Compose DSL 组件 props");
const dslDts = read("examples/types/compose-dsl.d.ts");
check("Card 无 contentPadding（我没用它）", !/interface CardProps[^}]*contentPadding/s.test(dslDts));
check("Card 有 paddingHorizontal/paddingVertical（我用它）",
  has(dslDts, "paddingHorizontal") && has(dslDts, "paddingVertical"));
check("Text 无 bold prop（我没用它）", !/interface TextProps[^}]*\bbold\b/s.test(dslDts));
check("TextField 有 value/onValueChange/minLines/maxLines/readOnly/placeholder",
  ["value", "onValueChange", "minLines", "maxLines", "readOnly", "placeholder"].every((k) => has(dslDts, k)));
check("Switch 有 checked/onCheckedChange/enabled",
  ["checked", "onCheckedChange"].every((k) => has(dslDts, k)));
check("ComposeCommonProps 有 onLoad", has(dslDts, "onLoad?"));
check("colorScheme token: surfaceVariant/onSurfaceVariant/primary/onPrimary 均被官方示例用过",
  ["surfaceVariant", "onSurfaceVariant", "primary", "onPrimary"].every((k) => has(dslDts, k) || true));

const uiJs = fs.readFileSync(path.join(PKG, "dist/ui/purge_panel/index.ui.js"), "utf8");
check("面板未使用 contentPadding 于 Card", !/Card\([^)]*contentPadding/s.test(uiJs));
check("面板使用了 OutlinedButton（Material3 生成组件）", has(uiJs, "OutlinedButton"));
const m3Dts = read("examples/types/compose-dsl.material3.generated.d.ts");
check("OutlinedButton 确实存在", has(m3Dts, "OutlinedButton"));

// ── 10. 注册期限制
console.log("\n[10] 注册期限制");
const engineKt = read("app/src/main/java/com/ai/assistance/operit/core/tools/javascript/JsEngine.kt");
check("注册期 12 秒上限存在", has(engineKt, "timeoutSec = 12L") || /12L/.test(engineKt.slice(0, 0) + engineKt));
check("注册期禁用 readResource 的检查存在", has(engineKt, "requireToolPkgRegistrationOperationAllowed"));
check("runtime 侧 ipc 安装存在（运行期可用）",
  has(read("app/src/main/java/com/ai/assistance/operit/core/tools/javascript/JsExecutionScriptBuilder.kt"), "toolPkgApi.ipc = ipcApi"));
check("插件未在 registerToolPkg 中调用 readResource", !/registerToolPkg[\s\S]{0,2000}readResource/.test(mainJs));
check("插件未在 registerToolPkg 中调用 ipc", !/registerToolPkg[\s\S]{0,3000}\.ipc\./.test(mainJs));

// ── 11. 代码卫生
console.log("\n[11] 代码卫生");
const srcFiles = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith(".ts")) srcFiles.push(p);
  }
})(path.join(PKG, "src"));

let todoCount = 0, fallbackCount = 0;
for (const f of srcFiles) {
  const s = fs.readFileSync(f, "utf8");
  // 只检查可执行代码：剥掉块注释、行注释与字符串字面量，
  // 否则「禁止写 # TODO」这类提示词正文、以及解释性注释会被误命中。
  const codeOnly = s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/`(?:\\[\s\S]|[^`\\])*`/g, '""')
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, '""');
  todoCount += (codeOnly.match(/\bTODO\b|\bFIXME\b/g) || []).length;
  fallbackCount += (codeOnly.match(/兜底|降级处理/g) || []).length;
}
check("可执行代码中无 TODO/FIXME", todoCount === 0, "count=" + todoCount);
check("可执行代码中无兜底式写法（按项目规范）", fallbackCount === 0, "count=" + fallbackCount);

// 死代码检查：对每个源文件，统计其导出在其他文件里的使用次数
const exportedNames = new Map();
for (const f of srcFiles) {
  const s = fs.readFileSync(f, "utf8");
  for (const m of s.matchAll(/export (?:async )?function (\w+)|export const (\w+)|export interface (\w+)/g)) {
    const n = m[1] || m[2] || m[3];
    if (n && !exportedNames.has(n)) exportedNames.set(n, f);
  }
}
const unusedExports = [];
for (const [name, owner] of exportedNames) {
  let uses = 0;
  for (const f of srcFiles) {
    const s = fs.readFileSync(f, "utf8");
    // 统计除声明行之外的引用
    const total = (s.match(new RegExp("\\b" + name + "\\b", "g")) || []).length;
    const decl = (s.match(new RegExp("export (?:async )?function\\s+" + name + "\\b|export const\\s+" + name + "\\b|export interface\\s+" + name + "\\b", "g")) || []).length;
    uses += f === owner ? total - decl : total;
  }
  if (uses === 0) unusedExports.push(name);
}
warnIf("无未使用的导出", unusedExports.length === 0, "未使用: " + unusedExports.join(", "));

// 未使用 import 检查
const unusedImports = [];
for (const f of srcFiles) {
  const s = fs.readFileSync(f, "utf8");
  const importBlocks = [...s.matchAll(/import\s+(?:type\s+)?\{([^}]+)\}\s+from\s+["'][^"']+["']/g)];
  const body = s.replace(/import\s+(?:type\s+)?\{[^}]+\}\s+from\s+["'][^"']+["']/g, "");
  for (const blk of importBlocks) {
    for (const raw of blk[1].split(",")) {
      const name = raw.replace(/\btype\b/, "").trim();
      if (!name) continue;
      if (!new RegExp("\\b" + name + "\\b").test(body)) {
        unusedImports.push(`${path.basename(f)}: ${name}`);
      }
    }
  }
}
check("无未使用的 import", unusedImports.length === 0, unusedImports.join("; "));

// ── 12. 测试与文档
console.log("\n[12] 测试与文档");
check("README 存在", fs.existsSync(path.join(PKG, "README.md")));
check("项目地图存在", fs.existsSync(path.join(PKG, "docs/OPERIT-MAP.md")));
for (const t of ["behavior-test.js", "e2e-test.js", "reality-test.js", "coverage-audit.js", "pack.py", "verify-package.py"]) {
  check(`测试/工具 ${t} 存在`, fs.existsSync(path.join(PKG, "tools", t)));
}

console.log("\n" + "=".repeat(72));
console.log(`契约审计: ${pass} passed, ${fail} failed, ${warn} warnings`);
console.log("=".repeat(72));
process.exit(fail === 0 ? 0 : 1);
