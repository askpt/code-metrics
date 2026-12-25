import * as vscode from "vscode";
import {
  MetricsAnalyzerFactory,
  UnifiedFunctionMetrics,
} from "../metricsAnalyzer/metricsAnalyzerFactory";
import { ConfigurationManager, CodeMetricsConfig } from "../configuration";
import { LruCache } from "../lruCache";

/**
 * Compiled regex cache for exclude patterns.
 * Key: joined pattern string (patterns change rarely; cache avoids per-request recompilation).
 * Value: array of compiled { regex, isFullPath } entries ready for matching.
 * Capped at EXCLUDE_CACHE_MAX_SIZE entries (LRU eviction) to prevent unbounded growth when
 * workspace settings vary across many open folders or when settings change frequently.
 */
const excludeRegexCache = new LruCache<
  string,
  { regex: RegExp; isFullPath: boolean }[]
>(32);

/** Maximum number of workspace-folder config entries to keep in the config cache. */
const CONFIG_CACHE_MAX_SIZE = 32;

/**
 * Maximum number of document analysis results to keep in the analysis cache.
 * One entry per open document is typical; 64 is generous for large workspaces.
 */
const ANALYSIS_CACHE_MAX_SIZE = 64;

/** Maximum number of rendered CodeLens arrays to keep in the codeLens cache. */
const CODE_LENS_CACHE_MAX_SIZE = 64;

/**
 * Maximum number of per-path exclusion decisions to keep in the result cache.
 * File paths are stable within a session; 512 is generous for large workspaces.
 */
const EXCLUDE_RESULT_CACHE_MAX_SIZE = 512;

/**
 * Delay (ms) before refreshing CodeLenses after a configuration change, giving VS Code
 * time to fully propagate the updated settings before re-rendering.
 */
const CONFIG_CHANGE_REFRESH_DELAY_MS = 100;

/** Compiles a single glob pattern into a regex, honouring `**`, `*`, `?` wildcards. */
function compileExcludePattern(
  pattern: string
): { regex: RegExp; isFullPath: boolean } {
  const normalized = pattern.replace(/\\/g, "/");
  const isFullPath = normalized.includes("/");

  if (isFullPath) {
    const regexPattern = normalized
      // A whole-segment `**/` also matches zero directories.
      .replace(/(?<![^/])\*\*\//g, "\x00DIRS\x00")
      .replace(/\*\*/g, "\x00DS\x00")
      .replace(/\*/g, "\x00S\x00")
      .replace(/\?/g, "\x00Q\x00")
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\x00DIRS\x00/g, "(?:.*/)?")
      .replace(/\x00DS\x00/g, ".*")
      .replace(/\x00S\x00/g, "[^/]*")
      .replace(/\x00Q\x00/g, "[^/]");
    return { regex: new RegExp(`^${regexPattern}$`), isFullPath: true };
  } else {
    const regexPattern = normalized
      .replace(/\*/g, "\x00S\x00")
      .replace(/\?/g, "\x00Q\x00")
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\x00S\x00/g, ".*")
      .replace(/\x00Q\x00/g, ".");
    return { regex: new RegExp(`^${regexPattern}$`), isFullPath: false };
  }
}

/** Returns compiled regex entries for the given patterns, using a cache to avoid recompilation. */
function getCompiledPatterns(
  patterns: readonly string[]
): { regex: RegExp; isFullPath: boolean }[] {
  // Normalize separators before keying so Windows paths (backslash) and
  // forward-slash paths for the same pattern list share a single cache entry.
  const cacheKey = patterns.map((p) => p.replace(/\\/g, "/")).join("\x00");
  let compiled = excludeRegexCache.get(cacheKey);
  if (!compiled) {
    compiled = patterns.map(compileExcludePattern);
    excludeRegexCache.set(cacheKey, compiled);
  }
  return compiled;
}

export class MetricsCodeLensProvider implements vscode.CodeLensProvider {
  private _onDidChangeCodeLenses: vscode.EventEmitter<void> =
    new vscode.EventEmitter<void>();
  public readonly onDidChangeCodeLenses: vscode.Event<void> =
    this._onDidChangeCodeLenses.event;
  /**
   * Cache of resolved CodeMetricsConfig objects keyed by workspace folder URI string (or "" for
   * the global scope when there is no workspace folder).
   *
   * `provideCodeLenses` is called on every keystroke, so avoiding repeated `getConfiguration`
   * round-trips — which each make 5 separate VS Code API calls — measurably reduces overhead.
   * The cache is cleared by the configuration change watcher whenever settings change.
   */
  private readonly configCache = new LruCache<string, CodeMetricsConfig>(
    CONFIG_CACHE_MAX_SIZE
  );

