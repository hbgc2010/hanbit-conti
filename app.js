/* 화면: 홈 · 콘티 · 곡 · 팀 · 설정 */
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B', 'Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'];
const PARTS = ['리드보컬', '보컬', '키보드', '신디', '피아노', '베이스', '일렉기타', '어쿠스틱', '드럼', '음향', '자막'];
const APP = () => $('#app');

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3200);
}
/* 저장 같은 작업: 중복 누름을 막고 오류를 알려 줍니다 */
async function busy(btn, fn) {
  if (btn) btn.disabled = true;
  try { await fn(); } catch (e) { toast(e.message || String(e)); }
  finally { if (btn) btn.disabled = false; }
}
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const fmtDate = (s) => { if (!s) return ''; const d = new Date(s + 'T00:00'); return `${d.getMonth() + 1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]})`; };
const song = (id) => Store.data.songs.find((s) => s.id === id);
const conti = (id) => Store.data.contis.find((c) => c.id === id);
const byDateDesc = (a, b) => b.date.localeCompare(a.date);
const opts = (list, cur) => list.map((k) => `<option${k === cur ? ' selected' : ''}>${esc(k)}</option>`).join('');
const usage = () => {
  const u = {};
  for (const c of Store.data.contis) for (const it of c.items) {
    const x = u[it.songId] || (u[it.songId] = { n: 0, last: '' });
    x.n++; if (c.date > x.last) x.last = c.date;
  }
  return u;
};

