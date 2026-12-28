import { hydrateRoot } from "react-dom/client";
import { Site } from "./site";

const root = document.getElementById("root");
if (root) {
  hydrateRoot(
    root,
    <Site language={document.documentElement.lang === "en" ? "en" : "th"} />,
  );
}