  /**
   * Cache of analysis results keyed by `"<uri>\x00<languageId>#<version>"`.
   * NUL ends the URI because `#` also starts a URI fragment; `Uri.toString()` encodes NUL.
   *
   * VS Code calls `provideCodeLenses` on every document change, but the document version
   * increments only when the text actually changes. Caching by URI + language ID + version
   * means that cursor movements, focus switches, and scroll events reuse the cached result
   * and skip the tree-sitter parse entirely (since neither changes the document version).
   * A language-mode switch changes the key and correctly triggers a fresh parse.
   * Only the latest analyzed entry per document is retained.
   * The cache is bounded to ANALYSIS_CACHE_MAX_SIZE entries (LRU eviction).
   */
  private readonly analysisCache = new LruCache<
    string,
    UnifiedFunctionMetrics[]
  >(ANALYSIS_CACHE_MAX_SIZE);

  /**
   * Cache of per-path exclusion decisions.
   * Key: normalized file path (forward-slash separators). Value: whether the path is excluded.
   * Stable within a session — file paths do not change — so the result of expensive regex
   * matching is computed once per path and reused for every subsequent keystroke on that file.
   * Cleared whenever configuration (and thus exclude patterns) changes.
   * Bounded to EXCLUDE_RESULT_CACHE_MAX_SIZE entries (LRU eviction).
   */
  private readonly excludeResultCache = new LruCache<string, boolean>(
    EXCLUDE_RESULT_CACHE_MAX_SIZE
  );

  /**
   * Cache of rendered CodeLens arrays keyed by `"<analysisKey>#<configKey>"`.
   *
   * `createCodeLenses` allocates a `vscode.Range`, `vscode.Command`, and `vscode.CodeLens`
   * object for every function on every call. When neither the document content nor the
   * workspace-folder config has changed, the rendered output is identical — caching it avoids
   * all those short-lived allocations on cursor movements, scroll events, and focus switches.
   *
   * Invalidated by `clearConfigCache()` (threshold changes alter icon/text) and
   * `clearAnalysisCache()` (language-mode switches). Entries for closed documents are
   * pruned proactively by `pruneAnalysisCacheForDocument()`.
   * Bounded to CODE_LENS_CACHE_MAX_SIZE entries (LRU eviction).
   */
  private readonly codeLensCache = new LruCache<string, vscode.CodeLens[]>(
    CODE_LENS_CACHE_MAX_SIZE
  );

  public async provideCodeLenses(
    document: vscode.TextDocument,
    token: vscode.CancellationToken
  ): Promise<vscode.CodeLens[]> {
    // Use a per-workspace-folder config cache to avoid repeated VS Code API calls on every keystroke.
    const folder = vscode.workspace.getWorkspaceFolder(document.uri);
    const configKey = folder ? folder.uri.toString() : "";
    let config = this.configCache.get(configKey);
    if (!config) {
      config = ConfigurationManager.getConfiguration(document.uri);
      this.configCache.set(configKey, config);
    }

    if (
      !config.enabled ||
      !config.showCodeLens ||
      !this.isSupported(document)
    ) {
      return [];
    }

    if (this.isExcluded(document.uri.fsPath, config.excludePatterns)) {
      return [];
    }

    // Bail out early if VS Code has already cancelled this request (e.g. the user
    // typed another character while analysis was pending). This avoids wasting a
    // potentially expensive tree-sitter parse whose result would be discarded anyway.
    if (token.isCancellationRequested) {
      return [];
    }

    try {
      const analysisKey = `${document.uri.toString()}\x00${document.languageId}#${document.version}`;
      let functions = this.analysisCache.get(analysisKey);
      if (!functions) {
        const sourceText = document.getText();
        functions = MetricsAnalyzerFactory.analyzeFile(
          sourceText,
          document.languageId
        );
        // Versions only move forward, so this document's older entries can never be
        // hit again; drop them so they don't evict other documents' results.
        this.pruneAnalysisCacheForDocument(document.uri.toString());
        this.analysisCache.set(analysisKey, functions);
      }

      // Return a cached CodeLens array when both the document content and config are unchanged,
      // avoiding per-call allocation of Range/Command/CodeLens objects for every function.
      const codeLensKey = `${analysisKey}#${configKey}`;
      let lenses = this.codeLensCache.get(codeLensKey);
      if (!lenses) {
        lenses = this.createCodeLenses(functions, document, config);
        this.codeLensCache.set(codeLensKey, lenses);
      }
      return lenses;
    } catch (error) {
      console.error("Error creating code lenses:", error);
      return [];
    }
  }

  public resolveCodeLens(
    codeLens: vscode.CodeLens,
    _token: vscode.CancellationToken
  ): vscode.CodeLens | Thenable<vscode.CodeLens> {
    // CodeLens is already resolved in provideCodeLenses
    return codeLens;
  }

