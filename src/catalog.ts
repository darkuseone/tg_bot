import {
  FILE_CAPTIONS,
  INVOICE_DESCRIPTION,
  INVOICE_TITLE,
  PIXEL_BENEFITS,
  PIXEL_CHECKOUT,
  PIXEL_FAQ,
  PIXEL_HOME,
  PIXEL_INSIDE,
  PIXEL_MONEY,
  PIXEL_THANKS,
  STAR_PRICE,
} from "./texts";
import { AIHOST_SHOWCASE, PIXELVERSE_SHOWCASE, type Showcase } from "./showcase";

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
  coverFile: string;
  screens: {
    home: string;
    inside: string;
    benefits: string;
    money: string;
    faq: string;
    checkout: string;
    thanks: string;
  };
  fileCaptions: string[];
  showcase: Showcase;
}

// Новый продукт: добавь объект сюда (hidden: true, пока не готов), опиши витрину в showcase.ts
// и загрузи файлы командой /setfiles. Порядок здесь = порядок карточек в Mini App.
const PRODUCTS: Product[] = [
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
    coverFile: "pixelverse-cover.jpg",
    screens: {
      home: PIXEL_HOME,
      inside: PIXEL_INSIDE,
      benefits: PIXEL_BENEFITS,
      money: PIXEL_MONEY,
      faq: PIXEL_FAQ,
      checkout: PIXEL_CHECKOUT,
      thanks: PIXEL_THANKS,
    },
    fileCaptions: FILE_CAPTIONS,
    showcase: PIXELVERSE_SHOWCASE,
  },
  {
    id: "aihost",
    button: "🎬 Мульты с ИИ-ведущим",
    title: "Мульты с ИИ-ведущим",
    hidden: true,
    priceStars: 999,
    invoiceTitle: "Мульты с ИИ-ведущим",
    invoiceDescription:
      "Курс: как делать рисованные мульты со своим ведущим через Claude Code. Методичка RU + EN и шаблон проекта.",
    invoiceLabel: "Курс",
    coverSlot: "aihost",
    coverFile: "aihost-cover.jpg",
    screens: {
      home: AIHOST_SHOWCASE.lead,
      inside: "",
      benefits: "",
      money: "",
      faq: "",
      checkout: "",
      thanks: `Готово! Курс «Мульты с ИИ-ведущим» уже здесь 🎉
Лови файлы ниже: методичку на русском и английском и шаблон проекта.
Файлы всегда можно скачать заново: /mycourse
Вопросы по оплате: /paysupport`,
    },
    fileCaptions: ["Методичка (RU)", "Методичка (EN)", "Шаблон проекта"],
    showcase: AIHOST_SHOWCASE,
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
