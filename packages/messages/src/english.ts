export const english: Readonly<Record<string, string>> = {
  "ใช้ได้เฉพาะ a-z, 0-9 และ - คั่นระหว่างคำ เช่น not-found":
    "Use only a-z, 0-9 and - between words, such as not-found",
  "path ของ field ผิด ตัวอย่างที่ใช้ได้ user.name, items[0].id":
    "The field path is wrong. Examples that work: user.name, items[0].id",
  "ใช้ชื่อนี้ไม่ได้ เพราะ Windows ห้ามใช้เป็นชื่อไฟล์":
    "This name cannot be used, because Windows does not allow it as a file name",
  'ต้องเป็น path เช่น /orders/:id หรือ { regex: "^/orders/\\\\d+$" }':
    'Must be a path such as /orders/:id or { regex: "^/orders/\\\\d+$" }',
  "ค่าของ header ใช้ภาษาไทยหรือขึ้นบรรทัดใหม่ไม่ได้":
    "A header value cannot have Thai letters or line breaks",
  "ชื่อ header ใช้ไม่ได้ เช่น X-Request-Id":
    "This header name cannot be used. Use a name such as X-Request-Id",
  'ต้องเป็นข้อความหรือรายการข้อความ ตัวเลขให้ครอบด้วย "..."':
    'Must be text or a list of texts. Put numbers inside "..."',
  "ต้องมีหนึ่งอย่างจาก add, update, remove, clear":
    "Must have exactly one of add, update, remove, clear",
  'ต้องเป็นค่าเดียว, { regex: "..." } หรือ { exists: true }':
    'Must be a single value, { regex: "..." } or { exists: true }',
  "ต้องมีอย่างน้อยหนึ่ง field": "Must have at least one field",
  "ต้องมีอย่างน้อยหนึ่งอย่างจาก empty, has, missing":
    "Must have at least one of empty, has, missing",
  "ต้องมี fields หรือ regex": "Must have fields or regex",
  "ที่มีคือ {0}": "Available: {0}",
  "ซึ่งยังไม่มี response เลย": "(it has no responses yet)",
  'ไม่มี response "{0}" ใน mock "{1}" {2}{3} ให้เพิ่ม response นี้หรือแก้ชื่อให้ตรง':
    'There is no response "{0}" in the mock "{1}". {2}{3} Add this response or fix the name',
  'มี matcher "{0}" แล้วใน mock นี้ ให้เปลี่ยนชื่อ':
    'This mock already has a matcher "{0}". Use another name',
  'matcher "{0}" ยังไม่โยงไป response จึงไม่ถูกใช้ ให้ใส่ response':
    'The matcher "{0}" is not wired to a response, so it is not used. Give it a response',
  'matcher "{0}" ไม่มีเงื่อนไข จึงไม่ถูกใช้ ให้ใส่ query หรือ body':
    'The matcher "{0}" has no conditions, so it is not used. Give it a query or body',
  'matcher "{0}" ไม่มีทางถูกใช้ เพราะ "{1}" ที่อยู่ก่อนกว้างกว่า ให้ย้ายขึ้นไปก่อน "{2}"':
    'The matcher "{0}" can never be used, because "{1}" comes first and is broader. Move it above "{2}"',
  'mock นี้ใช้ store "{0}" เท่านั้น': 'This mock uses only the store "{0}"',
  "ให้ใส่ state ที่ mock นี้ เช่น state: cart":
    "Set state on this mock, such as state: cart",
  "ใช้ store ไม่ได้เพราะ mock ไม่ได้ผูกกับ store {0}":
    "A store cannot be used here, because the mock has none. {0}",
  'template อ่าน store "{0}" ไม่ได้ {1}':
    'The template cannot read the store "{0}". {1}',
  "port และ controlPort เป็น {0} เหมือนกัน ให้เปลี่ยนตัวใดตัวหนึ่ง":
    "port and controlPort are both {0}. Change one of them",
  "ต้องเป็น object หรือ array ของ JSON": "Must be a JSON object or array",
  'ใช้ key "{0}" เป็นเงื่อนไขไม่ได้ เพราะว่างหรือมี . [ ] อยู่ในชื่อ':
    'The key "{0}" cannot be a condition, because it is empty or has . [ ] in it',
  "ต้องเป็น URL ที่ขึ้นต้นด้วย http:// หรือ https://":
    "Must be a URL that starts with http:// or https://",
  'id "{0}" ไม่ตรงกับชื่อไฟล์ {1} ให้เปลี่ยนชื่อไฟล์เป็น {2} หรือแก้ id':
    'The id "{0}" does not match the file name {1}. Rename the file to {2} or change the id',
  "JSON ผิดรูปแบบ: {0}": "The JSON is not valid: {0}",
  'ไม่มี store "{0}"{1} ให้สร้างไฟล์ {2}/{3}.json หรือเพิ่มใน state ของ {4}':
    'There is no store "{0}".{1} Create the file {2}/{3}.json or add it to state in {4}',
  'preset "{0}" ชี้ mock "{1}" ที่ไม่มีใน {2}/{3} ให้แก้ชื่อหรือลบบรรทัดนี้':
    'The preset "{0}" points to the mock "{1}", which is not in {2}/.{3} Fix the name or remove this line',
  "ไม่พบไฟล์นี้ ให้เลือกโฟลเดอร์ที่มี {0} หรือสร้าง project ใหม่":
    "This file was not found. Choose a folder that has {0} or create a new project",
  "ใช้ lookahead และ lookbehind ไม่ได้ เพราะ Mockvia ใช้ regex แบบ RE2 ลองแยกเป็นสอง matcher หรือสอง mock แทน":
    "Lookahead and lookbehind cannot be used, because Mockvia uses RE2 regular expressions. Try two matchers or two mocks instead",
  "ใช้ backreference {0} ไม่ได้ เพราะ Mockvia ใช้ regex แบบ RE2 ลองแยกเป็นสอง matcher หรือสอง mock แทน":
    "The backreference {0} cannot be used, because Mockvia uses RE2 regular expressions. Try two matchers or two mocks instead",
  "regex ผิด: {0}{1}": "The regular expression is wrong: {0}{1}",
  " ตรง {0}": " at {0}",
  'ต้องเป็นรายการ เช่น [{ "{0}": 1 }]': 'Must be a list, such as [{ "{0}": 1 }]',
  "มี {0} รายการ เกินที่ตั้งไว้ {1} ให้ลดรายการหรือเพิ่ม limit ใน mockvia.yaml":
    "There are {0} items, more than the limit of {1}. Remove some or raise limit in mockvia.yaml",
  'รายการที่ {0} ต้องเป็น object ที่มี "{1}" เป็นข้อความหรือตัวเลข':
    'Item {0} must be an object with text or a number in "{1}"',
  '"{0}" เป็น {1} ซ้ำกับรายการก่อนหน้า': 'An earlier item also has {1} in "{0}"',
  ' หมายถึง "{0}" ใช่ไหม': ' Did you mean "{0}"?',
  "ใช้ [*] ใน template ไม่ได้ ให้ใส่ลำดับ เช่น items[0].id":
    "[*] cannot be used in a template. Use a position, such as items[0].id",
  "ขาด ] ปิดท้าย key ของ state": "The state key has no closing ]",
  "ต้องระบุชื่อ store เช่น state.cart": "Name a store, such as state.cart",
  "หลังชื่อ store ใช้ได้แค่ .count หรือ [key] เช่น state.{0}[params.id]":
    "Only .count or [key] can follow the store name, such as state.{0}[params.id]",
  "{0} ใช้เดี่ยวๆ ไม่มีอะไรต่อท้าย": "{0} is used alone, with nothing after it",
  "ต้องระบุชื่อ เช่น {0}.id": "Give a name, such as {0}.id",
  'ไม่รู้จัก "{0}"{1} ใช้ได้คือ {2}': 'Unknown "{0}".{1} You can use {2}',
  "ไม่มีค่าสำรองหลัง | เช่น {{query.page | 1}}":
    "There is no fallback after |, such as {{query.page | 1}}",
  "ขาด }} ปิดท้าย ถ้าต้องการตัวอักษร {{ จริงให้เขียน {0}":
    "The closing }} is missing. To write {{ as text, use {0}",
  "template ผิด: {0}": "The template is wrong: {0}",
  "path ต้องขึ้นต้นด้วย / เช่น /orders/:id":
    "The path must start with /, such as /orders/:id",
  "ใส่ได้เฉพาะ path ส่วน query ให้ใส่ใน matchers ช่อง query":
    "Only the path goes here. Put the query in a matcher",
  "ใช้ * ได้เฉพาะท้าย path เช่น /files/*":
    "* can only be at the end of the path, such as /files/*",
  "* ต้องอยู่ลำพังหลัง / เช่น /files/*":
    "* must stand alone after /, such as /files/*",
  'ชื่อ param "{0}" ใช้ไม่ได้ ต้องเป็นตัวอักษรอังกฤษ ตัวเลข หรือ _ เช่น :id':
    'The param name "{0}" cannot be used. Use English letters, numbers or _, such as :id',
  'มี param "{0}" ซ้ำกันใน path': 'The path has the param "{0}" twice',
  ข้อความ: " text",
  ตัวเลข: " a number",
  จำนวนเต็ม: " a whole number",
  " true หรือ false": " true or false",
  "รายการ (ขึ้นต้นแต่ละข้อด้วย -)": " a list (start each item with -)",
  "ชุดของ field": " a set of fields",
  ' ใส่เครื่องหมายคำพูดครอบ เช่น "{0}"': '. Put it in quotes, such as "{0}"',
  "ต้องเป็น{0}{1}": "Must be{0}{1}",
  "ต้องเป็น {0}": "Must be {0}",
  ต้องไม่ว่าง: "Must not be empty",
  "ต้องไม่น้อยกว่า {0}": "Must be at least {0}",
  "ต้องไม่เกิน {0}": "Must be at most {0}",
  ค่านี้ใช้ไม่ได้: "This value cannot be used",
  'field "{0}" ใช้ตรงนี้ไม่ได้': 'The field "{0}" cannot be used here',
  'field "{0}" ไม่รู้จัก{1}': 'Unknown field "{0}".{1}',
  'ต้องมี field "{0}"': 'The field "{0}" is required',
  "ไฟล์นี้ใช้รูปแบบเวอร์ชัน {0} แต่ Mockvia ตัวนี้รองรับถึง {1} ให้อัปเดต Mockvia":
    "This file uses format version {0}, but this Mockvia supports up to {1}. Update Mockvia",
  "มี key นี้ซ้ำในชุดเดียวกัน ให้ลบหรือเปลี่ยนชื่อ":
    "This key appears twice in the same set. Remove or rename one",
  "ย่อหน้าด้วย tab ไม่ได้ ให้ใช้ช่องว่าง":
    "Tabs cannot be used for indentation. Use spaces",
  "YAML ผิดรูปแบบ: {0}": "The YAML is not valid: {0}",
  ตอนนี้ยังไม่มีเลย: "There are none yet",
  'ไม่มี {0} "{1}" {2}{3}': 'There is no {0} "{1}". {2}{3}',
  'response ใน mock "{0}" ชื่อ': 'response in the mock "{0}" named',
  "Mockvia ไม่มี mock ของ {0} {1} ให้สร้าง mock นี้หรือตรวจ method กับ URL":
    "Mockvia has no mock for {0} {1}. Create it, or check the method and URL",
  'mock "{0}" ไม่มี matcher ที่ตรงกับ request นี้ และไม่ได้ตั้ง default response':
    'No matcher of the mock "{0}" fits this request, and it has no default response',
  ค่าที่ถูกปิดบัง: "a hidden value",
  "ไม่มีใน request": "Not in the request",
  "ต้องไม่มี แต่ request ส่ง {0}": "Must be absent, but the request sent {0}",
  "{0} ไม่ตรงกับ regex {1}": "{0} does not match the regex {1}",
  ค่าไม่ตรง: "The value is different",
  "ต้องเป็น {0} แต่ได้ {1}": "Expected {0}, but got {1}",
  "มี param อื่น: {0}": "There are other params: {0}",
  "body ใหญ่เกินที่นำมาเทียบได้ เพิ่ม matchBodyBytes ใน mockvia.yaml ได้":
    "The body is too large to compare. You can raise matchBodyBytes in mockvia.yaml",
  "body ไม่ใช่ JSON หรือ form": "The body is not JSON or a form",
  "store มี {0} รายการ แต่ต้องว่าง": "The store has {0} items, but must be empty",
  "store ว่าง แต่ต้องมีรายการ": "The store is empty, but must have items",
  "ไม่มีรายการ {0} ใน store": "The store has no item {0}",
  "มีรายการ {0} ใน store แล้ว": "The store already has the item {0}",
  "template {0} ไม่มีค่า": "The template {0} has no value",
  "header {0} มีตัวอักษรที่ส่งใน header ไม่ได้ จึงเข้ารหัสแบบ URL ให้":
    "The header {0} has characters that cannot be sent, so they were URL encoded",
  'ไม่มีรายการ "{0}" ใน store "{1}" จึงไม่มีอะไรเปลี่ยน':
    'There is no item "{0}" in the store "{1}", so nothing changed',
  "เปลี่ยน port ใน mockvia.yaml": "change port in mockvia.yaml",
  "port {0} ถูกโปรแกรมอื่นใช้อยู่ ให้ปิดโปรแกรมนั้นหรือ{1}":
    "Another program is using port {0}. Close it or {1}",
  "ระบบไม่ให้ใช้ port {0} ให้{1} เช่น {2}":
    "The system does not allow port {0}. Please {1}, such as {2}",
  'เพิ่มลง store "{0}" ไม่ได้ เพราะรายการต้องเป็น JSON object':
    'Nothing was added to the store "{0}", because an item must be a JSON object',
  'เพิ่มลง store "{0}" ไม่ได้ เพราะ "{1}" ต้องเป็นข้อความหรือตัวเลข':
    'Nothing was added to the store "{0}", because "{1}" must be text or a number',
  'store "{0}" มีรายการที่ "{1}" เป็น {2} แล้ว ใช้ action update เพื่อแก้ หรือเพิ่ม matcher state: { has } เพื่อตอบแบบอื่น':
    'The store "{0}" already has an item with {2} in "{1}". Use the update action to change it, or add a matcher with state: { has } to answer differently',
  'store "{0}" เต็มแล้วที่ {1} รายการ ให้ reset store หรือเพิ่ม limit ใน mockvia.yaml':
    'The store "{0}" is full at {1} items. Reset it or raise limit in mockvia.yaml',
  'แก้รายการใน store "{0}" ไม่ได้ เพราะค่าใหม่ต้องเป็น JSON object':
    'The item in the store "{0}" was not changed, because the new value must be a JSON object',
  "อ่าน project ไม่ได้: {0}": "The project could not be read: {0}",
  "port เปลี่ยนแล้ว ให้หยุดและเริ่ม mock server ใหม่เพื่อใช้ port นี้":
    "The port changed. Stop and start the mock server to use it",
  'มี mock "{0}" แล้ว ใช้ชื่ออื่น': 'There is already a mock "{0}". Use another name',
  'มี preset "{0}" แล้ว ใช้ชื่ออื่น':
    'There is already a preset "{0}". Use another name',
  'มี store "{0}" แล้ว ใช้ชื่ออื่น':
    'There is already a store "{0}". Use another name',
  "มี project อยู่แล้วที่ {0} ใช้ชื่ออื่น หรือเปิด project นั้น":
    "There is already a project at {0}. Use another name, or open that project",
  'ลบ store "{0}" ไม่ได้ เพราะ mock เหล่านี้ใช้อยู่: {1}':
    'The store "{0}" cannot be deleted, because these mocks use it: {1}',
  "ให้ใส่ URL ของ API จริงก่อน": "Set the URL of the real API first",
  "เก็บค่าของ {0} ในไฟล์ .env ไม่ได้ เพราะมีเครื่องหมายคำพูดครบทุกแบบ":
    "The value of {0} cannot be kept in the .env file, because it has every kind of quote",
  "ใส่ได้แค่ที่อยู่กับ path เช่น https://api.example.com/v1 ส่วนค่าลับให้ใส่ใน headers":
    "Only the address and path go here, such as https://api.example.com/v1. Put secrets in headers",
  "ห้ามเขียนค่าลับในไฟล์นี้ ให้ใส่ค่าในไฟล์ .env แล้วอ้างด้วย ${ชื่อ} เช่น Bearer ${API_TOKEN}": `Do not write secrets in this file. Put the value in the .env file and refer to it as \${NAME}, such as Bearer \${API_TOKEN}`,
  "URL ของ API จริง {0} คือ mock server ตัวนี้เอง ให้ใส่ที่อยู่ของ API จริง":
    "The real API URL {0} is this mock server itself. Use the address of the real API",
  "ยังไม่มีค่าของ {0} ที่ต้องส่งไป API จริง ให้ใส่ในไฟล์ .env ของ project":
    "There is no value for {0}, which the real API needs. Put it in the project's .env file",
  "ส่งต่อไป {0} ไม่ได้ ({1}) ให้ตรวจ URL และการเชื่อมต่อกับ API จริง":
    "Could not forward to {0} ({1}). Check the URL and the connection to the real API",
  "API จริงตัดการเชื่อมต่อก่อนส่ง response ครบ":
    "The real API closed the connection before the response was complete",
};
