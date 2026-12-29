# คู่มือ Mockvia

[English](../en/README.md) · **ไทย**

เริ่มจากสองหน้าแรก หน้าที่เหลือตอบทีละเรื่อง อ่านหน้าไหนก่อนก็ได้

## เริ่มต้น

- [ติดตั้ง Mockvia](install.md): ดาวน์โหลดและเปิดครั้งแรก
- [เริ่มใช้: mock หน้า login](quick-start.md): ตั้งแต่สร้างโปรเจกต์จนแอปได้คำตอบจาก mock

## ใช้แอป

- [เลือก response ด้วย matcher](matchers.md): ตั้งเงื่อนไขของ query, header หรือ body
- [เขียน response](responses.md): status, header, body, การหน่วงเวลา และข้อมูลที่ดูเหมือนของจริง
- [บังคับ response ด้วย override และ preset](overrides-and-presets.md): ดูหน้า error โดยไม่ต้องเปลี่ยนข้อมูลที่ส่ง
- [อ่าน request log](request-log.md): แอปส่งอะไรมา และได้คำตอบจากไหน
- [อัด mock จาก API จริง](record.md): ใช้แอปตามปกติแล้วเก็บคำตอบไว้
- [สร้าง API จาก db.json](resources.md): ดูรายการ กรอง เพิ่ม แก้ และลบ จากไฟล์ JSON ไฟล์เดียว
- [Mock API แบบ GraphQL](graphql.md): แยก mock ทีละ query หรือ mutation
- [Mock WebSocket](websocket.md): ส่งข้อความ ตอบกลับ หรือตัดการเชื่อมต่อ
- [นำเข้า mock และหา mock ที่เก่าแล้ว](import.md): จาก OpenAPI, GraphQL, Postman หรือไฟล์ HAR
- [ใช้ Mockvia คู่กับ Probevia](probevia.md): บังคับและตรวจ mock ในเทสต์อัตโนมัติ
- [ให้ Claude จัดการ mock](claude.md): สั่งสร้างและแก้ mock ด้วยภาษาของคุณเอง
- [เปิด server เดียวให้ทั้งทีม](deploy.md): ให้มือถือ, CI และเพื่อนร่วมทีมใช้ mock ชุดเดียวกัน

## อ้างอิง

- [ไฟล์ของ project](reference-files.md): ทุกไฟล์และทุก field
- [คำสั่ง mockvia](reference-cli.md): ทุกคำสั่งและตัวเลือก
- [Control API](reference-control-api.md): ดูและสั่ง server ผ่าน HTTP
