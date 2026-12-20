(function () {
  'use strict';
  var h = AT.h, icon = AT.icon;
  var KEY = 'attapp.v1', INBOX = 'attapp.inbox';
  var S = null;
  var U = { ed: null, edText: '', absMode: false, flt: 'all', delArm: false, locked: false, sheet: null, hiddenAt: 0, arm: '', two: false, here: false };
  var saveWarned = false, toastTimer = null, delTimer = null, scan = null, pendingInbox = null;

  /* ---------- storage ---------- */
  function normalizeState(o) {
    if (!o || o.v !== 1 || !Array.isArray(o.stu) || !o.stu.length || !Array.isArray(o.rounds) || !o.rounds.length) return null;
    o.mode = o.mode === 'checker' ? 'checker' : 'owner';
    o.px = o.px || {};
    o.chair = !!o.chair;
    o.pin = typeof o.pin === 'string' ? o.pin : '';
    o.G = o.G >= 2 && o.G <= 10 ? o.G : 3;
    o.useG = !!o.useG;
    o.stu = o.stu.filter(function (s) { return s && typeof s === 'object'; });
    if (!o.stu.length) return null;
    o.rounds = o.rounds.filter(function (r) { return r && typeof r === 'object' && typeof r.id === 'number'; });
    if (!o.rounds.length) return null;
    o.stu.forEach(function (s, i) {
      s.n = typeof s.n === 'number' ? s.n : i + 1;
      s.name = String(s.name == null ? '' : s.name);
      s.c = s.c || {}; s.p = s.p || {}; s.g = s.g || 0; s.abs = !!s.abs;
      s.ph = Array.isArray(s.ph) ? [0, 1, 2].map(function (k) { return String(s.ph[k] == null ? '' : s.ph[k]); }) : ['', '', ''];
    });
    o.cls = String(o.cls == null ? '' : o.cls);
    var maxId = 0;
    o.rounds.forEach(function (r) { if (r.id > maxId) maxId = r.id; });
    if (!(o.nid > maxId)) o.nid = maxId + 1;
    if (!o.rounds.some(function (r) { return r.id === o.cur; })) o.cur = o.rounds[0].id;
    return o;
  }
  function load() {
    try { var raw = localStorage.getItem(KEY); return raw ? normalizeState(JSON.parse(raw)) : null; } catch (e) { return null; }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e) { if (!saveWarned) { saveWarned = true; toast('저장 공간이 막혀 있어요. 이 화면을 닫으면 기록이 사라질 수 있어요', 'bad'); } }
  }
  function buildState(p, old) {
    var rounds = p.rounds.map(function (nm, i) { return { id: i + 1, name: nm }; });
    return {
      v: 1, mode: p.t === 'F' ? 'owner' : 'checker', cls: p.cls, fp: AT.fp(p.stu), stu: p.stu, G: p.G, useG: p.useG,
      rounds: rounds, nid: rounds.length + 1, cur: 1, chair: old ? old.chair : false, pin: '', px: {}
    };
  }

  /* ---------- 탭과 잠금 (오늘 출결과 같이 씀) ---------- */
  var DY = AT.daily;
  function pinOf() { return DY.data.pin; }
  function tab() { return DY.data.tab || 'day'; }
  // 교차 확인만 하는 폰(학급 회장 등)에는 오늘 출결 탭을 보이지 않는다
  function tabsOn() { return !S || S.mode === 'owner' || DY.data.cls.length > 0; }
  // 이 앱은 폰에서 쓴다. 컴퓨터로 열면 폰으로 여는 QR을 먼저 보여 준다
  function phone() { var u = navigator.userAgent; return /Android|iPhone|iPad|iPod|Mobile/i.test(u) || (navigator.maxTouchPoints > 1 && !/Windows/.test(u)); }
  function here(v) { try { if (v) sessionStorage.setItem('attapp.here', '1'); return !!sessionStorage.getItem('attapp.here'); } catch (e) { return U.here = U.here || v; } }
  function home() { return location.origin + location.pathname.replace(/[^\/]*$/, ''); }

  /* ---------- 우리 반 명렬 → 체험학습 ---------- */
  // 명렬은 daily.js에 한 벌만 있다. 체험학습은 그 명렬에 회차 체크와 모둠만 얹는다 (같은 학생의 체크는 그대로 둔다)
  function follow() {
    var c = DY.cls();
    if (!c || (S && S.mode === 'checker')) return;
    var old = S, by = {};
    if (old) old.stu.forEach(function (s) { by[s.n + '|' + s.name] = s; });
    var stu = c.stu.map(function (s) { var o = by[s.n + '|' + s.name] || {}; return { n: s.n, name: s.name, ph: s.ph.slice(), g: o.g || 0, abs: !!o.abs, c: o.c || {}, p: o.p || {} }; });
    S = buildState({ t: 'F', cls: c.name, stu: stu, G: old ? old.G : 3, useG: old ? old.useG : false, rounds: AT.PRESETS.d });
    if (old) { S.rounds = old.rounds; S.nid = old.nid; S.cur = old.cur; S.chair = old.chair; S.px = old.px; }
    save();
  }
  // 예전에는 명렬이 두 벌이었다. 한쪽만 있으면 같이 쓰고, 둘이 다르면 한 번만 물어본다
  function unite() {
    var c = DY.cls();
    if (!S || S.mode !== 'owner') { if (!S && c) follow(); return; }
    if (!c) { DY.setClass(S.cls, S.stu); return; }
    if (DY.same(c.stu, S.stu) < 1) { U.two = true; return; }
    var by = {};
    S.stu.forEach(function (s) { by[s.n + '|' + s.name] = s; });
    if (!c.stu.some(function (s) { return s.ph.some(Boolean); })) DY.setClass(c.name, c.stu.map(function (s) { return by[s.n + '|' + s.name]; }));
    follow();
  }
  function renderTwo(app) {
    var c = DY.cls();
    function pick(trip) { U.two = false; if (trip) DY.setClass(S.cls, S.stu); follow(); render(); toast('이제 명렬 하나로 같이 써요'); useInbox(); }
    function opt(name, stu, trip) { return h('button', { class: 'opt', onclick: function () { pick(trip); } }, h('span', { text: name + ' ' + stu.length + '명' }), h('span', { class: 'sub', text: stu.slice(0, 3).map(function (s) { return s.name; }).join(', ') + (stu.length > 3 ? '…' : '') })); }
    app.appendChild(h('div', { style: 'max-width:520px;margin:0 auto;padding:28px 16px' }, h('h1', { text: '명렬을 하나로 합칠게요' }),
      h('p', { class: 'muted', style: 'margin:0 0 14px', text: '이제 [오늘 출결]과 [체험학습]이 같은 명렬을 써요. 어느 쪽을 쓸까요? 적어 둔 오늘 출결 기록은 그대로 남아요.' }),
      opt(S.cls, S.stu, true), opt(c.name, c.stu, false)));
  }
  function renderPC(app) {
    var qr = AT.qrCanvas(home());
    qr.style.cssText = 'width:min(240px,70vw);border-radius:12px;border:1.5px solid var(--border2)';
    qr.setAttribute('aria-label', '출석 앱을 폰으로 여는 QR');
    app.appendChild(h('div', { style: 'max-width:560px;margin:0 auto;padding:36px 16px 60px' }, h('h1', { text: '출석 앱은 폰에서 써요' }),
      h('div', { class: 'card', style: 'text-align:center' }, h('p', { style: 'margin:0 0 10px', text: '폰 카메라로 찍으면 앱이 열려요.' }), qr,
        h('p', { class: 'muted', style: 'margin:10px 0 0', text: '한결을 쓰고 있다면 한결의 [담임 도구] → [출석]에 뜨는 QR을 찍으세요. 명렬이 들어가고 컴퓨터와도 이어져요.' })),
      h('div', { class: 'card' }, h('div', { class: 'sec-t', text: '한결이 없고 명렬이 엑셀로 있나요?' }), h('p', { class: 'muted', style: 'margin:0 0 10px', text: '여기서 올리면 폰으로 옮기는 QR을 만들어 줘요.' }), h('a', { href: 'roster.html', style: 'text-decoration:none' }, h('button', { class: 'pri' }, '엑셀로 명렬 넣기'))),
      h('button', { class: 'sm', onclick: function () { here(true); render(); } }, '이 컴퓨터에서 그냥 쓰기')));
  }
  function tabBar() {
    if (!tabsOn()) return null;
    return h('div', { class: 'tabs', role: 'tablist' }, [['day', '오늘 출결'], ['trip', '체험학습']].map(function (t) {
      return h('button', { role: 'tab', 'aria-selected': tab() === t[0] ? 'true' : 'false', onclick: function () { DY.data.tab = t[0]; DY.save(); U.ed = null; render(); window.scrollTo(0, 0); } }, t[1]);
    }));
  }
  function lockSection(host, again) {
    var pin = h('input', { type: 'password', inputmode: 'numeric', pattern: '[0-9]*', maxlength: '8', placeholder: '숫자 4~8자리', style: 'width:150px', 'aria-label': '새 비밀번호' });
    var pm = h('div', { class: 'msg' });
    host.appendChild(h('div', { class: 'muted', style: 'margin-bottom:6px', text: pinOf() ? '지금 잠금이 켜져 있어요. 앱을 열 때와 1분 넘게 떠났다 돌아올 때 비밀번호를 물어요.' : '설정하면 앱을 열 때 비밀번호를 물어요. 오늘 출결과 체험학습에 같이 걸려요.' }));
    host.appendChild(h('div', { class: 'row' }, pin,
      h('button', { class: 'sm pri', onclick: function () {
        var v = pin.value;
        if (!/^\d{4,8}$/.test(v)) { setMsg(pm, '숫자 4~8자리로 입력하세요', 'bad'); return; }
        hashPin(v).then(function (hs) { DY.data.pin = hs; if (DY.save()) { again(); toast('잠금을 설정했어요'); } });
      } }, pinOf() ? '비밀번호 바꾸기' : '잠금 설정'),
      pinOf() ? h('button', { class: 'sm', onclick: function () { DY.data.pin = ''; DY.save(); again(); toast('잠금을 껐어요'); } }, '잠금 끄기') : null));
    host.appendChild(pm);
  }

  /* ---------- small utils ---------- */
  function toast(msg, kind) {
    var t = AT.$('toast');
    t.textContent = msg;
    t.className = 'toast show' + (kind === 'bad' ? ' bad' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = 'toast'; }, 3200);
  }
  function setMsg(el, text, kind) { if (!el) return; el.textContent = text; el.className = 'msg ' + (kind || ''); }
  function curRound() { return S.rounds.filter(function (r) { return r.id === S.cur; })[0] || S.rounds[0]; }
  function normName(s) { return String(s).replace(/\s+/g, '').toLowerCase(); }
  function hashPin(pin) {
    try {
      if (window.crypto && crypto.subtle) {
        return crypto.subtle.digest('SHA-256', new TextEncoder().encode('att|' + pin)).then(function (d) {
          return 's' + Array.prototype.map.call(new Uint8Array(d), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
        });
      }
    } catch (e) {}
    var x = 5381, i;
    for (i = 0; i < pin.length; i++) x = ((x << 5) + x + pin.charCodeAt(i)) >>> 0;
    return Promise.resolve('d' + x);
  }

  /* ---------- sheets ---------- */
  function openSheet(title, build) {
    closeSheet(true);
    var back = h('div', { class: 'back', onclick: function (e) { if (e.target === back) closeSheet(); } });
    var body = h('div', { class: 'sh-b' });
    var sh = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'sh-h' }, h('span', { class: 'sh-t', text: title }), h('button', { class: 'ibtn', 'aria-label': '닫기', onclick: closeSheet }, icon('x', 22))),
      body);
    back.appendChild(sh);
    document.body.appendChild(back);
    document.body.classList.add('noscroll');
    U.sheet = back;
    build(body);
    sheetIn(back, sh);
    return body;
  }
  function closeSheet(now) {
    stopScan();
    if (U.sheet) { var old = U.sheet; U.sheet = null; if (now === true) old.remove(); else sheetOut(old); }
    document.body.classList.remove('noscroll');
    U.arm = '';
  }
  /* ---------- 시트 움직임 (애플 'Fluid Interfaces'처럼) ----------
     - 열 때: 아래에서 부드럽게 올라온다
     - 머리 부분을 잡고 끌면 손가락을 1:1로 따라 내려오고, 위로는 살짝만 늘어난다
     - 놓을 때: 많이 내렸거나 빠르게 튕겼으면 닫히고, 아니면 지금 자리에서 제자리로 돌아간다
     - 움직이는 중에 다시 잡아도 그 자리에서 이어서 잡힌다 */
  var EASE_IN = 'cubic-bezier(.2,.9,.25,1)', EASE_OUT = 'cubic-bezier(.4,0,1,1)';
  function calm() { return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function nowY(sh) { var m = getComputedStyle(sh).transform; if (!m || m === 'none') return 0; var v = m.match(/matrix.*\((.+)\)/); if (!v) return 0; var a = v[1].split(','); return parseFloat(a.length > 6 ? a[13] : a[5]) || 0; }
  function stopAnims(el) { if (el.getAnimations) el.getAnimations().forEach(function (a) { a.cancel(); }); }
  function sheetIn(back, sh) {
    hookDrag(back, sh);
    if (calm() || !sh.animate) return;
    back.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
    sh.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 340, easing: EASE_IN });
  }
  function sheetOut(back, fromY) {
    var sh = back.querySelector('.sheet');
    back.style.pointerEvents = 'none';
    if (calm() || !sh || !sh.animate) { back.remove(); return; }
    var y = fromY == null ? nowY(sh) : fromY; stopAnims(sh);
    var ms = Math.max(140, 240 * (1 - y / Math.max(1, sh.offsetHeight)));
    back.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'ease-in', fill: 'forwards' });
    var a = sh.animate([{ transform: 'translateY(' + y + 'px)' }, { transform: 'translateY(100%)' }], { duration: ms, easing: EASE_OUT, fill: 'forwards' });
    a.onfinish = function () { back.remove(); };
  }
  function hookDrag(back, sh) {
    var head = sh.querySelector('.sh-h'); if (!head) return;
    head.style.touchAction = 'none';
    head.addEventListener('pointerdown', function (e) {
      if (e.button || e.target.closest('button')) return;
      var y0 = nowY(sh); stopAnims(sh); sh.style.transform = 'translateY(' + y0 + 'px)';
      var sy = e.clientY, last = [{ y: y0, t: e.timeStamp }], id = e.pointerId, cur = y0;
      try { head.setPointerCapture(id); } catch (er) { }
      function mv(v) {
        if (v.pointerId !== id) return;
        var d = y0 + v.clientY - sy;
        cur = d < 0 ? -Math.sqrt(-d) * 3 : d;     // 위로는 고무줄처럼 살짝만
        sh.style.transform = 'translateY(' + cur + 'px)';
        last.push({ y: cur, t: v.timeStamp }); if (last.length > 5) last.shift();
      }
      function up(v) {
        if (v.pointerId !== id) return;
        head.removeEventListener('pointermove', mv); head.removeEventListener('pointerup', up); head.removeEventListener('pointercancel', up);
        var a = last[0], b = last[last.length - 1], vel = (b.y - a.y) / Math.max(1, b.t - a.t);   // px/ms
        sh.style.transform = '';
        if (U.sheet === back && (cur > sh.offsetHeight * 0.3 || vel > 0.6)) { U.sheet = null; stopScan(); document.body.classList.remove('noscroll'); U.arm = ''; sheetOut(back, cur); return; }
        if (calm() || !sh.animate) return;
        sh.animate([{ transform: 'translateY(' + cur + 'px)' }, { transform: 'none' }], { duration: 300, easing: EASE_IN });
      }
      head.addEventListener('pointermove', mv); head.addEventListener('pointerup', up); head.addEventListener('pointercancel', up);
    });
  }

  /* ---------- QR scan ---------- */
  function stopScan() {
    if (!scan) return;
    scan.run = false;
    if (scan.raf) cancelAnimationFrame(scan.raf);
    try { scan.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    scan = null;
  }
  function startScan(host, onText, msgEl) {
    stopScan();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMsg(msgEl, '이 브라우저에서는 카메라를 쓸 수 없어요. 사진으로 읽기를 써 보세요', 'bad'); return;
    }
    var video = h('video', { class: 'cam', playsinline: true, muted: true, autoplay: true });
    video.muted = true;
    host.textContent = '';
    host.appendChild(video);
    var mine = {};
    scan = mine;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false }).then(function (stream) {
      if (scan !== mine) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      mine.stream = stream; mine.run = true;
      video.srcObject = stream;
      var pl = video.play(); if (pl && pl.catch) pl.catch(function () {});
      var cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
      (function tick() {
        if (scan !== mine || !mine.run) return;
        if (video.readyState >= 2 && video.videoWidth) {
          var sc = Math.min(1, 1280 / video.videoWidth);
          cv.width = Math.round(video.videoWidth * sc); cv.height = Math.round(video.videoHeight * sc);
          cx.drawImage(video, 0, 0, cv.width, cv.height);
          var res = null;
          try { res = AT.readQRFromImageData(cx.getImageData(0, 0, cv.width, cv.height)); } catch (e) {}
          if (res && (res.indexOf('ATT1') >= 0 || AT.link.is(res))) { stopScan(); host.textContent = ''; onText(res); return; }
        }
        mine.raf = requestAnimationFrame(tick);
      })();
    }).catch(function () {
      if (scan === mine) scan = null;
      host.textContent = '';
      setMsg(msgEl, '카메라를 열 수 없어요. 카메라 권한을 허용했는지 확인하세요', 'bad');
    });
  }

  /* ---------- import ---------- */
  function openImport(prefill, auto) {
    openSheet('코드나 QR로 가져오기', function (body) {
      var msg = h('div', { class: 'msg' });
      var camHost = h('div');
      var ta = h('textarea', { rows: '4', placeholder: '카톡에서 복사한 코드(ATT1로 시작)를 붙여넣으세요', 'aria-label': '코드 붙여넣기' });
      if (prefill) ta.value = prefill;
      var run = function (text) { handleCode(text, body, msg); };
      var paste = h('button', { onclick: function () {
        if (navigator.clipboard && navigator.clipboard.readText) {
          navigator.clipboard.readText().then(function (t) { ta.value = t; setMsg(msg, t ? '붙여넣었어요. [가져오기]를 누르세요' : '복사된 내용이 없어요', t ? 'ok' : 'bad'); },
            function () { setMsg(msg, '붙여넣기가 막혀 있어요. 입력칸을 길게 눌러 직접 붙여넣으세요', 'bad'); });
        } else setMsg(msg, '입력칸을 길게 눌러 직접 붙여넣으세요', 'bad');
      } }, icon('copy'), '붙여넣기');
      var go = h('button', { class: 'pri', onclick: function () { run(ta.value); } }, '가져오기');
      var file = h('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: function () {
        var f = file.files && file.files[0]; file.value = '';
        if (!f) return;
        setMsg(msg, 'QR 사진을 읽는 중…', '');
        AT.readQRFromFile(f).then(function (t) { run(t); }, function (e) { setMsg(msg, e.message, 'bad'); });
      } });
      body.appendChild(h('p', { class: 'muted', style: 'margin:0 0 10px', text: '명렬 코드, 교차 확인 코드, 백업 코드를 넣는 곳이에요. 무엇을 넣어도 앱이 알아서 구분해요.' }));
      body.appendChild(ta);
      body.appendChild(h('div', { class: 'row', style: 'margin-top:8px' }, paste, go));
      body.appendChild(h('div', { class: 'sec' },
        h('div', { class: 'sec-t', text: 'QR로 가져오기' }),
        h('div', { class: 'row' },
          h('button', { onclick: function () { startScan(camHost, function (t) { ta.value = t; run(t); }, msg); } }, icon('camera'), 'QR 카메라로 읽기'),
          h('button', { onclick: function () { file.click(); } }, icon('qr'), '사진에서 QR 읽기'), file),
        camHost));
      body.appendChild(msg);
      if (prefill && auto) run(prefill);
    });
  }

  function handleCode(text, body, msg) {
    if (AT.link.is(text)) { closeSheet(); DY.askLink(text); return; }
    AT.decode(text).then(function (o) {
      if (o && o.v === 1 && o.t === 'D') { restoreDaily(o, msg); return null; }
      return AT.parse(o);
    }).then(function (p) {
      if (!p) return;
      if (p.t === 'R') { applyResult(p, msg); return; }
      var c = DY.cls(), ask;
      if (p.t === 'N') ask = !S ? '' : c ? '[체험학습]이 “' + p.cls + '” 교차 확인으로 바뀌어요. 우리 반의 체험학습 체크는 지워지고, 명렬과 오늘 출결은 그대로 있어요. 설정에서 언제든 우리 반으로 돌아올 수 있어요.' : '지금 쓰던 “' + S.cls + '” 명단과 체크 기록이 “' + p.cls + '” ' + p.stu.length + '명으로 바뀌어요.';
      else if (c) ask = DY.same(c.stu, p.stu) >= .5 ? '명렬을 “' + p.cls + '” ' + p.stu.length + '명으로 바꿔요. 오늘 출결 기록은 그대로 있고, 체험학습 체크는 지워져요.' : '지금 쓰는 “' + c.name + '”과 다른 반이에요. 바꾸면 “' + c.name + '”의 명렬과 출결 기록이 모두 지워져요. 필요하면 [취소]를 누르고 설정에서 백업 코드를 먼저 복사하세요.';
      if (ask) {
        body.textContent = '';
        body.appendChild(h('p', { style: 'margin-top:0', text: ask }));
        body.appendChild(h('div', { class: 'row' },
          h('button', { class: 'pri', onclick: function () { applyRoster(p); } }, '바꾸기'),
          h('button', { onclick: closeSheet }, '취소')));
      } else applyRoster(p);
    }).catch(function (e) { setMsg(msg, (e && e.message) || '코드를 읽지 못했어요', 'bad'); });
  }

  function restoreDaily(o, msg) {
    var n = DY.restore(o);
    if (n < 0) { setMsg(msg, n === -2 ? '다른 반의 백업이에요. 되살리려면 설정에서 지금 명렬을 먼저 지워 주세요' : '백업 코드가 망가졌어요', 'bad'); return; }
    follow(); closeSheet(); render(); toast(n ? '오늘 출결 기록 ' + n + '건을 되살렸어요' : '이미 모두 들어 있는 기록이에요');
  }

  function applyRoster(p) {
    S = buildState(p, S);
    U.flt = 'all'; U.ed = null; U.absMode = false;
    if (p.t === 'N') { DY.data.tab = 'trip'; DY.save(); }
    else { AT.link.roster(0); var c = DY.cls(); DY.setClass(p.cls, p.stu, !!c && DY.same(c.stu, p.stu) < .5); }
    save(); closeSheet(); render();
    toast(p.t === 'F' ? p.stu.length + '명 명렬을 가져왔어요' : '교차 확인용 명렬 ' + p.stu.length + '명을 가져왔어요');
  }

  function applyResult(p, msg) {
    if (!S || S.mode !== 'owner') { setMsg(msg, '교차 확인 결과는 담임 폰(전체 명렬)에서만 가져올 수 있어요', 'bad'); return; }
    if (p.f !== S.fp) { setMsg(msg, '명렬이 달라서 가져올 수 없어요. 교차 확인용 코드를 보낸 뒤에 명렬을 고쳤다면 새 코드를 다시 보내 주세요', 'bad'); return; }
    var ok = [], miss = [];
    p.r.forEach(function (r) {
      var rd = S.rounds.filter(function (x) { return normName(x.name) === normName(r[0]); })[0];
      if (!rd) { miss.push(r[0]); return; }
      var set = {};
      r[1].forEach(function (i) { set[i] = 1; });
      S.stu.forEach(function (s, i) { s.p[rd.id] = (!s.abs && set[i + 1]) ? 1 : 0; });
      S.px[rd.id] = true;
      ok.push(rd.name);
    });
    if (!ok.length) { setMsg(msg, '맞는 회차가 없어요' + (miss.length ? ' (' + miss.join(', ') + ')' : ' (결과에 체크한 회차가 없어요)') + '. 회차 이름이 서로 같아야 해요', 'bad'); return; }
    S.chair = true;
    save(); closeSheet(); render();
    toast('교차 확인 결과 ' + ok.length + '개 회차를 가져왔어요' + (miss.length ? ' (없는 회차: ' + miss.join(', ') + ')' : ''), miss.length ? 'bad' : '');
  }

  /* ---------- export ---------- */
  function openCode(kind) {
    var obj, title, desc;
    var rn = S.rounds.map(function (r) { return r.name; });
    var o = { cls: S.cls, stu: S.stu, G: S.G, useG: S.useG, rounds: rn };
    if (kind === 'N') { obj = AT.packN(o); title = '교차 확인용 코드 (이름만)'; desc = '연락처는 들어 있지 않아요. 다른 인솔교사나 회장에게 보내 같은 명단을 따로 확인하게 하세요.'; }
    else { obj = AT.packR({ stu: S.stu, rounds: S.rounds }); title = '확인 결과 보내기'; desc = '내가 체크한 결과예요. 담임 폰의 [교차 확인 결과 가져오기]에서 붙여넣거나 QR로 읽게 하세요.'; }
    AT.encode(obj).then(function (code) {
      openSheet(title, function (body) {
        var msg = h('div', { class: 'msg' });
        var qrHost = h('div', { class: 'qrbox' });
        var ta = h('textarea', { rows: '4', readonly: true, 'aria-label': '코드' });
        ta.value = code;
        body.appendChild(h('p', { class: 'muted', style: 'margin:0 0 8px', text: desc }));
        if (kind === 'R' && !obj.r.length) body.appendChild(h('p', { class: 'msg warn', text: '아직 체크한 회차가 없어요. 체크한 뒤에 보내세요.' }));
        body.appendChild(ta);
        body.appendChild(h('div', { class: 'row', style: 'margin-top:8px' },
          h('button', { class: 'pri', onclick: function () {
            AT.copyText(code).then(function (ok) { setMsg(msg, ok ? '코드를 복사했어요. 카톡 나에게 보내기에 붙여넣으세요' : '복사가 막혀 있어요. 위 코드를 길게 눌러 직접 복사하세요', ok ? 'ok' : 'bad'); });
          } }, icon('copy'), '코드 복사'),
          h('button', { onclick: function () {
            qrHost.textContent = '';
            try {
              if (code.length > 2300) throw new Error('long');
              qrHost.appendChild(AT.qrCanvas(home() + '#' + code));
              qrHost.appendChild(h('div', { class: 'muted', text: '상대 폰의 카메라로 찍게 하세요. 앱이 열리면서 들어가요. 안 읽히면 화면 밝기를 올리거나 코드 복사를 쓰세요.' }));
            } catch (e) { setMsg(msg, 'QR로 만들기엔 코드가 너무 길어요. 코드 복사를 이용하세요', 'bad'); }
          } }, icon('qr'), 'QR 보기')));
        body.appendChild(qrHost);
        body.appendChild(msg);
      });
    });
  }

  /* ---------- contact popup ---------- */
  function openContact(kind, s) {
    openSheet(s.name + ' - ' + (kind === 'tel' ? '전화 걸기' : '문자 보내기'), function (body) {
      var any = false;
      ['학생 본인', '보호자 1', '보호자 2'].forEach(function (lb, i) {
        var d = s.ph[i];
        if (d) {
          any = true;
          body.appendChild(h('a', { class: 'opt', href: (kind === 'tel' ? 'tel:' : 'sms:') + d },
            h('span', { text: lb }), h('span', { class: 'sub', text: AT.fmt(d) })));
        } else body.appendChild(h('div', { class: 'opt none' }, h('span', { text: lb }), h('span', { class: 'sub', text: '번호 없음' })));
      });
      if (!any) body.appendChild(h('p', { class: 'muted', text: '이 학생은 등록된 연락처가 없어요.' }));
    });
  }

  /* ---------- rounds ---------- */
  function roundNameError(name, exceptId) {
    if (!name) return '이름을 입력하세요';
    if (name.length > 20) return '이름은 20자 이내로 써 주세요';
    var dup = S.rounds.some(function (r) { return r.id !== exceptId && normName(r.name) === normName(name); });
    return dup ? '같은 이름의 회차가 이미 있어요' : '';
  }
  function addRound(name) {
    var id = S.nid++;
    S.rounds.push({ id: id, name: name });
    S.cur = id;
  }
  function deleteCurRound() {
    var i = S.rounds.map(function (r) { return r.id; }).indexOf(S.cur);
    var rid = S.cur;
    S.rounds.splice(i, 1);
    S.stu.forEach(function (s) { delete s.c[rid]; delete s.p[rid]; });
    delete S.px[rid];
    S.cur = S.rounds[Math.min(i, S.rounds.length - 1)].id;
  }

  /* ---------- 사용 순서와 QR 설명 ---------- */
  function openGuide() {
    openSheet('사용 순서와 QR 설명', function (b) {
      function t(x) { b.appendChild(h('div', { class: 'sec-t', text: x })); }
      function kind(name, where, what, when) {
        b.appendChild(h('div', { class: 'card', style: 'box-shadow:none;margin-bottom:8px;padding:12px 14px' }, h('div', { class: 'sec-t', style: 'margin-bottom:4px', text: name }),
          [['어디에 떠요?', where], ['무슨 일을 해요?', what], ['언제 찍어요?', when]].map(function (x) { return h('div', { style: 'margin-top:3px;line-height:1.5' }, h('span', { class: 'muted', text: x[0] + ' ' }), x[1]); })));
      }
      t('컴퓨터에 한결이 있으면');
      b.appendChild(h('ol', { style: 'margin:0 0 14px;padding-left:20px;line-height:1.75' },
        h('li', { text: '한결의 [우리 반 명렬]에 명렬을 넣어요.' }),
        h('li', { text: '[출석]을 누르면 QR이 떠요. 폰 카메라로 찍고 [넣고 잇기]를 눌러요. QR 하나로 명렬과 잇기가 같이 끝나요.' }),
        h('li', { text: '전학생이 오거나 가면 한결에서 고치고 QR을 한 번 더 찍어요. 출결 기록은 그대로예요.' })));
      t('한결이 없으면');
      b.appendChild(h('p', { style: 'margin:0 0 14px;line-height:1.7', text: '폰에 번호와 이름을 붙여넣으면 바로 쓸 수 있어요. 엑셀로 있으면 컴퓨터로 이 앱 주소를 열고 [엑셀로 명렬 넣기]에서 나온 명렬 QR을 찍어요.' }));
      t('QR 구분하기');
      kind('한결 QR', '컴퓨터 한결의 [담임 도구] → [출석]', '명렬을 폰에 넣고, 그 컴퓨터와 이어요.', '처음 한 번, 명렬이 바뀌었을 때, 폰을 바꿨을 때');
      kind('명렬 QR', '인터넷의 [엑셀로 명렬 넣기] 화면', '명렬만 폰에 넣어요. 컴퓨터와 이어지지는 않아요.', '한결이 없을 때만');
      b.appendChild(h('p', { style: 'margin:4px 0 14px;line-height:1.6', text: '헷갈려도 괜찮아요. 폰 카메라로 찍으면 앱이 어느 QR인지 알아서 구분해요.' }));
      t('코드도 있어요');
      b.appendChild(h('ul', { style: 'margin:0;padding-left:20px;line-height:1.75' },
        h('li', { text: '명렬 코드: 명렬 QR과 같은 내용이에요. QR을 못 찍을 때 카톡으로 옮겨 붙여넣어요.' }),
        h('li', { text: '교차 확인 코드: 체험학습 때 다른 선생님과 따로 확인할 때만 주고받아요.' }),
        h('li', { text: '백업 코드: 폰을 바꿀 때 명렬과 기록을 옮겨요.' })));
    });
  }
  function guideButton() { return h('button', { class: 'sm', onclick: openGuide }, icon('qr', 16), '사용 순서와 QR 설명'); }

  /* ---------- settings ---------- */
  // 설정은 하나다. 체험학습 탭에서 열면 체험학습 설정이 위에 더 보인다
  function openSettings() {
    openSheet('설정', function (body) { U.arm = ''; buildSettings(body); });
  }
  function buildSettings(body) {
    body.textContent = '';
    var owner = !S || S.mode === 'owner', c = DY.cls(), trip = S && (tab() === 'trip' || !tabsOn());
    function again() { save(); render(); buildSettings(body); }
    function sec(title) { var s = h('div', { class: 'sec' }, title ? h('div', { class: 'sec-t', text: title }) : null); body.appendChild(s); return s; }
    function note(t) { return h('div', { class: 'muted', style: 'margin-bottom:6px', text: t }); }
    function twice(key, text, sure, run, bad) {
      return h('button', { class: 'sm' + (U.arm === key || bad ? ' bad' : ''), onclick: function () { if (U.arm !== key) { U.arm = key; buildSettings(body); return; } U.arm = ''; run(); } }, U.arm === key ? sure : text);
    }

    body.appendChild(guideButton());
    if (!owner) {
      var sn = sec('교차 확인 중');
      sn.appendChild(h('div', { class: 'row' }, h('button', { class: 'sm pri', onclick: function () { openCode('R'); } }, icon('send', 16), '확인 결과 보내기'),
        c ? h('button', { class: 'sm', onclick: function () { S = null; follow(); closeSheet(); render(); toast('우리 반으로 돌아왔어요'); } }, '우리 반으로 돌아가기') : null));
    }
    if (trip) {
      var sp = sec('체험학습 회차');
      sp.appendChild(note('한꺼번에 바꾸면 지금까지의 체험학습 체크가 지워져요. 새 행사를 시작할 때 누르세요.'));
      sp.appendChild(h('div', { class: 'row' }, [['d', '당일 체험'], ['n', '1박 2일'], ['c', '첫 확인 1개']].map(function (p) {
        return twice('p' + p[0], p[1], '한 번 더 누르면 적용', function () {
          S.rounds = AT.PRESETS[p[0]].map(function (nm, i) { return { id: i + 1, name: nm }; });
          S.nid = S.rounds.length + 1; S.cur = 1; S.px = {};
          S.stu.forEach(function (s) { s.c = {}; s.p = {}; });
          U.ed = null; again(); toast('회차를 바꿨어요');
        });
      })));
      sp.appendChild(h('div', { class: 'row', style: 'margin-top:8px' }, twice('round', '“' + curRound().name + '” 체크만 지우기', '한 번 더 누르면 지우기', function () {
        var rid = S.cur;
        S.stu.forEach(function (s) { delete s.c[rid]; });
        again(); toast('“' + curRound().name + '” 체크를 모두 지웠어요');
      })));
      var gh = h('div');
      sec('체험학습 모둠').appendChild(gh);
      AT.groupEditor(gh, S, function () { U.flt = 'all'; save(); render(); });
      if (owner) {
        var s1 = sec('다른 선생님과 교차 확인');
        s1.appendChild(note('다른 사람이 같은 명단을 따로 확인한 결과와 비교해요. 보내는 코드에 연락처는 들어가지 않아요.'));
        s1.appendChild(h('div', { class: 'row' },
          h('button', { class: 'sm' + (S.chair ? ' on' : ''), onclick: function () { S.chair = true; again(); } }, '켬'),
          h('button', { class: 'sm' + (!S.chair ? ' on' : ''), onclick: function () { S.chair = false; again(); } }, '끔'),
          h('button', { class: 'sm', onclick: function () { openCode('N'); } }, icon('send', 16), '교차 확인용 코드')));
      }
    }
    if (c) {
      var sr = sec('우리 반 명렬');
      sr.appendChild(h('div', { class: 'row' }, h('span', { style: 'flex:1;min-width:110px', text: c.name + ' ' + c.stu.length + '명' }), h('button', { class: 'sm', onclick: DY.openRoster }, icon('pencil', 16), '명렬 고치기')));
      var sl = sec('컴퓨터와 잇기');
      sl.appendChild(note(AT.link.on ? (AT.link.full ? '두 대와 ' : '') + '이어져 있어요. [오늘 출결]에 적으면 컴퓨터 메모장에 저절로 올라가요.' : '이어 두면 [오늘 출결]에 적은 것이 컴퓨터의 한결 메모장에 저절로 올라가요.'));
      sl.appendChild(h('button', { class: 'sm' + (AT.link.on ? '' : ' pri'), onclick: DY.openLink }, AT.link.on ? '상태 보기' : '잇기'));
    }
    var si = sec('백업과 가져오기');
    if (c) si.appendChild(note('명렬과 기록은 이 폰에만 있어요. 폰을 바꾸기 전에 백업 코드를 복사해 두세요. 이름, 연락처, 사유가 들어 있으니 쓴 뒤에는 지워 주세요.'));
    si.appendChild(h('div', { class: 'row' }, c ? h('button', { class: 'sm', onclick: DY.backup }, icon('copy', 16), '백업 코드 복사') : null,
      h('button', { class: 'sm', onclick: function () { openImport(); } }, icon('upload', 16), '코드나 QR로 가져오기')));
    lockSection(sec('잠금 (비밀번호)'), function () { buildSettings(body); });
    var sw = sec('지우기');
    var has = c && c.stu.some(function (s) { return s.ph.some(Boolean); });
    if (has) sw.appendChild(note('체험학습이 끝났으면 연락처만 지워도 돼요. 이름과 오늘 출결은 그대로 있어요.'));
    sw.appendChild(h('div', { class: 'row' },
      has ? twice('ph', '연락처만 지우기', '한 번 더 누르면 지우기', function () { DY.dropPhones(); follow(); again(); toast('연락처를 모두 지웠어요'); }) : null,
      twice('all', '명렬과 기록 모두 지우기', '한 번 더 누르면 모두 지우기', function () {
        S = null; DY.clear();
        try { localStorage.removeItem(KEY); } catch (e) {}
        closeSheet(); render(); window.scrollTo(0, 0); toast('모두 지웠어요');
      }, true)));
    sec('앱처럼 쓰기').appendChild(h('div', { class: 'muted', text: '아이폰: 사파리 공유 버튼 → 홈 화면에 추가. 갤럭시: 크롬 메뉴 → 홈 화면에 추가(또는 앱 설치). 한 번 열어 두면 인터넷이 없어도 열려요.' }));
  }

  /* ---------- lock ---------- */
  function renderLock(app) {
    var pin = h('input', { type: 'password', inputmode: 'numeric', pattern: '[0-9]*', maxlength: '8', placeholder: '비밀번호', 'aria-label': '비밀번호', style: 'width:180px;text-align:center;font-size:20px' });
    var msg = h('div', { class: 'msg' });
    var forgot = false;
    function tryOpen() {
      hashPin(pin.value).then(function (hs) {
        if (hs === pinOf()) { U.locked = false; render(); useInbox(); }
        else { setMsg(msg, '비밀번호가 맞지 않아요', 'bad'); pin.value = ''; pin.focus(); }
      });
    }
    pin.onkeydown = function (e) { if (e.key === 'Enter') tryOpen(); };
    var reset = h('div', { style: 'margin-top:24px' });
    reset.appendChild(h('button', { class: 'sm', onclick: function () {
      if (!forgot) { forgot = true; reset.textContent = ''; reset.appendChild(h('p', { class: 'muted', text: '비밀번호를 잊었다면 이 폰의 명렬과 기록(오늘 출결 포함)을 모두 지우고 처음부터 시작해야 해요.' }));
        reset.appendChild(h('button', { class: 'sm bad', onclick: function () { S = null; try { localStorage.removeItem(KEY); } catch (e) {} DY.wipe(); U.locked = false; render(); } }, '모두 지우고 초기화')); }
    } }, '비밀번호를 잊었어요'));
    app.appendChild(h('div', { style: 'min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center' },
      icon('lock', 40), h('h1', { style: 'margin-top:12px', text: '잠겨 있어요' }), pin,
      h('div', { style: 'margin-top:10px' }, h('button', { class: 'pri', onclick: tryOpen }, '열기')), msg, reset));
    setTimeout(function () { pin.focus(); }, 50);
  }

  /* ---------- main ---------- */
  function render() {
    var sy = window.scrollY;
    var cx = null;
    var app = AT.$('app');
    var oldChips = app.querySelector('.chips');
    if (oldChips) cx = oldChips.scrollLeft;
    app.textContent = '';
    if (U.locked) { renderLock(app); return; }
    if (!phone() && !here()) { renderPC(app); return; }
    if (U.two) { renderTwo(app); return; }
    if (!S && !DY.cls()) { DY.renderFirst(app); return; }
    if (tabsOn() && tab() === 'day') { DY.render(app, tabBar()); window.scrollTo(0, sy); return; }
    renderMain(app, cx);
    window.scrollTo(0, sy);
  }

  function renderMain(app, chipScroll) {
    var owner = S.mode === 'owner';
    var rd = curRound(), rid = rd.id;
    if (!S.useG || (U.flt !== 'all' && U.flt !== 'u' && !(U.flt >= 1 && U.flt <= S.G))) U.flt = 'all';
    var act = S.stu.filter(function (s) { return !s.abs; });
    var vis = S.stu.filter(function (s) { return U.flt === 'all' ? true : (U.flt === 'u' ? !s.g : s.g === U.flt); });
    var visAct = vis.filter(function (s) { return !s.abs; });
    var ck = visAct.filter(function (s) { return s.c[rid]; });
    var un = visAct.filter(function (s) { return !s.c[rid]; });
    var ab = vis.filter(function (s) { return s.abs; });
    var abAll = S.stu.filter(function (s) { return s.abs; });
    var compare = owner && S.chair && S.px[rid];

    /* header */
    var chips = h('div', { class: 'chips', style: 'display:flex;gap:6px;overflow-x:auto;padding:8px 0 4px;-webkit-overflow-scrolling:touch' });
    S.rounds.forEach(function (r, i) {
      var done = act.length > 0 && act.every(function (s) { return s.c[r.id]; });
      var b = h('button', { class: 'sm' + (r.id === rid ? ' on' : ''), style: 'flex-shrink:0', onclick: function () { S.cur = r.id; U.ed = null; U.delArm = false; save(); render(); } },
        (i + 1) + '. ' + r.name, done ? icon('check', 14) : null);
      chips.appendChild(b);
    });
    var title = owner ? S.cls + ' 출석' : S.cls + ' · 교차 확인용';
    var pct = visAct.length ? Math.round(ck.length / visAct.length * 100) : 0;
    app.appendChild(h('header', { style: 'position:sticky;top:0;z-index:10;background:var(--bg);padding:calc(10px + var(--safe-t)) 14px 6px;border-bottom:1px solid var(--border)' }, tabBar(),
      h('div', { style: 'display:flex;align-items:center;gap:8px' + (tabsOn() ? ';margin-top:8px' : '') },
        h('div', { style: 'flex:1;min-width:0' },
          h('div', { style: 'font-family:var(--fh);font-size:21px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', text: title }),
          h('div', { class: 'muted', id: 'cnt', text: '확인 ' + ck.length + '/' + visAct.length + '명 · 결석 ' + (U.flt === 'all' ? abAll.length : ab.length) + '명' })),
        h('button', { class: 'ibtn', 'aria-label': '설정', onclick: openSettings }, icon('menu', 24))),
      h('div', { style: 'height:6px;border-radius:3px;background:var(--border);margin-top:8px;overflow:hidden' }, h('div', { style: 'height:6px;background:var(--ok);width:' + pct + '%' })),
      chips));
    if (chipScroll != null) chips.scrollLeft = chipScroll;
    var onChip = chips.querySelector('.on');
    if (onChip) {
      // 현재 회차 칩이 화면 밖이면 보이는 곳으로 옮기고, 이미 보이면 스크롤을 그대로 둠
      var pos = onChip.offsetLeft - chips.offsetLeft;
      if (chipScroll == null || pos < chips.scrollLeft || pos + onChip.offsetWidth > chips.scrollLeft + chips.clientWidth) {
        chips.scrollLeft = Math.max(0, pos - 40);
      }
    }

    var main = h('div', { style: 'max-width:560px;margin:0 auto;padding:10px 14px calc(80px + var(--safe-b))' });
    app.appendChild(main);

    /* tools */
    var tools = h('div', { class: 'row', style: 'gap:6px' });
    tools.appendChild(h('button', { class: 'sm' + (U.ed === 'add' ? ' on' : ''), onclick: function () { U.ed = U.ed === 'add' ? null : 'add'; U.edText = ''; render(); } }, icon('plus', 16), '회차 추가'));
    tools.appendChild(h('button', { class: 'sm' + (U.ed === 'ren' ? ' on' : ''), onclick: function () { U.ed = U.ed === 'ren' ? null : 'ren'; U.edText = rd.name; render(); } }, icon('pencil', 16), '이름 변경'));
    tools.appendChild(h('button', { class: 'sm' + (U.delArm ? ' bad' : ''), onclick: function () {
      if (S.rounds.length <= 1) { toast('회차는 최소 1개가 필요해요', 'bad'); return; }
      if (!U.delArm) { U.delArm = true; clearTimeout(delTimer); delTimer = setTimeout(function () { U.delArm = false; render(); }, 3000); render(); return; }
      U.delArm = false; clearTimeout(delTimer); deleteCurRound(); U.ed = null; save(); render();
    } }, icon('trash', 16), U.delArm ? '한 번 더 누르면 삭제' : '회차 삭제'));
    if (owner) {
      tools.appendChild(h('button', { class: 'sm' + (U.absMode ? ' on' : ''), onclick: function () { U.absMode = !U.absMode; render(); } }, icon('user-x', 16), '사전 결석 표시'));
      if (S.chair) tools.appendChild(h('button', { class: 'sm', onclick: function () { openImport(); } }, icon('download', 16), '교차 확인 결과 가져오기'));
    } else {
      tools.appendChild(h('button', { class: 'sm pri', onclick: function () { openCode('R'); } }, icon('send', 16), '결과 보내기'));
    }
    main.appendChild(tools);

    /* editor */
    if (U.ed) {
      var er = h('div', { class: 'msg bad' });
      var inp = h('input', { type: 'text', maxlength: '20', style: 'width:100%', placeholder: U.ed === 'add' ? '예: 저녁 식사 전' : '새 이름', 'aria-label': '회차 이름' });
      inp.value = U.edText;
      inp.oninput = function () { U.edText = inp.value; er.textContent = ''; };
      var ed = h('div', { class: 'card', style: 'margin-top:8px;padding:10px' }, inp, er);
      if (U.ed === 'add') {
        var q = h('div', { class: 'row', style: 'gap:6px;margin-top:8px' });
        ['출발', '도착', '식사 전', '식사 후', '취침 전', '기상 후'].forEach(function (x) {
          q.appendChild(h('button', { class: 'sm', onclick: function () { inp.value = x; U.edText = x; er.textContent = ''; } }, x));
        });
        ed.appendChild(q);
      }
      var submit = function () {
        var v = inp.value.trim();
        var err = roundNameError(v, U.ed === 'ren' ? rid : -1);
        if (err) { er.textContent = err; return; }
        if (U.ed === 'add') addRound(v); else rd.name = v;
        U.ed = null; save(); render();
      };
      inp.onkeydown = function (e) { if (e.key === 'Enter') submit(); };
      ed.appendChild(h('div', { class: 'row', style: 'margin-top:8px' },
        h('button', { class: 'sm pri', onclick: submit }, U.ed === 'add' ? '추가' : '저장'),
        h('button', { class: 'sm', onclick: function () { U.ed = null; render(); } }, '취소')));
      main.appendChild(ed);
    }

    /* note */
    var note = h('div', { style: 'font-size:13px;margin:8px 0 0' });
    if (owner && U.absMode) { note.style.color = 'var(--accent)'; note.textContent = '결석 연락이 온 학생 이름을 누르세요. 모든 회차에 적용돼요.'; }
    else if (!owner) { note.className = 'muted'; note.textContent = '연락처는 담임만 볼 수 있어요. 체크 후 [결과 보내기]로 담임에게 알려 주세요.'; }
    else if (S.chair && compare) {
      var diff = act.filter(function (s) { return !!s.c[rid] !== !!s.p[rid]; });
      if (diff.length) { note.style.color = 'var(--warn)'; note.textContent = '교차 확인과 다른 학생 ' + diff.length + '명: ' + diff.slice(0, 4).map(function (s) { return s.name; }).join(', ') + (diff.length > 4 ? ' 외' : ''); }
      else { note.style.color = 'var(--ok)'; note.textContent = '교차 확인과 모두 일치해요'; }
    } else if (S.chair) { note.className = 'muted'; note.textContent = '이 회차의 교차 확인 결과를 가져오면 서로 비교해 드려요.'; }
    main.appendChild(note);

    /* group filter */
    if (S.useG) {
      var f = h('select', { 'aria-label': '보는 범위', style: 'flex:1' });
      f.appendChild(h('option', { value: 'all', text: '전체 (' + S.stu.length + '명)' }));
      for (var k = 1; k <= S.G; k++) f.appendChild(h('option', { value: String(k), text: k + '모둠 (' + S.stu.filter(function (s) { return s.g === k; }).length + '명)' }));
      var nu = S.stu.filter(function (s) { return !s.g; }).length;
      if (nu) f.appendChild(h('option', { value: 'u', text: '미정 (' + nu + '명)' }));
      f.value = String(U.flt);
      f.onchange = function () { var v = f.value; U.flt = (v === 'all' || v === 'u') ? v : parseInt(v, 10); render(); };
      main.appendChild(h('div', { class: 'row', style: 'margin-top:10px' }, h('span', { style: 'font-size:14px', text: '보는 범위' }), f));
    }

    /* list */
    var list = h('div', { style: 'margin-top:4px' });
    function lab(t) { list.appendChild(h('div', { class: 'muted', style: 'margin:14px 0 6px', text: t })); }
    function row(s) {
      var isAb = s.abs, on = !!s.c[rid];
      var nb = h('button', { style: 'flex:1;min-width:0;justify-content:flex-start;gap:10px;min-height:48px;padding:0 12px;text-align:left' + (!isAb && !on ? ';border-color:var(--text2)' : ''), onclick: function () {
        if (owner && U.absMode) { s.abs = !s.abs; }
        else if (isAb) { toast('사전 결석으로 표시된 학생이에요'); return; }
        else { if (s.c[rid]) delete s.c[rid]; else s.c[rid] = 1; }
        save(); render();
      } },
        h('span', { style: 'color:' + (isAb ? 'var(--warn)' : (on ? 'var(--ok)' : 'var(--muted)')) }, icon(isAb ? 'user-x' : (on ? 'check-circle' : 'circle'), 22)),
        h('span', { style: 'font-size:16px;overflow:hidden;text-overflow:ellipsis;color:' + (isAb || on ? 'var(--text2)' : 'var(--text)'), text: s.n + '번 ' + s.name }),
        S.useG ? h('span', { class: 'muted', style: 'margin-left:auto;font-size:12px;flex-shrink:0', text: s.g ? s.g + '모둠' : '미정' }) : null,
        (compare && !isAb && !!s.c[rid] !== !!s.p[rid]) ? h('span', { style: 'color:var(--warn);flex-shrink:0;margin-left:' + (S.useG ? '4px' : 'auto'), 'aria-label': '교차 확인과 다름', title: '교차 확인과 다름' }, icon('alert', 18)) : null);
      var r = h('div', { style: 'display:flex;align-items:center;gap:8px;margin-bottom:8px' }, nb);
      if (owner) {
        r.appendChild(h('button', { 'aria-label': s.name + ' 전화', style: 'width:48px;min-height:48px;padding:0', onclick: function () { openContact('tel', s); } }, icon('phone', 20)));
        r.appendChild(h('button', { 'aria-label': s.name + ' 문자', style: 'width:48px;min-height:48px;padding:0', onclick: function () { openContact('sms', s); } }, icon('message', 20)));
      }
      return r;
    }
    if (!vis.length) list.appendChild(h('div', { class: 'muted', style: 'text-align:center;padding:24px 0', text: '이 범위에 학생이 없어요' }));
    else {
      if (un.length) { lab('아직 확인 안 됨 ' + un.length + '명'); un.forEach(function (s) { list.appendChild(row(s)); }); }
      else if (visAct.length) list.appendChild(h('div', { style: 'text-align:center;padding:22px 0;font-size:17px;color:var(--ok)', text: '전원 확인 완료' }));
      if (ck.length) { lab('확인 완료 ' + ck.length + '명'); ck.forEach(function (s) { list.appendChild(row(s)); }); }
      if (ab.length) { lab('결석 (사전 연락) ' + ab.length + '명'); ab.forEach(function (s) { list.appendChild(row(s)); }); }
    }
    main.appendChild(list);
  }

  /* ---------- boot ---------- */
  function registerSW() {
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  }
  // 폰 카메라로 찍은 QR은 앱주소#코드 로 열린다. 코드는 주소에서 바로 지운다
  function fromHash() {
    var t = '';
    try { t = decodeURIComponent(location.hash.slice(1)); } catch (e) {}
    if (!/^(ATT1|HGL1)/.test(t)) return false;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
    pendingInbox = t;
    if (!phone()) here(true);
    return true;
  }
  function useInbox() {
    if (!pendingInbox || U.locked || U.two) return;
    var t = pendingInbox; pendingInbox = null;
    if (AT.link.is(t)) DY.askLink(t); else openImport(t, true);
  }
  function boot() {
    S = load();
    DY.start({
      toast: toast, openSheet: openSheet, closeSheet: closeSheet, render: render, openImport: openImport, lockSection: lockSection, startScan: startScan,
      idle: function () { return !U.sheet && !U.locked && tabsOn() && tab() === 'day'; },
      openSettings: openSettings, guideButton: guideButton, follow: follow, phone: phone
    });
    if (S && S.pin) { if (!DY.data.pin) { DY.data.pin = S.pin; } if (DY.save()) { S.pin = ''; save(); } }   // 예전 잠금을 앱 전체 잠금으로 옮김
    unite();
    DY.sync();
    registerSW();
    var inbox = null;
    try { inbox = localStorage.getItem(INBOX); if (inbox) localStorage.removeItem(INBOX); } catch (e) {}
    if (pinOf()) U.locked = true;
    if (inbox) pendingInbox = inbox;
    fromHash();
    render();
    useInbox();
    window.addEventListener('hashchange', function () { if (fromHash()) { if (!U.locked) render(); useInbox(); } });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { U.hiddenAt = Date.now(); stopScan(); }
      else if (pinOf() && !U.locked && U.hiddenAt && Date.now() - U.hiddenAt > 60000) { closeSheet(); U.locked = true; render(); }
      else if (!U.locked && !U.sheet && tabsOn() && tab() === 'day' && DY.shown !== DY.today()) { render(); window.scrollTo(0, 0); }   // 날이 바뀌었으면 오늘로, 밀린 기록이 보이게 맨 위로
    });
    window.addEventListener('storage', function (e) { if (U.sheet || U.locked) return; if (e.key === DY.KEY) { DY.reload(); render(); } if (e.key === KEY) { var n = load(); if (n) { S = n; render(); } } });
  }
  window.__att = { get S() { return S; }, get U() { return U; } };
  boot();
})();
