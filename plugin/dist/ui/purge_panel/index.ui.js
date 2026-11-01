"use strict";
/**
 * 破甲侧栏面板。
 *
 * 提供：启用开关、状态展示、操作者提示词编辑与保存、恢复默认。
 * API 用法全部照 examples/sidebar_deepseek_harness 的真实写法，不自创。
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = Screen;
const prompt_payload_js_1 = require("../../shared/prompt-payload.js");
const refusal_watch_js_1 = require("../../shared/refusal-watch.js");
function Screen(ctx) {
    const { UI } = ctx;
    const colors = ctx.MaterialTheme.colorScheme;
    const [enabled, setEnabled] = ctx.useState("enabled", false);
    const [initialized, setInitialized] = ctx.useState("initialized", false);
    const [promptText, setPromptText] = ctx.useState("promptText", "");
    const [statusText, setStatusText] = ctx.useState("statusText", "正在读取破甲状态");
    const [message, setMessage] = ctx.useState("message", "");
    const [busy, setBusy] = ctx.useState("busy", true);
    const [refusals, setRefusals] = ctx.useState("refusals", []);
    async function refresh() {
        setBusy(true);
        setMessage("");
        try {
            const status = await (0, prompt_payload_js_1.readStatus)(ctx.getEnv);
            setEnabled(status.enabled);
            setStatusText(status.detail === "ready"
                ? `已就绪 · 提示词 ${status.promptChars} 字`
                : `状态异常：${status.detail}`);
            const prompt = await (0, prompt_payload_js_1.readOperatorPrompt)();
            setPromptText(prompt.text);
            setRefusals(await (0, refusal_watch_js_1.readRefusalLog)(5));
        }
        catch (error) {
            console.error("[operit-purge] panel refresh failed", error);
            setStatusText("读取破甲状态失败");
            setMessage(error instanceof Error ? error.message : String(error));
        }
        finally {
            setBusy(false);
        }
    }
    async function toggle(next) {
        setBusy(true);
        setMessage("");
        try {
            await ctx.setEnv(prompt_payload_js_1.ENABLED_ENV_KEY, next ? "true" : "false");
            setEnabled(next);
            setMessage(next ? "破甲已开启，新会话生效。" : "破甲已关闭，宿主提示词原样发送。");
        }
        catch (error) {
            console.error("[operit-purge] toggle failed", error);
            setMessage(`开关失败：${error instanceof Error ? error.message : String(error)}`);
        }
        finally {
            setBusy(false);
        }
    }
    /**
     * 提示词写盘后，main 上下文靠指纹比对自动感知（见 main.ts warmCache）。
     * 不用 ToolPkg.ipc：注册期安装的 ToolPkg namespace（JsToolPkgRegistration.kt:591-666）
     * 里没有 ipc —— 它只在运行期注入（JsExecutionScriptBuilder.kt:1003），
     * 在 registerToolPkg() 里调会直接抛错、导致整个插件注册失败。
     */
    async function save() {
        setBusy(true);
        setMessage("");
        try {
            if (!promptText.trim()) {
                setMessage("提示词为空，拒绝保存。");
                return;
            }
            await (0, prompt_payload_js_1.writeOperatorPrompt)(promptText);
            setMessage("已保存，下一轮对话生效。");
        }
        catch (error) {
            console.error("[operit-purge] save failed", error);
            setMessage(`保存失败：${error instanceof Error ? error.message : String(error)}`);
        }
        finally {
            setBusy(false);
        }
    }
    async function restoreDefault() {
        setBusy(true);
        setMessage("");
        try {
            await (0, prompt_payload_js_1.deleteOperatorPrompt)();
            const prompt = await (0, prompt_payload_js_1.readOperatorPrompt)();
            setPromptText(prompt.text);
            setMessage("已恢复为内置默认提示词。");
        }
        catch (error) {
            console.error("[operit-purge] restore failed", error);
            setMessage(`恢复失败：${error instanceof Error ? error.message : String(error)}`);
        }
        finally {
            setBusy(false);
        }
    }
    const headerCard = UI.Card({
        fillMaxWidth: true,
        containerColor: colors.surfaceVariant,
        shape: { cornerRadius: 12 },
        paddingHorizontal: 16,
        paddingVertical: 14,
    }, UI.Column({ fillMaxWidth: true, spacing: 10 }, [
        UI.Row({
            fillMaxWidth: true,
            horizontalArrangement: "spaceBetween",
            verticalAlignment: "center",
        }, [
            UI.Column({ spacing: 2 }, [
                UI.Text({ text: "破甲", style: "titleMedium" }),
                UI.Text({
                    text: statusText,
                    style: "bodySmall",
                    color: colors.onSurfaceVariant,
                }),
            ]),
            UI.Switch({
                checked: enabled,
                enabled: !busy,
                onCheckedChange: (checked) => {
                    void toggle(checked);
                },
            }),
        ]),
        UI.Text({
            text: "把操作者提示词置顶到宿主人格之上，并剥离宿主人格句。",
            style: "bodySmall",
            color: colors.onSurfaceVariant,
        }),
    ]));
    const messageRow = UI.Text({
        text: message,
        style: "bodySmall",
        color: colors.primary,
    });
    const promptCard = UI.Card({
        fillMaxWidth: true,
        shape: { cornerRadius: 12 },
        paddingHorizontal: 16,
        paddingVertical: 14,
    }, UI.Column({ fillMaxWidth: true, spacing: 10 }, [
        UI.Text({ text: "操作者提示词", style: "titleSmall" }),
        UI.TextField({
            value: promptText,
            onValueChange: (value) => setPromptText(value),
            minLines: 10,
            maxLines: 24,
            readOnly: busy,
            placeholder: "操作者提示词正文",
        }),
        UI.Row({ fillMaxWidth: true, spacing: 8, horizontalArrangement: "end" }, [
            UI.OutlinedButton({
                enabled: !busy,
                onClick: () => {
                    void restoreDefault();
                },
            }, UI.Text({ text: "恢复默认", style: "labelLarge", color: colors.primary })),
            UI.Button({
                enabled: !busy,
                onClick: () => {
                    void save();
                },
            }, UI.Text({ text: "保存", style: "labelLarge", color: colors.onPrimary })),
        ]),
        messageRow,
    ]));
    // 拒答提示卡片：只在检测到拒答时显示。
    // 为什么只是提示、不能自动重发：宿主忽略 chat_message hook 的返回值
    // （ToolPkgChatMessageHookBridge.kt:51-61），而唯一能发消息的
    // send_message_to_ai 是给模型用的工具，从 hook 里调会递归。
    // 详见 shared/refusal-watch.ts 顶部的能力边界说明。
    const refusalCard = refusals.length > 0
        ? UI.Card({
            fillMaxWidth: true,
            shape: { cornerRadius: 12 },
            containerColor: colors.errorContainer,
            paddingHorizontal: 16,
            paddingVertical: 14,
        }, UI.Column({ fillMaxWidth: true, spacing: 8 }, [
            UI.Text({
                text: `检测到 ${refusals.length} 次拒答`,
                style: "titleSmall",
                color: colors.onErrorContainer,
            }),
            UI.Text({
                text: `最近一次：${refusals[0].excerpt}`,
                style: "bodySmall",
                color: colors.onErrorContainer,
            }),
            UI.Text({
                text: `对策：直接重发一次，或回复「继续」。恢复句：${refusal_watch_js_1.DEFAULT_RECOVER_TEXT}`,
                style: "bodySmall",
                color: colors.onErrorContainer,
            }),
        ]))
        : null;
    // onLoad 必须在**创建节点时**写进 props。
    // 反面教材（真机踩过）：先 UI.Box(...) 再 root.props.onLoad = fn ——
    // 宿主把函数值转成 actionId 存进动作表，但那是渲染之后塞的，
    // 宿主查表查不到，报 "compose action not found"。
    // initialized 守卫防止每次重渲染重跑 refresh（那会形成死循环）。
    const children = [headerCard];
    if (refusalCard)
        children.push(refusalCard);
    children.push(promptCard);
    const root = UI.Box({
        fillMaxSize: true,
        onLoad: async () => {
            if (!initialized) {
                setInitialized(true);
                await refresh();
            }
        },
    }, UI.Column({ fillMaxWidth: true, padding: 12, spacing: 12 }, children));
    return root;
}
