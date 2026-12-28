# Use Mockvia with Probevia

**English** · [ไทย](../th/probevia.md)

[Probevia](https://github.com/patkam/probevia) runs tests in a browser. With Mockvia behind the page, a test can see a rejected password or a broken server without a real backend.

## What works today

Mockvia's side is ready. Probevia does not have settings or steps for Mockvia yet, so for now you point the page at Mockvia yourself:

1. Set the API base URL of the app under test to `http://127.0.0.1:4000`.
2. Start the mock server in the app, or with `mockvia serve`.
3. Run your Probevia tests as usual.

Tests that send different data get different responses, because matchers choose them. With the login from the [quick start](quick-start.md), one test types `1234` and expects the home page, another types `12345` and expects an error. They can run at the same time.

## Force a response for one run

Do this from the script that starts the tests:

```sh
mockvia preset apply ระบบล่ม
mockvia reset
```

Run the tests between the two commands. These affect every request without a [session](overrides-and-presets.md#run-tests-at-the-same-time-with-sessions), so do not run other tests at the same time. When mocks remember data, run `mockvia state reset` before each run.

## Check what the page sent

After a run, the [control API](reference-control-api.md) has the requests and the wires that were used:

```sh
curl http://127.0.0.1:4100/__mockvia/log
curl http://127.0.0.1:4100/__mockvia/coverage
```

## Planned in Probevia

These are designed but not built, so test files cannot use them yet:

- sending the page's API requests to Mockvia without changing its base URL (`mockvia.intercept`)
- a `mock` step that forces a response or a preset, and resets it after the test
- an `expectMock` step that checks which response the page got
- tools for Claude in Probevia's MCP server
