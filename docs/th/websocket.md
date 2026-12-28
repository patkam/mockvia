# Mock WebSocket

[English](../en/websocket.md) · **ไทย**

หน้าที่ข้อมูลเปลี่ยนเอง เช่นสถานะออเดอร์หรือแชต จะเปิด WebSocket ค้างไว้แล้วรอข้อความ mock แบบ WebSocket รับการเชื่อมต่อที่ URL หนึ่ง ส่งข้อความตามลำดับโดยตั้งเวลารอก่อนแต่ละข้อความได้ และตอบข้อความที่ได้รับ

## สร้าง mock

1. เปิด **Mock ทั้งหมด** แล้วกด **WebSocket mock ใหม่**
2. ใส่ path เช่น `/orders/:id/status`
3. เปิด response แล้วเขียนข้อความ ตั้งเวลารอก่อนแต่ละข้อความ
4. บันทึก แล้วให้แอปที่ทดสอบต่อมาที่ mock server ด้วย `ws://` แทน `http://`

ในหน้าลากเส้น **เมื่อเชื่อมต่อ** โยงไปหา response ที่ส่งตอนแอปต่อเข้ามา ส่วน **Default** โยงไปหาคำตอบของข้อความที่ไม่ตรง matcher ไหน จะไม่โยงก็ได้ ซึ่งแปลว่าไม่ส่งอะไร

```yaml
schemaVersion: 2
id: order-status
method: GET
url: /orders/:id/status
websocket: { connect: updates }
responses:
  updates:
    messages:
      - body: { orderId: "{{params.id}}", status: received }
      - body: { orderId: "{{params.id}}", status: shipped }
        delayMs: 2000
  cancelled:
    messages:
      - body: { orderId: "{{params.id}}", status: cancelled }
  expired:
    messages:
      - close: { code: 4001, reason: token expired }
matchers:
  - id: cancel
    body: { fields: { type: cancel } }
    response: cancelled
  - id: old-token
    when: connect
    query: { token: old }
    response: expired
```

## ตอบข้อความ

เพิ่ม matcher แล้วใส่สิ่งที่ข้อความต้องมี เป็น field ของ JSON หรือ regex ของข้อความทั้งก้อน คำตอบใช้ค่าจากข้อความได้ เช่น `{{body.id}}` ใช้ได้ทุกอย่างที่มีใน [matcher](matchers.md) และ [response](responses.md) รวมถึง store และข้อมูลปลอม

ถ้าต้องการตรวจ query param หรือ header ของการเชื่อมต่อแทน ให้เลือก **เชื่อมต่อ** ด้านบนของ matcher ช่องทดสอบลองได้ทั้งสองแบบโดยไม่ต้องต่อจริง

## ส่งข้อความเอง

ระหว่างที่มีแอปต่ออยู่ หน้าของ mock มีช่อง **ส่งข้อความเอง** เขียนข้อความหรือเลือก response ของ mock แล้วส่งไปที่การเชื่อมต่อเดียวหรือทั้งหมด ช่องเดียวกันนี้อยู่ใน **Request log** เมื่อเลือกการเชื่อมต่อที่ยังเปิดอยู่

ถ้าสั่งจากเทสต์ ให้ใช้ [control API](reference-control-api.md#websocket)

## ทำให้การเชื่อมต่อเสีย

แต่ละรายการในข้อความทำอย่างใดอย่างหนึ่งในนี้แทนการส่งได้:

- **ปิดด้วย close code** ปิดการเชื่อมต่ออย่างถูกต้อง พร้อม code และเหตุผล
- **ตัดการเชื่อมต่อ** ตัดทันทีโดยไม่บอก เหมือนเน็ตหลุด
- **หยุดตอบ** ยังต่ออยู่แต่ไม่ส่งอะไรอีก ยกเว้นข้อความที่ส่งเอง

บังคับ response แบบนี้ด้วย [override](overrides-and-presets.md) เพื่อดูว่าแอปทำอะไรทุกครั้งที่ต่อใหม่

## ดูว่าเกิดอะไรขึ้น

[Request log](request-log.md) มีหนึ่งแถวต่อหนึ่งการเชื่อมต่อ เลือกแล้วจะเห็นข้อความทั้งสองทางตามลำดับ พร้อม matcher ที่เลือกแต่ละคำตอบ กด **เพิ่มเป็น matcher** ข้างข้อความจากแอปเพื่อสร้าง matcher จากข้อความนั้น

## ข้อจำกัด

- ไม่ส่งต่อ WebSocket ไป API จริง ไม่อัด และไม่ตรวจว่า mock เก่าหรือยัง
- ส่งเป็นข้อความ (text) เท่านั้น ข้อความแบบ binary จากแอปจะถูกอ่านเป็นข้อความ
- Socket.IO และ GraphQL subscription มีกติกาของตัวเองเพิ่มจาก WebSocket ซึ่ง Mockvia ไม่ได้ทำให้
- log เก็บ 200 ข้อความล่าสุดของแต่ละการเชื่อมต่อ
