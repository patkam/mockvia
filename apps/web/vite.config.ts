import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin, runnerImport } from "vite";

const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;

const writePages: Plugin = {
  name: "write-pages",
  transformIndexHtml: {
    order: "pre",
    async handler(html, { path }) {
      const { module } =
        await runnerImport<typeof import("./src/render")>("./src/render.tsx");
      return module.renderPage(
        html,
        path.startsWith("/en/") ? "en" : "th",
        host && `https://${host}`,
      );
    },
  },
};

export default defineConfig({
  plugins: [writePages, react(), tailwindcss()],
  server: { port: 5182, strictPort: true },
  build: { rolldownOptions: { input: ["index.html", "en/index.html"] } },
});
