/* Product-line showcase: after the replay, one complete product path lights up as a wave, equipment by equipment.
   It draws NOTHING of its own: the lit edges come from PidTrace.trace on the reviewed graph (the same call as the interactive
   mode); direction = the arrows drawn on the sheet (edge.flow); where the path stops is the engine flag left unreviewed.
   Everything is a pure function of the time `ms` (no clock, no randomness) so the GIF capture is deterministic. */
(function (root) {
  'use strict';

  var TOTAL = 5000, W0 = 700, W1 = 3300, STOP0 = 3500, SPEED = 0.035;
  var EQUIP = { vessel: 1, pump: 1, exchanger: 1, connector: 1 };

  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function plen(pts) {
    var n = 0, j, dx, dy;
    for (j = 1; j < pts.length; j += 1) {
      dx = pts[j][0] - pts[j - 1][0]; dy = pts[j][1] - pts[j - 1][1];
      n += Math.sqrt(dx * dx + dy * dy);
    }
    return n;
  }
  function pointAt(pts, s) {
    var j, dx, dy, l;
    for (j = 1; j < pts.length; j += 1) {
      dx = pts[j][0] - pts[j - 1][0]; dy = pts[j][1] - pts[j - 1][1]; l = Math.sqrt(dx * dx + dy * dy);
      if (s <= l || j === pts.length - 1) { var f = l > 0 ? clamp(s / l, 0, 1) : 0; return [pts[j - 1][0] + dx * f, pts[j - 1][1] + dy * f]; }
      s -= l;
    }
    return pts[0];
  }
  function pointsAttr(pts) { return pts.map(function (p) { return p[0] + ',' + p[1]; }).join(' '); }
  /* points of an edge ordered along its flow (flow[0] first); unchanged when the direction is unknown */
  function orient(e) {
    if (e.flow && e.flow[0] === e.b && e.flow[1] === e.a) return e.pts.slice().reverse();
    return e.pts.slice();
  }
  function word(n) {
    if (n.kind === 'pump') return 'bomba';
    if (n.kind === 'exchanger') return 'intercambiador';
    if (n.kind === 'connector') return 'conector';
    /* the graph types both vessels as tank; the sheet's own tag letter says which one is the agitated reactor */
    if (n.subkind === 'reactor' || (n.tag && /^R-/.test(n.tag))) return 'reactor';
    return n.subkind === 'tank' ? 'tanque' : 'recipiente';
  }

  /* ctx: {edges, nodes, flags, closed: Set, start, stopStart, trace} -> plan (pure data) */
  function plan(ctx) {
    var kinds = {}, nodeById = {}, byId = {}, view = {}, out;
    ctx.nodes.forEach(function (n) { kinds[n.id] = n.kind; nodeById[n.id] = n; });
    ctx.edges.forEach(function (e) {
      byId[e.id] = e;
      if (e.cls === 'process') view[e.id] = { u: e.a, v: e.b, flow: e.flow, stop: e.stop, su: e.su || null, sv: e.sv || null };
    });
    var r = ctx.trace(view, kinds, ctx.closed, ctx.start);
    var lit = Array.from(r.lit).sort();
    var e0 = byId[ctx.start], root0 = e0.flow ? e0.flow[0] : e0.a;
    var d = {}, pred = {}, changed = true, guard = 0;
    d[root0] = 0;
    while (changed && guard < 500) {
      changed = false; guard += 1;
      lit.forEach(function (id) {
        var e = byId[id], L = plen(e.pts);
        [[e.a, e.b], [e.b, e.a]].forEach(function (p) {
          if (d[p[0]] !== undefined && (d[p[1]] === undefined || d[p[0]] + L < d[p[1]] - 1e-9)) { d[p[1]] = d[p[0]] + L; pred[p[1]] = { e: id, from: p[0] }; changed = true; }
        });
      });
    }
    /* one continuous route through the lit path, in flow direction: from equipment `from` (upstream) to equipment `to` (downstream),
       joined at the start of the path; stations = the equipment it passes, with the arc length at which it reaches each one */
    function nodeByTag(tag) { var f = null; ctx.nodes.forEach(function (n) { if (!f && n.tag === tag) f = n; }); return f; }
    function chain(to) {
      var seq = [], n = to, g = 0;
      while (n !== root0 && pred[n] && g < 400) { seq.push({ e: pred[n].e, from: pred[n].from, to: n }); n = pred[n].from; g += 1; }
      return n === root0 ? seq.reverse() : null;
    }
    function buildRoute(rt) {
      var a = nodeByTag(rt.from), b = nodeByTag(rt.to);
      if (!a || !b) return null;
      var up = chain(a.id), down = chain(b.id);
      if (!up || !down) return null;
      var steps = up.slice().reverse().map(function (st) { return { e: st.e, from: st.to, to: st.from }; }).concat(down);
      if (!steps.length) return null;
      var pts = [], stations = [], seen = {};
      function arrive(id) {
        var n = nodeById[id];
        if (n && n.bbox && EQUIP[n.kind] && !seen[id]) { seen[id] = 1; stations.push({ id: id, tag: n.tag || null, word: word(n), s: plen(pts) }); }
      }
      arrive(steps[0].from);
      steps.forEach(function (st) {
        var e = byId[st.e], q = e.a === st.from ? e.pts.slice() : e.pts.slice().reverse(), last = pts[pts.length - 1];
        if (last && Math.abs(last[0] - q[0][0]) < 1e-6 && Math.abs(last[1] - q[0][1]) < 1e-6) q.shift();
        pts = pts.concat(q);
        arrive(st.to);
      });
      return { pts: pts, len: plen(pts), stations: stations, edges: steps.map(function (st) { return st.e; }) };
    }
    var maxD = 0;
    Object.keys(d).forEach(function (k) { if (d[k] > maxD) maxD = d[k]; });
    function tsc(x) { return W0 + (maxD > 0 ? x / maxD : 0) * (W1 - W0); }
    out = { edges: [], equip: [], valves: [], stops: [], flag: null, maxD: maxD, total: TOTAL, W0: W0, W1: W1, STOP0: STOP0 };
    lit.forEach(function (id) {
      var e = byId[id], pts = orient(e), L = plen(pts), first = e.flow ? e.flow[0] : e.a, second = e.flow ? e.flow[1] : e.b;
      var nearStart = d[first] <= d[second];
      var dn = nearStart ? d[first] : d[second];
      out.edges.push({ id: id, pts: pts, len: L, nearStart: nearStart, t0: tsc(dn), t1: tsc(dn + L) });
    });
    Object.keys(d).sort().forEach(function (id) {
      var n = nodeById[id];
      if (!n || !n.bbox) return;
      if (EQUIP[n.kind]) out.equip.push({ id: id, kind: n.kind, tag: n.tag || null, word: word(n), bbox: n.bbox, t: tsc(d[id]) });
      else if (n.kind === 'valve') out.valves.push({ id: id, bbox: n.bbox, t: tsc(d[id]) });
    });
    out.route = ctx.route ? buildRoute(ctx.route) : null;
    var stopIds = Array.from(r.stops);
    if (!stopIds.length && ctx.stopStart) stopIds = Array.from(ctx.trace(view, kinds, ctx.closed, ctx.stopStart).stops);
    stopIds.sort().forEach(function (id) { out.stops.push({ id: id, pts: byId[id].pts.slice(), len: plen(byId[id].pts) }); });
    (ctx.flags || []).forEach(function (f) { if (!out.flag && f.status === 'open') out.flag = { where: f.where, type: f.type }; });
    return out;
  }

  function create(layer, ctx, opts) {
    opts = opts || {};
    var doc = layer.ownerDocument || root.document;
    var P = null, built = null, playing = false, frameId = null, run = 0;
    var W = ctx.page ? ctx.page.w : 1191, H = ctx.page ? ctx.page.h : 842, LS = opts.labelScale || 1, HL = 9 * LS;

    function el(name, cls, parent) {
      var x = doc.createElementNS(opts.ns, name);
      if (cls) x.setAttribute('class', cls);
      (parent || layer).appendChild(x);
      return x;
    }
    function attr(x, k, v) { x.setAttribute(k, String(v)); }
    function show(x, on) { if (on) x.removeAttribute('display'); else attr(x, 'display', 'none'); }

    /* label placement: left-aligned to its equipment; if that runs into another piece of equipment, right-aligned, then centred */
    function labelX(q, w, y, h) {
      var cands = [q.bbox[0] - 3, q.bbox[2] + 3 - w, (q.bbox[0] + q.bbox[2]) / 2 - w / 2].map(function (x) { return clamp(x, 4, W - 4 - w); });
      for (var i = 0; i < cands.length; i += 1) {
        var x = cands[i], hit = P.equip.some(function (o) {
          return o !== q && x < o.bbox[2] + 2 && x + w > o.bbox[0] - 2 && y < o.bbox[3] + 2 && y + h > o.bbox[1] - 2;
        });
        if (!hit) return x;
      }
      return cands[0];
    }

    function build() {
      P = plan(ctx);
      built = { veil: null, edges: [], equip: [], valves: [], stops: [], beacon: null, ring: null, call: null, slug: null };
      built.veil = el('rect', 'sc-veil');
      ['x', 'y'].forEach(function (k, i) { attr(built.veil, k, 0); attr(built.veil, i ? 'height' : 'width', i ? H : W); });
      P.edges.forEach(function (e) {
        var g = el('polyline', 'sc-glow'), l = el('polyline', 'sc-line'), f = el('polyline', 'sc-flow'), hd = el('polyline', 'sc-head');
        [g, l, f, hd].forEach(function (x) { attr(x, 'points', pointsAttr(e.pts)); attr(x, 'fill', 'none'); });
        built.edges.push({ g: g, l: l, f: f, hd: hd });
      });
      if (opts.slug && P.route) {         /* cine only: one bright marker that runs the whole route in flow direction */
        var R = P.route, tr = el('polyline', 'sc-trail'), sh = el('polyline', 'sc-slug'), dot = el('circle', 'sc-slug-dot');
        [tr, sh].forEach(function (x) { attr(x, 'points', pointsAttr(R.pts)); attr(x, 'fill', 'none'); });
        attr(dot, 'r', 7 * LS);
        built.slug = { tr: tr, sh: sh, dot: dot, stationS: {} };
        R.stations.forEach(function (q) { built.slug.stationS[q.id] = q.s; });
      }
      P.valves.forEach(function (v) {
        var r = el('rect', 'sc-valve');
        attr(r, 'x', v.bbox[0] - 2); attr(r, 'y', v.bbox[1] - 2); attr(r, 'width', v.bbox[2] - v.bbox[0] + 4); attr(r, 'height', v.bbox[3] - v.bbox[1] + 4);
        built.valves.push(r);
      });
      P.equip.forEach(function (q) {
        var g = el('g', 'sc-eq'), r = el('rect', 'sc-eq-box', g), text = (q.tag || q.word) + ' · ' + q.word;
        attr(r, 'x', q.bbox[0] - 3); attr(r, 'y', q.bbox[1] - 3); attr(r, 'width', q.bbox[2] - q.bbox[0] + 6); attr(r, 'height', q.bbox[3] - q.bbox[1] + 6);
        var w = (text.length * 5.5 + 12) * LS, h = 12 * LS, y = Math.max(4, q.bbox[1] - 17 * LS), x = labelX(q, w, y, h);
        var bg = el('rect', 'sc-lab-bg', g), tx = el('text', 'sc-lab', g);
        attr(bg, 'x', x); attr(bg, 'y', y); attr(bg, 'width', w); attr(bg, 'height', h); attr(bg, 'rx', 2 * LS);
        attr(tx, 'x', x + 5 * LS); attr(tx, 'y', y + 9 * LS); attr(tx, 'font-size', 8 * LS);
        tx.textContent = text;
        built.equip.push(g);
      });
      P.stops.forEach(function (s) {
        var pl = el('polyline', 'sc-stop');
        attr(pl, 'points', pointsAttr(s.pts)); attr(pl, 'fill', 'none');
        built.stops.push(pl);
      });
      if (P.flag) {
        built.ring = el('circle', 'sc-ring');
        built.beacon = el('circle', 'sc-beacon');
        [built.ring, built.beacon].forEach(function (c) { attr(c, 'cx', P.flag.where[0]); attr(c, 'cy', P.flag.where[1]); });
        attr(built.beacon, 'r', 6 * LS);
        var msg = opts.callout || 'Aquí se para: aviso de ejemplo, sin revisar a propósito', w = (msg.length * 4.8 + 10) * LS;
        var x = clamp(P.flag.where[0] - w - 14 * LS, 4, W - 4 - w), y = clamp(P.flag.where[1] - 6 * LS, 4, H - 20 * LS);
        var g = el('g', 'sc-call'), bg = el('rect', 'sc-call-bg', g), tx = el('text', 'sc-call-tx', g);
        attr(bg, 'x', x); attr(bg, 'y', y); attr(bg, 'width', w); attr(bg, 'height', 13 * LS); attr(bg, 'rx', 2 * LS);
        attr(tx, 'x', x + 5 * LS); attr(tx, 'y', y + 9.5 * LS); attr(tx, 'font-size', 7.5 * LS);
        tx.textContent = msg;
        built.call = g;
      }
    }

    /* x (optional, cine): {flow: clock in ms for the flow dashes, slug: 0..1 position of the route marker or null} */
    function renderAt(ms, x) {
      var t = clamp(ms, 0, TOTAL), nEq = 0, nEd = 0, k, xx = x || {}, flow = xx.flow != null ? xx.flow : t, sp = null, R = P ? P.route : null;
      if (!P) build();
      if (opts.reduced) t = TOTAL;
      R = P.route;
      if (built.slug && xx.slug != null) sp = clamp(xx.slug, 0, 1) * R.len;
      attr(built.veil, 'opacity', (clamp(t / 500, 0, 1) * (opts.veil || 0.5)).toFixed(3));
      P.edges.forEach(function (e, i) {
        var b = built.edges[i], on = t >= e.t0, f = on ? clamp((t - e.t0) / Math.max(1, e.t1 - e.t0), 0, 1) : 0, vis = e.len * f;
        [b.g, b.l].forEach(function (x) {
          show(x, on);
          if (f >= 1) { x.removeAttribute('stroke-dasharray'); x.removeAttribute('stroke-dashoffset'); }
          else { attr(x, 'stroke-dasharray', vis.toFixed(2) + ' ' + (e.len + 1).toFixed(2)); attr(x, 'stroke-dashoffset', (e.nearStart ? 0 : -(e.len - vis)).toFixed(2)); }
        });
        show(b.hd, f > 0 && f < 1);
        attr(b.hd, 'stroke-dasharray', HL.toFixed(2) + ' ' + (e.len + HL + 2).toFixed(2));
        attr(b.hd, 'stroke-dashoffset', (e.nearStart ? -(vis - HL) : -(e.len - vis)).toFixed(2));
        show(b.f, f >= 1);
        attr(b.f, 'stroke-dasharray', '1.4 7'); attr(b.f, 'stroke-dashoffset', (-(opts.reduced ? 0 : flow) * SPEED).toFixed(2));
        if (f >= 1) nEd += 1;
      });
      P.valves.forEach(function (v, i) { show(built.valves[i], t >= v.t); });
      P.equip.forEach(function (q, i) {
        var g = built.equip[i], on = t >= q.t;
        show(g, on);
        attr(g, 'opacity', on ? clamp((t - q.t) / 250, 0, 1).toFixed(3) : '0');
        if (on) nEq += 1;
        var st = built.slug ? built.slug.stationS[P.equip[i].id] : undefined;
        if (st !== undefined && sp !== null && sp >= st - 0.5) attr(g, 'data-pass', '1'); else g.removeAttribute('data-pass');
      });
      if (built.slug) {
        var sg = built.slug, TL = 120, HL2 = 26, p0 = sp === null ? [0, 0] : pointAt(R.pts, sp);
        function seg(poly, L) {
          var a = Math.max(0, sp - L);
          attr(poly, 'stroke-dasharray', (sp - a).toFixed(2) + ' ' + (R.len + L + 10).toFixed(2)); attr(poly, 'stroke-dashoffset', (-a).toFixed(2));
        }
        show(sg.tr, sp !== null && sp > 0.5); show(sg.sh, sp !== null && sp > 0.5 && sp < R.len - 0.5); show(sg.dot, sp !== null && sp < R.len - 0.5);
        if (sp !== null) {
          seg(sg.tr, TL); seg(sg.sh, HL2);
          attr(sg.dot, 'cx', p0[0].toFixed(2)); attr(sg.dot, 'cy', p0[1].toFixed(2));
        }
      }
      k = t >= STOP0;
      P.stops.forEach(function (s, i) { show(built.stops[i], k); attr(built.stops[i], 'opacity', k ? (opts.reduced ? 1 : 0.6 + 0.4 * Math.sin(t / 110)).toFixed(3) : '0'); });
      if (built.beacon) {
        var ph = k ? ((t - STOP0) / 700) % 1 : 0;
        show(built.beacon, k); show(built.ring, k);
        attr(built.ring, 'r', ((7 + 9 * ph) * LS).toFixed(2)); attr(built.ring, 'opacity', (!k || opts.reduced ? 0 : 1 - ph).toFixed(3));
        show(built.call, t >= STOP0 + 300);
      }
      return { stage: 'showcase', progress: t / TOTAL, equipment: nEq, edges: nEd,
        label: 'Paso 6/6 · Recorrido del producto en el grafo, según las flechas dibujadas: ' + nEq + ' equipos, ' + nEd + ' tramos' +
          (k ? '; se para en el aviso de ejemplo sin revisar (naranja)' : '') };
    }

    function stop() {
      playing = false; run += 1;
      if (frameId != null && root.cancelAnimationFrame) root.cancelAnimationFrame(frameId);
      frameId = null;
    }
    function play(done, onFrame) {
      var token, begun, info;
      stop();
      if (!root.requestAnimationFrame) { info = renderAt(TOTAL); if (onFrame) onFrame(info); if (done) done(); return; }
      playing = true; token = run; begun = root.performance.now();
      function tick() {
        var elapsed;
        if (!playing || token !== run) return;
        elapsed = Math.min(TOTAL, root.performance.now() - begun);
        info = renderAt(elapsed);
        if (onFrame) onFrame(info);
        if (!playing || token !== run) return;
        if (elapsed >= TOTAL) { playing = false; frameId = null; if (done) done(); }
        else frameId = root.requestAnimationFrame(tick);
      }
      tick();
    }
    function clear() {
      stop();
      while (layer.firstChild) layer.removeChild(layer.firstChild);
      P = null; built = null;
    }
    return { duration: TOTAL, renderAt: renderAt, play: play, stop: stop, clear: clear, plan: function () { if (!P) build(); return P; } };
  }

  root.PidShowcase = { create: create, plan: plan, orient: orient, plen: plen, pointAt: pointAt, pointsAttr: pointsAttr, TOTAL: TOTAL, SPEED: SPEED };
  if (typeof module !== 'undefined') module.exports = root.PidShowcase;
}(typeof window !== 'undefined' ? window : this));
