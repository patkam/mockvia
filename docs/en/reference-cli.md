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
mockvia serve [folder] [--port <number>] [--control-port <number>]
```

Runs the mock server and the control API without the app. The folder defaults to the current one. The options replace the ports in `mockvia.yaml`, and 0 picks a free port. Stop it with Ctrl+C.

## Commands for a running server

These control the server in the app or in `mockvia serve`. They use `controlPort` from the `mockvia.yaml` in the current folder, or 4100. `--url <URL>` names another control API. `--session <name>` limits the command to one [session](overrides-and-presets.md#run-tests-at-the-same-time-with-sessions).

### match

```sh
mockvia match <method> <url> [--body <file>] [--header "Name: value"] [--session <name>] [--url <URL>]
```

Tells which response a request would get and why the other matchers miss, without sending it. `--header` can be repeated.

### override

```sh
mockvia override <mock> <response> [--session <name>] [--url <URL>]
```

Forces a response for every request to the mock.

### preset apply

```sh
mockvia preset apply <name> [--session <name>] [--url <URL>]
```

Applies a preset. Mocks outside it go back to their matchers.

### reset

```sh
mockvia reset [--session <name>] [--url <URL>]
```

Removes every override.

### state reset

```sh
mockvia state reset [store] [--session <name>] [--url <URL>]
```

Puts one store, or all of them, back to the seed.

## Commands for project files

These work on the files, so no server is needed.

### import

```sh
mockvia import <file or URL> [folder] [--dry-run] [--overwrite] [--base-path | --no-base-path]
```

Makes mocks from OpenAPI 3, Swagger 2.0 or Postman Collection v2.1.

| Option           | Meaning                                          |
| ---------------- | ------------------------------------------------ |
| `--dry-run`      | show the result without saving                   |
| `--overwrite`    | replace mocks that already exist                 |
| `--base-path`    | always start URLs with the base path in the file |
| `--no-base-path` | never do so                                      |

### drift

```sh
mockvia drift [folder] [--openapi <file or URL>] [--live]
```

Compares mocks with OpenAPI, and also with the real API when you add `--live`. See [Find outdated mocks](import.md#find-outdated-mocks).
