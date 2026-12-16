// Витрина: каталог приходит с /api/catalog, покупки и цены — с /api/session. Один шаблон экрана на все продукты.
const $ = (id) => document.getElementById(id);
const home = $("home");
const productScreen = $("product");
const paydock = $("paydock");
const pay = $("pay");
const openChat = $("open-chat");
const consent = $("consent");
const consentRow = $("consent-row");
const toast = $("toast");
const CONSENT_KEY = "terms-accepted-v1";

let catalog = [];
let terms = [];
let session = null;
let current = null;
let toastTimer = 0;
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function telegram() {
  return window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
}

function haptic(kind) {
  const tg = telegram();
  if (tg && tg.HapticFeedback && typeof tg.HapticFeedback.impactOccurred === "function") tg.HapticFeedback.impactOccurred(kind);
}

function el(tag, props, children) {
  const node = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === "class") node.className = value;
      else if (key === "text") node.textContent = value;
      else if (key === "style") node.setAttribute("style", value);
      else node.setAttribute(key, value === true ? "" : String(value));
    }
  }
  for (const child of [].concat(children || [])) if (child) node.append(child);
  return node;
}

function showToast(text) {
  toast.textContent = text;
  toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toast.hidden = true), 4200);
}

async function post(path, body) {
  try {
    const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return await response.json();
  } catch {
    return null;
  }
}

function stateOf(id) {
  return session && Array.isArray(session.products) ? session.products.find((item) => item.id === id) : null;
}

function priceOf(product) {
  const state = stateOf(product.id);
  return state ? state.invoiceStars : product.priceStars;
}

function setAccent(product) {
  const root = document.documentElement.style;
  root.setProperty("--accent", product ? product.accent : "#e8a33d");
  root.setProperty("--accent-ink", product ? product.accentInk : "#1a1206");
}

/* ---------- главная ---------- */

function quietVideo(src, poster) {
  const video = el("video", { muted: true, playsinline: true, loop: true, preload: "none", poster });
  video.muted = true;
  video.dataset.src = src;
  return video;
}

function renderCatalog() {
  const box = $("catalog");
  const cards = catalog.map((product, index) => {
    const owned = Boolean(stateOf(product.id) && stateOf(product.id).owned);
    const media = [el("img", { src: product.cover, alt: "", loading: index ? "lazy" : "eager" })];
    if (product.video && !reduceMotion) media.push(quietVideo(product.video, product.cover));
    const card = el(
      "button",
      { type: "button", class: "card rise", style: `--d: ${index + 2}; --accent: ${product.accent}; --accent-ink: ${product.accentInk}`, "data-product": product.id },
      [
        ...media,
        el("span", { class: "card-scrim" }),
        el("span", { class: "card-top" }, [el("span", { class: "kicker", text: product.kicker })]),
        el("span", { class: "card-body" }, [
          el("span", { class: "chips" }, product.chips.map((chip) => el("span", { class: "chip", text: chip }))),
          el("h2", { class: "card-name", text: product.name }),
          el("p", { class: "card-tagline", text: product.tagline }),
          el("span", { class: "card-row" }, [
            el("span", { class: "card-cta", text: owned ? "Открыть курс →" : "Смотреть курс →" }),
            el("span", { class: owned ? "price owned" : "price", text: owned ? "Куплено" : `${priceOf(product)} ⭐` }),
          ]),
        ]),
      ],
    );
    return card;
  });
  cards.push(
    el("div", { class: "soon rise", style: `--d: ${catalog.length + 2}` }, [
      el("span", { text: "✦", style: "font-size:20px;color:var(--accent)" }),
      el("span", null, [el("strong", { text: "Скоро новые курсы" }), el("span", { text: "Появятся в этой витрине" })]),
    ]),
  );
  box.replaceChildren(...cards);
  watchVideos(box);
}

/* ---------- экран продукта ---------- */

