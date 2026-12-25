import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { handleAppRequest } from "../src/mini-http";
import { getProduct } from "../src/catalog";
import { openInChat, openMiniSession, publicCatalog, requestInvoice, type MiniDeps } from "../src/mini-api";
import { readInitData } from "../src/webapp-auth";
import { FakeIO } from "./fake-io";
import { MemoryRepo } from "./memory-repo";

const TOKEN = "test-token";
const NOW = new Date("2026-10-31T00:00:00.000Z");
const NOW_SEC = Math.floor(NOW.getTime() / 1000);

function sign(token: string, dataCheck: string): string {
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  return createHmac("sha256", secret).update(dataCheck).digest("hex");
}

function initData(fields: Record<string, string>, token = TOKEN): string {
  const dataCheck = Object.keys(fields)
    .sort()
    .map((key) => `${key}=${fields[key]}`)
    .join("\n");
  const params = new URLSearchParams({ ...fields, hash: sign(token, dataCheck) });
  return params.toString();
}

function userData(id: number): string {
  return JSON.stringify({ id, first_name: "Тест", username: "tester" });
}

function deps(repo: MemoryRepo, calls: { method: string; body: Record<string, unknown> }[] = []): MiniDeps {
  return {
    adminId: "42",
    testMode: "1",
    repo,
    now: () => NOW,
    callTelegram: async (method, body) => {
      calls.push({ method, body });
      if (method === "createInvoiceLink") return "https://t.me/$invoice";
      return { message_id: 1 };
    },
    io: new FakeIO(),
    defer: () => undefined,
  };
}

describe("mini app copy", () => {
  it("renders the showcase from the catalog and keeps the page CSP-safe", () => {
    const html = readFileSync("assets/app/index.html", "utf8");
    const js = readFileSync("assets/app/app.js", "utf8");
    const css = readFileSync("assets/app/app.css", "utf8");
    // style-src 'self' blocks inline style attributes, so the page has none.
    expect(html).not.toMatch(/\sstyle=/);
    expect(html).not.toContain("<a ");
    expect(html).not.toContain("fonts.googleapis.com");
    expect(css).toContain("/media/fonts/oswald-cyrillic.woff2");
    expect(css).toContain("/media/fonts/inter-cyrillic.woff2");
    expect(css).toContain("prefers-reduced-motion");
    // Скины карточек и тема оболочки.
    expect(css).toContain('[data-skin="toon"]');
    expect(css).toContain('[data-skin="pixel"]');
    expect(html).toMatch(/<html lang="ru" data-theme="[a-z]+">/);
    expect(js).toContain("/api/catalog");
    expect(js).toContain("openInvoice");
    expect(js).not.toContain("innerHTML");
    expect(js).not.toContain("file_id");
    // Курс-специфичный текст живёт в каталоге, а не в вёрстке.
    expect(`${html}${js}`).not.toContain("Мультстудия в кармане");
  });

  it("shows only visible courses with real prices and the approved course copy", () => {
    const catalog = publicCatalog();
    expect(catalog.products.map((product) => product.id)).toEqual(["toon", "pixelverse"]);
    const pixel = catalog.products[1];
    expect(pixel).toMatchObject({ id: "pixelverse", priceStars: 990, name: "Pixel Verse" });
    expect(pixel?.subtitle).toBe("Мультстудия в кармане");
    expect(pixel?.modules).toHaveLength(10);
    const copy = JSON.stringify(pixel);
    expect(copy).toContain("Своя мультстудия с телефона или с компьютера");
    expect(copy).toContain("Выплаты площадок");
    expect(copy).toContain("Я никогда не работал с ИИ — у меня получится?");
    expect(copy).toContain("Нет. Всё делается с телефона или с обычного ПК.");
    expect(catalog.terms).toContain("/paysupport");
    expect(catalog.brand.supportText).toContain("/paysupport");
    const toon = catalog.products[0];
    expect(toon).toMatchObject({ id: "toon", priceStars: 999, name: "Рисованные мульты с ведущим", skin: "toon" });
    expect(pixel).toMatchObject({ skin: "pixel" });
    expect(JSON.stringify(catalog)).not.toMatch(/supported-countries|Что понадобится|costs/);
    for (const card of catalog.products) {
      expect(card.audience?.length).toBeGreaterThan(2);
      expect(card.money?.length).toBeGreaterThan(2);
    }
    expect(JSON.stringify(catalog)).not.toMatch(/file_?id|fileId|wm\.json/i);
  });

  it("delivers the new course as a personal copy", () => {
    expect(getProduct("toon")).toMatchObject({ hidden: false, priceStars: 999, delivery: "personal" });
    expect(getProduct("pixelverse")).toMatchObject({ delivery: "files" });
  });
});

