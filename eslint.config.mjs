import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __dirname = dirname(fileURLToPath(import.meta.url));
const compat = new FlatCompat({ baseDirectory: __dirname });

const eslintConfig = [
  { ignores: [".next/**", "node_modules/**", "legacy/**", "next-env.d.ts", "public/pdfjs/**"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    // One-off local scripts (screenshots, comparisons) outside the app bundle.
    files: ["scripts/**/*.{ts,mts}", "*.mts"],
    rules: { "@typescript-eslint/no-explicit-any": "off" },
  },
];

export default eslintConfig;
