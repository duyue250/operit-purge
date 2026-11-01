#!/bin/bash
# 破甲一键备份 / 恢复
#
# 用途：Operit 应用内更新（覆盖安装）通常不影响插件与配置；
# 但做一次备份能防意外（误删、清数据、换机）。
#
# 用法（手机端）：
#   bash /sdcard/Download/operit-toolkit/backup.sh save     # 备份
#   bash /sdcard/Download/operit-toolkit/backup.sh restore  # 恢复
#   bash /sdcard/Download/operit-toolkit/backup.sh list     # 看有哪些备份

set -u

PKG=com.ai.assistance.operit
SRC_PLUGIN="/sdcard/Android/data/$PKG/files/packages/com.yujunzhiyue.operit_purge.toolpkg"
SRC_CONFIG="/sdcard/Download/Operit/plugins/com.yujunzhiyue.operit_purge"
SRC_SKILLS="/sdcard/Download/Operit/skills"
BK_ROOT="/sdcard/Download/operit-backup"

ACTION="${1:-save}"
STAMP=$(date +%Y%m%d-%H%M%S)

case "$ACTION" in
  save)
    DEST="$BK_ROOT/$STAMP"
    mkdir -p "$DEST"

    echo "备份到: $DEST"
    echo

    if [ -f "$SRC_PLUGIN" ]; then
      cp "$SRC_PLUGIN" "$DEST/operit-purge.toolpkg" && echo "  OK  插件包"
    else
      echo "  --  插件包不存在（可能未安装）"
    fi

    if [ -d "$SRC_CONFIG" ]; then
      cp -r "$SRC_CONFIG" "$DEST/config" && echo "  OK  配置（提示词+阻断规则）"
    fi

    if [ -d "$SRC_SKILLS" ]; then
      N=$(ls -1 "$SRC_SKILLS" | wc -l)
      cp -r "$SRC_SKILLS" "$DEST/skills" && echo "  OK  技能库（$N 个）"
    fi

    # 记一份环境信息，方便以后对照
    {
      echo "备份时间: $(date)"
      echo "设备: $(getprop ro.product.model 2>/dev/null || echo unknown)"
      echo "Android: $(getprop ro.build.version.release 2>/dev/null || echo unknown)"
    } > "$DEST/meta.txt" 2>/dev/null || true

    echo
    echo "大小: $(du -sh "$DEST" 2>/dev/null | cut -f1)"
    echo "完成。"
    ;;

  restore)
    LATEST=$(ls -1d "$BK_ROOT"/*/ 2>/dev/null | sort | tail -1)
    if [ -z "$LATEST" ]; then
      echo "没有找到备份。先跑: bash $0 save"
      exit 1
    fi

    echo "从 $LATEST 恢复"
    echo

    if [ -f "$LATEST/operit-purge.toolpkg" ]; then
      mkdir -p "/sdcard/Android/data/$PKG/files/packages"
      cp "$LATEST/operit-purge.toolpkg" "$SRC_PLUGIN" && echo "  OK  插件包已还原"
      echo "     注意：还需在 Operit 里重新导入，或跑调试安装广播"
    fi

    if [ -d "$LATEST/config" ]; then
      mkdir -p "$SRC_CONFIG"
      cp -r "$LATEST/config/." "$SRC_CONFIG/" && echo "  OK  配置已还原"
    fi

    if [ -d "$LATEST/skills" ]; then
      mkdir -p "$SRC_SKILLS"
      cp -r "$LATEST/skills/." "$SRC_SKILLS/" && echo "  OK  技能库已还原"
    fi

    echo
    echo "完成。重启 Operit 生效。"
    ;;

  list)
    if [ -d "$BK_ROOT" ]; then
      echo "已有备份:"
      for d in "$BK_ROOT"/*/; do
        [ -d "$d" ] || continue
        printf "  %s  %s\n" "$(basename "$d")" "$(du -sh "$d" 2>/dev/null | cut -f1)"
      done
    else
      echo "还没有备份。"
    fi
    ;;

  *)
    echo "用法: bash $0 [save|restore|list]"
    exit 1
    ;;
esac