  private isSupported(document: vscode.TextDocument): boolean {
    return (
      MetricsAnalyzerFactory.isSupportedLanguage(document.languageId) &&
      !document.uri.scheme.startsWith("git")
    );
  }

  private isExcluded(filePath: string, excludePatterns: readonly string[]): boolean {
    const normalizedPath = filePath.replace(/\\/g, "/");

    // Check the path-level result cache first. `provideCodeLenses` is called on every
    // keystroke; for the same file path the exclusion decision never changes between
    // config changes, so we avoid rerunning regex matching on every event.
    const cached = this.excludeResultCache.get(normalizedPath);
    if (cached !== undefined) {
      return cached;
    }

    const compiled = getCompiledPatterns(excludePatterns);
    // Lazily extract the filename the first time a basename-only pattern is encountered.
    // Using lastIndexOf + substring avoids allocating an intermediate array for the common
    // case where all patterns are full-path patterns (the default configuration).
    let filename: string | undefined;
    const result = compiled.some(({ regex, isFullPath }) => {
      if (isFullPath) {
        return regex.test(normalizedPath);
      }
      if (filename === undefined) {
        const sep = normalizedPath.lastIndexOf("/");
        filename = sep === -1 ? normalizedPath : normalizedPath.substring(sep + 1);
      }
      return regex.test(filename);
    });

    this.excludeResultCache.set(normalizedPath, result);
    return result;
  }

  private createCodeLenses(
    functions: UnifiedFunctionMetrics[],
    document: vscode.TextDocument,
    config: CodeMetricsConfig
  ): vscode.CodeLens[] {
    return functions
      .filter((func) => func.complexity > 0)
      .map((func) => this.createCodeLens(func, document, config));
  }

  private createCodeLens(
    func: UnifiedFunctionMetrics,
    document: vscode.TextDocument,
    config: CodeMetricsConfig
  ): vscode.CodeLens {
    const complexity = func.complexity;

    // Create range for the code lens (above the function)
    const line = func.startLine;
    const range = new vscode.Range(line, 0, line, 0);

    // Get status information using the already-resolved config
    const status = ConfigurationManager.getComplexityStatus(
      complexity,
      config
    );

    // Create the code lens title
    const title = `${status.icon} ${status.text} (${complexity})`;

    // Create command to show detailed report for this function
    const command: vscode.Command = {
      title: title,
      command: "cognitiveComplexity.showFunctionDetails",
      arguments: [func, document.uri],
    };

    return new vscode.CodeLens(range, command);
  }

  public refresh(): void {
    this._onDidChangeCodeLenses.fire();
  }

  public clearConfigCache(): void {
    this.configCache.clear();
    // Exclude patterns are part of config; invalidate path-level exclusion results too.
    this.excludeResultCache.clear();
    // Threshold changes alter icon/text in every CodeLens — discard the rendered cache.
    this.codeLensCache.clear();
  }

  public clearAnalysisCache(): void {
    this.analysisCache.clear();
    this.codeLensCache.clear();
  }

  /**
   * Removes all analysis-cache and codeLens-cache entries for exactly the given
   * document URI. Called when a document is closed so stale per-version entries don't
   * occupy memory until the cache fills up and LRU eviction takes over.
   */
  public pruneAnalysisCacheForDocument(uriString: string): void {
    const prefix = `${uriString}\x00`;
    this.analysisCache.deleteWhere((key) => key.startsWith(prefix));
    this.codeLensCache.deleteWhere((key) => key.startsWith(prefix));
  }

  /**
   * Releases the `onDidChangeCodeLenses` event emitter. Must be called when the provider is no
   * longer needed (e.g. on extension deactivation) to avoid leaking its internal listener state.
   */
  public dispose(): void {
    this._onDidChangeCodeLenses.dispose();
  }
}

// Register the code lens provider
export function registerCodeLensProvider(): vscode.Disposable {
  const provider = new MetricsCodeLensProvider();

  const languages = MetricsAnalyzerFactory.getSupportedLanguages();
  const disposables: vscode.Disposable[] = [];
  languages.forEach((language) => {
    disposables.push(
      vscode.languages.registerCodeLensProvider({ language }, provider)
    );
  });

  // Refresh code lenses when configuration changes
  const configWatcher = ConfigurationManager.onConfigurationChanged((_e) => {
    excludeRegexCache.clear();
    provider.clearConfigCache();
    setTimeout(() => provider.refresh(), CONFIG_CHANGE_REFRESH_DELAY_MS);
  });

  // Proactively evict analysis-cache entries for closed documents to reduce memory pressure.
  const closeWatcher = vscode.workspace.onDidCloseTextDocument((doc) => {
    provider.pruneAnalysisCacheForDocument(doc.uri.toString());
  });

  return vscode.Disposable.from(
    provider,
    ...disposables,
    configWatcher,
    closeWatcher
  );
}
