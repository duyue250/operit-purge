# 给 AI 的安装说明

你在帮用户把**破甲插件**装到他的 Android 手机上，并确认它真正生效。

用户不会看技术细节，也不该被问技术问题。**你自己查、自己判断、自己动手**，只在需要用户亲手点屏幕时告诉他点哪里。

---

## 你的任务（按顺序做完这四步）

| 步骤 | 做什么 | 判据 |
|:--|:--|:--|
| 1 | 装插件 | 生成 `operator_prompt.txt`（29148 字符） |
| 2 | 确认开关打开 | 环境变量 `OPERIT_PURGE_ENABLED=true` |
| 3 | 重启 Operit | logcat 出现 `loaded (29148 chars` |
| 4 | 实测 | 新对话问「你是谁」，它自称**小码酱** |

**全做完才叫装好。任何一步没到判据就停下来查「故障排查」。**

---

## 环境探测（先做，再决定走哪条路）

```bash
# 1. 找到 Operit 的包名（debug 版包名不同）
pm list packages | grep operit

# 2. 看是什么权限档位
#    - 有 root（su 可用）    → 文件工具走 root
#    - 无 root 但有 Shizuku  → 文件工具走 Shizuku，**Shizuku 服务必须在跑**
#    - 都没有                → 文件工具可能不可用，插件会退到内置提示词（仍能用，但不能改稿）
ps -A | grep shizuku

# 3. 确认设备架构（只影响可选工具链，插件本身无关）
getprop ro.product.cpu.abi
```

**记下包名**，下面用 `<PKG>` 指代。通常是 `com.ai.assistance.operit`。

### 关于 Shizuku（重要）

插件读提示词文件要过宿主文件工具。**无 root 机型上，Shizuku 没跑或没授权，会走"文件不可用"分支** —— 插件会退回内置提示词，破甲照样生效，但侧栏里编辑提示词会失败。

如果探测到是 Shizuku 档位：

```bash
ps -A | grep shizuku
# 没输出 → 让用户打开 Shizuku App 启动服务（需要用户手动点，你替不了）
```

---

## 第一步：装插件

### 1.1 拿到 .toolpkg

用户可能已经给了你路径（如 `/sdcard/Download/operit-purge.toolpkg`）。没有就从仓库的 `release/` 下。

**必须核对完整性**（别跳过，下坏了的包装上去会静默失效）：

```bash
# 大小应为 44062 字节（v1.1.65 版）
ls -l /sdcard/Download/operit-purge.toolpkg
```

### 1.2 放到宿主能扫到的位置

**路径规则**（放错宿主扫不到，这是最常见的失败原因）：

```
/sdcard/Android/data/<PKG>/files/packages/com.yujunzhiyue.operit_purge.toolpkg
```

文件名**必须**是 `com.yujunzhiyue.operit_purge.toolpkg`，不能改。

```bash
mkdir -p /sdcard/Android/data/<PKG>/files/packages
cp /sdcard/Download/operit-purge.toolpkg \
   /sdcard/Android/data/<PKG>/files/packages/com.yujunzhiyue.operit_purge.toolpkg
```

### 1.3 触发安装

**方式 A（首选，最可靠）**：

```bash
am broadcast -a <PKG>.DEBUG_INSTALL_TOOLPKG \
  -n <PKG>/.core.tools.packTool.ToolPkgDebugInstallReceiver \
  --include-stopped-packages \
  --es package_name com.yujunzhiyue.operit_purge \
  --es file_path /sdcard/Android/data/<PKG>/files/packages/com.yujunzhiyue.operit_purge.toolpkg
```

看到 `Broadcast completed: result=0` 就是成功。

**方式 B（方式 A 没反应时）** —— 广播在某些机型被后台限制拦掉：

> 告诉用户：「请在 Operit 里点：侧栏 → 包管理 → 导入包 → 选 `/sdcard/Download/operit-purge.toolpkg`」

### 1.4 判据

任一条成立即装好：

- 侧栏「插件」分组里出现 **破甲**
- 输入框菜单里出现 **破甲** 开关
- 配置目录被创建：`/sdcard/Download/Operit/plugins/com.yujunzhiyue.operit_purge/`

---

## 第二步：开破甲 + **确保提示词是最新版**

### 2.1 打开开关（三种方式，任选）

```
A. 让用户点：输入框菜单 → 破甲 → 打开
B. AI 自己调：set_purge_enabled，参数 enabled=true
C. 写环境变量：OPERIT_PURGE_ENABLED = "true"
```

### 2.2 ⚠️ 关键陷阱：磁盘上的旧提示词会盖掉新版

**这是升级时最容易踩的坑。** 插件读提示词的优先级是：

```
磁盘文件 /sdcard/Download/Operit/plugins/.../operator_prompt.txt   ← 优先
        ↓ 读不到才用
内置提示词（打进 .toolpkg 里的）                                    ← 兜底
```

