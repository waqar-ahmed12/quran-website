// Measures every recording of the teacher and every clip cut from them, finds what is inconsistent, labels the 27 Nov
// spelled items by comparing them with the 19 Nov letter and mark names, and writes what the sound lab
// (tools/sound-lab.html) needs. QAIDA-BUILD.md step 10; what it found: docs/recordings/sound-quality.md.
//
//   node tools/audio-report.js            writes recordings-inbox/sound-lab/{sources,clips}.json and prints a summary
//
// Reads the recordings in recordings-inbox/ (git-ignored) and the clips on the site (site/qaida/audio/). Writes only
// into recordings-inbox/sound-lab/.
const fs = require('fs');
const path = require('path');
const D = require('./voice-dsp.js');

const ROOT = path.join(__dirname, '..');
const INBOX = path.join(ROOT, 'recordings-inbox');
const OUT = path.join(INBOX, 'sound-lab');
const SITE_AUDIO = path.join(ROOT, 'site', 'qaida', 'audio');
const NOV19 = path.join(INBOX, '19 Nov audios 4 files');
const NOV27 = path.join(INBOX, '27-nov');
const r1 = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null);
const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null);

// --------------------------------------------------------------------------------------------------------- sources
// 19 Nov: both channels are the same samples (one microphone), so either will do. 27 Nov: two microphones half a
// millisecond apart; the right one is the near one (about 10 dB louder, 8 dB more above the room), and mixing them
// would cancel parts of the voice, so the right channel alone is used.
const SOURCES = [
  { id: 'n19-names', session: '19 Nov', dir: NOV19, file: 'Arabic alphabet.wav', channel: 0, title: 'Letter names' },
  { id: 'n19-zabar', session: '19 Nov', dir: NOV19, file: 'zabar.wav', channel: 0, title: 'Sounds with zabar' },
  { id: 'n19-zair', session: '19 Nov', dir: NOV19, file: 'zair.wav', channel: 0, title: 'Sounds with zair' },
  { id: 'n19-paish', session: '19 Nov', dir: NOV19, file: 'paish.wav', channel: 0, title: 'Sounds with paish' },
  ...['0739', '0741', '0742', '0743', '0746', '0747', '0748', '0751'].map((t) => (
    { id: `n27-${t}`, session: '27 Nov', dir: NOV27, file: `27-nov-${t}.wav`, channel: 1, title: `27 Nov, ${t.slice(0, 2)}.${t.slice(2)} am` })),
];
const urlOf = (dir, file) => `/${path.relative(ROOT, path.join(dir, file)).split(path.sep).map(encodeURIComponent).join('/')}`;

function loadSource(s) {
  const { rate, channels } = D.parseWav(fs.readFileSync(path.join(s.dir, s.file)));
  return { rate, channels, signal: D.channelOf(channels, s.channel) };
}

// Pitch, by YIN on a copy at 11.025 kHz (plenty for a voice's fundamental): 30 ms windows every 10 ms, 70-400 Hz.
function pitchTrack(x, rate) {
  const lo = 11025, y = D.resample(x, rate, lo), W = Math.round(0.03 * lo), hop = Math.round(0.01 * lo);
  const tMin = Math.floor(lo / 400), tMax = Math.ceil(lo / 70), out = [];
  const d = new Float64Array(tMax + 1);
  for (let s = 0; s + W + tMax < y.length; s += hop) {
    let energy = 0;
    for (let j = 0; j < W; j++) energy += y[s + j] * y[s + j];
    if (D.powDb(energy / W) < -55) { out.push({ t: s / lo, f0: 0, db: D.powDb(energy / W) }); continue; } // silence
    d[0] = 1;
    let run = 0, f0 = 0;
    for (let tau = 1; tau <= tMax; tau++) {
      let sum = 0;
      for (let j = 0; j < W; j++) { const v = y[s + j] - y[s + j + tau]; sum += v * v; }
      run += sum;
      d[tau] = run > 0 ? (sum * tau) / run : 1;
    }
    for (let tau = tMin; tau < tMax; tau++) {
      if (d[tau] < 0.15 && d[tau] <= d[tau + 1]) {
        const a = d[tau - 1], b = d[tau], c = d[tau + 1], den = a - 2 * b + c;
        f0 = lo / (tau + (den ? (0.5 * (a - c)) / den : 0));
        break;
      }
    }
    out.push({ t: s / lo, f0, db: D.powDb(energy / W) });
  }
  return out;
}
const semitones = (f, ref) => 12 * Math.log2(f / ref);

