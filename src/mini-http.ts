import { log, safeError } from "./log";
import { openInChat, openMiniSession, requestInvoice, type MiniDeps } from "./mini-api";
import type { Repo } from "./repo";
import type { FileIO } from "./telegram-files";
import { readInitData } from "./webapp-auth";
import { publicCatalog } from "./catalog";
import { TERMS_LINES } from "./texts";

const CSP = [
  "default-src 'self'",
  "script-src 'self' https://telegram.org",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self'",
  "media-src 'self'",
  "connect-src 'self' https://telegram.org https://*.telegram.org",
  "base-uri 'none'",
  "object-src 'none'",
].join("; ");

const NO_CACHE = "no-cache, no-store, must-revalidate";
const IMAGE_CACHE = "public, max-age=3600";
const MEDIA_CACHE = "public, max-age=86400";

const FILES: Record<string, { name: string; type: string; cache: string }> = {
  "/app": { name: "app/index.html", type: "text/html; charset=utf-8", cache: NO_CACHE },
  "/app/": { name: "app/index.html", type: "text/html; charset=utf-8", cache: NO_CACHE },
  "/app/app.css": { name: "app/app.css", type: "text/css; charset=utf-8", cache: NO_CACHE },
  "/app/app.js": { name: "app/app.js", type: "text/javascript; charset=utf-8", cache: NO_CACHE },
};

const MEDIA_TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", mp4: "video/mp4", woff2: "font/woff2" };

// Only these files are public; everything else in assets stays behind the Worker.
const MEDIA = [
  "brand-cover.jpg",
  "marcus-photo.jpg",
  "pixelverse-cover.jpg",
  "pixelverse-tv.jpg",
  "press-start-2p.woff2",
  "grain.png",
  "toon-cover.jpg",
  "toon-hero.mp4",
  "toon-hero.jpg",
  "toon-ex1.mp4",
  "toon-ex1.jpg",
  "toon-ex2.mp4",
  "toon-ex2.jpg",
  "toon-ex3.mp4",
  "toon-ex3.jpg",
];
for (const name of MEDIA) {
  const ext = name.split(".").pop() ?? "";
  const type = MEDIA_TYPES[ext] ?? "application/octet-stream";
  FILES[`/media/${name}`] = { name, type, cache: ext === "mp4" || ext === "woff2" ? MEDIA_CACHE : IMAGE_CACHE };
}
for (const name of [
  "unbounded-cyrillic-wght-normal.woff2",
  "unbounded-latin-wght-normal.woff2",
  "manrope-cyrillic-wght-normal.woff2",
  "manrope-latin-wght-normal.woff2",
]) {
  FILES[`/fonts/${name}`] = { name: `fonts/${name}`, type: "font/woff2", cache: MEDIA_CACHE };
}

export interface AppAssets {
  fetch(request: Request): Promise<Response>;
}

export interface AppRuntime {
  token: string;
  adminId: string;
  testMode: string;
  repo: Repo;
  now: () => Date;
  callTelegram: (method: string, body: Record<string, unknown>) => Promise<unknown>;
  io: FileIO;
  defer: (work: Promise<unknown>) => void;
}

export interface AppHooks {
  assets: AppAssets;
  runtime: () => AppRuntime;
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const raw = await request.text();
  if (raw.length > 20_000) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function field(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  return typeof value === "string" ? value : "";
}

async function serveAsset(
  assets: AppAssets,
  file: { name: string; type: string; cache: string },
  request: Request,
): Promise<Response> {
  // Range is passed through so iOS can stream the preview videos.
  const range = request.headers.get("range");
  const upstream = await assets.fetch(
    new Request(`https://assets.local/${file.name}`, range ? { headers: { range } } : undefined),
  );
  if (!upstream.ok && upstream.status !== 206) return new Response("not found", { status: 404 });
  const headers = new Headers();
  headers.set("content-type", file.type);
  headers.set("cache-control", file.cache);
  headers.set("x-content-type-options", "nosniff");
  if (file.type.startsWith("text/html")) {
    headers.set("content-security-policy", CSP);
    headers.set("referrer-policy", "no-referrer");
  }
  for (const name of ["content-range", "content-length", "accept-ranges", "etag"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status === 206 ? 206 : 200, headers });
}

export async function handleAppRequest(request: Request, hooks: AppHooks): Promise<Response | null> {
  const url = new URL(request.url);
  const file = FILES[url.pathname];
  if (request.method === "GET" && file) return serveAsset(hooks.assets, file, request);
  if (request.method === "GET" && url.pathname === "/api/catalog") {
    return Response.json(
      { ok: true, products: publicCatalog(), terms: TERMS_LINES },
      { headers: { "cache-control": "no-cache" } },
    );
  }
  if (url.pathname !== "/api/session" && url.pathname !== "/api/invoice" && url.pathname !== "/api/open") {
    return null;
  }
  if (request.method !== "POST") return json({ ok: false, error: "Метод не поддерживается." }, 405);
  const body = await readBody(request);
  if (!body) return json({ ok: false, error: "Не понял запрос." }, 400);
  const runtime = hooks.runtime();
  const identity = await readInitData(field(body, "initData"), runtime.token, Math.floor(runtime.now().getTime() / 1000));
  if (!identity) return json({ ok: false, error: "Открой приложение в Telegram." }, 401);
  const deps: MiniDeps = {
    adminId: runtime.adminId,
    testMode: runtime.testMode,
    repo: runtime.repo,
    now: runtime.now,
    callTelegram: runtime.callTelegram,
    io: runtime.io,
    defer: runtime.defer,
  };
  try {
    if (url.pathname === "/api/session") return json({ ok: true, ...(await openMiniSession(deps, identity)) });
    const productId = field(body, "productId");
    if (url.pathname === "/api/invoice") return json(await requestInvoice(deps, identity, productId));
    return json(await openInChat(deps, identity, productId));
  } catch (error) {
    log("error", "mini app failed", { error: safeError(error) });
    return json({ ok: false, error: "Что-то пошло не так. Попробуй ещё раз." }, 500);
  }
}
