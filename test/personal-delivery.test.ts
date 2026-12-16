import { describe, expect, it } from "vitest";
import { drainDeliveries } from "../src/delivery";
import { buildInvoicePayload } from "../src/payload";
import { callbackUpdate, commandUpdate, paymentUpdate, user, withBot } from "./harness";
import { FakeIO } from "./fake-io";
import { MemoryRepo } from "./memory-repo";
import { buildFixture } from "./zip-fixture";

const PH = "@@TGID@@@@@@@@@@";
let seq = 1000;

function docUpdate(fileId: string, fileName: string, fileSize: number, userId = 42) {
  return {
    update_id: seq++,
    message: {
      message_id: seq,
      date: 1_700_000_000,
      chat: { id: userId, type: "private" as const },
      from: user(userId),
      document: { file_id: fileId, file_unique_id: fileId, file_name: fileName, file_size: fileSize },
    },
  };
}

function course(version: string) {
  const { zip, manifest } = buildFixture(
    [
      { name: "course-ru.html", text: `<footer>Личная копия · Telegram ID ${PH}</footer>` },
      { name: "course-en.pdf", text: `BT (${PH}) Tj ET` },
      { name: "template/README.md", text: "no stamp" },
    ],
    PH,
  );
  manifest.version = version;
  manifest.fileName = "toon-course.zip";
  return { zip, manifest };
}

async function upload(io: FakeIO, handle: (u: unknown) => Promise<void>, version: string) {
  const { zip, manifest } = course(version);
  io.stored.set(`zip-${version}`, zip);
  io.stored.set(`map-${version}`, new TextEncoder().encode(JSON.stringify(manifest)));
  await handle(commandUpdate("/setfiles toon", 42));
  await handle(docUpdate(`zip-${version}`, "toon-course.zip", zip.length));
  await handle(docUpdate(`map-${version}`, "toon-course.wm.json", 99));
  await handle(commandUpdate("/done", 42));
}

function stampedText(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

describe("personal course copies", () => {
  it("stores the archive with its map and refuses a mismatched pair", async () => {
    await withBot({}, async ({ repo, io, calls, handle }) => {
      const { zip } = course("v1");
      const { manifest } = course("v1");
      io.stored.set("zip", zip);
      io.stored.set("map", new TextEncoder().encode(JSON.stringify({ ...manifest, size: 5 })));
      await handle(commandUpdate("/setfiles toon", 42));
      await handle(docUpdate("zip", "toon-course.zip", zip.length));
      await handle(docUpdate("map", "toon-course.wm.json", 10));
      await handle(commandUpdate("/done", 42));
      expect(calls.at(-1)?.body.text).toContain("от разных сборок");
      expect(repo.files.get("toon")).toBeUndefined();

      await upload(io, handle, "v1");
      const files = repo.files.get("toon") ?? [];
      expect(files.map((f) => f.kind)).toEqual(["base", "manifest"]);
      expect(String(calls.at(-1)?.body.text)).toContain("версия v1");
    });
  });

  it("sends the buyer a zip with their id once, then from cache, then a new version", async () => {
    await withBot({}, async ({ repo, io, calls, handle }) => {
      await upload(io, handle, "v1");
      const payload = buildInvoicePayload("toon", 7, 1);
      await handle(paymentUpdate(payload, 999, "charge-toon", 7));
      expect(io.uploads).toHaveLength(1);
      const sent = io.uploads[0]!;
      expect(sent.chatId).toBe(7);
      expect(sent.fileName).toBe("toon-course-7.zip");
      const text = stampedText(sent.bytes);
      expect(text).toContain("Telegram ID 7               ");
      expect(text).not.toContain("@@TGID");
      expect(text).toContain("no stamp");
      expect(repo.purchases[0]?.delivered).toBe(true);
      expect(calls.some((c) => c.method === "sendMessage" && String(c.body.text).includes("Новая покупка"))).toBe(true);

      // the same payment again: nothing new
      await handle(paymentUpdate(payload, 999, "charge-toon", 7));
      expect(io.uploads).toHaveLength(1);

      // /mycourse → cached file id
      await handle(callbackUpdate("p:toon:files", 7));
      expect(io.sent).toEqual([{ chatId: 7, fileId: "personal-1", caption: expect.any(String) }]);
      expect(io.uploads).toHaveLength(1);

      // new version → a fresh copy for the same buyer
      await upload(io, handle, "v2");
      await handle(callbackUpdate("p:toon:files", 7));
      expect(io.uploads).toHaveLength(2);
    });
  });

  it("keeps the purchase pending when the archive is missing and the cron delivers it later", async () => {
    const repo = new MemoryRepo();
    const io = new FakeIO();
    await withBot({ repo, io }, async ({ calls, handle }) => {
      await handle(paymentUpdate(buildInvoicePayload("toon", 9, 1), 999, "charge-9", 9));
      expect(io.uploads).toHaveLength(0);
      expect(repo.purchases[0]?.delivered).toBe(false);
      expect(calls.some((c) => String(c.body.text ?? "").includes("архива курса нет"))).toBe(true);
      await upload(io, handle, "v1");
    });
    const later = { repo, io, now: () => new Date("2026-10-31T00:10:00.000Z"), notifyAdmin: async () => undefined };
    expect(await drainDeliveries(later)).toBe(1);
    expect(io.uploads[0]?.chatId).toBe(9);
    expect(repo.purchases[0]?.delivered).toBe(true);
    expect(await drainDeliveries(later)).toBe(0);
  });

  it("does not touch PIXEL VERSE delivery", async () => {
    await withBot({}, async ({ repo, io, calls, handle }) => {
      await repo.replaceProductFiles("pixelverse", [
        { fileId: "pdf-1", fileName: "course.pdf", caption: "Курс", kind: "document" },
      ]);
      await handle(paymentUpdate(buildInvoicePayload("pixelverse", 7, 1), 990, "charge-px", 7));
      expect(calls.some((c) => c.method === "sendDocument" && c.body.document === "pdf-1")).toBe(true);
      expect(io.uploads).toHaveLength(0);
      expect(repo.purchases[0]?.delivered).toBe(true);
    });
  });

  it("sends an update notice only to buyers of that product", async () => {
    await withBot({}, async ({ repo, handle }) => {
      await handle(commandUpdate("/start", 5));
      await handle(paymentUpdate(buildInvoicePayload("toon", 7, 1), 999, "charge-a", 7));
      await handle(commandUpdate("/update toon", 42));
      await handle({
        update_id: seq++,
        message: { message_id: seq, date: 1, chat: { id: 42, type: "private" }, from: user(42), text: "Вышла v2 — /mycourse" },
      });
      await handle(callbackUpdate("bc:ok", 42));
      expect(repo.recipients.map((r) => r.userId)).toEqual([7]);
    });
  });
});
