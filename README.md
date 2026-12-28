# Mockvia

**English** · [ไทย](README.th.md)

Mockvia lets QA set up mock APIs without code: write a URL, add conditions on the query or body, add responses, and wire each condition to the response it returns. It is a sibling of [Probevia](https://github.com/patkam/probevia).

![A login mock with two matchers wired to two responses](docs/images/en/mock.png)

## Install

Download the installer for Windows or macOS from [Releases](https://github.com/patkam/mockvia/releases). It includes everything the app needs. The installers are not signed, so [the install page](docs/en/install.md) shows how to open them.

Then follow the [quick start](docs/en/quick-start.md) to mock a login. All the pages are in [the docs](docs/en/README.md).

## The app

Create or open a project, press Start, and point the app under test at `http://127.0.0.1:4000`. In the app you can:

- write a matcher as query params, headers and a JSON body, or paste a cURL command
- wire each matcher to a response, and drag to change which one is checked first
- type a request and see which response it gets and why the other matchers miss, before saving
- force one response with a click, or many at once with a preset
- see every request that came in, and turn one into a mock or a matcher
- edit the items that mocks remember between requests
- send requests that have no mock on to the real API, and record its answers as mocks
- mock GraphQL queries and mutations one by one, by their variables
- mock a WebSocket: send messages in order, reply to messages, send one by hand, or cut the connection
- import mocks from OpenAPI 3, Swagger 2.0, a GraphQL schema, a Postman Collection v2.1 or a HAR file from DevTools
- turn a `db.json` into an API that adds, edits, deletes, filters and pages, as json-server does
- fill responses with realistic Thai or English names, addresses and lists, the same on every run if you want
- find mocks that no longer match OpenAPI, the GraphQL schema or the real API, and fix them there
- let Claude read, create and change the mocks on your computer
- connect to a server that the whole team uses

The app is in Thai and English. It runs on your computer, with no account and no telemetry.

## Command line and control API

Install the command with `npm install --global @mockvia/cli`. `mockvia serve` runs the same server without the app, for example in CI, and other commands control it while it runs:

```sh
mockvia serve examples/shop-demo
mockvia match POST '/users/search?name=xxx'
mockvia preset apply ระบบล่ม
mockvia drift examples/shop-demo
```

`mockvia mcp` lets [Claude](docs/en/claude.md) read, create and change the mocks. Test tools can do the same as the commands over HTTP. See the [command line](docs/en/reference-cli.md), the [control API](docs/en/reference-control-api.md) and the [project files](docs/en/reference-files.md). To run one server for a team, with Docker or without it, see [the deploy guide](docs/en/deploy.md).

To see mocks in a web page, run `node examples/shop-demo/web/serve.mjs` next to `mockvia serve examples/shop-demo`, and open `http://127.0.0.1:5173/login?api=http://127.0.0.1:4000`. Sign in with `user` and `1234`. From there, the products come from a GraphQL mock, and the status of an order changes over a WebSocket. `node --test examples/shop-demo/tests/sessions.mjs` runs five tests at the same time against the same mocks.

## Develop

Needs Node.js 22.18 or later and pnpm.

```sh
pnpm install
pnpm build
pnpm test
```

To use the command line from the repo, in a POSIX shell:

```sh
alias mockvia="node $PWD/packages/cli/dist/main.js"
```

To run the app you also need [Rust and the Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). The second command makes the installer for your computer:

```sh
pnpm tauri dev
pnpm tauri build
```

[AGENTS.md](AGENTS.md) has the working rules, [docs/adr](docs/adr) the decisions, and [ADR 0008](docs/adr/0008-installers-and-docs.md) how to release (all in Thai).

## License

[MIT](LICENSE)
