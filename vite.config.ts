import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"
import dts from "vite-plugin-dts"
import { sourceAliases } from "./vite.shared.ts"

/**
 * `./core/query` → `./core/query.js` in the emitted declarations.
 *
 * TypeScript under `node16`/`nodenext` resolves relative imports as Node does,
 * extension and all. Without one it finds nothing, and with `skipLibCheck` —
 * nearly every project — says so nowhere: the whole API turned into `any`.
 */
function withExtensions(declarations: string): string {
  return declarations
    .replace(/(from\s+|import\()(["'])(\.{1,2})\2/g, "$1$2$3/index$2") // a folder, as TypeScript names our own index
    .replace(/(from\s+|import\()(["'])(\.{1,2}\/[^"']+?)(?:\.js)?\2/g, "$1$2$3.js$2")
}

/** The theme presets as they are, and types for every stylesheet: TypeScript 6 refuses an import that has none. */
function stylesheets(): Plugin {
  const themes = path.resolve(import.meta.dirname, "src/themes")
  return {
    name: "stylesheets",
    generateBundle() {
      const presets = readdirSync(themes).filter((file) => file.endsWith(".css"))
      for (const file of presets) {
        this.emitFile({ type: "asset", fileName: `themes/${file}`, source: readFileSync(path.join(themes, file)) })
      }
      for (const file of ["styles.css", ...presets.map((preset) => `themes/${preset}`)]) {
        this.emitFile({ type: "asset", fileName: `${file}.d.ts`, source: "export {}\n" })
      }
    },
  }
}

export default defineConfig({
  plugins: [
    react(),
    dts({
      include: ["src"],
      exclude: ["src/demo", "src/docs", "**/*.test.*", "src/test-setup.ts", "src/vite-env.d.ts"],
      entryRoot: "src",
      beforeWriteFile: (filePath, content) => ({ filePath, content: withExtensions(content) }),
    }),
    stylesheets(),
  ],
  resolve: { alias: sourceAliases },
  /*
   * `public/` belongs to the playground, not to the package. Vite copies it
   * into the build output by default, which put `dist/assets/logo.svg` into
   * the published tarball — harmless at 1.9kB, but a file with no reason to be
   * there, and the kind of thing that grows. The DEMO build
   * (`vite.demo.config.ts`) still wants it, and has its own config, so turning
   * it off here costs the playground nothing.
   */
  publicDir: false,
  build: {
    lib: {
      entry: path.resolve(import.meta.dirname, "src/index.ts"),
      formats: ["es"],
      fileName: () => "index.js",
      cssFileName: "styles",
    },
    sourcemap: true,
    rollupOptions: {
      external: ["react", "react-dom", "react/jsx-runtime", "@tanstack/react-table", "@tanstack/react-virtual"],
      output: {
        // A Next.js server component importing the table gets a client boundary instead of
        // "createContext is not a function".
        banner: '"use client";',
      },
    },
    cssCodeSplit: false,
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    /*
     * Vitest's 5s default is tuned for unit tests. A good part of this suite
     * is not: `src/demo/Playground.test.tsx` mounts the entire playground
     * against a fake server with simulated latency and drives it through
     * `userEvent`, which types a character at a time. Measured locally the
     * slowest of those lands at ~1.2s — comfortable, until a shared CI runner
     * multiplies it. One did exactly that and tripped the 5s ceiling, which
     * failed the Pages deploy while reporting a "timeout" rather than a bug,
     * the least informative way a suite can fail.
     *
     * 20s is headroom, not permission to be slow: a test that genuinely hangs
     * still fails, and the local timings above are the number to watch. If one
     * of these starts needing seconds on a developer's own machine, that is a
     * regression to investigate rather than a ceiling to raise again.
     */
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
})
