/**
 * 通过 ScriptExecutionReceiver 在手机容器里执行命令的工具。
 *
 * 通道：adb broadcast → com.ai.assistance.operit.EXECUTE_JS
 *   extras: code_text（JS 代码）/ execution_mode / result_file_path
 * Receiver 定义：ScriptExecutionReceiver.kt:28-38
 * manifest：AndroidManifest.xml:348-355（exported=true + DUMP 权限）
 *
 * JS 侧可用能力（JsTools.kt）：
 *   Tools.System.terminal.create() / exec(sessionId, cmd, timeoutMs)
 *   → 在 proot Ubuntu 容器里执行（进程已确认：proot -0 -r .../rootfs/ubuntu）
 */

const { execFileSync, spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ADB = "D:/下载/mumu/安装包/MuMuPlayer/nx_main/adb.exe";
const DEVICE = "10AF77073H008SH";
const APP = "com.ai.assistance.operit";

const SHOT_DIR = path.join(__dirname, "..", ".tmp-exec");
fs.mkdirSync(SHOT_DIR, { recursive: true });

function adb(args) {
  return execFileSync(ADB, ["-s", DEVICE, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

/**
 * 在手机容器里跑一段 shell 命令，返回 stdout。
 * 实现：包一层 JS，用 Tools.System.terminal 执行，结果写进 result_file_path。
 */
function runInContainer(command, timeoutSec = 60) {
  const resultPath = `/sdcard/Download/operit-exec-${Date.now()}.txt`;

  const js = `
(async () => {
  const out = [];
  try {
    const created = await Tools.System.terminal.create("adb-exec");
    const sid = created && (created.sessionId || created.id || created);
    out.push("SESSION:" + JSON.stringify(sid));
    const r = await Tools.System.terminal.exec(sid, ${JSON.stringify(command)}, ${timeoutSec * 1000});
    out.push("EXIT:" + (r && (r.exitCode !== undefined ? r.exitCode : "?")));
    out.push("STDOUT_START");
    out.push((r && (r.stdout || r.output || "")) || "");
    out.push("STDOUT_END");
    out.push("STDERR_START");
    out.push((r && (r.stderr || "")) || "");
    out.push("STDERR_END");
    await Tools.System.terminal.close(sid);
  } catch (e) {
    out.push("ERROR:" + (e && e.message ? e.message : String(e)));
  }
  await Tools.Files.write(${JSON.stringify(resultPath)}, out.join("\\n"));
  return out.join("\\n");
})()
`;

  // 把 JS 写到手机
  const localJs = path.join(SHOT_DIR, "exec.js");
  fs.writeFileSync(localJs, js, "utf8");
  const remoteJs = `/sdcard/Download/operit-exec-${Date.now()}.js`;
  adb(["push", localJs, remoteJs]);

  // 发广播
  adb([
    "shell",
    `am broadcast -a ${APP}.EXECUTE_JS ` +
      `--es execution_mode file ` +
      `--es file_path "${remoteJs}" ` +
      `--es result_file_path "${resultPath}"`,
  ]);

  // 等结果
  let waited = 0;
  while (waited < timeoutSec * 1000 + 10000) {
    const r = spawnSync(ADB, ["-s", DEVICE, "shell", `test -f "${resultPath}" && echo yes`], {
      encoding: "utf8",
    });
    if ((r.stdout || "").includes("yes")) break;
    spawnSync(ADB, ["-s", DEVICE, "shell", "sleep 1"], { encoding: "utf8" });
    waited += 1000;
  }

  const readBack = spawnSync(ADB, ["-s", DEVICE, "shell", `cat "${resultPath}"`], {
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  });

  // 清理
  spawnSync(ADB, ["-s", DEVICE, "shell", `rm -f "${resultPath}" "${remoteJs}"`], { encoding: "utf8" });

  return readBack.stdout || "";
}

module.exports = { runInContainer, adb, DEVICE, ADB, APP };

// 直接运行时作为 CLI
if (require.main === module) {
  const cmd = process.argv.slice(2).join(" ") || "id; uname -a; whoami";
  console.log("在容器里执行:", cmd);
  const out = runInContainer(cmd);
  console.log("---- 结果 ----");
  console.log(out);
}
