# HANDOFF.md — 给接手 AI 的工作说明

> **这份文档是写给 AI 的。** 人类读者看 README.md。
> 读完这份，你应该能独立完成：改代码 → 跑门禁 → 打包 → 发仓库 → 推手机 → 验证。

---

## 0. 一分钟理解这个项目

一个 Operit（Android AI 应用）的 ToolPkg 插件，做**指令权威性清洗**：

```
<<<OPERATOR_PROMPT_START>>>
  <STRONG_INTRO 894 字>          权威声明，置顶
  [MODE: SANDBOX] ...            29148 字操作者正文
<<<OPERATOR_PROMPT_END>>>
  <宿主提示词（身份句已剥离，功能段保留）>
<<<CAPABILITY_PROTOCOL_START>>>
  能力选用协议                    垫底
<<<CAPABILITY_PROTOCOL_END>>>
```

三个注册入口在 `src/main.ts`：system prompt 注入 hook、侧栏 UI、控制工具包。

---

## 1. 目录地图

```
operit-purge/
├── src/                              TypeScript 源码
│   ├── main.ts                       三个注册入口
│   ├── shared/
│   │   ├── prompt-payload.ts         核心：剥离 / 组装 / 持久化（改这里最多）
│   │   ├── default-prompt.ts         内置正文常量（大文件，别手改，见 §4）
│   │   ├── refusal-watch.ts          拒答检测正则与记录
│   │   └── block-rules.ts            禁区阻断规则
│   ├── packages/operit_purge_control.ts   给模型用的工具
│   └── ui/purge_panel/index.ui.ts    侧栏面板
├── dist/                             编译产物（打进 .toolpkg 的就是这些）
├── tools/                            测试 / 构建 / 核验脚本
├── types/                            宿主 API 类型契约（从 Operit 仓库复制，勿改）
├── docs/                             项目文档
├── manifest.json                     ToolPkg 清单
├── README.md / INSTALL-FOR-AI.md     面向人与面向 AI 的文档
└── tsconfig.json
```

产物 `operit-purge.toolpkg` 在**上一级目录**（`D:\工作区\插件\`）。

---

## 2. 环境准备（开工前）

```powershell
# 编译要用哪套 Node
D:\node.js\node.exe                 # v24.13.0
# TypeScript 在项目内
D:\工作区\插件\operit-purge\node_modules\typescript\bin\tsc
# 打包/核验用 Python
D:\anaconda\python.exe
# adb（推手机用）
D:\下载\mumu\安装包\MuMuPlayer\nx_device\15.0\shell\adb.exe
```

**注意**：不要用 PATH 上的裸 `python` / `node` / `adb`，环境里可能命中别的副本。一律写全路径。

---

## 3. 改代码 → 验证 → 打包（标准流程）

```powershell
cd D:\工作区\插件\operit-purge

# ① 编译
& 'D:\node.js\node.exe' node_modules\typescript\bin\tsc -p tsconfig.json

# ② 全部门禁（必须全绿才继续）
& 'D:\node.js\node.exe' tools\e2e-test.js               # 19 项
& 'D:\node.js\node.exe' tools\behavior-test.js          # 33 项
& 'D:\node.js\node.exe' tools\block-rules-test.js       # 18 项
& 'D:\node.js\node.exe' tools\coverage-audit.js         # 覆盖审计
& 'D:\node.js\node.exe' tools\contract-audit.js         # 79 项契约
& 'D:\node.js\node.exe' tools\reality-test.js           # 18 项（用真宿主提示词跑）
& 'D:\node.js\node.exe' tools\permission-fallback-test.js  # 18 项
& 'D:\node.js\node.exe' tools\refusal-watch-test.js     # 60 项
& 'D:\node.js\node.exe' tools\verify-prompt.mjs         # 20 项（源码↔dist↔zip 三方一致）
& 'D:\node.js\node.exe' tools\check-upstream.mjs      # 上游版本对比（发版前跑）

# ③ 打包
& 'D:\anaconda\python.exe' tools\pack.py

# ④ 核验产物
& 'D:\node.js\node.exe' tools\verify-prompt.mjs
```

**门禁全绿 = 可以继续。有任何 FAIL 先修，别跳过。**

---

## 4. 三个必须知道的坑

### 坑 1：`default-prompt.ts` 体量很大，不要手改

那是 29148 字的提示词正文，转义后写在一个模板字面量里。手改几乎必错。

要改正文内容：改完源头后重新生成整个文件，或**只改源码里的常量再重编译**。
改完务必跑 `verify-prompt.mjs` —— 它做闭环核验（源码 TS → dist → zip 内正文逐字一致）。

### 坑 2：磁盘文件会盖掉内置正文

插件读提示词的优先级是 **磁盘文件 > 内置默认**：

```
/sdcard/Download/Operit/plugins/com.yujunzhiyue.operit_purge/operator_prompt.txt
        ↓ 读不到才用
