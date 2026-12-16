import { FILE_CAPTIONS, INVOICE_DESCRIPTION, INVOICE_TITLE, PIXEL_THANKS, STAR_PRICE } from "./texts";
import { PIXEL_SHOWCASE, TOON_SHOWCASE, type Showcase } from "./showcase";

export interface Product {
  id: string;
  button: string;
  title: string;
  hidden: boolean;
  priceStars: number;
  invoiceTitle: string;
  invoiceDescription: string;
  invoiceLabel: string;
  coverSlot: string;
  /**
   * files    — the same documents for everyone (uploaded with /setfiles, sent by file_id);
   * personal — one zip with the buyer's Telegram ID written into every file (base zip + manifest).
   */
  delivery: "files" | "personal";
  thanks: string;
  fileCaptions: string[];
  showcase: Showcase;
}

export const TOON_PRICE = 999;

export const TOON_THANKS = `Готово! Добро пожаловать 🎬
Собираю твою личную копию курса — один zip: курс RU и EN (PDF + HTML), шаблон проекта и все промпты. Пришлю сюда через минуту-две.
С чего начать: открой course-ru.pdf, глава 0 (10 минут), потом главы 1–3 — настройка один раз.
Обновления курса бесплатные: когда выйдет новая версия, напишу сюда.
Повторно скачать — /mycourse. Вопрос по оплате — /paysupport.`;

// Новый продукт: добавь объект сюда (hidden: true, пока не готов), витрину — в showcase.ts, файлы — /setfiles.
const PRODUCTS: Product[] = [
  {
    id: "toon",
    button: "🎬 Мульты с ИИ-ведущим",
    title: "Мульты с ИИ-ведущим",
    hidden: false,
    priceStars: TOON_PRICE,
    invoiceTitle: "Мульты с ИИ-ведущим",
    invoiceDescription:
      "Курс RU + EN (PDF и HTML) и шаблон проекта: рисованные ролики со своим ведущим через Claude Code. Пишешь тему — получаешь мульт. Личная копия, обновления бесплатно.",
    invoiceLabel: "Курс",
    coverSlot: "toon",
    delivery: "personal",
    thanks: TOON_THANKS,
    fileCaptions: ["Курс «Мульты с ИИ-ведущим» — RU + EN, шаблон, промпты"],
    showcase: TOON_SHOWCASE,
  },
  {
    id: "pixelverse",
    button: "👾 PIXEL VERSE",
    title: "PIXEL VERSE · Мультстудия в кармане",
    hidden: false,
    priceStars: STAR_PRICE,
    invoiceTitle: INVOICE_TITLE,
    invoiceDescription: INVOICE_DESCRIPTION,
    invoiceLabel: "Курс",
    coverSlot: "pixelverse",
    delivery: "files",
    thanks: PIXEL_THANKS,
    fileCaptions: FILE_CAPTIONS,
    showcase: PIXEL_SHOWCASE,
  },
];

export function listAllProducts(): Product[] {
  return PRODUCTS;
}

export function listVisibleProducts(): Product[] {
  return PRODUCTS.filter((product) => !product.hidden);
}

export function getProduct(id: string): Product | undefined {
  return PRODUCTS.find((product) => product.id === id);
}

export function productIds(): string[] {
  return PRODUCTS.map((product) => product.id);
}

/** What the mini app may see: no file ids, no internal fields. */
export function publicCatalog() {
  return listVisibleProducts().map((product) => ({
    id: product.id,
    priceStars: product.priceStars,
    ...product.showcase,
  }));
}
