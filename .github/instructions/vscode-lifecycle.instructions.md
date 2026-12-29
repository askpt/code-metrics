---
applyTo: "src/extension.ts,src/providers/**/*.ts"
---

# VS Code lifecycle

- Push the result of every `vscode.languages.register*`, `vscode.commands.registerCommand` and `vscode.workspace.onDid*` call to `context.subscriptions`, or dispose it in `dispose()`. Otherwise it leaks.
- Dispose every `vscode.EventEmitter` in the `dispose()` method of its provider.
- Use `LruCache` from `src/lruCache.ts` for caches that are keyed by document. Do not use an unbounded `Map`.
- Remove a document from the caches when it closes (`onDidCloseTextDocument`).
- On a cache hit, compare the cached source text and not only its hash.
