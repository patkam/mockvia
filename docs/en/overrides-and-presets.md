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

These control the server that is running, in the app or with `mockvia serve`. An override affects the whole server, so run tests that use one at a time. Tests that rely only on matchers can run together.
