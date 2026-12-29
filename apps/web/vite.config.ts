import { join } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin, runnerImport } from "vite";

const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const contentTypes: Record<string, string> = {
  json: "application/json",
  png: "image/png",
};

async function readSite() {
  const { module } =
    await runnerImport<typeof import("./src/render")>("./src/render.tsx");
  return module.readSite(host && `https://${host}`);
}

function writePages(site: Awaited<ReturnType<typeof readSite>>): Plugin {
  const pageOf = new Map(
    [...site.pages].map(([path, render]) => [
      join(import.meta.dirname, path, "index.html"),
      render,
    ]),
  );
  return {
    name: "write-pages",
    config: () => ({
      build: { rolldownOptions: { input: [...pageOf.keys()] } },
    }),
    resolveId: (id) => (pageOf.has(id) ? id : undefined),
    load: (id) => pageOf.get(id)?.(),
    generateBundle() {
      for (const [path, read] of site.files) {
        this.emitFile({
          type: "asset",
          fileName: path.slice(1),
          source: read(),
        });
      }
    },
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const { pathname } = new URL(request.url ?? "/", "http://localhost");
        const { pages, files } = await readSite();
        const page = pages.get(pathname);
        const file = files.get(pathname);
        if (page) {
          response.setHeader("Content-Type", "text/html");
          response.end(await server.transformIndexHtml(pathname, page()));
        } else if (file) {
          const type = contentTypes[pathname.split(".").at(-1) ?? ""];
          response.setHeader("Content-Type", type ?? "text/plain");
          response.end(file());
        } else {
          next();
        }
      });
    },
  };
}

export default defineConfig(async () => ({
  plugins: [writePages(await readSite()), react(), tailwindcss()],
  server: { port: 5182, strictPort: true },
}));
