const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const cache = path.join(root, '.si-cache');
const assets = path.join(root, 'native/assets/si');
const libs = path.join(root, 'native/libs');
async function download(url, target, hash) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (!fs.existsSync(target)) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`);
    fs.writeFileSync(target, Buffer.from(await response.arrayBuffer()));
  }
  if (crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex') !== hash) {
    throw new Error(`Checksum mismatch: ${path.basename(target)}`);
  }
}
(async () => {
  await download('https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.3/sherpa-onnx-2.0.3.aar', path.join(libs, 'sherpa-onnx-2.0.3.aar'), '4c766e2e74c9d33d595338c21fe3b305c73ba45d47e96a235675c33142a2ec50');
  await download('https://huggingface.co/csukuangfj/speaker-embedding-models/resolve/8be2a75/3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx', path.join(assets, 'campplus.onnx'), '357a834f702b80161e5b981182c038e18553c1f2ca752ed6cec2052365d4129b');
  const zip = path.join(cache, 'vosk.zip');
  await download('https://alphacephei.com/vosk/models/vosk-model-small-es-0.42.zip', zip, '09b239888f633ef2f0b4e09736e3d9936acfd810bc65d53fad45261762c6511f');
  if (process.platform === 'win32') {
    const quote = value => "'" + value.replaceAll("'", "''") + "'";
    execFileSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath ${quote(zip)} -DestinationPath ${quote(cache)} -Force`]);
  } else execFileSync('unzip', ['-o', '-q', zip, '-d', cache]);
  fs.cpSync(path.join(cache, 'vosk-model-small-es-0.42'), path.join(assets, 'vosk'), { recursive: true });
  console.log('SI models and runtime verified and ready.');
})().catch(error => { console.error(error.message); process.exitCode = 1; });
