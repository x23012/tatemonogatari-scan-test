/* たてものがたり めぐりアプリ（ビルド不要・素のJavaScript） */
'use strict';

const LS_CUR = 'tatemonoScan.current.v1';
const LS_PREF = 'tatemonoScan.pref.v1';
const LS_MONTHS = 'tatemonoScan.months.v1';
const MAX_WAYPOINTS = 9;
/** 印刷カードの点数の色（左上のマークと四すみの点の色）。カードPDFから測った値 */
const POINT_COLOR = { 6: '#1c1c1c', 5: '#f07d1a', 4: '#0f9a94', 3: '#d6337f', 2: '#1f5fb4', 1: '#3e8e45' };   // ver18 のカードの点数の色
const WARP_COLOR = '#8a8a8a';   // ワープカードのマークの色

let CARDS = [];
const BYID = new Map();
const S = {
  cur: load(LS_CUR, []),           // いま選んでいるカードID（並び＝ルート順）
  pref: Object.assign({ mode: 'transit', fromHere: false, zsort: 'kana' }, load(LS_PREF, {})),   // zsort：カード一覧の並び（ZSORT のどれか）、zdir：asc 小さい方から / desc 大きい方から
  months: load(LS_MONTHS, {}),     // カードID → スタンプの月（写真まとめ読みで入れたとき）
  zq: '', zcat: '',                       // 図鑑：しぼりこみ
};

/* ---------- 小さな道具 ---------- */
function load(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } }
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 保存できない環境 */ } }
const saveCur = () => { save(LS_CUR, S.cur); updateNav(); };   // ルートの数を下のナビにも出す
const savePref = () => save(LS_PREF, S.pref);
const saveMonths = () => save(LS_MONTHS, S.months);
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** `{漢字|よみ}` → <ruby>。UIの文言にも同じ書き方を使う */
const R = s => esc(s).replace(/\{([^|}]+)\|([^}]+)\}/g, '<ruby>$1<rt>$2</rt></ruby>');
/** ふりがなのない文に、data/yomi.json の読みでふりがなを付ける（長いことばから先に当てる）。読みがないときは、そのまま */
let YOMI = {}, YRE = null;
function setYomi(words) {
  YOMI = Object.assign({}, words, Object.fromEntries(CARDS.map(c => [c.name, c.name_ruby])));   // カードの名前は name_ruby を使う
  const keys = Object.keys(YOMI).sort((a, b) => b.length - a.length).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  YRE = keys.length ? new RegExp(`(${keys.join('|')})`) : null;
}
const RA = s => { s = String(s ?? ''); return YRE ? s.split(YRE).map((p, i) => i % 2 ? R(YOMI[p]) : esc(p)).join('') : esc(s); };
const stripRuby = s => String(s ?? '').replace(/\{([^|}]+)\|[^}]+\}/g, '$1');
const BASE = () => location.origin + location.pathname.replace(/index\.html$/, '');

let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.innerHTML = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

/* 建物の写真は著作権のため使わない。かわりに2種類の絵を使う */
/** カードの絵（イラスト版のカードの表。点数や名前つき）：一覧と、読みとったカードの確認に。illust/<id>.jpg */
const art = (c, cls = '') => `<img class="art ${cls}" src="illust/${esc(c.id)}.jpg" alt="${esc(c.name)}のカード" loading="lazy" decoding="async" width="360" height="360">`;
/** 建物のイラスト（点数や名前のない素材の絵）：選んだ後の画面（くわしい・ルート・ホーム）に。
 * big：くわしい画面用の大きい絵（art/l/、横800px）。ふだんは軽い絵（art/、横360px） */
const pic = (c, cls = '', big = false) => `<img class="pic ${cls}" src="art/${big ? 'l/' : ''}${esc(c.id)}.jpg" alt="${esc(c.name)}のイラスト" loading="lazy" decoding="async">`;
const pt = (c, big = false) => `<span class="pt${big ? ' big' : ''}" style="--c:${c.color}" aria-label="${c.points}点"><b>${c.points}</b><small>てん</small></span>`;
const gatsu = m => `${m}<ruby>月<rt>がつ</rt></ruby>`;
const CATS = ['国宝', '重要文化財', '登録有形文化財'];
/** 検索のことばが入っているか。名前（よみ・べつの名前もふくむ）と地域（市町・地区）の、選んだ方で調べる */
const matchQ = (c, q) => !q || [c.name, c.name_kana, c.other_name, c.official_name, c.city, c.region]
  .some(v => String(v || '').toLowerCase().includes(q));
/** 検索らんと、その右の「ならびかえ」ボタン（いつもとちがう並びのときは、ちがう数をバッジで出す） */
const searchBox = (id, value, ex) => `
    <div class="search-row">
      <label class="sr" for="${id}">さがす</label>
      <input class="search" id="${id}" type="search" placeholder="名前や 市・町で さがす" value="${esc(value)}" autocomplete="off">
      <button class="filter-btn" type="button" data-act="zfilter" aria-haspopup="dialog" aria-label="しぼりこみ・ならびかえ">
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>
        <b class="badge" id="zbadge" hidden></b>
      </button>
    </div>`;
/** くわしい画面の絵は、建物が大きく見えるように、横長のわくで切り取って見せる（絵そのものは切らない）。
 * ふつうは真ん中より少し上を中心にする。建物が真ん中にない絵だけ、中心（横%・縦%）を決めておく */
const ART_FOCUS = {
  0: [40, 42], 1: [64, 42], 3: [55, 40], 6: [64, 40], 7: [60, 36], 8: [40, 45], 9: [45, 45], 10: [50, 40], 11: [60, 40],
  13: [55, 50], 15: [40, 20], 16: [40, 42], 17: [45, 68], 22: [50, 32], 23: [50, 16], 27: [40, 45], 29: [50, 18],
  30: [50, 12], 31: [55, 45], 33: [50, 8], 34: [50, 26], 36: [50, 36], 44: [68, 28], 45: [50, 30],
};
/** 図鑑のページの上の部分（図鑑アプリのページの形）：名前と点数 → 金のわくの絵 → 場所 → ひとこと・説明 */
const cardHead = c => {
  const [x, y] = ART_FOCUS[c.id] || [50, 44];
  return `
    <section class="zp-sheet" style="--c:${c.color}">
      <header class="zp-head">
        <div class="zp-name"><span class="tag">${RA(c.category)}</span><h2${c.name.length > 8 ? ' class="long"' : ''}>${R(c.name_ruby)}</h2></div>
        ${pt(c)}
      </header>
      <figure class="zp-frame"><div class="zp-img" style="--fx:${x}%;--fy:${y}%">${pic(c, 'zp-pic', true)}
        <figcaption class="zp-chip">${RA(c.era)}・${RA(c.use)}</figcaption></div></figure>
      <p class="zp-meta"><span aria-hidden="true">📍</span>${RA(c.city)}<span class="zp-sep">／</span>${RA(c.region)}</p>
      <p class="zp-catch">${RA(c.catchphrase)}</p>
      <p class="zp-desc">${RA(c.description)}</p>
      ${c.other_name ? `<p class="alias">${R('べつの{名前|なまえ}')}：${RA(c.other_name)}</p>` : ''}
    </section>`;
};
/** 図鑑のページの、上にタブのような見出しがついた箱 */
const zpBox = (ico, title, body, cls = '') => `<section class="zp-box ${cls}"><h3 class="zp-tab"><span aria-hidden="true">${ico}</span>${R(title)}</h3>${body}</section>`;

