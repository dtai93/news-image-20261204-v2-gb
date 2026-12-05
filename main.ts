// Copies the rendered front page (entry.png, beside this file) to
// $MAKEFUN_OUTPUT_DIR/entry.png (default /output) after sanity checks.
// Plain copy => running it twice writes byte-identical output.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, 'entry.png');
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const dst = path.join(outDir, 'entry.png');

const buf = fs.readFileSync(src);
const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
if (buf.length < 33 || sig.some((b, i) => buf[i] !== b)) throw new Error('entry.png: bad PNG signature');
if (buf.toString('ascii', 12, 16) !== 'IHDR') throw new Error('entry.png: missing IHDR chunk');
const width = buf.readUInt32BE(16);
const height = buf.readUInt32BE(20);
if (width !== 1024 || height !== 1024) throw new Error(`entry.png: expected 1024x1024, got ${width}x${height}`);
if (buf.length > 1024 * 1024) throw new Error(`entry.png: ${buf.length} bytes exceeds 1 MiB`);

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(dst, buf);
console.log(`entry.png OK: ${width}x${height}, ${buf.length} bytes -> ${dst}`);
