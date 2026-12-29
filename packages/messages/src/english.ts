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
  'ต้องเป็นค่าเดียว, { regex: "..." }, { exists: true } หรือ { not: ... }':
    'Must be a single value, { regex: "..." }, { exists: true } or { not: ... }',
  'ต้องเป็นค่าเดียวหรือ { regex: "..." }':
    'Must be a single value or { regex: "..." }',
  'ต้องเป็น { regex: "..." } หรือ { not: { regex: "..." } }':
    'Must be { regex: "..." } or { not: { regex: "..." } }',
  "ต้องมีหนึ่งอย่างจาก query, header, body, text, all, any":
    "Must have exactly one of query, header, body, text, all, any",
  "ต้องมีหนึ่งอย่างจาก all, any": "Must have exactly one of all, any",
  "ต้องใส่ is ด้วย เช่น is: vip": "Also needs is, such as is: vip",
  "ใช้ได้กับ query, header และ body เท่านั้น":
    "Works only with query, header and body",
  "off และ note ใช้กับเงื่อนไข ไม่ใช่กับกลุ่ม":
    "off and note go on a condition, not on a group",
  "ใช้ตรงนี้ไม่ได้ เพราะซ้อนกลุ่มได้ไม่เกิน 2 ชั้น":
    "Cannot be used here, because groups can be nested only 2 levels deep",
  "ต้องมีอย่างน้อยหนึ่ง field": "Must have at least one field",
  "ต้องมีอย่างน้อยหนึ่งอย่างจาก empty, has, missing":
    "Must have at least one of empty, has, missing",
  "ต้องมี fields หรือ regex": "Must have fields or regex",
  "ต้องมีหนึ่งอย่างจาก body, close, fault":
    "Must have exactly one of body, close, fault",
  "ต้องอยู่ท้ายสุด เพราะหลังจากนี้จะไม่ส่งอะไรอีก":
    "Must come last, because nothing more is sent after it",
  "ใช้ได้เฉพาะ 1000-1003, 1007-1014 และ 3000-4999":
    "Use only 1000-1003, 1007-1014 and 3000-4999",
  "ยาวได้ไม่เกิน {0} ไบต์ ภาษาไทยใช้ตัวละ 3 ไบต์":
    "Can be at most {0} bytes long. A Thai letter takes 3 bytes",
  "ใช้ได้เฉพาะ mock ของ WebSocket ให้ใส่ websocket: {} ที่ mock นี้":
    "Works only in a WebSocket mock. Set websocket: {} on this mock",
  "mock ของ WebSocket ต้องใช้ method GET":
    "A WebSocket mock must use the method GET",
  "ใช้พร้อมกับ websocket ใน mock เดียวกันไม่ได้":
    "Cannot be used together with websocket in one mock",
  "mock ของ WebSocket ใช้ {0} ใน response ไม่ได้ ให้ใส่สิ่งที่จะส่งใน messages":
    "A WebSocket mock cannot use {0} in a response. Put what to send in messages",
  'matcher "{0}" ตรวจตอนเชื่อมต่อ จึงตรวจ body ไม่ได้ ให้ใช้ query หรือ headers':
    'The matcher "{0}" checks the connection, so it cannot check a body. Use query or headers',
  "mock ของ WebSocket": "WebSocket mock",
  'การเชื่อมต่อของ mock "{0}" ที่เปิดอยู่เลข':
    'open connection of the mock "{0}" with the number',
  "Mockvia ไม่มี mock ของ WebSocket ที่ {0} ให้สร้าง mock นี้หรือตรวจ URL":
    "Mockvia has no WebSocket mock at {0}. Create it, or check the URL",
  "mock ที่ {0} เป็น WebSocket ให้เชื่อมต่อด้วย ws:// ไม่ใช่ {1}":
    "The mock at {0} is a WebSocket. Connect with ws://, not {1}",
  "หน้าเว็บที่ {0} เชื่อมต่อ WebSocket ไม่ได้ ให้เพิ่มใน cors ของ mockvia.yaml":
    "The page at {0} cannot connect to the WebSocket. Add it to cors in mockvia.yaml",
  "ข้อความของ WebSocket ไม่มีเอกสารหรือคำตอบจริงให้เทียบ":
    "WebSocket messages have no document or real answer to compare with",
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
  "fake.number ต้องตามด้วยจำนวนเต็มน้อยสุดและมากสุด เช่น fake.number 1 100":
    "fake.number takes the smallest and largest whole number, such as fake.number 1 100",
  "$repeat ต้องคู่กับ item อย่างเดียว เช่น { $repeat: 20, item: { ... } }":
    "$repeat goes with item and nothing else, such as { $repeat: 20, item: { ... } }",
  "$repeat ต้องเป็นจำนวนเต็ม 0 ถึง {0} หรือ template เดียว เช่น {{query.limit | 20}}":
    "$repeat must be a whole number from 0 to {0}, or one template such as {{query.limit | 20}}",
  "ใช้ $repeat ใน body ที่เก็บเป็นข้อความไม่ได้ ถ้ามีเลขที่ยาวเกินไปให้ใส่เครื่องหมายคำพูดครอบ":
    "$repeat cannot be used in a body kept as text. If a number is too long, put it in quotes",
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
  เป็นค่าที่ห้ามไว้: "This value is not allowed",
  "ต้องไม่เป็น {0} แต่ได้ {1}": "Must not be {0}, but got {1}",
  "ต้องไม่ตรงกับ regex {0} แต่ได้ {1}": "Must not match the regex {0}, but got {1}",
  "มี param อื่น: {0}": "There are other params: {0}",
  "body ใหญ่เกินที่นำมาเทียบได้ เพิ่ม matchBodyBytes ใน mockvia.yaml ได้":
    "The body is too large to compare. You can raise matchBodyBytes in mockvia.yaml",
  "body ไม่ใช่ JSON หรือ form": "The body is not JSON or a form",
  "store มี {0} รายการ แต่ต้องว่าง": "The store has {0} items, but must be empty",
  "store ว่าง แต่ต้องมีรายการ": "The store is empty, but must have items",
  "ไม่มีรายการ {0} ใน store": "The store has no item {0}",
  "มีรายการ {0} ใน store แล้ว": "The store already has the item {0}",
  '$repeat ต้องเป็นจำนวนเต็มตั้งแต่ 0 แต่ได้ "{0}"':
    '$repeat must be a whole number of 0 or more, but got "{0}"',
  "$repeat สร้างได้ไม่เกิน {0} รายการต่อ response":
    "$repeat makes at most {0} items for each response",
  "template {0} ไม่มีค่า": "The template {0} has no value",
  "header {0} มีตัวอักษรที่ส่งใน header ไม่ได้ จึงเข้ารหัสแบบ URL ให้":
    "The header {0} has characters that cannot be sent, so they were URL encoded",
  'ไม่มีรายการ "{0}" ใน store "{1}" จึงไม่มีอะไรเปลี่ยน':
    'There is no item "{0}" in the store "{1}", so nothing changed',
  "เปลี่ยน {0} ใน mockvia.yaml": "change {0} in mockvia.yaml",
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
  "{0} เปลี่ยนแล้ว ให้หยุดและเริ่ม mock server ใหม่เพื่อใช้ port นี้":
    "The {0} setting changed. Stop and start the mock server to use it",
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
  " body ที่ {0} ": " the body field {0} ",
  "API จริงตอบ status {0} แต่ mock ตอบ {1}":
    "The real API answered with status {0}, but the mock answers with {1}",
  "API จริงตอบ status {0} แต่ mock ตอบ {1} ให้ตรวจ request ตัวอย่าง":
    "The real API answered with status {0}, but the mock answers with {1}. Check the sample request",
  "Mockvia ไม่รองรับ method นี้": "Mockvia does not support this method",
  "OpenAPI ไม่มี method {0} ที่ {1} แล้ว":
    "OpenAPI no longer has the method {0} at {1}",
  "OpenAPI ไม่มี path {0} แล้ว": "OpenAPI no longer has the path {0}",
  "OpenAPI ไม่มี response นี้ให้ใช้": "OpenAPI has no such response to use",
  "OpenAPI ไม่ได้ระบุ body ของ status {0}":
    "OpenAPI does not describe the body of status {0}",
  "OpenAPI ไม่ได้ระบุ status {0} ของ endpoint นี้":
    "OpenAPI does not describe status {0} of this endpoint",
  "OpenAPI ไม่ได้ระบุโครง JSON ของ status {0}":
    "OpenAPI does not describe the JSON of status {0}",
  "URL แบบ regex หรือ * เทียบกับ path ใน OpenAPI ไม่ได้":
    "A regex or * URL cannot be compared with the paths in OpenAPI",
  "mock นี้รับทุก method จึงไม่รู้ว่าจะส่งแบบไหน":
    "This mock takes any method, so there is no way to know which one to send",
  "mock นี้รับทุก method จึงไม่รู้ว่าจะเทียบกับตัวไหน":
    "This mock takes any method, so there is no way to know which one to compare with",
  "request นี้ไม่มี URL": "This request has no URL",
  'response "{0}" เป็น {1} และไม่มี example จึงยังไม่มี body':
    'The response "{0}" is {1} and has no example, so it has no body yet',
  "response นี้จำลองปัญหาเครือข่าย จึงไม่มี body ให้เทียบ":
    "This response simulates a network problem, so it has no body to compare",
  "คำตอบจาก API จริงใหญ่เกิน 2 MB":
    "The answer of the real API is larger than 2 MB",
  "คำตอบจาก API จริงไม่ใช่ข้อความ": "The answer of the real API is not text",
  "ต่อ API จริงไม่ได้ ({0})": "Could not reach the real API ({0})",
  "ต้องเป็น path เช่น /orders/101?page=1":
    "Must be a path, such as /orders/101?page=1",
  "ต้องเป็นไฟล์ หรือ URL ที่ไม่มีชื่อผู้ใช้และรหัสผ่าน":
    "Must be a file, or a URL without a user name and password",
  "พบค่าลับและแทนด้วย *** แล้ว: {0}":
    "Secrets were found and replaced with ***: {0}",
  "มี endpoint นี้ซ้ำในไฟล์ จึงใช้ตัวแรก":
    "The file has this endpoint more than once, so the first one is used",
  "อ่านส่วนที่อ้างด้วย $ref ไม่ได้: {0}":
    "A part that $ref points to could not be read: {0}",
  "อ่านไฟล์นี้ไม่ได้: {0}": "This file could not be read: {0}",
  "เติม field ให้ไม่ได้ เพราะ body ไม่ใช่ JSON ที่แก้ได้ ให้ใช้ response จริงแทน":
    "Fields could not be added, because the body is not JSON that can be edited. Use the real response instead",
  "เปิดไฟล์นี้ไม่ได้ ({0}) ให้ตรวจที่อยู่ของไฟล์หรือ URL":
    "This file could not be opened ({0}). Check the file path or URL",
  "เอกสารไม่ได้ระบุ response จึงสร้าง response 200 เปล่าให้":
    "The document describes no response, so an empty 200 response was made",
  "ให้ตั้งไฟล์หรือ URL ของ OpenAPI ก่อน": "Set the OpenAPI file or URL first",
  "ไฟล์นี้เป็น {0} ให้ใช้ไฟล์ OpenAPI หรือ Swagger":
    "This file is a {0}. Use an OpenAPI or Swagger file",
  "ไม่มี example ที่บันทึกไว้ จึงสร้าง response 200 เปล่าให้":
    "There is no saved example, so an empty 200 response was made",
  "ไม่มี matcher หรือ default ที่โยงมา จึงไม่รู้ว่าจะส่ง request แบบไหน":
    "No matcher or default leads here, so there is no way to know which request to send",
  'ไม่มี response "{0}" ใน mock "{1}"':
    'There is no response "{0}" in the mock "{1}"',
  "ไม่รู้ว่าจะส่ง{0}อะไร ให้ใส่ request ตัวอย่างก่อน":
    "There is no way to know what{0}to send. Add a sample request first",
  'ไม่ได้นำเข้า response "{0}" เพราะ status นี้ใช้ไม่ได้':
    'The response "{0}" was not imported, because its status cannot be used',
  "HAR ไม่มี body ของบางคำตอบ จึงยังไม่มี body ให้ export ใหม่พร้อมเนื้อหา":
    "The HAR has no body for some answers, so they have no body yet. Export it again with content",
  "browser ใช้คำตอบจาก cache ให้ปิด cache ใน DevTools แล้ว export ใหม่":
    "The browser used its cached answer. Turn off the cache in DevTools and export again",
  "request นี้ไม่ได้คำตอบ": "This request got no answer",
  "status {0} ใช้ไม่ได้": "The status {0} cannot be used",
  "ยังไม่รองรับ method {0}": "The method {0} is not supported",
  "ยังไม่รองรับ WebSocket": "WebSocket is not supported yet",
  "คำตอบไม่ใช่ข้อความ เช่นเป็นรูปหรือไฟล์":
    "The answer is not text, such as an image or a file",
  "คำตอบใหญ่เกิน 2 MB": "The answer is larger than 2 MB",
  "matcher เก็บค่าของ {0} จาก HAR ไว้ เพราะเป็นสิ่งที่แยกคำตอบ ถ้าเป็นรหัสจริงให้แก้ก่อนใส่ git":
    "A matcher keeps the value of {0} from the HAR, because it is what tells the answers apart. If it is a real password, change it before you commit",
  "request เหมือนกันแต่ได้คำตอบต่างกัน จึงยังไม่มี matcher ไป response {0}":
    "The same request got different answers, so no matcher leads to the response {0} yet",
  "ไม่ได้นำเข้า webhooks เพราะเป็น request ที่ API ส่งออกไปเอง":
    "Webhooks were not imported, because the API sends those requests itself",
  "ไม่ได้ส่ง {0} ไป API จริง เพราะอาจเปลี่ยนข้อมูลจริง เปิดได้ทีละ mock":
    "{0} was not sent to the real API, because it could change real data. You can allow it for each mock",
  "ต้องเป็น IP หรือชื่อเครื่อง ไม่มี http:// และ port เช่น 0.0.0.0":
    "Must be an IP address or a host name, without http:// and without a port, such as 0.0.0.0",
  "ต้องเป็น origin ตัวพิมพ์เล็ก ไม่มี path เช่น https://app.example.com":
    "Must be an origin in lower case, without a path, such as https://app.example.com",
  "ต้องเป็น true, false หรือรายการ origin เช่น [https://app.example.com]":
    "Must be true, false or a list of origins, such as [https://app.example.com]",
  "mock server นี้ต้องใช้ token ให้ส่งใน header X-Mockvia-Token":
    "This mock server needs a token. Send it in the X-Mockvia-Token header",
  "เปิดที่ host {0} ไม่ได้ เพราะไม่ใช่ที่อยู่ของเครื่องนี้ ให้ใช้ 0.0.0.0 เพื่อรับจากทุกเครื่อง หรือ 127.0.0.1 เพื่อใช้ในเครื่องนี้":
    "Cannot listen on host {0}, because it is not an address of this machine. Use 0.0.0.0 to accept every machine, or 127.0.0.1 to use it on this machine only",
  "แก้ server ของทีมจากแอปไม่ได้ ให้แก้ในโปรเจกต์บนเครื่องนี้ แล้ว push ผ่าน git":
    "The team server cannot be edited from the app. Edit the project on this computer and push it with git",
  "ต่อ server {0} ไม่ได้ ให้ตรวจ URL, network และว่า server ยังทำงานอยู่":
    "The server {0} could not be reached. Check the URL, the network, and that the server is running",
  "server {0} ไม่รับ token นี้ ให้ใส่ token ใหม่ในหน้าตั้งค่า":
    "The server {0} does not accept this token. Enter a new token in Settings",
  "server {0} เปิดให้ดูอย่างเดียว จึงเปลี่ยนอะไรไม่ได้":
    "The server {0} is read-only, so nothing can be changed",
  "ยังไม่ได้ต่อ server {0}": "Not connected to the server {0}",
  '"{0}" ต้องเป็นรายการ (collection) หรือ object (ข้อมูลเดี่ยว)':
    '"{0}" must be a list (a collection) or an object (single data)',
  '"{0}" เป็นข้อมูลเดี่ยว ต้องเป็นรายการที่มี object หนึ่งตัว':
    '"{0}" holds single data, so it must be a list with one object',
  "body ต้องเป็น JSON object": "The body must be a JSON object",
  "body ใหญ่เกินที่เก็บได้ เพิ่ม matchBodyBytes ใน mockvia.yaml ได้":
    "The body is too large to keep. You can raise matchBodyBytes in mockvia.yaml",
  'resource "{0}" และ "{1}" มี {2} เหมือนกัน ให้ตั้ง prefix ใน resources ให้ต่างกัน':
    'The resources "{0}" and "{1}" both have {2}. Give them different prefixes in resources',
  'resource "{0}" ไม่มี {1} {2}': 'The resource "{0}" has no {1} {2}',
  "response นี้ตอบจากข้อมูลใน resource ซึ่งเปลี่ยนได้ จึงไม่เทียบ":
    "This response answers from the data in a resource, which can change, so it is not compared",
  "ข้อมูลใน resource": "Resource data",
  'ต้องเป็น object ที่แต่ละ key เป็นชื่อ collection เช่น { "posts": [{ "id": 1 }] }':
    'Must be an object whose keys are collection names, such as { "posts": [{ "id": 1 }] }',
  "ต้องเป็น path เช่น /api ไม่มี / ปิดท้าย":
    "Must be a path such as /api, with no / at the end",
  'มี resource "{0}" แล้ว ใช้ชื่ออื่น':
    'There is already a resource "{0}". Use another name',
  'มีรายการที่ "{0}" เป็น {1} แล้วใน "{2}"':
    'There is already an item whose "{0}" is {1} in "{2}"',
  'ลบ mock นี้ไม่ได้ เพราะสร้างจาก resource "{0}" ให้ลบ resource แทน':
    'This mock cannot be deleted, because it comes from the resource "{0}". Delete the resource instead',
  'ลบ resource "{0}" ไม่ได้ เพราะ mock เหล่านี้ใช้อยู่: {1}':
    'The resource "{0}" cannot be deleted, because these mocks use it: {1}',
  'เขียนข้อมูลของ resource "{0}" กลับลงไฟล์ไม่ได้: {1}':
    'The data of the resource "{0}" could not be written back to its file: {1}',
  "เปิดไฟล์นี้ไม่ได้: {0}": "This file could not be opened: {0}",
  'ใช้ "{0}" เป็นชื่อ collection ไม่ได้ เพราะว่างหรือมี / : * อยู่ในชื่อ':
    '"{0}" cannot be a collection name, because it is empty or has / : * in it',
  "ใช้พร้อมกับ resource ไม่ได้ เพราะ resource เป็นตัวให้คำตอบ":
    "Cannot be used with resource, because the resource gives the answer",
  'ไม่พบไฟล์ข้อมูลของ resource "{0}" ให้สร้างไฟล์นี้ หรือลบ "{1}" ออกจาก resources ของ {2}':
    'The data file of the resource "{0}" was not found. Create it, or remove "{1}" from resources in {2}',
  'ไม่มี resource "{0}"': 'There is no resource "{0}"',
  'ไม่มี resource "{0}"{1} ให้สร้างไฟล์ {2}/{3}.json หรือแก้ชื่อ':
    'There is no resource "{0}".{1} Create the file {2}/{3}.json or fix the name',
  'ไม่มีรายการ "{0}" ใน "{1}"': 'There is no item "{0}" in "{1}"',
  "ให้ตั้งไฟล์หรือ URL ของ GraphQL schema ก่อน":
    "Set the file or URL of the GraphQL schema first",
  "mock นี้เป็น GraphQL ให้ตั้งไฟล์หรือ URL ของ GraphQL schema ก่อน":
    "This is a GraphQL mock. Set the file or URL of the GraphQL schema first",
  "GraphQL schema ไม่มี response นี้ให้ใช้":
    "The GraphQL schema has no response like this to use",
  "API จริงตอบ errors: {0} ให้ตรวจ query และ variables ตัวอย่าง":
    "The real API answered with errors: {0}. Check the sample query and variables",
  "Mockvia ไม่มี mock ของ GraphQL {0} ที่ {1} ให้สร้าง mock นี้หรือตรวจชื่อ operation":
    "Mockvia has no mock for the GraphQL {0} at {1}. Create it or check the operation name",
  "ไฟล์นี้ไม่ใช่ OpenAPI 3, Swagger 2.0, Postman Collection v2.1, HAR หรือ GraphQL schema ถ้ามาจาก Postman ให้ export ใหม่เป็น Collection v2.1 ถ้าเป็น db.json ของ json-server ให้เพิ่มในหน้า Resource":
    "This is not OpenAPI 3, Swagger 2.0, Postman Collection v2.1, HAR or a GraphQL schema. If it comes from Postman, export it again as Collection v2.1. If it is a db.json from json-server, add it on the Resource page",
  "ไฟล์นี้ไม่ใช่ GraphQL schema ให้ใช้ไฟล์ SDL หรือผล introspection":
    "This is not a GraphQL schema. Use an SDL file or an introspection result",
  "ต้องเป็นชื่อใน GraphQL เช่น GetUser": "Must be a GraphQL name, such as GetUser",
  "mock ของ GraphQL ใช้ resource ไม่ได้": "A GraphQL mock cannot use resource",
  "mock ของ GraphQL ต้องใช้ method POST ซึ่งรับ GET ให้ด้วย":
    "A GraphQL mock must use the method POST, which also accepts GET",
  "GraphQL schema ไม่มี {0} แล้ว": "The GraphQL schema no longer has {0}",
  "query ตัวอย่างไม่ตรงกับ GraphQL schema แล้ว: {0}":
    "The sample query no longer fits the GraphQL schema: {0}",
  "GraphQL schema ไม่มี {0} ถ้าเป็น alias ให้ใส่ query ตัวอย่างก่อน":
    "The GraphQL schema has no {0}. If it is an alias, add the sample query first",
  "GraphQL schema ไม่ได้ระบุคำตอบของ status {0}":
    "The GraphQL schema does not describe an answer with status {0}",
  "data ไม่มี field ที่ query ขอ: {0}":
    "data lacks fields that the query asks for: {0}",
  "ยังไม่รองรับ subscription ของ GraphQL":
    "GraphQL subscriptions are not supported yet",
  "ไม่มี type Query หรือ Mutation": "There is no Query or Mutation type",
  "อ่าน GraphQL schema นี้ไม่ได้: {0}": "This GraphQL schema could not be read: {0}",
  "client ส่งแค่ hash ของ query Mockvia จึงขอ query เต็มก่อน แล้ว client จะส่งมาใหม่เอง":
    "The client sent only the hash of its query, so Mockvia asked for the full query first. The client then sends it by itself",
  "query หรือ mutation": "query or mutation",
};