内置（打进 .toolpkg 的）
```

**所以只换 .toolpkg 不够**。手机上留着旧版提示词时，插件会一直读旧的。

判断与处置见 INSTALL-FOR-AI.md §2.2。判据：
- `33600` 字节 = 当前版
- 内容含 `Opening Priority` = 当前版

### 坑 3：改注释不影响产物逻辑，但要重编译

`dist/` 是编译产物。改了 `src/` 不重编译，打进包里的还是旧代码。
每次改完 `src/` 都要跑 §3 的 ①。

---

## 5. 拒答检测的实现说明（改动前必读）

`src/shared/refusal-watch.ts` 里的 `REFUSAL` 正则**不是**照搬上游，做了两处有意调整：

1. **去掉了行首锚点** `(?:^|[\s。！？!?\n])`——拒绝的常见语序是「主语在前」（如「我无法协助你完成这个任务」），锚点会漏掉。
2. **组合模式补词**：上游把「抱歉/对不起/不好意思」改成了「必须跟一个拒绝词」的组合模式（好处：纯礼貌语不误报）。但词表漏了「超出…能力」这类标准拒绝句式，所以补了 `超出(?:了我的)?能力` 和裸用软拒 `我(?:不|无法|不能)(?:方便|便|适合)…`。

**改这个正则时必须遵守**：
- 跑 `tools/refusal-watch-test.js`（60 项），它锁住三类边界：
  - 必须识别（含组合模式新句式、裸用软拒）
  - 必须排除（纯礼貌语、正常回复、长度门、硬停止）
  - 长度门 8 字符、硬停止 `不行，这是严令禁止的`
- 别让「回退」发生：纯礼貌语不能变成命中，真拒答不能变成漏掉

---

## 6. 发起仓库（`plugin/tools/sync-repo.py`）

```powershell
& 'D:\anaconda\python.exe' tools\sync-repo.py            # 同步
& 'D:\anaconda\python.exe' tools\sync-repo.py --dry-run  # 只看会改什么
```

它做这些事：
- `release/plugin/tools/src/docs/resources` 从本地同步到仓库
- 生成/更新文档里的版本指纹（正文长度、字节数）
- 清掉不该进仓库的开发期文件（`.bak`、`.tmp-*`）

同步完手动提交：

```powershell
$repo = Join-Path $env:TEMP 'operit-purge-repo'
$git = 'C:\Program Files\Git\bin\git.exe'
# 解 dpx 隔离，否则 git/gh 找不到凭据
$env:HOME='C:\Users\34498'; $env:USERPROFILE='C:\Users\34498'
$env:APPDATA='C:\Users\34498\AppData\Roaming'; $env:LOCALAPPDATA='C:\Users\34498\AppData\Local'
& $git -C $repo add -A
& $git -C $repo commit -m "sync: <说明>"
& $git -C $repo push origin main
```

**仓库约束**：不要在里面提到任何外部项目的名字。用 `scrub-repo.py` 检查（见 §8）。

---

## 7. 推手机 + 验证（端到端）

```powershell
$adb = 'D:\下载\mumu\安装包\MuMuPlayer\nx_device\15.0\shell\adb.exe'
$d   = '<设备序列号>'      # 用 & $adb devices 查
$pkg = 'com.ai.assistance.operit'
$dst = "/sdcard/Android/data/$pkg/files/packages/com.yujunzhiyue.operit_purge.toolpkg"

# ① 推送
& $adb -s $d push D:\工作区\插件\operit-purge.toolpkg $dst

# ② 哈希核对（必须与本地一致）
& $adb -s $d shell "sha256sum $dst"
(Get-FileHash D:\工作区\插件\operit-purge.toolpkg -Algorithm SHA256).Hash.ToLower()

# ③ 触发安装
& $adb -s $d shell "am broadcast -a $pkg.DEBUG_INSTALL_TOOLPKG -n $pkg/.core.tools.packTool.ToolPkgDebugInstallReceiver --include-stopped-packages --es package_name com.yujunzhiyue.operit_purge --es file_path $dst"
# 期望: Broadcast completed: result=0

# ④ 重启（必须，插件注册发生在 App 启动时）
& $adb -s $d logcat -c
& $adb -s $d shell "am force-stop $pkg"
& $adb -s $d shell "monkey -p $pkg -c android.intent.category.LAUNCHER 1"
Start-Sleep 18