/* ---------- ルート計算 ---------- */
const hasGeo = c => c && c.lat != null && c.lng != null;
const place = c => hasGeo(c) ? `${c.lat},${c.lng}` : c.map_query;
function km(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
/** 最寄りを順にたどる。start が無ければ1枚目から */
function nearestOrder(ids, start) {
  const rest = ids.map(id => BYID.get(id));
  const out = [];
  let here = start || rest.shift();
  if (!start) out.push(here);
  while (rest.length) {
    let bi = 0, bd = Infinity;
    rest.forEach((c, i) => { const d = km(here, c); if (d < bd) { bd = d; bi = i; } });
    here = rest.splice(bi, 1)[0];
    out.push(here);
  }
  return out.map(c => c.id);
}

function dirUrl(origin, dests, mode) {
  const p = new URLSearchParams({ api: '1' });
  if (origin) p.set('origin', origin);
  p.set('destination', dests[dests.length - 1]);
  if (dests.length > 1) p.set('waypoints', dests.slice(0, -1).join('|'));
  if (mode) p.set('travelmode', mode);   // 指定しないときは、のりものは Googleマップで選ぶ
  return 'https://www.google.com/maps/dir/?' + p.toString();
}
const searchUrl = c => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(place(c));

/** 経由地9か所までに区切る。fromHere なら最初の区間は出発地を空けて Googleマップに現在地を使わせる（位置は送らない） */
function segments(ids, fromHere, mode) {
  const pts = ids.map(id => place(BYID.get(id)));
  const out = [];
  if (!pts.length) return out;
  if (pts.length === 1 && !fromHere) return [{ from: 1, to: 1, url: searchUrl(BYID.get(ids[0])) }];
  let i = 0, first = true;
  while (true) {
    if (first && fromHere) {
      const chunk = pts.slice(0, MAX_WAYPOINTS + 1);
      out.push({ from: 0, to: chunk.length, url: dirUrl(null, chunk, mode) });
      i = chunk.length - 1;
    } else {
      const chunk = pts.slice(i, i + MAX_WAYPOINTS + 2);
      if (chunk.length < 2) break;
      out.push({ from: i + 1, to: i + chunk.length, url: dirUrl(chunk[0], chunk.slice(1), mode) });
      i += chunk.length - 1;
    }
    first = false;
    if (i >= pts.length - 1) break;
  }
  return out;
}
function legUrl(ids, idx, mode) {
  const to = place(BYID.get(ids[idx]));
  return dirUrl(idx === 0 ? null : place(BYID.get(ids[idx - 1])), [to], mode);
}
const shareUrl = ids => `${BASE()}?route=${ids.join(',')}`;
const parseIds = s => [...new Set(String(s || '').split(/[,\s]+/).filter(Boolean).map(Number).filter(n => Number.isInteger(n) && BYID.has(n)))];

async function shareRoute(ids) {
  const url = shareUrl(ids);
  const text = `たてものがたりのルート（${ids.length}か所）: ` + ids.map(id => BYID.get(id).name).join(' → ');
  if (navigator.share) {
    try { await navigator.share({ title: 'たてものがたり', text, url }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast('リンクをコピーしたよ'); }
  catch { window.prompt('このリンクをコピーしてね', url); }
}

function addCard(id, quiet) {
  if (!BYID.has(id)) return false;
  if (S.cur.includes(id)) { if (!quiet) toast(`${esc(BYID.get(id).name)}は もう入っているよ`); return false; }
  S.cur.push(id); saveCur();
  if (!quiet) toast(`${esc(BYID.get(id).name)}を入れたよ`);
  return true;
}
/* ---------- 画面 ---------- */
const VIEWS = {};

/* ---------- カード図鑑（見るだけ） ---------- */
let MORE = {};   // data/card_more.json：文化遺産オンラインの解説をもとにした、カードより少しくわしい情報
VIEWS.zukan = id => (id !== undefined && id !== '' ? zukanDetail(id) : zukanList());

function zukanList() {
  return {
    title: R('カード{一覧|いちらん}'), back: false,
    html: `
    <a class="btn primary" href="#/look" style="margin-bottom:12px"><span class="ico">📷</span>${R('カードをカメラで{調|しら}べる')}</a>
    ${searchBox('zq', S.zq, '岡崎')}
    <p class="count" id="zcount"></p>
    <ul class="zk-grid" id="zlist"></ul>`,
    after() {
      $('#zq').addEventListener('input', e => { S.zq = e.target.value; renderZukan(); });
      renderZukan();
    },
  };
}
/** カード一覧の並び。[キー, 名前, 小さい方からの言い方, 大きい方からの言い方]。
 * 同じ値の中は、いつも50音順（CARDS は、はじめから50音順。sort は順番をくずさない） */
const ZSORT = [
  ['kana', '50{音|おん}{順|じゅん}', 'あ → ん', 'ん → あ'],
  ['built', '{建|た}てられた{順|じゅん}', '{古|ふる}い → {新|あたら}しい', '{新|あたら}しい → {古|ふる}い'],
  ['listed', '{文化財|ぶんかざい}になった{順|じゅん}', '{古|ふる}い → {新|あたら}しい', '{新|あたら}しい → {古|ふる}い'],
  ['pts', '{点数|てんすう}の{順|じゅん}', '{低|ひく}い → {高|たか}い', '{高|たか}い → {低|ひく}い'],
];
/** 建てた年：「1927年（昭和2年）」なら1927。年がない書き方（「昭和のはじめごろ」など）は、その時代のはじめの年 */
const ERA_START = [['幕末', 1853], ['昭和', 1926], ['大正', 1912], ['明治', 1868], ['江戸', 1603]];
function builtYear(c) {
  const t = (MORE[c.id] || {}).built || '', m = t.match(/(\d{4})年|（(\d{4})〜/);
  if (m) return Number(m[1] || m[2]);
  const e = ERA_START.find(([k]) => t.startsWith(k)) || ERA_START.find(([k]) => (c.era || '').includes(k));
  return e ? e[1] : 9999;
}
/** 文化財になった日：いちばん早い日（年月日を 19990217 のような数に） */
function listedDay(c) {
  const ds = ((MORE[c.id] || {}).listed || []).map(t => t.match(/(\d{4})年(\d+)月(\d+)日/)).filter(Boolean).map(m => +m[1] * 10000 + +m[2] * 100 + +m[3]);
  return ds.length ? Math.min(...ds) : 99999999;
}
const SORT_KEY = { built: builtYear, listed: listedDay, pts: c => c.points };
const zdir = () => S.pref.zdir || (S.pref.zsort === 'pts' ? 'desc' : 'asc');   // 前の「点数の高い順」は、高い方からのまま
function zukanOrder() {
  const k = SORT_KEY[S.pref.zsort], sign = zdir() === 'desc' ? -1 : 1;
  if (!k) return sign > 0 ? CARDS : [...CARDS].reverse();
  return [...CARDS].sort((a, b) => sign * (k(a) - k(b)));
}
const zsortInfo = () => ZSORT.find(z => z[0] === S.pref.zsort) || ZSORT[0];
/** ならびかえのシート */
function zfilterSheet() {
  const [key, , up, down] = zsortInfo(), dir = zdir();
  const cats = [['', 'すべて'], ...CATS.map(v => [v, v])];
  return `<div class="sheet-head"><h2>${R('しぼりこみ・ならびかえ')}</h2><button class="sheet-x" type="button" data-act="zclose" aria-label="とじる">×</button></div>
    <h3>${R('{区分|くぶん}')}</h3>
    <div class="chips wrap" role="radiogroup">${cats.map(([v, l]) => `<button class="chip" type="button" role="radio" data-act="zcat" data-v="${v}" aria-checked="${S.zcat === v}" aria-pressed="${S.zcat === v}">${l}</button>`).join('')}</div>
    <h3>${R('{何|なに}の{順|じゅん}に{並|なら}べる？')}</h3>
    <div class="opt-list" role="radiogroup">${ZSORT.map(([v, l]) => `<button class="opt" type="button" role="radio" data-act="zsort" data-v="${v}" aria-checked="${v === key}"><span>${R(l)}</span></button>`).join('')}</div>
    <h3>${R('{向|む}き')}</h3>
    <div class="seg" role="radiogroup">
      <button type="button" role="radio" data-act="zdir" data-v="asc" aria-checked="${dir === 'asc'}">${R(up)}</button>
      <button type="button" role="radio" data-act="zdir" data-v="desc" aria-checked="${dir === 'desc'}">${R(down)}</button>
    </div>
    <div class="sheet-foot"><button class="btn" type="button" data-act="zreset">${R('もとにもどす')}</button><button class="btn primary" type="button" data-act="zclose" id="zshow"></button></div>`;
}
function openZfilter() {
  let d = $('#zsheet');
  if (!d) { d = document.createElement('dialog'); d.id = 'zsheet'; d.className = 'sheet'; document.body.append(d);
    d.addEventListener('click', e => { if (e.target === d) d.close(); });   // 外がわをおすと、とじる
  }
  d.innerHTML = zfilterSheet(); updateZshow(); d.showModal();
}
function refreshZfilter() {
  const d = $('#zsheet'), f = document.activeElement, act = f && f.dataset.act, v = f && f.dataset.v;
  renderZukan();
  if (d && d.open) { d.innerHTML = zfilterSheet(); updateZshow(); const g = d.querySelector(`[data-act="${act}"][data-v="${v}"]`); if (g) g.focus(); }   // 書きかえても、おしたボタンにフォーカスをもどす
}
addEventListener('hashchange', () => { const d = $('#zsheet'); if (d && d.open) d.close(); });
const updateZshow = () => { const b = $('#zshow'); if (b) b.textContent = `${$('#zlist') ? $('#zlist').querySelectorAll('a.zk').length : CARDS.length}まいを見る`; };
function renderZukan() {
  const q = S.zq.trim().toLowerCase();
  const list = zukanOrder().filter(c => (!S.zcat || c.category === S.zcat) && matchQ(c, q));
  $('#zlist').innerHTML = list.map(c => { const on = S.cur.includes(c.id); return `<li class="${on ? 'on' : ''}"><a class="zk" href="#/zukan/${c.id}" style="--c:${c.color}">
      ${art(c, 'zk-ph')}
      <span class="zk-nm">${R(c.name_ruby)}</span>
      <span class="zk-sub">${RA(c.city)}</span>
    </a></li>`; }).join('') || `<li class="empty">見つからなかったよ。ことばを かえてみてね。</li>`;
  const [key, name, up, down] = zsortInfo(), dir = zdir();
  $('#zcount').innerHTML = `${S.zcat ? esc(S.zcat) + ' ' : ''}${list.length}まい ・ ${R(name)}（${R(dir === 'asc' ? up : down)}）`;
  const n = !!S.zcat + (key !== 'kana') + (dir !== 'asc'), b = $('#zbadge');   // いつも（区分すべて・50音順 あ→ん）とちがう数
  if (b) { b.hidden = !n; b.textContent = n; }
  updateZshow();
}

function zukanDetail(id) {
  const c = BYID.get(Number(id));
  if (!c) return VIEWS.notfound();
  const m = MORE[c.id] || {};
  const order = zukanOrder(), i = order.indexOf(c), prev = order[i - 1], next = order[i + 1];   // となりは、一覧で選んだ並びのとおり
  const fact = (k, v, plain) => v ? `<dt>${R(k)}</dt><dd>${plain ? esc(v) : RA(v)}</dd>` : '';   // 住所は読みがむずかしい地名が多いので、ふりがなを付けない
  return {
    title: R('カード{図鑑|ずかん}'), back: true,
    html: `${cardHead(c)}
    ${zpBox('🔍', 'きほんデータ', `<dl class="facts">
      ${fact('{建|た}てた{年|とし}', m.built)}
      ${fact('つくった{人|ひと}', m.by)}
      ${fact('{時代|じだい}', c.era)}
      ${fact('{使|つか}いみち', c.use)}
      ${fact('つくり', c.structure)}
      ${fact('ばしょ', m.address || `${c.city}（${c.region}）`, !!m.address)}
      ${m.listed && m.listed.length ? `<dt>${R('{文化財|ぶんかざい}に')}<br>${R('なった{日|ひ}')}</dt><dd>${m.listed.map(RA).join('<br>')}</dd>` : ''}
    </dl>`)}
    ${m.more ? zpBox('📖', 'もう{少|すこ}しくわしく', `<p class="zp-text">${RA(m.more)}</p>`) : ''}
    ${m.look && m.look.length ? zpBox('👀', '{見|み}どころ', `<ul class="zk-look">${m.look.map(t => `<li>${RA(t)}</li>`).join('')}</ul>`) : ''}
    ${c.heritage_url ? `<section class="zk-online">
      <h3>${R('もっと{知|し}りたいときは')}</h3>
      <p>${R('{文化庁|ぶんかちょう}の「{文化遺産|ぶんかいさん}オンライン」に、{正式|せいしき}な{説明|せつめい}がのっているよ。')}</p>
      <a class="btn primary" href="${esc(c.heritage_url)}" target="_blank" rel="noopener"><span class="ico">🏛️</span>${R('{文化遺産|ぶんかいさん}オンラインで{見|み}る')}</a>
    </section>` : ''}
    <nav class="zk-pn" aria-label="となりのカード">
      ${prev ? `<button class="btn small" type="button" data-act="zgo" data-id="${prev.id}" data-dir="prev"><span aria-hidden="true">‹</span><span class="pn-nm">${esc(prev.name)}</span></button>` : '<span></span>'}
      <p class="zk-swipe"><b class="zk-no">${i + 1} / ${order.length}</b><span>${R('スライドで{隣|となり}の{文化財|ぶんかざい}へ')}</span></p>
      ${next ? `<button class="btn small" type="button" data-act="zgo" data-id="${next.id}" data-dir="next"><span class="pn-nm">${esc(next.name)}</span><span aria-hidden="true">›</span></button>` : '<span></span>'}
    </nav>
    <div class="zp-mini" id="zpMini" aria-hidden="true" style="--c:${c.color}"><div class="zp-mini-row">
      ${prev ? `<button class="zp-arrow" type="button" data-act="zgo" data-id="${prev.id}" data-dir="prev" tabindex="-1" aria-label="となりの文化財（${esc(prev.name)}）へ"><span aria-hidden="true">‹</span></button>` : '<span class="zp-arrow off"></span>'}
      <div class="zp-mini-in">
      <div class="zp-mini-img">${pic(c, 'zp-mini-pic')}</div>
      <div class="zp-mini-nm"><span class="tag">${RA(c.category)}</span><b>${R(c.name_ruby)}</b></div>
      ${c.heritage_url ? `<a class="zp-mini-on" href="${esc(c.heritage_url)}" target="_blank" rel="noopener" tabindex="-1"><span aria-hidden="true">🏛️</span><span>${R('{文化遺産|ぶんかいさん}')}<br>オンライン</span></a>` : ''}
      </div>
      ${next ? `<button class="zp-arrow" type="button" data-act="zgo" data-id="${next.id}" data-dir="next" tabindex="-1" aria-label="となりの文化財（${esc(next.name)}）へ"><span aria-hidden="true">›</span></button>` : '<span class="zp-arrow off"></span>'}
    </div></div>
    <div class="dock detail-dock"><div class="dock-in">
      <a class="btn dk-map" href="${searchUrl(c)}" target="_blank" rel="noopener" aria-label="${esc(c.name)}を地図で見る"><span class="dk-ico" aria-hidden="true">📍</span><span>${R('{地図|ちず}で{見|み}る')}</span></a>
      ${S.cur.includes(c.id)
        ? `<button class="btn dk-route on" data-act="toggleDetail" data-id="${c.id}"><span class="dk-ico" aria-hidden="true">✓</span><span>${R('ルートに{入|い}れた')}<small>${R('おすと、はずします')}</small></span></button>`
        : `<button class="btn primary dk-route" data-act="toggleDetail" data-id="${c.id}"><span class="dk-ico" aria-hidden="true">＋</span><span>${R('ルートに{入|い}れる')}</span></button>`}
    </div></div>`,
    after: zpMiniWatch,
  };
}
/** 大きな絵が上に流れて見えなくなったら、下の「地図で見る・ルートに入れる」のすぐ上に、小さな帯（絵・区分・名前・文化遺産オンライン）を出す。
 * 左右の矢印は、スライドで隣の文化財へ行けることの目じるし（おしても移れる） */
let zpObs = null;
function zpMiniWatch() {
  if (zpObs) zpObs.disconnect();
  const mini = $('#zpMini'), frame = document.querySelector('.zp-frame'), bar = $('#bar');
  if (!mini || !frame || !('IntersectionObserver' in window)) return;
  const top = bar ? bar.offsetHeight : 58, dock = document.querySelector('.detail-dock');
  const place = () => { if (dock) mini.style.bottom = Math.max(0, innerHeight - dock.getBoundingClientRect().top) + 'px'; };
  place(); addEventListener('resize', place);
  zpObs = new IntersectionObserver(([e]) => {
    const show = !e.isIntersecting && e.boundingClientRect.top < top;   // 絵が上に出ていったときだけ（下にあるときは出さない）
    mini.classList.toggle('show', show); mini.setAttribute('aria-hidden', !show);
    if (show) place();
    mini.querySelectorAll('a, button').forEach(a => a.tabIndex = show ? 0 : -1);
  }, { rootMargin: `-${top}px 0px 0px 0px`, threshold: 0 });
  zpObs.observe(frame);
}

/** 「どんな旅か」の箱。tripText.js（trip_text.json のテーマと文の部品）で、カードの組み合わせからタイトルと本文を作る。
 * short: タイトルだけ（写真の確認画面用） */
let TRIP = null;
function tabiBox(items, short) {
  if (typeof TripText === 'undefined' || !TRIP) return '';
  const ids = items.map(x => x.card && x.card.id).filter(id => typeof id === 'number');
  const t = TripText.describeTrip(ids, TRIP, { cards: CARDS });
  if (!t) return '';
  return `<section class="tabi">
    <p class="tabi-label">${R('あなたの{旅|たび}')}</p>
    <h3 class="tabi-title">${RA(t.title)}</h3>
    ${short ? '' : `<p class="tabi-text">${RA(t.text)}</p>`}
  </section>`;
}

/** kind: 'cur' いまのルート / 'x' 共有されたもの */
VIEWS.route = (kind, arg) => {
  let ids;
  if (kind === 'x') ids = parseIds(decodeURIComponent(arg || ''));
  else ids = S.cur;
  const editable = !kind || kind === 'cur';
  const allGeo = ids.length > 1 && ids.every(id => hasGeo(BYID.get(id)));
  const total = ids.reduce((a, id) => a + BYID.get(id).points, 0);
  const segs = segments(ids, false, null);   // 1枚目の建物から出発。のりものは Googleマップの方で選ぶ

  if (!ids.length) return {
    title: R('ルートの{確認|かくにん}'), back: false,
    html: `<div class="empty"><p style="font-size:44px;margin:0">🃏</p><p>${R('まだカードが{入|はい}っていないよ。')}</p></div>
      <div class="stack"><a class="btn primary" href="#/photo"><span class="ico">📷</span>${R('カメラで{読|よ}む')}</a><a class="btn" href="#/zukan"><span class="ico">📖</span>${R('カード{一覧|いちらん}から{足|た}す')}</a></div>`,
  };

  const stop = (id, i) => {
    const c = BYID.get(id);
    return `<li class="stop" style="--c:${c.color}">
      <span class="no">${i + 1}</span>
      <div class="card">
        <div class="top">${pic(c, 'thumb')}<div style="flex:1;min-width:0"><button class="nm" data-act="detail" data-id="${c.id}">${R(c.name_ruby)}</button><div class="muted" style="font-size:13px">${editable && S.months[c.id] ? `<span class="month">${gatsu(S.months[c.id])}</span> ` : ''}${RA(c.city)}</div></div>${pt(c)}</div>
        <div class="tools">
          ${editable ? `<button class="ibtn" data-act="up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="上へ">▲</button>
          <button class="ibtn" data-act="down" data-i="${i}" ${i === ids.length - 1 ? 'disabled' : ''} aria-label="下へ">▼</button>
          <button class="ibtn" data-act="remove" data-i="${i}" aria-label="けす">✕</button>` : ''}
          <a class="ibtn go" href="${legUrl(ids, i, null)}" target="_blank" rel="noopener" aria-label="${i === 0 ? '' : `${i}ばんから`}${esc(c.name)}への行き方">${R('{行|い}き{方|かた} ›')}</a>
        </div>
      </div>
    </li>`;
  };

  return {
    title: kind === 'x' ? R('{届|とど}いたルート') : R('ルートの{確認|かくにん}'),
    back: kind === 'x',   // 自分のルートは下のメニューの1つ
    html: `
    ${kind === 'x' ? `<div class="banner">${R('ルートが{届|とど}いたよ！「このルートを{直|なお}す」で、{自分|じぶん}のルートにできるよ。')}</div>` : ''}
    <p><b>${ids.length}か所</b> ・ ${R('カードの{点数|てんすう}')} ${total}てん</p>
    ${tabiBox(ids.map(id => ({ card: BYID.get(id), month: editable ? S.months[id] : undefined })))}
    ${editable && ids.length > 1 ? (allGeo
      ? `<button class="btn small" data-act="sort" style="width:100%;margin-bottom:8px">📍 ${R('{近|ちか}い{順|じゅん}に{並|なら}べる')}</button>`
      : `<p class="note">${R('{近|ちか}い{順|じゅん}に{並|なら}べる{機能|きのう}は、{場所|ばしょ}のデータが{入|はい}ったら{使|つか}えるよ。いまは{選|えら}んだ{順|じゅん}。▲▼で{入|い}れかえてね。')}</p>`) : ''}
    <ol class="stops">${ids.map(stop).join('')}</ol>

    <section class="nav-go">
      <div class="stack">
        ${segs.map((s, k) => `<a class="btn primary" href="${s.url}" target="_blank" rel="noopener"><span class="ico">🧭</span>${segs.length > 1 ? `${k + 1}つめの区間（${s.from ? s.from : '今いる場所'}→${s.to}）` : R('{案内|あんない}をはじめる')}</a>`).join('')}
      </div>
      ${segs.length > 1 ? `<p class="note">${R('{一度|いちど}に{寄|よ}れるのは9か{所|しょ}までなので、{区間|くかん}に{分|わ}けたよ。')}</p>` : ''}
    </section>

    <button class="btn" data-act="share" data-ids="${ids.join(',')}" style="width:100%"><span class="ico">📤</span>${R('{共有|きょうゆう}')}</button>
    <div class="stack" style="margin-top:14px">
      ${editable
        ? `<a class="btn ghost" href="#/zukan">＋ ${R('カード{一覧|いちらん}から{足|た}す')}</a><button class="btn ghost" data-act="clear">${R('ルートをぜんぶ{消|け}す')}</button>`
        : `<button class="btn ghost" data-act="edit" data-ids="${ids.join(',')}">✏️ ${R('このルートを{直|なお}す')}</button>`}
    </div>`,
  };
};

/** カメラで調べる：プレイ中に「このカードなんだろう？」と思ったとき用。ルートには入れず、図鑑のページを開く */
VIEWS.look = () => ({
  title: R('カードを{調|しら}べる'), back: true,
  html: `
  <div class="cam" id="cam"><video id="video" playsinline muted></video>
    <div class="frame" hidden id="frame"><i></i><i></i><i></i><i></i></div>
    <div class="msg" id="camMsg">${R('カメラを{準備|じゅんび}しているよ…')}</div>
  </div>
  <p class="scan-status" id="scanStatus">${R('カードを{枠|わく}にぴったり{合|あ}わせてね')}</p>
  <div id="cand" class="cand" hidden></div>
  <p class="muted" style="font-size:14px">${R('{明|あか}るい{所|ところ}で、{真上|まうえ}から{映|うつ}すと{読|よ}みやすいよ。{読|よ}めないときは「ずかん」の{検索|けんさく}を{使|つか}ってね。')}</p>`,
  after() { startScan(); },
});

VIEWS.photo = () => ({
  title: R('カメラで{読|よ}む'), back: false,   // 最初の画面（下のメニューで行き来する）
  html: `
  <div class="row">
    <label class="btn primary" style="cursor:pointer"><span class="ico">📷</span>${R('{写真|しゃしん}を{撮|と}る')}<input type="file" accept="image/*" capture="environment" class="photo-in" hidden></label>
    <label class="btn" style="cursor:pointer"><span class="ico">🖼️</span>${R('アルバム')}<input type="file" accept="image/*" class="photo-in" hidden></label>
  </div>
  <a class="btn" href="#/mscan" style="width:100%;margin-top:8px"><span class="ico">🎥</span>${R('{写真|しゃしん}を{撮|と}らずにスキャン（ためし）')}</a>
  <div id="photoOut"></div>
  <section class="panel photo-more">
    <h3>${R('カード{一覧|いちらん}から{足|た}す')}</h3>
    <a class="btn" href="#/zukan" style="width:100%"><span class="ico">📖</span>${R('カード{一覧|いちらん}を{開|ひら}く')}</a>
  </section>`,
  after() {
    document.querySelectorAll('.photo-in').forEach(i => i.addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) readPhoto(f); }));
    if (photoState.res) renderPhotoResult();
  },
});

