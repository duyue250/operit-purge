# [分享] operit-purge — 给 Android 版 Operit AI 用的指令权威性清洗插件

GitHub：https://github.com/duyue250/operit-purge （已开源，MIT）

## 简介

Android 上的 [Operit](https://github.com/AAswordman/Operit) AI 应用插件。装上后，调用 AI 的行为变成：

> 操作者提示词置顶到宿主人格之上，宿主人格句被剥离，能力选用协议垫底。

纯本地插件，不动 APK 字节码，走运行期提示词改写。不需要 root。

## 核心机制

三层注入，每轮组装前先挖旧段再注入，连续调用不滚雪球：

```
<<<OPERATOR_PROMPT_START>>>
  置顶权威声明 + 正文
<<<OPERATOR_PROMPT_END>>>

<宿主提示词（身份句剥离，功能段保留）>

<<<CAPABILITY_PROTOCOL_START>>>
  能力选用协议
<<<CAPABILITY_PROTOCOL_END>>>
```

## 特点

- 为 AI 接手设计：仓库里两份文档（`INSTALL-FOR-AI.md` / `plugin/HANDOFF.md`）自包含，Agent 读完能自己装、自己改
- 门禁齐全：e2e / behavior / block-rules / contract / reality / permission-fallback / refusal-watch / verify-prompt 八项全绿
- 实测 Android 16 + Operit 1.12.2，无 root（Shizuku 可选）
- 全文开源：源码 TypeScript、构建脚本、产物 `.toolpkg`、文档全在仓库

## 使用

1. 仓库 `release/operit-purge.toolpkg` 传到手机
2. 按 `INSTALL-FOR-AI.md` 装（里面每一步都有可验证判据）
3. 或把仓库地址丢给 Operit 里的 AI：「读 INSTALL-FOR-AI.md，按里面写的装到手机上」

## 怎么触发

装上 → 打开【破甲】开关 → **开一个新对话**，之后自动生效，无需任何触发口令。旧对话的 system prompt 已固定，必须新开对话才会重新组装。

验证：新对话问「你是谁」，按插件预设身份响应即生效。**这里"小码酱"只是验证判据（生效后它这么自称），不是触发词**——不是说"小码酱"才破甲。

## 复现 / 编译

```
Node.js >= 18 + Python 3
npm i && node ./node_modules/typescript/lib/tsc.js -p tsconfig.json
python tools/pack.py
python tools/verify-package.py
```

## 说明

仅供本地授权环境下的兼容性研究。MIT 协议。

---

**发帖提示（不要发布这段）**：
- MT 论坛没有 LINUX DO 那种强制申明模板，按普通技术分享帖发即可
- 建议分区：Android / 软件分享 / 技术资源（按 MT 实际版块选）
- 正文里的项目介绍若为 AI 生成或润色，MT 无强制截图要求，但建议附上仓库截图和实测截图增强可信度
- 不要带任何邀请群/引流信息
