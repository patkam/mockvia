# Mockvia

[English](README.md) · **ไทย**

Mockvia ให้ QA ตั้ง mock API ได้เองโดยไม่เขียนโค้ด: ระบุ URL, เพิ่มเงื่อนไขของ query หรือ body, เพิ่ม response แล้วโยงแต่ละเงื่อนไขไปหา response ที่จะตอบ เป็นแอปตระกูลเดียวกับ [Probevia](https://github.com/patkam/probevia)

![mock ของ login ที่มี matcher สองตัวโยงไป response สองตัว](docs/images/th/mock.png)

## ติดตั้ง

ดาวน์โหลดตัวติดตั้งของ Windows หรือ macOS จาก [Releases](https://github.com/patkam/mockvia/releases) มีทุกอย่างที่แอปต้องใช้อยู่แล้ว ตัวติดตั้งยังไม่ได้ sign ดูวิธีเปิดได้ใน [หน้าติดตั้ง](docs/th/install.md)

จากนั้นทำตาม [เริ่มใช้](docs/th/quick-start.md) เพื่อ mock หน้า login ส่วนหน้าอื่นอยู่ใน [เอกสาร](docs/th/README.md)

## แอป

สร้างหรือเปิด project กดเริ่ม แล้วตั้งแอปที่ทดสอบให้เรียก `http://127.0.0.1:4000` ในแอปทำสิ่งเหล่านี้ได้:

- เขียน matcher เป็น query params, headers และ body แบบ JSON หรือวางคำสั่ง cURL
- โยงแต่ละ matcher ไปหา response และลากเพื่อเปลี่ยนว่าตัวไหนถูกตรวจก่อน
- ใส่ request แล้วดูว่าได้ response ไหน และ matcher อื่นไม่ตรงเพราะอะไร ก่อนบันทึก
- บังคับ response เดียวด้วยคลิกเดียว หรือหลายตัวพร้อมกันด้วย preset
- ดูทุก request ที่เข้ามา และเปลี่ยนเป็น mock หรือ matcher ได้
- แก้รายการที่ mock จำไว้ระหว่าง request
- ส่งต่อ request ที่ไม่มี mock ไป API จริง และอัดคำตอบเป็น mock
- mock query และ mutation ของ GraphQL แยกทีละตัว ตอบตาม variables ได้
- mock WebSocket: ส่งข้อความตามลำดับ ตอบข้อความที่ได้รับ ส่งเองด้วยมือ หรือตัดการเชื่อมต่อ
- นำเข้า mock จาก OpenAPI 3, Swagger 2.0, GraphQL schema, Postman Collection v2.1 หรือไฟล์ HAR จาก DevTools
- เปลี่ยนไฟล์ `db.json` เป็น API ที่เพิ่ม แก้ ลบ กรอง และแบ่งหน้าได้ แบบ json-server
- ใส่ชื่อ ที่อยู่ และรายการที่ดูเหมือนของจริงใน response ทั้งภาษาไทยและอังกฤษ และได้ค่าเดิมทุกครั้งที่ run ได้
- หา mock ที่ไม่ตรงกับ OpenAPI, GraphQL schema หรือ API จริงแล้ว และแก้จากตรงนั้น
- ให้ Claude ดู สร้าง และแก้ mock บนเครื่องของคุณ
- ต่อกับ server ที่ใช้ร่วมกันทั้งทีม

แอปมีภาษาไทยและอังกฤษ ทำงานในเครื่องของคุณ ไม่มีบัญชีผู้ใช้และไม่มี telemetry

## Command line และ control API

ติดตั้งคำสั่งด้วย `npm install --global @mockvia/cli` แล้ว `mockvia serve` จะเปิด server ตัวเดียวกันโดยไม่ใช้แอป เช่นใน CI และคำสั่งอื่นใช้สั่ง server ระหว่างที่ทำงานอยู่:

```sh
mockvia serve examples/shop-demo
mockvia match POST '/users/search?name=xxx'
mockvia preset apply ระบบล่ม
mockvia drift examples/shop-demo
```

`mockvia mcp` ให้ [Claude](docs/th/claude.md) ดู สร้าง และแก้ mock ได้ เครื่องมือเทสต์ทำแบบเดียวกับคำสั่งเหล่านี้ผ่าน HTTP ได้ ดู [คำสั่ง mockvia](docs/th/reference-cli.md), [control API](docs/th/reference-control-api.md) และ [ไฟล์ของ project](docs/th/reference-files.md) ถ้าจะเปิด server เดียวให้ทั้งทีม ทั้งแบบใช้และไม่ใช้ Docker ดู [คู่มือ deploy](docs/th/deploy.md)

ถ้าอยากเห็น mock ในหน้าเว็บ ให้รัน `node examples/shop-demo/web/serve.mjs` คู่กับ `mockvia serve examples/shop-demo` แล้วเปิด `http://127.0.0.1:5173/login?api=http://127.0.0.1:4000` และ login ด้วย `user` กับ `1234` จากหน้านั้น รายการสินค้ามาจาก mock ของ GraphQL และสถานะคำสั่งซื้อเปลี่ยนผ่าน WebSocket ส่วน `node --test examples/shop-demo/tests/sessions.mjs` รันห้าเทสต์พร้อมกันกับ mock ชุดเดียวกัน

## พัฒนา

ต้องมี Node.js 22.18 ขึ้นไป และ pnpm

```sh
pnpm install
pnpm build
pnpm test
```

ถ้าจะใช้คำสั่ง mockvia จาก repo ใน shell แบบ POSIX:

```sh
alias mockvia="node $PWD/packages/cli/dist/main.js"
```

ถ้าจะรันแอปต้องมี [Rust และสิ่งที่ Tauri ต้องใช้](https://v2.tauri.app/start/prerequisites/) ด้วย คำสั่งที่สองสร้างตัวติดตั้งของเครื่องที่ใช้อยู่:

```sh
pnpm tauri dev
pnpm tauri build
```

กติกาการทำงานอยู่ใน [AGENTS.md](AGENTS.md) การตัดสินใจอยู่ใน [docs/adr](docs/adr) และวิธีออกเวอร์ชันอยู่ใน [ADR 0008](docs/adr/0008-installers-and-docs.md)

## License

[MIT](LICENSE)
