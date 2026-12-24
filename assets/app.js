(() => {
  'use strict';
  const M = window.MEDIA;
  const C = window.CONTENT;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const canHover = matchMedia('(hover: hover) and (pointer: fine)').matches;

  // ---------- язык ----------
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* приватный режим */ } },
  };
  let lang = (() => {
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'ru' || q === 'en') return q;
    const s = store.get('lang');
    if (s === 'ru' || s === 'en') return s;
    // поисковые роботы видят корень сайта по-русски (английская версия — по адресу ?lang=en)
    if (/bot|crawl|spider|slurp|lighthouse|yandex|google/i.test(navigator.userAgent || '')) return 'ru';
    return (navigator.language || 'ru').toLowerCase().startsWith('ru') ? 'ru' : 'en';
  })();
  const t = (k) => C.ui[lang][k] ?? C.ui.ru[k] ?? k;
  const L = (o) => (o ? o[lang] ?? o.ru : '');

  // ---------- все работы подряд (для окна и переходов) ----------
  const works = [];
  const VIDS = Object.fromEntries((M.videos || []).map((v) => [v.id, v]));
  (C.reels || []).forEach((r) => { if (VIDS[r.id]) works.push({ type: 'reel', id: r.id, r, v: VIDS[r.id] }); });
  M.models.forEach((m) => works.push({ type: '3d', id: m.id, m }));
  C.brands.forEach((b) => works.push({ type: 'brand', id: b.id, b, imgs: M.images[b.key] || [] }));
  C.games.forEach((g) => works.push({ type: 'game', id: g.id, g, imgs: M.images[g.key] || [] }));
  const workIndex = (id) => works.findIndex((w) => w.id === id);
  const prettyName = (s) => s.replace(/_/g, ' ');

  const SHOW_SHOTS = ['01_Cover', '02_Styles', '04_Specs'];
  // пак на itch.io, где продаётся персонаж (уникальный пак и сет Ready to Roblox)
  const packsOf = (name) => ((C.packs && C.packs.brainrot) || []).filter((p) => (p.members || []).includes(name));
  function shotsOf(w) {
    if (w.type === 'reel') return [{ kind: 'video', src: w.v.src, poster: w.v.poster, thumb: w.v.poster, sound: true }];
    if (w.type === '3d') {
      const m = w.m;
      return [
        { kind: 'video', src: m.video, poster: m.poster, thumb: m.poster, label: t('shot_anim') },
        // в окне — только обложка, 4 стиля и характеристики (решение автора 2026-12-06)
        ...m.shots.filter((s) => SHOW_SHOTS.includes(s.key)).map((s) => ({
          kind: 'img', src: s.src, thumb: s.thumb, w: s.w, h: s.h,
          label: t('shot_' + s.key),
        })),
      ];
    }
    if (!w.imgs.length) return [{ kind: 'html', html: soonArt(w), thumb: '' }];
    return w.imgs.map((i) => ({ kind: 'img', src: i.src, thumb: i.thumb, w: i.w, h: i.h }));
  }

  function workName(w) {
    if (w.type === '3d') return prettyName(w.m.name);
    if (w.type === 'reel') return L(w.r.name);
    const o = w.b || w.g;
    return lang === 'ru' && o.nameRu ? o.nameRu : o.name;
  }

  // ---------- статичные тексты ----------
  function applyStatic() {
    document.documentElement.lang = lang;
    document.title = lang === 'ru'
      ? 'Анатомия человека 3D — 3D-модели анатомии, мышцы, скелет, органы | EKLIRIK'
      : 'Human Anatomy 3D Models — muscles, skeleton, organs, interactive atlas | EKLIRIK';
    const md = document.querySelector('meta[name="description"]');
    if (md) md.content = lang === 'ru'
      ? '3D-модели анатомии человека и животных с интерактивным 3D-атласом: мышцы, скелет и суставы, органы, сердце, мозг, глаз, ухо, зубы, позвоночник. Blender, GLB, FBX. Студия EKLIRIK: 3D-моделирование, бренды, игры Roblox, видео.'
      : 'Human and animal anatomy 3D models with an interactive 3D atlas: muscles, skeleton and joints, organs, heart, brain, eye, ear, teeth, spine. Blender, GLB, FBX. EKLIRIK studio: 3D modelling, brands, Roblox games, video.';
    $$('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    $$('[data-i18n-html]').forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
    $$('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); el.setAttribute('aria-label', el.title); });
    $$('.lang button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  }

  // ---------- бегущая лента персонажей ----------
  function renderMarquee() {
    const items = M.models.map((m) =>
      `<button class="mq" type="button" data-work="${esc(m.id)}" tabindex="-1" aria-hidden="true"><img src="${m.card}" alt="" decoding="async" width="${m.cardW}" height="${m.cardH}"></button>`).join('');
    $('#marquee').innerHTML = items + items;
  }

  // ---------- видео для девелоперов ----------
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmtDur = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  function renderReels() {
    const list = works.filter((w) => w.type === 'reel');
    $('#heroReels').innerHTML = list.map((w) => `
      <button class="hreel" type="button" data-work="${esc(w.id)}" aria-label="${esc(workName(w))}">
        <video src="${w.v.prev}" poster="${w.v.poster}" muted loop playsinline ${reduceMotion ? '' : 'autoplay'} preload="metadata"></video>
        <span class="hreel__name">${esc(workName(w))}</span>
      </button>`).join('');
    $('#reels').innerHTML = list.map((w, i) => `
      <button class="reel reveal" type="button" data-work="${esc(w.id)}" style="transition-delay:${i * 60}ms">
        <div class="reel__media">
          <img src="${w.v.poster}" alt="${esc(workName(w))}" loading="lazy" decoding="async">
          <video muted loop playsinline preload="none" data-src="${w.v.prev}"></video>
          <span class="reel__play" aria-hidden="true">▶</span>
          <span class="reel__dur">${fmtDur(w.v.dur)}</span>
        </div>
        <div class="reel__body">
          <span class="reel__name">${esc(workName(w))}</span>
          <span class="reel__type">${esc(L(w.r.type))}</span>
        </div>
      </button>`).join('');
  }

  // ---------- 3D ----------
  // паки на itch.io: анимированная обложка (крутится, пока на экране) + концепты + ссылка
  function packCard(p, i, horror) {
    const name = p.name ? L(p.name) : `${t('pk_vol')} ${p.vol}`;
    const src = `media/3d/pack-${p.id}`;
    const plural = (n, ru, en) => {
      if (lang !== 'ru') return en;
      const a = n % 10, b = n % 100;
      return a === 1 && b !== 11 ? ru[0] : a >= 2 && a <= 4 && (b < 12 || b > 14) ? ru[1] : ru[2];
    };
    const meta = p.meta ? L(p.meta) : `${p.chars} ${plural(p.chars, ['персонаж', 'персонажа', 'персонажей'], t('pk_chars'))}`
      + (p.models ? ` · ${p.models.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US')} ${plural(p.models, ['модель', 'модели', 'моделей'], t('pk_models'))}` : '');
    return `
      <article class="pack reveal" style="transition-delay:${(i % 3) * 60}ms">
        <a class="pack__media" href="${esc(p.url)}" target="_blank" rel="noopener" aria-label="${esc(name)} — itch.io">
          <img src="${src}.webp" alt="${esc(name)}" loading="lazy" decoding="async">
          <video muted loop playsinline preload="none" data-src="${src}.mp4"></video>
        </a>
        <div class="pack__body">
          <div><span class="pack__name">${esc(name)}</span><span class="pack__meta">${esc(meta)}</span></div>
          <div class="pack__links">
            <button class="pack__btn" type="button" data-concepts="${src}-concepts.webp">${esc(p.clabel ? L(p.clabel) : t('pk_concepts'))}</button>
            <a class="pack__btn pack__btn--acc" href="${esc(p.url)}" target="_blank" rel="noopener">itch.io ↗</a>
          </div>
        </div>
      </article>`;
  }
  let packObs;
  function render3d() {
    const P = C.packs || { brainrot: [], horror: [] };
    $('#packsBr').innerHTML = P.brainrot.map((p, i) => packCard(p, i, false)).join('');
    $('#packsHr').innerHTML = P.horror.map((p, i) => packCard(p, i, true)).join('');
    if (packObs) packObs.disconnect();
    if (!reduceMotion && 'IntersectionObserver' in window) {
      packObs = new IntersectionObserver((ents) => ents.forEach((e) => playCard(e.target, e.isIntersecting)), { threshold: 0.4 });
      $$('.pack').forEach((c) => packObs.observe(c));
    }
    bindVideoCards();
  }
  // концепты паков — простое окно с картинкой
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-concepts]');
    const lb = $('#lb');
    if (!lb) return;
    if (b) { $('img', lb).src = b.dataset.concepts; lb.showModal(); return; }
    if (lb.open && (e.target === lb || e.target.closest('.lb__x'))) lb.close();
  });

  function playCard(card, on) {
    const v = $('video', card);
    if (!v) return;
    if (on) {
      if (!v.src) v.src = v.dataset.src;
      const p = v.play();
      if (p) p.then(() => card.classList.add('playing')).catch(() => {});
    } else {
      v.pause();
      card.classList.remove('playing');
    }
  }

  let cardObserver;
  function bindVideoCards() {
    const cards = $$('.c3d, .reel');
    if (canHover) {
      cards.forEach((c) => {
        c.addEventListener('pointerenter', () => playCard(c, true));
        c.addEventListener('pointerleave', () => playCard(c, false));
        c.addEventListener('focus', () => playCard(c, true));
        c.addEventListener('blur', () => playCard(c, false));
      });
    } else if ('IntersectionObserver' in window) {
      // на телефоне анимация включается, когда карточка почти целиком на экране
      if (cardObserver) cardObserver.disconnect();
      cardObserver = new IntersectionObserver((ents) => {
        ents.forEach((e) => playCard(e.target, e.intersectionRatio >= 0.7));
      }, { threshold: [0, 0.7] });
      cards.forEach((c) => cardObserver.observe(c));
    }
  }

  // ---------- брендинг ----------
  // заглушка для работы, у которой ещё нет картинок (показывается с меткой «Скоро»)
  function soonArt(w) {
    return `<div class="quark"><div class="quark__orbit"></div><div class="quark__orbit quark__orbit--2"></div><span class="quark__word">${esc(workName(w))}</span></div>`;
  }

  function brandCard(w, feature) {
    const b = w.b;
    const img = w.imgs[0];
    const media = img
      ? `<div class="bcard__img"><img src="${img.card}" alt="${esc(workName(w))}" loading="lazy" decoding="async" width="${img.w}" height="${img.h}"></div>`
      : soonArt(w);
    const soon = !img ? ` <span class="soon">${esc(t('soon'))}</span>` : '';
    return `
      <button class="bcard reveal${feature ? ' bcard--feature' : ''}" type="button" data-work="${esc(w.id)}">
        ${media}
        <div class="bcard__body">
          <span class="bcard__name">${esc(workName(w))}${soon}</span>
          <span class="bcard__type">${esc(L(b.type))}</span>
        </div>
      </button>`;
  }

  function renderBrands() {
    const list = works.filter((w) => w.type === 'brand');
    $('#brands').innerHTML = list.map((w) => brandCard(w, false)).join('');
  }

  // ---------- игры ----------
  function renderGames() {
    $('#gamesList').innerHTML = works.filter((w) => w.type === 'game').map((w) => {
      const g = w.g;
      const cover = w.imgs[0];
      const strip = w.imgs.slice(1, 4).map((i) => `<img src="${i.thumb}" alt="" loading="lazy">`).join('');
      return `
        <article class="game reveal">
          <button class="game__media" type="button" data-work="${esc(w.id)}" aria-label="${esc(g.name)}">
            <img src="${cover.card}" alt="${esc(g.name)}" loading="lazy" decoding="async" width="${cover.w}" height="${cover.h}">
            <span class="game__strip">${strip}</span>
          </button>
          <div class="game__body">
            <span class="game__tag">${esc(L(g.tagline))}</span>
            <h3>${esc(g.name)}</h3>
            <p>${esc(L(g.desc))}</p>
            <ul>${L(g.features).map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
            <button class="btn btn--accent" type="button" data-work="${esc(w.id)}">${esc(t('more'))} →</button>
          </div>
        </article>`;
    }).join('');
  }

  // ---------- музыкальные YouTube-каналы (ссылки наружу) ----------
  function renderMusic() {
    $('#channels').innerHTML = (C.music || []).map((c) => `
      <a class="chan reveal" href="${esc(c.url)}" target="_blank" rel="noopener">
        <div class="chan__img"><img src="${esc(c.cover)}" alt="${esc(c.name)}" loading="lazy" decoding="async"><span class="chan__yt" aria-hidden="true">▶</span></div>
        <div class="chan__body">
          <span class="chan__type">${esc(L(c.type))}</span>
          <h3>${esc(c.name)}</h3>
          <p>${esc(L(c.desc))}</p>
          <span class="chan__link">${esc(t('yt_open'))} ↗</span>
        </div>
      </a>`).join('');
  }

  // ---------- контакты ----------
  function renderContacts() {
    const c = C.contacts;
    let html = '';
    if (c.telegram) html += `<a class="btn btn--dark" href="https://t.me/${encodeURIComponent(c.telegram)}" target="_blank" rel="noopener">${esc(t('contact_tg'))} →</a>`;
    if (c.email) html += `<a class="btn btn--line" href="mailto:${esc(c.email)}">${esc(t('contact_mail'))}</a>`;
    $('#contactBtns').innerHTML = html;
  }

  // ---------- 3D-анатомия ----------
  function renderAnatomy() {
    const A = C.anatomy || {};
    // компактный блок версии 1: ролики и «Что внутри» — на странице anatomy/. Кнопки: страница модели и покупка — только itch.io; демо на сайте нет
    const page = A.page ? (A.page[lang] || A.page.ru) : 'anatomy/';
    let html = `<a class="btn btn--accent anat__more" id="anatMore" href="${esc(page)}">${esc(t('anat_more'))}</a>`;
    if (A.itch) html += `<a class="btn btn--ghost" href="${esc(A.itch)}" target="_blank" rel="noopener">${esc(t('anat_buy_itch'))}</a>`;
    $('#anatBtns').innerHTML = html;
  }

  // ---------- 3D-анатомия, версия 2 ----------
  function renderAnatomy2() {
    const H = C.anatomy2 || {};
    if (!$('#an2Feat')) return;
    $('#an2Feat').innerHTML = (t('an2_feats') || []).map((s) => `<li>${esc(s)}</li>`).join('');
    const page = H.page ? (H.page[lang] || H.page.ru) : '';
    let html = page ? `<a class="btn btn--accent anat__more" href="${esc(page)}">${esc(t('anat_more'))}</a>` : '';
    if (H.itch) html += `<a class="btn ${page ? 'btn--ghost' : 'btn--accent'}" href="${esc(H.itch)}" target="_blank" rel="noopener">${esc(t('anat_buy_itch'))}</a>`;
    else html += `<span class="btn btn--ghost" aria-disabled="true" style="cursor:default;opacity:.8">${esc(t('anat_soon'))}</span>`;
    $('#an2Btns').innerHTML = html;
    const pv = $('#an2Promo');
    if (pv) {
      const src = `media/muscle-anatomy-v2/guide/0_show_${lang}.mp4`;
      pv.poster = `media/muscle-anatomy-v2/guide/0_show_${lang}.jpg`;
      pv.dataset.src = src;
      if (pv.getAttribute('src') && pv.getAttribute('src') !== src) { pv.src = src; const p = pv.play(); if (p) p.catch(() => {}); }
    }
    const vids = $('#an2Videos');
    if (vids) vids.classList.toggle('en-first', lang === 'en');
  }

  // ---------- 3D-анатомия, версия 3: кадры сменяются сами, щелчок по миниатюре выбирает кадр ----------
  let an3i = 0, an3timer = 0;
  function renderAnatomy3() {
    const A = C.anatomy3, box = $('#an3Thumbs'), img = $('#an3Img');
    if (!A) return;
    const bb = $('#an3Btns'), page = A.page ? (A.page[lang] || A.page.ru) : '';
    if (bb) bb.innerHTML = (page ? `<a class="btn btn--accent anat__more" href="${esc(page)}">${esc(t('anat_more'))}</a>` : '')
      + `<a class="btn ${page ? 'btn--ghost' : 'btn--accent'}" href="${esc(A.itch)}" target="_blank" rel="noopener">${esc(t('anat_buy_itch'))}</a>`;
    // 2026-12-24: промо-ролик V3 вместо кадров (RU / EN по языку сайта)
    const pv = $('#an3Promo');
    if (pv && A.media) {
      const src = `media/${A.media}/tour_${lang}.mp4`;
      pv.poster = `media/${A.media}/tour_${lang}.jpg`;
      pv.dataset.src = src;
      if (pv.getAttribute('src') && pv.getAttribute('src') !== src) { pv.src = src; const p = pv.play(); if (p) p.catch(() => {}); }
      return;
    }
    if (!box) return;
    const names = t('an3_shots'), btns = [...box.querySelectorAll('button')];
    const show = (i) => {
      an3i = i;
      const src = `media/anatomy/v3/${A.shots[i]}.jpg`;
      if (img.getAttribute('src') !== src) {
        const pre = new Image();               // новый кадр проявляется поверх старого, когда уже загружен
        pre.onload = () => {
          if (an3i !== i) return;
          img.parentElement.style.background = `url(${img.currentSrc || img.src}) center / cover`;
          img.src = src;
          if (img.animate) img.animate([{ opacity: 0, transform: 'scale(1.05)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 900, easing: 'ease-out' });
        };
        pre.src = src;
      }
      img.alt = names[i];
      btns.forEach((b, j) => { b.setAttribute('aria-pressed', String(j === i)); b.setAttribute('aria-label', names[j]); });
    };
    btns.forEach((b, i) => { b.onclick = () => { clearInterval(an3timer); show(i); }; });
    show(an3i);
    clearInterval(an3timer);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    an3timer = setInterval(() => {
      const r = img.getBoundingClientRect();
      if (!document.hidden && r.bottom > 0 && r.top < innerHeight) show((an3i + 1) % A.shots.length);
    }, 4000);
  }

  // ---------- 3D: внутренние органы ----------
  function renderOrgans() {
    const O = C.organs || {};
    if (!$('#orgFeat')) return;
    $('#orgFeat').innerHTML = (t('org_feats') || []).map((s) => `<li>${esc(s)}</li>`).join('');
    const page = O.page ? (O.page[lang] || O.page.ru) : 'organs/';
    let html = `<a class="btn btn--accent anat__more" id="orgMore" href="${esc(page)}">${esc(t('anat_more'))}</a>`;
    if (O.itch) html += `<a class="btn btn--ghost" href="${esc(O.itch)}" target="_blank" rel="noopener">${esc(t('org_buy'))}</a>`;
    $('#orgBtns').innerHTML = html;
    // промо-петля органов — 45-секундный ролик с подписями на языке посетителя
    const pv = $('#orgPromo');
    if (pv) {
      const src = `media/organs/tour_${lang}.mp4`;
      pv.poster = `media/organs/tour_${lang}.jpg`;
      pv.dataset.src = src;
      if (pv.getAttribute('src') && pv.getAttribute('src') !== src) { pv.src = src; const p = pv.play(); if (p) p.catch(() => {}); }
    }
  }

  // ---------- 3D: анатомия лошади — промо-петля, «Что внутри», ролики RU/EN (#horseVideos), покупка на itch ----------
  function renderHorse() {
    const H = C.horse || {};
    if (!$('#horseFeat')) return;
    $('#horseFeat').innerHTML = (t('horse_feats') || []).map((s) => `<li>${esc(s)}</li>`).join('');
    const page = H.page ? (H.page[lang] || H.page.ru) : '';
    let html = page ? `<a class="btn btn--accent anat__more" href="${esc(page)}">${esc(t('anat_more'))}</a>` : '';
    if (H.itch) html += `<a class="btn ${page ? 'btn--ghost' : 'btn--accent'}" href="${esc(H.itch)}" target="_blank" rel="noopener">${esc(t('horse_buy'))}</a>`;
    $('#horseBtns').innerHTML = html;
    const pv = $('#horsePromo');
    if (pv) {
      const src = `media/horse/tour_${lang}.mp4`;
      pv.poster = `media/horse/tour_${lang}.jpg`;
      pv.dataset.src = src;
      if (pv.getAttribute('src') && pv.getAttribute('src') !== src) { pv.src = src; const p = pv.play(); if (p) p.catch(() => {}); }
    }
    const vids = $('#horseVideos');
    if (vids) vids.classList.toggle('en-first', lang === 'en');
  }

  // ---------- 3D: анатомия коровы — промо-петля, «Что внутри», ролики RU/EN (#cowVideos); ссылки на покупку пока нет ----------
  function renderCow() {
    const H = C.cow || {};
    if (!$('#cowFeat')) return;
    $('#cowFeat').innerHTML = (t('cow_feats') || []).map((s) => `<li>${esc(s)}</li>`).join('');
    const page = H.page ? (H.page[lang] || H.page.ru) : '';
    let html = page ? `<a class="btn btn--accent anat__more" href="${esc(page)}">${esc(t('anat_more'))}</a>` : '';
    html += H.itch ? `<a class="btn btn--ghost" href="${esc(H.itch)}" target="_blank" rel="noopener">${esc(t('horse_buy'))}</a>`
      : `<span class="btn btn--ghost" aria-disabled="true" style="opacity:.75;cursor:default">${esc(t('cow_soon'))}</span>`;
    $('#cowBtns').innerHTML = html;
    const pv = $('#cowPromo');
    if (pv) {
      const src = `media/cow/tour_${lang}.mp4`;
      pv.poster = `media/cow/tour_${lang}.jpg`;
      pv.dataset.src = src;
      if (pv.getAttribute('src') && pv.getAttribute('src') !== src) { pv.src = src; const p = pv.play(); if (p) p.catch(() => {}); }
    }
    const vids = $('#cowVideos');
    if (vids) vids.classList.toggle('en-first', lang === 'en');
  }

  // ---------- 3D: голова — промо-петля, «Что внутри», ролики RU/EN (#headVideos), покупка на itch ----------
  function renderHead() {
    const H = C.head || {};
    if (!$('#headFeat')) return;
    $('#headFeat').innerHTML = (t('head_feats') || []).map((s) => `<li>${esc(s)}</li>`).join('');
    const page = H.page ? (H.page[lang] || H.page.ru) : '';
    let html = page ? `<a class="btn btn--accent anat__more" href="${esc(page)}">${esc(t('anat_more'))}</a>` : '';
    if (H.itch) html += `<a class="btn ${page ? 'btn--ghost' : 'btn--accent'}" href="${esc(H.itch)}" target="_blank" rel="noopener">${esc(t('head_buy'))}</a>`;
    $('#headBtns').innerHTML = html;
    const pv = $('#headPromo');
    if (pv) {
      const src = `media/head/tour_${lang}.mp4`;
      pv.poster = `media/head/tour_${lang}.jpg`;
      pv.dataset.src = src;
      if (pv.getAttribute('src') && pv.getAttribute('src') !== src) { pv.src = src; const p = pv.play(); if (p) p.catch(() => {}); }
    }
    const vids = $('#headVideos');
    if (vids) vids.classList.toggle('en-first', lang === 'en');
  }

  // ---------- 3D: сердце и сосуды — промо-петля, «Что внутри», ролики RU/EN (#heartVideos), покупка на itch ----------
  function renderHeart() {
    const H = C.heart || {};
    if (!$('#heartFeat')) return;
    $('#heartFeat').innerHTML = (t('heart_feats') || []).map((s) => `<li>${esc(s)}</li>`).join('');
    const page = H.page ? (H.page[lang] || H.page.ru) : '';
    let html = page ? `<a class="btn btn--accent anat__more" href="${esc(page)}">${esc(t('anat_more'))}</a>` : '';
    if (H.itch) html += `<a class="btn ${page ? 'btn--ghost' : 'btn--accent'}" href="${esc(H.itch)}" target="_blank" rel="noopener">${esc(t('heart_buy'))}</a>`;
    $('#heartBtns').innerHTML = html;
    const pv = $('#heartPromo');
    if (pv) {
      const src = `media/heart/tour_${lang}.mp4`;
      pv.poster = `media/heart/tour_${lang}.jpg`;
      pv.dataset.src = src;
      if (pv.getAttribute('src') && pv.getAttribute('src') !== src) { pv.src = src; const p = pv.play(); if (p) p.catch(() => {}); }
    }
    const vids = $('#heartVideos');
    if (vids) vids.classList.toggle('en-first', lang === 'en');
  }

  // ---------- 3D: лицо и шея — промо-петля, «Что внутри», ролики RU/EN (#faceVideos), покупка на itch ----------
  function renderFace() {
    const H = C.face || {};
    if (!$('#faceFeat')) return;
    $('#faceFeat').innerHTML = (t('face_feats') || []).map((s) => `<li>${esc(s)}</li>`).join('');
    const page = H.page ? (H.page[lang] || H.page.ru) : '';
    let html = page ? `<a class="btn btn--accent anat__more" href="${esc(page)}">${esc(t('anat_more'))}</a>` : '';
    if (H.itch) html += `<a class="btn ${page ? 'btn--ghost' : 'btn--accent'}" href="${esc(H.itch)}" target="_blank" rel="noopener">${esc(t('face_buy'))}</a>`;
    $('#faceBtns').innerHTML = html;
    const pv = $('#facePromo');
    if (pv) {
      const src = `media/face/tour_${lang}.mp4`;
      pv.poster = `media/face/tour_${lang}.jpg`;
      pv.dataset.src = src;
      if (pv.getAttribute('src') && pv.getAttribute('src') !== src) { pv.src = src; const p = pv.play(); if (p) p.catch(() => {}); }
    }
    const vids = $('#faceVideos');
    if (vids) vids.classList.toggle('en-first', lang === 'en');
  }

  // ---------- 3D: собака — промо-петля, «Что внутри», ролики RU/EN (#dogVideos), покупка на itch ----------
  function renderDog() {
    const H = C.dog || {};
    if (!$('#dogFeat')) return;
    $('#dogFeat').innerHTML = (t('dog_feats') || []).map((s) => `<li>${esc(s)}</li>`).join('');
    const page = H.page ? (H.page[lang] || H.page.ru) : '';
    let html = page ? `<a class="btn btn--accent anat__more" href="${esc(page)}">${esc(t('anat_more'))}</a>` : '';
    if (H.itch) html += `<a class="btn ${page ? 'btn--ghost' : 'btn--accent'}" href="${esc(H.itch)}" target="_blank" rel="noopener">${esc(t('dog_buy'))}</a>`;
    $('#dogBtns').innerHTML = html;
    const pv = $('#dogPromo');
    if (pv) {
      const src = `media/dog/tour_${lang}.mp4`;
      pv.poster = `media/dog/tour_${lang}.jpg`;
      pv.dataset.src = src;
      if (pv.getAttribute('src') && pv.getAttribute('src') !== src) { pv.src = src; const p = pv.play(); if (p) p.catch(() => {}); }
    }
    const vids = $('#dogVideos');
    if (vids) vids.classList.toggle('en-first', lang === 'en');
  }

  // ---------- 3D: анатомия сердца — промо-петля, «Что внутри», ролики RU/EN (#hanatVideos), покупка на itch ----------
  function renderHanat() {
    const H = C.hanat || {};
    if (!$('#hanatFeat')) return;
    $('#hanatFeat').innerHTML = (t('hanat_feats') || []).map((s) => `<li>${esc(s)}</li>`).join('');
    const page = H.page ? (H.page[lang] || H.page.ru) : '';
    let html = page ? `<a class="btn btn--accent anat__more" href="${esc(page)}">${esc(t('anat_more'))}</a>` : '';
    if (H.itch) html += `<a class="btn ${page ? 'btn--ghost' : 'btn--accent'}" href="${esc(H.itch)}" target="_blank" rel="noopener">${esc(t('hanat_buy'))}</a>`;
    else html += `<span class="btn btn--ghost" aria-disabled="true" style="cursor:default;opacity:.8">${esc(t('hanat_soon'))}</span>`;
    $('#hanatBtns').innerHTML = html;
    const pv = $('#hanatPromo');
    if (pv) {
      const src = `media/heart-anatomy/guide/8_cycle_${lang}.mp4`;
      pv.poster = `media/heart-anatomy/guide/8_cycle_${lang}.jpg`;
      pv.dataset.src = src;
      if (pv.getAttribute('src') && pv.getAttribute('src') !== src) { pv.src = src; const p = pv.play(); if (p) p.catch(() => {}); }
    }
    const vids = $('#hanatVideos');
    if (vids) vids.classList.toggle('en-first', lang === 'en');
  }

  // ---------- 3D: анатомия глаза — промо-петля, «Что внутри», ролики RU/EN (#eyeVideos), покупка на itch ----------
  function renderEye() {
    const H = C.eye || {};
    if (!$('#eyeFeat')) return;
    $('#eyeFeat').innerHTML = (t('eye_feats') || []).map((s) => `<li>${esc(s)}</li>`).join('');
    const page = H.page ? (H.page[lang] || H.page.ru) : '';
    let html = page ? `<a class="btn btn--accent anat__more" href="${esc(page)}">${esc(t('eye_more'))}</a>` : '';
    if (H.itch) html += `<a class="btn ${page ? 'btn--ghost' : 'btn--accent'}" href="${esc(H.itch)}" target="_blank" rel="noopener">${esc(t('eye_buy'))}</a>`;
    else html += `<span class="btn btn--ghost" aria-disabled="true" style="cursor:default;opacity:.8">${esc(t('eye_soon'))}</span>`;
    $('#eyeBtns').innerHTML = html;
    const pv = $('#eyePromo');
    if (pv) {
      const src = `media/eye-anatomy/guide/5_explode_${lang}.mp4`;
      pv.poster = `media/eye-anatomy/guide/5_explode_${lang}.jpg`;
      pv.dataset.src = src;
      if (pv.getAttribute('src') && pv.getAttribute('src') !== src) { pv.src = src; const p = pv.play(); if (p) p.catch(() => {}); }
    }
    const vids = $('#eyeVideos');
    if (vids) vids.classList.toggle('en-first', lang === 'en');
  }

  // ---------- 3D: анатомия уха — промо-петля, «Что внутри», ролики RU/EN (#earVideos), покупка на itch ----------
  function renderEar() {
    const H = C.ear || {};
    if (!$('#earFeat')) return;
    $('#earFeat').innerHTML = (t('ear_feats') || []).map((s) => `<li>${esc(s)}</li>`).join('');
    const page = H.page ? (H.page[lang] || H.page.ru) : '';
    let html = page ? `<a class="btn btn--accent anat__more" href="${esc(page)}">${esc(t('ear_more'))}</a>` : '';
    if (H.itch) html += `<a class="btn ${page ? 'btn--ghost' : 'btn--accent'}" href="${esc(H.itch)}" target="_blank" rel="noopener">${esc(t('ear_buy'))}</a>`;
    else html += `<span class="btn btn--ghost" aria-disabled="true" style="cursor:default;opacity:.8">${esc(t('ear_soon'))}</span>`;
    $('#earBtns').innerHTML = html;
    const pv = $('#earPromo');
    if (pv) {
      const src = `media/ear-anatomy/guide/4_explode_${lang}.mp4`;
      pv.poster = `media/ear-anatomy/guide/4_explode_${lang}.jpg`;
      pv.dataset.src = src;
      if (pv.getAttribute('src') && pv.getAttribute('src') !== src) { pv.src = src; const p = pv.play(); if (p) p.catch(() => {}); }
    }
    const vids = $('#earVideos');
    if (vids) vids.classList.toggle('en-first', lang === 'en');
  }

  // ---------- 3D: анатомия позвоночника — промо-петля, «Что внутри», ролики RU/EN (#spineVideos), покупка на itch ----------
  function renderSpine() {
    const H = C.spine || {};
    if (!$('#spineFeat')) return;
    $('#spineFeat').innerHTML = (t('spine_feats') || []).map((s) => `<li>${esc(s)}</li>`).join('');
    const page = H.page ? (H.page[lang] || H.page.ru) : '';
    let html = page ? `<a class="btn btn--accent anat__more" href="${esc(page)}">${esc(t('spine_more'))}</a>` : '';
    if (H.itch) html += `<a class="btn ${page ? 'btn--ghost' : 'btn--accent'}" href="${esc(H.itch)}" target="_blank" rel="noopener">${esc(t('spine_buy'))}</a>`;
    else html += `<span class="btn btn--ghost" aria-disabled="true" style="cursor:default;opacity:.8">${esc(t('spine_soon'))}</span>`;
    $('#spineBtns').innerHTML = html;
    const pv = $('#spinePromo');
    if (pv) {
      const src = `media/spine-anatomy/guide/4_apart_${lang}.mp4`;
      pv.poster = `media/spine-anatomy/guide/4_apart_${lang}.jpg`;
      pv.dataset.src = src;
      if (pv.getAttribute('src') && pv.getAttribute('src') !== src) { pv.src = src; const p = pv.play(); if (p) p.catch(() => {}); }
    }
    const vids = $('#spineVideos');
    if (vids) vids.classList.toggle('en-first', lang === 'en');
  }

  // ---------- 3D: пищеварительная система — промо-петля, «Что внутри», ролики RU/EN (#digestVideos), покупка на itch ----------
  function renderDigest() {
    const H = C.digest || {};
    if (!$('#digestFeat')) return;
    $('#digestFeat').innerHTML = (t('digest_feats') || []).map((s) => `<li>${esc(s)}</li>`).join('');
    const page = H.page ? (H.page[lang] || H.page.ru) : '';
    let html = page ? `<a class="btn btn--accent anat__more" href="${esc(page)}">${esc(t('digest_more'))}</a>` : '';
    if (H.itch) html += `<a class="btn ${page ? 'btn--ghost' : 'btn--accent'}" href="${esc(H.itch)}" target="_blank" rel="noopener">${esc(t('digest_buy'))}</a>`;
    else html += `<span class="btn btn--ghost" aria-disabled="true" style="cursor:default;opacity:.8">${esc(t('digest_soon'))}</span>`;
    $('#digestBtns').innerHTML = html;
    const pv = $('#digestPromo');
    if (pv) {
      const src = `media/digestive-system/guide/1_path_${lang}.mp4`;
      pv.poster = `media/digestive-system/guide/1_path_${lang}.jpg`;
      pv.dataset.src = src;
      if (pv.getAttribute('src') && pv.getAttribute('src') !== src) { pv.src = src; const p = pv.play(); if (p) p.catch(() => {}); }
    }
    const vids = $('#digestVideos');
    if (vids) vids.classList.toggle('en-first', lang === 'en');
  }

  // ---------- 3D: анатомия кролика — промо-петля, «Что внутри», ролики RU/EN (#rabbitVideos), покупка на itch ----------
  function renderRabbit() {
    const H = C.rabbit || {};
    if (!$('#rabbitFeat')) return;
    $('#rabbitFeat').innerHTML = (t('rabbit_feats') || []).map((s) => `<li>${esc(s)}</li>`).join('');
    const page = H.page ? (H.page[lang] || H.page.ru) : '';
    let html = page ? `<a class="btn btn--accent anat__more" href="${esc(page)}">${esc(t('rabbit_more'))}</a>` : '';
    if (H.itch) html += `<a class="btn ${page ? 'btn--ghost' : 'btn--accent'}" href="${esc(H.itch)}" target="_blank" rel="noopener">${esc(t('rabbit_buy'))}</a>`;
    else html += `<span class="btn btn--ghost" aria-disabled="true" style="cursor:default;opacity:.8">${esc(t('rabbit_soon'))}</span>`;
    $('#rabbitBtns').innerHTML = html;
    const pv = $('#rabbitPromo');
    if (pv) {
      const src = `media/rabbit-anatomy/guide/1_card_${lang}.mp4`;
      pv.poster = `media/rabbit-anatomy/guide/1_card_${lang}.jpg`;
      pv.dataset.src = src;
      if (pv.getAttribute('src') && pv.getAttribute('src') !== src) { pv.src = src; const p = pv.play(); if (p) p.catch(() => {}); }
    }
    const vids = $('#rabbitVideos');
    if (vids) vids.classList.toggle('en-first', lang === 'en');
  }

  // ---------- 3D: женская репродуктивная система — промо-петля, «Что внутри»; itch пока нет: «Купить» неактивна ----------
  function renderRepro() {
    const H = C.repro || {};
    if (!$('#reproFeat')) return;
    $('#reproFeat').innerHTML = (t('repro_feats') || []).map((s) => `<li>${esc(s)}</li>`).join('');
    const page = H.page ? (H.page[lang] || H.page.ru) : '';
    let html = page ? `<a class="btn btn--accent anat__more" href="${esc(page)}">${esc(t('repro_more'))}</a>` : '';
    if (H.itch) html += `<a class="btn btn--ghost" href="${esc(H.itch)}" target="_blank" rel="noopener">${esc(t('repro_buy'))}</a>`;
    else html += `<span class="btn btn--ghost" aria-disabled="true" style="cursor:default;opacity:.8" title="${esc(t('repro_soon'))}">${esc(t('repro_buy'))}</span>`;
    $('#reproBtns').innerHTML = html;
    const pv = $('#reproPromo');
    if (pv) {
      const src = `media/female-reproductive-system/guide_${lang}.mp4`;
      pv.poster = `media/female-reproductive-system/guide_${lang}.jpg`;
      pv.dataset.src = src;
      if (pv.getAttribute('src') && pv.getAttribute('src') !== src) { pv.src = src; const p = pv.play(); if (p) p.catch(() => {}); }
    }
  }

  // ---------- 3D: анатомия курицы — промо без звука, «Что внутри», «Подробнее» и itch; ролики — на странице модели ----------
  function renderChicken() {
    const H = C.chicken || {};
    if (!$('#chickenFeat')) return;
    $('#chickenFeat').innerHTML = (t('chicken_feats') || []).map((s) => `<li>${esc(s)}</li>`).join('');
    const page = H.page ? (H.page[lang] || H.page.ru) : '';
    let html = page ? `<a class="btn btn--accent anat__more" href="${esc(page)}">${esc(t('chicken_more'))}</a>` : '';
    if (H.itch) html += `<a class="btn btn--ghost" href="${esc(H.itch)}" target="_blank" rel="noopener">${esc(t('chicken_buy'))}</a>`;
    $('#chickenBtns').innerHTML = html;
    const pv = $('#chickenPromo');
    if (pv) {
      const src = `media/chicken-anatomy/guide_${lang}.mp4`;
      pv.poster = `media/chicken-anatomy/guide_${lang}.jpg`;
      pv.dataset.src = src;
      if (pv.getAttribute('src') && pv.getAttribute('src') !== src) { pv.src = src; const p = pv.play(); if (p) p.catch(() => {}); }
    }
  }

  // ---------- 3D: двигатели — карточка на каждый двигатель ----------
  function partsWord(n) {
    if (lang !== 'ru') return t('eng_parts');
    const a = n % 10, b = n % 100;
    return a === 1 && b !== 11 ? 'деталь' : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 'детали' : 'деталей';
  }
  function renderEngines() {
    const box = $('#engCards');
    if (!box) return;
    box.innerHTML = (C.engines || []).map((g) => {
      const page = g.page ? (g.page[lang] || g.page.ru) : '';
      const href = page || g.itch || g.buy || '';
      const ext = page ? '' : ' target="_blank" rel="noopener"';
      const name = g.name[lang] || g.name.ru;
      const cta = page ? 'eng_more' : g.itch ? 'eng_itch' : g.buy ? 'eng_buy' : 'eng_soon';
      const tag = href ? 'a' : 'div';
      return `<${tag} class="eng reveal${href ? '' : ' eng--soon'}"${href ? ` href="${esc(href)}"${ext}` : ''}>
        <span class="eng__img"><img src="media/engines/card-${esc(g.id)}.webp" alt="${esc(name)} — 3D" loading="lazy" decoding="async" width="640" height="480"></span>
        <span class="eng__body"><span class="eng__name">${esc(name)}</span><span class="eng__sub">${esc(g.sub[lang] || g.sub.ru)}</span>
        <span class="eng__meta">${g.objects} ${esc(partsWord(g.objects))}</span>
        <span class="eng__cta">${esc(t(cta))}</span></span></${tag}>`;
    }).join('');
    fitEngNames();
  }
  // название двигателя: слова целиком, длинное слово — меньше шрифт, а не перенос по буквам
  function fitEngNames() {
    $$('.eng__name').forEach((el) => {
      el.style.fontSize = '';
      let fs = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.clientWidth + 1 && fs > 11) { fs -= 0.5; el.style.fontSize = fs + 'px'; }
    });
  }
  let engFitT;
  window.addEventListener('resize', () => { clearTimeout(engFitT); engFitT = setTimeout(fitEngNames, 150); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitEngNames);

  // промо-петля: без кнопок и звука, играет, пока окошко на экране
  function bindAnatomy() {
    const promos = $$('.anat__promo video');
    const vids = $$('.anat__vid video');
    // базовая защита роликов: без пункта «Сохранить видео» в меню
    [...promos, ...vids].forEach((v) => v && v.addEventListener('contextmenu', (e) => e.preventDefault()));
    // одновременно играет только один ролик
    vids.forEach((v) => v.addEventListener('play', () => vids.forEach((o) => { if (o !== v) o.pause(); })));
    promos.forEach(bindPromo);
  }
  function bindPromo(promo) {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = () => {
      if (still) return;
      if (!promo.getAttribute('src')) promo.src = promo.dataset.src;
      const p = promo.play();
      if (p) p.catch(() => {});
    };
    if (!('IntersectionObserver' in window)) { start(); return; }
    new IntersectionObserver((ents) => ents.forEach((e) => {
      if (e.isIntersecting) start(); else promo.pause();
    }), { threshold: 0.3 }).observe(promo);
  }

  // ---------- появление при прокрутке ----------
  let revealObs;
  function watchReveal() {
    const els = $$('.reveal:not(.in)');
    if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
    if (!revealObs) {
      revealObs = new IntersectionObserver((ents) => ents.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add('in'); revealObs.unobserve(e.target); }
      }), { rootMargin: '0px 0px -8% 0px' });
    }
    els.forEach((e) => revealObs.observe(e));
  }

  // ---------- посещаемость: сегодня / за месяц / за год (Яндекс Метрика, посетители) ----------
  // assets/stats.json обновляет задача GitHub Actions (.github/workflows/metrika-stats.yml); свежий файл берём
  // прямо из репозитория (без пересборки сайта), запасной — копия на сайте
  let statsData = null;
  const STATS_URLS = ['https://raw.githubusercontent.com/eklirik/portfolio/main/assets/stats.json', 'assets/stats.json'];
  function paintStats() {
    const box = $('#siteStats');
    if (!box || !statsData) return;
    const nf = new Intl.NumberFormat(lang === 'ru' ? 'ru-RU' : 'en-US');
    ['day', 'month', 'year'].forEach((k) => {
      const b = box.querySelector(`[data-k="${k}"] b`);
      if (b && typeof statsData[k] === 'number') b.textContent = nf.format(statsData[k]);
    });
    if (statsData.updated) {
      const d = new Date(statsData.updated);
      box.title = t('stat_title') + ' — ' + d.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' });
    }
  }
  function renderStats() {
    if (statsData) { paintStats(); return; }
    const tryUrl = (i) => {
      if (i >= STATS_URLS.length) return;
      fetch(STATS_URLS[i] + '?t=' + Date.now(), { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((j) => { statsData = j; paintStats(); })
        .catch(() => tryUrl(i + 1));
    };
    tryUrl(0);
  }

  // ---------- «Что мы делаем»: плитки раскрываются по щелчку, второй щелчок — переход в раздел ----------
  function renderServices() {
    $$('.srv').forEach((el) => {
      let go = el.querySelector('.srv__go');
      if (!go) { go = document.createElement('span'); go.className = 'srv__go'; el.appendChild(go); }
      go.textContent = t('srv_go');
      if (el.dataset.bound) return;
      el.dataset.bound = '1';
      el.addEventListener('click', (e) => {
        if (el.classList.contains('open') && e.target.closest('.srv__go')) return;   // «Перейти к разделу»
        e.preventDefault();
        el.classList.toggle('open');
      });
    });
  }

  // ---------- новые модели 3D Pro (скелет, зубы, лягушка, кошка, крыса, свинья): одна функция на всех ----------
  function renderProModels() {
    (C.proModels || []).forEach((H) => {
      const id = H.id, feat = $('#' + id + 'Feat');
      if (!feat) return;
      feat.innerHTML = (t(id + '_feats') || []).map((s) => `<li>${esc(s)}</li>`).join('');
      const page = H.page ? (H.page[lang] || H.page.ru) : '';
      let html = page ? `<a class="btn btn--accent anat__more" href="${esc(page)}">${esc(t('anat_more'))}</a>` : '';
      if (H.itch) html += `<a class="btn btn--ghost" href="${esc(H.itch)}" target="_blank" rel="noopener">${esc(t('anat_buy_itch'))}</a>`;
      $('#' + id + 'Btns').innerHTML = html;
      const pv = $('#' + id + 'Promo');
      if (pv && H.video) {
        const v = H.vid || 'guide', src = `media/${H.media}/${v}_${lang}.mp4`;
        pv.poster = `media/${H.media}/${v}_${lang}.jpg`;
        pv.dataset.src = src;
        if (pv.getAttribute('src') && pv.getAttribute('src') !== src) { pv.src = src; const p = pv.play(); if (p) p.catch(() => {}); }
      }
    });
  }

  function renderAll() {
    applyStatic();
    renderServices();
    renderReels();
    render3d();
    renderBrands();
    renderGames();
    renderMusic();
    renderAnatomy();
    renderAnatomy2();
    renderAnatomy3();
    renderOrgans();
    renderHorse();
    renderCow();
    renderHead();
    renderHeart();
    renderFace();
    renderDog();
    renderHanat();
    renderEye();
    renderEar();
    renderSpine();
    renderDigest();
    renderRabbit();
    renderRepro();
    renderChicken();
    renderProModels();
    renderEngines();
    renderContacts();
    renderStats();
    watchReveal();
    if (modalState.wi >= 0 && !modal.hidden) openWork(modalState.wi, modalState.si, false);
  }

  // ---------- шапка ----------
  const top = $('#top');
  const darkSections = [$('#hero'), $('#pro3d'), $('#games')];
  const navLinks = $$('.nav a');
  function onScroll() {
    top.classList.toggle('scrolled', scrollY > 24);
    const y = 64;
    const overDark = darkSections.some((s) => { const r = s.getBoundingClientRect(); return r.top <= y && r.bottom > y; });
    top.classList.toggle('on-dark', overDark);
    let active = '';
    $$('main > section[id]').forEach((s) => { const r = s.getBoundingClientRect(); if (r.top <= innerHeight * 0.4) active = s.id; });
    navLinks.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + active));
  }
  addEventListener('scroll', onScroll, { passive: true });
  // переход по ссылке с #раздел прокручивает страницу уже после старта: шапка подстраивается под тёмный раздел
  addEventListener('load', onScroll);

  // ---------- окно просмотра ----------
  const modal = $('#modal');
  const box = $('.modal__box', modal);
  const stage = $('#stage');
  const inner = $('#stageInner');
  const thumbs = $('#thumbs');
  const info = $('#info');
  const tools = $('.tools', modal);
  const hint = $('#hint');
  const modalState = { wi: -1, si: 0, shots: [] };
  let lastFocus = null;

  function infoHtml(w) {
    const list = (items) => `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
    const chips = (items) => `<div class="chips">${items.map((i) => `<span class="chip">${esc(i)}</span>`).join('')}</div>`;
    let h = '';
    if (w.type === 'reel') {
      const r = w.r;
      h += `<p class="kicker">${esc(t('label_video'))}</p><h2 id="mTitle">${esc(workName(w))}</h2>`;
      h += `<p class="info__sub">${esc(L(r.type))} · ${w.v.dur} ${esc(t('sec'))}</p>`;
      h += `<p class="info__desc">${esc(L(r.desc))}</p>`;
      h += `<h4>${esc(t('m_done'))}</h4>${chips(L(r.deliv))}`;
    } else if (w.type === '3d') {
      const m = w.m;
      const d = m[lang] || m.ru;
      h += `<p class="kicker">${esc(t('label_3d'))}</p><h2 id="mTitle">${esc(prettyName(m.name))}</h2>`;
      h += `<p class="info__sub">${esc(t('styles_list'))}</p>`;
      h += `<div class="facts"><div class="fact"><b>${m.anims.length}</b><span>${esc(t('anims'))}</span></div>`
        + `<div class="fact"><b>4</b><span>${esc(t('styles'))}</span></div>`
        + `<div class="fact"><b>${esc(m.bones)}</b><span>${esc(t('bones'))}</span></div></div>`;
      h += `<p class="info__desc">${esc(d.desc)}</p>`;
      h += `<h4>${esc(t('m_anims'))}</h4>${chips(m.anims)}`;
      h += `<h4>${esc(t('m_included'))}</h4>${list(d.included)}`;
      const pk = packsOf(prettyName(m.name));
      if (pk.length) {
        h += `<h4>${esc(t('m_pack'))}</h4><div class="info__packs">` + pk.map((p) =>
          `<a class="btn btn--accent" href="${esc(p.url)}" target="_blank" rel="noopener">${esc(t(p.roblox ? 'm_pack_r' : 'm_pack_u'))}: ${esc(L(p.name))} ↗</a>`).join('') + '</div>';
      }
    } else if (w.type === 'brand') {
      const b = w.b;
      h += `<p class="kicker">${esc(t(b.kind === 'logo' ? 'label_logo' : 'label_brand'))}</p><h2 id="mTitle">${esc(workName(w))}</h2>`;
      h += `<p class="info__sub">${esc(L(b.type))}${w.imgs.length ? '' : ` · <span class="soon">${esc(t('soon'))}</span>`}</p>`;
      h += `<p class="info__desc">${esc(L(b.desc))}</p>`;
      h += `<h4>${esc(t('m_deliv'))}</h4>${chips(L(b.deliv))}`;
    } else {
      const g = w.g;
      h += `<p class="kicker">${esc(t('label_game'))}</p><h2 id="mTitle">${esc(g.name)}</h2>`;
      h += `<p class="info__sub">${esc(L(g.tagline))}</p>`;
      h += `<p class="info__desc">${esc(L(g.desc))}</p>`;
      h += `<h4>${esc(t('m_features'))}</h4>${list(L(g.features))}`;
      h += `<h4>${esc(t('m_role'))}</h4>${chips(L(g.role))}`;
    }
    h += `<div class="info__nav"><button type="button" data-step="-1">← ${esc(t('m_prev'))}</button><button type="button" data-step="1">${esc(t('m_next'))} →</button></div>`;
    return h;
  }

  function openWork(wi, si = 0, push = true) {
    const w = works[wi];
    if (!w) return;
    const wasHidden = modal.hidden;
    modalState.wi = wi;
    modalState.shots = shotsOf(w);
    info.innerHTML = infoHtml(w);
    info.scrollTop = 0;
    thumbs.innerHTML = modalState.shots.map((s, i) => `
      <button type="button" data-shot="${i}" aria-label="${i + 1}">
        ${s.thumb ? `<img src="${s.thumb}" alt="" loading="lazy">` : ''}${s.label ? `<span>${esc(s.label)}</span>` : ''}
      </button>`).join('');
    thumbs.hidden = modalState.shots.length < 2;
    $('#shotPrev').hidden = $('#shotNext').hidden = modalState.shots.length < 2;
    showShot(Math.min(si, modalState.shots.length - 1));
    if (wasHidden) {
      lastFocus = document.activeElement;
      modal.hidden = false;
      document.body.classList.add('lock');
      $('#mClose').focus({ preventScroll: true });
      hint.style.opacity = 1;
      clearTimeout(hint._t);
      hint._t = setTimeout(() => { hint.style.opacity = 0; }, 4000);
    }
    const hash = '#w=' + encodeURIComponent(w.id);
    if (push && wasHidden) history.pushState({ w: w.id }, '', hash);
    else if (location.hash !== hash) history.replaceState({ w: w.id }, '', hash);
  }

  function hideModal() {
    if (modal.hidden) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    box.classList.remove('full');
    const v = $('video', inner);
    if (v) v.pause();
    modal.hidden = true;
    inner.innerHTML = '';
    modalState.wi = -1;
    document.body.classList.remove('lock');
    if (location.hash.startsWith('#w=')) history.replaceState(null, '', location.pathname + location.search);
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
  }

  function closeModal() {
    if (history.state && history.state.w) history.back();
    else hideModal();
  }

  addEventListener('popstate', (e) => {
    const id = e.state && e.state.w;
    const wi = id ? workIndex(id) : -1;
    if (wi >= 0) openWork(wi, 0, false);
    else hideModal();
  });

  function showShot(i) {
    const n = modalState.shots.length;
    i = (i + n) % n;
    modalState.si = i;
    const s = modalState.shots[i];
    resetZoom(false);
    stage.classList.toggle('is-video', s.kind !== 'img');
    tools.hidden = s.kind !== 'img';
    hint.textContent = s.kind === 'img' ? t(canHover ? 'm_hint' : 'm_hint_touch') : '';
    if (s.kind === 'video') {
      inner.innerHTML = `<video src="${s.src}" poster="${s.poster}" ${s.sound ? '' : 'muted'} loop playsinline controls></video>`;
      // ролик со звуком: если браузер не даёт играть со звуком, запускаем без звука
      const v = $('video', inner);
      const p = v.play();
      if (p) p.catch(() => { v.muted = true; v.play().catch(() => {}); });
    } else if (s.kind === 'html') {
      inner.innerHTML = s.html;
    } else {
      inner.innerHTML = `<img src="${s.src}" alt="" width="${s.w}" height="${s.h}" draggable="false">`;
      const nx = modalState.shots[(i + 1) % n];
      if (nx && nx.kind === 'img') { const p = new Image(); p.src = nx.src; }
    }
    $$('button', thumbs).forEach((b, k) => {
      b.setAttribute('aria-current', String(k === i));
      if (k === i) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }

  // ----- зум и перемещение -----
  const z = { s: 1, x: 0, y: 0 };
  const MAX = 6;
  const media = () => $('img', inner);

  function clampPan() {
    const img = media();
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    if (!img) return;
    const ox = img.offsetLeft; const oy = img.offsetTop;
    const iw = img.offsetWidth; const ih = img.offsetHeight;
    const fit = (pos, o, size, view) => {
      const sz = size * z.s;
      if (sz <= view) return (view - sz) / 2 - o * z.s;
      return Math.min(-o * z.s, Math.max(view - (o + size) * z.s, pos));
    };
    z.x = fit(z.x, ox, iw, W);
    z.y = fit(z.y, oy, ih, H);
  }

  function apply(anim) {
    inner.style.transition = anim ? 'transform .25s ease' : 'none';
    inner.style.transform = `translate(${z.x}px, ${z.y}px) scale(${z.s})`;
    stage.classList.toggle('zoomed', z.s > 1.01);
  }

  function zoomAt(px, py, s, anim) {
    s = Math.min(MAX, Math.max(1, s));
    z.x = px - (px - z.x) * (s / z.s);
    z.y = py - (py - z.y) * (s / z.s);
    z.s = s;
    if (s === 1) { z.x = 0; z.y = 0; }
    clampPan();
    apply(anim);
  }

  function resetZoom(anim) { z.s = 1; z.x = 0; z.y = 0; apply(anim); }

  const local = (e) => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const isImg = () => modalState.shots[modalState.si] && modalState.shots[modalState.si].kind === 'img';

  stage.addEventListener('wheel', (e) => {
    if (!isImg()) return;
    e.preventDefault();
    const [px, py] = local(e);
    zoomAt(px, py, z.s * Math.exp(-e.deltaY * 0.0018), false);
  }, { passive: false });

  const pts = new Map();
  let drag = null;
  let pinch = null;
  let lastTap = 0;

  stage.addEventListener('pointerdown', (e) => {
    if (!isImg() || e.button > 0) return;
    stage.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, local(e));
    if (pts.size === 1) {
      const [px, py] = pts.get(e.pointerId);
      drag = { px, py, x: z.x, y: z.y, moved: 0, t: Date.now() };
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: z.s };
      drag = null;
    }
  });

  stage.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, local(e));
    if (pinch && pts.size === 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, pinch.s * (d / pinch.d), false);
    } else if (drag) {
      const [px, py] = pts.get(e.pointerId);
      drag.moved = Math.max(drag.moved, Math.hypot(px - drag.px, py - drag.py));
      if (z.s > 1.01) {
        stage.classList.add('dragging');
        z.x = drag.x + (px - drag.px);
        z.y = drag.y + (py - drag.py);
        clampPan();
        apply(false);
      }
    }
  });

  function endPointer(e) {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    stage.classList.remove('dragging');
    if (pinch) { if (pts.size < 2) pinch = null; drag = null; return; }
    if (drag && drag.moved < 6 && Date.now() - drag.t < 400 && e.type === 'pointerup') {
      // клик/касание: увеличить в точке или вернуть к исходному размеру
      const now = Date.now();
      if (e.pointerType !== 'mouse' && now - lastTap > 320) {
        lastTap = now;
        // одиночное касание на телефоне ничего не делает — ждём второе
      } else {
        lastTap = 0;
        if (z.s > 1.01) resetZoom(true);
        else zoomAt(drag.px, drag.py, 2.6, true);
      }
    }
    drag = null;
  }
  stage.addEventListener('pointerup', endPointer);
  stage.addEventListener('pointercancel', endPointer);

  const center = () => [stage.clientWidth / 2, stage.clientHeight / 2];
  $('#zIn').addEventListener('click', () => zoomAt(...center(), z.s * 1.6, true));
  $('#zOut').addEventListener('click', () => zoomAt(...center(), z.s / 1.6, true));
  $('#zFit').addEventListener('click', () => resetZoom(true));
  $('#zFull').addEventListener('click', () => {
    const on = !box.classList.contains('full');
    box.classList.toggle('full', on);
    if (on && box.requestFullscreen) box.requestFullscreen().catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    setTimeout(() => resetZoom(false), 60);
  });
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) box.classList.remove('full');
    resetZoom(false);
  });
  addEventListener('resize', () => { if (!modal.hidden) resetZoom(false); });

  $('#shotPrev').addEventListener('click', () => showShot(modalState.si - 1));
  $('#shotNext').addEventListener('click', () => showShot(modalState.si + 1));
  $('#mClose').addEventListener('click', closeModal);
  thumbs.addEventListener('click', (e) => { const b = e.target.closest('[data-shot]'); if (b) showShot(+b.dataset.shot); });
  info.addEventListener('click', (e) => {
    const b = e.target.closest('[data-step]');
    if (!b) return;
    const n = works.length;
    openWork((modalState.wi + +b.dataset.step + n) % n, 0, false);
  });
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

  document.addEventListener('keydown', (e) => {
    if (modal.hidden) return;
    if (e.key === 'Escape') { if (!document.fullscreenElement) closeModal(); }
    else if (e.key === 'ArrowRight') showShot(modalState.si + 1);
    else if (e.key === 'ArrowLeft') showShot(modalState.si - 1);
    else if ((e.key === '+' || e.key === '=') && isImg()) zoomAt(...center(), z.s * 1.6, true);
    else if (e.key === '-' && isImg()) zoomAt(...center(), z.s / 1.6, true);
    else if (e.key === 'Tab') {
      // фокус остаётся внутри окна
      const f = $$('button:not([hidden]), video[controls]', box).filter((el) => el.offsetParent !== null);
      if (!f.length) return;
      const first = f[0]; const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  // открытие по клику на любую карточку
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-work]');
    if (!el || modal.contains(el)) return;
    const wi = workIndex(el.dataset.work);
    if (wi >= 0) openWork(wi, 0, true);
  });

  // ---------- переключение языка ----------
  $$('.lang button').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.lang === lang) return;
    lang = b.dataset.lang;
    store.set('lang', lang);
    const u = new URL(location.href);
    if (u.searchParams.has('lang')) { u.searchParams.set('lang', lang); history.replaceState(history.state, '', u); }
    renderAll();
  }));

  // ---------- статистика посещений (Яндекс Метрика) ----------
  const metrika = C.analytics && C.analytics.metrika;
  if (metrika) {
    window.ym = window.ym || function () { (window.ym.a = window.ym.a || []).push(arguments); };
    window.ym.l = Date.now();
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://mc.yandex.ru/metrika/tag.js';
    document.head.appendChild(s);
    window.ym(Number(metrika), 'init', { clickmap: true, trackLinks: true, accurateTrackBounce: true, webvisor: true, trackHash: true });
  }

  // ---------- старт ----------
  renderMarquee();
  renderAll();
  bindAnatomy();
  onScroll();
  const m = location.hash.match(/^#w=(.+)$/);
  if (m) {
    const wi = workIndex(decodeURIComponent(m[1]));
    if (wi >= 0) { openWork(wi, 0, false); history.replaceState(null, '', location.pathname + location.search); history.pushState({ w: works[wi].id }, '', location.hash || '#w=' + m[1]); }
  }
})();
