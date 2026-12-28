# ADR 0019: mock ของ GraphQL

สถานะ: เสนอ 2026-12-28

## บริบท

GraphQL ตอบทุก operation ที่ URL เดียว ส่วนใหญ่เป็น `POST /graphql` การแยก mock ด้วย method กับ URL จึงไม่พอ และแอปที่ทดสอบส่ง query ที่ขอ field ต่างกันไปยัง mock เดียวกันได้

## การตัดสินใจ

- หนึ่งไฟล์ mock ต่อหนึ่ง operation ระบุด้วย `graphql: { type, operation, field }` SRS เขียนว่าเป็นเงื่อนไขของ matcher แต่ทำที่ระดับ mock เพื่อให้ override, preset, coverage และการตรวจ mock เก่าทำงานทีละ operation ได้โดยไม่ต้องแก้ส่วนเหล่านั้น
- `field` คือ field ชั้นบนสุด มีไว้ให้ mock ที่สร้างจาก schema เพราะ schema ไม่รู้ชื่อ operation ที่แอปตั้งเอง ลำดับที่ URL เท่ากันคือ ชื่อ, field, ทุก operation แล้วจึงเป็น mock ทั่วไป
- ตัวแปรใช้ `body.fields` เดิม ชื่อ `variables.x` ไม่เพิ่มรูปแบบเงื่อนไขใหม่ แอปซ่อนคำนำหน้านี้ให้ field ของ request ที่อยู่นอก variables แสดงเป็น `$request.x`
- `method` ต้องเป็น `POST` ซึ่งรับ `GET` ด้วย request แบบ `GET` ถูกแปลงเป็น body รูปเดียวกันก่อนจับคู่ matcher และ template จึงใช้ได้เหมือนกัน
- ตัด `data` ให้เหลือเฉพาะที่ query ขอ เพราะ client หลายตัวคาดหวังแบบนั้น field ที่ขาดไม่ทำให้ตอบผิดพลาด แต่เตือนใน log ไม่ตรวจ query กับ schema ตอนตอบ เพราะ mock ต้องใช้ได้โดยไม่มี schema
- query ที่ส่งมาแค่ hash: จำ query เต็มที่เคยเห็นได้ 1,000 รายการ hash ที่ไม่รู้จักตอบ `PersistedQueryNotFound` หนึ่งครั้ง ถ้า client ส่งแค่ hash ซ้ำอีกจะตอบตามชื่อ operation เพื่อให้ client ที่ไม่ยอมส่ง query เต็มยังใช้ได้
- `graphql:` ใน `mockvia.yaml` เป็น schema สำหรับตรวจ mock เก่า ใช้ฝั่ง `openapi` เดิมของ control API ซึ่งหมายถึงเอกสารของ project จึงไม่ต้องเพิ่มค่าใหม่ใน API
- การเทียบกับ API จริงส่ง query ของ GraphQL ได้โดยไม่ต้องอนุญาต เพราะไม่เปลี่ยนข้อมูลเหมือน `GET` ส่วน mutation ต้องอนุญาตทีละ mock
- การอัดและ HAR แยก request ตาม operation เก็บ query ตัวอย่างโดยเอาตัวแปรที่เป็นค่าลับออก และไม่เก็บ query ที่เขียนค่าลับไว้ในตัว
- ใช้ `graphql` (graphql-js) ตัวเดียวกับ client และ server ส่วนใหญ่ อ่านทั้ง query และ schema

## ผลที่ตามมา

- ไฟล์ที่มี `graphql` เป็น `schemaVersion: 2` จึงเปิดใน 0.1.0 ไม่ได้
- ไม่รองรับ subscription (รอ WebSocket) และหลาย operation ใน request เดียว
- response จาก schema มีแบบสำเร็จแบบเดียว error ต้องเพิ่มเองจากแบบสำเร็จรูป
- ลองกับ Apollo Client 4.3.12 แล้วทั้ง `POST`, `GET` และ query แบบ hash ยังไม่ได้ลอง client อื่น
