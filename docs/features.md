# Features

Everything the panel does today. The [README](../README.md) has the short version.

## Chat

- Chat with streaming replies, tool steps, diffs, tables and coloured code. Finished edits of up to 60 lines show their diff
- Queue messages while Claude works. Claude reads them after the current step. Point at a queued message to remove it, edit it or send it now; Stop puts the queue back in the message box
- Suggested next message in the empty message box. Tab accepts it. Switch it off with Command menu > Settings > Suggest the next message
- Type the next message while a question or permission card is open. The Up arrow moves to the card
- Stop a reply, resume after a crash. When a request fails and waits for another try, the chat says why, when and which attempt
- “No” to a subagent stops only that step, so its other work is kept
- Ask a side question with `/btw`, also while Claude works. Claude answers from the conversation so far, without tools, in a panel that slides up above the message box. The panel has its own text box for more questions, and Claude knows the earlier ones in it. Esc or the arrow minimizes it to a bar, which says when an answer is there. Neither questions nor answers become part of the session
- Select text in a reply: **Quote** puts it in the message box as a quote, before what you have typed. **Ask** opens the side question panel with it. Tab goes to the two buttons, Esc hides them, and the right-click menu has both too
- Code blocks have **Insert at cursor** beside Copy. The code goes into the file you used last in the editor, or replaces the selected text there. One Undo takes it back, and nothing is saved. The code keeps its own indentation. Without an open file the button is off and says so
- Mermaid diagrams in a reply are drawn, in the colours of a light or dark theme: flowcharts, sequence, class, state, entity and Gantt diagrams, pie charts, Git graphs and mind maps. **Show code** switches to the text, a click on the drawing makes it big, and Copy copies the text. A diagram with a mistake, of another type or over 20,000 characters stays code.
- Pictures that Claude reads or a server returns are shown small below the step. A click makes them big. Nothing is loaded from the internet.
- A file that a finished reply names, such as `src/Order.cs:12` or `Order.cs`, is a link that opens it at that line. This works for files in the folder of the chat. A name that fits several files stays plain text, and so does a path with spaces
- The Up arrow brings back earlier prompts, with their files: in an empty message box, or with the cursor at the very start. First come the prompts of this session, then the last 30 of this folder. Down goes forward again, to the text you had typed. While a question of Claude is open, Up goes to its card instead. Pasted pictures and prompts over 4,000 characters are only kept in their session. The prompts of a folder are kept on this computer for 30 days after the last one
- Find text in the chat with **Ctrl+F**, or **Find in chat** in the command menu. Enter and Shift+Enter move between matches. Folded steps are searched too, and going to a match opens the step. Older messages are counted below the box; Shift+Enter from the first match, or a click on the count, shows that part of the session. Everywhere else in Visual Studio, Ctrl+F stays as it is
- Jump to bottom button when the chat is scrolled up, with a dot when new messages arrived. A question from Claude or your answer to it does not move the chat
- Your message stays at the top while you scroll through its reply, in at most two lines. A click on it goes to where it was sent. Ctrl+Alt+Up and Ctrl+Alt+Down go to the message before and after. **Keep your message at the top** in the settings of the `/` menu turns the first part off
- A finished reply shows how long Claude worked and how many tokens it wrote. Point at them to see how many it read. Point at a message or at the time below a reply to see the date. A session opened again only has the times, because `claude` does not save the rest
- Ctrl with the mouse wheel, Ctrl+Plus and Ctrl+Minus change the text size of all chats, from 80 to 200 percent. Ctrl+0 sets it back. While the cursor is in the chat, these keys do not reach Visual Studio
- Two settings in the command menu change the keys. **Send with Ctrl+Enter** makes Enter a new line, also in the side question. **Esc stops Claude** can be switched off, and Esc then only closes menus, questions and panels
- Shortcuts of Visual Studio work while the cursor is in the chat, such as Ctrl+S or Ctrl+Shift+B, also those with two parts, such as Ctrl+\\, E for the Error List. Keys for writing and the search with Ctrl+F stay in the chat
- With a screen reader, the chat says when Claude starts to work, what a question or permission card asks, the reply when it is finished, and errors. Code in a reply is said as its number of lines. Heading keys go from message to message
- Without `claude`, the chat shows **Install Claude Code**. It opens a terminal and runs the official installer; the command is on the page. Then **Try again** starts the chat, and `/login` signs you in
- **Check the setup** in the command menu shows which `claude` is used and its version, other installed copies, whether you are signed in, an API key that is used instead of your plan, and Git. Each problem has a button or a sentence that solves it. It is also offered when Claude was not found or stopped with an error. In the last 3 days before your sign-in ends, the chat says so once a day. It asks `claude auth status`; login files are not read, and your email is not shown
- Date lines, a “Compacted” line that opens the summary, and **Show older messages** in long sessions
- Hebrew, Arabic, Persian and other right-to-left text reads from the right: replies, your messages, the message box, questions and plans. Every paragraph, list and table follows most of its own words, so a file name at the start changes nothing. Code, paths and links stay left to right
- Code and diffs have the font of your code editor, other text has the font of Visual Studio. Change them in Tools > Options > Fonts and Colors; an open chat follows at once
- Several chats side by side, in the Visual Studio theme colours
- Open the chat in the editor area as a wide tab, or move it back to the side, with the arrows button in the header. At the side the message box fills the whole pane. A new chat opens where the last used one is. As a tab, the chat keeps sharing the file you had open last, and a proposed edit is shown in its card; click the change in the card for the diff window

