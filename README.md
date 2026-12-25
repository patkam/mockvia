# Mockvia

**English** · [ไทย](README.th.md)

Mockvia will let QA set up mock APIs without code: write a URL, add conditions on the query or body, add responses, and wire each condition to the response it returns. It is a sibling of [Probevia](https://github.com/patkam/probevia).

Early development: the project files and the mock server work today. There is no app and no CLI yet.

## Project files

A project is a folder with `mockvia.yaml` and one file per mock in `routes/`. See [examples/shop-demo](examples/shop-demo) for a complete one.

`packages/schema` reads, checks and saves these files, and its build writes their JSON Schema to `packages/schema/dist`. Error messages are in Thai and point at the file and line.

The server reloads these files when they change. Responses can use values from the request, such as `{{body.name}}`, `{{params.id}}` and `{{query.page | 1}}`, and can remember items in a store that starts from `state/<name>.json`. [ADR 0003](docs/adr/0003-mock-server.md) (in Thai) has the details.

## Try the server

After `pnpm install` and `pnpm build`, in a POSIX shell:

```sh
node --input-type=module -e '
import { startProject } from "./packages/engine/dist/index.js";
const { url } = await startProject("examples/shop-demo");
console.log(url);
'
```

```sh
curl -X POST 'http://127.0.0.1:4000/users/search?name=xxx'
```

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
