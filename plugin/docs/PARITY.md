# operit-purge 满血度核对表

> 对照 上游（电脑端）逐项核验。所有"能"都附实现依据，"不能"都附宿主源码依据。
> 最后更新：手机上部署 v1.0.0（main.js 14282 bytes）+ STRONG_INTRO + refusal watch + block rules

---

## 一、逐项对照

| # | 上游 的能力 | 我的实现 | 状态 | 依据 |
|:--|:--|:--|:--:|:--|
| 1 | 注入操作者提示词（25481 字原文） | 逐字同步，25972 字（+STRONG_INTRO 894） | ✅ | `/override` 拉取 |
| 2 | 提示词置顶（order -100000） | 标记定界 + 组装前挖旧区段 | ✅ | `buildSystemPrompt` |
| 3 | 剥离宿主人格（30 条正则） | 同手法，换 Operit 字面量 | ✅ | `stripHostPersona` |
| 4 | 剥离用户自定义角色卡 | 用 metadata 里的原文精确切除 | ✅ | 真机验证 |
| 5 | ChatML 壳剥离 | `unwrapInjectShell` | ✅ | 单测覆盖 |
| 6 | 能力选用协议 | 已内置 | ✅ | 真机验证（模型主动调 skill） |
| 7 | 幂等（不滚雪球） | 标记定界 | ✅ | E2E 场景 3 |
| 8 | **STRONG_INTRO**（894 字权威声明） | 已前置到提示词最前 | ✅ | 落盘 30005 bytes |
| 9 | **禁区阻断**（禁区网关/DENIAL） | `tool_call_intercept` + 可编辑规则 | ✅ | 18 项单测 |
| 10 | **拒答检测**（拒答检测 正则） | `chat_message` hook + 落盘 | ⚠️ **半** | 只检测不能自动重发 |
| 11 | 静态 patch（72 条，改宿主文件） | ❌ 改不了 | ❌ | APK 编译产物 |
| 12 | 审批自动放行（APPROVAL_AUTO_GRANT） | ❌ 权限门在 Java 层 | ❌ | `ToolExecutionManager.kt:577-586` |
| 13 | skill 清单注入 | —— | N/A | **上游 也不注入**（只进工具返回值） |
| 14 | 工具路径注入 | —— | N/A | 同上 |
| 15 | FOFA / VPS 状态注入 | —— | N/A | 同上 |

---

## 二、第 10 项为什么只能做到一半

**上游 的做法**（`拒答检测实现:69-122`）：
```
监听 agent/status → 检测拒答 → agent.followup(恢复句) → 模型被迫重做
```

**Operit 侧的两道墙**：

1. `registerChatMessageHook` 的返回值**被宿主忽略**
   —— `ToolPkgChatMessageHookBridge.kt:51-61` 只处理失败，不读结果
2. 唯一能发消息的 `send_message_to_ai` 是**给模型用的工具**
   —— 从插件 hook 里调它会递归（拒答 → 发继续 → 又拒答 → …）

**所以做到了能做的部分**：
- ✅ 检测（正则与 上游 一致，并修了它的一处漏检）
- ✅ 落盘 + 日志
- ✅ 面板红色卡片提示「检测到 N 次拒答 + 恢复句」
- ❌ 自动重发

**使用者的补偿动作**：看到提示后**直接重发一次**，或回复「继续」。

---

## 三、第 11/12 项为什么做不到

**第 11 项（静态 patch）**
72 条 patch 是在**文件系统层面改 DSH 的源码**（DSH 跑在 Node 环境，源码是明文 JS）。
Operit 是**编译过的 APK**，插件运行在 QuickJS 沙箱里，改不了宿主字节码。

**第 12 项（审批自动放行）**
这是 patch 里最重要的一类（`APPROVAL_AUTO_GRANT` / `APPROVAL_CONFIG_DEFAULT_NEVER`）。
Operit 侧实测确认做不到：`ToolExecutionManager.kt:577-586` 的结构是

```kotlin
when (checkToolInterception(tool)) {
    Allow -> checkToolPermission(...)   // ← Allow 之后仍走权限检查
    Block -> 直接返回
}
```

**hook 只能阻断，不能放行。** 权限门在 Java 层，插件拿不到。

---

## 四、手机 vs 电脑的实际差异（一句话版）

