<p align="center"><img src="static/logo.svg" width="128" alt="Agent Chat logo"></p>
<h1 align="center">Agent Chat · 群聊工作台</h1>
<p align="center"><a href="README.md">简体中文</a> · English</p>

Bring Claude, Codex and DeepSeek into one group chat, connect it to your project folders, and let them work together. A local Mac app with no dependencies beyond Python and the agent CLIs.

> The interface is currently in Chinese only. The Chinese labels are given below in parentheses.

![Screenshot with demo data](docs/screenshot.png)

## Features
- **Contacts**: create several members from the same AI, each with its own name, avatar, role, model version, reasoning effort, bio and Soul file, and optionally its own API key and base URL.
- **Group chats**: address members with `@`, and let them hand work to each other (up to 4 hops per message, 14 in auto-built teams). Pin, forward, quote and send images.
- **Auto team**: describe a task when you create a group. The AI splits it up, picks existing members or creates new ones (name, bio, model and Soul file), and posts the plan in the chat. After you approve it, a manager assigns, reviews and sums up the work.
- **Team up an existing chat**: type a short request such as “组队” or “创建 agent 分工” (the trigger phrases are Chinese), or press 让 AI 分工组队 in chat info. You still approve the plan first.
- **Status bar**: the top of each chat shows whether every member is running (with elapsed time and current step), queued or idle. Claude and DeepSeek replies appear as they are written.
- **Manager direct messages**: when a round of work ends, the chat’s manager sends you a short private report. Reply there to ask about progress or have the manager hand out work in the group. Chats with reports on show a quiet grey dot instead of a red unread count. You can change the manager or turn reports off. A round with several replies or a long one costs one extra call on a cheap model.
- **Names per chat**: members with a role are shown with uniform job names and one-character avatars inside that chat; contacts keep their names and `@` accepts both.
- **Private tab**: a separate page that lists only chats with a manager, with an unread count; inside, the top row shows the main and linked workspaces and the manager’s status sits under the title.
- **Usage widget**: battery-style rings stacked at the bottom of the left rail: remaining 5-hour and weekly Claude subscription limits, the Codex credit balance, and the DeepSeek account balance (queried from the official endpoint with your saved key about every 10 minutes). Hover for reset times and token counts.
- **Default provider**: choose Anthropic, OpenAI or DeepSeek for the members that auto team creates.
- **Voice**: record with the microphone button, then either turn it into text in the input box (转文字) or send it as a playable voice message (发语音; the AI reads the transcript). Uses the on-device speech recognition of macOS (macOS 26+ and the Xcode command line tools) for Chinese, Japanese and English; add a missing language under System Settings → Keyboard → Dictation.
- **Team-up button**: ⚡ 自动分工 above the input box; while a plan is waiting, approve or cancel it from the same spot.
- **Multiple workspaces**: besides its main folder, a group can stay connected to other folders (read-only by default, each can be made editable). You can switch the main folder at any time; members keep their memory when you switch back.
- **Past conversations**: browse your local Claude Code and Codex sessions and continue one in a group. A copy is made; the original is left untouched.
- **Auto compaction**: older messages are summarized to save quota, and the chat history is kept. Adjust how often, turn it off, or run it by hand.
- **Mac app**: its own window and icon. It starts the local server on launch and stops it on ⌘Q.

## Requirements
- macOS 13 or later
- Python 3.9 or later (standard library only)
- [Claude Code](https://claude.com/claude-code): runs both the Claude and the DeepSeek members
- Optional: Codex (the CLI, or the one bundled with the VS Code extension)
- Optional: a DeepSeek API key
- Xcode Command Line Tools to build the Mac app (`xcode-select --install`)

## Install
```bash
git clone https://github.com/Marvin-Ma-698/agent-chat.git
cd agent-chat
macapp/build.sh        # creates /Applications/群聊工作台.app
```
If you would rather not build the app, double-click `start.command` and use it in your browser. The app runs the code and data in the cloned folder, so run `build.sh` again if you move it.

## Usage
1. **Add members**: Contacts (通讯录) → ＋. Claude, Codex and DeepSeek exist by default. Claude and Codex members without their own key use your existing local login; DeepSeek needs a key.
2. **Create a group**: Chats → ＋, then pick members, the main folder and the permission. A message with no `@` goes to the first member.
3. **Auto team**: fill in the task (任务) box when creating a group. Reply “同意” or press the approve button (同意开工) to start; any other reply asks for a revised plan.
4. **Connect workspaces**: click the folder icon above the input box and tick the folders to keep connected. “设为主区” on a row makes it the main folder.
5. **DeepSeek key**: enter it once, in Settings (设置) or on any DeepSeek member. Other DeepSeek members, including new ones, share it.

## Permissions and privacy
- The server listens on `127.0.0.1` only, and the page requires a locally generated access token.
- **Read-only** (只读, default): Claude and DeepSeek can only read and search. Codex runs in its read-only sandbox, where it can still run read-only commands and read files outside the project folder.
- **Editable** (可改文件): Claude and DeepSeek edit files directly, without asking each time, and cannot run commands. Codex uses its workspace-write sandbox.
- **Connected folders** are read-only by default. Codex's writable area is set per folder, so a read-only folder *inside* the main folder is still writable for Codex.
- Messages, images and any files a member reads are sent to that member's provider (or to the base URL you entered).
- For auto team, the task, members' bios and Soul excerpts, and the top-level file names of the main folder are sent to the planning model (your local Claude Opus when available).
- When you team up an existing chat, its recent messages and summary are also sent to the planning model.
- Chat history, keys and the token are stored in `data/`, which is listed in `.gitignore`. Do not share it.

## Layout
| Path | Contents |
|---|---|
| `server.py` | Local server and agent calls |
| `team.py` | Planning prompt, plan validation and team rules for auto team |
| `static/` | Web interface and logo |
| `macapp/` | Mac app shell, icon scripts and build script |

## Disclaimer
Unofficial project, not affiliated with Anthropic, OpenAI, DeepSeek or Tencent. Claude, Codex and DeepSeek are trademarks of their owners. The model list reflects December 2026; you can type other model IDs in the interface.

[MIT License](LICENSE)
