import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "releases/**",
    "public/content.js",
    "public/content.css",
    "public/page-bridge.js",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
