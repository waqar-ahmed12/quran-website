// Finds the spoken pieces in a recording of the teacher and groups them into items, so a cut list can be written.
// QAIDA-BUILD.md step 10 (the recordings). Reads 16-bit PCM WAV (tools/m4a-to-wav.ps1 makes one from a phone's .m4a).
//
//   node tools/segment-recording.js <recording.wav> [--json <out.json>] [--gap 0.45]
//
// A "piece" is a stretch louder than the room (each word, usually: "Alif", "zabar", "a"). Pieces closer together than
// --gap seconds (default 0.45) are one "item" ("Alif zabar a"). Nothing is cut or written except the optional JSON.
// It measures loudness only: it cannot tell which word is which, so the items still need an ear (the check page).
const fs = require('fs');

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); return i > -1 ? args[i + 1] : fallback; };
const wavPath = args[0];
if (!wavPath) { console.error('usage: node tools/segment-recording.js <recording.wav> [--json <out.json>] [--gap 0.45]'); process.exit(1); }
const ITEM_GAP = Number(option('--gap', '0.45'));

function readWav(file) {
  const b = fs.readFileSync(file);
  if (b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WAVE') throw new Error(`${file} is not a WAV file`);
  let p = 12, fmt = null;
  while (p + 8 <= b.length) {
    const id = b.toString('latin1', p, p + 4), size = b.readUInt32LE(p + 4), body = p + 8;
    if (id === 'fmt ') fmt = { format: b.readUInt16LE(body), channels: b.readUInt16LE(body + 2), rate: b.readUInt32LE(body + 4), bits: b.readUInt16LE(body + 14) };
    if (id === 'data') {
      if (!fmt || fmt.bits !== 16) throw new Error('expected 16-bit PCM');
      const frames = Math.floor(Math.min(size, b.length - body) / (2 * fmt.channels));
      const mono = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        let s = 0;
        for (let c = 0; c < fmt.channels; c++) s += b.readInt16LE(body + 2 * (i * fmt.channels + c));
        mono[i] = s / fmt.channels / 32768;
      }
      return { rate: fmt.rate, mono };
    }
    p = body + size + (size & 1);
  }
  throw new Error(`${file} has no audio in it`);
}

const { rate, mono } = readWav(wavPath);
const HOP = Math.round(rate * 0.01); // 10 ms frames
const nFrames = Math.floor(mono.length / HOP);
const dbOf = (p) => 10 * Math.log10(p + 1e-12);

// Loudness and zero-crossing rate (a hiss crosses zero far more often than a vowel) per frame.
const level = new Float64Array(nFrames), zcr = new Float64Array(nFrames);
for (let f = 0; f < nFrames; f++) {
  let e = 0, z = 0;
  for (let i = f * HOP; i < (f + 1) * HOP; i++) { e += mono[i] * mono[i]; if (i > 0 && (mono[i] >= 0) !== (mono[i - 1] >= 0)) z++; }
  level[f] = dbOf(e / HOP);
  zcr[f] = z / HOP;
}
const sortedLevels = Float64Array.from(level).sort();
const pct = (q) => sortedLevels[Math.min(nFrames - 1, Math.round(q * (nFrames - 1)))];
const floor = pct(0.1), loud = pct(0.99);
const ON = Math.max(floor + 14, loud - 40), OFF = Math.max(floor + 8, loud - 46);

// Pieces: on above ON, off below OFF; join gaps under 90 ms; drop blips under 70 ms.
let pieces = [], start = -1;
for (let f = 0; f < nFrames; f++) {
  if (start < 0 && level[f] >= ON) start = f;
  else if (start >= 0 && level[f] < OFF) { pieces.push([start, f]); start = -1; }
}
if (start >= 0) pieces.push([start, nFrames]);
const joined = [];
for (const pc of pieces) {
  const last = joined[joined.length - 1];
  if (last && pc[0] - last[1] < 9) last[1] = pc[1]; else joined.push([...pc]);
}
pieces = joined.filter(([a, b]) => b - a >= 7).map(([a, b]) => {
  let peak = -Infinity, hiss = 0;
  for (let f = a; f < b; f++) { peak = Math.max(peak, level[f]); if (zcr[f] > 0.25) hiss++; }
  return { from: a / 100, to: b / 100, len: (b - a) / 100, peakDb: Math.round(peak * 10) / 10, hissShare: Math.round((hiss / (b - a)) * 100) / 100 };
});

// Items: pieces closer than ITEM_GAP belong together.
const items = [];
for (const pc of pieces) {
  const last = items[items.length - 1];
  if (last && pc.from - last.to < ITEM_GAP) { last.pieces.push(pc); last.to = pc.to; } else items.push({ from: pc.from, to: pc.to, pieces: [pc] });
}

// The vowel an item ends on, by where its energy sits (a guess, for sorting files; the ear decides):
//   a: first formant high (550-1100 Hz);  i: low first formant and a strong second one (1700-3200 Hz);  u: all low.
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k), wi = Math.sin(ang * k);
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi, vi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr;
        re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
      }
    }
  }
}
const N = 2048;
function bands(centreSample) {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) { const s = mono[centreSample - N / 2 + i] || 0; re[i] = s * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1))); }
  fft(re, im);
  const band = (lo, hi) => { let e = 0; for (let k = Math.ceil((lo * N) / rate); k <= Math.floor((hi * N) / rate); k++) e += re[k] * re[k] + im[k] * im[k]; return dbOf(e); };
  return { L: band(200, 450), M: band(550, 1100), H: band(1700, 3200) };
}
function endVowel(item) {
  const last = item.pieces[item.pieces.length - 1];
  const voiced = [];
  for (let f = Math.round(last.to * 100) - 1; f >= Math.round(last.from * 100) && voiced.length < 15; f--) if (level[f] >= OFF + 6 && zcr[f] < 0.12) voiced.push(f);
  if (voiced.length < 5) return null;
  let M_L = 0, H_M = 0;
  for (const f of voiced) { const b = bands(f * HOP + (HOP >> 1)); M_L += b.M - b.L; H_M += b.H - Math.max(b.L, b.M); }
  return { MminusL: Math.round((M_L / voiced.length) * 10) / 10, HminusLM: Math.round((H_M / voiced.length) * 10) / 10 };
}
for (const it of items) it.endVowel = endVowel(it);

const r2 = (v) => Math.round(v * 100) / 100;
const gaps = pieces.slice(1).map((pc, i) => r2(pc.from - pieces[i].to));
const summary = {
  file: wavPath, seconds: r2(mono.length / rate), rate,
  roomDb: Math.round(floor), loudDb: Math.round(loud), pieces: pieces.length, items: items.length,
  piecesPerItem: items.map((it) => it.pieces.length).join(''),
};
{
  const ok = items.filter((it) => it.endVowel && it.to - it.from > 0.8);
  const med = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
  summary.endVowelMedian = { MminusL: med(ok.map((it) => it.endVowel.MminusL)), HminusLM: med(ok.map((it) => it.endVowel.HminusLM)), of: ok.length };
}
console.log(JSON.stringify(summary));
items.forEach((it, i) => {
  const parts = it.pieces.map((pc) => `${pc.from.toFixed(2)}-${pc.to.toFixed(2)}${pc.hissShare > 0.3 ? 's' : ''}`).join('  ');
  console.log(`${String(i + 1).padStart(3)}  ${it.from.toFixed(2).padStart(6)}  ${(it.to - it.from).toFixed(2)}s  [${it.pieces.length}]  ${parts}`);
});
if (option('--json')) fs.writeFileSync(option('--json'), JSON.stringify({ ...summary, gaps, items }, null, 1));