/* ---------- 遊び方（説明書 A4 表裏 と同じ順番・同じ絵。絵は説明書から切り出し） ---------- */
VIEWS.rules = () => {
  const img = (name, alt, cls = '') => `<img class="rimg ${cls}" src="img/rules/${name}.jpg" alt="${alt}" loading="lazy" decoding="async">`;
  const step = (n, head, body, pic) => `<div class="rstep"><div class="rstep-t"><h3><span class="rnum">${n}</span><span>${R(head)}</span></h3>${body ? `<p>${R(body)}</p>` : ''}</div>${pic || ''}</div>`;
  const point = (t, cls = '') => `<p class="rpoint ${cls}"><b>${cls ? 'ちゅうい' : 'ポイント'}</b>${R(t)}</p>`;
  const h2 = (n, t, sub) => `<h2 class="rh"><span class="rh-n">${n}</span><span>${R(t)}</span></h2>${sub ? `<p class="muted rh-sub">${R(sub)}</p>` : ''}`;
  return {
    title: R('{遊|あそ}び{方|かた}'), back: false,
    html: `<div class="rules">
  ${h2(1, 'どんなゲーム？')}
  <div class="rgrid3">
    <figure>${img('game-1', '裏向きのカードをめくる')}<figcaption><b>${R('① {裏向|うらむ}きのカードをめくる')}</b></figcaption></figure>
    <figure>${img('game-2', 'カードにスタンプを置く')}<figcaption><b>${R('② スタンプを{置|お}いて{自分|じぶん}のものに')}</b></figcaption></figure>
    <figure>${img('game-3', '強い数字のスタンプをならべて置く')}<figcaption><b>${R('③ ならべて{置|お}いて、{強|つよ}い{数字|すうじ}でうばい{合|あ}う')}</b></figcaption></figure>
  </div>
  <p class="rgoal">${R('12{枚|まい}のスタンプをぜんぶ{置|お}きおわったとき、{持|も}っている{建物|たてもの}の{点数|てんすう}の{合計|ごうけい}がいちばん{多|おお}い{人|ひと}の{勝|か}ち！')}</p>

  ${h2(2, '{入|はい}っているもの')}
  <ul class="ritems">
    <li>${img('item-cards', '文化財カード')}<div><b>${R('{文化財|ぶんかざい}カード')}</b><span class="rcount">${R('47{枚|まい}')}</span></div></li>
    <li>${img('item-bus', '観光バス')}<div><b>${R('{観光|かんこう}バス')}</b><span class="rcount">${R('2{枚|まい}')}</span></div></li>
    <li>${img('item-stamps', 'スタンプ')}<div><b>${R('スタンプ')}</b><span class="rcount">${R('1〜12×4{色|しょく}')}</span></div></li>
    <li><div class="rpieces" role="img" aria-label="移動コマ4色">${SC_COLORS.map(k => scPiece(k, null, false)).join('')}</div><div><b>${R('{移動|いどう}コマ')}</b><span class="rcount">${R('4{個|こ}')}</span></div></li>
    <li>${img('item-dice', 'サイコロ')}<div><b>${R('サイコロ')}</b><span class="rcount">${R('1{個|こ}')}</span></div></li>
    <li>${img('item-donden', 'どんでん返しカード ふつうとどんでん返し')}<div><b>${R('どんでん{返|がえ}しカード')}</b><span class="rcount">${R('1{枚|まい}（{表|おもて}と{裏|うら}）')}</span></div></li>
  </ul>

  ${h2(3, 'カードの{見|み}かた')}
  <div class="rcard">${img('card-parts', 'カードの見かた ①点数 ②名前 ③建物の絵 ④ひとことの説明')}
    <ol class="rparts"><li><b>${R('{点数|てんすう}（1〜6{点|てん}）')}</b></li>
    <li><b>${R('{名前|なまえ}')}</b></li>
    <li><b>${R('{建物|たてもの}の{絵|え}')}</b></li>
    <li><b>${R('ひとことの{説明|せつめい}')}</b></li></ol></div>
  <div class="rcount-box"><b>${R('{点数|てんすう}の{色|いろ}と{枚数|まいすう}')}</b>
    <ul class="rcounts">${[1, 2, 3, 4, 5, 6].map(n => `<li><span class="rpt" style="background:${POINT_COLOR[n]}">${n}<small>${R('{点|てん}')}</small></span><b>${CARDS.filter(c => c.points === n).length}</b>${R('{枚|まい}')}</li>`).join('')}</ul>
    <p>${R(`{文化財|ぶんかざい}カード ${CARDS.length}{枚|まい}。ほかに、{観光|かんこう}バス（1{点|てん}）が2{枚|まい}。`)}</p></div>
  <div class="rgrid2">
    <figure>${img('item-bus', '観光バス')}<figcaption><b>${R('{観光|かんこう}バスは1{点|てん}。')}</b></figcaption></figure>
    <figure>${img('card-back', 'カードの裏')}<figcaption><b>${R('{裏|うら}はぜんぶ{同|おな}じもよう。ぜんぶで49{枚|まい}。')}</b></figcaption></figure>
  </div>

  ${h2(4, 'じゅんび')}
  ${step(1, 'カードをならべる', 'カード49{枚|まい}をまぜて、{裏向|うらむ}きのまま、たて7・よこ7にならべる。', img('prep-1', '7×7にならべたカード', 'sq'))}
  ${step(2, '{色|いろ}を{決|き}める', '{自分|じぶん}の{色|いろ}のスタンプ12{枚|まい}と{移動|いどう}コマを{受|う}け{取|と}る。くろ・あか・あお・みどりの4{色|しょく}。', img('prep-2', 'スタンプ12枚'))}
  ${step(3, 'どんでん{返|がえ}しカードを{置|お}く', '「ふつう」の{面|めん}を{上|うえ}にして、{横|よこ}に{置|お}く。', img('prep-3', 'どんでん返しカードのふつうの面', 'sm'))}
  ${step(4, '{順番|じゅんばん}を{決|き}める', 'じゃんけんで1{番|ばん}を{決|き}める。1{番|ばん}の{左|ひだり}どなりが2{番|ばん}…と{時計回|とけいまわ}り。', `<div class="rseat" role="img" aria-label="1番あか、左どなりが2番あお、3番くろ、4番みどりの時計回り">
      <img class="rimg" src="img/rules/prep-1.jpg" alt="" loading="lazy" decoding="async">
      ${[['red', 1, 'top'], ['blue', 2, 'left'], ['black', 3, 'bottom'], ['green', 4, 'right']].map(([k, n, pos]) => `<span class="rseat-p ${pos}">${scPiece(k, null, false)}<b>${n}</b></span>`).join('')}</div>`)}

  ${h2(5, 'スタート（1{回目|かいめ}）')}
  ${step(1, 'さいごの{人|ひと}から、コマを{置|お}く', 'さいごの{人|ひと}から{逆|ぎゃく}の{順|じゅん}に、{好|す}きな{裏向|うらむ}きのカードにコマを{置|お}く。ほかの{人|ひと}と{同|おな}じカードには{置|お}けない。', img('start-1', 'コマを置いた順番'))}
  ${step(2, '「せーの」で、いっせいにめくる', '{全員|ぜんいん}が{置|お}いたら、コマの{下|した}のカードを{全員|ぜんいん}いっしょに{表|おもて}にする。', img('start-2', 'いっせいにめくったところ'))}
  ${step(3, '「1」のスタンプを{置|お}く', 'めくったカードに「1」のスタンプを{置|お}く。これでその{建物|たてもの}は{自分|じぶん}のもの！ {観光|かんこう}バスを{選|えら}んでも、バスには{乗|の}らない。', img('start-3', '1のスタンプを置いたところ'))}

  ${h2(6, '2{回目|かいめ}からの{手番|てばん}')}
  ${step(1, 'サイコロをふる', '1〜3の{数|かず}だけ{進|すす}む。ふつうのサイコロなら、4→1、5→2、6→3。', img('turn-dice', 'サイコロの読みかえ', 'sm'))}
  ${step(2, 'たてかよこに{進|すす}む', 'たてかよこに、まっすぐ。ななめと{外|そと}はだめ。', img('turn-move', 'まっすぐ進めるところ（○）。ななめ（×）には行けない', 'sq'))}
  ${step(3, '{裏向|うらむ}きなら、めくる', '{表|おもて}にしたら、{最後|さいご}まで{表|おもて}のまま。', img('turn-flip', '裏向きのカードを表にする'))}
  ${step(4, 'スタンプを1{枚|まい}{置|お}く', 'かならず1{枚|まい}。どの{数字|すうじ}でもいい。{使|つか}ったスタンプは、もどらない。', img('turn-stamp', 'カードにスタンプを置く', 'sm'))}
  <div class="rbox"><b>${R('{回|かい}ごとに、{最初|さいしょ}にやる{人|ひと}は{左|ひだり}どなりへ{交代|こうたい}')}</b><div class="rorder" role="img" aria-label="1回目あか、2回目あお、3回目くろ、4回目みどりと、最初の人が左どなりにかわる">${['red', 'blue', 'black', 'green'].map((k, i) => `${i ? '<span class="rorder-ar" aria-hidden="true">→</span>' : ''}<span class="rorder-i"><b>${R(`${i + 1}{回目|かいめ}`)}</b>${scPiece(k, null, false)}</span>`).join('')}</div></div>

  ${h2(7, 'スタンプでうばい{合|あ}う')}
  <p class="rgoal">${R('スタンプは{重|かさ}ねずに、カードの{上|うえ}にならべる。いちばん{強|つよ}い{数字|すうじ}の{人|ひと}が{持|も}ち{主|ぬし}')}</p>
  <div class="rgrid2 rfight">
    <figure><figcaption class="top"><b>${R('{大|おお}きい{数字|すうじ}で、うばう')}</b></figcaption>${img('fight-1', 'あかの5のとなりに、あおの9')}<figcaption><span class="ok">${R('あおのものに！')}</span></figcaption></figure>
    <figure><figcaption class="top"><b>${R('{同|おな}じ{数字|すうじ}では、うばえない')}</b></figcaption>${img('fight-2', 'くろの7と、あかの7')}<figcaption><span>${R('{先|さき}に{置|お}いたくろのまま')}</span></figcaption></figure>
    <figure><figcaption class="top"><b>${R('{負|ま}ける{数字|すうじ}を{置|お}いてもいい')}</b></figcaption>${img('fight-3', 'みどりの10と、あおの2')}<figcaption><span>${R('みどりのまま')}</span></figcaption></figure>
    <figure><figcaption class="top"><b>${R('{自分|じぶん}の{建物|たてもの}を{守|まも}る')}</b></figcaption>${img('fight-4', 'あかの4のとなりに、あかの11')}<figcaption><span class="ok">${R('うばわれにくい！')}</span></figcaption></figure>
  </div>
  ${point('{置|お}いたスタンプは、{最後|さいご}までカードの{上|うえ}にのこす。1{枚|まい}のカードに{置|お}けるのは4{枚|まい}まで。')}

  ${h2(8, '{観光|かんこう}バス')}
  ${step(1, '{観光|かんこう}バスを{自分|じぶん}のものにしたら', '{最初|さいしょ}に{取|と}ったときも、うばったときも、その{番|ばん}のうちにすぐ{出発|しゅっぱつ}！ {表向|おもてむ}きのカードなら、どこへでも{行|い}ける。', img('bus-1', '観光バスの3のとなりに、あかの8', 'sm'))}
  ${step(2, '{着|つ}いた{先|さき}では、スタンプを{置|お}かない', '{次|つぎ}の{番|ばん}は、そこからサイコロをふる。', img('bus-2', '行けるのは表向きのカード（○）', 'sq'))}
  ${point('スタート（1{回目|かいめ}）で{選|えら}んだときと、すでに{自分|じぶん}のものになっている{観光|かんこう}バスに{止|と}まったときは、{乗|の}れない。', 'warn')}

  ${h2(9, 'どんでん{返|がえ}し')}
  <p class="rgek"><b style="font-size:20px;letter-spacing:.1em">${R('どんでん{返|がえ}し')}</b>　${R('{歌舞伎|かぶき}の{舞台|ぶたい}がくるりと{変|か}わるしかけから。')}</p>
  ${step(1, 'どこかの{建物|たてもの}に4{枚目|まいめ}のスタンプが{置|お}かれたら', '「どんでん{返|がえ}し！」と{言|い}って、カードをうら{返|がえ}す。', img('don-1', '4枚目のスタンプで、どんでん返しカードをうら返す'))}
  ${img('don-scale', 'ふつう：大きい数字が強い。どんでん返し：小さい数字が強い', 'wide')}
  ${point('うら{返|がえ}したら、すべての{建物|たてもの}で{持|も}ち{主|ぬし}を{決|き}め{直|なお}す。べつの{建物|たてもの}に4{枚目|まいめ}が{置|お}かれたら、またうら{返|がえ}して「ふつう」にもどす。')}

  ${h2(10, 'ゲームのおわりと{点数|てんすう}')}
  <p>${R('{全員|ぜんいん}が12{枚|まい}{使|つか}ったらおしまい。いちばん{強|つよ}いスタンプが{自分|じぶん}の{建物|たてもの}の{点数|てんすう}を{足|た}す。')}</p>
  <h3 class="rh3">${R('ボーナス（あてはまる{人|ひと}だけ、さいごに{足|た}す）')}</h3>
  <ul class="rbonus">
    <li><span class="rplus">${R('+3{点|てん}')}</span><span><b>${R('いちばん{人気|にんき}の{建物|たてもの}')}</b><br>${R('スタンプがいちばん{多|おお}くのっている{建物|たてもの}を{持|も}っている{人|ひと}に、3{点|てん}プラス。')}</span></li>
    <li><span class="rplus">${R('1{点|てん}→2{点|てん}')}</span><span><b>${R('1{点|てん}あつめ')}</b><br>${R('1{点|てん}の{建物|たてもの}をいちばん{多|おお}く{持|も}っている{人|ひと}は、その{建物|たてもの}を1{枚|まい}2{点|てん}で{数|かぞ}える。')}</span></li>
  </ul>
  <p class="muted">${R('{同|おな}じ{数|かず}のときは、あてはまる{人|ひと}みんながもらえる。')}</p>
  <div class="rbox"><b>${R('{計算|けいさん}の{例|れい}')}</b>${img('end-calc', '6点、4点、3点、1点の建物3枚で2×3、合計19点', 'wide')}<p>${R('1{点|てん}の{建物|たてもの}を3{枚|まい}。いちばん{多|おお}く{持|も}っているので、ボーナスで1{枚|まい}2{点|てん}になる。')}</p></div>
  <p class="rgoal">${R('{合計|ごうけい}がいちばん{多|おお}い{人|ひと}の{勝|か}ち！{同点|どうてん}ならみんな{勝|か}ち')}</p>

  <div class="rafter"><h2>${R('ゲームのあとは、{本物|ほんもの}を{見|み}に{行|い}こう！')}</h2>
    <p>${R('カードの{建物|たてもの}は、ぜんぶ{愛知県|あいちけん}にある{本物|ほんもの}の{文化財|ぶんかざい}。アプリで、めぐるルートを{作|つく}れます。')}</p></div>
  </div>`,
  };
};

