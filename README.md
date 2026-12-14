<p align="center"><img src="static/logo.svg" width="128" alt="群聊工作台图标"></p>
<h1 align="center">群聊工作台 · Agent Chat</h1>
<p align="center">简体中文 · <a href="README.en.md">English</a></p>

像聊天软件一样，把 Claude、Codex、DeepSeek 拉进同一个群，对接你的项目文件夹，让它们一起干活。本地运行的 Mac 应用，除了 Python 和各家的命令行工具，没有其他依赖。

![界面示例（演示数据）](docs/screenshot.png)

## 功能
- **通讯录**：同一个 AI 可以建多个成员，各自设名字、头像、身份定位、模型版本、思考强度、简介和 Soul 文件，也可以填自己的 API Key 和接口地址。
- **群聊**：`@` 点名，成员之间可以互相 `@` 接力（每条消息最多 4 次，自动组队的群 14 次）；置顶、转发、引用、发图片。
- **自动组队**：建群时写下任务，AI 拆分任务、挑已有成员或新建成员（含名字、简介、模型和 Soul 文件），方案发在群里，你同意后由管理者派活、验收、汇总。
- **对接多个工作区**：一个群除了主工作区，还能长期对接其他文件夹（默认只读，可单独设为可改）；主工作区可随时切换，切回来时成员接着原来的记忆。
- **历史对话**：列出本机 Claude Code 和 Codex 的对话，可带进群里接着聊（复制一份，原对话不动）。
- **自动整理上下文**：较早的消息自动压成摘要，省额度；聊天记录不删。可调频率、关闭或手动整理。
- **Mac 应用**：独立窗口和图标，打开时启动本地服务，⌘Q 时停止。

## 需要什么
- macOS 13 或更新
- Python 3.9 或更新（只用标准库）
- [Claude Code](https://claude.com/claude-code)：Claude 和 DeepSeek 成员都靠它运行
- 可选：Codex（命令行版，或 VS Code 扩展自带的）
- 可选：DeepSeek API Key
- 编译 Mac 应用需要 Xcode Command Line Tools（`xcode-select --install`）

## 安装
```bash
git clone https://github.com/Marvin-Ma-698/agent-chat.git
cd agent-chat
macapp/build.sh        # 生成 /Applications/群聊工作台.app
```
不想编译应用，就双击 `start.command`，在浏览器里用。应用用的是克隆下来的这个文件夹里的代码和数据，移动文件夹后请重新运行 `build.sh`。

## 使用
1. **建成员**：通讯录页 ＋。默认已有 Claude、Codex、DeepSeek 三个。没填自己 Key 的 Claude、Codex 成员用本机已有的登录；DeepSeek 要填 Key。
2. **建群**：聊天页 ＋，选成员、主工作区文件夹和权限。不 `@` 任何人时，由群里第一个成员回复。
3. **自动组队**：建群时填“任务”即可。看过方案后回复“同意”开工，回复别的话则按你的意见重排。
4. **对接工作区**：点输入框上方的文件夹图标，勾选要长期对接的文件夹；每行的“设为主区”用来切换主工作区。
5. **DeepSeek Key**：在“设置”或任意一个 DeepSeek 成员里填一次，其他 DeepSeek 成员（包括自动新建的）就能共用。

## 权限和隐私
- 服务只监听 `127.0.0.1`，页面需要本机生成的访问口令。
- **只读**（默认）：Claude / DeepSeek 只能读和搜索；Codex 用只读沙箱，仍能运行只读命令，也能读到项目文件夹以外的文件。
- **可改文件**：Claude / DeepSeek 可直接编辑文件（不逐条询问），不能运行命令；Codex 用 workspace-write 沙箱。
- **对接的工作区**默认只读。Codex 的可写范围按文件夹划分，所以放在主工作区*里面*的只读文件夹，对 Codex 来说仍然可写。
- 聊天内容、图片和被读到的文件会发给对应成员的服务商（或你填的接口地址）。
- 自动组队时，任务、通讯录里成员的简介与 Soul 摘录、主工作区顶层的文件名会发给负责规划的模型（优先本机的 Claude Opus）。
- 聊天记录、Key 和口令都存在 `data/`，已在 `.gitignore` 里，请勿分享。

## 目录
| 路径 | 内容 |
|---|---|
| `server.py` | 本地服务和代理调用 |
| `team.py` | 自动组队的规划提示、方案校验和群内分工规则 |
| `static/` | 网页界面和图标 |
| `macapp/` | Mac 应用外壳、图标脚本和编译脚本 |

## 声明
非官方项目，与 Anthropic、OpenAI、DeepSeek、腾讯均无关联。Claude、Codex、DeepSeek 是各自公司的商标。模型清单以 2026 年 12 月为准，可在界面里手动填写其他型号。

[MIT License](LICENSE)
