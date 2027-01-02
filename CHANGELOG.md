# Changelog

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.2.5]

Added:

- Hebrew, Arabic, Persian and other right-to-left text reads from the right in replies, your messages, the message box, questions and plans. Code, paths and links stay left to right.
- After an update of the extension, a bar offers **What's new** once. The list is also in the command menu, under Support.
- **Report a problem** in the command menu, under Support, opens the form on GitHub with the versions of the extension, Visual Studio and Claude Code filled in.

Changed:

- Code and diffs in the chat have the font of your code editor, and other text has the font of Visual Studio. Both follow Tools > Options > Fonts and Colors.

## [0.2.4]

Fixed:

- The message box of a chat at the side fills its pane, also when the pane is wide. Before, empty space appeared left and right of it. The conversation above leaves only a little space free on each side. In the editor area and in a window of its own both stay in the middle.

## [0.2.3]

Added:

- Drag files, folders and projects from Windows or Solution Explorer and drop them anywhere on the chat to attach them. Before, only pictures could be dropped.

Fixed:

- The step of an agent that works in the background shows **Running**, and its report when it is done, also in saved sessions. Before, it showed an internal note of Claude Code.
- Jumping to an earlier message while Claude writes stays there. Before, the chat sometimes went back to the end.

## [0.2.2]

Fixed:

- After typing in the chat, the search box of the branch list in the status bar gets the keys. Before, the letters went into the chat. The same goes for other lists that Visual Studio opens over its window.
- Enter takes the first choice of an approval and the marked answer of a question. Before, nothing happened until an arrow key was pressed.

## [0.2.1]

Changed:

- The data folder is now `%LOCALAPPDATA%\ClaudeCodeForVisualStudio`. On the first start your trusted folders, open chats, actions and unsent texts move there by themselves.

Fixed:

- After a restart, no empty chat is left over from a session that was deleted in the meantime.

## [0.2.0]

