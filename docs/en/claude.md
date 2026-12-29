# Let Claude manage the mocks

**English** · [ไทย](../th/claude.md)

Claude can read a project's mocks, create and change them, and check which response a request gets. For example: "Mock `POST /login`: user and 1234 get 200 with a token, anything else gets 401." The changes are ordinary project files, so you can review them in the app or in git.

## Set it up

In the app, open the project, go to **Settings** and find **Let Claude manage the mocks**. Choose Claude Desktop or Claude Code, tick **Read only** if Claude should only look, and press **Copy the setup**.

Each setup is for one project. If you move the project or the app, copy it again.

### Claude Desktop

Open **Settings > Developer > Edit Config** and paste the text into the file. If it already has `mcpServers`, add only the `mockvia` part. Then quit Claude Desktop completely and open it again.

With the [command line](install.md#install-the-command-line) instead of the app, the file looks like this:

```json
{
  "mcpServers": {
    "mockvia": {
      "command": "mockvia",
      "args": ["mcp", "/path/to/project"]
    }
  }
}
```

If Claude Desktop does not find `mockvia`, use the setup from the app, which has full paths.

### Claude Code

Run the copied command in the folder where you use Claude Code. With the command line it is:

```sh
claude mcp add mockvia -- mockvia mcp /path/to/project
```

`claude mcp list` then shows whether it is connected. To change the setup, run `claude mcp remove mockvia` first.

## What Claude can do

| Task                                                                    | Read only | Needs the server running |
| ----------------------------------------------------------------------- | --------- | ------------------------ |
| list and read mocks                                                     | yes       | no                       |
| check which response a request gets, and why                            | yes       | no                       |
| read the request log, coverage and state                                | yes       | yes                      |
| read the last check for outdated mocks                                  | yes       | no                       |
| create, change and delete mocks, matchers, responses, wires and presets | no        | no                       |
| force responses, apply a preset, reset overrides or state               | no        | yes                      |
| check for outdated mocks now, which can send requests to the real API   | no        | no                       |

The server is the one you start in the app or with `mockvia serve`, for the same project. Claude cannot start it. After Claude changes a file, a running server uses the new mocks at once.

Every change passes the same checks as in the app. If something is wrong, such as a wire to a response that does not exist, nothing is saved and Claude sees the reason. After each change it sees which lines changed in which files.

Claude cannot change the project's settings, stores or resources, import files, or record.

## What to know first

- `mockvia mcp` runs on your computer and opens no port. What Claude reads is sent to Claude, like the rest of your conversation.
- The request log holds whole requests and answers, including passwords, and real data if you forward to a real API. Read only does not hide them. Clear the log first if Claude should not see them.
- Every command is written to `.mockvia/mcp-log` in the project, one file per day, with the values Claude sent. Git ignores the folder. Delete old files whenever you like.
- Claude's program may ask before it uses a tool. Keep that on for the tools that change files if you want to see each change first.