describe("init data", () => {
  it("accepts a signed telegram user and rejects tampering or expiry", async () => {
    const fields = { auth_date: String(NOW_SEC), user: userData(7), start_param: "tiktok" };
    const identity = await readInitData(initData(fields), TOKEN, NOW_SEC);
    expect(identity).toMatchObject({ id: 7, username: "tester", firstName: "Тест", startParam: "tiktok" });
    const tampered = initData(fields).replace("tiktok", "youtube");
    expect(await readInitData(tampered, TOKEN, NOW_SEC)).toBeNull();
    expect(await readInitData(initData(fields), "other-token", NOW_SEC)).toBeNull();
    expect(await readInitData(initData({ ...fields, auth_date: String(NOW_SEC - 90000) }), TOKEN, NOW_SEC)).toBeNull();
    expect(await readInitData("", TOKEN, NOW_SEC)).toBeNull();
  });
});

describe("mini app api", () => {
  it("prices the invoice at 990 and at 1 star for the owner, and skips a second invoice", async () => {
    const repo = new MemoryRepo();
    const calls: { method: string; body: Record<string, unknown> }[] = [];
    await repo.replaceProductFiles("pixelverse", [{ fileId: "f", fileName: "course.pdf", caption: "Курс", kind: "document" }]);
    const api = deps(repo, calls);
    const buyer = { id: 7, username: "buyer", firstName: "Покупатель", startParam: "tiktok" };
    const session = await openMiniSession(api, buyer);
    expect(session.products.find((p) => p.id === "pixelverse")).toMatchObject({ invoiceStars: 990, owned: false });
    expect(repo.users.get(7)?.source).toBe("tiktok");
    const link = await requestInvoice(api, buyer, "pixelverse");
    expect(link).toEqual({ ok: true, url: "https://t.me/$invoice" });
    expect(calls[0]).toMatchObject({
      method: "createInvoiceLink",
      body: { currency: "XTR", provider_token: "", prices: [{ label: "Курс", amount: 990 }] },
    });

    const owner = { id: 42, username: null, firstName: "Автор", startParam: null };
    const ownerLink = await requestInvoice(api, owner, "pixelverse");
    expect(ownerLink).toEqual({ ok: true, url: "https://t.me/$invoice" });
    expect(calls[1]?.body.prices).toEqual([{ label: "Курс", amount: 1 }]);

    repo.purchases.push({
      userId: 42,
      product: "pixelverse",
      chargeId: "chg",
      amount: 1,
      refunded: false,
      delivered: true,
      payload: "v1",
      purchasedAt: NOW.toISOString(),
    });
    const before = calls.length;
    const again = await requestInvoice(api, owner, "pixelverse");
    expect(again).toEqual({ ok: true, owned: true });
    expect(calls).toHaveLength(before);
  });

  it("does not sell a course before its files are uploaded", async () => {
    const repo = new MemoryRepo();
    const calls: { method: string; body: Record<string, unknown> }[] = [];
    const buyer = { id: 7, username: null, firstName: null, startParam: null };
    expect(await requestInvoice(deps(repo, calls), buyer, "toon")).toEqual({ ok: false, error: "Курс скоро появится в продаже." });
    expect(calls).toEqual([]);
  });

  it("sends course files to the chat without exposing file ids", async () => {
    const repo = new MemoryRepo();
    await repo.replaceProductFiles("pixelverse", [
      { fileId: "secret-file", fileName: "course.pdf", caption: "Курс", kind: "document" },
      { fileId: "secret-video", fileName: "promo.mp4", caption: "Промо", kind: "video" },
    ]);
    repo.purchases.push({
      userId: 7,
      product: "pixelverse",
      chargeId: "chg",
      amount: 990,
      refunded: false,
      delivered: true,
      payload: "v1",
      purchasedAt: NOW.toISOString(),
    });
    const calls: { method: string; body: Record<string, unknown> }[] = [];
    const identity = { id: 7, username: null, firstName: null, startParam: "pixelverse_youtube" };
    const session = await openMiniSession(deps(repo), identity);
    expect(session.focusProductId).toBe("pixelverse");
    const pixelState = session.products.find((p) => p.id === "pixelverse");
    expect(pixelState?.owned).toBe(true);
    expect(pixelState?.files).toEqual(["Курс"]);
    expect(JSON.stringify(session)).not.toContain("secret-file");
    const opened = await openInChat(deps(repo, calls), identity, "pixelverse");
    expect(opened).toEqual({ ok: true, count: 1 });
    expect(calls).toEqual([
      { method: "sendDocument", body: { chat_id: 7, document: "secret-file", caption: "Курс" } },
    ]);
    expect(JSON.stringify(opened)).not.toContain("secret-file");
  });
});

