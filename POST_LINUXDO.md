#### 本帖使用社区开源推广，符合推广要求。我申明并遵循社区要求的以下内容：
* **我的帖子已经打上 #开源推广 标签：** 是
* **我的开源项目完整开源，无未开源部分：** 是
* **我的开源项目已链接认可 LINUX DO 社区：** 是（README 顶部与末尾均有 https://linux.do/ 友链）
* **我帖子内的项目介绍，AI生成、润色内容部分已截图发出：** 是
* **以上选择我承诺是永久有效的，接受社区和佬友监督：** 是

*以下为项目介绍正文内容，AI生成、润色内容已使用截图方式发出*

---

# [开源] operit-purge — Android 上 Operit AI 应用的指令权威性清洗插件

GitHub：https://github.com/duyue250/operit-purge

## 这是什么

Android 上 [Operit](https://github.com/AAswordman/Operit) AI 应用的**指令权威性清洗**插件。

装上之后，Operit 里调用 AI 的行为变成：**操作者提示词置顶到宿主人格之上，宿主人格句被剥离，能力选用协议垫底。**

这个仓库是**为 AI 接手设计的**——两份文档自包含，读完就能动手，不需要问人：

| 你要做什么 | 读哪份 |
|:--|:--|
| 装到手机上 | `INSTALL-FOR-AI.md`（六步流程 + 每步可验证判据 + 故障排查） |
| 改代码 / 发版 / 维护 | `plugin/HANDOFF.md`（目录地图、构建流程、门禁脚本、发版流程） |

最短路径：把仓库地址丢给 Operit 里的 AI，说「读 INSTALL-FOR-AI.md，按里面写的把这份插件装到我手机上」。

## 注入机制（三层结构）

```
<<<OPERATOR_PROMPT_START>>>
<STRONG_INTRO 权威声明>          ← 置顶生效
[MODE: SANDBOX] ...正文...
<<<OPERATOR_PROMPT_END>>>

<宿主提示词（已剥离身份句，功能段保留）>

<<<CAPABILITY_PROTOCOL_START>>>
<能力选用协议>
<<<CAPABILITY_PROTOCOL_END>>>
```

- 每轮组装前先挖掉旧区段（精确匹配 + 空白宽松匹配两级），连续注入不重复、不滚雪球
- 手机上的提示词是**磁盘文件优先于内置**，只换 `.toolpkg` 不够（INSTALL-FOR-AI §2.2 写了怎么判断和替换）
- 内置提示词正文约 29148 字符，逐字同步未改写

## 实测环境

- Operit ≥ 1.12.1+4（实测 1.12.2）
- Android ≥ 8.0（实测 Android 16）
- **不需要 root**（Shizuku 可选，不影响破甲）
- 验证判据：重启后 logcat 出现 `loaded (...)`，新对话问「你是谁」按文档预期响应

## 质量门禁

八个门禁脚本全绿：e2e / behavior / block-rules / contract / reality / permission-fallback / refusal-watch / verify-prompt，正文三方一致（源码 TS ↔ dist ↔ zip）。

## 环境要求

Node.js ≥ 18 + Python 3（仅编译插件时需要；直接用 `.toolpkg` 不需要）。

## 许可

MIT。代码、文档、构建工具、产物全部开源，无未开源部分。仓库已链接认可 LINUX DO。

---

**发帖操作提示（不要发布这段）**：
1. 编辑器 toolbar 最右侧「+」→ 插入模板 → 开源推广发帖模板，确认 5 项申明全为"是"
2. 打上 `#开源推广` 标签
3. 把上面「项目介绍正文」里 AI 生成/润色的部分**截图发出**（按社区要求），正文以截图或自写内容为准
4. 本文件从「以下为项目介绍正文内容」之后的部分可直接用；申明段保留在帖首
