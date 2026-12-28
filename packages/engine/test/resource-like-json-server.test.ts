import type { AddressInfo } from "node:net";
import jsonServer from "json-server";
import { afterAll, beforeEach, expect, test } from "vitest";
import { type MockServer, startServer } from "../src/index.js";
import { engineOf, resource } from "./project.js";

const sample = {
  posts: [
    { id: 1, title: "json-server", author: "typicode" },
    { id: 2, title: "Mock API", author: "somchai", views: 25 },
    { id: 3, title: "mock data", author: "typicode", views: 9 },
    { id: 4, title: "Draft", author: null, views: 100, meta: { lang: "th" } },
    { id: 5, title: "Zebra", views: 30, meta: { lang: "en", tags: ["a"] } },
    ...Array.from({ length: 20 }, (_, index) => ({
      id: index + 6,
      title: `Post ${index + 6}`,
      author: index % 2 === 0 ? "even" : "odd",
      views: index * 7,
    })),
  ],
  comments: [
    { id: 1, body: "some comment", postId: 1 },
    { id: 2, body: "another", postId: 1 },
    { id: 3, body: "on two", postId: 2 },
  ],
  profile: { name: "typicode" },
};

const close: (() => Promise<unknown>)[] = [];
let mockvia: MockServer;
let ours = "";
let theirs = "";

async function openJsonServer(): Promise<string> {
  const app = jsonServer.create();
  app.use(jsonServer.router(structuredClone(sample)));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  close.push(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function closeAll() {
  await Promise.all(close.splice(0).map((run) => run()));
}

afterAll(closeAll);

beforeEach(async () => {
  await closeAll();
  theirs = await openJsonServer();
  const engine = engineOf([], {}, [], [resource(structuredClone(sample))]);
  mockvia = await startServer(engine, 0);
  close.push(mockvia.close);
  ours = mockvia.url;
});

type Sent = [method: string, path: string, body?: unknown];

async function answerOf(base: string, [method, path, body]: Sent) {
  const response = await fetch(`${base}${path}`, {
    method,
    ...(body !== undefined && {
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  const plain = (name: string) =>
    response.headers.get(name)?.replaceAll(base, "") || null;
  return {
    status: response.status,
    body: await response.json(),
    total: plain("x-total-count"),
    link: plain("link"),
    location: plain("location"),
  };
}

async function expectSame(sent: Sent) {
  const [mine, reference] = await Promise.all([
    answerOf(ours, sent),
    answerOf(theirs, sent),
  ]);
  expect({ sent, ...mine }).toEqual({ sent, ...reference });
}

const reads = [
  "/posts",
  "/posts/1",
  "/posts/99",
  "/posts/abc",
  "/profile",
  "/comments",
  "/posts?author=typicode",
  "/posts?author=typicode&author=somchai",
  "/posts?author=typicode&title=mock%20data",
  "/posts?id=1&id=3",
  "/posts?views=25",
  "/posts?meta.lang=th",
  "/posts?meta.lang=en&meta.lang=th",
  "/posts?nothing=1",
  "/posts?_=123",
  "/posts?views_gte=25",
  "/posts?views_gte=25&views_lte=60",
  "/posts?views_lte=9",
  "/posts?id_ne=1",
  "/posts?id_ne=1&id_ne=2",
  "/posts?author_ne=typicode",
  "/posts?title_like=mock",
  "/posts?title_like=%5Ejson",
  "/posts?title_like=post%20(6|7)$",
  "/posts?title_like=draft&title_like=zebra",
  "/posts?meta.lang_like=T",
  "/posts?q=mock",
  "/posts?q=TH",
  "/posts?q=",
  "/posts?q=nowhere",
  "/comments?q=another",
  "/posts?_sort=views",
  "/posts?_sort=views&_order=desc",
  "/posts?_sort=views&_order=DESC",
  "/posts?_sort=author,views&_order=asc,desc",
  "/posts?_sort=author,views&_order=desc,asc",
  "/posts?_sort=title",
  "/posts?_sort=meta.lang",
  "/posts?_sort=nothing",
  "/posts?_page=1",
  "/posts?_page=2",
  "/posts?_page=3",
  "/posts?_page=4",
  "/posts?_page=1&_limit=5",
  "/posts?_page=3&_limit=5",
  "/posts?_page=5&_limit=5&author=odd",
  "/posts?_page=2&_limit=3&author=typicode&author=odd&_sort=id&_order=desc",
  "/posts?_page=1&_limit=100",
  "/posts?_limit=3",
  "/posts?_start=2&_end=5",
  "/posts?_start=2&_limit=2",
  "/posts?_start=20",
  "/posts?_end=2",
  "/posts?_start=30&_end=40",
  "/posts/1/comments",
  "/posts/2/comments?_sort=id&_order=desc",
  "/posts/1/comments?_limit=1",
  "/posts/9/comments",
  "/posts?_embed=comments&_limit=3",
  "/posts/1?_embed=comments",
  "/posts/5?_embed=comments",
  "/posts/1?_embed=unknown",
  "/comments?_expand=post",
  "/comments/1?_expand=post",
  "/comments/1?_expand=unknown",
  "/posts/1/comments?_expand=post",
];

test.each(reads)("answers GET %s like json-server", async (path) => {
  await expectSame(["GET", path]);
});

test("changes data like json-server", async () => {
  const steps: Sent[] = [
    ["POST", "/posts", { title: "new" }],
    ["GET", "/posts/26"],
    ["POST", "/posts", { id: 50, title: "given id" }],
    ["POST", "/posts", {}],
    ["GET", "/posts?_sort=id&_order=desc&_limit=3"],
    ["PUT", "/posts/1", { title: "replaced" }],
    ["GET", "/posts/1"],
    ["PUT", "/posts/2", { id: 77, title: "keeps its id" }],
    ["PATCH", "/posts/3", { views: 1 }],
    ["PATCH", "/posts/3", { id: 88, extra: { a: 1 } }],
    ["GET", "/posts/3"],
    ["PUT", "/posts/999", { title: "x" }],
    ["PATCH", "/posts/999", { title: "x" }],
    ["DELETE", "/posts/999"],
    ["DELETE", "/posts/1"],
    ["GET", "/posts/1"],
    ["GET", "/comments"],
    ["PUT", "/profile", { name: "somchai" }],
    ["PATCH", "/profile", { age: 30 }],
    ["GET", "/profile"],
  ];
  for (const step of steps) await expectSame(step);
});
