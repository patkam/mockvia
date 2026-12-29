# @mockvia/cli

The command line of [Mockvia](https://github.com/patkam/mockvia): mock APIs for QA, without code. It runs a Mockvia project as a mock server, for example in CI, and controls a server that is running. [ภาษาไทย](#ภาษาไทย)

It needs Node.js 22.18 or later.

```sh
npm install --global @mockvia/cli
mockvia serve path/to/project
```

To try it with one JSON file and no project, in the style of json-server:

```sh
npx @mockvia/cli serve --resource db.json
```

A project is a folder with a `mockvia.yaml`. Make one in [the desktop app](https://github.com/patkam/mockvia/releases), or start from [the example](https://github.com/patkam/mockvia/tree/main/examples/shop-demo). The mock server listens on `http://127.0.0.1:4000`, unless the project says otherwise. There is no account and no telemetry.

| Command                | What it does                                            |
| ---------------------- | ------------------------------------------------------- |
| `mockvia serve`        | runs the mock server and the control API                |
| `mockvia match`        | tells which response a request would get, and why       |
| `mockvia override`     | forces one response of a mock                           |
| `mockvia preset apply` | forces many responses at once                           |
| `mockvia import`       | makes mocks from OpenAPI, GraphQL, Postman or HAR files |
| `mockvia drift`        | finds mocks that no longer match the API                |
| `mockvia mcp`          | lets Claude read, create and change mocks over MCP      |

`mockvia --help` lists every command. Messages are in Thai. To run one server for a team, see [the deploy guide](https://github.com/patkam/mockvia/blob/main/docs/en/deploy.md). More in [the command line reference](https://github.com/patkam/mockvia/blob/main/docs/en/reference-cli.md) and [the docs](https://github.com/patkam/mockvia/blob/main/docs/en/README.md).

## ภาษาไทย

คำสั่งของ [Mockvia](https://github.com/patkam/mockvia) mock API สำหรับ QA โดยไม่ต้องเขียนโค้ด ใช้เปิด project เป็น mock server เช่นใน CI และสั่ง server ที่เปิดอยู่ ต้องมี Node.js 22.18 ขึ้นไป

ติดตั้งด้วย `npm install --global @mockvia/cli` แล้วสั่ง `mockvia serve <โฟลเดอร์ project>` สร้าง project ได้จาก[แอป](https://github.com/patkam/mockvia/releases) หรือเริ่มจาก[ตัวอย่าง](https://github.com/patkam/mockvia/tree/main/examples/shop-demo)

ถ้ามีไฟล์ `db.json` แบบ json-server ลองได้ทันทีโดยไม่ต้องมี project ด้วย `npx @mockvia/cli serve --resource db.json` ส่วนการเปิด server เดียวให้ทั้งทีมอยู่ใน[คู่มือ deploy](https://github.com/patkam/mockvia/blob/main/docs/th/deploy.md)

ดูทุกคำสั่งด้วย `mockvia --help` หรืออ่าน[คำสั่งทั้งหมด](https://github.com/patkam/mockvia/blob/main/docs/th/reference-cli.md)และ[เอกสาร](https://github.com/patkam/mockvia/blob/main/docs/th/README.md)
