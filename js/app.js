/* Dynamic P&ID demo page. Data: window.TOOL_DATA (data/sample.js, synthetic). No network, no storage, no inline code.
   Everything on this page is a function of the recorded data and of the URL parameters ?demo=1&t=<ms>&cine=1 (numbers only). */
(function () {
  "use strict";
  var D = window.TOOL_DATA;
  var svg = document.getElementById("svg");
  var NS = svg.namespaceURI;
  var $ = function (id) { return document.getElementById(id); };

  var KIND = { vessel: "Recipiente", pump: "Bomba", exchanger: "Intercambiador", valve: "Válvula", instrument: "Instrumento",
    junction: "Unión", connector: "Conector de hoja", end: "Extremo suelto" };
  var SUBKIND = { gate: "de corte", control: "de control (modula, «en servicio»)", check: "de retención (no operable)",
    strainer: "filtro (no operable)", relief: "de alivio (no operable)", tank: "tanque", reactor: "reactor agitado",
    centrifugal: "centrífuga", "shell-tube": "tubos y carcasa", dcs: "en pantalla de control", field: "en campo" };
  var FLAG = { direction_unknown: "sentido de flujo desconocido", t_without_dot: "T sin punto de unión",
    orphan_tag: "tag sin símbolo asociado", low_conf_tag: "tag leído con poca confianza", gap: "hueco junto a tubería",
    dangling_end: "extremo suelto", signal_unattached: "señal sin extremo", direction_conflict: "sentidos contradictorios",
    unknown_shape: "forma no reconocida", no_tag: "símbolo sin tag", tag_unreadable: "tag ilegible" };
  var SIDE = { tube: "lado tubos", shell: "lado carcasa" };
  function flagText(t) { var x = FLAG[t] || t; return x.charAt(0).toUpperCase() + x.slice(1); }
  /* the one engine flag of the sheet is an example left unreviewed on purpose: named «aviso de ejemplo» everywhere, explained once */
  var EXPLAIN = "El motor detectó un empalme en T sin punto de unión. Lo incluimos a propósito y no lo revisamos, para que veas dónde se para un camino.";

  var nodes = {}, edges = {}, kinds = {}, closed = new Set(), drawnClosed = new Set();
  var els = { n: {}, e: {}, mk: {} };
  var cur = { node: null, start: null };
  var demoMode = /[?&]demo=1(&|$)/.test(location.search);
  var cineMode = demoMode && /[?&]cine=1(&|$)/.test(location.search) && !!window.PidCine;

  D.nodes.forEach(function (n) {
    nodes[n.id] = n; kinds[n.id] = n.kind;
    if (n.kind === "valve" && n.state === "closed") { closed.add(n.id); drawnClosed.add(n.id); }
  });
  D.edges.forEach(function (e) { edges[e.id] = e; });
  var flagById = {};
  D.flags.forEach(function (f, i) { f.i = i; flagById[f.id] = f; });

  function mk(tag, attrs, parent) {
    var el = document.createElementNS(NS, tag);
    Object.keys(attrs).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(el);
    return el;
  }
  function h(tag, text, attrs) {
    var el = document.createElement(tag);
    if (text != null) el.textContent = text;
    Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    return el;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }

  /* names: tag, or kind + left-to-right number (never an internal id) */
  var label = {}, count = {};
  D.nodes.slice().sort(function (a, b) { return (a.bbox[0] - b.bbox[0]) || (a.bbox[1] - b.bbox[1]); }).forEach(function (n) {
    if (n.tag) { label[n.id] = n.tag; return; }
    count[n.kind] = (count[n.kind] || 0) + 1;
    label[n.id] = (KIND[n.kind] || n.kind).toLowerCase() + " sin tag " + count[n.kind];
  });
  function name(id) { return label[id] || id; }
  function edgeLabel(e) { return "tramo " + e.id + ": " + name(e.a) + " — " + name(e.b); }
  function pts(e) { return e.pts.map(function (p) { return p[0] + "," + p[1]; }).join(" "); }

  /* ---- layers */
  var W = D.sheet.page.w, H = D.sheet.page.h;
  svg.setAttribute("viewBox", "0 0 " + W + " " + H);
  var img = $("drawing");
  img.setAttribute("width", W); img.setAttribute("height", H);
  var gReplay = $("replay"), gShow = $("showcase"), layer = $("layer"), plano = $("plano");
  var gH = mk("g", {}, layer), gE = mk("g", {}, layer), gF = mk("g", {}, layer), gN = mk("g", {}, layer),
    gX = mk("g", {}, layer), gM = mk("g", {}, layer), gG = mk("g", {}, layer);
  var reduced = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  var SPEED = window.PidShowcase ? PidShowcase.SPEED : 0.035;
  var flowEls = [], ghostEls = [], ghostAt = null, lastLit = new Set();
  function now() { return demoClock != null ? demoClock : window.performance.now(); }
  var demoClock = null;

  D.edges.forEach(function (e) {
    if (e.cls === "process") {
      var hit = mk("polyline", { points: pts(e), "class": "hit", tabindex: "0", role: "button",
        "aria-label": "Trazar camino desde el " + edgeLabel(e) }, gE);
      hit.addEventListener("click", function () { startTrace(e.id); });
      hit.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); startTrace(e.id); } });
    }
    els.e[e.id] = mk("polyline", { points: pts(e), "class": "e " + e.cls, "data-id": e.id }, gE);
  });
  D.nodes.forEach(function (n) {
    if (n.kind === "junction" || n.kind === "end") return;
    var b = n.bbox;
    var r = mk("rect", { x: b[0] - 2, y: b[1] - 2, width: b[2] - b[0] + 4, height: b[3] - b[1] + 4, rx: 2, "class": "n",
      tabindex: "0", role: "button", "data-id": n.id, "aria-label": (KIND[n.kind] || n.kind) + " " + name(n.id) }, gN);
    r.addEventListener("click", function () { select(n.id); });
    r.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); select(n.id); } });
    els.n[n.id] = r;
  });
  D.flags.forEach(function (f) {
    if (f.status !== "open") return;
    var g = mk("g", { "class": "mk", "data-flag": f.id }, gM);
    mk("circle", { cx: f.where[0], cy: f.where[1], r: 6 }, g);
    mk("text", { x: f.where[0], y: f.where[1] }, g).textContent = "!";
    mk("title", {}, g).textContent = "Aviso de ejemplo: " + flagText(f.type);
    els.mk[f.id] = g;
  });

  function drawClosed() {
    clear(gX);
    closed.forEach(function (id) {
      var b = nodes[id].bbox;
      mk("line", { x1: b[0], y1: b[1], x2: b[2], y2: b[3], "class": "x" }, gX);
      mk("line", { x1: b[0], y1: b[3], x2: b[2], y2: b[1], "class": "x" }, gX);
    });
  }

  /* ---- trace */
  var view = {};
  D.edges.forEach(function (e) {
    if (e.cls === "process") view[e.id] = { u: e.a, v: e.b, flow: e.flow, stop: e.stop, su: e.su || null, sv: e.sv || null };
  });
  function clearTrace() {
    clear(gH); clear(gF); clear(gG); flowEls = []; ghostEls = []; ghostAt = null; lastLit = new Set();
    Object.keys(els.e).forEach(function (id) { els.e[id].classList.remove("lit", "start", "stopped"); });
    Object.keys(els.n).forEach(function (id) { els.n[id].classList.remove("onpath"); });
    Object.keys(els.mk).forEach(function (i) { els.mk[i].classList.remove("on"); });
    clear($("camino"));
  }
  function startTrace(eid) { cur.start = eid; runTrace(); }
  /* opts.ghostAt = time of a valve toggle: edges lit before and not now fade out in red (exploration of the graph) */
  function runTrace(opts) {
    var before = lastLit;
    clearTrace();
    if (!cur.start) return;
    var r = PidTrace.trace(view, kinds, closed, cur.start);
    lastLit = new Set(r.lit);
    decorate(r, opts && opts.ghostAt != null && !reduced ? Array.from(before).filter(function (id) { return !r.lit.has(id); }) : [],
      opts && opts.ghostAt);
    r.lit.forEach(function (id) { els.e[id].classList.add(id === cur.start ? "start" : "lit"); });
    r.stops.forEach(function (id) { els.e[id].classList.add("stopped"); });
    var onPath = new Set(), flags = new Set();
    r.lit.forEach(function (id) { onPath.add(edges[id].a); onPath.add(edges[id].b); });
    r.stops.forEach(function (id) { edges[id].flags.forEach(function (f) { flags.add(f); }); });
    r.lit.forEach(function (id) { edges[id].flags.forEach(function (f) { flags.add(f); }); });
    var attached = new Set();
    D.edges.forEach(function (e) {
      if (e.cls === "process") return;
      if (onPath.has(e.a) && kinds[e.b] === "instrument") attached.add(e.b);
      if (onPath.has(e.b) && kinds[e.a] === "instrument") attached.add(e.a);
    });
    onPath.forEach(function (id) { if (els.n[id]) els.n[id].classList.add("onpath"); });
    flags.forEach(function (f) { if (els.mk[f]) els.mk[f].classList.add("on"); });
    renderPath(r, onPath, attached, flags);
  }
  function decorate(r, lost, at) {
    r.lit.forEach(function (id) {
      var ps = PidShowcase.pointsAttr(PidShowcase.orient(edges[id]));
      mk("polyline", { points: ps, "class": "halo" }, gH);
      flowEls.push(mk("polyline", { points: ps, "class": "fl", "stroke-dasharray": "1.4 7" }, gF));
    });
    r.stops.forEach(function (id) { mk("polyline", { points: pts(edges[id]), "class": "halo stop" }, gH); });
    lost.forEach(function (id) { ghostEls.push(mk("polyline", { points: pts(edges[id]), "class": "ghost" }, gG)); });
    ghostAt = lost.length ? at : null;
    phase(now());
  }
  /* animation phase: a pure function of the time (flow dashes along the drawn arrows, fade of the lost edges, flag pulse) */
  function phase(ms) {
    var off = reduced ? 0 : -ms * SPEED;
    flowEls.forEach(function (f) { f.setAttribute("stroke-dashoffset", off.toFixed(2)); });
    var op = ghostAt == null ? 0 : Math.max(0, Math.min(1, 1 - (ms - ghostAt) / 700));
    ghostEls.forEach(function (g) { g.setAttribute("opacity", op.toFixed(3)); });
    Object.keys(els.mk).forEach(function (i) {
      if (els.mk[i].classList.contains("on") && !reduced) els.mk[i].setAttribute("opacity", (0.65 + 0.35 * Math.sin(ms / 160)).toFixed(3));
      else els.mk[i].removeAttribute("opacity");
    });
  }
  var loopId = null;
  function loopStart() {
    if (reduced || demoClock != null || loopId != null) return;
    (function frame() { phase(window.performance.now()); loopId = window.requestAnimationFrame(frame); })();
  }
  function loopStop() { if (loopId != null) window.cancelAnimationFrame(loopId); loopId = null; }
  function itemBtn(id, extra) {
    var li = h("li"), b = h("button", name(id), { type: "button" });
    b.addEventListener("click", function () { select(id); });
    li.appendChild(b);
    if (extra) li.appendChild(h("span", " " + extra[0], { "class": extra[1] || "" }));
    return li;
  }
  function renderPath(r, onPath, attached, flags) {
    var box = $("camino");
    function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }
    var nStop = r.stops.size;
    $("estado").textContent = plural(r.lit.size, "tramo iluminado", "tramos iluminados") +
      (nStop ? "; se detiene en " + plural(nStop, "tramo", "tramos") + " por revisar o sin sentido conocido (naranja)" : "") +
      (closed.size ? "; " + plural(closed.size, "válvula cerrada", "válvulas cerradas") : "") + ".";
    box.appendChild(h("h2", "Camino"));
    box.appendChild(h("p", "desde el " + edgeLabel(edges[cur.start]), { "class": "sub" }));
    var kp = h("div", null, { "class": "kpis" });
    [[r.lit.size, "tramos iluminados", ""], [closed.size, closed.size === 1 ? "válvula cerrada" : "válvulas cerradas", closed.size ? "bad" : ""],
      [nStop, nStop === 1 ? "parada" : "paradas", nStop ? "warn" : ""]].forEach(function (k) {
      var d = h("div", null, { "class": "kpi " + k[2] });
      d.appendChild(h("b", String(k[0]))); d.appendChild(h("span", k[1]));
      kp.appendChild(d);
    });
    box.appendChild(kp);
    box.appendChild(h("h3", "Equipos del camino"));
    [["vessel", "Recipientes"], ["pump", "Bombas"], ["exchanger", "Intercambiadores"], ["valve", "Válvulas"], ["connector", "Conectores de hoja"]].forEach(function (g) {
      var ids = Array.from(onPath).filter(function (id) { return kinds[id] === g[0]; }).sort();
      if (!ids.length) return;
      var row = h("div", null, { "class": "grp" });
      row.appendChild(h("span", g[1], { "class": "gl" }));
      var cl = h("div", null, { "class": "chips2" });
      ids.forEach(function (id) { cl.appendChild(chipBtn(id, g[0] === "valve" ? (closed.has(id) ? "closed" : "ok") : "")); });
      row.appendChild(cl); box.appendChild(row);
    });
    if (attached.size) {
      var ri = h("div", null, { "class": "grp" });
      ri.appendChild(h("span", "Instrumentos conectados", { "class": "gl" }));
      var ci = h("div", null, { "class": "chips2" });
      Array.from(attached).sort().forEach(function (id) { ci.appendChild(chipBtn(id, "")); });
      ri.appendChild(ci); box.appendChild(ri);
    }
    box.appendChild(h("h3", "Puntos a revisar"));
    if (flags.size) {
      Array.from(flags).forEach(function (id) {
        var c = h("div", null, { "class": "callout warn" });
        c.appendChild(h("b", "Aviso de ejemplo del motor: "));
        c.appendChild(document.createTextNode(flagText(flagById[id].type) + ". " + EXPLAIN));
        box.appendChild(c);
      });
    } else {
      box.appendChild(h("p", "Ninguno en este camino.", { "class": "okn" }));
    }
  }
  function chipBtn(id, cls) {
    var b = h("button", name(id) + (cls === "closed" ? " (cerrada)" : ""), { type: "button", "class": "chip-btn " + cls });
    b.addEventListener("click", function () { select(id); });
    return b;
  }

  /* ---- selection / card */
  function select(id) {
    if (cur.node && els.n[cur.node]) els.n[cur.node].classList.remove("sel");
    cur.node = id;
    if (els.n[id]) els.n[id].classList.add("sel");
    renderCard(id);
  }
  function renderCard(id) {
    var n = nodes[id], box = $("ficha");
    clear(box);
    box.className = "only-interactive";
    if (!n) return;
    box.className = "faceplate only-interactive";
    var isValve = n.kind === "valve", shut = closed.has(id);
    var near = D.flags.filter(function (f) {
      var b = n.bbox;
      return f.status === "open" && f.where[0] >= b[0] - 8 && f.where[0] <= b[2] + 8 && f.where[1] >= b[1] - 8 && f.where[1] <= b[3] + 8;
    });
    var led = isValve ? (shut ? "closed" : "ok") : near.length ? "warn" : "info";
    var head = h("div", null, { "class": "fp-head" });
    head.appendChild(h("i", null, { "class": "led " + led }));
    head.appendChild(h("span", name(id), { "class": "fp-tag" }));
    head.appendChild(h("span", KIND[n.kind] || n.kind, { "class": "fp-kind" }));
    box.appendChild(h("p", "Ficha", { "class": "eyebrow" }));
    box.appendChild(head);
    var facts = h("div", null, { "class": "facts" });
    function fact(k, v, cls) {
      var d = h("div", null, { "class": "fact " + (cls || "") });
      d.appendChild(h("span", k, { "class": "k" })); d.appendChild(h("span", v, { "class": "v" }));
      facts.appendChild(d);
    }
    fact("Tipo", (KIND[n.kind] || n.kind) + (n.subkind ? " · " + (SUBKIND[n.subkind] || n.subkind) : ""));
    if (isValve) {
      fact("Estado", shut ? "Cerrada" : "Abierta", shut ? "bad" : "good");
      fact("Operable", n.operable ? "Sí, para explorar" : "No (se muestra en servicio)");
    }
    box.appendChild(facts);
    if (isValve && n.operable) {
      var b2 = h("button", shut ? "Abrir válvula" : "Cerrar válvula", { type: "button", id: "toggle", "class": "act" });
      b2.addEventListener("click", function () {
        toggleValve(id); renderCard(id); runTrace({ ghostAt: now() });
        $("estado").textContent = name(id) + (closed.has(id) ? " cerrada" : " abierta") + " (exploración del grafo, no un procedimiento)." +
          ($("estado").textContent ? " " + $("estado").textContent : "");
        $("toggle").focus();
      });
      box.appendChild(b2);
      box.appendChild(h("p", "Sirve para explorar el grafo: ¿qué tramo deja de verse? No es un procedimiento.", { "class": "hint" }));
    }
    near.forEach(function (f) {
      var c = h("div", null, { "class": "callout warn" });
      c.appendChild(h("b", "Aviso de ejemplo: "));
      c.appendChild(document.createTextNode(flagText(f.type) + ". "));
      var dt = h("details", null, { "class": "inline" });
      dt.appendChild(h("summary", "¿Qué es?")); dt.appendChild(h("p", EXPLAIN));
      c.appendChild(dt); box.appendChild(c);
    });
    var con = D.edges.filter(function (e) { return e.a === id || e.b === id; });
    var pipes = con.filter(function (e) { return e.cls === "process"; }), sigs = con.filter(function (e) { return e.cls !== "process"; });
    if (pipes.length) {
      box.appendChild(h("h3", "Tuberías (" + pipes.length + ")"));
      var ul = h("ul", null, { "class": "conns" });
      pipes.forEach(function (e) {
        var other = e.a === id ? e.b : e.a, sd = e.a === id ? e.su : e.sv;
        var dir = !e.flow ? "sentido desconocido" : e.flow[1] === id ? "llega de" : "va a";
        var li = h("li");
        li.appendChild(h("span", dir + (sd ? " · " + SIDE[sd] : ""), { "class": "dir" + (e.stop ? " flag" : "") }));
        var nb = h("button", name(other), { type: "button", "class": "chip-btn" });
        nb.addEventListener("click", function () { select(other); });
        li.appendChild(nb);
        var t = h("button", "Trazar", { type: "button", "class": "mini", "aria-label": "Trazar camino desde el " + edgeLabel(e) });
        t.addEventListener("click", function () { startTrace(e.id); });
        li.appendChild(t);
        ul.appendChild(li);
      });
      box.appendChild(ul);
    }
    if (sigs.length) {
      var ds = h("details", null, { "class": "sigs" });
      ds.appendChild(h("summary", "Señales y líneas de impulso (" + sigs.length + ")"));
      var us = h("ul", null, { "class": "conns" });
      sigs.forEach(function (e) {
        var other = e.a === id ? e.b : e.a, li = h("li");
        li.appendChild(h("span", e.cls === "signal" ? "señal" : "línea de impulso", { "class": "dir" }));
        var nb = h("button", name(other), { type: "button", "class": "chip-btn" });
        nb.addEventListener("click", function () { select(other); });
        li.appendChild(nb); us.appendChild(li);
      });
      ds.appendChild(us); box.appendChild(ds);
    }
  }
  function toggleValve(id) { if (closed.has(id)) closed.delete(id); else closed.add(id); drawClosed(); }
  function resetValves() { closed = new Set(drawnClosed); drawClosed(); }

  /* ---- search, list, keys */
  var byTag = {}, norm = function (s) { return s.toUpperCase().replace(/\s+/g, ""); };
  D.nodes.filter(function (n) { return n.tag; }).sort(function (a, b) { return a.tag < b.tag ? -1 : 1; }).forEach(function (n) {
    byTag[norm(n.tag)] = n.id;
    $("tags").appendChild(h("option", null, { value: n.tag }));
  });
  function findTag(q) {
    var k = norm(q);
    if (byTag[k]) return byTag[k];
    var m = Object.keys(byTag).filter(function (t) { return t.indexOf(k) === 0; });
    return k && m.length === 1 ? byTag[m[0]] : null;
  }
  function doSearch(q) {
    var id = findTag(q);
    if (!id) { $("estado").textContent = "No encuentro «" + q + "»."; return false; }
    select(id); $("estado").textContent = name(id) + " seleccionado.";
    return true;
  }
  $("buscar").addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (doSearch($("q").value) && !demoMode && els.n[cur.node]) els.n[cur.node].focus();
  });
  var lista = $("lista");
  D.nodes.filter(function (n) { return els.n[n.id]; }).sort(function (a, b) { return name(a.id) < name(b.id) ? -1 : 1; })
    .forEach(function (n) { lista.appendChild(itemBtn(n.id, [(KIND[n.kind] || n.kind).toLowerCase()])); });
  D.edges.filter(function (e) { return e.cls === "process" && !/^i\d/.test(e.id); }).forEach(function (e) {
    var li = h("li"), b = h("button", "Trazar " + edgeLabel(e), { type: "button" });
    b.addEventListener("click", function () { startTrace(e.id); });
    li.appendChild(b); lista.appendChild(li);
  });
  function clearSelection() {
    cur.start = null; clearTrace();
    if (cur.node && els.n[cur.node]) els.n[cur.node].classList.remove("sel");
    cur.node = null; clear($("ficha")); $("ficha").className = "only-interactive";
  }
  document.addEventListener("keydown", function (ev) {
    if (ev.key !== "Escape") return;
    clearSelection(); $("estado").textContent = "Selección borrada.";
  });

  /* ---- modes: drawing (opens here) -> replay -> showcase -> interactive */
  var replay = window.PidReplay ? PidReplay.create(gReplay, D.steps, { ns: NS, reduced: reduced }) : null;
  var RP = replay ? replay.duration : 0, SC = window.PidShowcase ? PidShowcase.TOTAL : 0, RUN = RP + SC;
  var showcase = null;
  var STAGE = { texts: 0, symbols: 1, pipes: 2, junctions: 3, graph: 4, showcase: 5, done: 4 };
  function setMode(m) { document.body.setAttribute("data-mode", m); if (m !== "interactive") loopStop(); }
  function caption(info) {
    $("leyenda-replay").textContent = info ? info.label : "";
    var li = $("pasos").children, k = info ? STAGE[info.stage] : -1, i;
    for (i = 0; i < li.length; i += 1) li[i].className = i < k ? "done" : i === k ? "on" : "";
    if (info && info.stage === "done") li[4].className = "done";
  }
  function makeShowcase() {
    if (showcase) showcase.clear();
    showcase = window.PidShowcase ? PidShowcase.create(gShow, { edges: D.edges, nodes: D.nodes, flags: D.flags, closed: new Set(drawnClosed),
      start: D.demo.start, stopStart: D.demo.stopStart, trace: PidTrace.trace, page: D.sheet.page,
      route: cineMode ? { from: "T-101", to: "R-101" } : null },
      { ns: NS, reduced: reduced, labelScale: cineMode ? 2 : 1, veil: cineMode ? 0.82 : 0.5, slug: cineMode,
        callout: cineMode ? "Se para aquí: aviso de ejemplo" : undefined }) : null;
    return showcase;
  }
  /* paper -> control screen: 8 levels (SVG colour-matrix filters dk1..dk8 in index.html + background classes) */
  var paper = 0, paperRaf = null;
  function setPaper(l) {
    paper = l;
    plano.className = l ? "dk" + l : "";
    if (l) img.setAttribute("filter", "url(#dk" + l + ")"); else img.removeAttribute("filter");
  }
  function paperTo(target) {
    if (paperRaf != null) window.cancelAnimationFrame(paperRaf);
    paperRaf = null;
    if (reduced || demoClock != null || !window.requestAnimationFrame) { setPaper(target); return; }
    var from = paper, t0 = window.performance.now();
    (function step() {
      var f = Math.min(1, (window.performance.now() - t0) / 800);
      setPaper(Math.round(from + (target - from) * f));
      paperRaf = f < 1 ? window.requestAnimationFrame(step) : null;
    })();
  }
  function stopRuns() { if (replay) replay.stop(); if (showcase) showcase.stop(); }
  function clearRuns() { if (replay) replay.clear(); if (showcase) { showcase.clear(); showcase = null; } }
  function toInteractive() {
    stopRuns(); clearRuns();
    caption(null); setMode("interactive"); paperTo(8);
    $("estado").textContent = "Capa interactiva lista: busca un tag o pulsa una tubería.";
    loopStart();
  }
  function startShowcase() {
    if (!makeShowcase()) { toInteractive(); return; }
    setMode("showcase");
    $("estado").textContent = "Recorrido del producto: el camino del grafo revisado que sale de la descarga de la bomba P-101A, según las flechas dibujadas.";
    showcase.play(function () { toInteractive(); }, caption);
  }
  $("convertir").addEventListener("click", function () {
    clearSelection(); resetValves(); setMode("replay"); paperTo(8);
    $("estado").textContent = "Reproducción de la conversión registrada (se calculó fuera del navegador).";
    if (!replay) { toInteractive(); return; }
    replay.play(function () { replay.renderAt(RP); startShowcase(); }, caption);
    $("saltar").focus();
    if (plano.scrollIntoView) plano.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
  });
  $("saltar").addEventListener("click", toInteractive);
  /* phones in portrait: the whole sheet fits the width; this button enlarges it (scroll sideways) and back */
  $("zoom").addEventListener("click", function () {
    var on = !plano.hasAttribute("data-zoom");
    if (on) plano.setAttribute("data-zoom", "1"); else plano.removeAttribute("data-zoom");
    this.setAttribute("aria-pressed", on ? "true" : "false");
    this.textContent = on ? "Ver el dibujo completo" : "Ampliar el dibujo";
  });
  $("volver").addEventListener("click", function () {
    stopRuns(); clearRuns();
    clearSelection(); resetValves(); caption(null); setMode("drawing"); paperTo(0);
    $("estado").textContent = "";
  });

  /* ---- demo mode: ?demo=1&t=<ms> paints the state of a fixed script at time t (deterministic, no clock).
     0-5000 replay (paper -> screen in the first 800), 5000-10000 product-line showcase, then the interactive script */
  function applyDemo(t) {
    clearSelection(); resetValves(); demoClock = t;
    setPaper(Math.min(8, Math.floor(t / 100)));
    if (t < RP) {
      setMode("replay");
      if (replay) caption(replay.renderAt(t));
      return;
    }
    if (t < RUN && makeShowcase()) {
      setMode("showcase");
      if (replay) replay.renderAt(RP);
      caption(showcase.renderAt(t - RP));
      return;
    }
    clearRuns();
    caption(null); setMode("interactive");
    var s = t - RUN, dm = D.demo;
    if (s >= 200) doSearch(dm.search);
    if (s >= 1200) startTrace(dm.start);
    if (s >= 2600) { toggleValve(dm.valve); if (cur.node) renderCard(cur.node); runTrace({ ghostAt: RUN + 2600 }); }
    if (s >= 4000) { toggleValve(dm.valve); startTrace(dm.stopStart); select(dm.stopNode); }
    phase(t);
  }
  /* ---- cine mode: the clip script of js/cine.js a pure function of t */
  function applyCine(ms) {
    var t = ms / 1000, st = PidCine.stage(t), dm = D.demo;
    var totals = { texts: 0, symbols: 0, pipes: 0, junctions: 0 };
    D.steps.forEach(function (s) { if (totals.hasOwnProperty(s.id)) totals[s.id] = s.items.length; });
    var drawn = new Set(drawnClosed), shut = new Set(drawn); shut.add(dm.valve);
    var valve = { tag: nodes[dm.valve].tag, before: PidTrace.trace(view, kinds, drawn, dm.start).lit.size,
      after: PidTrace.trace(view, kinds, shut, dm.start).lit.size };
    clearSelection(); resetValves(); demoClock = ms;
    setPaper(PidCine.paperLevel(t));
    var vb = PidCine.viewBox(PidCine.camera(t, PidCine.geometry(D.nodes, D.flags, D.sheet.page)), window.innerWidth / window.innerHeight);
    svg.setAttribute("viewBox", vb.map(function (x) { return x.toFixed(2); }).join(" "));
    if (st === "hook" || st === "path" || st === "pass" || st === "stop") {
      setMode("showcase");
      if (replay) replay.renderAt(RP);
      if (makeShowcase()) showcase.renderAt(PidCine.showMs(t), { flow: PidCine.flowMs(t), slug: PidCine.slug(t) });
    } else if (st === "paper" || st === "conv") {
      setMode("replay");
      if (replay) replay.renderAt(PidCine.replayMs(t));
    } else {
      clearRuns(); setMode("interactive");
      startTrace(dm.start);
      if (PidCine.valveClosed(t)) { toggleValve(dm.valve); runTrace({ ghostAt: PidCine.T.closeAt * 1000 }); }
      select(dm.valve);
      phase(ms);
      var pg = PidCine.ping(t);
      if (pg !== null) {
        var vb2 = nodes[dm.valve].bbox;
        var ring = mk("circle", { cx: (vb2[0] + vb2[2]) / 2, cy: (vb2[1] + vb2[3]) / 2, r: (6 + 34 * pg).toFixed(2), "class": "ping", opacity: (1 - pg).toFixed(3) }, gG);
        ring.setAttribute("fill", "none");
      }
    }
    /* HUD */
    var cap = PidCine.caption(t, totals, valve), main = $("cn-main"), box = $("cn-cap"), end = $("cn-end");
    clear(main);
    if (cap.num) {
      main.appendChild(h("span", String(cap.num.from), { "class": "cn-num" }));
      if (cap.num.arrow) {
        main.appendChild(h("i", null, { "class": "cn-arrow" }));
        main.appendChild(h("span", String(cap.num.to), { "class": "cn-num hot" }));
      }
      main.appendChild(document.createTextNode(cap.suffix));
    } else main.textContent = cap.main || "";
    var sub = $("cn-sub");
    clear(sub);
    if (cap.strip && showcase && showcase.plan().route) {      /* the line as a strip of stations: lit as the marker passes each one */
      var R = showcase.plan().route, reached = PidCine.stationsOn(R, PidCine.slug(t));
      R.stations.forEach(function (q, i) {
        if (i) sub.appendChild(h("i", null, { "class": "cn-link" + (i < reached ? " on" : "") }));
        var chip = h("span", null, { "class": "cn-chip" + (i < reached ? " on" : "") });
        chip.appendChild(h("b", q.tag || q.word));
        chip.appendChild(document.createTextNode(" " + q.word));
        sub.appendChild(chip);
      });
    } else sub.textContent = cap.sub || "";
    main.style.opacity = $("cn-sub").style.opacity = PidCine.captionAlpha(t).toFixed(3);     /* the text fades, the bar stays opaque (contrast on the white paper) */
    box.style.display = st === "end" ? "none" : "block";
    var ea = PidCine.endAlpha(t);
    end.style.display = ea > 0 ? "flex" : "none";
    end.style.opacity = ea.toFixed(3);
    $("cn-prog").style.width = (PidCine.progress(t) * 100).toFixed(2) + "%";
  }

  if (demoMode) {
    document.body.classList.add("demo");
    var m = /[?&]t=(\d+)/.exec(location.search);
    if (cineMode) {
      document.body.classList.add("cine");
      applyCine(m ? parseInt(m[1], 10) : 0);
    } else {
      /* GIF capture width (600-900 px): crop the view to the process area so the equipment is legible */
      if (window.innerWidth >= 600 && window.innerWidth <= 900) svg.setAttribute("viewBox", "20 80 1140 560");
      applyDemo(m ? parseInt(m[1], 10) : RUN + 6000);
    }
  } else {
    setMode("drawing");
  }
  drawClosed();
})();
