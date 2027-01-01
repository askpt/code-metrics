# Code Metrics

[![codecov](https://codecov.io/gh/askpt/code-metrics/graph/badge.svg)](https://codecov.io/gh/askpt/code-metrics)

A Visual Studio Code extension that calculates and displays **Cognitive Complexity** metrics based on [SonarSource's Cognitive Complexity specification](https://www.sonarsource.com/docs/cognitiveComplexity/).

## Features

- **Real-time Analysis**: Analyzes code metrics as you write code
- **CodeLens Integration**: Shows complexity scores directly above functions with nonzero complexity
- **Detailed Breakdown**: Click a CodeLens entry to view a per-construct complexity breakdown in the Output panel
- **Color-coded Indicators**: Visual feedback with green/yellow/red status based on configurable thresholds
- **Multi-language Support**: Currently supports C#, Go, Java, JavaScript, JSX, Python, Rust, TypeScript, and TSX
- **Configurable Thresholds**: Customize warning and error complexity thresholds
- **Smart Exclusions**: Automatically excludes test files, build artifacts, and other specified patterns

### Supported Languages

| Language | Status | Notes |
|----------|--------|-------|
| C# | ✅ Supported | Full support including methods, constructors, properties, lambdas |
| Go | ✅ Supported | Full support including functions, methods, closures, goroutines |
| Java | ✅ Supported | Full support including methods, constructors, lambdas |
| JavaScript | ✅ Supported | Full support including functions, methods, arrow functions, closures |
| JSX | ✅ Supported | Full support for JavaScript with JSX syntax (React components) |
| Python | ✅ Supported | Full support including functions, methods, lambdas, comprehensions, match statements |
| Rust | ✅ Supported | Full support including fn items, impl methods, if/for/while/loop/match expressions |
| TypeScript | ✅ Supported | Full support including functions, methods, arrow functions, closures |
| TSX | ✅ Supported | Full support for TypeScript with JSX syntax (React components) |

### What is Cognitive Complexity?

Cognitive Complexity is a metric that measures how difficult code is to understand. Unlike Cyclomatic Complexity, it considers the cognitive burden of code constructs:

- **Linear code**: No complexity increase
- **Nested structures**: Higher complexity for deeply nested code  
- **Jumps**: `goto` and labeled `break`/`continue` add complexity; early returns do not
- **Recursion**: Part of the SonarSource specification, but not currently scored by this extension

## Requirements

- Visual Studio Code 1.106.0 or higher
- Supported language files for analysis

## Extension Settings

This extension contributes the following settings:

- `codeMetrics.enabled`: Enable or disable the code metrics extension (default: `true`)
- `codeMetrics.showCodeLens`: Show code metrics information as CodeLens above functions (default: `true`)
- `codeMetrics.warningThreshold`: Metrics threshold for showing warning status with yellow indicator (default: `10`)
- `codeMetrics.errorThreshold`: Metrics threshold for showing error status with red indicator (default: `15`)
- `codeMetrics.excludePatterns`: Glob patterns for files to exclude from metrics analysis (default: excludes node_modules, dist, build, out, minified files, and test files)

  **Pattern matching notes:**
  - Patterns containing a path separator (`/` or `\`; backslashes are normalized to `/`) (e.g. `**/legacy/*.ts`) are matched against the file's full normalized filesystem path, and `**` matches across any number of path segments (e.g. `**/generated/**`).
  - Patterns without a `/` (e.g. `*.test.ts`) are matched only against the file's basename; in this mode `**` behaves the same as `*` (a single segment), since there are no path separators to span.

## Installation

Install from the [VS Code Extension Marketplace](https://marketplace.visualstudio.com/items?itemName=dev-asilva.code-metrics) or search for "code-metrics" in the Extensions view.

## Usage

1. Open a supported language file in VS Code
2. The extension will automatically analyze code metrics
3. Complexity scores appear as CodeLens above functions with nonzero complexity; functions with a score of zero have no CodeLens
4. Color coding indicates complexity level:
   - **Green**: Below warning threshold (good)
   - **Yellow**: At or above warning threshold (review recommended)  
   - **Red**: At or above error threshold (refactoring recommended)
5. Click on a CodeLens entry to see a detailed breakdown of complexity contributors in the "Code Metrics Details" output channel

## Development Setup

### Prerequisites

- Node.js 22.x
- pnpm 12.x (`npm install -g pnpm@12`)

### Building from Source

```bash
# Clone the repository
git clone https://github.com/askpt/code-metrics.git
cd code-metrics

# Install dependencies
pnpm install

# Compile TypeScript
pnpm run compile

# Run linter
pnpm run lint

# Run unit tests with coverage
pnpm run test:unit

# Run VS Code integration tests (may skip on a specific download DNS error)
pnpm test

# Run VS Code integration tests explicitly (requires network access to download VS Code if not cached)
pnpm run test:vscode
```

### GitHub Codespaces

This project is configured to work with GitHub Codespaces:

1. Click the "Code" button on the GitHub repository
2. Select "Codespaces" tab  
3. Click "Create codespace on main"

The development environment will be automatically configured with Node.js 22.x and all necessary dependencies.

### Development Commands

- `pnpm run compile`: Compile TypeScript to JavaScript
- `pnpm run watch`: Auto-compile on file changes
- `pnpm run lint`: Run ESLint
- `pnpm run test:unit`: Compile and run unit tests with coverage
- `pnpm test`: Run VS Code integration tests; a specific VS Code download DNS error is reported as a skip
- `pnpm run test:vscode`: Run VS Code integration tests without the download-error skip
- `pnpm run test:coverage`: Compile, lint, run unit tests with coverage, and run VS Code integration tests without the skip

On headless Linux, run integration tests under a virtual display, for example `xvfb-run -a pnpm run test:coverage`. VS Code may need to be downloaded if it is not cached.

## Contributing

We welcome contributions! Please see [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
