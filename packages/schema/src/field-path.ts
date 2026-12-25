export const anyItem = Symbol("anyItem");

export type PathStep = string | number | typeof anyItem;
export type FieldPath = readonly PathStep[];

const wholePath = /^([^.[\]]+|\[(\d+|\*)\])(\.[^.[\]]+|\[(\d+|\*)\])*$/;
const step = /\[(\d+|\*)\]|[^.[\]]+/g;

export function fieldPathProblem(path: string): string | undefined {
  return wholePath.test(path)
    ? undefined
    : "path ของ field ผิด ตัวอย่างที่ใช้ได้ user.name, items[0].id";
}

export function parseFieldPath(path: string): FieldPath {
  return [...path.matchAll(step)].map(([text, index]) => {
    if (index === undefined) return text;
    return index === "*" ? anyItem : Number(index);
  });
}
