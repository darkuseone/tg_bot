// Personal copy of a course archive: the buyer's Telegram ID is written into every file of the zip.
//
// The base zip is built once (course/build in the course repo) with STORE entries (no compression),
// so a fixed-length placeholder sits in the archive as plain bytes. The manifest lists where each
// placeholder is and the CRC-32 of the unchanged chunks between them. Here we only overwrite the
// placeholder bytes and combine CRCs — no scanning, no recompression — so it fits the tiny CPU budget
// of a Cloudflare Worker even for a 15–20 MB archive.

export interface ManifestEntry {
  name: string;
  /** Absolute offsets of the CRC-32 field: local file header and central directory. */
  crcOffsets: number[];
  /** Absolute offsets of placeholders inside this entry's data, ascending. */
  slots: number[];
  /** CRC-32 and length of each unchanged chunk: before slot 0, between slots, after the last slot. */
  chunks: { crc: number; len: number }[];
}

export interface Manifest {
  version: string;
  fileName: string;
  size: number;
  placeholder: string;
  entries: ManifestEntry[];
}

const POLY = 0xedb88320;
const TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ POLY : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = (TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8)) >>> 0;
  return (c ^ 0xffffffff) >>> 0;
}

// GF(2) polynomial arithmetic, as in zlib's crc32_combine (multmodp / x2nmodp).
function multmodp(a: number, b: number): number {
  let m = 0x80000000;
  let p = 0;
  for (;;) {
    if (a & m) {
      p = (p ^ b) >>> 0;
      if ((a & (m - 1)) === 0) break;
    }
    m >>>= 1;
    b = b & 1 ? ((b >>> 1) ^ POLY) >>> 0 : b >>> 1;
  }
  return p >>> 0;
}

const X2N = (() => {
  const table = new Uint32Array(32);
  let p = 0x40000000; // x^1
  table[0] = p;
  for (let n = 1; n < 32; n++) table[n] = p = multmodp(p, p);
  return table;
})();

function x2nmodp(n: number, k: number): number {
  let p = 0x80000000; // x^0
  while (n) {
    if (n & 1) p = multmodp(X2N[k & 31]!, p);
    n = Math.floor(n / 2);
    k++;
  }
  return p;
}

/** CRC of A+B from crc(A), crc(B) and len(B). */
export function crc32Combine(crcA: number, crcB: number, lenB: number): number {
  return (multmodp(x2nmodp(lenB, 3), crcA) ^ crcB) >>> 0;
}

export function stampFor(placeholder: string, userId: number): Uint8Array {
  const text = String(userId);
  if (text.length > placeholder.length) throw new Error("telegram id is longer than the placeholder");
  return new TextEncoder().encode(text.padEnd(placeholder.length, " "));
}

export function parseManifest(raw: unknown): Manifest | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  if (typeof m.version !== "string" || typeof m.fileName !== "string" || typeof m.placeholder !== "string") return null;
  if (typeof m.size !== "number" || !Array.isArray(m.entries)) return null;
  if (!/^[\x20-\x7e]{8,64}$/.test(m.placeholder)) return null;
  const entries: ManifestEntry[] = [];
  for (const item of m.entries) {
    if (!item || typeof item !== "object") return null;
    const e = item as Record<string, unknown>;
    if (!Array.isArray(e.crcOffsets) || !Array.isArray(e.slots) || !Array.isArray(e.chunks)) return null;
    if (e.chunks.length !== e.slots.length + 1) return null;
    entries.push({
      name: typeof e.name === "string" ? e.name : "",
      crcOffsets: e.crcOffsets.map(Number),
      slots: e.slots.map(Number),
      chunks: e.chunks.map((c) => {
        const chunk = c as Record<string, unknown>;
        return { crc: Number(chunk.crc) >>> 0, len: Number(chunk.len) };
      }),
    });
  }
  return { version: m.version, fileName: m.fileName, size: m.size, placeholder: m.placeholder, entries };
}

/** Writes the buyer's ID into the archive in place. Throws if the archive does not match the manifest. */
export function personalizeZip(zip: Uint8Array, manifest: Manifest, userId: number): Uint8Array {
  if (zip.length !== manifest.size) throw new Error("archive size does not match the manifest");
  const placeholder = new TextEncoder().encode(manifest.placeholder);
  const stamp = stampFor(manifest.placeholder, userId);
  const stampCrc = crc32(stamp);
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  for (const entry of manifest.entries) {
    for (const slot of entry.slots) {
      for (let i = 0; i < placeholder.length; i++) {
        if (zip[slot + i] !== placeholder[i]) throw new Error(`placeholder not found in ${entry.name}`);
      }
      zip.set(stamp, slot);
    }
    let crc = entry.chunks[0]!.crc;
    for (let i = 0; i < entry.slots.length; i++) {
      crc = crc32Combine(crc, stampCrc, stamp.length);
      const chunk = entry.chunks[i + 1]!;
      crc = crc32Combine(crc, chunk.crc, chunk.len);
    }
    for (const offset of entry.crcOffsets) view.setUint32(offset, crc, true);
  }
  return zip;
}