/* ---------- 코드(조옮김) ---------- */
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const noteNo = (n) => (SHARP.indexOf(n) >= 0 ? SHARP.indexOf(n) : FLAT.indexOf(n));
const CHORD = /^\(?[A-G][#b]?(maj|min|m|sus|dim|aug|add|M)?\d*(sus\d|add\d|[#b]\d+)*(\/[A-G][#b]?)?\)?$/;
const isChordLine = (line) => { const t = line.replace(/[\[\]]/g, ' ').split(/[\s|\-]+/).filter(Boolean); return t.length > 0 && t.every((x) => CHORD.test(x)); };
function transpose(text, from, to) {
  const a = noteNo(String(from).replace(/m$/, '')), b = noteNo(String(to).replace(/m$/, ''));
  if (a < 0 || b < 0 || a === b) return text || '';
  const step = (b - a + 12) % 12;
  const table = /b|^F$|^(D|G|C)m$/.test(to) ? FLAT : SHARP;
  const shift = (x) => x.replace(/[A-G][#b]?/g, (n) => table[(noteNo(n) + step) % 12] ?? n);
  return String(text || '').split('\n').map((line) =>
    isChordLine(line) ? shift(line) : line.replace(/\[([^\]\n]+)\]/g, (all, x) => (CHORD.test(x) ? `[${shift(x)}]` : all))).join('\n');
}

/* ---------- 악보 파일: 사진·PDF → 쪽별 그림 ---------- */
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
function loadScript(src) {
  return new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('PDF 도구를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.')); };
    document.head.appendChild(s);
  });
}
const toJpeg = (canvas) => new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('그림을 만들지 못했습니다.'))), 'image/jpeg', 0.85));
function whiteCanvas(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  return c;
}
async function fileToPages(file) {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    if (!window.pdfjsLib) await loadScript(PDFJS + 'pdf.min.js');
    pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false, cMapUrl: PDFJS + 'cmaps/', cMapPacked: true }).promise;
    if (pdf.numPages > 12) throw new Error('PDF는 12쪽까지 올릴 수 있습니다.');
    const out = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i), base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: 1800 / Math.max(base.width, base.height) });
      const c = whiteCanvas(Math.round(vp.width), Math.round(vp.height));
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      out.push(await toJpeg(c));
    }
    return out;
  }
  let img;
  try { img = await createImageBitmap(file); } catch { throw new Error(`${file.name}: 열 수 없는 그림입니다. (JPG·PNG·PDF)`); }
  const k = Math.min(1, 2000 / Math.max(img.width, img.height));
  const c = whiteCanvas(Math.round(img.width * k), Math.round(img.height * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return [await toJpeg(c)];
}
async function showPages(el, pages) {
  for (const id of pages) {
    const img = new Image(); img.alt = '악보'; img.className = 'sheet';
    el.appendChild(img);
    try { img.src = await Store.fileURL(id); } catch (e) { img.replaceWith(Object.assign(document.createElement('p'), { textContent: e.message, className: 'empty' })); }
  }
}

/* 콘티에서 '코드보'를 고르면 코드보 그림 → 코드보 글 순서로 악보를 대체합니다. 둘 다 없으면 악보 그대로 */
function pagesOf(s, view) {
  const chart = s.chordPages || [];
  if (view === 'chords') return chart.length ? chart : s.chords ? [] : s.pages;
  return s.pages.length ? s.pages : chart;
}

/* ---------- 홈 ---------- */
function contiCard(c) {
  return `<a class="card conti-card" href="#/conti/${c.id}">
    <div class="date">${esc(fmtDate(c.date))}${c.published ? '' : '<span class="tag warn">작성 중</span>'}</div>
    <strong>${esc(c.name)}</strong>
    <p>${c.items.map((it) => esc(song(it.songId)?.title || '(삭제된 곡)')).join(' · ') || '곡이 아직 없습니다'}</p></a>`;
}
function viewHome() {
  const t = today();
  const next = Store.data.contis.filter((c) => c.date >= t).sort((a, b) => a.date.localeCompare(b.date));
  const recent = Store.data.songs.slice(-5).reverse();
  APP().innerHTML = `
    <h1>이번 주 찬양</h1>
    ${next.length ? `<div class="grid">${next.slice(0, 4).map(contiCard).join('')}</div>` : '<p class="empty">예정된 콘티가 없습니다.</p>'}
    ${next[0]?.items.length ? `<div class="row modes"><a class="btn primary" href="#/stage/${next[0].id}">찬양 모드</a><a class="btn" href="#/stage/${next[0].id}/lyrics">가사 모드</a><a class="btn" href="#/practice/${next[0].id}">연습 모드</a></div>` : ''}
    <h2>최근 추가한 곡</h2>
    <div class="list">${recent.map((s) => `<a href="#/song/${s.id}"><span>${esc(s.title)}</span><b class="key">${esc(s.key)}</b></a>`).join('') || '<p class="empty">곡을 등록해 주세요.</p>'}</div>`;
}

/* ---------- 콘티 ---------- */
function viewContis() {
  const t = today(), all = [...Store.data.contis];
  const coming = all.filter((c) => c.date >= t).sort((a, b) => a.date.localeCompare(b.date));
  const past = all.filter((c) => c.date < t).sort(byDateDesc);
  APP().innerHTML = `
    <div class="head"><h1>콘티</h1>${Store.isLeader ? '<a class="btn primary" href="#/conti/new">새 콘티</a>' : ''}</div>
    <h2>예정</h2>${coming.length ? `<div class="grid">${coming.map(contiCard).join('')}</div>` : '<p class="empty">예정된 콘티가 없습니다.</p>'}
    <h2>지난 콘티</h2>${past.length ? `<div class="grid">${past.map(contiCard).join('')}</div>` : '<p class="empty">아직 없습니다.</p>'}`;
}

function shareText(c) {
  const lines = [`[${fmtDate(c.date)} ${c.name} 콘티]`, ''];
  c.items.forEach((it, i) => {
    lines.push(`${i + 1}. ${song(it.songId)?.title || '(삭제된 곡)'} (${it.key})`);
    const form = it.form || song(it.songId)?.form;
    if (form) lines.push(`   진행: ${form}`);
    if (it.memo) lines.push(`   ${it.memo}`);
  });
  if (c.note) lines.push('', '✎ ' + c.note);
  if (c.team?.length) lines.push('', '섬김: ' + c.team.map((m) => `${m.name}(${m.part})`).join(', '));
  return lines.join('\n');
}

function viewConti(id) {
  const c = conti(id);
  if (!c) return notFound();
  APP().innerHTML = `
    <div class="head"><div><div class="date">${esc(fmtDate(c.date))}${c.published ? '' : '<span class="tag warn">작성 중 (팀원에게 안 보임)</span>'}</div><h1>${esc(c.name)}</h1></div>
      ${Store.isLeader ? `<a class="btn" href="#/conti/${c.id}/edit">편집</a>` : ''}</div>
    ${c.items.length ? `<div class="row modes"><a class="btn primary" href="#/stage/${c.id}">찬양 모드</a><a class="btn" href="#/stage/${c.id}/lyrics">가사 모드</a><a class="btn" href="#/subtitle/${c.id}">자막 모드</a><a class="btn" href="#/practice/${c.id}">연습 모드</a></div>` : ''}
    ${c.note ? `<section class="note"><h2>영성노트</h2><p>${esc(c.note)}</p></section>` : ''}
    <ol class="setlist">${c.items.map((it, i) => { const s = song(it.songId); return `
      <li class="card"><span class="no">${i + 1}</span><div class="grow">
        <a href="#/song/${it.songId}"><strong>${esc(s?.title || '(삭제된 곡)')}</strong></a>
        <div class="meta"><b class="key">${esc(it.key)}</b>${it.view === 'chords' ? ' <span class="tag">코드보</span>' : ''}${s?.tempo ? ` ♩=${esc(s.tempo)}` : ''} ${esc(s?.meter || '')}</div>
        ${it.form || s?.form ? `<div class="meta">진행 ${esc(it.form || s.form)}</div>` : ''}${it.memo ? `<div class="memo">${esc(it.memo)}</div>` : ''}
      </div></li>`; }).join('')}</ol>
    ${c.team?.length ? `<h2>섬기는 사람</h2><div class="chips">${c.team.map((m) => `<span class="chip">${esc(m.name)} <small>${esc(m.part)}</small></span>`).join('')}</div>` : ''}
    <div class="row"><button class="btn" id="share">카톡용 글 복사</button><button class="btn" id="save-offline">악보 기기에 저장</button>
      ${Store.isLeader ? '<button class="btn" id="dup">복사해서 새 콘티</button>' : ''}</div>`;
  $('#share').onclick = async () => {
    const text = shareText(c);
    try { await navigator.clipboard.writeText(text); toast('복사했습니다. 카카오톡에 붙여넣으세요.'); }
    catch { prompt('아래 글을 복사해 주세요.', text); }
  };
  $('#save-offline').onclick = (e) => busy(e.target, async () => {
    const pages = c.items.flatMap((it) => (song(it.songId) ? pagesOf(song(it.songId), it.view) : []));
    if (!pages.length) return toast('저장할 악보 그림이 없습니다.');
    for (let i = 0; i < pages.length; i++) { toast(`저장 중 ${i + 1}/${pages.length}`); await Store.fileURL(pages[i]); }
    toast('저장했습니다. 인터넷이 끊겨도 악보가 열립니다.');
  });
  const dup = $('#dup');
  if (dup) dup.onclick = () => { draft = { ...structuredClone(c), id: uid(), date: '', published: false }; location.hash = '#/conti/new'; };
}

let draft = null;
function viewContiEdit(id) {
  if (!Store.isLeader) return notFound();
  if (id && !conti(id)) return notFound();
  // 새 곡을 등록하고 돌아온 경우에는 작성 중이던 내용을 이어서 씁니다
  const c = draft && (!id || draft.id === id) ? draft : id ? structuredClone(conti(id)) : { id: uid(), name: '주일 예배', date: today(), note: '', items: [], team: [], published: false };
  draft = null;
  APP().innerHTML = `
    <h1>${id ? '콘티 편집' : '새 콘티'}</h1>
    <div class="form cols"><label>예배 이름<input id="name" value="${esc(c.name)}" maxlength="60"></label><label>날짜<input id="date" type="date" value="${esc(c.date)}"></label></div>
    <div class="form"><label>영성노트 <small>선곡에 담은 마음을 팀에 전해 주세요</small><textarea id="note" rows="4" maxlength="3000">${esc(c.note)}</textarea></label></div>
    <h2>곡 순서</h2><ol class="setlist" id="items"></ol>
    <div class="form"><label>곡 추가<input id="find" type="search" placeholder="제목·가사·키워드로 찾기" autocomplete="off"></label><div class="list" id="found"></div>
      <a href="#/song/new" id="new-song">라이브러리에 없는 곡 새로 등록</a></div>
    <h2>섬기는 사람</h2><div class="chips" id="team"></div>
    <label class="check"><input type="checkbox" id="pub"${c.published ? ' checked' : ''}> 팀원에게 발행 (끄면 리더만 보입니다)</label>
    <div class="row"><button class="btn primary" id="save">저장</button><a class="btn" href="#/${id ? 'conti/' + id : 'contis'}">취소</a>${id ? '<button class="btn danger" id="del">콘티 삭제</button>' : ''}</div>`;

  const read = () => { c.name = $('#name').value.trim(); c.date = $('#date').value; c.note = $('#note').value.trim(); c.published = $('#pub').checked; };
  const drawItems = () => {
    $('#items').innerHTML = c.items.map((it, i) => `
      <li class="card" data-i="${i}"><span class="no">${i + 1}</span><div class="grow">
        <strong>${esc(song(it.songId)?.title || '(삭제된 곡)')}</strong>
        <div class="form cols three"><label>보기<select data-f="view"><option value="">악보</option><option value="chords"${it.view === 'chords' ? ' selected' : ''}>코드보로 대체</option></select></label><label>키<select data-f="key">${opts(KEYS, it.key)}</select></label><label>진행<input data-f="form" value="${esc(it.form)}" placeholder="${esc(song(it.songId)?.form || '비우면 곡에 적은 진행')}" maxlength="200"></label></div>
        <div class="form"><input data-f="memo" value="${esc(it.memo)}" placeholder="곡 메모 (예: 2절은 건반만)" maxlength="300"></div>
      </div><div class="tools"><button data-a="up" aria-label="위로">▲</button><button data-a="down" aria-label="아래로">▼</button><button data-a="del" aria-label="빼기">✕</button></div></li>`).join('') || '<p class="empty">아래에서 곡을 찾아 추가해 주세요.</p>';
  };
  $('#items').oninput = (e) => { const f = e.target.dataset.f; if (f) c.items[e.target.closest('li').dataset.i][f] = e.target.value; };
  $('#items').onclick = (e) => {
    const a = e.target.dataset.a; if (!a) return;
    const i = +e.target.closest('li').dataset.i, j = a === 'up' ? i - 1 : i + 1;
    if (a === 'del') c.items.splice(i, 1);
    else if (c.items[j]) [c.items[i], c.items[j]] = [c.items[j], c.items[i]];
    drawItems();
  };
  const drawFound = () => {
    const q = $('#find').value.trim().toLowerCase(), u = usage();
    const list = q ? Store.data.songs.filter((s) => `${s.title} ${s.artist} ${s.lyrics} ${s.tags}`.toLowerCase().includes(q)).slice(0, 8) : [];
    $('#found').innerHTML = list.map((s) => `<button data-id="${s.id}"><span>${esc(s.title)}<small>${u[s.id] ? `최근 ${esc(u[s.id].last)}` : '처음'}</small></span><b class="key">${esc(s.key)}</b></button>`).join('');
  };
  $('#find').oninput = drawFound;
  $('#found').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const s = song(b.dataset.id);
    c.items.push({ songId: s.id, key: s.key, form: '', memo: '' });
    const more = linkedSongs(s).filter((o) => !c.items.some((i) => i.songId === o.id));
    if (more.length && confirm(`함께 부르는 곡도 넣을까요?\n${more.map((o) => '· ' + o.title).join('\n')}`)) c.items.push(...more.map((o) => ({ songId: o.id, key: o.key, form: '', memo: '' })));
    $('#find').value = ''; drawFound(); drawItems();
  };
  // 새 곡을 등록하러 가도 작성 중인 내용이 남도록 보관
  $('#new-song').onclick = () => { read(); draft = c; pref.set('returnTo', location.hash); };
  const people = [...Store.data.members];
  for (const t of c.team) if (!people.some((p) => p.name === t.name && p.part === t.part)) people.push(t);
  const on = (p) => c.team.findIndex((t) => t.name === p.name && t.part === p.part);
  const drawTeam = () => { $('#team').innerHTML = people.map((p, i) => `<button class="chip${on(p) >= 0 ? ' on' : ''}" data-i="${i}" aria-pressed="${on(p) >= 0}">${esc(p.name)} <small>${esc(p.part)}</small></button>`).join('') || '<p class="empty">팀 메뉴에서 팀원을 먼저 등록해 주세요.</p>'; };
  $('#team').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const p = people[b.dataset.i], i = on(p);
    if (i >= 0) c.team.splice(i, 1); else c.team.push({ name: p.name, part: p.part });
    drawTeam();
  };
  drawItems(); drawTeam();
  $('#save').onclick = (e) => busy(e.target, async () => {
    read();
    if (!c.name || !c.date) return toast('예배 이름과 날짜를 입력해 주세요.');
    await Store.save('contis', c);
    location.hash = '#/conti/' + c.id;
    toast('저장했습니다.');
  });
  const del = $('#del');
  if (del) del.onclick = () => { if (confirm(`'${c.name}' 콘티를 삭제할까요? 되돌릴 수 없습니다.`)) busy(del, async () => { await Store.remove('contis', c.id); location.hash = '#/contis'; }); };
}

