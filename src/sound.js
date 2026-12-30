// 音效:真實錄音(sfx.mp3,都是 CC0)疊上即時合成的低頻、氣流與空間回音。錄音還沒載入時,只用合成的部分
const Sound = (() => {
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k, rnd = (a, b) => a + Math.random() * (b - a), AC = window.AudioContext || window.webkitAudioContext;
  // 各段錄音在 sfx.mp3 裡的 [開始, 長度](秒),由 make_sfx.py 印出;PULSE 為開頭對時脈衝的位置
  const CLIPS = { bang: [.3, 1.5622], bang2: [1.9822, 1.6418], thunder: [3.744, 4.125], thunder2: [7.989, 3.8563], glass: [11.9653, 2.8762], glass2: [14.9614, 2.7683], splash: [17.8498, 1.5802], gravel: [19.55, 5], wind: [24.72, 4.5], fire: [29.44, 4.5], sea: [34.16, 4], rain: [38.38, 3] }, PULSE = .1;
  let on = true, ctx = null, out, white, brown, drift, space, clips = null, lag = 0, run = null;
  try { on = localStorage.getItem('rodSound') !== 'off'; } catch {}

  // ---------- 素材 ----------
  // 雜訊:white 沙沙聲、brown 低沉的隆隆聲、drift 緩慢起伏(拿來控制音量,像陣風)
  function noises() {
    const sr = ctx.sampleRate, make = (sec, ch, fill) => { const b = ctx.createBuffer(ch, sec * sr, sr); for (let c = 0; c < ch; c++) fill(b.getChannelData(c)); return b; };
    // 循環的雜訊把尾端疊回開頭,接縫才不會有喀聲
    const seam = (d, f) => { const n = d.length, m = sr * .2 | 0, x = new Float32Array(n + m); f(x); for (let i = 0; i < n; i++) { const k = i / m; d[i] = k < 1 ? x[i] * Math.sqrt(k) + x[n + i] * Math.sqrt(1 - k) : x[i]; } };
    white = make(3, 2, d => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; });
    brown = make(5, 2, d => seam(d, x => { let y = 0; for (let i = 0; i < x.length; i++) { y = y * .996 + (Math.random() * 2 - 1) * .075; x[i] = y; } }));
    drift = make(7, 1, d => seam(d, x => { let y = 0, z = 0; const k = 1 - Math.exp(-44 / sr); for (let i = 0; i < x.length; i++) { y += ((Math.random() * 2 - 1) - y) * k; z += (y - z) * k; x[i] = clamp(z * 38, -1, 1); } }));
    // 戶外的回音:先是幾道零散的反射,再來是越來越悶的餘韻;左右聲道各自不同
    space = make(4.5, 2, d => {
      let y = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, k = 1 - Math.exp(-2 * Math.PI * (260 + 5200 * Math.exp(-t * 2.6)) / sr); y += ((Math.random() * 2 - 1) - y) * k; d[i] = y * Math.exp(-t * 1.5) * Math.min(1, t / .05) * (1 + 1.6 * t) * .5; }
      for (let n = 0; n < 9; n++) { const t = rnd(.09, 1.3), a = 5 * Math.exp(-t * 1.8) * (Math.random() < .5 ? -1 : 1), w = sr * mix(.0006, .004, t) | 0, o = t * sr | 0; for (let i = 0; i < w * 6; i++) d[o + i] += a * Math.exp(-i / w) / Math.sqrt(w); }
    });
  }
  const soft = k => { const c = new Float32Array(1025); for (let i = 0; i < 1025; i++) c[i] = Math.tanh((i / 512 - 1) * k) / Math.tanh(k); return c; };
  function init() {
    if (ctx || !AC) return !!ctx;
    ctx = new AC(); out = ctx.createGain(); out.gain.value = on ? .8 : 0;
    const lim = ctx.createDynamicsCompressor(), clip = ctx.createWaveShaper(), trim = ctx.createGain(); lim.threshold.value = -14; lim.knee.value = 10; lim.ratio.value = 8; lim.attack.value = .004; lim.release.value = .28; trim.gain.value = .8; clip.curve = soft(1.4);
    out.connect(lim).connect(trim).connect(clip).connect(ctx.destination); noises(); return true;
  }
  // 解碼不需要使用者先點擊,所以開網頁後就先做好
  async function load(blob) {
    const O = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!O) return;
    const raw = await blob.arrayBuffer(), b = await new Promise((ok, no) => { const p = new O(1, 1, 44100).decodeAudioData(raw, ok, no); p?.catch?.(no); }), d = b.getChannelData(0);
    // 每種瀏覽器解 MP3 時,開頭多出的空白不同,用脈衝對時
    let i = 0; const end = .28 * b.sampleRate; while (i < end && Math.abs(d[i]) < .3) i++; if (i >= end) throw Error('sfx.mp3 對時失敗'); lag = i / b.sampleRate - PULSE; clips = b;
  }

  // ---------- 積木 ----------
  const gain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const filter = (type, f, Q = .7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = Q; return b; };
  const pan = p => { if (!ctx.createStereoPanner) return gain(1); const n = ctx.createStereoPanner(); n.pan.value = clamp(p, -1, 1); return n; };
  const keep = s => { run.src.add(s); s.onended = (r => () => r.src.delete(s))(run); return s; };
  const chain = (...n) => { n.reduce((a, b) => (a.connect(b), b)); return n.at(-1); };
  // 送到主輸出,wet 為回音的份量
  function send(node, wet) { node.connect(run.dry); if (wet) chain(node, gain(wet), run.wet); }
  // drive 把波形推到飽和,像近距離錄到的爆炸,小喇叭也聽得出力道
  const crush = k => { const w = ctx.createWaveShaper(); w.curve = soft(k); return w; };
  // 播一段錄音。rate 越小越低沉、越慢,聽起來就越大、越遠
  function clip(name, t, { g = 1, rate = 1, p = 0, lp = 0, hp = 0, wet = .25, from = 0, len = 0, drive = 0 } = {}) {
    if (!clips) return; const [a, d] = CLIPS[name], s = keep(ctx.createBufferSource()), v = gain(g), n = Math.min(len || d, d - from), T = n / rate; s.buffer = clips; s.playbackRate.value = rate;
    if (len) { v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + .004); v.gain.setValueAtTime(g, t + T * .5); v.gain.linearRampToValueAtTime(0, t + T); }
    send(chain(s, ...(drive ? [filter('highpass', 70), crush(drive)] : []), ...(lp ? [filter('lowpass', lp)] : []), ...(hp ? [filter('highpass', hp)] : []), v, pan(p)), wet); s.start(t, a + lag + from, n);
  }
  // 循環的錄音,回傳音量節點;左右各放一份、速度略有不同,才有寬度
  function loop(name, t, { rate = 1, lp = 0, wide = .7, to = run.dry } = {}) {
    const v = gain(0); v.connect(to); if (!clips) return v; const [a, d] = CLIPS[name];
    for (const q of [-1, 1]) { const s = keep(ctx.createBufferSource()); s.buffer = clips; s.loop = true; s.loopStart = a + lag; s.loopEnd = a + lag + d; s.playbackRate.value = rate * (1 + q * .035); chain(s, ...(lp ? [filter('lowpass', lp)] : []), pan(q * wide), v); s.start(t, a + lag + rnd(0, d * .9)); }
    return v;
  }
  const hiss = (buf, t) => { const s = keep(ctx.createBufferSource()); s.buffer = buf; s.loop = true; s.start(t, rnd(0, buf.duration * .9)); return s; };
  // 起音後指數衰減的音量
  function env(t, peak, attack, decay) { const g = gain(0); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + attack + decay); return g; }
  function burst(t, buf, type, f0, f1, peak, attack, decay, { Q = .7, wet = .2, p = 0 } = {}) { const s = hiss(buf, t), b = filter(type, f0, Q), T = attack + decay; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + T); send(chain(s, b, env(t, peak, attack, decay), pan(p)), wet); s.stop(t + T + .05); }
  function tone(t, f0, f1, peak, attack, decay, { wet = 0, p = 0, drive = 0, type = 'sine' } = {}) { const o = keep(ctx.createOscillator()), T = attack + decay, n = [o, env(t, peak, attack, decay)]; o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + T); if (drive) { const w = ctx.createWaveShaper(); w.curve = soft(drive); n.push(w); } n.push(pan(p)); send(chain(...n), wet); o.start(t); o.stop(t + T + .05); }
  // 金屬棒被敲響:兩端自由的長棒,泛音比例是 1、2.76、5.40、8.93、13.3,越高的消失得越快
  function ring(t, f, peak, decay, p = 0) { [1, 2.756, 5.404, 8.933, 13.34].forEach((k, i) => { if (f * k < 15e3) for (const q of [-1, 1]) tone(t, f * k * (1 + q * .0016), f * k * (1 + q * .0016), peak * .5 / (1 + i * .7), .001, decay / (1 + i * .8), { wet: .3, p }); }); }
  const ramp = (param, v, T, t = ctx.currentTime) => param.setTargetAtTime(v, t, T);

  // ---------- 一次投放 ----------
  // dry 直達聲、wet 進回音;tone 平常全開,從太空看時關小,只剩悶響
  function begin() {
    const dry = gain(1), wet = gain(1), rev = ctx.createConvolver(), t = filter('lowpass', 20e3), end = gain(1); rev.normalize = true; rev.buffer = space; chain(wet, rev, gain(1.5), t); chain(dry, t, end, out);
    run = { dry, wet, tone: t, end, src: new Set(), air: null, bed: null };
  }
  function stop(fade = .15) {
    if (!run) return; const r = run; run = null; ramp(r.end.gain, 0, fade / 3);
    setTimeout(() => { for (const s of r.src) { try { s.stop(); } catch {} } r.end.disconnect(); }, fade * 1000 + 200);
  }
  // 氣流聲收掉
  function calm(T) { const a = run.air; if (!a) return; run.air = null; const t = ctx.currentTime; for (const g of a.level) ramp(g.gain, 0, T / 3); for (const s of a.src) s.stop(t + T * 3); }
  // 現場的環境聲:風、雨、海浪
  function bed(water, rain) {
    if (run.bed) return run.bed; const t = ctx.currentTime, b = { wind: loop('wind', t, { rate: .8, lp: 700 }), sea: water ? loop('sea', t, { rate: .85 }) : null, rain: rain ? loop('rain', t) : null };
    ramp(b.wind.gain, water ? .05 : .09, .4); if (b.sea) ramp(b.sea.gain, .2, .4); if (b.rain) ramp(b.rain.gain, .3 * rain, .4); return run.bed = b;
  }
  return {
    get on() { return on; }, load, stop: fade => stop(fade),
    toggle() { on = !on; try { localStorage.setItem('rodSound', on ? 'on' : 'off'); } catch {} if (ctx) ramp(out.gain, on ? .8 : 0, .03); return on; },
    // 投放:扣鎖彈開、棒身輕響,接著是太空中從機身傳來的低鳴。要在點擊當下呼叫,瀏覽器才允許出聲
    release() {
      if (!init()) return; ctx.resume(); stop(.05); begin(); const t = ctx.currentTime + .03;
      clip('bang', t, { g: .22, rate: 1.7, lp: 900, wet: 0 }); tone(t, 120, 48, .5, .003, .28); burst(t, white, 'bandpass', 2400, 900, .3, .001, .05, { Q: 2, wet: 0 }); burst(t + .11, white, 'bandpass', 1700, 800, .22, .001, .07, { Q: 2, wet: 0 }); ring(t + .02, 310, .05, 1.6); burst(t + .13, white, 'highpass', 4200, 2600, .05, .02, .9, { wet: 0 });
      const n0 = new Set(run.src), gust = hiss(drift, t), gust2 = hiss(drift, t), sway = gain(0), sway2 = gain(0), low = gain(0), rush = gain(0), howl = gain(0), roar = gain(0), hum = gain(0), lp = filter('lowpass', 200, .4), bp = filter('bandpass', 420, 1.6), rl = filter('lowpass', 160, .5), sh = ctx.createWaveShaper(); sh.curve = soft(3);
      chain(gust, sway); chain(gust2, sway2); sway.connect(rush.gain); sway2.connect(howl.gain);
      chain(hiss(white, t), lp, rush, run.dry); const w = loop('wind', t, { rate: 1.5, to: bp }); w.gain.value = 1; chain(bp, howl, run.dry); chain(hiss(brown, t), sh, filter('highpass', 55), rl, roar, run.dry); chain(hiss(brown, t), filter('lowpass', 110), low, run.dry);
      const h1 = keep(ctx.createOscillator()), h2 = keep(ctx.createOscillator()); h1.frequency.value = 58; h2.frequency.value = 58.7; h1.connect(hum); h2.connect(hum); hum.connect(run.dry); h1.start(t); h2.start(t); ramp(hum.gain, .022, .8, t + .3); ramp(low.gain, .03, .8, t + .3);
      run.air = { src: [...run.src].filter(s => !n0.has(s)), level: [rush, howl, roar, hum, low, sway, sway2], rush, howl, roar, hum, low, sway, sway2, lp, bp, rl, w };
    },
    // 墜落中每格呼叫:v 速度、rho 空氣密度。迎面壓力越大,氣流聲越響、越尖,最後變成轟鳴
    fall(h, v, rho) {
      const a = run?.air; if (!a) return; const k = clamp((Math.log10(Math.max(1e-9, .5 * rho * v * v)) - 2) / 5.2), T = .08;
      ramp(a.rush.gain, .13 * k ** 2, T); ramp(a.sway.gain, .08 * k ** 2, T); ramp(a.lp.frequency, 160 + 3600 * k ** 2.2, T); ramp(a.howl.gain, .36 * k ** 1.6, T); ramp(a.sway2.gain, .24 * k ** 1.6, T); ramp(a.bp.frequency, 320 + 900 * k, T);
      ramp(a.roar.gain, .16 * k ** 3, T); ramp(a.rl.frequency, 120 + 520 * k ** 2, T); ramp(a.hum.gain, .022 * (1 - k), .2); ramp(a.low.gain, .03 + .03 * k, .2);
    },
    // 棒子在空中斷裂
    // tnt:解體時在空中放掉的能量,夠大時加上一聲空爆
    crack(tnt = 0, rock = false) { if (!run) return; const t = ctx.currentTime + .01, z = clamp((Math.log10(Math.max(tnt, 1e-3)) - 1) / 6); if (z > 0) { clip('thunder', t + .05, { g: .5 + .4 * z, rate: mix(1, .6, z), wet: .4, drive: 3 }); tone(t, 80, 28, .3 + .2 * z, .004, .9 + 1.5 * z, { drive: 2 }); } clip('bang', t, { g: .8, rate: 1.5, wet: .3 }); burst(t, white, 'highpass', 2200, 800, .6, .001, .12, { wet: .4 }); tone(t, 210, 55, .6, .002, .4); if (!rock) { ring(t, 420, .16, 1.3); for (let i = 0; i < 6; i++) ring(t + rnd(.05, .6), rnd(700, 2300), rnd(.02, .06), rnd(.3, .9), rnd(-.8, .8)); } },
    // 鏡頭切到現場,等棒子落下。比音速快的棒子,聲音會落在後面,所以這時只聽得到風
    wait(v, water, rain) { if (!run) return; calm(v > 340 ? .35 : 1.2); bed(water, rain); },
    // 撞擊:tnt 當量(公噸)越大,越低沉、越久;late 為震波傳到耳邊前的秒數,glass 為玻璃破裂的秒數(沒有則為 null)
    impact({ rock = false, tnt, v, water = false, glass = null, fire = false, rain = 0, late = .3 }) {
      if (!run) return; calm(.08); const b = bed(water, rain), now = ctx.currentTime + .01, z = clamp((Math.log10(Math.max(tnt, 1e-4)) + 3) / 8), big = clamp((Math.log10(Math.max(tnt, 1e-6)) + 5) / 3), t = now + late, R = mix(1.25, .5, z), L = mix(1.2, 7, z), w = water ? .75 : 1; run.dry.gain.value = run.wet.gain.value = mix(.4, 1, big);
      // 地面的震動先到,悶而低;空氣中的爆震隨後
      tone(now, 48, 24, .26 * big ** 2 + .02, .02, late + 1.2 + L * .3, { drive: 2 }); burst(now, brown, 'lowpass', 90, 55, .3 * big, .06, late + 1 + L * .3, { wet: 0 });
      if (big > .3) {
        burst(t, white, 'highpass', 1400, 500, .75 * big * w, .0008, .05, { wet: .5 }); burst(t + .012, white, 'lowpass', 5200 - 2600 * z, 180, .5 * big * w, .002, .5 + z, { wet: .3 });
        clip('bang', t, { g: 1.1 * big * w, rate: R, p: -.15, wet: .5, drive: 5 }); clip('bang2', t + .03 + .06 * z, { g: .8 * big * w, rate: R * .8, p: .25, wet: .5, drive: 4 });
        clip('thunder', t + .02, { g: .95 * big, rate: mix(1.05, .55, z), p: -.3, wet: .35, drive: 4 }); if (z > .2) clip('thunder2', t + .25 + .5 * z, { g: .8 * z + .2, rate: mix(.9, .45, z), p: .35, lp: 1800 - 1000 * z, wet: .35 });
        tone(t, 92 - 34 * z, 27 - 7 * z, .5 * big ** 2, .003, .7 + L * .45, { drive: 1 + 1.5 * big }); burst(t + .05, brown, 'lowpass', 320 - 120 * z, 48, .4 * big, .08, L, { wet: .15 });
        // 爆風掃過
        burst(t + .12, white, 'bandpass', 900 - 400 * z, 160, .28 * big, .25, .9 + 1.6 * z, { Q: .6, wet: .2 });
      } else clip('bang2', now, { g: .5, rate: 1.1, lp: 1200, wet: .2 });
      // 慢的棒子不會炸開,聽得到金屬撞地的聲響
      if (v < 1200 && !water && !rock) ring(now + .005, clamp(260 * (.01 / Math.max(tnt, 1e-5)) ** .15, 90, 900), .28 * (1 - v / 1400), 2.2);
      if (water) {
        clip('splash', t + .02, { g: .9, rate: mix(.8, .32, z), p: -.3, wet: .3 }); clip('splash', t + .3, { g: .7, rate: mix(.65, .27, z), p: .35, wet: .3 }); burst(t + .1, white, 'bandpass', 500, 1900, .3 * big, .5, 2.2 + z, { Q: .5 });
        // 水柱落回水面,接著是湧浪
        for (let i = 0; i < 9; i++) clip('splash', t + 1.4 + rnd(0, 2.6 + 2 * z), { g: rnd(.12, .34), rate: rnd(.5, 1.1), p: rnd(-.9, .9), wet: .3 }); burst(t + 1.3, white, 'highpass', 1500, 2600, .13 * big, 1, 3.4 + z);
        ramp(b.sea.gain, .75, 1.2, t + 1.5); ramp(b.sea.gain, .25, 4, t + 8);
      } else {
        // 土石與碎片落下:先密後疏,小的清脆、大的沉悶
        const n = Math.round(mix(10, 42, big)); for (let i = 0; i < n; i++) { const u = .7 + Math.random() ** 1.6 * (2.8 + 3 * z), s = Math.random(); clip('gravel', t + u, { g: rnd(.35, 1.3) * (1.25 - u / 7) * mix(.5, 1, big), rate: mix(.42, 1.25, s), p: rnd(-.95, .95), lp: mix(1400, 7000, s), wet: .2, from: rnd(0, 4.5), len: rnd(.18, .5) }); }
        for (let i = 0; i < 5 * big; i++) clip('bang2', t + rnd(.9, 3.4 + 2 * z), { g: rnd(.08, .24), rate: rnd(.6, 1), p: rnd(-.8, .8), lp: 420, wet: .35, len: .5 });
      }
      if (glass !== null) { const g = now + glass; clip('glass', g, { g: .5, p: -.45, wet: .3 }); clip('glass2', g + .07, { g: .42, rate: .93, p: .5, wet: .3 }); for (let i = 0; i < 6; i++) clip(i % 2 ? 'glass' : 'glass2', g + rnd(.25, 1.9), { g: rnd(.08, .24), rate: rnd(.8, 1.25), p: rnd(-.95, .95), wet: .4, from: rnd(0, .5), len: rnd(.7, 2) }); }
      if (fire) { const f = loop('fire', t, { rate: .9 }), g = loop('fire', t, { rate: .55, lp: 900 }); ramp(f.gain, .9, 1.2, t + 1.6); ramp(g.gain, .6, 1.5, t + 1.6); }
      // 環境聲留一陣子,再慢慢淡出
      ramp(b.wind.gain, .13, 2, t + 2); const r = run; ramp(r.end.gain, 0, 2.5, now + 24); setTimeout(() => { if (run === r) stop(.1); }, 38e3);
    },
    // 鏡頭拉到太空時只剩悶響,回到現場再恢復
    far(yes) { if (!run || run.away === yes) return; run.away = yes; ramp(run.tone.frequency, yes ? 220 : 20e3, .25); },
    hidden(h) { if (ctx) h ? ctx.suspend() : ctx.resume(); }
  };
})();
