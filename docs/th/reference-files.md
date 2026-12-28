# ไฟล์ของ project

[English](../en/reference-files.md) · **ไทย**

project คือโฟลเดอร์ที่เก็บใน git ได้ แอปกับ `mockvia serve` อ่านไฟล์ชุดเดียวกัน และโหลดใหม่เองเมื่อไฟล์เปลี่ยน ถ้าไฟล์ที่แก้มีจุดผิด จะยังใช้ mock ชุดเดิมต่อ และ error จะบอกชื่อไฟล์กับบรรทัด

```text
shop-demo/
  mockvia.yaml          ตัว project
  routes/<id>.yaml      หนึ่งไฟล์ต่อ mock
  state/<name>.json     ค่าตั้งต้นของ store
  resources/<name>.json ข้อมูลเริ่มต้นของ resource
  .env                  ค่าลับ ไม่เข้า git
  .mockvia/             ผลตรวจล่าสุด ไม่เข้า git
```

## mockvia.yaml

```yaml
schemaVersion: 1
name: shop-demo
port: 4000
controlPort: 4100
openapi: openapi.yaml
presets:
  ระบบล่ม:
    post-orders: error-500
```

| Key              | ความหมาย                                                                                          | ค่าเริ่มต้น     |
| ---------------- | ------------------------------------------------------------------------------------------------- | ----------- |
| `schemaVersion`  | เวอร์ชันของรูปแบบไฟล์                                                                                 | `1`         |
| `name`           | ชื่อ project ต้องมี                                                                                   |             |
| `port`           | port ของ mock server                                                                              | `4000`      |
| `host`           | ที่อยู่ที่ `mockvia serve` เปิดรับ ค่าอื่นนอกจาก `127.0.0.1` ต้องตั้ง token ส่วนแอปไม่ใช้ค่านี้                       | `127.0.0.1` |
| `controlPort`    | port ของ control API                                                                              | `4100`      |
| `cors`           | ตอบ preflight และใส่ header CORS ให้ ใส่รายการเช่น `[https://app.example.com]` เพื่อให้เฉพาะเว็บเหล่านั้น    | `true`      |
| `matchHeader`    | ใส่ `X-Mockvia-Match` ใน response                                                                  | `true`      |
| `timeoutMs`      | fault `timeout` ค้างได้นานสุด                                                                        | `120000`    |
| `matchBodyBytes` | body ใหญ่สุดที่ matcher อ่าน                                                                           | `1048576`   |
| `openapi`        | ไฟล์หรือ URL ที่ใช้เทียบกับ mock                                                                         |             |
| `graphql`        | ไฟล์หรือ URL ของ [GraphQL schema](graphql.md#หา-mock-ที่เก่าแล้ว) ที่ใช้เทียบกับ mock                        |             |
| `presets`        | ชื่อ preset ตามด้วย mock id กับ response id                                                           |             |
| `state`          | ค่าของแต่ละ store: `key` (ค่าเริ่มต้น `id`) และ `limit` (ค่าเริ่มต้น `1000`)                                |             |
| `resources`      | ค่าของแต่ละ resource: `prefix`, `newId` (`number` หรือ `uuid`) และ `persist` (ค่าเริ่มต้น `false`)       |             |
| `fake`           | ค่าของ[ข้อมูลปลอม](responses.md#สร้างข้อมูลปลอมที่ดูจริง): `locale` (`th` หรือ `en` ค่าเริ่มต้น `th`) และ `seed` |             |
| `proxy`          | API จริง: `target`, `headers` และ `record`                                                         |             |

## routes/&lt;id&gt;.yaml

```yaml
id: users-search
method: POST
url: /users/search
default: not-found
responses:
  a:
    label: { th: ผู้ใช้ xxx, en: User xxx }
    status: 200
    headers: { X-Page: "1" }
    body: { id: 1, name: "{{query.name}}" }
  slow:
    status: 200
    delayMs: 5000
    body: { id: 1 }
  not-found:
    status: 404
    body: { message: not found }
matchers:
  - id: name-and-age
    query: { name: xxx, age: "18" }
    response: a
  - id: starts-with-y
    body: { fields: { name: { regex: "^y.*" } } }
    response: slow
```

| Key         | ความหมาย                                                                                       |
| ----------- | ---------------------------------------------------------------------------------------------- |
| `id`        | ตรงกับชื่อไฟล์ ใช้ `a-z`, `0-9` และ `-`                                                             |
| `method`    | `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS` หรือ `ANY`                           |
| `url`       | path หรือ `{ regex: "...", ignoreCase: true }`                                                  |
| `graphql`   | ตอบเฉพาะ operation ของ [GraphQL](graphql.md) ที่ระบุ ดูด้านล่าง                                      |
| `websocket` | รับการเชื่อมต่อ [WebSocket](websocket.md) แทน request ทั่วไป ดูด้านล่าง                                 |
| `order`     | ใช้ตัดสินระหว่าง URL แบบ regex น้อยมาก่อน ค่าเริ่มต้น 0                                                  |
| `state`     | store ที่ mock นี้ใช้                                                                               |
| `default`   | id ของ response เมื่อไม่มี matcher ไหนตรง                                                          |
| `responses` | id ของ response ตามด้วยตัว response                                                              |
| `matchers`  | รายการที่ตรวจจากบนลงล่าง                                                                          |
| `check`     | request ตัวอย่างสำหรับเทียบกับ API จริง: `url`, `body` และ `send: true` เพื่ออนุญาต method นอกจาก `GET` |

### graphql

mock จะตอบ operation ของ GraphQL แทนทุก request ที่ URL นั้น `method` ต้องเป็น `POST` ซึ่งรับ `GET` ด้วย `graphql: {}` คือตอบทุก operation

| Key         | ความหมาย                         |
| ----------- | -------------------------------- |
| `type`      | `query` หรือ `mutation` ไม่ใส่คือทั้งคู่ |
| `operation` | ชื่อ operation ที่แอปส่งมา            |
| `field`     | field ที่ขอในชั้นบนสุด ใช้เมื่อไม่รู้ชื่อ     |

### websocket

mock จะรับการเชื่อมต่อ WebSocket ที่ URL นั้น `method` ต้องเป็น `GET` ส่วน `default` คือคำตอบของข้อความที่ไม่ตรง matcher ไหน

| Key       | ความหมาย                                                           |
| --------- | ------------------------------------------------------------------ |
| `connect` | id ของ response ที่ส่งตอนเชื่อมต่อ เมื่อไม่มี matcher ที่มี `when: connect` ตรง |

### Response

| Key        | ความหมาย                                                                          |
| ---------- | --------------------------------------------------------------------------------- |
| `label`    | ชื่อที่แสดงในแอป แยก `th` กับ `en`                                                     |
| `status`   | HTTP status ค่าเริ่มต้น 200                                                           |
| `headers`  | ข้อความ หรือรายการข้อความ ของแต่ละ header                                             |
| `body`     | JSON หรือข้อความ ใส่ [template](responses.md#ใช้ค่าจาก-request) ได้                     |
| `resource` | ตอบจากข้อมูลของ [resource](resources.md) นี้ ใช้พร้อม `status`, `body` และ `state` ไม่ได้ |
| `delayMs`  | รอก่อนตอบ                                                                          |
| `fault`    | `timeout`, `reset` หรือ `empty`                                                    |
| `state`    | หนึ่งอย่างจาก `add`, `update` (`key` กับ `value`), `remove` หรือ `clear: true`         |
| `messages` | เฉพาะ mock ของ WebSocket: รายการข้อความ ดูด้านล่าง                                    |
| `fake`     | `locale` ของ[ข้อมูลปลอม](responses.md#สร้างข้อมูลปลอมที่ดูจริง): `th` หรือ `en`             |

response ของ mock แบบ WebSocket มีได้แค่ `label`, `messages`, `state` และ `fake` แต่ละข้อความมีหนึ่งอย่างจาก `body`, `close` และ `fault` สองอย่างหลังต้องอยู่ท้ายรายการ

| Key ในข้อความ | ความหมาย                                                         |
| ------------ | ---------------------------------------------------------------- |
| `body`       | JSON หรือข้อความที่ส่ง ใส่ template ได้                                 |
| `close`      | ปิดการเชื่อมต่อ: `{ code: 4001, reason: "..." }` ไม่ใส่ `code` คือ 1000 |
| `fault`      | `reset` ตัดการเชื่อมต่อ, `timeout` หยุดตอบ                            |
| `delayMs`    | รอก่อนข้อความนี้                                                     |

### Matcher

| Key          | ความหมาย                                                                 |
| ------------ | ------------------------------------------------------------------------ |
| `id`         | ชื่อของ matcher                                                            |
| `when`       | เฉพาะ mock ของ WebSocket: `connect` คือตรวจตอนเชื่อมต่อ ไม่ใส่คือตรวจแต่ละข้อความ |
| `query`      | param ที่ต้องตรง                                                            |
| `exactQuery` | `true` คือห้ามมี param อื่น                                                   |
| `headers`    | header ที่ต้องตรง                                                           |
| `body`       | `{ fields: { ... } }` หรือ `{ regex: "..." }` สำหรับ body ทั้งก้อน            |
| `groups`     | กลุ่มเงื่อนไข ดูด้านล่าง                                                        |
| `state`      | `empty`, `has` หรือ `missing`                                             |
| `response`   | id ของ response ใน mock นี้                                                |
| `check`      | request ตัวอย่างของ matcher นี้                                              |

เงื่อนไขหนึ่งข้อเป็นค่าตรงๆ, `{ regex: "..." }`, `{ exists: true }` คือมีค่าอะไรก็ได้, `{ exists: false }` คือต้องไม่มี หรือ `{ not: ... }` ครอบค่าหรือ regex ที่ต้องไม่ตรง

แต่ละรายการใน `groups` คือ `{ all: [...] }` (ตรงทุกข้อ) หรือ `{ any: [...] }` (ตรงข้อใดข้อหนึ่ง) ทุกกลุ่มต้องตรงพร้อมกับเงื่อนไขอื่นของ matcher ข้อในกลุ่มเป็นอย่างใดอย่างหนึ่งในนี้:

| ข้อ                                 | ความหมาย                                                       |
| ---------------------------------- | -------------------------------------------------------------- |
| `{ query: type, is: vip }`         | query param                                                    |
| `{ header: X-Type, is: vip }`      | header                                                         |
| `{ body: user.type, is: vip }`     | field ของ body                                                 |
| `{ text: { regex: "..." } }`       | body ทั้งก้อนที่เป็นข้อความ หรือ `{ text: { not: { regex: "..." } } }` |
| `{ all: [...] }`, `{ any: [...] }` | กลุ่มย่อยในกลุ่ม ใส่กลุ่มต่อลงไปอีกไม่ได้                                  |

`off: true` ปิดข้อนั้น และ `note` คือคำอธิบาย Mockvia เขียน `schemaVersion: 2` เมื่อบันทึก mock ที่ใช้ `groups` หรือ `not` เพื่อให้ Mockvia รุ่นเก่าบอกให้อัปเดตแทนการอ่านไฟล์ผิด ไฟล์ที่ไม่ใช้สองอย่างนี้ยังเป็นเวอร์ชัน 1

แอปยังเขียน `off` สำหรับแถวที่ปิดไว้ และ `notes` สำหรับคำอธิบาย ทั้งสองอย่างไม่มีผลกับการเลือก response

## resources/&lt;name&gt;.json

object แบบ json-server แต่ละ key เป็นรายการหรือ object ค่าต่างๆ ใส่ใต้ `resources` ใน `mockvia.yaml` จะไม่ใส่ก็ได้ ดู [สร้าง API จาก db.json](resources.md) mock ที่ใช้ `resource`, `graphql` หรือ `websocket` ถูกบันทึกเป็น `schemaVersion: 2` ด้วย

## ให้ editor ช่วย

JSON Schema ของทั้งสองไฟล์ถูกเขียนไว้ใน `packages/schema/dist` ตอน build repo editor ที่รองรับ schema ของ YAML ใช้ไฟล์นี้ช่วยเติมและตรวจ key ได้
