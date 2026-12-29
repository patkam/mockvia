import { graphqlName } from "./graphql-request.js";
import type { MockFile } from "./mock-file.js";
import { slug } from "./names.js";

type Endpoint = Pick<MockFile, "method" | "url" | "graphql">;

const urlText = ({ url }: Endpoint) =>
  typeof url === "string" ? url : url.regex;

export function endpointText(endpoint: Endpoint): string {
  const { method, graphql } = endpoint;
  return `${graphql ? graphqlName(graphql) : method} ${urlText(endpoint)}`;
}

export function endpointId(endpoint: Endpoint): string {
  const { graphql } = endpoint;
  if (!graphql) return slug(endpointText(endpoint)) || "mock";
  return slug(graphqlName(graphql).replace(/([a-z0-9])([A-Z])/g, "$1-$2"));
}
