# Mock API แบบ GraphQL

[English](../en/graphql.md) · **ไทย**

API แบบ GraphQL ตอบทุกอย่างที่ URL เดียว แยก mock ด้วย method กับ URL จึงไม่พอ ใน Mockvia แต่ละ query หรือ mutation มี mock ของตัวเอง มี matcher, response และ override แยกกัน แม้อยู่ที่ URL เดียวกัน

## เริ่มจาก schema

1. เปิด **Mock ทั้งหมด** แล้วกด **นำเข้าจากไฟล์**
2. เลือก schema แบบ SDL (เช่น `schema.graphql`) หรือไฟล์ JSON ที่ได้จาก introspection query
3. ตรวจ URL ที่รับ GraphQL ค่าเริ่มต้นคือ `/graphql`
4. เลือก query และ mutation ที่ต้องการแล้วกดนำเข้า

ทุก query และ mutation จะได้ response ที่ชนิดข้อมูลตรงกับ schema พร้อม query ตัวอย่างไว้ทดสอบ ถ้าใช้ command line:

```sh
mockvia import schema.graphql --graphql-url /api/graphql
```

## หรือสร้างเอง

1. เปิด **Mock ทั้งหมด** แล้วกด **GraphQL mock ใหม่**
2. ใส่ **ชื่อ operation** เช่น `GetUser` ใน `query GetUser { ... }`
3. เขียน response โดยใส่คำตอบไว้ใต้ `data`

ถ้าไม่รู้ชื่อที่แอปส่งมา ให้ใส่ **Field ชั้นบนสุด** แทน เช่น `user` ใน `query { user { id } }` mock ที่นำเข้ามาก็ใช้วิธีนี้ Mockvia ลอง mock ที่มีชื่อก่อน ตามด้วยตัวที่มี field แล้วจึงเป็นตัวที่ไม่ใส่ทั้งคู่ ซึ่งตอบทุก operation ที่ URL นั้น

อีกวิธีคือใช้แอปที่จะทดสอบก่อน แล้วเปิด **Request log** ซึ่งแสดง request ตามชื่อ operation และสร้าง mock จากตรงนั้น [การอัด](record.md) และ[ไฟล์ HAR](import.md#นำเข้าไฟล์-har) ก็แยก request ตาม operation ให้เช่นกัน

## ตอบตาม variables

เพิ่ม matcher แล้วใส่ใน **Variables** เป็น JSON หรือเป็น field เช่น `id` และ `input.items[*].sku` ใช้ได้ทุกอย่างที่มีใน [matcher](matchers.md) ทั้ง regex, กลุ่มเงื่อนไข, header และ store

```yaml
schemaVersion: 2
id: get-user
method: POST
url: /graphql
graphql: { type: query, operation: GetUser }
default: ok
responses:
  ok:
    body:
      { data: { user: { id: "{{body.variables.id}}", name: "{{fake.name}}" } } }
  denied:
    body:
      data: null
      errors:
        [{ message: not signed in, extensions: { code: UNAUTHENTICATED } }]
matchers:
  - id: blocked
    body: { fields: { variables.id: "9" } }
    response: denied
```

ในไฟล์ ตัวแปรคือ field ของ body ที่ขึ้นต้นด้วย `variables.` และใช้ `{{body.variables.id}}` เพื่อใส่ค่านั้นใน response

## ตอบเป็น error

error ของ GraphQL มักมากับ status 200 และรายการ `errors` กด **เพิ่ม response** แล้วเลือกแบบสำเร็จรูปได้: error, data พร้อม errors หรือยังไม่เข้าสู่ระบบ การหน่วงเวลาและทำให้การเชื่อมต่อเสียใช้ได้เหมือน [response ทั่วไป](responses.md)

## คืนเฉพาะที่ query ขอ

เขียนครบทุก field ครั้งเดียว Mockvia จะคืนเฉพาะที่แต่ละ query ขอ รองรับ alias, fragment, `@skip` และ `@include` และใส่ `__typename` ให้ถ้าเขียนไว้ ถ้า response ไม่มี field ที่ query ขอ จะส่งคำตอบไปโดยไม่มี field นั้น แล้วบอกในช่องทดสอบและ request log ว่าขาดอะไร

Mockvia ไม่ตรวจ request กับ schema query ที่ API จริงจะปฏิเสธจึงยังได้คำตอบ

## หา mock ที่เก่าแล้ว

ใส่ **GraphQL schema** ในหน้า **ตั้งค่า** หรือเลือกได้ทันทีหลังนำเข้า แล้วกด **เทียบกับ GraphQL schema** ในหน้า **ตรวจ mock เก่า** จะเห็น query ที่หายไป และ field ที่ถูกลบ เพิ่ม หรือเปลี่ยนชนิด ดู [หา mock ที่เก่าแล้ว](import.md#หา-mock-ที่เก่าแล้ว)

mock ที่ใช้ชื่อ operation ต้องมี query ตัวอย่าง เพราะ schema ไม่รู้ชื่อที่แอปตั้งเอง เขียนได้ในช่องทดสอบแล้วกด **เก็บเป็น query ตัวอย่าง**

## รับอะไรได้บ้าง

- `POST` ที่ body เป็น JSON และ `GET` ที่มี `query`, `operationName` และ `variables` ใน URL
- query ที่ส่งมาเป็น hash ครั้งแรก Mockvia จะขอ query เต็ม เหมือน server จริง
- ยังไม่รองรับ subscription และหลาย operation ใน request เดียว (batching)

ลองกับ Apollo Client 4.3 แล้ว client อื่นที่ใช้รูปแบบเดียวกันควรใช้ได้ แต่ยังไม่ได้ลอง
