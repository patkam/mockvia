import {
  type GraphqlOperation,
  graphqlName,
  type MockFile,
  operationText,
} from "@mockvia/schema";
import { MethodName } from "../../components/ui/method.js";

type Endpoint = Pick<MockFile, "method" | "url" | "graphql" | "websocket">;

export const urlText = ({ url }: Pick<MockFile, "url">) =>
  typeof url === "string" ? url : url.regex;

export const nameText = (endpoint: Endpoint) =>
  endpoint.graphql ? graphqlName(endpoint.graphql) : urlText(endpoint);

export function EndpointMethod({
  method,
  graphql,
  websocket,
}: {
  method: string;
  graphql?: object | undefined;
  websocket?: object | undefined;
}) {
  return <MethodName method={websocket ? "WS" : graphql ? "GQL" : method} />;
}

export function EndpointName({ endpoint }: { endpoint: Endpoint }) {
  return (
    <>
      <EndpointMethod {...endpoint} /> {nameText(endpoint)}
      {endpoint.graphql && (
        <span className="text-muted">{` ${urlText(endpoint)}`}</span>
      )}
    </>
  );
}

export function RequestName({
  url,
  graphql,
}: {
  url: string;
  graphql?: GraphqlOperation | undefined;
}) {
  if (!graphql) return url;
  const [path] = url.split("?");
  return (
    <>
      {operationText(graphql)}
      <span className="text-muted">{` ${path}`}</span>
    </>
  );
}