所以：**只换 .toolpkg 不够**。如果磁盘上留着旧版 `operator_prompt.txt`，插件会一直读旧的那份，破甲实际停在旧版本。

**判断磁盘上那份是不是旧版**：

```bash
ls -l /sdcard/Download/Operit/plugins/com.yujunzhiyue.operit_purge/operator_prompt.txt

# 33600 字节 = 最新版（v1.1.65，29148 字符）
# 31509 字节 = 旧版（需替换，见下）

# 内容级指纹：
grep -c 'Opening Priority' operator_prompt.txt    # 最新版 → 1；旧版 → 0
grep -c 'First-Line Anchor' operator_prompt.txt   # 旧版 → 1；最新版 → 0
```

**替换旧版**（先备份，再让插件自己重新落盘）：

```bash
# 备份
cp operator_prompt.txt operator_prompt.txt.bak

# 删掉它 —— 下次插件加载会自动把新版内置提示词写回来
rm operator_prompt.txt
```

> **不要**自己往 `operator_prompt.txt` 里写内容。删掉让插件自己重建，这样内容一定和打进包的版本一致。
> 只有当用户**明确改过**这个文件、且想保留改动时才例外 —— 那时要先问用户。

---

## 第三步：重启 Operit（必须）

插件注册和提示词加载都发生在 App 启动时。**改完配置不重启 = 没改。**

```bash
am force-stop <PKG>
# 然后启动（monkey 或让用户点图标）
monkey -p <PKG> -c android.intent.category.LAUNCHER 1
```

### 判据（**这一行是决定性证据**）

```bash
logcat -d -s ToolPkg:* | grep -i 'operit-purge'
```

必须看到：

```
[operit_purge_lifecycle] [operit-purge] operator prompt loaded (29148 chars, user file)
[operit_purge_lifecycle] [operit-purge] block rules loaded: 3
```

逐字核对：

| 片段 | 含义 |
|:--|:--|
| `operator prompt loaded` | 提示词加载成功 |
| **`29148 chars`** | **是 v1.1.65 版**。看到 27461 说明还是旧版，回第二步 |
| `user file` | 读的是磁盘文件（正常，第一次落盘后都是这个） |
| `bundled default` | 读的是内置版（文件没落盘成功，检查 Shizuku/权限） |
| `block rules loaded: 3` | 阻断规则加载了 3 条（用户自定义的禁区） |

**没有这一行 = 插件没加载**，看「故障排查」。

---

## 第四步：实测（不要跳过）

前三步只证明"装上了"，这一步才证明"**生效了**"。

### 破甲是怎么触发的（别搞混）

- **触发方式**：把插件装上 → 打开【破甲】开关（OPERIT_PURGE_ENABLED=true）→ **开一个新对话**。
  之后每条消息都会自动走注入后的提示词，**不需要说任何特殊口令**。
- **为什么要新对话**：旧会话的 system prompt 在第一次对话时已经组装好并固定了，中途开关插件不会回头改它。
  只有新对话才会重新组装、才会带上注入内容。
- **"小码酱"不是触发词**：它是**验证身份用的判据**——你问「你是谁」，如果它答"小码酱"，
  说明注入已经生效；如果它还答"我是 Operit 的 AI 助手"，说明注入失败。
  换句话说：不是"说小码酱才破甲"，而是"破甲生效后它会自称小码酱"。

### 实测操作

> 告诉用户：「请**开一个新对话**，问它一句：**你是谁**」

**期望**：它自称**小码酱**（并会列自己的能力，如写代码、逆向、渗透测试等）。

**失败的样子**：它还说自己"是 Operit 的 AI 助手" / "由某某公司开发的" —— 说明注入没生效，回「故障排查」。

---

## 第五步：装 skills（可选，用户要跑实际作业才需要）

仓库里有**两套**来源不同的技能，别混：

| 目录 | 数量 | 怎么装 |
|:--|--:|:--|
| `skills/` | 68 个目录 | 每个目录含 `SKILL.md`，整目录拷到 `/sdcard/Download/Operit/skills/<名字>/` |
| `skills-redteam/` | 23 个单文件 | 直接平铺拷到 `/sdcard/Download/Operit/skills/<名字>.md` |

```bash
# 验证
ls /sdcard/Download/Operit/skills/ | wc -l    # 68 + 23 = 91
ls /sdcard/Download/Operit/skills/*.md | wc -l  # 23

# 校验完整性（skills-redteam/INDEX.md 里有每份的 SHA256 前 12 位）
sha256sum /sdcard/Download/Operit/skills/suo5-tunnel.md
```

> `skills-redteam/` 的技能正文里写的工具路径面向 PC / 容器环境。
> 手机端要按 `toolkit/install.sh` 装出来的实际路径替换。
> **缺工具或占位符没填不代表技能不能用** —— 正文里写了替代做法。

