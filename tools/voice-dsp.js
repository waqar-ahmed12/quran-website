// Voice processing for the Qaida's recordings. The same file runs in Node (tools/cut-letters.js, tools/audio-report.js)
// and in the browser (tools/sound-lab.html), so what the user approves by ear is exactly what the site gets.
// QAIDA-BUILD.md step 10; docs/recordings/sound-quality.md says what each step is for. No dependencies.
//
// The chain, in order (each step off unless its setting is on):
//   high-pass (rumble)  ->  hum notches  ->  noise (room hiss, learned from the room tone between items)  ->  room (late
//   echo)  ->  hiss (the s, sh, s.aad, z... brought to a set level against the clip's own vowel)  ->  tone (warmth,
//   presence, air, and matching one session's tone to the others)  ->  compression  ->  throat (ʿayn's creaky start)
//   ->  cut and fade  ->  sample rate  ->  one loudness for every clip  ->  a true-peak limiter.
// Loudness is measured on the vowel, not the hiss: the same clip in every version is matched on the frames that are
// not mostly hiss, so turning the hiss down never turns the vowel up.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VoiceDSP = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  'use strict';

  const TAU = 2 * Math.PI;
  const dbToGain = (d) => 10 ** (d / 20);
  const powDb = (p) => 10 * Math.log10(p + 1e-20);
  const median = (values) => {
    const s = Float64Array.from(values).sort();
    if (!s.length) return NaN;
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const percentile = (values, q) => {
    const s = Float64Array.from(values).sort();
    return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))] : NaN;
  };

  // ------------------------------------------------------------------------------------------------------ WAV in, out
  function parseWav(data) {
    const u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const tag = (o) => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
    if (u8.length < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('not a WAV file');
    let p = 12;
    let fmt = null;
    while (p + 8 <= u8.length) {
      const id = tag(p), size = dv.getUint32(p + 4, true), body = p + 8;
      if (id === 'fmt ') {
        fmt = { format: dv.getUint16(body, true), channels: dv.getUint16(body + 2, true), rate: dv.getUint32(body + 4, true), bits: dv.getUint16(body + 14, true) };
        if (fmt.format === 0xfffe && size >= 26) fmt.format = dv.getUint16(body + 24, true); // the sub-format
      }
      if (id === 'data') {
        if (!fmt) throw new Error('WAV has no format before its data');
        const bytes = fmt.bits / 8, step = bytes * fmt.channels;
        const frames = Math.floor(Math.min(size, u8.length - body) / step);
        let read = null;
        if (fmt.format === 1 && fmt.bits === 16) read = (o) => dv.getInt16(o, true) / 32768;
        if (fmt.format === 1 && fmt.bits === 24) read = (o) => (((u8[o] | (u8[o + 1] << 8) | (u8[o + 2] << 16)) << 8) >> 8) / 8388608;
        if (fmt.format === 1 && fmt.bits === 32) read = (o) => dv.getInt32(o, true) / 2147483648;
        if (fmt.format === 3 && fmt.bits === 32) read = (o) => dv.getFloat32(o, true);
        if (!read) throw new Error(`unsupported WAV: format ${fmt.format}, ${fmt.bits}-bit`);
        const channels = Array.from({ length: fmt.channels }, () => new Float32Array(frames));
        for (let i = 0; i < frames; i++) for (let c = 0; c < fmt.channels; c++) channels[c][i] = read(body + i * step + c * bytes);
        return { rate: fmt.rate, channels };
      }
      p = body + size + (size & 1);
    }
    throw new Error('WAV has no audio in it');
  }

  // A tiny repeatable noise for dither, so the same input always makes the same bytes (and git sees no change).
  function xorshift(seed) {
    let s = seed >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  function encodeWav(samples, rate, seed = 7) {
    const u8 = new Uint8Array(44 + samples.length * 2), dv = new DataView(u8.buffer);
    const text = (o, s) => { for (let i = 0; i < s.length; i++) u8[o + i] = s.charCodeAt(i); };
    text(0, 'RIFF'); dv.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVE'); text(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, rate, true);
    dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); text(36, 'data');
    dv.setUint32(40, samples.length * 2, true);
    const rnd = xorshift(seed);
    for (let i = 0; i < samples.length; i++) {
      const v = Math.round(samples[i] * 32767 + (rnd() - rnd())); // triangular dither of one step
      dv.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, v)), true);
    }
    return u8;
  }

  // Which channel to use: 'mix' when both are the same microphone (they match almost sample for sample); otherwise the
  // one with the most voice over room. Two microphones a little apart cancel parts of the voice when mixed.
  function bestChannel(channels) {
    if (channels.length < 2) return 0;
    const [a, b] = channels;
    let xy = 0, xx = 0, yy = 0;
    for (let i = 0; i < a.length; i += 7) { xy += a[i] * b[i]; xx += a[i] * a[i]; yy += b[i] * b[i]; }
    if (xy / Math.sqrt(xx * yy + 1e-30) > 0.98) return 'mix';
    const spread = (x) => {
      const hop = 441, lv = [];
      for (let i = 0; i + hop <= x.length; i += hop) { let e = 0; for (let j = i; j < i + hop; j++) e += x[j] * x[j]; lv.push(powDb(e / hop)); }
      return percentile(lv, 0.98) - percentile(lv, 0.1);
    };
    return channels.map((x, i) => [spread(x), i]).sort((p, q) => q[0] - p[0])[0][1];
  }

  // One channel to work on. 'mix' averages them, which is right only when they are the same microphone.
  function channelOf(channels, which) {
    if (which === 'mix' || which == null) {
      if (channels.length === 1) return channels[0];
      const out = new Float32Array(channels[0].length);
      for (const ch of channels) for (let i = 0; i < out.length; i++) out[i] += ch[i] / channels.length;
      return out;
    }
    return channels[Math.min(channels.length - 1, which)];
  }

  // ------------------------------------------------------------------------------------------------------------ FFT
  const fftTables = new Map();
  function fftTable(n) {
    let t = fftTables.get(n);
    if (!t) {
      const bits = Math.round(Math.log2(n)), rev = new Uint32Array(n);
      for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
      const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
      for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((TAU * i) / n); sin[i] = Math.sin((TAU * i) / n); }
      t = { rev, cos, sin };
      fftTables.set(n, t);
    }
    return t;
  }
  function fft(re, im, inverse = false) {
    const n = re.length, { rev, cos, sin } = fftTable(n), sg = inverse ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const a = i + j, b = a + half, wr = cos[k], wi = sg * sin[k];
          const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        }
      }
    }
    if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }

  // -------------------------------------------------------------------------------------------------------- filters
  // Robert Bristow-Johnson's biquads: 'highpass', 'lowpass', 'peak', 'lowshelf', 'highshelf'.
  function design(type, f0, rate, q = Math.SQRT1_2, gainDb = 0) {
    const A = 10 ** (gainDb / 40), w0 = (TAU * f0) / rate, c = Math.cos(w0), alpha = Math.sin(w0) / (2 * q), sq = 2 * Math.sqrt(A) * alpha;
    let b0, b1, b2, a0, a1, a2;
    if (type === 'highpass') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; a0 = 1 + alpha; a1 = -2 * c; a2 = 1 - alpha; }
    else if (type === 'lowpass') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; a0 = 1 + alpha; a1 = -2 * c; a2 = 1 - alpha; }
    else if (type === 'peak') { b0 = 1 + alpha * A; b1 = -2 * c; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * c; a2 = 1 - alpha / A; }
    else if (type === 'notch') { b0 = 1; b1 = -2 * c; b2 = 1; a0 = 1 + alpha; a1 = -2 * c; a2 = 1 - alpha; }
    else if (type === 'lowshelf') { b0 = A * (A + 1 - (A - 1) * c + sq); b1 = 2 * A * (A - 1 - (A + 1) * c); b2 = A * (A + 1 - (A - 1) * c - sq); a0 = A + 1 + (A - 1) * c + sq; a1 = -2 * (A - 1 + (A + 1) * c); a2 = A + 1 + (A - 1) * c - sq; }
    else if (type === 'highshelf') { b0 = A * (A + 1 + (A - 1) * c + sq); b1 = -2 * A * (A - 1 + (A + 1) * c); b2 = A * (A + 1 + (A - 1) * c - sq); a0 = A + 1 - (A - 1) * c + sq; a1 = 2 * (A - 1 - (A + 1) * c); a2 = A + 1 - (A - 1) * c - sq; }
    else throw new Error(`no filter type "${type}"`);
    return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
  }
  function runBiquad(x, k) {
    const out = new Float32Array(x.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) {
      const v = x[i], y = k.b0 * v + k.b1 * x1 + k.b2 * x2 - k.a1 * y1 - k.a2 * y2;
      x2 = x1; x1 = v; y2 = y1; y1 = y; out[i] = y;
    }
    return out;
  }
  function magnitude(k, f, rate) {
    const w = (TAU * f) / rate, c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
    const nr = k.b0 + k.b1 * c1 + k.b2 * c2, ni = -(k.b1 * s1 + k.b2 * s2);
    const dr = 1 + k.a1 * c1 + k.a2 * c2, di = -(k.a1 * s1 + k.a2 * s2);
    return Math.sqrt((nr * nr + ni * ni) / (dr * dr + di * di));
  }
  // A 4th-order Butterworth high-pass (two sections), for rumble and handling noise under the voice.
  function highpass(x, rate, f0) {
    return runBiquad(runBiquad(x, design('highpass', f0, rate, 0.5411961)), design('highpass', f0, rate, 1.3065630));
  }

  // ----------------------------------------------------------------------------------------------------------- STFT
  // Frames of 1024 at 44.1/48 kHz (about 22 ms), a quarter apart, with a root-Hann window in and out.
  function stftSetup(rate) {
    const n = rate > 32000 ? 1024 : 512, hop = n / 4, bins = n / 2 + 1;
    const win = new Float64Array(n);
    for (let i = 0; i < n; i++) win[i] = Math.sqrt(0.5 - 0.5 * Math.cos((TAU * i) / n));
    return { rate, n, hop, bins, win, hz: rate / n };
  }
  function stft(x, S) {
    const { n, hop, bins, win } = S, T = Math.ceil((x.length + n) / hop) + 1;
    const re = new Float32Array(T * bins), im = new Float32Array(T * bins);
    const fr = new Float64Array(n), fi = new Float64Array(n);
    for (let t = 0; t < T; t++) {
      const s0 = t * hop - n;
      for (let i = 0; i < n; i++) { const j = s0 + i; fr[i] = j >= 0 && j < x.length ? x[j] * win[i] : 0; fi[i] = 0; }
      fft(fr, fi);
      for (let k = 0; k < bins; k++) { re[t * bins + k] = fr[k]; im[t * bins + k] = fi[k]; }
    }
    return { re, im, T };
  }
  function istft(spec, S, length) {
    const { n, hop, bins, win } = S, { re, im, T } = spec;
    const out = new Float64Array(length), norm = new Float64Array(length);
    const fr = new Float64Array(n), fi = new Float64Array(n);
    for (let t = 0; t < T; t++) {
      for (let k = 0; k < bins; k++) { fr[k] = re[t * bins + k]; fi[k] = im[t * bins + k]; }
      fi[0] = 0; fi[n / 2] = 0;
      for (let k = 1; k < n / 2; k++) { fr[n - k] = fr[k]; fi[n - k] = -fi[k]; }
      fft(fr, fi, true);
      const s0 = t * hop - n;
      for (let i = 0; i < n; i++) {
        const j = s0 + i;
        if (j >= 0 && j < length) { out[j] += fr[i] * win[i]; norm[j] += win[i] * win[i]; }
      }
    }
    const y = new Float32Array(length);
    for (let j = 0; j < length; j++) y[j] = norm[j] > 1e-9 ? out[j] / norm[j] : 0;
    return y;
  }

  // ------------------------------------------------------------------------------------------- measuring a recording
  // What the chain needs to know about a whole recording, measured once: the room's noise in every frequency band (from
  // its quietest moments, away from the first and last half second where the phone is handled), the voice's usual
  // level (for where the de-esser starts) and its long-term spectrum (for matching one session's tone to the others).
  function analyseSource(x, rate) {
    const S = stftSetup(rate), { n, hop, bins, win, hz } = S;
    const T = Math.floor((x.length - n) / hop) + 1;
    const energy = new Float64Array(T);
    for (let t = 0; t < T; t++) { let s = 0; for (let i = 0; i < n; i++) { const v = x[t * hop + i] * win[i]; s += v * v; } energy[t] = s; }
    const edge = Math.ceil((0.5 * rate) / hop);
    const usable = [];
    for (let t = edge; t < T - edge; t++) if (energy[t] > 1e-14) usable.push(t);
    usable.sort((a, b) => energy[a] - energy[b]);
    const quiet = usable.slice(0, Math.max(20, Math.floor(usable.length * 0.2)));
    const fr = new Float64Array(n), fi = new Float64Array(n);
    const power = (t, into) => {
      for (let i = 0; i < n; i++) { fr[i] = x[t * hop + i] * win[i]; fi[i] = 0; }
      fft(fr, fi);
      for (let k = 0; k < bins; k++) into[k] = fr[k] * fr[k] + fi[k] * fi[k];
    };
    const noise = new Float64Array(bins), P = new Float64Array(bins);
    for (const t of quiet) { power(t, P); for (let k = 0; k < bins; k++) noise[k] += P[k] / quiet.length; }
    const quietEnergy = median(quiet.map((t) => energy[t]));
    const speech = usable.filter((t) => energy[t] > quietEnergy * 10 ** 2.5); // 25 dB over the room
    const kV0 = Math.ceil(150 / hz), kV1 = Math.floor(3500 / hz);
    const voice = [], ltas = new Float64Array(bins);
    for (const t of speech) {
      power(t, P);
      let v = 0;
      for (let k = kV0; k <= kV1; k++) v += P[k];
      voice.push(powDb(v));
      for (let k = 0; k < bins; k++) ltas[k] += Math.max(P[k] - noise[k], 0) / speech.length;
    }
    return {
      rate, n, hop, bins, noise,
      vref: percentile(voice, 0.75), // a loud vowel's voice-band level, in the same units the de-esser measures
      ltasDb: Array.from(ltas, (p) => Math.round(powDb(p) * 100) / 100),
      speechFrames: speech.length, quietFrames: quiet.length,
      snrDb: Math.round((powDb(percentile(speech.map((t) => energy[t]), 0.9)) - powDb(quietEnergy)) * 10) / 10,
    };
  }

  // Loudness (ITU-R BS.1770): the K-weighting curve, then mean power. The two filters are redesigned for any sample rate
  // with Brecht De Man's formulas, which give the standard's own 48 kHz coefficients exactly.
  function kFilters(rate) {
    let K = Math.tan((Math.PI * 1681.974450955533) / rate), Q = 0.7071752369554196;
    const Vh = 10 ** (3.999843853973347 / 20), Vb = Vh ** 0.4996667741545416;
    let a0 = 1 + K / Q + K * K;
    const shelf = { b0: (Vh + (Vb * K) / Q + K * K) / a0, b1: (2 * (K * K - Vh)) / a0, b2: (Vh - (Vb * K) / Q + K * K) / a0, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q + K * K) / a0 };
    K = Math.tan((Math.PI * 38.13547087602444) / rate); Q = 0.5003270373238773; a0 = 1 + K / Q + K * K;
    const hp = { b0: 1, b1: -2, b2: 1, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q + K * K) / a0 };
    return { shelf, hp };
  }
  function kWeight(x, rate) {
    const { shelf, hp } = kFilters(rate);
    return runBiquad(runBiquad(x, shelf), hp);
  }
  // The same curve as a power gain per STFT band, for measuring inside the frequency-domain steps.
  const kPowerCache = new Map();
  function kPower(S) {
    const key = `${S.rate}:${S.n}`;
    if (!kPowerCache.has(key)) {
      const { shelf, hp } = kFilters(S.rate);
      kPowerCache.set(key, Float64Array.from({ length: S.bins }, (_, k) => { const f = Math.max(1, k * S.hz); return (magnitude(shelf, f, S.rate) * magnitude(hp, f, S.rate)) ** 2; }));
    }
    return kPowerCache.get(key);
  }
  function lufs(x, rate) { // integrated loudness with the standard's gates; a clip under 0.4 s is one block
    const y = kWeight(x, rate), block = Math.round(0.4 * rate), step = Math.round(0.1 * rate), z = [];
    if (y.length <= block) { let s = 0; for (let i = 0; i < y.length; i++) s += y[i] * y[i]; z.push(s / Math.max(1, y.length)); }
    else for (let a = 0; a + block <= y.length; a += step) { let s = 0; for (let i = a; i < a + block; i++) s += y[i] * y[i]; z.push(s / block); }
    const L = (p) => -0.691 + 10 * Math.log10(p);
    const mean = (arr) => arr.reduce((u, v) => u + v, 0) / arr.length;
    const abs = z.filter((p) => L(p) > -70);
    if (!abs.length) return -Infinity;
    const gate = L(mean(abs)) - 10, kept = abs.filter((p) => L(p) > gate);
    return L(mean(kept));
  }
  // Which 10 ms steps of a clip are its voice: within 25 dB of its loudest step, and not mostly hiss (under half of the
  // energy above 4 kHz). Measured once on the untouched clip and reused for every version of it.
  function speechMask(x, rate) {
    const hop = Math.round(rate / 100), F = Math.max(1, Math.floor(x.length / hop));
    const h = runBiquad(x, design('highpass', 4000, rate, Math.SQRT1_2));
    const e = new Float64Array(F), share = new Float64Array(F);
    for (let f = 0; f < F; f++) {
      let s = 0, hs = 0;
      for (let i = f * hop; i < Math.min(x.length, (f + 1) * hop); i++) { s += x[i] * x[i]; hs += h[i] * h[i]; }
      e[f] = s; share[f] = hs / (s + 1e-20);
    }
    const top = Math.max(...e), floor = top * 10 ** -2.5;
    const mask = new Uint8Array(F);
    let any = false;
    for (let f = 0; f < F; f++) if (e[f] > floor && share[f] < 0.5) { mask[f] = 1; any = true; }
    if (!any) for (let f = 0; f < F; f++) mask[f] = e[f] > floor ? 1 : 0;
    return mask;
  }
  function speechLoudness(x, rate, mask) {
    const y = kWeight(x, rate), hop = rate / 100;
    let s = 0, n = 0;
    for (let f = 0; f < mask.length; f++) {
      if (!mask[f]) continue;
      for (let i = Math.round(f * hop); i < Math.min(y.length, Math.round((f + 1) * hop)); i++) { s += y[i] * y[i]; n++; }
    }
    return n ? -0.691 + 10 * Math.log10(s / n) : -Infinity;
  }

  // The hiss, frame by frame, as it is heard: against the clip's OWN vowel (measured 2026-11-27 by the session "Audio hiss
  // removal and engineering"; docs/recordings/sound-quality.md). Per frame: hiK, the K-weighted energy 1.8-12 kHz (the
  // hiss, as loud as it sounds); hiU, the same unweighted; lo, 150 Hz-1 kHz (voicing); allK, K-weighted 150 Hz-12 kHz.
  // A frame may be eased when it is more hiss than voicing, centred above 2.5 kHz over 1-12 kHz (an s, sh, s.aad or z;
  // never the friction of h.aa or khaa), and in a run of at least 40 ms (a hiss; never the burst of a t or k). The vowel
  // level is the 75th percentile of allK over the clip's own frames (not the padding) that are more voicing than hiss,
  // within 20 dB of its loudest. G (gains already applied) may be null; range is the clip's [first, last] sample in x.
  function hissFrames(P, G, T, S, range) {
    const { bins, hz, hop, n, rate } = S, kw = kPower(S);
    const k150 = Math.ceil(150 / hz), k1k = Math.floor(1000 / hz), k18 = Math.ceil(1800 / hz), k12 = Math.min(bins - 1, Math.floor(12000 / hz));
    const hiK = new Float64Array(T), hiU = new Float64Array(T), lo = new Float64Array(T), allK = new Float64Array(T), cog = new Float64Array(T);
    for (let t = 0; t < T; t++) {
      let a = 0, u = 0, l = 0, al = 0, cs = 0, cw = 0;
      for (let k = k150; k <= k12; k++) {
        const i = t * bins + k, p = G ? P[i] * G[i] * G[i] : P[i];
        al += p * kw[k];
        if (k >= k18) { a += p * kw[k]; u += p; }
        if (k <= k1k) l += p;
        if (k * hz >= 1000) { cs += p * k * hz; cw += p; }
      }
      hiK[t] = powDb(a); hiU[t] = powDb(u); lo[t] = powDb(l); allK[t] = powDb(al); cog[t] = cw > 0 ? cs / cw : 0;
    }
    const may = new Uint8Array(T);
    for (let t = 0; t < T; t++) may[t] = hiU[t] > lo[t] && cog[t] > 2500 ? 1 : 0;
    const minRun = Math.max(1, Math.round((0.04 * rate) / hop));
    for (let t = 0; t < T;) {
      if (!may[t]) { t++; continue; }
      let u = t;
      while (u < T && may[u]) u++;
      if (u - t < minRun) may.fill(0, t, u);
      t = u;
    }
    const tA = Math.max(0, Math.ceil((range[0] + n / 2) / hop)), tB = Math.min(T - 1, Math.floor((range[1] + n / 2) / hop));
    let top = -Infinity;
    for (let t = tA; t <= tB; t++) if (allK[t] > top) top = allK[t];
    const vow = [];
    for (let t = tA; t <= tB; t++) if (lo[t] > hiU[t] && allK[t] > top - 20) vow.push(allK[t]);
    return { hiK, hiU, lo, allK, cog, may, tA, tB, vowelRef: vow.length ? percentile(vow, 0.75) : top };
  }
  // How hot a clip's hiss is: the mean K-weighted level of its hiss frames against its own vowel, in dB (a natural s
  // sits about 6-8 dB under its vowel), the loudest frame's, and how long the hiss lasts.
  function measureHiss(x, rate) {
    const S = stftSetup(rate), { re, im, T } = stft(x, S), P = new Float32Array(T * S.bins);
    for (let i = 0; i < P.length; i++) P[i] = re[i] * re[i] + im[i] * im[i];
    const h = hissFrames(P, null, T, S, [0, x.length]);
    let sum = 0, frames = 0, peak = -Infinity;
    for (let t = h.tA; t <= h.tB; t++) {
      if (!h.may[t]) continue;
      sum += 10 ** (h.hiK[t] / 10); frames++;
      if (h.hiK[t] > peak) peak = h.hiK[t];
    }
    return frames
      ? { overVowelDb: powDb(sum / frames) - h.vowelRef, peakOverVowelDb: peak - h.vowelRef, ms: (frames * S.hop * 1000) / rate }
      : { overVowelDb: null, peakOverVowelDb: null, ms: 0 };
  }

  // True peak: each sample and the three points between it and the next, read with a 24-tap windowed-sinc interpolator.
  const TP_PHASES = [0.25, 0.5, 0.75].map((p) => {
    const c = new Float64Array(24);
    for (let j = -11; j <= 12; j++) {
      const d = p - j, arg = Math.PI * d, w = 0.5 + 0.5 * Math.cos((Math.PI * d) / 12.5);
      c[j + 11] = (arg === 0 ? 1 : Math.sin(arg) / arg) * w;
    }
    return c;
  });
  function truePeakTrack(x) {
    const out = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) {
      let m = Math.abs(x[i]);
      for (const c of TP_PHASES) {
        let acc = 0;
        for (let j = -11; j <= 12; j++) { const k = i + j; if (k >= 0 && k < x.length) acc += x[k] * c[j + 11]; }
        if (Math.abs(acc) > m) m = Math.abs(acc);
      }
      out[i] = m;
    }
    return out;
  }
  const truePeakDb = (x) => { let m = 1e-9; for (const v of truePeakTrack(x)) if (v > m) m = v; return 20 * Math.log10(m); };

  // ---------------------------------------------------------------------------------------------------------- steps
  function fade(x, rate, inSec, outSec) {
    const a = Math.min(x.length, Math.round(inSec * rate)), b = Math.min(x.length, Math.round(outSec * rate));
    for (let i = 0; i < a; i++) x[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / a);
    for (let i = 0; i < b; i++) x[x.length - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / b);
    return x;
  }

  // Any rate to any rate: windowed sinc (Kaiser, beta 8.6), 24 zero crossings a side, cut off at 95% of the lower Nyquist.
  function besselI0(v) { let s = 1, t = 1; for (let k = 1; k < 40; k++) { t *= (v / (2 * k)) ** 2; s += t; } return s; }
  const KAISER = (() => {
    const size = 4096, beta = 8.6, i0 = besselI0(beta), t = new Float64Array(size + 1);
    for (let i = 0; i <= size; i++) { const u = i / size; t[i] = besselI0(beta * Math.sqrt(1 - u * u)) / i0; }
    return { size, t };
  })();
  function resample(x, from, to) {
    if (from === to) return Float32Array.from(x);
    const ratio = to / from, fc = 0.95 * Math.min(1, ratio), half = 24 / Math.min(1, ratio);
    const out = new Float32Array(Math.round(x.length * ratio));
    for (let m = 0; m < out.length; m++) {
      const t = m / ratio;
      let acc = 0;
      for (let k = Math.ceil(t - half); k <= Math.floor(t + half); k++) {
        if (k < 0 || k >= x.length) continue;
        const d = t - k, u = Math.abs(d) / half;
        if (u >= 1) continue;
        const arg = Math.PI * fc * d;
        acc += x[k] * fc * (arg === 0 ? 1 : Math.sin(arg) / arg) * KAISER.t[Math.round(u * KAISER.size)];
      }
      out[m] = acc;
    }
    return out;
  }

  // Compression: RMS level (5 ms attack, 120 ms release), threshold 10 dB under the clip's loud part, 6 dB soft knee.
  function compress(x, rate, ratio) {
    const atk = Math.exp(-1 / (0.005 * rate)), rel = Math.exp(-1 / (0.12 * rate));
    const lev = new Float32Array(x.length);
    let env = 0;
    for (let i = 0; i < x.length; i++) {
      const p = x[i] * x[i];
      env = p > env ? atk * env + (1 - atk) * p : rel * env + (1 - rel) * p;
      lev[i] = powDb(env);
    }
    const thr = percentile(lev, 0.98) - 10, knee = 6, slope = 1 - 1 / ratio;
    const out = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) {
      const over = lev[i] - thr;
      const gr = over <= -knee / 2 ? 0 : over >= knee / 2 ? over * slope : (slope * (over + knee / 2) ** 2) / (2 * knee);
      out[i] = x[i] * dbToGain(-gr);
    }
    return out;
  }

  // A look-ahead limiter on the true peak. Its gain is the running minimum of what each sample needs over the next
  // 1.5 ms, released over 60 ms, then averaged over 1.5 ms: an average of values that are each at most what the
  // sample needs is itself at most that, so no peak gets through, and the gain moves in smooth ramps.
  function limit(x, rate, ceilingDb) {
    const ceil = dbToGain(ceilingDb), tp = truePeakTrack(x), L = Math.max(1, Math.round(0.0015 * rate));
    const req = new Float32Array(x.length);
    let worst = 1;
    for (let i = 0; i < x.length; i++) { req[i] = tp[i] > ceil ? ceil / tp[i] : 1; if (req[i] < worst) worst = req[i]; }
    if (worst >= 1) return { out: Float32Array.from(x), reductionDb: 0 };
    const m = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) { let v = 1; for (let j = i; j < Math.min(x.length, i + L); j++) if (req[j] < v) v = req[j]; m[i] = v; }
    const relc = Math.exp(-1 / (0.06 * rate));
    let r = 1;
    for (let i = 0; i < x.length; i++) { r = Math.min(m[i], 1 - (1 - r) * relc); m[i] = r; }
    // Before the first sample the gain is taken as m[0], the least the first 1.5 ms need, so the start is covered too.
    const out = new Float32Array(x.length);
    let acc = L * m[0], least = 1;
    for (let i = 0; i < x.length; i++) {
      acc += m[i] - (i >= L ? m[i - L] : m[0]);
      const g = Math.min(1, acc / L);
      if (g < least) least = g;
      out[i] = Math.max(-ceil, Math.min(ceil, x[i] * g));
    }
    return { out, reductionDb: -20 * Math.log10(least) };
  }

  // The frequency-domain steps, one pass: noise, room, hiss and tone each give a gain per frame and band; the gains
  // multiply and the sound is rebuilt once.
  function spectral(x, source, s, range = [0, x.length]) {
    const S = stftSetup(source.rate), { bins, hz, hop } = S, rate = source.rate;
    const spec = stft(x, S), { re, im, T } = spec;
    const P = new Float32Array(T * bins);
    for (let i = 0; i < P.length; i++) P[i] = re[i] * re[i] + im[i] * im[i];
    const G = new Float32Array(T * bins).fill(1);
    const g = new Float64Array(bins);
    const report = { noise: 0, room: 0, hissFrames: 0, hissMaxDb: 0 };

    // Room noise: a Wiener gain with Ephraim and Malah's decision-directed estimate, never below the floor the setting
    // allows, smoothed across neighbouring bands so it does not twitter.
    if (s.noise > 0 && source.noise) {
      const gmin = dbToGain(-s.noise), alpha = 0.98, ximin = 10 ** -2.5;
      const lam = Float64Array.from(source.noise, (v) => Math.max(v * s.noiseSens, 1e-20));
      const prev = new Float64Array(bins);
      for (let t = 0; t < T; t++) {
        for (let k = 0; k < bins; k++) {
          const p = P[t * bins + k], xi = Math.max((alpha * prev[k]) / lam[k] + (1 - alpha) * Math.max(p / lam[k] - 1, 0), ximin);
          g[k] = Math.max(xi / (1 + xi), gmin);
        }
        for (let k = 0; k < bins; k++) {
          const v = (g[Math.max(0, k - 1)] + 2 * g[k] + g[Math.min(bins - 1, k + 1)]) / 4, i = t * bins + k;
          G[i] *= v;
          prev[k] = v * v * P[i];
        }
      }
      report.noise = s.noise;
    }

    // Room echo: the late reverberation predicted from the sound 50 ms earlier, decaying as a room of reverb time rt60
    // would (Lebart's model), taken out by spectral subtraction down to the floor the setting allows.
    if (s.room > 0) {
      const gmin = dbToGain(-s.room), D = Math.max(1, Math.round((0.05 * rate) / hop));
      const rt60 = Number.isFinite(source.rt60) && source.rt60 > 0.1 ? source.rt60 : s.rt60; // measured, when known
      const decay = Math.exp((-2 * ((3 * Math.LN10) / rt60) * D * hop) / rate);
      const sm = new Float32Array(T * bins);
      for (let i = 0; i < sm.length; i++) sm[i] = i >= bins ? 0.6 * sm[i - bins] + 0.4 * P[i] : P[i];
      for (let t = D; t < T; t++) {
        for (let k = 0; k < bins; k++) {
          const i = t * bins + k, late = decay * sm[i - D * bins];
          g[k] = Math.max(Math.sqrt(Math.max(1 - late / Math.max(sm[i], 1e-20), 0)), gmin);
        }
        for (let k = 0; k < bins; k++) G[t * bins + k] *= (g[Math.max(0, k - 1)] + 2 * g[k] + g[Math.min(bins - 1, k + 1)]) / 4;
      }
      report.room = s.room;
    }

    // Hiss (the de-esser): in each frame that may be eased (hissFrames, above: an s, sh, s.aad or z, never a h.aa, kh or a
    // t burst), the hiss is brought to `hissOver` dB against the clip's own vowel, at most `hiss` dB down, in proportion
    // to how much the frame is hiss (none when hiss and voicing are equal, all of it when the hiss is 6 dB over). It is
    // an even turn-down of everything from 1.8 kHz (softly from 1.4 kHz), so the s keeps its exact shape and stays an s
    // (its centre moves under 300 Hz, measured). One frame of look-ahead, 50 ms to let go, so it never chops.
    if (s.hiss > 0) {
      const h = hissFrames(P, G, T, S, range);
      report.vowelRef = h.vowelRef;
      const want = new Float64Array(T);
      for (let t = 0; t < T; t++) {
        const weight = Math.min(1, Math.max(0, (h.hiU[t] - h.lo[t]) / 6));
        want[t] = h.may[t] ? Math.min(s.hiss, Math.max(0, h.hiK[t] - (h.vowelRef + s.hissOver))) * weight : 0;
      }
      const rel = s.hiss / Math.max(1, Math.round((0.05 * rate) / hop));
      const f1 = 1400, f2 = 1800, k1 = Math.floor(f1 / hz);
      let held = 0;
      for (let t = 0; t < T; t++) {
        held = Math.max(want[t], want[t - 1] || 0, want[t + 1] || 0, held - rel);
        if (held < 0.01) continue;
        report.hissFrames++;
        if (held > report.hissMaxDb) report.hissMaxDb = held;
        for (let k = k1; k < bins; k++) {
          const f = k * hz, w = f >= f2 ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * (f - f1)) / (f2 - f1));
          G[t * bins + k] *= dbToGain(-held * w);
        }
      }
    }

    // Tone: fixed gains per band: warmth (a bell at 220 Hz), presence (3.8 kHz), air (a shelf from 9 kHz), and the
    // session-matching curve measured by tools/audio-report.js (source.match, dB per band), scaled by `match`.
    if (s.warmth || s.presence || s.air || (s.match && source.match)) {
      const eq = new Float64Array(bins).fill(1);
      const add = (k) => { for (let b = 0; b < bins; b++) eq[b] *= magnitude(k, Math.max(1, b * hz), rate); };
      if (s.warmth) add(design('peak', 220, rate, 0.8, s.warmth));
      if (s.presence) add(design('peak', 3800, rate, 0.9, s.presence));
      if (s.air) add(design('highshelf', 9000, rate, 0.7, s.air));
      if (s.match && source.match) for (let b = 0; b < bins; b++) eq[b] *= dbToGain((source.match[b] || 0) * s.match);
      for (let t = 0; t < T; t++) for (let k = 0; k < bins; k++) G[t * bins + k] *= eq[k];
    }

    for (let i = 0; i < G.length; i++) { re[i] *= G[i]; im[i] *= G[i]; }
    return { out: istft(spec, S, x.length), report };
  }

  // ------------------------------------------------------------------------------------------------------ the chain
  const DEFAULTS = {
    hpf: 0, // Hz; 0 = off
    hum: 0, // 1 = notch out the mains hum harmonics measured in the recording
    noise: 0, noiseSens: 1.3, // dB the room noise may be turned down; how far over the measured noise still counts as noise
    room: 0, rt60: 0.4, // dB of late echo taken out; the room's reverb time in seconds
    hiss: 0, hissOver: 0, // the most the hiss may be turned down (dB); where it is brought to, against the clip's own vowel (dB)
    throat: 'off', // ʿayn's creaky start, on clips that carry clearFrom: 'off', 'shorter', 'softer' or 'both'
    warmth: 0, presence: 0, air: 0, match: 0, // tone, dB; match 0..1
    comp: 1, // compression ratio; 1 = off
    target: -20, ceiling: -1, // speech loudness (LUFS, on the vowel) and true-peak ceiling (dBTP)
    rate: 0, // output sample rate; 0 = the recording's own
  };

  // The options the sound lab offers. 'site' is not rendered: the lab plays the file that is on the site now.
  const PRESETS = {
    raw: { label: 'As recorded', note: 'Only cut, faded and set to the common loudness. The reference.' },
    clean: { label: 'Clean', note: 'Rumble, hum and room noise down; the voice untouched.', hpf: 80, hum: 1, noise: 12 },
    clear: { label: 'Clear', note: 'Clean, less boom, a little more presence, less room echo.', hpf: 90, hum: 1, noise: 14, room: 6, warmth: -2.5, presence: 2 },
    warm: { label: 'Warm', note: 'Clean, rounder and softer at the top.', hpf: 70, hum: 1, noise: 12, warmth: 1.5, presence: -1, air: -2 },
    studio: { label: 'Studio', note: 'Clear with more noise and echo taken out, and the two sessions matched in tone.', hpf: 90, hum: 1, noise: 16, room: 8, warmth: -2, presence: 1.5, air: 1, match: 1 },
  };
  // "Ease the hiss": where the s is brought to against its own vowel, and the most it may be turned down. Measured
  // 2026-11-27: the teacher's s sits 1.5 dB (the name Seen) to 8 dB (the name kasra) over its vowel; a natural s sits
  // about 6-8 dB under. Light leaves it just under the vowel, Strong where natural speech has it.
  const HISS = {
    off: { hiss: 0, hissOver: 0, label: 'Off' },
    light: { hiss: 10, hissOver: -2, label: 'Light', note: 'the s 2 dB under its vowel' },
    medium: { hiss: 14, hissOver: -5, label: 'Medium', note: 'the s 5 dB under its vowel' },
    strong: { hiss: 18, hissOver: -8, label: 'Strong', note: 'the s 8 dB under its vowel, as in natural speech' },
  };
  // ʿAyn's "throat action" is creaky voice at its start (47-64 Hz pulses, before the clear vowel): a matter of time, not
  // of frequency, so no EQ. The shape inside it (a high first formant, a low second) is the letter ʿayn and partly stays.
  const THROAT = {
    off: { label: 'Off', note: 'as it was said', settings: { throat: 'off' } },
    shorter: { label: 'Shorter', note: 'starts 0.1 s before the clear voice', settings: { throat: 'shorter' } },
    softer: { label: 'Softer', note: 'the creak 6 dB quieter', settings: { throat: 'softer' } },
    both: { label: 'Both', note: 'shorter, and what is left of the creak 4 dB quieter', settings: { throat: 'both' } },
  };

  // source: { rate, signal (one channel), noise, vref, match } (analyseSource's numbers, and tools/audio-report.js's
  // match curve). clip: { from, to, fadeIn, fadeOut, clearFrom } in seconds; clearFrom, on an ʿayn clip, is where its
  // clear voice begins after the creak (tools/audio-report.js carries it from the cut list). settings: DEFAULTS, overridden.
  function render(source, clip, settings = {}) {
    const s = { ...DEFAULTS, ...settings }, rate = source.rate, x = source.signal;
    // ʿAyn: 'shorter' starts 0.1 s before the clear voice (the last of the ʿayn shape stays) with a 25 ms fade in.
    const clear = Number.isFinite(clip.clearFrom) ? clip.clearFrom : null;
    const shorter = clear != null && (s.throat === 'shorter' || s.throat === 'both');
    const from = shorter ? Math.max(clip.from, clear - 0.1) : clip.from;
    const a = Math.max(0, Math.round(from * rate)), b = Math.min(x.length, Math.round(clip.to * rate));
    const pad = Math.round(0.35 * rate), a0 = Math.max(0, a - pad), b0 = Math.min(x.length, b + pad);
    let seg = Float32Array.from(x.subarray(a0, b0));
    // Loudness is matched on the vowel; on an ʿayn clip, on its clear voice only, so every version of it is set alike.
    const mask = speechMask(x.subarray(a, b), rate);
    if (clear != null) {
      const before = Math.min(mask.length, Math.max(0, Math.ceil((clear - from) * 100)));
      if (before < mask.length && mask.subarray(before).some((v) => v)) mask.fill(0, 0, before);
    }
    let report = {};
    if (s.hpf > 0) seg = highpass(seg, rate, s.hpf);
    // Mains hum: a narrow notch (about 8 Hz wide) at each harmonic tools/audio-report.js found in this recording's room tone.
    if (s.hum && source.hum) for (const f of source.hum) seg = runBiquad(seg, design('notch', f, rate, f / 8));
    if (s.noise > 0 || s.room > 0 || s.hiss > 0 || s.warmth || s.presence || s.air || s.match) ({ out: seg, report } = spectral(seg, source, s, [a - a0, b - a0]));
    if (s.comp > 1) seg = compress(seg, rate, s.comp);
    // ʿAyn: 'softer' lowers the creak 6 dB ('both': 4 dB), back to full in a straight line from 50 ms before the clear
    // voice to 10 ms after it.
    if (clear != null && (s.throat === 'softer' || s.throat === 'both')) {
      const drop = s.throat === 'softer' ? 6 : 4;
      for (let i = 0; i < seg.length; i++) {
        const t = (a0 + i) / rate;
        if (t >= clear + 0.01) break;
        seg[i] *= dbToGain(t <= clear - 0.05 ? -drop : (-drop * (clear + 0.01 - t)) / 0.06);
      }
      report.throat = s.throat;
    }
    let out = fade(seg.slice(a - a0, b - a0), rate, shorter ? 0.025 : clip.fadeIn ?? 0.015, clip.fadeOut ?? 0.08);
    let outRate = rate;
    if (s.rate && s.rate !== rate) { out = resample(out, rate, s.rate); outRate = s.rate; }
    const loud = speechLoudness(out, outRate, mask);
    const gain = Number.isFinite(loud) ? dbToGain(s.target - loud) : 1;
    for (let i = 0; i < out.length; i++) out[i] *= gain;
    const lim = limit(out, outRate, s.ceiling);
    return { samples: lim.out, rate: outRate, gainDb: 20 * Math.log10(gain), limitDb: lim.reductionDb, ...report };
  }

  // Match a finished file (the one on the site now) to the same loudness, for a fair comparison.
  function levelMatch(samples, rate, target = DEFAULTS.target, ceiling = DEFAULTS.ceiling) {
    const loud = speechLoudness(samples, rate, speechMask(samples, rate));
    const gain = Number.isFinite(loud) ? dbToGain(target - loud) : 1;
    return limit(Float32Array.from(samples, (v) => v * gain), rate, ceiling).out;
  }

  return {
    parseWav, encodeWav, bestChannel, channelOf, fft, design, runBiquad, magnitude, highpass, stftSetup, stft, istft,
    analyseSource, kWeight, kPower, lufs, speechMask, speechLoudness, measureHiss, truePeakTrack, truePeakDb, fade,
    resample, compress, limit, spectral, render, levelMatch, DEFAULTS, PRESETS, HISS, THROAT, median, percentile, powDb,
    dbToGain,
  };
}));