/* ---------- 곡 ---------- */
let songFilter = { q: '', key: '', sort: 'name' };
function viewSongs() {
  APP().innerHTML = `
    <div class="head"><h1>곡 <small>${Store.data.songs.length}</small></h1><div class="actions"><a class="btn" href="#/stats">통계</a>${Store.isLeader ? '<a class="btn primary" href="#/song/new">새 곡</a>' : ''}</div></div>
    <div class="filters"><input id="q" type="search" placeholder="제목·원곡·가사·키워드" value="${esc(songFilter.q)}">
      <select id="k" aria-label="키"><option value="">모든 키</option>${opts(KEYS, songFilter.key)}</select>
      <select id="s" aria-label="정렬"><option value="name">가나다순</option><option value="new">최신순</option><option value="used">많이 부른 순</option><option value="old">오래 안 부른 순</option></select></div>
    <div class="list" id="songs"></div>`;
  $('#s').value = songFilter.sort;
  const draw = () => {
    songFilter = { q: $('#q').value, key: $('#k').value, sort: $('#s').value };
    const q = songFilter.q.trim().toLowerCase(), u = usage();
    let list = Store.data.songs.filter((s) => (!songFilter.key || s.key === songFilter.key) && (!q || `${s.title} ${s.artist} ${s.lyrics} ${s.tags}`.toLowerCase().includes(q)));
    if (songFilter.sort === 'new') list = list.slice().reverse();
    else if (songFilter.sort === 'used') list.sort((a, b) => (u[b.id]?.n || 0) - (u[a.id]?.n || 0));
    else if (songFilter.sort === 'old') list.sort((a, b) => (u[a.id]?.last || '').localeCompare(u[b.id]?.last || ''));
    else list.sort((a, b) => a.title.localeCompare(b.title, 'ko'));
    $('#songs').innerHTML = list.map((s) => `<a href="#/song/${s.id}">
      <span>${esc(s.title)}<small>${esc([s.artist, s.tags].filter(Boolean).join(' · '))}${u[s.id] ? ` · ${u[s.id].n}회, 최근 ${esc(u[s.id].last)}` : ''}</small></span>
      <b class="key">${esc(s.key)}</b></a>`).join('') || '<p class="empty">찾는 곡이 없습니다.</p>';
  };
  $('#q').oninput = $('#k').onchange = $('#s').onchange = draw;
  draw();
}

