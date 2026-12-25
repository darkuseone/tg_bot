// Витрина «Сочная». Всё содержимое приходит из /api/catalog (src/showcase.ts),
// покупки и цена для покупателя — из /api/session. Вёрстку под новый курс править не нужно.

const $ = (id) => document.getElementById(id);

const home = $("home");
const course = $("course");
const reel = $("reel");
const dots = $("dots");
const dock = $("dock");
const pay = $("pay");
const openChat = $("open-chat");
const toast = $("toast");
const preview = $("preview");
const sheetLayer = $("sheet-layer");

const state = {
  catalog: null,
  session: null,
  current: null,
};
let toastTimer = 0;

function telegram() {
  return window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
}

function initData() {
  const tg = telegram();
  return tg && tg.initData ? tg.initData : "";
}

function haptic(kind) {
  const tg = telegram();
  if (!tg || !tg.HapticFeedback) return;
  try {
    if (kind === "success") tg.HapticFeedback.notificationOccurred("success");
    else tg.HapticFeedback.impactOccurred("light");
  } catch {
    /* older clients */
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function rise(node, delay) {
  node.classList.add("rise");
  node.style.setProperty("--d", String(delay));
  return node;
}

function showToast(text) {
  toast.textContent = text;
  toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.hidden = true;
  }, 4200);
}

async function post(path, body) {
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return await response.json();
  } catch {
    return null;
  }
}

function plural(n, one, few, many) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function products() {
  return (state.catalog && state.catalog.products) || [];
}

function productById(id) {
  return products().find((product) => product.id === id) || null;
}

function stateFor(id) {
  const list = (state.session && state.session.products) || [];
  return list.find((item) => item.id === id) || null;
}

function priceFor(product) {
  const own = stateFor(product.id);
  return own && typeof own.invoiceStars === "number" ? own.invoiceStars : product.priceStars;
}

function isOwned(id) {
  const own = stateFor(id);
  return Boolean(own && own.owned);
}

/* ---------- Главная ---------- */

function renderHome() {
  const catalog = state.catalog;
  if (!catalog) return;
  const brand = catalog.brand || {};
  $("brand-name").textContent = brand.name || "";
  $("brand-role").textContent = brand.role || "";
  $("brand-headline").textContent = brand.headline || "";
  $("brand-intro").textContent = brand.intro || "";
  if (brand.photo) $("brand-photo").src = brand.photo;
  const count = products().length;
  $("studio-kicker").textContent = `Студия · ${count} ${plural(count, "курс", "курса", "курсов")}`;
  $("soon").textContent = brand.soon || "";
  $("soon").hidden = !brand.soon;

  reel.classList.toggle("single", count === 1);
  reel.replaceChildren(...products().map((product, index) => posterCard(product, index)));
  dots.replaceChildren(
    ...(count > 1 ? products().map((_, index) => el("span", index === 0 ? "on" : "")) : []),
  );
  rise($("studio-kicker").parentElement, 0);
  rise(reel, 1);
}

function posterCard(product, index) {
  const card = el("button", "poster-card");
  card.type = "button";
  card.dataset.product = product.id;
  card.setAttribute("role", "listitem");
  const img = el("img");
  img.src = product.cover;
  img.alt = "";
  img.loading = index === 0 ? "eager" : "lazy";
  if (product.coverFocus) img.style.objectPosition = product.coverFocus;
  card.dataset.skin = product.skin || "base";
  const art = el("span", "art");
  art.append(img, el("span", "tint"));
  card.append(art, el("span", "grain"));
  if (isOwned(product.id)) card.append(el("span", "badge owned", "КУПЛЕНО"));
  else if (product.badge) card.append(el("span", "badge", product.badge));
  const meta = el("span", "meta");
  const foot = el("span", "foot");
  foot.append(
    el("span", "price", isOwned(product.id) ? "в твоей коллекции" : `${priceFor(product)} ⭐`),
    el("span", "go", "Смотреть →"),
  );
  meta.append(el("span", "title", product.name), el("span", "tagline", product.tagline), foot);
  card.append(meta);
  card.setAttribute("aria-label", `${product.name}. ${product.tagline}`);
  return card;
}

