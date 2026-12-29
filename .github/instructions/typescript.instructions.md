---
applyTo: "src/**/*.ts"
---

# TypeScript source and tests

- ESLint reports `eqeqeq`, `curly`, `semi`, `no-throw-literal` and `naming-convention` as warnings, so CI does not fail on them. Flag new violations.
- In code that walks the syntax tree, use `node.childCount` and `node.child(i)`. `node.children` allocates an array on each call.
- Use `node.type` to identify a token when it already holds the literal. Do not use `sourceText.substring(...)` for this.
- `line` and `column` in metrics results are 0-based. Convert them only in `src/providers/`.
- Escape regular expression characters in any pattern built from user settings, such as `codeMetrics.excludePatterns`.
- A `c8 ignore` comment must say why the branch cannot be covered.
- A behavior change in `src/metricsAnalyzer/` or `src/lruCache.ts` needs a test in `src/unit/unit.test.ts`.
- A behavior change in `src/extension.ts`, `src/configuration.ts` or `src/providers/` needs a test in `src/test/`. These files import `vscode`, so do not ask for a test in `src/unit/`.
