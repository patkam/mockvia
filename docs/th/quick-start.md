# เริ่มใช้: mock หน้า login

[English](../en/quick-start.md) · **ไทย**

ในหน้านี้คุณจะสร้าง `POST /login` ที่ตอบ 200 เมื่อรหัสผ่านถูก และ 401 เมื่อผิด แล้วทดสอบโดยไม่ต้องเขียนโค้ด ก่อนเริ่มต้อง [ติดตั้ง Mockvia](install.md) ให้เรียบร้อย

## 1. สร้างโปรเจกต์

1. เปิด Mockvia แล้วกด **สร้างโปรเจกต์ใหม่**
2. ตั้งชื่อว่า `my-first-mocks` เลือกโฟลเดอร์ที่จะเก็บ แล้วกด **สร้างโปรเจกต์**
3. กด **เริ่ม** ตอนนี้ mock server ทำงานอยู่ที่ `http://127.0.0.1:4000`

![หน้าโปรเจกต์ที่ mock server ทำงานอยู่](../images/th/project.png)

ถ้า port 4000 มีโปรแกรมอื่นใช้อยู่ ให้เปลี่ยนเลขในช่อง **Port** แล้วกดเริ่มอีกครั้ง

## 2. ใส่ URL

1. เปิด **Mock ทั้งหมด** แล้วกด **Mock ใหม่**
2. เปลี่ยน method เป็น `POST` และ URL เป็น `/login`

mock ใหม่มี response ชื่อ `ok` ที่ตอบ status 200 ให้แล้ว

## 3. เตรียม response สองตัว

1. เลือก `ok` อยู่ แล้วแทน body ด้วยข้อความนี้:

   ```json
   {
     "token": "demo",
     "message": "สวัสดี {{body.username}}"
   }
   ```

   `{{body.username}}` จะกลายเป็นชื่อผู้ใช้ที่ส่งมา
2. กด **เพิ่ม response** แล้วเลือก **ไม่มีสิทธิ์ (401)**

## 4. เพิ่ม matcher สองตัว

matcher คือชุดเงื่อนไขของ request

1. กด **เพิ่ม matcher** แล้วตั้งชื่อว่า `right-password`
2. เปิดแท็บ **Body** ของ matcher เลือก **JSON** แล้วใส่:

   ```json
   { "username": "user", "password": "1234" }
   ```

3. เพิ่ม matcher อีกตัวชื่อ `wrong-password` แล้วใส่ body นี้:

   ```json
   { "username": "user", "password": "12345" }
   ```

## 5. ลากเส้น

ลากจากจุดด้านขวาของแต่ละกล่องไปหา response:

- `right-password` ไป `ok`
- `wrong-password` ไป `unauthorized`
- **Default** ไป `unauthorized` สำหรับชื่อหรือรหัสผ่านอื่นๆ

ถ้าลากไม่ถนัด ให้กด **รายการ** แล้วเลือก response จากเมนูแทน

## 6. ทดสอบแล้วบันทึก

ในช่อง **ทดสอบ** ใส่ body นี้:

```json
{ "username": "user", "password": "1234" }
```

ผลจะบอกว่า `right-password` ตรง และเส้นของมันถูกไฮไลต์ ลองเปลี่ยนรหัสผ่านเป็น `12345` คำตอบจะเป็น 401 เมื่อถูกทั้งสองแบบแล้วกด **บันทึก**

![mock ที่โยงเส้นแล้ว กับช่องทดสอบ](../images/th/mock.png)

## 7. ใช้กับแอปของคุณ

ตั้ง API base URL ของแอปที่ทดสอบเป็น `http://127.0.0.1:4000` แล้วลอง login ในแอปนั้น ทุก request จะขึ้นใน **Request log** พร้อมบอกว่าได้ response ไหนและเพราะอะไร

![request log ที่มีสี่ request](../images/th/request-log.png)

ถ้าใน log ไม่มีอะไรขึ้น แปลว่าแอปยังเรียกที่อยู่อื่น ถ้าขึ้นว่า **ไม่มี mock** แปลว่า method หรือ URL ไม่ตรงกับ mock

## ต่อไป

- [เลือก response ด้วย matcher](matchers.md) สำหรับ regex, header และลำดับ
- [บังคับ response](overrides-and-presets.md) เพื่อดูหน้า error โดยไม่ต้องเปลี่ยนข้อมูลที่ส่ง
- [ใช้ Mockvia คู่กับ Probevia](probevia.md) ในเทสต์อัตโนมัติ