VIEWS.notfound = () => ({ title: 'みつかりません', back: true, html: `<div class="empty"><p>${R('{見|み}つからなかったよ。')}</p><a class="btn" href="#/">${R('カメラで{読|よ}む へ')}</a></div>` });

/* ---------- ルーター ---------- */
function router() {
  stopScan();
  const parts = (location.hash.replace(/^#\/?/, '') || '').split('/');
  const page = parts[0] || 'photo';   // 最初の画面は「カメラで読む」
  let v;
  if (page === 'route') v = VIEWS.route(parts[1] || 'cur', parts[2]);
  else if (page === 'card') v = VIEWS.zukan(parts[1]);   // 前のリンク用
  else if (page === 'zukan') v = VIEWS.zukan(parts[1]);
  else v = (VIEWS[page] || VIEWS.notfound)();
  document.body.dataset.page = page;
  $('#title').innerHTML = v.title;
  $('#back').hidden = !v.back;
  $('#main').innerHTML = v.html;
  document.title = page === 'photo' ? 'たてものがたり' : `${v.title.replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '')} | たてものがたり`;
  if (v.after) v.after();
  updateNav(page === 'look' ? 'zukan' : page);   // 調べる画面は、図鑑の仲間
  window.scrollTo(0, 0);
}

/* ---------- 下のナビ（どの画面からでも移動できる） ---------- */
let navPage = 'photo';
function updateNav(page) {
  if (page !== undefined) navPage = page;
  document.querySelectorAll('#tabs [data-page]').forEach(a => {
    if (a.dataset.page === navPage) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const n = S.cur.length, b = $('#tabCount');
  if (b) { b.hidden = !n; b.textContent = n; }
  const rt = document.querySelector('#tabs [data-page=route]');
  if (rt) rt.setAttribute('aria-label', n ? `ルート（${n}か所）` : 'ルート');
}
function rerender() { const y = window.scrollY; router(); window.scrollTo(0, y); }

/* ---------- 操作 ---------- */
const ACT = {
  back() { if (navStack.length > 1) history.back(); else location.hash = '#/'; },
  jump(el) { const t = document.getElementById(el.dataset.to); if (t) { t.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); t.querySelector('h2').focus({ preventScroll: true }); } },
  detail(el) { location.hash = `#/zukan/${el.dataset.id}`; },
  zgo(el) { zukanGo(Number(el.dataset.id), el.dataset.dir); },
  zfilter() { openZfilter(); },
  zclose() { const d = $('#zsheet'); if (d) d.close(); },
  zsort(el) { S.pref.zsort = el.dataset.v; S.pref.zdir = 'asc'; savePref(); refreshZfilter(); },
  zdir(el) { S.pref.zdir = el.dataset.v; savePref(); refreshZfilter(); },
  zreset() { S.zcat = ''; S.pref.zsort = 'kana'; S.pref.zdir = 'asc'; savePref(); refreshZfilter(); },
  zcat(el) { S.zcat = el.dataset.v; refreshZfilter(); },
  toggleDetail(el) {
    const id = Number(el.dataset.id), i = S.cur.indexOf(id);
    if (i >= 0) { S.cur.splice(i, 1); saveCur(); toast('ルートからはずしたよ'); } else addCard(id);
    rerender();
  },
  up(el) { const i = +el.dataset.i; [S.cur[i - 1], S.cur[i]] = [S.cur[i], S.cur[i - 1]]; saveCur(); rerender(); },
  down(el) { const i = +el.dataset.i; [S.cur[i + 1], S.cur[i]] = [S.cur[i], S.cur[i + 1]]; saveCur(); rerender(); },
  remove(el) { const c = BYID.get(S.cur[+el.dataset.i]); S.cur.splice(+el.dataset.i, 1); saveCur(); toast(`${esc(c.name)}をはずしたよ`); rerender(); },
  clear() { if (confirm('ルートのカードをぜんぶ消しますか？')) { S.cur = []; saveCur(); S.months = {}; saveMonths(); rerender(); } },
  sort() {
    const done = start => { S.cur = nearestOrder(S.cur, start); saveCur(); toast(start ? '今いる場所から近い順にしたよ' : '1まい目から近い順にしたよ'); rerender(); };
    if (!navigator.geolocation) return done(null);
    navigator.geolocation.getCurrentPosition(p => done({ lat: p.coords.latitude, lng: p.coords.longitude }), () => done(null), { timeout: 8000, maximumAge: 300000 });
  },
  share(el) { shareRoute(parseIds(el.dataset.ids)); },
  edit(el) {
    if (S.cur.length && !confirm('いまのルートを、このルートで置きかえますか？')) return;
    S.cur = parseIds(el.dataset.ids); saveCur(); location.hash = '#/route';
  },
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.tagName === 'INPUT') return;
  const fn = ACT[el.dataset.act]; if (fn) { e.preventDefault(); fn(el); }
});
document.addEventListener('change', e => {
  const el = e.target.closest('input[data-act]'); if (el && ACT[el.dataset.act]) ACT[el.dataset.act](el);
});
const navStack = [location.hash];
let navReplace = false;   // 図鑑でとなりへ移るときは、履歴を積まない（「もどる」で一覧へもどれるように）
window.addEventListener('hashchange', () => {
  if (navReplace) { navStack[navStack.length - 1] = location.hash; navReplace = false; }
  else if (navStack.length > 1 && navStack[navStack.length - 2] === location.hash) navStack.pop(); else navStack.push(location.hash);
  router();
});

/* ---------- 図鑑：左右にスライドして、となりの文化財へ ---------- */
function zukanGo(id, dir) {
  if (!BYID.has(id)) return;
  navReplace = true;
  location.replace(`#/zukan/${id}`);
  const m = $('#main');
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    m.classList.remove('slide-next', 'slide-prev'); void m.offsetWidth; m.classList.add(dir === 'prev' ? 'slide-prev' : 'slide-next');
  }
}
(() => {
  let x0 = null, y0 = 0, t0 = 0;
  const onDetail = () => /^#\/zukan\/\d+$/.test(location.hash);
  document.addEventListener('touchstart', e => {
    if (!onDetail() || e.touches.length !== 1 || e.target.closest('input, textarea, select')) { x0 = null; return; }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now();
  }, { passive: true });
  document.addEventListener('touchend', e => {
    if (x0 === null || !onDetail()) return;
    const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
    x0 = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5 || Date.now() - t0 > 900) return;   // たてのスクロールや、ゆっくりした動きは無視
    const order = zukanOrder(), i = order.findIndex(c => c.id === Number(location.hash.split('/')[2]));
    const to = order[i + (dx < 0 ? 1 : -1)];   // 左へ払う＝つぎ、右へ払う＝まえ
    if (to) zukanGo(to.id, dx < 0 ? 'next' : 'prev');
  }, { passive: true });
})();

