const param = /^:[A-Za-z_]\w*$/;

export function urlPathProblem(path: string): string | undefined {
  if (!path.startsWith("/")) return "path ต้องขึ้นต้นด้วย / เช่น /orders/:id";
  if (/[?#]/.test(path)) {
    return "ใส่ได้เฉพาะ path ส่วน query ให้ใส่ใน matchers ช่อง query";
  }
  const segments = path.slice(1).split("/");
  if (segments.slice(0, -1).some((segment) => segment.includes("*"))) {
    return "ใช้ * ได้เฉพาะท้าย path เช่น /files/*";
  }
  const last = segments.at(-1) ?? "";
  if (last.includes("*") && last !== "*") {
    return "* ต้องอยู่ลำพังหลัง / เช่น /files/*";
  }
  const params = segments.filter((segment) => segment.startsWith(":"));
  const wrong = params.find((segment) => !param.test(segment));
  if (wrong !== undefined) {
    return `ชื่อ param "${wrong}" ใช้ไม่ได้ ต้องเป็นตัวอักษรอังกฤษ ตัวเลข หรือ _ เช่น :id`;
  }
  const repeated = params.find(
    (segment, index) => params.indexOf(segment) !== index,
  );
  return repeated && `มี param "${repeated}" ซ้ำกันใน path`;
}
