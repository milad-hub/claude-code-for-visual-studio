# Development

[CONTRIBUTING.md](../CONTRIBUTING.md) has the rules and what you need to install.

## Code map

| Folder | Content |
|---|---|
| `src/ClaudeCode.Core` | Everything that does not need Visual Studio |
| `…Core/Chat` | One chat. `ChatController` runs the session and passes commands on; permission requests, background work and project files have their own classes |
| `…Core/Cli` | Finding, starting and talking to the `claude` command, and the check for a new version |
| `…Core/Sessions` | Saved sessions: list, history, rename, archive, delete, export and import |
| `…Core/Changes` | What Claude changed in files, undoing it, and reading Git |
| `…Core/Settings` | Claude's settings files, plugins, MCP servers, output styles and trusted folders |
| `…Core/Consult` | The second opinion of another AI. `Consultations` is the tool for Claude, `KnownAdvisers` the list of AI tools, and there is one class for each way to ask: Claude, Codex, `AcpAdviser` (Agent Client Protocol), `ServerAdviser` (API format of OpenAI) and `CommandAdviser` |
| `…Core/Tools` | The server for tools that run inside Visual Studio, and their reports |
| `src/ClaudeCode.VisualStudio` | Everything that needs Visual Studio. `ClaudeCodePackage.cs` has the menu commands |
| `…VisualStudio/Chat` | The tool window. `ChatView` hosts the page and answers its messages; `ChatWindows` brings chats back after a restart and shows their state on the tabs; `EditReview` shows and undoes edits |
| `…VisualStudio/Editor` | Open documents, the selection, opening files, diff windows and the light bulb |
| `…VisualStudio/Tools` | Build, Error List and debugger for Claude |
| `…VisualStudio/Shell` | Solution, theme colours, shortcuts, taskbar, dictation, and starting terminals and links |
| `web/src` | Chat page in TypeScript. `main.ts` starts it, `host.ts` lists every message between page and extension |
| `web/src/app` | What the page does: session, queue, rewind, models, commands and message box, one module each. `state.ts` and `view.ts` are at the bottom, `wiring.ts` and `messages.ts` at the top |
| `web/src/chat` | Messages, steps, diffs, cards, attachments and search. `transcript.ts` keeps the order of a chat; `step.ts` is one tool call, `prompt.ts` a message of the user, `lines.ts` the small lines and `records.ts` reads saved sessions |
| `web/src/panels` | Dialogs and lists: sessions, settings, account, context and tasks |
| `web/src/character` | The Claude Code character and its acts |
| `web/src/ui` | Shared parts: menus, dialogs, tooltips, icons and Markdown |
| `web/src/styles` | One stylesheet per area, joined in the order given in `web/build.mjs` |
| `web/demo` | A stand-in for the extension with sample data, for the browser |
| `tests/ClaudeCode.Core.Tests` | xunit tests, some with a fake CLI. They need Node.js |
| `web/test` | Tests of the page logic, and page checks in headless Edge |
| `tools` | The check command, the list of old exceptions from the limits, scripts for the test Visual Studio, the review of Claude Code updates, and the list of files allowed in the package |
| `store` | The page and settings for the Visual Studio Marketplace |
| `docs` | The list of features, this page, and what is taken over from new Claude Code versions |

Each chat keeps one `claude -p --input-format stream-json --output-format stream-json --permission-prompt-tool stdio` process. The host passes its JSON lines to the page. The page sends back a fixed set of commands, which the host validates. Permission answers always use the request the CLI sent, never input from the page.

## Build

Open `ClaudeCode.slnx` in Visual Studio, or build from a Developer PowerShell:

```powershell
cd web; npm ci; cd ..
node tools/check.mjs
```

That checks everything and builds the package. The parts also run alone:

| `node tools/check.mjs …` | What it does |
|---|---|
| `web` | Types, limits and lint, page tests, tests of the tools, known holes in npm packages |
| `core` | C# format, known holes in NuGet packages, core tests with the analyzers |
| `secrets` | Looks for secrets in the history and the files with gitleaks, which it downloads once to `tmp` |
| `package` | Builds the page and the package, and checks the files in it |
| `page` | Every page check in headless Edge |

