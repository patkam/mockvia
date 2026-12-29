# ADR 0011: เว็บไซต์

สถานะ: เสนอ 2026-12-28

## บริบท

คนที่ยังไม่รู้จัก Mockvia ต้องเห็นว่าแอปทำอะไร และดาวน์โหลดได้โดยไม่ต้องเริ่มจากหน้า GitHub

## การตัดสินใจ

- `apps/web` เป็นหน้าเดียว ภาษาไทยอยู่ที่ `/` และอังกฤษที่ `/en/` ลิงก์เอกสารไปที่ `docs/th` และ `docs/en` บน GitHub จึงไม่มีเอกสารสองชุด ข้อนี้เปลี่ยนใน [ADR 0022](0022-docs-on-the-website.md)
- ใช้ Vite กับ React เหมือนแอป ไม่เพิ่ม Next.js เพราะมีหน้าเดียว plugin ใน `vite.config.ts` เขียนเนื้อหาลง HTML ตอน build หน้าจึงอ่านได้ก่อน JavaScript ทำงาน
- ตัวอย่างบนหน้าแรกเลือก response เองใน browser เพราะ `@mockvia/engine` ต้องใช้ Node เทสต์เทียบผลทุกแบบกับ engine จริง
- ปุ่มดาวน์โหลดชี้ไฟล์ของเวอร์ชันใน `apps/web/src/release.json` ไม่อ่านจาก `apps/desktop/package.json` เพราะเลขนั้นเปลี่ยนก่อนที่ release จะ publish
- deploy บน Vercel จาก `main` โดยตั้ง Root Directory เป็น `apps/web` ค่าที่เหลืออยู่ใน `vercel.json` และตั้ง `ENABLE_EXPERIMENTAL_COREPACK` เป็น `1` ให้ใช้ pnpm รุ่นเดียวกับ repo

## ผลที่ตามมา

- หลัง publish release ใหม่ ต้องแก้เลขและขนาดไฟล์ใน `release.json` ระหว่างที่ยังไม่แก้ ลิงก์ยังใช้ได้แต่เป็นเวอร์ชันก่อน
- ภาพใน `apps/web/public` ตัดมาจาก `docs/images` และหน้าเว็บเอง ต้องทำใหม่เมื่อหน้าตาเปลี่ยน