function viewSong(id) {
  const s = song(id);
  if (!s) return notFound();
  const u = usage()[id];
  APP().innerHTML = `
    <div class="head"><div><h1>${esc(s.title)}</h1><div class="meta">${esc(s.artist)} <b class="key">${esc(s.key)}</b>${s.tempo ? ` ♩=${esc(s.tempo)}` : ''} ${esc(s.meter)}${u ? ` · 콘티 ${u.n}회` : ''}</div></div>
      ${Store.isLeader ? `<a class="btn" href="#/song/${s.id}/edit">편집</a>` : ''}</div>
    <div class="row modes"><a class="btn primary" href="#/play/${s.id}">찬양 모드</a><a class="btn" href="#/practice-song/${s.id}">연습 모드</a></div>
    <div class="tabs" role="tablist"><button data-t="sheet">악보</button><button data-t="lyrics">가사</button><button data-t="chords">코드보</button></div>
    ${s.form ? `<div class="form-strip">진행 ${esc(s.form)}</div>` : ''}
    <div id="body"></div><section id="links"></section>`;
  drawLinks($('#links'), s);
  const show = (t) => {
    $$('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
    const body = $('#body'); body.innerHTML = '';
    if (t === 'sheet') {
      if (!s.pages.length) body.innerHTML = '<p class="empty">올린 악보가 없습니다.</p>';
      else showPages(body, s.pages);
    } else if (t === 'lyrics') body.innerHTML = s.lyrics ? `<pre class="lyrics">${esc(s.lyrics)}</pre>` : '<p class="empty">가사가 없습니다.</p>';
    else if (!s.chords) {
      if ((s.chordPages || []).length) showPages(body, s.chordPages);
      else body.innerHTML = '<p class="empty">코드보가 없습니다.</p>';
    } else {
      body.innerHTML = `<label class="inline">키 바꾸기 <select id="tk">${opts(KEYS.filter((k) => /m$/.test(k) === /m$/.test(s.key)), s.key)}</select></label><pre class="chords" id="ch"></pre>`;
      const draw = () => { $('#ch').textContent = transpose(s.chords, s.key, $('#tk').value); };
      $('#tk').onchange = draw; draw();
      showPages(body, s.chordPages || []);
    }
  };
  $('.tabs').onclick = (e) => { if (e.target.dataset.t) show(e.target.dataset.t); };
  show(s.pages.length ? 'sheet' : 'lyrics');
}

const TAG_IDEAS = ['경배', '찬양', '감사', '은혜', '구원', '십자가', '보혈', '회개', '결단', '헌신', '기도', '간구', '성령', '임재', '사랑', '소망', '믿음', '위로', '치유', '회복', '평안', '기쁨', '승리', '선포', '부흥', '선교', '말씀', '교제', '축복', '파송', '봉헌', '성찬', '성탄', '고난', '부활', '추수감사', '새해', '어린이', '청년', '빠른곡', '잔잔한'];
const SECTIONS = ['전주', '1절', '2절', '3절', '4절', '5절', '6절', '7절', '프리코러스', '후렴', '브릿지', '간주', '후주'];
const QUALITIES = [['', '기본'], ['m', 'm'], ['7', '7'], ['m7', 'm7'], ['M7', 'M7'], ['sus4', 'sus4'], ['sus2', 'sus2'], ['add9', 'add9'], ['6', '6'], ['dim', 'dim'], ['aug', 'aug'], ['m7b5', 'm7b5']];
const ROOTS = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'];
const sectionButtons = () => SECTIONS.map((x) => `<button type="button" class="chip" data-ins="[${x}]" data-line="1">[${x}]</button>`).join('');

/* 키워드: 추천 + 직접 입력. 돌려주는 함수를 부르면 "은혜, 경배" 모양의 글이 됩니다 */
function tagPicker(box, text) {
  const chosen = String(text || '').split(',').map((x) => x.trim()).filter(Boolean);
  const all = [...new Set([...TAG_IDEAS, ...Store.data.songs.flatMap((s) => String(s.tags || '').split(',').map((x) => x.trim()).filter(Boolean)), ...chosen])];
  box.innerHTML = `<div class="keys" id="tag-ideas"></div><div class="addline"><input id="tag-new" placeholder="직접 입력 (예: 여름수련회)" maxlength="20" aria-label="새 키워드"><button type="button" class="btn" id="tag-add">추가</button></div>`;
  const draw = () => { $('#tag-ideas', box).innerHTML = all.map((t) => `<button type="button" class="chip${chosen.includes(t) ? ' on' : ''}" aria-pressed="${chosen.includes(t)}" data-tag="${esc(t)}">${esc(t)}</button>`).join(''); };
  const add = () => {
    const input = $('#tag-new', box);
    for (const t of input.value.split(',').map((x) => x.trim()).filter(Boolean)) {
      if (!all.includes(t)) all.push(t);
      if (!chosen.includes(t)) chosen.push(t);
    }
    input.value = ''; draw();
  };
  $('#tag-ideas', box).onclick = (e) => {
    const t = e.target.dataset.tag; if (!t) return;
    if (chosen.includes(t)) chosen.splice(chosen.indexOf(t), 1); else chosen.push(t);
    draw();
  };
  $('#tag-add', box).onclick = add;
  $('#tag-new', box).onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } };
  draw();
  return () => { add(); return chosen.join(', '); };   // 입력만 하고 '추가'를 안 눌러도 저장
}