describe("mini app http", () => {
  it("rejects a session without init data and does not invoice an owned course", async () => {
    const repo = new MemoryRepo();
    repo.purchases.push({
      userId: 7,
      product: "pixelverse",
      chargeId: "chg",
      amount: 990,
      refunded: false,
      delivered: true,
      payload: "v1",
      purchasedAt: NOW.toISOString(),
    });
    const calls: { method: string; body: Record<string, unknown> }[] = [];
    const hooks = {
      assets: { fetch: async () => new Response(null, { status: 404 }) },
      runtime: () => ({ ...deps(repo, calls), token: TOKEN }),
    };
    const denied = await handleAppRequest(
      new Request("https://bot.example/api/session", {
        method: "POST",
        body: JSON.stringify({ initData: "hash=nope" }),
      }),
      hooks,
    );
    expect(denied?.status).toBe(401);

    const fields = { auth_date: String(NOW_SEC), user: userData(7) };
    const invoice = await handleAppRequest(
      new Request("https://bot.example/api/invoice", {
        method: "POST",
        body: JSON.stringify({ initData: initData(fields), productId: "pixelverse" }),
      }),
      hooks,
    );
    expect(invoice?.status).toBe(200);
    expect(await invoice?.json()).toEqual({ ok: true, owned: true });
    expect(calls).toEqual([]);
  });

  it("serves the public catalog, covers and fonts without init data", async () => {
    const seen: string[] = [];
    const hooks = {
      assets: {
        fetch: async (request: Request) => {
          seen.push(new URL(request.url).pathname);
          return new Response("x", { status: 200 });
        },
      },
      runtime: () => ({ ...deps(new MemoryRepo()), token: TOKEN }),
    };
    const catalog = await handleAppRequest(new Request("https://bot.example/api/catalog"), hooks);
    expect(catalog?.status).toBe(200);
    const body = (await catalog?.json()) as { ok: boolean; products: { id: string }[] };
    expect(body.ok).toBe(true);
    expect(body.products.map((product) => product.id)).toEqual(["toon", "pixelverse"]);

    const cover = await handleAppRequest(new Request("https://bot.example/media/pixelverse-cover.jpg"), hooks);
    expect(cover?.headers.get("content-type")).toBe("image/jpeg");
    const font = await handleAppRequest(new Request("https://bot.example/media/fonts/oswald-cyrillic.woff2"), hooks);
    expect(font?.headers.get("content-type")).toBe("font/woff2");
    expect(seen).toEqual(["/pixelverse-cover.jpg", "/fonts/oswald-cyrillic.woff2"]);
  });
});
