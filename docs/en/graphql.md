# Mock a GraphQL API

**English** · [ไทย](../th/graphql.md)

A GraphQL API answers everything at one URL, so a mock by method and URL is not enough. In Mockvia each query or mutation gets its own mock, with its own matchers, responses and overrides, all at the same URL.

## Start from a schema

1. Open **Mocks** and choose **Import a file**.
2. Choose the schema as SDL (such as `schema.graphql`) or as the JSON result of an introspection query.
3. Check the URL that answers GraphQL. It is `/graphql` unless you change it.
4. Pick the queries and mutations you want and import them.

Every query and mutation gets a response whose types fit the schema, and a sample query for testing. From the command line:

```sh
mockvia import schema.graphql --graphql-url /api/graphql
```

## Or make one by hand

1. Open **Mocks** and choose **New GraphQL mock**.
2. Enter the **operation name**, such as `GetUser` in `query GetUser { ... }`.
3. Write the response, with the answer under `data`.

If you do not know the name that the app sends, enter the **top-level field** instead, such as `user` in `query { user { id } }`. Imported mocks work this way. A mock with a name is tried first, then one with a field, then one with neither, which answers every operation at that URL.

You can also use the app under test first, then open the **Request log**, where requests are listed by operation name, and make a mock from one. [Recording](record.md) and [HAR files](import.md#import-a-har-file) split requests by operation too.

## Answer by variables

Add a matcher and fill in **Variables**, as JSON or as fields such as `id` and `input.items[*].sku`. Everything in [matchers](matchers.md) works here: regex, groups, headers and stores.

```yaml
schemaVersion: 2
id: get-user
method: POST
url: /graphql
graphql: { type: query, operation: GetUser }
default: ok
responses:
  ok:
    body:
      { data: { user: { id: "{{body.variables.id}}", name: "{{fake.name}}" } } }
  denied:
    body:
      data: null
      errors:
        [{ message: not signed in, extensions: { code: UNAUTHENTICATED } }]
matchers:
  - id: blocked
    body: { fields: { variables.id: "9" } }
    response: denied
```

In the file, a variable is a body field that starts with `variables.`, and `{{body.variables.id}}` puts it in the response.

## Answer with an error

GraphQL errors usually come with status 200 and an `errors` list. Choose **Add response** and one of the ready-made ones: an error, data together with errors, or not signed in. Delays and broken connections work as in [any response](responses.md).

## Only what the query asks for

Write every field once, and Mockvia returns the ones that each query asks for. It follows aliases, fragments, `@skip` and `@include`, and fills `__typename` when you wrote it. If the response lacks a field that the query asks for, the answer is sent without it, and the Test panel and the request log tell you which one.

Mockvia does not check a request against the schema. A query that the real API would refuse still gets an answer.

## Find outdated mocks

Set the **GraphQL schema** in **Settings**, or choose it right after an import. **Compare with the GraphQL schema** on the **Outdated mocks** page then finds queries that are gone and fields that were removed, added or changed type. See [Find outdated mocks](import.md#find-outdated-mocks).

A mock by operation name needs a sample query, because the schema does not know the names that apps use. Write it in the Test panel and choose **Keep as the sample query**.

## What it accepts

- `POST` with a JSON body, and `GET` with `query`, `operationName` and `variables` in the URL.
- Stored queries sent as a hash. The first time, Mockvia asks for the full query, as a real server does.
- Not subscriptions, and not several operations in one request (batching).

Tried with Apollo Client 4.3. Other clients that follow the same format should work, but have not been tried.
