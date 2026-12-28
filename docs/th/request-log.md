# อ่าน request log

[English](../en/request-log.md) · **ไทย**

**Request log** แสดงทุก request ทันทีที่เข้ามา พร้อมบอกว่าอะไรเป็นตัวตอบ เก็บ 1,000 รายการล่าสุดใน memory การล้าง log ไม่ลบการเชื่อมต่อที่ยังเปิดอยู่ แต่ลบข้อความของมัน

![request log ที่มีสี่ request](../images/th/request-log.png)

## อะไรเป็นตัวตอบ

| ผลการเลือก       | ความหมาย                                           |
| --------------- | -------------------------------------------------- |
| Matcher ตรง     | matcher ที่ชื่ออยู่ด้านซ้ายเป็นตัวเลือก response              |
| Default         | ไม่มี matcher ไหนตรง                                 |
| บังคับ            | ถูกบังคับ response จึงไม่ได้ตรวจ matcher                 |
| ไม่มี matcher ตรง | ไม่มี matcher ไหนตรงและไม่มี default จึงตอบ 404         |
| ไม่มี mock        | ไม่มี mock ที่ method และ URL ตรง จึงตอบ 404            |
| ส่งต่อ API จริง    | ไม่มี mock จึง [ส่งต่อ](record.md)                      |
| CORS preflight  | browser ถามมาก่อน และ Mockvia ตอบให้                 |
| เชื่อมต่อแล้ว       | [WebSocket](websocket.md) ต่อเข้ามา แต่ไม่ได้ตั้งข้อความไว้ |
| ส่งเอง           | มีคนส่งข้อความ WebSocket นี้จากแอปหรือ control API       |

ถ้ามี request จาก [session](overrides-and-presets.md#run-เทสต์พร้อมกันด้วย-session) จะกรองตาม session ได้ ทุก session ใช้ 1,000 รายการนี้ร่วมกัน

เลือก request เพื่อดู header, body และเหตุผลที่ matcher แต่ละตัวไม่ตรง

[WebSocket](websocket.md) ใช้หนึ่งแถวตลอดเวลาที่ต่ออยู่ เลือกแล้วจะเห็นข้อความทั้งสองทาง

## สร้าง mock จาก request

**สร้าง mock จาก request นี้** เริ่ม mock ใหม่ที่ method และ URL เดียวกัน ส่วน **เพิ่มเป็น matcher** เพิ่ม query และ body ของ request ลงใน mock ที่มันไปถึง ทั้งสองแบบยังไม่บันทึก แก้ก่อนได้

## ส่งให้คนอื่นดู

**คัดลอก cURL** คัดลอก request เป็นคำสั่ง ส่วน **ส่งออก HAR** บันทึก log เป็นไฟล์ที่เปิดใน DevTools ของ browser ได้

ค่าของ `Authorization`, `Cookie` และ `Set-Cookie` ถูกซ่อนทั้งใน log และในไฟล์ แต่ค่าลับใน body หรือ query ไม่ถูกซ่อน ให้ตรวจก่อนส่งต่อ

## ดูใน DevTools ของ browser

ทุก response มี header `X-Mockvia-Match` ที่บอกชื่อ mock, matcher และ response ปิดได้ในหน้า **ตั้งค่า**