First version, a preview. [The list of features](https://github.com/milad-hub/claude-code-for-visual-studio/blob/main/docs/features.md) says what works.

Added:

- **Consult**: Claude asks another AI for a second opinion on a question, a plan, your changes or a problem, checks the answer and does the work itself. Off at first, switched on in **Consult settings** in the `/` menu. Own actions, such as "UI design", can be added. Pictures attached to a `/consult` message are sent too.
- Consult finds the AI tools on your computer by itself, such as Codex, Gemini, GitHub Copilot and OpenCode, and also works with your own local model, server or command.
- Claude can read the Error List of Visual Studio, without a question in trusted folders.
- Reading the Error List and building show how many errors and warnings were found, and mark them in the rows.
- Claude can build the open solution or one project in Visual Studio, after a question, and gets the errors back.
- Right-click code to add it to the chat (Alt+K), or to let Claude explain, fix, review, test or document it. Up to five actions of your own can join them.
- Right-click files, folders and projects in Solution Explorer to add them to the chat.
- Open files are saved right before Claude reads or edits them, with a setting to save all files before commands.
- Right-click rows in the Error List to let Claude fix them or to add them to the chat.
- The light bulb (Ctrl+.) on an error or warning has **Fix with Claude Code**, after the usual fixes.
- Right-click in the Output window to let Claude explain the output or to add it to the chat.
- Claude knows the open file and the selected lines. A label under the message box shows them, and a click stops sharing.
- Type in the diff window to change Claude's edit before you approve it.
- **Edit** on the card of a command changes it before it runs.
- Comment on parts of a plan, or open it in the editor and change it before you approve it.
- Accept only some parts of an edit, with tick boxes in the approval card. An open diff window follows them.
- “3 files changed” after a reply opens a review page: every change can be undone alone, compared or marked as seen, and comments on lines go to Claude as one message.
- The review page also lists files that commands and subagents changed in the reply.
- Long pasted text becomes a small attachment that you can open, or turn back into normal text.
- The `/` menu can review your uncommitted changes and write a commit message. `@` offers uncommitted changes, the changes of the branch and the last commits.
- **New chat in a worktree** in the `/` menu: Claude works in its own copy of the repository on its own branch, while your files stay as they are.
- Select text in a reply to quote it in your message or to ask a side question about it.
- Insert a code block of a reply at the cursor, and click file names in a reply to open them at their line.
- Mermaid diagrams in replies are drawn, and pictures that a tool returns are shown.
- The Up arrow in the message box brings back earlier prompts.
- Ctrl+Alt+Up and Ctrl+Alt+Down go to the previous and next message, and a click on the message at the top goes to its place. A setting turns that message off.
- A finished reply shows how long Claude worked and how many tokens it wrote. Messages show their date and time when you point at them.
- Ctrl with the mouse wheel, Ctrl+Plus, Ctrl+Minus and Ctrl+0 change the text size of the chat.
- Two new settings: **Send with Ctrl+Enter** and **Esc stops Claude**.
- **Ctrl+F** also finds text in folded steps and in older messages.
- Put sessions into named groups, also several at once, and show only the sessions that need you, work or are done.
- The search in the session list also looks into the messages of all sessions of the folder, and opens a session at the sentence it found.
- Screen readers read out finished replies, questions, errors, and when Claude works. Every message has a heading.
- Without the `claude` command, **Install Claude Code** runs the official installer in a terminal.
- **Check the setup** says why Claude does not start or sign in, and warns before your sign-in ends.
- **Remote Control** inside the chat: a button beside the model, the link, and a switch for all sessions. It has a lock and a reason when it is not available for your account.
- Ctrl+F finds text in the chat.
- `/btw` asks a quick side question, also while Claude works. It opens a panel with its own text box that you can minimize. Questions and answers stay out of the session.
- A button opens the chat in the editor area, as a wide tab, and moves it back.
- The taskbar button flashes when a reply is done or a question waits and Visual Studio is not in front. It can be turned off.
- **Notify me when Claude needs you** shows a Windows notification, and a click opens that chat. It is off at first.
- A warning when two chats change the same file at the same time.
- The tab of a chat shows whether Claude is working, needs you, is done or stopped with an error, and the name of the session when several chats are open.
- The chats that were open come back with their sessions when the solution opens again, and Ctrl+Shift+T reopens the chat closed last.
- Every session keeps its own unsent text, also when you switch sessions or restart, and the session that was open last is offered with one click.
- Forms and links that MCP servers send are shown as a card with **Send**, **Decline** and **Cancel**.
- With **Let Claude read the debugger** switched on, Claude can see where the program stopped: the type of the exception, the threads and the call stack. It is off by default.
- With the same switch, Claude can ask to read the variables of one frame. You are asked every time, no code of the program is run, and values that look like secrets are hidden. Simple properties and the contents of lists and dictionaries are read too.
- **Ask Claude Code** is the first button in the exception window of Visual Studio. It asks Claude why the program stopped, with the type of the exception, the line and the call stack.
- The Claude Code character has two entrances, 34 new acts and 24 acts for special days such as New Year, Nowruz or Halloween with a tooltip that names the day, and visits a chat that has been quiet for 30 seconds.

Taken over from Claude Code up to 2.1.358:

- A failed request that waits for another try is shown, with the reason, the time left and the attempt.
- “No” to a subagent's question no longer throws away the subagent's work.
- A session opened again keeps its own Plan or Manual mode instead of the mode picked last in another chat.
- The MCP card says why a server failed, and names servers that were skipped because of a mistake in the settings.
- Menus, settings, switches and the consult window move when you use them. All of it stops when Windows animation effects are off.

Fixed:

- When you have scrolled up, the chat stays there when Claude asks something or when you answer. It jumped to the end.
- Rewinding or forking at the first message keeps the mode of the chat, such as Plan. The new session started in the mode you had picked last.
- The package has the licences of all libraries it contains. Those of some diagram parts, WebView2 and .NET were missing.
- On a busy computer, a Git or `claude` command that had worked no longer fails with “did not finish its output”.
- A question of Claude no longer takes the focus while you write in the side question or another text box. Your next Enter could have answered it.
- A click on the Windows notification brings Visual Studio back from the taskbar. It got the focus but stayed minimised.
- Shortcuts of Visual Studio with two parts, such as Ctrl+\\, E for the Error List, work from the chat also when the second part is a plain letter. The letter went into the message box.
- A comment on a change that is no longer there is sent too. It was left out without a word.
- Claude follows what you type into **Tell Claude what to do instead**. It could take the text for output of the tool and ignore it.
- In a project folder with `#` in its path, such as `C:\C#\Shop`, the content of attached files reaches Claude.
- The chat is also visible on virtual machines without graphics hardware and when hardware graphics are switched off in Visual Studio. It was blank there.
- Screen readers such as Narrator find the chat in Visual Studio. The page was ready for them, but nothing of it reached them.
- The panel no longer stays blank when its browser part cannot start or stops. It says why and offers Retry, and the open session comes back.
- An MCP server added during a session connects by itself.
- With a `claude` installed by npm, a file named `node` in the project can no longer run in place of Node.js.
- The extension itself refuses to start a session in a folder that is not trusted, not only the page.
- A message sent while an older chat still loads no longer disappears. It waits and is sent when the chat is there.
- The session list, rewinding and reopening a long chat no longer hold up Visual Studio.
- Undoing a file never overwrites an edit made in the same moment, and a folder link that leads out of the project no longer counts as part of it.
- In the debugger, the value of a variable called `key` stays hidden also when a variable called `value` is beside it.
- Closing a chat also stops the programs that a `claude` installed by npm has started.
- The card for a command says when the command runs outside the sandbox, and writes out characters that cannot be seen. The other cards and the edits do the same, so such characters cannot change how something looks before you approve it.
- A double click on **Yes** answers one question only. It could also approve the next one that was waiting.
- The card of an edit says when it replaces every match in the file.
- One message from Claude that cannot be read no longer freezes the chat.
- Long answers are drawn piece by piece, so the panel stays quick while they grow, and text you selected in a finished part stays selected.
- The first list of many sessions appears about four times faster and needs far less memory.
- Moving the cursor and using the chat are lighter for Visual Studio: the list of trusted folders is read again only when it changed.
- When an action in the chat fails inside Visual Studio, the chat says why instead of doing nothing.
- Rewinding works again after a question appeared at the same moment.
- With more than one `claude` installed, the panel starts the first one in `PATH`, as a terminal does.
