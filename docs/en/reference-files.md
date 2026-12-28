# Project files

**English** · [ไทย](../th/reference-files.md)

A project is a folder that you can keep in git. The app and `mockvia serve` read the same files, and reload them when they change. If a changed file has an error, the previous mocks stay in use and the error names the file and line.

```text
shop-demo/
  mockvia.yaml          the project
  routes/<id>.yaml      one file per mock
  state/<name>.json     the first items of a store
  resources/<name>.json the first data of a resource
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

| Key              | Meaning                                                                                                             | Default     |
| ---------------- | ------------------------------------------------------------------------------------------------------------------- | ----------- |
| `schemaVersion`  | version of the file format                                                                                          | `1`         |
| `name`           | project name, required                                                                                              |             |
| `port`           | port of the mock server                                                                                             | `4000`      |
| `host`           | address that `mockvia serve` listens on; others than `127.0.0.1` need a token, and the app ignores it               | `127.0.0.1` |
| `controlPort`    | port of the control API                                                                                             | `4100`      |
| `cors`           | answer preflight requests and add CORS headers; a list such as `[https://app.example.com]` limits it to those pages | `true`      |
| `matchHeader`    | add `X-Mockvia-Match` to responses                                                                                  | `true`      |
| `timeoutMs`      | longest wait of the `timeout` fault                                                                                 | `120000`    |
| `matchBodyBytes` | largest body that matchers read                                                                                     | `1048576`   |
| `openapi`        | file or URL to compare mocks with                                                                                   |             |
| `graphql`        | file or URL of the [GraphQL schema](graphql.md#find-outdated-mocks) to compare mocks with                           |             |
| `presets`        | preset name, then mock id and response id                                                                           |             |
| `state`          | settings of each store: `key` (default `id`) and `limit` (default `1000`)                                           |             |
| `resources`      | settings of each resource: `prefix`, `newId` (`number` or `uuid`) and `persist` (default `false`)                   |             |
| `fake`           | settings of [made-up data](responses.md#make-up-realistic-data): `locale` (`th` or `en`, default `th`) and `seed`   |             |
| `proxy`          | the real API: `target`, `headers` and `record`                                                                      |             |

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
| `graphql`   | answer only this [GraphQL](graphql.md) operation, see below                                                       |
| `websocket` | accept [WebSocket](websocket.md) connections instead of requests, see below                                       |
| `order`     | decides between regex URLs; lower wins, default 0                                                                 |
| `state`     | the store this mock uses                                                                                          |
| `default`   | response id when no matcher matches                                                                               |
| `responses` | response id, then the response                                                                                    |
| `matchers`  | a list, checked from the top                                                                                      |
| `check`     | sample request for comparing with the real API: `url`, `body`, and `send: true` to allow methods other than `GET` |

### graphql

The mock then answers a GraphQL operation instead of every request at the URL. `method` must be `POST`, which also accepts `GET`. `graphql: {}` answers every operation.

| Key         | Meaning                                                            |
| ----------- | ------------------------------------------------------------------ |
| `type`      | `query` or `mutation`; both when left out                          |
| `operation` | the operation name that the app sends                              |
| `field`     | a field asked for at the top level, for when the name is not known |

### websocket

The mock then accepts WebSocket connections at the URL. `method` must be `GET`. The key `default` is the reply to a message that no matcher matches.

| Key       | Meaning                                                                          |
| --------- | -------------------------------------------------------------------------------- |
| `connect` | id of the response sent on connect, when no matcher with `when: connect` matches |

### A response

| Key        | Meaning                                                                                     |
| ---------- | ------------------------------------------------------------------------------------------- |
| `label`    | name shown in the app, in `th` and `en`                                                     |
| `status`   | HTTP status, default 200                                                                    |
| `headers`  | a text, or a list of texts, for each header                                                 |
| `body`     | JSON or text, with [templates](responses.md#use-values-from-the-request)                    |
| `resource` | answer from the data of this [resource](resources.md); without `status`, `body` and `state` |
| `delayMs`  | wait before answering                                                                       |
| `fault`    | `timeout`, `reset` or `empty`                                                               |
| `state`    | one of `add`, `update` (`key` and `value`), `remove` or `clear: true`                       |
| `messages` | WebSocket mocks only: a list of messages, see below                                         |
| `fake`     | `locale` of [made-up data](responses.md#make-up-realistic-data): `th` or `en`               |

A response of a WebSocket mock has only `label`, `messages`, `state` and `fake`. Each message has one of `body`, `close` and `fault`. The last two end the list.

| Key in a message | Meaning                                                                             |
| ---------------- | ----------------------------------------------------------------------------------- |
| `body`           | JSON or text to send, with templates                                                |
| `close`          | close the connection: `{ code: 4001, reason: "..." }`; `code` is 1000 when left out |
| `fault`          | `reset` cuts the connection, `timeout` stops replying                               |
| `delayMs`        | wait before this message                                                            |

### A matcher

| Key          | Meaning                                                                                       |
| ------------ | --------------------------------------------------------------------------------------------- |
| `id`         | name of the matcher                                                                           |
| `when`       | WebSocket mocks only: `connect` checks the connection, and leaving it out checks each message |
| `query`      | params that must match                                                                        |
| `exactQuery` | `true` refuses other params                                                                   |
| `headers`    | headers that must match                                                                       |
| `body`       | `{ fields: { ... } }`, or `{ regex: "..." }` for the whole body                               |
| `groups`     | groups of conditions, see below                                                               |
| `state`      | `empty`, `has` or `missing`                                                                   |
| `response`   | id of a response in this mock                                                                 |
| `check`      | sample request of this matcher                                                                |

A condition is a value, `{ regex: "..." }`, `{ exists: true }` for any value, `{ exists: false }` for absent, or `{ not: ... }` around a value or a regex.

Each entry of `groups` is `{ all: [...] }` or `{ any: [...] }`. Every group must be met, together with the other conditions of the matcher. An item in the list is one of these:

| Item                               | Meaning                                                          |
| ---------------------------------- | ---------------------------------------------------------------- |
| `{ query: type, is: vip }`         | a query param                                                    |
| `{ header: X-Type, is: vip }`      | a header                                                         |
| `{ body: user.type, is: vip }`     | a field of the body                                              |
| `{ text: { regex: "..." } }`       | the whole body as text, or `{ text: { not: { regex: "..." } } }` |
| `{ all: [...] }`, `{ any: [...] }` | a group inside the group; it cannot hold another group           |

`off: true` turns one item off and `note` describes it. Mockvia writes `schemaVersion: 2` when it saves a mock that uses `groups` or `not`, so that an older Mockvia asks for an update instead of misreading the file. Files without them stay at version 1.

The app also writes `off` for rows that are turned off and `notes` for descriptions. Neither affects matching.

## resources/&lt;name&gt;.json

An object in the style of json-server, where each key is a list or an object. Its settings go under `resources` in `mockvia.yaml`, and are optional. See [Create an API from a db.json](resources.md). A mock that uses `resource`, `graphql` or `websocket` is also saved as `schemaVersion: 2`.

## Editor help

The JSON Schemas of both files are written to `packages/schema/dist` when you build the repo. An editor that supports YAML schemas can use them to complete and check keys.
