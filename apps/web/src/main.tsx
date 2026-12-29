import { hydrateRoot } from "react-dom/client";
import type { Page } from "./page";
import { Site } from "./site";

const root = document.getElementById("root");
const page = document.getElementById("page")?.textContent;
if (root && page) {
  hydrateRoot(
    root,
    <Site
      language={document.documentElement.lang === "en" ? "en" : "th"}
      page={JSON.parse(page) as Page}
    />,
  );
}
