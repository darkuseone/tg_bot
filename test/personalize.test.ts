import { describe, expect, it } from "vitest";
import { crc32 as nodeCrc } from "node:zlib";
import { crc32, crc32Combine, parseManifest, personalizeZip } from "../src/personalize";
import { buildFixture } from "./zip-fixture";

const PH = "@@TGID@@@@@@@@@@";

function readEntries(zip: Uint8Array) {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const out: { name: string; data: Uint8Array; crc: number; cdCrc: number }[] = [];
  const eocd = zip.length - 22;
  let cd = v.getUint32(eocd + 16, true);
  const count = v.getUint16(eocd + 10, true);
  for (let i = 0; i < count; i++) {
    const nameLen = v.getUint16(cd + 28, true);
    const local = v.getUint32(cd + 42, true);
    const size = v.getUint32(cd + 20, true);
    const ln = v.getUint16(local + 26, true);
    const start = local + 30 + ln;
    out.push({
      name: new TextDecoder().decode(zip.subarray(cd + 46, cd + 46 + nameLen)),
      data: zip.subarray(start, start + size),
      crc: v.getUint32(local + 14, true),
      cdCrc: v.getUint32(cd + 16, true),
    });
    cd += 46 + nameLen;
  }
  return out;
}

describe("personalize", () => {
  it("crc32 matches zlib and combines", () => {
    const a = new TextEncoder().encode("hello ");
    const b = new TextEncoder().encode("world, привет");
    expect(crc32(a)).toBe(nodeCrc(a) >>> 0);
    expect(crc32Combine(crc32(a), crc32(b), b.length)).toBe(nodeCrc(Buffer.concat([a, b])) >>> 0);
    expect(crc32Combine(crc32(a), 0, 0)).toBe(crc32(a));
  });

  it("writes the id into every file and keeps CRCs valid", () => {
    const { zip, manifest } = buildFixture(
      [
        { name: "course-ru.html", text: `<p>Личная копия: ${PH}</p>`.repeat(50) },
        { name: "plain.txt", text: "no stamp here" },
        { name: "course-en.pdf", text: `%PDF (${PH}) xx (${PH})\n` },
        { name: "start.md", text: `${PH}` },
      ],
      PH,
    );
    const parsed = parseManifest(JSON.parse(JSON.stringify(manifest)))!;
    personalizeZip(zip, parsed, 123456789);
    for (const e of readEntries(zip)) {
      const text = new TextDecoder().decode(e.data);
      expect(text).not.toContain("@@TGID");
      expect(e.crc).toBe(nodeCrc(e.data) >>> 0);
      expect(e.cdCrc).toBe(e.crc);
      if (e.name !== "plain.txt") expect(text).toContain("123456789");
    }
  });

  it("refuses an archive that does not match", () => {
    const { zip, manifest } = buildFixture([{ name: "a.txt", text: `x${PH}` }], PH);
    expect(() => personalizeZip(zip.slice(1), manifest, 1)).toThrow();
    personalizeZip(zip, manifest, 1);
    expect(() => personalizeZip(zip, manifest, 2)).toThrow(/placeholder/);
  });
});
