# <img src="src/ClaudeCode.VisualStudio/icons/claude-128.png" width="48" align="absmiddle" alt=""> Claude Code for Visual Studio

[![CI](https://github.com/milad-hub/claude-code-for-visual-studio/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/milad-hub/claude-code-for-visual-studio/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/github/license/milad-hub/claude-code-for-visual-studio)](LICENSE) [![Latest version](https://img.shields.io/github/v/release/milad-hub/claude-code-for-visual-studio?label=version)](https://github.com/milad-hub/claude-code-for-visual-studio/releases/latest) [![Changelog](https://img.shields.io/badge/changelog-what's_new-7a5cc9)](CHANGELOG.md)

The Claude Code chat, in a panel of Visual Studio. It runs the `claude` command line tool that you already have installed and signed in to, and adds what Visual Studio knows: your open files, errors, builds and the debugger.

> **This is not the official Claude Code extension.** It is an independent project, not made, endorsed or supported by Anthropic. “Claude” and “Claude Code”, their logos and the Claude Code character belong to Anthropic; this extension shows them because the chat you use here is Claude Code itself.

**Status: preview.** [Get it from the Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=milad445.ClaudeCodeForVisualStudio).

<p>
  <img src="docs/pictures/approve.png" width="49%" alt="Claude asks before it changes OrderTotal.cs and shows the lines it wants to replace">
  <img src="docs/pictures/answer.png" width="49%" alt="The finished reply: the changed lines, a short explanation, a table and the list of changed files">
</p>

## What it does

**Chat**

- Streaming replies, plans, questions, queued messages, `@` files, `/` commands, pictures and several chats side by side
- The same sessions as the command line, with search, groups, pins, archive, export, fork and rewind
- Models, effort, permission modes, MCP servers, plugins, hooks and memory, all from the command menu
- Side questions with `/btw`, Remote Control from your phone, and chats in a Git worktree of their own

**You decide about every edit**

- See it as a Visual Studio diff, change it before you approve it, or accept only some parts
- Review a whole reply afterwards: undo single changes and send comments on lines

**In Visual Studio**

- Claude sees the open file and your selection, reads the Error List, builds the solution and works with text you have not saved yet
- Right-click code, errors, output or files: explain, fix, review, test, or an action of your own
- **Ask Claude Code** in the exception window sends the exception and the call stack. When you allow it, Claude reads the debugger itself and asks before it reads variables
- Review your uncommitted changes, write a commit message, and use `@` for changes and commits

**Second opinion**

- With **Consult**, Claude asks Codex, Gemini, a local model or another AI of yours, checks the answer and does the work itself. The other AI only advises

<p>
  <img src="docs/pictures/consult.png" width="49%" alt="A second opinion: Codex has reviewed the change and names two points, and Claude checks each of them">
  <img src="docs/pictures/exception.png" width="49%" alt="The exception window of Visual Studio with Ask Claude Code as its first button">
</p>

[docs/features.md](docs/features.md) lists everything in detail. The pictures show sample data.

## Use

You need Windows, Visual Studio 2022 17.14 or later and an account that can use Claude Code. Tested with Visual Studio 2022 and 2026 Community.

1. Install [`claude`](https://code.claude.com/docs/en/setup) and sign in once in a terminal. Without it, the chat offers to run the official installer.
2. In Visual Studio, choose **Extensions** > **Manage Extensions**, search for “Claude Code for Visual Studio”, install it and restart Visual Studio. You can also download the `.vsix` file from the [Marketplace](https://marketplace.visualstudio.com/items?itemName=milad445.ClaudeCodeForVisualStudio) or from the [releases](https://github.com/milad-hub/claude-code-for-visual-studio/releases), or [build it yourself](docs/development.md#build).
3. Open a solution or folder in Visual Studio.
4. Press Ctrl+Alt+K, Ctrl+Alt+P, or choose **Claude Code for Visual Studio** at the top of the **View** menu.

| Keys | What they do |
|---|---|
| Ctrl+Alt+K, Ctrl+Alt+P | Open the chat |
| Alt+K | Add the selected code to the chat |
| Ctrl+. | Light bulb with **Fix with Claude Code** on an error |
| `/` and `@` in the message box | Commands and settings, files and changes |
| Ctrl+F in the chat | Find text |
| Ctrl+Shift+T in the chat | Reopen the chat you closed last |

## Your data

No telemetry. The extension never reads or stores your sign-in: `claude` uses its own, and talks to Anthropic as it does in a terminal.

The extension itself goes to the internet only for these:

- **Update check:** at most once a day it reads the public version list of `@anthropic-ai/claude-code` from `registry.npmjs.org`. It sends nothing about you or the project, follows `autoUpdatesChannel` in your user settings, and does not run when `DISABLE_UPDATES` or `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` is set.
- **Consult**, off until you switch it on: your question, and your uncommitted changes for a review, go to the AI you chose. Another tool, such as Codex, sends them to its own provider with its own sign-in. Only for a server you added does the extension send them itself.

On your computer:

- Sessions are in `~/.claude/projects`. The CLI writes them; the extension changes them only when you rename, archive, import or delete one.
- `%LOCALAPPDATA%\ClaudeCodeForVisualStudio` has trusted folders, the list of open chats, your own actions and AIs, the last update check, and the data of the chat page, such as unsent text and earlier prompts, which are kept for 30 days. Delete the folder to remove them.

## Help and development

- [Report a bug or suggest something](https://github.com/milad-hub/claude-code-for-visual-studio/issues), or [report a security problem in private](SECURITY.md)
- [docs/development.md](docs/development.md): code map, build and tests
- [CONTRIBUTING.md](CONTRIBUTING.md): how to take part, with a [code of conduct](CODE_OF_CONDUCT.md)
- [CHANGELOG.md](CHANGELOG.md): what changed

[MIT licence](LICENSE). The package has the licences of the libraries it contains in `web/licenses.txt` and `licenses`.
