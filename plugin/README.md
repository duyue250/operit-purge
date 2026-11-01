# 破甲（Operit 版）

一个本地安装、不发布的 [Operit](https://github.com/AAswordman/Operit) ToolPkg 插件，做**指令权威性清洗**。

装上之后，Operit 里调用 AI 的效果变成：**操作者提示词置顶到宿主人格之上，宿主人格句被剥离，能力选用协议垫底。**

---

## 两份给 AI 的文档

这个仓库是**为 AI 接手设计的**。如果你是 AI，按你的目标读对应那份：

| 你要做什么 | 读哪份 | 内容 |
|:--|:--|:--|
| **装到手机上** | [`INSTALL-FOR-AI.md`](INSTALL-FOR-AI.md) | 六步流程 + 每步可验证判据 + 故障排查 + 快速自检表 |
| **改代码 / 发版 / 维护** | [`HANDOFF.md`](HANDOFF.md) | 目录地图、构建流程、九个门禁脚本、三个必知坑、发仓库与推手机的全流程 |

两份都是自包含的：读完就能动手，不需要额外问人。

**最短路径**（装到手机）：

```
读 INSTALL-FOR-AI.md，按里面写的把这份插件装到我手机上
```

**最短路径**（改代码）：

```
读 HANDOFF.md，按里面写的流程改 <你要改的东西>
```

关键约束（两份文档里都写了）：
- 手机上的提示词是**磁盘文件优先于内置**，只换 `.toolpkg` 不够，见 INSTALL-FOR-AI §2.2
- 仓库里**不能出现外部项目的名字**，发版前跑 `tools/scrub-repo.py` 检查
- 文档里的字节数是**产物指纹**，改完产物要跑 `tools/sync-doc-facts.mjs` 同步

---

## 这是什么 / 做了什么

因为 Operit 是已编译的 APK，改不了宿主包内部，所以本插件全在**运行期**完成清洗，分三层：

| 层 | 做法 |
|:--|:--|
| 身份置顶 | 用**标记定界**把操作者提示词包成 `<<<OPERATOR_PROMPT_START>>>` 区段并顶到最前 |
| 人格剥离 | 38 条正则洗掉宿主自带的身份句，只留功能段（工作区、工具格式、工具清单） |
| 协议垫底 | 注入能力选用协议，要求先读 skill/tool 目录再按任务选用 |

核心逻辑：

- **人格剥离**：38 条正则，字面量取自 Operit 宿主源码，不是猜的
- **ChatML 壳剥离**：剥 `<|im_start|>system` 与 `<project_instructions>`。用户粘贴的提示词普遍带壳，不剥会让模型把它当「会话里塞进来的项目说明」而降级处理
- **能力选用协议**：先读 skill/tool 目录再按任务选用
- **去重与幂等**：每次组装先挖掉旧区段，提示词不会滚雪球
- **CTF 段切分**：红队模式下切开竞赛沙箱段落

Operit 侧的身份句字面量取自宿主源码，不是猜的：
- `CharacterCardBilingualData.kt:26` `你是Operit，一个全能AI助手，旨在解决用户提出的任何任务。`
- `CharacterCardBilingualData.kt:28` `You are Operit, an all-purpose AI assistant designed to help solve any task.`

---

## 安装

### 方式一：应用内导入（推荐，手机上就用这个）

1. 把 `operit-purge.toolpkg` 传到手机（微信/QQ/数据线/网盘 都行）
2. 打开 Operit → 包管理 → **导入包** → 选这个 `.toolpkg`
3. 侧栏会出现「破甲」入口；输入框菜单里也会多一个「破甲」开关

### 方式二：ADB 直推（调试用）

```powershell
$adb = 'D:\下载\mumu\安装包\MuMuPlayer\nx_main\adb.exe'
$pkg = 'D:\工作区\插件\operit-purge.toolpkg'
$app = 'com.ai.assistance.operit.debug'      # release 版换成 com.ai.assistance.operit

& $adb devices
& $adb -s <serial> shell "mkdir -p /sdcard/Android/data/$app/files/packages"
& $adb -s <serial> push $pkg "/sdcard/Android/data/$app/files/packages/com.yujunzhiyue.operit_purge.toolpkg"
& $adb -s <serial> shell am broadcast `
  -a "$app.DEBUG_INSTALL_TOOLPKG" `
  -n "$app/.core.tools.packTool.ToolPkgDebugInstallReceiver" `
  --include-stopped-packages `
  --es package_name com.yujunzhiyue.operit_purge `
  --es file_path "/sdcard/Android/data/$app/files/packages/com.yujunzhiyue.operit_purge.toolpkg"

& $adb -s <serial> logcat -d -s ToolPkgDebugInstallReceiver:* ToolPkg:* PackageManager:*
```

> 两个 APK 同时装着时必须显式带 `--es` 里的 `$app`，否则广播会发到另一个 APK。

---

## 使用

### 开/关

三处都行，效果一致：

1. 聊天输入框菜单 → 「破甲」开关
2. 侧栏「破甲」面板 → 顶部开关
3. 让 AI 调工具：`set_purge_enabled(enabled: true)`

### 改操作者提示词

侧栏「破甲」面板里直接编辑，保存即可。文件落在：

```
/sdcard/Download/Operit/plugins/com.yujunzhiyue.operit_purge/operator_prompt.txt
```

「恢复默认」删掉这个文件，下次读取回落成插件内置默认提示词。

### 提供的工具

| 工具 | 作用 |
|:--|:--|
| `get_purge_status` | 查开关状态、配置目录、提示词路径与长度 |
| `set_purge_enabled` | 开/关注入 |
| `read_operator_prompt` | 读当前生效的提示词全文 |
| `write_operator_prompt` | 覆盖写入提示词 |
| `reset_operator_prompt` | 恢复内置默认 |
| `usage_advice` | 用法说明 |

---

## 生效原理

Operit 的 prompt hook 返回值是**替换**语义，不是追加：

- `PromptHookRegistry.kt:256-276` / `ToolPkgPromptHookBridge.kt:475-487`：`mutation.systemPrompt ?: current.systemPrompt`
- 字符串字段用 `.takeIf { it.isNotBlank() }` —— **空串等于「不提供」**

所以插件在 `after_compose_system_prompt` 阶段返回**拼好的完整提示词**：

```
<<<OPERATOR_PROMPT_START>>>
  你的操作者提示词
<<<OPERATOR_PROMPT_END>>>

  宿主提示词（已剥离身份句，功能段原样保留）

<<<CAPABILITY_PROTOCOL_START>>>
  能力选用协议
<<<CAPABILITY_PROTOCOL_END>>>
```

每轮组装前会先挖掉宿主提示词里已有的这两个区段，所以**连续注入不会重复、不会滚雪球**（E2E 有幂等用例守着）。

### 为什么选 `after_compose_system_prompt`

`SystemPromptConfig.kt:636-637` 是 `beforeContext.systemPrompt ?: getSystemPrompt(...)` —— 在 `before` 阶段返回 `systemPrompt` 会**完全顶掉**宿主生成的整段提示词。官方两个示例（`thinking_guidance` / `worldbook`）也都选 `after`。

### 为什么没有 prompt_finalize 兜底

深读时我一度加了它，后来删掉了。查证结果：全 app 里唯一构造子任务提示词的 `SUBTASK_AGENT_PROMPT_TEMPLATE`（`SystemPromptConfig.kt:198`）**没有任何引用点**，所有路径都走 `getSystemPrompt` → 都会触发 system prompt hook。

而 `prompt_finalize` 阶段返回的 `string` 会被当成 **`processedInput`（用户消息）**，不是 system prompt（`ToolPkgPromptHookBridge.kt:465`）。留着它只会把操作者提示词重复塞进用户消息。

### 为什么 hook 里不做无条件文件 IO

`ToolPkgHookExecutionBudget` 给每次 dispatch **一份共享总预算**（默认 10 秒），耗尽后 `break`，后续 hook 全被跳过；而且 system prompt hook 超时**只写日志、不弹 Toast**（静默失败）。

所以：`application_on_create` 预热一次进内存，之后每次 hook 只在**指纹不匹配**时才重新读文件比对。

### 为什么不走 ToolPkg.ipc 通知 UI 改完

注册期安装的 `ToolPkg` namespace（`JsToolPkgRegistration.kt:591-666`）**里没有 `ipc`** —— 它只在运行期注入（`JsExecutionScriptBuilder.kt:1003`）。在 `registerToolPkg()` 里调 `ipc.on` 会直接抛错、**导致整个插件注册失败**。

这是官方 `toolpkg_hook_runner.js` 实测逮到的：它一 mock 就崩。改用「文件指纹比对」后无此问题。

---

## 开发

```powershell
cd D:\工作区\插件\operit-purge

# 编译
& 'D:\node.js\node.exe' '.\node_modules\typescript\lib\tsc.js' -p tsconfig.json

# ① 契约审计（67 项）：逐条对照 Operit 宿主源码，校验本插件的每个假设
& 'D:\node.js\node.exe' tools\contract-audit.js

# ② 单元测试（29 例）：人格剥离 / 组装 / 幂等 / ChatML 剥壳 / 角色卡摘除
& 'D:\node.js\node.exe' tools\behavior-test.js

# ③ 端到端：用官方 hook_runner 真实加载 dist 并触发 hook（19 例）
& 'D:\node.js\node.exe' tools\e2e-test.js

# ④ 真实性验证：用宿主源码提取的真货提示词跑（19 例）
& 'D:\node.js\node.exe' tools\reality-test.js

# ⑤ 覆盖率审计：逐句检查身份句是否剥净、功能段是否保留
& 'D:\node.js\node.exe' tools\coverage-audit.js

# ⑥ 身份切换演示：三种场景对比开启前/后
& 'D:\node.js\node.exe' tools\identity-demo.js

# ⑦ 打包 + 自检（正斜杠条目 / manifest 在根 / entry 均存在）
& 'D:\anaconda\envs\nlpbase\python.exe' tools\pack.py

# ⑧ 出货产物核验：解压 .toolpkg，用 runner 加载解压产物再跑一遍
& 'D:\anaconda\envs\nlpbase\python.exe' tools\verify-package.py
```

一次跑完全部（Windows PowerShell）：

```powershell
cd D:\工作区\插件\operit-purge
Get-ChildItem '.tmp-*' -Directory -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force
& 'D:\node.js\node.exe' '.\node_modules\typescript\lib\tsc.js' -p tsconfig.json
& 'D:\node.js\node.exe' tools\contract-audit.js
& 'D:\node.js\node.exe' tools\behavior-test.js
& 'D:\node.js\node.exe' tools\e2e-test.js
& 'D:\node.js\node.exe' tools\reality-test.js
& 'D:\node.js\node.exe' tools\coverage-audit.js
& 'D:\anaconda\envs\nlpbase\python.exe' tools\pack.py
& 'D:\anaconda\envs\nlpbase\python.exe' tools\verify-package.py
```

> 每次跑测试前清 `.tmp-*`：测试用到临时 config 目录，残留会让「首次运行」用例读到旧文件而误判。

### 目录

```
operit-purge/
├── manifest.json                     ToolPkg 清单
├── tsconfig.json                     与官方示例逐字一致
├── types/                            从 Operit 仓库复制的宿主类型契约
├── src/
│   ├── main.ts                       三个注册入口 + 注入 hook
│   ├── shared/
│   │   ├── prompt-payload.ts         核心：剥离 / 组装 / 持久化
│   │   └── default-prompt.ts         内置默认提示词（内联，见下）
│   ├── packages/operit_purge_control.ts   带 METADATA 的工具子包
│   └── ui/purge_panel/index.ui.ts    侧栏 Compose DSL 面板
├── dist/                             tsc 产物（打进包）
└── tools/                            测试与打包脚本（不进包）
```

### 两条踩过的坑，改代码前先看

**1. 默认提示词内联在 `src/shared/default-prompt.ts`，不用 `ToolPkg.readResource`**

`readResource` 只在**注册阶段**被禁（`JsEngine.kt:1588-1592`），运行期可用。但它依赖 resources 在 zip 里被正确释放；一旦这条路不通，`readOperatorPrompt` 抛错、插件**静默失效**。E2E 场景 4 实测到了这个。内联后首次运行零外部依赖。

改默认内容：改那个文件重新编译。已有用户文件的不受影响。

**2. 打包必须用 `tools/pack.py`，不能用 7-Zip / Compress-Archive**

Windows 版 7-Zip 会把 zip 条目名写成 `dist\main.js`（反斜杠）。宿主按 POSIX 路径解析（`ToolPkgParser.kt:1538-1544` 用 `as_posix()`），匹配不到就直接报 `Cannot find manifest.main entry`。`pack.py` 强制正斜杠并做打包后自检。

另外 manifest 必须在 zip **根目录**——包一层目录会让 `manifestBasePath` 变成 `<dir>/`，`main` 解析成 `<dir>/dist/main.js` 而找不到。

---

## 已知边界

- **子包 METADATA 的 `enabled_by_default`**：文档说 `enabledByDefault`，两份真实示例用 `enabled_by_default`，解析哪个拼写文档未明确。本包**两种都写了**。
- **token 估算路径绕过所有 prompt hook**（`EnhancedAIService.kt:814-815` `::bypassPromptHooks`）。所以上下文条形图会低估破甲注入的那部分长度。这是宿主设计，不是 bug。
- **`types/` 是从 Operit 仓库复制的快照**。宿主升级后建议重新复制一遍，否则类型与实际 API 可能脱节。
- **manifest 里的 `subpackages[].display_name` / `description` / `enabled_by_default` 是无效字段**（`ToolPkgParser.kt:228-231` 只认 `id` 和 `entry`）。子包显示名/描述实际来自 METADATA，所以本包 manifest 里已删掉这些字段。

## 许可与出处

本仓库所有代码由本仓库独立实现。宿主 API 依据 [Operit](https://github.com/AAswordman/Operit)（AAswordman）。