reel.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target : null;
  const card = target && target.closest("[data-product]");
  if (!card) return;
  haptic();
  openCourse(card.dataset.product, true);
});

reel.addEventListener(
  "scroll",
  () => {
    const cards = reel.querySelectorAll(".poster-card");
    if (cards.length < 2) return;
    const width = cards[0].getBoundingClientRect().width + 12;
    const active = Math.round(reel.scrollLeft / width);
    dots.querySelectorAll("span").forEach((dot, index) => dot.classList.toggle("on", index === active));
  },
  { passive: true },
);

/* ---------- Страница курса ---------- */

function section(title) {
  return el("h2", "h2", title);
}

function renderCourse(product) {
  const cover = $("c-cover");
  cover.src = product.cover;
  cover.alt = product.name;
  cover.style.objectPosition = product.coverFocus || "center";
  $("c-kicker").textContent = product.kicker;
  $("c-name").textContent = product.name;
  $("c-subtitle").textContent = product.subtitle;

  const body = $("c-body");
  const parts = [];
  parts.push(el("p", "lead", product.lead));

  if (Array.isArray(product.highlights) && product.highlights.length) {
    const facts = el("div", "facts");
    for (const item of product.highlights) {
      const fact = el("div", "fact");
      fact.append(el("b", "", item.title), document.createTextNode(item.note || ""));
      facts.append(fact);
    }
    parts.push(facts);
  }

  const own = stateFor(product.id);
  if (own && own.owned && Array.isArray(own.files) && own.files.length) {
    parts.push(section("Твои файлы"));
    parts.push(rowsPanel(own.files.map((name) => ({ title: name }))));
  }

  if (Array.isArray(product.inside) && product.inside.length) {
    parts.push(section("Что внутри"));
    parts.push(rowsPanel(product.inside));
  }

  if (Array.isArray(product.modules) && product.modules.length) {
    parts.push(section("Модули"));
    const list = el("ol", "modules");
    product.modules.forEach((name, index) => {
      const item = el("li");
      item.append(el("span", "", index), document.createTextNode(name));
      list.append(item);
    });
    parts.push(list);
  }

  if (Array.isArray(product.outcomes) && product.outcomes.length) {
    parts.push(section("Что ты получишь"));
    parts.push(ticks(product.outcomes));
  }

  const audience = Array.isArray(product.audience) ? product.audience : product.audience ? [product.audience] : [];
  if (audience.length) {
    parts.push(section("Для кого курс"));
    parts.push(ticks(audience));
  }

  if (Array.isArray(product.money) && product.money.length) {
    parts.push(section("Как монетизировать"));
    parts.push(ticks(product.money));
    if (product.moneyNote) parts.push(el("p", "fine", product.moneyNote));
  }

  if (Array.isArray(product.faq) && product.faq.length) {
    parts.push(section("Вопросы"));
    const faq = el("div", "faq");
    for (const item of product.faq) {
      const details = el("details");
      details.append(el("summary", "", item.q), el("p", "", item.a));
      faq.append(details);
    }
    parts.push(faq);
  }

  const links = el("nav", "course-links");
  const terms = el("button", "link", "Условия");
  terms.type = "button";
  terms.dataset.sheet = "terms";
  const support = el("button", "link", "Помощь с оплатой");
  support.type = "button";
  support.dataset.sheet = "support";
  links.append(terms, support);
  parts.push(links);

  body.replaceChildren(...parts);
  renderDock(product);
}

function rowsPanel(items) {
  const list = el("ul", "panel");
  for (const item of items) {
    const row = el("li", "row");
    const top = el("div", "row-top");
    top.append(el("span", "row-title", item.title));
    if (item.tag) top.append(el("span", item.tag === "бесплатно" ? "row-tag accent" : "row-tag", item.tag));
    row.append(top);
    if (item.note) row.append(el("span", "row-note", item.note));
    list.append(row);
  }
  return list;
}

function ticks(lines) {
  const list = el("ul", "ticks");
  for (const line of lines) list.append(el("li", "", line));
  return list;
}

