# Mock a WebSocket

**English** · [ไทย](../th/websocket.md)

Pages with live data, such as an order status or a chat, keep a WebSocket open and wait for messages. A WebSocket mock accepts that connection at a URL, sends messages in order with a delay before each one, and replies to the messages it receives.

## Make one

1. Open **Mocks** and choose **New WebSocket mock**.
2. Enter the path, such as `/orders/:id/status`.
3. Open the response and write its messages. Set how long to wait before each one.
4. Save, and point the app under test at the mock server with `ws://` instead of `http://`.

In the wire editor, **On connect** leads to the response that is sent when the app connects. **Default** leads to the reply for a message that no matcher matches. You can leave either one unwired, and then nothing is sent.

```yaml
schemaVersion: 2
id: order-status
method: GET
url: /orders/:id/status
websocket: { connect: updates }
responses:
  updates:
    messages:
      - body: { orderId: "{{params.id}}", status: received }
      - body: { orderId: "{{params.id}}", status: shipped }
        delayMs: 2000
  cancelled:
    messages:
      - body: { orderId: "{{params.id}}", status: cancelled }
  expired:
    messages:
      - close: { code: 4001, reason: token expired }
matchers:
  - id: cancel
    body: { fields: { type: cancel } }
    response: cancelled
  - id: old-token
    when: connect
    query: { token: old }
    response: expired
```

## Reply to a message

Add a matcher and fill in what the message must contain, as JSON fields or as a regex for the whole message. The reply can use values from the message, such as `{{body.id}}`. Everything in [matchers](matchers.md) and [responses](responses.md) works, including stores and made-up data.

To check the query params or headers of the connection instead, choose **Connecting** at the top of the matcher. The Test panel can try both without a real connection.

## Send a message by hand

While an app is connected, the page of the mock has **Send a message by hand**. Write a message or pick a response of the mock, and send it to one connection or to all of them. The same box is in the **Request log** when you select an open connection.

From a test, use the [control API](reference-control-api.md#websocket).

## Break the connection

Each item in the list of messages can do one of these instead of sending:

- **Close with a close code** closes the connection properly, with a code and a reason.
- **Drop the connection** cuts it without notice, like a lost network.
- **Stop replying** keeps it open but sends nothing more, except what you send by hand.

Force such a response with an [override](overrides-and-presets.md) to see what the app does each time it connects again.

## See what happened

The [request log](request-log.md) has one row for each connection. Select it to see the messages both ways in order, with the matcher that chose each reply. **Add as a matcher** next to a message from the app makes a matcher from it.

## Limits

- It does not pass WebSockets on to the real API, record them, or check them for being outdated.
- Messages are sent as text. A binary message from the app is read as text.
- Socket.IO and GraphQL subscriptions have their own rules on top of WebSocket, and Mockvia does not follow them for you.
- The log keeps the latest 200 messages of a connection.
