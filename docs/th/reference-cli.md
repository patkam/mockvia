# คำสั่ง mockvia

[English](../en/reference-cli.md) · **ไทย**

ต้อง [ติดตั้งคำสั่ง](install.md#ติดตั้งคำสั่ง-mockvia) ก่อน ดูตัวเลือกของแต่ละคำสั่งได้ด้วย `mockvia <command> --help`

| Exit code | ความหมาย                                          |
| --------- | ------------------------------------------------- |
| 0         | สำเร็จ                                             |
| 1         | คำตอบคือไม่ เช่น ไม่มี response ที่ตรง หรือมี mock ที่เก่าแล้ว |
| 2         | ทำไม่สำเร็จ เช่น ตัวเลือกผิด หรืออ่านไฟล์ไม่ได้              |

## serve

```sh
mockvia serve [folder] [--port <number>] [--control-port <number>] [--cors <origins>] [--host <address>] [--token <text>] [--mock-token <text>] [--read-only] [--public-url <URL>] [--resource <file>] [--git-url <URL>] [--git-branch <name>] [--git-folder <path>]
```

เปิด mock server และ control API โดยไม่ต้องเปิดแอป ถ้าไม่บอกโฟลเดอร์จะใช้โฟลเดอร์ปัจจุบัน ตัวเลือกใช้แทนค่าใน `mockvia.yaml` และ port 0 คือให้เลือก port ที่ว่าง กด Ctrl+C เพื่อหยุด

ทุกตัวเลือกตั้งด้วย environment variable ได้ เช่น `--control-port` คือ `MOCKVIA_CONTROL_PORT`

### เปิดไฟล์ db.json

`mockvia serve --resource db.json` เปิดไฟล์ JSON แบบ json-server โดยไม่ต้องมี project ข้อมูลกลับเป็นค่าในไฟล์ทุกครั้งที่เริ่ม server ดู [สร้าง API จาก db.json](resources.md)

### ใช้ server เดียวกันทั้งทีม

ค่าเริ่มต้นให้เฉพาะโปรแกรมบนเครื่องเดียวกันเชื่อมต่อได้ ถ้าจะเปิดให้เครื่องอื่น ให้ตั้ง `--host` กับ token ยาวอย่างน้อย 16 ตัวอักษร ถ้าไม่มี token จะไม่เริ่มทำงาน

```sh
export MOCKVIA_TOKEN="$(openssl rand -hex 32)" && mockvia serve --host 0.0.0.0
```

| ตัวเลือก          | ความหมาย                                                                                       |
| --------------- | ---------------------------------------------------------------------------------------------- |
| `--graphql-url` | เฉพาะ GraphQL schema: URL ที่รับ GraphQL ไม่ใส่คือ `/graphql`                                        |
| `--host`        | ที่อยู่ที่เปิดรับ `0.0.0.0` คือรับจากทุกเครื่อง                                                             |
| `--token`       | ผู้ที่เรียก control API ต้องส่ง token นี้ ควรใช้ `MOCKVIA_TOKEN` แทน เพราะผู้ใช้อื่นบนเครื่องเห็นตัวเลือกของคำสั่งได้ |
| `--mock-token`  | ผู้ที่เรียก mock ต้องส่ง token นี้ใน header `X-Mockvia-Token` ถ้าไม่ตั้งใครก็เรียก mock ได้                    |
| `--read-only`   | ไม่ให้ใครเปลี่ยน override, state, log และ coverage ผ่าน control API                                 |
| `--cors`        | หน้าเว็บที่เรียก mock ได้ คั่นด้วยจุลภาค หรือ `true` คือทุกเว็บ `false` คือไม่ใส่ header CORS                   |
| `--public-url`  | URL ของ mock ที่คนอื่นใช้ เมื่อ server อยู่หลัง reverse proxy                                            |

token ที่ส่งผ่าน `http://` ไม่ถูกเข้ารหัส ถ้าไม่ใช่เครือข่ายของทีมเอง ให้วาง reverse proxy ที่มี HTTPS ไว้ข้างหน้า และอย่าใส่ข้อมูลจริงของลูกค้าใน mock คำสั่ง `mockvia serve` ไม่อัด request

### ดู server ในแอป

ในหน้า **ตั้งค่า** กด **เชื่อมต่อ server ของทีม** แล้วใส่ URL ของ control API และ token แอปเก็บ token ไว้ใน keychain ของเครื่อง จากนั้นดู request, session และ coverage ของทุกคน บังคับ response และโหลด mock ใหม่หลัง push ได้ แถบสถานะบอกว่ากำลังใช้ server ของทีมอยู่ ส่วน mock แก้ในโปรเจกต์บนเครื่อง

### โหลด project จาก git

```sh
MOCKVIA_GIT_TOKEN=<token> mockvia serve --git-url https://github.com/acme/mocks.git --git-branch main --git-folder shop
```

| ตัวเลือก         | ความหมาย                   |
| -------------- | -------------------------- |
| `--git-url`    | repo ที่จะใช้แทนโฟลเดอร์       |
| `--git-branch` | branch ถ้าไม่ใส่คือ branch หลัก |
| `--git-folder` | โฟลเดอร์ของ project ใน repo |

ต้องติดตั้ง `git` ก่อน ถ้าเป็น repo ส่วนตัวที่ใช้ HTTPS ให้ใส่ access token ใน `MOCKVIA_GIT_TOKEN` เมื่อแก้ mock แล้ว push ให้เรียก `POST /__mockvia/reload` เพื่อดึงมาใช้ ถ้าไฟล์ใหม่มีที่ผิดจะยังใช้ mock ชุดก่อนหน้า

### เปิดใน Docker

ในโฟลเดอร์ที่ clone repo นี้มา:

```sh
docker build -t mockvia .
docker run -p 4000:4000 -p 4100:4100 -e MOCKVIA_TOKEN -v "$PWD/examples/shop-demo:/project:ro" mockvia
```

image นี้เปิด project ใน `/project` หรือใน `MOCKVIA_GIT_URL` และรับจากทุกเครื่อง จึงต้องตั้ง `MOCKVIA_TOKEN` มันไม่ได้ทำงานเป็น root และเช็กสถานะด้วย `mockvia health`

## คำสั่งสำหรับ server ที่ทำงานอยู่

คำสั่งกลุ่มนี้สั่ง server ในแอปหรือใน `mockvia serve` โดยใช้ `controlPort` จาก `mockvia.yaml` ในโฟลเดอร์ปัจจุบัน หรือ 4100 ถ้าต้องการ control API ตัวอื่นให้ใส่ `--url <URL>` และใส่ token ของมันใน `--token` หรือ `MOCKVIA_TOKEN` ใส่ `--session <name>` เพื่อสั่งเฉพาะ [session](overrides-and-presets.md#run-เทสต์พร้อมกันด้วย-session) เดียว

### health

```sh
mockvia health [--session <name>] [--url <URL>] [--token <text>]
```

บอกว่า server ตอบอยู่หรือไม่

### match

```sh
mockvia match <method> <url> [--body <file>] [--header "Name: value"] [--session <name>] [--url <URL>] [--token <text>]
```

บอกว่า request จะได้ response ไหน และ matcher อื่นไม่ตรงเพราะอะไร โดยไม่ส่ง request จริง ใส่ `--header` ได้หลายครั้ง

### override

```sh
mockvia override <mock> <response> [--session <name>] [--url <URL>] [--token <text>]
```

บังคับ response เดียวกับทุก request ของ mock นั้น

### preset apply

```sh
mockvia preset apply <name> [--session <name>] [--url <URL>] [--token <text>]
```

ใช้ preset ส่วน mock ที่ไม่อยู่ใน preset กลับไปใช้ matcher

### reset

```sh
mockvia reset [--session <name>] [--url <URL>] [--token <text>]
```

ยกเลิก override ทุกตัว

### state reset

```sh
mockvia state reset [store] [--session <name>] [--url <URL>] [--token <text>]
```

คืนค่าตั้งต้นของ store เดียว หรือทุก store

## คำสั่งสำหรับไฟล์ของ project

คำสั่งกลุ่มนี้ทำงานกับไฟล์ ไม่ต้องเปิด server

### import

```sh
mockvia import <file or URL> [folder] [--dry-run] [--overwrite] [--base-path | --no-base-path] [--prefix <path>] [--graphql-url <path>] [--host <host>] [--path <path>] [--merge-ids]
```

สร้าง mock จาก OpenAPI 3, Swagger 2.0, [GraphQL schema](graphql.md), Postman Collection v2.1 หรือ [HAR](import.md#นำเข้าไฟล์-har) ถ้าเป็น `db.json` แบบ json-server จะได้เป็น [resource](resources.md) แทน และสร้าง project ให้ถ้าโฟลเดอร์นั้นยังไม่มี

| ตัวเลือก           | ความหมาย                                 |
| ---------------- | ---------------------------------------- |
| `--dry-run`      | ดูผลโดยไม่บันทึก                             |
| `--overwrite`    | แทน mock ที่มีอยู่แล้ว                         |
| `--base-path`    | ใส่ path นำหน้าจากไฟล์ใน URL เสมอ           |
| `--no-base-path` | ไม่ใส่เลย                                  |
| `--prefix`       | path ที่ใส่หน้า URL ของ `db.json` เช่น `/api` |
| `--host`         | เฉพาะ HAR: นำเข้า host นี้ ใส่ซ้ำได้           |
| `--path`         | เฉพาะ HAR: นำเข้า path นี้และข้างใต้ ใส่ซ้ำได้   |
| `--merge-ids`    | เฉพาะ HAR: รวม path ที่ต่างกันแค่ id          |

### drift

```sh
mockvia drift [folder] [--openapi <file or URL>] [--live]
```

เทียบ mock กับไฟล์ OpenAPI และ GraphQL schema ของ project และเทียบกับ API จริงด้วยเมื่อใส่ `--live` ดู [หา mock ที่เก่าแล้ว](import.md#หา-mock-ที่เก่าแล้ว)

### mcp

```sh
mockvia mcp [folder] [--read-only] [--url <URL>] [--token <text>]
```

ให้ Claude ดูและแก้ mock ในโฟลเดอร์นั้นผ่าน MCP โปรแกรมของ Claude เป็นตัวเปิดคำสั่งนี้ จึงไม่ต้องสั่งเอง ดู [ให้ Claude จัดการ mock](claude.md)

| ตัวเลือก        | ความหมาย                                                                              |
| ------------- | ------------------------------------------------------------------------------------- |
| `--read-only` | ให้ Claude ดูได้อย่างเดียว                                                                 |
| `--url`       | control API บนเครื่องนี้ ไม่ว่าจะเปิด project ไหนอยู่ ถ้าไม่ใส่คือ `controlPort` ในค่าตั้งของ project |
| `--token`     | token ของ control API ควรใช้ `MOCKVIA_TOKEN` แทน                                       |