The first three run at the same time. The page checks run alone, because they need a quiet computer. [CONTRIBUTING.md](../CONTRIBUTING.md#quality) lists the rules and limits.

The package is `src\ClaudeCode.VisualStudio\bin\Release\ClaudeCode.VisualStudio.vsix`.

`npm run demo` writes a browser version with sample data to `web/tmp/demo`. `gallery.html` in that folder shows every act of the character side by side.

`npm run test:page` builds that version and runs every page check in headless Edge, up to four at a time. GitHub shares them between four machines: `PART=2/4` runs the second quarter. Each file in `web/test/page/checks` is one check, named after what it tests; `check.mjs` beside that folder has the shared parts. After that, `node test/page/run.mjs mascot find` in `web` runs only the checks whose names start that way. Pictures go to `web/tmp/page/shots`. `SLOW=8` in the environment slows the browser down eight times, to find checks that depend on a fast computer.

`npm run pictures` in `web` draws the pictures of the README again, from the sample page. The one of the exception window is made by hand.

## Release

1. In a pull request, raise `Version` in `src/ClaudeCode.VisualStudio/source.extension.vsixmanifest` and in the first lines of `ClaudeCodePackage.cs`, if that version is already released, and give the Unreleased part of [CHANGELOG.md](../CHANGELOG.md) the heading `## [x.y.z]`, without a date. Put its main changes under "What's new in x.y.z" in `store/overview.md`; a test checks the version there. `node tools/release.mjs` says whether both fit and prints the notes.
2. Play all user flows, also with `--real`, and merge.
3. Start **Release** under Actions on GitHub, or `gh workflow run release.yml`. It builds the package on GitHub and makes a **draft** release with it. Nobody sees the draft until you publish it, which also makes the tag.
4. To publish, start it with **store** ticked, or `gh workflow run release.yml -f store=true`. It then sends the package to the Visual Studio Marketplace and, when that worked, makes the release on GitHub public. `store/publishManifest.json` and `store/overview.md` are the store page. The Marketplace has a trusted publishing policy for this repository, `release.yml` and the environment `release`, so no token is stored. The workflow signs in by itself and uploads with `VsixPublisher.exe` 18.11: the `-oidc` sign-in of 18.11 and 18.12 fails, 18.12 also cannot load one of its own libraries, and 18.13 fails every upload with `VS30063`. When Microsoft has fixed this, `-oidc` alone is enough.

## Measure speed and memory

```powershell
node tools/measure/run.mjs
```

This takes under a minute and needs a quiet computer. `Program.cs` runs the core on the .NET Framework, like Visual Studio does: the list of 200 sessions, a session of 50 MB and the file search. `page.mjs` uses the sample page in headless Edge: page start, a 50 KB answer that arrives in small pieces, and a long session that is opened five times, which shows whether memory grows.

`numbers.json` holds the recorded numbers of one computer. The run fails when something takes more than twice the time or 20 % more memory. The time limit is loose because times differ from run to run. On another computer, or after an improvement, record new numbers with `--record`.

## Test inside Visual Studio

A root suffix keeps the test apart from your normal Visual Studio. Close the test window by itself; the scripts never touch other windows. The test one keeps its browser data in `tmp/webview2`, so your normal Visual Studio can stay open.

```powershell
pwsh tools/vs/start.ps1 -Target <solution or folder> -Vsix src/ClaudeCode.VisualStudio/bin/Release/ClaudeCode.VisualStudio.vsix
node tools/vs/live/start.mjs
```

| Check in `tools/vs/live` | What it does |
|---|---|
| `start.mjs` | Opens the chat and prints whether it is ready |
| `problem.mjs` | Starts the test Visual Studio itself, makes the chat fail in several ways and checks the message and **Retry**. It sends one short message with the haiku model and deletes that session |
| `errors.mjs` | Opens a small solution with a mistake in it and checks that Claude reads the Error List |
| `own-actions.mjs` | Checks that an own action is in the right-click menu before a chat was opened |
| `error-menu.mjs` | Selects rows in the Error List and checks both commands there |
| `build.mjs` | Opens a small solution with three projects and checks building, stopping and refusing |
| `code.mjs` | Checks the right-click commands on code with two chats |
| `save.mjs` | Types text without saving and checks that Claude sees it |
| `active.mjs` | Opens files, selects lines, sends messages with sharing on and off, and restarts the test Visual Studio to check that the choice stays |
| `proposal.mjs` | Types in the diff window of a proposed edit and checks what is written |
| `parts.mjs` | Takes only some parts of an edit and checks the diff window and what is written |
| `undo.mjs` | Undoes single files of a reply and checks that all others stay |
| `editor-area.mjs` | Moves the chat to the editor area and back, and checks the shared file, a proposed edit and a new chat there |
| `flash.mjs` | Minimises the test Visual Studio and waits for the flash |
| `notification.mjs` | Minimises the test Visual Studio, shows one real Windows notification, presses it and expects the chat in front. It does not use the mouse |
| `forms.mjs` | Answers a form of a sample MCP server |
| `debugger.mjs` | Stops a sample program on an exception and checks what Claude can read |
| `updates.mjs` | Checks the improvements taken over from Claude Code. It needs the folder that is open in the test Visual Studio |
| `graphics.mjs` | Switches hardware graphics off in the test Visual Studio and checks that the chat is really on the screen |
| `speed.mjs` | Starts 20 chats and opens the panel 8 times, prints how long a chat needs, and checks that no memory and no `claude` is left behind |
| `trust.mjs` | Opens a folder that is not trusted and checks that no session starts there |

| Script in `tools/vs` | Use |
|---|---|
| `start.ps1` | Installs the package if given, then starts the test Visual Studio with remote debugging for the chat page. `-VisualStudio` sets another install folder, and `-Data` keeps the settings and sessions of Claude Code and the browser data in a folder of its own. `-FirstLayout` forgets which windows were open |
| `command.ps1` | Runs a Visual Studio command there, such as `View.ClaudeCodeforVisualStudio`, opens another solution with `-Solution`, or says with `-Building` whether a build runs |
| `problem.ps1` | Reads the message shown when the chat cannot start, and presses its **Retry** button with `-Retry` |
| `exception.ps1` | Says whether the exception window has **Ask Claude Code** and whether it is the first button, lists the buttons with `-List`, or presses it with `-Click` |
| `code.ps1` | Opens a file, selects lines, types text without saving, replaces text in a proposed edit with `-Find` and `-Replace`, lists the open documents, lists the Claude Code menu of the editor, or closes the chat |
| `explorer.ps1` | Selects items in Solution Explorer with `-Select`, or says with `-Menu` which right-click menus have the command |
| `drag.ps1` | Moves the window so that the chat is under the mouse pointer and drops the files given with `-Files` there, or without it something that only Visual Studio can read |
| `error-list.ps1` | Hides or shows the rows of the Error List, with `-Rows hide` or `-Rows show` |
| `output.ps1` | Writes rows into a pane of the Output window, selects lines, or lists its right-click menu with `-Menu` |
| `bulb.ps1` | Opens the light bulb where the cursor is and lists its entries, or runs one with `-Pick` |
| `rows.ps1` | Lists the rows of the Error List, or selects the ones that match `-Match` |
| `branches.ps1` | Opens the list of branches in the status bar with `-Open`, or reads its search box with `-Typed` |
| `close.ps1` | Closes the test Visual Studio without saving, and removes the window layout of `live-check.slnx` |
| `seen.ps1` | Says how much of the test Visual Studio's window has the colour given with `-Color` |
| `first-start.ps1` | Answers the questions of a Visual Studio that starts for the first time, and waits for the solution |
| `chat.mjs` | Opens the chat, reads the page and sends messages, for live checks |
| `screen-reader.ps1` | Reads the chat as a screen reader finds it, or with `-Listen` prints every focus change and announcement |
| `flashes.ps1` | Minimises the test Visual Studio and reports whether its taskbar button flashes |
| `notification.ps1` | Minimises the test Visual Studio, presses its notification and reports whether the window came back |
| `setup.mjs` | Makes a small solution, opens it in the test Visual Studio, runs one live check and cleans up |
| `menu.ps1` | Lists the items of an open right-click menu |
| `file-dialog.ps1` | Picks a file in an open file window |

After an install, `start.ps1` runs `/updateconfiguration`. Without that step, reinstalling the same version leaves the window blank.

### User flows

[test-coverage.md](test-coverage.md) says which test looks at which feature, and what is missing.

A user flow does what a person does in the real Visual Studio, from start to end: real clicks and keys, real files, and a [stand-in](#the-stand-in-for-claude) in place of `claude`, so no login is needed.

```powershell
node tools/vs/e2e/run.mjs --vsix <package>
node tools/vs/e2e/run.mjs first-start --times 10
node tools/vs/e2e/run.mjs --real
```

`--vsix` installs the package first. Without names, all flows run. Visual Studio runs on a second, invisible Windows desktop, so you see nothing and can go on working. `--show` runs it on your own desktop: it can then take the focus, and what you type in that moment goes into the test. Windows does not draw an invisible desktop, so only `--show` and GitHub check that the page is really on the screen.

Another Visual Studio is tested with `--studio <its folder>`. Visual Studio 2022 cannot build for .NET 10, so set `TEST_FRAMEWORK` to `net9.0` there.

| Flow in `tools/vs/e2e/flows` | What it does |
|---|---|
| `first-start.mjs` | Opens a folder that is not trusted, checks that nothing starts, trusts it, picks a model, asks and asks again |
| `edit.mjs` | Looks at a change in the diff, says No, asks again, says Yes. The file is the same after No and right to the byte after Yes |
| `change-the-proposal.mjs` | Types in the diff, then Yes. Nothing is overwritten when the file changed on disk or has unsaved text |
| `undo.mjs` | Takes two of three parts, undoes one of them on the review page, undoes one of two files, goes back to before an earlier message, changes a command and sees which file it changed |
| `code.mjs` | Sends selected code that was not saved yet, clicks the links in the message and in the answer |
| `code-from-reply.mjs` | Clicks a path in a reply, inserts a code block at the cursor, also while the chat covers the file, and takes it back with one Undo |
| `code-actions.mjs` | Sends code with Review and Write Tests, makes an own action, uses it, finds it after a restart and removes it |
| `output-window.mjs` | Adds selected output, opens the real right-click menu, explains the last 200 lines and a failed build |
| `pasted-text.mjs` | Pastes a long text, restarts, sends it, and opens it from the saved session |
| `solution-explorer.mjs` | Adds files, a linked file, a folder, a project and a solution folder from Solution Explorer and sends them. The same in Folder View |
| `drop.mjs` | Drops a file and a folder from Windows, then items selected in Solution Explorer, and sends them. Something unknown gives a message |
| `broken-build.mjs` | Refuses a build, allows it, fixes the error from the Error List, builds again, stops a long build |
| `busy-chat.mjs` | Queues messages during a reply, edits one, asks on the side with `/btw`, stops, sends again, quotes a reply. No message is sent twice |
| `restart.mjs` | Restarts Visual Studio with a message that was not sent, continues the session, sends it, and brings earlier prompts back with the Up arrow |
| `chats-reopen.mjs` | Three chats, one in the editor area, are back after a restart, also with another solution in between. Reopens a closed chat |
| `same-file.mjs` | Two chats change the same file. The card of the second one names the first, an edit without a question leaves a note, and nothing is said when the first chat is done |
| `tab-state.mjs` | Reads the names of the tabs while Claude works, needs an answer, is done or ends behind another window, with one and two chats and after a restart. Shows only the working chat in the session list |
| `two-chats.mjs` | Floats the chat and docks it again. One chat in the editor area, one at the side. One answers while the other is busy, another solution is opened during the reply, and selected code goes to the chat that is still open |
| `crash.mjs` | `claude` ends in the middle of a reply, then the browser part of the chat. **Retry** brings the conversation back |
| `light-bulb.mjs` | Finds the entry on an error in C# and JSON, after the usual fixes and not on other lines, and lets Claude fix the error |
| `git-changes.mjs` | Reviews staged, unsaved and new files, asks for a commit message, mentions a commit with `@` |
| `plan-and-questions.mjs` | Changes a plan by a message, a comment and in the editor, accepts it, answers two questions, says No to a subagent |
| `sessions.mjs` | Goes on in a copy, renames, pins, puts into a group, archives, brings back, opens and deletes a session |
| `exception.mjs` | Asks about an exception, switches on the debugger, says No and then Yes to reading the variables. A secret stays hidden |
| `remote.mjs` | Turns on Remote Control, gets a message from the phone, goes on in the same session, turns it off |
| `screen-reader.mjs` | Listens to what Windows tells a screen reader: names of all controls, an approval, a question, the reply, the heading of every message |
| `keys.mjs` | Presses real keys: shortcuts of Visual Studio from the chat, also two-part ones, Ctrl+F, Ctrl+Enter, the Up arrow and Ctrl with the wheel in the chat, Alt+K and Ctrl+F in the code |
| `branch-search.mjs` | Types in the chat, searches a branch from the status bar with real keys, switches to it, and types in the chat again |
| `second-opinion.mjs` | Switches Consult on, adds an own AI, asks it, stops it, answers Claude's suggestion with No and Yes, removes it |
| `server.mjs` | Adds an MCP server, answers and declines its form, removes it |

`flow.mjs` starts and closes Visual Studio and `user.mjs` is the person: it clicks only what is visible, switched on and not covered, and waits for what it sees, never for a fixed time. `studio.mjs` does what happens in Visual Studio itself: selecting code, typing in a diff, using the Error List. When a step fails, the run prints the step and the types of all messages, and saves a picture in `tmp/user-flows`.

`--real` plays `first-start`, `edit`, `code`, `broken-build` and `restart` with your own `claude`, your sign-in and Haiku 5.5. It takes about 4 minutes and uses a little of your plan. Run it before a release. The sample files are in `tmp/real-flow`, the solution is `live-check.slnx` in this folder, because your `claude` must already trust the folder: open it once in `claude` and accept it. The test deletes its own sessions at the end. It makes no pictures, because they could show your account.

On your computer the folder is trusted through the settings of the test, because the button writes to a list that your own Visual Studio uses too. The button itself is clicked on GitHub: `gh workflow run user-flows.yml` installs the package in a fresh Visual Studio and plays all flows. That takes about 12 minutes, half of it for the install. `-f names="crash edit"` plays only those. It never starts by itself.

### The stand-in for claude

`tools/vs/e2e/cli` is a small program that speaks the same message format as `claude`, so whole chats run without a login and always get the same answers. `scenes.mjs` has the answers. The stand-in saves sessions, edits files, asks for permission and calls the tools of Visual Studio, but never runs a command. It ends with an error on every option, request or text it does not know. `Count until I stop you.` gives a reply that goes on until the flow lets it end (`place.go()`) or stops it.

`place.mjs` makes a sample solution and a settings folder of their own in the temporary folder, and stops before Visual Studio starts if another `claude` would be used. If a run fails, it prints the types of all messages.

`node tools/updates/compatibility.mjs --stand-in` runs the same checks against the stand-in as against the real `claude`. `node tools/check.mjs web` includes it.

## Follow Claude Code

```powershell
node tools/updates/review.mjs
node tools/updates/compatibility.mjs
node --test tools/updates/review.test.mjs
```

`review.mjs` lists the public changelog after the version noted in [docs/claude-code-tracking.md](claude-code-tracking.md). A weekly workflow puts the same list into one issue. `compatibility.mjs` checks that the installed `claude` still speaks the format the panel uses. It takes a few seconds, needs your sign-in and uses a little of your plan, so CI runs it only against the stand-in.
