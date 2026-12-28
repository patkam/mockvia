export const fakeLocales = ["th", "en"] as const;
export type FakeLocale = (typeof fakeLocales)[number];
export const defaultFakeLocale: FakeLocale = "th";

export const fakeKinds = [
  "name",
  "email",
  "phone",
  "address",
  "company",
  "number",
  "date",
  "uuid",
] as const;
export type FakeKind = (typeof fakeKinds)[number];

export type FakeValue =
  | { kind: Exclude<FakeKind, "number"> }
  | { kind: "number"; least: number; most: number };

export const defaultFakeNumbers = { least: 1, most: 100 };
