# Read the request log

**English** · [ไทย](../th/request-log.md)

**Request log** shows every request as it arrives, with what answered it. It keeps the latest 1,000 in memory. Clearing the log keeps connections that are still open, without their messages.

![The request log with four requests](../images/en/request-log.png)

## What answered

| Outcome         | Meaning                                                               |
| --------------- | --------------------------------------------------------------------- |
| Matcher matched | the matcher named on the left chose the response                      |
| Default         | no matcher matched                                                    |
| Override        | the response was forced, so matchers were not checked                 |
| No matcher      | no matcher matched and there is no default, so the answer was 404     |
| No mock         | no mock has this method and URL, so the answer was 404                |
| Real API        | there was no mock, so the request was [forwarded](record.md)          |
| CORS preflight  | the browser asked first, and Mockvia answered                         |
| Connected       | a [WebSocket](websocket.md) connected, and no message is set for that |
| By hand         | someone sent this WebSocket message from the app or the control API   |

When requests come from [sessions](overrides-and-presets.md#run-tests-at-the-same-time-with-sessions), you can filter by session. All sessions share the 1,000 entries.

Select a request to see its headers and body, and why each matcher missed.

A [WebSocket](websocket.md) takes one row for as long as it is open. Select it to see the messages both ways.

## Make a mock from a request

**Create a mock from this** starts a mock with the same method and URL. **Add as a matcher** adds the request's query and body to the mock it reached. Both open unsaved, so you can edit them first.

## Share what happened

**Copy cURL** copies the request as a command. **Export HAR** saves the log as a file that browser DevTools can open.

The values of `Authorization`, `Cookie` and `Set-Cookie` are hidden in the log and the file. Secrets in a body or a query are not, so check before you share.

## In browser DevTools

Each response has an `X-Mockvia-Match` header that names the mock, the matcher and the response. You can turn it off in **Settings**.