/* 가사·코드보: 구글 검색 버튼과 빠른 입력 버튼 */
function writingTools(root) {
  const pad = $('#chordpad', root);
  const drawPad = (q) => { pad.innerHTML = ROOTS.map((r) => `<button type="button" class="chip" data-ins="[${r}${q}]">${r}${q}</button>`).join(''); };
  drawPad('');
  for (const id of ['lyrics', 'chords']) { const t = $('#' + id, root); t.setSelectionRange(t.value.length, t.value.length); }
  // 버튼을 눌러도 휴대폰 자판과 커서 자리가 유지되도록
  $$('.keys[data-for]', root).forEach((k) => { k.onmousedown = (e) => e.preventDefault(); });
  $$('.field', root).forEach((field) => field.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.search || b.dataset.youtube) {
      const title = $('#title', root).value.trim();
      if (!title) { toast('곡 제목을 먼저 입력해 주세요.'); return $('#title', root).focus(); }
      const url = b.dataset.youtube ? 'https://www.youtube.com/results?search_query=' + encodeURIComponent(title)
        : 'https://www.google.com/search?q=' + encodeURIComponent(`${title} ${b.dataset.search}`);
      return void window.open(url, '_blank', 'noopener');
    }
    if (b.dataset.q !== undefined) {
      $$('[data-q]', field).forEach((x) => x.classList.toggle('on', x === b));
      return drawPad(b.dataset.q);
    }
    if (!b.dataset.ins) return;
    const t = $('#' + b.parentElement.dataset.for, root), from = t.selectionStart, to = t.selectionEnd;
    let text = b.dataset.ins;
    if (b.dataset.line) {   // 단락 표시는 새 줄에, 앞 단락과는 한 줄 띄움
      const before = t.value.slice(0, from);
      text = (!before ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n') + text + '\n';
    }
    if (t.value.length - (to - from) + text.length > t.maxLength) return toast('더 넣을 수 없습니다.');
    t.setRangeText(text, from, to, 'end');
  }));
}