function renderDock(product) {
  const owned = isOwned(product.id);
  $("dock-stars").textContent = owned ? "Куплено" : `${priceFor(product)} ⭐`;
  $("dock-note").textContent = owned ? "файлы в чате с ботом" : product.buyNote || "";
  pay.hidden = owned;
  openChat.hidden = !owned;
  pay.disabled = false;
  openChat.disabled = false;
}

function syncBack() {
  const tg = telegram();
  if (!tg || !tg.BackButton) return;
  if (course.hidden) tg.BackButton.hide();
  else tg.BackButton.show();
}

function openCourse(id, push) {
  const product = productById(id);
  if (!product) return;
  state.current = product;
  document.documentElement.dataset.skin = product.skin || "base";
  renderCourse(product);
  home.hidden = true;
  course.hidden = false;
  dock.hidden = false;
  document.body.classList.add("with-dock");
  if (push) history.pushState({ screen: "course", id }, "", `#${id}`);
  syncBack();
  window.scrollTo(0, 0);
}

function showHome() {
  state.current = null;
  delete document.documentElement.dataset.skin;
  course.hidden = true;
  home.hidden = false;
  dock.hidden = true;
  document.body.classList.remove("with-dock");
  renderHome();
  syncBack();
  window.scrollTo(0, 0);
}

function goBack() {
  if (history.state && history.state.screen === "course") history.back();
  else {
    history.replaceState(null, "", location.pathname + location.search);
    showHome();
  }
}

$("back").addEventListener("click", goBack);

window.addEventListener("popstate", () => {
  if (history.state && history.state.screen === "course" && history.state.id) openCourse(history.state.id, false);
  else showHome();
});

/* ---------- Оплата и файлы ---------- */

async function refreshSession() {
  const data = initData();
  if (!data) return null;
  const session = await post("/api/session", { initData: data });
  if (!session || !session.ok) return null;
  state.session = session;
  if (state.current) renderCourse(state.current);
  else renderHome();
  return session;
}

async function waitForPurchase(id) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    await refreshSession();
    if (isOwned(id)) {
      haptic("success");
      showToast("Готово! Файлы уже в чате с ботом.");
      return;
    }
    await new Promise((resolve) => window.setTimeout(resolve, 700));
  }
  showToast("Оплата прошла. Если файлы не пришли в чат — нажми «Получить файлы в чат».");
}

pay.addEventListener("click", async () => {
  const product = state.current;
  const tg = telegram();
  if (!product) return;
  if (!tg || !initData() || typeof tg.openInvoice !== "function") {
    showToast("Оплата открывается в Telegram.");
    return;
  }
  haptic();
  pay.disabled = true;
  const data = await post("/api/invoice", { initData: initData(), productId: product.id });
  if (!data || data.ok === false) {
    pay.disabled = false;
    showToast((data && data.error) || "Не получилось открыть счёт.");
    return;
  }
  if (data.owned) {
    pay.disabled = false;
    await refreshSession();
    return;
  }
  tg.openInvoice(data.url, (status) => {
    pay.disabled = false;
    if (status === "paid") void waitForPurchase(product.id);
  });
});

async function sendToChat(id, button) {
  const tg = telegram();
  if (!tg || !initData()) {
    showToast("Открой приложение в Telegram.");
    return;
  }
  if (button) button.disabled = true;
  const data = await post("/api/open", { initData: initData(), productId: id });
  if (button) button.disabled = false;
  if (!data || data.ok === false) {
    showToast((data && data.error) || "Не получилось прислать файлы.");
    return;
  }
  if (!data.count) {
    showToast("Файлы ещё не загружены. Напиши /paysupport.");
    return;
  }
  if (typeof tg.close === "function") tg.close();
}

openChat.addEventListener("click", () => {
  if (state.current) void sendToChat(state.current.id, openChat);
});

/* ---------- Шторка ---------- */

function openSheet(title, nodes) {
  $("sheet-title").textContent = title;
  $("sheet-body").replaceChildren(...nodes);
  sheetLayer.hidden = false;
}

