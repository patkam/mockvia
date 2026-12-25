import { readFile } from "node:fs/promises";
import { createServer } from "node:http";

const port = 5173;
const files = {
  "/shop.js": ["shop.js", "text/javascript"],
};
const page = ["index.html", "text/html"];

createServer(async ({ url }, response) => {
  const [file, type] = files[url] ?? page;
  const text = await readFile(new URL(file, import.meta.url));
  response.writeHead(200, { "Content-Type": `${type}; charset=utf-8` });
  response.end(text);
}).listen(port, "127.0.0.1", () => {
  console.log(`http://127.0.0.1:${port}/login`);
});
