# Control API

[English](../en/reference-control-api.md) · **ไทย**

เครื่องมือเทสต์ใช้ API นี้อ่านและสั่ง mock server ที่ทำงานอยู่ มันเปิดพร้อม server ทั้งในแอปและใน `mockvia serve` ที่ `http://127.0.0.1:4100/__mockvia` เปลี่ยน port ได้ที่ `controlPort` ใน `mockvia.yaml`

ค่าเริ่มต้นไม่มีรหัสผ่าน และตอบเฉพาะโปรแกรมบนเครื่องเดียวกัน ส่วน server ที่ [ใช้กันทั้งทีม](reference-cli.md#ใช้-server-เดียวกันทั้งทีม) มี token ทุกคำสั่งต้องส่ง token ด้วย:

```sh
curl -H "Authorization: Bearer $MOCKVIA_TOKEN" http://mock.team:4100/__mockvia/health
```

API นี้ปฏิเสธ request จากหน้าเว็บเสมอ จึงต้องเรียกจาก Node.js หรือ shell ไม่ใช่จากโค้ดในหน้าเว็บ

รายละเอียดของทุก request และคำตอบอยู่ในเอกสาร OpenAPI ที่ `/__mockvia/openapi.json`

## Endpoint

path ทั้งหมดอยู่ใต้ `/__mockvia`

| Endpoint                            | ทำอะไร                                                                                 |
| ----------------------------------- | -------------------------------------------------------------------------------------- |
| `GET /health`                       | สถานะ, version, ชื่อ project, โฟลเดอร์ และ port                                           |
| `POST /reload`                      | อ่าน project ใหม่ ถ้าเปิดจาก git จะดึงมาก่อน                                                 |
| `GET /routes`                       | ทุก mock พร้อม response, matcher, default, override และรายการ preset                     |
| `PUT /routes/{routeId}/override`    | บังคับ response: `{ "response": "error-500" }`                                           |
| `DELETE /routes/{routeId}/override` | ยกเลิก override นั้น                                                                      |
| `PUT /preset`                       | ใช้ preset: `{ "name": "ระบบล่ม" }`                                                      |
| `POST /reset`                       | ยกเลิก override ทุกตัว                                                                    |
| `GET /log`                          | request เก่ามาก่อน กรองด้วย `?after=<id>`, `?before=<id>` และ `?route=<mock>`             |
| `GET /ws`                           | การเชื่อมต่อ [WebSocket](websocket.md) ที่เปิดอยู่ เก่ามาก่อน                                    |
| `POST /ws/{routeId}/send`           | ส่งข้อความให้การเชื่อมต่อเหล่านั้น ดู[ด้านล่าง](#websocket)                                        |
| `DELETE /log`                       | ล้าง log                                                                                |
| `POST /match`                       | request จะได้ response ไหน โดยไม่ส่งจริง                                                   |
| `GET /coverage`                     | ทุกเส้น และจำนวนครั้งที่ถูกใช้                                                                 |
| `POST /coverage/start`              | เริ่มนับใหม่                                                                               |
| `GET /state/{name}`                 | รายการใน store หรือใน collection เช่น `db.posts`                                         |
| `PUT /state/{name}`                 | แทนรายการทั้งหมด: `{ "items": [] }`                                                      |
| `POST /state/reset`                 | คืนค่าตั้งต้น ใส่ `{ "name": "cart" }` ถ้าต้องการแค่ store เดียว                                 |
| `GET /sessions`                     | session ที่ยังอยู่ ตัวที่ใช้ล่าสุดมาก่อน พร้อม override และจำนวนรายการใน state                      |
| `DELETE /sessions/{name}`           | ลบ session                                                                             |
| `GET /drift`                        | ผลตรวจ mock เก่าครั้งล่าสุด                                                                 |
| `POST /drift`                       | ตรวจตอนนี้: `{ "against": "openapi" }` หรือ `"live"` และใส่ `"route"` ถ้าต้องการแค่ mock เดียว |
| `GET /openapi.json`                 | เอกสาร OpenAPI                                                                         |

## ตัวอย่าง

บังคับ error แล้วกลับไปใช้ matcher:

```sh
curl -X PUT http://127.0.0.1:4100/__mockvia/routes/post-orders/override \
  -H 'Content-Type: application/json' \
  -d '{ "response": "error-500" }'
curl -X POST http://127.0.0.1:4100/__mockvia/reset
```

ถามว่า request จะได้ response ไหน ถ้าใส่ `body` ของ request ให้ใส่เป็นข้อความ:

```sh
curl -X POST http://127.0.0.1:4100/__mockvia/match \
  -H 'Content-Type: application/json' \
  -d '{ "method": "POST", "url": "/users/search?name=xxx" }'
```

## Session

ใส่ `?session=<name>` เพื่อสั่งเฉพาะ [session](overrides-and-presets.md#run-เทสต์พร้อมกันด้วย-session) เดียว ใช้ได้กับ override, preset, `/reset`, `/routes`, `/match`, state, log และ coverage:

```sh
curl -X PUT 'http://127.0.0.1:4100/__mockvia/preset?session=test-1' \
  -H 'Content-Type: application/json' \
  -d '{ "name": "ระบบล่ม" }'
```

ถ้าไม่ใส่ session override, preset และ state คือค่ากลาง ส่วน log และ coverage คือของทุก request ดังนั้น `DELETE /log` ที่ไม่ใส่ session จะล้าง request ของทุก session ด้วย

ชื่อใช้ได้เฉพาะตัวอักษร ASCII และไม่มีเว้นวรรค คำสั่งที่เปลี่ยนค่าจะเริ่ม session ให้ ส่วนการอ่านไม่เริ่ม Mockvia รุ่นที่ยังไม่มี session ตอบ `GET /sessions` ด้วย `ENDPOINT_NOT_FOUND`

## รอ request ใหม่

`GET /log` คืน `lastId` ให้เก็บค่านี้ไว้ สั่งงานหน้าเว็บ แล้วเรียก `/log?after=<lastId>` จะได้เฉพาะ request ที่เข้ามาหลังจากนั้น ส่วน `logId` เปลี่ยนเมื่อ log ถูกล้างหรือ server เริ่มใหม่

## GraphQL

request ใน log และคำตอบของ `/match` มี `graphql` ซึ่งบอก `type`, `name` และ `fields` ชั้นบนสุดของ operation ใน `/routes` และ `/coverage` `graphql` คือ operation ที่ mock นั้นตอบ ส่วน `/drift` แบบ `openapi` เทียบ [mock ของ GraphQL](graphql.md) กับ schema ของ project ด้วย

## WebSocket

ส่งข้อความให้ทุกการเชื่อมต่อที่เปิดอยู่ของ [mock แบบ WebSocket](websocket.md) หรือแค่อันเดียวด้วย `connection` แทน `body` ใช้ `response` เพื่อส่ง response ของ mock หรือ `close` กับ `fault` เพื่อจบการเชื่อมต่อได้:

```sh
curl -X POST http://127.0.0.1:4100/__mockvia/ws/order-status/send \
  -H 'Content-Type: application/json' \
  -d '{ "body": { "status": "cancelled" } }'
```

คำตอบคือ `{ "sent": [12] }` ที่บอกเลขของการเชื่อมต่อ และเป็นรายการว่างเมื่อไม่มีอันไหนเปิดอยู่ เลขนี้คือ `id` ของการเชื่อมต่อใน log ด้วย รายการใน log มี `websocket` ซึ่งบอก `messages` ล่าสุด, `count` ของทั้งหมด และ `closed` เมื่อจบแล้ว รายการนี้เปลี่ยนไปเรื่อยๆ ระหว่างที่ยังต่ออยู่ ให้ถามซ้ำด้วย `after` กับ `before`

`/match` รับ `"websocket": "connect"` หรือ `"message"` โดยใส่ข้อความใน `body` แล้วตอบ `messages` ที่จะส่ง ใน `/coverage` เส้นที่มี `"when": "connect"` คือเส้นของตอนเชื่อมต่อ

## Coverage

เส้นหนึ่งเส้นคือ matcher กับ response ที่มันโยงไป หรือ default คำตอบที่มาจาก override นับแยก เพราะไม่ได้พิสูจน์ว่า matcher ใช้ได้ เริ่มนับเมื่อเปิด project และเก็บใน memory

## Error

error มี `code` ที่คงที่ให้โปรแกรมใช้ และ `message` ภาษาไทยให้คนอ่าน:

```json
{ "error": { "code": "ROUTE_NOT_FOUND", "message": "..." } }
```

| Code                   | Status | ความหมาย                                           |
| ---------------------- | ------ | -------------------------------------------------- |
| `INVALID_REQUEST`      | 400    | body หรือ query ไม่ถูกต้อง                             |
| `STATE_ITEM_INVALID`   | 400    | มีรายการที่ไม่มี key หรือ key ซ้ำกัน                       |
| `UNAUTHORIZED`         | 401    | ไม่มี token หรือ token ผิด                             |
| `NOT_ALLOWED`          | 403    | เรียกจากหน้าเว็บ หรือจากเครื่องอื่นโดย server ไม่ได้ตั้ง token |
| `READ_ONLY`            | 403    | server เปิดด้วย `--read-only`                        |
| `ROUTE_NOT_FOUND`      | 404    | ไม่มี mock นี้                                         |
| `RESPONSE_NOT_FOUND`   | 404    | mock นี้ไม่มี response นี้                               |
| `PRESET_NOT_FOUND`     | 404    | ไม่มี preset นี้                                       |
| `STATE_NOT_FOUND`      | 404    | ไม่มี store นี้                                        |
| `CONNECTION_NOT_FOUND` | 404    | ไม่มีการเชื่อมต่อเลขนี้ที่เปิดอยู่                             |
| `ENDPOINT_NOT_FOUND`   | 404    | ไม่มี endpoint นี้                                     |
| `PROJECT_PROBLEM`      | 422    | project ยังไม่พร้อม เช่น ไม่มีไฟล์ OpenAPI                |
| `SOURCE_UNAVAILABLE`   | 502    | ดึง project จาก git ไม่ได้                            |
| `INTERNAL`             | 500    | ข้อผิดพลาดใน Mockvia เอง                             |

## เรียกจาก TypeScript

ใน repo นี้ `packages/control-client` เป็น client ที่มี type ยังไม่อยู่บน npm

```ts
import { ControlClient } from "@mockvia/control-client";

const mockvia = new ControlClient("http://127.0.0.1:4100");
await mockvia.applyPreset("ระบบล่ม");
const { entries } = await mockvia.log({ route: "post-orders" });
await mockvia.reset();

const own = mockvia.withSession("test-1");
await own.setOverride("post-orders", "error-500");
await mockvia.endSession("test-1");

const team = new ControlClient("https://control.mock.team", "test-1", token);
```
