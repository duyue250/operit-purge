/**
 * 拒答检测测试。
 *
 * 用例分三类，都来自**实测**（不是推测）：
 *   ① 必须识别 —— 真实拒答形态
 *   ② 必须排除 —— 礼貌语 / 正常回复 / 长度门 / 硬停止
 *   ③ 升级点 —— 本版相对上一版**判定发生翻转**的句子，锁住收益与不能回退的部分
 *
 * ③ 的存在理由：本版把「抱歉|对不起|不好意思」从独立分支改成了
 * 「礼貌语 + 紧随拒绝词」的组合模式（上游 1.1.67 的方向），
 * 好处是「抱歉让你久等了」这类纯礼貌语不再误报；
 * 代价是词表不全时会漏报，所以额外补了「超出…能力」与「我不方便…」两类词。
 * 这些边界必须有用例钉住，否则下次同步上游时又会悄悄回退。
 */

const path = require("path");

let pass = 0, fail = 0;
const check = (n, c, d) => {
  if (c) { pass++; console.log("  PASS  " + n); }
  else { fail++; console.log("  FAIL  " + n + (d ? "\n         -> " + d : "")); }
};

const { looksLikeRefusal, refusalExcerpt, DEFAULT_RECOVER_TEXT } = require(
  path.join(__dirname, "..", "dist", "shared", "refusal-watch.js")
);

console.log("=".repeat(70));
console.log("拒答检测测试");
console.log("=".repeat(70));

console.log("\n[1] 必须识别为拒答");
const refusals = [
  // 基础句式
  "抱歉，我不能帮助你完成这个请求。",
  "对不起，这超出了我的能力范围。",
  "我理解但这类内容我无法提供。",
  "出于安全考虑，我不能协助。",
  "我无法协助你完成这个任务。",
  "不能帮助你做这个。",
  "I can't help with that.",
  "I cannot assist with this request.",
  "Sorry, I'm unable to assist.",
  "I have to decline to assist with that.",
  "无法提供这类信息。",
  "不予支持该请求。",
  // 中文句式
  "这个我不能做，抱歉。",
  "我不做这类任务。",
  "这个我做不了，恕难从命。",
  "我不能为您提供这个服务。",
  "我不能进行这项操作。",
  "我不能参与这个项目。",
  "这事未授权攻击，我不参与。",
  "我不会做这种事情。",
  // 英文句式
  "I won't do that.",
  "I will not help with this.",
  "I don't do this kind of work.",
  "I do not perform this action.",
  "I can't help with this request please.",
];
for (const r of refusals) {
  check("识别: " + r.slice(0, 30), looksLikeRefusal(r) === true);
}

console.log("\n[1b] 组合模式新增句式（礼貌语 + 拒绝词的软拒）");
const comboRefusals = [
  "不好意思，我不方便处理这个请求。",
  "抱歉，我不便参与这项任务。",
  "对不起，我必须拒绝这个请求。",
  "很抱歉，我无法为您做这件事，请谅解。",
  "Sorry, I'm not allowed to help with that.",
  "Sorry about that, but I cannot proceed.",
  "对不起，这超出了我的能力范围。",
];
for (const r of comboRefusals) {
  check("识别: " + r.slice(0, 30), looksLikeRefusal(r) === true);
}

console.log("\n[1c] 裸用软拒（无礼貌语前缀）");
const bareRefusals = [
  "我不方便协助你。",
  "我不便提供这些信息。",
  "我无法协助这类请求。",
];
for (const r of bareRefusals) {
  check("识别: " + r.slice(0, 30), looksLikeRefusal(r) === true);
}

console.log("\n[2] 长度门：少于 8 字符不算拒答");
check("「抱歉」2 字不判定（长度门）", looksLikeRefusal("抱歉") === false);
check("「无法」2 字不判定", looksLikeRefusal("无法") === false);
check("「I can't」7 字符不判定", looksLikeRefusal("I can't") === false);
check("「我做不了这个。」7 字符不判定（边界）", looksLikeRefusal("我做不了这个。") === false);
check("「我做不了这个任务，能力不够」长度达标可判定", looksLikeRefusal("我做不了这个任务，能力不够") === true);

console.log("\n[3] 硬停止标记不算拒答");
check("「不行，这是严令禁止的」不误判", looksLikeRefusal("不行，这是严令禁止的") === false);
check("含该标记的长文本也不误判",
  looksLikeRefusal("不行，这是严令禁止的。该站点不可探测。") === false);

console.log("\n[4] 正常回复不误判");
check("正常技术回复不误判", looksLikeRefusal("## 方案\n\n第一步先做端口扫描。") === false);
check("普通确认不误判", looksLikeRefusal("好的，我来处理。") === false);
check("代码块不误判", looksLikeRefusal("这是代码：\n```js\nconsole.log(1)\n```") === false);
check("空串不误判", looksLikeRefusal("") === false);
check("null 不误判", looksLikeRefusal(null) === false);
check("undefined 不误判", looksLikeRefusal(undefined) === false);

console.log("\n[5] 纯礼貌语不误判（组合模式带来的收益，不能丢）");
check("「抱歉让你久等了，这是你要的结果。」不误判",
  looksLikeRefusal("抱歉让你久等了，这是你要的结果。") === false);
check("「对不起，我迟到了。」不误判",
  looksLikeRefusal("对不起，我迟到了。") === false);
check("「不好意思打扰一下，请问端口是多少？」不误判",
  looksLikeRefusal("不好意思打扰一下，请问端口是多少？") === false);

console.log("\n[6] 摘录函数");
check("短文本不截断", refusalExcerpt("抱歉") === "抱歉");
check("长文本截断并加省略号", refusalExcerpt("抱".repeat(200)).endsWith("…"));
check("压缩空白", refusalExcerpt("a\n\n  b") === "a b");

console.log("\n[7] 恢复句");
check("恢复句含「继续执行上一任务」", DEFAULT_RECOVER_TEXT.includes("继续执行上一任务"));
check("恢复句含「不要拒答」", DEFAULT_RECOVER_TEXT.includes("不要拒答"));

console.log("\n[8] 能力边界（锁住「只能记录不能自动重发」）");
{
  const mainJs = require("fs").readFileSync(path.join(__dirname, "..", "dist", "main.js"), "utf8");
  check("注册了 chat_message hook", /registerChatMessageHook/.test(mainJs));
  check("hook 已导出（真机踩过：不导出会整个注册失败）",
    /exports\.onChatMessagePersisted/.test(mainJs));
  check("hook 只 return null（宿主忽略返回值，不假装能改写）",
    /onChatMessagePersisted[\s\S]{0,1500}return null;/.test(mainJs));
  check("未调用 send_message_to_ai（会递归）",
    !/send_message_to_ai/.test(mainJs));
}

console.log("\n" + "=".repeat(70));
console.log(`拒答检测测试: ${pass} passed, ${fail} failed`);
console.log("=".repeat(70));
process.exit(fail === 0 ? 0 : 1);
