/* Cine mode (?demo=1&cine=1&t=<ms>): the clip script for the announcement GIF / MP4. Pure functions of the time t (seconds):
   scene boundaries, time warps into the replay and the showcase, camera, captions, counters. No DOM, no clock, no randomness.
   The page (app.js) applies them. */
(function (root) {
  'use strict';

  /* scene boundaries = the END of each scene, seconds (frame i of the clip shows t = i / fps); v3 = slower, 4.9 s for the line.
     v3.2: no dark hook any more (dark -> white -> dark looked bad): the clip opens on the white PDF, hook = 0 (empty scene) */
  var T = { hook: 0, paper: 1.5, paperEnd: 2.1, conv: 3.9, path: 6.4, pass: 9.0, stop: 10.3, valve: 12.8, total: 14.5,
    closeAt: 10.8, countEnd: 11.8, endFade: 0.3, passLead: 0.2, passDwell: 0.4 };
  var REPLAY_MS = 5000;
  /* mirrors js/replay.js (stage windows in ms); the selftest compares the counts with the labels replay.js itself returns */
  var STARTS = [0, 1000, 2200, 3800, 4300], ENDS = [1000, 2200, 3800, 4300, 5000];

  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function ease(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }

  function stage(t) {
    if (t < T.hook) return 'hook';
    if (t < T.paper) return 'paper';
    if (t < T.conv) return 'conv';
    if (t < T.path) return 'path';
    if (t < T.pass) return 'pass';
    if (t < T.stop) return 'stop';
    if (t < T.valve) return 'valve';
    return 'end';
  }
  function sceneStart(st) {
    return { hook: 0, paper: T.hook, conv: T.paper, path: T.conv, pass: T.path, stop: T.pass, valve: T.stop, end: T.valve }[st];
  }

  /* 0 = white paper ... 8 = control screen */
  function paperLevel(t) {
    if (t < T.hook) return 8;                               /* the hook is a dark teaser */
    if (t < T.paper) return 0;
    return Math.min(8, Math.floor((t - T.paper) / (T.paperEnd - T.paper) * 9));
  }
  /* time warps: the page's own replay (5000 ms) and showcase (5000 ms) squeezed or stretched into their scenes */
  function replayMs(t) { return clamp((t - T.paper) / (T.conv - T.paper) * REPLAY_MS, 0, REPLAY_MS); }
  function showMs(t) {
    if (t < T.hook) return 4000 + t * 1000;
    if (t < T.conv) return 0;
    if (t < T.path) return 700 + (t - T.conv) / (T.path - T.conv) * 2600;      /* the wave starts at once (0-700 ms of the page's own showcase is the veil fading in) */
    if (t < T.pass) return 3300;                                               /* the whole path stays lit while the marker runs it */
    if (t < T.stop) return 3400 + (t - T.pass) * 1000;                         /* the stop scene plays at natural speed; the ring shows at 3500, the callout at 3800 */
    return 5000;
  }
  /* clock of the flow dashes (ms): keeps running while the showcase itself is parked at 3300 */
  function flowMs(t) { return t >= T.path && t < T.pass ? 3300 + (t - T.path) * 1000 : showMs(t); }
  /* position 0..1 of the route marker (tank -> reactor, in flow direction) during the pass scene, null outside it */
  function slug(t) {
    if (t < T.path || t >= T.pass) return null;
    return clamp((t - T.path - T.passLead) / (T.pass - T.path - T.passLead - T.passDwell), 0, 1);
  }
  /* how many of the route's stations (equipment, in order) the marker has reached; route = {len, stations: [{s}]} */
  function stationsOn(route, p) {
    if (p === null || !route) return 0;
    return route.stations.filter(function (q) { return p * route.len >= q.s - 0.5; }).length;
  }

  /* camera framing from the sheet itself: tank T-101 .. reactor R-101 is the path, the flag is where it stops */
  function geometry(nodes, flags, page) {
    var by = {}, flag = null;
    nodes.forEach(function (n) { if (n.tag) by[n.tag] = n; });
    (flags || []).forEach(function (f) { if (!flag && f.status === 'open') flag = f.where; });
    var a = by['T-101'].bbox, b = by['R-101'].bbox, e = by['E-101'].bbox;
    var x0 = Math.min(a[0], b[0]), x1 = Math.max(a[2], b[2]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[3], b[3]);
    if (flag) y1 = Math.max(y1, flag[1]);
    return { page: page, span: x1 - x0, pathX: (x0 + x1) / 2, pathY: (y0 + y1) / 2, flag: flag || [(x0 + x1) / 2, (y0 + y1) / 2],
      valveX: (a[0] - 60 + e[2] + 90) / 2, valveW: e[2] + 90 - (a[0] - 60) };
  }
  /* camera in sheet units: {cx, cy, w}; the viewBox height comes from the screen aspect. Cuts between ideas, one push on the path. */
  function camera(t, g) {
    var st = stage(t), wide = { cx: g.page.w / 2, cy: g.page.h * 0.45, w: g.page.w };
    var lift = 0.05;                                         /* keeps the action above the caption band */
    if (st === 'hook' || st === 'paper' || st === 'conv') return wide;
    if (st === 'path' || st === 'pass') {
      var w0 = g.span * 1.12, w1 = g.span * 1.03, k = st === 'pass' ? 1 : ease((t - T.conv) / (T.path - T.conv));
      var w = w0 + (w1 - w0) * k;
      return { cx: g.pathX, cy: g.pathY + w * 9 / 16 * lift, w: w };
    }
    if (st === 'stop') return { cx: g.flag[0] - 217, cy: g.flag[1] - 50, w: 620 };
    if (st === 'end') { var we = g.span * 1.06; return { cx: g.pathX, cy: g.pathY + we * 9 / 16 * lift, w: we }; }   /* the end card sits on the whole route, dimmed */
    /* valve scene: tank T-101 to exchanger E-101, so the valve and the edges that go dark are big enough to read */
    return { cx: g.valveX, cy: g.pathY + g.valveW * 9 / 16 * lift, w: g.valveW };
  }
  function viewBox(cam, aspect) {
    var h = cam.w / aspect;
    return [cam.cx - cam.w / 2, cam.cy - h / 2, cam.w, h];
  }

  /* real counts of the replay: how many items of each recorded step are on screen at replay time ms */
  function visible(n, count, ms) {
    var start = STARTS[n], span = ENDS[n] - start;
    if (ms < start || count === 0) return 0;
    var frac = (ms - start) / span;
    return Math.min(count, Math.floor(n === 2 ? frac / 0.6 * count : frac * count) + 1);
  }
  function tickerCounts(totals, ms) {
    return { texts: visible(0, totals.texts, ms), symbols: visible(1, totals.symbols, ms),
      pipes: visible(2, totals.pipes, ms), junctions: visible(3, totals.junctions, ms) };
  }
  /* only the steps that have started: no bare «Uniones 0» before the junctions step begins */
  function tickerText(c) {
    var out = ['Texto ' + c.texts];
    if (c.symbols) out.push('Símbolos ' + c.symbols);
    if (c.pipes) out.push('Tuberías ' + c.pipes);
    if (c.junctions) out.push('Uniones ' + c.junctions);
    return out.join(' · ');
  }

  var CAPTION = {
    hook: ['Un camino. Un aviso.', 'En un diagrama de ejemplo.'],
    paper: ['Un único PDF sintético', 'Dibujado por nosotros.'],
    conv: ['Reproducción de la conversión', null],
    path: ['Del dibujo al recorrido', 'Según las flechas de la hoja.'],
    pass: ['Sigue la línea del tanque al reactor', null],
    stop: ['Aquí se detiene', 'Aviso de ejemplo, abierto a propósito.'],
    valve: [null, null],
    end: ['', '']
  };
  /* caption {main, sub}; totals = recorded replay totals, valve = {tag, before, after} */
  function caption(t, totals, valve) {
    var st = stage(t), c = CAPTION[st];
    if (st === 'conv') return { main: c[0], sub: tickerText(tickerCounts(totals, replayMs(t))) };
    if (st === 'pass') return { main: c[0], strip: true };          /* the page draws the station strip (T-101 -> P-101A -> E-101 -> R-101) */
    if (st === 'valve') {      /* «21 → 7 tramos visibles»: the page draws the arrow (the font subset has none) */
      var now = counter(t, valve.before, valve.after);          /* the arrow appears with the first change: never «21 → 21» */
      return { main: null, num: { from: valve.before, to: now, arrow: now !== valve.before },
        suffix: ' tramos visibles', sub: valve.tag + ' cerrada en el grafo; no es una maniobra.' };
    }
    return { main: c[0], sub: c[1] };
  }
  /* the number of lit edges: before until the valve closes, then a quick tween to the real value after it */
  function counter(t, before, after) {
    if (t < T.closeAt) return before;
    return Math.round(before + (after - before) * ease((t - T.closeAt) / (T.countEnd - T.closeAt)));
  }
  function valveClosed(t) { return t >= T.closeAt; }
  /* 0..1 progress of the ping ring at the valve right after it closes (null outside) */
  function ping(t) { var p = (t - T.closeAt) / 0.5; return p >= 0 && p <= 1 ? p : null; }
  function captionAlpha(t) { return t < T.paper ? 1 : 0.3 + 0.7 * ease((t - sceneStart(stage(t))) / 0.15); }   /* frame 0 is the thumbnail of the clip: it carries its caption */
  function endAlpha(t) { return t < T.valve ? 0 : ease((t - T.valve) / T.endFade); }
  function progress(t) { return clamp(t / T.total, 0, 1); }

  root.PidCine = { T: T, stage: stage, paperLevel: paperLevel, replayMs: replayMs, showMs: showMs, geometry: geometry, camera: camera,
    viewBox: viewBox, flowMs: flowMs, slug: slug, stationsOn: stationsOn, tickerCounts: tickerCounts, tickerText: tickerText, caption: caption, counter: counter, valveClosed: valveClosed,
    captionAlpha: captionAlpha, ping: ping, endAlpha: endAlpha, progress: progress, CAPTION: CAPTION, REPLAY_MS: REPLAY_MS };
  if (typeof module !== 'undefined') module.exports = root.PidCine;
}(typeof window !== 'undefined' ? window : this));
