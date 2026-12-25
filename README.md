# Claude Code (Unofficial)

[![CI](https://github.com/milad-hub/claude-code-for-visual-studio/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/milad-hub/claude-code-for-visual-studio/actions/workflows/ci.yml)
> **This is not the official Claude Code extension.** It is an independent project, not made, endorsed or supported by Anthropic. “Claude” and “Claude Code”, their logos and the Claude Code character belong to Anthropic; this extension shows them because the chat you use here is Claude Code itself.

The Claude Code chat panel, inside Visual Studio. It uses the `claude` command line tool you already have installed and signed in to.

**Status: prototype.** Not published.

## What works

- Chat with streaming replies, tool steps, diffs, tables and coloured code. Finished edits of up to 60 lines show their diff
- Approve or refuse edits and commands, once or for the session
- Answer questions and review plans
- Stop a reply, resume after a crash. When a request fails and waits for another try, the chat says why, when and which attempt
- “No” to a subagent stops only that step, so its other work is kept
- A session opened again keeps Plan or Manual mode. Automatic edits come back only if they are also your own last choice
- Queue messages while Claude works. Claude reads them after the current step. Point at a queued message to remove it, edit it or send it now; Stop puts the queue back in the message box
- Suggested next message in the empty message box. Tab accepts it. Switch it off with Command menu > Settings > Suggest the next message
- `/fork` continues the session in a copy, also when the session belongs to another sign-in
- Session history, shared with the `claude` command line
- Model, effort, fast mode and permission mode. The model list comes from the installed `claude`
- Update notice when a newer `claude` is out. **Update** runs `claude update` in a terminal; nothing updates without a click. Switch it off with Command menu > Settings > Check for Claude updates
- Jump to bottom button when the chat is scrolled up, with a dot when new messages arrived
- `/` commands, `@` file mentions, bookmarks
- Every attached file, of any type and from any folder, is a link with its name in your message, such as `Look [@screenshot.jpg], it should match [@rules.pdf]`. Claude gets the files in that order. Pasted and dropped pictures work the same way. Backspace removes a whole link
- Browse the web: the first message with `@browser` restarts the CLI with `--chrome` and resumes the session. Needs the Claude in Chrome extension
- Usage limit warning, prompt cache time
- A usage bar in the header: the fullest limit, with reset times and pace in its tooltip. Click it for the account dialog
- **Ultracode** switch under Effort in the model menu and the `/` menu (when your model supports it), for the running session only
- Question cards with the Claude Code character, an orange border while they have the keyboard and an outline on the chosen answer
- Date lines, a “Compacted” line that opens the summary, and **Show older messages** in long sessions
- Changes show side by side in wide windows, with the changed words marked and the folder next to the file name
- Command steps show the folder, live output, the exit code of a failed command and **Run in background**. Long commands and output fold in the middle
- Agent map: click the running tasks to see the main agent, subagents and background commands. A task page shows its command, live output and Stop
- Context ring: hover for the space left, click for what uses it, the memory files, the custom agents and Compact
- Type the next message while a question or permission card is open. The Up arrow moves to the card
- Rewind code, conversation or both to before any message. Shell command and subagent changes are not undone
- See each edit as a Visual Studio diff before you answer. The line count in the header opens the changes of the whole session, without changes by shell commands and subagents
- Fork a session from any message. The original session stays as it was
- Open a recent session from the empty screen, or right-click it for the same menu as in the session list. A folder without sessions shows a tip there, and a card names models that are new in your `claude`
- The Claude Code character lands with a parachute when the panel first opens, waves and says “Hi” in a pixel bubble, once. Then it keeps itself busy with 36 short acts, such as a coffee break, rubber duck debugging, a bug hunt, a server on fire, a puppy or a rocket launch; it rests for 20 seconds before each one, and the acts that need more height, such as the rocket, play once. Click it to see another one. 24 special days have an act of their own on the welcome screen, by the date of the computer: New Year, Lunar New Year, Valentine’s Day, Leap Day, Pi Day, St. Patrick’s Day, Chaharshanbe Suri, Nowruz, Sizdah Bedar, Eid, Easter, April Fools’ Day, Earth Day, Moon Day, Programmers’ Day, Talk Like a Pirate Day, Mid-Autumn Festival, Diwali, Halloween, Thanksgiving, Hanukkah, Yalda Night, Christmas and every Friday the 13th. Such an act comes right after the entrance, and again when you show the panel or start a new session. Hover the character on such a day to see its name. In a chat it peeks over the message box after 30 quiet seconds and leaves when you type, scroll or click. It stands still when Windows animations are off
- Manage sessions in the session list:
  - Right-click a session (or select it and press Shift+F10; F2 renames) to open, resume in a terminal, pin, lock, hide, rename, copy its ID or resume command, show its file, export, archive or delete it
  - Icons beside the search: archived sessions, hidden sessions, import, refresh, delete unlocked sessions older than a chosen age, delete all unlocked sessions
  - The bulk deletes keep locked, pinned and hidden sessions, the open one and those used in the last 10 minutes. A session that is open in any chat of this extension, or changed since the list was loaded, is never deleted
  - The archive is `~/.claude/agent-session-archive`, the same folder the Agent Session extension for VS Code uses. Import and export never replace a file. Pins, locks and hidden sessions are kept by this extension only
- Switch models when a message is flagged. When off, the chat pauses and asks. The choice is kept by the extension; your `claude` settings file is not changed
- Command menu groups like the VS Code panel:
  - Customize: MCP servers (add, remove, sign in, reconnect, turn off for this project, and why one failed or was skipped because of a mistake in its settings), plugins (search, install, update, configure, turn on or off and uninstall, plus Built-in and Marketplaces tabs, all through `claude plugin`), slash commands (On, Name only, User only or Off, saved as `skillOverrides` in `.claude/settings.local.json`), hooks (add, edit and remove in user, project or local settings; others are read only), instructions (opens or creates `CLAUDE.md`), memory with the auto-memory switch (user settings), output style (saved for this project; Build a custom style writes the Markdown file and restarts the session to load it), permission rules (add and remove in user, project or local settings), sandbox, and Open Claude in Terminal (Windows Terminal, else `cmd`)
  - The extension never rewrites a settings file it cannot read, such as one with comments, or one that is a link
  - New MCP servers go to `claude mcp add-json` through standard input, so keys do not appear in the command line. A removed server stays in sessions that are already open
  - Settings: `~/.claude/settings.json`, Focus view (hides tool steps), Claude in Chrome with an Enabled by default switch for sessions of this extension only (`claude` has no supported way to change its own `claudeInChromeDefaultEnabled` from outside a terminal)
  - Account: account, usage limits and what is using them (day or week, with a Fix button that drafts the suggested message), Switch account and Sign out (both run `claude auth` in a terminal; Sign out asks first)
  - Support: status, help docs and the CLI version
  - Typing `/usage`, `/mcp`, `/plugins`, `/skills`, `/hooks`, `/memory`, `/permissions`, `/sandbox`, `/chrome`, `/status`, `/output-style`, `/context`, `/login` or `/logout` opens the same card instead of sending the command
  - Not included: Report a problem, the new-look switch and VS Code extension settings
- Remote Control (`/remote-control` or `/rc`): `claude` can start it only from a terminal, so after a confirmation the chat stops here and the same session opens in a terminal with `--remote-control`. Close it there, then press Continue here
- Claude reads the Error List of this Visual Studio when you ask about errors or a failed build: errors, warnings and messages with file and line, also rows your filter hides. In trusted folders it does this without asking. Rows come from the last build and from open files
- Claude builds the open solution or one project in this Visual Studio and gets the errors back, so “build it and fix the errors” works. It asks first, with “always allow”. Stop in the chat stops the build. It does not start one while another build or the debugger runs
- Right-click code, then **Claude Code**: **Add to Chat** (Alt+K) puts a link such as `[@Order.cs:12-18]` in the message box, **Explain** and **Fix** send at once. Without a selection, Add to Chat takes the whole file, the others the current line. It goes to the chat you used last, or opens one. The file is saved first, and a click on the link selects the lines again
- Claude sees what you typed, also before you save: an open file is saved right before Claude reads or edits it, before you send a message that names it, and before simple commands such as `cat`. Other files stay unsaved. If saving fails, Claude or you get the reason. Other commands and searches see the text on disk, unless you turn on **Save all files before commands** in the `/` menu
- Right-click rows in the Error List: **Fix with Claude** sends them at once, **Add to Claude Code Chat** puts them in the message box, each with a link to its file and line. Up to 50 rows at a time
- The label under the message box shows the open file, or how many lines you selected. Claude gets the file's path or the selected text, also text that is not saved yet, with your next message. Click the label to stop sharing; the choice is remembered. Files outside the folder of the chat are never shared this way, `/` commands go alone, and of a selection over 20,000 characters only the line numbers go along
- Change an edit before you approve it: type in the **Proposed** side of the diff window, then answer **Yes** in the chat. The card says when your text is used, and Claude is told that you changed it. If the file changed in the meantime, or has unsaved text in the editor, nothing is written. Closing the diff window drops what you typed. Files that are not saved as UTF-8 or UTF-16 cannot be changed this way
- Accept only some parts of an edit: when Claude's edit changes separate places, each one has a tick box in the card, and **Yes** says how many parts it writes. New files, whole-file writes and “replace all” are all or nothing
- Undo one file of a reply: **3 files changed** under the reply lists them. **Undo** writes back the exact old file, and a file Claude created goes to the Recycle Bin after a second click. It works inside the folder of the chat, and is refused when the file was changed since or has unsaved text. Changes by commands and subagents are not listed
- Find text in the chat with **Ctrl+F**, or **Find in chat** in the command menu. Enter and Shift+Enter move between matches. Folded steps are not searched, and older messages after **Show older messages**. Everywhere else in Visual Studio, Ctrl+F stays as it is
- Ask a side question with `/btw`, also while Claude works. Claude answers from the conversation so far, without tools, in a panel above the message box. Neither question nor answer becomes part of the session
- The taskbar button flashes three times and stays lit when a reply is done or a question waits while another program is in front. Turn it off with **Flash when Claude needs you** in the command menu
- After a restart, unsent text comes back with its attached files, and **Continue** opens the session that was open last. Pasted pictures are not kept. With several chats on one folder, the text typed last comes back in the first chat that opens
- When an MCP server asks for something, its form is shown as a card: text, numbers, yes or no, and choices, checked before they are sent. A link shows its full address and opens only after a click, `https` only. A form with an unknown kind of field can only be declined
- Ask **why did it crash?** while debugging: Claude reads the type of the exception, the threads and the call stack from the debugger. Values and the exception message are not part of it. This is off until you switch on **Let Claude read the debugger** in the Command menu, and Claude does not have the tool before that
- With the same switch, Claude can ask to read the variables of one frame: arguments, local variables and the exception message, three levels deep and at most 200 values. You are asked every time, whatever your permission rules say, and the card names the frame. No code of the program is run: properties that only return a field are read, together with the contents of lists and dictionaries, and all other properties are only named. Values are hidden when their name looks like a password, token, key or secret, and so is every other value that contains one of them
- Several chats side by side, in the Visual Studio theme colours
- When the chat cannot start or its browser part stops, the panel says why and offers **Retry**, which also brings the open session back. A reply that was still running is stopped
- Short animations for messages, steps, menus, cards and switches. They turn off when Windows animation effects are off

## Use

1. Install `claude` and sign in once in a terminal.
2. Open a solution or folder in Visual Studio 2022 17.14 or later. Only Visual Studio 2026 Community has been tested.
3. Press Ctrl+Alt+K, Ctrl+Alt+P, or choose **Claude Code** at the top of the **View** menu.

## Code map

| Folder | Content |
|---|---|
| `src/ClaudeCode.Core` | CLI process, protocol, sessions, folder trust, and the server for tools that run inside Visual Studio. No Visual Studio dependency |
| `src/ClaudeCode.VisualStudio` | Tool window, web view, shortcuts, theme, file opening |
| `web` | Chat page in TypeScript, plus a demo host in `web/demo` |
| `tests/ClaudeCode.Core.Tests` | xunit tests, some with a fake CLI. They need Node.js |
| `web/test` | Tests of the page logic, and page checks in headless Edge |
| `tools` | Scripts for the test Visual Studio, the review of Claude Code updates, and the list of files allowed in the package |
| `docs` | What is taken over from new Claude Code versions, and what stays different |

Each chat keeps one `claude -p --input-format stream-json --output-format stream-json --permission-prompt-tool stdio` process. The host passes its JSON lines to the page. The page sends back a fixed set of commands, which the host validates. Permission answers always use the request the CLI sent, never input from the page.

The extension reads sessions from `~/.claude/projects`. The CLI writes them; the extension changes them only when you rename, archive, import or delete one. It keeps trusted folders, web view data and the last update check in `%LOCALAPPDATA%\ClaudeCodeUnofficial`.

The update check is the only request the extension itself makes to the internet. At most once a day it reads the public version list of `@anthropic-ai/claude-code` from `registry.npmjs.org` and sends nothing about you or the project. It follows `autoUpdatesChannel` in your user settings and does not run when `DISABLE_UPDATES` or `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` is set.

## Build

[CONTRIBUTING.md](CONTRIBUTING.md) lists what you need to install.

```powershell
cd web; npm ci; npm run typecheck; npm test; npm run build; cd ..
dotnet test tests\ClaudeCode.Core.Tests
MSBuild.exe src\ClaudeCode.VisualStudio\ClaudeCode.VisualStudio.csproj -restore -p:Configuration=Release
```

Run `MSBuild.exe` from a Developer PowerShell. The package is `src\ClaudeCode.VisualStudio\bin\Release\ClaudeCode.VisualStudio.vsix`.

`npm run demo` writes a browser version with sample data to `web/tmp/demo`. `gallery.html` in that folder shows every act of the character side by side.

`npm run test:page` builds that version and runs every page check in headless Edge, up to four at a time. After that, `node test/page/run.mjs 12 20` in `web` runs only those two. Pictures go to `web/tmp/page/shots`. `SLOW=8` in the environment slows the browser down eight times, to find checks that depend on a fast computer.

### Follow Claude Code

```powershell
node tools/updates/review.mjs
node tools/updates/compatibility.mjs
node --test tools/updates/review.test.mjs
```

`review.mjs` lists the public changelog after the version noted in [docs/claude-code-tracking.md](docs/claude-code-tracking.md). A weekly workflow puts the same list into one issue. `compatibility.mjs` checks that the installed `claude` still speaks the format the panel uses. It takes a few seconds, needs your sign-in and uses a little of your plan, so it does not run in CI.

### Test inside Visual Studio

A root suffix keeps the test apart from your normal Visual Studio. Close the test window by itself; the scripts never touch other windows. The test one keeps its browser data in `tmp/webview2`, so your normal Visual Studio can stay open.

```powershell
pwsh tools/vs/start.ps1 -Target <solution or folder> -Vsix src/ClaudeCode.VisualStudio/bin/Release/ClaudeCode.VisualStudio.vsix
node tools/vs/live/start.mjs
node tools/vs/live/problem.mjs <solution or folder>
node tools/vs/live/errors.mjs
node tools/vs/live/build.mjs
node tools/vs/live/code.mjs
node tools/vs/live/save.mjs
node tools/vs/live/error-menu.mjs
node tools/vs/live/active.mjs
node tools/vs/live/proposal.mjs
node tools/vs/live/parts.mjs
node tools/vs/live/undo.mjs
node tools/vs/live/find.mjs
node tools/vs/live/side-question.mjs
node tools/vs/live/flash.mjs
```

`problem.mjs` starts the test Visual Studio itself, makes the chat fail in several ways and checks the message and **Retry**. It sends one short message with the haiku model and deletes that session. `errors.mjs` opens a small solution with a mistake in it and checks that Claude reads the Error List. `build.mjs` opens a small solution with three projects and checks building, stopping and refusing. `code.mjs` checks the right-click commands on code with two chats. `save.mjs` types text without saving and checks that Claude sees it. `error-menu.mjs` selects rows in the Error List and checks both commands there. `active.mjs` opens files, selects lines, sends messages with sharing on and off, and restarts the test Visual Studio to check that the choice stays. `proposal.mjs` types in the diff window of a proposed edit and checks what is written. `parts.mjs` takes only some parts of an edit and checks the diff window and what is written. `undo.mjs` undoes single files of a reply and checks that all others stay. `find.mjs` searches in a running chat. `side-question.mjs` asks with `/btw` during a reply and checks that the saved session does not have it. `flash.mjs` minimises the test Visual Studio and waits for the flash.

| Script in `tools/vs` | Use |
|---|---|
| `start.ps1` | Installs the package if given, then starts the test Visual Studio with remote debugging for the chat page. `-VisualStudio` sets another install folder |
| `command.ps1` | Runs a Visual Studio command there, such as `View.ClaudeCode`, opens another solution with `-Solution`, or says with `-Building` whether a build runs |
| `problem.ps1` | Reads the message shown when the chat cannot start, and presses its **Retry** button with `-Retry` |
| `code.ps1` | Opens a file, selects lines, types text without saving, replaces text in a proposed edit with `-Find` and `-Replace`, lists the open documents, lists the Claude Code menu of the editor, or closes the chat |
| `error-list.ps1` | Hides or shows the rows of the Error List, with `-Rows hide` or `-Rows show` |
| `rows.ps1` | Lists the rows of the Error List, or selects the ones that match `-Match` |
| `close.ps1` | Closes the test Visual Studio without saving |
| `chat.mjs` | Opens the chat, reads the page and sends messages, for live checks |
| `flashes.ps1` | Minimises the test Visual Studio and reports whether its taskbar button flashes |
| `setup.mjs` | Makes a small solution, opens it in the test Visual Studio, runs one live check and cleans up |
| `menu.ps1` | Lists the items of an open right-click menu |
| `file-dialog.ps1` | Picks a file in an open file window |

After an install, `start.ps1` runs `/updateconfiguration`. Without that step, reinstalling the same version leaves the window blank.

## Before publishing

- Clear the name with Anthropic or change it. The store name "Claude Code (Unofficial)" and the tab title (`TabTitle` in `src/ClaudeCode.VisualStudio/ChatWindow.cs`) use "Claude Code", which Anthropic does not allow as a product or feature name.
- Replace the Claude logo and character, or get permission for them.
- The layout, sizes and mode colours follow the Claude Code panel in VS Code closely. Anthropic does not want other products to look like Claude Code, so restyle it or get permission first.
- Ask Anthropic whether its Commercial Terms cover an extension that runs each person's own installed CLI.
