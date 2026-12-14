#!/bin/zsh
# 双击启动群聊工作台。窗口别关，关掉就停止服务。
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:$HOME/.local/bin:$PATH"
link_file=data/网页链接.txt
if [[ -f $link_file ]] && curl -s -o /dev/null --max-time 2 "$(cat $link_file)"; then
  open "$(cat $link_file)"
  echo "服务已经在运行，已打开网页。"
  exit 0
fi
(sleep 1.5; open "$(cat $link_file)") &
exec python3 server.py
