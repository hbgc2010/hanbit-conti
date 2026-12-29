/* 필기 팀 공유 · 연결곡 · 통계 · 팀원 초대 QR */
'use strict';

/* ---------- 필기 팀 공유 (찬양 모드에서 엽니다) ---------- */
const InkShare = (() => {
  // 점을 솎아서 크기를 줄입니다
  const slim = (s) => ({ t: s.t, c: s.c, p: s.p.filter((pt, i, all) => !i || i === all.length - 1 || Math.hypot(pt[0] - all[i - 1][0], pt[1] - all[i - 1][1]) > 0.002).map(([x, y]) => [+x.toFixed(3), +y.toFixed(3)]) });

  const filesOf = (s) => [...s.pages, ...(s.chordPages || [])];

  /* 내가 직접 쓴 필기만 올립니다 (가져온 것은 뺌) */
  async function collect(s) {
    const pages = {};
    for (const f of filesOf(s)) {
      const mine = (await Store.getInk(f)).filter((x) => !x.src);
      if (mine.length) pages[f] = mine.map(slim);
    }
    return pages;
  }
  async function bring(s, id) {
    const pages = await Store.getShare(id);
    let n = 0;
    for (const f of filesOf(s)) {
      if (!pages[f]) continue;
      const keep = (await Store.getInk(f)).filter((x) => x.src !== id);
      await Store.setInk(f, keep.concat(pages[f].map((x) => ({ ...x, src: id }))));
      n++;
    }
    return n;
  }
  async function drop(s, id) {
    for (const f of filesOf(s)) await Store.setInk(f, (await Store.getInk(f)).filter((x) => x.src !== id));
  }
  async function imported(s) {
    const set = new Set();
    for (const f of filesOf(s)) for (const x of await Store.getInk(f)) if (x.src) set.add(x.src);
    return set;
  }

  function open(host, s, redraw) {
    const panel = document.createElement('div');
    panel.className = 'panel';
    host.appendChild(panel);
    const close = () => { panel.remove(); redraw(); };
    const draw = async () => {
      const have = await imported(s);
      const list = Store.data.inks.filter((k) => k.songId === s.id).sort((a, b) => b.updated.localeCompare(a.updated));
      panel.innerHTML = `<div class="sheetbox" role="dialog" aria-label="필기 팀 공유">
        <div class="head"><h2>필기 팀 공유</h2><button class="sbtn" data-a="close">닫기</button></div>
        <p class="hint">${esc(s.title)}${API ? '' : ' · 체험 모드에서는 이 기기 안에서만 보입니다.'}</p>
        <form class="share"><input name="label" placeholder="이름 (예: 인도자 큐, 드럼용)" maxlength="30" required><button class="sbtn accent">내 필기 올리기</button></form>
        <ul>${list.map((k) => `<li data-id="${k.id}"><span>${esc(k.label)}<small>${esc(k.updated)}${k.mine ? ' · 내가 올림' : ''}</small></span>
          <button class="sbtn" data-a="bring">${have.has(k.id) ? '다시 가져오기' : '가져오기'}</button>${have.has(k.id) ? '<button class="sbtn" data-a="drop">빼기</button>' : ''}
          ${k.mine || Store.isLeader ? '<button class="sbtn" data-a="remove">삭제</button>' : ''}</li>`).join('') || '<li><span>아직 올라온 필기가 없습니다.</span></li>'}</ul></div>`;
      $('form', panel).onsubmit = (e) => {
        e.preventDefault();
        const label = e.target.label.value.trim();
        busy(e.submitter, async () => {
          const pages = await collect(s);
          if (!label || !Object.keys(pages).length) return toast('올릴 필기가 없습니다. 먼저 펜으로 적어 주세요.');
          const same = Store.data.inks.find((k) => k.songId === s.id && k.label === label && k.mine);
          if (same && !confirm(`'${label}' 필기를 새 내용으로 바꿀까요?`)) return;
          await Store.shareInk({ id: same?.id || uid(), songId: s.id, label }, pages);
          toast('팀에 올렸습니다.');
          await draw();
        });
      };
    };
    panel.onclick = (e) => {
      e.stopPropagation();
      if (e.target === panel) return close();
      const b = e.target.closest('button[data-a]');
      if (!b) return;
      if (b.dataset.a === 'close') return close();
      const id = b.closest('li').dataset.id;
      busy(b, async () => {
        if (b.dataset.a === 'bring') toast((await bring(s, id)) ? '필기를 가져왔습니다.' : '악보가 바뀌어 맞는 쪽이 없습니다.');
        if (b.dataset.a === 'drop') await drop(s, id);
        if (b.dataset.a === 'remove') {
          if (!confirm('팀에 올린 이 필기를 삭제할까요?')) return;
          await Store.removeShare(id);
        }
        await draw();
      });
    };
    draw().catch((e) => toast(e.message));
  }
  return { open };
})();

/* ---------- 연결곡 (이어 부르는 곡) ---------- */
// 어느 한쪽에만 적혀 있어도 서로 연결된 것으로 봅니다
const linkedSongs = (s) => Store.data.songs.filter((o) => o.id !== s.id && ((s.links || []).includes(o.id) || (o.links || []).includes(s.id)));

