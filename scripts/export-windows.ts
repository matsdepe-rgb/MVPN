import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGateShiftCSharpSource, buildGateShiftExeBuilderCmd } from '../windows/GateShiftApp.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const outDir = path.resolve(rootDir, process.argv[2] || 'build');

fs.mkdirSync(outDir, { recursive: true });

// 1. Export standalone C# source & one-click .cmd installer
const csSource = buildGateShiftCSharpSource();
const cmdBundle = buildGateShiftExeBuilderCmd();

fs.writeFileSync(path.join(outDir, 'MVPN.cs'), csSource, 'utf8');
fs.writeFileSync(path.join(outDir, 'MVPN-Windows11-Setup.cmd'), cmdBundle, 'utf8');

// 2. Wrap the PNG shield logo inside a standard 256x256 single-image .ico container for csc.exe /win32icon
const logoPath = path.join(rootDir, 'public/assets/aistudio/Build__Logo___1__f13aa236.png');
if (fs.existsSync(logoPath)) {
  const pngBytes = fs.readFileSync(logoPath);
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // icon type
  header.writeUInt16LE(1, 4); // image count
  header.writeUInt8(0, 6);    // 256px width (0 = 256 in ICO spec)
  header.writeUInt8(0, 7);    // 256px height
  header.writeUInt8(0, 8);    // palette
  header.writeUInt8(0, 9);    // reserved
  header.writeUInt16LE(1, 10); // color planes
  header.writeUInt16LE(32, 12); // bits per pixel
  header.writeUInt32LE(pngBytes.length, 14);
  header.writeUInt32LE(22, 18); // offset of image data
  fs.writeFileSync(path.join(outDir, 'MVPN.ico'), Buffer.concat([header, pngBytes]));
}

console.log(`Exported MVPN Windows assets to ${outDir}`);
