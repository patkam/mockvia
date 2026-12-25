# ติดตั้ง Mockvia

[English](../en/install.md) · **ไทย**

ตัวติดตั้งมีทุกอย่างที่แอปต้องใช้ ไม่ต้องลง Node.js เอง Mockvia ทำงานในเครื่องเท่านั้น ไม่มีบัญชีผู้ใช้ และไม่ส่งอะไรออกไป นอกจาก request ที่คุณตั้งให้ส่งต่อไป API จริง และไฟล์ OpenAPI ที่คุณให้โหลดจาก URL

## ดาวน์โหลด

เปิดหน้า [Releases](https://github.com/patkam/mockvia/releases) แล้วดาวน์โหลดไฟล์ที่ตรงกับเครื่อง ถ้าหน้านั้นยังว่าง แปลว่าเวอร์ชันแรกยังไม่ออก ระหว่างนี้ [build แอปจาก source](../../README.th.md#พัฒนา) ได้

| เครื่อง                                | ไฟล์                               |
| ------------------------------------ | --------------------------------- |
| Windows 10 หรือ 11 (x64)              | `Mockvia_<version>_x64_en-US.msi` |
| Mac ที่ใช้ Apple silicon, macOS 14 ขึ้นไป | `Mockvia_<version>_aarch64.dmg`   |
| Mac ที่ใช้ Intel, macOS 14 ขึ้นไป         | `Mockvia_<version>_x64.dmg`       |

ถ้าไม่แน่ใจว่าเป็น Mac แบบไหน ให้เปิดเมนู Apple แล้วเลือก About This Mac ชิปตระกูล M คือ Apple silicon

## ติดตั้งบน Windows

1. เปิดไฟล์ `.msi` ตัวติดตั้งยังไม่ได้ sign Windows จึงอาจขึ้นว่า "Windows protected your PC" ให้กด **More info** แล้วกด **Run anyway**
2. ทำตามขั้นตอนบนจอ Windows จะขอสิทธิ์ผู้ดูแลเครื่อง
3. เปิด Mockvia จากเมนู Start

แอปแสดงหน้าจอด้วย Microsoft WebView2 ซึ่งปกติมีอยู่แล้วใน Windows 10 และ 11 ถ้าไม่มี ตัวติดตั้งจะดาวน์โหลดให้ ขั้นนี้ต้องต่ออินเทอร์เน็ต

## ติดตั้งบน macOS

1. เปิดไฟล์ `.dmg` แล้วลาก Mockvia ไปที่ Applications
2. เปิด Mockvia แอปยังไม่ได้ผ่านการรับรอง (notarize) จาก Apple ครั้งแรก macOS จึงไม่ให้เปิด ให้ปิดข้อความนั้นไป
3. เปิด **System Settings > Privacy & Security** เลื่อนไปที่ Security แล้วกด **Open Anyway** ภายในหนึ่งชั่วโมงหลังจากที่ลองเปิดแอป
4. ใส่รหัสผ่านของเครื่อง หลังจากนี้เปิด Mockvia ได้เหมือนแอปทั่วไป

ทำแบบนี้เฉพาะกับไฟล์จากหน้า Releases ข้างบน ถ้าต้องการตรวจว่าไฟล์ที่ดาวน์โหลดมาครบถ้วน ให้เทียบ SHA-256 กับ `SHA256SUMS.txt` ในหน้าเดียวกัน

## ลองเปิดตัวอย่าง

ดาวน์โหลด `shop-demo.zip` จากหน้า Releases แล้วแตกไฟล์ จากนั้นใน Mockvia กด **เปิดโปรเจกต์ที่มีอยู่** แล้วเลือกโฟลเดอร์ `shop-demo`

## อัปเดตหรือถอดออก

แอปยังไม่อัปเดตเอง ถ้าจะอัปเดตให้ติดตั้งไฟล์ใหม่ทับตัวเดิม

ถ้าจะถอด Mockvia บน Windows ให้ไปที่ **Settings > Apps > Installed apps** ส่วนบน macOS ให้ปิด Mockvia แล้วย้ายจาก Applications ไปถังขยะ project ของคุณเป็นโฟลเดอร์ธรรมดา จึงยังอยู่ครบ

## ติดตั้งคำสั่ง mockvia

คำสั่ง `mockvia` มีไว้สำหรับ dev และ CI แอปไม่ต้องใช้คำสั่งนี้ ต้องมี Node.js 22.18 ขึ้นไป ดาวน์โหลด `mockvia-<version>.tgz` จากหน้า Releases แล้วสั่ง:

```sh
npm install --global ./mockvia-0.1.0.tgz
mockvia --help
```

ต่อไป: [เริ่มใช้](quick-start.md)