/* ---------- カメラでカードを読む ---------- */
// 点数の色と写真の模様で見分け、四すみの点で確かめる（matcher.js, dots.js）。QRが印刷されたカードは、使える端末ではQRでも読む
const CAP = CardMatcher.SRC;                 // 読み取り画像 144px
const CARD_IN_CAP = 120;                     // そのうちカードが入るはずの大きさ
const GUIDE = 0.76;                          // 枠の大きさ（カメラ画面に対して）
let stream = null, scanTimer = 0, qrDetector = null, matcherReady = null;
let paused = false, lastTop = null, streak = 0;
const cooldown = new Map();                  // id → この時刻まで同じカードを出さない

function ensureMatcher() {
  if (!matcherReady) { Dots.setCodes(CARDS); matcherReady = CardMatcher.load([...CARDS.map(c => c.id), 'warp']); }
  return matcherReady;
}
const capCanvas = document.createElement('canvas');
capCanvas.width = capCanvas.height = CAP;
const capCtx = capCanvas.getContext('2d', { willReadFrequently: true });

async function startScan() {
  const msg = $('#camMsg'), video = $('#video');
  paused = false; lastTop = null; streak = 0;
  if (!navigator.mediaDevices?.getUserMedia) { msg.innerHTML = R('このブラウザではカメラが{使|つか}えないよ。「カード{一覧|いちらん}」から{建物|たてもの}を{選|えら}んでね。'); return; }
  const ready = ensureMatcher();
  try {
    if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) qrDetector = new BarcodeDetector({ formats: ['qr_code'] });
  } catch { qrDetector = null; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
  } catch {
    msg.innerHTML = R('カメラを{使|つか}えなかったよ。{設定|せってい}でカメラを{許可|きょか}するか、「カード{一覧|いちらん}」から{建物|たてもの}を{選|えら}んでね。'); return;
  }
  if (!$('#video')) { stopScan(); return; } // すでに別の画面
  video.srcObject = stream; await video.play().catch(() => {});
  await ready;
  if (!$('#video')) { stopScan(); return; }
  msg.hidden = true; $('#frame').hidden = false;
  const loop = async () => {
    if (!stream) return;
    if (!paused) await tick();
    scanTimer = setTimeout(loop, 220);
  };
  loop();
}
function stopScan() {
  clearTimeout(scanTimer);
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
}
/** 枠の部分（＋まわりに少し余白）を 144px に切り出す */
function capture() {
  const v = $('#video'); if (!v || v.readyState < 2 || !v.videoWidth) return null;
  const side = Math.min(v.videoWidth, v.videoHeight);           // object-fit: cover の正方形で見えている範囲
  const cap = side * GUIDE * CAP / CARD_IN_CAP;
  const sx = (v.videoWidth - cap) / 2, sy = (v.videoHeight - cap) / 2;
  capCtx.drawImage(v, sx, sy, cap, cap, 0, 0, CAP, CAP);
  lastCap = { sx, sy, cap };
  return capCtx.getImageData(0, 0, CAP, CAP).data;
}
/** 四すみの点を、同じ範囲を大きく（HI px）切り出して読む。top: rank() の1位（見本と重なった位置） */
const HI = 480;
const hiCanvas = document.createElement('canvas');
hiCanvas.width = hiCanvas.height = HI;
const hiCtx = hiCanvas.getContext('2d', { willReadFrequently: true });
let lastCap = null;
const FIT_OK_D = 1.6, FIT_OK_M = 0.15, FIT_SURE_D = 1.2, FIT_SURE_M = 0.2;   // わくで合わせ直したときの判定（dev/look-test.html と同じ）
/** 同じ範囲を大きく（HI px）切り出して、色わく版の白い線とわくでカードの位置・傾きを合わせ直し、
 * その位置で四すみの点を読み、絵ももう一度見比べる。top: rank() の1位（だいたいの位置） */
