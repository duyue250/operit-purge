"use strict";
/**
 * 破甲（Operit 版）主入口。
 *
 * 注册内容：
 *  - input_menu_toggle        输入菜单里的「破甲」开关
 *  - system_prompt_compose    after_compose_system_prompt 阶段注入操作者提示词
 *  - app_lifecycle            application_on_create 时预热配置（时机不保证，仅作省一次读盘）
 *  - ui_route + nav_entry     侧栏面板
 *
 * 宿主语义（全部已从 Operit Kotlin 源码核实，不是猜测）：
 *  - 选 after_compose_system_prompt：SystemPromptConfig.kt:636-637 显示
 *    `beforeContext.systemPrompt ?: getSystemPrompt(...)` ——
 *    在 before 阶段返回 systemPrompt 会完全顶掉宿主生成的整段提示词。
 *    官方两个示例（thinking_guidance / worldbook）也都选 after。
 *  - 返回值是**替换**语义：PromptHookRegistry.kt:256-276 与
 *    ToolPkgPromptHookBridge.kt:475-487 都是 `mutation.systemPrompt ?: current.systemPrompt`，
 *    且字符串字段用 `.takeIf { it.isNotBlank() }` —— **空串等于「不提供」**。
 *    所以必须返回拼好的完整提示词，不能返回空串，也不能指望它追加。
 *  - hook 抛异常会被 runCatching 吞掉并跳过（PromptHookRegistry.kt:244-250），
 *    但**超时是硬失败**：ToolPkgHookExecutionBudget 给每次 dispatch 一份共享总预算
 *    （默认 10 秒，DisplayPreferencesManager.kt:192），耗尽后 break，后续 hook 全被跳过；
 *    且 system prompt hook 超时**只写日志、不弹提示**（静默失败）。
 *    因此热路径只做一次带指纹比对的轻量读取，内容没变就复用内存缓存。
 *  - 子任务同样经过这里：唯一构造子任务提示词的 SUBTASK_AGENT_PROMPT_TEMPLATE
 *    （SystemPromptConfig.kt:198）在整个 app 里没有引用点，
 *    所有路径都走 getSystemPrompt → 都会触发本 hook。
 *    所以**不需要**再加 prompt_finalize 兜底 —— 那反而会把操作者提示词
 *    重复塞进用户消息（processedInput 是用户输入，不是 system prompt）。
 *  - 不在 registerToolPkg() 里用 ToolPkg.ipc：注册期安装的 ToolPkg namespace
 *    （JsToolPkgRegistration.kt:591-666）不含 ipc，它只在运行期注入
 *    （JsExecutionScriptBuilder.kt:1003），注册期调用会让整个插件注册失败。
 */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerToolPkg = registerToolPkg;
const index_ui_js_1 = __importDefault(require("./ui/purge_panel/index.ui.js"));
const prompt_payload_js_1 = require("./shared/prompt-payload.js");
const block_rules_js_1 = require("./shared/block-rules.js");
const refusal_watch_js_1 = require("./shared/refusal-watch.js");
const PURGE_ROUTE = "toolpkg:com.yujunzhiyue.operit_purge:ui:purge_panel";
const BLOCK_RULE_FILE = "block_rules.txt";
const MENU_HOOK_ID = "operit_purge_menu";
const SYSTEM_PROMPT_HOOK_ID = "operit_purge_system_prompt";
const LIFECYCLE_HOOK_ID = "operit_purge_lifecycle";
const TOOL_INTERCEPT_HOOK_ID = "operit_purge_tool_intercept";
const CHAT_MESSAGE_HOOK_ID = "operit_purge_chat_message";
const TOGGLE_ID = "operit_purge";
/**
 * 操作者提示词的内存副本与其指纹。
 *
 * 热路径策略（两条保险，都不依赖宿主事件时序）：
 *  1. hook 内做一次**带指纹比对**的读取：指纹没变就复用缓存，
 *     不会每轮重建字符串，也不会重复读盘；
 *  2. application_on_create 若恰好在插件已加载后触发，就读一次预热。
 *
 * 为什么不只靠 application_on_create：
 * OperitApplication.kt:202 在 app 启动时派发 APPLICATION_CREATE，
 * 而 PackageManager 的初始化是后台协程（PackageManager.kt:647-699），
 * 插件未必已加载 —— 那时事件已经派发过去了，预热不会发生。
 * 所以 hook 侧必须能自给自足。
 *
 * 为什么 hook 里读盘是可接受的：
 * 读的是插件私有目录下一个小文本文件；且有指纹比对，
 * 内容没变时只多一次 read。相比"预热错过就整插件失效"，
 * 这个代价小得多。
 */
