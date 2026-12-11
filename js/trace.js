/* Path trace: port of the engine's trace() (parity-tested against the Python implementation), with the exchanger-side rule.
   edges: id -> {u, v, flow: [from, to] | null, stop: bool, su, sv}; su/sv = side at u / at v (exchanger: "tube" | "shell",
   absent = null); kinds: node id -> kind; closed: Set of node ids. Returns {lit: Set, stops: Set}.
   Terminal kinds end a walk; closed valves block; stop edges are visible stops. Entering an exchanger by a side, the path
   leaves it only by an edge of the same side (edges with no side are not restricted). */
(function (root) {
  "use strict";
  var TERMINALS = new Set(["vessel", "connector", "end", "instrument"]);

  function side(e, n) { var s = (n === e.u) ? e.su : e.sv; return s === undefined ? null : s; }

  function trace(edges, kinds, closed, start) {
    var lit = new Set([start]), stops = new Set();
    var e0 = edges[start];
    if (e0.flow === null || e0.stop) { stops.add(start); return { lit: lit, stops: stops }; }
    var inc = {};
    Object.keys(edges).forEach(function (eid) {
      var e = edges[eid];
      (inc[e.u] = inc[e.u] || []).push(eid);
      (inc[e.v] = inc[e.v] || []).push(eid);
    });
    function isTerm(n) { return TERMINALS.has(kinds[n]); }
    function walk(node, down, side0) {
      var seen = new Set(), stack = [[node, side0]];
      while (stack.length) {
        var item = stack.pop(), n = item[0], sin = item[1];
        var key = n + "\u0000" + sin;
        if (seen.has(key)) continue;
        seen.add(key);
        if (closed.has(n) || (isTerm(n) && n !== node)) continue;
        (inc[n] || []).forEach(function (eid) {
          var e = edges[eid];
          if (lit.has(eid)) return;
          if (sin !== null && [null, sin].indexOf(side(e, n)) < 0) return;
          if (e.flow === null || e.stop) { stops.add(eid); return; }
          var frm = e.flow[0], to = e.flow[1];
          if (down && frm === n) { lit.add(eid); stack.push([to, side(e, to)]); }
          else if (!down && to === n) { lit.add(eid); stack.push([frm, side(e, frm)]); }
        });
      }
    }
    var frm = e0.flow[0], to = e0.flow[1];
    if (!isTerm(to) && !closed.has(to)) walk(to, true, side(e0, to));
    if (!isTerm(frm) && !closed.has(frm)) walk(frm, false, side(e0, frm));
    return { lit: lit, stops: stops };
  }

  var api = { trace: trace, TERMINALS: TERMINALS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PidTrace = api;
})(this);
