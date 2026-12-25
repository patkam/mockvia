# Write responses

**English** · [ไทย](../th/responses.md)

A mock can have many responses. Each has a status, headers, and a body that is JSON or text. Mockvia sets `Content-Type` for you.

## Use values from the request

Type `{{` in a body or header to choose a value:

| Template               | Gives                            |
| ---------------------- | -------------------------------- |
| `{{body.username}}`    | a field of the JSON or form body |
| `{{body.items[0].id}}` | a field inside a list            |
| `{{query.page}}`       | a query param                    |
| `{{params.id}}`        | a part of the URL, such as `:id` |
| `{{headers.x-user}}`   | a request header                 |
| `{{now}}`              | the time now, in ISO 8601        |
| `{{uuid}}`             | a new random id                  |

If a template is the whole value, as in `"id": "{{params.id}}"`, its type is kept: `/orders/42` gives the number `42`. Inside a longer text it becomes text.

When a value is missing, the template is left empty. To give a fallback, write it after a bar, as in `{{query.page | 1}}`. To write `{{` itself, use `\{{`.

## Answer slowly or fail

**Delay (ms)** waits before answering. In a response's **Settings** tab, **Break the response** can:

- never answer, until the request times out after 120 seconds
- drop the connection, so the browser reports a network error
- send the status with no body

## Remember data between requests

A store lets one mock add data that another mock reads, such as a cart. Create one on the **State** page, then choose it as **Store** on each mock that uses it.

This response adds the request body to the `cart` store:

```yaml
responses:
  added:
    status: 201
    state: { add: "{{body}}" }
    body: { count: "{{state.cart.count}}" }
```

A response can also `update`, `remove` or `clear` items. Other mocks read the store:

| Template                    | Gives                                     |
| --------------------------- | ----------------------------------------- |
| `{{state.cart}}`            | every item                                |
| `{{state.cart.count}}`      | the number of items                       |
| `{{state.cart[params.id]}}` | the item whose key is the `id` in the URL |

A matcher can ask whether the store is empty, or has a key. Stores live in memory. **Reset** puts back the seed from `state/<name>.json`, and so does opening the project again. The [example project](../../examples/shop-demo) has a working cart.
