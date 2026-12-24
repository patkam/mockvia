# Mockvia

**English** · [ไทย](README.th.md)

Mockvia will let QA set up mock APIs without code: write a URL, add conditions on the query or body, add responses, and wire each condition to the response it returns. It is a sibling of [Probevia](https://github.com/patkam/probevia).

Early development: only the project file format works today. There is no mock server and no app yet.

## Project files

A project is a folder with `mockvia.yaml` and one file per mock in `routes/`. See [examples/shop-demo](examples/shop-demo) for a complete one.

`packages/schema` reads, checks and saves these files, and its build writes their JSON Schema to `packages/schema/dist`. Error messages are in Thai and point at the file and line.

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
