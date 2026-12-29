import type { Fix, ResponseDrift } from "@mockvia/drift";
import type {
  CoverageReport,
  LogEntry,
  Reply,
  SessionInfo,
} from "@mockvia/engine";
import type { ImportPreview, SavedImport } from "@mockvia/importers";
import {
  fakeSettingsSchema,
  headerNameSchema,
  headerText,
  idSchema,
  type MockFile,
  messageSchema,
  mockFileSchema,
  nonEmptyString,
  openApiSourceSchema,
  projectFileSchema,
  proxySchema,
  resourceSettingsSchema,
  type StateItem,
} from "@mockvia/schema";
import { z } from "zod";
import { type DriftFailure, driftScheduleSchema } from "./drift-schedule.js";
import type {
  OpenedProject,
  Recorded,
  ReloadedRemote,
  SavedMock,
  SavedRecords,
  TriedUrl,
} from "./project.js";
import { readServerUrl } from "./remote.js";

const path = nonEmptyString;
const editedMock = z.custom<MockFile>(
  (value) => value !== null && typeof value === "object",
);
const overrides = z.record(idSchema, idSchema);
const port = projectFileSchema.shape.port;
const against = z.enum(["openapi", "live"]);
const resourcePrefix = resourceSettingsSchema.shape.prefix.unwrap().nullable();
const recordChoices = {
  path,
  merge: z.array(z.string()),
  keepSecrets: z.array(z.string()),
};

