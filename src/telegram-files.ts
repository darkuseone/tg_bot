import { log } from "./log";
import { callTelegram } from "./telegram";

/** File operations the personal delivery needs. Real one talks to the Bot API; tests use a fake. */
export interface FileIO {
  /** getFile + download (Bot API serves files up to 20 MB). */
  download(fileId: string): Promise<Uint8Array>;
  sendById(chatId: number, fileId: string, caption?: string): Promise<void>;
  /** Uploads bytes as a document, returns the new file_id. */
  upload(chatId: number, bytes: Uint8Array, fileName: string, caption?: string): Promise<string>;
}

export function telegramFileIO(token: string): FileIO {
  return {
    async download(fileId) {
      const file = (await callTelegram(token, "getFile", { file_id: fileId })) as { file_path?: string };
      if (!file.file_path) throw new Error("telegram file has no path");
      const response = await fetch(`https://api.telegram.org/file/bot${token}/${file.file_path}`);
      if (!response.ok) {
        log("error", "telegram file download failed", { status: response.status });
        throw new Error("telegram download");
      }
      return new Uint8Array(await response.arrayBuffer());
    },
    async sendById(chatId, fileId, caption) {
      await callTelegram(token, "sendDocument", { chat_id: chatId, document: fileId, ...(caption ? { caption } : {}) });
    },
    async upload(chatId, bytes, fileName, caption) {
      const form = new FormData();
      form.set("chat_id", String(chatId));
      if (caption) form.set("caption", caption);
      form.set("document", new Blob([bytes], { type: "application/zip" }), fileName);
      const response = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, { method: "POST", body: form });
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        result?: { document?: { file_id?: string } };
      } | null;
      const id = data?.ok ? data.result?.document?.file_id : undefined;
      if (!id) {
        log("error", "telegram upload failed", { status: response.status });
        throw new Error("telegram upload");
      }
      return id;
    },
  };
}