// MFCCs for comparing words: 25 ms frames every 10 ms, 26 mel bands 100-7600 Hz, coefficients 1-12.
function mfcc(x, rate) {
  const frame = Math.round(0.025 * rate), hop = Math.round(0.01 * rate), nfft = 2048, bins = nfft / 2 + 1, nMel = 26;
  const mel = (f) => 2595 * Math.log10(1 + f / 700), imel = (m) => 700 * (10 ** (m / 2595) - 1);
  const edges = Array.from({ length: nMel + 2 }, (_, i) => imel(mel(100) + (i * (mel(7600) - mel(100))) / (nMel + 1)));
  const fb = [];
  for (let m = 1; m <= nMel; m++) {
    const w = new Float64Array(bins);
    for (let k = 0; k < bins; k++) {
      const f = (k * rate) / nfft;
      if (f > edges[m - 1] && f < edges[m + 1]) w[k] = f <= edges[m] ? (f - edges[m - 1]) / (edges[m] - edges[m - 1]) : (edges[m + 1] - f) / (edges[m + 1] - edges[m]);
    }
    fb.push(w);
  }
  const ham = Float64Array.from({ length: frame }, (_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (frame - 1)));
  const re = new Float64Array(nfft), im = new Float64Array(nfft), P = new Float64Array(bins), logE = new Float64Array(nMel);
  const frames = [];
  for (let s = 1; s + frame <= x.length; s += hop) {
    re.fill(0); im.fill(0);
    let energy = 0;
    for (let i = 0; i < frame; i++) { const v = (x[s + i] - 0.97 * x[s + i - 1]) * ham[i]; re[i] = v; energy += v * v; }
    D.fft(re, im);
    for (let k = 0; k < bins; k++) P[k] = re[k] * re[k] + im[k] * im[k];
    for (let m = 0; m < nMel; m++) { let e = 0; const w = fb[m]; for (let k = 0; k < bins; k++) if (w[k]) e += w[k] * P[k]; logE[m] = Math.log(e + 1e-10); }
    const c = new Float64Array(12);
    for (let q = 1; q <= 12; q++) { let v = 0; for (let m = 0; m < nMel; m++) v += logE[m] * Math.cos((Math.PI * q * (m + 0.5)) / nMel); c[q - 1] = v; }
    frames.push({ c, db: D.powDb(energy / frame) });
  }
  return frames;
}
const dist = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) { const v = a[i] - b[i]; s += v * v; } return Math.sqrt(s); };
// Keep only the frames between the first and last within 30 dB of the loudest (a template's own silence is dropped).
function trimFrames(frames) {
  const top = Math.max(...frames.map((f) => f.db));
  let a = 0, b = frames.length - 1;
  while (a < b && frames[a].db < top - 30) a++;
  while (b > a && frames[b].db < top - 30) b--;
  return frames.slice(a, b + 1);
}
// The template anywhere inside the item (the mark's name): free start and end; cost per step of the best path.
function dtwAnywhere(T, X) {
  const I = T.length, J = X.length;
  let prev = new Float64Array(J), cur = new Float64Array(J), pl = new Float64Array(J), cl = new Float64Array(J);
  for (let i = 0; i < I; i++) {
    for (let j = 0; j < J; j++) {
      const d = dist(T[i].c, X[j].c);
      let best, len;
      if (i === 0) { best = 0; len = 0; }
      else {
        best = prev[j]; len = pl[j];
        if (j > 0 && prev[j - 1] <= best) { best = prev[j - 1]; len = pl[j - 1]; }
        if (j > 0 && cur[j - 1] < best) { best = cur[j - 1]; len = cl[j - 1]; }
      }
      cur[j] = d + best; cl[j] = len + 1;
    }
    [prev, cur] = [cur, prev]; [pl, cl] = [cl, pl];
  }
  let m = Infinity;
  for (let j = 0; j < J; j++) if (pl[j] >= 0.6 * I && prev[j] / pl[j] < m) m = prev[j] / pl[j];
  return m;
}

// ----------------------------------------------------------------------------------------------------- measure it
// Letters whose sound is a hiss or buzz (s, sh, s.aad, z, th, dh, z.aa), and the mark names that carry one.
const HISSY = new Set(['س', 'ش', 'ص', 'ز', 'ث', 'ذ', 'ظ', 'zabar', 'zair', 'kasra', 'paish']);

