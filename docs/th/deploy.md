# เปิด server เดียวให้ทั้งทีม

[English](../en/deploy.md) · **ไทย**

เมื่อเปิด Mockvia บน server ทุกคนใช้ mock ชุดเดียวกันได้ ทั้งจากมือถือ, CI และเครื่องของคนที่ไม่ได้ลง Mockvia ส่วนการแก้ mock ยังทำบนเครื่องตัวเอง แล้วส่งขึ้น server ผ่าน git

**อย่าใส่ข้อมูลจริงใน mock** ใครที่เข้าถึง mock server ได้ก็อ่านคำตอบได้ และทุกคนที่มี token ของ control API อ่าน request log ได้ รวมถึงรหัสผ่านที่ส่งมา ให้ใช้ชื่อสมมติและบัญชีทดสอบ

## สิ่งที่ต้องมี

- server ที่เป็น Linux และมี Docker หรือมี Node.js 22.18 ขึ้นไป
- token ของ control API ยาวอย่างน้อย 16 ตัวอักษร ถ้าไม่มี Mockvia จะไม่เปิดให้เครื่องอื่นเข้า
- ถ้าจะใช้ HTTPS ต้องมีชื่อ host สองชื่อที่ชี้มาที่ server เช่น `mocks.example.com` สำหรับ mock และ `mocks-control.example.com` สำหรับ control API

Mockvia เปิดสอง port คือ 4000 สำหรับตอบ mock และ 4100 สำหรับ control API

## ลองในเครือข่ายของทีม

ตอนนี้ยังไม่มี image สำเร็จรูป จึงต้อง build จาก repo ที่ clone มา:

```sh
git clone https://github.com/patkam/mockvia.git
cd mockvia
docker build -t mockvia .
export MOCKVIA_TOKEN="$(openssl rand -hex 32)"
echo "$MOCKVIA_TOKEN"
docker run -p 4000:4000 -p 4100:4100 -e MOCKVIA_TOKEN -v "$PWD/examples/shop-demo:/project:ro" mockvia
```

ถ้าจะใช้ project ของตัวเอง ให้ mount ที่ `/project` แทนตัวอย่าง จากนั้นเครื่องอื่นเรียก `http://<server>:4000` ได้ วิธีนี้ข้อมูลที่ส่งไม่ถูกเข้ารหัส จึงใช้เฉพาะในเครือข่ายที่ไว้ใจ

## ใช้ HTTPS ด้วย Docker Compose

