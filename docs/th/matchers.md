# เลือก response ด้วย matcher

[English](../en/matchers.md) · **ไทย**

เมื่อมี request เข้ามา Mockvia หา mock จาก method และ URL ก่อน แล้วตรวจ matcher ของ mock นั้นจากบนลงล่าง ตัวแรกที่เงื่อนไขตรงครบเป็นตัวเลือก response ถ้าไม่มีตัวไหนตรงจะใช้ **Default** และถ้าไม่ได้ตั้ง default ไว้จะตอบ 404 พร้อมรายชื่อ matcher ที่ลองแล้ว

## เทียบ URL

| แบบ      | ตัวอย่าง          | ตรงกับ                         |
| -------- | --------------- | ----------------------------- |
| path คงที่ | `/orders`       | `/orders` เท่านั้น               |
| มี param  | `/orders/:id`   | `/orders/42` โดย `id` คือ `42` |
| wildcard | `/files/*`      | ทุก path ใต้ `/files/`          |
| regex    | `^/orders/\d+$` | ต้องตรงทั้ง path                 |

ถ้าหลาย mock ตรงพร้อมกัน path คงที่มาก่อนแบบมี param ตามด้วย wildcard และ regex ถ้าเป็น regex ด้วยกัน ตัวที่ **ลำดับ** น้อยกว่ามาก่อน ส่วน query ไม่ได้อยู่ใน URL ตรงนี้ ให้ใส่ใน matcher

## เทียบ query

ในแท็บ **Params** เพิ่มหนึ่งแถวต่อ param ที่ต้องตรง param ที่ไม่ได้ใส่จะไม่นำมาคิด `name=xxx` จึงตรงกับ `?name=xxx&age=18` ด้วย เมนูของแต่ละแถวเลือกได้ว่าให้เป็น regex มีค่าอะไรก็ได้ หรือต้องไม่มี param นี้ ถ้าต้องการให้ query ตรงพอดี ให้ติ๊ก **ห้ามมี param อื่นนอกจากนี้**

## เทียบ body

ในแท็บ **Body** เลือกวิธีเทียบ:

- **JSON**: วางเฉพาะ field ที่สนใจ field อื่นใน body จริงไม่นำมาคิด
- **Fields**: หนึ่งแถวต่อ field เช่น `user.name`, `items[0].id` หรือ `items[*].id` ที่หมายถึงรายการไหนก็ได้
- **Form**: แบบเดียวกัน สำหรับ `x-www-form-urlencoded`
- **Regex**: regex เดียว เทียบกับ body ทั้งก้อนที่เป็นข้อความ

ตัวเลขและ boolean เทียบเป็นข้อความ `18` จึงเท่ากับ `"18"` ส่วน field ที่ไม่มีใน request ถือว่าไม่ตรง body ที่ใหญ่กว่า 1 MB จะไม่ตรงกับเงื่อนไข body ใดเลย เปลี่ยนขนาดได้ที่ `matchBodyBytes` ใน `mockvia.yaml`

## รวมหลายเงื่อนไข

ทุกเงื่อนไขใน matcher เดียวต้องตรงครบ ถ้าต้องการแบบ "อันนี้หรืออันนั้น" ให้สร้าง matcher สองตัวแล้วโยงไป response เดียวกัน

matcher นี้ต้องมีทั้ง query param และ field ใน body:

```yaml
matchers:
  - id: name-and-vip
    query: { name: xxx }
    body: { fields: { type: vip } }
    response: vip
```

## เขียน regex

regex ต้องตรงทั้งค่า ถ้าต้องการตรงแค่บางส่วนให้ใส่ `.*` คร่อมไว้ Mockvia ใช้ RE2 เพื่อไม่ให้ regex ทำให้ server ค้าง จึงใช้ lookahead และ backreference ไม่ได้ ถ้า regex ใช้ไม่ได้แอปจะบอก

## เรียงลำดับให้ถูก

วาง matcher ที่เงื่อนไขแคบไว้เหนือตัวที่กว้าง ถ้า `name=xxx` อยู่เหนือ `name=xxx` กับ `age=18` ตัวที่สองจะไม่มีวันถูกเลือก และแอปจะเตือน ลากที่จับของ matcher เพื่อย้ายลำดับ

## ดูว่า matcher ไม่ตรงเพราะอะไร

พิมพ์ request ในช่อง **ทดสอบ** แล้วดู matcher แต่ละตัวที่ถูกตรวจและเงื่อนไขที่ไม่ผ่าน กด **วาง cURL** เพื่อเติมจากคำสั่งที่คัดลอกมาจาก DevTools ของ browser ได้ ถ้าใช้ command line ให้ใช้ [`mockvia match`](reference-cli.md#match)
