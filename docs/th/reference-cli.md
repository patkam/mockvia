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
mockvia serve [folder] [--port <number>] [--control-port <number>]
```

เปิด mock server และ control API โดยไม่ต้องเปิดแอป ถ้าไม่บอกโฟลเดอร์จะใช้โฟลเดอร์ปัจจุบัน ตัวเลือกใช้แทน port ใน `mockvia.yaml` และ 0 คือให้เลือก port ที่ว่าง กด Ctrl+C เพื่อหยุด

## คำสั่งสำหรับ server ที่ทำงานอยู่

คำสั่งกลุ่มนี้สั่ง server ในแอปหรือใน `mockvia serve` โดยใช้ `controlPort` จาก `mockvia.yaml` ในโฟลเดอร์ปัจจุบัน หรือ 4100 ถ้าต้องการ control API ตัวอื่นให้ใส่ `--url <URL>` ใส่ `--session <name>` เพื่อสั่งเฉพาะ [session](overrides-and-presets.md#run-เทสต์พร้อมกันด้วย-session) เดียว

### match

```sh
mockvia match <method> <url> [--body <file>] [--header "Name: value"] [--session <name>] [--url <URL>]
```

บอกว่า request จะได้ response ไหน และ matcher อื่นไม่ตรงเพราะอะไร โดยไม่ส่ง request จริง ใส่ `--header` ได้หลายครั้ง

### override

```sh
mockvia override <mock> <response> [--session <name>] [--url <URL>]
```

บังคับ response เดียวกับทุก request ของ mock นั้น

### preset apply

```sh
mockvia preset apply <name> [--session <name>] [--url <URL>]
```

ใช้ preset ส่วน mock ที่ไม่อยู่ใน preset กลับไปใช้ matcher

### reset

```sh
mockvia reset [--session <name>] [--url <URL>]
```

ยกเลิก override ทุกตัว

### state reset

```sh
mockvia state reset [store] [--session <name>] [--url <URL>]
```

คืนค่าตั้งต้นของ store เดียว หรือทุก store

## คำสั่งสำหรับไฟล์ของ project

คำสั่งกลุ่มนี้ทำงานกับไฟล์ ไม่ต้องเปิด server

### import

```sh
mockvia import <file or URL> [folder] [--dry-run] [--overwrite] [--base-path | --no-base-path]
```

สร้าง mock จาก OpenAPI 3, Swagger 2.0 หรือ Postman Collection v2.1

| ตัวเลือก           | ความหมาย                       |
| ---------------- | ------------------------------ |
| `--dry-run`      | ดูผลโดยไม่บันทึก                   |
| `--overwrite`    | แทน mock ที่มีอยู่แล้ว               |
| `--base-path`    | ใส่ path นำหน้าจากไฟล์ใน URL เสมอ |
| `--no-base-path` | ไม่ใส่เลย                        |

### drift

```sh
mockvia drift [folder] [--openapi <file or URL>] [--live]
```

เทียบ mock กับ OpenAPI และเทียบกับ API จริงด้วยเมื่อใส่ `--live` ดู [หา mock ที่เก่าแล้ว](import.md#หา-mock-ที่เก่าแล้ว)
