const params = new URLSearchParams(location.search);
const api = params.get("api") ?? "https://api.example.com";
const status = document.querySelector("[role=status]");
const items = document.querySelector("#checkout ul");
const products = document.querySelector("#products ul");
const onlyDrinks = document.querySelector("#only-drinks");
const say = (text) => {
  status.textContent = text;
};

async function call(method, path, body) {
  const reply = await fetch(`${api}${path}`, {
    method,
    ...(body && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  const answer = await reply.json();
  if (!reply.ok) throw new Error(answer.message, { cause: reply.status });
  return answer;
}

const statusNames = {
  received: "รับคำสั่งซื้อแล้ว",
  packing: "กำลังแพ็กของ",
  shipped: "ส่งของแล้ว",
  delivered: "ถึงผู้รับแล้ว",
  cancelled: "ยกเลิกแล้ว",
};

function track(orderId) {
  const address = new URL(`/orders/${orderId}/status`, api);
  address.protocol = address.protocol.replace("http", "ws");
  const socket = new WebSocket(address);
  socket.addEventListener("message", ({ data }) => {
    const { status: name } = JSON.parse(data);
    say(statusNames[name] ?? name);
  });
  socket.addEventListener("close", () => {
    say("การเชื่อมต่อหลุด กำลังต่อใหม่…");
    setTimeout(track, 2000, orderId);
  });
  document.querySelector("#cancel").onclick = () =>
    socket.send(JSON.stringify({ type: "cancel" }));
}

function show(id) {
  for (const page of document.querySelectorAll("main")) {
    page.hidden = page.id !== id;
  }
}

async function busy(action) {
  say("กำลังโหลด…");
  try {
    say((await action()) ?? "");
  } catch ({ message, cause }) {
    say(cause < 500 ? message : "ขออภัย ระบบขัดข้อง");
  }
}

const fill = (list, texts) =>
  list.replaceChildren(
    ...texts.map((text) => {
      const item = document.createElement("li");
      item.textContent = text;
      return item;
    }),
  );

const productsQuery = `query Products($type: String) {
  products(type: $type) { name price }
}`;

async function showProducts() {
  fill(products, []);
  const { data, errors } = await call("POST", "/graphql", {
    operationName: "Products",
    query: productsQuery,
    variables: onlyDrinks.checked ? { type: "drink" } : {},
  });
  if (errors) return errors[0].message;
  fill(
    products,
    data.products.map(({ name, price }) => `${name} ${price} บาท`),
  );
  return `มี ${data.products.length} รายการ`;
}

async function showCart() {
  const cart = await call("GET", "/cart");
  fill(
    items,
    cart.items.map(({ name }) => name),
  );
  return cart.count === 0 ? "ตะกร้าว่าง" : `มี ${cart.count} ชิ้น`;
}

document.querySelector("form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = Object.fromEntries(new FormData(event.target));
  busy(async () => {
    const { message } = await call("POST", "/login", form);
    show("home");
    return message;
  });
});

for (const button of document.querySelectorAll("[data-id]")) {
  button.addEventListener("click", () =>
    busy(async () => {
      const { id } = button.dataset;
      await call("POST", "/cart", {
        id: `${id}-${Date.now()}`,
        name: button.textContent,
      });
      return showCart();
    }),
  );
}

document.querySelector("#order").addEventListener("click", () =>
  busy(async () => {
    const { orderId } = await call("POST", "/orders", {});
    const link = document.querySelector("#track");
    link.href = `/orders/${orderId}${location.search}`;
    link.hidden = false;
    return `ขอบคุณสำหรับคำสั่งซื้อ ${orderId}`;
  }),
);

onlyDrinks.addEventListener("change", () => busy(showProducts));

for (const link of document.querySelectorAll("#home a")) {
  link.search = location.search;
}

const [, orderId] = /^\/orders\/([^/]+)$/.exec(location.pathname) ?? [];

if (orderId) {
  show("tracking");
  say("กำลังโหลด…");
  track(orderId);
} else if (location.pathname === "/products") {
  show("products");
  busy(showProducts);
} else if (location.pathname === "/checkout") {
  show("checkout");
  busy(showCart);
} else {
  show("login");
}
