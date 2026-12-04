(function () {
  'use strict';
  var Z = window.ZSE, norm = Z.norm, hn = Z.hn;
  var $ = function (s) { return document.querySelector(s); };
  var box = $('#sq'), list = $('#sr-list'), status = $('#sr-status'), chipsEl = $('#sr-chips'), jumpEl = $('#sr-jump'), metaEl = $('#sr-meta'), emptyEl = $('#sr-empty'), moreEl = $('#sr-more'), barEl = $('#sr-bar'), barFill = $('#sr-bar i');
  var eng = new Z.Engine(), manifest = null, loadedBytes = 0, totalBytes = 0, loadedSrc = 0, nSrc = 0, group = 'all', shown = 20, lastOut = null, lastQ = '';
  var GROUPS = [['all', 'אלעס'], ['tanach', 'תורה און נ״ך'], ['moharan', 'ליקוטי מוהר״ן'], ['sefarim', 'ספרים'], ['site', 'שיעורים און מעלדונגען']];
  var FINAL = { 'כ': 'ך', 'מ': 'ם', 'נ': 'ן', 'פ': 'ף', 'צ': 'ץ' };
  function unfold(s) { return s.replace(/[כמנפצ](?=\s|$)/g, function (c) { return FINAL[c]; }); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function ls(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function ss(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }

  // ---------- loading ----------
  function setProgress() {
    var pct = totalBytes ? Math.min(100, Math.round(100 * loadedBytes / totalBytes)) : 0;
    barFill.style.width = pct + '%';
    if (loadedSrc >= nSrc && nSrc) { status.textContent = 'דער אינדעקס איז גרייט · ' + eng.docs.length.toLocaleString('en') + ' אפשניטן אין ' + nSrc + ' ביכער'; barEl.classList.add('done'); }
    else status.textContent = 'לאדט די ביכער… ' + pct + '% (' + loadedSrc + '/' + nSrc + ')';
  }
  function fetchJSON(url) { return fetch(url).then(function (r) { if (!r.ok) throw new Error(url); return r.json(); }); }
  function addSite(c) {
    var rows = [];
    (c.shiurim || []).forEach(function (x) { rows.push({ text: norm([x.title, x.author, x.desc, x.date].join(' ')), title: x.title || 'שיעור', sub: x.author || '', body: x.desc || '', url: '/shiurim#' + x.id, tag: 'שיעור', g: 'site' }); });
    (c.meldungen || []).forEach(function (x) { rows.push({ text: norm([x.title, x.body, x.date].join(' ')), title: x.title || 'מעלדונג', sub: x.date || '', body: x.body || '', url: '/meldungen', tag: 'מעלדונג', g: 'site' }); });
    var i = c.info || {}; [['about', 'וועגן אונז'], ['seder', 'סדר'], ['place', 'אדרעס'], ['contact', 'קאנטאקט']].forEach(function (p) { if (i[p[0]]) rows.push({ text: norm(i[p[0]]), title: p[1], sub: '', body: i[p[0]], url: '/info', tag: 'אינפא', g: 'site' }); });
    rows = rows.filter(function (r) { return r.text; });
    return eng.addSource({ id: 'site', kind: 'site', group: 'site', boost: 1.4 }, rows);
  }
  function load() {
    manifest = null;
    return fetchJSON('/search/data/manifest.json').then(function (m) {
      manifest = m; nSrc = m.sources.length; m.sources.forEach(function (s) { totalBytes += s.bytes; });
      var cat = m.catalog.map(function (c) { return { text: norm(c.t), title: c.t, sub: '', body: '', url: c.u, tag: 'ספר', g: c.g }; });
      var chain = eng.addSource({ id: 'catalog', kind: 'site', group: 'sefarim', boost: 2.2 }, cat);
      chain = chain.then(function () { return fetchJSON('/api/content').then(addSite).catch(function () { }); });
      setProgress(); ready();
      var order = m.sources.slice().sort(function (a, b) { return (a.group === 'sefarim') - (b.group === 'sefarim'); });
      order.forEach(function (s) {
        chain = chain.then(function () {
          if (s.group === 'sefarim' && !window.__idleOk) return new Promise(function (r) { setTimeout(r, 400); }).then(function () { return s; });
          return s;
        }).then(function (s2) {
          return fetchJSON('/search/data/' + s.file).then(function (j) {
            var src = { id: s.id, kind: j.k, group: s.group, books: j.books, f: j.f, t: j.t, label: s.label };
            return eng.addSource(src, j.rows);
          }).then(function () { loadedBytes += s.bytes; loadedSrc++; setProgress(); if (box.value.trim()) run(true); });
        }).catch(function () { loadedSrc++; setProgress(); });
      });
      return chain;
    });
  }
  function ready() { box.disabled = false; box.focus(); if (box.value.trim()) run(); else renderEmpty(); }

  // ---------- references (e.g. "ירמיהו ה" / "תהלים כג ד") ----------
  function parseRef(q) {
    var t = norm(q).split(' ').filter(Boolean); if (!t.length) return [];
    var out = [];
    var nach = eng.sources.filter(function (s) { return s.kind === 'nach'; });
    var i, n, b;
    for (n = Math.min(3, t.length); n >= 1; n--) {
      var name = Z.skel(t.slice(0, n).join(' ')), found = null;
      nach.forEach(function (s) { s.books.forEach(function (bk, bi) { if (!found && Z.skel(norm(bk.h)) === name) found = { s: s, b: bk }; }); });
      if (found) {
        var rest = t.slice(n), ch = rest.length ? Z.gem(rest[0]) : 0, vs = rest.length > 1 ? Z.gem(rest[1]) : 0;
        var d = found.b, label = d.h;
        var url = '/nach/read/?b=' + d.s;
        if (ch > 0) { url += '&c=' + ch; label += ' · קאפיטל ' + hn(ch); if (vs > 0) { url += '&v=' + (vs - 1); label += ' · פסוק ' + hn(vs); } }
        else label = 'ספר ' + label;
        out.push({ title: label, sub: found.b.sec, url: url });
        break;
      }
    }
    if (/^(ליקוטי|מוהרנ|מוהרנ)/.test(t[0])) {
      var r2 = t.filter(function (x) { return x !== 'ליקוטי' && x !== 'מוהרנ' && x !== 'תורה' && x !== 'חלק'; });
      var part = r2.indexOf('תניינא') >= 0 || r2.indexOf('תנינא') >= 0 ? 2 : 1, num = 0;
      r2.forEach(function (x) { if (!num && Z.gem(x) > 0) num = Z.gem(x); });
      if (num) out.push({ title: 'ליקוטי מוהר״ן · חלק ' + (part === 1 ? 'א׳' : 'ב׳') + ' · תורה ' + hn(num), sub: '', url: '/moharan/read/?p=' + part + '&t=' + num });
    }
    return out;
  }

  // ---------- rendering ----------
  function snippet(seq, from, to, wordTok, maxTok) {
    var toks = seq.slice(from, to), idx = [];
    toks.forEach(function (w, i) { if (wordTok.has(w)) idx.push(i); });
    var start = 0, end = toks.length;
    if (toks.length > maxTok) {
      var best = -1, bs = 0;
      for (var i = 0; i < toks.length; i++) { var c = 0; for (var j = 0; j < idx.length; j++) if (idx[j] >= i && idx[j] < i + maxTok) c++; if (c > bs) { bs = c; best = i; } }
      start = Math.max(0, (best < 0 ? 0 : best) - 3); end = Math.min(toks.length, start + maxTok);
    }
    var html = toks.slice(start, end).map(function (w) {
      var u = unfold(w + ' ').trim();
      return wordTok.has(w) ? '<mark>' + esc(u) + '</mark>' : esc(u);
    }).join(' ');
    return (start > 0 ? '… ' : '') + html + (end < toks.length ? ' …' : '');
  }
  function card(r, out) {
    var d = eng.docs[r.id], s = eng.sources[d.s], row = d.r, title, tag, url, he = '', yi = '', body = '';
    var seq = r.seq, wt = out.wordTok;
    if (s.kind === 'nach') {
      var bk = s.books[row[0]];
      title = bk.h + ' · קאפיטל ' + hn(row[1]) + ' · פסוק ' + hn(row[2] + 1); tag = bk.sec; url = '/nach/read/?b=' + bk.s + '&c=' + row[1] + '&v=' + row[2];
      var cut = seq.indexOf('#'); if (cut < 0) cut = seq.length;
      he = snippet(seq, 0, cut, wt, 60); if (cut < seq.length) yi = snippet(seq, cut + 1, seq.length, wt, 60);
    } else if (s.kind === 'moh') {
      title = 'ליקוטי מוהר״ן · חלק ' + (row[0] === 1 ? 'א׳' : 'ב׳') + ' · תורה ' + hn(row[1]) + ' · סימן ' + hn(row[2]); tag = 'מוהר״ן'; url = '/moharan/read/?p=' + row[0] + '&t=' + row[1] + '&s=' + row[2];
      body = snippet(seq, 0, seq.length, wt, 38);
    } else if (s.kind === 'pdf') {
      title = s.t + ' · בלאט ' + row[0]; tag = 'ספר'; url = '/lernen?f=' + encodeURIComponent(s.f) + '&t=' + encodeURIComponent(s.t) + '&p=' + row[0];
      body = snippet(seq, 0, seq.length, wt, 38);
    } else {
      title = row.title; tag = row.tag; url = row.url;
      body = row.body ? snippet(norm(row.body).split(' '), 0, norm(row.body).split(' ').length, wt, 38) : '';
    }
    var a = document.createElement('a'); a.className = 'sr-card'; a.href = url;
    a.innerHTML = '<div class="sr-top"><b>' + esc(title) + '</b><span class="sr-tag">' + esc(tag || '') + '</span></div>' +
      (he ? '<p class="sr-he">' + he + '</p>' : '') + (yi ? '<p class="sr-yi">' + yi + '</p>' : '') + (body ? '<p class="sr-body">' + body + '</p>' : '') +
      (r.phrase && out.tokens.length > 1 ? '<span class="sr-exact">גענויע פראזע</span>' : '');
    a.addEventListener('click', function () { remember(box.value.trim()); });
    return a;
  }
  function groupOf(id) { var d = eng.docs[id], s = eng.sources[d.s]; return d.r && d.r.g ? d.r.g : s.group; }
  function remember(q) {
    if (!q) return; var r = ls('zs:recent', []).filter(function (x) { return x !== q; }); r.unshift(q); ss('zs:recent', r.slice(0, 8));
  }
  function renderEmpty() {
    list.innerHTML = ''; jumpEl.innerHTML = ''; metaEl.textContent = ''; moreEl.hidden = true; chipsEl.hidden = true;
    var rec = ls('zs:recent', []);
    var ex = ['שמע ישראל', 'ואהבת לרעך כמוך', 'בטחון', 'ירמיהו ל', 'וואס איז בטחון', 'מסכת חולין שחיטה', 'ליקוטי מוהרן תורה ו', 'אל תירא'];
    var h = '<div class="sr-hint"><p>זוך א פסוק, א ווארט, א נאמען פון א ספר, אדער א מקור (למשל: <bdi>תהילים כג</bdi>). עס פארשטייט אויך אנדערע שרייבווייזן, אותיות מיט נקודות, און קליינע טעותים.</p>';
    if (rec.length) h += '<h3>לעצטע זוכענישן</h3><div class="sr-ex">' + rec.map(function (x) { return '<button type="button" data-q="' + esc(x) + '">' + esc(x) + '</button>'; }).join('') + '</div>';
    h += '<h3>פרובירט</h3><div class="sr-ex">' + ex.map(function (x) { return '<button type="button" data-q="' + esc(x) + '">' + esc(x) + '</button>'; }).join('') + '</div></div>';
    emptyEl.innerHTML = h; emptyEl.hidden = false;
  }
  function render(out, q) {
    lastOut = out; emptyEl.hidden = true;
    var counts = { all: 0, tanach: 0, moharan: 0, sefarim: 0, site: 0 };
    out.results.forEach(function (r) { counts.all++; counts[groupOf(r.id)]++; });
    chipsEl.hidden = false;
    chipsEl.innerHTML = GROUPS.map(function (g) { return '<button type="button" data-g="' + g[0] + '"' + (group === g[0] ? ' aria-pressed="true"' : '') + '>' + g[1] + (counts[g[0]] ? ' <em>' + counts[g[0]] + '</em>' : '') + '</button>'; }).join('');
    jumpEl.innerHTML = '';
    parseRef(q).forEach(function (j) {
      var a = document.createElement('a'); a.className = 'sr-jump'; a.href = j.url; a.innerHTML = '<span>גיי גלייך צו</span><b>' + esc(j.title) + '</b>' + (j.sub ? '<em>' + esc(j.sub) + '</em>' : ''); jumpEl.appendChild(a);
    });
    var res = out.results.filter(function (r) { return group === 'all' || groupOf(r.id) === group; });
    list.innerHTML = '';
    var extra = [];
    out.expansions.forEach(function (e) { var w = e.words.filter(function (x) { return x !== e.q; }).slice(0, 4).map(function (x) { return unfold(x + ' ').trim(); }); if (w.length) extra = extra.concat(w); });
    var meta = 'געפונען: ' + res.length + (out.total > out.results.length && group === 'all' ? '+' : '');
    if (out.partial && res.length) meta += ' · נישט אלע ווערטער זענען געפונען אין יעדן אפשניט';
    metaEl.innerHTML = esc(meta) + (extra.length ? '<br><span class="sr-also">אויך געזוכט: ' + extra.slice(0, 8).map(esc).join(' · ') + '</span>' : '');
    if (loadedSrc < nSrc) metaEl.innerHTML += '<br><span class="sr-also">ס׳לאדט נאך ביכער… רעזולטאטן קענען זיך מערן.</span>';
    if (!res.length) {
      var h = '<div class="sr-none"><b>גארנישט געפונען</b>';
      if (out.suggestions.length) h += '<p>צי מיינסטו: ' + out.suggestions.map(function (s) { var nq = q.replace(new RegExp(s[0]), s[1]); return '<button type="button" data-q="' + esc(unfold(norm(q).split(' ').map(function (w) { return w === s[0] ? s[1] : w; }).join(' '))) + '">' + esc(unfold(s[1] + ' ').trim()) + '</button>'; }).join(' ') + '</p>';
      else h += '<p>פרוביר אנדערע ווערטער, אדער ווייניגער ווערטער.</p>';
      list.innerHTML = h + '</div>'; moreEl.hidden = true; return;
    }
    res.slice(0, shown).forEach(function (r) { list.appendChild(card(r, out)); });
    moreEl.hidden = res.length <= shown;
  }
  var timer = null;
  function run(keep) {
    var q = box.value.trim(); $('#sr-clear').hidden = !q;
    if (!q) { lastQ = ''; renderEmpty(); history.replaceState(null, '', location.pathname); return; }
    if (!keep) shown = 20;
    var out = eng.search(q); lastQ = q;
    render(out, q);
    history.replaceState(null, '', '?q=' + encodeURIComponent(q));
  }
  box.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { run(); }, 140); });
  box.addEventListener('keydown', function (e) { if (e.key === 'Enter') { clearTimeout(timer); run(); remember(box.value.trim()); box.blur(); } });
  $('#sr-clear').addEventListener('click', function () { box.value = ''; run(); box.focus(); });
  chipsEl.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; group = b.dataset.g; shown = 20; if (lastOut) render(lastOut, lastQ); });
  emptyEl.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; box.value = b.dataset.q; run(); });
  list.addEventListener('click', function (e) { var b = e.target.closest('button[data-q]'); if (!b) return; box.value = b.dataset.q; run(); });
  moreEl.addEventListener('click', function () { shown += 20; if (lastOut) render(lastOut, lastQ); });
  var qp = new URLSearchParams(location.search).get('q'); if (qp) box.value = qp;
  box.disabled = true;
  setTimeout(function () { window.__idleOk = true; }, 1500);
  load().catch(function () { status.textContent = 'דער אינדעקס האט זיך נישט געלאדט. פרוביר נאכאמאל.'; box.disabled = false; });
})();
