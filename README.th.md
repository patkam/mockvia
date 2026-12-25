# Mockvia

[English](README.md) · **ไทย**

Mockvia จะให้ QA ตั้ง mock API ได้เองโดยไม่เขียนโค้ด: ระบุ URL, เพิ่มเงื่อนไขของ query หรือ body, เพิ่ม response แล้วโยงแต่ละเงื่อนไขไปหา response ที่จะตอบ เป็นแอปตระกูลเดียวกับ [Probevia](https://github.com/patkam/probevia)

ยังอยู่ช่วงเริ่มต้น: ตอนนี้ใช้ได้เฉพาะไฟล์ของ project และ mock server ยังไม่มีแอปและยังไม่มี CLI

## ไฟล์ของ project

project คือโฟลเดอร์ที่มี `mockvia.yaml` และ `routes/` ซึ่งเก็บหนึ่งไฟล์ต่อ mock ดูตัวอย่างเต็มใน [examples/shop-demo](examples/shop-demo)

`packages/schema` อ่าน ตรวจ และบันทึกไฟล์เหล่านี้ และตอน build เขียน JSON Schema ไว้ใน `packages/schema/dist` ข้อความ error เป็นภาษาไทยและชี้ไฟล์กับบรรทัด

server โหลดไฟล์เหล่านี้ใหม่เองเมื่อไฟล์เปลี่ยน response ใส่ค่าจาก request ได้ เช่น `{{body.name}}`, `{{params.id}}` และ `{{query.page | 1}}` และจำรายการไว้ใน store ที่เริ่มจาก `state/<name>.json` ได้ รายละเอียดอยู่ใน [ADR 0003](docs/adr/0003-mock-server.md)

## ลอง server

หลัง `pnpm install` และ `pnpm build` ใน shell แบบ POSIX:

```sh
node --input-type=module -e '
import { startProject } from "./packages/engine/dist/index.js";
const { url } = await startProject("examples/shop-demo");
console.log(url);
'
```

```sh
curl -X POST 'http://127.0.0.1:4000/users/search?name=xxx'
```

## พัฒนา

ต้องมี Node.js 22.18 ขึ้นไป และ pnpm

```sh
pnpm install
pnpm build
pnpm test
```

กติกาการทำงานอยู่ใน [AGENTS.md](AGENTS.md) และการตัดสินใจอยู่ใน [docs/adr](docs/adr)

## License

[MIT](LICENSE)