console.log('reading the recordings...');
const loaded = new Map();
const sourceStats = [];
for (const s of SOURCES) {
  const t0 = Date.now();
  const src = loadSource(s);
  const a = D.analyseSource(src.signal, src.rate);
  const x = src.signal, n = x.length;
  let dc = 0, peak = 0, clipped = 0;
  for (let i = 0; i < n; i++) { dc += x[i]; const v = Math.abs(x[i]); if (v > peak) peak = v; if (v >= 0.999) clipped++; }
  // The room: 10 ms steps, the quietest tenth; the voice: the loudest 2 %.
  const hop = Math.round(src.rate / 100), steps = [];
  for (let i = 0; i + hop <= n; i += hop) { let e = 0; for (let j = i; j < i + hop; j++) e += x[j] * x[j]; steps.push(D.powDb(e / hop)); }
  // Mains hum: the room's spectrum at 50, 100 and 150 Hz against its neighbours, from an 8192-point view of quiet stretches.
  const quietStarts = [];
  { const sorted = steps.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]); for (const [, i] of sorted.slice(0, Math.floor(sorted.length * 0.15))) if (i * hop + 8192 < n) quietStarts.push(i * hop); }
  const hum = {};
  {
    const N = 8192, acc = new Float64Array(N / 2 + 1), re = new Float64Array(N), im = new Float64Array(N);
    const picks = quietStarts.slice(0, 60);
    for (const st of picks) {
      for (let i = 0; i < N; i++) { re[i] = x[st + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)); im[i] = 0; }
      D.fft(re, im);
      for (let k = 0; k <= N / 2; k++) acc[k] += re[k] * re[k] + im[k] * im[k];
    }
    for (const f of [50, 100, 150, 200, 250, 300, 350, 400]) {
      const k = Math.round((f * N) / src.rate), around = [];
      for (let j = k - 12; j <= k + 12; j++) if (Math.abs(j - k) > 3) around.push(acc[j]);
      let at = 0; for (let j = k - 2; j <= k + 2; j++) at = Math.max(at, acc[j]);
      hum[f] = r1(D.powDb(at) - D.powDb(D.median(around)));
    }
  }
  const humHz = Object.entries(hum).filter(([, v]) => v > 8).map(([f]) => Number(f));
  // The room's echo: after each word ends, how fast the 300 Hz-4 kHz level falls from 10 to 30 dB under where it was
  // (the late part, where the room and not the mouth decides), as a reverb time: 60 dB divided by the fall per second.
  const rt60 = (() => {
    const band = D.runBiquad(D.runBiquad(x, D.design('highpass', 300, src.rate)), D.design('lowpass', 4000, src.rate));
    const lv = [];
    for (let i = 0; i + hop <= n; i += hop) { let e = 0; for (let j = i; j < i + hop; j++) e += band[j] * band[j]; lv.push(D.powDb(e / hop)); }
    const floor = D.percentile(lv, 0.1), times = [];
    for (let t = 3; t < lv.length - 30; t++) {
      if (!(lv[t] > floor + 35 && lv[t + 1] < lv[t] && Math.max(...lv.slice(t + 1, t + 30)) < lv[t])) continue;
      const top = Math.max(...lv.slice(t - 3, t + 1)), pts = [];
      for (let u = t + 1; u < t + 30; u++) if (lv[u] <= top - 10 && lv[u] >= Math.max(top - 30, floor + 6)) pts.push([u * 0.01, lv[u]]);
      if (pts.length < 4) continue;
      const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
      const slope = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
      if (slope < -20) times.push(-60 / slope);
      t += 30;
    }
    return { rt60: r2(D.median(times)), offsets: times.length };
  })();
  // F0 of the voice over the whole file: the median of its voiced steps.
  const track = pitchTrack(x.subarray(0, Math.min(n, src.rate * 80)), src.rate).filter((p) => p.f0 > 0 && p.db > D.percentile(steps, 0.5));
  const stat = {
    id: s.id, session: s.session, title: s.title, file: s.file, rate: src.rate, channels: src.channels.length, channel: s.channel,
    seconds: r2(n / src.rate), dcOffset: r2(dc / n * 1000), peakDb: r1(20 * Math.log10(peak)), clipped,
    roomDb: r1(D.percentile(steps, 0.1)), voiceDb: r1(D.percentile(steps, 0.98)), snrDb: a.snrDb,
    hum, humHz, rt60: rt60.rt60, rt60Offsets: rt60.offsets, f0: r1(D.median(track.map((p) => p.f0))),
  };
  stat.headroomDb = r1(-stat.peakDb);
  sourceStats.push(stat);
  loaded.set(s.id, { ...s, ...src, analysis: a, stat });
  console.log(`  ${s.id.padEnd(10)} ${stat.rate} Hz ${stat.seconds}s  room ${stat.roomDb}  voice ${stat.voiceDb}  snr ${stat.snrDb}  peak ${stat.peakDb}  clipped ${clipped}  hum at [${humHz}]  rt60 ${stat.rt60}s (${stat.rt60Offsets})  f0 ${stat.f0}  (${Date.now() - t0} ms)`);
}

