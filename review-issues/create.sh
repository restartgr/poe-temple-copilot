#!/usr/bin/env bash
# 用法: 在仓库根目录、已 gh auth login 的环境运行: bash review-issues/create.sh
set -euo pipefail
cd "$(dirname "$0")"
for f in [0-9]*.md; do
  title=$(head -1 "$f" | sed 's/^# //')
  tail -n +2 "$f" > /tmp/issue-body.md
  gh issue create -R restartgr/poe-temple-copilot --title "$title" --body-file /tmp/issue-body.md
done
