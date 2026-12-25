# Record mocks from a real API

**English** · [ไทย](../th/record.md)

Mockvia can stand between your app and a real API: mocks answer what they cover, and everything else goes to the real API. While recording, it keeps those answers so you can save them as mocks.

Use a test API. While forwarding is on with added headers such as a token, any page open on your computer can reach the real API through the mock server.

## Record

1. Open **Record** and enter the **Real API URL**.
2. If the API needs a token, choose **Add a header**. The value is kept in the project's `.env` file, outside git.
3. Start the mock server, then choose **Start recording**.
4. Point your app at `http://127.0.0.1:4000` and use it as usual.
5. Choose **Stop recording**, review what was recorded, and save.

![Recorded responses waiting for review](../images/en/record.png)

Nothing is written to the project until you save, and closing the app discards it. To record only some paths, enter them under **Record only these paths**, such as `/api/*`.

## Review before you save

- Values under names such as `password` and `token` are replaced with `***`. Names that do not give a secret away are not caught, so look at the bodies too.
- `Authorization`, `Cookie` and `Set-Cookie` are never saved.
- When the same URL gave different answers, you get one mock with a response for each, and matchers made from what differed.
- When paths differ only by an id, such as `/orders/101` and `/orders/102`, you can merge them into `/orders/:id`.
- Images, files and responses over 2 MB cannot be recorded.

## Forward without recording

Requests without a mock are forwarded as soon as the URL is set, even when you are not recording. **Stop forwarding** makes them answer 404 again. In `mockvia.yaml` it looks like this:

```yaml
name: shop
proxy:
  target: https://api.example.com/v1
  headers: { Authorization: "Bearer ${API_TOKEN}" }
  record: [/api/*]
```

`${API_TOKEN}` comes from `.env`, or from an environment variable whose name starts with `MOCKVIA_`.
