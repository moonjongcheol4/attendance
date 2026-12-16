(function () {
  'use strict';
  var h = AT.h, icon = AT.icon, $ = AT.$;
  var INBOX = 'attapp.inbox';
  var MAXS = 200;
  var R = null; // { cls, stu:[{n,name,ph,g}], G, useG, preset, rounds, warns }

  function setMsg(id, text, kind) { var el = $(id); if (!el) return; el.textContent = text; el.className = 'msg ' + (kind || ''); }
  function norm(s) { return String(s == null ? '' : s).replace(/\s+/g, '').toLowerCase(); }

  /* ---------- step 1: template ---------- */
  $('dl').appendChild(icon('download', 16));
  $('dl').appendChild(document.createTextNode('양식 내려받기'));
  $('dropic').appendChild(icon('upload', 28));
  $('privacy').appendChild(icon('lock', 16));
  $('privacy').appendChild(h('span', { text: '명렬은 이 화면 안에서만 처리돼요. 카톡으로 보낸 코드는 행사가 끝나면 대화방에서 지워 주세요.' }));

  $('dl').onclick = function () {
    try {
      var aoa = [['번호', '이름', '학생 연락처', '보호자1 연락처', '보호자2 연락처'],
        [1, '홍길동', '010-0000-0000', '010-0000-0000', '010-0000-0000'],
        [2, '김철수', '', '010-0000-0000', '']];
      var ws = XLSX.utils.aoa_to_sheet(aoa);
      for (var r = 4; r <= 60; r++) ['C', 'D', 'E'].forEach(function (c) { ws[c + r] = { t: 's', v: '', z: '@' }; });
      for (var r2 = 2; r2 <= 3; r2++) ['C', 'D', 'E'].forEach(function (c) { if (ws[c + r2]) ws[c + r2].z = '@'; });
      ws['!ref'] = 'A1:E60';
      ws['!cols'] = [{ wch: 6 }, { wch: 12 }, { wch: 16 }, { wch: 16 }, { wch: 16 }];
      var wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, '명렬');
      XLSX.writeFile(wb, '명렬 양식.xlsx');
      setMsg('m1', '명렬 양식.xlsx 를 내려받았어요. 예시 두 줄은 지우고 우리 반 명단을 채우세요', 'ok');
    } catch (e) { setMsg('m1', '양식을 만들지 못했어요: ' + e.message, 'bad'); }
  };

  /* ---------- step 2: read excel ---------- */
  var file = $('file'), drop = $('drop');
  $('pick').onclick = function () { file.click(); };
  file.onchange = function () { var f = file.files && file.files[0]; if (f) load(f); file.value = ''; };
  ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) load(f); });
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });

  function readBook(f) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onerror = function () { rej(new Error('파일을 읽지 못했어요')); };
      fr.onload = function () {
        try {
          var buf = fr.result, wb;
          if (/\.csv$/i.test(f.name)) {
            var txt;
            try { txt = new TextDecoder('utf-8', { fatal: true }).decode(buf); }
            catch (e) { txt = new TextDecoder('euc-kr').decode(buf); }
            wb = XLSX.read(txt.replace(/^﻿/, ''), { type: 'string', raw: true });
          } else wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
          res(wb);
        } catch (e) { rej(new Error('엑셀 파일이 아니거나 망가졌어요')); }
      };
      fr.readAsArrayBuffer(f);
    });
  }

  function parseRows(rows) {
    var warns = [], hdr = -1, i, j, c = { num: -1, name: -1, stu: -1, g1: -1, g2: -1 };
    for (i = 0; i < Math.min(rows.length, 15) && hdr < 0; i++) {
      for (j = 0; j < rows[i].length; j++) { var t = norm(rows[i][j]); if (t === '이름' || t === '성명' || t === '학생이름') { hdr = i; break; } }
    }
    if (hdr < 0) {
      for (i = 0; i < Math.min(rows.length, 3); i++) {
        for (j = 0; j < rows[i].length; j++) {
          if (/번호|이름|성명|연락|전화|휴대|보호자|학부모/.test(norm(rows[i][j]))) throw new Error('‘이름’ 열을 찾지 못했어요. 첫 줄 머리글에 ‘이름’(또는 ‘성명’)이 있어야 해요');
        }
      }
      c = { num: 0, name: 1, stu: 2, g1: 3, g2: 4 };
      warns.push('머리글(번호, 이름…)을 찾지 못해서 1열=번호, 2열=이름, 3~5열=연락처로 읽었어요');
      hdr = -1;
    } else {
      rows[hdr].forEach(function (cell, idx) {
        var t = norm(cell);
        if (c.name < 0 && (t === '이름' || t === '성명' || t === '학생이름')) c.name = idx;
        else if (c.num < 0 && (t === '번호' || t === '출석번호' || t === '번' || t === 'no' || t === 'no.')) c.num = idx;
        else if (c.g1 < 0 && /(보호자|학부모|부모)\(?1/.test(t)) c.g1 = idx;
        else if (c.g2 < 0 && /(보호자|학부모|부모)\(?2/.test(t)) c.g2 = idx;
        else if (c.stu < 0 && t.indexOf('학생') >= 0 && /(연락|전화|휴대|폰|번호|본인)/.test(t)) c.stu = idx;
      });
      if (c.stu < 0 && c.g1 < 0 && c.g2 < 0) warns.push('연락처 열(학생 연락처, 보호자1 연락처, 보호자2 연락처)을 찾지 못했어요. 머리글 이름을 확인하세요');
      else {
        if (c.stu < 0) warns.push('‘학생 연락처’ 열을 찾지 못해서 비워 뒀어요');
        if (c.g1 < 0) warns.push('‘보호자1 연락처’ 열을 찾지 못해서 비워 뒀어요');
        if (c.g2 < 0) warns.push('‘보호자2 연락처’ 열을 찾지 못해서 비워 뒀어요');
      }
    }
    var stu = [], skipped = 0, seen = {}, dup = [], junk = 0, junkEx = '';
    for (i = hdr + 1; i < rows.length; i++) {
      var row = rows[i];
      var name = String(row[c.name] == null ? '' : row[c.name]).replace(/[\u0000-\u001f]/g, '').trim();
      var ph = [c.stu, c.g1, c.g2].map(function (ci) {
        if (ci < 0) return '';
        var raw = String(row[ci] == null ? '' : row[ci]).trim(), nv = AT.normPhone(raw);
        if (raw && !nv) { junk++; if (!junkEx) junkEx = raw.slice(0, 12); }
        return nv;
      });
      if (!name) { if (ph.some(Boolean)) skipped++; continue; }
      if (name.length > 40) { name = name.slice(0, 40); warns.push((stu.length + 1) + '번째 학생 이름이 너무 길어서 40자로 잘랐어요'); }
      var n = c.num >= 0 ? parseInt(AT.digits(row[c.num]), 10) : NaN;
      if (isNaN(n) || n < 0 || n > 9999) n = stu.length + 1;
      if (seen[n]) dup.push(n); seen[n] = 1;
      stu.push({ n: n, name: name, ph: ph, g: 0 });
      if (stu.length > MAXS) throw new Error('학생이 ' + MAXS + '명보다 많아요. 한 반씩 나눠서 올려 주세요');
    }
    if (!stu.length) throw new Error('학생 이름을 찾지 못했어요. 양식의 ‘이름’ 열에 이름이 있는지 확인하세요');
    if (junk) warns.push('숫자가 없는 연락처 칸 ' + junk + '곳은 비워 뒀어요 (예: ' + junkEx + ')');
    if (skipped) warns.push('이름 없이 연락처만 있는 ' + skipped + '줄은 건너뛰었어요');
    if (dup.length) warns.push('번호가 겹치는 학생이 있어요 (' + dup.slice(0, 5).join(', ') + '번). 그대로 쓸 수는 있어요');
    return { stu: stu, warns: warns };
  }

  function load(f) {
    setMsg('m2', '읽는 중…', '');
    readBook(f).then(function (wb) {
      var rows = null, i;
      for (i = 0; i < wb.SheetNames.length && !rows; i++) {
        var r = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[i]], { header: 1, raw: false, defval: '', blankrows: false });
        if (r.length) rows = r;
      }
      if (!rows) throw new Error('엑셀에 내용이 없어요');
      var p = parseRows(rows);
      R = { cls: R ? R.cls : '', stu: p.stu, G: 3, useG: false, preset: R ? R.preset : 'd', warns: p.warns, file: f.name };
      R.rounds = AT.PRESETS[R.preset].slice();
      setMsg('m2', '', '');
      renderAll();
    }).catch(function (e) { setMsg('m2', e.message || '파일을 읽지 못했어요', 'bad'); });
  }

  /* ---------- step 3: check table ---------- */
  function counts() {
    var e = 0, b = 0, list = [];
    R.stu.forEach(function (s) {
      s.ph.forEach(function (p, j) {
        var st = AT.phoneStatus(p);
        if (st === 'err') { e++; list.push(s.n + '번 ' + s.name + ' ' + ['학생', '보호자1', '보호자2'][j]); } else if (st === 'blank') b++;
      });
    });
    return { e: e, b: b, list: list };
  }
  function td(text, cls) { return h('td', { class: cls || '', text: text }); }

  function renderInfo() {
    var f = $('fileinfo');
    f.textContent = '';
    if (!R) return;
    f.appendChild(h('div', { class: 'row' }, h('span', { style: 'color:var(--ok)' }, icon('check-circle', 18)), h('span', { style: 'font-size:14px', text: R.file + ' · ' + R.stu.length + '명' })));
    var inp = h('input', { type: 'text', maxlength: '30', value: R.cls, placeholder: '예: 1학년 3반', style: 'flex:1;min-width:140px', 'aria-label': '반 이름' });
    inp.oninput = function () { R.cls = inp.value.trim(); };
    f.appendChild(h('div', { class: 'row', style: 'margin-top:8px' }, h('span', { class: 'lbl', text: '반 이름' }), inp));
  }

  function renderTable() {
    var box = $('chk');
    box.textContent = '';
    if (!R) { box.className = 'muted'; box.textContent = '엑셀을 올리면 여기에 명렬이 나와요.'; return; }
    box.className = '';
    var c = counts();
    box.appendChild(h('div', { style: 'font-size:14px;margin-bottom:8px;color:' + (c.e ? 'var(--danger)' : 'var(--ok)'), text: '총 ' + R.stu.length + '명 · 오류 ' + c.e + '건 · 비어 있음 ' + c.b + '칸' }));
    R.warns.forEach(function (w) { box.appendChild(h('div', { class: 'msg warn', style: 'margin:0 0 4px', text: '· ' + w })); });
    var t = h('table', { class: 't' }, h('tr', null, h('th', { text: '번호' }), h('th', { text: '이름' }), h('th', { text: '학생' }), h('th', { text: '보호자1' }), h('th', { text: '보호자2' })));
    R.stu.forEach(function (s) {
      var row = h('tr', null, td(s.n), td(s.name));
      s.ph.forEach(function (p, j) {
        var st = AT.phoneStatus(p), cell;
        if (st === 'ok') cell = td(AT.fmt(p));
        else if (st === 'blank') cell = td('비어 있음', 'warn');
        else {
          var inp = h('input', { type: 'text', class: 'small-input err', value: p, 'aria-label': s.name + ' 연락처 고치기' });
          inp.onchange = function () { s.ph[j] = AT.normPhone(inp.value) || inp.value.trim(); renderTable(); };
          cell = h('td', null, inp);
        }
        row.appendChild(cell);
      });
      t.appendChild(row);
    });
    box.appendChild(h('div', { class: 'tw' }, t));
    if (c.e) box.appendChild(h('div', { class: 'msg bad', text: '고쳐야 할 칸: ' + c.list.join(', ') + '. 표에서 바로 고칠 수 있어요. 번호가 너무 짧거나 길어요.' }));
  }

  /* ---------- step 4: options ---------- */
  function renderOpts() {
    $('optcard').style.display = R ? '' : 'none';
    $('outcard').style.display = R ? '' : 'none';
    if (!R) return;
    var pr = $('presets');
    pr.textContent = '';
    [['d', '당일 체험'], ['n', '1박 2일'], ['c', '직접 만들기 (1개로 시작)']].forEach(function (p) {
      pr.appendChild(h('button', { class: 'sm' + (R.preset === p[0] ? ' on' : ''), onclick: function () { R.preset = p[0]; R.rounds = AT.PRESETS[p[0]].slice(); renderOpts(); } }, p[1]));
    });
    $('rlist').textContent = '회차: ' + R.rounds.join(' → ') + ' (폰에서 얼마든지 추가·수정·삭제할 수 있어요)';
    var ge = $('gedit');
    ge.textContent = '';
    AT.groupEditor(ge, R, function () {});
  }

  /* ---------- step 5: outputs ---------- */
  function renderOuts() {
    var host = $('outs');
    host.textContent = '';
    if (!R) return;
    [['F', '내 폰으로 보내기', 'user', '[명렬 QR 보기]를 누르고 폰 카메라로 찍으세요. 앱이 열리면서 명렬이 들어가요. QR을 못 찍으면 [명렬 코드 복사]로 카톡에 보내 폰에서 붙여넣으세요.', false],
     ['N', '교차 확인용 (이름만)', 'lock', '연락처는 들어 있지 않아요. 다른 인솔교사나 회장에게 보내세요.', true]].forEach(function (d) {
      var kind = d[0], msgId = 'mo' + kind, qrHost = h('div', { class: 'qrbox' });
      var msg = h('div', { class: 'msg', id: msgId });
      function gate() {
        var c = counts();
        if (c.e) { setMsg(msgId, '연락처 오류 ' + c.e + '건을 먼저 고쳐 주세요', 'bad'); return false; }
        return true;
      }
      function code() {
        var o = { cls: R.cls || '우리 반', stu: R.stu, G: R.G, useG: R.useG, rounds: R.rounds };
        return AT.encode(kind === 'F' ? AT.packF(o) : AT.packN(o));
      }
      var ta = h('textarea', { rows: '3', readonly: true, style: 'margin-top:8px;display:none', 'aria-label': d[1] + ' 코드' });
      host.appendChild(h('div', { class: 'box' },
        h('h2', null, icon(kind === 'F' ? 'send' : 'lock', 16), d[1]),
        h('div', { class: 'muted', style: 'margin:2px 0 8px', text: d[3] }),
        h('div', { class: 'row' },
          h('button', { class: 'pri', onclick: function () {
            if (!gate()) return;
            code().then(function (cd) {
              qrHost.textContent = '';
              try {
                cd = location.origin + location.pathname.replace(/[^\/]*$/, '') + '#' + cd;
                if (cd.length > 2300) throw new Error('long');
                qrHost.appendChild(AT.qrCanvas(cd));
                qrHost.appendChild(h('div', { class: 'muted', text: kind === 'F' ? '명렬 QR이에요. 이름과 연락처가 들어 있으니 남에게 보이지 마세요. 컴퓨터와 이어지지는 않아요. 한결이 있으면 한결의 [출석]에 뜨는 QR을 찍으세요. 아이폰은 홈 화면 앱의 [코드나 QR로 가져오기]에서 찍으세요.' : '교차 확인할 선생님의 폰 카메라로 찍게 하세요. 연락처는 들어 있지 않아요.' }));
                setMsg(msgId, '', '');
              } catch (e) { setMsg(msgId, 'QR로 만들기엔 코드가 너무 길어요. 코드 복사를 이용하세요', 'bad'); }
            });
          } }, icon('qr', 16), kind === 'F' ? '명렬 QR 보기' : 'QR 보기'),
          h('button', { onclick: function () {
            if (!gate()) return;
            code().then(function (cd) { ta.value = cd; ta.style.display = ''; return AT.copyText(cd); }).then(function (ok) {
              setMsg(msgId, ok ? '코드를 복사했어요. 카톡 나에게 보내기에 붙여넣으세요' : '복사가 막혀 있어요. 아래 코드를 직접 복사하세요', ok ? 'ok' : 'warn');
            });
          } }, icon('copy', 16), kind === 'F' ? '명렬 코드 복사' : '코드 복사'),
          !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ? null : h('button', { onclick: function () {
            if (!gate()) return;
            code().then(function (cd) {
              try { localStorage.setItem(INBOX, cd); } catch (e) { setMsg(msgId, '이 브라우저에서는 저장이 막혀 있어요', 'bad'); return; }
              location.href = 'index.html';
            });
          } }, '이 기기의 앱에 넣기')),
        ta, qrHost, msg));
    });
  }

  function renderAll() { renderInfo(); renderTable(); renderOpts(); renderOuts(); }
  window.__roster = { get R() { return R; } };
  renderAll();
})();