## Files and mentions

- `/` commands, `@` file mentions, bookmarks
- Every attached file, of any type and from any folder, is a link with its name in your message, such as `Look [@screenshot.jpg], it should match [@rules.pdf]`. Claude gets the files in that order. Pasted pictures work the same way. Backspace removes a whole link
- Drag files and folders from Windows, or files, folders, projects and solution folders from Solution Explorer, and drop them anywhere on the chat. While you drag, the Claude Code character waits at the message box to catch them. At most 20 at once
- Pasted text over 2,000 characters or 40 lines becomes a small attachment, such as `[@Pasted text, 120 lines]`. Click it above the message box to read it, or turn it back into normal text with the button beside it. Claude gets the whole text. Commands and `@` files inside it are not run. In a message that starts with `/`, text stays as you pasted it
- `@` also offers your uncommitted changes, the changes of this branch and the last commits. A pick becomes a small attachment, such as `[@Commit 1a2b3c4]`, with the file names. Claude reads the changes itself with `git`
- **Review my changes** in the `/` menu lets Claude review what is not committed yet. Staged, unstaged and new files are named separately, and unsaved files are saved first
- **Write a commit message** in the `/` menu uses the staged changes, or all changes when nothing is staged, in the style of the last 10 commits. Claude is told not to commit, and the message has a copy button. The repository is the one of the chat's folder. Needs Git in the PATH
- Browse the web: the first message with `@browser` restarts the CLI with `--chrome` and resumes the session. Needs the Claude in Chrome extension

## Approve and review

- Approve or refuse edits and commands, once or for the session. The card says when a command runs outside the sandbox. Characters that cannot be seen are written out in every card and edit, and an edit that replaces every match says so. A click in the first half second of a new card does nothing, so a double click answers one question only
- Enter takes the first choice of a card, or the marked answer of a question, without an arrow key first. When you were still typing a message as the card came, Enter and the numbers answer nothing until you press an arrow key or Tab, or click the card
- Change a command before it runs: **Edit** on its card. Claude is told to run your text instead and asks for it again, so every permission rule and hook checks the new command. When Claude asks for exactly your text in the same reply, it runs without a second question
- Answer questions
- Review a plan: the plus at a paragraph or list item takes a comment, and **No, send 2 comments** sends them with the lines they are about, also one you have not saved yet. **Open in editor** opens the plan as a Markdown document. What you type there is the plan that **Yes** approves, and Claude is told that you changed it. The document closes by itself and is never saved in your project
- Question cards with the Claude Code character, an orange border while they have the keyboard and an outline on the chosen answer
- See each edit as a Visual Studio diff before you answer. The line count in the header opens the changes of the whole session, without changes by commands and subagents
- Changes show side by side in wide windows, with the changed words marked and the folder next to the file name
- Change an edit before you approve it: type in the **Proposed** side of the diff window, then answer **Yes** in the chat. The card says when your text is used, and Claude is told that you changed it. If the file changed in the meantime, or has unsaved text in the editor, nothing is written. Closing the diff window drops what you typed. Files that are not saved as UTF-8 or UTF-16 cannot be changed this way
- Accept only some parts of an edit: when Claude's edit changes separate places, each one has a tick box in the card, and **Yes** says how many parts it writes. New files, whole-file writes and “replace all” are all or nothing
- Review a reply: **3 files changed** under it opens a page with every change, file by file. **Undo** takes back one change and leaves the rest of the file as it is, **Undo file** takes back all of them, and the arrow compares the file in Visual Studio. **Keep** only marks a change as seen
- Undo writes back the exact old text, and a file Claude created goes to the Recycle Bin after a second click. It works inside the folder of the chat, and is refused when anything else in the file was changed since or the file has unsaved text.
- The same page lists what commands and subagents changed in that reply, with the lines for commands. These files are only listed, without Undo, because something else can have changed them at the same time. Claude Code reports them for commands in Bash, in a Git repository, that do not run in the background; not for PowerShell and not for the commands of a subagent
- Comment on lines: the plus at a line on that page. The comments are collected, also when you close the page, and **Send comments to Claude** sends them as one message with links to the lines. Marks and unsent comments are gone when the chat is closed
- Rewind code, conversation or both to before any message, in the same mode. Shell command and subagent changes are not undone