/* 사진·PDF 고르기와 미리보기. 돌려주는 함수를 부르면 새 그림을 올리고 파일 ID 목록을 줍니다 */
function pageEditor(input, box, ids, picked) {
  const pages = ids.map((f) => ({ id: f }));   // 새로 고른 것은 {blob}
  const draw = () => {
    box.innerHTML = '';
    pages.forEach((p, i) => {
      const fig = document.createElement('figure');
      fig.innerHTML = `<img alt="${i + 1}쪽"><figcaption><button type="button" data-a="left" data-i="${i}" aria-label="앞으로">◀</button>${i + 1}쪽<button type="button" data-a="del" data-i="${i}" aria-label="빼기">✕</button></figcaption>`;
      box.appendChild(fig);
      if (p.blob) p.url = p.url || URL.createObjectURL(p.blob);
      (p.url ? Promise.resolve(p.url) : Store.fileURL(p.id)).then((u) => { $('img', fig).src = u; }).catch((e) => toast(e.message));
    });
  };
  box.onclick = (e) => {
    const a = e.target.dataset.a; if (!a) return;
    const i = +e.target.dataset.i;
    if (a === 'del') pages.splice(i, 1); else if (i) [pages[i - 1], pages[i]] = [pages[i], pages[i - 1]];
    draw();
  };
  input.onchange = () => busy($('#save'), async () => {
    const files = [...input.files]; input.value = '';
    for (const f of files) { toast(`${f.name} 읽는 중…`); for (const blob of await fileToPages(f)) pages.push({ blob }); draw(); }
    if (picked && files[0]) picked(files[0]);
    toast('그림을 넣었습니다. 저장을 눌러 주세요.');
  });
  draw();
  return async () => {
    for (let i = 0; i < pages.length; i++) if (!pages[i].id) { toast(`그림 올리는 중 ${i + 1}/${pages.length}`); pages[i].id = await Store.putFile(pages[i].blob); }
    return pages.map((p) => p.id);
  };
}

/* 곡 편집 화면의 연결곡. 돌려주는 함수는 고른 곡 ID 목록 */
function linkPicker(s) {
  let ids = linkedSongs(s).map((o) => o.id);
  const chips = $('#linked'), pick = $('#link-pick');
  const draw = () => {
    chips.innerHTML = ids.map((id) => `<button type="button" class="chip on" data-id="${id}">${esc(song(id).title)} ✕</button>`).join('') || '<p class="meta">아래에서 고르면 콘티에 넣을 때 함께 넣을지 물어봅니다.</p>';
    const rest = Store.data.songs.filter((o) => o.id !== s.id && !ids.includes(o.id)).sort((a, b) => a.title.localeCompare(b.title, 'ko'));
    pick.innerHTML = `<option value="">${rest.length ? '+ 연결할 곡 고르기' : '먼저 다른 곡을 등록해 주세요'}</option>${rest.map((o) => `<option value="${o.id}">${esc(o.title)}</option>`).join('')}`;
  };
  pick.onchange = () => { if (pick.value) ids.push(pick.value); draw(); };
  chips.onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) { ids = ids.filter((x) => x !== b.dataset.id); draw(); } };
  draw();
  return () => ids;
}

