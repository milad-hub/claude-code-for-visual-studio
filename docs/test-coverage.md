# Test coverage

Which test looks at which feature, and what nothing looks at. The features are the ones of [features.md](features.md). [development.md](development.md) says how to run each kind of test.

| Level | Where | What is real |
|---|---|---|
| Core | `tests/ClaudeCode.Core.Tests` | The C# part without Visual Studio: files, sessions, messages to `claude` |
| Page | `web/test`, `web/test/page/checks` | The chat page in Edge, with a made-up host |
| Contract | `tools/updates/compatibility.mjs` | The installed `claude`, without the panel |
| Flow | `tools/vs/e2e/flows` | Visual Studio, the package and the page. Only `claude` is replaced. With `--real` five flows use your own `claude` |
| Live | `tools/vs/live` | Everything, with your sign-in |

Core, page and the contract checks against the stand-in run for every pull request. Flows run by hand before a release, the five real ones too, and contract checks after each update of `claude`. A name in the table is the file without its ending.

## Chat

| Feature | Core | Page | Contract | Flow or live | Gap |
|---|---|---|---|---|---|
| Streaming answers and steps | `ProcessTests` | `growing-answer`, `thinking-and-steps`, `blocks` | start, models and an answer | `first-start` | |
| Waiting messages, Stop, Send now | `ControllerTests` | `message-queue` | stop, then go on; waiting messages | `busy-chat` | |
| Suggested next message | `ProtocolTests` | `suggestion` | | | Never seen with a real `claude` in a test |
| Going on after a crash | `ProcessTests` | `restore-session` | continue a session | `crash` | |
| A request that is tried again | | `retry-and-server-errors`, `retry` | | | A real outage cannot be ordered |
| No to a subagent | `ControllerTests` | | a refused subagent | `plan-and-questions` | |
| Code and paths in a reply | `ControllerTests` | `code-and-paths` | | `code-from-reply` | |
| Diagrams, pictures of tools | | `diagrams` | | | Pictures from a real server |
| Earlier prompts with the Up arrow | | `earlier-prompts` | | `restart` | |
| Message at the top, Ctrl+Alt+Up and Down | | `pinned-prompt` | | | The keys through Visual Studio |
| Times, length and tokens of a reply | | `times` | | | |
| Text size | | `text-size` | | `two-chats`, `restart`, `keys` | |
| Keys to send and to stop | | `send-and-stop-keys` | | `keys` | |
| Shortcuts of Visual Studio from the chat | | | | `keys` | |
| Screen reader | | `screen-reader` | | `screen-reader` | The voice of Narrator itself |
| Setup check, installing `claude` | `SetupTests` | `setup-check` | | | A sign-in that really ends, a computer without `claude` |
| Quote or ask about selected text | | `quote` | | `busy-chat` | |
| Side question `/btw` | `ControllerTests` | `side-question` | side question | `busy-chat` | |
| Find, jump to the end, long sessions | `StoreTests` | `find`, `jump-to-latest`, `long-history` | | | |
| Several chats, editor area | `ControllerTests` | `editor-area` | | `two-chats` | |
| Chats come back after a restart | `OpenChatsTests` | `restore-session` | | `chats-reopen` | Two Visual Studio windows with the same solution |

## Files and approval

| Feature | Core | Page | Contract | Flow or live | Gap |
|---|---|---|---|---|---|
| Attached files and pictures | `ProtocolTests` | `file-links`, `attachments` | attachments | | Pasting in Visual Studio, the file window |
| `@browser` | `ProtocolTests` | `menus-and-keys` | | | Never tried with Chrome in a test |
| Yes and No to an edit, the diff | `ChangesTests` | `edit-diff`, `diff-view`, `card-keys` | permission allowed, permission refused | `edit` | |
| Change an edit before Yes | `ChangesTests`, `ControllerTests` | `edited-proposal` | permission changed | `change-the-proposal` | |
| Change a command | | `edit-command` | | `undo` | |
| Some parts of an edit | `ChangesTests` | `parts-of-edit` | | `undo` | |
| Review a reply, undo a change or a file, comments | `TurnTests` | `undo-turn` | | `undo` | A created file and the Recycle Bin only in Core; the comments with a real Claude |
| What commands and subagents changed | `TurnTests`, `ControllerTests` | `undo-turn` | | `undo` | Files of a subagent only in Core |
| Rewind | `ControllerTests` | `command-card` | back to an earlier message | `undo` | “Code only” and “conversation only” |
| Plans, comments, a plan changed in the editor | `ControllerTests` | `plan-card`, `question-card` | a plan and a question | `plan-and-questions` | Accepting with auto mode |
| Questions | `ControllerTests` | `question-card` | a plan and a question | `plan-and-questions` | |
| Commands and tasks | `ProtocolTests` | `command-card`, `task-map` | | | The stand-in never runs a command, so running in the background and Stop of a task are not tried in Visual Studio |

## Sessions, models and usage