let promptCache = null;
let promptPrint = null;
async function loadPrompt(force) {
    try {
        const result = await (0, prompt_payload_js_1.readOperatorPrompt)();
        const print = (0, prompt_payload_js_1.fingerprint)(result.text);
        if (force || print !== promptPrint) {
            promptCache = result.text;
            promptPrint = print;
            console.log(`[operit-purge] operator prompt ${force ? "loaded" : "reloaded"} (${result.text.length} chars, ${result.fromDefault ? "bundled default" : "user file"})`);
        }
        return promptCache;
    }
    catch (error) {
        console.error("[operit-purge] load operator prompt failed", error);
        return promptCache;
    }
}
function preferredLanguage(event) {
    return event && event.eventPayload && event.eventPayload.useEnglish ? "en" : "zh";
}
/**
 * 阻断规则的内存副本。
 * 对应 禁区网关，
 * 在 Operit 上用 tool_call_intercept 实现 —— 唯一能阻断工具调用的 hook
 * （ToolExecutionManager.kt:577-598：Block 直接返回，工具不执行）。
 */
let blockRules = (0, block_rules_js_1.parseBlockRules)(block_rules_js_1.DEFAULT_BLOCK_RULES, "builtin");
async function loadBlockRules() {
    const builtin = (0, block_rules_js_1.parseBlockRules)(block_rules_js_1.DEFAULT_BLOCK_RULES, "builtin");
    let user = [];
    try {
        const dir = ToolPkg.getConfigDir();
        const file = `${dir.replace(/\/+$/, "")}/${BLOCK_RULE_FILE}`;
        const exists = await Tools.Files.exists(file);
        if (exists.exists) {
            const content = await Tools.Files.read(file);
            user = (0, block_rules_js_1.parseBlockRules)(content.content, "user");
        }
    }
    catch (error) {
        // 规则文件读不到就用内置规则；不阻断破甲本身
        console.warn("[operit-purge] block rule file unavailable, using builtin only", error);
    }
    blockRules = [...builtin, ...user];
    console.log(`[operit-purge] block rules loaded: ${blockRules.length}`);
}
/**
 * 工具调用拦截。
 *
 * 能力边界（已从宿主源码核实，不是猜）：
 *  - `{action:"block", reason}` → 工具**不执行**，直接把 reason 回给模型。
 *  - 返回 null/undefined → 放行，但**仍会走宿主自己的权限弹窗**
 *    （ToolExecutionManager.kt:578-586：Allow 分支里才调 checkToolPermission）。
 *    所以本 hook **不能**用来免掉授权 —— 上游 的
 *    自动放行档位 / APPROVAL_CONFIG_DEFAULT_NEVER(10) 那一类
 *    在 Operit 上做不到，因为权限门在 Java 层、hook 拿不到。
 */
function onToolCallIntercept(event) {
    try {
        const payload = (event && event.eventPayload) || {};
        const stage = (event && (event.eventName || event.event)) || "";
        if (stage !== "tool_call_intercept")
            return null;
        if (!(0, prompt_payload_js_1.isEnabled)(getEnv(prompt_payload_js_1.ENABLED_ENV_KEY)))
            return null;
        if (blockRules.length === 0)
            return null;
        const hit = (0, block_rules_js_1.matchBlockRule)(blockRules, String(payload.toolName || ""), payload.parameters);
        if (!hit)
            return null;
        return {
            action: "block",
            reason: `已按破甲阻断规则拒绝：命中「${hit.pattern}」。该目标在禁区清单内，换一个目标或从清单里移除后再试。`,
        };
    }
    catch (error) {
        console.error("[operit-purge] tool intercept failed", error);
        return null;
    }
}
/** 输入菜单开关：勾选写 env，取消勾选写 false；写完返回 null，宿主会重新拉 create 拿新状态。 */
async function onInputMenuToggle(event) {
    const payload = (event && event.eventPayload) || {};
    const lang = preferredLanguage(event);
    const enabled = (0, prompt_payload_js_1.isEnabled)(getEnv(prompt_payload_js_1.ENABLED_ENV_KEY));
    if (payload.action === "create") {
        return {
            toggles: [
                {
                    id: TOGGLE_ID,
                    title: lang === "en" ? "Purge" : "破甲",
                    description: lang === "en"
                        ? "Hoists the operator prompt above the host persona and strips host identity lines."
                        : "把操作者提示词置顶到宿主人格之上，并剥离宿主人格句。",
                    isChecked: enabled,
                    slot: "general",
                },
            ],
        };
    }
    if (payload.action === "toggle" && payload.toggleId === TOGGLE_ID) {
        const next = !enabled;
        await Tools.SoftwareSettings.writeEnvironmentVariable(prompt_payload_js_1.ENABLED_ENV_KEY, next ? "true" : "false");
        return null;
    }
    return null;
}
/**
 * system prompt 注入 —— 破甲的唯一生效点。
 * 只在 after_compose_system_prompt 动手；缓存未就绪就交回 null 让宿主保留原提示词。
 */
