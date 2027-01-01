# Claude Code for Visual Studio

**This is not the official Claude Code extension.** It is an independent project, not made, endorsed or supported by Anthropic. “Claude” and “Claude Code”, their logos and the Claude Code character belong to Anthropic.

A chat panel inside Visual Studio for the `claude` command line tool that you already have installed and signed in to.

## What's new in 0.2.3

- Drag files, folders and projects from Windows or Solution Explorer and drop them anywhere on the chat.
- The step of an agent that works in the background shows its report when it is done.
- Jumping to an earlier message while Claude writes stays there.

[Full changelog](https://github.com/milad-hub/claude-code-for-visual-studio/blob/main/CHANGELOG.md)

## What it does

![Claude asks before it changes a file and shows the lines it wants to replace](https://raw.githubusercontent.com/milad-hub/claude-code-for-visual-studio/main/docs/pictures/approve.png)

- **Chat:** streaming replies, plans, questions, `@` files, `/` commands, pictures and several chats side by side
- **You decide about every edit:** see it as a Visual Studio diff, change it before you approve it, or accept only some parts
- **Knows your Visual Studio:** the open file, your selection, the Error List and the build
- **Helps while debugging:** **Ask Claude Code** in the exception window
- **Your sessions:** the same history as the command line, with search, groups, archive, fork and rewind
- **Second opinion:** Claude can ask Codex, Gemini, a local model or another AI of yours, and does the work itself

![A second opinion from another AI](https://raw.githubusercontent.com/milad-hub/claude-code-for-visual-studio/main/docs/pictures/consult.png)

## Start

1. Install [`claude`](https://code.claude.com/docs/en/setup) and sign in once in a terminal. Without it, the chat offers to run the official installer.
2. Open a solution or folder, then press Ctrl+Alt+K, Ctrl+Alt+P.

You need Windows, Visual Studio 2022 17.14 or later and an account that can use Claude Code. Tested with Visual Studio 2022 and 2026 Community.

## Your data

No telemetry, and your sign-in is never read. [What is stored and what goes to the internet](https://github.com/milad-hub/claude-code-for-visual-studio#your-data).

[All features](https://github.com/milad-hub/claude-code-for-visual-studio/blob/main/docs/features.md) · [Report a problem](https://github.com/milad-hub/claude-code-for-visual-studio/issues)
