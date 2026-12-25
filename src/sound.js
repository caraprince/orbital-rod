// 音效:全部用 Web Audio 即時合成,不需要音檔
const Sound = (() => {
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), AC = window.AudioContext || window.webkitAudioContext;
  let on = true, ctx = null, out, noise, air = null, bus = null;
  try { on = localStorage.getItem('rodSound') !== 'off'; } catch {}
  function init() {
    if (ctx || !AC) return !!ctx;
    ctx = new AC(); out = ctx.createGain(); out.gain.value = on ? .9 : 0;
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -10; lim.knee.value = 6; lim.ratio.value = 12; lim.attack.value = .002; lim.release.value = .2; out.connect(lim).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }
  const hiss = () => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.loopStart = 0; return s; };
  const filter = (type, f, Q = .7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = Q; return b; };
  // 起音後指數衰減的音量包絡
  function env(t, peak, attack, decay) { const g = ctx.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + attack + decay); g.connect(bus); return g; }
  function burst(t, type, f0, f1, peak, attack, decay, Q) { const s = hiss(), b = filter(type, f0, Q); b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + attack + decay); s.connect(b).connect(env(t, peak, attack, decay)); s.start(t, Math.random() * 2); s.stop(t + attack + decay + .05); }
  function tone(t, type, f0, f1, peak, attack, decay) { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + attack + decay); o.connect(env(t, peak, attack, decay)); o.start(t); o.stop(t + attack + decay + .05); }
  function stop(fade = .15) {
    if (!bus) return; const b = bus, a = air; bus = air = null;
    b.gain.setTargetAtTime(0, ctx.currentTime, fade / 3); setTimeout(() => { a?.src.forEach(s => s.stop()); b.disconnect(); }, fade * 1000 + 200);
  }
  return {
    get on() { return on; },
    toggle() { on = !on; try { localStorage.setItem('rodSound', on ? 'on' : 'off'); } catch {} if (ctx) out.gain.setTargetAtTime(on ? .9 : 0, ctx.currentTime, .03); return on; },
    stop,
    // 投放:釋放機構的悶響,接著是太空中的低沉嗡鳴。要在點擊當下呼叫,瀏覽器才允許出聲
    release() {
      if (!init()) return; ctx.resume(); stop(.05); bus = ctx.createGain(); bus.connect(out); const t = ctx.currentTime + .02;
      tone(t, 'sine', 150, 55, .5, .004, .3); burst(t, 'bandpass', 1900, 700, .35, .002, .12, 3); burst(t + .09, 'highpass', 3500, 2500, .06, .01, .7);
      const g = ctx.createGain(), wind = hiss(), lp = filter('lowpass', 200, .5), howl = hiss(), bp = filter('bandpass', 400, 5), hg = ctx.createGain(), hum = ctx.createOscillator(), hum2 = ctx.createOscillator(), ug = ctx.createGain();
      g.gain.value = hg.gain.value = 0; ug.gain.value = 0; ug.gain.setTargetAtTime(.055, t + .3, .8); hum.frequency.value = 82; hum2.frequency.value = 123.6;
      wind.connect(lp).connect(g).connect(bus); howl.connect(bp).connect(hg).connect(bus); hum.connect(ug); hum2.connect(ug); ug.connect(bus);
      const src = [wind, howl, hum, hum2]; src.forEach(s => s.start(t)); air = { src, g, lp, hg, bp, hum, hum2, ug };
    },
    // 墜落中每格呼叫:h 高度(公尺)、v 速度、rho 空氣密度
    fall(h, v, rho) {
      if (!air) return; const t = ctx.currentTime, k = clamp((Math.log10(Math.max(1e-9, .5 * rho * v * v)) - 2) / 5.2), T = .06;
      air.g.gain.setTargetAtTime(.55 * k ** 2, t, T); air.lp.frequency.setTargetAtTime(180 + 2600 * k ** 2, t, T); air.hg.gain.setTargetAtTime(.4 * k ** 3, t, T); air.bp.frequency.setTargetAtTime(350 + 1500 * k, t, T);
      air.hum.frequency.setTargetAtTime(82 + v / 220, t, .2); air.hum2.frequency.setTargetAtTime(123.6 + v / 140, t, .2); air.ug.gain.setTargetAtTime(.055 * (1 - k), t, .2);
    },
    // 棒子在空中斷裂
    crack() { if (!bus) return; const t = ctx.currentTime + .01; burst(t, 'highpass', 1800, 700, .6, .001, .16); tone(t, 'triangle', 260, 60, .6, .002, .5); for (let i = 0; i < 9; i++) { const f = 900 + Math.random() * 2600; tone(t + Math.random() * .35, 'sine', f, f * .8, .09, .001, .25 + Math.random() * .4); } },
    // 撞擊:tnt 為當量(公噸),越大越低沉、越久;glass 為玻璃破裂的秒數,沒有則為 null
    impact(tnt, water, glass) {
      if (!bus) return; const t = ctx.currentTime + .01, z = clamp((Math.log10(Math.max(tnt, .001)) + 2) / 8), L = 3.6 + 5 * z;
      if (air) { for (const g of [air.g, air.hg, air.ug]) g.gain.setTargetAtTime(0, t, .02); const { src } = air; air = null; src.forEach(s => s.stop(t + .4)); }
      burst(t, 'highpass', 2500, 900, .5, .001, .09); tone(t, 'sine', 130 - 50 * z, 30 - 8 * z, 1, .004, L * .8); tone(t, 'triangle', 85 - 25 * z, 38, .4, .004, L * .4); burst(t, 'lowpass', 3200 - 1200 * z, 70, 1, .004, L); burst(t + .12, 'lowpass', 220, 50, .7, .3, L * 1.3);
      if (water) { burst(t + .05, 'bandpass', 900, 2600, .4, .25, 2.6, .6); burst(t + 1.5, 'highpass', 2200, 4200, .16, .5, 2.6); }
      else for (let i = 0; i < 26; i++) { const u = .5 + Math.random() ** 1.5 * 3; burst(t + u, 'bandpass', 250 + Math.random() * 1100, 180, .22 * (1 - u / 4.5) * Math.random() + .02, .003, .05 + Math.random() * .12, 2); }
      if (glass !== null) for (let i = 0; i < 34; i++) { const u = glass + Math.random() ** 1.7 * 1.3, f = 2300 + Math.random() * 5200; tone(t + u, 'sine', f, f * .97, .05 * Math.random() + .008, .001, .06 + Math.random() * .3); if (i < 8) burst(t + u, 'highpass', 5000, 6500, .09, .001, .07); }
    },
    hidden(h) { if (ctx) h ? ctx.suspend() : ctx.resume(); }
  };
})();
