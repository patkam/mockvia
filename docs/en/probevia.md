# Use Mockvia with Probevia

**English** · [ไทย](../th/probevia.md)

[Probevia](https://github.com/patkam/probevia) runs tests in a browser. With Mockvia behind the page, a test can see a rejected password or a broken server without a real backend. This needs Probevia 0.1.5 or later.

## Connect them

1. Open the project in Mockvia and choose **Start**, or run `mockvia serve`.
2. In Probevia, open **Settings**, turn on Mockvia, and list the API addresses to send to it. In the config file it looks like this:

   ```yaml
   mockvia:
     url: http://127.0.0.1:4100
     intercept:
       - https://api.example.com/**
   ```

3. Run your tests.

`url` is the [control API](reference-control-api.md), not the mock server. Probevia catches the requests that the page sends to the addresses in `intercept` and passes them to Mockvia, so the page itself does not change. A request without a mock goes to the real API, or fails the test when you set `strict: true`.

## Let the matchers choose

Tests that send different data get different responses. With the login from the [quick start](quick-start.md), one test types `1234` and expects the home page, another types `12345` and expects an error. Neither needs anything about mocks in its steps.

## Force a response, and check what was sent

```yaml
steps:
  - mock: { preset: ระบบล่ม }
  - open: /checkout
  - click: { text: ยืนยันการสั่งซื้อ }
  - expectMock: { route: post-orders, response: error-500 }
  - expect: { text: ขออภัย ระบบขัดข้อง }
```

- `mock` forces a preset, or one response with `{ route: post-orders, response: slow }`. Probevia removes it when the test ends.
- `expectMock` checks that the page called the mock, and which response it got.
- Stores go back to their seed before each test.

After a run, each test has a **Mock** tab, and the report shows which wires no test has used. The [Probevia guide](https://probevia-docs.vercel.app/en/mockvia) has every setting and field, and [five tests](https://github.com/patkam/probevia/tree/main/examples/mockvia) run on the example project here.

## What does not work together yet

- Probevia 0.1.5 does not use [sessions](overrides-and-presets.md#run-tests-at-the-same-time-with-sessions). Do not run two sets of tests against one Mockvia at the same time, because they change each other's responses. For the same reason, do not point it at a [team server](deploy.md) that others are using.
- It does not send the token of a team server.
- It does not pass on WebSocket connections. To test a page with a [WebSocket mock](websocket.md), set the address in the page to the mock server.
- `expectMock` cannot name a [GraphQL](graphql.md) operation, but each operation has a mock of its own, so `route` tells them apart.
- Requests that your backend sends to another server do not pass through the browser. Set the base URL of that API in the backend to the mock server, `http://127.0.0.1:4000`.