// Matching the sessions' tone: each session's long-term voice spectrum (its files averaged), on a 1/6-octave grid,
// smoothed over a third of an octave and set level over 300 Hz-3 kHz; the target is the two sessions' average; each
// session's correction is the difference, at most 6 dB either way, faded out below 100 Hz and above 10 kHz.
const GRID = []; for (let f = 63; f <= 16000; f *= 2 ** (1 / 6)) GRID.push(f);
function onGrid(ltasDb, rate, n) {
  return GRID.map((f) => {
    const lo = f * 2 ** (-1 / 6), hi = f * 2 ** (1 / 6);
    let s = 0, c = 0;
    for (let k = Math.max(1, Math.floor((lo * n) / rate)); k <= Math.min(ltasDb.length - 1, Math.ceil((hi * n) / rate)); k++) { s += 10 ** (ltasDb[k] / 10); c++; }
    return c ? D.powDb(s / c) : -200;
  });
}
const sessions = [...new Set(SOURCES.map((s) => s.session))];
const sessionCurve = {};
for (const ses of sessions) {
  const curves = SOURCES.filter((s) => s.session === ses).map((s) => { const L = loaded.get(s.id); return onGrid(L.analysis.ltasDb, L.rate, L.analysis.n); });
  const avg = GRID.map((_, g) => D.powDb(curves.reduce((acc, c) => acc + 10 ** (c[g] / 10), 0) / curves.length));
  const ref = D.median(avg.filter((_, g) => GRID[g] >= 300 && GRID[g] <= 3000));
  sessionCurve[ses] = avg.map((v) => v - ref);
}
const target = GRID.map((_, g) => sessions.reduce((acc, ses) => acc + sessionCurve[ses][g], 0) / sessions.length);
const correction = {};
for (const ses of sessions) {
  const raw = GRID.map((f, g) => Math.max(-6, Math.min(6, target[g] - sessionCurve[ses][g])));
  correction[ses] = raw.map((_, g) => {
    let s = 0, c = 0;
    for (let j = g - 1; j <= g + 1; j++) if (j >= 0 && j < raw.length) { s += raw[j]; c++; }
    const f = GRID[g], taper = f < 100 ? Math.max(0, (f - 63) / 37) : f > 10000 ? Math.max(0, 1 - (f - 10000) / 6000) : 1;
    return (s / c) * taper;
  });
}
const matchBins = (ses, rate, bins, n) => Array.from({ length: bins }, (_, k) => {
  const f = (k * rate) / n;
  if (f <= GRID[0] || f >= GRID[GRID.length - 1]) return 0;
  const pos = Math.log2(f / GRID[0]) * 6, g = Math.floor(pos), t = pos - g;
  return r2((correction[ses][g] || 0) * (1 - t) + (correction[ses][g + 1] || 0) * t);
});

// ----------------------------------------------------------------------------------------------------------- clips
const manifest = JSON.parse(fs.readFileSync(path.join(SITE_AUDIO, 'manifest.json'), 'utf8'));
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const clips = [];
const CUT_LISTS = [
  { file: 'letter-cuts.json', group: 'letters', title: 'Letter names', source: 'n19-names' },
  { file: 'zabar-cuts.json', group: 'fatha', title: 'With zabar', source: 'n19-zabar' },
  { file: 'zair-cuts.json', group: 'kasra', title: 'With zair', source: 'n19-zair' },
  { file: 'paish-cuts.json', group: 'damma', title: 'With paish', source: 'n19-paish' },
  { file: 'mark-name-cuts.json', group: 'mark-names', title: 'Mark names', source: null },
];
const SOURCE_BY_FILE = { 'Arabic alphabet.wav': 'n19-names', 'zabar.wav': 'n19-zabar', 'zair.wav': 'n19-zair', 'paish.wav': 'n19-paish' };
for (const list of CUT_LISTS) {
  const cuts = readJson(path.join(NOV19, list.file));
  for (const l of cuts.letters) {
    const site = (manifest[list.group] || {})[l.key];
    clips.push({
      id: `${list.group}/${l.slug}`, group: list.group, groupTitle: list.title, key: l.key, glyph: l.glyph, name: l.name, slug: l.slug,
      source: l.source ? SOURCE_BY_FILE[l.source] : list.source, from: l.from, to: l.to,
      fadeIn: l.fadeIn ?? 0.015, fadeOut: l.fadeOut ?? 0.08, hold: l.hold || '', site: site ? `/site/qaida/audio/${site}` : null,
      hissy: HISSY.has(l.key), clearFrom: Number.isFinite(l.clearFrom) ? l.clearFrom : null,
    });
  }
}
// Two takes of zabar's ʿa, which the site lacks: the end of "ʿAyn zabar ʿa" inside two 27 Nov spellings (only 50-60 ms
// of creak there), found by the session "Audio hiss removal and engineering". For the ear.
for (const [sid, from, to] of [['n27-0739', 42.7, 43.06], ['n27-0741', 34.93, 35.35]]) {
  const t = sid.slice(4);
  clips.push({
    id: `candidates/ayn-${t}`, group: 'candidates', groupTitle: 'Candidates for zabar’s ʿa (missing on the site)', key: 'ع', glyph: 'عَ',
    name: `ʿa, from ${t.slice(0, 2)}.${t.slice(2)}`, slug: `ayn-${t}`, source: sid, from, to, fadeIn: 0.02, fadeOut: 0.06, hold: '', site: null,
    hissy: false, clearFrom: null,
  });
}

// 27 Nov: every item from tools/segment-recording.js that is long enough to be a letter (clicks are left out).
for (const s of SOURCES.filter((x) => x.session === '27 Nov')) {
  const seg = readJson(path.join(NOV27, s.file.replace('.wav', '.segments.json')));
  seg.items.forEach((it, i) => {
    if (it.to - it.from < 0.5) return;
    clips.push({
      id: `${s.id}/${i + 1}`, group: s.id, groupTitle: s.title, key: '', glyph: '', name: `Item ${i + 1}`, slug: `item-${i + 1}`, item: i + 1,
      source: s.id, from: r2(Math.max(0, it.from - 0.06)), to: r2(it.to + 0.12), fadeIn: 0.02, fadeOut: 0.08, hold: '', site: null, hissy: true,
    });
  });
}

