import { getProduct, listAllProducts, type Product } from "./catalog";
import { log, safeError } from "./log";
import { parseManifest, personalizeZip, type Manifest } from "./personalize";
import type { Repo, StoredFile } from "./repo";
import type { FileIO } from "./telegram-files";

export interface DeliveryDeps {
  repo: Repo;
  io: FileIO;
  now: () => Date;
  notifyAdmin: (text: string) => Promise<void>;
}

/** A copy that takes longer than this is treated as lost and may be built again. */
const LEASE_MS = 5 * 60 * 1000;

export type SendResult = "sent" | "missing" | "failed";

export function personalProducts(): string[] {
  return listAllProducts()
    .filter((product) => product.delivery === "personal")
    .map((product) => product.id);
}

export function readManifest(files: StoredFile[]): Manifest | null {
  const row = files.find((file) => file.kind === "manifest");
  if (!row?.caption) return null;
  try {
    return parseManifest(JSON.parse(row.caption));
  } catch {
    return null;
  }
}

export function personalFileName(manifest: Manifest, userId: number): string {
  const dot = manifest.fileName.lastIndexOf(".");
  const stem = dot > 0 ? manifest.fileName.slice(0, dot) : manifest.fileName;
  return `${stem}-${userId}.zip`;
}

/** Sends the buyer's own copy: from cache if this version was already built for them. */
export async function sendPersonalCopy(deps: DeliveryDeps, userId: number, product: Product): Promise<SendResult> {
  const files = await deps.repo.listProductFiles(product.id);
  const base = files.find((file) => file.kind === "base");
  const manifest = readManifest(files);
  if (!base || !manifest) return "missing";
  const caption = product.fileCaptions[0];
  try {
    const cached = await deps.repo.getPersonalFile(userId, product.id, manifest.version);
    if (cached) {
      await deps.io.sendById(userId, cached, caption);
      return "sent";
    }
    const zip = personalizeZip(await deps.io.download(base.fileId), manifest, userId);
    const fileId = await deps.io.upload(userId, zip, personalFileName(manifest, userId), caption);
    await deps.repo.savePersonalFile(userId, product.id, manifest.version, fileId, deps.now().toISOString());
    return "sent";
  } catch (error) {
    log("error", "personal copy failed", { error: safeError(error) });
    return "failed";
  }
}

/** Delivers one paid purchase once: lease → build/send → delivered. Safe to call from webhook and cron. */
export async function deliverPurchase(
  deps: DeliveryDeps,
  purchase: { chargeId: string; userId: number; product: string },
): Promise<SendResult | "busy"> {
  const product = getProduct(purchase.product);
  if (!product || product.delivery !== "personal") return "missing";
  const now = deps.now();
  const claimed = await deps.repo.claimDelivery(
    purchase.chargeId,
    now.toISOString(),
    new Date(now.getTime() - LEASE_MS).toISOString(),
  );
  if (!claimed) return "busy";
  const result = await sendPersonalCopy(deps, purchase.userId, product);
  if (result === "sent") {
    await deps.repo.markDelivered(purchase.chargeId);
    return result;
  }
  // The lease stays: the cron retries after LEASE_MS, so the owner is not pinged every minute.
  await deps.notifyAdmin(
    result === "missing"
      ? `Покупка ${product.title} оплачена, но архива курса нет. Загрузи: /setfiles ${product.id}\nuser ${purchase.userId}`
      : `Не смог собрать личную копию ${product.title}. Повторю через 5 минут.\nuser ${purchase.userId}`,
  );
  return result;
}

/** Cron: one copy per run (free plan: little CPU and 50 subrequests per invocation). */
export async function drainDeliveries(deps: DeliveryDeps): Promise<number> {
  const stale = new Date(deps.now().getTime() - LEASE_MS).toISOString();
  const pending = await deps.repo.listPendingDeliveries(personalProducts(), stale, 1);
  let sent = 0;
  for (const purchase of pending) {
    if ((await deliverPurchase(deps, purchase)) === "sent") sent += 1;
  }
  return sent;
}
