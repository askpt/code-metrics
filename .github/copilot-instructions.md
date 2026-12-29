# Copilot Coding Agent Instructions

## Repository Overview

**Project Type**: Visual Studio Code Extension  
**Primary Language**: TypeScript  
**Target Runtime**: VS Code Extension Host (Node.js 22.x)  
**Repository Size**: Small-medium (~20 source files)

This repository contains a VS Code extension called "code-metrics" that calculates and displays Cognitive Complexity metrics based on SonarSource's specification. The extension analyzes C# and Go code files and provides CodeLens overlays showing complexity scores with color-coded indicators (green/yellow/red).

**Key Features**:

- Real-time cognitive complexity analysis
- CodeLens integration showing complexity above functions
- Configurable warning/error thresholds
- Tree-sitter based parsing for accurate analysis
- Multi-language support (C# and Go)

## ⚠️ Important: Semantic Commit Requirements

This repository **requires semantic commit format** for all PR titles. PRs will **fail CI validation** without proper prefixes.

**Required format**: `<type>: <description>`

**Available types**:

- `feat:` A new feature
- `fix:` A bug fix
- `docs:` Documentation only changes
- `style:` Changes that do not affect the meaning of the code (white-space, formatting, missing semi-colons, etc)
- `refactor:` A code change that neither fixes a bug nor adds a feature
- `perf:` A code change that improves performance
- `test:` Adding missing tests or correcting existing tests
- `build:` Changes that affect the build system or external dependencies (example scopes: gulp, broccoli, npm)
- `ci:` Changes to our CI configuration files and scripts (example scopes: Travis, Circle, BrowserStack, SauceLabs)
- `chore:` Other changes that don't modify src or test files
- `revert:` Reverts a previous commit

**Example**: `feat: add new complexity analysis feature` or `fix: resolve parsing error in C# analyzer`

This is **automatically validated** by GitHub Actions. See `.github/workflows/validate_pr_title.yml` for details.

## Build & Development Commands

**Environment Requirements:**

- Node.js 22.x (verified working)
- pnpm 12.x (`npm install -g pnpm@12`; exact version pinned in `package.json`)
- VS Code for testing (extension development)

**CRITICAL: Always run commands in this exact order for clean builds:**

1. **Install Dependencies** (required first step):

   ```bash
   pnpm install
   ```

   - Takes ~15-20 seconds
   - Installs TypeScript, ESLint, VS Code test framework, tree-sitter dependencies
   - Must be run before any build/test commands

2. **Compile TypeScript** (always required before testing):

   ```bash
   pnpm run compile
   ```

   - Equivalent to: `tsc -p ./`
   - Compiles TypeScript source to JavaScript in `out/` directory
   - Takes ~2-3 seconds
   - **ALWAYS run this before testing changes**

3. **Lint Code** (recommended before commits):

   ```bash
   pnpm run lint
   ```

   - Equivalent to: `eslint src`
   - Uses @typescript-eslint with custom rules
   - Takes ~1-2 seconds

4. **Watch Mode** (for active development):

   ```bash
   pnpm run watch
   ```

   - Equivalent to: `tsc -watch -p ./`
   - Auto-recompiles on file changes
   - Keep running during development
   - Stop with Ctrl+C

5. **Run Tests** (network dependent - may fail in sandboxed environments):
   ```bash
   pnpm test
   ```
   - Equivalent to: `pnpm run pretest && vscode-test`
   - Pretest runs compile + lint automatically
   - **KNOWN ISSUE**: Tests may fail with "getaddrinfo ENOTFOUND" in sandboxed environments due to VS Code download requirements
   - Tests work correctly in local/codespace environments with internet access

**Common Build Issues & Solutions:**

- If compilation fails, ensure TypeScript dependencies are installed: `pnpm install`
- If tests fail with network errors, this is expected in sandboxed environments
- ESLint may require Node 16+ - we use Node 22.x which works correctly
- Always clean compile before testing: `pnpm run compile`

## Project Architecture & Layout

### Directory Structure

```
├── apm.yml                      # Third-party agent skills (`apm install --frozen` puts them in .agents/skills, git-ignored)
├── apm.lock.yaml                # Pinned commits and file hashes for those skills
├── .github/                     # GitHub workflows and configuration
│   ├── instructions/           # Path-specific rules for Copilot code review and coding agents
│   ├── workflows/
│   │   ├── ci.yml              # Multi-OS CI (Ubuntu, macOS, Windows)
│   │   ├── release.yml         # Automated releases with release-please
│   │   └── validate_pr_title.yml # Semantic PR title validation
│   └── dependabot.yml          # Automated dependency updates
├── .devcontainer/               # GitHub Codespaces configuration
│   ├── devcontainer.json       # Node 22 + extensions + testing setup
│   └── start-xvfb.sh          # Xvfb for headless testing
├── .vscode/                     # VS Code workspace configuration
│   ├── launch.json             # Debug configurations
│   ├── settings.json           # Workspace settings (exclude out/)
│   ├── tasks.json              # Default build task (pnpm watch)
│   └── extensions.json         # Recommended extensions
├── src/                         # TypeScript source code
│   ├── extension.ts            # Main extension entry point
│   ├── configuration.ts        # Configuration management
│   ├── complexityAnalyzer/     # Core complexity analysis engine
│   │   ├── complexityAnalyzerFactory.ts # Main analyzer factory
│   │   └── languages/          # Folder that includes specific language analyzers
│   ├── providers/              # VS Code integrations
│   └── test/                   # Test files (mirrors src structure)
├── samples/                     # Sample files for testing
├── out/                         # Compiled JavaScript output
├── package.json                # Extension manifest & pnpm scripts
├── tsconfig.json               # TypeScript configuration
├── eslint.config.mjs           # ESLint configuration
└── .editorconfig               # Code formatting rules
```

### Core Components

**Extension Manifest** (`package.json`):

- Activates on specific language files (`onLanguage:*`)
- Contributes configuration settings for thresholds
- Main entry point: `./out/extension.js`

**Main Extension** (`src/extension.ts`):

- Exports `activate()` and `deactivate()` functions
- Registers CodeLens provider for complexity display

**Configuration** (`src/configuration.ts`):

- Centralized VS Code settings management
- Default thresholds: warning=10, error=15
- Exclude patterns for test files and build outputs

**Complexity Analysis** (`src/metricsAnalyzer/`):

- Factory pattern for language-specific analyzers
- Tree-sitter based parsing for C# and Go
- Returns `UnifiedFunctionMetrics` objects with details

**CodeLens Provider** (`src/providers/codeLensProvider.ts`):

- Implements VS Code CodeLens interface
- Shows complexity scores above functions
- Color-coded based on threshold configuration

### Dependencies

**Runtime Dependencies:**

- `tree-sitter`: ^0.21.1 (code parsing)
- `tree-sitter-c-sharp`: ^0.23.1 (C# language grammar)
- `tree-sitter-go`: ^0.21.0 (Go language grammar)

**Development Dependencies:**

- `typescript`: ^5.9.2 (compilation)
- `@typescript-eslint/*`: ^8.39.0 (linting)
- `@vscode/test-*`: Testing framework (requires VS Code download)

## CI/CD & Validation

### GitHub Workflows

**Continuous Integration** (`.github/workflows/ci.yml`):

- Runs on: Ubuntu, macOS, Windows
- Node.js 22.x
- Steps: `pnpm install` → `pnpm test`
- Linux uses `xvfb-run -a pnpm test` for headless testing
- **Validates all platforms before merge**

**Release Automation** (`.github/workflows/release.yml`):

- Uses release-please for semantic versioning
- Triggered on main branch pushes
- Automatic changelog generation

**PR Title Validation** (`.github/workflows/validate_pr_title.yml`):

- Enforces semantic commit format using conventional commits specification
- Required for merge approval - PRs will fail CI without proper prefix
- **CRITICAL**: All PR titles must include a type prefix from the list below:
  - `feat:` A new feature
  - `fix:` A bug fix
  - `docs:` Documentation only changes
  - `style:` Changes that do not affect the meaning of the code (white-space, formatting, missing semi-colons, etc)
  - `refactor:` A code change that neither fixes a bug nor adds a feature
  - `perf:` A code change that improves performance
  - `test:` Adding missing tests or correcting existing tests
  - `build:` Changes that affect the build system or external dependencies (example scopes: gulp, broccoli, npm)
  - `ci:` Changes to our CI configuration files and scripts (example scopes: Travis, Circle, BrowserStack, SauceLabs)
  - `chore:` Other changes that don't modify src or test files
  - `revert:` Reverts a previous commit
- Reference: https://www.conventionalcommits.org/

### Manual Validation Steps

1. **Code Changes**: Always run `pnpm run compile && pnpm run lint`
2. **Extension Testing**: Use F5 in VS Code to launch extension development host
3. **Sample Testing**: Open `samples/` to verify complexity display
4. **Configuration Testing**: Modify thresholds in VS Code settings

## Code Review

Path-specific rules are in `.github/instructions/`. These rules apply to every pull request.

**Do not comment on:**

- Code quality in a dependency bump or a release-please PR. Only apply the matching rule below.
- Formatting that the author did not change.

**PR title:** CI checks only the format, so check that the type matches the diff.

- `fix:` changes runtime behavior in `src/` and adds a regression test.
- `feat:` adds something users can see and updates `README.md`.
- `refactor:` and `perf:` leave every expected complexity total and reason in the tests unchanged.
- `test:`, `docs:`, `ci:`, `build:`, `style:` and `chore:` do not change runtime files in `src/`.
- `!` is required when a setting is removed or renamed, or when a default changes.

**Generated files:** flag hand edits and ask for a change to the source instead.

- `CHANGELOG.md`, `.github/.release-please-manifest.json` and the `package.json` version change only in a `chore(main): release` PR.
- `.github/workflows/*.lock.yml` changes only together with its `.md` source, or in a PR that recompiles the workflows.
- `pnpm-lock.yaml` changes only together with `package.json` or `pnpm-workspace.yaml`.

**Dependency bumps:**

- A `tree-sitter*` or other native module bump must update the matching `name@version` key under `allowBuilds` in `pnpm-workspace.yaml`. Without it, `pnpm install` fails with `ERR_PNPM_IGNORED_BUILDS`.
- A pinned GitHub Action keeps a `# vX.Y.Z` comment that matches its SHA.

## Development Environment

**GitHub Codespaces** (Recommended):

- Pre-configured with Node 22, required extensions
- Automatic dependency installation
- Xvfb configured for testing
- VS Code Extension development tools

**Local Development**:

- Requires Node.js 22.x
- Install recommended VS Code extensions from `.vscode/extensions.json`
- Use `pnpm run watch` for active development

## Key Configuration Files

- **`package.json`**: Extension manifest, activation events, configuration schema
- **`tsconfig.json`**: TypeScript compiler settings (ES2022, Node20 modules)
- **`eslint.config.mjs`**: ESLint with TypeScript rules, naming conventions
- **`.vscode-test.mjs`**: Test runner configuration with launch args
- **`.editorconfig`**: Consistent formatting (2 spaces, LF endings)

## Critical Notes for Agents

1. **⚠️ PR titles MUST use semantic commit format** - Required prefix (feat:, fix:, docs:, etc.) or CI will fail
2. **Always run `pnpm install` first** - required for TypeScript compilation
3. **Always compile before testing** - `pnpm run compile` updates the `out/` directory
4. **Tests may fail in sandboxed environments** - this is expected, not a code issue
5. **Extension activates only on C# and Go files** - test with the `samples/` files in workspace
6. **Build output is in `out/` directory** - this is the actual extension code
7. **Use samples/ for complexity validation** - pre-built complex code (Test.cs for C#, Test.go for Go)
8. **Configuration changes require extension restart** - reload VS Code window

## Trust These Instructions

These instructions have been validated by testing all commands and exploring the complete codebase. Only search for additional information if these instructions are incomplete or found to be incorrect. The build process, file locations, and workflows documented here are accurate as of the current repository state.
