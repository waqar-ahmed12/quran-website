// The sound lab: every recording of the teacher, made on demand by tools/voice-dsp.js, so what the user picks here is
// exactly what tools/cut-letters.js will put on the site. QAIDA-BUILD.md step 10; docs/recordings/sound-quality.md.
// Open http://localhost:8777/tools/sound-lab.html (node serve.js). Reads recordings-inbox/sound-lab/{sources,clips}.json,
// which `node tools/audio-report.js` writes, and the recordings themselves. Nothing leaves this computer.
(() => {
  'use strict';

  const V = window.VoiceDSP;
  const DATA = '/recordings-inbox/sound-lab/';
  const TARGET = V.DEFAULTS.target;
  const OPTIONS = [
    { id: 'raw', ...V.PRESETS.raw },
    { id: 'site', label: 'On the site now', note: 'The file the lessons play today: 22 kHz, with 19 Nov\'s gentle hiss softening.' },
    { id: 'clean', ...V.PRESETS.clean },
    { id: 'clear', ...V.PRESETS.clear },
    { id: 'warm', ...V.PRESETS.warm },
    { id: 'studio', ...V.PRESETS.studio },
    { id: 'custom', label: 'Custom', note: 'Your own settings, from "Fine-tune" below.' },
  ];
  const QUALITY = { full: { label: 'Full (44.1 kHz)', rate: 44100 }, small: { label: 'Small files (22 kHz)', rate: 22050 } };
  const SLIDERS = [
    { key: 'hpf', label: 'Low cut (rumble)', min: 0, max: 150, step: 10, unit: ' Hz' },
    { key: 'hum', label: 'Hum notch', min: 0, max: 1, step: 1, fmt: (v) => (v ? 'on' : 'off') },
    { key: 'noise', label: 'Room noise down', min: 0, max: 24, step: 1, unit: ' dB' },
    { key: 'room', label: 'Room echo down', min: 0, max: 12, step: 1, unit: ' dB' },
    { key: 'hissOver', label: 'Hiss: where the s sits against its vowel', min: -12, max: 2, step: 1, unit: ' dB' },
    { key: 'hiss', label: 'Hiss: the most it may come down', min: 0, max: 20, step: 1, unit: ' dB' },
    { key: 'warmth', label: 'Warmth (220 Hz)', min: -6, max: 4, step: 0.5, unit: ' dB' },
    { key: 'presence', label: 'Presence (3.8 kHz)', min: -4, max: 6, step: 0.5, unit: ' dB' },
    { key: 'air', label: 'Air (from 9 kHz)', min: -6, max: 4, step: 0.5, unit: ' dB' },
    { key: 'match', label: 'Match the two sessions', min: 0, max: 1, step: 0.25, fmt: (v) => `${Math.round(v * 100)}%` },
    { key: 'comp', label: 'Leveller', min: 1, max: 4, step: 0.5, fmt: (v) => (v > 1 ? `${v}:1` : 'off') },
  ];
  const tunable = (preset) => Object.fromEntries(SLIDERS.map((s) => [s.key, preset[s.key] ?? V.DEFAULTS[s.key]]));
  const hissOf = (id) => { const { label, note, ...h } = V.HISS[id]; return h; };

  // Per-viewer conveniences only: the chosen sound, the picks. Storage can be missing or blocked; the page works without it.
  const store = {
    get(key, fallback) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* not kept: fine */ } },
  };
  const saved = store.get('sound-lab-state-v1', {});
  const state = {
    option: OPTIONS.some((o) => o.id === saved.option) ? saved.option : 'clean',
    hiss: V.HISS[saved.hiss] ? saved.hiss : 'light',
    throat: V.THROAT && V.THROAT[saved.throat] ? saved.throat : 'off',
    quality: QUALITY[saved.quality] ? saved.quality : 'full',
    custom: { ...tunable(V.PRESETS.clear), ...hissOf('light'), ...(saved.custom || {}) },
    filter: saved.filter || 'hissy',
    blind: false, order: OPTIONS.map((o) => o.id), selected: null,
  };
  const persist = () => store.set('sound-lab-state-v1', { option: state.option, hiss: state.hiss, throat: state.throat, quality: state.quality, custom: state.custom, filter: state.filter });
  let picks = store.get('sound-lab-picks-v1', {});

  const $ = (id) => document.getElementById(id);
  const status = (text) => { $('status').textContent = text; };
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids) if (k != null && k !== false) e.append(k);
    return e;
  }

  // ------------------------------------------------------------------------------------------------------- the data
  let clips = [], findings = [];
  const sources = new Map();
  async function json(url) {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`${url} (${r.status}). Run: node tools/audio-report.js`);
    return r.json();
  }
  function sourceFor(id) {
    const s = sources.get(id);
    if (!s.loading) {
      s.loading = (async () => {
        status(`Loading ${s.title} (once)…`);
        const r = await fetch(s.url);
        if (!r.ok) throw new Error(`${s.url} (${r.status})`);
        const wav = V.parseWav(await r.arrayBuffer());
        s.signal = V.channelOf(wav.channels, s.channel);
        s.rate = wav.rate;
        status('');
        return s;
      })();
      s.loading.catch(() => { s.loading = null; });
    }
    return s.loading;
  }

  // ------------------------------------------------------------------------------------------------------ rendering
  function settingsFor(optionId) {
    const rate = QUALITY[state.quality].rate;
    if (optionId === 'raw') return { rate };
    if (optionId === 'custom') return { ...state.custom, ...throatSettings(), rate };
    const { label, note, ...params } = V.PRESETS[optionId];
    return { ...params, ...hissOf(state.hiss), ...throatSettings(), rate };
  }
  const throatSettings = () => (V.THROAT && V.THROAT[state.throat] ? V.THROAT[state.throat].settings || {} : {});
  const cache = new Map();
  function renderClip(clip, optionId) {
    const key = `${clip.id}|${optionId}|${optionId === 'site' ? '' : JSON.stringify(settingsFor(optionId))}`;
    if (!cache.has(key)) {
      const job = (async () => {
        if (optionId === 'site') {
          if (!clip.site) return null;
          const r = await fetch(clip.site);
          if (!r.ok) throw new Error(`${clip.site} (${r.status})`);
          const wav = V.parseWav(await r.arrayBuffer());
          return { samples: V.levelMatch(wav.channels[0], wav.rate, TARGET), rate: wav.rate, info: `${wav.rate / 1000} kHz file from the site` };
        }
        const src = await sourceFor(clip.source);
        const t0 = performance.now();
        const r = V.render(src, clip, settingsFor(optionId));
        const bits = [`${(r.rate / 1000).toFixed(r.rate % 1000 ? 2 : 0)} kHz`];
        if (r.hissMaxDb) bits.push(`hiss down up to ${r.hissMaxDb.toFixed(1)} dB`);
        if (r.limitDb > 0.05) bits.push(`peak limiter ${r.limitDb.toFixed(1)} dB`);
        bits.push(`made in ${Math.round(performance.now() - t0)} ms`);
        return { samples: r.samples, rate: r.rate, info: bits.join(' · ') };
      })();
      cache.set(key, job);
      job.catch(() => cache.delete(key));
      if (cache.size > 500) cache.delete(cache.keys().next().value);
    }
    return cache.get(key);
  }

  // -------------------------------------------------------------------------------------------------------- playing
  let ctx = null, playing = null, run = 0;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  function stop() {
    run++;
    if (playing) { try { playing.src.stop(); } catch { /* already ended */ } playing = null; }
    document.querySelectorAll('.clip button.playing').forEach((b) => b.classList.remove('playing'));
  }
  async function play(clip, optionId = state.option, myRun = ++run) {
    let r;
    try { r = await renderClip(clip, optionId); } catch (e) { status(`Could not make this clip: ${e.message}`); return false; }
    if (myRun !== run) return false;
    const row = document.querySelector(`[data-clip="${CSS.escape(clip.id)}"]`);
    if (!r) { if (row) row.querySelector('.result').textContent = `${labelOf(optionId)}: not on the site.`; return true; }
    ctx = ctx || new AudioContext();
    if (ctx.state === 'suspended') await ctx.resume();
    if (playing) { try { playing.src.stop(); } catch { /* ended */ } }
    const buf = ctx.createBuffer(1, r.samples.length, r.rate);
    buf.copyToChannel(r.samples, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start();
    playing = { src, clip };
    if (row) row.querySelector('.result').textContent = `${labelOf(optionId)}: ${r.info}`;
    await new Promise((resolve) => { src.onended = resolve; });
    if (playing && playing.src === src) playing = null;
    return myRun === run;
  }
  async function playAB(clip) {
    const my = ++run;
    if (!(await play(clip, 'raw', my))) return;
    await wait(350);
    if (my === run) await play(clip, state.option, my);
  }
  async function playAll() {
    const my = ++run;
    for (const clip of visibleClips()) {
      select(clip, false);
      if (!(await play(clip, state.option, my))) return;
      await wait(300);
      if (my !== run) return;
    }
  }

  // ---------------------------------------------------------------------------------------------------------- picks
  const labelOf = (optionId) => {
    if (state.blind) return `Option ${state.order.indexOf(optionId) + 1}`;
    return OPTIONS.find((o) => o.id === optionId).label;
  };
  function pick(clip) {
    picks[clip.id] = { option: state.option, hiss: state.hiss, throat: state.throat, quality: state.quality, ...(state.option === 'custom' ? { custom: { ...state.custom } } : {}) };
    store.set('sound-lab-picks-v1', picks);
    drawPicks();
    const row = document.querySelector(`[data-clip="${CSS.escape(clip.id)}"]`);
    if (row) row.querySelector('.pick').classList.add('picked');
  }
  function pickText(p) {
    const o = OPTIONS.find((x) => x.id === p.option);
    const parts = [o ? o.label : p.option];
    if (p.option !== 'raw' && p.option !== 'site') parts.push(`hiss ${p.option === 'custom' ? `to ${p.custom.hissOver} dB, at most ${p.custom.hiss} down` : p.hiss}`);
    if (p.throat && p.throat !== 'off') parts.push(`throat ${p.throat}`);
    if (p.option !== 'site') parts.push(QUALITY[p.quality].label);
    return parts.join(' · ');
  }
  function drawPicks() {
    const ids = Object.keys(picks);
    if (!ids.length) { $('picks-summary').textContent = 'Tap ★ on a clip (or press P) when the sound you are hearing is the one you want.'; return; }
    const counts = {};
    for (const id of ids) { const t = pickText(picks[id]); counts[t] = (counts[t] || 0) + 1; }
    $('picks-summary').textContent = `${ids.length} picked. ${Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${n} × ${t}`).join('; ')}.`;
  }
  async function copy(text, done) {
    try { await navigator.clipboard.writeText(text); status(done); }
    catch {
      const t = el('textarea', {}, text);
      document.body.append(t); t.select();
      try { document.execCommand('copy'); status(done); } catch { status('Could not copy: select the text and copy it yourself.'); }
      t.remove();
    }
  }

  // ---------------------------------------------------------------------------------------------------- the controls
  function drawOptions() {
    const box = $('presets');
    box.replaceChildren();
    state.order.forEach((id, i) => {
      const o = OPTIONS.find((x) => x.id === id);
      box.append(el('button', { type: 'button', 'aria-pressed': String(state.option === id), title: state.blind ? '' : o.note,
        onclick: () => choose(id) }, `${i + 1} · ${state.blind ? `Option ${i + 1}` : o.label}`));
    });
    const o = OPTIONS.find((x) => x.id === state.option);
    $('preset-note').textContent = state.blind ? 'Blind test: the names are hidden. Pick what you like, then show the names.' : o.note;
    const fixed = state.option === 'raw' || state.option === 'site';
    const hb = $('hiss');
    hb.replaceChildren(...Object.entries(V.HISS).map(([id, h]) => el('button', { type: 'button', 'aria-pressed': String(state.hiss === id), disabled: fixed, title: h.note || '',
      onclick: () => { state.hiss = id; if (state.option === 'custom') { Object.assign(state.custom, hissOf(id)); drawSliders(); } persist(); drawOptions(); replay(); } }, h.label)));
    const tb = $('throat');
    if (V.THROAT) {
      tb.replaceChildren(...Object.entries(V.THROAT).map(([id, t]) => el('button', { type: 'button', 'aria-pressed': String(state.throat === id), disabled: fixed,
        title: t.note || '', onclick: () => { state.throat = id; persist(); drawOptions(); replay(); } }, t.label)),
        el('span', { class: 'note' }, 'Acts on the ʿayn clips only (filter “ʿAyn”).'));
    } else {
      tb.replaceChildren(el('button', { type: 'button', 'aria-pressed': 'true', disabled: true }, 'Off'),
        el('span', { class: 'note' }, 'Being measured in your other session; it arrives here as soon as it is ready.'));
    }
    const qb = $('quality');
    qb.replaceChildren(...Object.entries(QUALITY).map(([id, q]) => el('button', { type: 'button', 'aria-pressed': String(state.quality === id), disabled: state.option === 'site',
      onclick: () => { state.quality = id; persist(); drawOptions(); replay(); } }, q.label)));
  }
  function choose(id) { state.option = id; persist(); drawOptions(); replay(); }
  function replay() { const c = clips.find((x) => x.id === state.selected); if (c) play(c); }

  function drawSliders() {
    const box = $('sliders');
    box.replaceChildren(...SLIDERS.map((s) => {
      const value = state.custom[s.key];
      const out = el('output', {}, s.fmt ? s.fmt(value) : `${value}${s.unit || ''}`);
      const input = el('input', { type: 'range', min: s.min, max: s.max, step: s.step, value, 'aria-label': s.label,
        oninput: (e) => { const v = Number(e.target.value); state.custom[s.key] = v; out.textContent = s.fmt ? s.fmt(v) : `${v}${s.unit || ''}`; },
        onchange: () => { persist(); if (state.option !== 'custom') choose('custom'); else replay(); } });
      return el('label', {}, el('span', {}, s.label), out, input);
    }));
  }

  // ------------------------------------------------------------------------------------------------------ the clips
  const isNov27 = (c) => c.group.startsWith('n27-');
  const hotter = (c, db) => Number.isFinite(c.hissVowelDb) && c.hissVowelDb > db;
  const isHissy = (c) => (isNov27(c) ? hotter(c, -4) : c.hissy || hotter(c, -3));
  const FILTERS = () => {
    const groups = [...new Set(clips.map((c) => c.group))];
    return [
      ['hissy', 'Hissy (s, sh, z…)', isHissy],
      ['ayn', 'ʿAyn', (c) => c.key === 'ع'],
      ['flagged', 'Flagged', (c) => (c.flags && c.flags.length) || c.hold],
      ['all', 'All', () => true],
      ...groups.map((g) => [g, clips.find((c) => c.group === g).groupTitle, (c) => c.group === g]),
    ];
  };
  const visibleClips = () => { const f = FILTERS().find(([id]) => id === state.filter) || FILTERS()[0]; return clips.filter(f[2]); };
  function drawFilters() {
    $('filters').replaceChildren(...FILTERS().map(([id, label, test]) => el('button', { type: 'button', 'aria-pressed': String(state.filter === id),
      onclick: () => { state.filter = id; persist(); drawFilters(); drawClips(); } }, `${label} (${clips.filter(test).length})`)));
  }
  function groupHeading(group) {
    const c = clips.find((x) => x.group === group), s = sources.get(c.source);
    if (isNov27(c) && s && s.naming) return `${c.groupTitle}: ends on “${s.naming.vowel}”, says ${s.naming.naming} (${s.naming.sure})`;
    return c.groupTitle;
  }
  function drawClips() {
    const shown = visibleClips(), box = $('clips');
    box.replaceChildren();
    let list = null, last = null;
    for (const c of shown) {
      if (c.group !== last) { last = c.group; box.append(el('h3', { class: 'group-title' }, groupHeading(c.group))); list = el('ul', { class: 'clips' }); box.append(list); }
      const chips = [];
      if (c.hold) chips.push(el('span', { class: 'chip bad', title: c.hold }, 'held off the site'));
      if (!c.site && !isNov27(c)) chips.push(el('span', { class: 'chip' }, 'not on the site'));
      for (const f of c.flags || []) chips.push(el('span', { class: /hiss|louder|quieter|peak|creaky/.test(f) ? 'chip warn' : 'chip' }, f));
      const glyph = isNov27(c) ? String(c.item) : c.glyph;
      const row = el('li', { class: `clip${state.selected === c.id ? ' selected' : ''}`, 'data-clip': c.id },
        el('div', { class: 'glyph', lang: isNov27(c) ? null : 'ar', dir: isNov27(c) ? null : 'rtl' }, glyph),
        el('div', {}, el('div', { class: 'name' }, `${c.name}`, el('span', { class: 'note' }, ` · ${c.seconds.toFixed(1)} s`)), el('div', { class: 'chips' }, ...chips), el('div', { class: 'result' })),
        el('div', { class: 'acts' },
          el('button', { type: 'button', 'aria-label': `Play ${c.name}`, onclick: () => { select(c); play(c); } }, '▶'),
          el('button', { type: 'button', title: 'As recorded, then the chosen sound', onclick: () => { select(c); playAB(c); } }, 'A/B'),
          el('button', { type: 'button', class: `pick${picks[c.id] ? ' picked' : ''}`, 'aria-label': `Pick the chosen sound for ${c.name}`, title: picks[c.id] ? pickText(picks[c.id]) : 'Pick the chosen sound for this clip',
            onclick: () => { select(c); pick(c); } }, '★')));
      list.append(row);
    }
    if (!shown.length) box.append(el('p', { class: 'note' }, 'No clips here.'));
  }
  function select(c, scroll = true) {
    state.selected = c.id;
    document.querySelectorAll('.clip.selected').forEach((r) => r.classList.remove('selected'));
    const row = document.querySelector(`[data-clip="${CSS.escape(c.id)}"]`);
    if (row) { row.classList.add('selected'); if (scroll) row.scrollIntoView({ block: 'nearest' }); }
  }

  // ------------------------------------------------------------------------------------------------------- keyboard
  document.addEventListener('keydown', (e) => {
    if ((e.target instanceof Element && e.target.matches('input, textarea, select, summary')) || e.ctrlKey || e.metaKey || e.altKey) return;
    const shown = visibleClips(), i = shown.findIndex((c) => c.id === state.selected);
    if (/^[1-7]$/.test(e.key)) { choose(state.order[Number(e.key) - 1]); e.preventDefault(); }
    else if (e.key === ' ') { replay(); e.preventDefault(); }
    else if (e.key === 'a' || e.key === 'A') { const c = shown[i]; if (c) playAB(c); }
    else if (e.key === 'p' || e.key === 'P') { const c = shown[i]; if (c) pick(c); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const next = shown[Math.max(0, Math.min(shown.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
      if (next) { select(next); play(next); }
      e.preventDefault();
    }
  });

  // ---------------------------------------------------------------------------------------------------------- start
  async function boot() {
    const [s, c] = await Promise.all([json(`${DATA}sources.json`), json(`${DATA}clips.json`)]);
    for (const src of s.sources) sources.set(src.id, { ...src });
    clips = c.clips;
    findings = c.findings;
    $('findings').replaceChildren(...findings.map((f) => el('li', { class: f.severity }, f.text)));
    $('blind').addEventListener('click', () => {
      state.blind = true;
      const ids = OPTIONS.map((o) => o.id);
      for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
      state.order = ids;
      $('blind').setAttribute('aria-pressed', 'true'); $('reveal').hidden = false;
      drawOptions(); drawClips();
    });
    $('reveal').addEventListener('click', () => {
      state.blind = false; state.order = OPTIONS.map((o) => o.id);
      $('blind').setAttribute('aria-pressed', 'false'); $('reveal').hidden = true;
      drawOptions(); drawClips();
    });
    $('play-all').addEventListener('click', playAll);
    $('stop').addEventListener('click', stop);
    $('from-preset').addEventListener('click', () => {
      const base = V.PRESETS[state.option] || V.PRESETS.clear;
      state.custom = { ...tunable(base), ...(state.option === 'raw' || state.option === 'site' ? {} : hissOf(state.hiss)) };
      persist(); drawSliders(); choose('custom');
    });
    $('copy-settings').addEventListener('click', () => copy(`Sound lab, Custom settings: ${JSON.stringify(state.custom)}`, 'Settings copied: paste them to Claude.'));
    $('copy-picks').addEventListener('click', () => {
      const lines = Object.entries(picks).map(([id, p]) => { const c = clips.find((x) => x.id === id); return `${id}${c ? ` (${c.name})` : ''}: ${pickText(p)}${p.custom ? ` ${JSON.stringify(p.custom)}` : ''}`; });
      copy(lines.length ? `Sound lab picks:\n${lines.join('\n')}` : 'Sound lab: no picks yet.', 'Picks copied: paste them to Claude.');
    });
    $('clear-picks').addEventListener('click', () => { picks = {}; store.set('sound-lab-picks-v1', picks); drawPicks(); drawClips(); });
    drawOptions(); drawSliders(); drawFilters(); drawClips(); drawPicks();
    status('');
    window.__lab = { clips, sources, settingsFor, renderClip, state };
  }
  boot().catch((e) => status(`Could not start: ${e.message}`));
})();
