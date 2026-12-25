# นำเข้า mock และหา mock ที่เก่าแล้ว

[English](../en/import.md) · **ไทย**

ถ้าทีมมีไฟล์ OpenAPI หรือ Postman Collection อยู่แล้ว Mockvia สร้าง mock จากไฟล์นั้นได้ และบอกได้ภายหลังว่า mock ไหนไม่ตรงแล้ว

## นำเข้า

1. เปิด **Mock ทั้งหมด** แล้วกด **นำเข้าจากไฟล์**
2. เลือกไฟล์หรือวาง URL อ่านได้ทั้ง OpenAPI 3.0 และ 3.1, Swagger 2.0 และ Postman Collection v2.1
3. เลือก endpoint ที่ต้องการแล้วกดนำเข้า

endpoint ที่มีอยู่แล้วจะถูกข้าม ถ้าเลือก **เขียนทับ** จะแทน response และ matcher ทั้งหมดของ endpoint นั้น body มาจากตัวอย่างในไฟล์ ถ้าไม่มีจะสร้างจาก schema ส่วนที่นำเข้าไม่ได้จะแสดงในหน้านั้น

ถ้าใช้ command line ให้ดูผลก่อนแล้วค่อยนำเข้า:

```sh
mockvia import openapi.yaml --dry-run
mockvia import openapi.yaml
```

## หา mock ที่เก่าแล้ว

mock เก่าคือ mock ที่ field ใน response ต่างจาก API แล้ว เช่น field หาย มีเพิ่ม หรือเปลี่ยนชนิด ไม่ได้เทียบค่าข้างใน

1. ในหน้า **ตั้งค่า** ใส่ไฟล์ OpenAPI ถ้าจะเทียบกับ API จริง ให้ใส่ URL ในหน้า **อัดจาก API จริง**
2. เปิด **ตรวจ mock เก่า** แล้วกด **เทียบกับ OpenAPI** หรือ **เทียบกับ API จริง**
3. ใน mock ที่ไม่ตรง ให้เพิ่ม field ที่ขาดหรือแทน response ทั้งตัว จะเห็นผลก่อนบันทึก

Mockvia ส่งแค่ `GET` ไป API จริง เพราะ method อื่นอาจเปลี่ยนข้อมูล ถ้าเป็นระบบทดสอบ อนุญาตเพิ่มได้ทีละ mock

## ตรวจใน CI

```sh
mockvia drift --openapi openapi.yaml
```

คืนค่า 0 เมื่อทุก mock ตรง 1 เมื่อมี mock ที่เก่าแล้ว และ 2 เมื่อตรวจอะไรไม่ได้เลย