const RENDER = {
  lead: (s) => el("p", { class: "lead", text: s.text }),
  list: (s) =>
    block(s.title, el("ul", { class: "bullets panel" }, s.items.map((item) => el("li", null, [el("span", { class: "ico", text: s.icon || "•" }), el("span", { text: item })])))),
  numbered: (s) =>
    block(s.title, el("ol", { class: "numbered" }, s.items.map((item, i) => el("li", null, [el("b", { text: String(i).padStart(2, "0") }), el("span", { text: item })])))),
  cards: (s) =>
    block(
      s.title,
      el("div", { class: "tiles" }, s.items.map((item) => el("div", { class: "tile" }, [el("span", { class: "t-ico", text: item.icon }), el("h3", { text: item.title }), el("p", { text: item.text })]))),
    ),
  videos: (s) => {
    const reel = el(
      "div",
      { class: "reel" },
      s.items.map((item) => el("figure", { class: "clip", style: "margin:0" }, [quietVideo(item.src, item.poster), el("figcaption", { text: item.caption })])),
    );
    const parts = [reel];
    if (s.note) parts.push(el("p", { class: "note", text: s.note }));
    return block(s.title, parts);
  },
  files: (s, product) => {
    const owned = Boolean(stateOf(product.id) && stateOf(product.id).owned);
    return block(
      s.title,
      el("ul", { class: owned ? "files panel" : "files panel locked", id: "files" }, s.items.map((item) => el("li", null, [el("span", { class: "f-ico" }), el("span", { text: item })]))),
    );
  },
  costs: (s) => {
    const rows = s.rows.map((row) =>
      el("div", { class: "cost" }, [el("span", null, [el("span", { text: row.label }), row.hint ? el("small", { text: row.hint }) : null]), el("strong", { text: row.value })]),
    );
    const parts = [...rows];
    if (s.total) parts.push(el("div", { class: "total" }, [el("span", { text: "Итого" }), el("span", { text: s.total })]));
    parts.push(el("p", { class: "note", text: s.note }));
    return block(s.title, el("div", { class: "panel costs" }, parts));
  },
  faq: (s) =>
    block(
      s.title,
      el("div", { class: "panel faq" }, s.items.map((item) => el("details", null, [el("summary", { text: item.q }), el("p", { text: item.a })]))),
    ),
};

function block(title, content) {
  return el("section", { class: "block" }, [el("h2", { text: title }), ...[].concat(content)]);
}

function renderProduct(product) {
  current = product;
  setAccent(product);
  $("p-kicker").textContent = product.kicker;
  $("p-name").textContent = product.name;
  $("p-tagline").textContent = product.tagline;
  $("p-chips").replaceChildren(...product.chips.map((chip) => el("span", { class: "chip", text: chip })));
  const img = $("hero-img");
  const video = $("hero-video");
  img.src = product.cover;
  if (product.video && !reduceMotion) {
    video.hidden = false;
    video.poster = product.cover;
    video.src = product.video;
    video.muted = true;
    video.play().catch(() => undefined);
  } else {
    video.hidden = true;
    video.removeAttribute("src");
  }
  $("sections").replaceChildren(...product.sections.map((section) => (RENDER[section.type] ? RENDER[section.type](section, product) : null)).filter(Boolean));
  watchVideos($("sections"));
  $("pay-line").textContent = product.payLine;
  applyOwnership();
}

function applyOwnership() {
  if (!current) return;
  const state = stateOf(current.id);
  const owned = Boolean(state && state.owned);
  const files = $("files");
  if (files) files.classList.toggle("locked", !owned);
  pay.hidden = owned;
  consentRow.hidden = owned;
  openChat.hidden = !owned;
  $("pay-line").hidden = owned;
  pay.textContent = `Купить за ${priceOf(current)} ⭐`;
  pay.disabled = !consent.checked;
}

/* ---------- видео: играют только на экране ---------- */

let observer = null;
function watchVideos(root) {
  if (reduceMotion) return;
  if (!observer && "IntersectionObserver" in window) {
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const video = entry.target;
          if (entry.isIntersecting) {
            if (!video.src && video.dataset.src) video.src = video.dataset.src;
            video.play().catch(() => undefined);
          } else video.pause();
        }
      },
      { threshold: 0.35 },
    );
  }
  for (const video of root.querySelectorAll("video[data-src]")) {
    if (observer) observer.observe(video);
    else video.src = video.dataset.src;
  }
}

/* ---------- навигация ---------- */

function syncBack() {
  const tg = telegram();
  if (!tg || !tg.BackButton) return;
  if (home.hidden) tg.BackButton.show();
  else tg.BackButton.hide();
}

function showHome() {
  productScreen.hidden = true;
  home.hidden = false;
  paydock.hidden = true;
  document.body.classList.remove("paying");
  $("hero-video").pause();
  current = null;
  setAccent(catalog[0] || null);
  syncBack();
  window.scrollTo(0, 0);
}

function showProduct(id, push) {
  const product = catalog.find((item) => item.id === id);
  if (!product) return;
  renderProduct(product);
  home.hidden = true;
  productScreen.hidden = false;
  paydock.hidden = false;
  document.body.classList.add("paying");
  if (push) history.pushState({ screen: id }, "", `#${id}`);
  syncBack();
  window.scrollTo(0, 0);
}

function goBack() {
  if (history.state && history.state.screen) history.back();
  else showHome();
}

/* ---------- листы: условия и поддержка ---------- */

function openSheet(kind) {
  const body = $("sheet-body");
  if (kind === "terms") {
    $("sheet-title").textContent = "Условия покупки";
    body.replaceChildren(...terms.map((line) => el("p", { text: line })));
  } else {
    $("sheet-title").textContent = "Поддержка";
    body.replaceChildren(
      el("p", { text: "Напиши боту команду /paysupport и следующим сообщением — что случилось и дату оплаты. Ответим в течение 24 часов." }),
      el("p", { text: "Файлы не пришли — команда /mycourse пришлёт их снова." }),
      el("p", { text: "Поддержка Telegram и @botsupport с покупками в этом боте не помогают — пиши нам." }),
    );
  }
  $("sheet").hidden = false;
}

