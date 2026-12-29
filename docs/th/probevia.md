# ใช้ Mockvia คู่กับ Probevia

[English](../en/probevia.md) · **ไทย**

[Probevia](https://github.com/patkam/probevia) รันเทสต์ใน browser เมื่อมี Mockvia อยู่หลังหน้าเว็บ เทสต์จะเจอรหัสผ่านผิดหรือ server พังได้โดยไม่ต้องมี backend จริง ต้องใช้ Probevia 0.1.5 ขึ้นไป

## เชื่อมสองแอป

1. เปิด project ใน Mockvia แล้วกด **เริ่ม** หรือสั่ง `mockvia serve`
2. ใน Probevia เปิดหน้า **ตั้งค่า** เปิดใช้ Mockvia แล้วใส่ที่อยู่ของ API ที่จะส่งมา ถ้าเขียนในไฟล์ตั้งค่าจะเป็นแบบนี้:

   ```yaml
   mockvia:
     url: http://127.0.0.1:4100
     intercept:
       - https://api.example.com/**
   ```

3. รันเทสต์ตามปกติ

`url` คือ [control API](reference-control-api.md) ไม่ใช่ mock server Probevia ดัก request ที่หน้าเว็บส่งไปยังที่อยู่ใน `intercept` แล้วส่งมาที่ Mockvia จึงไม่ต้องแก้ตัวเว็บ request ที่ไม่มี mock จะไปที่ API จริง หรือทำให้เทสต์พังเมื่อตั้ง `strict: true`

## ให้ matcher เลือก

เทสต์ที่ส่งข้อมูลต่างกันได้ response ต่างกัน ถ้าใช้ login จากหน้า [เริ่มใช้](quick-start.md) เทสต์หนึ่งพิมพ์ `1234` แล้วคาดว่าจะเข้าหน้าแรกได้ อีกเทสต์พิมพ์ `12345` แล้วคาดว่าจะเห็น error ทั้งสองตัวไม่ต้องมี step เรื่อง mock เลย

## บังคับ response และตรวจสิ่งที่ส่ง

```yaml
steps:
  - mock: { preset: ระบบล่ม }
  - open: /checkout
  - click: { text: ยืนยันการสั่งซื้อ }
  - expectMock: { route: post-orders, response: error-500 }
  - expect: { text: ขออภัย ระบบขัดข้อง }
```

- `mock` บังคับด้วย preset หรือ response เดียวด้วย `{ route: post-orders, response: slow }` Probevia เลิกบังคับให้เมื่อจบเทสต์
- `expectMock` ตรวจว่าหน้าเว็บเรียก mock นั้น และได้ response ไหน
- store กลับเป็นค่าตั้งต้นก่อนแต่ละเทสต์

หลังรัน แต่ละเทสต์มีแท็บ **Mock** และรายงานบอกว่าเส้นไหนยังไม่มีเทสต์ใช้ [คู่มือของ Probevia](https://probevia-docs.vercel.app/th/mockvia) มีค่าที่ตั้งได้และทุก field และมี [ห้าเทสต์](https://github.com/patkam/probevia/tree/main/examples/mockvia) ที่รันกับ project ตัวอย่างของที่นี่

## สิ่งที่ยังใช้คู่กันไม่ได้

- Probevia 0.1.5 ยังไม่ใช้ [session](overrides-and-presets.md#run-เทสต์พร้อมกันด้วย-session) อย่ารันเทสต์สองชุดกับ Mockvia ตัวเดียวพร้อมกัน เพราะจะเปลี่ยน response ของกันและกัน และด้วยเหตุผลเดียวกันอย่าต่อกับ [server ของทีม](deploy.md) ที่คนอื่นใช้อยู่
- ยังส่ง token ของ server ของทีมไม่ได้
- ไม่ส่งการเชื่อมต่อ WebSocket มาให้ ถ้าจะทดสอบหน้าที่ใช้ [mock ของ WebSocket](websocket.md) ให้ตั้งที่อยู่ในหน้าเว็บเป็น mock server
- `expectMock` ระบุชื่อ operation ของ [GraphQL](graphql.md) ไม่ได้ แต่แต่ละ operation มี mock ของตัวเอง จึงแยกได้ด้วย `route`
- request ที่ backend ของคุณส่งไป server อื่นไม่ผ่าน browser ให้ตั้ง base URL ของ API นั้นใน backend เป็น mock server คือ `http://127.0.0.1:4000`
