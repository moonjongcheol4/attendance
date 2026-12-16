/* 오늘 출결: 지각·조퇴·결과·결석을 바로 적고, 오후에 모아 보고 나이스에 옮긴다.
   우리 반 명렬(번호·이름·연락처)의 원본이 여기 있다. 체험학습(app.js)은 이 명렬을 그대로 쓴다. */
(function () {
  'use strict';
  var h = AT.h, icon = AT.icon;
  var KEY = 'attapp.daily.v1';
  var TYPES = [['late', '지각'], ['early', '조퇴'], ['skip', '결과'], ['abs', '결석']];
  var WHY = ['질병', '출석인정', '미인정', '기타'];
  var DAYS = '일월화수목금토';
  var app, D = null, warned = false;
  var V = { date: null, month: null };     // date가 null이면 늘 오늘을 본다 (자정이 지나도)

  /* ---------- 저장 ---------- */
  function txt(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max); }
  function phones(p) { return [0, 1, 2].map(function (k) { return Array.isArray(p) ? AT.digits(p[k]).slice(0, 15) : ''; }); }
  function clean(o) {
    var d = { v: 1, pin: '', tab: '', cur: '', cls: [], rec: [] }, seen = {};
    if (!o || typeof o !== 'object') return d;
    d.pin = typeof o.pin === 'string' ? o.pin : '';
    d.tab = o.tab === 'day' || o.tab === 'trip' ? o.tab : '';
    (Array.isArray(o.cls) ? o.cls : []).forEach(function (c) {
      if (!c || !c.id || seen['c' + c.id] || !Array.isArray(c.stu)) return;
      var stu = c.stu.filter(function (s) { return s && txt(s.name, 40); }).slice(0, 200)
        .map(function (s, i) { return { n: s.n > 0 && s.n < 10000 ? Math.floor(s.n) : i + 1, name: txt(s.name, 40), ph: phones(s.ph) }; });
      if (!stu.length) return;
      seen['c' + c.id] = 1;
      d.cls.push({ id: String(c.id), name: txt(c.name, 20) || '우리 반', stu: stu });
    });
    (Array.isArray(o.rec) ? o.rec : []).forEach(function (r) {
      if (!r || !r.id || seen['r' + r.id] || !seen['c' + r.c] || !/^\d{4}-\d\d-\d\d$/.test(r.d) || !label(r.t) || !txt(r.name, 40)) return;
      seen['r' + r.id] = 1;
      d.rec.push({
        id: String(r.id), c: String(r.c), d: r.d, n: +r.n || 0, name: txt(r.name, 40), t: r.t,
        at: /^\d\d:\d\d$/.test(r.at) ? r.at : '', why: WHY.indexOf(r.why) >= 0 ? r.why : '',
        per: (Array.isArray(r.per) ? r.per : []).filter(function (x) { return x >= 1 && x <= 9; }), memo: txt(r.memo, 100), done: !!r.done, u: +r.u || 0
      });
    });
    d.cur = d.cls.some(function (c) { return c.id === o.cur; }) ? o.cur : (d.cls[0] ? d.cls[0].id : '');
    return d;
  }
  function load() { try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return clean(null); } }
  /* ---------- 한결(컴퓨터)과 주고받기 ---------- */
  var seen = {};   // 기록 id → 마지막으로 저장한 모습. 저장할 때 달라진 기록만 골라 보낸다
  function look(r) { return [r.c, r.d, r.n, r.t, r.at, r.per.join(), r.done].join('|'); }
  function remember() { seen = {}; D.rec.forEach(function (r) { seen[r.id] = look(r); }); }
  function changes() {
    var now = Date.now(), here = {}, out = [];
    D.rec.forEach(function (r) { here[r.id] = 1; if (seen[r.id] !== look(r)) { r.u = Math.max(now, (r.u || 0) + 1); out.push([r.id, r.u]); } });
    Object.keys(seen).forEach(function (id) { if (!here[id]) out.push([id, now]); });
    return out;
  }
  function message(id, u) {
    var r = D.rec.filter(function (x) { return x.id === id; })[0];
    if (!r) return { v: 1, i: id, u: u, x: 1 };
    var c = D.cls.length > 1 ? D.cls.filter(function (x) { return x.id === r.c; })[0] : null;
    return { v: 1, i: id, u: u, d: r.d, n: r.n, t: r.t, at: r.at, p: r.per, c: c ? c.name : '', k: r.done ? 1 : 0 };
  }
  // 컴퓨터에서 '나이스에 넣음'을 누르거나 풀면 폰에도 똑같이
  function receive(list, bye) {
    if (bye) setTimeout(function () { if (app.idle()) app.render(); app.toast('한결에서 잇기를 끊었어요. 다시 쓰려면 설정에서 QR을 찍어 주세요', 'bad'); }, 600);
    var hit = false;
    list.sort(function (a, b) { return a.u - b.u; }).forEach(function (m) {
      var r = D.rec.filter(function (x) { return x.id === m.i; })[0];
      if (!r || !(m.u > (r.u || 0))) return;
      r.done = !!m.k; r.u = m.u; seen[r.id] = look(r); hit = true;
    });
    if (hit) { save(); if (app.idle()) app.render(); }
  }
  function linked() { D.rec.forEach(function (r) { if (!r.done) { r.u = Math.max(Date.now(), (r.u || 0) + 1); AT.link.mark(r.id, r.u); } }); save(); }
  function openLink() {
    app.openSheet('컴퓨터 메모장과 잇기', function build(b) {
      b.textContent = '';
      var msg = h('div', { class: 'msg', role: 'status' });
      if (!AT.link.on && !app.phone()) {
        b.appendChild(h('p', { style: 'margin:0', text: '이건 폰에서 하는 일이에요. 컴퓨터의 한결에서 [담임 도구] → [출석]을 누르고, 화면에 뜬 QR을 폰 카메라로 찍어 주세요.' }));
        return;
      }
      if (!AT.link.on) {
        var cam = h('div'), file = h('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: function () { var f = file.files && file.files[0]; file.value = ''; if (f) AT.readQRFromFile(f).then(got, function (e) { msg.className = 'msg bad'; msg.textContent = e.message; }); } });
        function got(t) {
          if (/ATT1/.test(t)) { app.closeSheet(); app.toast('이건 명렬 QR이에요. 명렬 넣기로 넘어갈게요'); app.openImport(t, true); return; }
          if (!AT.link.join(t)) { msg.className = 'msg bad'; msg.textContent = '잇기 QR이 아니에요. 한결의 [담임 도구] → [출석]에 뜬 QR을 찍어 주세요'; return; }
          linked(); msg.className = 'msg'; msg.textContent = '잇는 중이에요…';
          AT.link.sync().then(function (ok) { build(b); app.render(); app.toast(ok ? '컴퓨터와 이어졌어요!' : '인터넷이 되면 저절로 보내요', ok ? '' : 'bad'); });
        }
        b.appendChild(h('ol', { style: 'margin:0 0 12px;padding-left:20px;line-height:1.8' }, h('li', { text: '컴퓨터 한결에서 [담임 도구] → [출석]을 눌러요.' }), h('li', { text: '화면에 뜬 잇기 QR을 아래 단추로 찍어요.' })));
        b.appendChild(h('div', { class: 'row' }, h('button', { class: 'pri', onclick: function () { msg.textContent = ''; app.startScan(cam, got, msg); } }, icon('camera'), 'QR 찍기'), h('button', { onclick: function () { file.click(); } }, icon('qr'), '사진에서 읽기'), file));
        b.appendChild(cam); b.appendChild(msg);
        b.appendChild(h('p', { class: 'muted', style: 'margin-top:12px', text: '번호와 구분, 날짜, 시간, 교시만 잠가서 보내요. 학생 이름과 사유, 메모는 이 폰에만 있어요.' }));
        return;
      }
      var w = AT.link.waiting, t = AT.link.lastOk, st = h('p', { style: 'margin:0 0 6px', text: w ? '아직 못 보낸 기록이 ' + w + '건 있어요. 인터넷이 되면 저절로 보내요.' : '컴퓨터와 이어져 있어요.' });
      b.appendChild(st);
      if (t) { var d = new Date(t); b.appendChild(h('p', { class: 'muted', style: 'margin:0 0 6px', text: '마지막으로 주고받은 때: ' + dayText(iso(d), true) + ' ' + timeText(two(d.getHours()) + ':' + two(d.getMinutes())) })); }
      AT.link.unread().then(function (n) { if (n > 0) { msg.className = 'msg warn'; msg.textContent = '컴퓨터가 아직 안 가져간 기록이 ' + n + '건 있어요. 한결을 켜면 가져가요.'; } });
      b.appendChild(msg);
      var arm = false, off = h('button', { class: 'sm', onclick: function () { if (!arm) { arm = true; off.className = 'sm bad'; off.textContent = '한 번 더 누르면 끊기'; return; } AT.link.off(); build(b); app.render(); app.toast('잇기를 끊었어요. 기록은 그대로 있어요'); } }, '잇기 끊기');
      b.appendChild(h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { class: 'sm pri', onclick: function () { AT.link.sync().then(function (ok) { build(b); app.render(); app.toast(ok ? '지금 맞췄어요' : '아직 이어지지 않아요. 인터넷을 확인해 주세요', ok ? '' : 'bad'); }); } }, '지금 맞추기'), off));
    });
  }
  // 폰 카메라로 한결 QR을 찍어서 앱이 열렸을 때
  function askLink(text) {
    if (AT.link.same(text)) { app.toast('이미 이 컴퓨터와 이어져 있어요'); return; }
    app.openSheet('컴퓨터 메모장과 잇기', function (b) {
      b.appendChild(h('p', { style: 'margin:0 0 8px', text: '잇기 QR을 찍었어요. 방금 찍은 컴퓨터와 이을까요? 이어 두면 [오늘 출결]에 적은 것이 컴퓨터 메모장에 저절로 올라가요.' + (cls() ? '' : ' 명렬은 다음 화면에서 따로 넣어요.') }));
      b.appendChild(h('p', { class: 'muted', style: 'margin:0 0 12px', text: '번호와 구분, 날짜, 시간, 교시만 잠가서 보내요. 학생 이름과 사유, 연락처는 이 폰에만 있어요.' }));
      if (/iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone) b.appendChild(h('p', { class: 'msg warn', style: 'margin:0 0 12px', text: '아이폰은 홈 화면에 넣은 앱과 여기가 따로예요. 홈 화면 앱을 쓰고 있다면 그 앱의 설정 → [컴퓨터 메모장과 잇기]에서 찍어 주세요.' }));
      b.appendChild(h('div', { class: 'row' }, h('button', { class: 'pri', onclick: function () {
        if (!AT.link.join(text)) { app.toast('QR이 망가졌어요. 다시 찍어 주세요', 'bad'); return; }
        linked(); app.closeSheet(); app.render();
        AT.link.sync().then(function (ok) { app.toast((ok ? '컴퓨터와 이어졌어요!' : '인터넷이 되면 저절로 이어져요.') + (cls() ? '' : ' 이제 명렬을 넣어 주세요'), ok ? '' : 'bad'); });
      } }, '잇기'), h('button', { onclick: app.closeSheet }, '앱만 쓰기')));
    });
  }
  function save() {
    var ch = changes();
    var done = write();
    remember();
    ch.forEach(function (c) { AT.link.mark(c[0], c[1]); });
    return done;
  }
  function write() {
    try { localStorage.setItem(KEY, JSON.stringify(D)); return true; }
    catch (e) { if (!warned) { warned = true; app.toast('저장 공간이 막혀 있어요. 이 화면을 닫으면 기록이 사라질 수 있어요', 'bad'); } return false; }
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  /* ---------- 날짜와 글 ---------- */
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); }
  function parse(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function today() { return iso(new Date()); }
  function day() { return V.date || today(); }
  function setDay(s) { V.date = s === today() ? null : s; }
  function move(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
  function dayText(s, short) { var d = parse(s); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일' + (short ? '(' + DAYS[d.getDay()] + ')' : ' ' + DAYS[d.getDay()] + '요일'); }
  function timeText(t) { if (!t) return ''; var H = +t.slice(0, 2); return (H < 12 ? '오전 ' : '오후 ') + (H % 12 || 12) + t.slice(2); }
  function label(t) { for (var i = 0; i < TYPES.length; i++) if (TYPES[i][0] === t) return TYPES[i][1]; return ''; }
  function ro(t) { return label(t) + (t === 'late' || t === 'abs' ? '으로' : '로'); }
  function cls() { return D.cls.filter(function (c) { return c.id === D.cur; })[0] || null; }
  function recs(d, c) { return D.rec.filter(function (r) { return r.d === d && r.c === (c || D.cur); }); }
  function order(a, b) { return (a.done - b.done) || (a.n - b.n) || (a.at < b.at ? -1 : a.at > b.at ? 1 : 0); }
  function detail(r) {
    return [r.why, r.per.length ? r.per.join('·') + '교시' : '', r.memo].filter(Boolean).join(' · ');
  }
  function line(r) { var x = [timeText(r.at), detail(r)].filter(Boolean).join(', '); return r.n + '번 ' + r.name + ' ' + label(r.t) + (x ? ' (' + x + ')' : ''); }

  /* ---------- 명렬 읽기 ---------- */
  // 엑셀·한글 표에서 복사한 줄. 학년·반이 섞여 있어도 번호와 이름, 뒤에 있는 연락처(학생·보호자1·보호자2)를 찾는다.
  function readNames(text) {
    var out = [], used = {}, next = 1, at = null;
    function phone(v) { var d = AT.normPhone(v || ''); return d.length >= 9 ? d : ''; }
    text.split(/\n/).forEach(function (l) {
      var t = l.replace(/\r/g, ''), tab = /[\t,]/.test(t);
      if (!t.trim()) return;
      var c = (tab ? t.split(/[\t,]/) : t.trim().split(/\s+/)).map(function (x) { return x.trim(); }), k = -1, i;
      if (/이름|성명/.test(t)) {   // 머리글: 연락처가 몇째 칸인지 기억한다
        at = [/학생.*(연락|전화|휴대|번호|폰)|본인/, /(보호자|학부모|부모)\s*\(?1/, /(보호자|학부모|부모)\s*\(?2/].map(function (re) { for (var q = 0; q < c.length; q++) if (re.test(c[q])) return q; return -1; });
        if (at[0] < 0 && at[1] < 0 && at[2] < 0) at = null;
        return;
      }
      for (i = 0; i < c.length; i++) if (c[i] && !/^[\d\s.)번+-]+$/.test(c[i])) { k = i; break; }
      if (k < 0) {   // 번호만 적은 줄
        var f = c.filter(Boolean), only = parseInt(f[0], 10);
        if (f.length === 1 && only > 0 && only < 1000 && !used[only]) { used[only] = 1; next = only + 1; out.push({ n: only, name: only + '번', ph: ['', '', ''] }); }
        return;
      }
      var m = c[k].match(/^(\d{1,3})\s*[.)번]?\s*(.+)$/), prev = c.slice(0, k).filter(Boolean), n = m ? +m[1] : prev.length ? parseInt(prev[prev.length - 1], 10) : next;
      if (!n || n > 999) n = next;
      while (used[n]) n++;
      used[n] = 1; next = n + 1;
      var ph = tab && at ? at.map(function (q) { return q < 0 ? '' : phone(c[q]); }) : tab ? [1, 2, 3].map(function (q) { return phone(c[k + q]); }) : c.slice(k + 1).map(phone).filter(Boolean);
      out.push({ n: n, name: txt(m ? m[2] : c[k], 40), ph: phones(ph) });
    });
    return out.slice(0, 200).sort(function (a, b) { return a.n - b.n; });
  }
  // 명렬을 넣거나 바꾼다. fresh면 다른 반이므로 예전 명렬과 출결을 지우고 새로 시작한다
  function setClass(name, stu, fresh) {
    var c = fresh ? null : cls(), list = stu.map(function (s) { return { n: s.n, name: s.name, ph: phones(s.ph) }; });
    if (c) { c.name = txt(name, 20) || '우리 반'; c.stu = list; }
    else {
      c = { id: uid(), name: txt(name, 20) || '우리 반', stu: list };
      if (fresh) { D.cls = []; D.rec = []; }
      D.cls.push(c); D.cur = c.id;
    }
    save();
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  }

  /* ---------- 적기 ---------- */
  // 결석은 그날 다른 기록과 같이 있을 수 없다. 결석으로 적은 아이가 늦게 오면 그 기록을 지각으로 바꾼다.
  function put(s, t) {
    var d = day(), mine = recs(d).filter(function (r) { return r.n === s.n && r.name === s.name; });
    var now = new Date(), at = d === today() ? two(now.getHours()) + ':' + two(now.getMinutes()) : '';
    if (t !== 'skip' && mine.some(function (r) { return r.t === t; })) return s.name + ' 학생은 이미 ' + ro(t) + ' 적혀 있어요';
    var abs = mine.filter(function (r) { return r.t === 'abs'; })[0];
    if (t === 'abs' && mine.length) return '다른 기록이 있어요. 아래 기록을 지우고 결석을 넣어 주세요';
    if (abs) { abs.t = t; abs.at = at; abs.done = false; }
    else D.rec.push({ id: uid(), c: D.cur, d: d, n: s.n, name: s.name, t: t, at: at, why: '', per: [], memo: '', done: false });
    save(); app.closeSheet(); app.render();
    app.toast(s.n + '번 ' + s.name + (abs ? ' 결석을 ' + ro(t) + ' 바꿨어요' : ' ' + label(t)) + (at ? ' · ' + timeText(at) : ''));
    return '';
  }

  function openStudent(s) {
    app.openSheet(s.n + '번 ' + s.name, function (b) {
      var msg = h('div', { class: 'msg bad' });
      if (day() !== today()) b.appendChild(h('p', { class: 'msg warn', style: 'margin:0 0 8px', text: dayText(day()) + ' 출결로 적어요. 시간은 적은 뒤에 고칠 수 있어요.' }));
      b.appendChild(h('div', { class: 'dbig' }, TYPES.map(function (t) {
        return h('button', { class: 'k ' + t[0], onclick: function () { msg.textContent = put(s, t[0]); } }, t[1]);
      })));
      b.appendChild(msg);
      var mine = recs(day()).filter(function (r) { return r.n === s.n && r.name === s.name; }).sort(order);
      if (mine.length) {
        b.appendChild(h('div', { class: 'sec-t', style: 'margin-top:14px', text: '이미 적은 것 (누르면 고쳐요)' }));
        mine.forEach(function (r) { b.appendChild(h('button', { class: 'opt', onclick: function () { openRecord(r); } }, h('span', { text: label(r.t) }), h('span', { class: 'sub', text: [timeText(r.at), detail(r)].filter(Boolean).join(' · ') }))); });
      }
    });
  }

  function openRecord(r) {
    var arm = false;
    app.openSheet(r.n + '번 ' + r.name + ' · ' + dayText(r.d, true), function build(b) {
      b.textContent = '';
      function change() { save(); app.render(); build(b); }
      function chips(title, list, on, pick) {
        b.appendChild(h('div', { class: 'sec-t', style: 'margin-top:12px', text: title }));
        b.appendChild(h('div', { class: 'row' }, list.map(function (x) {
          return h('button', { class: 'sm' + (on(x[0]) ? ' on' : ''), 'aria-pressed': on(x[0]) ? 'true' : 'false', onclick: function () { pick(x[0]); change(); } }, x[1]);
        })));
      }
      chips('구분', TYPES, function (t) { return r.t === t; }, function (t) {
        var others = recs(r.d, r.c).filter(function (x) { return x !== r && x.n === r.n && x.name === r.name; });
        if (t === 'abs' && others.length) { app.toast('다른 기록이 있어서 결석으로 바꿀 수 없어요', 'bad'); return; }
        if (t !== 'skip' && others.some(function (x) { return x.t === t; })) { app.toast('이미 ' + label(t) + ' 기록이 있어요', 'bad'); return; }
        r.t = t; if (t !== 'skip') r.per = [];
      });
      chips('사유 (나중에 골라도 돼요)', WHY.map(function (w) { return [w, w]; }), function (w) { return r.why === w; }, function (w) { r.why = r.why === w ? '' : w; });
      if (r.t === 'skip') chips('몇 교시', [1, 2, 3, 4, 5, 6, 7].map(function (p) { return [p, p + '교시']; }), function (p) { return r.per.indexOf(p) >= 0; }, function (p) {
        var i = r.per.indexOf(p); if (i >= 0) r.per.splice(i, 1); else { r.per.push(p); r.per.sort(); }
      });
      b.appendChild(h('div', { class: 'sec-t', style: 'margin-top:12px', text: '시간' }));
      b.appendChild(h('div', { class: 'row' },
        h('input', { type: 'time', value: r.at, 'aria-label': '시간', class: 'dt', onchange: function () { r.at = this.value.slice(0, 5); save(); app.render(); } }),
        h('button', { class: 'sm', onclick: function () { r.at = ''; change(); } }, '시간 빼기')));
      b.appendChild(h('div', { class: 'sec-t', style: 'margin-top:12px', text: '메모' }));
      b.appendChild(h('input', { type: 'text', value: r.memo, maxlength: '100', placeholder: '예: 병원 들렀다 옴', 'aria-label': '메모', style: 'width:100%;min-height:44px', oninput: function () { r.memo = txt(this.value, 100); save(); }, onchange: function () { app.render(); } }));
      b.appendChild(h('div', { class: 'row', style: 'margin-top:16px;justify-content:space-between' },
        h('button', { class: arm ? 'bad' : '', onclick: function () {
          if (!arm) { arm = true; build(b); return; }
          D.rec = D.rec.filter(function (x) { return x !== r; }); save(); app.closeSheet(); app.render(); app.toast('기록을 지웠어요');
        } }, icon('trash', 16), arm ? '한 번 더 누르면 지우기' : '지우기'),
        h('button', { class: 'pri', onclick: function () { app.closeSheet(); app.render(); } }, '다 했어요')));
    });
  }

  /* ---------- 명렬 넣기 ---------- */
  function rosterForm(host, o) {
    var name = h('input', { type: 'text', maxlength: '20', value: o.name || '', placeholder: '예: 1학년 3반', 'aria-label': '반 이름', style: 'width:100%;min-height:44px' });
    var ta = h('textarea', { rows: '7', placeholder: '1\t강도윤\n2\t고서연\n3\t권민재', 'aria-label': '명렬', style: 'font-size:16px;word-break:normal' });
    ta.value = o.stu ? o.stu.map(function (s) { return [s.n, s.name].concat(s.ph.some(Boolean) ? s.ph : []).join('\t').replace(/\t+$/, ''); }).join('\n') : '';
    var msg = h('div', { class: 'msg' });
    ta.oninput = function () {
      var l = readNames(ta.value), p = l.filter(function (s) { return s.ph.some(Boolean); }).length;
      msg.className = 'msg ok'; msg.textContent = l.length ? l.length + '명을 읽었어요' + (p ? ' (연락처 있는 학생 ' + p + '명)' : '') : '';
    };
    host.appendChild(h('div', { class: 'sec-t', text: '반 이름' })); host.appendChild(name);
    host.appendChild(h('div', { class: 'sec-t', style: 'margin-top:12px', text: '번호와 이름 (한 줄에 한 명)' })); host.appendChild(ta);
    host.appendChild(h('div', { class: 'muted', style: 'margin-top:6px', text: '이름 뒤에 학생, 보호자1, 보호자2 전화번호까지 붙여넣으면 체험학습 때 바로 전화할 수 있어요. 번호는 없어도 돼요.' }));
    host.appendChild(msg);
    host.appendChild(h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { class: 'pri', onclick: function () {
      var stu = readNames(ta.value);
      if (!stu.length) { msg.className = 'msg bad'; msg.textContent = '이름을 한 명 이상 넣어 주세요'; return; }
      o.done(txt(name.value, 20) || '우리 반', stu);
    } }, o.button)));
  }
  function openRoster() {
    var c = cls();
    app.openSheet('명렬 고치기', function (b) {
      rosterForm(b, { name: c.name, stu: c.stu, button: '저장', done: function (nm, stu) {
        setClass(nm, stu); app.follow(); app.closeSheet(); app.render(); app.toast(nm + ' ' + stu.length + '명을 저장했어요');
      } });
    });
  }

  /* ---------- 모아 보기 ---------- */
  function copy(text) { AT.copyText(text).then(function (ok) { app.toast(ok ? '복사했어요' : '복사가 막혀 있어요', ok ? '' : 'bad'); }); }
  function openMonth() {
    var m = V.month || day().slice(0, 7);
    app.openSheet('한 달 모아 보기', function build(b) {
      b.textContent = '';
      var c = cls(), y = +m.slice(0, 4), mo = +m.slice(5);
      function go(n) { var d = new Date(y, mo - 1 + n, 1); m = V.month = iso(d).slice(0, 7); build(b); }
      b.appendChild(h('div', { class: 'row', style: 'justify-content:space-between' }, h('button', { class: 'sm', 'aria-label': '지난달', onclick: function () { go(-1); } }, '◀'), h('b', { style: 'font-family:var(--fh);font-weight:400;font-size:18px', text: y + '년 ' + mo + '월 · ' + c.name }), h('button', { class: 'sm', 'aria-label': '다음 달', onclick: function () { go(1); } }, '▶')));
      var by = {}, keys = [], left = 0;
      D.rec.filter(function (r) { return r.c === c.id && r.d.slice(0, 7) === m; }).sort(function (a, z) { return a.n - z.n || (a.d < z.d ? -1 : a.d > z.d ? 1 : 0); }).forEach(function (r) {
        var k = r.n + '|' + r.name; if (!by[k]) { by[k] = []; keys.push(k); } by[k].push(r); if (!r.done) left++;
      });
      if (!keys.length) { b.appendChild(h('p', { class: 'muted', style: 'text-align:center;padding:24px 0', text: '이달에 적은 출결이 없어요' })); return; }
      b.appendChild(h('div', { class: 'msg ' + (left ? 'warn' : 'ok'), style: 'margin:8px 0', text: left ? '나이스에 아직 안 넣은 기록이 ' + left + '건 있어요' : '모두 나이스에 넣었어요' }));
      var out = [c.name + ' ' + mo + '월 출결'];
      keys.forEach(function (k) {
        var l = by[k], sum = TYPES.map(function (t) { var n = l.filter(function (r) { return r.t === t[0]; }).length; return n ? t[1] + ' ' + n : ''; }).filter(Boolean).join(', ');
        var days = l.map(function (r) { return +r.d.slice(8) + '일 ' + (r.why ? r.why + ' ' : '') + label(r.t) + (r.per.length ? ' ' + r.per.join('·') + '교시' : ''); }).join(', ');
        out.push(l[0].n + '번 ' + l[0].name + ': ' + sum + ' (' + days + ')');
        b.appendChild(h('div', { class: 'dm' }, h('div', null, h('b', { text: l[0].n + '번 ' + l[0].name }), h('span', { text: sum })), h('div', { class: 'muted', text: days })));
      });
      b.appendChild(h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { onclick: function () { copy(out.join('\n')); } }, icon('copy'), '글로 복사')));
    });
  }

  /* ---------- 처음 켰을 때 ---------- */
  function renderFirst(root) {
    var card = h('div', { class: 'card' });
    root.appendChild(h('div', { style: 'max-width:560px;margin:0 auto;padding:calc(22px + var(--safe-t)) 14px 80px' },
      h('h1', { text: '우리 반 명렬을 넣어 주세요' }),
      h('p', { class: 'muted', style: 'margin:0 0 12px', text: '한 번만 넣으면 [오늘 출결]과 [체험학습]에서 같이 써요.' + (AT.link.on ? ' 컴퓨터와는 이미 이어져 있어요.' : '') }), card,
      h('div', { class: 'row' }, h('button', { class: 'sm', onclick: function () { app.openImport(); } }, icon('upload', 16), '명렬 코드나 QR로 넣기'), app.guideButton()),
      h('p', { class: 'muted', style: 'margin-top:14px', text: '엑셀로 있으면 컴퓨터로 이 앱 주소를 열고 [엑셀로 명렬 넣기]를 누르세요. 나온 명렬 QR을 폰 카메라로 찍으면 들어와요.' }),
      h('p', { class: 'muted', style: 'margin-top:8px', text: '명렬과 기록은 이 폰 안에만 저장돼요.' })));
    rosterForm(card, { button: '시작하기', done: function (nm, stu) { setClass(nm, stu); D.tab = 'day'; save(); app.follow(); app.render(); window.scrollTo(0, 0); app.toast(nm + ' ' + stu.length + '명으로 시작해요'); } });
  }

  function linkText() { var w = AT.link.waiting; return !AT.link.on ? '' : w ? '컴퓨터로 보낼 것 ' + w + '건 (인터넷이 되면 저절로 보내요)' : '컴퓨터와 이어져 있어요'; }

  function render(root, tabs) {
    var c = cls();
    AT.daily.shown = today();
    var d = day(), now = d === today(), list = recs(d).sort(order), by = {};
    list.forEach(function (r) { var k = r.n + '|' + r.name; (by[k] = by[k] || []).push(r); });
    var count = TYPES.map(function (t) { var n = list.filter(function (r) { return r.t === t[0]; }).length; return n ? t[1] + ' ' + n : ''; }).filter(Boolean).join(' · ');

    var pickDay = h('input', { type: 'date', value: d, 'aria-label': '날짜 고르기', onclick: function () { try { this.showPicker(); } catch (e) {} }, onchange: function () { if (this.value) { setDay(this.value); app.render(); } } });
    root.appendChild(h('header', { class: 'dh' }, tabs,
      h('div', { class: 'row', style: 'flex-wrap:nowrap;margin-top:8px' },
        h('div', { style: 'flex:1;min-width:0' }, h('div', { class: 'dpick' }, h('div', { class: 'dday', id: 'dday', text: dayText(d) }), pickDay), h('div', { class: 'muted', id: 'dsum', text: count || (now ? '아직 적은 출결이 없어요' : '적은 출결이 없어요') })),
        h('button', { class: 'sm', 'aria-label': '전날', onclick: function () { setDay(move(d, -1)); app.render(); } }, '◀'),
        now ? null : h('button', { class: 'sm on', onclick: function () { V.date = null; app.render(); } }, '오늘'),
        h('button', { class: 'sm', 'aria-label': '다음 날', onclick: function () { setDay(move(d, 1)); app.render(); } }, '▶'),
        h('button', { class: 'ibtn', 'aria-label': '설정', onclick: app.openSettings }, icon('menu', 24))),
      D.cls.length > 1 ? h('div', { class: 'chips', style: 'display:flex;gap:6px;overflow-x:auto;padding:8px 0 2px' }, D.cls.map(function (x) {
        return h('button', { class: 'sm' + (x.id === D.cur ? ' on' : ''), style: 'flex-shrink:0', onclick: function () { D.cur = x.id; save(); app.follow(); app.render(); } }, x.name);
      })) : null));

    var main = h('div', { style: 'max-width:560px;margin:0 auto;padding:10px 14px calc(80px + var(--safe-b))' });
    root.appendChild(main);

    // 다른 날에 적고 아직 나이스에 안 넣은 것 (모든 반)
    var late = {}, keys = [];
    D.rec.forEach(function (r) { if (!r.done && r.d < today() && !(r.d === d && r.c === c.id)) { var k = r.d + '|' + r.c; if (!late[k]) { late[k] = 0; keys.push(k); } late[k]++; } });
    if (keys.length) main.appendChild(h('div', { class: 'dleft' }, h('div', { text: '나이스에 아직 안 넣은 날이 있어요' }), h('div', { class: 'row', style: 'margin-top:6px' }, keys.sort().map(function (k) {
      var p = k.split('|'), x = D.cls.filter(function (y) { return y.id === p[1]; })[0];
      return h('button', { class: 'sm', onclick: function () { var moved = D.cur !== p[1]; D.cur = p[1]; setDay(p[0]); save(); if (moved) app.follow(); app.render(); window.scrollTo(0, 0); } }, dayText(p[0], true) + (D.cls.length > 1 && x ? ' ' + x.name : '') + ' ' + late[k] + '건');
    }))));

    main.appendChild(h('div', { class: 'dnames' }, c.stu.map(function (s) {
      var mine = by[s.n + '|' + s.name];
      return h('button', { class: mine ? 'k ' + mine[mine.length - 1].t : '', 'aria-label': s.n + '번 ' + s.name + (mine ? ' ' + mine.map(function (r) { return label(r.t); }).join(', ') : ''), onclick: function () { openStudent(s); } },
        h('small', { text: mine ? mine.map(function (r) { return label(r.t); }).join('·') : s.n }), h('span', { text: s.name }));
    })));

    main.appendChild(h('div', { class: 'row', style: 'margin:18px 0 8px' }, h('h2', { style: 'flex:1', text: (now ? '오늘 적은 학생' : '이날 적은 학생') + (list.length ? ' ' + list.length + '건' : '') }),
      h('button', { class: 'sm', onclick: openMonth }, '한 달 보기')));
    if (AT.link.on) main.appendChild(h('div', { class: 'muted', id: 'dlink', style: 'margin:-4px 0 8px', text: linkText() }));
    if (!list.length) { main.appendChild(h('div', { class: 'muted', style: 'padding:6px 0', text: '위에서 이름을 누르면 여기에 모여요.' })); }
    list.forEach(function (r) {
      main.appendChild(h('div', { class: 'dr' + (r.done ? ' done' : '') },
        h('button', { class: 'dc' + (r.done ? ' on' : ''), role: 'checkbox', 'aria-checked': r.done ? 'true' : 'false', 'aria-label': r.n + '번 ' + r.name + ' 나이스에 넣었어요', onclick: function () { r.done = !r.done; save(); app.render(); } }, icon(r.done ? 'check' : 'circle', 20)),
        h('button', { class: 'db', onclick: function () { openRecord(r); } },
          h('span', { class: 'tag ' + r.t, text: label(r.t) }),
          h('span', { class: 'dn' }, h('span', { text: r.n + '번 ' + r.name }), h('small', { text: [timeText(r.at), detail(r)].filter(Boolean).join(' · ') || '누르면 사유와 시간을 적어요' })))));
    });
    if (list.length) {
      var open = list.filter(function (r) { return !r.done; });
      main.appendChild(h('div', { class: 'muted', style: 'margin:4px 0 10px', text: open.length ? '나이스에 넣은 것은 왼쪽 동그라미를 눌러 주세요.' : '모두 나이스에 넣었어요.' }));
      main.appendChild(h('div', { class: 'row' },
        open.length > 1 ? h('button', { class: 'sm', onclick: function () { open.forEach(function (r) { r.done = true; }); save(); app.render(); app.toast(open.length + '건을 넣은 것으로 표시했어요'); } }, icon('check', 16), '모두 넣었어요') : null,
        h('button', { class: 'sm', onclick: function () { copy(c.name + ' ' + dayText(d) + ' 출결\n' + list.slice().sort(function (a, b) { return a.n - b.n; }).map(line).join('\n')); } }, icon('copy', 16), '글로 복사')));
    }
  }

  // 두 명렬에서 번호와 이름이 같은 학생의 비율
  function same(a, b) {
    var m = {}, k = 0;
    a.forEach(function (s) { m[s.n + '|' + s.name] = 1; });
    b.forEach(function (s) { if (m[s.n + '|' + s.name]) k++; });
    return k / Math.max(a.length, b.length, 1);
  }

  AT.daily = {
    start: function (a) { app = a; D = load(); remember(); },
    sync: function () { AT.link.start({ message: message, receive: receive, changed: function () { var e = AT.$('dlink'); if (e) e.textContent = linkText(); } }); },
    reload: function () { D = load(); remember(); },
    get data() { return D; },
    shown: '', today: today,
    save: save, render: render, KEY: KEY, view: V, readNames: readNames,
    cls: cls, setClass: setClass, openRoster: openRoster, openLink: openLink, askLink: askLink, renderFirst: renderFirst,
    wipe: function () { AT.link.off(); D = clean(null); remember(); V.date = null; try { localStorage.removeItem(KEY); } catch (e) {} },
    // 명렬과 기록을 지운다. 잠금과 컴퓨터 잇기는 그대로 둔다
    clear: function () { D.cls = []; D.rec = []; D.cur = ''; D.tab = ''; V.date = null; save(); },
    dropPhones: function () { D.cls.forEach(function (c) { c.stu.forEach(function (s) { s.ph = ['', '', '']; }); }); save(); },
    backup: function () { return AT.encode({ v: 1, t: 'D', cls: D.cls, rec: D.rec }).then(copy); },
    // 백업 되살리기: 같은 반이면 빠진 기록만 더한다. -1 망가짐, -2 다른 반
    restore: function (o) {
      var b = clean(o), n = 0, c = cls(), bc = b.cls.filter(function (x) { return x.id === b.cur; })[0];
      if (!bc) return -1;
      if (!c) { D.cls = b.cls; D.cur = b.cur; D.rec = b.rec; D.tab = 'day'; save(); return b.rec.length; }
      if (!b.cls.some(function (x) { return x.id === c.id; }) && same(c.stu, bc.stu) < .5) return -2;
      b.rec.forEach(function (r) { if (!D.rec.some(function (x) { return x.id === r.id; })) { if (!D.cls.some(function (x) { return x.id === r.c; })) r.c = c.id; D.rec.push(r); n++; } });
      D.tab = 'day'; save(); return n;
    },
    same: same
  };
})();
