# Contributing

By taking part you agree to the [code of conduct](CODE_OF_CONDUCT.md).

## Set up

You need Windows, Visual Studio 2026 with the **Visual Studio extension development** workload, the .NET 11 SDK, the .NET 10 runtime, Node.js 24 or later and Microsoft Edge for the page checks.

```powershell
git clone https://github.com/milad-hub/claude-code-for-visual-studio.git
cd claude-code-for-visual-studio/web
npm ci
```

The commands to build, test and try the extension are in [docs/development.md](docs/development.md). Build the page before the package, because the package contains it.

## Rules

- **No comments in code.** Names carry the meaning.
- **Tests first** for `src/ClaudeCode.Core` and for page logic.
- `src/ClaudeCode.Core` knows nothing about Visual Studio, and `web/src` neither. Every message between page and host is listed in `web/src/host.ts`.
- Files of the page do not import each other in a loop, and only `web/src/app` and `main.ts` import from `web/src/app`. A test checks both. When something below has to call something above, it gets a function to call, as in `links` in `web/src/app/view.ts`.
- Do not change the extension ID, the data folder or the page address: users would get a second copy or lose their settings.
- Do not copy code from the official Claude Code extension or from other extensions.
- A new file in the package also goes into `tools/package-files.mjs`.

## Quality

`node tools/check.mjs` runs everything GitHub checks. It must pass before a pull request.

Checked by that command:

- The .NET analyzers, the Visual Studio analyzers and the C# compiler report nothing. A warning is an error.
- TypeScript is strict, and oxlint reports nothing.
- C# methods have a complexity of 25 at most, functions of the page 15, and blocks are nested four deep at most. No `?:` inside another `?:` in the page.
- Lines in `src` and `web/src` have 160 characters at most. Lists of drawings for the character are free of that.
- `tools/limits.json` counts the old places that break these rules. It only gets shorter: after a clean-up, run `node tools/limits.mjs --lower`. A new entry needs a reason in the pull request.
- No comments, no secrets, no packages with known holes, and no unexpected file in the package.

Checked by tests and in review:

- A fix starts with a test that fails.
- Data from the page, the CLI and files is checked where it comes in. A new command from the page works only in a trusted folder, unless it is harmless without.
- Files are read and written only inside the allowed folder, also when a link leads out of it.
- An answer that comes late belongs to its session and folder. When they changed, it is dropped.
- Files, processes and the network are never waited for on the main thread of Visual Studio or on the thread that reads the CLI.
- What starts something also ends it: processes, timers, listeners and entries in maps.
- A crash or an edit at the same moment never costs the user a file.
- No secrets, account details or chat content in logs, reports or test data.
- Work that grows with the number of sessions or the length of a chat is measured with `node tools/measure/run.mjs`, before and after.
- The simple way first: one job per function, and no new package or layer without a need.

## Pull requests

Branch from `main` and keep the change small. Start commit messages with `feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `ci:` or `chore:`. Update [docs/features.md](docs/features.md) and the Unreleased part of [CHANGELOG.md](CHANGELOG.md).

`main` is protected: every change comes through a pull request, and these checks must pass: `web`, `windows`, `secrets`, `page 1` to `page 4` and `dependency review`. CodeQL also looks at every pull request, but only at the code in the package and the workflows (`.github/codeql.yml`). The first checks of someone new start after the maintainer allows them.

## Releases

Only the maintainer makes them, as described in [docs/development.md](docs/development.md#release).