// Each clip: its loudness on the vowel, length, voiced length, pitch and its slope, and how far its hiss rises over
// the voice's usual level (the number the de-esser works on). Site clips: the same, measured on the file that is there.
console.log(`measuring ${clips.length} clips...`);
for (const c of clips) {
  const L = loaded.get(c.source), rate = L.rate;
  const raw = L.signal.slice(Math.round(c.from * rate), Math.round(c.to * rate));
  const mask = D.speechMask(raw, rate);
  c.seconds = r2(c.to - c.from);
  c.speechLufs = r1(D.speechLoudness(raw, rate, mask));
  let pk = 1e-9; for (const v of raw) if (Math.abs(v) > pk) pk = Math.abs(v);
  c.peakDb = r1(20 * Math.log10(pk));
  const tr = pitchTrack(raw, rate), top = Math.max(...tr.map((p) => p.db));
  const voiced = tr.filter((p) => p.f0 > 0 && p.db > top - 25);
  c.voicedSec = r2(voiced.length * 0.01);
  c.f0 = r1(D.median(voiced.map((p) => p.f0)));
  if (voiced.length >= 6) {
    const third = Math.max(2, Math.floor(voiced.length / 3));
    c.slopeSt = r1(semitones(D.median(voiced.slice(-third).map((p) => p.f0)), D.median(voiced.slice(0, third).map((p) => p.f0))));
  }
  // The hiss against the clip's own vowel, as the de-esser measures it (a natural s sits about 6-8 dB under).
  const hiss = D.measureHiss(raw, rate);
  c.hissVowelDb = r1(hiss.overVowelDb);
  c.hissPeakDb = r1(hiss.peakOverVowelDb);
  c.hissMs = Math.round(hiss.ms);
  if (c.site) {
    const f = D.parseWav(fs.readFileSync(path.join(ROOT, c.site)));
    const x = f.channels[0];
    c.siteRate = f.rate;
    c.siteSpeechLufs = r1(D.speechLoudness(x, f.rate, D.speechMask(x, f.rate)));
    c.siteTruePeak = r1(D.truePeakDb(x));
    const e = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return D.powDb(s / Math.max(1, b - a)); };
    const w = Math.round(0.005 * f.rate), loudest = Math.max(...Array.from({ length: Math.floor(x.length / w) }, (_, i) => e(i * w, (i + 1) * w)));
    c.siteEdgeDb = [r1(e(0, w) - loudest), r1(e(x.length - w, x.length) - loudest)];
  }
}

// ---------------------------------------------------------------------------------------------- the 27 Nov labels
// Each item is compared with the 29 letter names of 19 Nov (said from its start) and with every take of the six mark
// names (said anywhere in it). The session's average spectrum is taken off every frame first, so two phones compare.
console.log('comparing the 27 Nov items with the 19 Nov names...');
const sessionMean = {};
const mf = new Map();
const mfOf = (sourceId, from, to) => {
  const L = loaded.get(sourceId), key = `${sourceId}:${from}:${to}`;
  if (!mf.has(key)) mf.set(key, mfcc(L.signal.subarray(Math.round(from * L.rate), Math.round(to * L.rate)), L.rate));
  return mf.get(key);
};
for (const ses of sessions) {
  const acc = new Float64Array(12);
  let count = 0;
  for (const c of clips.filter((x) => loaded.get(x.source).session === ses)) {
    const fr = mfOf(c.source, c.from, c.to), top = Math.max(...fr.map((f) => f.db));
    for (const f of fr) if (f.db > top - 30) { for (let q = 0; q < 12; q++) acc[q] += f.c[q]; count++; }
  }
  sessionMean[ses] = acc.map((v) => v / count);
}
const norm = (frames, ses) => frames.map((f) => ({ db: f.db, c: f.c.map((v, q) => v - sessionMean[ses][q]) }));
const markCuts = readJson(path.join(NOV19, 'mark-name-cuts.json'));
const markTemplates = [...markCuts.letters, ...(markCuts.alternates || [])].map((l) => ({
  key: l.key, frames: trimFrames(norm(mfOf(SOURCE_BY_FILE[l.source], l.from, l.to), '19 Nov')),
}));
const NAMINGS = { a: ['zabar', 'fatha'], i: ['zair', 'kasra'], u: ['paish', 'damma'] };
const files27 = {};
for (const c of clips.filter((x) => x.group.startsWith('n27-'))) {
  const X = norm(mfOf(c.source, c.from, c.to), '27 Nov');
  const marks = {};
  for (const t of markTemplates) { const v = dtwAnywhere(t.frames, X); if (!(t.key in marks) || v < marks[t.key]) marks[t.key] = v; }
  c.markCosts = Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, r2(v)]));
  (files27[c.source] = files27[c.source] || []).push(c);
}

