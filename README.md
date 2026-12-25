# Mockvia

**English** · [ไทย](README.th.md)

Mockvia lets QA set up mock APIs without code: write a URL, add conditions on the query or body, add responses, and wire each condition to the response it returns. It is a sibling of [Probevia](https://github.com/patkam/probevia).

Early development: the desktop app and the mock server work when built from source. There is no installer yet, and the CLI is not on npm.

## The app

Create or open a project, press Start, and point the app under test at `http://127.0.0.1:4000`. In the app you can:

- write a matcher as query params, headers and a JSON body, or paste a cURL command
- wire each matcher to a response, and drag to change which one is checked first
- type a request and see which response it gets and why the other matchers miss, before saving
- force one response with a click, or many at once with a preset
- see every request that came in, and turn one into a mock or a matcher
- edit the items that mocks remember between requests
- send requests that have no mock on to the real API, and record its answers as mocks
- import mocks from OpenAPI 3, Swagger 2.0 or a Postman Collection v2.1
- find mocks that no longer match OpenAPI or the real API, and fix them there

The app is in Thai and English. To run it from source you need [Rust and the Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) as well as the tools under Develop:

```sh
pnpm install
pnpm tauri dev
```

[ADR 0004](docs/adr/0004-desktop-app.md) (in Thai) has the details.

## Project files

A project is a folder with `mockvia.yaml` and one file per mock in `routes/`. See [examples/shop-demo](examples/shop-demo) for a complete one.

`packages/schema` reads, checks and saves these files, and its build writes their JSON Schema to `packages/schema/dist`. Error messages are in Thai and point at the file and line.

The server reloads these files when they change. Responses can use values from the request, such as `{{body.name}}`, `{{params.id}}` and `{{query.page | 1}}`, and can remember items in a store that starts from `state/<name>.json`. [ADR 0003](docs/adr/0003-mock-server.md) (in Thai) has the details.

## Use the real API for the rest

Set the target in `mockvia.yaml` or on the app's Record page. Requests without a mock go there:

```yaml
proxy:
  target: https://api.example.com/v1
  headers: { Authorization: "Bearer ${API_TOKEN}" }
  record: [/api/*]
```

Values such as `${API_TOKEN}` come from a `.env` file in the project, or from environment variables that start with `MOCKVIA_`. Keep `.env` out of git; the app adds it to `.gitignore` when it writes one. While you record, answers wait on the Record page until you review and save them, and values under names such as `password` and `token` are replaced with `***`. Use a test API: with `headers` set, any page open on your computer can call the real API through the mock server. [ADR 0005](docs/adr/0005-proxy-and-record.md) (in Thai) has the details.

## Find outdated mocks

Set an OpenAPI file or URL in Settings, or as `openapi:` in `mockvia.yaml`, then compare on the Outdated mocks page or, after `pnpm build`, with:

```sh
node packages/cli/dist/main.js drift examples/shop-demo
```

It names each mock and field that differs, and exits with 0 when all match, 1 when a mock is outdated and 2 when nothing could be checked. `--openapi <file or URL>` uses another spec, and `--live` compares with `proxy.target`, where only `GET` is sent to the real API unless a mock allows more. Results are kept in `.mockvia/`, outside git and without values from the answers. [ADR 0006](docs/adr/0006-import-and-drift.md) (in Thai) has the details.

## Use the command line

`mockvia serve` runs the same server without the app, for example in CI. After `pnpm install` and `pnpm build`, in a POSIX shell:

```sh
alias mockvia="node $PWD/packages/cli/dist/main.js"
mockvia serve examples/shop-demo
```

It stops with Ctrl+C and closes its ports. While it or the app runs, other commands control it from another shell:

```sh
mockvia match POST '/users/search?name=xxx'
mockvia override post-orders slow
mockvia preset apply ระบบล่ม
mockvia reset
mockvia state reset
mockvia import openapi.yaml --dry-run
```

`match` tells which response a request would get and why the other matchers do not match, without sending it. Commands exit with 0 when they succeed, 1 when the answer is no, such as no matching response, and 2 when they fail. `mockvia <command> --help` lists the options.

## Control API

Test tools can do the same over HTTP at `http://127.0.0.1:4100/__mockvia`: read the mocks and the request log, force responses, apply presets, change state, and see how often each wire was used. The full list is an OpenAPI document at `/__mockvia/openapi.json`. The API only answers programs on the same computer, not web pages. In this repo, `packages/control-client` is a typed client. The port is `controlPort` in `mockvia.yaml`. [ADR 0007](docs/adr/0007-control-api-and-cli.md) (in Thai) has the details.

To see mocks in a web page, run `node examples/shop-demo/web/serve.mjs` next to `mockvia serve examples/shop-demo`, and open `http://127.0.0.1:5173/login?api=http://127.0.0.1:4000`. Sign in with `user` and `1234`.

## Develop

Needs Node.js 22.18 or later and pnpm.

```sh
pnpm install
pnpm build
pnpm test
```

[AGENTS.md](AGENTS.md) has the working rules and [docs/adr](docs/adr) the decisions (both in Thai).

## License

[MIT](LICENSE)
