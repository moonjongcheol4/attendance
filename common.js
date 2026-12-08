(function (g) {
  'use strict';
  var AT = (g.AT = {});

  /* ---------- DOM helpers ---------- */
  AT.$ = function (id) { return document.getElementById(id); };

  AT.h = function h(tag, attrs) {
    var el = document.createElement(tag);
    var i, k, v;
    if (attrs && typeof attrs === 'object' && !(attrs instanceof Node) && !Array.isArray(attrs)) {
      for (k in attrs) {
        v = attrs[k];
        if (v === false || v == null) continue;
        if (k === 'class') el.className = v;
        else if (k === 'style') el.style.cssText = v;
        else if (k === 'text') el.textContent = v;
        else if (k.slice(0, 2) === 'on') el[k] = v;
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, v);
      }
      i = 2;
    } else { i = 1; }
    for (; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  };
  function add(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { add(el, x); }); return; }
    if (c instanceof Node) el.appendChild(c);
    else el.appendChild(document.createTextNode(String(c)));
  }

  var ICONS = {
    'circle': '<circle cx="12" cy="12" r="9"/>',
    'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>',
    'phone': '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    'message': '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    'user-x': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m17 8 5 5M22 8l-5 5"/>',
    'plus': '<path d="M12 5v14M5 12h14"/>',
    'pencil': '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>',
    'trash': '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    'menu': '<path d="M4 6h16M4 12h16M4 18h16"/>',
    'alert': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
    'lock': '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    'download': '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
    'upload': '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5M12 3v12"/>',
    'send': '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    'qr': '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v3M14 20h3M20 20h1"/>',
    'x': '<path d="M18 6 6 18M6 6l12 12"/>',
    'check': '<path d="M20 6 9 17l-5-5"/>',
    'camera': '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
    'copy': '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'
  };
  AT.icon = function (name, size) {
    var s = size || 18;
    var sp = document.createElement('span');
    sp.className = 'ic';
    sp.innerHTML = '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
    return sp;
  };

  /* ---------- phone numbers ---------- */
  AT.digits = function (v) { return String(v == null ? '' : v).replace(/\D/g, ''); };

  // 엑셀에서 숫자로 저장되어 앞의 0이 사라진 번호, +82 번호를 바로잡음
  AT.normPhone = function (v) {
    var raw = String(v == null ? '' : v).trim();
    var d = AT.digits(raw);
    if (!d) return '';
    if (/^\+\s*82/.test(raw) || (d.indexOf('82') === 0 && (d.length === 11 || d.length === 12) && d.charAt(2) !== '0')) {
      if (/^\+\s*82/.test(raw) || d.length >= 11) d = '0' + d.slice(2).replace(/^0/, '');
    }
    if (d.charAt(0) !== '0' && (d.length === 9 || d.length === 10)) d = '0' + d;
    return d;
  };

  // 'blank' | 'ok' | 'err'
  AT.phoneStatus = function (v) {
    var d = AT.digits(v);
    if (!d) return 'blank';
    if (d.indexOf('01') === 0) return /^01[016789]\d{7,8}$/.test(d) ? 'ok' : 'err';
    return /^0\d{8,10}$/.test(d) ? 'ok' : 'err';
  };

  AT.fmt = function (v) {
    var d = AT.digits(v);
    if (d.indexOf('02') === 0 && (d.length === 9 || d.length === 10)) return '02-' + d.slice(2, d.length - 4) + '-' + d.slice(-4);
    if (d.length === 11) return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
    if (d.length === 10) return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
    return String(v == null ? '' : v);
  };

  /* ---------- roster helpers ---------- */
  AT.fp = function (stu) {
    var hsh = 0x811c9dc5, str = '', i, j, c;
    for (i = 0; i < stu.length; i++) str += (i + 1) + '|' + stu[i].n + '|' + stu[i].name + '\n';
    for (j = 0; j < str.length; j++) {
      c = str.charCodeAt(j);
      hsh ^= c & 0xff; hsh = Math.imul(hsh, 0x01000193) >>> 0;
      hsh ^= c >>> 8; hsh = Math.imul(hsh, 0x01000193) >>> 0;
    }
    return hsh.toString(16) + '-' + stu.length;
  };

  AT.autoSplit = function (stu, G) {
    stu.forEach(function (s, i) { s.g = Math.floor(i * G / stu.length) + 1; });
  };

  AT.PRESETS = {
    d: ['출발', '도착', '점심 후', '귀교 탑승'],
    n: ['1일차 출발', '1일차 도착', '점심 후', '저녁 식사 후', '취침 점호', '2일차 기상', '아침 식사 후', '귀교 탑승'],
    c: ['첫 확인']
  };

  /* ---------- code pack / parse ---------- */
  var MAXS = 200, MAXNAME = 40, MAXCLS = 30, MAXR = 60, MAXRN = 20;
  function fail(m) { return new Error(m); }
  function str(v, max, def) {
    if (typeof v !== 'string') return def;
    v = v.replace(/[\u0000-\u001f\u007f]/g, '').trim();
    if (!v) return def;
    return v.length > max ? v.slice(0, max) : v;
  }
  function int(v, lo, hi, def) {
    v = typeof v === 'number' ? Math.floor(v) : parseInt(v, 10);
    if (isNaN(v) || v < lo || v > hi) return def;
    return v;
  }

  AT.packF = function (o) {
    return {
      v: 1, t: 'F', c: o.cls, u: o.useG ? 1 : 0, G: o.G, r: o.rounds,
      s: o.stu.map(function (s) { return [s.n, s.name, s.ph[0] || '', s.ph[1] || '', s.ph[2] || '', s.g || 0, s.abs ? 1 : 0]; })
    };
  };
  AT.packN = function (o) {
    return {
      v: 1, t: 'N', c: o.cls, u: o.useG ? 1 : 0, G: o.G, r: o.rounds, f: AT.fp(o.stu),
      s: o.stu.map(function (s) { return [s.n, s.name, s.g || 0, s.abs ? 1 : 0]; })
    };
  };
  AT.packR = function (o) {
    var out = [];
    o.rounds.forEach(function (r) {
      var list = [];
      o.stu.forEach(function (s, i) { if (!s.abs && s.c[r.id]) list.push(i + 1); });
      if (list.length) out.push([r.name, list]);
    });
    return { v: 1, t: 'R', f: AT.fp(o.stu), r: out };
  };

  AT.parse = function (o) {
    var i, row, t, G, useG, rounds, stu, seen, nm;
    if (!o || typeof o !== 'object' || o.v !== 1 || (o.t !== 'F' && o.t !== 'N' && o.t !== 'R')) throw fail('이 앱에서 만든 코드가 아니에요');
    if (o.t === 'R') {
      if (typeof o.f !== 'string' || !Array.isArray(o.r)) throw fail('결과 코드가 망가졌어요');
      var rr = [];
      o.r.slice(0, MAXR).forEach(function (r) {
        if (!Array.isArray(r) || typeof r[0] !== 'string' || !Array.isArray(r[1])) return;
        var list = [];
        r[1].forEach(function (x) { var n = int(x, 1, MAXS, 0); if (n) list.push(n); });
        rr.push([r[0].trim(), list]);
      });
      return { t: 'R', f: o.f, r: rr };
    }
    if (!Array.isArray(o.s) || !o.s.length) throw fail('학생 명단이 비어 있어요');
    if (o.s.length > MAXS) throw fail('학생이 ' + MAXS + '명보다 많아요');
    G = int(o.G, 2, 10, 3);
    useG = o.u === 1 || o.u === true;
    stu = [];
    for (i = 0; i < o.s.length; i++) {
      row = o.s[i];
      if (!Array.isArray(row)) throw fail('학생 정보가 망가졌어요');
      if (o.t === 'F') {
        nm = str(row[1], MAXNAME, '');
        if (!nm) throw fail((i + 1) + '번째 학생 이름이 비어 있어요');
        stu.push({
          n: int(row[0], 0, 9999, i + 1), name: nm,
          ph: [AT.digits(row[2]).slice(0, 15), AT.digits(row[3]).slice(0, 15), AT.digits(row[4]).slice(0, 15)],
          g: int(row[5], 0, G, 0), abs: row[6] === 1 || row[6] === true, c: {}, p: {}
        });
      } else {
        nm = str(row[1], MAXNAME, '');
        if (!nm) throw fail((i + 1) + '번째 학생 이름이 비어 있어요');
        stu.push({
          n: int(row[0], 0, 9999, i + 1), name: nm, ph: ['', '', ''],
          g: int(row[2], 0, G, 0), abs: row[3] === 1 || row[3] === true, c: {}, p: {}
        });
      }
    }
    rounds = [];
    seen = {};
    if (Array.isArray(o.r)) {
      o.r.slice(0, MAXR).forEach(function (x) {
        var n = str(x, MAXRN, '');
        if (n && !seen[n.toLowerCase()]) { seen[n.toLowerCase()] = 1; rounds.push(n); }
      });
    }
    if (!rounds.length) rounds = AT.PRESETS.d.slice();
    return { t: o.t, cls: str(o.c, MAXCLS, '우리 반'), G: G, useG: useG, rounds: rounds, stu: stu };
  };

  /* ---------- encode / decode (compression + base64url) ---------- */
  var PFX = 'ATT1';
  function b64u(bytes) {
    var s = '', i, CH = 0x8000;
    for (i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64u(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s), u = new Uint8Array(bin.length), i;
    for (i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function pipe(bytes, stream) {
    var w = stream.writable.getWriter();
    w.write(bytes).catch(function () {});
    w.close().catch(function () {});
    return new Response(stream.readable).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  AT.encode = function (obj) {
    var raw = new TextEncoder().encode(JSON.stringify(obj));
    var plain = PFX + 'p' + b64u(raw);
    if (typeof CompressionStream !== 'function') return Promise.resolve(plain);
    return pipe(raw, new CompressionStream('deflate-raw')).then(function (z) {
      return z.length < raw.length ? PFX + 'z' + b64u(z) : plain;
    }, function () { return plain; });
  };
  AT.decode = function (text) {
    var m = String(text || '').replace(/\s+/g, '').match(/ATT1([zp])([A-Za-z0-9_-]+)/);
    if (!m) return Promise.reject(fail('코드를 찾지 못했어요. ATT1로 시작하는 코드를 붙여넣어 주세요'));
    var bytes;
    try { bytes = unb64u(m[2]); } catch (e) { return Promise.reject(fail('코드가 중간에 잘렸거나 망가졌어요')); }
    function fin(u8) {
      try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(u8)); }
      catch (e) { throw fail('코드가 중간에 잘렸거나 망가졌어요'); }
    }
    if (m[1] === 'p') { try { return Promise.resolve(fin(bytes)); } catch (e) { return Promise.reject(e); } }
    if (typeof DecompressionStream !== 'function') return Promise.reject(fail('이 브라우저는 압축 코드를 읽지 못해요. 크롬이나 사파리를 최신으로 업데이트하세요'));
    return pipe(bytes, new DecompressionStream('deflate-raw')).then(fin, function () { throw fail('코드가 중간에 잘렸거나 망가졌어요'); });
  };

  /* ---------- clipboard ---------- */
  AT.copyText = function (text) {
    function fallback() {
      return new Promise(function (res) {
        var ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:0;top:0;opacity:0;';
        document.body.appendChild(ta);
        ta.select(); ta.setSelectionRange(0, text.length);
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e) {}
        ta.remove();
        res(ok);
      });
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, fallback);
    }
    return fallback();
  };

  /* ---------- QR ---------- */
  AT.qrCanvas = function (text) {
    if (typeof qrcode !== 'function') throw fail('QR 만들기 기능을 불러오지 못했어요');
    var q = qrcode(0, 'L');
    q.addData(text, 'Byte');
    q.make();
    var n = q.getModuleCount(), scale = 6, quiet = 4, size = (n + quiet * 2) * scale;
    var cv = document.createElement('canvas');
    cv.width = size; cv.height = size;
    var cx = cv.getContext('2d');
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, size, size);
    cx.fillStyle = '#000';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) cx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
    cv.setAttribute('aria-label', '명렬 QR 코드');
    return cv;
  };

  // QR 이미지 읽기 (사진, 캔버스)
  AT.readQRFromImageData = function (id) {
    if (typeof jsQR !== 'function') return null;
    var r = jsQR(id.data, id.width, id.height, { inversionAttempts: 'attemptBoth' });
    return r && r.data ? r.data : null;
  };
  AT.readQRFromFile = function (file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth, hh = img.naturalHeight, sc = Math.min(1, 1600 / Math.max(w, hh));
          var cv = document.createElement('canvas');
          cv.width = Math.max(1, Math.round(w * sc)); cv.height = Math.max(1, Math.round(hh * sc));
          var cx = cv.getContext('2d', { willReadFrequently: true });
          cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
          cx.drawImage(img, 0, 0, cv.width, cv.height);
          var out = AT.readQRFromImageData(cx.getImageData(0, 0, cv.width, cv.height));
          URL.revokeObjectURL(url);
          if (out) res(out); else rej(fail('사진에서 QR을 찾지 못했어요. 더 크고 선명하게 찍어 보세요'));
        } catch (e) { URL.revokeObjectURL(url); rej(fail('사진을 읽지 못했어요')); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(fail('사진을 읽지 못했어요')); };
      img.src = url;
    });
  };

  /* ---------- group editor (shared by app and roster page) ---------- */
  AT.groupEditor = function (host, state, onChange) {
    var h = AT.h;
    function changed() { if (onChange) onChange(); }
    function render() {
      host.textContent = '';
      var bOn = h('button', { class: 'sm' + (state.useG ? ' on' : ''), onclick: function () {
        state.useG = true;
        if (state.stu.every(function (s) { return !s.g; })) AT.autoSplit(state.stu, state.G);
        changed(); render();
      } }, '사용');
      var bOff = h('button', { class: 'sm' + (!state.useG ? ' on' : ''), onclick: function () { state.useG = false; changed(); render(); } }, '사용 안 함');
      host.appendChild(h('div', { class: 'row' }, h('span', { class: 'lbl', text: '모둠' }), bOn, bOff));
      if (!state.useG) {
        host.appendChild(h('div', { class: 'muted', style: 'margin-top:6px', text: '모둠 없이 전체 명단 하나로 써요. 건너뛰어도 돼요.' }));
        return;
      }
      var sel = h('select', { 'aria-label': '모둠 수' });
      for (var k = 2; k <= 10; k++) sel.appendChild(h('option', { value: String(k), text: k + '모둠' }));
      sel.value = String(state.G);
      sel.onchange = function () { state.G = parseInt(sel.value, 10); AT.autoSplit(state.stu, state.G); changed(); render(); };
      host.appendChild(h('div', { class: 'row', style: 'margin-top:8px' },
        h('span', { class: 'lbl', text: '모둠 수' }), sel,
        h('button', { class: 'sm', onclick: function () { AT.autoSplit(state.stu, state.G); changed(); render(); } }, '번호순 자동 나누기')));
      var tab = h('div', { class: 'gtab' });
      state.stu.forEach(function (s) {
        var ss = h('select', { 'aria-label': s.name + ' 모둠' });
        ss.appendChild(h('option', { value: '0', text: '미정' }));
        for (var j = 1; j <= state.G; j++) ss.appendChild(h('option', { value: String(j), text: j + '모둠' }));
        ss.value = String(s.g || 0);
        ss.onchange = function () { s.g = parseInt(ss.value, 10); changed(); };
        tab.appendChild(h('div', { class: 'grow' }, h('span', { class: 'gn', text: s.n }), h('span', { class: 'gm', text: s.name }), ss));
      });
      host.appendChild(tab);
    }
    render();
    return render;
  };
})(window);
