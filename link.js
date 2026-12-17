/* 우체통: 폰(오늘 출결)과 컴퓨터(한결 메모장)를 잇는다. 컴퓨터는 두 대까지, 컴퓨터마다 열쇠와 통이 따로다.
   컴퓨터끼리는 서로 모른다. 한 컴퓨터에서 '나이스에 넣음'을 누르면 폰이 받아서 다른 컴퓨터에 전한다.
   열쇠는 한결에 뜬 QR로만 건네고, 폰과 그 컴퓨터에만 있다. 우체통에는 잠근 글만 잠깐 머문다.
   보내는 것: 번호, 구분, 날짜, 시간, 교시, (반이 여러 개일 때만) 반 이름, 명렬이 언제 것인지. 학생 이름·사유·메모는 보내지 않는다. */
(function () {
  'use strict';
  var KEY = 'attapp.link.v1', MAX = 2, LS = [], keys = {}, busy = false, again = false, timer = null, hooks = null;
  var HOST = /^[a-z0-9-]+\.(firebaseio\.com|[a-z0-9-]+\.firebasedatabase\.app)$/;

  function b64(u8) { return btoa(String.fromCharCode.apply(null, u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function un64(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; var b = atob(s), u = new Uint8Array(b.length), i; for (i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function utf(s) { return new TextEncoder().encode(s); }
  function join() { var n = 0, i, p = 0, a = arguments; for (i = 0; i < a.length; i++) n += a[i].length; var u = new Uint8Array(n); for (i = 0; i < a.length; i++) { u.set(a[i], p); p += a[i].length; } return u; }
  function hmacKey(raw) { return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']); }
  function sign(k, data) { return crypto.subtle.sign('HMAC', k, data).then(function (x) { return new Uint8Array(x); }); }

  function open(secret) {
    return hmacKey(un64(secret)).then(function (k) {
      return Promise.all(['enc', 'mac', 'to-pc', 'to-phone'].map(function (n) { return sign(k, utf(n)); }));
    }).then(function (r) {
      return Promise.all([crypto.subtle.importKey('raw', r[0], 'AES-CBC', false, ['encrypt', 'decrypt']), hmacKey(r[1])])
        .then(function (k) { return { enc: k[0], mac: k[1], pc: b64(r[2]), phone: b64(r[3]) }; });
    });
  }
  // 잠근 글 = iv(16) + AES-CBC + HMAC-SHA256(통 이름 + iv + 글)
  function seal(k, box, obj) {
    var iv = crypto.getRandomValues(new Uint8Array(16)), ct;
    return crypto.subtle.encrypt({ name: 'AES-CBC', iv: iv }, k.enc, utf(JSON.stringify(obj))).then(function (c) { ct = new Uint8Array(c); return sign(k.mac, join(utf(box), iv, ct)); })
      .then(function (m) { return b64(join(iv, ct, m)); });
  }
  function unseal(k, box, text) {
    var u = un64(text), iv = u.slice(0, 16), ct = u.slice(16, u.length - 32), m = u.slice(u.length - 32);
    return crypto.subtle.verify('HMAC', k.mac, m, join(utf(box), iv, ct)).then(function (ok) {
      if (!ok) throw new Error('mac');
      return crypto.subtle.decrypt({ name: 'AES-CBC', iv: iv }, k.enc, ct);
    }).then(function (p) { return JSON.parse(new TextDecoder().decode(p)); });
  }

  function url(L, box, msg) { return 'https://' + L.host + '/box/' + box + (msg ? '/' + msg : '') + '.json'; }
  function call(L, method, box, msg, body, extra) {
    var c = new AbortController(), t = setTimeout(function () { c.abort(); }, 12000);
    return fetch(url(L, box, msg) + (extra || ''), { method: method, body: body, signal: c.signal, cache: 'no-store', credentials: 'omit', keepalive: method === 'PUT' })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (j) { clearTimeout(t); return j; }, function (e) { clearTimeout(t); throw e; });
  }
  function store() {
    try { if (LS.length) localStorage.setItem(KEY, JSON.stringify({ v: 2, a: LS })); else localStorage.removeItem(KEY); return true; } catch (e) { return false; }
  }
  // 예전 모양(컴퓨터 한 대)도 읽는다
  function load() {
    var o = null, seen = {};
    try { o = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    return (o && Array.isArray(o.a) ? o.a : [o]).filter(function (x) {
      if (!x || !/^[\w-]{43}$/.test(x.k) || !HOST.test(x.host) || seen[x.k]) return false;
      seen[x.k] = 1; x.q = x.q && typeof x.q === 'object' ? x.q : {}; return true;
    }).slice(0, MAX).map(function (x, i) { x.name = String(x.name || '컴퓨터 ' + (i + 1)).slice(0, 12); return x; });
  }
  function live(L) { return LS.indexOf(L) >= 0; }
  function find(k) { return LS.filter(function (x) { return x.k === k; })[0] || null; }
  function open1(L) { return keys[L.k] ? Promise.resolve(keys[L.k]) : open(L.k).then(function (k) { return (keys[L.k] = k); }); }
  function read(text) { var m = String(text).match(/HGL1\.([\w-]{43})\.([a-z0-9.-]+)/); return m && HOST.test(m[2]) ? { k: m[1], host: m[2] } : null; }
  // 끊은 통에 남은 글은 이제 아무도 안 읽으므로 비운다
  function drop(L) {
    LS.splice(LS.indexOf(L), 1);
    open1(L).then(function (k) { delete keys[L.k]; return call(L, 'DELETE', k.pc); }).catch(function () {});
  }

  // 컴퓨터 한 대와 주고받는다
  function one(L) {
    return open1(L).then(function (k) {
      function next() {
        if (!live(L)) return null;
        var id = Object.keys(L.q)[0];
        if (!id) return null;
        var u = L.q[id], msg = id === '_hello' ? { v: 1, h: 1, u: u, r: L.r || 0 } : hooks.message(id, u);
        return seal(k, k.pc, msg).then(function (s) { return call(L, 'PUT', k.pc, id + '_' + u.toString(36), JSON.stringify(s)); })
          .then(function () { if (!live(L)) return null; if (L.q[id] === u) delete L.q[id]; store(); return next(); });
      }
      return Promise.resolve(next()).then(function () { return live(L) ? call(L, 'GET', k.phone) : null; }).then(function (all) {
        if (!all || !live(L)) return;
        var ids = Object.keys(all), list = [];
        return Promise.all(ids.map(function (id) { return unseal(k, k.phone, all[id]).then(function (m) { list.push(m); }, function () {}); })).then(function () {
          if (!live(L)) return;
          var bye = list.some(function (m) { return m.b; });
          hooks.receive(list.filter(function (m) { return m.i; }), L.k);
          return Promise.all(ids.map(function (id) { return call(L, 'DELETE', k.phone, id); })).then(function () { if (bye && live(L)) { drop(L); store(); hooks.bye(L.name); } });
        });
      });
    }).then(function () { if (live(L)) { L.ok = Date.now(); store(); } return true; }, function () { return false; });
  }
  function run() {
    if (!LS.length) return Promise.resolve(false);
    if (busy) { again = true; return Promise.resolve(false); }
    busy = true; again = false;
    return Promise.all(LS.slice().map(one)).then(function (oks) {
      var ok = oks.every(Boolean);
      busy = false;
      if (hooks) hooks.changed(ok);
      if (again) kick();
      return ok;
    });
  }
  function kick(ms) { clearTimeout(timer); timer = setTimeout(run, ms == null ? 300 : ms); }

  AT.link = {
    KEY: KEY,
    start: function (h) {
      hooks = h; LS = load();
      if (LS.length) kick(0);
      window.addEventListener('online', function () { if (LS.length) kick(0); });
      document.addEventListener('visibilitychange', function () { if (!document.hidden && LS.length) kick(0); });
      setInterval(function () { if (LS.length && !document.hidden) kick(0); }, 60000);
    },
    get on() { return LS.length > 0; },
    get full() { return LS.length >= MAX; },
    get list() { return LS.map(function (L) { return { k: L.k, name: L.name, waiting: Object.keys(L.q).length, ok: L.ok || 0, rev: L.r || 0 }; }); },
    // 아직 못 보낸 기록 수 (두 컴퓨터에 똑같이 보낼 것은 한 건으로 센다)
    get waiting() { var m = {}; LS.forEach(function (L) { Object.keys(L.q).forEach(function (id) { m[id] = 1; }); }); return Object.keys(m).length; },
    is: function (text) { return /HGL1\.[\w-]{43}\./.test(String(text)); },
    same: function (text) { var m = read(text); return !!(m && find(m.k)); },
    // 한결 QR 글: 앱주소#HGL1.열쇠.우체통주소. instead: 이 컴퓨터 대신 잇는다 (두 대가 꽉 찼을 때)
    join: function (text, instead) {
      var m = read(text), old = instead && find(instead), n = 1;
      if (!m || (LS.length >= MAX && !old && !find(m.k))) return false;
      if (find(m.k)) return true;
      if (old) drop(old);
      while (LS.some(function (L) { return L.name === '컴퓨터 ' + n; })) n++;
      LS.push({ k: m.k, host: m.host, name: old ? old.name : '컴퓨터 ' + n, q: { _hello: Date.now() }, ok: 0, r: 0 });
      return store();
    },
    rename: function (k, name) { var L = find(k); name = String(name).trim().slice(0, 12); if (L && name) { L.name = name; store(); } },
    // 이 폰의 명렬이 컴퓨터의 어느 때 명렬인지 알린다 (숫자뿐, 이름은 안 보낸다).
    // text: 방금 찍은 컴퓨터. changed: 폰 명렬이 달라졌으면 다른 컴퓨터에는 '다르다'(0)고 알린다
    roster: function (rev, text, changed) {
      var m = text && read(text), hit = false;
      LS.forEach(function (L) {
        var v = m && L.k === m.k ? rev : !m || changed ? 0 : L.r || 0;
        if ((L.r || 0) !== v) { L.r = v; L.q._hello = Date.now(); hit = true; }
      });
      if (hit) { store(); kick(); }
    },
    // except: 이 소식을 보내온 컴퓨터에는 되돌려 보내지 않는다
    mark: function (id, u, except) { if (!LS.length) return; LS.forEach(function (L) { if (L.k !== except) L.q[id] = u; }); store(); kick(); },
    off: function (k) { LS.slice().forEach(function (L) { if (!k || L.k === k) drop(L); }); store(); },
    sync: run,
    // 보냈지만 컴퓨터가 아직 꺼내 가지 않은 수 (모르면 -1)
    unread: function (k) {
      var L = find(k);
      return !L ? Promise.resolve(-1) : open1(L).then(function (x) { return call(L, 'GET', x.pc, '', undefined, '?shallow=true'); })
        .then(function (o) { return o ? Object.keys(o).length : 0; }, function () { return -1; });
    },
    _t: { open: open, seal: seal, unseal: unseal }
  };
})();