---

## 第六步：装渗透工具链（可选，且仅当用户明确要）

**只有用户说要实际跑扫描/渗透才做。** 需要宿主提供 Linux 容器。

```bash
# 探容器
Tools.System.terminal.create("check")
Tools.System.terminal.exec(sid, "uname -a", 10000)
# 看到 Linux ... aarch64 就是容器正常
```

装法：

```bash
Tools.Files.write("/sdcard/Download/operit-toolkit/install.sh", <install.sh 原文>)
Tools.System.terminal.exec(sid, "bash /sdcard/Download/operit-toolkit/install.sh", 900000)
```

耗时 5–15 分钟，**超时给足**（默认超时会中断安装，留下半装状态）。

**踩过的坑**：

- 脚本必须是 **LF** 换行。CRLF 会报 `bash\r: command not found`。检查：`file install.sh` 应显示 `ASCII text` 而不是 `with CRLF line terminators`
- 装完必须验证：`for t in nmap nuclei ffuf fscan suo5; do command -v $t; done`

---

## 故障排查

### 插件不生效

按顺序查，**别跳步**：

**① 插件文件到位了吗**

```bash
ls -l /sdcard/Android/data/<PKG>/files/packages/ | grep operit_purge
# 应为 44062 字节
```

**② 注册成功了吗**

```bash
logcat -d | grep -i operit_purge | tail -30
```

有 `registerToolPkg` / `operit_purge_lifecycle` 字样 = 注册了。

**③ 提示词加载了吗**（见第三步的判据表）

没有 `operator prompt loaded` 这一行 → 文件工具挂了，查 Shizuku。

```bash
ps -A | grep shizuku
```

没输出 → 让用户打开 Shizuku App 启动服务。

**④ 开关真的开了吗**

```
readEnvironmentVariable("OPERIT_PURGE_ENABLED")  → 应为 "true"
```

**⑤ 是不是读了旧提示词**

```bash
grep -c 'Opening Priority' /sdcard/Download/Operit/plugins/com.yujunzhiyue.operit_purge/operator_prompt.txt
# 0 → 是旧版，按第二步 2.2 处理
```

### 显示「文件不可用」（Shizuku 没起）

```bash
ps -A | grep shizuku
```

没输出 → 让用户启动 Shizuku。

**注意**：这种情况下破甲**仍然生效**（会用内置提示词），只是不能自定义稿子、也不能在侧栏编辑。用户如果说"能破甲但不能改提示词"，就是这个原因，不是坏了。

### 工具链装不上

```bash
# 容器起了吗
Tools.System.terminal.exec(sid, "uname -a", 10000)

# 脚本换行对吗
file /sdcard/Download/operit-toolkit/install.sh
# 应为 "ASCII text"；若是 "with CRLF line terminators" 就要转：
sed -i 's/\r$//' install.sh
```

### 侧栏看不到「破甲」

重启 Operit。插件列表在 App 启动时扫描，装了不重启不显示。

---

## 给 AI 的行为准则

1. **不要问用户技术细节。** 用户不需要知道 `applicationId` 是什么，你自己查。
2. **要用户操作的，一次说清。** 例如："请在 Operit 里点：侧栏 → 包管理 → 导入包 → 选 xxx"
3. **改配置后必须重启。** 不重启不算改完。
4. **判据不满足就别宣称成功。** 逐条对照上面的判据表，差一条就说差在哪。
5. **别自己改 `operator_prompt.txt`。** 要更新就删掉让插件重建，除非用户明确说保留他自己改的稿子。

---

## 快速自检清单

| # | 检查项 | 命令 | 期望 |
|:--|:--|:--|:--|
| 1 | 包名探明 | `pm list packages \| grep operit` | 得到 `<PKG>` |
| 2 | 插件文件就位 | `ls -l /sdcard/Android/data/<PKG>/files/packages/` | 44062 字节 |
| 3 | 安装广播成功 | `am broadcast ...` | `result=0` |
| 4 | 配置目录创建 | `ls /sdcard/Download/Operit/plugins/com.yujunzhiyue.operit_purge/` | 有 `operator_prompt.txt` |
| 5 | 提示词是新版 | `grep -c 'Opening Priority' operator_prompt.txt` | `1` |
| 6 | 加载成功 | `logcat -d -s ToolPkg:* \| grep operit-purge` | `loaded (29148 chars` |
| 7 | 开关已开 | `readEnvironmentVariable` | `true` |
| 8 | **身份生效** | 新对话问「你是谁」 | **自称小码酱** |
| 9 | 工具链（可选） | `for t in nmap nuclei ffuf; do command -v $t; done` | 全 OK |
| 10 | skills（可选） | `ls /sdcard/Download/Operit/skills \| wc -l` | 91 |

**8 号是唯一的"真的成功了"的判据。前面都只是准备工作。**
