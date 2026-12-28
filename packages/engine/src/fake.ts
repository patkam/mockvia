import { createHash, randomInt } from "node:crypto";
import { Faker } from "@faker-js/faker";
import { faker as english } from "@faker-js/faker/locale/en";
import { faker as thai } from "@faker-js/faker/locale/th";
import {
  defaultFakeLocale,
  type FakeKind,
  type FakeLocale,
  type FakeSettings,
  type FakeValue,
} from "@mockvia/schema";
import type { RequestView } from "./request.js";
import thaiData from "./thai-data.json" with { type: "json" };

export type Fake = (wanted: FakeValue) => string | number;

type Makers = Record<Exclude<FakeKind, "number">, (faker: Faker) => string>;

const seededNow = new Date("2026-01-01T00:00:00.000Z");
const { first_name: thaiFirst, last_name: thaiLast } = thai.definitions.person;
const thaiFirstNames = [
  ...(thaiFirst.female as string[]),
  ...(thaiFirst.male as string[]),
];
const thaiLastNames = thaiLast.generic as string[];

const pick = (faker: Faker, items: readonly string[]) =>
  faker.helpers.arrayElement(items);

const common = {
  email: (faker: Faker) => faker.internet.exampleEmail().toLowerCase(),
  date: (faker: Faker) => faker.date.past().toISOString().slice(0, 10),
  uuid: (faker: Faker) => faker.string.uuid(),
};

const makers: Record<FakeLocale, Makers> = {
  th: {
    ...common,
    name: (faker) =>
      `${pick(faker, thaiFirstNames)} ${pick(faker, thaiLastNames)}`,
    phone: (faker) =>
      `0${pick(faker, ["6", "8", "9"])}${faker.helpers.replaceSymbols("#-###-####")}`,
    address: (faker) =>
      `${faker.number.int({ min: 1, max: 299 })}/${faker.number.int({ min: 1, max: 99 })} ${pick(faker, thaiData.roads)} ${pick(faker, thaiData.places)}`,
    company: (faker) =>
      `${pick(faker, thaiData.companies)}${pick(faker, thaiData.businesses)}`,
  },
  en: {
    ...common,
    name: (faker) => `${faker.person.firstName()} ${faker.person.lastName()}`,
    phone: (faker) =>
      `(${faker.number.int({ min: 201, max: 989 })}) ${faker.helpers.replaceSymbols("555-01##")}`,
    address: (faker) =>
      `${faker.location.streetAddress()}, ${faker.location.city()}, ${faker.location.state({ abbreviated: true })} ${faker.location.zipCode("#####")}`,
    company: (faker) => faker.company.name(),
  },
};

function seedOf(
  seed: number,
  { method, path, search, body }: RequestView,
): number[] {
  const text = "text" in body ? body.text : "";
  const hash = createHash("sha256")
    .update(JSON.stringify([seed, method, path, search, text]))
    .digest();
  return Array.from({ length: 8 }, (_, index) => hash.readUInt32LE(index * 4));
}

function fakerFor(request: RequestView, seed: number | undefined): Faker {
  const faker = new Faker({ locale: english.rawDefinitions });
  if (seed === undefined) {
    faker.seed(Array.from({ length: 4 }, () => randomInt(2 ** 32)));
  } else {
    faker.seed(seedOf(seed, request));
    faker.setDefaultRefDate(seededNow);
  }
  return faker;
}

export function fakeFor(
  request: RequestView,
  { locale = defaultFakeLocale, seed }: FakeSettings = {},
): Fake {
  let faker: Faker | undefined;
  return (wanted) => {
    faker ??= fakerFor(request, seed);
    return wanted.kind === "number"
      ? faker.number.int({ min: wanted.least, max: wanted.most })
      : makers[locale][wanted.kind](faker);
  };
}