// Which mark name each file says. Its vowel is the one tools/segment-recording.js measured at the end of its items
// (calibrated on 19 Nov's zabar, zair and paish files, and reliable). Of that vowel's two names, the one whose 19 Nov
// takes fit the items better (median over the items); how sure, from the gap: 3 or more is sure, 1 to 3 probably.
// Letters are not labelled: matching the 19 Nov letter names to the 27 Nov items was tried (2026-11-27) and agreed with
// the items' order only one time in seven (another microphone, and names said quickly inside a spelling, not one at a
// time). A long item holds about as many letters as it is long, in single items.
const vowelOf = (m) => (!m || m.MminusL == null ? null : m.MminusL > -6 ? 'a' : m.MminusL < -18 && m.HminusLM > -28 ? 'i' : 'u');
const fileFindings = {};
for (const [sid, items] of Object.entries(files27)) {
  const seg = readJson(path.join(NOV27, loaded.get(sid).file.replace('.wav', '.segments.json')));
  const vowel = vowelOf(seg.endVowelMedian);
  const [n1, n2] = NAMINGS[vowel];
  const m1 = D.median(items.map((c) => c.markCosts[n1])), m2 = D.median(items.map((c) => c.markCosts[n2]));
  const naming = m1 <= m2 ? n1 : n2, other = naming === n1 ? n2 : n1, gap = Math.abs(m1 - m2);
  const sure = gap >= 3 ? 'sure' : gap >= 1 ? 'probably' : 'cannot tell';
  const odd = gap >= 1 ? items.filter((c) => c.markCosts[other] < c.markCosts[naming] - 1).map((c) => c.item) : [];
  const single = D.median(items.filter((c) => c.seconds < 2.3).map((c) => c.seconds));
  let letters = 0;
  for (const c of items) {
    c.letters = Math.max(1, Math.round(c.seconds / single));
    letters += c.letters;
    if (c.letters > 1) (c.flags = c.flags || []).push(`about ${c.letters} letters run together`);
    c.naming = naming;
  }
  fileFindings[sid] = { vowel, naming, other, sure, gap: r2(gap), odd, items: items.length, letters, medians: { [n1]: r2(m1), [n2]: r2(m2) } };
}

// Inside the 27 Nov session (one phone, one voice): for each single item of one file, the closest item of another by
// DTW over the whole item; the median over the file. Two files that say the same thing have near-identical items.
console.log('comparing the 27 Nov files with each other...');
function dtwWhole(A, B) {
  const I = A.length, J = B.length;
  if (I > 2.2 * J || J > 2.2 * I) return Infinity;
  let prev = new Float64Array(J).fill(Infinity), cur = new Float64Array(J), pl = new Float64Array(J), cl = new Float64Array(J);
  for (let i = 0; i < I; i++) {
    for (let j = 0; j < J; j++) {
      const d = dist(A[i].c, B[j].c);
      let best = Infinity, len = 0;
      if (i === 0 && j === 0) best = 0;
      if (j > 0 && cur[j - 1] < best) { best = cur[j - 1]; len = cl[j - 1]; }
      if (i > 0 && prev[j] < best) { best = prev[j]; len = pl[j]; }
      if (i > 0 && j > 0 && prev[j - 1] <= best) { best = prev[j - 1]; len = pl[j - 1]; }
      cur[j] = d + best; cl[j] = len + 1;
    }
    [prev, cur] = [cur, prev]; [pl, cl] = [cl, pl];
  }
  return prev[J - 1] / pl[J - 1];
}
const ids27 = Object.keys(files27);
const singles = Object.fromEntries(ids27.map((sid) => [sid, files27[sid].filter((c) => c.seconds >= 1 && c.seconds <= 2.4).map((c) => trimFrames(mfOf(c.source, c.from, c.to)))]));
const alike = {};
for (const a of ids27) {
  alike[a] = {};
  for (const b of ids27) if (a !== b) alike[a][b] = r2(D.median(singles[a].map((A) => Math.min(...singles[b].map((B) => dtwWhole(A, B))))));
}
const pairs = [];
for (let i = 0; i < ids27.length; i++) for (let j = i + 1; j < ids27.length; j++) pairs.push({ a: ids27[i], b: ids27[j], v: r2((alike[ids27[i]][ids27[j]] + alike[ids27[j]][ids27[i]]) / 2) });
pairs.sort((p, q) => p.v - q.v);

