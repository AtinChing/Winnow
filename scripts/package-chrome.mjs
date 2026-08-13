import { deflateRawSync } from 'node:zlib';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(root, 'dist');
const packageJson = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
const outputDirectory = resolve(root, 'chrome-artifacts');
const output = resolve(outputDirectory, `winnow-${packageJson.version}-chrome.zip`);

async function files(directory, base = directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const path = resolve(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Chrome package cannot contain symlinks: ${path}`);
    return entry.isDirectory() ? files(path, base) : [relative(base, path).replaceAll('\\', '/')];
  }));
  return nested.flat().sort();
}

const crcTable = Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  return crc >>> 0;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
  return (crc ^ 0xffffffff) >>> 0;
}

function header(size) {
  return Buffer.alloc(size);
}

const localParts = [];
const centralParts = [];
let offset = 0;

for (const path of await files(source)) {
  const name = Buffer.from(path, 'utf8');
  const contents = await readFile(resolve(source, path));
  const deflated = deflateRawSync(contents, { level: 9 });
  const compressed = deflated.byteLength < contents.byteLength ? deflated : contents;
  const method = compressed === deflated ? 8 : 0;
  const checksum = crc32(contents);
  const flags = 0x0800; // UTF-8 paths; sizes and CRC are written directly in the headers.
  const dosDate = 0x0021; // 1980-01-01, making the archive reproducible.

  const local = header(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(flags, 6);
  local.writeUInt16LE(method, 8);
  local.writeUInt16LE(0, 10);
  local.writeUInt16LE(dosDate, 12);
  local.writeUInt32LE(checksum, 14);
  local.writeUInt32LE(compressed.byteLength, 18);
  local.writeUInt32LE(contents.byteLength, 22);
  local.writeUInt16LE(name.byteLength, 26);
  local.writeUInt16LE(0, 28);
  localParts.push(local, name, compressed);

  const central = header(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(0x0314, 4); // ZIP 2.0, created on Unix.
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(flags, 8);
  central.writeUInt16LE(method, 10);
  central.writeUInt16LE(0, 12);
  central.writeUInt16LE(dosDate, 14);
  central.writeUInt32LE(checksum, 16);
  central.writeUInt32LE(compressed.byteLength, 20);
  central.writeUInt32LE(contents.byteLength, 24);
  central.writeUInt16LE(name.byteLength, 28);
  central.writeUInt16LE(0, 30);
  central.writeUInt16LE(0, 32);
  central.writeUInt16LE(0, 34);
  central.writeUInt16LE(0, 36);
  central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
  central.writeUInt32LE(offset, 42);
  centralParts.push(central, name);

  offset += local.byteLength + name.byteLength + compressed.byteLength;
}

const centralDirectory = Buffer.concat(centralParts);
const entryCount = centralParts.length / 2;
if (entryCount > 0xffff || offset > 0xffffffff || centralDirectory.byteLength > 0xffffffff) {
  throw new Error('Chrome package exceeds classic ZIP limits');
}

const end = header(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(0, 4);
end.writeUInt16LE(0, 6);
end.writeUInt16LE(entryCount, 8);
end.writeUInt16LE(entryCount, 10);
end.writeUInt32LE(centralDirectory.byteLength, 12);
end.writeUInt32LE(offset, 16);
end.writeUInt16LE(0, 20);

await rm(outputDirectory, { recursive: true, force: true });
await mkdir(outputDirectory, { recursive: true });
await writeFile(output, Buffer.concat([...localParts, centralDirectory, end]));
console.log(`Packaged ${entryCount} Chrome extension files at ${output}`);
