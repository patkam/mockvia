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

## Make up realistic data

Type `{{fake.` for values that look real:

| Template                | Gives, for example                                                              |
| ----------------------- | ------------------------------------------------------------------------------- |
| `{{fake.name}}`         | `กนกพร จันทรโชติ`, or `Cordie Robel` in English                                   |
| `{{fake.email}}`        | `monte.white@example.com`, always at an example domain so that no mail goes out |
| `{{fake.phone}}`        | `081-234-5678`, or `(433) 555-0116` in English                                  |
| `{{fake.address}}`      | one line with the road, district, province and postcode                         |
| `{{fake.company}}`      | `บริษัท ฟ้าใสการค้า จำกัด`, or `Carroll Inc` in English                              |
| `{{fake.number 1 100}}` | a whole number from 1 to 100; both numbers can be left out                      |
| `{{fake.date}}`         | a day in the past year, such as `2025-06-30`                                    |
| `{{fake.uuid}}`         | an id                                                                           |

Thai phone numbers are random and may belong to someone, so do not call or text them.

Values are Thai unless you choose English, for the project under **Settings** or for one response in its **Settings** tab. In the files this is `fake: { locale: en }`.

Every request gets new values. For the same values on every run, give the project a **Fake data seed**, which is `fake: { seed: 42 }` in `mockvia.yaml`. A request with the same method, URL and body then always gets the same values, and another request gets others. `{{now}}` and `{{uuid}}` still change every time. A new version of Mockvia may make other values from the same seed.

### Make a list

To make a list from one item, use `$repeat`:

```json
{
  "users": {
    "$repeat": 20,
    "item": { "id": "{{fake.uuid}}", "name": "{{fake.name}}" }
  }
}
```

The number can come from the request, as in `"$repeat": "{{query.limit | 20}}"`. One response makes at most 10,000 items.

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
