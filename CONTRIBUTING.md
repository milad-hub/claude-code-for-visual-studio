# Contributing

By taking part you agree to the [code of conduct](CODE_OF_CONDUCT.md).

## Set up

You need Windows, Visual Studio 2026 with the **Visual Studio extension development** workload, the .NET 11 SDK, the .NET 10 runtime, Node.js 24 or later and Microsoft Edge for the page checks.

The commands to build, test and try the extension are in [docs/development.md](docs/development.md). Build the page before the package, because the package contains it.

## Rules

- **No comments in code.** Names carry the meaning.
- **Tests first** for `src/ClaudeCode.Core` and for page logic.
- `src/ClaudeCode.Core` knows nothing about Visual Studio, and `web/src` neither. Every message between page and host is listed in `web/src/host.ts`.
- Files of the page do not import each other in a loop, and only `web/src/app` and `main.ts` import from `web/src/app`. A test checks both. When something below has to call something above, it gets a function to call, as in `links` in `web/src/app/view.ts`.
- Do not change the extension ID, the data folder or the page address: users would get a second copy or lose their settings.
- Do not copy code from the official Claude Code extension or from other extensions.
- A new file in the package also goes into `tools/package-files.mjs`.

## Pull requests

Branch from `main` and keep the change small. Start commit messages with `feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `ci:` or `chore:`. Update [docs/features.md](docs/features.md) and the Unreleased part of [CHANGELOG.md](CHANGELOG.md).

These checks must pass: `web`, `windows`, `secrets` and `page 1` to `page 4`.
