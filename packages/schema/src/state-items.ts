export const defaultStateKey = "id";
export const defaultStateLimit = 1000;

export type StateItem = Record<string, unknown>;

export interface StateRules {
  key: string;
  limit: number;
}

export interface StateProblem {
  path: PropertyKey[];
  message: string;
}

export function isStateItem(value: unknown): value is StateItem {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function stateKeyOf(item: StateItem, key: string): string | undefined {
  const value = Object.hasOwn(item, key) ? item[key] : undefined;
  return typeof value === "number" || (typeof value === "string" && value)
    ? String(value)
    : undefined;
}

export function stateItemsProblems(
  items: unknown,
  { key, limit }: StateRules,
): StateProblem[] {
  if (!Array.isArray(items)) {
    return [{ path: [], message: `ต้องเป็นรายการ เช่น [{ "${key}": 1 }]` }];
  }
  if (items.length > limit) {
    return [
      {
        path: [],
        message: `มี ${items.length} รายการ เกินที่ตั้งไว้ ${limit} ให้ลดรายการหรือเพิ่ม limit ใน mockvia.yaml`,
      },
    ];
  }
  const seen = new Set<string>();
  return items.flatMap((item, index) => {
    const id = isStateItem(item) ? stateKeyOf(item, key) : undefined;
    if (id === undefined) {
      return [
        {
          path: [index],
          message: `รายการที่ ${index + 1} ต้องเป็น object ที่มี "${key}" เป็นข้อความหรือตัวเลข`,
        },
      ];
    }
    if (seen.has(id)) {
      return [
        {
          path: [index, key],
          message: `"${key}" เป็น ${id} ซ้ำกับรายการก่อนหน้า`,
        },
      ];
    }
    seen.add(id);
    return [];
  });
}
