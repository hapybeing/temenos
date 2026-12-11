import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve, normalize } from 'node:path';
import { inflateRawSync } from 'node:zlib';

const ASSET_PACK_URL =
  'https://drive.google.com/uc?export=download&id=1nMrqtO-Ho9tNaiBf0rVoY6LxU6ograB6';

const SENTINELS = [
  'public/assets/models/apollo.glb',
  'public/assets/models/poseidon.glb',
  'public/assets/models/heracles.glb',
  'public/assets/models/aphrodite.glb',
  'public/assets/models/persephone.glb',
  'public/assets/env/aegean_sunset_1k.hdr',
  'public/assets/tex/marble_diff.jpg',
  'public/assets/tex/stone_diff.jpg'
];

function extractZip(buffer, outDir) {
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid ZIP archive: EOCD record not found');
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  let offset = cdOffset;
  let extracted = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error('Invalid ZIP central directory header');
    }

    const compression = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);

    const fileName = buffer.toString('utf8', offset + 46, offset + 46 + nameLen);
    offset += 46 + nameLen + extraLen + commentLen;

    if (fileName.endsWith('/')) continue;

    const cleanRel = normalize(fileName).replace(/^(\.\.[/\\])+/, '');
    if (!cleanRel.startsWith('public/')) continue;

    const destPath = resolve(outDir, cleanRel);

    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = buffer.subarray(dataStart, dataStart + compressedSize);

    let fileData;
    if (compression === 0) {
      fileData = rawSlice;
    } else if (compression === 8) {
      fileData = inflateRawSync(rawSlice);
    } else {
      throw new Error(`Unsupported ZIP compression method ${compression} for ${fileName}`);
    }

    mkdirSync(dirname(destPath), { recursive: true });
    writeFileSync(destPath, fileData);
    extracted++;
  }

  return extracted;
}

async function main() {
  const root = process.cwd();
  if (SENTINELS.every((rel) => existsSync(resolve(root, rel)))) {
    console.log('[temenos] Museum GLB sculptures, HDRI, PBR maps, and WASM already present.');
    return;
  }

  console.log('[temenos] Fetching museum GLB sculptures, HDRI, PBR maps, and rebuilt WASM...');
  const res = await fetch(ASSET_PACK_URL, { redirect: 'follow' });
  if (!res.ok) {
    throw new Error(`Failed to fetch asset pack: HTTP ${res.status} ${res.statusText}`);
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  const count = extractZip(buffer, root);
  console.log(`[temenos] Extracted ${count} museum binary assets into public/.`);
}

main().catch((err) => {
  console.error('[temenos] Asset sync error:', err);
  process.exit(1);
});
