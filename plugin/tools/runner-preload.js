/**
 * 给官方 toolpkg_hook_runner.js 补上它缺失的宿主全局桩。
 * runner 只注入了 Tools.{Files,Chat} 与 ToolPkg.register*（:274-328），
 * 没有 getEnv / getPluginConfigDir —— 而 thinking_guidance 等官方示例
 * 同样依赖 getEnv，所以这是 runner 自身的覆盖缺口，不是本插件的问题。
 *
 * 用法：node -r ./tools/runner-preload.js <runner> ...
 * 通过 RUNNER_ENV 传入要注入的 env（JSON），RUNNER_FIXTURE_PATH 传入配置目录里的提示词文件。
 */

const path = require("path");
const fs = require("fs");

global.getEnv = (key) => {
  const table = JSON.parse(process.env.RUNNER_ENV || "{}");
  const value = table[key];
  return value === undefined ? undefined : String(value);
};

global.getPluginConfigDir = () => {
  const dir = process.env.RUNNER_CONFIG_DIR;
  if (!dir) throw new Error("RUNNER_CONFIG_DIR not set");
  fs.mkdirSync(dir, { recursive: true });
  return dir.replace(/\\/g, "/");
};

global.Icons = global.Icons || { Code: "Code" };

/**
 * 补 runner 漏 mock 的 register 方法。
 *
 * 官方 toolpkg_hook_runner.js 的 mock 表（:293-328）**没有 chat_message hook**，
 * 但真机支持它（JsToolPkgRegistration.kt:649
 * `apiMethod('registerChatMessageHook', ...)`；类型声明 toolpkg.d.ts:1070）。
 * 这是 runner 的覆盖缺口，不是插件缺陷 —— 所以补测试端，不改插件。
 *
 * 实现：在 global 上放 ToolPkg 的 setter，等 runner 赋值时立刻补方法。
 * （runner 是同步 `global.ToolPkg = {...}`，用 setter 才能拦到。）
 */
const RUNTIME_PATCHES = ["registerChatMessageHook"];

let toolPkgValue;
Object.defineProperty(global, "ToolPkg", {
  configurable: true,
  enumerable: true,
  get() {
    return toolPkgValue;
  },
  set(value) {
    if (value && typeof value === "object") {
      for (const name of RUNTIME_PATCHES) {
        if (typeof value[name] !== "function") {
          value[name] = () => {};
        }
      }
    }
    toolPkgValue = value;
  },
});