[`examples/deploy`](../../examples/deploy) มี `compose.yaml` ที่วาง [Caddy](https://caddyserver.com/docs/automatic-https) ไว้หน้า Mockvia เมื่อทั้งสองชื่อชี้มาที่ server และ port 80 กับ 443 เปิดออกอินเทอร์เน็ต Caddy จะขอใบรับรองให้เอง

1. เข้าโฟลเดอร์ด้วย `cd examples/deploy`
2. เขียนค่าลงไฟล์ชื่อ `.env` ในโฟลเดอร์นั้น และอย่าใส่ไฟล์นี้ใน git:

   ```sh
   MOCKVIA_TOKEN=<token>
   MOCKS_HOST=mocks.example.com
   CONTROL_HOST=mocks-control.example.com
   MOCKVIA_GIT_URL=https://github.com/acme/mocks.git
   ```

3. เริ่ม แล้วตรวจว่าตอบ:

   ```sh
   docker compose up -d --build
   curl https://mocks.example.com/cart
   ```

ถ้าไม่ใส่ `MOCKVIA_GIT_URL` จะใช้โฟลเดอร์ใน `PROJECT_FOLDER` หรือตัวอย่าง จากข้างนอกเข้าได้ผ่าน Caddy เท่านั้น

## หรือไม่ใช้ Docker

1. ติดตั้งคำสั่ง: `npm install --global @mockvia/cli`
2. วาง project ไว้ที่ `/srv/mocks` แล้วเขียนค่าลง `/etc/mockvia.env` และให้ root อ่านได้คนเดียว:

   ```sh
   MOCKVIA_TOKEN=<token>
   MOCKVIA_PUBLIC_URL=https://mocks.example.com
   ```

3. คัดลอก [`mockvia.service`](../../examples/deploy/mockvia.service) ไปที่ `/etc/systemd/system` แล้วเริ่ม:

   ```sh
   sudo chmod 600 /etc/mockvia.env
   sudo systemctl enable --now mockvia
   ```

4. ติดตั้ง Caddy แล้วใส่ข้อความนี้ใน `/etc/caddy/Caddyfile`:

   ```text
   mocks.example.com {
     reverse_proxy 127.0.0.1:4000
   }
   mocks-control.example.com {
     reverse_proxy 127.0.0.1:4100
   }
   ```

แบบนี้ Mockvia รับเฉพาะจากในเครื่อง server และ Caddy เป็นทางเข้าเดียว ถ้าใช้ reverse proxy ตัวอื่น ให้เปิด WebSocket สำหรับ mock ด้วย

## โหลด mock จาก git

เมื่อตั้ง `MOCKVIA_GIT_URL` server จะ clone project ตอนเริ่ม ถ้า project ไม่ได้อยู่บนสุดของ branch หลัก ให้ใส่ `MOCKVIA_GIT_BRANCH` และ `MOCKVIA_GIT_FOLDER` ถ้าเป็น repo ส่วนตัว ให้ใส่ access token ใน `MOCKVIA_GIT_TOKEN`

หลัง push ให้สั่ง server ดึงใหม่ เช่นจาก CI:

```sh
curl -X POST -H "Authorization: Bearer $MOCKVIA_TOKEN" https://mocks-control.example.com/__mockvia/reload
```

ถ้าไฟล์ใหม่มีที่ผิด คำตอบจะบอกว่าผิดตรงไหน และยังใช้ mock ชุดก่อนหน้าต่อ

## ค่าที่ควรรู้

| ตัวแปร                | ใช้เพื่อ                                                            |
| -------------------- | ---------------------------------------------------------------- |
| `MOCKVIA_CORS`       | ให้เฉพาะหน้าเว็บเหล่านี้เรียก mock ได้ เช่น `https://staging.example.com` |
| `MOCKVIA_MOCK_TOKEN` | ไม่รับการเรียก mock ที่ไม่มี token นี้ใน header `X-Mockvia-Token`         |
| `MOCKVIA_READ_ONLY`  | ไม่ให้ใครบังคับ response หรือเปลี่ยนข้อมูล เปิดด้วย `true`                  |
| `MOCKVIA_PUBLIC_URL` | ให้แอปแสดงที่อยู่ของ mock ถูกต้อง ไฟล์ compose ตั้งให้แล้ว                   |

ทุกตัวเลือกของ [`mockvia serve`](reference-cli.md#serve) มีตัวแปรแบบนี้ ถ้าตัวไหนไม่มีใน `compose.yaml` เช่น `MOCKVIA_READ_ONLY` ให้เพิ่มเอง หน้าเว็บส่ง token ตอนเปิด WebSocket ไม่ได้ ถ้าหน้าเว็บใช้ WebSocket จึงอย่าตั้ง `MOCKVIA_MOCK_TOKEN`

## เชื่อมต่อ

- **แอป:** ในหน้า **ตั้งค่า** กด **เชื่อมต่อ server ของทีม** แล้วใส่ `https://mocks-control.example.com` กับ token ดู[สิ่งที่ทำได้](reference-cli.md#ดู-server-ในแอป)
- **คำสั่ง:** ใส่ `--url https://mocks-control.example.com` และตั้ง token ใน `MOCKVIA_TOKEN`
- **แอปที่ทดสอบ:** ใช้ `https://mocks.example.com` เป็น API base URL
- **เทสต์ที่บังคับ response:** ให้แต่ละเทสต์มี [session ของตัวเอง](overrides-and-presets.md#run-เทสต์พร้อมกันด้วย-session) จะได้ไม่เปลี่ยนคำตอบของกันและกัน [Probevia](probevia.md#ใช้-server-ของทีม) 0.1.6 ขึ้นไปทำให้เอง

## อัปเดต

ถ้าใช้ Docker ให้สั่ง `git pull` ใน repo ที่ clone ไว้ แล้ว `docker compose up -d --build` อีกครั้ง ถ้าไม่ใช้ ให้สั่ง `npm install --global @mockvia/cli@latest` แล้ว `sudo systemctl restart mockvia` เมื่อเริ่มใหม่ override, session, log และข้อมูลที่จำไว้จะหายไป