function closeSheet() {
  sheetLayer.hidden = true;
}

function paragraphs(text) {
  // Первая строка «Условия:» дублирует заголовок шторки.
  return String(text || "")
    .replace(/^[^\n]{1,24}:\n/, "")
    .split(/\n(?=•)|\n\n/)
    .map((part) => el("p", "", part));
}

function openMine() {
  if (!initData()) {
    openSheet("Мои покупки", [el("p", "", "Открой приложение в Telegram, чтобы увидеть свои курсы.")]);
    return;
  }
  const owned = products().filter((product) => isOwned(product.id));
  if (owned.length === 0) {
    openSheet("Мои покупки", [el("p", "", "Пока покупок нет. Выбери курс на витрине — файлы придут в чат сразу после оплаты.")]);
    return;
  }
  const rows = owned.map((product) => {
    const row = el("div", "owned-row");
    const img = el("img");
    img.src = product.cover;
    img.alt = "";
    const button = el("button", "", "В чат");
    button.type = "button";
    button.addEventListener("click", () => void sendToChat(product.id, button));
    row.append(img, el("span", "owned-name", product.name), button);
    return row;
  });
  openSheet("Мои покупки", rows);
}

document.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target.closest("[data-sheet]") : null;
  if (!target || !state.catalog) return;
  if (target.dataset.sheet === "terms") openSheet("Условия", paragraphs(state.catalog.terms));
  if (target.dataset.sheet === "support") openSheet("Помощь с оплатой", paragraphs(state.catalog.brand.supportText));
});

$("my-button").addEventListener("click", openMine);
$("sheet-close").addEventListener("click", closeSheet);
$("sheet-scrim").addEventListener("click", closeSheet);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !sheetLayer.hidden) closeSheet();
});

/* ---------- Запуск ---------- */

async function loadCatalog() {
  try {
    const response = await fetch("/api/catalog");
    const data = await response.json();
    if (data && data.ok) return data;
  } catch {
    /* handled below */
  }
  return null;
}

async function boot() {
  const tg = telegram();
  if (tg && tg.initData) document.documentElement.classList.add("tg");
  else preview.hidden = false;
  if (tg) {
    tg.ready();
    tg.expand();
    const applyViewport = () => {
      const height = tg.viewportStableHeight || tg.viewportHeight;
      if (height) document.documentElement.style.setProperty("--tg-viewport-stable-height", `${height}px`);
      const inset = tg.contentSafeAreaInset && tg.contentSafeAreaInset.top;
      if (inset) document.documentElement.style.setProperty("--tg-content-safe-top", `${inset}px`);
    };
    applyViewport();
    if (typeof tg.onEvent === "function") {
      tg.onEvent("viewportChanged", applyViewport);
      tg.onEvent("contentSafeAreaChanged", applyViewport);
    }
    try {
      // Цвета шапки и низа Telegram берём из темы (app.css, --tg-top / --tg-bottom).
      const css = getComputedStyle(document.documentElement);
      const top = css.getPropertyValue("--tg-top").trim() || "#121110";
      const bottom = css.getPropertyValue("--tg-bottom").trim() || top;
      tg.setHeaderColor(top);
      tg.setBackgroundColor(bottom);
      if (typeof tg.setBottomBarColor === "function") tg.setBottomBarColor(bottom);
    } catch {
      /* older clients */
    }
    if (typeof tg.disableVerticalSwipes === "function") tg.disableVerticalSwipes();
    if (tg.BackButton) tg.BackButton.onClick(goBack);
  }

  state.catalog = await loadCatalog();
  if (!state.catalog) {
    showToast("Не получилось загрузить витрину. Закрой и открой приложение ещё раз.");
    return;
  }
  renderHome();

  const wanted = location.hash.slice(1);
  if (wanted && productById(wanted)) {
    history.replaceState(null, "", location.pathname + location.search);
    openCourse(wanted, true);
  }

  const session = await refreshSession();
  if (session && session.focusProductId && course.hidden && productById(session.focusProductId)) {
    openCourse(session.focusProductId, true);
  }
}

void boot();
