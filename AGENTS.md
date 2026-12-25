# แนวทางการพัฒนา Mockvia

- ทำงานในเครื่องเท่านั้น ไม่มีบัญชีผู้ใช้ ไม่มี telemetry และ server ฟัง `127.0.0.1` โดยค่าเริ่มต้น
- `packages/schema` เป็นแหล่งเดียวของรูปแบบไฟล์ อ่านและบันทึก project ผ่าน `@mockvia/schema/project-folder` เท่านั้น
- `@mockvia/schema` ต้องใช้ใน browser ได้ โค้ดที่ใช้ Node อยู่ใน `@mockvia/schema/project-folder`
- matcher engine อยู่ใน `packages/engine` ตัวเดียว server, Test panel, CLI และ control API เรียกตัวนี้
- regex ของผู้ใช้ผ่าน RE2 (`re2js`) เสมอ ห้ามใช้ `RegExp` ของ JavaScript กับค่าที่ผู้ใช้เขียน
- หน้าแอปคุยกับ engine ผ่าน `packages/protocol` เท่านั้น และไม่ตัดสินผล matcher เอง
- ข้อความของหน้าแอปอยู่ใน `apps/desktop/src/i18n` ทั้งไทยและอังกฤษ ข้อความใหม่จาก schema หรือ engine ต้องเพิ่มคำแปลใน `packages/messages`
- ข้อความที่ผู้ใช้เห็นเป็นภาษาไทยก่อน error ของไฟล์ต้องชี้บรรทัดและบอกวิธีแก้
- ห้ามเขียน comment ในโค้ดและไฟล์ตั้งค่า ให้ชื่อและการทดสอบอธิบายเจตนาแทน ยกเว้น directive ที่เครื่องมือต้องใช้
- ทุกการแก้พฤติกรรมต้องมีเทสต์ coverage ของแต่ละ package ต้องไม่ต่ำกว่า 95%
- package ที่ยังว่างไม่มี script `test` ให้เพิ่มพร้อมโค้ดแรกของ package นั้น
- ไม่อ้างว่าทดสอบบนระบบที่ยังไม่ได้ลองจริง
- `README.md` กับ `README.th.md` และหน้าใน `docs/en` กับ `docs/th` ต้องมีเนื้อหาเดียวกัน แก้พร้อมกันทั้งสองภาษา

## คำสั่งตรวจสอบ

```sh
pnpm lint
pnpm build
pnpm typecheck
pnpm test
```