// ---------------------------------------------------------------------------------------------------- the findings
const findings = [];
const add = (severity, text, ids = []) => findings.push({ severity, text, ids });
{
  const s19 = sourceStats.filter((s) => s.session === '19 Nov'), s27 = sourceStats.filter((s) => s.session === '27 Nov');
  add('high', `The 27 Nov phone recorded two microphones about half a millisecond apart (the 19 Nov files are one microphone, copied to both channels). Mixed together they cancel parts of the voice, so a mix sounds hollow. The right channel is the near microphone: about ${r1(D.median(s27.map((s) => s.voiceDb)) - D.median(s27.map((s) => s.roomDb)))} dB of voice over room, against about 8 dB less on the left. Every 27 Nov clip here uses the right channel alone.`);
  add('medium', `Different formats: 19 Nov is 44.1 kHz, 27 Nov is 48 kHz. Everything is made at one rate before it goes on the site.`);
  add('medium', `More room noise on 27 Nov: voice over room ${r1(D.median(s27.map((s) => s.snrDb)))} dB against ${r1(D.median(s19.map((s) => s.snrDb)))} dB on 19 Nov (median of the files, in the de-esser's frames). Noise reduction brings the two closer.`);
  const tilt = (ses) => { const c = sessionCurve[ses]; const at = (lo, hi) => D.median(c.filter((_, g) => GRID[g] >= lo && GRID[g] <= hi)); return at(2500, 6000) - at(300, 1000); };
  add('medium', `The two sessions differ in tone: the top (2.5-6 kHz) against the body (300 Hz-1 kHz) is ${r1(tilt('19 Nov'))} dB on 19 Nov and ${r1(tilt('27 Nov'))} dB on 27 Nov. "Studio" matches them.`);
  const f19 = D.median(s19.map((s) => s.f0)), f27 = D.median(s27.map((s) => s.f0));
  add(Math.abs(semitones(f27, f19)) > 3 ? 'high' : 'info', `The voice's pitch: ${r1(f19)} Hz on 19 Nov, ${r1(f27)} Hz on 27 Nov (${r1(semitones(f27, f19))} semitones apart)${Math.abs(semitones(f27, f19)) > 3 ? ': a different voice, or the same voice in a very different way' : ': the same voice'}.`);
  for (const s of sourceStats) if (s.clipped) add('high', `${s.title}: ${s.clipped} samples at full scale (clipped).`);
  for (const s of sourceStats) for (const [f, v] of Object.entries(s.hum)) if (v > 10) add('medium', `${s.title}: mains hum at ${f} Hz, ${v} dB over its neighbours in the room tone.`);
}
// Site clips: loudness against the group's median, and the files that were turned down to keep their peak.
const site = clips.filter((c) => c.site);
const siteMed = D.median(site.map((c) => c.siteSpeechLufs));
const loudOdd = site.filter((c) => Math.abs(c.siteSpeechLufs - siteMed) > 1.5);
add(loudOdd.length ? 'medium' : 'info', `On the site now: the vowels' loudness spans ${r1(Math.min(...site.map((c) => c.siteSpeechLufs)))} to ${r1(Math.max(...site.map((c) => c.siteSpeechLufs)))} LUFS (median ${r1(siteMed)}). ${loudOdd.length} of ${site.length} clips are more than 1.5 dB off the middle.`, loudOdd.map((c) => c.id));
const tp = site.filter((c) => c.siteTruePeak > -1);
if (tp.length) add('low', `${tp.length} site clips have a true peak over -1 dBTP (they can distort on some phones).`, tp.map((c) => c.id));
const rates = [...new Set(site.map((c) => c.siteRate))];
add('info', `Site clips are ${rates.join(', ')} Hz: nothing above ${rates.map((r) => r / 2000).join(', ')} kHz survives, which is the top of an s. "Full" in the lab keeps 44.1 kHz.`);
const abrupt = site.filter((c) => c.siteEdgeDb[0] > -24 || c.siteEdgeDb[1] > -30);
if (abrupt.length) add('low', `${abrupt.length} site clips start or end loud (a fade under 5 ms of sound): ${abrupt.map((c) => c.id).join(', ')}.`, abrupt.map((c) => c.id));
{
  const hot = clips.filter((c) => !c.group.startsWith('n27-') && Number.isFinite(c.hissVowelDb) && c.hissVowelDb > -3).sort((a, b) => b.hissVowelDb - a.hissVowelDb);
  if (hot.length) add('medium', `The hiss runs hot. Against its own vowel (K-weighted) a natural s sits about 6-8 dB under; here: ${hot.map((c) => `${c.id} ${c.hissVowelDb > 0 ? '+' : ''}${c.hissVowelDb}`).join(', ')} dB. "Ease the hiss" brings each one to the same place under its vowel.`, hot.map((c) => c.id));
  const ayn = clips.filter((c) => Number.isFinite(c.clearFrom));
  if (ayn.length) add('medium', `ʿAyn starts with creaky voice (the "throat action": slow, uneven pulses before the clear vowel): clear voice begins ${ayn.map((c) => `${Math.round((c.clearFrom - c.from) * 1000)} ms into ${c.id}`).join(', ')}. The lab's "ʿAyn throat" shortens or softens it; part of it is the letter itself and stays.`, ayn.map((c) => c.id));
}
// Pitch: a clip that rises at its end (sounds like a question) or sits far from the voice's usual pitch.
for (const group of [...new Set(clips.map((c) => c.group))]) {
  const g = clips.filter((c) => c.group === group && Number.isFinite(c.f0));
  const med = D.median(g.map((c) => c.f0));
  const rise = g.filter((c) => c.slopeSt > 2.5), far = g.filter((c) => Math.abs(semitones(c.f0, med)) > 4);
  for (const c of rise) (c.flags = c.flags || []).push(`rises ${c.slopeSt} st (like a question)`);
  for (const c of far) (c.flags = c.flags || []).push(`pitch ${c.f0} Hz, ${r1(semitones(c.f0, med))} st off the group`);
}
// Length of the vowel in the sound groups: a short vowel held long can sound like a long one.
for (const group of ['fatha', 'kasra', 'damma']) {
  const g = clips.filter((c) => c.group === group && c.voicedSec);
  const med = D.median(g.map((c) => c.voicedSec)), mad = D.median(g.map((c) => Math.abs(c.voicedSec - med)));
  for (const c of g) if (c.voicedSec > med + 3 * mad && c.voicedSec > med + 0.12) (c.flags = c.flags || []).push(`voiced ${c.voicedSec}s, long for a short vowel (group ${r2(med)}s)`);
}
// Hiss: an s hotter than 3 dB under its own vowel (natural speech: 6-8 under). ʿAyn: its creaky start.
for (const c of clips) {
  if (Number.isFinite(c.hissVowelDb) && c.hissVowelDb > -3) (c.flags = c.flags || []).push(`hiss ${c.hissVowelDb > 0 ? '+' : ''}${c.hissVowelDb} dB against its vowel (natural: 6-8 under)`);
  if (Number.isFinite(c.clearFrom)) (c.flags = c.flags || []).push(`creaky start: clear voice ${Math.round((c.clearFrom - c.from) * 1000)} ms in`);
  if (c.site && Math.abs(c.siteSpeechLufs - siteMed) > 1.5) (c.flags = c.flags || []).push(`on the site ${r1(c.siteSpeechLufs - siteMed)} dB ${c.siteSpeechLufs > siteMed ? 'louder' : 'quieter'} than the middle`);
  if (c.peakDb > -0.5) (c.flags = c.flags || []).push(`peak ${c.peakDb} dBFS in the recording`);
}
for (const [sid, f] of Object.entries(fileFindings)) {
  const title = loaded.get(sid).title;
  add('info', `${title}: its items end on "${f.vowel}"; it says "${f.naming}" (${f.sure}: its items fit 19 Nov's "${f.naming}" by ${f.gap} more than "${f.other}"). ${f.items} items, about ${f.letters} letters.`, [sid]);
  if (f.odd.length) add('low', `${title}: items ${f.odd.join(', ')} fit "${f.other}" clearly better than "${f.naming}": listen whether the teacher switched word there.`, f.odd.map((n) => `${sid}/${n}`));
}
{
  const [first, second] = pairs, t = (sid) => loaded.get(sid).title.replace('27 Nov, ', '');
  if (second && second.v - first.v >= 2) add('medium', `${t(first.a)} and ${t(first.b)} are the same pass recorded twice: their items match each other at ${first.v}, the next closest pair of files at ${second.v} (lower is more alike). Pick the better take; one of them is spare.`, [first.a, first.b]);
  const byVowel = {};
  for (const [sid, f] of Object.entries(fileFindings)) (byVowel[f.vowel] = byVowel[f.vowel] || []).push(sid);
  for (const [v, sids] of Object.entries(byVowel)) {
    if (sids.length < 2) continue;
    const inside = pairs.filter((p) => sids.includes(p.a) && sids.includes(p.b)).map((p) => `${t(p.a)}-${t(p.b)} ${p.v}`);
    add('info', `Files ending on "${v}", how alike their items are: ${inside.join(', ')}.`);
  }
}

