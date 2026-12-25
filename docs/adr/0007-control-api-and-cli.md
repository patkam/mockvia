# ADR 0007: control API, CLI และ coverage

สถานะ: เสนอ 2026-12-25

## บริบท

Probevia และ pipeline ต้องเปิด mock server เลือก response ก่อนรันเทสต์ และดูว่า request ไหนเข้ามา โดยไม่มีคนกดในแอป

## การตัดสินใจ

### Control API

- อยู่คนละ port กับ mock (4100) ใต้ `/__mockvia` จึงไม่ชนกับ URL ที่ทดสอบ และเปิดเฉพาะ `127.0.0.1`
- ปฏิเสธ request ที่มี header `Origin` หรือ `Host` ที่ไม่ใช่เครื่องนี้ เพราะไม่มีรหัสผ่าน หน้าเว็บอื่นที่เปิดอยู่จึงสั่ง mock หรืออ่าน log ไม่ได้
- error ทุกตัวมี `code` ที่คงที่ให้โปรแกรมใช้ และ `message` ภาษาไทยให้คนอ่าน
- เอกสาร OpenAPI ที่ `/__mockvia/openapi.json` สร้างจาก schema ตัวเดียวกับที่ตรวจ request และเทสต์ใช้ตรวจคำตอบจริง
- `match` ถาม server ที่กำลังทำงาน จึงได้ผลเดียวกับ request จริง รวม override และ state แต่ไม่ลง log ไม่แก้ state และไม่นับใน coverage
- `packages/control-client` เป็น client แบบมี type ให้ CLI และ Probevia ใช้ร่วมกัน
- แอปเปิด control API พร้อม mock server ถ้า port ถูกใช้อยู่ mock ยังทำงาน และหน้าโปรเจกต์บอกวิธีแก้

### CLI

- `mockvia serve` ใช้ engine เดียวกับแอป คำสั่งอื่นสั่งผ่าน control API จึงใช้กับแอปที่เปิดอยู่ได้ด้วย
- ค่าที่คืนเหมือนกันทุกคำสั่ง: 0 สำเร็จ, 1 คำตอบคือไม่ เช่น ไม่มี response ที่ตรงหรือ mock เก่า, 2 ทำไม่สำเร็จ
- package เดียว รวมโค้ดของ `packages/` ไว้ในไฟล์เดียว และติดตั้งเฉพาะ library ภายนอก ยังไม่ขึ้น npm จนถึงขั้น release

### Coverage

- นับเป็นเส้น คือคู่ของ matcher กับ response รวม default การตอบด้วย override นับแยก เพราะไม่ได้พิสูจน์ว่า matcher ใช้ได้
- เริ่มนับเมื่อเปิด project หรือสั่งเริ่มใหม่ และเก็บในหน่วยความจำเท่านั้น
- แอปแสดงจำนวนเมื่อมีเส้นใดใน project ถูกใช้แล้ว เส้นประคือยังไม่เคยใช้

## ผลที่ตามมา

- เทสต์ในเบราว์เซอร์เรียก control API จากในหน้าเว็บไม่ได้ ต้องเรียกจากฝั่ง Node
- ทุกโปรแกรมบนเครื่องเดียวกันสั่ง mock server ได้
- `examples/shop-demo` มีหน้าเว็บสำหรับลอง ส่วนเทสต์ Probevia ของตัวอย่างรอ step `mock` และ `expectMock` ฝั่ง Probevia
