# Choose a response with matchers

**English** · [ไทย](../th/matchers.md)

When a request comes in, Mockvia finds the mock with its method and URL, then checks that mock's matchers from top to bottom. The first one whose conditions are all met decides the response. If none is met, **Default** decides. Without a default, the answer is 404 with a list of the matchers it tried.

## Match the URL

| Kind       | Example         | Matches                        |
| ---------- | --------------- | ------------------------------ |
| Fixed path | `/orders`       | only `/orders`                 |
| Params     | `/orders/:id`   | `/orders/42`, and `id` is `42` |
| Wildcard   | `/files/*`      | everything below `/files/`     |
| Regex      | `^/orders/\d+$` | the whole path must match      |

If several mocks fit, a fixed path wins over params, params over a wildcard, and a wildcard over a regex. Between regexes, the lower **Order** wins. The query is not part of the URL here: put it in a matcher.

## Match the query

In **Params**, add a row for each param that must match. Params you leave out are ignored, so `name=xxx` also matches `?name=xxx&age=18`. From a row's menu you can also ask for a regex, for any value, or for the param to be absent. **No params other than these** makes the query match exactly.

## Match the body

In **Body**, choose how to compare:

- **JSON**: paste only the fields that matter. Other fields in the real body are ignored.
- **Fields**: one row per field, such as `user.name`, `items[0].id`, or `items[*].id` for any item in a list.
- **Form**: the same for `x-www-form-urlencoded`.
- **Regex**: one regex against the whole body as text.

Numbers and booleans are compared as text, so `18` equals `"18"`. A field that is missing from the request does not match. Bodies over 1 MB do not match any body condition; `matchBodyBytes` in `mockvia.yaml` changes the limit.

## Combine conditions

Every condition in the Params, Headers, Body and State tabs must be met.

This matcher needs a query param and a body field together:

```yaml
matchers:
  - id: name-and-vip
    query: { name: xxx }
    body: { fields: { type: vip } }
    response: vip
```

### This or that

Press **Add group** under the tabs for conditions such as "type is vip or gold". Each group is met by **all of these** or by **any of these**, and its rows can check params, headers, body fields or the whole body as text. The groups must be met together with the tabs, so this matcher needs `name=xxx` and one of the two types:

```yaml
matchers:
  - id: name-and-type
    query: { name: xxx }
    groups:
      - any:
          - { body: type, is: vip }
          - { body: type, is: gold }
    response: vip
```

A group can hold more groups, but no deeper than two levels. The wire editor shows the whole matcher as a sentence: `name = xxx and (type = vip or gold)`.

### Not this value

To refuse a value, choose **Must not be this value** in the menu of a row, or **is not** in a group. The condition is met whenever the value is anything else, and also when the request does not send it at all. If it must be sent, add a row with **Any value** in a group. A body that is not JSON or a form does not match any field condition, not even this one.

## Write a regex

A regex must match the whole value. To match a part, add `.*` around it. Mockvia uses RE2 so that no regex can hang the server, which means lookahead and backreferences are not available. The app tells you when a regex cannot be used.

## Get the order right

Put narrow matchers above wide ones. If `name=xxx` is above `name=xxx` with `age=18`, the second is never reached, and the app warns you. Drag a matcher by its handle to move it.

## See why a matcher did not match

Type a request in the **Test** panel. It lists each matcher it checked and the condition that failed. **Paste cURL** fills it in from a command copied from your browser's DevTools. From the command line, use [`mockvia match`](reference-cli.md#match).
