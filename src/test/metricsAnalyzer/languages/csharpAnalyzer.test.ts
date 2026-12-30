import * as assert from "assert";
import { CSharpMetricsAnalyzer } from "../../../metricsAnalyzer/languages/csharpAnalyzer";

suite("CSharp Metrics Analyzer Tests", () => {
  let analyzer: CSharpMetricsAnalyzer;

  setup(() => {
    analyzer = new CSharpMetricsAnalyzer();
  });

  suite("Basic Function Analysis", () => {
    test("should analyze simple function with no complexity", () => {
      const sourceCode = `
                public class Test {
                    public int Add(int a, int b) {
                        return a + b;
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].name, "Test.Add");
      assert.strictEqual(results[0].complexity, 0);
      assert.strictEqual(results[0].details.length, 0);
    });

    test("should analyze function with if statement", () => {
      const sourceCode = `
                public class Test {
                    public int Max(int a, int b) {
                        if (a > b) {
                            return a;
                        }
                        return b;
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].name, "Test.Max");
      assert.strictEqual(results[0].complexity, 1);
      assert.strictEqual(results[0].details.length, 1);
      assert.strictEqual(results[0].details[0].reason, "if statement");
      assert.strictEqual(results[0].details[0].increment, 1);
    });

    test("should analyze function with multiple control flow statements", () => {
      const sourceCode = `
                public class Test {
                    public string Process(int value) {
                        if (value > 0) {
                            for (int i = 0; i < value; i++) {
                                if (i % 2 == 0) {
                                    continue;
                                }
                            }
                        }
                        return value.ToString();
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].name, "Test.Process");
      // Expected complexity: if(1) + for(+1+1=2) + nested if(+1+2=3) = 6; unlabeled continue is free
      assert.strictEqual(results[0].complexity, 6);
      assert.strictEqual(results[0].details.length, 3);
    });
  });

  suite("Control Flow Statements", () => {
    test("should handle while loops", () => {
      const sourceCode = `
                public class Test {
                    public void WhileLoop() {
                        while (true) {
                            break;
                        }
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results[0].complexity, 1);
      assert.strictEqual(results[0].details.length, 1);
      assert.strictEqual(results[0].details[0].reason, "while loop");
    });

    test("should handle do-while loops", () => {
      const sourceCode = `
                public class Test {
                    public void DoWhileLoop(int n) {
                        do {
                            if (n > 5) { n--; }
                        } while (n > 0);
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      // do-while (1) + nested if (+1+1=2) = 3
      assert.strictEqual(results[0].complexity, 3);
      assert.strictEqual(results[0].details.length, 2);
      assert.strictEqual(results[0].details[0].reason, "do-while loop");
      assert.strictEqual(results[0].details[1].nesting, 1);
    });

    test("should handle for loops", () => {
      const sourceCode = `
                public class Test {
                    public void ForLoop() {
                        for (int i = 0; i < 10; i++) {
                            // do something
                        }
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results[0].complexity, 1);
      assert.strictEqual(results[0].details[0].reason, "for loop");
    });

    test("should handle foreach loops", () => {
      const sourceCode = `
                public class Test {
                    public void ForEachLoop(int[] array) {
                        foreach (int item in array) {
                            // do something
                        }
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results[0].complexity, 1);
      assert.strictEqual(results[0].details[0].reason, "foreach loop");
    });

    test("should handle switch statements", () => {
      const sourceCode = `
                public class Test {
                    public string SwitchTest(int value) {
                        switch (value) {
                            case 1: return "one";
                            case 2: return "two";
                            default: return "other";
                        }
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results[0].complexity, 1);
      assert.strictEqual(results[0].details[0].reason, "switch statement");
    });

    test("should handle switch expressions", () => {
      const sourceCode = `
                public class Test {
                    public string SwitchExpression(int value) {
                        return value switch {
                            1 => "one",
                            2 => "two",
                            _ => "other"
                        };
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results[0].complexity, 1);
      assert.strictEqual(results[0].details[0].reason, "switch expression");
    });

    test("should apply nesting penalty to constructs nested inside a switch expression", () => {
      const sourceCode = `
                public class Test {
                    public string NestedInSwitchExpression(int value) {
                        return value switch {
                            1 => Compute(() => value),
                            _ => "other"
                        };
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      // Expected: switch expression (1) + lambda nested inside it (+1+1=2) = 3
      assert.strictEqual(results[0].complexity, 3);
    });
  });

  suite("Exception Handling", () => {
    test("should handle try-catch blocks", () => {
      const sourceCode = `
                public class Test {
                    public void TryCatch() {
                        try {
                            // risky code
                        }
                        catch (Exception ex) {
                            // handle exception
                        }
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results[0].complexity, 3);
      assert.strictEqual(results[0].details.length, 2);

      const tryDetail = results[0].details.find(
        (d) => d.reason === "try statement"
      );
      const catchDetail = results[0].details.find(
        (d) => d.reason === "catch clause"
      );

      assert.ok(tryDetail);
      assert.ok(catchDetail);
    });

    test("should handle multiple catch blocks", () => {
      const sourceCode = `
                public class Test {
                    public void MultipleCatch() {
                        try {
                            // risky code
                        }
                        catch (ArgumentException ex) {
                            // handle argument exception
                        }
                        catch (InvalidOperationException ex) {
                            // handle invalid operation
                        }
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results[0].complexity, 5); // try(1) + catch1(2) + catch2(2)
      assert.strictEqual(results[0].details.length, 3);
    });
  });

  suite("Logical Operators", () => {
    test("should handle && operator", () => {
      const sourceCode = `
                public class Test {
                    public bool AndOperator(bool a, bool b) {
                        return a && b;
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results[0].complexity, 1);
      assert.strictEqual(results[0].details[0].reason, "binary && operator");
    });

    test("should handle || operator", () => {
      const sourceCode = `
                public class Test {
                    public bool OrOperator(bool a, bool b) {
                        return a || b;
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results[0].complexity, 1);
      assert.strictEqual(results[0].details[0].reason, "binary || operator");
    });

    test("should handle multiple logical operators", () => {
      const sourceCode = `
                public class Test {
                    public bool ComplexCondition(bool a, bool b, bool c) {
                        return a && b || c;
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results[0].complexity, 2); // && and ||
      assert.strictEqual(results[0].details.length, 2);
    });
  });

  suite("Conditional Expressions", () => {
    test("should handle ternary operator", () => {
      const sourceCode = `
                public class Test {
                    public int Ternary(bool condition) {
                        return condition ? 1 : 0;
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results[0].complexity, 1);
      assert.strictEqual(results[0].details[0].reason, "ternary operator");
    });

    test("should handle nested ternary operators", () => {
      const sourceCode = `
                public class Test {
                    public int NestedTernary(bool a, bool b) {
                        return a ? (b ? 1 : 2) : 3;
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results[0].complexity, 2); // Two ternary operators
    });
  });

  suite("Nesting and Lambda Expressions", () => {
    test("should handle lambda expressions in nested context", () => {
      const sourceCode = `
                public class Test {
                    public void NestedLambda(List<int> numbers) {
                        if (numbers.Any()) {
                            numbers.Where(x => x > 0).ToList();
                        }
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      // Expected: if statement (1) + lambda in nested context (2) = 3
      assert.strictEqual(results[0].complexity, 3);
    });

    test("should not count lambda at top level", () => {
      const sourceCode = `
                public class Test {
                    public void TopLevelLambda(List<int> numbers) {
                        numbers.Where(x => x > 0).ToList();
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      // Lambda at top level doesn't increase complexity
      assert.strictEqual(results[0].complexity, 0);
    });
  });

  suite("Jump Statements", () => {
    test("should handle goto statements", () => {
      const sourceCode = `
                public class Test {
                    public void GotoTest() {
                        goto label;
                        label:
                        return;
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results[0].complexity, 1);
      assert.strictEqual(results[0].details[0].reason, "goto statement");
    });

    test("should handle continue in nested context", () => {
      const sourceCode = `
                public class Test {
                    public void NestedContinue() {
                        for (int i = 0; i < 10; i++) {
                            if (i % 2 == 0) {
                                continue;
                            }
                        }
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      // for (1) + nested if (+1+1=2) = 3; unlabeled continue is free
      assert.strictEqual(results[0].complexity, 3);
    });

    test("should handle break in nested context", () => {
      const sourceCode = `
                public class Test {
                    public void NestedBreak() {
                        while (true) {
                            if (someCondition) {
                                break;
                            }
                        }
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      // while (1) + nested if (+1+1=2) = 3; unlabeled break is free
      assert.strictEqual(results[0].complexity, 3);
    });
  });

  suite("Function Types", () => {
    test("should analyze constructors", () => {
      const sourceCode = `
                public class Test {
                    public Test(int value) {
                        if (value < 0) {
                            throw new ArgumentException();
                        }
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].name, "Test (constructor)");
      assert.strictEqual(results[0].complexity, 1);
    });

    test("should analyze destructors", () => {
      const sourceCode = `
                public class Test {
                    ~Test() {
                        if (disposed) {
                            return;
                        }
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].name, "~Test");
      assert.strictEqual(results[0].complexity, 1);
    });

    test("should qualify an operator overload with the enclosing class and symbol", () => {
      const sourceCode = `
                public class Vector {
                    public static Vector operator +(Vector a, Vector b) {
                        if (a == null) {
                            return b;
                        }
                        return a;
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].name, "Vector.operator+");
      assert.strictEqual(results[0].complexity, 1);
    });

    test("should qualify an implicit conversion operator with its target type", () => {
      const sourceCode = `
                public class Meters {
                    public static implicit operator double(Meters m) {
                        if (m == null) {
                            return 0;
                        }
                        return 0;
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].name, "Meters.implicit operator double");
      assert.strictEqual(results[0].complexity, 1);
    });

    test("should qualify an explicit conversion operator with its target type", () => {
      const sourceCode = `
                public class Meters {
                    public static explicit operator int(Meters m) {
                        if (m == null) {
                            return 0;
                        }
                        return 0;
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].name, "Meters.explicit operator int");
      assert.strictEqual(results[0].complexity, 1);
    });

    test("should analyze property accessors", () => {
      const sourceCode = `
                public class Test {
                    private int _value;
                    public int Value {
                        get {
                            if (_value < 0) {
                                return 0;
                            }
                            return _value;
                        }
                        set {
                            if (value < 0) {
                                throw new ArgumentException();
                            }
                            _value = value;
                        }
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results.length, 2);
      assert.strictEqual(results[0].complexity, 1); // getter with if
      assert.strictEqual(results[1].complexity, 1); // setter with if
    });

    test("should analyze operator overloads", () => {
      const sourceCode = `
                public class Test {
                    public static Test operator +(Test a, Test b) {
                        if (a == null || b == null) {
                            return null;
                        }
                        return new Test();
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].complexity, 2); // if (1) + || flat (1)
    });

    test("should analyze local functions", () => {
      const sourceCode = `
                public class Test {
                    public void OuterMethod() {
                        if (someCondition) {
                            LocalFunction();
                        }

                        void LocalFunction() {
                            for (int i = 0; i < 10; i++) {
                                // do something
                            }
                        }
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results.length, 2);

      const outerMethod = results.find((f) => f.name === "Test.OuterMethod");
      const localFunction = results.find((f) => f.name === "Test.LocalFunction");

      assert.ok(outerMethod);
      assert.ok(localFunction);
      assert.strictEqual(outerMethod.complexity, 1); // if statement
      assert.strictEqual(localFunction.complexity, 1); // for loop
    });
  });

  suite("Edge Cases", () => {
    test("should handle empty class", () => {
      const sourceCode = `
                public class EmptyClass {
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results.length, 0);
    });

    test("should handle abstract methods", () => {
      const sourceCode = `
                public abstract class Test {
                    public abstract void AbstractMethod();

                    public void ConcreteMethod() {
                        if (true) {
                            return;
                        }
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      // Should only find the concrete method, not the abstract one
      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].name, "Test.ConcreteMethod");
    });

    test("should handle interface methods", () => {
      const sourceCode = `
                public interface ITest {
                    void InterfaceMethod();
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      // Interface methods have no body, should be empty
      assert.strictEqual(results.length, 0);
    });

    test("should handle expression-bodied methods", () => {
      const sourceCode = `
                public class Test {
                    public int ExpressionMethod(int x) => x > 0 ? x : -x;
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].complexity, 1); // ternary operator
    });

    test("should handle nested classes", () => {
      const sourceCode = `
                public class Outer {
                    public void OuterMethod() {
                        if (true) return;
                    }

                    public class Inner {
                        public void InnerMethod() {
                            while (true) break;
                        }
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results.length, 2);

      const outerMethod = results.find((f) => f.name === "Outer.OuterMethod");
      const innerMethod = results.find((f) => f.name === "Inner.InnerMethod");

      assert.ok(outerMethod);
      assert.ok(innerMethod);
      assert.strictEqual(outerMethod.complexity, 1);
      assert.strictEqual(innerMethod.complexity, 1); // while loop (1); unlabeled break is free
    });
  });

  suite("Position Information", () => {
    test("should provide correct line and column information", () => {
      const sourceCode = `public class Test {
    public void Method() {
        if (true) {
            return;
        }
    }
}`;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].startLine, 1); // 0-based line number
      assert.strictEqual(results[0].details.length, 1);
      assert.strictEqual(results[0].details[0].line, 2); // if statement line (0-based)
    });

    test("should provide correct nesting information", () => {
      const sourceCode = `
                public class Test {
                    public void Method() {
                        if (true) {
                            while (true) {
                                if (false) {
                                    break;
                                }
                            }
                        }
                    }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results[0].details.length, 3);

      // Find details by reason to check nesting levels
      const ifDetail = results[0].details.find(
        (d) => d.reason === "if statement"
      );
      const whileDetail = results[0].details.find(
        (d) => d.reason === "while loop"
      );
      const nestedIfDetail = results[0].details.filter(
        (d) => d.reason === "if statement"
      )[1];

      assert.strictEqual(ifDetail?.nesting, 0);
      assert.strictEqual(whileDetail?.nesting, 1);
      assert.strictEqual(nestedIfDetail?.nesting, 2);
    });
  });

  suite("Static Factory Method", () => {
    test("should work with static analyzeFile method", () => {
      const sourceCode = `
                public class Test {
                    public int SimpleMethod(int x) {
                        if (x > 0) {
                            return x;
                        }
                        return 0;
                    }
                }
            `;

      const results = CSharpMetricsAnalyzer.analyzeFile(sourceCode);

      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].name, "Test.SimpleMethod");
      assert.strictEqual(results[0].complexity, 1);
    });
  });

  suite("Preprocessor Directives Support", () => {
    test("should handle method split by #if/#else/#endif", () => {
      const sourceCode = `
                using System;
                using System.Collections.Generic;

                public class Test {
                    public void ProcessData(IEnumerable<string> data)
                    #if NET7_0_OR_GREATER
                        => ProcessFast(data);
                    #else
                    {
                        if (data != null) {
                            ProcessSlow(data);
                        }
                    }
                    #endif

                    private void ProcessFast(IEnumerable<string> data) { }
                    private void ProcessSlow(IEnumerable<string> data) { }
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      // Should find 3 methods
      assert.strictEqual(results.length, 3);

      // Find the main method
      const mainMethod = results.find((r) => r.name === "Test.ProcessData");
      assert.ok(mainMethod, "Should find ProcessData method");

      // Should detect complexity from the #else block
      assert.ok(
        mainMethod.complexity > 0,
        "Should detect complexity in preprocessor blocks"
      );

      // Should have details explaining the complexity
      assert.ok(
        mainMethod.details.length > 0,
        "Should provide complexity details"
      );
    });

    test("should handle conditional operator in preprocessor block", () => {
      const sourceCode = `
                public class Calculator {
                    public string GetValue(bool flag)
                    #if DEBUG
                        => flag ? "debug-true" : "debug-false";
                    #else
                        => flag ? "release-true" : "release-false";
                    #endif
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].name, "Calculator.GetValue");

      // Should detect ternary operators in both branches
      assert.ok(results[0].complexity > 0, "Should detect ternary operators");

      const ternaryDetails = results[0].details.filter((d) =>
        d.reason.includes("ternary")
      );
      assert.ok(
        ternaryDetails.length > 0,
        "Should have ternary operator details"
      );
    });

    test("should handle logical operators in preprocessor blocks", () => {
      const sourceCode = `
                public class Validator {
                    public bool IsValid(int x, int y)
                    #if STRICT
                        => x > 0 && y > 0 && x < 100 && y < 100;
                    #else
                        => x > 0 || y > 0;
                    #endif
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].name, "Validator.IsValid");

      // Should detect logical operators
      assert.ok(results[0].complexity > 0, "Should detect logical operators");

      const logicalDetails = results[0].details.filter((d) =>
        d.reason.includes("logical operator")
      );
      assert.ok(
        logicalDetails.length > 0,
        "Should have logical operator details"
      );
    });

    test("should handle complex preprocessor case with multiple constructs", () => {
      const sourceCode = `
                using System.Collections.Generic;

                public class DataProcessor {
                    private List<string> _strings = new List<string>();

                    public void Add(IEnumerable<string> strings)
                    #if NET7_0_OR_GREATER
                        => this._strings.AddRange(strings as string[] ?? strings.ToArray());
                    #else
                    {
                        if (strings is string[] array)
                        {
                            if (array.Length > 0)
                                this._strings.AddRange(array);
                            return;
                        }
                        array = strings.ToArray();
                        if (array.Length > 0)
                            this._strings.AddRange(array);
                    }
                    #endif
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].name, "DataProcessor.Add");

      // Should detect complexity from both preprocessor branches
      assert.ok(
        results[0].complexity >= 3,
        `Expected complexity >= 3, got ${results[0].complexity}`
      );

      // Should have multiple complexity details
      assert.ok(
        results[0].details.length >= 3,
        `Expected >= 3 details, got ${results[0].details.length}`
      );
    });

    test("should handle nested preprocessor directives", () => {
      const sourceCode = `
                public class Feature {
                    public string GetFeature(bool enabled)
                    #if FEATURE_A
                        #if DEBUG
                            => enabled ? "A-Debug" : "A-Release";
                        #else
                            => enabled ? "A-Release" : "A-Default";
                        #endif
                    #else
                        => "Disabled";
                    #endif
                }
            `;

      const results = analyzer.analyzeFunctions(sourceCode);

      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].name, "Feature.GetFeature");

      // Should detect complexity from nested preprocessor blocks
      assert.ok(
        results[0].complexity > 0,
        "Should detect complexity in nested preprocessor blocks"
      );
    });
  });
});