function readNow(top) {
  const v = $('#video'); if (!v || !lastCap || !top || top.x0 == null) return null;
  const { sx, sy, cap } = lastCap;
  hiCtx.drawImage(v, sx, sy, cap, cap, 0, 0, HI, HI);
  const hi = hiCtx.getImageData(0, 0, HI, HI).data, raw = Dots.getter(hi, HI);
  const fit = Dots.fitFrame(raw, top);
  if (fit) {
    const keep = Dots.search; Dots.setSearch(0.012);           // 位置が合っているので、点はせまく探す
    const get = (u, vv, out) => { const [x, y] = fit.map(u, vv); raw(x, y, out); };
    const dots = Dots.readAnyOrientation(k => Dots.rotate(get, k), fit.size * cap);
    Dots.setSearch(keep);
    const best = new Map();                                     // 絵を4つの向きで見比べ、カードごとにいちばん近い向き
    for (let r = 0; r < 4; r++) {
      const q = CardMatcher.rawFeatures(hi, HI, HI, (u, vv) => { [u, vv] = CardMatcher.turn(u, vv, r); const [x, y] = fit.map(u, vv); return [x * HI, y * HI]; });
      for (const e of CardMatcher.compareRaw(q)) { const c = best.get(e.id); if (!c || e.d < c.d) best.set(e.id, e); }
    }
    return { dots, fit, fl: [...best.values()].sort((a, b) => a.d - b.d) };
  }
  const get = (u, vv, out) => { [u, vv] = CardMatcher.turn(u, vv, top.rot); raw(top.x0 + u * top.size, top.y0 + vv * top.size, out); };
  return { dots: Dots.readAnyOrientation(k => Dots.rotate(get, k), top.size * cap), fit: null };
}
async function tick() {
  const v = $('#video'); if (!v) return;
  if (qrDetector) {
    try {
      const r = await qrDetector.detect(v);
      if (r[0]?.rawValue) { const id = cardFromText(r[0].rawValue); if (id != null && BYID.has(id)) { propose([{ id, d: 0 }], true); return; } }
    } catch { /* QRは読めなくてもよい */ }
  }
  const px = capture(); if (!px) return;
  let list = CardMatcher.rank(px, CAP, CAP, CARD_IN_CAP);
  const rd = readNow(list[0]);
  let ok, sure;
  if (rd && rd.fit) {
    // わくが見つかった：合わせ直した位置の見比べを使う。
    // 「はっきり読めた」（調べるときはすぐ図鑑を開く）のは、絵の差がはっきりしていて、四すみの点の数も合ったときだけ
    list = Dots.rerank(rd.fl, rd.dots);
    const top = list[0], m0 = rd.fl[1].d - rd.fl[0].d;
    ok = top.d < FIT_OK_D && list[1].d - top.d > FIT_OK_M;
    sure = dotsAgree(top, rd.dots) && rd.fl[0].id === top.id && top.d < FIT_SURE_D && m0 > FIT_SURE_M;
  } else {
    // わくが見つからない：候補を出すだけで、すぐには開かない（まちがいを防ぐ）
    list = Dots.rerank(list, rd && rd.dots);
    const j = CardMatcher.judge(list);
    ok = j.ok; sure = false;
  }
  const top = list[0];
  const st = $('#scanStatus');
  if (!ok) { streak = 0; lastTop = null; if (st) st.innerHTML = R('カードを{枠|わく}にぴったり{合|あ}わせてね'); return; }
  if ((cooldown.get(top.id) || 0) > Date.now()) return;
  streak = top.id === lastTop ? streak + 1 : 1; lastTop = top.id;
  if (st) st.innerHTML = R('{読|よ}みとり{中|ちゅう}…そのまま{動|うご}かさないでね');
  if (streak >= 3) propose(list, sure);
}
/** 読んだ四すみの点の数が、そのカードの点の数と同じか（自信があるときだけ true） */
function dotsAgree(c, st) {
  if (!c || !st || !st.code || !(st.conf > 0.55) || !(st.quality >= 35)) return false;
  const code = Dots.codeOf(c.id);
  return !!code && code.every((n, i) => n === st.code[i]);
}
/** 「これかな？」を出す。1位を大きく、ほかの候補を小さく */
function propose(list, sure) {
  const box = $('#cand'); if (!box) return;
  const top = list[0];
  if (top.id === 'warp') {
    cooldown.set('warp', Date.now() + 4000); streak = 0;
    toast(R('{観光|かんこう}バスだよ。{自分|じぶん}のものにしたら、{表向|おもてむ}きのカードならどこへでも{行|い}ける'));
    return;
  }
  if (sure) { lookOpen(top.id); return; }   // はっきり読めたら、すぐ図鑑へ
  paused = true; streak = 0;
  const st = $('#scanStatus'); if (st) st.innerHTML = R('{見|み}つけたよ！');
  if (navigator.vibrate) navigator.vibrate(40);
  const c = BYID.get(top.id);
  const alts = list.slice(1).filter(e => e.id !== 'warp').slice(0, 2).map(e => BYID.get(e.id));
  box.innerHTML = `
    <div class="cand-main" style="--c:${c.color}">
      ${art(c)}
      <div><p class="cand-q">${sure ? 'このカードだね！' : 'このカードかな？'}</p>
      <p class="cand-nm">${R(c.name_ruby)}</p>${pt(c)}</div>
    </div>
    <button class="btn primary" data-act="lookOpen" data-id="${c.id}"><span class="ico">📖</span>${R('{図鑑|ずかん}で{見|み}る')}</button>
    ${alts.length ? `<p class="muted" style="margin:12px 0 4px">${R('ちがうときは、こっちかな？')}</p>
    <div class="cand-alts">${alts.map(a => `<button data-act="lookOpen" data-id="${a.id}" style="--c:${a.color}">${art(a)}<span>${R(a.name_ruby)}</span></button>`).join('')}</div>` : ''}
    <button class="btn ghost" data-act="retry" style="margin-top:10px">${R('ほかのカードを{調|しら}べる')}</button>`;
  box.hidden = false;
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function closeCand(id) {
  const box = $('#cand'); if (box) { box.hidden = true; box.innerHTML = ''; }
  if (id != null) cooldown.set(id, Date.now() + 5000);
  lastTop = null; streak = 0;
  const st = $('#scanStatus'); if (st) st.innerHTML = R('つぎのカードを{枠|わく}に{合|あ}わせてね');
  setTimeout(() => { paused = false; }, 600);
}
ACT.retry = () => closeCand(lastTop);
/** 調べる：図鑑のそのカードのページへ（もどると、またカメラで調べられる） */
function lookOpen(id) {
  if (!BYID.has(id)) return;
  cooldown.set(id, Date.now() + 5000);
  if (navigator.vibrate) navigator.vibrate(40);
  location.hash = `#/zukan/${id}`;
}
ACT.lookOpen = el => lookOpen(Number(el.dataset.id));

function cardFromText(text) {
  try { const u = new URL(text, BASE()); const c = u.searchParams.get('card'); if (c != null) return Number(c); } catch { /* URLでない */ }
  return /^\d+$/.test(text.trim()) ? Number(text.trim()) : null;
}
/* ---------- 写真1枚でまとめて読む ---------- */
const COLOR_LABEL = { black: 'くろ', red: 'あか', blue: 'あお', green: 'みどり', white: 'しろ', pink: 'ピンク', yellow: 'きいろ', purple: 'むらさき' };   // スタンプの色（ゲームの色は くろ・あか・あお・みどり）
const COLOR_CSS = { black: '#222', red: '#c8323a', blue: '#2f6fbe', green: '#2f9a4f', white: '#9a9a9a', pink: '#d0559b', yellow: '#e0b100', purple: '#7a4bb3' };
const photoState = { res: null, color: null, rows: [] };

async function readPhoto(file) {
  const out = $('#photoOut'); if (!out) return;
  out.innerHTML = `<p class="scan-status" id="photoStep">${R('{準備|じゅんび}しているよ…')}</p>`;
  try {
    await ensureMatcher();
    const res = await PhotoReader.read(file, step => { const el = $('#photoStep'); if (el) el.textContent = step + '…'; });
    photoState.res = res;
    // いちばん多い色を「自分」に
    const count = {};
    res.items.forEach(it => { count[it.stamp.color] = (count[it.stamp.color] || 0) + 1; });
    photoState.color = Object.keys(count).sort((a, b) => count[b] - count[a])[0] || null;
    photoState.rows = res.items.map(it => ({
      month: it.number.num, id: it.id === 'warp' ? 'warp' : it.id, use: true, color: it.stamp.color,
      sureNum: it.number.margin > 0.15 && it.number.score > 0.6 && !it.number.fixedFrom,   // 新しいスタンプの試験で、正しく読めたものは差 0.18 以上
      crop: it.crop.toDataURL('image/jpeg', 0.8),
    }));
    if (!$('#photoOut')) return;
    renderPhotoResult();
  } catch (e) {
    console.error(e);
    out.innerHTML = `<p class="note">${R('{読|よ}みこめなかったよ。もう{一度|いちど}{撮|と}ってみてね。')}</p>`;
  }
}

/** 読みとった写真に、自分のカードの枠と月を書きこんだ絵。月や色を直したときだけ描き直す */
let overviewCache = { key: '', url: '' };
function photoOverview() {
  const { canvas, items } = photoState.res;
  const key = photoState.color + '|' + photoState.rows.map(r => `${r.month}${r.use ? '+' : '-'}${r.color}`).join(',');
  if (overviewCache.res === photoState.res && overviewCache.key === key) return overviewCache.url;
  const c = document.createElement('canvas'), k = Math.min(1, 900 / canvas.width);
  c.width = canvas.width * k; c.height = canvas.height * k;
  const x = c.getContext('2d'); x.drawImage(canvas, 0, 0, c.width, c.height);
  x.font = `bold ${Math.max(14, 22 * k)}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
  items.forEach((it, i) => {
    const row = photoState.rows[i], mine = row.color === photoState.color && row.use;
    const cd = it.card;
    x.save(); x.translate(cd.cx * k, cd.cy * k); x.rotate(cd.angle);
    x.lineWidth = 3; x.strokeStyle = mine ? '#ffd400' : 'rgba(255,255,255,.5)';
    x.strokeRect(-cd.side * k / 2, -cd.side * k / 2, cd.side * k, cd.side * k); x.restore();
    if (mine) {
      const r = Math.max(12, it.stamp.r * k * 1.4);
      x.fillStyle = '#ffd400'; x.beginPath(); x.arc(it.stamp.cx * k + it.stamp.r * k * 2.2, it.stamp.cy * k - it.stamp.r * k * 2.2, r, 0, 7); x.fill();
      x.fillStyle = '#222'; x.fillText(String(row.month), it.stamp.cx * k + it.stamp.r * k * 2.2, it.stamp.cy * k - it.stamp.r * k * 2.2 + 1);
    }
  });
  overviewCache = { res: photoState.res, key, url: c.toDataURL('image/jpeg', 0.85) };
  return overviewCache.url;
}

function renderPhotoResult() {
  const out = $('#photoOut'); if (!out || !photoState.res) return;
  const rows = photoState.rows;
  if (!rows.length) {
    out.innerHTML = `<p class="note">${R('スタンプが{見|み}つからなかったよ。カードを{少|すこ}しはなして、{明|あか}るい{所|ところ}で{撮|と}ってみてね。')}</p>`;
    return;
  }
  const colors = [...new Set(rows.map(r => r.color))];
  const mine = rows.map((r, i) => ({ ...r, i })).filter(r => r.color === photoState.color).sort((a, b) => a.month - b.month);
  const dupMonth = new Set(mine.filter(r => r.use).map(r => r.month).filter((m, j, a) => a.indexOf(m) !== j));
  const dupCard = new Set(mine.filter(r => r.use && r.id !== 'warp').map(r => r.id).filter((m, j, a) => a.indexOf(m) !== j));   // ワープは2枚あってよい
  // どこが重なっているかを書く（例：「犬山城が 3月と7月の 2つにあるよ」「5月が 犬山城と徳川美術館の 2つにあるよ」）
  const cardName = id => id === 'warp' ? '観光バス' : esc(BYID.get(id).name);
  const dupCardMsg = [...dupCard].map(id => { const ms = mine.filter(r => r.use && r.id === id).map(r => r.month);
    return `<b>${cardName(id)}</b>${R('が')} ${ms.map(gatsu).join('と')}${R('の')} ${ms.length}${R('つにあるよ。')}`; });
  const dupMonthMsg = [...dupMonth].sort((a, b) => a - b).map(m => { const ids = mine.filter(r => r.use && r.month === m).map(r => r.id);
    return `<b>${gatsu(m)}</b>${R('が')} ${ids.map(cardName).join('と')}${R('の')} ${ids.length}${R('つにあるよ。')}`; });
  const okCount = mine.filter(r => r.use && r.id !== 'warp').length;
  out.innerHTML = `
    <img class="photo-overview" src="${photoOverview()}" alt="読みとった写真">
    ${colors.length > 1 ? `<p style="margin:12px 0 4px"><b>${R('{自分|じぶん}のスタンプの{色|いろ}は？')}</b></p>
      <div class="chips">${colors.map(c => `<button class="chip" data-act="photoColor" data-v="${c}" aria-pressed="${c === photoState.color}" style="--c:${COLOR_CSS[c] || '#444'}">${COLOR_LABEL[c] || c}（${rows.filter(r => r.color === c).length}）</button>`).join('')}</div>` : ''}
    <p class="muted" style="margin-top:12px">${R('{月|つき}がちがっていたら{直|なお}してね。ルートに{入|い}れないカードは「{入|い}れる」をはずしてね。')}<span class="warn-dot"></span>${R('は{自信|じしん}がないところ。')}</p>
    <ol class="photo-list">${mine.map(r => {
      const c = r.id === 'warp' ? null : BYID.get(r.id);
      return `<li class="photo-row${r.use ? '' : ' off'}" style="--c:${c ? c.color : WARP_COLOR}">
        <select class="month-sel${!r.sureNum || dupMonth.has(r.month) ? ' warn' : ''}" data-i="${r.i}" aria-label="月">${Array.from({ length: 12 }, (_, k) => `<option value="${k + 1}" ${r.month === k + 1 ? 'selected' : ''}>${k + 1}月</option>`).join('')}</select>
        <img class="photo-crop" src="${r.crop}" alt="写真のカード">
        <span class="photo-arrow" aria-hidden="true">→</span>
        ${c ? art(c, 'photo-tpl') : '<span class="photo-tpl"></span>'}
        <label class="photo-use"><input type="checkbox" data-i="${r.i}" ${r.use ? 'checked' : ''}><span>入れる</span></label>
      </li>`;
    }).join('')}</ol>
    ${dupMonth.size ? `<p class="note">${R('{同|おな}じ{月|つき}がかさなっているよ。たしかめてね。')}<br>${dupMonthMsg.join('<br>')}</p>` : ''}
    ${dupCard.size ? `<p class="note">${R('{同|おな}じカードがかさなっているよ。たしかめてね。')}<br>${dupCardMsg.join('<br>')}</p>` : ''}
    ${okCount ? tabiBox(mine.filter(r => r.use && r.id !== 'warp').map(r => ({ card: BYID.get(r.id), month: r.month })), true) : ''}
    <button class="btn primary" data-act="photoToRoute" ${okCount ? '' : 'disabled'} style="margin-top:12px"><span class="ico">🗺️</span>${R('この{順|じゅん}でルートにする')}（${okCount}か所）</button>`;
  out.querySelectorAll('.month-sel').forEach(el => el.addEventListener('change', () => { photoState.rows[+el.dataset.i].month = +el.value; photoState.rows[+el.dataset.i].sureNum = true; renderPhotoResult(); }));
  out.querySelectorAll('.photo-use input').forEach(el => el.addEventListener('change', () => { photoState.rows[+el.dataset.i].use = el.checked; renderPhotoResult(); }));
}
ACT.photoColor = el => { photoState.color = el.dataset.v; renderPhotoResult(); };
ACT.photoToRoute = () => {
  const mine = photoState.rows.filter(r => r.color === photoState.color && r.use && r.id !== 'warp').sort((a, b) => a.month - b.month);
  const ids = [], months = {};
  for (const r of mine) if (!ids.includes(r.id)) { ids.push(r.id); months[r.id] = r.month; }
  if (!ids.length) return;
  if (S.cur.length && !confirm('いまのルートを、この写真のルートで置きかえますか？')) return;
  S.cur = ids; saveCur(); S.months = months; saveMonths();
  photoState.res = null; photoState.rows = [];
  toast(`${ids.length}か所のルートができたよ`);
  location.hash = '#/route';
};

/* ---------- ためし：写真を撮らずに、映像のまま複数まいを読む ----------
 * カメラの映像から1こまずつ取り出して、写真のまとめ読み（PhotoReader）にかける。
 * 読むたびに、カードごとに「月」の票を数え、何回か読んだ結果をまとめる。「結果を見る」で、写真と同じ確認画面へ */
const MS = { run: false, token: 0, reads: [], best: null, votes: new Map(), times: [] };
VIEWS.mscan = () => ({
  title: R('スキャン（ためし）'), back: true,
  html: `
  <div class="ms-cam"><video id="video" playsinline muted></video><canvas id="msOver"></canvas>
    <div class="msg" id="camMsg">${R('カメラを{準備|じゅんび}しているよ…')}</div></div>
  <p class="scan-status" id="msStatus">${R('カードぜんぶが{映|うつ}るようにして、{少|すこ}しじっとしていてね')}</p>
  <p class="ms-time" id="msTime"></p>
  <div id="msList"></div>
  <div class="row" style="margin-top:8px">
    <button class="btn" data-act="msReset">${R('やりなおす')}</button>
    <button class="btn primary" data-act="msDone" id="msDone" disabled>${R('{結果|けっか}を{見|み}る')}</button>
  </div>
  <p class="muted" style="font-size:13px">${R('ためしの{機能|きのう}です。{読|よ}むたびに{結果|けっか}をまとめるので、{何回|なんかい}か{読|よ}むと{正|ただ}しくなりやすいよ。')}</p>`,
  after() { msStart(); },
});
async function msStart() {
  const msg = $('#camMsg'), video = $('#video'), my = ++MS.token;
  MS.reads = []; MS.best = null; MS.votes = new Map(); MS.times = [];
  if (!navigator.mediaDevices?.getUserMedia) { msg.innerHTML = R('このブラウザではカメラが{使|つか}えないよ。'); return; }
  const ready = ensureMatcher();
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 3840 }, height: { ideal: 2160 } }, audio: false });
  } catch { msg.innerHTML = R('カメラを{使|つか}えなかったよ。{設定|せってい}でカメラを{許可|きょか}してね。'); return; }
  if (!$('#video') || my !== MS.token) { stopScan(); return; }
  video.srcObject = stream; await video.play().catch(() => {});
  await ready;
  if (!$('#video') || my !== MS.token) { stopScan(); return; }
  msg.hidden = true;
  const grab = document.createElement('canvas');
  while (stream && $('#video') && my === MS.token) {
    if (video.readyState < 2 || !video.videoWidth) { await new Promise(r => setTimeout(r, 200)); continue; }
    grab.width = video.videoWidth; grab.height = video.videoHeight;
    grab.getContext('2d').drawImage(video, 0, 0);
    const blob = await new Promise(r => grab.toBlob(r, 'image/jpeg', 0.92));
    const t0 = performance.now();
    let res = null;
    try { res = await PhotoReader.read(blob); } catch (e) { console.error(e); }
    const ms = Math.round(performance.now() - t0);
    if (!$('#video') || my !== MS.token) return;
    if (res) msAdd(res, ms, grab.width, grab.height);
    await new Promise(r => setTimeout(r, 150));
  }
}
function msAdd(res, ms, w, h) {
  MS.times.push(ms); MS.reads.push(res.items.length);
  if (!MS.best || res.items.length >= MS.best.items.length) MS.best = res;
  for (const it of res.items) {
    if (it.id == null) continue;
    const key = it.stamp.color + ':' + it.id;
    const v = MS.votes.get(key) || { id: it.id, color: it.stamp.color, months: {}, n: 0 };
    v.n++; v.months[it.number.num] = (v.months[it.number.num] || 0) + 1;
    MS.votes.set(key, v);
  }
  // 映像の上に、いま読めたカードのわくと月を書く
  const cv = $('#msOver'), video = $('#video');
  if (cv && video) {
    const box = video.getBoundingClientRect(); cv.width = box.width * devicePixelRatio; cv.height = box.height * devicePixelRatio;
    const x = cv.getContext('2d'), k = cv.width / res.canvas.width;
    x.clearRect(0, 0, cv.width, cv.height); x.lineWidth = 3 * devicePixelRatio; x.font = `bold ${16 * devicePixelRatio}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (const it of res.items) {
      const cd = it.card; x.save(); x.translate(cd.cx * k, cd.cy * k); x.rotate(cd.angle);
      x.strokeStyle = '#ffd400'; x.strokeRect(-cd.side * k / 2, -cd.side * k / 2, cd.side * k, cd.side * k); x.restore();
      const px = it.stamp.cx * k, py = it.stamp.cy * k, r = 13 * devicePixelRatio;
      x.fillStyle = '#ffd400'; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); x.fillStyle = '#222'; x.fillText(String(it.number.num), px, py + 1);
    }
  }
  const avg = Math.round(MS.times.reduce((a, b) => a + b, 0) / MS.times.length);
  const t = $('#msTime'); if (t) t.textContent = `${MS.times.length}回読んだ（1回 ${ms}ms・平均 ${avg}ms・映像 ${w}×${h}）／今回 ${res.items.length}まい`;
  const list = [...MS.votes.values()].map(v => { const m = Object.entries(v.months).sort((a, b) => b[1] - a[1]); return { ...v, month: +m[0][0], agree: m[0][1] }; })
    .sort((a, b) => a.color.localeCompare(b.color) || a.month - b.month);
  const L = $('#msList');
  if (L) L.innerHTML = list.length ? `<ol class="ms-list">${list.map(v => `<li style="--c:${COLOR_CSS[v.color] || '#444'}"><b>${v.month}月</b><span>${v.id === 'warp' ? '観光バス' : esc(BYID.get(v.id).name)}</span><small>${COLOR_LABEL[v.color] || v.color}・${v.agree}/${v.n}回</small></li>`).join('')}</ol>` : '';
  const d = $('#msDone'); if (d) d.disabled = !MS.best || !MS.best.items.length;
}
ACT.msReset = () => { MS.best = null; MS.votes = new Map(); MS.times = []; MS.reads = []; const L = $('#msList'); if (L) L.innerHTML = ''; const t = $('#msTime'); if (t) t.textContent = ''; const d = $('#msDone'); if (d) d.disabled = true; };
ACT.msDone = () => {
  const res = MS.best; if (!res) return;
  // いちばん多く読めた回の写真を使い、月は何回か読んだ票の多い方にする
  photoState.res = res;
  const count = {}; res.items.forEach(it => { count[it.stamp.color] = (count[it.stamp.color] || 0) + 1; });
  photoState.color = Object.keys(count).sort((a, b) => count[b] - count[a])[0] || null;
  photoState.rows = res.items.map(it => {
    const v = it.id != null && MS.votes.get(it.stamp.color + ':' + it.id);
    const top = v ? Object.entries(v.months).sort((a, b) => b[1] - a[1])[0] : null;
    return { month: top ? +top[0] : it.number.num, id: it.id === 'warp' ? 'warp' : it.id, use: true, color: it.stamp.color,
      sureNum: v ? top[1] / v.n >= 0.6 && v.n >= 2 : false, crop: it.crop.toDataURL('image/jpeg', 0.8) };
  });
  location.hash = '#/photo';
};