| Feature | Core | Page | Contract | Flow or live | Gap |
|---|---|---|---|---|---|
| Session list: rename, pin, archive, delete | `SessionFilesTests`, `StoreTests` | `session-list`, `session-menu` | a renamed copy | `sessions` | Import, export and the file windows; the deletes of many sessions |
| Session groups and the filter by state | | `session-groups`, `groups.test.ts` | | `sessions`, `tab-state` | |
| Search the messages of all sessions | `StoreTests` | `search-sessions` | | `sessions` | |
| Chat in a git worktree | `WorktreeTests` | `worktree` | making one with `claude --worktree` | `worktree` | |
| Copy of a session | `ProtocolTests` | `suggestion` | a renamed copy | `sessions` | “Fork session from here” of an earlier message |
| Long pasted text | `ProtocolTests` | `pasted-text`, `attachments`, `kept` | | `pasted-text` | Pasting with the real clipboard |
| Unsent text per session, and the session after a restart | | `drafts`, `kept` | | `restart` | |
| Remote Control | `CommandTests`, `ProtocolTests` | `remote-control` | a policy that forbids it | `remote` | A real connection: it was made once by hand, without a message from a phone. The terminal is never opened in a test |
| Model, effort, mode | `ProtocolTests`, `ControllerTests` | `model-menu`, `menus-and-keys` | start, models and an answer; requests behind the menus | `first-start` | Effort, fast mode and Ultracode with a real `claude` |
| A flagged message | `ControllerTests` | | | | The card has no page check |
| Context, usage and account | | `context-panel`, `usage-bars`, `credits`, `account-card`, `cache-clock` | requests behind the menus | | |

## Visual Studio and debugger

| Feature | Core | Page | Contract | Flow or live | Gap |
|---|---|---|---|---|---|
| Open file and selection | `SharedContextTests` | `open-file-label` | shared selection | `active` (live) | |
| Code from the editor | `ControllerTests` | `code-from-editor` | | `code`, `two-chats` | |
| Review, tests, documentation and own actions | `OwnActionsTests` | `own-actions` | | `code-actions`, `own-actions` (live) | |
| Dropped files | | `drop-files` | | `drop` | The start of a drag in Solution Explorer itself |
| Files from Solution Explorer | | `code-from-editor` | | `solution-explorer` | The click on a folder link, because it opens a window |
| Saving before Claude reads | `SaveHookTests` | `save-before-command` | save before reading | `code`, `save` (live) | |
| Errors and builds | `ErrorReportTests`, `BuildReportTests` | `own-tools`, `errors-from-list` | tools inside Visual Studio, stop during a tool | `broken-build` | C++ and other project kinds |
| Fix in the light bulb | `ErrorReportTests` | `errors-from-list` | | `light-bulb` | The bulb in the margin, other languages than C# and JSON |
| Git: review, commit message and `@` | `GitChangesTests` | `git-changes` | | `git-changes` | Only the commit message was tried with a real answer |
| Text from the Output window | `OutputTailTests` | `output-window`, `attachments` | | `output-window` | |
| Ask Claude Code about an exception | `DebugTests` | `exception-question` | | `exception` | |
| Reading the debugger | `DebugTests`, `DebugValuesTests`, `SimplePropertiesTests` | `debugger-card`, `debugger-setting` | changed tool list | `exception`, `debugger` (live) | Only C# programs |

## Menus, servers and the rest

| Feature | Core | Page | Contract | Flow or live | Gap |
|---|---|---|---|---|---|
| MCP servers and their forms | `SettingsTests`, `ControllerTests` | `settings-panels`, `server-forms`, `fields` | | `server`, `forms` (live) | `claude mcp add-json` and `remove` have no contract check, because they change your settings. Signing in to a server |
| Second opinion | `ConsultTests`, `AdviserTests`, `ControllerTests` | `consult` | | `second-opinion` | Only Codex, Claude and OpenCode were tried for real. Copilot only answered one word in a trial outside the extension, Gemini and Qwen got only up to their sign-in, the other tools were not tried |
| Plugins | `PluginTests`, `CommandTests` | `plugins` | | | Never tried in Visual Studio |
| Rules, hooks, styles, memory, skills | `SettingsTests`, `CommandTests` | `settings-panels`, `hooks-styles-chrome`, `dialogs` | requests behind the menus | | Whether `claude` obeys what was written |
| Trust | `TrustTests` | `first-run-tips` | | `first-start`, `trust` (live) | The button only on GitHub |
| Start problems and Retry | | | | `crash`, `problem` (live) | |
| Update notice | `UpdateTests` | `update-notice` | | | The update itself |
| Same file in two chats | `ControllerTests`, `SaveHookTests` | `same-file` | | `same-file` | |
| State on the tab | `ChatTabTests` | `tab-state` | | `tab-state` | How the signs look on the screen |
| Flash and Windows notification | `ChatTabTests` | `attention` | | `flash`, `notification` (live) | |
| Look, character, small windows | | `card-look`, `small-window`, the `mascot` checks | | `graphics` (live) | High contrast and Remote Desktop |
| Speed and memory | | | | `speed` (live), `tools/measure` | |
