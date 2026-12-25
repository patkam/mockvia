import { z } from "zod";
import { mockFileSchema } from "./mock-file.js";
import { projectFileSchema } from "./project-file.js";

function withId(schema: z.ZodType, id: string, title: string) {
  const { $schema, ...body } = z.toJSONSchema(schema, {
    target: "draft-7",
    reused: "ref",
  });
  return { $schema, $id: id, title, ...body };
}

export function projectJsonSchema() {
  return withId(
    projectFileSchema,
    "urn:mockvia:schema:project:v1",
    "Mockvia project",
  );
}

export function mockJsonSchema() {
  return withId(mockFileSchema, "urn:mockvia:schema:mock:v1", "Mockvia mock");
}
