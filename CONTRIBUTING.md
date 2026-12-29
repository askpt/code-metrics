# Contributing to Code Metrics

We welcome contributions to the Code Metrics VS Code extension! This document provides guidelines for contributing to the project.

## 🚀 Getting Started

### Prerequisites

- Node.js 22.x
- pnpm 12.x (`npm install -g pnpm@12`)
- Visual Studio Code
- Git

### Development Setup

1. **Fork and Clone**
   ```bash
   git clone https://github.com/YOUR_USERNAME/code-metrics.git
   cd code-metrics
   ```

2. **Install Dependencies**
   ```bash
   pnpm install
   ```

3. **Build the Project**
   ```bash
   pnpm run compile
   ```

4. **Run Tests**
   ```bash
   pnpm run lint
   pnpm run test:unit
   pnpm test
   # Run VS Code integration tests without the download-error skip
   pnpm run test:vscode
   ```

### GitHub Codespaces

For a quick start, you can use GitHub Codespaces:

1. Click "Code" → "Codespaces" → "Create codespace on main"
2. The environment will be automatically configured with all dependencies

## 🛠️ Development Workflow

### Making Changes

1. **Create a Branch**
   ```bash
   git checkout -b feature/your-feature-name
   # or
   git checkout -b fix/issue-description
   ```

2. **Make Your Changes**
   - Write code following the existing patterns
   - Add tests for new functionality
   - Update documentation as needed

3. **Test Your Changes**
   ```bash
   pnpm run compile
   pnpm run lint
   pnpm run test:unit
   pnpm test
   # Run VS Code integration tests without the download-error skip
   pnpm run test:vscode
   ```

4. **Debug the Extension**
   - Press `F5` in VS Code to launch Extension Development Host
   - On VS Code 1.139.x the default `Run Extension` configuration fails with
     "Extension host did not start in 10 seconds" because of a bug in the built-in JavaScript
     debugger ([microsoft/vscode-js-debug#2416](https://github.com/microsoft/vscode-js-debug/issues/2416),
     fixed in VS Code 1.140). Select the `Run Extension (IPv4 attach)` configuration instead;
     ignore the "Could not connect to debug target at http://localhost:9333" notification it
     shows after ~10 seconds — the debugger is attached and working.
   - Test your changes with sample files in the `samples/` directory

### Agent Skills (optional)

Third-party agent skills are not stored in this repository. To use them, install [APM](https://microsoft.github.io/apm) and run:

```bash
apm install --frozen
```

This puts the versions pinned in `apm.lock.yaml` into `.agents/skills/`, which git ignores. To get newer versions, run `apm update` and commit `apm.yml` and `apm.lock.yaml`. After a gh-aw upgrade, also change the `gh-aw` tag in `apm.yml` to the same version.

### Code Standards

- **TypeScript**: All source code is in TypeScript
- **ESLint**: Follow the project's ESLint configuration
- **Naming**: Use descriptive names following TypeScript conventions
- **Comments**: Add JSDoc comments for public APIs

### Commit Guidelines

This project follows semantic commit conventions. PR titles must include one of these prefixes:

- `feat:` A new feature
- `fix:` A bug fix  
- `docs:` Documentation only changes
- `style:` Code style changes (formatting, etc.)
- `refactor:` Code refactoring without feature changes
- `perf:` Performance improvements
- `test:` Adding or updating tests
- `build:` Build system changes
- `ci:` CI configuration changes
- `chore:` Other changes that don't modify src or test files

**Example**: `feat: add support for JavaScript complexity analysis`

## 🧪 Testing

### Running Tests

```bash
# Compile and run unit tests with coverage
pnpm run test:unit

# Run VS Code integration tests (may skip on a specific download DNS error)
pnpm test

# Compile and lint before testing
pnpm run pretest

# Run VS Code integration tests without the download-error skip
pnpm run test:vscode

# Compile, lint, run unit coverage, and run VS Code integration tests without the skip
pnpm run test:coverage
```

The unit and integration suites are separate; `pnpm test` alone does not run the unit suite. VS Code may need to be downloaded if it is not cached. On headless Linux, use a virtual display, for example `xvfb-run -a pnpm run test:coverage`.

### Writing Tests

- Place VS Code integration tests in `src/test/` and standalone unit tests in `src/unit/`
- Use Mocha and, for integration tests, the VS Code test framework
- Test files should end with `.test.ts`
- Add test utilities to `src/test/testUtils.ts`

### Test Coverage

Focus testing on:

- Core complexity analysis logic
- Configuration management
- Language-specific analyzers
- Edge cases and error conditions

## 📝 Documentation

### README Updates

When adding features, update:

- Feature descriptions
- Configuration options
- Usage examples
- Requirements

### Code Documentation

- Add JSDoc comments for public APIs
- Document complex algorithms
- Include examples in comments where helpful

## 🐛 Bug Reports

### Before Reporting

1. Check existing issues
2. Verify the issue with the latest version
3. Test with minimal reproduction steps

### What to Include

- VS Code version
- Extension version
- Operating system
- Sample code that reproduces the issue
- Expected vs actual behavior
- Error messages or console output

## 💡 Feature Requests

### Before Requesting

1. Check existing issues and discussions
2. Consider if the feature fits the extension's scope
3. Think about implementation challenges

### What to Include

- Clear description of the proposed feature
- Use cases and benefits
- Potential implementation approach
- Examples or mockups if applicable

## 🔍 Code Review Process

1. **Automated Checks**: PRs must pass CI checks (build, lint, tests)
2. **Manual Review**: Maintainers review code quality, design, and documentation
3. **Testing**: New features should include appropriate tests
4. **Breaking Changes**: Require discussion and careful consideration

Copilot code review follows the rules in [`.github/copilot-instructions.md`](.github/copilot-instructions.md) and [`.github/instructions/`](.github/instructions). Copilot reads them from the PR branch, so you can test a rule change in the PR that makes it.

## 📋 Project Structure

```
├── src/
│   ├── extension.ts              # Main extension entry point
│   ├── configuration.ts          # Configuration management
│   ├── complexityAnalyzer/       # Core analysis engine
│   │   ├── complexityAnalyzerFactory.ts
│   │   └── languages/           # Language-specific analyzers
│   ├── providers/               # VS Code integrations
│   └── test/                   # Test files
├── samples/                     # Sample files for testing
├── .github/                     # GitHub workflows and config
└── .devcontainer/              # Codespaces configuration
```

## 🏷️ Release Process

Releases are automated using semantic versioning:

1. PRs are merged to `main`
2. Release Please creates release PRs with version bumps
3. Merging release PRs triggers automated publishing

## 📞 Getting Help

- **Issues**: Use GitHub Issues for bugs and feature requests
- **Discussions**: Use GitHub Discussions for questions and ideas
- **Code**: Review existing code and tests for examples

## 🤝 Code of Conduct

Please be respectful and constructive in all interactions. We aim to create a welcoming environment for contributors of all skill levels.

---

Thank you for contributing to Code Complexity! Your help makes this extension better for the entire VS Code community.