## Commands and tasks

- Command steps show the folder, live output, the exit code of a failed command and **Run in background**. Long commands and output fold in the middle
- The step of an agent shows its task and its report. An agent in the background says **Running** until then
- Agent map: click the running tasks to see the main agent, subagents and background commands. A task page shows its command, live output and Stop

## Second opinion

- **Consult** asks another AI and gives its opinion to Claude. Claude writes the question, checks every point of the answer in the code and does the work. The other AI only advises. It is off until you switch it on in **Consult settings** in the `/` menu
- `/consult` with a question asks anything. `/consult plan`, `review`, `final`, `cause` and `research` check the plan, review the changes, say whether the work is ready, look for the cause of a problem, or compare ways to do something. Without text it shows the list. The same is in the `/` menu, on the card of a plan, on the review page and on selected text
- A window above the message box shows which AI is asked, what it does and its answer. **Stop** ends only the other AI; Claude goes on without it. Steps and the full question are behind one line
- When the other AI cannot answer, the window says why in plain words, with the original text below: not signed in, limit reached, wrong model or effort, question too long, not reachable, service problem, silent for 30 minutes or longer than an hour. It offers **Change model** or **Change AI**, and **Try again**. A short connection or service problem is tried once more by itself. Claude tells you and goes on without the opinion
- The **Consult** switch in the message box lets Claude suggest a second opinion by itself in this chat. It shows the question first and waits for your yes. For a code review it also names the files whose changes are sent, and needs a yes of its own
- The extension looks for known AI tools on the computer without starting them: Claude, Codex, Gemini, GitHub Copilot, OpenCode, Qwen Code, Cursor, Grok, Kimi, Goose, Kilo, Cline, Auggie, Mistral Vibe, Kiro and Junie, and for Ollama and LM Studio while they run. They use their own sign-in. Click one in **Consult settings** to read what it does, use it and choose its model. Models and effort levels are loaded only for the AI you choose
- **Add your own AI** takes any server with the API format of OpenAI, a command that reads the question and prints the answer, or an agent with the Agent Client Protocol. **Test** checks it. An address outside this computer needs `https`. Keys are never saved: you give the name of an environment variable
- Pictures you attach to a `/consult` message go to the other AI too, for example a screenshot with `/consult ui-design`. An AI that cannot take pictures is asked without them, and the window says so
- **Add your own action**, for example "UI design": a name, when Claude should suggest it, what the other AI should check, and whether your uncommitted changes are sent. It works as `/consult ui-design` and has its own AI, model and effort like the others. Up to 20
- One AI, model and effort for everything, or another one for each action. A cheap model can do the work and ask a strong one
- What the others may do: a second Claude has only reading tools and only this folder. Codex runs in its read-only sandbox and can read files outside the folder. The other tools run in their read-only mode, every permission they ask for is refused, and a tool without such a mode is not asked. Servers and own commands get only the text of the question. An own command does what it was written for
- Known kinds of keys are taken out of the question, and files such as `.env` are left out of the changes. Links in an answer are shown as text

## Sessions

