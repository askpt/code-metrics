/**
 * @fileoverview C# Cognitive Complexity Analyzer
 *
 * This module provides cognitive complexity analysis for C# source code using Tree-sitter.
 * It implements the cognitive complexity metric which measures how difficult code is to
 * understand, taking into account control flow, nesting, and other complexity factors.
 *
 * The analyzer uses the tree-sitter-c-sharp parser to build an Abstract Syntax Tree (AST)
 * and then traverses it to calculate complexity scores for each function/method.
 */

import Parser from "tree-sitter";
import CSharp from "tree-sitter-c-sharp";
import { isOutermostInSameOperatorChain, getBinaryLogicalOperator, findEnclosingTypeName, ComplexityAccumulator, parseSource } from "./complexityHelpers";

// Module-level singleton: parser initialization is expensive, so we reuse one instance per language.
const _parser = new Parser();
_parser.setLanguage(CSharp);

// Regex patterns used by the ERROR-node/malformed-declaration heuristics below are hoisted to
// module scope to avoid recompiling them on every invocation of those heuristics.
const IF_KEYWORD_REGEX = /\bif\s*\(/;
const WHILE_KEYWORD_REGEX = /\bwhile\s*\(/;
const FOR_KEYWORD_REGEX = /\bfor\s*\(/;
const FOREACH_KEYWORD_REGEX = /\bforeach\s*\(/;
const LOGICAL_OPERATOR_REGEX = /&&|\|\|/;
const LOGICAL_OPERATOR_GLOBAL_REGEX = /&&|\|\|/g;
const TERNARY_OPERATOR_REGEX = /\?[^?]*:/;
const QUESTION_MARK_REGEX = /\?/;
const TRY_KEYWORD_REGEX = /\btry\s*\{/;
const CATCH_KEYWORD_REGEX = /\bcatch\s*\(/;
const MALFORMED_TERNARY_REGEX = /\w+\s*\?\s*[^?]+\s*:\s*[^:;]+/;

/**
 * Represents a single complexity detail for a specific C# code construct.
 * Each detail contributes to the overall cognitive complexity of a function.
 */
interface CSharpMetricsDetail {
  /** The complexity increment this detail adds to the total complexity */
  increment: number;
  /** Human-readable explanation of why this construct increases complexity */
  reason: string;
  /** Line number where this complexity-contributing construct is located (0-based) */
  line: number;
  /** Column number where this complexity-contributing construct starts (0-based) */
  column: number;
  /** Current nesting level of this construct (0 for top-level) */
  nesting: number;
}

/**
 * Represents the complete cognitive complexity analysis results for a single C# function or method.
 * Includes the overall complexity score and detailed breakdown of contributing factors.
 */
interface CSharpFunctionMetrics {
  /** The name or identifier of the function/method */
  name: string;
  /** The total cognitive complexity score for this function */
  complexity: number;
  /** Array of individual complexity details that contribute to the total score */
  details: CSharpMetricsDetail[];
  /** Line number where the function definition starts (0-based) */
  startLine: number;
  /** Line number where the function definition ends (0-based) */
  endLine: number;
  /** Column number where the function definition starts (0-based) */
  startColumn: number;
  /** Column number where the function definition ends (0-based) */
  endColumn: number;
}

/**
 * Cognitive Complexity Analyzer for C# source code.
 *
 * This class implements cognitive complexity analysis specifically for C# code.
 * Cognitive complexity is a metric that measures how difficult code is to understand,
 * taking into account factors like:
 * - Control flow statements (if, while, for, switch)
 * - Nesting levels
 * - Exception handling (try-catch)
 * - Logical operators (&&, ||)
 * - Lambda expressions and anonymous methods
 *
 * The analyzer uses Tree-sitter for parsing and provides detailed analysis
 * including the exact location and reason for each complexity increment.
 *
 * @example
 * ```typescript
 * const analyzer = new CSharpCognitiveComplexityAnalyzer();
 * const results = analyzer.analyzeFunctions(csharpSourceCode);
 * console.log(`Function ${results[0].name} has complexity ${results[0].complexity}`);
 * ```
 */
export class CSharpMetricsAnalyzer {
  /** Node types that represent type declarations (class, struct, interface, record, enum). */
  private static readonly TYPE_DECLARATION_TYPES: ReadonlySet<string> = new Set([
    "class_declaration",
    "struct_declaration",
    "interface_declaration",
    "record_declaration",
    "enum_declaration",
  ]);

  /** Node types that represent function/method declarations — used for O(1) type checks during traversal. */
  private static readonly FUNCTION_DECLARATION_TYPES: ReadonlySet<string> = new Set([
    "method_declaration",
    "constructor_declaration",
    "destructor_declaration",
    "operator_declaration",
    "conversion_operator_declaration",
    "accessor_declaration",
    "local_function_statement",
  ]);

  /** Node types that increase the nesting level for cognitive complexity analysis. */
  private static readonly NESTING_TYPES: ReadonlySet<string> = new Set([
    "if_statement",
    "while_statement",
    "for_statement",
    "foreach_statement",
    "switch_statement",
    "switch_expression",
    "try_statement",
    "catch_clause",
    "lambda_expression",
    "anonymous_method_expression",
  ]);

  /** Preprocessor directive node types — used for O(1) type checks during traversal instead of a `startsWith("preproc_")` scan. */
  private static readonly PREPROC_TYPES: ReadonlySet<string> = new Set([
    "preproc_if",
    "preproc_elif",
    "preproc_else",
    "preproc_define",
    "preproc_undef",
    "preproc_region",
    "preproc_endregion",
    "preproc_pragma",
    "preproc_nullable",
    "preproc_line",
    "preproc_warning",
    "preproc_error",
    "preproc_arg",
  ]);

  /** Depth of preprocessor block nesting (preproc_if / preproc_else etc.) during traversal */
  private preprocessorDepth = 0;
  /** Accumulates nesting level, running complexity total, and details for the current function */
  private acc = new ComplexityAccumulator();

  /**
   * Caches the { increment, reason } pair computed by the ERROR-node / malformed-declaration
   * heuristics, keyed by the node they were computed for. `visit()` always calls
   * getComplexityIncrement() immediately followed by getComplexityReason() for the same node,
   * so caching here avoids re-extracting the node's source substring and re-running the same
   * regex tests a second time just to pick a reason string.
   */
  private heuristicReasonCache?: { node: Parser.SyntaxNode; reason: string };
  /** The source code text being analyzed */
  private sourceText: string;
  /** Tree-sitter parser instance configured for C# */
  private parser: Parser;

  /**
   * Creates a new instance of the C# cognitive complexity analyzer.
   * Initializes the Tree-sitter parser with the C# language grammar.
   */
  constructor() {
    this.parser = _parser;
    this.sourceText = "";
  }

  /**
   * Analyzes all functions in the provided C# source code.
   *
   * This method parses the source code and identifies all function-like constructs
   * (methods, constructors, destructors, operators, etc.) and calculates their
   * cognitive complexity scores.
   *
   * @param sourceText - The complete C# source code to analyze
   * @returns An array of complexity analysis results, one for each function found
   *
   * @example
   * ```typescript
   * const sourceCode = `
   * public class Calculator {
   *   public int Add(int a, int b) {
   *     if (a < 0 || b < 0) {
   *       throw new ArgumentException("Negative numbers not allowed");
   *     }
   *     return a + b;
   *   }
   * }`;
   * const results = analyzer.analyzeFunctions(sourceCode);
   * // results[0].complexity would be 2 (if statement + logical OR)
   * ```
   */
  public analyzeFunctions(sourceText: string): CSharpFunctionMetrics[] {
    this.sourceText = sourceText;
    this.heuristicReasonCache = undefined;
    try {
      const tree = parseSource(this.parser, sourceText);
      const functions: CSharpFunctionMetrics[] = [];

      const visit = (node: Parser.SyntaxNode) => {
        if (this.isFunctionDeclaration(node)) {
          const result = this.analyzeFunction(node);
          if (result) {
            functions.push(result);
          }
        }

        // Continue traversing child nodes
        for (let i = 0; i < node.childCount; i++) {
          const child = node.child(i)!;
          visit(child);
        }
      };

      visit(tree.rootNode);
      return functions;
    } finally {
      this.heuristicReasonCache = undefined;
    }
  }

  /**
   * Determines if a syntax node represents a function declaration.
   *
   * Checks for various C# function-like constructs including:
   * - Regular methods
   * - Constructors and destructors
   * - Operators and conversion operators
   * - Property accessors (get/set)
   * - Local functions
   *
   * @param node - The syntax node to check
   * @returns True if the node represents a function declaration
   */
  private isFunctionDeclaration(node: Parser.SyntaxNode): boolean {
    return CSharpMetricsAnalyzer.FUNCTION_DECLARATION_TYPES.has(node.type);
  }

  /**
   * Analyzes the cognitive complexity of a single function.
   *
   * This method resets the analyzer state and processes the given function
   * node to calculate its cognitive complexity. It extracts the function name,
   * finds the function body, and recursively analyzes all statements within.
   *
   * @param node - The syntax node representing the function declaration
   * @returns Complexity analysis result or null if the function has no body (e.g., abstract methods)
   */
  private analyzeFunction(
    node: Parser.SyntaxNode
  ): CSharpFunctionMetrics | null {
    // Find the function body first — abstract/interface methods have no body and can be
    // skipped without the cost of name resolution or state reset.
    const body = this.getFunctionBody(node);
    if (!body) {
      return null; // Abstract method or interface method
    }

    // Reset state for new function
    this.preprocessorDepth = 0;
    this.acc.reset();

    // Resolve the qualified name only after confirming the body exists
    const functionName = this.getFunctionName(node);

    // Analyze the function body
    this.visit(body);

    return {
      name: functionName,
      complexity: this.acc.complexity,
      details: this.acc.details,
      startLine: node.startPosition.row,
      endLine: node.endPosition.row,
      startColumn: node.startPosition.column,
      endColumn: node.endPosition.column,
    };
  }

  /**
   * Returns the name of the nearest enclosing type declaration (class, struct,
   * interface, record, or enum) for the given node, or `null` if no enclosing
   * type exists (e.g. top-level local functions).
   *
   * @param node - The syntax node to start searching from
   * @returns The enclosing type name, or null if none found
   */
  private getEnclosingTypeName(node: Parser.SyntaxNode): string | null {
    return findEnclosingTypeName(node, CSharpMetricsAnalyzer.TYPE_DECLARATION_TYPES, this.sourceText);
  }

  /**
   * Extracts the qualified function name from a function declaration node.
   *
   * Produces names in the format `EnclosingType.MethodName` for methods and
   * accessors inside a type declaration (consistent with Go, Java, and Python
   * analyzers), and bare names for local functions that have no enclosing type.
   *
   * Special cases:
   * - Constructors: `EnclosingType (constructor)`
   * - Destructors: `~EnclosingType`
   * - Local functions without an enclosing type: bare method name
   *
   * @param node - The function declaration syntax node
   * @returns The qualified function name as a string
   */
  private getFunctionName(node: Parser.SyntaxNode): string {
    if (node.type === "constructor_declaration") {
      // Use the constructor's own "name" field (always equals the class name in C#).
      const nameNode = node.childForFieldName("name");
      const ctorName = nameNode
        ? this.sourceText.substring(nameNode.startIndex, nameNode.endIndex)
        : "<constructor>";
      return `${ctorName} (constructor)`;
    }

    if (node.type === "destructor_declaration") {
      const nameNode = node.childForFieldName("name");
      const dtorName = nameNode
        ? this.sourceText.substring(nameNode.startIndex, nameNode.endIndex)
        : "<destructor>";
      return `~${dtorName}`;
    }

    if (node.type === "operator_declaration") {
      // tree-sitter-c-sharp exposes an "operator" field that points directly to the
      // operator symbol token (e.g. +, -, ==), so O(1) field access replaces the
      // previous O(n) linear scan over children.
      const operatorNode = node.childForFieldName("operator");
      if (operatorNode) {
        const symbol = this.sourceText.substring(operatorNode.startIndex, operatorNode.endIndex);
        const enclosingType = this.getEnclosingTypeName(node);
        return enclosingType ? `${enclosingType}.operator${symbol}` : `operator${symbol}`;
      }
    }

    if (node.type === "conversion_operator_declaration") {
      // tree-sitter-c-sharp exposes a "type" field that points directly to the conversion
      // target type, replacing a previous O(n) linear scan over children.
      // The implicit/explicit keyword is not a named field; it appears somewhere after
      // the modifier nodes (public, static, etc.). Scan all children with direct index
      // access to avoid the array allocation from node.children, breaking early when found.
      let kind = "explicit";
      for (let i = 0; i < node.childCount; i++) {
        const c = node.child(i);
        if (c?.type === "implicit" || c?.type === "explicit") {
          kind = c.type;
          break;
        }
      }
      const typeNode = node.childForFieldName("type");
      if (typeNode) {
        const targetType = this.sourceText.substring(typeNode.startIndex, typeNode.endIndex);
        const enclosingType = this.getEnclosingTypeName(node);
        return enclosingType
          ? `${enclosingType}.${kind} operator ${targetType}`
          : `${kind} operator ${targetType}`;
      }
    }

    // For regular methods, accessors, and local functions: use the "name" field when
    // available, falling back to a scan of child nodes for an identifier token.
    // Use direct child(i) access (O(1) per child) rather than node.children.find(...)
    // to avoid the array allocation that node.children creates on each call.
    let nameNode = node.childForFieldName("name");
    if (!nameNode) {
      for (let i = 0; i < node.childCount; i++) {
        const c = node.child(i);
        if (c?.type === "identifier") { nameNode = c; break; }
      }
    }
    const methodName = nameNode
      ? this.sourceText.substring(nameNode.startIndex, nameNode.endIndex)
      : "<anonymous>";

    // Qualify with the enclosing type name. For methods, accessors, and local
    // functions, getEnclosingTypeName() walks up the ancestor chain and returns
    // the nearest enclosing type (class, struct, etc.), so all of these will
    // produce a qualified name.
    const enclosingType = this.getEnclosingTypeName(node);
    return enclosingType ? `${enclosingType}.${methodName}` : methodName;
  }

  /**
   * Finds the function body within a function declaration node.
   *
   * Looks for either a block statement (traditional method body) or
   * an arrow expression clause (expression-bodied method). When preprocessor
   * directives are present, the body might be separated from the method signature,
   * so we also search sibling nodes for potential method bodies.
   *
   * @param node - The function declaration syntax node
   * @returns The body node or null if no body is found (abstract/interface methods)
   */
  private getFunctionBody(node: Parser.SyntaxNode): Parser.SyntaxNode | null {
    // O(1) field lookup — tree-sitter-c-sharp exposes "body" for all function-like node types.
    const directBody = node.childForFieldName("body");

    if (directBody) {
      return directBody;
    }

    // If no body found in children, the method might be split by preprocessor directives
    // Check if this method ends with a semicolon (indicating it's incomplete due to preprocessing)
    const lastChild = node.child(node.childCount - 1);
    if (lastChild && lastChild.type === ";") {
      // This looks like a method signature split by preprocessor - try to find body in siblings.
      // Use nextSibling traversal (O(1) per step) instead of indexOf + index loop (O(n) scan).
      let sibling = node.nextSibling;
      while (sibling) {
        // If we find a preproc_if, look inside it for method body content
        if (sibling.type === "preproc_if") {
          // Create a synthetic body by analyzing the content within the preprocessor block
          return this.createSyntheticBodyFromPreprocessor(sibling);
        }

        if (
          this.isFunctionDeclaration(sibling) ||
          CSharpMetricsAnalyzer.TYPE_DECLARATION_TYPES.has(sibling.type)
        ) {
          break;
        }
        sibling = sibling.nextSibling;
      }
    }

    return null;
  }

  /**
   * Creates a synthetic function body node by analyzing content within preprocessor blocks.
   * This handles cases where method bodies are fragmented by #if/#else/#endif blocks.
   *
   * @param preprocessorNode - The preprocessor directive node to analyze
   * @returns A synthetic body node that can be analyzed for complexity
   */
  private createSyntheticBodyFromPreprocessor(
    preprocessorNode: Parser.SyntaxNode
  ): Parser.SyntaxNode {
    // Return the preprocessor node itself - we'll handle the complexity analysis
    // by looking at all nodes within it during the visit process
    return preprocessorNode;
  }

  /**
   * Recursively visits all nodes in the syntax tree to analyze complexity.
   *
   * This method traverses the AST and calls checkComplexity for each node
   * to determine if it contributes to the cognitive complexity score.
   * It skips nested function declarations to avoid double-counting.
   *
   * @param node - The current syntax node being visited
   * @param skipSelfIncrement - When true, skips this node's own structural increment
   * (used for else-if nodes that are already counted by the parent if_statement).
   * @param skipNestingIncrement - When true, keeps traversal at the current nesting level
   * (used for else-if nodes whose structural nesting was already accounted for by the parent).
   */
  private visit(
    node: Parser.SyntaxNode,
    skipSelfIncrement = false,
    skipNestingIncrement = false
  ): void {
    const increment =
      skipSelfIncrement && node.type === "if_statement"
        ? 0
        : this.getComplexityIncrement(node);
    if (increment > 0) {
      this.acc.addDetail(
        increment,
        this.getComplexityReason(node),
        node.startPosition.row,
        node.startPosition.column
      );
    }

    // Compute elseBranchNode once for if_statement nodes and reuse it during child traversal.
    const elseBranchNode =
      node.type === "if_statement" ? this.getElseBranchNode(node) : null;

    // Conditionally bump nesting, iterate children once, then restore.
    // When nesting, if_statement's else branch skips the inner if's own increment
    // to avoid double-counting (the else-clause +1 already accounts for it).
    const nests = !skipNestingIncrement && this.increasesNesting(node);
    const isPreproc = CSharpMetricsAnalyzer.PREPROC_TYPES.has(node.type);
    if (nests) { this.acc.nesting++; }
    if (isPreproc) { this.preprocessorDepth++; }
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i)!;
      if (!this.isFunctionDeclaration(child)) {
        if (elseBranchNode !== null && child === elseBranchNode) {
          this.visitElseBranch(child);
        } else {
          this.visit(child);
        }
      }
    }
    if (nests) { this.acc.nesting--; }
    if (isPreproc) { this.preprocessorDepth--; }
  }

  /**
   * Visits the alternative branch of a C# `if_statement` (the else / else-if part).
   *
   * The branch itself is exposed by tree-sitter via the `alternative` field. For
   * `else if`, we record the flat +1 at the `else` keyword, then traverse the nested
   * `if_statement` without adding a second structural increment or nesting level.
   */
  private visitElseBranch(elseBranchNode: Parser.SyntaxNode): void {
    const elseToken = this.getElseKeywordNode(elseBranchNode);
    const detailNode = elseToken ?? elseBranchNode;
    const reason = elseBranchNode.type === "if_statement" ? "else if clause" : "else clause";
    this.acc.addDetail(1, reason, detailNode.startPosition.row, detailNode.startPosition.column);

    if (elseBranchNode.type === "if_statement") {
      this.visit(elseBranchNode, true, true);
    } else {
      this.visit(elseBranchNode);
    }
  }

  /**
   * Returns the optional else branch node for an if_statement using the grammar field,
   * which remains correct even when comments or other extras appear between `else` and
   * the branch itself.
   */
  private getElseBranchNode(node: Parser.SyntaxNode): Parser.SyntaxNode | null {
    return node.childForFieldName("alternative");
  }

  /**
   * Finds the `else` keyword immediately preceding an alternative branch.
   *
   * Walking sibling links avoids brittle positional child lookups and still handles
   * comments or preprocessor extras between `else` and the branch node.
   */
  private getElseKeywordNode(elseBranchNode: Parser.SyntaxNode): Parser.SyntaxNode | null {
    let sibling = elseBranchNode.previousSibling;
    while (sibling !== null) {
      if (sibling.type === "else") {
        return sibling;
      }
      sibling = sibling.previousSibling;
    }
    return null;
  }

  /**
   * Calculates the complexity increment for a specific syntax node type.
   *
   * Based on cognitive complexity rules:
   * - Control flow statements (if, while, for, switch): +1 + nesting level
   * - Exception handling (try, catch): +1 + nesting level
   * - Logical operators (&&, ||): +1 flat (no nesting penalty), deduplicated per chain
   * - Conditional expressions (ternary): +1 flat
   * - Nested constructs (lambdas in loops): +1 + nesting level
   * - Jump statements in nested contexts: +1 flat
   *
   * @param node - The syntax node to evaluate
   * @returns The complexity increment (0 or positive integer)
   */
  private getComplexityIncrement(node: Parser.SyntaxNode): number {
    switch (node.type) {
      // Control flow statements (structural: +1 + nesting level)
      case "if_statement":
      case "while_statement":
      case "for_statement":
      case "foreach_statement":
      case "switch_statement":
      case "switch_expression":
        return 1 + this.acc.nesting;

      // Exception handling (structural: +1 + nesting level)
      case "try_statement":
      case "catch_clause":
        return 1 + this.acc.nesting;

      // Logical operators (+1 per distinct same-operator sequence, flat — no nesting penalty)
      case "binary_expression": {
        const operator = getBinaryLogicalOperator(node);
        if (operator === "&&" || operator === "||") {
          // Only count the outermost node in a same-operator chain.
          // e.g. `a && b && c` has two binary_expressions for &&, but counts once.
          if (
            isOutermostInSameOperatorChain(node, operator, "binary_expression", getBinaryLogicalOperator)
          ) {
            return 1;
          }
          return 0; // inner node of a same-operator chain — already counted by parent
        }
        return 0;
      }

      // Conditional expressions (flat +1)
      case "conditional_expression":
        return 1;

      // Lambda expressions and anonymous methods (nested: +1 + nesting level when inside any other construct)
      case "lambda_expression":
      case "anonymous_method_expression":
        return this.acc.nesting > 0 ? 1 + this.acc.nesting : 0;

      // Continue and break in nested structures (flat +1)
      case "continue_statement":
      case "break_statement":
        return this.acc.nesting > 0 ? 1 : 0;

      // Goto statements (flat +1)
      case "goto_statement":
        return 1;

      // Handle ERROR nodes that might contain complexity patterns due to preprocessor issues
      case "ERROR":
        return this.getComplexityFromErrorNode(node);

      // Handle malformed field declarations that might contain complexity patterns
      // This can happen when preprocessor directives cause ternary operators to be
      // misinterpreted as field declarations
      case "field_declaration":
      case "variable_declaration":
        return this.getComplexityFromMalformedDeclaration(node);

      default:
        return 0;
    }
  }

  /**
   * Analyzes ERROR nodes for complexity patterns that may have been fragmented by preprocessor directives.
   * This is a heuristic approach to handle cases where tree-sitter cannot parse the code properly
   * due to preprocessor directives splitting method bodies.
   *
   * @param errorNode - The ERROR syntax node to analyze
   * @returns The complexity increment found within the error node
   */
  private getComplexityFromErrorNode(errorNode: Parser.SyntaxNode): number {
    const text = this.sourceText.substring(
      errorNode.startIndex,
      errorNode.endIndex
    );
    let complexity = 0;
    // The first pattern that matches determines the human-readable reason string returned by
    // getComplexityReasonFromErrorNode(). Computed here (single substring + regex pass) and
    // cached so the reason lookup that immediately follows in visit() doesn't redo this work.
    let reason: string | undefined;

    // Look for common complexity patterns in the text
    // Note: This is a heuristic approach and may not catch all cases

    // Look for if keywords that might indicate control flow
    if (IF_KEYWORD_REGEX.test(text)) {
      complexity += 1;
      reason ??= "if statement (in preprocessor block)";
    }

    // Look for while loops
    if (WHILE_KEYWORD_REGEX.test(text)) {
      complexity += 1;
      reason ??= "while loop (in preprocessor block)";
    }

    // Look for for loops
    if (FOR_KEYWORD_REGEX.test(text)) {
      complexity += 1;
      reason ??= "for loop (in preprocessor block)";
    }

    // Look for foreach loops
    if (FOREACH_KEYWORD_REGEX.test(text)) {
      complexity += 1;
      reason ??= "foreach loop (in preprocessor block)";
    }

    // Look for logical operators - be more precise about detection
    const logicalOpMatches = text.match(LOGICAL_OPERATOR_GLOBAL_REGEX);
    if (logicalOpMatches) {
      complexity += logicalOpMatches.length;
      reason ??= "logical operator (in preprocessor block)";
    }

    // Look for ternary operators - check for fragments too
    // Handle both complete ternary and fragmented ternary parts
    if (
      TERNARY_OPERATOR_REGEX.test(text) ||
      (QUESTION_MARK_REGEX.test(text) && this.hasMatchingColonInSiblings(errorNode))
    ) {
      complexity += 1;
      reason ??= "ternary operator (in preprocessor block)";
    }

    // Look for try-catch blocks
    if (TRY_KEYWORD_REGEX.test(text)) {
      complexity += 1;
      reason ??= "try statement (in preprocessor block)";
    }
    if (CATCH_KEYWORD_REGEX.test(text)) {
      complexity += 1;
      reason ??= "catch clause (in preprocessor block)";
    }

    if (reason !== undefined) {
      this.heuristicReasonCache = { node: errorNode, reason };
    }

    return complexity;
  }

  /**
   * Checks if there are matching colon tokens in sibling nodes to complete a ternary operator.
   * This handles cases where the ternary operator is split across multiple ERROR nodes.
   *
   * @param errorNode - The ERROR node that contains a question mark
   * @returns True if a matching colon is found in nearby nodes
   */
  private hasMatchingColonInSiblings(errorNode: Parser.SyntaxNode): boolean {
    if (!errorNode.parent) {
      return false;
    }

    // Walk up to 2 next siblings using O(1) nextSibling traversal (avoids the previous
    // O(n) indexOf scan over parent.children).
    let sibling = errorNode.nextSibling;
    for (let steps = 0; sibling && steps < 2; steps++, sibling = sibling.nextSibling) {
      const siblingText = this.sourceText.substring(
        sibling.startIndex,
        sibling.endIndex
      );
      if (siblingText.includes(":") && !siblingText.includes("::")) {
        return true;
      }
    }

    return false;
  }

  /**
   * Analyzes malformed field/variable declarations for complexity patterns.
   * This handles cases where preprocessor directives cause ternary operators or other
   * complexity patterns to be misinterpreted as variable declarations.
   *
   * @param declarationNode - The field_declaration or variable_declaration node to analyze
   * @returns The complexity increment found within the declaration
   */
  private getComplexityFromMalformedDeclaration(
    declarationNode: Parser.SyntaxNode
  ): number {
    // Only analyze declarations that are likely misinterpreted due to preprocessor issues
    // We check if this declaration is inside a preprocessor block and contains complexity patterns
    if (!this.isInPreprocessorBlock(declarationNode)) {
      return 0; // Normal field declarations don't contribute to complexity
    }

    const text = this.sourceText.substring(
      declarationNode.startIndex,
      declarationNode.endIndex
    );
    let complexity = 0;
    let reason: string | undefined;

    // Look for ternary operators that got misinterpreted as declarations
    // Pattern: identifier ? value : value
    if (MALFORMED_TERNARY_REGEX.test(text)) {
      complexity += 1;
      reason ??= "ternary operator (in preprocessor block)";
    }

    // Look for logical operators
    const logicalOpMatches = text.match(LOGICAL_OPERATOR_GLOBAL_REGEX);
    if (logicalOpMatches) {
      complexity += logicalOpMatches.length;
      reason ??= "logical operator (in preprocessor block)";
    }

    if (reason !== undefined) {
      this.heuristicReasonCache = { node: declarationNode, reason };
    }

    return complexity;
  }

  /**
   * Checks if the current traversal position is within a preprocessor block.
   *
   * Uses the `preprocessorDepth` counter maintained by `visit()` for O(1) lookup,
   * replacing the previous O(AST-depth) ancestor walk.
   *
   * @param _node - Unused; kept for signature compatibility with call sites
   * @returns True if currently inside a preprocessor directive block
   */
  private isInPreprocessorBlock(_node: Parser.SyntaxNode): boolean {
    return this.preprocessorDepth > 0;
  }

  /**
   * Generates a human-readable reason for complexity found in ERROR nodes.
   *
   * @param errorNode - The ERROR syntax node to analyze
   * @returns A descriptive string explaining the complexity increment
   */
  private getComplexityReasonFromErrorNode(
    errorNode: Parser.SyntaxNode
  ): string {
    // Fast path: getComplexityFromErrorNode() already computed the reason for this exact node
    // as part of the increment calculation immediately preceding this call in visit().
    if (this.heuristicReasonCache?.node === errorNode) {
      return this.heuristicReasonCache.reason;
    }

    // Unreachable in practice: getComplexityFromErrorNode() always populates
    // heuristicReasonCache whenever it returns a positive increment, and visit() only calls
    // getComplexityReason() when the increment is positive. Kept as a defensive fallback in
    // case this method is ever invoked independently of getComplexityFromErrorNode().
    /* c8 ignore start */
    const text = this.sourceText.substring(
      errorNode.startIndex,
      errorNode.endIndex
    );

    // Try to identify what type of complexity pattern was found
    if (IF_KEYWORD_REGEX.test(text)) {
      return "if statement (in preprocessor block)";
    }
    if (WHILE_KEYWORD_REGEX.test(text)) {
      return "while loop (in preprocessor block)";
    }
    if (FOR_KEYWORD_REGEX.test(text)) {
      return "for loop (in preprocessor block)";
    }
    if (FOREACH_KEYWORD_REGEX.test(text)) {
      return "foreach loop (in preprocessor block)";
    }
    if (LOGICAL_OPERATOR_REGEX.test(text)) {
      return "logical operator (in preprocessor block)";
    }
    if (
      TERNARY_OPERATOR_REGEX.test(text) ||
      (QUESTION_MARK_REGEX.test(text) && this.hasMatchingColonInSiblings(errorNode))
    ) {
      return "ternary operator (in preprocessor block)";
    }
    if (TRY_KEYWORD_REGEX.test(text)) {
      return "try statement (in preprocessor block)";
    }
    if (CATCH_KEYWORD_REGEX.test(text)) {
      return "catch clause (in preprocessor block)";
    }

    return "complexity pattern (in preprocessor block)";
    /* c8 ignore stop */
  }

  /**
   * Generates a human-readable reason for complexity found in malformed declarations.
   *
   * @param declarationNode - The field_declaration or variable_declaration node to analyze
   * @returns A descriptive string explaining the complexity increment
   */
  private getComplexityReasonFromMalformedDeclaration(
    declarationNode: Parser.SyntaxNode
  ): string {
    // Fast path: getComplexityFromMalformedDeclaration() already computed the reason for this
    // exact node as part of the increment calculation immediately preceding this call in visit().
    if (this.heuristicReasonCache?.node === declarationNode) {
      return this.heuristicReasonCache.reason;
    }

    // Unreachable in practice: getComplexityFromMalformedDeclaration() always populates
    // heuristicReasonCache whenever it returns a positive increment, and visit() only calls
    // getComplexityReason() when the increment is positive. Kept as a defensive fallback in
    // case this method is ever invoked independently of getComplexityFromMalformedDeclaration().
    /* c8 ignore start */
    if (!this.isInPreprocessorBlock(declarationNode)) {
      return "complexity in declaration"; // Fallback
    }

    const text = this.sourceText.substring(
      declarationNode.startIndex,
      declarationNode.endIndex
    );

    // Try to identify what type of complexity pattern was found
    if (MALFORMED_TERNARY_REGEX.test(text)) {
      return "ternary operator (in preprocessor block)";
    }
    if (LOGICAL_OPERATOR_REGEX.test(text)) {
      return "logical operator (in preprocessor block)";
    }

    return "complexity pattern in declaration (preprocessor block)";
    /* c8 ignore stop */
  }

  /**
   * Generates a human-readable reason for why a syntax node increases complexity.
   *
   * Provides descriptive text explaining the complexity contribution,
   * which is useful for developers to understand what makes their code complex.
   *
   * @param node - The syntax node that contributes to complexity
   * @returns A descriptive string explaining the complexity increment
   */
  private getComplexityReason(node: Parser.SyntaxNode): string {
    switch (node.type) {
      case "if_statement":
        return "if statement";
      case "while_statement":
        return "while loop";
      case "for_statement":
        return "for loop";
      case "foreach_statement":
        return "foreach loop";
      case "switch_statement":
        return "switch statement";
      case "switch_expression":
        return "switch expression";
      case "try_statement":
        return "try statement";
      case "catch_clause":
        return "catch clause";
      case "binary_expression": {
        const operator = getBinaryLogicalOperator(node);
        return `binary ${operator} operator`;
      }
      case "conditional_expression":
        return "ternary operator";
      case "lambda_expression":
        return "lambda expression (nested)";
      case "anonymous_method_expression":
        return "anonymous method (nested)";
      case "continue_statement":
        return "continue statement (nested)";
      case "break_statement":
        return "break statement (nested)";
      case "goto_statement":
        return "goto statement";
      case "ERROR":
        return this.getComplexityReasonFromErrorNode(node);
      case "field_declaration":
      case "variable_declaration":
        return this.getComplexityReasonFromMalformedDeclaration(node);
      default:
        // Unreachable: this switch mirrors getComplexityIncrement()'s node types, which
        // never returns >0 for a type not also handled above.
        /* c8 ignore next */
        return "unknown complexity source";
    }
  }

  /**
   * Determines if a syntax node increases the nesting level.
   *
   * Identifies constructs that create a new scope or nesting level,
   * which affects the complexity calculation for nested elements.
   *
   * @param node - The syntax node to check
   * @returns True if the node increases nesting level
   */
  private increasesNesting(node: Parser.SyntaxNode): boolean {
    return CSharpMetricsAnalyzer.NESTING_TYPES.has(node.type);
  }

  /**
   * Static factory method to analyze C# source code.
   *
   * Creates a new analyzer instance and runs the analysis on the provided source code.
   * This is a convenience method for one-time analysis without manually managing
   * analyzer instances.
   *
   * @param sourceText - The complete C# source code to analyze
   * @returns An array of complexity analysis results for all functions found
   *
   * @example
   * ```typescript
   * const results = CSharpCognitiveComplexityAnalyzer.analyzeFile(csharpCode);
   * results.forEach(func => {
   *   console.log(`${func.name}: ${func.complexity}`);
   * });
   * ```
   */
  public static analyzeFile(sourceText: string): CSharpFunctionMetrics[] {
    return _analyzerInstance.analyzeFunctions(sourceText);
  }
}

// Module-level singleton: avoids object allocation on every analyzeFile() call.
// CSharpMetricsAnalyzer resets its mutable state at the start of each top-level
// function analysis (save/restore pattern), so the singleton is safe to reuse.
const _analyzerInstance = new CSharpMetricsAnalyzer();
