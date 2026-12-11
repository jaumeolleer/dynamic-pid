(function (root) {
  'use strict';

  var ids = ['texts', 'symbols', 'pipes', 'junctions', 'graph'];
  var TOTAL = 5000;
  var starts = [0, 1000, 2200, 3800, 4300];
  var ends = [1000, 2200, 3800, 4300, 5000];
  var labels = [
    'Paso 1/6 · Texto del PDF: ',
    'Paso 2/6 · Símbolos reconocidos: ',
    'Paso 3/6 · Tuberías y señales trazadas: ',
    'Paso 4/6 · Uniones: ',
    'Paso 5/6 · Grafo construido; avisos del motor: '
  ];
  var kinds = {
    vessel: 'recipiente', pump: 'bomba', exchanger: 'intercambiador',
    valve: 'válvula', instrument: 'instrumento', connector: 'conector'
  };

  function create(layer, steps, opts) {
    opts = opts || {};
    var doc = layer.ownerDocument || root.document;
    var data = {};
    var nodes = null;
    var playing = false;
    var frameId = null;
    var run = 0;
    var i;

    for (i = 0; i < ids.length; i += 1) data[ids[i]] = [];
    for (i = 0; i < steps.length; i += 1) {
      if (data.hasOwnProperty(steps[i].id)) {
        data[steps[i].id] = steps[i].id === 'graph' ? steps[i].flags : steps[i].items;
      }
    }

    function element(name, cls, parent) {
      var el = doc.createElementNS(opts.ns, name);
      if (cls) el.setAttribute('class', cls);
      parent.appendChild(el);
      return el;
    }

    function attr(el, name, value) {
      el.setAttribute(name, String(value));
    }

    function box(el, bbox, extra) {
      attr(el, 'x', bbox[0] - extra);
      attr(el, 'y', bbox[1] - extra);
      attr(el, 'width', bbox[2] - bbox[0] + 2 * extra);
      attr(el, 'height', bbox[3] - bbox[1] + 2 * extra);
    }

    function build() {
      var stage, item, group, el, lab, title, pts, length, dx, dy, j;
      nodes = [[], [], [], [], []];
      for (stage = 0; stage < 5; stage += 1) {
        for (i = 0; i < data[ids[stage]].length; i += 1) {
          item = data[ids[stage]][i];
          group = [];
          if (stage === 0) {
            el = element('rect', 'rp-text', layer);
            box(el, item.bbox, 0);
            group.push(el);
          } else if (stage === 1) {
            el = element('rect', 'rp-sym', layer);
            box(el, item.bbox, 2);
            group.push(el);
            lab = element('text', 'rp-sym-label', layer);
            attr(lab, 'x', item.bbox[0]);
            attr(lab, 'y', item.bbox[1] - 2);
            lab.textContent = item.tag == null ? kinds[item.kind] : item.tag;
            group.push(lab);
          } else if (stage === 2) {
            el = element('polyline', item.cls === 'signal' ? 'rp-pipe rp-signal' : 'rp-pipe', layer);
            pts = [];
            length = 0;
            for (j = 0; j < item.pts.length; j += 1) {
              pts.push(item.pts[j][0] + ',' + item.pts[j][1]);
              if (j > 0) {
                dx = item.pts[j][0] - item.pts[j - 1][0];
                dy = item.pts[j][1] - item.pts[j - 1][1];
                length += Math.sqrt(dx * dx + dy * dy);
              }
            }
            attr(el, 'points', pts.join(' '));
            attr(el, 'fill', 'none');
            attr(el, 'stroke-dasharray', length);
            group.push(el);
            group.lengthValue = length;
          } else if (stage === 3) {
            el = element('circle', 'rp-junc', layer);
            attr(el, 'r', 3);
            attr(el, 'cx', (item.bbox[0] + item.bbox[2]) / 2);
            attr(el, 'cy', (item.bbox[1] + item.bbox[3]) / 2);
            group.push(el);
          } else {
            el = element('g', 'rp-flag', layer);
            lab = element('circle', null, el);
            attr(lab, 'r', 7);
            attr(lab, 'cx', item.where[0]);
            attr(lab, 'cy', item.where[1]);
            lab = element('text', null, el);
            attr(lab, 'x', item.where[0]);
            attr(lab, 'y', item.where[1]);
            lab.textContent = '!';
            title = element('title', null, el);
            title.textContent = 'Aviso de ejemplo: ' + (item.type === 't_without_dot' ? 'T sin punto de unión' : item.type);
            group.push(el);
          }
          nodes[stage].push(group);
        }
      }
    }

    function renderAt(ms) {
      var time = Math.max(0, Math.min(TOTAL, ms));
      var stage = 4;
      var visible = 0;
      var count, start, span, shown, fraction, cls, k, n;
      if (!nodes) build();
      while (stage > 0 && time < starts[stage]) stage -= 1;
      for (n = 0; n < 5; n += 1) {
        count = nodes[n].length;
        start = starts[n];
        span = ends[n] - start;
        for (k = 0; k < count; k += 1) {
          if (opts.reduced) {
            shown = time >= start;
            fraction = shown ? 1 : 0;
          } else if (n === 2) {
            fraction = Math.max(0, Math.min(1, (time - start - (k / count) * 0.6 * span) / (0.4 * span)));
            shown = time >= start + (k / count) * 0.6 * span;
          } else if (n === 4) {
            shown = time >= start + 0.2 * span;
          } else {
            shown = time >= start + (k / count) * span;
          }
          if (n === stage && shown) visible += 1;
          for (i = 0; i < nodes[n][k].length; i += 1) {
            var node = nodes[n][k][i];
            if (shown) node.removeAttribute('display');
            else attr(node, 'display', 'none');
            cls = n === 0 ? 'rp-text' : n === 1 ? (i === 0 ? 'rp-sym' : 'rp-sym-label') :
              n === 2 ? (data.pipes[k].cls === 'signal' ? 'rp-pipe rp-signal' : 'rp-pipe') :
              n === 3 ? 'rp-junc' : 'rp-flag';
            if (time >= ends[n] && n < 4) cls += ' rp-dim';
            attr(node, 'class', cls);
          }
          if (n === 2) attr(nodes[n][k][0], 'stroke-dashoffset', nodes[n][k].lengthValue * (1 - fraction));
        }
      }
      if (time >= TOTAL) {
        return {stage: 'done', label: 'Conversión registrada completa; avisos del motor: ' + nodes[4].length,
          progress: time / TOTAL};
      }
      return {stage: ids[stage], label: labels[stage] + visible +
        (stage === 0 ? ' textos leídos' : ''), progress: time / TOTAL};
    }

    function stop() {
      playing = false;
      run += 1;
      if (frameId != null && root.cancelAnimationFrame) root.cancelAnimationFrame(frameId);
      frameId = null;
    }

    function play(done, onFrame) {
      var token, begun, info;
      stop();
      if (!root.requestAnimationFrame) {
        info = renderAt(TOTAL);
        if (onFrame) onFrame(info);
        if (done) done();
        return;
      }
      playing = true;
      token = run;
      begun = root.performance.now();
      info = renderAt(0);
      if (onFrame) onFrame(info);
      function tick() {
        var elapsed;
        if (!playing || token !== run) return;
        elapsed = Math.min(TOTAL, root.performance.now() - begun);
        info = renderAt(elapsed);
        if (onFrame) onFrame(info);
        if (!playing || token !== run) return;
        if (elapsed >= TOTAL) {
          playing = false;
          frameId = null;
          if (done) done();
        } else frameId = root.requestAnimationFrame(tick);
      }
      if (playing && token === run) frameId = root.requestAnimationFrame(tick);
    }

    function clear() {
      stop();
      while (layer.firstChild) layer.removeChild(layer.firstChild);
      nodes = null;
    }

    return {duration: TOTAL, renderAt: renderAt, play: play, stop: stop, clear: clear};
  }

  root.PidReplay = {create: create};
  if (typeof module !== 'undefined') module.exports = root.PidReplay;
}(typeof window !== 'undefined' ? window : this));
