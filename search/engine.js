/* Zablotov smart search engine: Hebrew/Yiddish aware, runs fully in the browser (no server, no paid service). */
(function (root) {
  'use strict';
  var FIN = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
  function norm(s) {
    s = String(s == null ? '' : s);
    s = s.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff\u200c\u200d\u00ad]/g, '');
    s = s.replace(/[ \t]+(?=[\u0591-\u05C7])/g, '');
    s = s.normalize('NFKD');
    s = s.replace(/\u05be/g, ' ');
    s = s.replace(/ײ/g, 'יי').replace(/װ/g, 'וו').replace(/ױ/g, 'וי').replace(/[\u0591-\u05c7]/g, '');
    s = s.replace(/(^|[^א-ת])ה['׳’](?![א-ת])/g, '$1יהוה');
    s = s.replace(/['׳’"״“”`]/g, '');
    s = s.replace(/[ךםןףץ]/g, function (c) { return FIN[c]; }).toLowerCase();
    return s.replace(/[^א-תa-z0-9]+/g, ' ').trim();
  }
  function skel(w) { var k = w.replace(/[וי]/g, ''); return k.length >= 3 ? k : w; }
  var PH = { 'ע': 'א', 'ט': 'ת', 'ס': 'ת', 'ק': 'כ', 'ח': 'כ' };
  function phon(w) { var k = skel(w); return k.replace(/[עטסקח]/g, function (c) { return PH[c]; }); }
  var PREFIXES = ['ו', 'ה', 'ב', 'כ', 'ל', 'מ', 'ש', 'וה', 'וב', 'ול', 'ומ', 'וש', 'וכ', 'שה', 'שב', 'של', 'שמ', 'כש', 'מה', 'לה', 'בה', 'כה', 'ושה', 'ולה', 'ובה', 'ומה', 'וכש'];
  var STRIP = { 'ו': 1, 'ה': 1, 'ב': 1, 'כ': 1, 'ל': 1, 'מ': 1, 'ש': 1 };
  function bounded(a, b, k) {
    var la = a.length, lb = b.length;
    if (Math.abs(la - lb) > k) return k + 1;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= lb; j++) prev[j] = j;
    for (i = 1; i <= la; i++) {
      cur[0] = i; var mn = i;
      for (j = 1; j <= lb; j++) {
        var c = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        var v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
        if (i > 1 && j > 1 && a.charCodeAt(i - 1) === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) v = Math.min(v, prev[j - 2] + 1);
        cur[j] = v; if (v < mn) mn = v;
      }
      if (mn > k) return k + 1;
      var t = prev; prev = cur; cur = t;
    }
    return prev[lb];
  }
  var NUM = { 'א': 1, 'ב': 2, 'ג': 3, 'ד': 4, 'ה': 5, 'ו': 6, 'ז': 7, 'ח': 8, 'ט': 9, 'י': 10, 'כ': 20, 'ל': 30, 'מ': 40, 'נ': 50, 'ס': 60, 'ע': 70, 'פ': 80, 'צ': 90, 'ק': 100, 'ר': 200, 'ש': 300, 'ת': 400 };
  function gem(t) {
    if (/^[0-9]{1,3}$/.test(t)) return +t;
    if (!/^[א-ת]{1,4}$/.test(t)) return 0;
    var n = 0; for (var i = 0; i < t.length; i++) n += NUM[t[i]] || 0;
    return n;
  }
  function hn(n) {
    if (n <= 0) return String(n);
    var O = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'], T = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'], H = ['', 'ק', 'ר', 'ש', 'ת'];
    if (n === 15) return 'ט״ו'; if (n === 16) return 'ט״ז';
    var s = ''; var h = Math.floor(n / 100), r = n % 100;
    while (h > 4) { s += 'ת'; h -= 4; }
    s += H[h];
    if (r === 15) s += 'טו'; else if (r === 16) s += 'טז'; else s += T[Math.floor(r / 10)] + O[r % 10];
    return s.length > 1 ? s.slice(0, -1) + '״' + s.slice(-1) : s + '׳';
  }

  function Engine() {
    this.docs = [];            // {s: sourceIndex, r: row, k: kind}
    this.sources = [];
    this.post = new Map();     // word -> [docIds]
    this.skelMap = new Map();  // skeleton -> [words]
    this.phonMap = new Map();
    this.byLen = new Map();
    this.sorted = [];
    this.dirty = false;
  }
  var P = Engine.prototype;
  P.docTokens = function (id) {
    var d = this.docs[id], src = this.sources[d.s], r = d.r;
    if (src.kind === 'nach') return { a: r[3].split(' '), b: r[4] ? r[4].split(' ') : [] };
    if (src.kind === 'moh') return { a: r[3].split(' '), b: [] };
    if (src.kind === 'pdf') return { a: r[1].split(' '), b: [] };
    return { a: r.text.split(' '), b: [] };
  };
  P.docText = function (d) {
    var src = this.sources[d.s], r = d.r;
    if (src.kind === 'nach') return r[3] + ' ' + r[4];
    if (src.kind === 'moh') return r[3];
    if (src.kind === 'pdf') return r[1];
    return r.text;
  };
  P.addSource = function (src, rows, opts) {
    var si = this.sources.length; src.index = si; this.sources.push(src);
    var self = this, i = 0, n = rows.length, chunk = (opts && opts.chunk) || 1500;
    return new Promise(function (res) {
      function step() {
        var end = Math.min(n, i + chunk);
        for (; i < end; i++) {
          var id = self.docs.length;
          self.docs.push({ s: si, r: rows[i], b: src.boost || 1 });
          var seen = {}, toks = self.docText(self.docs[id]).split(' ');
          for (var t = 0; t < toks.length; t++) {
            var w = toks[t]; if (!w || seen[w] === 1) continue; seen[w] = 1;
            var arr = self.post.get(w);
            if (!arr) {
              self.post.set(w, [id]); self.dirty = true;
              var k = skel(w), a = self.skelMap.get(k); if (a) a.push(w); else self.skelMap.set(k, [w]);
              var p = phon(w), b = self.phonMap.get(p); if (b) b.push(w); else self.phonMap.set(p, [w]);
              var l = self.byLen.get(w.length); if (l) l.push(w); else self.byLen.set(w.length, [w]);
            } else arr.push(id);
          }
        }
        if (i < n) setTimeout(step, 0); else { self.finish(); res(); }
      }
      step();
    });
  };
  P.finish = function () { if (this.dirty) { this.sorted = Array.from(this.post.keys()).sort(); this.dirty = false; } };
  P.df = function (w) { var a = this.post.get(w); return a ? a.length : 0; };
  P.prefixWords = function (q, limit) {
    var s = this.sorted, lo = 0, hi = s.length;
    while (lo < hi) { var m = (lo + hi) >> 1; if (s[m] < q) lo = m + 1; else hi = m; }
    var out = [];
    for (var i = lo; i < s.length && s[i].indexOf(q) === 0 && out.length < 400; i++) out.push(s[i]);
    out.sort(function (a, b) { return this.df(b) - this.df(a); }.bind(this));
    return out.slice(0, limit);
  };
  // expand one query word into a Map(word -> weight)
  P.expand = function (q, last) {
    var E = new Map(), self = this;
    function put(w, wt) { if (self.post.has(w) && (!E.has(w) || E.get(w) < wt)) E.set(w, wt); }
    put(q, 1);
    var i, w;
    if (q.length >= 2) for (i = 0; i < PREFIXES.length; i++) put(PREFIXES[i] + q, 0.8);
    if (q.length >= 4 && STRIP[q[0]]) { put(q.slice(1), 0.75); if (q.length >= 5 && STRIP[q[1]]) put(q.slice(2), 0.7); if (q.length >= 6 && /^(וה|וב|ול|ומ|וש|וכ|שה|כש|מה|לה|בה)/.test(q)) put(q.slice(2), 0.72); }
    if (q.length >= 3) {
      var pw = (last || q.length >= 4) ? this.prefixWords(q, last ? 80 : 25) : [];
      for (i = 0; i < pw.length; i++) put(pw[i], last ? 0.75 : 0.6);
      if (q.length >= 3 && STRIP[q[0]] === undefined) { /* nothing */ }
    }
    var sk = skel(q);
    if (q.length >= 5) { [1, 2].forEach(function (cut) { var st = q.slice(0, q.length - cut); if (st.length >= 4) self.prefixWords(st, 20).forEach(function (x) { put(x, 0.5); }); }); }
    if (sk.length >= 3) {
      var a = this.skelMap.get(sk); if (a) a.slice(0, 60).forEach(function (x) { put(x, 0.78); });
      var pp = this.phonMap.get(phon(q)); if (pp) pp.slice(0, 60).forEach(function (x) { put(x, 0.42); });
      // skeleton of the word without a leading prefix letter
      if (q.length >= 4 && STRIP[q[0]]) { var a2 = this.skelMap.get(skel(q.slice(1))); if (a2) a2.slice(0, 40).forEach(function (x) { put(x, 0.55); }); }
      // skeleton with prefix attached
      for (i = 0; i < 7; i++) { var a3 = this.skelMap.get(skel(PREFIXES[i] + q)); if (a3 && PREFIXES[i] !== 'ו') a3.slice(0, 20).forEach(function (x) { put(x, 0.55); }); }
    }
    var m = /^([ובלמהשכ]{0,2})אלו?ק(ימ|ינו|יכ|יו|י)$/.exec(q);
    if (m) put(m[1] + 'אלה' + m[2], 0.95), put('אלה' + m[2], 0.9);
    // fuzzy fallback only when the safe matches are rare
    var tot = 0; E.forEach(function (wt, w2) { if (wt >= 0.7) tot += self.df(w2); });
    if (q.length >= 4 && tot < 15 && !/^[a-z0-9]+$/.test(q)) {
      var k = q.length >= 8 ? 2 : 1;
      for (var L = q.length - k; L <= q.length + k; L++) {
        var arr = this.byLen.get(L); if (!arr) continue;
        for (i = 0; i < arr.length; i++) {
          w = arr[i];
          if (k === 2 && w[0] !== q[0]) continue;
          var dd = bounded(q, w, k);
          if (dd <= k) put(w, dd === 1 ? 0.55 : 0.42);
        }
      }
    }
    return E;
  };
  P.suggest = function (q) {
    if (q.length < 3) return null;
    var best = null, bs = 0;
    for (var k = 1; k <= 2; k++) {
      for (var L = q.length - k; L <= q.length + k; L++) {
        var arr = this.byLen.get(L); if (!arr) continue;
        for (var i = 0; i < arr.length; i++) {
          var w = arr[i]; if (k === 2 && w[0] !== q[0]) continue;
          if (bounded(q, w, k) <= k) { var sc = this.df(w) / (1 + k * 3); if (sc > bs) { bs = sc; best = w; } }
        }
      }
      if (best) break;
    }
    return best;
  };

  // main search
  P.search = function (raw, opts) {
    opts = opts || {};
    var t0 = Date.now();
    var phraseOnly = /^\s*["״“].+["״”]\s*$/.test(raw);
    var qn = norm(raw);
    var qt = qn ? qn.split(' ') : [];
    // drop single letters when there are other words
    var qtf = qt.filter(function (x) { return x.length > 1; });
    if (qtf.length) qt = qtf;
    if (qt.length > 12) qt = qt.slice(0, 12);
    var out = { tokens: qt, results: [], total: 0, partial: false, expansions: [], suggestions: [], ms: 0, phraseOnly: phraseOnly };
    if (!qt.length || !this.docs.length) return out;
    var N = this.docs.length, self = this;
    var exps = qt.map(function (q, i) { return self.expand(q, i === qt.length - 1); });
    var idfs = [];
    exps.forEach(function (E, i) {
      var tot = 0, ex = 0; E.forEach(function (wt, w) { var d = self.df(w); tot += d; if (wt >= 0.75) ex += d; });
      var d = Math.max(1, Math.min(N, ex > 0 ? ex : tot));
      idfs[i] = Math.log(1 + N / d);
    });
    // per token: Map doc -> weight
    var maps = exps.map(function (E) {
      var M = new Map();
      E.forEach(function (wt, w) {
        var arr = self.post.get(w);
        for (var i = 0; i < arr.length; i++) { var id = arr[i], c = M.get(id); if (c === undefined || c < wt) M.set(id, wt); }
      });
      return M;
    });
    var k = qt.length, cand = new Map();
    function collect(minHits) {
      cand.clear();
      var order = maps.map(function (m, i) { return i; }).sort(function (a, b) { return maps[a].size - maps[b].size; });
      if (minHits >= k) {
        maps[order[0]].forEach(function (w0, id) {
          var base = 0, ok = true;
          for (var j = 0; j < k; j++) { var w = maps[j].get(id); if (w === undefined) { ok = false; break; } base += w * idfs[j]; }
          if (ok) cand.set(id, base);
        });
      } else {
        var cnt = new Map(), sc = new Map();
        for (var j = 0; j < k; j++) maps[j].forEach(function (w, id) { cnt.set(id, (cnt.get(id) || 0) + 1); sc.set(id, (sc.get(id) || 0) + w * idfs[j]); });
        cnt.forEach(function (c, id) { if (c >= minHits) cand.set(id, sc.get(id) * (0.55 + 0.45 * c / k)); });
      }
    }
    collect(k);
    if (cand.size < 6 && k >= 2 && !phraseOnly) { out.partial = true; collect(Math.max(1, Math.ceil(k * 0.6))); if (k === 2 && cand.size === 0) collect(1); }
    // top candidates
    var arr = []; cand.forEach(function (b, id) { arr.push([id, b]); });
    arr.sort(function (a, b) { return b[1] - a[1]; });
    out.total = arr.length;
    var top = arr.slice(0, 500), sumIdf = idfs.reduce(function (a, b) { return a + b; }, 0), res = [];
    // word -> token index lookup for matching in text
    var wordTok = new Map();
    exps.forEach(function (E, i) { E.forEach(function (wt, w) { var c = wordTok.get(w); if (!c || c.wt < wt) wordTok.set(w, { i: i, wt: wt }); }); });
    for (var n = 0; n < top.length; n++) {
      var id = top[n][0], base = top[n][1], T = this.docTokens(id), seq = T.b.length ? T.a.concat(['#'], T.b) : T.a;
      var pos = [], hits = 0, byTok = [], j;
      for (j = 0; j < k; j++) byTok.push([]);
      for (var p = 0; p < seq.length; p++) {
        var ti = wordTok.get(seq[p]);
        if (ti) { pos.push(p); byTok[ti.i].push(p); }
      }
      // phrase: consecutive tokens in order
      var phrase = 0, adj = 0;
      if (k > 1) {
        var starts = byTok[0], bestRun = 0;
        for (var s = 0; s < starts.length; s++) {
          var run = 1, cur = starts[s];
          for (j = 1; j < k; j++) { var nx = byTok[j]; var found = false; for (var u = 0; u < nx.length; u++) { if (nx[u] === cur + 1) { found = true; cur++; break; } } if (!found) break; run++; }
          if (run > bestRun) bestRun = run;
        }
        phrase = bestRun === k ? 1 : 0;
        for (j = 0; j + 1 < k; j++) { var A = byTok[j], B = byTok[j + 1], hit = false; for (var x = 0; x < A.length && !hit; x++) for (var y = 0; y < B.length; y++) if (B[y] - A[x] >= 1 && B[y] - A[x] <= 2) { hit = true; break; } if (hit) adj++; }
      }
      if (phraseOnly && k > 1 && !phrase) continue;
      // proximity: smallest window containing all matched tokens
      var span = 0;
      if (k > 1 && pos.length) {
        var need = 0; for (j = 0; j < k; j++) if (byTok[j].length) need++;
        var evs = []; for (j = 0; j < k; j++) byTok[j].forEach(function (pp) { evs.push([pp, j]); });
        evs.sort(function (a, b) { return a[0] - b[0]; });
        var cntw = new Array(k).fill(0), have = 0, l = 0, best = 1e9;
        for (var r = 0; r < evs.length; r++) {
          if (cntw[evs[r][1]]++ === 0) have++;
          while (have === need) { best = Math.min(best, evs[r][0] - evs[l][0] + 1); if (--cntw[evs[l][1]] === 0) have--; l++; }
        }
        span = best === 1e9 ? 0 : best;
      }
      var tfExtra = Math.min(3, Math.max(0, pos.length - need0(byTok))) * 0.08 * base;
      var score = base + tfExtra;
      if (k > 1) {
        score += phrase * sumIdf * 1.6 + adj * 0.25 * sumIdf / Math.max(1, k - 1);
        if (span) score *= 1 + 0.9 / (1 + Math.max(0, span - k) / 3);
      } else score *= 1.0;
      var len = seq.length;
      score *= 1 / (1 + 0.12 * Math.log(1 + len / 25));
      score *= this.docs[id].b || 1;
      res.push({ id: id, score: score, phrase: phrase, pos: pos, seq: seq, matched: Math.min(k, need0(byTok)) });
    }
    res.sort(function (a, b) { return b.score - a.score; });
    out.results = res.slice(0, 300);
    out.expansions = exps.map(function (E, i) {
      var w = []; E.forEach(function (wt, x) { w.push([x, wt]); }); w.sort(function (a, b) { return b[1] - a[1] || self.df(b[0]) - self.df(a[0]); });
      return { q: qt[i], words: w.slice(0, 6).map(function (x) { return x[0]; }) };
    });
    if (!out.results.length) {
      for (var z = 0; z < qt.length; z++) if (!this.df(qt[z]) && exps[z].size === 0) { var sg = this.suggest(qt[z]); if (sg) out.suggestions.push([qt[z], sg]); }
    }
    out.ms = Date.now() - t0;
    out.wordTok = wordTok;
    return out;
    function need0(bt) { var c = 0; for (var q2 = 0; q2 < bt.length; q2++) if (bt[q2].length) c++; return c; }
  };
  root.ZSE = { Engine: Engine, norm: norm, hn: hn, gem: gem, skel: skel };
  if (typeof module !== 'undefined') module.exports = root.ZSE;
})(typeof window !== 'undefined' ? window : globalThis);
