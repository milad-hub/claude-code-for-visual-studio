# Following Claude Code

This panel runs the user's own `claude`, so most changes arrive by themselves. This file records what was reviewed, what is taken over and what stays different on purpose.

## Reviewed up to

| What | Version | Date |
|---|---|---|
| Changelog | 2.1.358 | 2026-12-25 |
| CLI formats | 2.1.358 | 2026-12-25 |

- **Changelog:** the last version for which every relevant line has a final state below. Raise it only when nothing up to it is still "to choose".
- **CLI formats:** the last `claude` that passed `node tools/updates/compatibility.mjs`.

`node tools/updates/review.mjs` lists what came after the reviewed version. The changelog does not list everything: some releases only say "Bug fixes and reliability improvements".

## Changes

States: **done**, **planned**, **later** (looked at, not chosen now), **to choose**, **not for us** (with the reason), **free** (comes with the CLI). "Where" is this panel, the Agent Session extension for VS Code, or both.

| Version | Change | Where | State |
|---|---|---|---|
| 2.1.354 | Notification when Claude needs you and you are in another window | here | done: the taskbar flashes, or a Windows notification |
| 2.1.354 | A failed request that waits for a retry is shown | here | done |
| 2.1.354 | Warning when prompt caching is turned off by a variable | here | not for us: only for people who set that variable themselves |
| 2.1.354 | Number and Enter in the message box answer a permission question | here | later |
| 2.1.354 | Unsent text survives a crash or restart | here | done |
| 2.1.354 | Rewind also offers messages from before a compaction | here | later |
| 2.1.354 | The chat stays where you scrolled when you answer a question | here | later: check first |
| 2.1.354 | Plan mode is kept on a rewind or fork at the first message | here | later: check first |
| 2.1.354 | A sandbox question shows under the blocked command (also 2.1.349, 2.1.353) | here | not for us: the sandbox does not run on Windows |
| 2.1.354 | Picking a session while Claude works opens a new tab | here | not for us: the panel asks before it leaves a running reply |
| 2.1.354 | Chat text uses the theme's text colour | here | done |
| 2.1.354 | Opus 5.6 and Sonnet 5.6, effort starts at medium | both | free: the lists come from the CLI |
| 2.1.354 | Files from connectors are saved in `connector-downloads` beside the sessions | both | done: neither lists it, because only files named like a session count |
| 2.1.353 | `/plugin install name@marketplace` opens that plugin's install step | here | later |
| 2.1.353 | Claude knows that a file it reads has unsaved changes | here | done |
| 2.1.353 | Part of a proposed edit can be refused | here | done |
| 2.1.353 | A session keeps Manual mode when it is opened again (also 2.1.352) | here | done: plan and Manual are kept; automatic edits only if that is also your own last choice |
| 2.1.353 | Sign-in with the Anthropic Console no longer makes an API key | here | free: sign-in runs in a terminal |
| 2.1.352 | Warning in the last 3 days before the sign-in expires | here | later |
| 2.1.352 | A chat stopped by the usage limit does not start by itself after a reload | here | done: nothing is sent without a click |
| 2.1.349 | Full width for the chat text | here | not for us: the chat already fills the panel |
| 2.1.349 | Notice that `~/.claude/CLAUDE.md` is not loaded because `CLAUDE_CONFIG_DIR` is set | here | not for us: only for people who set that variable themselves |
| 2.1.349 | "No" to a subagent's question keeps the subagent's work | here | done |
| 2.1.349 | The MCP card says why a server with a mistake in its settings did not load | here | done |
| 2.1.349 | A plugin installed only for another project can be installed here | here | later: check first |
| 2.1.349 | Files are also saved before `cat`, `head` and some `sed` commands | here | done |
| 2.1.349 | Claude in Chrome follows the permission mode | here | free |
| 2.1.349 to 2.1.354 | Other fixes for tabs, side bar, window reloads, remote windows, the new look and sign-in screens of VS Code | here | not for us: those parts do not exist here |
| 2.1.349 to 2.1.354 | Other fixes for `claude -p`, sessions, hooks, models and permissions | both | free |

## Different on purpose

An update must not undo these.

- Attachments show the file name only, never the path, and keep their order.
- Bookmarks, pinned, locked and hidden sessions, no automatic archiving, and the archive shared with Agent Session.
- The Claude Code character lands, greets and plays 36 short acts in a new session, has an act for each of 24 special days, and visits a chat after 30 quiet seconds.
- Remote Control uses the request `remote_control`, which is not in the public SDK types. If it stops working, **Open in terminal instead** is the way out.
- Sign-in, sign-out and updates run in a terminal, never inside the chat.
- The panel never rewrites a settings file it cannot read.
- Nothing starts in a folder the user has not trusted.
- Colours come from the Visual Studio theme.
