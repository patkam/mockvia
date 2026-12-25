# ADR 0003: mock server และการเลือก response

สถานะ: เสนอ 2026-12-25

## บริบท

server, Test panel, CLI และ control API ต้องเลือก response เหมือนกันทุกตัว และไฟล์ mock ที่มาจาก git ต้องสั่งโค้ดบนเครื่องหรือทำให้ server ค้างไม่ได้

## การตัดสินใจ

### Engine

- `MockEngine` เลือก mock, matcher และ response และเก็บ override, preset, state กับ log ใน memory ส่วน `startServer` แค่แปลง HTTP เข้าออก
- `match` บอกผลพร้อมเหตุผลที่ matcher ไม่ตรง `preview` สร้าง response โดยไม่เปลี่ยน state และ `handle` ใช้กับ request จริง
- regex ใช้ `re2js` ต่อจาก ADR 0002 แทน `re2` และ `re2-wasm` เพราะไม่มีไฟล์ native ที่ต้องแนบต่อ OS body 1 MB กับ `(a+)+$` ใช้ราว 15 ms บนเครื่องที่ลอง
- `.` ใน regex ตรงกับการขึ้นบรรทัดใหม่ด้วย ไม่อย่างนั้น `.*คำ.*` ไม่ตรงกับ JSON ที่จัดย่อหน้า

### ลำดับของ mock

- path คงที่ ก่อน path params ก่อน wildcard ก่อน regex ถ้าชนิดเดียวกันใช้ตัวที่เจาะจงกว่าจากซ้าย แล้ว method ตรงตัวก่อน `ANY`
- ลำดับในรายการมาจาก `order` ในไฟล์ mock น้อยมาก่อน ไม่ใส่คือ 0 ถ้าเท่ากันเรียงตามชื่อไฟล์ จึงสลับ regex สองตัวได้โดยไม่ต้องเปลี่ยน id
- `/orders` กับ `/orders/` เป็นคนละ path และ `HEAD` ไม่ใช้ mock ของ `GET`

### Template

- ตัวอ่าน template เขียนเอง ไม่มีการ run โค้ด และตรวจตอนโหลดไฟล์ ถ้าต้องการ `{{` จริงให้เขียน `\{{`
- ค่าใน URL ไม่มีชนิด `{{params.id}}` และ `{{query.x}}` ที่อยู่ทั้งช่องจึงเป็นตัวเลขเมื่อแปลงกลับแล้วได้ข้อความเดิม เช่น `123` ส่วน `007` ยังเป็นข้อความ
- ค่าใน header ที่ส่งไม่ได้ เช่น ภาษาไทยหรือขึ้นบรรทัดใหม่ ถูกเข้ารหัสแบบ URL

### State

- store มีเมื่อมี `state/<name>.json` หรือตั้งใน `state` ของ `mockvia.yaml` ซึ่งตั้ง `key` และ `limit` ได้
- `add` ที่ไม่มี key ได้ uuid, key ซ้ำตอบ 409, store เต็มตอบ 507 ส่วน `update` และ `remove` ที่หา key ไม่เจอตอบตามปกติพร้อมคำเตือนใน log
- `update` เขียนทับเฉพาะ field ที่ส่งมา และไม่เปลี่ยน key
- โหลดไฟล์ใหม่แล้ว state อยู่ต่อ ยกเว้น store ที่ seed, key หรือ limit เปลี่ยน

### HTTP

- Fastify รับ request แต่ไม่ใช้ router และตัวอ่าน body ของมัน เพื่อให้ URL หรือ body ที่ผิดรูปแบบยังไปถึง mock
- CORS ใช้ `@fastify/cors` ยกเว้น preflight ของ path ที่มี mock method `OPTIONS` ซึ่ง mock ตอบเอง
- `X-Mockvia-Match` เป็น `none` เมื่อไม่มี mock, `<mock>; none` เมื่อไม่มี matcher ตรง และ `<mock>; matcher=<id>; response=<id>` (หรือ `default`, `override` แทน `matcher=`) เมื่อเลือกได้ ส่วน preflight เป็น `cors-preflight`
- log ปิดบัง `Authorization`, `Proxy-Authorization`, `Cookie` และ `Set-Cookie` ตั้งแต่ตอนเก็บ และเก็บ body ไม่เกิน 64 KB ต่อตัว

## ผลที่ตามมา

- body ที่ใหญ่กว่า `matchBodyBytes` (ค่าเริ่มต้น 1 MB) ได้ response ตามปกติ แต่เงื่อนไข body ไม่ตรงและ template อ่านไม่ได้
- ข้อมูลลับใน body หรือ query ไม่ถูกปิดบังใน log และ HAR
- เปลี่ยน `port` ในไฟล์แล้วต้องเริ่ม server ใหม่
- control API และ CLI ของ state ต้องรองาน control API และ CLI ซึ่งเรียก `readState`, `writeState` และ `resetState`
