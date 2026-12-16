/* 우체통: 폰(오늘 출결)과 컴퓨터(한결 메모장)를 잇는다.
   열쇠는 한결에 뜬 QR로만 건네고, 폰과 그 컴퓨터에만 있다. 우체통에는 잠근 글만 잠깐 머문다.
   보내는 것: 번호, 구분, 날짜, 시간, 교시, (반이 여러 개일 때만) 반 이름, 명렬이 언제 것인지. 학생 이름·사유·메모는 보내지 않는다. */
(function () {
  'use strict';
  var KEY = 'attapp.link.v1', L = null, keys = null, busy = false, again = false, timer = null, hooks = null;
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

  function url(box, msg) { return 'https://' + L.host + '/box/' + box + (msg ? '/' + msg : '') + '.json'; }
  function call(method, box, msg, body, extra) {
    var c = new AbortController(), t = setTimeout(function () { c.abort(); }, 12000);
    return fetch(url(box, msg) + (extra || ''), { method: method, body: body, signal: c.signal, cache: 'no-store', credentials: 'omit', keepalive: method === 'PUT' })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (j) { clearTimeout(t); return j; }, function (e) { clearTimeout(t); throw e; });
  }
  function store() { try { localStorage.setItem(KEY, JSON.stringify(L)); return true; } catch (e) { return false; } }
  function load() {
    try { var o = JSON.parse(localStorage.getItem(KEY)); if (o && /^[\w-]{43}$/.test(o.k) && HOST.test(o.host)) { o.q = o.q || {}; return o; } } catch (e) {}
    return null;
  }

  function run() {
    if (!L) return Promise.resolve(false);
    if (busy) { again = true; return Promise.resolve(false); }
    busy = true; again = false;
    var mine = L, ok = false;
    return (keys ? Promise.resolve(keys) : open(L.k).then(function (k) { if (L === mine) keys = k; return k; })).then(function (k) {
      function next() {
        if (L !== mine) return null;
        var id = Object.keys(L.q)[0];
        if (!id) return null;
        var u = L.q[id], msg = id === '_hello' ? { v: 1, h: 1, u: u, r: L.r || 0 } : hooks.message(id, u);
        return seal(k, k.pc, msg).then(function (s) { return call('PUT', k.pc, id + '_' + u.toString(36), JSON.stringify(s)); })
          .then(function () { if (L !== mine) return null; if (L.q[id] === u) delete L.q[id]; store(); return next(); });
      }
      return Promise.resolve(next()).then(function () { return L === mine ? call('GET', k.phone) : null; }).then(function (all) {
        if (!all || L !== mine) return;
        var ids = Object.keys(all), list = [];
        return Promise.all(ids.map(function (id) { return unseal(k, k.phone, all[id]).then(function (m) { list.push(m); }, function () {}); }))
          .then(function () { if (L !== mine) return; var bye = list.some(function (m) { return m.b; }); hooks.receive(list.filter(function (m) { return m.i; }), bye); return Promise.all(ids.map(function (id) { return call('DELETE', k.phone, id); })).then(function () { return bye ? call('DELETE', k.pc) : null; }).then(function () { if (bye && L === mine) AT.link.off(); }); });
      });
    }).then(function () { if (L === mine) { ok = true; L.ok = Date.now(); store(); } }, function () {}).then(function () {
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
      hooks = h; L = load();
      if (L) kick(0);
      window.addEventListener('online', function () { if (L) kick(0); });
      document.addEventListener('visibilitychange', function () { if (!document.hidden && L) kick(0); });
      setInterval(function () { if (L && !document.hidden) kick(0); }, 60000);
    },
    get on() { return !!L; },
    get waiting() { return L ? Object.keys(L.q).length : 0; },
    get lastOk() { return L ? L.ok || 0 : 0; },
    is: function (text) { return /HGL1\.[\w-]{43}\./.test(String(text)); },
    same: function (text) { var m = String(text).match(/HGL1\.([\w-]{43})\./); return !!(m && L && L.k === m[1]); },
    // 한결 QR 글: 앱주소#HGL1.열쇠.우체통주소 (폰 카메라로 찍으면 앱이 열린다)
    join: function (text) {
      var m = String(text).match(/HGL1\.([\w-]{43})\.([a-z0-9.-]+)/);
      if (!m || !HOST.test(m[2])) return false;
      // 예전에 이은 통에 남은 글은 이제 아무도 안 읽으므로 비운다
      if (L && L.k !== m[1]) { var was = L; open(was.k).then(function (k) { return fetch('https://' + was.host + '/box/' + k.pc + '.json', { method: 'DELETE', credentials: 'omit' }); }).catch(function () {}); }
      L = { k: m[1], host: m[2], q: { _hello: Date.now() }, ok: 0, r: 0 }; keys = null;
      return store();
    },
    // 이 폰의 명렬이 컴퓨터의 어느 때 명렬인지 알린다 (숫자뿐, 이름은 안 보낸다). 폰에서 명렬을 고치면 0
    get rev() { return L ? L.r || 0 : 0; },
    roster: function (rev) { if (!L || (L.r || 0) === rev) return; L.r = rev; L.q._hello = Date.now(); store(); kick(); },
    mark: function (id, u) { if (!L) return; L.q[id] = u; store(); kick(); },
    off: function () { L = null; keys = null; try { localStorage.removeItem(KEY); } catch (e) {} },
    sync: run,
    // 보냈지만 컴퓨터가 아직 꺼내 가지 않은 수 (모르면 -1)
    unread: function () {
      if (!L) return Promise.resolve(-1);
      return (keys ? Promise.resolve(keys) : open(L.k)).then(function (k) { return call('GET', k.pc, '', undefined, '?shallow=true'); })
        .then(function (o) { return o ? Object.keys(o).length : 0; }, function () { return -1; });
    },
    _t: { open: open, seal: seal, unseal: unseal }
  };
})();
