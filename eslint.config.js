import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  // supabase/functions is Deno code (checked with `deno check`), not part of the web app.
  { ignores: ["dist", "supabase/functions", ".claude", "public/v1"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": [
        "warn",
        { allowConstantExport: true },
      ],
      "@typescript-eslint/no-unused-vars": "off",
      // Hundreds of legacy `any`s: visible as warnings, fixed as files are touched.
      "@typescript-eslint/no-explicit-any": "warn",
      // Raw HTML injection: only the shadcn chart component uses it (static CSS).
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: "Avoid dangerouslySetInnerHTML; render text or sanitize first.",
        },
      ],
    },
  },
  {
    // Node-side config files may use require().
    files: ["*.config.{ts,js}"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  }
);
