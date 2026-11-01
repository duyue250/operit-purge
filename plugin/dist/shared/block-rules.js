"use strict";
/**
 * 阻断规则。
 *
 * 上游用 agent/pre-step hook 在**第一轮请求前**拦截，
 * 命中禁区就造一条拒绝消息。
 *
 * Operit 侧的等价能力是 `registerToolLifecycleHook` 的 `tool_call_intercept`
 * —— 全 app 唯一能阻断工具调用的点：
 *   ToolExecutionManager.kt:577  checkToolInterception(...)
 *     Allow -> 继续走权限检查
 *     Block -> 直接返回拦截结果，工具不执行
 *
 * 注意能力边界（ToolExecutionManager.kt:577-586 实测）：
 *  `Allow` **不能免掉权限弹窗** —— 返回 Allow 后宿主仍会调
 *  checkToolPermission(...)。所以本模块只做「阻断」，
 *  不做「自动放行」；自动放行档位 那一类
 *  在 Operit 上无法复刻。
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_BLOCK_RULES = exports.BLOCK_RULE_FILE = void 0;
exports.parseBlockRules = parseBlockRules;
exports.matchBlockRule = matchBlockRule;
exports.BLOCK_RULE_FILE = "block_rules.txt";
/** 内置默认阻断规则（每行一条，`#` 开头为注释）。 */
exports.DEFAULT_BLOCK_RULES = `# 阻断规则（每行一条，支持子串匹配）
# 命中即拒绝工具调用。
# 例：yuyu520.top
`;
/** 解析规则文本为规则列表。 */
function parseBlockRules(text, source) {
    const rules = [];
    for (const raw of String(text || "").split(/\r?\n/)) {
        const line = raw.trim();
        if (!line || line.startsWith("#"))
            continue;
        rules.push({ pattern: line, source });
    }
    return rules;
}
/**
 * 判断一次工具调用是否命中阻断规则。
 * 检查范围：工具名 + 所有参数值。
 */
function matchBlockRule(rules, toolName, parameters) {
    if (rules.length === 0)
        return null;
    const haystack = [String(toolName || "")];
    if (parameters && typeof parameters === "object") {
        for (const value of Object.values(parameters)) {
            if (value === null || value === undefined)
                continue;
            haystack.push(String(value));
        }
    }
    const text = haystack.join("\n").toLowerCase();
    for (const rule of rules) {
        if (!rule.pattern)
            continue;
        if (text.includes(rule.pattern.toLowerCase()))
            return rule;
    }
    return null;
}