document.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target.closest("[data-open]") : null;
  if (!target) return;
  event.preventDefault();
  openSheet(target.getAttribute("data-open"));
});
$("sheet-close").addEventListener("click", () => ($("sheet").hidden = true));
$("sheet").addEventListener("click", (event) => {
  if (event.target === $("sheet")) $("sheet").hidden = true;
});

$("catalog").addEventListener("click", (event) => {
  const card = event.target instanceof Element ? event.target.closest("[data-product]") : null;
  if (!card) return;
  haptic("light");
  showProduct(card.getAttribute("data-product"), true);
});

$("back").addEventListener("click", goBack);
window.addEventListener("popstate", () => {
  const id = location.hash.slice(1);
  if (id && catalog.some((item) => item.id === id)) showProduct(id, false);
  else showHome();
});

consent.checked = (() => {
  try {
    return window.localStorage.getItem(CONSENT_KEY) === "1";
  } catch {
    return false;
  }
})();
consent.addEventListener("change", () => {
  try {
    window.localStorage.setItem(CONSENT_KEY, consent.checked ? "1" : "0");
  } catch {
    /* private mode */
  }
  pay.disabled = !consent.checked;
});

/* ---------- оплата ---------- */

async function refresh() {
  const tg = telegram();
  if (!tg || !tg.initData) return null;
  const data = await post("/api/session", { initData: tg.initData });
  if (!data || !data.ok) return null;
  session = data;
  renderCatalog();
  applyOwnership();
  return data;
}

async function pollOwned(id) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const data = await refresh();
    const state = data && data.products.find((item) => item.id === id);
    if (state && state.owned) {
      showToast("Оплата прошла. Курс придёт в чат с ботом.");
      return;
    }
    await new Promise((resolve) => window.setTimeout(resolve, 700));
  }
  showToast("Оплата прошла. Если файлы не пришли — нажми «Прислать в чат».");
}

pay.addEventListener("click", async () => {
  if (!current) return;
  if (!consent.checked) {
    showToast("Отметь, что принимаешь условия.");
    return;
  }
  const tg = telegram();
  if (!tg || !tg.initData || typeof tg.openInvoice !== "function") {
    showToast("Оплата открывается в Telegram.");
    return;
  }
  const id = current.id;
  pay.disabled = true;
  const data = await post("/api/invoice", { initData: tg.initData, productId: id });
  if (!data || data.ok === false) {
    pay.disabled = false;
    showToast((data && data.error) || "Не получилось открыть счёт.");
    return;
  }
  if (data.owned) {
    pay.disabled = false;
    await refresh();
    return;
  }
  haptic("medium");
  tg.openInvoice(data.url, (status) => {
    pay.disabled = false;
    if (status === "paid") void pollOwned(id);
  });
});

openChat.addEventListener("click", async () => {
  const tg = telegram();
  if (!current || !tg || !tg.initData) {
    showToast("Открой приложение в Telegram.");
    return;
  }
  openChat.disabled = true;
  const data = await post("/api/open", { initData: tg.initData, productId: current.id });
  openChat.disabled = false;
  if (!data || data.ok === false) {
    showToast((data && data.error) || "Не получилось прислать файлы.");
    return;
  }
  if (!data.count) {
    showToast("Файлы ещё не загружены. Напиши /paysupport.");
    return;
  }
  if (typeof tg.close === "function") tg.close();
});

/* ---------- старт ---------- */

async function boot() {
  const tg = telegram();
  if (!tg || !tg.initData) $("preview").hidden = false;
  if (tg) {
    tg.ready();
    tg.expand();
    const applyViewport = () => {
      const height = tg.viewportStableHeight || tg.viewportHeight;
      if (height) document.documentElement.style.setProperty("--tg-viewport-stable-height", `${height}px`);
    };
    applyViewport();
    if (typeof tg.onEvent === "function") tg.onEvent("viewportChanged", applyViewport);
    try {
      tg.setHeaderColor("#0f0e10");
      tg.setBackgroundColor("#0f0e10");
      if (typeof tg.setBottomBarColor === "function") tg.setBottomBarColor("#0f0e10");
    } catch {
      /* older clients */
    }
    if (typeof tg.disableVerticalSwipes === "function") tg.disableVerticalSwipes();
    if (tg.BackButton) tg.BackButton.onClick(goBack);
  }
  try {
    const response = await fetch("/api/catalog");
    const data = await response.json();
    catalog = Array.isArray(data.products) ? data.products : [];
    terms = Array.isArray(data.terms) ? data.terms : [];
  } catch {
    showToast("Не получилось загрузить витрину. Открой ещё раз.");
    return;
  }
  setAccent(catalog[0] || null);
  renderCatalog();
  const hashed = location.hash.slice(1);
  if (hashed && catalog.some((item) => item.id === hashed)) showProduct(hashed, false);
  const data = await refresh();
  if (data && data.focusProductId && home.hidden === false) showProduct(data.focusProductId, true);
}

void boot();
