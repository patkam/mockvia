# เขียน response

[English](../en/responses.md) · **ไทย**

mock หนึ่งตัวมีได้หลาย response แต่ละตัวมี status, header และ body ที่เป็น JSON หรือข้อความ Mockvia ใส่ `Content-Type` ให้เอง

## ใช้ค่าจาก request

พิมพ์ `{{` ใน body หรือ header เพื่อเลือกค่า:

| Template               | ได้ค่า                            |
| ---------------------- | ------------------------------- |
| `{{body.username}}`    | field ใน body แบบ JSON หรือ form |
| `{{body.items[0].id}}` | field ที่อยู่ในรายการ               |
| `{{query.page}}`       | query param                     |
| `{{params.id}}`        | ส่วนของ URL เช่น `:id`            |
| `{{headers.x-user}}`   | header ของ request              |
| `{{now}}`              | เวลาตอนนี้ แบบ ISO 8601           |
| `{{uuid}}`             | id สุ่มใหม่                        |

ถ้า template อยู่เต็มช่อง เช่น `"id": "{{params.id}}"` จะคงชนิดเดิมไว้ `/orders/42` จึงได้ตัวเลข `42` ถ้าอยู่กลางข้อความจะกลายเป็นข้อความ

ถ้าหาค่าไม่เจอ template จะว่าง ถ้าต้องการค่าสำรองให้เขียนหลังขีดตั้ง เช่น `{{query.page | 1}}` ถ้าต้องการตัวอักษร `{{` จริงๆ ให้เขียน `\{{`

## ตอบช้าหรือทำให้พัง

**หน่วงเวลา (ms)** รอก่อนตอบ ส่วน **ทำให้พัง** ในแท็บ **ตั้งค่า** ของ response เลือกได้ว่า:

- ไม่ตอบเลย จนครบ 120 วินาที
- ตัดการเชื่อมต่อ browser จะขึ้น network error
- ส่ง status โดยไม่มี body

## จำข้อมูลระหว่าง request

store ทำให้ mock ตัวหนึ่งเพิ่มข้อมูล แล้วอีกตัวอ่านได้ เช่นตะกร้าสินค้า สร้าง store ในหน้า **State** แล้วเลือกเป็น **Store ที่ใช้** ใน mock ทุกตัวที่ต้องใช้

response นี้เพิ่ม body ของ request ลงใน store ชื่อ `cart`:

```yaml
responses:
  added:
    status: 201
    state: { add: "{{body}}" }
    body: { count: "{{state.cart.count}}" }
```

response ใช้ `update`, `remove` หรือ `clear` กับรายการได้ด้วย ส่วน mock อื่นอ่าน store ได้แบบนี้:

| Template                    | ได้ค่า                          |
| --------------------------- | ----------------------------- |
| `{{state.cart}}`            | ทุกรายการ                      |
| `{{state.cart.count}}`      | จำนวนรายการ                   |
| `{{state.cart[params.id]}}` | รายการที่ key ตรงกับ `id` ใน URL |

matcher ถามได้ว่า store ว่างไหม หรือมี key นี้ไหม ข้อมูลใน store อยู่ใน memory กด **คืนค่าตั้งต้น** หรือเปิด project ใหม่ แล้วจะกลับไปเป็นค่าตั้งต้นจาก `state/<name>.json` ดูตะกร้าที่ใช้งานได้จริงใน [project ตัวอย่าง](../../examples/shop-demo)
