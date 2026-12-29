# Run one server for the team

**English** · [ไทย](../th/deploy.md)

On one server, everyone can use the same mocks: phones, CI, and testers without Mockvia. Mocks are still edited on a computer, and reach the server through git.

**Do not put real data in mocks.** Anyone who can reach the mock server can read its answers, and everyone with the control API token can read the request log, passwords included. Use made-up names and test accounts.

## What you need

- A Linux server with Docker, or with Node.js 22.18 or later.
- A token for the control API, at least 16 characters. Mockvia does not open to other computers without one.
- For HTTPS, two host names that point to the server, such as `mocks.example.com` for the mocks and `mocks-control.example.com` for the control API.

Mockvia opens two ports: 4000 answers the mocks, and 4100 is the control API.

## Try it on your network

There is no ready-made image yet, so build it from a clone of the repository:

```sh
git clone https://github.com/patkam/mockvia.git
cd mockvia
docker build -t mockvia .
export MOCKVIA_TOKEN="$(openssl rand -hex 32)"
echo "$MOCKVIA_TOKEN"
docker run -p 4000:4000 -p 4100:4100 -e MOCKVIA_TOKEN -v "$PWD/examples/shop-demo:/project:ro" mockvia
```

Mount your own project on `/project` instead of the example. Other computers can now call `http://<server>:4000`. Everything travels as plain text, so do this only on a network you trust.

## Use HTTPS with Docker Compose

[`examples/deploy`](../../examples/deploy) has a `compose.yaml` that puts [Caddy](https://caddyserver.com/docs/automatic-https) in front of Mockvia. Caddy gets the certificates by itself when both names point to the server and ports 80 and 443 are open to the internet.

1. Go to the folder with `cd examples/deploy`.
2. Write the settings in a file named `.env` there, and keep it out of git:

   ```sh
   MOCKVIA_TOKEN=<token>
   MOCKS_HOST=mocks.example.com
   CONTROL_HOST=mocks-control.example.com
   MOCKVIA_GIT_URL=https://github.com/acme/mocks.git
   ```

3. Start it, and check that it answers:

   ```sh
   docker compose up -d --build
   curl https://mocks.example.com/cart
   ```

Without `MOCKVIA_GIT_URL`, it serves the folder in `PROJECT_FOLDER`, or the example. Only Caddy can be reached from outside.

## Or without Docker

1. Install the command: `npm install --global @mockvia/cli`.
2. Put the project in `/srv/mocks`. Write the settings in `/etc/mockvia.env`, and let only root read it:

   ```sh
   MOCKVIA_TOKEN=<token>
   MOCKVIA_PUBLIC_URL=https://mocks.example.com
   ```

3. Copy [`mockvia.service`](../../examples/deploy/mockvia.service) to `/etc/systemd/system`, then start it:

   ```sh
   sudo chmod 600 /etc/mockvia.env
   sudo systemctl enable --now mockvia
   ```

4. Install Caddy, and put this in `/etc/caddy/Caddyfile`:

   ```text
   mocks.example.com {
     reverse_proxy 127.0.0.1:4000
   }
   mocks-control.example.com {
     reverse_proxy 127.0.0.1:4100
   }
   ```

Mockvia then listens only on the server itself, and Caddy is the way in. With another reverse proxy, turn on WebSocket for the mocks.

## Load the mocks from git

With `MOCKVIA_GIT_URL`, the server clones the project when it starts. Add `MOCKVIA_GIT_BRANCH` and `MOCKVIA_GIT_FOLDER` when it is not at the top of the main branch, and an access token in `MOCKVIA_GIT_TOKEN` when the repository is private.

After a push, tell the server to pull, for example from CI:

```sh
curl -X POST -H "Authorization: Bearer $MOCKVIA_TOKEN" https://mocks-control.example.com/__mockvia/reload
```

If the new files have an error, the answer says where, and the previous mocks stay in use.

## Settings worth knowing

| Variable             | Use it to                                                                       |
| -------------------- | ------------------------------------------------------------------------------- |
| `MOCKVIA_CORS`       | let only these web pages call the mocks, such as `https://staging.example.com`  |
| `MOCKVIA_MOCK_TOKEN` | refuse calls to the mocks without this token in the `X-Mockvia-Token` header    |
| `MOCKVIA_READ_ONLY`  | stop everyone from forcing responses or changing data; `true` turns it on       |
| `MOCKVIA_PUBLIC_URL` | show the right address of the mocks in the app; the compose file sets it itself |

Every option of [`mockvia serve`](reference-cli.md#serve) has a variable like these. To set one that is not in `compose.yaml`, such as `MOCKVIA_READ_ONLY`, add it there. A web page cannot send the token when it opens a WebSocket, so leave `MOCKVIA_MOCK_TOKEN` out if pages use one.

## Connect to it

- **The app:** in **Settings**, choose **Connect to a team server**, then enter `https://mocks-control.example.com` and the token. See [what you can do there](reference-cli.md#see-the-server-in-the-app).
- **Commands:** add `--url https://mocks-control.example.com`, with the token in `MOCKVIA_TOKEN`.
- **The app under test:** use `https://mocks.example.com` as its API base URL.
- **Tests that force responses:** give each test [a session](overrides-and-presets.md#run-tests-at-the-same-time-with-sessions), so that people do not change each other's answers. [Probevia](probevia.md#use-a-team-server) 0.1.6 or later does this by itself.

## Update

With Docker, run `git pull` in the clone and `docker compose up -d --build` again. Without it, run `npm install --global @mockvia/cli@latest` and `sudo systemctl restart mockvia`. A restart clears overrides, sessions, the log and stored data.
