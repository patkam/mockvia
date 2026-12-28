# Import mocks and find outdated ones

**English** · [ไทย](../th/import.md)

If your team has an OpenAPI file, a GraphQL schema, a Postman collection or a HAR file, Mockvia can make the mocks from it, and later tell you which ones no longer match.

## Import

1. Open **Mocks** and choose **Import a file**.
2. Choose a file, or paste a URL. It reads OpenAPI 3.0 and 3.1, Swagger 2.0, [GraphQL schemas](graphql.md), Postman Collection v2.1, and HAR.
3. Pick the endpoints you want and import them.

Endpoints you already have are skipped unless you choose **Overwrite**, which replaces all of their responses and matchers. Bodies come from the examples in the file, or are made from the schema when there are none. The page lists anything that could not be imported.

From the command line, look first and then import:

```sh
mockvia import openapi.yaml --dry-run
mockvia import openapi.yaml
```

## Import a HAR file

A HAR file holds the requests that a page really sent, with their answers. Save one from the **Network** tab of DevTools (**Export HAR**, with content), or with **Save HAR** on a test result in Probevia, then import it as above.

- Requests with the same method and path become one mock. Different answers become separate responses, with matchers from the query and body that differ. GraphQL requests become one mock for each operation.
- Page files such as HTML, CSS and images are left out.
- Choose the hosts to import, or enter paths such as `/api`. You can also join paths that differ only by id, such as `/orders/101` and `/orders/102`. Every id then gets the latest answer.
- `Authorization`, `Cookie` and `Set-Cookie` headers are never saved, and secrets such as tokens in the answers are replaced with `***`.

**Check passwords before you commit.** When only the password tells two answers apart, as on a login page, the matchers need its value, so it is saved in the mock file. The page says which mocks do this. Change the value if it is a real password.

HAR files from Probevia already have passwords masked, so both logins look the same. Both responses are imported, but you add the matchers yourself. The same happens whenever one request got different answers: the page names the response that no matcher leads to. If the status is the same too, only the latest answer is kept.

```sh
mockvia import shop.har --host api.example.com --path /api --dry-run
```

## Find outdated mocks

A mock is outdated when the fields of its response differ from the API: a field is gone, is new, or has another type. Values are not compared.

1. In **Settings**, set the **OpenAPI file**, the **GraphQL schema**, or both. To compare with a real API, set its URL on the **Record** page.
2. Open **Outdated mocks** and choose **Compare with OpenAPI** (or the schema) or **Compare with the real API**.
3. For each mock that differs, add the missing fields or replace the response. You see the change before saving.

Only `GET` and GraphQL queries are sent to the real API, because the rest could change data. You can allow them for each mock when it is a test system.

### Automatic checks

The app compares the mocks with OpenAPI and the GraphQL schema by itself when you open a project, and every 24 hours while it stays open. When the result differs from last time, you get a notification with the number of outdated mocks. Click it to see the differences. The status bar shows the number too.

You can change the hours or turn this off on the **Outdated mocks** page. To include the real API, tick **Compare with the real API too**. These checks only ever send `GET` and GraphQL queries, even for mocks that allow more. The settings are kept on your computer, not in the project.

## Check in CI

```sh
mockvia drift --openapi openapi.yaml
```

It exits with 0 when every mock matches, 1 when one is outdated, and 2 when nothing could be checked.
