# ADR 0008: ตัวติดตั้ง การออกเวอร์ชัน และเอกสาร

สถานะ: เสนอ 2026-12-25

## บริบท

QA ต้องติดตั้งแอปได้จากไฟล์เดียวโดยไม่ต้องลง Node และเริ่มใช้ได้จากเอกสารโดยไม่ต้องถามใคร

## การตัดสินใจ

### ตัวติดตั้ง

- `.msi` สำหรับ Windows x64 และ `.dmg` แยกสำหรับ Apple silicon กับ Intel สร้างบน runner ของแต่ละแบบ เพราะ Node ที่แนบต้องตรงกับเครื่อง
- ทุก pull request ที่แก้แอปติดตั้งจากไฟล์จริง เปิดโดยไม่มี Node ใน `PATH` ปิด แล้วถอดออก และตรวจว่าไม่มี process ค้าง บน Windows ยิง request จริงและลองถอดระหว่างที่แอปเปิดอยู่ด้วย
- แนบ license ของ Node, package ของ JavaScript และ crate ของ Rust ในโฟลเดอร์ `licenses` ของแอป
- ยังไม่ sign และไม่ notarize เอกสารติดตั้งจึงบอกวิธีเปิด และทุก release มี `SHA256SUMS.txt`

### ออกเวอร์ชัน

1. แก้ `version` ใน `apps/desktop/package.json`, `apps/engine-host/package.json`, `packages/cli/package.json` และ `apps/desktop/src-tauri/Cargo.toml` ให้ตรงกัน `pnpm lint` ตรวจให้
2. เขียน `docs/releases/<version>.md` แล้ว merge เข้า main
3. กด Run workflow ของ `release` บน main ได้ draft ใน GitHub Releases พร้อมตัวติดตั้ง, CLI, `shop-demo.zip` และ checksum
4. คนตรวจ draft แล้วกด Publish ถึงตอนนั้น GitHub จึงสร้าง tag

workflow ไม่ publish เอง และไม่แก้ release ที่ publish แล้ว CLI แจกเป็นไฟล์ `.tgz` ใน release จนกว่าจะตัดสินใจขึ้น npm

### เอกสาร

- อยู่ใน `docs/en` และ `docs/th` ชื่อไฟล์เดียวกัน `pnpm lint` ตรวจว่ามีครบสองภาษา โครงหน้าเหมือนกัน และลิงก์ไม่เสีย
- เทสต์ตรวจว่าหน้าอ้างอิงมีทุก key ของไฟล์ ทุกคำสั่งและตัวเลือก ทุก endpoint และทุก error code และตัวอย่าง YAML เปิดได้จริง
- หน้า Probevia บอกเฉพาะสิ่งที่ใช้ได้แล้ว แยกจากที่ยังไม่ได้ทำ

## ผลที่ตามมา

- ผู้ใช้เห็นคำเตือนของ Windows และ macOS ตอนเปิดครั้งแรก จนกว่าจะมีใบรับรอง
- แอปไม่อัปเดตเอง ต้องดาวน์โหลดไฟล์ใหม่
- CI ใช้ runner ที่มี Node อยู่ จึงพิสูจน์แค่ว่าแอปไม่ได้หา Node จาก `PATH` ยังต้องลองบนเครื่องที่ไม่มี Node จริง