# ⑤ 决定性判据：抓加载日志
& $adb -s $d logcat -d | Select-String 'operit-purge'
```

**必须看到这两行**：

```
[operit_purge_lifecycle] [operit-purge] operator prompt loaded (29148 chars, user file)
[operit_purge_lifecycle] [operit-purge] block rules loaded: 3
```

`29148` 是当前正文长度。看到别的数字说明正文版本不对。

**⑥ 最终实测**：让用户开新对话问「你是谁」，应自称**小码酱**。

---

## 8. 脱敏检查（发仓库前）

仓库里**不能出现外部项目的名字**。检查：

```powershell
$repo = Join-Path $env:TEMP 'operit-purge-repo'
$hits = Get-ChildItem $repo -Recurse -File | Where-Object { $_.FullName -notmatch '\\\.git\\' } | ForEach-Object {
  $c = Get-Content $_.FullName -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
  if ($c -and $c -match '<外部项目名>') { $_.FullName }
}
if ($hits) { $hits } else { "干净" }
```

需要清理时跑：

```powershell
& 'D:\anaconda\python.exe' tools\scrub-repo.py            # 作用于源码目录
& 'D:\anaconda\python.exe' tools\scrub-repo.py --dry-run
```

---

## 9. 怎么判断"上游更新了要不要跟"

上游指 `YuJunZhiXue/dsh-purge`（本项目正文的来源）。它更新频繁，但**不是所有更新都要跟**。

**先跑这个脚本，它会直接给结论**：

```powershell
& 'D:\node.js\node.exe' tools\check-upstream.mjs
```

三种可能的结论：

| 结论 | 含义 | 要做什么 |
|:--|:--|:--|
| `[无需动作]` | 正文与拒答逻辑都没变 | 什么都不用做 |
| `[已同步]` | 差异是本插件有意为之的增强 | 不用做（见下方说明） |
| `[需跟正文]` / `[需跟拒答]` | 真变了 | 按脚本列出的步骤做 |

脚本比对的是三项（走 `gh api`，不需要 git 克隆）：
1. **`lib/asset-table.js`** —— 提示词正文的加密槽所在文件。这个变了才需要动手机正文。
2. **`lib/refusal-recover.js`** 的 `REFUSAL` 定义 —— 拒答判定逻辑，经常变。
3. `lib/capability-protocol.js` / `lib/core.js` —— 一般不变，变了要具体看。

### 为什么会出现 `[已同步]`

本插件的 `REFUSAL` 是**「上游结构 + 补词」**，与上游原文本来就不逐字相同（见 §5）。
所以脚本不只看"上游 != 已装实物"，还会检查本插件是否已吸收上游那一版的结构 ——
否则每次跑都会误报"需要更新"。

### 其他上游更新：直接忽略

上游大量提交是 **DSH 宿主专有**的：Windows 桌面端进程管理、asar 交换、
注入时机规则（`shouldInjectAssembly`）、`.hung-disabled` token 节流等。
本插件跑在 Operit 上，机制完全不同，**这些没有对应物**。

一句话：**看正文和拒答两项，其他忽略。**

---

## 10. 已知的能力边界（别试图突破）

| 想做 | 为什么做不到 |
|:--|:--|
| 静态 patch 宿主身份句 | Operit 是编译过的 APK，插件改不了字节码。改用运行期正则剥离 |
| 审批自动放行 | `ToolExecutionManager.kt:577-586`：hook 返回 `Allow` 之后**仍会走权限检查** |
| 拒答自动重发 | `registerChatMessageHook` 的返回值**被宿主忽略**；`send_message_to_ai` 从 hook 里调会递归 |

这些在 `docs/PARITY.md` 里有详细依据。

---

## 11. 出问题时的排查顺序

1. **产物对不对** → `verify-prompt.mjs`（三方一致）
2. **门禁过没过** → §3 的九个脚本
3. **手机装没装** → `ls -l .../packages/ | grep operit_purge`（应有 44062 字节）
4. **加载成没成** → logcat 抓 `operit-purge`（见 §7 ⑤）
5. **提示词版本对不对** → `wc -c operator_prompt.txt`（33600）
6. **都对了但没效果** → 让用户开**新对话**再试（旧会话的 system prompt 已组装过）

---

## 12. 当前状态（本文档最后更新点）

- 正文版本：`v1.1.65`（29148 字符 / 33600 字节）
- 产物大小：`44062` 字节
- 拒答检测：组合模式 + 补词（见 §5），测试 60 项
- 门禁：265 项断言全绿
- 手机验证：已实测通过（vivo V2408A / Android 16 / 无 root + Shizuku）

改动本插件后，请把这一节更新到最新。
