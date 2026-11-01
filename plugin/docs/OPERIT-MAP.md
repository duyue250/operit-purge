# Operit 项目改动索引

> 用途：使用者说「改 X」，照着这张表直接定位到文件:行。
> 所有条目均已在本仓库 `_ref/Operit` 中核实，非推测。
> 仓库版本对应 `2026-10-06` 克隆的 master。

---

## 一、提示词与人格（破甲相关）

| 想改 | 动哪 |
|:--|:--|
| **默认人格文案（中/英）** | `app/src/main/java/com/ai/assistance/operit/data/preferences/CharacterCardBilingualData.kt:26`（中）、`:28`（英） |
| 默认语音人格（猫娘设定等） | `CharacterCardBilingualData.kt:48-62` |
| 默认角色卡的创建逻辑 | `data/preferences/CharacterCardManager.kt:190`（`setupDefaultCharacterCard`） |
| 系统提示词模板（六个插槽） | `core/config/SystemPromptConfig.kt:163`（EN）、`:180`（CN） |
| 自我介绍段插入点 | `SystemPromptConfig.kt:230`（`replace("BEGIN_SELF_INTRODUCTION_SECTION", customIntroPrompt)`） |
| 工具使用指南文案 | `SystemPromptConfig.kt:17`（EN）、`:29`（CN） |
| 包系统指南文案 | `SystemPromptConfig.kt:42`（EN）、`:51`（CN）；tool-call 变体 `:63`/`:72` |
| 工作区指南生成 | `SystemPromptConfig.kt:371`（`getWorkspaceGuidelines`） |
| 群聊编排提示 | `SystemPromptConfig.kt:235-245` |
| 子任务专用模板（**当前是死代码，无引用**） | `SystemPromptConfig.kt:198` |
| 角色卡拼接顺序 | `data/preferences/CharacterCardManager.kt:618`（`combinePrompts`） |
| 谁提供自我介绍正文 | `api/chat/enhance/ConversationService.kt:529-534`（读角色卡） |
| 系统提示词唯一入口 | `ConversationService.kt:560` → `SystemPromptConfig.getSystemPromptWithCustomPrompts` |
| 摘要提示词 | `core/config/FunctionalPrompts.kt:18`（中）、`:66`（英） |
| 会话标题提示词 | `FunctionalPrompts.kt` → `conversationTitleSystemPrompt`；调用点 `ConversationService.kt:347` |
| UI 控制器提示词 | `FunctionalPrompts.kt:698`（中）、`:733`（英） |
| UI 自动化提示词 | `FunctionalPrompts.kt:777`、`:844`（英） |
| 群聊角色规划提示词 | `FunctionalPrompts.kt:1291`（中）、`:1307`（英） |
| 文件绑定合并提示词 | `FunctionalPrompts.kt:293`、`:308`（中） |
| 记忆自动分类提示词 | `api/chat/library/MemoryLibrary.kt:245` |
| 知识图谱抽取提示词 | `api/chat/library/MemoryLibrary.kt:637` |

### Prompt hook 机制（插件的注入点）

| 想改 | 动哪 |
|:--|:--|
| hook 注册表与 dispatch 实现 | `core/chat/hooks/PromptHookRegistry.kt:196`（system prompt）、`:216`（finalize） |
| hook 返回值合并语义（替换 vs 追加） | `PromptHookRegistry.kt:256-276`（`applyMutation`）、`ToolPkgPromptHookBridge.kt:388-402` |
| 三 stage 的执行时序 | `SystemPromptConfig.kt:603-688`（before → sections → after） |
| 在 `before` 阶段返回 systemPrompt 会顶掉整个宿主提示词 | `SystemPromptConfig.kt:636-637` |
| prompt_finalize 的两个 stage | `EnhancedAIService.kt:841-877` |
| **绕过 hook 的地方（token 估算，不发送）** | `EnhancedAIService.kt:814-815`（`::bypassPromptHooks`） |
| hook 超时预算 | `ToolPkgHookExecutionBudget.kt:16-31` |

---

## 二、插件与工具系统

> 路径缩写：**PKG** = `core/tools/packTool/`，**JS** = `core/tools/javascript/`，**PLG** = `plugins/toolpkg/`，**DSL** = `ui/common/composedsl/`，**QJS** = `quickjs/.../javascript/`（均为 `app/src/main/java/com/ai/assistance/operit/` 下）