function viewSongEdit(id) {
  if (!Store.isLeader) return notFound();
  if (id && !song(id)) return notFound();
  const s = id ? structuredClone(song(id)) : { id: uid(), title: '', artist: '', key: 'G', tempo: '', meter: '4/4', tags: '', youtube: '', lyrics: '', chords: '', pages: [] };
  APP().innerHTML = `
    <h1>${id ? '곡 편집' : '새 곡'}</h1>
    <div class="form"><label>악보 <small>사진 또는 PDF · 여러 장 가능</small><input id="files" type="file" accept="image/*,application/pdf" multiple></label></div>
    <div class="thumbs" id="thumbs"></div>
    <div class="form cols"><label>곡 제목<input id="title" value="${esc(s.title)}" maxlength="80"></label><label>원곡·편곡<input id="artist" value="${esc(s.artist)}" maxlength="80"></label></div>
    <div class="form cols three"><label>키<select id="key">${opts(KEYS, s.key)}</select></label><label>템포(BPM)<input id="tempo" type="number" min="30" max="300" value="${esc(s.tempo)}"></label><label>박자<select id="meter">${opts(['4/4', '3/4', '6/8', '2/4', '12/8'], s.meter)}</select></label></div>
    <div class="form"><div class="field"><b>곡 진행</b> <small>악보 위에 보입니다 · 버튼을 누르거나 직접 적어 주세요</small>
        <div class="keys" id="form-keys">${SECTIONS.map((x) => `<button type="button" class="chip" data-part="${x}">${x}</button>`).join('')}<button type="button" class="chip" data-part="">⌫ 마지막 빼기</button></div>
        <input id="form" value="${esc(s.form)}" placeholder="전주 - 1절 - 후렴 - 2절 - 후렴 - 후주" maxlength="200" aria-label="곡 진행"></div>
      <div class="field"><b>키워드</b> <small>누르면 넣고, 다시 누르면 뺍니다</small><div id="tagbox"></div></div>
      <div class="field"><b>유튜브 주소</b> <small>연습 모드에서 함께 봅니다 · 검색한 영상의 주소를 복사해 붙여넣어 주세요</small>
        <div class="keys"><button type="button" class="btn small" data-youtube="1">▶ 유튜브에서 검색</button></div>
        <input id="youtube" type="url" value="${esc(s.youtube)}" maxlength="200" aria-label="유튜브 주소"></div>
      <div class="field"><b>가사</b> <small>단락 버튼을 누른 뒤 가사를 적고, 빈 줄로 단락을 나눕니다</small>
        <div class="keys"><button type="button" class="btn small" data-search="가사">🔍 구글에서 가사 검색</button></div>
        <div class="keys" data-for="lyrics">${sectionButtons()}</div>
        <textarea id="lyrics" rows="10" maxlength="8000" aria-label="가사">${esc(s.lyrics)}</textarea></div>
      <div class="field"><b>코드보</b> <small>선택 사항 · 코드 버튼을 누르면 커서 자리에 들어갑니다</small>
        <div class="keys"><button type="button" class="btn small" data-search="코드보">🔍 구글에서 코드보 검색</button></div>
        <label class="upload">코드보 그림 올리기 <small>사진 또는 PDF · 여러 장 가능</small><input id="chord-files" type="file" accept="image/*,application/pdf" multiple></label>
        <div class="thumbs" id="chord-thumbs"></div>
        <p class="meta">그림 코드보는 키를 바꿔도 코드가 바뀌지 않습니다. 콘티에서 부를 키의 코드보를 올려 주세요.</p>
        <div class="keys" data-for="chords">${sectionButtons()}</div>
        <div class="keys" id="qualities" role="group" aria-label="코드 종류">${QUALITIES.map(([q, name], i) => `<button type="button" class="chip${i ? '' : ' on'}" data-q="${q}">${name}</button>`).join('')}</div>
        <div class="keys chordpad" data-for="chords" id="chordpad"></div>
        <p class="meta">[G/B], [D/F#]처럼 베이스음이 붙는 복합 코드는 직접 입력해 주세요.</p>
        <textarea id="chords" class="mono" rows="8" maxlength="8000" aria-label="코드보">${esc(s.chords)}</textarea></div></div>
    <h2>연결곡 <small>이어 부르는 곡</small></h2>
    <div class="chips" id="linked"></div>
    <select id="link-pick" aria-label="연결할 곡"></select>
    <div class="row"><button class="btn primary" id="save">저장</button><a class="btn" href="#/${id ? 'song/' + id : 'songs'}">취소</a>${id ? '<button class="btn danger" id="del">곡 삭제</button>' : ''}</div>`;

  const sheets = pageEditor($('#files'), $('#thumbs'), s.pages, (file) => { if (!$('#title').value) $('#title').value = file.name.replace(/\.[^.]+$/, ''); });
  const charts = pageEditor($('#chord-files'), $('#chord-thumbs'), s.chordPages || []);
  const tags = tagPicker($('#tagbox'), s.tags);
  writingTools(APP());
  $('#form-keys').onclick = (e) => {
    const part = e.target.dataset.part; if (part === undefined) return;
    const list = $('#form').value.split('-').map((x) => x.trim()).filter(Boolean);
    if (part) list.push(part); else list.pop();
    $('#form').value = list.join(' - ').slice(0, 200);
  };
  const links = linkPicker(s);
  $('#save').onclick = (e) => busy(e.target, async () => {
    for (const f of ['title', 'artist', 'key', 'tempo', 'meter', 'youtube', 'form']) s[f] = $('#' + f).value.trim();
    s.tags = tags();
    s.links = links();
    s.lyrics = $('#lyrics').value.trimEnd(); s.chords = $('#chords').value.trimEnd();
    if (!s.title) return toast('곡 제목을 입력해 주세요.');
    s.pages = await sheets();
    s.chordPages = await charts();
    await Store.save('songs', s);
    // 상대 곡에만 남아 있던 연결도 해제
    for (const o of Store.data.songs.filter((o) => o.id !== s.id && (o.links || []).includes(s.id) && !s.links.includes(o.id)))
      await Store.save('songs', { ...o, links: o.links.filter((x) => x !== s.id) });
    const back = pref.get('returnTo', ''); pref.set('returnTo', '');
    if (!id && back && draft) {
      draft.items.push({ songId: s.id, key: s.key, form: '', memo: '' });
      const more = linkedSongs(s).filter((o) => !draft.items.some((i) => i.songId === o.id));
      if (more.length && confirm(`함께 부르는 곡도 넣을까요?\n${more.map((o) => '· ' + o.title).join('\n')}`)) draft.items.push(...more.map((o) => ({ songId: o.id, key: o.key, form: '', memo: '' })));
      location.hash = back;
    }
    else location.hash = '#/song/' + s.id;
    toast('저장했습니다.');
  });
  const del = $('#del');
  if (del) del.onclick = () => {
    const n = usage()[s.id]?.n;
    if (confirm(`'${s.title}' 곡을 삭제할까요?${n ? ` 콘티 ${n}곳에 들어 있습니다.` : ''} 되돌릴 수 없습니다.`)) busy(del, async () => { await Store.remove('songs', s.id); location.hash = '#/songs'; });
  };
}

/* ---------- 팀 ---------- */
function viewTeam() {
  APP().innerHTML = `<h1>찬양팀</h1>
    <div class="list">${Store.data.members.map((m) => `<div><span>${esc(m.name)}<small>${esc(m.part)}</small></span>${Store.isLeader ? `<button class="btn small" data-id="${m.id}">삭제</button>` : ''}</div>`).join('') || '<p class="empty">팀원이 없습니다.</p>'}</div>
    ${Store.isLeader ? `<h2>팀원 추가</h2><form class="filters" id="add"><input id="name" placeholder="이름" maxlength="20" required><select id="part" aria-label="포지션">${opts(PARTS)}</select><button class="btn primary">추가</button></form><section id="invite"></section>` : ''}`;
  drawInvite($('#invite'));
  if (!Store.isLeader) return;
  $('#add').onsubmit = (e) => {
    e.preventDefault();
    busy(e.submitter, async () => { await Store.save('members', { id: uid(), name: $('#name').value.trim(), part: $('#part').value }); viewTeam(); });
  };
  APP().querySelector('.list').onclick = (e) => {
    const m = Store.data.members.find((x) => x.id === e.target.dataset.id);
    if (m && confirm(`${m.name}(${m.part})님을 팀에서 뺄까요?`)) busy(e.target, async () => { await Store.remove('members', m.id); viewTeam(); });
  };
}

