# ใช้ Mockvia คู่กับ Probevia

[English](../en/probevia.md) · **ไทย**

[Probevia](https://github.com/patkam/probevia) รันเทสต์ใน browser เมื่อมี Mockvia อยู่หลังหน้าเว็บ เทสต์จะเจอรหัสผ่านผิดหรือ server พังได้โดยไม่ต้องมี backend จริง

## สิ่งที่ใช้ได้ตอนนี้

ฝั่ง Mockvia พร้อมแล้ว แต่ Probevia ยังไม่มีหน้าตั้งค่าและ step สำหรับ Mockvia ตอนนี้จึงต้องชี้หน้าเว็บมาที่ Mockvia เอง:

1. ตั้ง API base URL ของแอปที่ทดสอบเป็น `http://127.0.0.1:4000`
2. เริ่ม mock server ในแอป หรือสั่ง `mockvia serve`
3. run เทสต์ใน Probevia ตามปกติ

เทสต์ที่ส่งข้อมูลต่างกันได้ response ต่างกัน เพราะ matcher เป็นตัวเลือก ถ้าใช้ login จากหน้า [เริ่มใช้](quick-start.md) เทสต์หนึ่งพิมพ์ `1234` แล้วคาดว่าจะเข้าหน้าแรกได้ อีกเทสต์พิมพ์ `12345` แล้วคาดว่าจะเห็น error ทั้งสองตัว run พร้อมกันได้

## บังคับ response ในการ run หนึ่งรอบ

สั่งจาก script ที่เปิดเทสต์:

```sh
mockvia preset apply ระบบล่ม
mockvia reset
```

ให้ run เทสต์ระหว่างสองคำสั่งนี้ คำสั่งนี้มีผลกับทุก request ที่ไม่มี [session](overrides-and-presets.md#run-เทสต์พร้อมกันด้วย-session) จึงอย่า run เทสต์อื่นพร้อมกัน ถ้า mock จำข้อมูลไว้ ให้สั่ง `mockvia state reset` ก่อนแต่ละรอบ

## ตรวจว่าหน้าเว็บส่งอะไร

หลัง run แล้ว [control API](reference-control-api.md) มี request ทั้งหมดและเส้นที่ถูกใช้:

```sh
curl http://127.0.0.1:4100/__mockvia/log
curl http://127.0.0.1:4100/__mockvia/coverage
```

## ที่จะมีใน Probevia

ส่วนนี้ออกแบบไว้แล้วแต่ยังไม่ได้ทำ จึงยังใช้ใน test file ไม่ได้:

- ส่ง request ของหน้าเว็บมาที่ Mockvia โดยไม่ต้องเปลี่ยน base URL (`mockvia.intercept`)
- step `mock` ที่บังคับ response หรือ preset แล้วคืนค่าให้หลังจบเทสต์
- step `expectMock` ที่ตรวจว่าหน้าเว็บได้ response ไหน
- เครื่องมือสำหรับ Claude ใน MCP server ของ Probevia
