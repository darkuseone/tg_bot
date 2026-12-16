import type { FileIO } from "../src/telegram-files";

export class FakeIO implements FileIO {
  stored = new Map<string, Uint8Array>();
  sent: { chatId: number; fileId: string; caption?: string }[] = [];
  uploads: { chatId: number; bytes: Uint8Array; fileName: string; caption?: string }[] = [];
  failUpload = false;

  async download(fileId: string): Promise<Uint8Array> {
    const bytes = this.stored.get(fileId);
    if (!bytes) throw new Error(`no file ${fileId}`);
    return bytes.slice();
  }

  async sendById(chatId: number, fileId: string, caption?: string): Promise<void> {
    this.sent.push({ chatId, fileId, ...(caption ? { caption } : {}) });
  }

  async upload(chatId: number, bytes: Uint8Array, fileName: string, caption?: string): Promise<string> {
    if (this.failUpload) throw new Error("upload failed");
    this.uploads.push({ chatId, bytes, fileName, ...(caption ? { caption } : {}) });
    return `personal-${this.uploads.length}`;
  }
}
