# Force responses with overrides and presets

**English** · [ไทย](../th/overrides-and-presets.md)

An override makes a mock give one response to every request, without checking its matchers. Use it to see how a page handles an error without changing what you send.

## Force one response

1. Open **Mocks** and find the mock.
2. Choose the response to force. The next request gets it, with no restart.
3. To go back, choose **By matcher**.

**Reset all** returns every mock to its matchers. The bar at the bottom shows how many mocks are overridden. Overrides are kept in memory, so closing the app clears them.

## Force many at once

A preset is a named set of overrides, such as "everything down".

1. Open **Presets** and choose **New preset**.
2. Name it, and choose a response for each mock it should force.
3. Choose **Apply**. Mocks that are not in the preset go back to their matchers.

![Two presets, one in use](../images/en/presets.png)

If you have already forced some responses by hand, **Save current overrides** makes a preset from them.

Presets are saved in `mockvia.yaml`, so your team gets them too:

```yaml
name: shop-demo
presets:
  ระบบล่ม:
    post-orders: error-500
    get-cart: error-500
```

## From a script or CI

```sh
mockvia override post-orders slow
mockvia preset apply ระบบล่ม
mockvia reset
```

These control the server that is running, in the app or with `mockvia serve`. Tests that rely only on matchers can run together. Tests that force responses or use state need a session each, or have to run one at a time.

## Run tests at the same time with sessions

A session has its own overrides, preset, state and coverage. [Probevia](probevia.md#run-tests-at-the-same-time) 0.1.6 or later gives each test one by itself. With other tools, give each test a name of its own, and send it with every request:

```sh
mockvia override post-orders error-500 --session test-1
curl -X POST http://127.0.0.1:4000/orders -H 'X-Mockvia-Session: test-1'
```

- A page that cannot add a header can use a cookie named `mockvia_session`. The header wins when both are there.
- A new session starts from the matchers and the seed. It does not take over the shared overrides or data.
- A request without a session uses the shared overrides and data, as before.
- A session goes away after 30 minutes without a request. There can be 500 at once, and after that the one unused for longest makes room.

**Sessions** in the app shows each one with its overrides and data. **Show requests** opens the request log for that session.

The [example project](../../examples/shop-demo/tests/sessions.mjs) has five tests that force different responses at the same time. With the project running, try them from a clone of the repository:

```sh
node --test examples/shop-demo/tests/sessions.mjs
```
