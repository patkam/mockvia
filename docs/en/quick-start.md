# Quick start: mock a login

**English** · [ไทย](../th/quick-start.md)

You will make a `POST /login` that answers 200 when the password is right and 401 when it is wrong, and test it without writing code. You need [Mockvia installed](install.md).

## 1. Create a project

1. Open Mockvia and choose **New project**.
2. Name it `my-first-mocks`, choose a folder to keep it in, and choose **Create project**.
3. Choose **Start**. The mock server now runs at `http://127.0.0.1:4000`.

![The Project page with the mock server running](../images/en/project.png)

If port 4000 is taken, type another number under **Port** and start again.

## 2. Set the URL

1. Open **Mocks** and choose **New mock**.
2. Change the method to `POST` and the URL to `/login`.

The new mock already has a response named `ok` with status 200.

## 3. Prepare two responses

1. With `ok` selected, replace its body with this:

   ```json
   {
     "token": "demo",
     "message": "Hello {{body.username}}"
   }
   ```

   `{{body.username}}` becomes the username that was sent.
2. Choose **Add response**, then **Unauthorized (401)**.

## 4. Add two matchers

A matcher is a set of conditions on the request.

1. Choose **Add matcher** and name it `right-password`.
2. Open its **Body** tab, choose **JSON**, and enter:

   ```json
   { "username": "user", "password": "1234" }
   ```

3. Add another matcher named `wrong-password` with this body:

   ```json
   { "username": "user", "password": "12345" }
   ```

## 5. Draw the wires

Drag from the dot on the right of each box to a response:

- `right-password` to `ok`
- `wrong-password` to `unauthorized`
- **Default** to `unauthorized`, for any other username or password

If dragging is hard, choose **List** and pick the responses from menus.

## 6. Test and save

In the **Test** panel, set the body to:

```json
{ "username": "user", "password": "1234" }
```

The result says that `right-password` matched, and its wire lights up. Change the password to `12345`, and the answer becomes 401. When both are right, choose **Save**.

![The mock with its wires and the Test panel](../images/en/mock.png)

## 7. Use it with your app

Set the API base URL of the app you test to `http://127.0.0.1:4000`, then sign in there. Each request appears in **Request log** with the response it got and why.

![The request log with four requests](../images/en/request-log.png)

If nothing appears in the log, the app is still calling another address. A request with **No mock** means the method or URL differs from the mock.

## Next

- [Choose a response with matchers](matchers.md) for regex, headers and order
- [Force responses](overrides-and-presets.md) to see an error without changing what you send
- [Use Mockvia with Probevia](probevia.md) in automated tests