- Session history, shared with the `claude` command line
- Open a recent session from the empty screen, or right-click it for the same menu as in the session list. A folder without sessions shows a tip there, and a card names models that are new in your `claude`
- Manage sessions in the session list:
  - Right-click a session (or select it and press Shift+F10; F2 renames) to open, resume in a terminal, pin, lock, hide, rename, copy its ID or resume command, show its file, export, archive or delete it
  - Put sessions into named groups: **Group…** in the menu of a session, or click several with Ctrl (Ctrl+Space with the keyboard) and right-click one of them. A click on the name of a group renames or deletes it, and its sessions stay
  - The funnel shows only the sessions of open chats that need you, work, or are done. The row of such a session has the same sign as its tab. Chats in another Visual Studio window are not known here
  - The search looks at titles and, from three letters on, at the messages of all sessions of this folder: what you typed and what Claude answered, not the output of tools. Results come in while it searches, with **Stop**. A click opens the session at the last such sentence, with **Ctrl+F** ready for the others
  - Icons beside the search: archived sessions, hidden sessions, import, refresh, delete unlocked sessions older than a chosen age, delete all unlocked sessions
  - The bulk deletes keep locked, pinned and hidden sessions, the open one and those used in the last 10 minutes. A group protects nothing, and the filter does not change what they delete. A session that is open in any chat of this extension, or changed since the list was loaded, is never deleted
  - The archive is `~/.claude/agent-session-archive`, the same folder the Agent Session extension for VS Code uses. Import and export never replace a file. Pins, locks, groups and hidden sessions are kept by this extension only
- A session opened again keeps Plan or Manual mode. Automatic edits come back only if they are also your own last choice
- Fork a session from any message. The original session stays as it was
- **New chat in a worktree…** in the `/` menu starts a chat in its own copy of the repository, made by `claude --worktree` in `.claude/worktrees/<name>` on the branch `worktree-<name>`
  - The header shows the name. A click on it opens the solution of the copy in a second Visual Studio, goes back to the main folder, or removes the copy
  - The whole repository has to be trusted, not only a folder in it. Your uncommitted changes are not in the copy. Visual Studio still shows the main folder, so Claude cannot read errors, build or debug with Visual Studio there and uses commands instead
  - The session list has the sessions of all copies, with a mark. A click opens the session in its copy. A session of a removed copy goes on in a terminal
  - Removing always asks first and counts the files that would be lost. Commits that are nowhere else stay on their branch. A copy that another chat, a terminal or Visual Studio uses is not removed
  - Git shows `.claude/worktrees/` as new files in the main folder. Add it to `.gitignore` if that is in the way
- `/fork` continues the session in a copy, also when the session belongs to another sign-in
- Every session keeps its own unsent text with its attached files and the cursor, and new chats share one place. Switching sessions brings the text back, also after a restart. Text that is open in another chat stays there. A pasted picture, or more than a million characters of pasted text, survives a switch but not a restart. Text is dropped with its session or after 30 days
- After a restart, the chats that were open come back in their places with their sessions, each solution with its own. When you open another solution, its chats come back beside the ones that are still open. A chat behind another tab starts `claude` only when you look at it, and nothing is sent by itself. A second Visual Studio with the same solution starts with an empty chat
- **Ctrl+Shift+T** in a chat, or **Reopen closed chat** in the command menu, brings back the chat you closed last
- In a new chat, **Continue** opens the session that was open last and says when unsent text waits there
- Remote Control (the button beside the model, `/remote-control` or `/rc`) puts the session on claude.ai/code and in the Claude mobile app, while this chat goes on:
  - It says first that the session is then stored on Anthropic servers. When it is connected, the button is orange and a click shows the link, **Open in browser**, **Copy link** and **Turn off**
  - Messages from the phone appear here with their answers. A new session, a copy and a closed chat are not connected
  - **Enable Remote Control for all sessions** in the command menu writes `remoteControlAtStartup` to your Claude settings, so it also counts for `claude` in a terminal
  - **Open in terminal instead** stops the chat here and opens the session in a terminal with `--remote-control`. Close it there, then press Continue here
  - When `claude` reports that Remote Control is not available for the account, the button and both entries have a lock and a reason
  - In a narrow panel the button shows only its icon, or only when it is on. The command menu always has it

## Models and usage

- Model, effort, fast mode and permission mode. The model list comes from the installed `claude`
- **Ultracode** switch under Effort in the model menu and the `/` menu (when your model supports it), for the running session only
- Switch models when a message is flagged. When off, the chat pauses and asks. The choice is kept by the extension; your `claude` settings file is not changed
- Context ring: hover for the space left, click for what uses it, the memory files, the custom agents and Compact
- A usage bar in the header: the fullest limit, with reset times and pace in its tooltip. Click it for the account dialog
- Usage limit warning, prompt cache time