export const methodParams = {
  "engine.info": z.strictObject({}),
  "mcp.setup": z.strictObject({
    path,
    client: z.enum(["claude-desktop", "claude-code"]),
    isReadOnly: z.boolean(),
  }),
  "project.create": z.strictObject({
    location: nonEmptyString,
    name: nonEmptyString.regex(/^[^\\/:*?"<>|]+$/),
    port,
  }),
  "project.read": z.strictObject({ path }),
  "project.close": z.strictObject({ path }),
  "project.update": z.strictObject({
    path,
    changes: projectFileSchema
      .pick({
        name: true,
        port: true,
        controlPort: true,
        cors: true,
        matchHeader: true,
      })
      .partial()
      .extend({
        openapi: openApiSourceSchema.nullable().optional(),
        graphql: openApiSourceSchema.nullable().optional(),
        fake: fakeSettingsSchema.nullable().optional(),
      }),
  }),
  "remote.open": z.strictObject({
    path: nonEmptyString.refine((url) => readServerUrl(url) === url),
    token: nonEmptyString.nullable(),
  }),
  "remote.reload": z.strictObject({ path }),
  "server.start": z.strictObject({ path }),
  "server.stop": z.strictObject({ path }),
  "mock.save": z.strictObject({
    path,
    mock: editedMock,
    base: editedMock.nullable(),
  }),
  "mock.delete": z.strictObject({ path, id: idSchema }),
  "mock.test": z.strictObject({
    path,
    mock: editedMock,
    previousId: idSchema.nullable(),
    request: z.strictObject({
      websocket: z.enum(["connect", "message"]).optional(),
      method: nonEmptyString,
      url: z.string(),
      headers: z.record(z.string(), z.string()),
      body: z.string(),
    }),
  }),
  "url.try": z.strictObject({
    url: mockFileSchema.shape.url,
    sample: z.string(),
  }),
  "override.set": z.strictObject({
    path,
    mock: idSchema,
    response: idSchema.nullable(),
  }),
  "override.reset": z.strictObject({ path }),
  "preset.save": z.strictObject({
    path,
    name: nonEmptyString,
    previousName: nonEmptyString.nullable(),
    overrides,
  }),
  "preset.delete": z.strictObject({ path, name: nonEmptyString }),
  "preset.apply": z.strictObject({ path, name: nonEmptyString }),
  "socket.send": z.strictObject({
    path,
    mock: idSchema,
    connection: z.int().nullable(),
    message: z.union([z.strictObject({ response: idSchema }), messageSchema]),
  }),
  "log.read": z.strictObject({ path }),
  "log.clear": z.strictObject({ path }),
  "log.export": z.strictObject({ path, to: nonEmptyString }),
  "coverage.read": z.strictObject({ path }),
  "coverage.start": z.strictObject({ path }),
  "state.read": z.strictObject({
    path,
    name: nonEmptyString,
    session: nonEmptyString.optional(),
  }),
  "state.write": z.strictObject({
    path,
    name: nonEmptyString,
    items: z.json(),
  }),
  "state.reset": z.strictObject({ path, name: nonEmptyString.optional() }),
  "state.counts": z.strictObject({ path }),
  "sessions.read": z.strictObject({ path }),
  "sessions.end": z.strictObject({ path, name: nonEmptyString }),
  "proxy.save": z.strictObject({
    path,
    changes: proxySchema.pick({ target: true, record: true }).partial(),
  }),
  "proxy.remove": z.strictObject({ path }),
  "proxy.saveHeader": z.strictObject({
    path,
    name: headerNameSchema,
    value: nonEmptyString.regex(headerText),
  }),
  "proxy.removeHeader": z.strictObject({ path, name: headerNameSchema }),
  "record.start": z.strictObject({ path }),
  "record.stop": z.strictObject({ path }),
  "record.read": z.strictObject(recordChoices),
  "record.save": z.strictObject({
    ...recordChoices,
    keys: z.array(z.string()).min(1),
  }),
  "record.drop": z.strictObject({
    path,
    merge: recordChoices.merge,
    keys: z.array(z.string()).min(1),
  }),
  "import.read": z.strictObject({
    path,
    location: nonEmptyString,
    usesBasePath: z.boolean().optional(),
    har: z
      .strictObject({
        hosts: z.array(z.string()).optional(),
        paths: z.array(z.string()).optional(),
        mergesIds: z.boolean().optional(),
      })
      .optional(),
    graphql: z.strictObject({ url: nonEmptyString.optional() }).optional(),
  }),
  "import.save": z.strictObject({ path, mocks: z.array(editedMock).min(1) }),
  "drift.read": z.strictObject({ path }),
  "drift.check": z.strictObject({ path, against, mock: idSchema.optional() }),
  "drift.schedule": z.strictObject({
    path,
    settings: driftScheduleSchema.nullable(),
  }),
  "drift.failures": z.strictObject({ path }),
  "drift.propose": z.strictObject({
    path,
    mock: idSchema,
    response: idSchema,
    against,
    way: z.enum(["fill", "replace"]),
    keepSecrets: z.boolean(),
  }),
  "store.create": z.strictObject({ path, name: idSchema }),
  "store.saveSeed": z.strictObject({ path, name: idSchema, seed: z.json() }),
  "store.delete": z.strictObject({ path, name: idSchema }),
  "resource.create": z.strictObject({
    path,
    name: idSchema,
    prefix: resourcePrefix,
    from: nonEmptyString.nullable(),
  }),
  "resource.update": z.strictObject({
    path,
    name: idSchema,
    changes: resourceSettingsSchema.extend({
      prefix: resourcePrefix.optional(),
    }),
  }),
  "resource.saveSeed": z.strictObject({ path, name: idSchema }),
  "resource.delete": z.strictObject({ path, name: idSchema }),
} as const;

export type Method = keyof typeof methodParams;
export type ParamsOf<Name extends Method> = z.infer<
  (typeof methodParams)[Name]
>;

export interface MethodResults extends Record<Method, unknown> {
  "engine.info": { version: string };
  "mcp.setup": { text: string };
  "project.create": OpenedProject;
  "project.read": OpenedProject;
  "project.close": null;
  "project.update": null;
  "remote.open": OpenedProject;
  "remote.reload": ReloadedRemote;
  "server.start": null;
  "server.stop": null;
  "mock.save": SavedMock;
  "mock.delete": SavedMock;
  "mock.test": Reply;
  "url.try": TriedUrl;
  "override.set": null;
  "override.reset": null;
  "preset.save": null;
  "preset.delete": null;
  "preset.apply": null;
  "socket.send": number[];
  "log.read": LogEntry[];
  "log.clear": null;
  "log.export": null;
  "coverage.read": CoverageReport;
  "coverage.start": null;
  "state.read": StateItem[];
  "state.write": null;
  "state.reset": null;
  "state.counts": Record<string, number>;
  "sessions.read": SessionInfo[];
  "sessions.end": null;
  "proxy.save": null;
  "proxy.remove": null;
  "proxy.saveHeader": null;
  "proxy.removeHeader": null;
  "record.start": null;
  "record.stop": null;
  "record.read": Recorded;
  "record.save": SavedRecords;
  "record.drop": null;
  "import.read": ImportPreview;
  "import.save": SavedImport;
  "drift.read": ResponseDrift[];
  "drift.check": ResponseDrift[];
  "drift.schedule": null;
  "drift.failures": DriftFailure[];
  "drift.propose": Fix;
  "store.create": null;
  "store.saveSeed": null;
  "store.delete": null;
  "resource.create": null;
  "resource.update": SavedMock;
  "resource.saveSeed": null;
  "resource.delete": SavedMock;
}

export type MethodHandlers = {
  [Name in Method]: (params: ParamsOf<Name>) => Promise<MethodResults[Name]>;
};

export function isMethod(name: string): name is Method {
  return Object.hasOwn(methodParams, name);
}