function drawLinks(el, s) {
  const list = linkedSongs(s);
  const rest = Store.data.songs.filter((o) => o.id !== s.id && !list.includes(o)).sort((a, b) => a.title.localeCompare(b.title, 'ko'));
  if (!list.length && !Store.isLeader) return;
  el.innerHTML = `<h2>연결곡 <small>이어 부르는 곡</small></h2>
    <div class="list">${list.map((o) => `<div><a href="#/song/${o.id}">${esc(o.title)} <b class="key">${esc(o.key)}</b></a>${Store.isLeader ? `<button class="btn small" data-id="${o.id}">연결 해제</button>` : ''}</div>`).join('') || '<p class="empty">연결해 두면 콘티에 곡을 넣을 때 함께 넣을지 물어봅니다.</p>'}</div>
    ${Store.isLeader && rest.length ? `<select id="link-add" aria-label="연결할 곡"><option value="">+ 연결할 곡 고르기</option>${rest.map((o) => `<option value="${o.id}">${esc(o.title)}</option>`).join('')}</select>` : ''}`;
  const add = $('#link-add', el);
  if (add) add.onchange = () => busy(add, async () => {
    if (!add.value) return;
    await Store.save('songs', { ...s, links: [...(s.links || []), add.value] });
    viewSong(s.id);
  });
  el.onclick = (e) => {
    const b = e.target.closest('button[data-id]');
    if (!b) return;
    busy(b, async () => {
      const o = song(b.dataset.id);
      if ((s.links || []).includes(o.id)) await Store.save('songs', { ...s, links: s.links.filter((x) => x !== o.id) });
      if ((o.links || []).includes(s.id)) await Store.save('songs', { ...o, links: o.links.filter((x) => x !== s.id) });
      viewSong(s.id);
    });
  };
}

/* ---------- 통계 ---------- */
let statMonths = 6;
function viewStats() {
  const now = today();
  const from = new Date(now + 'T12:00');
  from.setMonth(from.getMonth() - statMonths);
  const since = statMonths ? from.toISOString().slice(0, 10) : '';
  const done = Store.data.contis.filter((c) => c.published && c.date <= now);
  const period = done.filter((c) => c.date >= since);
  const count = {}, last = {};
  for (const c of done) for (const it of c.items) if (!last[it.songId] || c.date > last[it.songId]) last[it.songId] = c.date;
  for (const c of period) for (const it of c.items) count[it.songId] = (count[it.songId] || 0) + 1;
  const songs = Store.data.songs;
  const top = songs.filter((s) => count[s.id]).sort((a, b) => count[b.id] - count[a.id] || a.title.localeCompare(b.title, 'ko')).slice(0, 10);
  const quiet = songs.filter((s) => last[s.id] && !count[s.id]).sort((a, b) => last[a.id].localeCompare(last[b.id]));
  const never = songs.filter((s) => !last[s.id]);
  const row = (s, right) => `<a href="#/song/${s.id}"><span>${esc(s.title)}</span><small>${esc(right)}</small></a>`;
  APP().innerHTML = `<div class="head"><h1>통계</h1><select id="months" aria-label="기간"><option value="3">최근 3개월</option><option value="6">최근 6개월</option><option value="12">최근 1년</option><option value="0">전체</option></select></div>
    <div class="tiles">${[['등록한 곡', songs.length], ['예배', period.length], ['부른 곡', Object.keys(count).filter((id) => song(id)).length]].map(([k, v]) => `<div class="card"><small>${k}</small><b>${v}</b></div>`).join('')}</div>
    <h2>자주 부른 곡</h2>
    ${top.length ? `<div class="list bars">${top.map((s) => `<a href="#/song/${s.id}"><span>${esc(s.title)}<i style="width:${Math.round(count[s.id] / count[top[0].id] * 100)}%"></i></span><small>${count[s.id]}회</small></a>`).join('')}</div>` : '<p class="empty">이 기간에 발행한 지난 콘티가 없습니다.</p>'}
    ${quiet.length ? `<h2>이 기간에 안 부른 곡</h2><div class="list">${quiet.slice(0, 10).map((s) => row(s, `마지막 ${last[s.id]}`)).join('')}</div>` : ''}
    ${never.length ? `<h2>아직 안 부른 곡 <small>${never.length}</small></h2><div class="list">${never.slice(0, 10).map((s) => row(s, s.key)).join('')}</div>` : ''}
    ${Store.isLeader ? `<h2>보완할 곡</h2><p class="meta">악보 없음 ${songs.filter((s) => !s.pages.length).length}곡 · 가사 없음 ${songs.filter((s) => !s.lyrics).length}곡</p>` : ''}`;
  $('#months').value = String(statMonths);
  $('#months').onchange = (e) => { statMonths = +e.target.value; viewStats(); };
}

/* ---------- 팀원 초대 ---------- */
const QR_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js';
async function qrImage(text) {
  if (!window.qrcode) await loadScript(QR_LIB);
  const q = window.qrcode(0, 'M');
  q.addData(text); q.make();
  return q.createDataURL(8, 16);
}
function drawInvite(el) {
  if (!el) return;
  const url = location.origin + location.pathname;
  if (!API || location.protocol === 'file:' || ['localhost', '127.0.0.1'].includes(location.hostname)) {
    el.innerHTML = '<h2>팀원 초대</h2><p class="meta">GitHub에 올리고 교회 서버를 연결하면 여기에 초대 QR이 나타납니다.</p>';
    return;
  }
  el.innerHTML = `<h2>팀원 초대</h2><p class="meta">QR을 찍거나 링크를 열고, <b>팀 비밀번호</b>를 입력하면 됩니다. 비밀번호는 따로 알려 주세요.</p>
    <div class="qr"><img alt="초대 QR"></div><div class="row"><button class="btn" id="copy-link">링크 복사</button></div>`;
  qrImage(url).then((src) => { $('.qr img', el).src = src; }).catch(() => { $('.qr', el).textContent = 'QR을 만들지 못했습니다. 아래 링크 복사를 써 주세요.'; });
  $('#copy-link', el).onclick = async () => {
    try { await navigator.clipboard.writeText(url); toast('링크를 복사했습니다.'); } catch { prompt('아래 링크를 복사해 주세요.', url); }
  };
}
