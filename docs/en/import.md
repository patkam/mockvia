# Import mocks and find outdated ones

**English** · [ไทย](../th/import.md)

If your team has an OpenAPI file or a Postman collection, Mockvia can make the mocks from it, and later tell you which ones no longer match.

## Import

1. Open **Mocks** and choose **Import a file**.
2. Choose a file, or paste a URL. It reads OpenAPI 3.0 and 3.1, Swagger 2.0, and Postman Collection v2.1.
3. Pick the endpoints you want and import them.

Endpoints you already have are skipped unless you choose **Overwrite**, which replaces all of their responses and matchers. Bodies come from the examples in the file, or are made from the schema when there are none. The page lists anything that could not be imported.

From the command line, look first and then import:

```sh
mockvia import openapi.yaml --dry-run
mockvia import openapi.yaml
```

## Find outdated mocks

A mock is outdated when the fields of its response differ from the API: a field is gone, is new, or has another type. Values are not compared.

1. In **Settings**, set the **OpenAPI file**. To compare with a real API, set its URL on the **Record** page.
2. Open **Outdated mocks** and choose **Compare with OpenAPI** or **Compare with the real API**.
3. For each mock that differs, add the missing fields or replace the response. You see the change before saving.

Only `GET` is sent to the real API, because other methods could change data. You can allow them for each mock when it is a test system.

## Check in CI

```sh
mockvia drift --openapi openapi.yaml
```

It exits with 0 when every mock matches, 1 when one is outdated, and 2 when nothing could be checked.
