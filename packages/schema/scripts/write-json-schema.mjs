import { writeFile } from "node:fs/promises";
import { mockJsonSchema, projectJsonSchema } from "../dist/index.js";

const write = (file, schema) =>
  writeFile(
    new URL(`../dist/${file}`, import.meta.url),
    `${JSON.stringify(schema, null, 2)}\n`,
  );

await write("project.schema.json", projectJsonSchema());
await write("mock.schema.json", mockJsonSchema());
