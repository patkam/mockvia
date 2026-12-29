# Command line

**English** · [ไทย](../th/reference-cli.md)

[Install the command](install.md#install-the-command-line) first. Its messages are in Thai. `mockvia <command> --help` shows the options.

| Exit code | Meaning                                                         |
| --------- | --------------------------------------------------------------- |
| 0         | it worked                                                       |
| 1         | the answer is no: no response matches, or a mock is outdated    |
| 2         | it failed, such as a wrong option or a file that cannot be read |

## serve

```sh
mockvia serve [folder] [--port <number>] [--control-port <number>] [--cors <origins>] [--host <address>] [--token <text>] [--mock-token <text>] [--read-only] [--public-url <URL>] [--resource <file>] [--git-url <URL>] [--git-branch <name>] [--git-folder <path>]
```

Runs the mock server and the control API without the app. The folder defaults to the current one. The options replace the settings in `mockvia.yaml`, and port 0 picks a free port. Stop it with Ctrl+C.

Every option is also an environment variable. For example, `--control-port` is `MOCKVIA_CONTROL_PORT`.

### Serve a db.json

`mockvia serve --resource db.json` serves a JSON file in the style of json-server, without a project. The data goes back to the file each time the server starts. See [Create an API from a db.json](resources.md).

### Share one server with a team

By default only programs on the same computer can connect. To open the server to others, choose a `--host` and a token of at least 16 characters. Without a token it does not start.

```sh
export MOCKVIA_TOKEN="$(openssl rand -hex 32)" && mockvia serve --host 0.0.0.0
```

| Option          | Meaning                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| `--graphql-url` | GraphQL schema only: URL that answers GraphQL, `/graphql` when left out                                |
| `--host`        | the address to listen on; `0.0.0.0` accepts every computer                                             |
| `--token`       | callers of the control API must send it; prefer `MOCKVIA_TOKEN`, because other users can see options   |
| `--mock-token`  | callers of the mocks must send this one in the `X-Mockvia-Token` header; without it the mocks are open |
| `--read-only`   | nobody can change overrides, state, the log or coverage through the control API                        |
| `--cors`        | web pages that may call the mocks, separated by commas; or `true` for all, `false` for no CORS headers |
| `--public-url`  | the URL that others use for the mocks, when the server is behind a reverse proxy                       |

Tokens travel as plain text over `http://`. Put a reverse proxy with HTTPS in front when the network is not your own, and keep real customer data out of mocks. `mockvia serve` never records.

### See the server in the app

In **Settings**, choose **Connect to a team server** and enter the URL of the control API and the token. The app keeps the token in the keychain of the computer. You can then see everyone's requests, sessions and coverage, force responses, and load the mocks again after a push. The status bar shows when you are using a team server. Mocks are edited in a project on your computer.

### Load the project from git

```sh
MOCKVIA_GIT_TOKEN=<token> mockvia serve --git-url https://github.com/acme/mocks.git --git-branch main --git-folder shop
```

| Option         | Meaning                                         |
| -------------- | ----------------------------------------------- |
| `--git-url`    | the repository, instead of a folder             |
| `--git-branch` | the branch; the default branch when left out    |
| `--git-folder` | the folder of the project inside the repository |

`git` must be installed. For a private repository over HTTPS, put an access token in `MOCKVIA_GIT_TOKEN`. Edit and push the mocks, then call `POST /__mockvia/reload` to pull them. If the new files have an error, the previous mocks stay in use.

### Run in Docker

In a clone of this repository:

```sh
docker build -t mockvia .
docker run -p 4000:4000 -p 4100:4100 -e MOCKVIA_TOKEN -v "$PWD/examples/shop-demo:/project:ro" mockvia
```

The image serves the project in `/project`, or the one in `MOCKVIA_GIT_URL`. It listens on every address, so it needs `MOCKVIA_TOKEN`. It does not run as root, and its health check is `mockvia health`.

## Commands for a running server

These control the server in the app or in `mockvia serve`. They use `controlPort` from the `mockvia.yaml` in the current folder, or 4100. `--url <URL>` names another control API, and `--token` or `MOCKVIA_TOKEN` is its token. `--session <name>` limits the command to one [session](overrides-and-presets.md#run-tests-at-the-same-time-with-sessions).

### health

```sh
mockvia health [--session <name>] [--url <URL>] [--token <text>]
```

Tells whether the server answers.

### match

```sh
mockvia match <method> <url> [--body <file>] [--header "Name: value"] [--session <name>] [--url <URL>] [--token <text>]
```

Tells which response a request would get and why the other matchers miss, without sending it. `--header` can be repeated.

### override

```sh
mockvia override <mock> <response> [--session <name>] [--url <URL>] [--token <text>]
```

Forces a response for every request to the mock.

### preset apply

```sh
mockvia preset apply <name> [--session <name>] [--url <URL>] [--token <text>]
```

Applies a preset. Mocks outside it go back to their matchers.

### reset

```sh
mockvia reset [--session <name>] [--url <URL>] [--token <text>]
```

Removes every override.

### state reset

```sh
mockvia state reset [store] [--session <name>] [--url <URL>] [--token <text>]
```

Puts one store, or all of them, back to the seed.

## Commands for project files

These work on the files, so no server is needed.

### import

```sh
mockvia import <file or URL> [folder] [--dry-run] [--overwrite] [--base-path | --no-base-path] [--prefix <path>] [--graphql-url <path>] [--host <host>] [--path <path>] [--merge-ids]
```

Makes mocks from OpenAPI 3, Swagger 2.0, a [GraphQL schema](graphql.md), Postman Collection v2.1 or [HAR](import.md#import-a-har-file). A `db.json` in the style of json-server becomes a [resource](resources.md) instead, and the project is created if the folder has none.

| Option           | Meaning                                                  |
| ---------------- | -------------------------------------------------------- |
| `--dry-run`      | show the result without saving                           |
| `--overwrite`    | replace mocks that already exist                         |
| `--base-path`    | always start URLs with the base path in the file         |
| `--no-base-path` | never do so                                              |
| `--prefix`       | path that starts the URLs of a `db.json`, such as `/api` |
| `--host`         | HAR only: import this host, can be repeated              |
| `--path`         | HAR only: import this path and below, can be repeated    |
| `--merge-ids`    | HAR only: join paths that differ only by id              |

### drift

```sh
mockvia drift [folder] [--openapi <file or URL>] [--live]
```

Compares mocks with the OpenAPI file and the GraphQL schema of the project, and also with the real API when you add `--live`. See [Find outdated mocks](import.md#find-outdated-mocks).

### mcp

```sh
mockvia mcp [folder] [--read-only] [--url <URL>] [--token <text>]
```

Lets Claude read and change the mocks in the folder over MCP. Claude's own program starts this command, so you do not run it yourself. See [Let Claude manage the mocks](claude.md).

| Option        | Meaning                                                                                                               |
| ------------- | --------------------------------------------------------------------------------------------------------------------- |
| `--read-only` | Claude can only look                                                                                                  |
| `--url`       | a control API on this computer, whichever project it serves; the default is `controlPort` from the project's settings |
| `--token`     | the token of the control API; prefer `MOCKVIA_TOKEN`                                                                  |
