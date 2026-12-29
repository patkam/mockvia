# ADR 0021: เอกสารและ release ของ v2

สถานะ: เสนอ 2026-12-28

## บริบท

ความสามารถของ v2 อยู่ใน main แล้วแต่ยังไม่มีในเวอร์ชันที่ดาวน์โหลดได้ และทีมที่จะเปิด Mockvia บน server ต้องมีคู่มือที่ทำตามได้จนจบ

## การตัดสินใจ

- ใช้เลข 0.2.0 เพราะ project เดิมเปิดได้เหมือนเดิม แต่ mock ที่ใช้ความสามารถใหม่เป็น `schemaVersion: 2` ซึ่ง 0.1.0 เปิดไม่ได้ release notes บอกเรื่องนี้ก่อนให้อัปเดต
- คู่มือ deploy อยู่ใน `docs/en/deploy.md` และ `docs/th/deploy.md` ไฟล์ที่ใช้จริงอยู่ใน `examples/deploy` คู่มือจึงไม่ต้องมีเนื้อไฟล์ซ้ำสองภาษา
- ยังไม่ขึ้น Docker image สาธารณะ compose จึง build จาก repo
- ใช้ Caddy เป็น reverse proxy ในตัวอย่าง เพราะขอใบรับรองเองและส่ง WebSocket ต่อได้โดยไม่ต้องตั้งเพิ่ม
- mock กับ control API ใช้คนละชื่อ host เพื่อให้ปิดกั้น control API ที่ reverse proxy แยกได้
- `shop-demo` มี GraphQL, ข้อมูลสุ่มที่ตั้ง seed, เงื่อนไขแบบข้อใดข้อหนึ่ง และเทสต์ที่ run พร้อมกันด้วย session ซึ่งใช้แค่ Node และ CI run ทุกครั้ง
- ไม่มีวิธีย้ายจาก Mockoon เพราะเจ้าของ project ตัดสินใจไม่ทำการนำเข้าจาก Mockoon
- หน้าเว็บยังบอกเวอร์ชันเดิม แก้หลัง publish ตาม [ADR 0011](0011-website.md) เพื่อไม่ให้มีลิงก์ไปไฟล์ที่ยังไม่มี

## ผลที่ตามมา

- เกณฑ์ v2 ที่ต้องใช้ session, token หรือ WebSocket จาก Probevia ยังตรวจด้วย `probevia run` ไม่ได้ จนกว่า Probevia จะรองรับ
- `mockvia.service` ตรวจรูปแบบด้วย `systemd-analyze verify` แล้ว แต่ยังไม่ได้ลองบน server จริง
