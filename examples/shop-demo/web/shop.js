const params = new URLSearchParams(location.search);
const api = params.get("api") ?? "https://api.example.com";
const status = document.querySelector("[role=status]");
const items = document.querySelector("#checkout ul");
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

async function showCart() {
  const cart = await call("GET", "/cart");
  items.replaceChildren(
    ...cart.items.map(({ name }) => {
      const item = document.createElement("li");
      item.textContent = name;
      return item;
    }),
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
    return `ขอบคุณสำหรับคำสั่งซื้อ ${orderId}`;
  }),
);

document.querySelector("#home a").search = location.search;

if (location.pathname === "/checkout") {
  show("checkout");
  busy(showCart);
} else {
  show("login");
}
