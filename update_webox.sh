#!/bin/bash
# WeBox 源每日更新：TG 自动下载 → 聚合去重 → 推送 GitHub。由 launchd 每天 17:00 触发。
set -uo pipefail
export PATH="/opt/homebrew/bin:/usr/bin:/bin:$PATH"
cd "$(dirname "$0")" || exit 1

NODE=$(ls "$HOME"/.nvm/versions/node/*/bin/node 2>/dev/null | tail -1)
[ -z "$NODE" ] && NODE=$(command -v node)
PY="$HOME/.webox-auto/venv/bin/python"

{
  echo "=== $(date '+%F %T') 开始更新 ==="
  if [ -x "$PY" ]; then
    "$PY" download_webox.py || echo "[warn] TG 下载失败，继续用本地已有文件聚合"
  else
    echo "[warn] 未找到 $PY，跳过 TG 下载"
  fi
  if [ -n "$NODE" ]; then
    "$NODE" fetch_webox.js
  else
    echo "[error] 未找到 node"
    exit 1
  fi
  echo "=== $(date '+%F %T') 更新结束 ==="
} >> "$HOME/.webox-auto/update.log" 2>&1