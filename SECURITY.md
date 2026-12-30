# Security

## Supported versions

Fixes go into the latest version only.

## Report a problem

Report privately, not in an issue: open the [Security tab](https://github.com/milad-hub/claude-code-for-visual-studio/security) and choose **Report a vulnerability**. Include the extension version, the Visual Studio version and the smallest steps that show the problem. Expect a first answer within a week. Fix and advisory are published together.

## In scope

- Starting `claude` or running anything in a folder the user has not trusted
- Approving an edit, command or tool the user did not approve, or a different one than shown
- Script running in the chat page through messages, file names or session titles
- Starting another program than the installed `claude`, or passing it arguments from untrusted content
- Changing, deleting or overwriting sessions, settings or files the user did not choose
- Sending keys or account details anywhere, or chat content anywhere other than to `claude` and the AI you chose for Consult
- Another AI in Consult that changes files or runs commands, as far as the extension can prevent it

## Out of scope

- Problems in Claude Code or another AI tool itself; report those to their makers
- Development tools that are not in the package
