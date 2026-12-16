(function () {
  'use strict';
  var h = AT.h, icon = AT.icon;
  var KEY = 'attapp.v1', INBOX = 'attapp.inbox';
  var S = null;
  var U = { ed: null, edText: '', absMode: false, flt: 'all', delArm: false, locked: false, sheet: null, hiddenAt: 0, presetArm: '', clearArm: false, wipeArm: false };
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
  function tab() { var t = DY.data.tab; return t || (S ? 'trip' : 'day'); }
  // 교차 확인만 하는 폰(학급 회장 등)에는 오늘 출결 탭을 보이지 않는다
  function tabsOn() { return !S || S.mode === 'owner' || DY.data.cls.length > 0; }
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
    closeSheet();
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
    return body;
  }
  function closeSheet() {
    stopScan();
    if (U.sheet) { U.sheet.remove(); U.sheet = null; }
    document.body.classList.remove('noscroll');
    U.presetArm = ''; U.clearArm = false; U.wipeArm = false;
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
    openSheet('코드로 가져오기', function (body) {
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
    AT.decode(text).then(function (o) {
      if (o && o.v === 1 && o.t === 'D') { restoreDaily(o, msg); return null; }
      return AT.parse(o);
    }).then(function (p) {
      if (!p) return;
      if (p.t === 'R') { applyResult(p, msg); return; }
      if (S && S.stu.length) {
        body.textContent = '';
        body.appendChild(h('p', { text: '지금 쓰던 “' + S.cls + '” 명렬과 체크 기록이 사라지고, “' + p.cls + '” ' + p.stu.length + '명 명렬로 바뀌어요. 바꿀까요?' }));
        if (p.t === 'N') body.appendChild(h('p', { class: 'msg warn', style: 'margin-top:0', text: '이 코드는 연락처가 없는 교차 확인용이에요. 바꾸면 이 폰에서는 전화·문자를 쓸 수 없고, 연락처는 되돌릴 수 없어요.' + (S.mode === 'owner' ? ' 담임 폰이라면 [취소]를 누르고 담임용 백업 코드를 먼저 만들어 두세요.' : '') }));
        body.appendChild(h('div', { class: 'row' },
          h('button', { class: 'pri', onclick: function () { applyRoster(p); } }, '바꾸기'),
          h('button', { onclick: closeSheet }, '취소')));
      } else applyRoster(p);
    }).catch(function (e) { setMsg(msg, (e && e.message) || '코드를 읽지 못했어요', 'bad'); });
  }

  function restoreDaily(o, msg) {
    var n = DY.restore(o);
    if (n < 0) { setMsg(msg, '백업 코드가 망가졌어요', 'bad'); return; }
    closeSheet(); render(); toast(n ? '오늘 출결 기록 ' + n + '건을 되살렸어요' : '이미 모두 들어 있는 기록이에요');
  }

  function applyRoster(p) {
    S = buildState(p, S);
    U.flt = 'all'; U.ed = null; U.absMode = false;
    // 오늘 출결을 쓰던 중에 명렬을 가져왔으면 그 화면에 그대로 두고, 거기서 [그대로 쓰기]를 누르게 한다
    if (p.t === 'N') { DY.data.tab = 'trip'; DY.save(); }
    save(); closeSheet(); render();
    toast(p.t === 'F' ? p.stu.length + '명 명렬을 가져왔어요' : '교차 확인용 명렬 ' + p.stu.length + '명을 가져왔어요');
  }

  function applyResult(p, msg) {
    if (!S || S.mode !== 'owner') { setMsg(msg, '교차 확인 결과는 담임 폰(전체 명렬)에서만 가져올 수 있어요', 'bad'); return; }
    if (p.f !== S.fp) { setMsg(msg, '명렬이 달라서 가져올 수 없어요. 같은 엑셀로 만든 코드인지 확인하세요', 'bad'); return; }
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
    var obj, title, desc, warn = false;
    var rn = S.rounds.map(function (r) { return r.name; });
    var o = { cls: S.cls, stu: S.stu, G: S.G, useG: S.useG, rounds: rn };
    if (kind === 'F') { obj = AT.packF(o); title = '담임용 백업 코드'; desc = '이름과 연락처가 모두 들어 있어요. 폰을 바꾸거나 앱이 지워졌을 때 이 코드로 되살릴 수 있어요.'; warn = true; }
    else if (kind === 'N') { obj = AT.packN(o); title = '교차 확인용 코드 (이름만)'; desc = '연락처는 들어 있지 않아요. 다른 인솔교사나 회장에게 보내 같은 명단을 따로 확인하게 하세요.'; }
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
              qrHost.appendChild(AT.qrCanvas(code));
              qrHost.appendChild(h('div', { class: 'muted', text: '상대 폰의 [코드로 가져오기]에서 QR을 찍게 하세요. 안 읽히면 화면 밝기를 올리거나 코드 복사를 쓰세요.' }));
            } catch (e) { setMsg(msg, 'QR로 만들기엔 코드가 너무 길어요. 코드 복사를 이용하세요', 'bad'); }
          } }, icon('qr'), 'QR 보기')));
        if (warn) body.appendChild(h('p', { class: 'msg warn', text: '연락처가 들어 있으니 사용한 뒤 카톡 대화방에서 지워 주세요.' }));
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

  /* ---------- settings ---------- */
  function openSettings() {
    openSheet('설정', function (body) { buildSettings(body); });
  }
  function buildSettings(body) {
    body.textContent = '';
    var owner = S.mode === 'owner';
    function again() { save(); render(); buildSettings(body); }
    function sec(title) { var s = h('div', { class: 'sec' }, title ? h('div', { class: 'sec-t', text: title }) : null); body.appendChild(s); return s; }

    if (owner) {
      var s1 = sec('교차 확인');
      s1.appendChild(h('div', { class: 'row' },
        h('button', { class: 'sm' + (S.chair ? ' on' : ''), onclick: function () { S.chair = true; again(); } }, '켬'),
        h('button', { class: 'sm' + (!S.chair ? ' on' : ''), onclick: function () { S.chair = false; again(); } }, '끔')));
      s1.appendChild(h('div', { class: 'muted', style: 'margin-top:6px', text: '다른 사람이 같은 명단을 따로 확인한 결과와 비교해요. 결과 코드를 가져오면 자동으로 켜져요.' }));
    }

    var sp = sec('회차 세트');
    sp.appendChild(h('div', { class: 'muted', style: 'margin-bottom:6px', text: '회차를 한꺼번에 바꿔요. 지금까지의 체크 기록이 지워져요.' }));
    var presets = [['d', '당일 체험'], ['n', '1박 2일'], ['c', '첫 확인 1개']];
    var pr = h('div', { class: 'row' });
    presets.forEach(function (p) {
      pr.appendChild(h('button', { class: 'sm' + (U.presetArm === p[0] ? ' bad' : ''), onclick: function () {
        if (U.presetArm !== p[0]) { U.presetArm = p[0]; buildSettings(body); return; }
        U.presetArm = '';
        S.rounds = AT.PRESETS[p[0]].map(function (nm, i) { return { id: i + 1, name: nm }; });
        S.nid = S.rounds.length + 1; S.cur = 1; S.px = {};
        S.stu.forEach(function (s) { s.c = {}; s.p = {}; });
        U.ed = null;
        again(); toast('회차를 바꿨어요');
      } }, U.presetArm === p[0] ? '한 번 더 누르면 적용' : p[1]));
    });
    sp.appendChild(pr);

    var sg = sec('모둠');
    var gh = h('div');
    sg.appendChild(gh);
    AT.groupEditor(gh, S, function () { U.flt = 'all'; save(); render(); });

    var se = sec('내보내기');
    se.appendChild(h('div', { class: 'row' },
      owner ? h('button', { onclick: function () { openCode('F'); } }, icon('download'), '담임용 백업 코드') : null,
      owner ? h('button', { onclick: function () { openCode('N'); } }, icon('send'), '교차 확인용 코드') : null,
      !owner ? h('button', { onclick: function () { openCode('R'); } }, icon('send'), '확인 결과 보내기') : null));

    var si = sec('가져오기');
    si.appendChild(h('div', { class: 'row' }, h('button', { onclick: function () { openImport(); } }, icon('upload'), '코드나 QR로 가져오기')));
    si.appendChild(h('div', { class: 'muted', style: 'margin-top:6px' }, '엑셀로 새 명렬을 만들려면 ', h('a', { href: 'roster.html', text: '명렬 올리기 페이지' }), '를 여세요.'));

    var sc = sec('이 회차 체크');
    sc.appendChild(h('button', { class: 'sm' + (U.clearArm ? ' bad' : ''), onclick: function () {
      if (!U.clearArm) { U.clearArm = true; buildSettings(body); return; }
      U.clearArm = false;
      var rid = S.cur;
      S.stu.forEach(function (s) { delete s.c[rid]; });
      again(); toast('“' + curRound().name + '” 체크를 모두 지웠어요');
    } }, U.clearArm ? '한 번 더 누르면 지우기' : '“' + curRound().name + '” 체크 모두 지우기'));

    lockSection(sec('잠금 (비밀번호)'), function () { buildSettings(body); });

    var sw = sec('명렬 삭제');
    sw.appendChild(h('div', { class: 'muted', style: 'margin-bottom:6px', text: '행사가 끝나면 이 폰에서 학생 연락처를 지우세요.' + (tabsOn() ? ' [오늘 출결]의 명렬과 기록은 지워지지 않아요.' : '') }));
    sw.appendChild(h('button', { class: 'sm bad', onclick: function () {
      if (!U.wipeArm) { U.wipeArm = true; buildSettings(body); return; }
      U.wipeArm = false;
      S = null;
      try { localStorage.removeItem(KEY); } catch (e) {}
      closeSheet(); render(); toast('체험학습 명렬을 모두 지웠어요');
    } }, U.wipeArm ? '한 번 더 누르면 모두 삭제' : '체험학습 명렬과 기록 모두 삭제'));

    var sh = sec('앱처럼 쓰기');
    sh.appendChild(h('div', { class: 'muted', text: '아이폰: 사파리 공유 버튼 → 홈 화면에 추가. 갤럭시: 크롬 메뉴 → 홈 화면에 추가(또는 앱 설치). 한 번 열어 두면 인터넷이 없어도 열려요.' }));
  }

  /* ---------- lock ---------- */
  function renderLock(app) {
    var pin = h('input', { type: 'password', inputmode: 'numeric', pattern: '[0-9]*', maxlength: '8', placeholder: '비밀번호', 'aria-label': '비밀번호', style: 'width:180px;text-align:center;font-size:20px' });
    var msg = h('div', { class: 'msg' });
    var forgot = false;
    function tryOpen() {
      hashPin(pin.value).then(function (hs) {
        if (hs === pinOf()) { U.locked = false; render(); if (pendingInbox) { var t = pendingInbox; pendingInbox = null; openImport(t, true); } }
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

  /* ---------- empty state ---------- */
  function renderEmpty(app) {
    app.appendChild(h('div', { style: 'max-width:520px;margin:0 auto;padding:24px 16px' },
      h('h1', { text: '체험학습 출석' }),
      h('p', { class: 'muted', text: '체험학습이나 수련회에서 반 학생 출석을 확인하고, 안 온 학생에게 바로 전화·문자를 보내는 앱이에요.' }),
      h('div', { class: 'card' },
        h('div', { class: 'sec-t', text: '시작하는 방법' }),
        h('ol', { style: 'margin:0;padding-left:20px;line-height:1.8' },
          h('li', { text: '컴퓨터에서 명렬 올리기 페이지를 열어 엑셀을 올려요.' }),
          h('li', { text: '만들어진 코드를 카톡 나에게 보내기로 폰에 보내요.' }),
          h('li', { text: '이 화면에서 [코드나 QR로 가져오기]를 눌러요.' }))),
      h('div', { class: 'row' },
        h('button', { class: 'pri', onclick: function () { openImport(); } }, icon('upload'), '코드나 QR로 가져오기'),
        h('a', { href: 'roster.html', style: 'text-decoration:none' }, h('button', { type: 'button' }, '엑셀로 명렬 만들기'))),
      h('p', { class: 'muted', style: 'margin-top:18px', text: '학생 연락처는 이 폰 안에만 저장되고 인터넷으로 보내지 않아요.' })));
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
    if (tabsOn() && tab() === 'day') { DY.render(app, tabBar()); window.scrollTo(0, sy); return; }
    if (!S) { app.appendChild(h('header', { class: 'dh' }, tabBar())); renderEmpty(app); return; }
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
  function boot() {
    S = load();
    DY.start({
      toast: toast, openSheet: openSheet, closeSheet: closeSheet, render: render, openImport: openImport, lockSection: lockSection, startScan: startScan,
      idle: function () { return !U.sheet && !U.locked && tabsOn() && tab() === 'day'; },
      trip: function () { return S && S.mode === 'owner' ? { name: S.cls, stu: S.stu } : null; }
    });
    if (S && S.pin) { if (!DY.data.pin) { DY.data.pin = S.pin; } if (DY.save()) { S.pin = ''; save(); } }   // 예전 잠금을 앱 전체 잠금으로 옮김
    DY.sync();
    registerSW();
    var inbox = null;
    try { inbox = localStorage.getItem(INBOX); if (inbox) localStorage.removeItem(INBOX); } catch (e) {}
    if (pinOf()) U.locked = true;
    if (inbox) pendingInbox = inbox;
    render();
    if (inbox && !U.locked) { pendingInbox = null; openImport(inbox, true); }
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
