# สร้าง API จาก db.json

[English](../en/resources.md) · **ไทย**

ให้ไฟล์ JSON แบบ [json-server](https://github.com/typicode/json-server/tree/v0.17.4) แล้ว Mockvia จะตอบเหมือน API จริงขนาดเล็ก ดูรายการ กรอง เพิ่ม แก้ และลบได้ request ถัดไปเห็นข้อมูลที่เปลี่ยน

```json
{
  "posts": [{ "id": 1, "title": "First post" }],
  "comments": [{ "id": 1, "body": "Great", "postId": 1 }],
  "profile": { "name": "malee" }
}
```

รายการกลายเป็น collection ส่วน object กลายเป็นข้อมูลเดี่ยว

## เริ่มในแอป

1. เปิดหน้า **Resource** แล้วเลือกไฟล์ หรือเริ่มจากตัวอย่าง
2. ใส่ **Path นำหน้า** เช่น `/api` ถ้า URL ต้องมี
3. เริ่ม mock server แล้วเรียก `GET /posts`

หน้านี้แสดงข้อมูลตอนนี้และแก้ได้เลย กด **คืนค่าตั้งต้น** เพื่อกลับไปใช้ข้อมูลในไฟล์ กดที่ route เพื่อเปิดในช่องทดสอบ

## หรือใช้ command line

```sh
mockvia serve --resource db.json
mockvia import db.json shop --prefix /api
```

คำสั่งแรกเปิดไฟล์โดยไม่ต้องมี project ถ้าไม่อยากติดตั้งอะไรให้สั่ง `npx @mockvia/cli serve --resource db.json` คำสั่งที่สองสร้าง project จากไฟล์ หรือเพิ่มเข้า project ที่อยู่ในโฟลเดอร์นั้น

## Route

| Route                                            | คำตอบ                               |
| ------------------------------------------------ | ----------------------------------- |
| `GET /posts`                                     | ทั้งรายการ                            |
| `GET /posts/1`                                   | หนึ่งรายการ หรือ 404                   |
| `POST /posts`                                    | 201 กับรายการใหม่ หรือ 409 ถ้า id ซ้ำ    |
| `PUT /posts/1`, `PATCH /posts/1`                 | รายการหลังแก้ id ไม่เปลี่ยน              |
| `DELETE /posts/1`                                | `{}` รายการที่ชี้มาด้วย `postId` ถูกลบด้วย |
| `GET /posts/1/comments`                          | comment ที่ `postId` เป็น 1            |
| `GET /profile`, `PUT /profile`, `PATCH /profile` | ข้อมูลเดี่ยว                            |

รายการใหม่ได้ `id` เป็นเลขถัดไป หรือเป็น UUID ถ้าเลือกไว้หรือ id เดิมเป็นข้อความ

## กรอง เรียง และแบ่งหน้า

| Query                                        | ความหมาย                                                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------ |
| `?author=ann&author=bob`                     | field เป็นค่าใดค่าหนึ่งในนี้ `author.name` อ่านข้างใน object                            |
| `?views_gte=10&views_lte=20`                 | ตั้งแต่ 10 ถึง 20                                                                  |
| `?id_ne=1`                                   | ไม่ใช่ 1                                                                         |
| `?title_like=^mock`                          | ตรงกับ regex ([RE2](https://github.com/google/re2/wiki/Syntax)) ไม่สนตัวพิมพ์เล็กใหญ่ |
| `?q=text`                                    | มีข้อความนี้ใน field ไหนก็ได้                                                        |
| `?_sort=views,title&_order=desc,asc`         | เรียง                                                                           |
| `?_page=2&_limit=20`                         | หนึ่งหน้า พร้อม header `X-Total-Count` และ `Link`                                  |
| `?_start=20&_end=30`, `?_start=20&_limit=10` | บางส่วนของรายการ พร้อม `X-Total-Count`                                           |
| `?_embed=comments`                           | ใส่ comment ของแต่ละ post ไว้ข้างใน                                                |
| `?_expand=post`                              | ใส่ post ของแต่ละ comment ไว้ข้างใน                                                |

ชื่อเหล่านี้ตาม json-server 0.17 ส่วน json-server รุ่น 1 ใช้ชื่ออื่น เช่น `views:gte` ซึ่ง Mockvia ไม่อ่าน

## ให้ route หนึ่งตอบอย่างอื่น

ทุก route เป็น mock ธรรมดา ในหน้า **Resource** กด **เพิ่ม matcher** ที่ `POST /posts` ใส่ body เป็น `{ "title": "" }` แล้วบันทึก post ที่ไม่มี title จะได้ 400 ส่วนตัวอื่นยังถูกเพิ่มตามปกติ override, preset, delay และปัญหาเครือข่ายก็ใช้ได้

mock ที่บันทึกเป็นไฟล์แบบนี้ `resource: db` คือให้ตอบจากข้อมูล:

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

ลบ mock นี้เพื่อกลับไปใช้ route เดิม

## เก็บหรือคืนข้อมูล

ข้อมูลเริ่มจากไฟล์ทุกครั้งที่เริ่ม server การทดสอบจึงเริ่มจากจุดเดิม แต่ละ [session](overrides-and-presets.md#run-เทสต์พร้อมกันด้วย-session) มีข้อมูลของตัวเอง

ถ้าต้องการเก็บที่แก้ไว้ เปิด **เขียนข้อมูลที่เปลี่ยนกลับลงไฟล์** แต่การทดสอบจะไม่ได้เริ่มจากข้อมูลเดิม และไม่มีค่าตั้งต้นให้คืน ข้อมูลที่เปลี่ยนใน session และ project ที่โหลดจาก git ไม่ถูกเขียนกลับ

## ย้ายจาก json-server

ใช้ `db.json` ไฟล์เดิมได้ ถ้าใช้ json-server 0.17 ให้เปลี่ยนคำสั่งตามนี้:

| json-server                            | Mockvia                                        |
| -------------------------------------- | ---------------------------------------------- |
| `json-server db.json`                  | `mockvia serve --resource db.json --port 3000` |
| `--watch`                              | ไม่ต้องใช้ แก้ไฟล์แล้วอ่านใหม่เองเสมอ                  |
| เขียนข้อมูลที่เปลี่ยนลง `db.json`             | ไม่เขียน จนกว่าจะเปิดให้เขียนกลับตามข้างบน             |
| `--delay 500`                          | **หน่วงเวลา (ms)** ที่ response ของ route         |
| `--routes` สำหรับ path นำหน้า เช่น `/api` | `mockvia import db.json shop --prefix /api`    |
| `--middlewares` เช่นใช้ปฏิเสธบาง request  | [matcher ที่ route นั้น](#ให้-route-หนึ่งตอบอย่างอื่น)   |

- query ใช้ได้เหมือนรุ่น 0.17 ถ้ามาจากรุ่น 1 ให้เปลี่ยน `views:gte` เป็น `views_gte`, `_per_page` เป็น `_limit` และ `_sort=-views` เป็น `_sort=views&_order=desc`
- การเขียน URL ใหม่แบบอื่นใน `--routes`, ไฟล์ใน `--static` และ `--id` สำหรับ field อื่น ยังทำไม่ได้
- Mockvia ใช้ port 4000 ถ้าไม่ได้เลือก port อื่น