// ---------------------------------------------------------------------------------------------------------- write
fs.mkdirSync(OUT, { recursive: true });
const sourcesOut = SOURCES.map((s) => {
  const L = loaded.get(s.id);
  return {
    id: s.id, title: s.title, session: s.session, url: urlOf(s.dir, s.file), channel: s.channel, rate: L.rate,
    noise: Array.from(L.analysis.noise, (v) => Number(v.toPrecision(4))), vref: r2(L.analysis.vref), hum: L.stat.humHz, rt60: L.stat.rt60,
    match: matchBins(s.session, L.rate, L.analysis.bins, L.analysis.n), stat: L.stat, naming: fileFindings[s.id] || null,
  };
});
fs.writeFileSync(path.join(OUT, 'sources.json'), JSON.stringify({ made: new Date().toISOString(), sources: sourcesOut }));
const clipsOut = clips.map(({ letterCosts, ...c }) => c);
fs.writeFileSync(path.join(OUT, 'clips.json'), JSON.stringify({ made: new Date().toISOString(), findings, clips: clipsOut, siteMedianLufs: r1(siteMed), alike27: alike, matchCurves: { grid: GRID.map(Math.round), target: target.map(r2), sessions: Object.fromEntries(sessions.map((s) => [s, sessionCurve[s].map(r2)])), correction: Object.fromEntries(sessions.map((s) => [s, correction[s].map(r2)])) } }, null, 1));
console.log(`\nwrote ${path.relative(ROOT, OUT)}/sources.json and clips.json (${clips.length} clips)`);
console.log('\nfindings:');
for (const f of findings) console.log(`  [${f.severity}] ${f.text}`);
console.log('\n27 Nov files:');
for (const [sid, f] of Object.entries(fileFindings)) console.log(`  ${sid}: "${f.vowel}" ${f.naming} (${f.sure}, gap ${f.gap})  medians ${JSON.stringify(f.medians)}  ${f.items} items, about ${f.letters} letters  odd [${f.odd.join(', ')}]`);
console.log('pairs, most alike first:', pairs.slice(0, 8).map((p) => `${p.a.slice(4)}-${p.b.slice(4)} ${p.v}`).join('  '));
