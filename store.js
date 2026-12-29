/* 저장소: 서버(구글시트+드라이브) 또는 체험 모드(이 기기) — 화면 코드는 같은 함수를 씁니다. */
'use strict';
const API = ((window.CONTI_CONFIG || {}).SCRIPT_URL || '').trim();
const NS = API ? 'srv' : 'local';
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
const pref = {
  get(k, d) { try { const v = localStorage.getItem('hc_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('hc_' + k, JSON.stringify(v)); } catch { /* 저장 공간 없음 */ } }
};

/* ---------- IndexedDB (kv: 목록 사본·필기 / files: 악보 그림) ---------- */
const idb = (() => {
  let dbp;
  const open = () => dbp || (dbp = new Promise((ok, no) => {
    const r = indexedDB.open('hanbit-conti', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('files'); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  }));
  const run = async (store, mode, fn) => {
    const db = await open();
    return new Promise((ok, no) => {
      const tx = db.transaction(store, mode), req = fn(tx.objectStore(store));
      tx.oncomplete = () => ok(req.result);
      tx.onerror = tx.onabort = () => no(tx.error);
    });
  };
  return {
    get: (s, k) => run(s, 'readonly', (o) => o.get(k)),
    set: (s, k, v) => run(s, 'readwrite', (o) => o.put(v, k)),
    del: (s, k) => run(s, 'readwrite', (o) => o.delete(k))
  };
})();

const Store = (() => {
  const empty = () => ({ songs: [], contis: [], members: [], inks: [] });
  let data = empty();
  let role = API ? pref.get('role', '') : 'leader';
  const urls = new Map();

  async function call(body) {
    let res;
    try {
      res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, token: pref.get('token', '') }) });
    } catch { throw new Error('인터넷 연결을 확인해 주세요.'); }
    let json;
    try { json = await res.json(); } catch { throw new Error('서버 응답을 읽을 수 없습니다. 배포 설정을 확인해 주세요.'); }
    if (!json.ok) { if (json.auth) logout(); throw new Error(json.error || '처리하지 못했습니다.'); }
    return json;
  }
  const device = () => { let v = pref.get('dev', ''); if (!v) { v = uid() + uid(); pref.set('dev', v); } return v; };
  /* 곡을 지우면 그 곡에 올린 필기 목록도 정리 (서버 파일은 서버가 지움) */
  const dropShares = async (songId) => {
    for (const k of data.inks.filter((x) => x.songId === songId)) await idb.del('kv', 'share:' + k.id);
    data.inks = data.inks.filter((x) => x.songId !== songId);
    await persist();
  };
  const persist = () => idb.set('kv', NS + ':data', data);
  function logout() { role = ''; pref.set('role', ''); pref.set('token', ''); }

  const b64 = (blob) => new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1]);
    r.onerror = () => no(r.error);
    r.readAsDataURL(blob);
  });

  return {
    get data() { return data; },
    get role() { return role; },
    get isLeader() { return role === 'leader'; },
    logout() { logout(); data = empty(); idb.del('kv', NS + ':data'); },

    async load() {
      data = { ...empty(), ...(await idb.get('kv', NS + ':data')) };
      if (!API && !pref.get('seeded', false)) await seed();
    },
    async login(password) {
      const r = await call({ action: 'login', password });
      role = r.role; pref.set('role', r.role); pref.set('token', r.token);
      await this.sync();
    },
    async sync() {
      if (!API || !role) return;
      const r = await call({ action: 'sync', dev: device() });
      role = r.role; pref.set('role', role);
      data = { songs: r.songs, contis: r.contis, members: r.members, inks: r.inks || [] };
      await persist();
    },
    async save(type, item) {
      if (API) await call({ action: 'save', type, item });
      const list = data[type], i = list.findIndex((x) => x.id === item.id);
      const old = i >= 0 ? list[i] : null;
      if (i >= 0) list[i] = item; else list.push(item);
      await persist();
      const files = (s) => [...(s.pages || []), ...(s.chordPages || [])];
      if (type === 'songs' && old) for (const f of files(old)) if (!files(item).includes(f)) await idb.del('files', f);
    },
    async remove(type, id) {
      if (API) await call({ action: 'remove', type, id });
      const old = data[type].find((x) => x.id === id);
      data[type] = data[type].filter((x) => x.id !== id);
      await persist();
      if (type === 'songs' && old) for (const f of [...(old.pages || []), ...(old.chordPages || [])]) await idb.del('files', f);
      if (type === 'songs') await dropShares(id);
    },
    async shareInk(meta, pages) {
      const item = { ...meta, updated: today(), mine: true };
      if (API) await call({ action: 'inkshare', dev: device(), item, data: JSON.stringify(pages) });
      else await idb.set('kv', 'share:' + item.id, pages);
      data.inks = data.inks.filter((x) => x.id !== item.id).concat(item);
      await persist();
    },
    async getShare(id) {
      if (API) return JSON.parse((await call({ action: 'inkget', id })).data);
      return (await idb.get('kv', 'share:' + id)) || {};
    },
    async removeShare(id) {
      if (API) await call({ action: 'inkremove', dev: device(), id });
      else await idb.del('kv', 'share:' + id);
      data.inks = data.inks.filter((x) => x.id !== id);
      await persist();
    },
    async putFile(blob) {
      let id;
      if (API) id = (await call({ action: 'upload', mime: blob.type, data: await b64(blob) })).id;
      else id = 'l' + uid();
      await idb.set('files', id, blob);
      return id;
    },
    async fileURL(id) {
      if (urls.has(id)) return urls.get(id);
      let blob = await idb.get('files', id);
      if (!blob) {
        if (!API) throw new Error('악보 파일이 없습니다.');
        const r = await call({ action: 'file', id });
        blob = new Blob([Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0))], { type: r.mime });
        await idb.set('files', id, blob);
      }
      const u = URL.createObjectURL(blob);
      urls.set(id, u);
      return u;
    },
    getInk: async (id) => (await idb.get('kv', 'ink:' + id)) || [],
    setInk: (id, strokes) => idb.set('kv', 'ink:' + id, strokes),
    async exportAll() { return JSON.stringify({ app: 'hanbit-conti', data }, null, 1); },
    async importAll(text) {
      const j = JSON.parse(text);
      if (j.app !== 'hanbit-conti') throw new Error('찬양콘티 백업 파일이 아닙니다.');
      for (const type of ['songs', 'members', 'contis']) for (const item of j.data[type] || []) await this.save(type, item);
    }
  };

  /* 체험 모드 첫 실행 때 보여 줄 예시 (저작권이 끝난 찬송) */
  async function seed() {
    const songs = [
      { id: uid(), title: '예시 · Amazing Grace', artist: 'John Newton', key: 'G', tempo: 76, meter: '3/4', tags: '은혜, 구원', youtube: '', pages: [],
        lyrics: '[1절]\nAmazing grace, how sweet the sound\nThat saved a wretch like me\nI once was lost, but now am found\nWas blind, but now I see\n\n[2절]\n\'Twas grace that taught my heart to fear\nAnd grace my fears relieved\nHow precious did that grace appear\nThe hour I first believed',
        chords: '[1절]\nG          G7       C       G\nAmazing grace, how sweet the sound\n                Em      D\nThat saved a wretch like me\nG          G7        C        G\nI once was lost, but now am found\n           Em   D    G\nWas blind, but now I see' },
      { id: uid(), title: '예시 · Holy, Holy, Holy', artist: 'John B. Dykes', key: 'D', tempo: 96, meter: '4/4', tags: '경배, 찬양', youtube: '', pages: [],
        lyrics: '[1절]\nHoly, holy, holy! Lord God Almighty!\nEarly in the morning our song shall rise to Thee\nHoly, holy, holy! Merciful and mighty!\nGod in three persons, blessed Trinity', chords: '' }
    ];
    const members = [['인도자', '리드보컬'], ['건반 담당', '키보드'], ['드럼 담당', '드럼']].map(([name, part]) => ({ id: uid(), name, part }));
    const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
    const contis = [{ id: uid(), name: '주일 2부 예배', date: new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10), published: true,
      note: '은혜를 기억하며 예배의 자리로 나아갑니다.', team: members.map((m) => ({ name: m.name, part: m.part })),
      items: songs.map((s, i) => ({ songId: s.id, key: s.key, form: i ? 'I - V - V - O' : 'I - V1 - V2 - V1', memo: '' })) }];
    data = { ...empty(), songs, members, contis };
    await persist();
    pref.set('seeded', true);
  }
})();
