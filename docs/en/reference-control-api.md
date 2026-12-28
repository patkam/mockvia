# Control API

**English** · [ไทย](../th/reference-control-api.md)

Test tools use this API to read and control a running mock server. It starts with the server, in the app or with `mockvia serve`, at `http://127.0.0.1:4100/__mockvia`. Change the port with `controlPort` in `mockvia.yaml`.

By default it has no password and answers only programs on the same computer. A server that is [shared with a team](reference-cli.md#share-one-server-with-a-team) has a token, and every call must send it:

```sh
curl -H "Authorization: Bearer $MOCKVIA_TOKEN" http://mock.team:4100/__mockvia/health
```

It always refuses requests from web pages, so call it from Node.js or a shell and not from code inside a page.

The full description of every request and answer is an OpenAPI document at `/__mockvia/openapi.json`.

## Endpoints

Paths are below `/__mockvia`.

| Endpoint                            | What it does                                                                     |
| ----------------------------------- | -------------------------------------------------------------------------------- |
| `GET /health`                       | status, version, project name, folder and ports                                  |
| `POST /reload`                      | read the project again, after pulling it when it comes from git                  |
| `GET /routes`                       | every mock with its responses, matchers, default and override, and the presets   |
| `PUT /routes/{routeId}/override`    | force a response: `{ "response": "error-500" }`                                  |
| `DELETE /routes/{routeId}/override` | remove that override                                                             |
| `PUT /preset`                       | apply a preset: `{ "name": "everything down" }`                                  |
| `POST /reset`                       | remove every override                                                            |
| `GET /log`                          | requests, oldest first; `?after=<id>`, `?before=<id>` and `?route=<mock>` filter |
| `GET /ws`                           | open [WebSocket](websocket.md) connections, oldest first                         |
| `POST /ws/{routeId}/send`           | send a message to those connections, see [below](#websocket)                     |
| `DELETE /log`                       | clear the log                                                                    |
| `POST /match`                       | which response a request would get, without sending it                           |
| `GET /coverage`                     | every wire, and how often it was used                                            |
| `POST /coverage/start`              | start counting again                                                             |
| `GET /state/{name}`                 | items in a store, or in a collection as `db.posts`                               |
| `PUT /state/{name}`                 | replace the items: `{ "items": [] }`                                             |
| `POST /state/reset`                 | back to the seed; `{ "name": "cart" }` for one store                             |
| `GET /sessions`                     | sessions in use, latest first, with their overrides and state counts             |
| `DELETE /sessions/{name}`           | end a session                                                                    |
| `GET /drift`                        | result of the last check for outdated mocks                                      |
| `POST /drift`                       | check now: `{ "against": "openapi" }` or `"live"`, and `"route"` for one mock    |
| `GET /openapi.json`                 | the OpenAPI document                                                             |

## Examples

Force an error, then go back to the matchers:

```sh
curl -X PUT http://127.0.0.1:4100/__mockvia/routes/post-orders/override \
  -H 'Content-Type: application/json' \
  -d '{ "response": "error-500" }'
curl -X POST http://127.0.0.1:4100/__mockvia/reset
```

Ask which response a request would get. The request's `body` is text:

```sh
curl -X POST http://127.0.0.1:4100/__mockvia/match \
  -H 'Content-Type: application/json' \
  -d '{ "method": "POST", "url": "/users/search?name=xxx" }'
```

## Sessions

Add `?session=<name>` to control one [session](overrides-and-presets.md#run-tests-at-the-same-time-with-sessions). It works for overrides, presets, `/reset`, `/routes`, `/match`, state, the log and coverage:

```sh
curl -X PUT 'http://127.0.0.1:4100/__mockvia/preset?session=test-1' \
  -H 'Content-Type: application/json' \
  -d '{ "name": "ระบบล่ม" }'
```

Without a session, overrides, presets and state are the shared ones, and the log and coverage cover every request. `DELETE /log` without a session clears the requests of every session too.

A name has no spaces and only ASCII characters. Changing something starts the session, and reading does not. A Mockvia without sessions answers `GET /sessions` with `ENDPOINT_NOT_FOUND`.

## Wait for new requests

`GET /log` returns `lastId`. Keep it, act on the page, then ask for `/log?after=<lastId>` to get only the requests that came after. `logId` changes when the log is cleared or the server restarts.

## GraphQL

A request in the log, and the answer of `/match`, has `graphql` with the `type`, `name` and top-level `fields` of the operation. In `/routes` and `/coverage`, `graphql` is the operation that the mock answers. For `/drift`, `openapi` also compares [GraphQL mocks](graphql.md) with the schema of the project.

## WebSocket

Send a message to every open connection of a [WebSocket mock](websocket.md), or to one of them with `connection`. In place of `body`, use `response` for a response of the mock, or `close` or `fault` to end the connection:

```sh
curl -X POST http://127.0.0.1:4100/__mockvia/ws/order-status/send \
  -H 'Content-Type: application/json' \
  -d '{ "body": { "status": "cancelled" } }'
```

The answer is `{ "sent": [12] }` with the numbers of the connections, and an empty list when none is open. The number is also the `id` of the connection in the log. Its entry there has `websocket` with the latest `messages`, the `count` of all of them, and `closed` once it has ended. The entry changes while the connection is open, so ask for it again with `after` and `before`.

`/match` takes `"websocket": "connect"` or `"message"` with the message in `body`, and answers with the `messages` to send. In `/coverage`, a wire with `"when": "connect"` is the one for connecting.

## Coverage

A wire is a matcher and the response it leads to, or the default. Answers that came from an override are counted apart, because they do not show that the matcher works. Counts start when the project opens and are kept in memory.

## Errors

An error has a fixed `code` for programs and a `message` in Thai for people:

```json
{ "error": { "code": "ROUTE_NOT_FOUND", "message": "..." } }
```

| Code                   | Status | Meaning                                                                            |
| ---------------------- | ------ | ---------------------------------------------------------------------------------- |
| `INVALID_REQUEST`      | 400    | the body or query is wrong                                                         |
| `STATE_ITEM_INVALID`   | 400    | an item has no key, or two share one                                               |
| `UNAUTHORIZED`         | 401    | the token is missing or wrong                                                      |
| `NOT_ALLOWED`          | 403    | called from a web page, or from another computer without a token set on the server |
| `READ_ONLY`            | 403    | the server was started with `--read-only`                                          |
| `ROUTE_NOT_FOUND`      | 404    | no such mock                                                                       |
| `RESPONSE_NOT_FOUND`   | 404    | the mock has no such response                                                      |
| `PRESET_NOT_FOUND`     | 404    | no such preset                                                                     |
| `STATE_NOT_FOUND`      | 404    | no such store                                                                      |
| `CONNECTION_NOT_FOUND` | 404    | no open connection with this number                                                |
| `ENDPOINT_NOT_FOUND`   | 404    | no such endpoint                                                                   |
| `PROJECT_PROBLEM`      | 422    | the project is not ready, such as no OpenAPI file                                  |
| `SOURCE_UNAVAILABLE`   | 502    | the project could not be pulled from git                                           |
| `INTERNAL`             | 500    | a bug in Mockvia                                                                   |

## From TypeScript

In this repo, `packages/control-client` is a client with types. It is not on npm.

```ts
import { ControlClient } from "@mockvia/control-client";

const mockvia = new ControlClient("http://127.0.0.1:4100");
await mockvia.applyPreset("everything down");
const { entries } = await mockvia.log({ route: "post-orders" });
await mockvia.reset();

const own = mockvia.withSession("test-1");
await own.setOverride("post-orders", "error-500");
await mockvia.endSession("test-1");

const team = new ControlClient("https://control.mock.team", "test-1", token);
```
