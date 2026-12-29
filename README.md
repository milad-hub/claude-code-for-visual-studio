# Claude Code (Unofficial)

[![CI](https://github.com/milad-hub/claude-code-for-visual-studio/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/milad-hub/claude-code-for-visual-studio/actions/workflows/ci.yml)

> **This is not the official Claude Code extension.** It is an independent project, not made, endorsed or supported by Anthropic. “Claude” and “Claude Code”, their logos and the Claude Code character belong to Anthropic; this extension shows them because the chat you use here is Claude Code itself.

The Claude Code chat panel, inside Visual Studio. It uses the `claude` command line tool you already have installed and signed in to.

**Status: prototype.** There is no download yet; you can build it yourself.

<p>
  <img src="docs/pictures/approve.png" width="49%" alt="Claude asks before it changes OrderTotal.cs and shows the lines it wants to replace">
  <img src="docs/pictures/answer.png" width="49%" alt="The finished reply: the changed lines, a short explanation, a table and the list of changed files">
</p>

## What it does

- **Chat like in VS Code:** streaming replies, plans, questions, queued messages, `@` files, `/` commands, pictures and several chats side by side
- **You decide about every edit:** see it as a Visual Studio diff, change it before you approve it, accept only some parts, or review a reply afterwards: undo single changes and comment on lines
- **Knows your Visual Studio:** Claude sees the open file and your selection, reads the Error List, builds the solution and works with text you have not saved yet
- **Right-click code or errors:** add them to the chat, let Claude explain, fix, review or test them, or add actions of your own
- **Git:** review your uncommitted changes, write a commit message, and use `@` for changes and commits
- **Helps while debugging:** **Ask Claude Code** in the exception window sends the exception and the call stack. When you allow it, Claude reads the debugger itself and asks before it reads variables
- **Your sessions:** the same history as the `claude` command line, with search, pins, archive, export, fork and rewind
- **Your setup:** models, effort, permission modes, MCP servers, plugins, hooks and memory, all from the command menu
- **Second opinion:** Claude can ask Codex, Gemini, a local model or another AI of yours, checks the answer and does the work itself

![The exception window of Visual Studio with Ask Claude Code as its first button](docs/pictures/exception.png)

[docs/features.md](docs/features.md) lists everything in detail. The pictures show sample data.

## Use

1. Install [`claude`](https://code.claude.com/docs/en/setup) and sign in once in a terminal. Without it, the chat offers to run the official installer.
2. Build the package as described in [docs/development.md](docs/development.md), close Visual Studio and open the `.vsix` file.
3. Open a solution or folder in Visual Studio 2022 17.14 or later. Only Visual Studio 2026 Community has been tested.
4. Press Ctrl+Alt+K, Ctrl+Alt+P, or choose **Claude Code** at the top of the **View** menu.

## Your data

The extension reads sessions from `~/.claude/projects`. The CLI writes them; the extension changes them only when you rename, archive, import or delete one. It keeps trusted folders, the list of open chats, web view data and the last update check in `%LOCALAPPDATA%\ClaudeCodeUnofficial`.

The update check is the only request the extension itself makes to the internet. At most once a day it reads the public version list of `@anthropic-ai/claude-code` from `registry.npmjs.org` and sends nothing about you or the project. It follows `autoUpdatesChannel` in your user settings and does not run when `DISABLE_UPDATES` or `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` is set.

`claude` itself talks to Anthropic, as it does in a terminal.

## Help and development

- [Report a bug or suggest something](https://github.com/milad-hub/claude-code-for-visual-studio/issues), or [report a security problem in private](SECURITY.md)
- [docs/development.md](docs/development.md): code map, build and tests
- [CONTRIBUTING.md](CONTRIBUTING.md): how to take part, with a [code of conduct](CODE_OF_CONDUCT.md)
- [CHANGELOG.md](CHANGELOG.md): what changed

[MIT licence](LICENSE).
