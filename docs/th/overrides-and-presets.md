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

คำสั่งเหล่านี้สั่ง server ที่กำลังทำงาน ทั้งในแอปและที่เปิดด้วย `mockvia serve` override มีผลกับ server ทั้งตัว เทสต์ที่ใช้ override จึงต้อง run ทีละตัว ส่วนเทสต์ที่ใช้แค่ matcher run พร้อมกันได้
