# บังคับ response ด้วย override และ preset

[English](../en/overrides-and-presets.md) · **ไทย**

override ทำให้ mock ตอบ response เดียวกับทุก request โดยไม่ดู matcher ใช้ดูว่าหน้าเว็บรับมือกับ error อย่างไร โดยไม่ต้องเปลี่ยนข้อมูลที่ส่ง

## บังคับ response เดียว

1. เปิด **Mock ทั้งหมด** แล้วหา mock ที่ต้องการ
2. กด response ที่จะบังคับ request ถัดไปจะได้ response นั้นทันที ไม่ต้องเปิด server ใหม่
3. ถ้าจะเลิก ให้กด **ตาม matcher**

**เลิกบังคับทั้งหมด** ทำให้ทุก mock กลับไปใช้ matcher แถบด้านล่างบอกว่าบังคับอยู่กี่ mock override อยู่ใน memory ปิดแอปแล้วจึงหายไป

## บังคับหลายตัวพร้อมกัน

preset คือชุดของ override ที่ตั้งชื่อไว้ เช่น "ระบบล่ม"

1. เปิด **Preset** แล้วกด **สร้าง preset**
2. ตั้งชื่อ แล้วเลือก response ของแต่ละ mock ที่จะบังคับ
3. กด **ใช้** ส่วน mock ที่ไม่อยู่ใน preset จะกลับไปใช้ matcher

![preset สองชุด ชุดหนึ่งใช้อยู่](../images/th/presets.png)

ถ้าบังคับ response ด้วยมือไว้แล้ว กด **เก็บที่บังคับอยู่เป็น preset** ได้เลย

preset เก็บใน `mockvia.yaml` คนในทีมจึงได้ไปด้วย:

```yaml
name: shop-demo
presets:
  ระบบล่ม:
    post-orders: error-500
    get-cart: error-500
```

## สั่งจาก script หรือ CI

```sh
mockvia override post-orders slow
mockvia preset apply ระบบล่ม
mockvia reset
```

คำสั่งเหล่านี้สั่ง server ที่กำลังทำงาน ทั้งในแอปและที่เปิดด้วย `mockvia serve` เทสต์ที่ใช้แค่ matcher run พร้อมกันได้ ส่วนเทสต์ที่บังคับ response หรือใช้ state ต้องมี session ของตัวเอง ไม่อย่างนั้นต้อง run ทีละตัว

## run เทสต์พร้อมกันด้วย session

session มี override, preset, state และ coverage ของตัวเอง [Probevia](probevia.md#รันเทสต์พร้อมกัน) 0.1.6 ขึ้นไปทำให้แต่ละเทสต์เอง ถ้าใช้เครื่องมืออื่น ให้ตั้งชื่อไม่ซ้ำกันต่อเทสต์ แล้วส่งไปกับทุก request:

```sh
mockvia override post-orders error-500 --session test-1
curl -X POST http://127.0.0.1:4000/orders -H 'X-Mockvia-Session: test-1'
```

- หน้าเว็บที่เพิ่ม header ไม่ได้ ใช้ cookie ชื่อ `mockvia_session` แทน ถ้ามีทั้งสองอย่างจะใช้ header
- session ใหม่เริ่มจาก matcher และค่าตั้งต้น ไม่รับ override หรือข้อมูลจากค่ากลางมา
- request ที่ไม่มี session ใช้ override และข้อมูลจากค่ากลางเหมือนเดิม
- session ที่ไม่มี request 30 นาทีจะถูกลบ มีพร้อมกันได้ 500 ตัว เกินจากนั้นตัวที่ไม่ถูกใช้นานที่สุดจะถูกลบก่อน

หน้า **Session** ในแอปแสดงทุก session พร้อม override และข้อมูล กด **ดู request** เพื่อเปิด request log เฉพาะของ session นั้น

[project ตัวอย่าง](../../examples/shop-demo/tests/sessions.mjs) มีห้าเทสต์ที่บังคับ response ต่างกันในเวลาเดียวกัน เปิด project แล้วลองได้จาก repo ที่ clone มา:

```sh
node --test examples/shop-demo/tests/sessions.mjs
```