/* ---------- 설정·로그인 ---------- */
function viewSettings() {
  const theme = pref.get('theme', 'auto');
  APP().innerHTML = `<h1>설정</h1>
    <label class="inline">화면 색 <select id="theme"><option value="auto">기기 설정 따름</option><option value="light">밝게</option><option value="dark">어둡게</option></select></label>
    <h2>백업</h2><p class="meta">곡 정보·콘티·팀원을 파일로 저장합니다. 악보 그림은 들어가지 않습니다.</p>
    <div class="row"><button class="btn" id="export">백업 파일 받기</button>${Store.isLeader ? '<label class="btn">백업 불러오기<input id="import" type="file" accept=".json" hidden></label>' : ''}</div>
    <h2>연결</h2>${API ? `<p class="meta">교회 서버에 연결됨 · ${Store.isLeader ? '리더' : '팀원'}</p><button class="btn" id="logout">로그아웃</button>`
      : '<p class="meta">체험 모드입니다. 내용은 이 기기에만 저장됩니다. 팀과 함께 쓰려면 <b>설정방법.md</b>를 따라 연결해 주세요.</p>'}`;
  $('#theme').value = theme;
  $('#theme').onchange = (e) => { pref.set('theme', e.target.value); applyTheme(); };
  $('#export').onclick = async () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([await Store.exportAll()], { type: 'application/json' }));
    a.download = `찬양콘티-백업-${today()}.json`; a.click();
  };
  const imp = $('#import');
  if (imp) imp.onchange = () => busy(null, async () => { await Store.importAll(await imp.files[0].text()); toast('불러왔습니다.'); });
  const out = $('#logout');
  if (out) out.onclick = () => { Store.logout(); route(); };
}
function viewLogin() {
  APP().innerHTML = `<form class="login"><img class="logo-day" src="logo.webp" alt="한빛은혜교회"><img class="logo-night" src="logo-night.webp" alt="한빛은혜교회"><h1 class="brand-name">찬양콘티</h1><h1 class="brand-mobile">경배와 찬양</h1>
    <label>비밀번호<input type="password" id="pw" required autocomplete="current-password"></label><button class="btn primary">들어가기</button>
    <p class="meta">찬양팀 비밀번호 또는 리더 비밀번호를 입력해 주세요.</p></form>`;
  $('form.login').onsubmit = (e) => { e.preventDefault(); busy(e.submitter, async () => { await Store.login($('#pw').value); route(); }); };
}
const notFound = () => { APP().innerHTML = '<p class="empty">찾을 수 없습니다. <a href="#/">홈으로</a></p>'; };

/* ---------- 길 안내 ---------- */
function applyTheme() {
  const t = pref.get('theme', 'auto');
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
}
function route() {
  const [, a = '', b, c] = (location.hash || '#/').split('/');
  Stage.close();
  document.body.classList.toggle('no-nav', !Store.role);
  if (a === 'screen') return Stage.screen();
  document.body.classList.toggle('home', !a || !Store.role);
  if (!Store.role) return viewLogin();
  if (a !== 'song' && a !== 'conti') { draft = null; pref.set('returnTo', ''); }
  const nav = a.startsWith('conti') ? 'contis' : a.startsWith('song') || a === 'stats' ? 'songs' : a;
  $$('nav a').forEach((x) => x.classList.toggle('on', x.dataset.nav === nav));
  window.scrollTo(0, 0);
  if (a === 'stage') return Stage.conti(b, c === 'lyrics' ? 'lyrics' : 'sheet');
  if (a === 'play') return Stage.song(b);
  if (a === 'subtitle') return Stage.subtitle(b);
  if (a === 'practice') return Stage.practice(conti(b)?.items.map((i) => ({ ...i, song: song(i.songId) })).filter((i) => i.song), '#/conti/' + b);
  if (a === 'practice-song') return Stage.practice(song(b) ? [{ song: song(b), key: song(b).key }] : [], '#/song/' + b);
  if (a === 'contis') return viewContis();
  if (a === 'conti') return b === 'new' ? viewContiEdit() : c === 'edit' ? viewContiEdit(b) : viewConti(b);
  if (a === 'songs') return viewSongs();
  if (a === 'song') return b === 'new' ? viewSongEdit() : c === 'edit' ? viewSongEdit(b) : viewSong(b);
  if (a === 'stats') return viewStats();
  if (a === 'team') return viewTeam();
  if (a === 'settings') return viewSettings();
  return viewHome();
}

(async () => {
  applyTheme();
  try { await Store.load(); } catch (e) { toast('기기 저장소를 열 수 없습니다: ' + e.message); }
  window.addEventListener('hashchange', route);
  route();
  if (API && Store.role && !location.hash.startsWith('#/screen')) {
    try {
      await Store.sync();
      if (!/\/(edit|new|stage|play|subtitle|practice)/.test(location.hash)) route();   // 작성·연주 중에는 화면을 바꾸지 않음
    } catch (e) { toast(e.message); if (!Store.role) route(); }
  }
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
