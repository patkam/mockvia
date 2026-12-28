import {
  type ConditionValue,
  exampleOf,
  isSecretName,
  jsonFromFields,
  type Matcher,
  type MockFile,
  readGraphql,
  scalarText,
} from "@mockvia/schema";

export interface SampleRequest {
  method: string;
  url: string;
  headers: [name: string, value: string][];
  body: string;
}

export type Sampled = { request: SampleRequest } | { reason: string };

const formType = "application/x-www-form-urlencoded";
const needsSample = (what: string) => ({
  reason: `ไม่รู้ว่าจะส่ง${what}อะไร ให้ใส่ request ตัวอย่างก่อน`,
});

const isAbsent = (value: ConditionValue) =>
  value !== null &&
  typeof value === "object" &&
  "exists" in value &&
  !value.exists;

function pathOf({ url, check }: MockFile): string | undefined {
  if (check?.url !== undefined) return check.url;
  if (typeof url !== "string") return undefined;
  const isPlain = !/(^|\/)(:|\*$)/.test(url);
  return isPlain ? url : undefined;
}

function urlOf(mock: MockFile, matcher: Matcher | undefined): Sampled | string {
  if (matcher?.check?.url !== undefined) return matcher.check.url;
  const base = pathOf(mock);
  if (base === undefined) return needsSample(" URL ");
  const [path = "", search = ""] = base.split(/\?(.*)/s);
  const query = new URLSearchParams(search);
  for (const [name, value] of Object.entries(matcher?.query ?? {})) {
    const text = scalarText(value);
    if (text !== undefined) query.set(name, text);
    else if (isAbsent(value)) query.delete(name);
    else return needsSample(` query ${name} `);
  }
  return query.size === 0 ? path : `${path}?${query}`;
}

function wantsForm({ headers = {} }: Partial<Matcher>): boolean {
  return Object.entries(headers).some(
    ([name, value]) =>
      name.toLowerCase() === "content-type" &&
      JSON.stringify(value).includes("x-www-form-urlencoded"),
  );
}

function graphqlBody(
  { check, graphql }: MockFile,
  matcher: Matcher | undefined,
): { body: string; type: string } | Sampled {
  const read = readGraphql(matcher?.check?.body ?? check?.body);
  if (read?.call.query === undefined) return needsSample(" query ");
  const { query, variables, operationName = graphql?.operation } = read.call;
  const wanted = matcher?.body;
  const given =
    wanted && "fields" in wanted ? Object.entries(wanted.fields) : [];
  const fields = given.filter(([, value]) => !isAbsent(value));
  const unknown = matcher?.check
    ? undefined
    : fields.find(([, value]) => scalarText(value) === undefined);
  if (unknown) return needsSample(` ${unknown[0]} `);
  const { json, left } = jsonFromFields(Object.fromEntries(fields));
  if (left.length > 0) return needsSample(` ${left[0]} `);
  const { variables: matched = {} } = json as { variables?: object };
  const body = {
    ...(operationName !== undefined && { operationName }),
    query,
    variables: matcher?.check ? variables : { ...variables, ...matched },
  };
  return { body: JSON.stringify(body), type: "application/json" };
}

function bodyOf(
  mock: MockFile,
  matcher: Matcher | undefined,
): { body: string; type: string } | Sampled {
  const given =
    matcher?.check?.body ?? (matcher ? undefined : mock.check?.body);
  const write = (value: unknown) => {
    const isForm =
      wantsForm(matcher ?? {}) && value !== null && typeof value === "object";
    return isForm
      ? {
          body: new URLSearchParams(
            Object.entries(value).map(([name, item]): [string, string] => [
              name,
              String(item),
            ]),
          ).toString(),
          type: formType,
        }
      : { body: JSON.stringify(value), type: "application/json" };
  };
  if (given !== undefined) return write(given);
  const wanted = matcher?.body;
  if (!wanted) return { body: "", type: "" };
  if ("regex" in wanted) return needsSample(" body ");
  const present = Object.entries(wanted.fields).filter(
    ([, value]) => !isAbsent(value),
  );
  const unknown = present.find(([, value]) => scalarText(value) === undefined);
  if (unknown) return needsSample(` body ที่ ${unknown[0]} `);
  const { json, left } = jsonFromFields(Object.fromEntries(present));
  return left.length > 0 ? needsSample(` body ที่ ${left[0]} `) : write(json);
}

export function sampleRequest(
  mock: MockFile,
  wanted: Matcher | undefined,
): Sampled {
  const matcher = wanted && exampleOf(wanted);
  const url = urlOf(mock, matcher);
  if (typeof url !== "string") return url;
  const body = (mock.graphql ? graphqlBody : bodyOf)(mock, matcher);
  if (!("body" in body)) return body;
  const headers: SampleRequest["headers"] = [["Accept", "application/json"]];
  for (const [name, value] of Object.entries(matcher?.headers ?? {})) {
    if (name.toLowerCase() === "content-type" || isAbsent(value)) continue;
    const text = scalarText(value);
    if (text !== undefined) headers.push([name, text]);
    else if (!isSecretName(name)) return needsSample(` header ${name} `);
  }
  if (body.type !== "") headers.push(["Content-Type", body.type]);
  return {
    request: { method: mock.method, url, headers, body: body.body },
  };
}
