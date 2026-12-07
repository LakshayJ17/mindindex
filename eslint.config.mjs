import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import sonarjs from "eslint-plugin-sonarjs";

// Simplicity rules. Generated code tends to grow deep nesting, tangled branches
// and clever ternaries; these keep it readable. (No function-length rule: it
// pushes toward splitting code into more pieces, which adds lines.)
const simplicity = {
  plugins: { sonarjs },
  rules: {
    "sonarjs/cognitive-complexity": ["error", 15],
    "max-depth": ["error", 3],
    "max-params": ["error", 4],
    "no-nested-ternary": "error",
    "no-else-return": "error",
    "no-lonely-if": "error",
    "no-useless-return": "error",
    "no-unneeded-ternary": "error",
    "prefer-const": "error",
    eqeqeq: ["error", "always"],
    "no-unused-vars": ["error", { args: "after-used", ignoreRestSiblings: true, caughtErrors: "none" }],
  },
};

const eslintConfig = defineConfig([
  ...nextVitals,
  simplicity,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
