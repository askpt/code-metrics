import * as assert from "assert";
import * as vscode from "vscode";
import {
  MetricsCodeLensProvider,
  registerCodeLensProvider,
} from "../../providers/codeLensProvider";
import { ConfigurationManager } from "../../configuration";
import {
  MetricsAnalyzerFactory,
  UnifiedFunctionMetrics,
} from "../../metricsAnalyzer/metricsAnalyzerFactory";

suite("Metrics Code Lens Provider Tests", () => {
  let provider: MetricsCodeLensProvider;
  let mockDocument: vscode.TextDocument;
  let mockToken: vscode.CancellationToken;

  setup(() => {
    provider = new MetricsCodeLensProvider();
    mockToken = new vscode.CancellationTokenSource().token;
  });

  suite("Provider Configuration", () => {
    test("should use configuration manager for settings", async () => {
      mockDocument = createMockDocument(
        "csharp",
        `
                public class Test {
                    public void Method() {
                        if (true) return;
                    }
                }
            `
      );

      // Test that the provider respects the configuration
      const originalGetConfiguration = ConfigurationManager.getConfiguration;
      ConfigurationManager.getConfiguration = () => ({
        enabled: false,
        showCodeLens: true,
        warningThreshold: 10,
        errorThreshold: 15,
        excludePatterns: [],
      });

      const result = await provider.provideCodeLenses(mockDocument, mockToken);
      assert.strictEqual(
        result.length,
        0,
        "Should return empty array when disabled"
      );

      // Restore original function
      ConfigurationManager.getConfiguration = originalGetConfiguration;
    });

    test("should use custom thresholds from configuration", async () => {
      mockDocument = createMockDocument(
        "csharp",
        `
                public class Test {
                    public void Method() {
                        if (true) {
                          if (false) {
                            return;
                          }
                        }
                    }
                }
            `
      );

      // Mock configuration with low thresholds
      const originalGetConfiguration = ConfigurationManager.getConfiguration;
      const originalGetComplexityStatus =
        ConfigurationManager.getComplexityStatus;

      ConfigurationManager.getConfiguration = () => ({
        enabled: true,
        showCodeLens: true,
        warningThreshold: 1,
        errorThreshold: 2,
        excludePatterns: [],
      });

      ConfigurationManager.getComplexityStatus = (complexity: number) => {
        if (complexity >= 2) {
          return {
            level: "error" as const,
            icon: "🔴",
            text: "High Complexity",
          };
        } else if (complexity >= 1) {
          return {
            level: "warning" as const,
            icon: "🟡",
            text: "Moderate Complexity",
          };
        }
        return { level: "low" as const, icon: "🟢", text: "Low Complexity" };
      };

      const result = await provider.provideCodeLenses(mockDocument, mockToken);

      assert.strictEqual(result.length, 1);
      const codeLens = result[0];
      assert.ok(codeLens.command);

      // With nested if statements, complexity should be >= 2, so should show error status
      const title = codeLens.command!.title;
      assert.ok(
        title.includes("🔴") || title.includes("🟡"),
        `Title should contain status icon: ${title}`
      );

      // Restore original functions
      ConfigurationManager.getConfiguration = originalGetConfiguration;
      ConfigurationManager.getComplexityStatus = originalGetComplexityStatus;
    });
    test("should not provide code lenses when extension is disabled", async () => {
      mockDocument = createMockDocument(
        "csharp",
        `
                public class Test {
                    public void Method() {
                        if (true) return;
                    }
                }
            `
      );

      // Mock configuration where extension is disabled
      const mockConfig = createMockConfiguration({
        enabled: false,
        showCodeLens: true,
        excludePatterns: [],
        warningThreshold: 10,
        threshold: 15,
      });

      // Stub workspace.getConfiguration
      const originalGetConfig = vscode.workspace.getConfiguration;
      vscode.workspace.getConfiguration = () => mockConfig;

      const result = await provider.provideCodeLenses(mockDocument, mockToken);

      assert.strictEqual(result.length, 0);

      // Restore original function
      vscode.workspace.getConfiguration = originalGetConfig;
    });

    test("should not provide code lenses when showCodeLens is disabled", async () => {
      mockDocument = createMockDocument(
        "csharp",
        `
                public class Test {
                    public void Method() {
                        if (true) return;
                    }
                }
            `
      );

      const mockConfig = createMockConfiguration({
        enabled: true,
        showCodeLens: false,
        excludePatterns: [],
        warningThreshold: 10,
        threshold: 15,
      });

      const originalGetConfig = vscode.workspace.getConfiguration;
      vscode.workspace.getConfiguration = () => mockConfig;

      const result = await provider.provideCodeLenses(mockDocument, mockToken);

      assert.strictEqual(result.length, 0);

      vscode.workspace.getConfiguration = originalGetConfig;
    });

    test("should not provide code lenses for unsupported languages", async () => {
      mockDocument = createMockDocument(
        "python",
        `
                def hello_world():
                    print("Hello, World!")
            `
      );

      const mockConfig = createMockConfiguration({
        enabled: true,
        showCodeLens: true,
        excludePatterns: [],
        warningThreshold: 10,
        threshold: 15,
      });

      const originalGetConfig = vscode.workspace.getConfiguration;
      vscode.workspace.getConfiguration = () => mockConfig;

      const result = await provider.provideCodeLenses(mockDocument, mockToken);

      assert.strictEqual(result.length, 0);

      vscode.workspace.getConfiguration = originalGetConfig;
    });

    test("should not provide code lenses for git schemes", async () => {
      mockDocument = createMockDocument(
        "csharp",
        `
                public class Test {
                    public void Method() {
                        if (true) return;
                    }
                }
            `,
        "git:/path/to/file.cs"
      );

      const mockConfig = createMockConfiguration({
        enabled: true,
        showCodeLens: true,
        excludePatterns: [],
        warningThreshold: 10,
        threshold: 15,
      });

      const originalGetConfig = vscode.workspace.getConfiguration;
      vscode.workspace.getConfiguration = () => mockConfig;

      const result = await provider.provideCodeLenses(mockDocument, mockToken);

      assert.strictEqual(result.length, 0);

      vscode.workspace.getConfiguration = originalGetConfig;
    });
  });

  suite("Exclude Patterns", () => {
    test("should exclude files matching exclude patterns", async () => {
      mockDocument = createMockDocument(
        "csharp",
        `
                public class Test {
                    public void Method() {
                        if (true) return;
                    }
                }
            `,
        "/path/to/test.generated.cs"
      );

      const mockConfig = createMockConfiguration({
        enabled: true,
        showCodeLens: true,
        excludePatterns: ["*.generated.*", "**/bin/**"],
        warningThreshold: 10,
        threshold: 15,
      });

      const originalGetConfig = vscode.workspace.getConfiguration;
      vscode.workspace.getConfiguration = () => mockConfig;

      const result = await provider.provideCodeLenses(mockDocument, mockToken);

      assert.strictEqual(result.length, 0);

      vscode.workspace.getConfiguration = originalGetConfig;
    });

    test("should let a `**/` segment match zero directories", async () => {
      mockDocument = createMockDocument(
        "csharp",
        "public class Test { public void Method() { if (true) return; } }",
        "/path/to/legacy/test.cs"
      );

      const mockConfig = createMockConfiguration({
        enabled: true,
        showCodeLens: true,
        excludePatterns: ["**/legacy/**/*.cs"],
        warningThreshold: 10,
        threshold: 15,
      });

      const originalGetConfig = vscode.workspace.getConfiguration;
      vscode.workspace.getConfiguration = () => mockConfig;

      const result = await provider.provideCodeLenses(mockDocument, mockToken);

      assert.strictEqual(result.length, 0);

      vscode.workspace.getConfiguration = originalGetConfig;
    });

    test("should not exclude files that do not match exclude patterns", async () => {
      mockDocument = createMockDocument(
        "csharp",
        `
                public class Test {
                    public void Method() {
                        if (true) return;
                    }
                }
            `,
        "/path/to/test.cs"
      );

      const mockConfig = createMockConfiguration({
        enabled: true,
        showCodeLens: true,
        excludePatterns: ["*.generated.*", "**/bin/**"],
        warningThreshold: 10,
        threshold: 15,
      });

      const originalGetConfig = vscode.workspace.getConfiguration;
      vscode.workspace.getConfiguration = () => mockConfig;

      const result = await provider.provideCodeLenses(mockDocument, mockToken);

      assert.ok(result.length > 0);

      vscode.workspace.getConfiguration = originalGetConfig;
    });

    test("should handle wildcard patterns correctly", async () => {
      const testCases = [
        {
          pattern: "*.generated.*",
          path: "/path/test.generated.cs",
          shouldExclude: true,
        },
        {
          pattern: "*.generated.*",
          path: "/path/test.cs",
          shouldExclude: false,
        },
        {
          pattern: "**/bin/**",
          path: "/project/bin/debug/test.cs",
          shouldExclude: true,
        },
        {
          pattern: "**/bin/**",
          path: "/project/src/test.cs",
          shouldExclude: false,
        },
        { pattern: "test*", path: "/path/test.cs", shouldExclude: true },
        { pattern: "test*", path: "/path/src.cs", shouldExclude: false },
        // Regex metacharacter escaping: literal dots must not act as wildcards
        // Full-path branch (pattern contains a path separator)
        {
          pattern: "**/*.min.js",
          path: "/path/to/foo.min.js",
          shouldExclude: true,
        },
        {
          pattern: "**/*.min.js",
          path: "/path/to/fooXminXjs",
          shouldExclude: false,
        },
        {
          pattern: "**/*.spec.*",
          path: "/path/to/app.spec.ts",
          shouldExclude: true,
        },
        {
          pattern: "**/*.spec.*",
          path: "/path/to/appXspecXts",
          shouldExclude: false,
        },
        // Filename-only branch (pattern has no path separator)
        {
          pattern: "*.generated.*",
          path: "/path/fooXgeneratedXcs",
          shouldExclude: false,
        },
        {
          pattern: "*.min.js",
          path: "/path/foo.min.js",
          shouldExclude: true,
        },
        {
          pattern: "*.min.js",
          path: "/path/fooXminXjs",
          shouldExclude: false,
        },
        // ? wildcard: matches exactly one character
        // Filename-only branch
        { pattern: "fo?.ts", path: "/path/foo.ts", shouldExclude: true },
        { pattern: "fo?.ts", path: "/path/fo.ts", shouldExclude: false },
        { pattern: "fo?.ts", path: "/path/fooo.ts", shouldExclude: false },
        // Full-path branch
        {
          pattern: "**/fo?.ts",
          path: "/path/to/foo.ts",
          shouldExclude: true,
        },
        {
          pattern: "**/fo?.ts",
          path: "/path/to/fo.ts",
          shouldExclude: false,
        },
        // ? should not match a path separator
        {
          pattern: "/src/?oo.ts",
          path: "/src/foo.ts",
          shouldExclude: true,
        },
        {
          pattern: "/src/?oo.ts",
          path: "/src/sub/foo.ts",
          shouldExclude: false,
        },
      ];

      for (const testCase of testCases) {
        mockDocument = createMockDocument(
          "csharp",
          `
                    public class Test {
                        public void Method() {
                            if (true) return;
                        }
                    }
                `,
          testCase.path
        );

        const mockConfig = createMockConfiguration({
          enabled: true,
          showCodeLens: true,
          excludePatterns: [testCase.pattern],
          warningThreshold: 10,
          threshold: 15,
        });

        const originalGetConfig = vscode.workspace.getConfiguration;
        vscode.workspace.getConfiguration = () => mockConfig;
        provider.clearConfigCache();

        const result = await provider.provideCodeLenses(
          mockDocument,
          mockToken
        );

        if (testCase.shouldExclude) {
          assert.strictEqual(
            result.length,
            0,
            `Pattern ${testCase.pattern} should exclude ${testCase.path}`
          );
        } else {
          assert.ok(
            result.length > 0,
            `Pattern ${testCase.pattern} should not exclude ${testCase.path}`
          );
        }

        vscode.workspace.getConfiguration = originalGetConfig;
      }
    });

    test("should invalidate excludeResultCache when clearConfigCache is called", async () => {
      const filePath = "/path/to/file.generated.cs";
      const sourceCode = `
                public class Test {
                    public void Method() {
                        if (true) return;
                    }
                }
            `;

      // First call: file matches exclude pattern → result is cached as excluded.
      mockDocument = createMockDocument("csharp", sourceCode, filePath);
      const excludingConfig = createMockConfiguration({
        enabled: true,
        showCodeLens: true,
        excludePatterns: ["*.generated.*"],
        warningThreshold: 10,
        threshold: 15,
      });
      const originalGetConfig = vscode.workspace.getConfiguration;
      vscode.workspace.getConfiguration = () => excludingConfig;
      provider.clearConfigCache();

      const firstResult = await provider.provideCodeLenses(
        mockDocument,
        mockToken
      );
      assert.strictEqual(
        firstResult.length,
        0,
        "File should be excluded by the initial pattern"
      );

      // Second call without clearing cache: same decision returned from cache.
      const cachedResult = await provider.provideCodeLenses(
        mockDocument,
        mockToken
      );
      assert.strictEqual(
        cachedResult.length,
        0,
        "Cached exclusion should still apply"
      );

      // Simulate a configuration change: exclude pattern no longer matches the file.
      const nonExcludingConfig = createMockConfiguration({
        enabled: true,
        showCodeLens: true,
        excludePatterns: [],
        warningThreshold: 10,
        threshold: 15,
      });
      vscode.workspace.getConfiguration = () => nonExcludingConfig;

      // Clear the config cache (as the configuration-change watcher would do).
      provider.clearConfigCache();

      // Third call: stale cache entry should be gone; new decision should be computed.
      const afterClearResult = await provider.provideCodeLenses(
        mockDocument,
        mockToken
      );
      assert.ok(
        afterClearResult.length > 0,
        "File should not be excluded after clearConfigCache with updated patterns"
      );

      vscode.workspace.getConfiguration = originalGetConfig;
    });
  });

  suite("Code Lens Generation", () => {
    test("should create code lens for functions with complexity > 0", async () => {
      mockDocument = createMockDocument(
        "csharp",
        `
                public class Test {
                    public void SimpleMethod() {
                        return;
                    }

                    public void ComplexMethod() {
                        if (true) {
                            return;
                        }
                    }
                }
            `
      );

      const mockConfig = createMockConfiguration({
        enabled: true,
        showCodeLens: true,
        excludePatterns: [],
        warningThreshold: 10,
        threshold: 15,
      });

      const originalGetConfig = vscode.workspace.getConfiguration;
      vscode.workspace.getConfiguration = () => mockConfig;

      const result = await provider.provideCodeLenses(mockDocument, mockToken);

      // Should only create code lens for the complex method (complexity > 0)
      assert.strictEqual(result.length, 1);
      assert.ok(result[0].command);
      assert.ok(result[0].command!.title.includes("🟢"));
      assert.ok(result[0].command!.title.includes("(1)"));

      vscode.workspace.getConfiguration = originalGetConfig;
    });

    test("should create code lens with correct complexity levels", async () => {
      // Create a method with moderate complexity (>= warning threshold)
      mockDocument = createMockDocument(
        "csharp",
        `
                public class Test {
                    public void ModerateMethod() {
                        if (true) {
                            for (int i = 0; i < 10; i++) {
                                if (i % 2 == 0) {
                                    while (true) {
                                        if (i > 5) {
                                            try {
                                                // complex logic
                                            }
                                            catch (Exception ex) {
                                                if (ex.Message.Length > 0 && ex.Data.Count > 0) {
                                                    throw;
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            `
      );

      const mockConfig = createMockConfiguration({
        enabled: true,
        showCodeLens: true,
        excludePatterns: [],
        warningThreshold: 5,
        threshold: 15,
      });

      const originalGetConfig = vscode.workspace.getConfiguration;
      vscode.workspace.getConfiguration = () => mockConfig;

      const result = await provider.provideCodeLenses(mockDocument, mockToken);

      assert.strictEqual(result.length, 1);
      const codeLens = result[0];

      assert.ok(codeLens.command);
      const title = codeLens.command!.title;

      // Should show yellow icon for moderate complexity
      assert.ok(title.includes("🟡") || title.includes("🔴")); // Could be high complexity
      assert.ok(title.includes("Complexity"));

      vscode.workspace.getConfiguration = originalGetConfig;
    });

    test("should set correct command for code lens", async () => {
      mockDocument = createMockDocument(
        "csharp",
        `
                public class Test {
                    public void Method() {
                        if (true) return;
                    }
                }
            `
      );

      const mockConfig = createMockConfiguration({
        enabled: true,
        showCodeLens: true,
        excludePatterns: [],
        warningThreshold: 10,
        threshold: 15,
      });

      const originalGetConfig = vscode.workspace.getConfiguration;
      vscode.workspace.getConfiguration = () => mockConfig;

      const result = await provider.provideCodeLenses(mockDocument, mockToken);

      assert.strictEqual(result.length, 1);
      const codeLens = result[0];

      assert.ok(codeLens.command);
      assert.strictEqual(
        codeLens.command!.command,
        "cognitiveComplexity.showFunctionDetails"
      );
      assert.ok(Array.isArray(codeLens.command!.arguments));
      assert.strictEqual(codeLens.command!.arguments!.length, 2);

      // First argument should be function complexity data
      const functionData = codeLens.command!.arguments![0];
      assert.ok(typeof functionData === "object");
      assert.ok("name" in functionData);
      assert.ok("complexity" in functionData);

      // Second argument should be document URI
      const documentUri = codeLens.command!.arguments![1];
      assert.strictEqual(documentUri, mockDocument.uri);

      vscode.workspace.getConfiguration = originalGetConfig;
    });

    test("should position code lens correctly", async () => {
      const sourceCode = `public class Test {
    public void FirstMethod() {
        if (true) return;
    }

    public void SecondMethod() {
        while (false) break;
    }
}`;

      mockDocument = createMockDocument("csharp", sourceCode);

      const mockConfig = createMockConfiguration({
        enabled: true,
        showCodeLens: true,
        excludePatterns: [],
        warningThreshold: 10,
        threshold: 15,
      });

      const originalGetConfig = vscode.workspace.getConfiguration;
      vscode.workspace.getConfiguration = () => mockConfig;

      const result = await provider.provideCodeLenses(mockDocument, mockToken);

      assert.strictEqual(result.length, 2);

      // Verify ranges are on function declaration lines
      result.forEach((codeLens) => {
        assert.ok(codeLens.range instanceof vscode.Range);
        assert.strictEqual(codeLens.range.start.character, 0);
        assert.strictEqual(codeLens.range.end.character, 0);
        assert.strictEqual(codeLens.range.start.line, codeLens.range.end.line);
      });

      // First code lens should be before second
      assert.ok(result[0].range.start.line < result[1].range.start.line);

      vscode.workspace.getConfiguration = originalGetConfig;
    });
  });

  suite("Error Handling", () => {
    test("should handle analyzer errors gracefully", async () => {
      // Create malformed C# code that might cause parsing errors
      mockDocument = createMockDocument(
        "csharp",
        `
                public class Test {
                    public void Method() {
                        if (true {  // Missing closing parenthesis
                            return;
                        }
                    }
                }
            `
      );

      const mockConfig = createMockConfiguration({
        enabled: true,
        showCodeLens: true,
        excludePatterns: [],
        warningThreshold: 10,
        threshold: 15,
      });

      const originalGetConfig = vscode.workspace.getConfiguration;
      vscode.workspace.getConfiguration = () => mockConfig;

      // Should not throw an exception
      const result = await provider.provideCodeLenses(mockDocument, mockToken);

      // Should return empty array on error
      assert.ok(Array.isArray(result));

      vscode.workspace.getConfiguration = originalGetConfig;
    });

    test("should handle empty document", async () => {
      mockDocument = createMockDocument("csharp", "");

      const mockConfig = createMockConfiguration({
        enabled: true,
        showCodeLens: true,
        excludePatterns: [],
        warningThreshold: 10,
        threshold: 15,
      });

      const originalGetConfig = vscode.workspace.getConfiguration;
      vscode.workspace.getConfiguration = () => mockConfig;

      const result = await provider.provideCodeLenses(mockDocument, mockToken);

      assert.strictEqual(result.length, 0);

      vscode.workspace.getConfiguration = originalGetConfig;
    });
  });

  suite("Analysis Cache", () => {
    test("should not reuse cached analysis when document language changes", async () => {
      const sourceText = "function cached(value) { return value; }";
      const sharedPath = "/test/file.ts";
      const firstDocument = createMockDocument(
        "typescript",
        sourceText,
        sharedPath
      );
      const secondDocument = createMockDocument(
        "javascript",
        sourceText,
        sharedPath
      );
      const firstMetrics: UnifiedFunctionMetrics[] = [
        {
          name: "cached",
          complexity: 1,
          details: [],
          startLine: 0,
          endLine: 0,
          startColumn: 0,
          endColumn: sourceText.length,
        },
      ];
      const secondMetrics: UnifiedFunctionMetrics[] = [
        {
          name: "cached",
          complexity: 2,
          details: [],
          startLine: 0,
          endLine: 0,
          startColumn: 0,
          endColumn: sourceText.length,
        },
      ];

      const originalGetConfiguration = ConfigurationManager.getConfiguration;
      const originalAnalyzeFile = MetricsAnalyzerFactory.analyzeFile;
      ConfigurationManager.getConfiguration = () => ({
        enabled: true,
        showCodeLens: true,
        warningThreshold: 10,
        errorThreshold: 15,
        excludePatterns: [],
      });
      MetricsAnalyzerFactory.analyzeFile = (
        _documentText: string,
        languageId: string
      ) => (languageId === "typescript" ? firstMetrics : secondMetrics);
      try {
        const firstResult = await provider.provideCodeLenses(
          firstDocument,
          mockToken
        );
        const secondResult = await provider.provideCodeLenses(
          secondDocument,
          mockToken
        );

        assert.strictEqual(firstResult.length, 1);
        assert.strictEqual(secondResult.length, 1);
        assert.ok(firstResult[0].command?.title.includes("(1)"));
        assert.ok(secondResult[0].command?.title.includes("(2)"));
      } finally {
        MetricsAnalyzerFactory.analyzeFile = originalAnalyzeFile;
        ConfigurationManager.getConfiguration = originalGetConfiguration;
      }
    });

    test("should evict cached analysis only for the pruned document", async () => {
      const sourceText = "function cached(value) { return value; }";
      const documentA = createMockDocument(
        "typescript",
        sourceText,
        "/test/a.ts"
      );
      const documentB = createMockDocument(
        "typescript",
        sourceText,
        "/test/b.ts"
      );

      const originalGetConfiguration = ConfigurationManager.getConfiguration;
      const originalAnalyzeFile = MetricsAnalyzerFactory.analyzeFile;
      ConfigurationManager.getConfiguration = () => ({
        enabled: true,
        showCodeLens: true,
        warningThreshold: 10,
        errorThreshold: 15,
        excludePatterns: [],
      });
      let analyzeCallCount = 0;
      MetricsAnalyzerFactory.analyzeFile = (): UnifiedFunctionMetrics[] => {
        analyzeCallCount++;
        return [
          {
            name: "cached",
            complexity: 1,
            details: [],
            startLine: 0,
            endLine: 0,
            startColumn: 0,
            endColumn: sourceText.length,
          },
        ];
      };
      try {
        const initialLensesA = await provider.provideCodeLenses(
          documentA,
          mockToken
        );
        const initialLensesB = await provider.provideCodeLenses(
          documentB,
          mockToken
        );
        assert.strictEqual(analyzeCallCount, 2);

        // Prune only documentA's cache entries.
        provider.pruneAnalysisCacheForDocument(documentA.uri.toString());

        // documentA must be re-analyzed (cache miss); documentB must stay cached (cache hit).
        const refreshedLensesA = await provider.provideCodeLenses(
          documentA,
          mockToken
        );
        assert.strictEqual(analyzeCallCount, 3);
        assert.notStrictEqual(refreshedLensesA, initialLensesA);

        const cachedLensesB = await provider.provideCodeLenses(
          documentB,
          mockToken
        );
        assert.strictEqual(analyzeCallCount, 3);
        assert.strictEqual(cachedLensesB, initialLensesB);
      } finally {
        MetricsAnalyzerFactory.analyzeFile = originalAnalyzeFile;
        ConfigurationManager.getConfiguration = originalGetConfiguration;
      }
    });

    test("should not evict a document whose URI is a prefix of another cached URI", async () => {
      const sourceText = "function cached(value) { return value; }";
      const shortUriDocument = createMockDocument(
        "typescript",
        sourceText,
        "/test/a.ts"
      );
      const longUriDocument = createMockDocument(
        "typescript",
        sourceText,
        "/test/a.ts.bak"
      );

      const originalGetConfiguration = ConfigurationManager.getConfiguration;
      const originalAnalyzeFile = MetricsAnalyzerFactory.analyzeFile;
      ConfigurationManager.getConfiguration = () => ({
        enabled: true,
        showCodeLens: true,
        warningThreshold: 10,
        errorThreshold: 15,
        excludePatterns: [],
      });
      let analyzeCallCount = 0;
      MetricsAnalyzerFactory.analyzeFile = (): UnifiedFunctionMetrics[] => {
        analyzeCallCount++;
        return [
          {
            name: "cached",
            complexity: 1,
            details: [],
            startLine: 0,
            endLine: 0,
            startColumn: 0,
            endColumn: sourceText.length,
          },
        ];
      };
      try {
        const initialShortLenses = await provider.provideCodeLenses(
          shortUriDocument,
          mockToken
        );
        const initialLongLenses = await provider.provideCodeLenses(
          longUriDocument,
          mockToken
        );
        assert.strictEqual(analyzeCallCount, 2);

        // Pruning the short URI must not evict the longer URI whose string starts with it.
        provider.pruneAnalysisCacheForDocument(shortUriDocument.uri.toString());

        const refreshedShortLenses = await provider.provideCodeLenses(
          shortUriDocument,
          mockToken
        );
        assert.strictEqual(analyzeCallCount, 3);
        assert.notStrictEqual(refreshedShortLenses, initialShortLenses);

        const cachedLongLenses = await provider.provideCodeLenses(
          longUriDocument,
          mockToken
        );
        assert.strictEqual(analyzeCallCount, 3);
        assert.strictEqual(cachedLongLenses, initialLongLenses);
      } finally {
        MetricsAnalyzerFactory.analyzeFile = originalAnalyzeFile;
        ConfigurationManager.getConfiguration = originalGetConfiguration;
      }
    });
    test("should keep only the latest version of an edited document cached", async () => {
      const sourceText = "function cached(value) { return value; }";
      const editedDocument = createMockDocument(
        "typescript",
        sourceText,
        "/test/edited.ts"
      );
      const otherDocument = createMockDocument(
        "typescript",
        sourceText,
        "/test/other.ts"
      );

      const originalGetConfiguration = ConfigurationManager.getConfiguration;
      const originalAnalyzeFile = MetricsAnalyzerFactory.analyzeFile;
      ConfigurationManager.getConfiguration = () => ({
        enabled: true,
        showCodeLens: true,
        warningThreshold: 10,
        errorThreshold: 15,
        excludePatterns: [],
      });
      let analyzeCallCount = 0;
      MetricsAnalyzerFactory.analyzeFile = (): UnifiedFunctionMetrics[] => {
        analyzeCallCount++;
        return [];
      };

      try {
        const otherLenses = await provider.provideCodeLenses(
          otherDocument,
          mockToken
        );

        // More edits than the analysis cache can hold (64 entries).
        for (let version = 1; version <= 100; version++) {
          await provider.provideCodeLenses(
            { ...editedDocument, version },
            mockToken
          );
        }
        assert.strictEqual(analyzeCallCount, 101);

        const cachedOtherLenses = await provider.provideCodeLenses(
          otherDocument,
          mockToken
        );
        assert.strictEqual(analyzeCallCount, 101);
        assert.strictEqual(cachedOtherLenses, otherLenses);
      } finally {
        MetricsAnalyzerFactory.analyzeFile = originalAnalyzeFile;
        ConfigurationManager.getConfiguration = originalGetConfiguration;
      }
    });

    test("should not prune cached entries for URIs that differ only by fragment", async () => {
      const sourceText = "function cached(value) { return value; }";
      const baseDocument = createMockDocument(
        "typescript",
        sourceText,
        "mem:/test/a.ts"
      );
      const fragmentDocument = createMockDocument(
        "typescript",
        sourceText,
        "mem:/test/a.ts#preview"
      );

      const originalGetConfiguration = ConfigurationManager.getConfiguration;
      const originalAnalyzeFile = MetricsAnalyzerFactory.analyzeFile;
      ConfigurationManager.getConfiguration = () => ({
        enabled: true,
        showCodeLens: true,
        warningThreshold: 10,
        errorThreshold: 15,
        excludePatterns: [],
      });
      let analyzeCallCount = 0;
      MetricsAnalyzerFactory.analyzeFile = (): UnifiedFunctionMetrics[] => {
        analyzeCallCount++;
        return [];
      };

      try {
        const fragmentLenses = await provider.provideCodeLenses(
          fragmentDocument,
          mockToken
        );
        await provider.provideCodeLenses(baseDocument, mockToken);
        assert.strictEqual(analyzeCallCount, 2);

        const cachedFragmentLenses = await provider.provideCodeLenses(
          fragmentDocument,
          mockToken
        );
        assert.strictEqual(analyzeCallCount, 2);
        assert.strictEqual(cachedFragmentLenses, fragmentLenses);
      } finally {
        MetricsAnalyzerFactory.analyzeFile = originalAnalyzeFile;
        ConfigurationManager.getConfiguration = originalGetConfiguration;
      }
    });
  });

  suite("Code Lens Resolution", () => {
    test("should return code lens as-is in resolveCodeLens", async () => {
      const mockCodeLens = new vscode.CodeLens(new vscode.Range(0, 0, 0, 0));
      mockCodeLens.command = {
        title: "Test Command",
        command: "test.command",
      };

      const result = provider.resolveCodeLens(mockCodeLens, mockToken);

      // Should return the same code lens (synchronous)
      assert.strictEqual(result, mockCodeLens);
    });
  });

  suite("Provider Refresh", () => {
    test("should trigger onDidChangeCodeLenses event when refresh is called", () => {
      let eventFired = false;

      const disposable = provider.onDidChangeCodeLenses(() => {
        eventFired = true;
      });

      provider.refresh();

      assert.strictEqual(eventFired, true);

      disposable.dispose();
    });

    test("should not notify listeners after provider is disposed", () => {
      let refreshCount = 0;

      provider.onDidChangeCodeLenses(() => {
        refreshCount++;
      });

      provider.refresh();
      assert.strictEqual(refreshCount, 1);

      provider.dispose();
      provider.refresh();

      assert.strictEqual(refreshCount, 1);
    });
  });

  suite("Provider Registration", () => {
    test("should dispose provider when registration bundle is disposed", () => {
      const originalGetSupportedLanguages =
        MetricsAnalyzerFactory.getSupportedLanguages;
      const originalRegisterCodeLensProvider =
        vscode.languages.registerCodeLensProvider;
      const originalOnConfigurationChanged =
        ConfigurationManager.onConfigurationChanged;
      const workspaceWithMutableCloseHandler = vscode.workspace as unknown as {
        onDidCloseTextDocument: typeof vscode.workspace.onDidCloseTextDocument;
      };
      const originalOnDidCloseTextDocument =
        workspaceWithMutableCloseHandler.onDidCloseTextDocument;
      const originalProviderDispose = MetricsCodeLensProvider.prototype.dispose;

      let providerDisposeCalls = 0;
      MetricsAnalyzerFactory.getSupportedLanguages = () => ["go"];
      vscode.languages.registerCodeLensProvider = () => ({
        dispose: () => {},
      });
      ConfigurationManager.onConfigurationChanged = () => ({
        dispose: () => {},
      });
      workspaceWithMutableCloseHandler.onDidCloseTextDocument = () => ({
        dispose: () => {},
      });
      MetricsCodeLensProvider.prototype.dispose = function (): void {
        providerDisposeCalls++;
      };

      try {
        const registration = registerCodeLensProvider();
        registration.dispose();

        assert.strictEqual(providerDisposeCalls, 1);
      } finally {
        MetricsCodeLensProvider.prototype.dispose = originalProviderDispose;
        workspaceWithMutableCloseHandler.onDidCloseTextDocument =
          originalOnDidCloseTextDocument;
        ConfigurationManager.onConfigurationChanged = originalOnConfigurationChanged;
        vscode.languages.registerCodeLensProvider = originalRegisterCodeLensProvider;
        MetricsAnalyzerFactory.getSupportedLanguages = originalGetSupportedLanguages;
      }
    });
  });

  // Helper functions for creating mock objects
  function createMockDocument(
    languageId: string,
    text: string,
    fsPath?: string
  ): vscode.TextDocument {
    const lines = text.split("\n");

    const offsetAt = (position: vscode.Position): number => {
      let offset = 0;
      for (let i = 0; i < position.line; i++) {
        offset += lines[i].length + 1; // +1 for newline
      }
      return offset + position.character;
    };

    // Create appropriate URI based on the fsPath
    let uri: vscode.Uri;
    if (fsPath && fsPath.includes(":")) {
      // Handle schemes like "git:/path/to/file.cs"
      uri = vscode.Uri.parse(fsPath);
    } else {
      // Default to file URI
      uri = vscode.Uri.file(fsPath || "/test/file.cs");
    }

    const mockDoc = {
      uri: uri,
      fileName: fsPath || "/test/file.cs",
      isUntitled: false,
      languageId: languageId,
      version: 1,
      isDirty: false,
      isClosed: false,
      save: async () => false,
      eol: vscode.EndOfLine.LF,
      encoding: "utf8",
      notebook: undefined,
      lineCount: lines.length,
      lineAt: ((lineOrPosition: number | vscode.Position) => {
        const lineNumber =
          typeof lineOrPosition === "number"
            ? lineOrPosition
            : lineOrPosition.line;
        const lineText = lines[lineNumber] || "";
        return {
          lineNumber,
          text: lineText,
          range: new vscode.Range(lineNumber, 0, lineNumber, lineText.length),
          rangeIncludingLineBreak: new vscode.Range(
            lineNumber,
            0,
            lineNumber + 1,
            0
          ),
          firstNonWhitespaceCharacterIndex: lineText.search(/\S/),
          isEmptyOrWhitespace: lineText.trim().length === 0,
        };
      }) as vscode.TextDocument["lineAt"],
      offsetAt,
      positionAt: (offset: number) => {
        let currentOffset = 0;
        for (let i = 0; i < lines.length; i++) {
          if (currentOffset + lines[i].length >= offset) {
            return new vscode.Position(i, offset - currentOffset);
          }
          currentOffset += lines[i].length + 1; // +1 for newline
        }
        return new vscode.Position(0, 0);
      },
      getText: (range?: vscode.Range) => {
        if (!range) {
          return text;
        }
        const startOffset = offsetAt(range.start);
        const endOffset = offsetAt(range.end);
        return text.substring(startOffset, endOffset);
      },
      getWordRangeAtPosition: (position: vscode.Position) =>
        new vscode.Range(position, position),
      validateRange: (range: vscode.Range) => range,
      validatePosition: (position: vscode.Position) => position,
    };

    return mockDoc as vscode.TextDocument;
  }

  function createMockConfiguration(
    values: Record<string, any>
  ): vscode.WorkspaceConfiguration {
    return {
      get: <T>(section: string, defaultValue?: T) => {
        return values[section] ?? defaultValue;
      },
      has: (section: string) => section in values,
      inspect: () => undefined,
      update: async () => {},
      readonly: false,
    } as vscode.WorkspaceConfiguration;
  }
});
