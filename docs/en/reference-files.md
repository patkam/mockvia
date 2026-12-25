# Project files

**English** · [ไทย](../th/reference-files.md)

A project is a folder that you can keep in git. The app and `mockvia serve` read the same files, and reload them when they change. If a changed file has an error, the previous mocks stay in use and the error names the file and line.

```text
shop-demo/
  mockvia.yaml          the project
  routes/<id>.yaml      one file per mock
  state/<name>.json     the first items of a store
  .env                  secrets, kept out of git
  .mockvia/             results of the last check, kept out of git
```

## mockvia.yaml

```yaml
schemaVersion: 1
name: shop-demo
port: 4000
controlPort: 4100
openapi: openapi.yaml
presets:
  everything down:
    post-orders: error-500
```

| Key              | Meaning                                                                   | Default   |
| ---------------- | ------------------------------------------------------------------------- | --------- |
| `schemaVersion`  | version of the file format                                                | `1`       |
| `name`           | project name, required                                                    |           |
| `port`           | port of the mock server                                                   | `4000`    |
| `controlPort`    | port of the control API                                                   | `4100`    |
| `cors`           | answer preflight requests and add CORS headers                            | `true`    |
| `matchHeader`    | add `X-Mockvia-Match` to responses                                        | `true`    |
| `timeoutMs`      | longest wait of the `timeout` fault                                       | `120000`  |
| `matchBodyBytes` | largest body that matchers read                                           | `1048576` |
| `openapi`        | file or URL to compare mocks with                                         |           |
| `presets`        | preset name, then mock id and response id                                 |           |
| `state`          | settings of each store: `key` (default `id`) and `limit` (default `1000`) |           |
| `proxy`          | the real API: `target`, `headers` and `record`                            |           |

## routes/&lt;id&gt;.yaml

```yaml
id: users-search
method: POST
url: /users/search
default: not-found
responses:
  a:
    label: { th: ผู้ใช้ xxx, en: User xxx }
    status: 200
    headers: { X-Page: "1" }
    body: { id: 1, name: "{{query.name}}" }
  slow:
    status: 200
    delayMs: 5000
    body: { id: 1 }
  not-found:
    status: 404
    body: { message: not found }
matchers:
  - id: name-and-age
    query: { name: xxx, age: "18" }
    response: a
  - id: starts-with-y
    body: { fields: { name: { regex: "^y.*" } } }
    response: slow
```

| Key         | Meaning                                                                                                           |
| ----------- | ----------------------------------------------------------------------------------------------------------------- |
| `id`        | same as the file name: `a-z`, `0-9` and `-`                                                                       |
| `method`    | `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS` or `ANY`                                               |
| `url`       | a path, or `{ regex: "...", ignoreCase: true }`                                                                   |
| `order`     | decides between regex URLs; lower wins, default 0                                                                 |
| `state`     | the store this mock uses                                                                                          |
| `default`   | response id when no matcher matches                                                                               |
| `responses` | response id, then the response                                                                                    |
| `matchers`  | a list, checked from the top                                                                                      |
| `check`     | sample request for comparing with the real API: `url`, `body`, and `send: true` to allow methods other than `GET` |

### A response

| Key       | Meaning                                                                  |
| --------- | ------------------------------------------------------------------------ |
| `label`   | name shown in the app, in `th` and `en`                                  |
| `status`  | HTTP status, default 200                                                 |
| `headers` | a text, or a list of texts, for each header                              |
| `body`    | JSON or text, with [templates](responses.md#use-values-from-the-request) |
| `delayMs` | wait before answering                                                    |
| `fault`   | `timeout`, `reset` or `empty`                                            |
| `state`   | one of `add`, `update` (`key` and `value`), `remove` or `clear: true`    |

### A matcher

| Key          | Meaning                                                         |
| ------------ | --------------------------------------------------------------- |
| `id`         | name of the matcher                                             |
| `query`      | params that must match                                          |
| `exactQuery` | `true` refuses other params                                     |
| `headers`    | headers that must match                                         |
| `body`       | `{ fields: { ... } }`, or `{ regex: "..." }` for the whole body |
| `state`      | `empty`, `has` or `missing`                                     |
| `response`   | id of a response in this mock                                   |
| `check`      | sample request of this matcher                                  |

A condition is a value, `{ regex: "..." }`, `{ exists: true }` for any value, or `{ exists: false }` for absent.

The app also writes `off` for rows that are turned off and `notes` for descriptions. Neither affects matching.

## Editor help

The JSON Schemas of both files are written to `packages/schema/dist` when you build the repo. An editor that supports YAML schemas can use them to complete and check keys.