## Visual Studio

- The label under the message box shows the open file, or how many lines you selected. Claude gets the file's path or the selected text, also text that is not saved yet, with your next message. Click the label to stop sharing; the choice is remembered. Files outside the folder of the chat are never shared this way, `/` commands go alone, and of a selection over 20,000 characters only the line numbers go along
- Right-click code, then **Claude Code**: **Add to Chat** (Alt+K) puts a link such as `[@Order.cs:12-18]` in the message box, **Explain**, **Fix**, **Review**, **Write Tests** and **Document** send at once. Without a selection, Explain and Fix take the current line, the others the whole file. It goes to the chat you used last, or opens one. The file is saved first, and a click on the link selects the lines again
- Up to five actions of your own join that menu. Add them in the `/` menu under **Right-click actions**, each with a name and a prompt: Claude gets the prompt and then the link to the code. They are the same in every solution. For a keyboard shortcut, look for `OwnAction1` to `OwnAction5` in the keyboard options of Visual Studio
- Right-click files, folders, projects or solution folders in Solution Explorer, also several at once and also in Folder View: **Add to Claude Code Chat** puts a link to each in the message box. A linked file goes with its real path. A folder or a project becomes a link to its folder: Claude gets the names directly in it, not the content of the files. A solution folder gives its files, up to 20 at a time. A click on a folder link shows it in Windows Explorer
- Claude sees what you typed, also before you save: an open file is saved right before Claude reads or edits it, before you send a message that names it, and before simple commands such as `cat`. Other files stay unsaved. If saving fails, Claude or you get the reason. Other commands and searches see the text on disk, unless you turn on **Save all files before commands** in the `/` menu
- Claude reads the Error List of this Visual Studio when you ask about errors or a failed build: errors, warnings and messages with file and line, also rows your filter hides. In trusted folders it does this without asking. Rows come from the last build and from open files
- Right-click rows in the Error List: **Fix with Claude** sends them at once, **Add to Claude Code Chat** puts them in the message box, each with a link to its file and line. Up to 50 rows at a time
- **Fix with Claude Code** in the light bulb (Ctrl+.) sends the errors and warnings of that line, with their link. It is there for every language that underlines errors, and comes after the usual fixes of Visual Studio. Right after a file opens it can be missing until the cursor leaves the line
- Right-click in the Output window: **Explain with Claude** sends the selected text at once, **Add to Claude Code Chat** puts it in the message box as a small attachment, such as `[@Build output, 12 lines]`. Click it to read the text. Without a selection it takes the last 200 lines. Of a selection over 100,000 characters only the end goes along, and the name says “last”. Claude cannot read this window by itself, because output can hold secrets: look at the text before you send it
- Claude builds the open solution or one project in this Visual Studio and gets the errors back, so “build it and fix the errors” works. It asks first, with “always allow”. Stop in the chat stops the build. It does not start one while another build or the debugger runs
- Both steps show how many errors and warnings were found, in red and amber, and mark them in the rows

## Debugger

- **Ask Claude Code** is the first button in the window that Visual Studio shows for an exception. It sends the type of the exception, a link to the line and the call stack to the chat you used last. The message and the variables are not sent
- Ask **why did it crash?** while debugging: Claude reads the type of the exception, the threads and the call stack from the debugger. Values and the exception message are not part of it. This is off until you switch on **Let Claude read the debugger** in the Command menu, and Claude does not have the tool before that
- With the same switch, Claude can ask to read the variables of one frame: arguments, local variables and the exception message, three levels deep and at most 200 values. You are asked every time, whatever your permission rules say, and the card names the frame. No code of the program is run: properties that only return a field are read, together with the contents of lists and dictionaries, and all other properties are only named. Values are hidden when their name looks like a password, token, key or secret, and so is every other value that contains one of them

## Command menu and MCP