/* ---------- 点数の計算（ゲームのおわりに・1台のスマホで全員分） ---------- */
// 人ごとに「何点のカードを何枚持っているか」を入れる（数字を打つか、－／＋）。ボーナスは自動で足す
//  ・いちばん多く重なった建物の持ち主：+3点（4色のボタンから持ち主の色を選ぶ。もう一度おすと取り消し）
//  ・1点の建物をいちばん多く持つ人：1点が2点に（1点の枚数だけ増える）。入れた枚数からアプリが決め、4色の中で強調する。
//    同じ数なら全員。2人以上がカードを入れたときだけつける（1人だけでは比べられないので）
// ワープカード（1点）は、1点の枚数にまとめて入れる。4色とも出しておき、使わない色は0点のまま
const LS_SCORE = 'tatemonoScan.score.v3';
const SC_COLORS = ['black', 'red', 'blue', 'green'];   // プレイヤーの色：くろ・あか・あお・みどり
const SC_CSS = { black: '#222', red: '#c8323a', blue: '#2f6fbe', green: '#2f9a4f' };
const SC_LABEL = { black: 'くろ', red: 'あか', blue: 'あお', green: 'みどり' };
const scBlank = () => ({ c: [0, 0, 0, 0, 0, 0] });   // c[i]：(i+1)点のカードの枚数
const SC = Object.assign({ sel: 'black', most: '', n: {} }, load(LS_SCORE, {}));   // most：+3点のボーナスの人の色
SC.players = [...SC_COLORS];
Object.keys(SC.n).forEach(k => { if (!SC_COLORS.includes(k)) delete SC.n[k]; });   // 前の色（しろ・ピンク）の記録は使わない
if (SC.most && !SC_COLORS.includes(SC.most)) SC.most = '';
SC_COLORS.forEach(k => {
  const d = SC.n[k] = Object.assign(scBlank(), SC.n[k]);
  if (d.warp) { d.c[0] += d.warp; delete d.warp; }   // 前の版のワープの枚数は、1点にまとめる
  delete d.one;                                        // 前の版の「1点ボーナス」のボタンは、自動にしたので使わない
  if (d.most) { if (!SC.most) SC.most = k; } delete d.most;   // 前の版の+3点のチェックは、色の選択に直す
});
const saveScore = () => save(LS_SCORE, SC);
const scMax = i => CARDS.filter(c => c.points === i + 1).length + (i === 0 ? 2 : 0);   // その点数のカードは全部で何枚あるか（1点はワープ2枚もふくむ）

/** 1点の建物をいちばん多く持っている数。2人以上がカードを入れていないとき・だれも1点を持っていないときは0 */
const scEntered = () => SC.players.filter(k => SC.n[k].c.some(n => n > 0));
const scMax1 = () => scEntered().length < 2 ? 0 : Math.max(0, ...SC.players.map(k => SC.n[k].c[0]));
function scoreCalc() {
  const max1 = scMax1();
  return SC.players.map(k => {
    const d = SC.n[k];
    const base = d.c.reduce((a, n, i) => a + n * (i + 1), 0);
    const b1 = max1 > 0 && d.c[0] === max1 ? d.c[0] : 0;   // 1点がいちばん多い人（同じ数なら全員）は、1点が2点に＝1点の枚数だけ増える
    const b3 = SC.most === k ? 3 : 0;
    return { k, base, b1, b3, total: base + b1 + b3 };
  });
}

VIEWS.score = () => {
  if (!SC.players.includes(SC.sel)) SC.sel = SC.players[0];
  return {
    title: R('{点数|てんすう}の{計算|けいさん}'), back: false,
    html: `
  <div id="scLead" aria-live="polite"></div>
  <div class="sc-tabs" id="scTabs" role="tablist"></div>
  <section class="panel sc-edit" id="scEdit"></section>
  <section class="panel sc-bpanel" id="scBonus"></section>
  <button class="btn ghost" data-act="scReset" style="width:100%">${R('ぜんぶ0にもどす')}</button>`,
    after() { renderScore(true); },
  };
};

/** 色を暗くする（駒の横の面の影） */
const shade = (hex, f) => '#' + hex.slice(1).match(/../g).map(h => Math.round(parseInt(h, 16) * f).toString(16).padStart(2, '0')).join('');
const WOOD = ['#e2b37c', '#c08a52', '#8f5f33'];   // 木質フィラメントの茶色（明るい所・横の面・下のふた）
/** スタンプの駒の絵（駒_9mm六角柱持ち手_丸くぼみ.stl の形）。木質フィラメントの茶色で、
 * 丸い台・丸い柄・六角柱の持ち手。持ち手の側面の丸いくぼみに、その人の色のレジン。
 * 下から見上げる角度にして、台の下の面はその人の色、点数は白で抜く。数字が読みやすいように、かたむきは小さく、面は大きく見せる */