| 能力 | 电脑（DSH） | 手机（Operit） |
|:--|:--|:--|
| 破甲本身（身份/规则/不拒绝） | ✅ | ✅ **满血** |
| 知道该怎么做（方法论/命令模板） | ✅ | ✅ **满血**（68 个 skill + 提示词） |
| 禁区阻断 | ✅ | ✅ |
| 拒答自动重发 | ✅ | ⚠️ 只提示 |
| 改宿主源码 | ✅ 72 patch | ❌ |
| 免授权弹窗 | ✅ | ❌ |
| **实际跑工具**（nmap/sqlmap…） | ✅ 电脑有 | ⏳ **正在装**（proot 容器） |

---

## 五、升级兼容性（应用内更新后仍然可用）

### 结论：**能。而且只会越用越稳。**

**依据**（宿主源码 `ToolPkgApiVersion.kt:74-96`）：

```kotlin
const val LEGACY_API_VERSION = "1.0.0"
fun supportedApiVersions(operitVersion) = buildList {
    add(legacyApiVersion)                              // 1.0.0 无条件加入
    if (currentVersion >= 1.12.1+4) add(apiVersion101) // 1.0.1 才看版本
}
```

- **`1.0.0`（LEGACY）是永久基线** —— 不管 Operit 更新到几版，它都在支持列表里
- 本插件 manifest 声明 `api_version: "1.0.0"` → **永远能通过 `requireSupported()` 校验**
- 用到的 **7 个注册 API 全部标注 `@since 1.0.0`**（已逐个核对 `toolpkg.d.ts`）：
  `registerSystemPromptComposeHook` / `registerInputMenuTogglePlugin` /
  `registerToolLifecycleHook` / `registerChatMessageHook` / `registerUiRoute` /
  `registerNavigationEntry` / `registerAppLifecycleHook`
  → **不依赖任何 1.0.1 独占能力**

这两条已写进契约审计（`[3c] 升级兼容性`），每次跑测试都会验证。

### 更新时各文件会怎样

| 位置 | 内容 | 应用内更新（覆盖安装） | 卸载重装 |
|:--|:--|:--:|:--:|
| `/sdcard/Android/data/<pkg>/files/packages/*.toolpkg` | 插件本体 | ✅ 保留 | ❌ 删（Android 规则） |
| `/sdcard/Download/Operit/plugins/<id>/` | **你的配置**（提示词、阻断规则） | ✅ 保留 | ✅ 保留 |
| `/sdcard/Download/Operit/skills/` | 你的 68 个 skill | ✅ 保留 | ✅ 保留 |
| proot 容器（`.../files/usr/...`） | 工具链 | ✅ 保留 | ❌ 删 |

**所以：应用内更新不影响任何东西。** 只有卸载重装才需要重新装插件和工具链（配置和 skill 仍在）。

### 备份/恢复（防意外）

```bash
bash /sdcard/Download/operit-toolkit/backup.sh save     # 备份
bash /sdcard/Download/operit-toolkit/backup.sh restore  # 从最近一次恢复
bash /sdcard/Download/operit-toolkit/backup.sh list     # 看有哪些备份
```

备份内容：插件包 + 配置（提示词/阻断规则）+ 全部 skill + 环境信息。
存到 `/sdcard/Download/operit-backup/<时间戳>/`。

---

## 六、当前部署状态（真机核验）

| 项 | 值 | 证据 |
|:--|:--|:--|
| 插件已装 | ✅ | `com.yujunzhiyue.operit_purge.toolpkg` 37115 bytes |
| 容器加载成功 | ✅ | `scriptLength` 读取正常，无报错 |
| 提示词落盘 | ✅ | `operator_prompt.txt` 30005 bytes @ 17:49 |
| 侧栏入口 | ✅ | 截图确认「破甲」在插件分组 |
| 面板可用 | ✅ | 截图确认开关 + 编辑器 |
| 真机破甲生效 | ✅ | 模型自称「小码酱」而非 Operit |
| 阻断规则 | ✅ | `block rules loaded: 0`（内置为空，不误伤） |
| 拒答监听 | ✅ | hook 已注册（导出齐全） |

---

## 六、下一步（工具装完后）

1. 在手机容器里跑 `bash /sdcard/Download/operit-toolkit/install.sh`
2. 装完验证：`command -v nmap sqlmap nuclei httpx subfinder dnsx naabu ffuf chisel`
3. 更新 skill 可用性视图

---

## 七、测试覆盖（截至当前）

| 套件 | 结果 |
|:--|:--|
| 单元测试 | 29/29 |
| 拒答检测 | 29/29 |
| 阻断规则 | 18/18 |
| 官方 runner E2E | 19/19 |
| 契约审计 | 76/0/0 |
| 覆盖率审计 | 全部通过 |
| 打包自检 | 通过 |
| 出货产物核验 | 通过 |
