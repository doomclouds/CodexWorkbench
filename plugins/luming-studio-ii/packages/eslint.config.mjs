import babelParser from "@babel/eslint-parser";
import studio from "../../../tooling/studio-lint/script-plugin.mjs";

export default [
  { ignores: ["**/dist/**"] },
  {
    files: ["**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"],
    plugins: { studio },
    languageOptions: {
      parser: babelParser,
      parserOptions: {
        requireConfigFile: false,
        babelOptions: {
          babelrc: false,
          configFile: false,
          parserOpts: { plugins: ["typescript"] },
        },
      },
    },
    linterOptions: { noInlineConfig: true },
    rules: { "studio/no-source-comments": "error" },
  },
  {
    files: ["**/*.{jsx,tsx}"],
    languageOptions: {
      parserOptions: { babelOptions: { parserOpts: { plugins: ["typescript", "jsx"] } } },
    },
  },
];
