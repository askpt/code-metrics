---
applyTo: "src/metricsAnalyzer/**/*.ts"
---

# Cognitive Complexity analyzers

Scoring follows the SonarSource specification, plus the conventions below. All languages (C#, Go, Java, JavaScript, TypeScript, Python, Rust) must score the same construct the same way.

## Increments

| Construct | Increment | Raises nesting for its body |
|-----------|-----------|-----------------------------|
| `if`, loops, `switch`/`match` (the statement, not each case), `catch`/`except` | `1 + nesting` | yes |
| `else if`/`elif`, `else` | flat `+1` | shares the level of its `if` |
| Ternary or conditional expression | flat `+1` | no |
| Run of the same boolean operator | flat `+1` per run | no |
| `goto`, labeled `break`, labeled `continue` | flat `+1` | no |
| Unlabeled `break`/`continue`, `finally`, recursion | none | no |

`a && b && c` counts once. `a && b || c` counts twice.

## Flag as a bug

- `1 + nesting` on a construct that the table lists as flat.
- A flat `1` on a construct that the table lists as `1 + nesting`. In Rust this is correct: `visit()` adds the nesting penalty.
- An `else if` body that raises nesting a second time.
- A boolean operator that is counted without `isOutermostInSameOperatorChain`.
- In C#, Go and JavaScript/TypeScript: a new nesting construct added to only one of `getComplexityIncrement` and `NESTING_TYPES`. These two lists are independent.
- In Java and Python: a node type added to `NESTING_TYPES` that should not score. Membership also adds `1 + nesting`.
- In Rust: a new flat construct that is missing from `FLAT_TYPES`.

## Deliberate conventions, do not flag

- A lambda, closure or function literal inside another construct scores `1 + nesting`.
- At nesting 0, a lambda scores `+1` in Java and JavaScript/TypeScript, and nothing in the other languages.
- Go `recover()` scores a flat `+1`, as the equivalent of `catch`.
- C# `try` scores `1 + nesting` and raises nesting, so its `catch` is one level deeper.
- JavaScript/TypeScript `??` counts as a boolean operator.
- C# scans `ERROR` nodes with regular expressions to find complexity hidden by preprocessor directives.

## Consistency between languages

- When a change makes one analyzer score a construct differently from the others, flag it.
- When a change fixes one analyzer and the others still have the old bug, name them as a follow-up. Do not ask for the fix in the same PR.

## Tests

- A scoring change needs a test in `src/unit/unit.test.ts` that asserts the exact total and the `details` reasons. A test only in `src/test/` does not count toward coverage.
- Reason strings such as `"else if clause"` are part of the contract. Renaming one is a behavior change.
- Flag a changed expected total when the PR does not explain it with the specification.

```ts
// Good: pins the total and the reasons
assert.strictEqual(results[0].complexity, 4, "for(1) + for(2) + labeled break(1)");
assert.deepStrictEqual(
  results[0].details.map((d) => d.reason),
  ["for loop", "for loop", "labeled break statement"]
);

// Bad: passes for almost any score
assert.ok(results[0].complexity > 0);
```
