const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  { ignores: ["src/kapka-ai/**", "node_modules/**", ".expo/**", "ios/**", "android/**", ".tmp-run/**", "dist/**", "build/**"] },
  { files: ["**/*.ts", "**/*.tsx"], rules: { "@typescript-eslint/no-explicit-any": "error", "@typescript-eslint/ban-ts-comment": "error", "no-console": ["error", { allow: ["warn"] }],
    // WHY: types and Node know it, Hermes does not, so it fails only inside the app.
    "no-restricted-properties": ["error", { property: "toSorted", message: "Hermes has no toSorted: use [...list].sort()" }] } },
  // Made-up notes must not reach a build for people, see src/qa/README.md.
  { files: ["src/**/*.ts", "src/**/*.tsx"], ignores: ["src/qa/**"], rules: { "@typescript-eslint/no-require-imports": ["error", { allow: ["^@/qa/", "\\.(png|json|ttf)$"] }], "no-restricted-imports": ["error", { patterns: ["@/qa/*", "**/qa/*"] }] } },
]);