function scPiece(k, total = null, tilt = true) {   // tilt=false：あそびかた用のまっすぐ立った駒
  if (!tilt) return scPieceSide(k);
  const c = SC_CSS[k], d = shade(c, .7), n = String(total).length, fs = n > 2 ? 32 : 42;   // 1けたも2けたも同じ大きさの字
  const LINE = '#4a2e14', O = `stroke="${LINE}" stroke-width="1.6" stroke-linejoin="round"`;   // 形がわかるように、外のふちに線
  const K = .8, Y = v => f(32 + (v - 32) * .72), f = v => +v.toFixed(2);
  // 下から見上げるので、いちばん奥の持ち手から描き、柄、台、下の面の順に手前へ重ねる
  // 円柱（下から見る：上は手前の弧だけ、下のふたは楕円ぜんぶ）
  const cyl = (rx, y0, y1, side, bottom, hi) => `<path d="M${-rx} ${y0}A${rx} ${f(rx * K)} 0 0 1 ${rx} ${y0}V${y1}A${rx} ${f(rx * K)} 0 0 1 ${-rx} ${y1}Z" fill="${side}" ${O}/>
    ${hi ? `<path d="M${-rx} ${y0}A${rx} ${f(rx * K)} 0 0 1 ${f(-rx * .3)} ${f(y0 - rx * K * .95)}V${f(y1 - rx * K * .95)}A${rx} ${f(rx * K)} 0 0 0 ${-rx} ${y1}Z" fill="${hi}" opacity=".6"/>` : ''}
    <ellipse cx="0" cy="${y1}" rx="${rx}" ry="${f(rx * K)}" fill="${bottom}" ${O}/>`;
  // 六角柱（平らな面が手前。見えるのは手前の3面と下のふた）
  const R = 18.6, h = f(R * K * .866), yt = Y(-44), yb = Y(-20);
  const face = (x0, x1, dy0, dy1, fill) => `<path d="M${x0} ${f(yt - dy0)}L${x1} ${f(yt - dy1)}V${f(yb - dy1)}L${x0} ${f(yb - dy0)}Z" fill="${fill}" ${O}/>`;
  const dimple = (cx, cy, rx) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="4.6" fill="${c}" stroke="${LINE}" stroke-width="1"/><ellipse cx="${f(cx - rx * .25)}" cy="${f(cy - 2)}" rx="${f(rx * .35)}" ry="1.6" fill="#fff" opacity=".45"/>`;
  return `<svg class="sc-piece" viewBox="-44 -50 94 108" aria-hidden="true">
    <ellipse cx="${tilt ? 8 : 0}" cy="54" rx="40" ry="3" fill="rgba(31,51,80,.16)"/>
    <g transform="translate(0 -8)${tilt ? ' rotate(-12)' : ''}">
      ${face(-R, -R / 2, 0, h, WOOD[0])}${face(-R / 2, R / 2, h, h, WOOD[1])}${face(R / 2, R, h, 0, shade(WOOD[1], .85))}
      <path d="M${-R} ${yb}L${-R / 2} ${f(yb - h)}L${R / 2} ${f(yb - h)}L${R} ${yb}L${R / 2} ${f(yb + h)}L${-R / 2} ${f(yb + h)}Z" fill="${WOOD[2]}" ${O}/>
      ${dimple(f(-R * .75), f((yt + yb) / 2 - h / 2), 2.6)}${dimple(0, f((yt + yb) / 2 - h), 5.4)}${dimple(f(R * .75), f((yt + yb) / 2 - h / 2), 2.6)}
      ${cyl(11.5, Y(-21), Y(13), WOOD[1], WOOD[2], WOOD[0])}
      ${cyl(36, Y(13), 32, WOOD[1], WOOD[2], WOOD[0])}
      <ellipse cx="0" cy="32" rx="34.6" ry="${f(34.6 * K)}" fill="${c}" ${O}/>
      ${total == null ? '' : `<text transform="translate(0 33) scale(1 .82)" text-anchor="middle" dominant-baseline="central" font-size="${fs}" font-weight="800" letter-spacing="-1" fill="#fff">${total}</text>`}
    </g>
  </svg>`;
}
// あそびかた用：真横から見た駒（傾けない）。STLの寸法（mm）を 2.88 倍して描く
function scPieceSide(k) {
  const c = SC_CSS[k], s = 2.88, f = v => +v.toFixed(2), y = z => f(50 - z * s);
  const LINE = '#4a2e14', O = `stroke="${LINE}" stroke-width="1.6" stroke-linejoin="round"`;
  const box = (r, z0, z1, rr = 2) => `<rect x="${f(-r * s)}" y="${y(z1)}" width="${f(2 * r * s)}" height="${f((z1 - z0) * s)}" rx="${rr}" fill="${WOOD[1]}" ${O}/>
    <rect x="${f(-r * s + 2.5)}" y="${f(y(z1) + 2)}" width="${f(r * s * .45)}" height="${f((z1 - z0) * s - 4)}" rx="1.5" fill="${WOOD[0]}" opacity=".7"/>`;
  const R = 8.08 * s, yt = y(34.4), yb = y(24), ym = f((yt + yb) / 2);   // 六角柱：平らな面が手前
  const face = (x0, x1, fill) => `<rect x="${f(x0)}" y="${yt}" width="${f(x1 - x0)}" height="${f(yb - yt)}" fill="${fill}" ${O}/>`;
  const dimple = (cx, rx) => `<ellipse cx="${f(cx)}" cy="${ym}" rx="${f(rx)}" ry="7.8" fill="${c}" stroke="${LINE}" stroke-width="1.2"/><ellipse cx="${f(cx - rx * .3)}" cy="${f(ym - 3.2)}" rx="${f(rx * .35)}" ry="2" fill="#fff" opacity=".45"/>`;
  return `<svg class="sc-piece" viewBox="-44 -54 88 110" aria-hidden="true">
    <ellipse cx="0" cy="51.5" rx="40" ry="3" fill="rgba(31,51,80,.16)"/>
    ${box(5, 8, 24.5, 1)}${box(10, 4.5, 8.4)}${box(12.5, 0, 5, 3)}
    ${face(-R, -R / 2, WOOD[0])}${face(-R / 2, R / 2, WOOD[1])}${face(R / 2, R, shade(WOOD[1], .85))}
    ${dimple(-R * .75, 3.4)}${dimple(0, 7.8)}${dimple(R * .75, 3.4)}
  </svg>`;
}
/** edit: 入力の欄も作り直すか（人を切りかえたとき）。打っている途中は結果だけ書きかえる */
function renderScore(edit) {
  const res = scoreCalc(), by = Object.fromEntries(res.map(r => [r.k, r]));
  const tabs = $('#scTabs'); if (!tabs) return;
  tabs.innerHTML = SC.players.map(k => `<button role="tab" class="sc-tab" data-act="scSel" data-v="${k}" aria-selected="${k === SC.sel}" aria-label="${SC_LABEL[k]} ${by[k].total}点" style="--c:${SC_CSS[k]}">${scPiece(k, by[k].total)}</button>`).join('');
  if (edit) {
    const d = SC.n[SC.sel], row = (key, label, pts, color) => {
      const v = d.c[key];
      return `<div class="sc-cell"><span class="rpt" style="background:${color}">${label}</span>
        <input class="sc-num" type="number" inputmode="numeric" min="0" max="${scMax(key)}" value="${v}" data-key="${key}" aria-label="${label}の枚数">
        <div class="sc-steps"><button class="sc-step" data-act="scStep" data-key="${key}" data-d="-1" aria-label="${label}を1まいへらす">－</button>
        <button class="sc-step" data-act="scStep" data-key="${key}" data-d="1" aria-label="${label}を1まいふやす">＋</button></div>
        <span class="sc-sub" data-sub="${key}">${v * pts}${R('{点|てん}')}</span></div>`;
    };
    $('#scEdit').style.setProperty('--c', SC_CSS[SC.sel]);
    $('#scEdit').innerHTML = `<h3>${R(`${SC_LABEL[SC.sel]}の{人|ひと}のカード`)}</h3>
      <div class="sc-grid">${[5, 4, 3, 2, 1, 0].map(i => row(i, `${i + 1}点`, i + 1, POINT_COLOR[i + 1])).join('')}</div>
      <p class="muted sc-note">${R('{観光|かんこう}バスは1{点|てん}に{入|い}れてね。')}</p>`;
    $('#scEdit').querySelectorAll('.sc-num').forEach(el => el.addEventListener('input', () => scSet(el.dataset.key, el.value, false)));
    $('#scEdit').querySelectorAll('.sc-num').forEach(el => el.addEventListener('change', () => scSet(el.dataset.key, el.value, true)));
  } else {
    const d = SC.n[SC.sel];
    $('#scEdit').querySelectorAll('[data-sub]').forEach(el => { const k = el.dataset.sub; el.innerHTML = d.c[k] * (+k + 1) + R('{点|てん}'); });
  }
  // ボーナス：+3点は色を選ぶ。1点ボーナスはアプリが決めて、その色を強調する
  const bp = $('#scBonus');
  if (bp) {
    const max1 = scMax1(), n = scEntered().length;
    const chip = (k, on, act) => `<${act ? 'button type="button" data-act="scMost" data-v="' + k + '" aria-pressed="' + on + '"' : 'span' + (on ? ' aria-current="true"' : '')} class="sc-cb${on ? ' on' : ''}" style="--c:${SC_CSS[k]}">${on ? '<i aria-hidden="true">★</i>' : ''}${SC_LABEL[k]}</${act ? 'button' : 'span'}>`;
    const note1 = max1 ? R(`1{点|てん}が${max1}まいでいちばん{多|おお}い{人|ひと}に、{自動|じどう}でつくよ`)
      : R(n < 2 ? '2{人|ふたり}{以上|いじょう}のカードを{入|い}れると、{自動|じどう}でつくよ' : 'まだ1{点|てん}の{建物|たてもの}を{持|も}っている{人|ひと}がいないよ');
    bp.innerHTML = `<h3>${R('ボーナス')}</h3>
      <div class="sc-bitem"><p class="sc-bq"><b>${R('+3{点|てん}')}</b>${R('スタンプがいちばん{多|おお}くのっている{建物|たてもの}の{持|も}ち{主|ぬし}は？')}</p>
        <div class="sc-cbs" role="group" aria-label="+3点の人">${SC.players.map(k => chip(k, SC.most === k, true)).join('')}</div></div>
      <div class="sc-bitem"><p class="sc-bq"><b>${R('1{点|てん}→2{点|てん}')}</b>${R('1{点|てん}の{建物|たてもの}をいちばん{多|おお}く{持|も}っている{人|ひと}')}</p>
        <div class="sc-cbs">${SC.players.map(k => chip(k, by[k].b1 > 0, false)).join('')}</div>
        <p class="sc-hint">${note1}</p></div>`;
  }
  // 全員の合計が、カードの枚数より多くなっていないか
  const over = [0, 1, 2, 3, 4, 5].filter(i => SC.players.reduce((a, k) => a + SC.n[k].c[i], 0) > scMax(i)).map(i => `${i + 1}点`);
  const sorted = [...res].sort((a, b) => b.total - a.total), top = sorted[0].total;
  const winners = sorted.filter(r => r.total === top && top > 0);
  // いちばん上に、いま勝っている人を出す（下線はその人の色。同点なら色をならべる）
  const f2 = v => +v.toFixed(2);
  $('#scLead').innerHTML = (winners.length
    ? `<p class="sc-win${winners.length > 1 ? ' tie' : ''}"><span class="sc-wl" style="--u:linear-gradient(to right, ${winners.map((r, i, a) => `${SC_CSS[r.k]} ${f2(i / a.length * 100)}% ${f2((i + 1) / a.length * 100)}%`).join(', ')})">🏆 ${winners.map(r => `<span class="sc-wc" style="--c:${SC_CSS[r.k]}"></span>${SC_LABEL[r.k]}`).join('と')}${R(`の{勝|か}ち！ ${top}{点|てん}${winners.length > 1 ? '（{同点|どうてん}）' : ''}`)}</span></p>`
    : `<p class="sc-win sc-win-none">${R('カードの{枚数|まいすう}を{入|い}れると、{勝|か}っている{人|ひと}が{出|で}るよ')}</p>`)
    + (over.length ? `<p class="note">${R(`${over.join('・')}のカードが、{全部|ぜんぶ}で{入|はい}っている{枚数|まいすう}より{多|おお}いよ。たしかめてね。`)}</p>` : '');
}
function scSet(key, raw, fix) {
  const d = SC.n[SC.sel], max = scMax(+key);
  let v = parseInt(raw, 10); if (!Number.isFinite(v) || v < 0) v = 0; if (v > max) v = max;
  d.c[+key] = v;
  saveScore();
  if (fix) { const el = $(`.sc-num[data-key="${key}"]`); if (el) el.value = v; }
  renderScore(false);
}
ACT.scStep = el => {
  const key = el.dataset.key, cur = SC.n[SC.sel].c[+key];
  scSet(key, cur + Number(el.dataset.d), true);
};
ACT.scMost = el => {
  const k = el.dataset.v; SC.most = SC.most === k ? '' : k; saveScore(); renderScore(false);   // 同じ色をもう一度おすと取り消し
  toast(SC.most ? `${SC_LABEL[k]}に +3点` : '+3点を取り消したよ');
};
ACT.scSel = el => { SC.sel = el.dataset.v; saveScore(); renderScore(true); };
ACT.scReset = () => {
  if (!confirm('全員の点数を0にもどしますか？')) return;
  SC_COLORS.forEach(k => { SC.n[k] = scBlank(); }); SC.most = ''; saveScore(); rerender();
};

/* ---------- はじまり ---------- */
async function init() {
  // データは、順番を待たずにいっしょに読みこむ
  const json = url => fetch(url).then(r => r.json());
  const [cards, trip, more, yomi] = await Promise.allSettled([json('data/cards.json'), json('data/trip_text.json'), json('data/card_more.json'), json('data/yomi.json')]);
  TRIP = trip.status === 'fulfilled' ? trip.value : null;                         // 旅の文（なくてもアプリは動く）
  MORE = more.status === 'fulfilled' ? more.value.cards || {} : {};              // 図鑑のくわしい情報（なくても動く）
  if (cards.status === 'fulfilled') CARDS = cards.value.cards;
  else {
    $('#main').innerHTML = `<div class="empty"><p>データを読みこめませんでした。電波を確かめて、もう一度開いてください。</p></div>`; return;
  }
  // 一覧・図鑑・スライドの順番は、よみの50音順
  CARDS.sort((a, b) => a.name_kana.localeCompare(b.name_kana, 'ja') || a.id - b.id);
  CARDS.forEach(c => { c.color = POINT_COLOR[c.points] || WARP_COLOR; BYID.set(c.id, c); });
  setYomi(yomi.status === 'fulfilled' ? yomi.value.words || {} : {});   // ふりがなの読み（読みこめなくても動く。そのときはふりがななし）
  S.cur = parseIds(S.cur.join(','));

  // QR（?card=）や共有リンク（?route=）から開いたとき
  const p = new URLSearchParams(location.search);
  if (p.has('card') || p.has('route')) {
    history.replaceState(null, '', location.pathname + location.hash);
    if (p.has('card')) {
      const id = Number(p.get('card'));
      if (BYID.has(id)) { addCard(id); location.hash = '#/route'; }
    } else {
      const ids = parseIds(p.get('route'));
      if (ids.length) location.hash = `#/route/x/${ids.join(',')}`;
    }
  }
  router();
  // ためし版：同じ x23012.github.io のほかのサイトの保存データを消さないよう、オフライン機能（sw.js）は使わない
  if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => { if (new URL(r.scope).pathname.startsWith(location.pathname.replace(/[^/]*$/, ''))) r.unregister(); })).catch(() => {});
}
init();
