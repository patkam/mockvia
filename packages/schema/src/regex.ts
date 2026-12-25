import { RE2JS, RE2JSSyntaxException } from "re2js";

function explain(error: RE2JSSyntaxException): string {
  const part = error.input ?? "";
  if (/^\(\?<?[=!]/.test(part)) {
    return "ใช้ lookahead และ lookbehind ไม่ได้ เพราะ Mockvia ใช้ regex แบบ RE2 ลองแยกเป็นสอง matcher หรือสอง mock แทน";
  }
  if (/^\\[1-9]/.test(part)) {
    return `ใช้ backreference ${part} ไม่ได้ เพราะ Mockvia ใช้ regex แบบ RE2 ลองแยกเป็นสอง matcher หรือสอง mock แทน`;
  }
  return `regex ผิด: ${error.error}${part ? ` ตรง ${part}` : ""}`;
}

export function regexProblem(pattern: string): string | undefined {
  try {
    RE2JS.compile(pattern);
    return undefined;
  } catch (error) {
    if (error instanceof RE2JSSyntaxException) return explain(error);
    throw error;
  }
}
