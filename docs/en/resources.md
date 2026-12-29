# Create an API from a db.json

**English** · [ไทย](../th/resources.md)

Give Mockvia a JSON file in the style of [json-server](https://github.com/typicode/json-server/tree/v0.17.4) and it answers like a small real API: you can list, filter, add, edit and delete, and the next request sees the change.

```json
{
  "posts": [{ "id": 1, "title": "First post" }],
  "comments": [{ "id": 1, "body": "Great", "postId": 1 }],
  "profile": { "name": "malee" }
}
```

A list becomes a collection, and an object becomes a single resource.

## Start in the app

1. Open **Resources** and choose a file, or start from the sample.
2. Set a **path prefix** such as `/api` if the URLs need one.
3. Start the mock server and call `GET /posts`.

The page shows the data as it is now, and you can edit it there. **Reset** puts the seed back. Choosing a route opens it in the Test panel.

## Or from the command line

```sh
mockvia serve --resource db.json
mockvia import db.json shop --prefix /api
```

The first serves the file without a project. Without installing anything, it is `npx @mockvia/cli serve --resource db.json`. The second makes a project from it, or adds it to the one in that folder.

## Routes

| Route                                            | Answer                                            |
| ------------------------------------------------ | ------------------------------------------------- |
| `GET /posts`                                     | the list                                          |
| `GET /posts/1`                                   | one item, or 404                                  |
| `POST /posts`                                    | 201 and the new item, or 409 when the id is taken |
| `PUT /posts/1`, `PATCH /posts/1`                 | the item after the change; the id never changes   |
| `DELETE /posts/1`                                | `{}`; items that point to it with `postId` go too |
| `GET /posts/1/comments`                          | comments whose `postId` is 1                      |
| `GET /profile`, `PUT /profile`, `PATCH /profile` | the single resource                               |

New items get the next number as `id`, or a UUID if you choose it or the ids are texts.

## Filter, sort and page

| Query                                        | Meaning                                                                                             |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `?author=ann&author=bob`                     | the field is one of these; `author.name` reads inside an object                                     |
| `?views_gte=10&views_lte=20`                 | from 10 to 20                                                                                       |
| `?id_ne=1`                                   | not 1                                                                                               |
| `?title_like=^mock`                          | matches a regular expression ([RE2](https://github.com/google/re2/wiki/Syntax)), in any letter case |
| `?q=text`                                    | the text is in any field                                                                            |
| `?_sort=views,title&_order=desc,asc`         | sort                                                                                                |
| `?_page=2&_limit=20`                         | one page, with `X-Total-Count` and `Link` headers                                                   |
| `?_start=20&_end=30`, `?_start=20&_limit=10` | a part of the list, with `X-Total-Count`                                                            |
| `?_embed=comments`                           | put the comments of each post inside it                                                             |
| `?_expand=post`                              | put the post of each comment inside it                                                              |

These follow json-server 0.17. Version 1 of json-server uses other names, such as `views:gte`, which Mockvia does not read.

## Answer something else on one route

Every route is an ordinary mock. On **Resources**, choose **Add matcher** next to `POST /posts`, set the body to `{ "title": "" }`, and save. A post without a title now gets 400, and the others are still added. Overrides, presets, delays and network faults work too.

The saved mock is a file like this, where `resource: db` means "answer from the data":

```yaml
id: post-posts
method: POST
url: /posts
default: resource
responses:
  resource:
    resource: db
  bad-request:
    status: 400
    body: { message: bad request }
matchers:
  - id: no-title
    body: { fields: { title: "" } }
    response: bad-request
```

Delete that mock to go back to the plain route.

## Keep or reset the data

The data starts from the file each time the server starts, so tests begin from the same place. Every [session](overrides-and-presets.md#run-tests-at-the-same-time-with-sessions) has its own copy.

Turn on **Write changed data back to the file** to keep changes instead. Tests then no longer start from the same data, and there is no seed to reset to. Changes made in a session, and projects loaded from git, are never written back.

## Move from json-server

Use the same `db.json`. For json-server 0.17, change the command:

| json-server                                          | Mockvia                                                       |
| ---------------------------------------------------- | ------------------------------------------------------------- |
| `json-server db.json`                                | `mockvia serve --resource db.json --port 3000`                |
| `--watch`                                            | not needed; edits to the file are always read again           |
| changes are written to `db.json`                     | off unless you turn on writing back, as above                 |
| `--delay 500`                                        | **Delay (ms)** on the response of a route                     |
| `--routes` for a prefix such as `/api`               | `mockvia import db.json shop --prefix /api`                   |
| `--middlewares`, for example to refuse some requests | [a matcher on the route](#answer-something-else-on-one-route) |

- Queries work as in version 0.17. If you come from version 1, change `views:gte` to `views_gte`, `_per_page` to `_limit`, and `_sort=-views` to `_sort=views&_order=desc`.
- Custom rewrites with `--routes`, `--static` files and `--id` for another id field have no match.
- Mockvia listens on port 4000 unless you choose another.
