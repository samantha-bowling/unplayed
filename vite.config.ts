import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import type { Plugin } from "vite";

// Lovable's editor script (index.html) is only for the editor's preview: leave it out of production
// builds, so the live site loads no third-party script (Sam, 2026-12-07; the Privacy Policy says so).
const dropEditorScript = (): Plugin => ({
  name: "drop-lovable-editor-script",
  apply: "build",
  transformIndexHtml(html) {
    return html
      .replace(/\s*<!-- IMPORTANT: DO NOT REMOVE THIS SCRIPT TAG OR THIS VERY COMMENT! -->/, "")
      .replace(/\s*<script src="https:\/\/cdn\.gpteng\.co\/gptengineer\.js" type="module"><\/script>/, "");
  },
});

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [
    react(),
    mode === 'development' &&
    componentTagger(),
    mode === 'production' && dropEditorScript(),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
