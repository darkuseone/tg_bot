import { crc32 as nodeCrc } from "node:zlib";
import type { Manifest } from "../src/personalize";

// Minimal STORE zip writer + manifest, mirroring the course build script.
export function buildFixture(files: { name: string; text: string }[], placeholder: string) {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  const entries: Manifest["entries"] = [];
  let offset = 0;
  const centralCrcAt: number[] = [];
  for (const file of files) {
    const data = enc.encode(file.text);
    const name = enc.encode(file.name);
    const crc = nodeCrc(data) >>> 0;
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    const dataStart = offset + local.length;
    const slots: number[] = [];
    const ph = enc.encode(placeholder);
    for (let i = 0; i + ph.length <= data.length; i++) {
      if (ph.every((b, j) => data[i + j] === b)) slots.push(i);
    }
    const chunks: { crc: number; len: number }[] = [];
    let prev = 0;
    for (const s of [...slots, data.length]) {
      const piece = data.subarray(prev, s);
      chunks.push({ crc: nodeCrc(piece) >>> 0, len: piece.length });
      prev = s + ph.length;
    }
    if (slots.length) {
      entries.push({ name: file.name, crcOffsets: [offset + 14], slots: slots.map((s) => dataStart + s), chunks });
    }
    const cen = new Uint8Array(46 + name.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cen.set(name, 46);
    centralCrcAt.push(slots.length ? entries.length - 1 : -1);
    central.push(cen);
    parts.push(local, data);
    offset += local.length + data.length;
  }
  const cdStart = offset;
  central.forEach((cen, i) => {
    const idx = centralCrcAt[i]!;
    if (idx >= 0) entries[idx]!.crcOffsets.push(offset + 16);
    parts.push(cen);
    offset += cen.length;
  });
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, offset - cdStart, true);
  ev.setUint32(16, cdStart, true);
  parts.push(end);
  offset += 22;
  const zip = new Uint8Array(offset);
  let at = 0;
  for (const p of parts) {
    zip.set(p, at);
    at += p.length;
  }
  const manifest: Manifest = { version: "t1", fileName: "course.zip", size: zip.length, placeholder, entries };
  return { zip, manifest };
}
