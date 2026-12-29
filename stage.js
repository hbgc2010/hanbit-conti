/* 예배 현장 화면: 찬양 모드(악보·가사·필기) · 자막 모드 · 송출 화면 · 연습 모드 */
'use strict';
const Stage = (() => {
  let el = null, cleanup = [];
  const listen = (target, type, fn) => { target.addEventListener(type, fn); cleanup.push(() => target.removeEventListener(type, fn)); };
  function open(cls, html) {
    el = document.createElement('div');
    el.className = 'stage ' + cls; el.innerHTML = html;
    document.body.appendChild(el);
    document.body.classList.add('staged');
    return el;
  }
  function close() {
    cleanup.forEach((f) => f()); cleanup = [];
    if (el) el.remove(); el = null;
    document.body.classList.remove('staged');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  function keepAwake() {
    let lock = null, alive = true;
    const req = () => navigator.wakeLock?.request('screen').then((l) => { if (alive) lock = l; else l.release(); }).catch(() => {});
    req();
    listen(document, 'visibilitychange', () => { if (!document.hidden) req(); });
    cleanup.push(() => { alive = false; lock?.release().catch(() => {}); });
  }
  const stanzas = (lyrics) => String(lyrics || '').split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);

  /* ---------- 찬양 모드 ---------- */
  function conti_(id, mode) {
    const c = conti(id);
    if (!c) return notFound();
    play(c.items.map((i) => ({ ...i, song: song(i.songId) })).filter((i) => i.song), mode, '#/conti/' + id);
  }
  function play(items, mode, back) {
    if (!items.length) { toast('곡이 없습니다.'); location.hash = back; return; }
    let at = 0, page = 0, tool = '', color = '#e5341f';
    let spread = pref.get('spread', false), size = pref.get('lsize', 28), cols = pref.get('cols', 1);
    open('play', `
      <header class="bar"><a class="sbtn" href="${back}">✕ 나가기</a><b class="title"></b><button class="sbtn" data-a="full">전체화면</button></header>
      <div class="form-strip" hidden></div>
      <main></main>
      <footer class="bar">
        <div class="songs">${items.map((it, i) => `<button class="sbtn" data-song="${i}">${i + 1}. ${esc(it.song.title)}</button>`).join('')}</div>
        <div class="row">
          <button class="sbtn" data-a="prev">◀ 이전</button><button class="sbtn" data-a="next">다음 ▶</button>
          <button class="sbtn" data-a="mode">악보/가사</button>
          <span class="only-sheet"><button class="sbtn" data-a="spread">1장/2장</button>
            <button class="sbtn" data-tool="pen">✎ 펜</button><button class="sbtn" data-tool="hi">형광펜</button><button class="sbtn" data-tool="erase">지우개</button><button class="sbtn" data-a="share">필기 공유</button>
            <button class="dot" data-color="#e5341f" style="--c:#e5341f" aria-label="빨강"></button><button class="dot" data-color="#1668d8" style="--c:#1668d8" aria-label="파랑"></button><button class="dot" data-color="#14913a" style="--c:#14913a" aria-label="초록"></button></span>
          <span class="only-lyrics"><button class="sbtn" data-a="smaller">가−</button><button class="sbtn" data-a="bigger">가+</button><button class="sbtn" data-a="cols">단 나누기</button></span>
        </div>
      </footer>`);
    const main = $('main', el);
    const shown = () => pagesOf(items[at].song, items[at].view);
    const count = () => Math.max(1, shown().length);
    const step = () => (mode === 'sheet' && spread ? 2 : 1);
    let drawing = 0;

    async function render() {
      const it = items[at], s = it.song, ticket = ++drawing;
      $('.title', el).textContent = `${at + 1}/${items.length}  ${s.title} · ${it.key}${it.memo ? '  |  ' + it.memo : ''}`;
      $$('[data-song]', el).forEach((b) => b.classList.toggle('on', +b.dataset.song === at));
      $$('[data-tool]', el).forEach((b) => b.classList.toggle('on', b.dataset.tool === tool));
      $$('[data-color]', el).forEach((b) => b.classList.toggle('on', b.dataset.color === color));
      el.classList.toggle('lyric-view', mode === 'lyrics');
      el.classList.toggle('inking', !!tool && mode === 'sheet');
      const form = it.form || s.form, strip = $('.form-strip', el);
      strip.textContent = form ? '진행  ' + form : '';
      strip.hidden = !form;
      main.innerHTML = '';
      main.className = '';
      const pages = shown();
      if (mode === 'lyrics' || !pages.length) {
        const text = mode === 'lyrics' ? s.lyrics : transpose(s.chords, s.key, it.key) || s.lyrics;
        main.className = 'text';
        const pre = document.createElement('pre');
        pre.textContent = text || '가사와 악보가 없습니다.';
        if (mode === 'lyrics') { pre.style.fontSize = size + 'px'; pre.style.columnCount = cols; }
        else pre.className = 'mono';
        main.appendChild(pre);
        return;
      }
      for (const fileId of pages.slice(page, page + step())) {
        const box = document.createElement('div');
        box.className = 'page';
        box.innerHTML = '<img alt="악보"><canvas></canvas>';
        main.appendChild(box);
        try {
          const url = await Store.fileURL(fileId), ink = await Store.getInk(fileId);
          if (ticket !== drawing) return;
          const img = $('img', box);
          img.onload = () => inkLayer(box, fileId, ink);
          img.src = url;
        } catch (e) { box.textContent = e.message; }
      }
    }

    /* 필기: 좌표를 0~1 로 저장해서 화면 크기가 달라도 같은 자리에 보입니다 */
    function inkLayer(box, fileId, strokes) {
      const cv = $('canvas', box), img = $('img', box), g = cv.getContext('2d');
      cv.width = img.naturalWidth; cv.height = img.naturalHeight;
      const paint = (s) => {
        g.save();
        g.lineCap = g.lineJoin = 'round';
        g.strokeStyle = s.c;
        g.globalAlpha = s.t === 'hi' ? 0.3 : 1;
        g.lineWidth = cv.width * (s.t === 'hi' ? 0.022 : 0.0035);
        g.beginPath();
        s.p.forEach(([x, y], i) => (i ? g.lineTo(x * cv.width, y * cv.height) : g.moveTo(x * cv.width, y * cv.height)));
        if (s.p.length === 1) g.lineTo(s.p[0][0] * cv.width + 0.1, s.p[0][1] * cv.height);
        g.stroke();
        g.restore();
      };
      const redraw = () => { g.clearRect(0, 0, cv.width, cv.height); strokes.forEach(paint); };
      const pos = (e) => { const r = cv.getBoundingClientRect(); return [+((e.clientX - r.left) / r.width).toFixed(4), +((e.clientY - r.top) / r.height).toFixed(4)]; };
      let cur = null, pointer = null;
      const erase = ([x, y]) => {
        const n = strokes.length;
        strokes = strokes.filter((s) => !s.p.some(([a, b]) => Math.hypot(a - x, (b - y) * cv.height / cv.width) < 0.02));
        if (strokes.length !== n) redraw();
      };
      cv.onpointerdown = (e) => {
        if (!tool || pointer !== null) return;
        pointer = e.pointerId; cv.setPointerCapture(pointer);
        if (tool === 'erase') { cur = null; erase(pos(e)); }
        else { cur = { t: tool, c: tool === 'hi' ? '#ffcc00' : color, p: [pos(e)] }; strokes.push(cur); }
      };
      cv.onpointermove = (e) => {
        if (e.pointerId !== pointer) return;
        if (tool === 'erase') erase(pos(e));
        else if (cur) { cur.p.push(pos(e)); redraw(); }
      };
      cv.onpointerup = cv.onpointercancel = (e) => {
        if (e.pointerId !== pointer) return;
        pointer = null; cur = null; redraw();
        Store.setInk(fileId, strokes).catch(() => toast('필기를 저장하지 못했습니다.'));
      };
      redraw();
    }

    function move(d) {
      if (mode === 'lyrics' || !shown().length) {
        const room = main.scrollHeight - main.clientHeight, down = d > 0;
        if (down ? main.scrollTop < room - 2 : main.scrollTop > 2) { main.scrollBy({ top: d * main.clientHeight * 0.85 }); return; }
        if (!items[at + d]) return;
        at += d; page = 0;
      } else if (page + d * step() >= 0 && page + d * step() < count()) page += d * step();
      else if (items[at + d]) { at += d; page = d > 0 ? 0 : Math.floor((count() - 1) / step()) * step(); }
      else return;
      render();
    }

    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) {
        if (!e.target.closest('main') || (tool && mode === 'sheet')) return;
        const x = e.clientX / innerWidth;   // 왼쪽: 이전, 오른쪽: 다음, 가운데: 메뉴 보이기/숨기기
        if (x < 0.3) move(-1); else if (x > 0.7) move(1); else el.classList.toggle('clean');
        return;
      }
      if (b.dataset.song) { at = +b.dataset.song; page = 0; return render(); }
      if (b.dataset.tool) { tool = tool === b.dataset.tool ? '' : b.dataset.tool; return render(); }
      if (b.dataset.color) { color = b.dataset.color; tool = 'pen'; return render(); }
      const a = b.dataset.a;
      if (a === 'share') { tool = ''; return InkShare.open(el, items[at].song, render); }
      if (a === 'prev') return move(-1);
      if (a === 'next') return move(1);
      if (a === 'full') return (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.() || Promise.reject()).catch(() => toast('이 기기는 전체화면을 지원하지 않습니다. 홈 화면에 추가해서 열어 주세요.'));
      if (a === 'mode') { mode = mode === 'sheet' ? 'lyrics' : 'sheet'; tool = ''; }
      if (a === 'spread') { spread = !spread; page = 0; pref.set('spread', spread); }
      if (a === 'smaller') { size = Math.max(16, size - 3); pref.set('lsize', size); }
      if (a === 'bigger') { size = Math.min(72, size + 3); pref.set('lsize', size); }
      if (a === 'cols') { cols = (cols % 3) + 1; pref.set('cols', cols); }
      render();
    });
    listen(document, 'keydown', (e) => {   // 블루투스 풋페달은 방향키·PageUp/Down 으로 동작
      if ($('.panel', el)) return;   // 필기 공유 창에 글을 쓰는 중
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); move(1); }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); move(-1); }
      else if (e.key === 'Escape') location.hash = back;
    });
    keepAwake();
    render();
  }

  /* ---------- 자막 모드 (조작) · 송출 화면 ---------- */
  const channel = () => ('BroadcastChannel' in window ? new BroadcastChannel('hanbit-subtitle') : null);

  function subtitle(id) {
    const c = conti(id);
    if (!c) return notFound();
    const slides = [];
    for (const it of c.items) {
      const s = song(it.songId); if (!s) continue;
      slides.push({ head: s.title, text: s.title, kind: 'title' });
      for (const st of stanzas(s.lyrics)) {
        const lines = st.split('\n').map((l) => l.trim()).filter((l) => l && !/^\[.*\]$/.test(l));
        const label = (st.match(/^\[(.*?)\]/) || [])[1] || '';
        for (let i = 0; i < lines.length; i += 2) slides.push({ head: s.title, label, text: lines.slice(i, i + 2).join('\n') });
      }
    }
    let at = -1, blank = false, notice = '', look = pref.get('sub', { bg: '#000000', pos: 'center', scale: 1 });
    const ch = channel();
    open('subtitle', `
      <header class="bar"><a class="sbtn" href="#/conti/${c.id}">✕ 나가기</a><b class="title">자막 · ${esc(c.name)}</b><button class="sbtn accent" data-a="open">송출 화면 열기</button></header>
      <div class="controls">
        <label>배경 <select id="bg"><option value="#000000">검정</option><option value="#00b140">크로마키 초록</option><option value="#0047bb">크로마키 파랑</option><option value="#1e2d5c">남색</option></select></label>
        <label>위치 <select id="pos"><option value="center">가운데</option><option value="end">아래</option><option value="start">위</option></select></label>
        <label>크기 <input id="scale" type="range" min="0.6" max="1.6" step="0.1"></label>
        <label class="grow">광고·기도제목 <input id="notice" placeholder="입력 후 '띄우기'" maxlength="200"></label><button class="sbtn" data-a="notice">띄우기</button>
        <button class="sbtn" data-a="blank">화면 비우기 (B)</button>
      </div>
      <ol class="slides">${slides.map((s, i) => `<li><button data-i="${i}" class="${s.kind || ''}">${s.label ? `<small>${esc(s.label)}</small>` : ''}${esc(s.text)}</button></li>`).join('')}</ol>`);
    $('#bg', el).value = look.bg; $('#pos', el).value = look.pos; $('#scale', el).value = look.scale;
    const send = () => {
      const msg = { text: blank ? '' : notice || slides[at]?.text || '', title: !notice && slides[at]?.kind === 'title', ...look };
      try { localStorage.setItem('hc_subtitle', JSON.stringify(msg)); } catch { /* 무시 */ }
      ch?.postMessage(msg);
      $$('.slides button', el).forEach((b) => b.classList.toggle('on', !blank && !notice && +b.dataset.i === at));
      $('[data-a=blank]', el).classList.toggle('on', blank);
    };
    const go = (i) => {
      if (i < 0 || i >= slides.length) return;
      at = i; blank = false; notice = '';
      send();
      $(`.slides [data-i="${i}"]`, el).scrollIntoView({ block: 'nearest' });
    };
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.i) return go(+b.dataset.i);
      if (b.dataset.a === 'open') window.open(location.pathname + '#/screen', 'hanbit-screen', 'width=960,height=540');
      if (b.dataset.a === 'blank') { blank = !blank; send(); }
      if (b.dataset.a === 'notice') { notice = $('#notice', el).value.trim(); blank = false; send(); }
    });
    el.addEventListener('input', () => { look = { bg: $('#bg', el).value, pos: $('#pos', el).value, scale: +$('#scale', el).value }; pref.set('sub', look); send(); });
    listen(document, 'keydown', (e) => {
      if (e.target.closest('input,select')) return;
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); go(at + 1); }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); go(at - 1); }
      else if (e.key.toLowerCase() === 'b' || e.key === 'ㅠ') { blank = !blank; send(); }
    });
    if (ch) { ch.onmessage = (e) => { if (e.data === 'hello') send(); }; cleanup.push(() => ch.close()); }
    keepAwake();
    send();
  }

  function screen() {
    document.body.classList.add('no-nav');
    open('screen', '<div class="caption"></div>');
    const show = (m) => {
      if (!m || !el) return;
      const cap = $('.caption', el);
      el.style.background = m.bg; el.style.justifyContent = m.pos;
      cap.style.fontSize = `${5.2 * m.scale}vw`;
      cap.textContent = m.text;
      cap.classList.toggle('is-title', !!m.title);
    };
    el.ondblclick = () => document.documentElement.requestFullscreen?.().catch(() => {});
    show(pref.get('subtitle', null));
    const ch = channel();
    if (ch) { ch.onmessage = (e) => { if (e.data !== 'hello') show(e.data); }; ch.postMessage('hello'); cleanup.push(() => ch.close()); }
    listen(window, 'storage', (e) => { if (e.key === 'hc_subtitle') show(pref.get('subtitle', null)); });
    keepAwake();
  }

  /* ---------- 연습 모드 ---------- */
  const youtubeId = (url) => (String(url || '').match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/) || [])[1];
  function practice(items, back) {
    if (!items?.length) return notFound();
    let at = 0;
    open('practice', `
      <header class="bar"><a class="sbtn" href="${back}">✕ 나가기</a><div class="songs">${items.map((it, i) => `<button class="sbtn" data-song="${i}">${i + 1}. ${esc(it.song.title)}</button>`).join('')}</div></header>
      <div class="split"><div class="sheets"></div><aside></aside></div>`);
    const render = () => {
      const { song: s, key, memo } = items[at];
      const form = items[at].form || s.form;
      $$('[data-song]', el).forEach((b) => b.classList.toggle('on', +b.dataset.song === at));
      const box = $('.sheets', el); box.innerHTML = ''; box.scrollTop = 0;
      if (form) box.appendChild(Object.assign(document.createElement('div'), { className: 'form-strip', textContent: '진행  ' + form }));
      const pages = pagesOf(s, items[at].view);
      if (pages.length) showPages(box, pages);
      else { const pre = document.createElement('pre'); pre.textContent = transpose(s.chords, s.key, key) || s.lyrics || '악보와 가사가 없습니다.'; box.appendChild(pre); }
      const vid = youtubeId(s.youtube);
      $('aside', el).innerHTML = `${vid ? `<iframe src="https://www.youtube-nocookie.com/embed/${vid}" title="참고 영상" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`
        : `<p class="empty">등록된 영상이 없습니다.</p><a class="sbtn" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${encodeURIComponent(s.title + ' 찬양')}">유튜브에서 찾기</a>`}
        <p><b>${esc(s.title)}</b><br>키 ${esc(key)}${s.tempo ? ` · ♩=${esc(s.tempo)}` : ''} · ${esc(s.meter || '')}</p>
        ${form ? `<p>진행 ${esc(form)}</p>` : ''}${memo ? `<p>${esc(memo)}</p>` : ''}`;
    };
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-song]'); if (b) { at = +b.dataset.song; render(); } });
    render();
  }

  return { conti: conti_, song: (id) => (song(id) ? play([{ song: song(id), key: song(id).key }], 'sheet', '#/song/' + id) : notFound()), subtitle, screen, practice, close };
})();