### manifest 与解析

| 想改 | 动哪 |
|:--|:--|
| manifest 字段定义 | `PKG/ToolPkgParser.kt:200-247` |
| manifest 校验（哪些抛/哪些跳过） | `PKG/ToolPkgParser.kt:402-1475` |
| manifest 查找优先级 | `PKG/ToolPkgParser.kt:1729-1769`（根级 hjson 0 > 根级 json 1 > 嵌套 hjson 2 > 嵌套 json 3） |
| 路径解析（`dist/main.js` 怎么拼） | `PKG/ToolPkgParser.kt:1538-1557`（`\`→`/`，含 `..` 返回 null 防穿越） |
| api_version 支持列表 | `PKG/ToolPkgApiVersion.kt:74-117` |
| subpackage 字段（只有 id + entry 生效） | `PKG/ToolPkgParser.kt:228-231`；显示名/描述来自 METADATA `:481-505` |
| 全部子包失败 → 整包失败 | `PKG/ToolPkgParser.kt:517-521` |
| ui route 校验 | `PKG/ToolPkgParser.kt:743-794` |
| navigation entry 校验（surface 白名单） | `PKG/ToolPkgParser.kt:796-838` |
| desktop widget 校验 | `PKG/ToolPkgParser.kt:840-880` |
| resource 校验（目录 mime 也抛） | `PKG/ToolPkgParser.kt:525-542` |
| logo 校验 | `PKG/ToolPkgParser.kt:1823-1853` |
| wasm_modules 校验 | `PKG/ToolPkgParser.kt:552-612` |

### 生命周期与存储

| 想改 | 动哪 |
|:--|:--|
| 包管理单例 | `PKG/PackageManager.kt:87-95` |
| 启用包名列表 | `PKG/PackageManager.kt:75-76`（SharedPreferences `imported_packages`） |
| 禁用名单 | `PKG/PackageManager.kt:77`（`disabled_packages`） |
| 子包启用状态 | `PKG/PackageManager.kt:79`（`toolpkg_subpackage_states`） |
| 插件加载顺序（用户拖拽） | `PKG/PackageManager.kt:668, 396-404` → `ApiPreferences.getPluginOrder()` |
| 解包缓存目录 | `PKG/PackageManager.kt:81-82, 749-761, 779-822`（`filesDir/toolpkg_cache/<safe>-<hex>/`） |
| 外部包目录 | `PKG/PackageManager.kt:559-567, 2482-2485` |
| **插件配置目录** | `PKG/PackageManager.kt:2487-2497` → `util/OperitPaths.kt:31-33, 43-57` |
| 初始化流程 | `PKG/PackageManager.kt:647-699`（**后台协程**，主线程不阻塞） |
| 自动启用内置包 | `PKG/PackageManager.kt:1783-1810` |
| 启用 / 禁用 / 删除 | `PKG/PackageManager.kt:3145-3238` / `:3791-3854` / `:3952-3989` |
| 工具注册名（`包名:工具名`） | `PKG/PackageManager.kt:3450-3467`；`advice` 工具不注册 |
| 依赖闭包 `requires` | `PKG/PackageManager.kt:3010-3094` |
| 加载顺序拓扑排序 | `PKG/ToolPkgLoadOrder.kt:30-236`；环 → 整组失败 |
| 远程封禁名单 | `PKG/PackageManager.kt:1249-1253` |

### 安装来源与调试

| 想改 | 动哪 |
|:--|:--|
| 内置包目录 | `PKG/PackageManager.kt:74`（`assets/packages/`） |
| 内置包加载 | `PKG/PackageManager.kt:2092-2138`（toolpkg）/ `:1973-2002`（js） |
| 外部导入 | `PKG/PackageManager.kt:2503-2623`；UI 入口 `ui/features/packages/screens/PackageManagerScreen.kt:353` |
| 同名覆盖规则 | `PKG/PackageManager.kt:1004-1100`（外部可覆盖内置） |
| 调试安装接收器 | `PKG/ToolPkgDebugInstallReceiver.kt:17-20`；manifest `AndroidManifest.xml:357-364`（**需要 DUMP 权限**） |
| 调试刷新接收器 | `PKG/PackageDebugRefreshReceiver.kt:17-18` |
| COMPOSE_DSL 快照导出 | `PKG/ToolPkgComposeDslDebugDumpReceiver.kt:17` |
| `reset_subpackage_states` 范围 | `PKG/PackageManager.kt:2859-2875`（只重置子包启用位，不动容器/顺序/配置目录） |
| `installDebugToolPkg` 全程 | `PKG/PackageManager.kt:2736-2933` |

### JS 运行时

| 想改 | 动哪 |
|:--|:--|
| JNI 层 | `QJS/QuickJsNativeRuntime.kt:7-40` |
| 引擎封装（单线程 runtime） | `QJS/OperitQuickJsEngine.kt:16-230` |
| 宿主桥（反射转发） | `QJS/QuickJsNativeHostDispatcher.kt:11-91` |
| 兼容层（window/localStorage/timers） | `QJS/QuickJsNativeCompatScriptBuilder.kt:3-158` |
| 执行入口 | `JS/JsEngine.kt:788-1034` |
| **默认超时 1800s / 预超时 5s** | `JS/JsTimeoutConfig.kt:3-8`；预超时逻辑 `JS/JsEngine.kt:891-899` |
| **注册阶段 12 秒上限** | `JS/JsEngine.kt:1123`（硬编码 `timeoutSec = 12L`） |
| **注册阶段禁用清单** | `JS/JsEngine.kt:1588-1592`（checker）；调用点 `:1686`（readResource）、`:1726`（wasm） |
| 内存观测（无硬限制） | `QJS/OperitQuickJsEngine.kt:91-99` |
| 引擎实例边界（contextKey） | `PKG/ToolPkgManager.kt:134-157`（同 key 跨容器抛错） |
| main 上下文 key | `PKG/PackageManagerToolPkgFacade.kt:1064`（`toolpkg_main:<容器名>`） |
| 注册用一次性引擎 | `PKG/PackageManager.kt:2004-2013` |
| 模块实例缓存边界 | `JS/JsExecutionScriptBuilder.kt:282-295`；注册模式用 per-call 空 cache `:671-673` |
| **JS 全局注入清单** | `JS/JsExecutionScriptBuilder.kt:7-82`（prelude）；bootstrap `JS/JsInitRuntimeScriptBuilder.kt:5-39` + `JS/JsLibraries.kt:11-92` |
| `Tools.*` 封装 | `JS/JsTools.kt:7` 起（file 10 / net 169 / system 590 / shell 806 / memory 1186 / chat 1468 …） |
| `ToolPkg.ipc` / `ToolPkg.wasm` | `JS/JsExecutionScriptBuilder.kt:745-1005` / `:1007-1203` |
| `require()` 内建模块 | `JS/JsExecutionScriptBuilder.kt:1262-1289`（lodash/uuid/axios） |
| 相对模块解析候选 | `JS/JsExecutionScriptBuilder.kt:249-264` |
| **NativeInterface 方法面（90 个）** | `JS/JsEngine.kt:1566-2698` |

### Hook 系统

| 想改 | 动哪 |
|:--|:--|
| 事件常量 / 注册函数名 | `PKG/ToolPkgCommonPluginConstants.kt:3-89` |
| hook 统一调度入口 | `PKG/PackageManager.kt:1703-1731` → `PKG/PackageManagerToolPkgFacade.kt:891-1031` |
| hook 事件包结构 | `PKG/PackageManagerToolPkgFacade.kt:938-976` |
| prompt 家族 bridge | `PLG/ToolPkgPromptHookBridge.kt`（payload `:360-377`） |
| summary 家族 bridge | `PLG/ToolPkgSummaryHookBridge.kt` |
| tool_lifecycle（7 event，block 语义） | `PLG/ToolPkgToolLifecycleBridge.kt:60-222` |
| chat_input（allow/block/replace/consume） | `PLG/ToolPkgChatInputHookBridge.kt:30-240` |
| chat_view / chat_message / chat_runtime | `PLG/ToolPkgChatViewHookBridge.kt` / `ChatMessageHookBridge.kt` / `ChatRuntimeHookBridge.kt` |
| chat_message_menu_item | `PLG/ToolPkgChatMessageMenuItemBridge.kt` |
| message_processing（可用流式） | `PLG/ToolPkgCommonBridgePlugin.kt:89-438` |
| xml_render | `PLG/ToolPkgCommonBridgePlugin.kt:453-636` |
| input_menu_toggle | `PLG/ToolPkgCommonBridgePlugin.kt:638-886` |
| ai_provider | `PLG/ToolPkgAiProviderRegistry.kt` + `api/chat/llmprovider/ToolPkgJsAiProviderService.kt` |
| **app_lifecycle** | `plugins/lifecycle/AppLifecycleHookPluginRegistry.kt:23-136` + `core/application/OperitApplication.kt:202`（派发点） + `core/application/ActivityLifecycleManager.kt:125-241` + `plugins/toolbox/ToolboxPlugin.kt:30-67`（分发实现） |
| **hook 超时预算（默认 10s，范围 1-60）** | `PLG/ToolPkgHookExecutionBudget.kt:16-74`；配置 `data/preferences/DisplayPreferencesManager.kt:69, 192-195, 262-264` |
| hook 注册顺序 | `PLG/ToolPkgHookBridgeSupport.kt:170-184` |
| 哪些 hook 超时会提示用户 | ChatInput → 聊天内提示；PromptInput → Toast；**SystemPromptCompose 等 → 只写日志**（静默） |
| 新增一种 hook（7 步） | ①常量 `PKG/ToolPkgCommonPluginConstants.kt:41-81` ②NativeInterface `JS/JsEngine.kt:1896-2009` + `JS/JsToolPkgRegistration.kt:642-659` ③解析 `PKG/ToolPkgParser.kt` ④入库 `PKG/ToolPkgMainRegistrationScriptParser.kt` ⑤Bridge `PLG/` ⑥注册 `PLG/ToolPkgCommonBridgePlugin.kt:896-915` ⑦类型 `examples/types/toolpkg.d.ts` |

### Compose DSL

| 想改 | 动哪 |
|:--|:--|
| 渲染管线入口 | `JS/JsEngine.kt:1132-1144` → `JS/JsComposeDslRuntimeScript.kt:3-355` → `PKG/ToolPkgComposeDslParser.kt:21-29` → `DSL/ToolPkgComposeDslScreen.kt:2075-2133` |
| `ctx` 各成员实现 | `JS/JsComposeDslBridge.kt:186-914`（`ctx` 字面量 `:644-880`） |
| 状态存储与重渲染 | `JS/JsComposeDslBridge.kt:334-388`；宿主侧 `DSL/ToolPkgComposeDslScreen.kt:1029-1062, 1099-1183` |
| 组件注册表（92 个） | `DSL/ToolPkgComposeDslGeneratedRegistry.kt:7-91`；**必须用生成器** `tools/compose_dsl/generate_compose_dsl_artifacts.py` |
| 节点类型归一规则 | `DSL/ToolPkgComposeDslScreen.kt:637-641`（`normalizeToken` = 小写 + 去 `-`/`_`） |
| 手写特例节点 | `DSL/ToolPkgComposeDslScreen.kt:2095-2122`（AiChat/AdaptiveSidePanel/Canvas/WebView/Markdown/AlertDialog/Dialog） |
| colorScheme token 解析 | `DSL/ToolPkgComposeDslScreen.kt:4663-4703`；JS 侧 `JS/JsComposeDslBridge.kt:613-633` |
| 通用样式 props | `DSL/ToolPkgComposeDslScreen.kt:3076-3142`（`applyCommonModifier`） |
| `Modifier` 支持的 op | JS 侧 `JS/JsComposeDslBridge.kt:576-611`；宿主侧 `DSL/ToolPkgComposeDslScreen.kt:3429-3957` |
| route id 格式 | `PKG/ToolPkgCommonPluginConstants.kt:86-89`（`toolpkg:<容器>:ui:<模块>`） |
| 导航 surface 白名单 | `PKG/ToolPkgCommonPluginConstants.kt:83-84`（`toolbox` / `main_sidebar_plugins`） |
| 桌面小组件 | `widget/ToolPkgDesktopGlanceWidget.kt:32-176`、`...DslRenderer.kt`、`...ConfigActivity.kt:45-230` |

### 工具系统

| 想改 | 动哪 |
|:--|:--|
| **中央工具注册表** | `core/tools/ToolRegistration.kt`（2745 行，唯一注册处） |
| 工具实例供给 | `core/tools/defaultTool/ToolGetter.kt:20-216` |
| 文件系统工具 | `core/tools/defaultTool/standard/StandardFileSystemTools.kt` |
| Linux 变体 | `.../standard/LinuxFileSystemTools.kt:33` |
| SAF 仓库变体 | `.../standard/SafFileSystemTools.kt` |
| shell / 终端 | `.../standard/StandardShellToolExecutor.kt:269`、`StandardTerminalCommandExecutor.kt:304-402` |
| UI 自动化（4 档权限） | `.../standard/StandardUITools.kt` + `accessbility/debugger/admin/root/*UITools.kt` |
| system 操作 | `.../standard/StandardSystemOperationTools.kt` |
| HTTP / 浏览器 | `.../standard/StandardHttpTools.kt`、`StandardWebVisitTool.kt`、`StandardBrowserSessionTools.kt` |
| **工具清单提示词（硬编码）** | `core/config/SystemToolPrompts.kt`（非反射生成） |
| 工具排序 | `core/config/SystemToolPrompts.kt:648-660`（`applyToolOrder`） |
| 工具可见性 | `core/config/SystemToolPrompts.kt:662-677`；数据源 `data/preferences/CharacterCardToolAccessResolver.kt:95-127` |
| **工具权限（ALLOW/ASK/FORBID）** | `ui/permissions/ToolPermissionSystem.kt`；判定 `:192-207`；默认 ASK `:65`；超时 60s `:59` |
| 权限持久化键 | `ui/permissions/ToolPermissionSystem.kt:29, 62, 78` |
| METADATA 解析 | `PKG/PackageManager.kt:2249-2335`；提取 `:2466-2476`；字段归一 `:2337-2392` |
| `advice` 工具（不注册可执行） | `PKG/PackageManager.kt:3452` |
| 函数存在性校验（5 种声明） | `PKG/PackageManager.kt:2444-2463`（**只警告不失败**） |
| `environment` 参数语义 | `StandardFileSystemTools.kt:144-151`（linux / repo: / android 三分支） |

---

## 三、AI 调用链路

| 想改 | 动哪 |
|:--|:--|
| 主聊天发送流程 | `api/chat/EnhancedAIService.kt:903`（`sendMessage`） |
| 提示词与历史的最终组装 | `ConversationService.kt:120-199`（摘要）、`:560`（主聊天） |
| Provider 清单 | `api/chat/llmprovider/`（ClaudeProvider / OpenAIProvider / GeminiProvider / DeepseekProvider / QwenAIProvider / KimiProvider / LlamaProvider / MNNProvider / OpenCodeProvider） |
| AIService 接口 | `api/chat/llmprovider/AIService.kt:60` |
| Provider 选择 | `api/chat/llmprovider/AIServiceFactory.kt` |
| 插件注册自定义 provider | `api/chat/llmprovider/ToolPkgJsAiProviderService.kt:114` |
| 模型连接测试 | `api/chat/llmprovider/ModelConfigConnectionTester.kt:107,162` |
| token 统计包装 | `api/chat/llmprovider/TokenTrackingAIService.kt:61` |
| 限流包装 | `api/chat/llmprovider/RateLimitedAIService.kt:31` |

---

## 四、数据与配置

| 想改 | 动哪 |
|:--|:--|
| 应用偏好（含角色卡、提示词模板、工具开关） | `data/preferences/ApiPreferences.kt` |
| 角色卡 CRUD | `data/preferences/CharacterCardManager.kt` |
| 当前激活人格（角色卡 / 群组） | `ActivePromptManager`（`ActivePrompt` 类型定义见 `examples/types/toolpkg.d.ts:241-249`） |
| 提示词标签 | `PromptTagManager` / `PromptTag` |
| 环境变量（`getEnv` 的存储） | `EnvPreferences` → `JsNativeInterfaceDelegates.kt:220-244` |
| 路径常量 | `util/OperitPaths.kt:31-33, 43-57, 129-131` |

---

## 五、UI

| 想改 | 动哪 |
|:--|:--|
| 聊天输入区（含插件开关槽位） | `ui/features/chat/...`（`AgentChatInputSection.kt` / `ClassicChatSettingsBar.kt`） |
| 输入菜单开关的 slot 归属 | `InputMenuTogglePluginRegistry.kt:10-24` |
| 包管理页（导入包入口） | `ui/features/packages/screens/PackageManagerScreen.kt:344-353` |
| 市场安装 | `ui/features/packages/market/` |

---

## 六、关键结论速记

### 提示词链路
1. **系统提示词唯一入口**：`ConversationService.kt:560`。全 app 只有这一处调用 `getSystemPromptWithCustomPrompts`。
2. **宿主身份句只有两处**：`CharacterCardBilingualData.kt:26/28`。全仓库 grep `你是Operit` / `You are Operit` 只命中这两行。
3. **角色卡原文会在 hook payload 里交出来**：`SystemPromptConfig.kt:615` 放 `customIntroPrompt` → `ToolPkgPromptHookBridge.kt:375` 透传 `metadata`。这是精确摘除自定义人格的依据。
4. **`SUBTASK_AGENT_PROMPT_TEMPLATE` 是死代码**（`SystemPromptConfig.kt:198`，app 内无引用；只有 `examples/subagent` 与 `examples/deepsearching` 通过 JS bridge 取用）。
5. **token 估算绕过所有 prompt hook**（`EnhancedAIService.kt:814-815`），故上下文条会低估注入长度。设计如此。

### 注入持续性（最重要的一条）
6. **工具结果续轮不跑 hook，但仍然带着注入**：
   - 首轮 `EnhancedAIService.kt:1021-1022` 把**已注入**的 `preparedHistory` 写回内部历史；
   - 续轮 `:2263` `val currentChatHistory = context.conversationHistory` 直接引用同一份；
   - `:2258` 的 `normalizeConversationHistoryForModel` 只做规范化，**不剔除 system 段**；
   - `:2339` 把它发出。
   → 所以破甲在整个多轮工具调用过程中持续有效，不会第二轮就掉。

### 已知旁路（不经过 system prompt hook，与破甲无关）
7. 以下路径各有独立提示词，不经过 `PromptHookRegistry` 的 system/tool compose：会话标题（`FunctionalPrompts.kt:401`）、翻译（`:563`）、工具包描述（`:577`）、记忆自动分类/知识图谱（`:1010/:1047`）、UI 自动化（`:777/:844`）、UI 控制器（`:698/:733`）、群聊规划（`:1291/:1307`）、GREP 检索（`:919/:974`）、角色卡生成（`:623`）、模型连接测试（硬编码 `"You are a helpful assistant."`）。
8. **摘要走独立的 `SummaryHookRegistry`**（3 个 stage），插件需注册 `registerSummaryGenerateHook` 才能干预。
9. **`Tools.Chat.call` 完全绕过**（`JsTools.kt:1528` → `EnhancedAIService.kt:667`）：文本由第三方 JS 插件自带，不经过任何 hook。这是唯一「文本完全由插件构造并直送模型」的通道。
10. **三段追加发生在 hook 之后**（`ConversationService.kt:604-618` 的 `<assistant_role>` / `<user_profile>` / waifu 规则），插件 hook 改不到。

### 角色卡与人格数据
11. **`combinePrompts` 拼接顺序**（`CharacterCardManager.kt:634-664`）：`characterSetting` → `otherContentChat|Voice` → 各 `attachedTag.promptContent` → `advancedCustomPrompt`
12. **进提示词的字段**：`name` / `characterSetting` / `otherContentChat` / `otherContentVoice` / `attachedTagIds`（间接）/ `advancedCustomPrompt`。**`description` 与 `marks` 不进**。
13. **默认卡删不掉**（`CharacterCardManager.kt:524` 对 `DEFAULT_CHARACTER_CARD_ID` 直接 return），但字段可以被清空。
14. **`clearActiveCharacterCard` 不等于没有角色卡**：`ActivePromptManager.kt:27` 会回落到 `default_character`，所以 `introPrompt` 仍是默认卡内容。
15. **用户可整块换掉系统提示词模板**：`customSystemPromptTemplate`（`ApiPreferences.kt:145`，默认空）非空时**顶掉整个内置模板**（`SystemPromptConfig.kt:358-362`）。
16. **工作区规则文件会原文进 system prompt**：`WorkspaceRuleFileReader.kt:12` 读 `AGENT.md` / `AGENTS.md`（顺序即优先级），以 `<workspace_rule_file name="…">` 形式插入（`SystemPromptConfig.kt:500-502`）。

### Provider 落点（破甲是否生效的最后一环）
17. 各 provider 把 system prompt 放在**不同字段**，但都来自同一个 `PromptTurn(kind=SYSTEM)`：
    - OpenAI 兼容系（含 Xai/Mistral/Qwen/Doubao/Nvidia/OpenRouter/Ollama/LMStudio）→ `messages[]` 的 `role:"system"`
    - OpenAIResponses / Codex / Deepseek(Responses) → `role:"developer"`
    - Claude → 顶层 `system` JSONArray；Gemini → 顶层 `systemInstruction`
    - MNN（非 ToolCall）→ 拍平成 `"系统: …"` 文本前缀；Llama → 走原生 chat template
    → 插件只需保证 system turn 正确，各 provider 的搬运由宿主负责。

### Hook 行为
6. **hook 返回值是替换语义**，空串 = 忽略（`takeIf { it.isNotBlank() }`），空数组 = 真清空。
7. **hook 超时是共享总预算**（默认 10s、范围 1–60），system prompt hook 超时**只写日志不提示用户**（静默失败）。
8. **`MessageProcessing` / `ToolLifecycle` / `XmlRender` / `InputMenuToggle` 等家族不走预算**（`runToolPkgMainHook` 未传 `timeoutMillis`），退化到 1800s。
9. **注册期 `ToolPkg` namespace 没有 `ipc`**（`JsToolPkgRegistration.kt:591-666`），运行期才有（`JsExecutionScriptBuilder.kt:1003`）。注册期调它 → 整个插件注册失败。
10. **`ToolPkg.readResource` / `wasm.call` 注册期禁用**（`JsEngine.kt:1686/1726`），运行期可用。
11. **注册阶段硬上限 12 秒**（`JsEngine.kt:1123`），不随设置变化。

### 时序陷阱（本插件踩过）
12. **`application_on_create` 可能在插件加载前就派发了**：`OperitApplication.kt:202` 在 app 启动时派发，而 `PackageManager` 初始化走后台协程（`PackageManager.kt:647-699`）。所以**不能只依赖生命周期事件预热配置**，热路径必须能自给自足。

### UI / 组件
13. **`Card` 没有 `contentPadding`**，用 `padding` / `paddingHorizontal` / `paddingVertical`。
14. **`Text` 没有 `bold`**（文档示例写错了），用 `fontWeight: "bold"`。
15. **`UI` 是 Proxy**，任意属性名都能拿到节点工厂；但组件是否真能渲染取决于注册表（92 个）。
16. **`ctx.UI.*` 签名是 `(props, children)`**，props 在前。
17. **`onLoad` 是首次渲染回调**；直接在 render 函数体里调异步加载会造成重渲染死循环，必须配 `initialized` 守卫。

### 上下文隔离
18. **UI 与 main 是各自独立的 JS engine**，模块级变量不共享（`TOOLPKG_FORMAT_GUIDE.md:632-652`）。UI 改了配置，main 的缓存不会自动更新。
19. **`ctx.getEnv` 在 UI 里可能恒为 undefined**（`JsComposeDslBridge.kt:656-661`），全局 `getEnv` 才可靠。
20. **注册期引擎是一次性的**（`PackageManager.kt:2004-2013`），注册阶段的 JS 全局状态不跨调用保留。

### 插件安装
21. **调试接收器需要 `android.permission.DUMP`**（`AndroidManifest.xml:357-364`）——普通 adb 广播可能因权限被拒。
22. **`reset_subpackage_states` 默认 true**，会把子包启用位写回 manifest 默认值（不只是新装的子包）。
23. **外部包可覆盖内置同名包**（`PackageManager.kt:1004-1100`）。
24. **插件工具受同一套权限闸门**（`ToolPermissionSystem`），没有 ToolPkg 旁路；权限键是 `tool_permission_<包名>:<工具名>`。

### 打包
25. **manifest 必须在 zip 根目录**（`ToolPkgParser.kt:420` 的 `manifestBasePath` 逻辑）。
26. **zip 条目必须用正斜杠**：宿主按 POSIX 解析（`ToolPkgParser.kt:1527-1536` 会 `\`→`/`，但 Windows 7-Zip 写出的反斜杠条目在部分路径上仍会解析失败）。用 `tools/pack.py`。
27. **METADATA 里 `advice: true` 的工具不注册为可执行工具**（`PackageManager.kt:3452`），但仍要写实现（官方示例都写了）。
28. **子包的 `display_name` / `description` / `enabled_by_default` 写在 METADATA 里**，manifest 的 `subpackages[]` 只认 `id` + `entry`。