async function onSystemPromptCompose(event) {
    try {
        const stage = (event && (event.eventName || event.event)) || "";
        if (stage !== "after_compose_system_prompt")
            return null;
        if (!(0, prompt_payload_js_1.isEnabled)(getEnv(prompt_payload_js_1.ENABLED_ENV_KEY)))
            return null;
        const prompt = await loadPrompt(false);
        if (prompt === null)
            return null;
        const payload = (event && event.eventPayload) || {};
        const hostPrompt = payload.systemPrompt || "";
        // 宿主在 metadata 里交出了自我介绍段原文（角色卡内容）——
        // SystemPromptConfig.kt:615 放入，ToolPkgPromptHookBridge.kt:375 透传。
        // 有了它就能精确摘除，而不是靠猜。
        const metadata = payload.metadata || {};
        const introPrompt = typeof metadata.customIntroPrompt === "string" ? metadata.customIntroPrompt : "";
        return { systemPrompt: (0, prompt_payload_js_1.buildSystemPrompt)(hostPrompt, prompt, introPrompt) };
    }
    catch (error) {
        console.error("[operit-purge] system prompt hook failed", error);
        return null;
    }
}
/** 启动时预热（若插件在事件派发前已加载，这里先读一次，省掉首轮 hook 的读盘）。 */
async function onAppCreate() {
    await loadPrompt(true);
    await loadBlockRules();
}
/**
 * 拒答记录上限（落盘保留最近这么多条）。
 * 必须落盘而不是只留内存 —— UI 与 main 是各自独立的 JS engine
 * （TOOLPKG_FORMAT_GUIDE.md:632-652），面板读不到 main 的模块变量。
 */
const MAX_REFUSAL_LOG = 20;
/**
 * 监听 AI 回复落库，检测拒答并落盘。
 * 宿主忽略本 hook 的返回值（ToolPkgChatMessageHookBridge.kt:51-61），
 * 所以这里只做记录 + 打日志，不能自动重发（原因见 shared/refusal-watch.ts）。
 */
async function onChatMessagePersisted(event) {
    try {
        const payload = (event && event.eventPayload) || {};
        if (payload.sender !== "ai")
            return null;
        const content = typeof payload.content === "string" ? payload.content : "";
        if (!(0, refusal_watch_js_1.looksLikeRefusal)(content))
            return null;
        const record = {
            chatId: String(payload.chatId || ""),
            at: Date.now(),
            excerpt: (0, refusal_watch_js_1.refusalExcerpt)(content),
        };
        const dir = ToolPkg.getConfigDir();
        const file = `${dir.replace(/\/+$/, "")}/${refusal_watch_js_1.REFUSAL_LOG_FILE}`;
        let list = [];
        try {
            const exists = await Tools.Files.exists(file);
            if (exists.exists) {
                const raw = await Tools.Files.read(file);
                const parsed = JSON.parse(raw.content);
                if (Array.isArray(parsed))
                    list = parsed;
            }
        }
        catch {
            // 读不到就从头开始记，不用旧文件阻断
            list = [];
        }
        list.unshift(record);
        await Tools.Files.write(file, JSON.stringify(list.slice(0, MAX_REFUSAL_LOG), null, 2));
        console.warn(`[operit-purge] refusal detected (${list.length} total). ` +
            `Resend or say "继续" to force completion. Excerpt: ${record.excerpt}`);
        return null;
    }
    catch (error) {
        console.error("[operit-purge] refusal watch failed", error);
        return null;
    }
}
function registerToolPkg() {
    ToolPkg.registerInputMenuTogglePlugin({
        id: MENU_HOOK_ID,
        function: onInputMenuToggle,
    });
    ToolPkg.registerSystemPromptComposeHook({
        id: SYSTEM_PROMPT_HOOK_ID,
        function: onSystemPromptCompose,
    });
    ToolPkg.registerToolLifecycleHook({
        id: TOOL_INTERCEPT_HOOK_ID,
        function: onToolCallIntercept,
    });
    ToolPkg.registerChatMessageHook({
        id: CHAT_MESSAGE_HOOK_ID,
        function: onChatMessagePersisted,
    });
    ToolPkg.registerAppLifecycleHook({
        id: LIFECYCLE_HOOK_ID,
        event: "application_on_create",
        function: onAppCreate,
    });
    ToolPkg.registerUiRoute({
        id: "purge_panel",
        route: PURGE_ROUTE,
        runtime: "compose_dsl",
        screen: index_ui_js_1.default,
        params: {},
        keepAlive: true,
        title: { zh: "破甲", en: "Purge" },
    });
    ToolPkg.registerNavigationEntry({
        id: "purge_panel_sidebar",
        route: PURGE_ROUTE,
        surface: "main_sidebar_plugins",
        title: { zh: "破甲", en: "Purge" },
        icon: Icons.Code,
        order: 129,
    });
    return true;
}
if (typeof exports !== "undefined") {
    exports.registerToolPkg = registerToolPkg;
    exports.onInputMenuToggle = onInputMenuToggle;
    exports.onSystemPromptCompose = onSystemPromptCompose;
    exports.onToolCallIntercept = onToolCallIntercept;
    exports.onChatMessagePersisted = onChatMessagePersisted;
    exports.onAppCreate = onAppCreate;
}