- Command menu groups like the VS Code panel:
  - Customize: MCP servers (add, remove, sign in, reconnect, turn off for this project, and why one failed or was skipped because of a mistake in its settings), plugins (search, install, update, configure, turn on or off and uninstall, plus Built-in and Marketplaces tabs, all through `claude plugin`), slash commands (On, Name only, User only or Off, saved as `skillOverrides` in `.claude/settings.local.json`), hooks (add, edit and remove in user, project or local settings; others are read only), instructions (opens or creates `CLAUDE.md`), memory with the auto-memory switch (user settings), output style (saved for this project; Build a custom style writes the Markdown file and restarts the session to load it), permission rules (add and remove in user, project or local settings), sandbox, and Open Claude in Terminal (Windows Terminal, else `cmd`)
  - The extension never rewrites a settings file it cannot read, such as one with comments, or one that is a link
  - New MCP servers go to `claude mcp add-json` through standard input, so keys do not appear in the command line. A removed server stays in sessions that are already open
  - Settings: `~/.claude/settings.json`, Focus view (hides tool steps), Claude in Chrome with an Enabled by default switch for sessions of this extension only (`claude` has no supported way to change its own `claudeInChromeDefaultEnabled` from outside a terminal)
  - Account: account, usage limits and what is using them (day or week, with a Fix button that drafts the suggested message), Switch account and Sign out (both run `claude auth` in a terminal; Sign out asks first)
  - Support: status, what is new in this version, a problem report, help docs and the CLI version. **Report a problem** opens the form on GitHub in your browser with three things filled in: the versions of the extension, Visual Studio and Claude Code. Nothing is sent until you submit it
  - Typing `/usage`, `/mcp`, `/plugins`, `/skills`, `/hooks`, `/memory`, `/permissions`, `/sandbox`, `/chrome`, `/status`, `/output-style`, `/context`, `/login` or `/logout` opens the same card instead of sending the command
  - Not included: Report a problem, the new-look switch and VS Code extension settings
- When an MCP server asks for something, its form is shown as a card: text, numbers, yes or no, and choices, checked before they are sent. A link shows its full address and opens only after a click, `https` only. A form with an unknown kind of field can only be declined

## Notices and updates

- When two chats of the same Visual Studio change the same file during their replies, the approval card of the second one names the other chat. An edit that needs no approval leaves a note in the chat instead. It is only a warning. Changes made by commands, and chats in another Visual Studio window, are not seen
- The tab shows the state of its chat: `◔` Claude is working, `●` it needs you, `✓` it is done, `⚠` it stopped with an error. The last two appear only when the chat was hidden, and go away when you look at it. With several chats open, each tab has the name of its session
- The taskbar button flashes three times and stays lit when a reply is done or a question waits while another program is in front. Turn it off with **Flash when Claude needs you** in the command menu
- **Notify me when Claude needs you** in the command menu shows a Windows notification in the same moments. It is off at first. It has only the reason and the name of the chat, and Windows can show it on the lock screen. A click opens that chat. It goes away when you answer or come back to Visual Studio. Windows decides whether Visual Studio may show notifications: Settings > System > Notifications
- After an update of the extension, a bar says so once. **What's new** shows the changes
- Update notice when a newer `claude` is out. **Update** runs `claude update` in a terminal; nothing updates without a click. Switch it off with Command menu > Settings > Check for Claude updates
- When the chat cannot start or its browser part stops, the panel says why and offers **Retry**, which also brings the open session back. A reply that was still running is stopped

## Character and motion

- The Claude Code character lands with a parachute when the panel first opens, waves and says “Hi” in a pixel bubble, once. Then it keeps itself busy with 36 short acts, such as a coffee break, rubber duck debugging, a bug hunt, a server on fire, a puppy or a rocket launch; it rests for 20 seconds before each one, and the acts that need more height, such as the rocket, play once. Click it to see another one. 24 special days have an act of their own on the welcome screen, by the date of the computer: New Year, Lunar New Year, Valentine’s Day, Leap Day, Pi Day, St. Patrick’s Day, Chaharshanbe Suri, Nowruz, Sizdah Bedar, Eid, Easter, April Fools’ Day, Earth Day, Moon Day, Programmers’ Day, Talk Like a Pirate Day, Mid-Autumn Festival, Diwali, Halloween, Thanksgiving, Hanukkah, Yalda Night, Christmas and every Friday the 13th. Such an act comes right after the entrance, and again when you show the panel or start a new session. Hover the character on such a day to see its name. In a chat it peeks over the message box after 30 quiet seconds and leaves when you type, scroll or click. It stands still when Windows animations are off
- Short animations for messages, steps, menus, cards and switches: pages of a menu slide, new rows unfold, windows grow to their new size and a switch glides. They turn off when Windows animation effects are off
