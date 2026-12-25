# Mockvia

[English](README.md) · **ไทย**

Mockvia ให้ QA ตั้ง mock API ได้เองโดยไม่เขียนโค้ด: ระบุ URL, เพิ่มเงื่อนไขของ query หรือ body, เพิ่ม response แล้วโยงแต่ละเงื่อนไขไปหา response ที่จะตอบ เป็นแอปตระกูลเดียวกับ [Probevia](https://github.com/patkam/probevia)

ยังอยู่ช่วงเริ่มต้น: แอปเดสก์ท็อปและ mock server ใช้ได้เมื่อ build จาก source ยังไม่มีตัวติดตั้ง และ CLI ยังไม่ขึ้น npm

## แอป

สร้างหรือเปิด project กดเริ่ม แล้วตั้งแอปที่ทดสอบให้เรียก `http://127.0.0.1:4000` ในแอปทำสิ่งเหล่านี้ได้:

- เขียน matcher เป็น query params, headers และ body แบบ JSON หรือวางคำสั่ง cURL
- โยงแต่ละ matcher ไปหา response และลากเพื่อเปลี่ยนว่าตัวไหนถูกตรวจก่อน
- ใส่ request แล้วดูว่าได้ response ไหน และ matcher อื่นไม่ตรงเพราะอะไร ก่อนบันทึก
- บังคับ response เดียวด้วยคลิกเดียว หรือหลายตัวพร้อมกันด้วย preset
- ดูทุก request ที่เข้ามา และเปลี่ยนเป็น mock หรือ matcher ได้
- แก้รายการที่ mock จำไว้ระหว่าง request
- ส่งต่อ request ที่ไม่มี mock ไป API จริง และอัดคำตอบเป็น mock
- นำเข้า mock จาก OpenAPI 3, Swagger 2.0 หรือ Postman Collection v2.1
- หา mock ที่ไม่ตรงกับ OpenAPI หรือ API จริงแล้ว และแก้จากตรงนั้น

แอปมีภาษาไทยและอังกฤษ ถ้าจะรันจาก source ต้องมี [Rust และสิ่งที่ Tauri ต้องใช้](https://v2.tauri.app/start/prerequisites/) เพิ่มจากเครื่องมือในหัวข้อพัฒนา:

```sh
pnpm install
pnpm tauri dev
```

รายละเอียดอยู่ใน [ADR 0004](docs/adr/0004-desktop-app.md)

## ไฟล์ของ project

project คือโฟลเดอร์ที่มี `mockvia.yaml` และ `routes/` ซึ่งเก็บหนึ่งไฟล์ต่อ mock ดูตัวอย่างเต็มใน [examples/shop-demo](examples/shop-demo)

`packages/schema` อ่าน ตรวจ และบันทึกไฟล์เหล่านี้ และตอน build เขียน JSON Schema ไว้ใน `packages/schema/dist` ข้อความ error เป็นภาษาไทยและชี้ไฟล์กับบรรทัด

server โหลดไฟล์เหล่านี้ใหม่เองเมื่อไฟล์เปลี่ยน response ใส่ค่าจาก request ได้ เช่น `{{body.name}}`, `{{params.id}}` และ `{{query.page | 1}}` และจำรายการไว้ใน store ที่เริ่มจาก `state/<name>.json` ได้ รายละเอียดอยู่ใน [ADR 0003](docs/adr/0003-mock-server.md)

## ใช้ API จริงกับส่วนที่เหลือ

ตั้ง target ใน `mockvia.yaml` หรือในหน้าอัดจาก API จริงของแอป request ที่ไม่มี mock จะไปที่นั่น:

```yaml
proxy:
  target: https://api.example.com/v1
  headers: { Authorization: "Bearer ${API_TOKEN}" }
  record: [/api/*]
```

ค่าอย่าง `${API_TOKEN}` มาจากไฟล์ `.env` ใน project หรือ environment variable ที่ขึ้นต้นด้วย `MOCKVIA_` อย่าเอา `.env` เข้า git แอปเพิ่มชื่อไฟล์ใน `.gitignore` ให้เมื่อเป็นคนเขียนไฟล์นี้ ระหว่างอัด คำตอบจะรอในหน้าอัดจาก API จริงจนกว่าจะตรวจและบันทึก และค่าของชื่ออย่าง `password` และ `token` ถูกแทนด้วย `***` ให้ใช้กับ API ทดสอบ เพราะเมื่อใส่ `headers` แล้ว หน้าเว็บใดก็ตามที่เปิดบนเครื่องเรียก API จริงผ่าน mock server ได้ รายละเอียดอยู่ใน [ADR 0005](docs/adr/0005-proxy-and-record.md)

## หา mock ที่เก่าแล้ว

ตั้งไฟล์หรือ URL ของ OpenAPI ในหน้าตั้งค่า หรือเป็น `openapi:` ใน `mockvia.yaml` แล้วเทียบในหน้าตรวจ mock เก่า หรือหลัง `pnpm build` ใช้:

```sh
node packages/cli/dist/main.js drift examples/shop-demo
```

คำสั่งบอกชื่อ mock และ field ที่ต่าง และคืนค่า 0 เมื่อตรงทั้งหมด, 1 เมื่อมี mock ที่เก่าแล้ว และ 2 เมื่อตรวจไม่ได้ `--openapi <ไฟล์หรือ URL>` ใช้ spec อื่น ส่วน `--live` เทียบกับ `proxy.target` ซึ่งส่งเฉพาะ `GET` ไป API จริง เว้นแต่ mock นั้นเปิดไว้ ผลเก็บใน `.mockvia/` ซึ่งไม่เข้า git และไม่มีค่าจากคำตอบ รายละเอียดอยู่ใน [ADR 0006](docs/adr/0006-import-and-drift.md)

## ใช้จาก command line

`mockvia serve` เปิด server ตัวเดียวกันโดยไม่ใช้แอป เช่น ใน CI หลัง `pnpm install` และ `pnpm build` ใน shell แบบ POSIX:

```sh
alias mockvia="node $PWD/packages/cli/dist/main.js"
mockvia serve examples/shop-demo
```

กด Ctrl+C เพื่อหยุดและปิด port ระหว่างที่คำสั่งนี้หรือแอปทำงานอยู่ สั่งจากอีก shell ได้:

```sh
mockvia match POST '/users/search?name=xxx'
mockvia override post-orders slow
mockvia preset apply ระบบล่ม
mockvia reset
mockvia state reset
mockvia import openapi.yaml --dry-run
```

`match` บอกว่า request จะได้ response ไหน และ matcher อื่นไม่ตรงเพราะอะไร โดยไม่ส่งจริง คำสั่งคืนค่า 0 เมื่อสำเร็จ, 1 เมื่อคำตอบคือไม่ เช่น ไม่มี response ที่ตรง และ 2 เมื่อทำไม่สำเร็จ ดูตัวเลือกด้วย `mockvia <คำสั่ง> --help`

## Control API

เครื่องมือทดสอบทำแบบเดียวกันผ่าน HTTP ได้ที่ `http://127.0.0.1:4100/__mockvia`: อ่าน mock และ request log, บังคับ response, ใช้ preset, แก้ state และดูว่าแต่ละเส้นถูกใช้กี่ครั้ง รายการทั้งหมดเป็นเอกสาร OpenAPI ที่ `/__mockvia/openapi.json` API นี้ตอบเฉพาะโปรแกรมบนเครื่องเดียวกัน ไม่ตอบหน้าเว็บ ใน repo นี้มี client แบบมี type ที่ `packages/control-client` ส่วน port คือ `controlPort` ใน `mockvia.yaml` รายละเอียดอยู่ใน [ADR 0007](docs/adr/0007-control-api-and-cli.md)

ถ้าอยากเห็น mock ในหน้าเว็บ ให้รัน `node examples/shop-demo/web/serve.mjs` คู่กับ `mockvia serve examples/shop-demo` แล้วเปิด `http://127.0.0.1:5173/login?api=http://127.0.0.1:4000` เข้าสู่ระบบด้วย `user` และ `1234`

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
