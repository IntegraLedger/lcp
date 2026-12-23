// The strictest rules there are for types, with these left out: a function is async so that every rail has one shape,
// and a number in a sentence is plain.
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig({
  files: ["src/**/*.ts"],
  extends: [tseslint.configs.strictTypeChecked],
  languageOptions: { parserOptions: { project: "./tsconfig.json", tsconfigRootDir: import.meta.dirname } },
  linterOptions: { reportUnusedDisableDirectives: "error" },
  rules: {
    "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true, allowNullish: true }],
    "@typescript-eslint/require-await": "off",
    "@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true, varsIgnorePattern: "^_+$" }],
  },
});
