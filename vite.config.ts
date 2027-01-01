import { defineConfig } from "vite";

// Relative paths, so the build works at a domain root and in a sub-folder.
export default defineConfig({
  base: "./",
  oxc: { jsx: { runtime: "automatic", importSource: "preact" } },
});
