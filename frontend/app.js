'use strict';
/* Barber Studio: sitio público + panel. Todo viene de la API real (sin datos simulados). */
const CFG = window.CFG || {};
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const API = LOCAL ? (CFG.devApi || 'http://localhost:8080') : '';
const SLUG = LOCAL ? CFG.devSlug : CFG.slug;
const TZ = 'America/Montevideo', OFF = '-03:00';   // Uruguay no usa horario de verano

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '$ ' + Number(n).toLocaleString('es-UY');
const hm = t => new Date(t).toLocaleTimeString('es-UY', { hour: '2-digit', minute: '2-digit', timeZone: TZ });
const dlong = t => new Date(t).toLocaleDateString('es-UY', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ });
const ymd = d => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ });
const pad = n => String(n).padStart(2, '0');
const toISO = (d, t) => new Date(`${d}T${t}:00${OFF}`).toISOString();
const t5 = t => (t ? String(t).slice(0, 5) : '');
const imgUrl = u => (u && u.startsWith('/') ? API + u : u);
const WD = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const REASONS = { FERIADO: 'Feriado', VACACIONES: 'Vacaciones', CIERRE_EXTRAORDINARIO: 'Cierre extraordinario', MANTENIMIENTO: 'Reforma o mantenimiento', PERSONAL: 'Día personal', LICENCIA: 'Licencia', OTRO: 'Otro motivo' };
const ST = { PENDING: 'Pendiente', CONFIRMED: 'Confirmado', COMPLETED: 'Completado', CANCELLED: 'Cancelado' };
const DAYLBL = { AVAILABLE: 'Disponible', FULL: 'Completo', CLOSED: 'Cerrado', FAR: 'Todavía no disponible', PAST: '' };
const CATS = [['CORTE', 'Cortes'], ['COLOR', 'Color'], ['BARBA', 'Barba'], ['TATUAJE', 'Tatuajes']];
const TN = { shelby: 'Clásico', skate: 'Urbano' }, TO = ['shelby', 'skate'];   // solo dos temas
try { const t = localStorage.getItem('theme'); if (TO.includes(t)) document.documentElement.dataset.theme = t; else if (TO.includes(CFG.defaultTheme)) document.documentElement.dataset.theme = CFG.defaultTheme; } catch (e) { if (TO.includes(CFG.defaultTheme)) document.documentElement.dataset.theme = CFG.defaultTheme; }

async function api(path, o = {}) {
  const init = { method: o.method || 'GET', credentials: 'include', headers: {} };
  if (o.body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(o.body); }
  if (o.form) init.body = o.form;
  let r;
  try { r = await fetch(API + path, init); } catch (e) {
    const x = new Error('No se pudo conectar con el servidor. Si recién lo abriste, esperá un minuto y volvé a intentar.'); x.network = true; throw x;
  }
  if (r.status === 204) return null;
  if ([502, 503, 504].includes(r.status)) {   // el servidor gratuito se duerme: Netlify responde así mientras despierta
    const x = new Error('El servidor está despertando. Esperá un momento…'); x.network = true; throw x;
  }
  const t = await r.text(); let d = null; try { d = t ? JSON.parse(t) : null; } catch (e) { /* no era JSON */ }
  if (!r.ok) {
    const x = new Error((d && d.errors && Object.values(d.errors)[0]) || (d && d.detail) || ('Error ' + r.status));
    x.status = r.status; x.data = d; throw x;
  }
  return d;
}
async function retry(fn, n = 10) {
  for (let i = 0; ; i++) { try { return await fn(); } catch (e) { if (!e.network || i >= n) throw e; await new Promise(r => setTimeout(r, 5000)); } }
}

const S = { mode: 'public', shop: null, services: [], barbers: [], styles: [], items: [], list: [], me: null, meChecked: false, cat: '', sty: '', q: '', loading: true, err: null, ref: null };
const P = { tab: 'agenda', date: ymd(new Date()), barber: '', q: '', barbers: [], services: [], items: [], styles: [] };
const fresh = () => { const n = new Date(); return { svc: null, barber: null, y: n.getFullYear(), m: n.getMonth(), days: {}, day: null, slots: [], slot: null, f: {}, done: null, busy: false, tokD: 0, tokS: 0 }; };
let B = fresh();

const dlg = $('#dlg');
const dopen = (html, cls) => { dlg.className = cls || ''; dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); };
const dclose = () => { if (dlg.open) dlg.close(); };
let pending = null;
const ask = (msg, fn, label) => { pending = fn; dopen(`<h2>${esc(msg)}</h2><p class="mu">Esta acción no se puede deshacer.</p><div class="row"><button class="btn" data-a="yes">${label || 'Sí, continuar'}</button><button class="btn ghost" data-a="close">Volver</button></div>`); };
const toast = (m, bad) => { const t = $('#toast'); t.textContent = m; t.className = bad ? 'bad' : ''; clearTimeout(toast.k); toast.k = setTimeout(() => { t.textContent = ''; }, 4500); };
const fv = f => Object.fromEntries(new FormData(f));

/* ============================ SITIO PÚBLICO ============================ */
function header() {
  const th = document.documentElement.dataset.theme;
  const links = [['inicio', 'Inicio'], ['servicios', 'Servicios'], ...(S.items.length ? [['portfolio', 'Portfolio']] : []),
    ...(S.shop && S.shop.aboutBody ? [['acerca', 'Acerca de']] : []),
    ...(S.barbers.length ? [['sobre-mi', S.barbers.length === 1 ? 'Sobre mí' : 'Equipo']] : []), ['reservar', 'Reservas'], ['contacto', 'Contacto']];
  return `<header class="bar"><button class="brand" data-a="go" data-t="inicio" aria-label="Ir al inicio">${esc(S.shop ? S.shop.name : '')}</button><button class="menu-btn" data-a="menu" aria-label="Abrir menú" aria-expanded="false"><i class="mp" aria-hidden="true"><b class="cp"></b><b class="pb"></b><b class="cp"></b></i></button><nav aria-label="Principal">${S.mode === 'public'
    ? (S.guide
      ? '<a class="chip" href="#/">Inicio</a><a class="chip" href="#/guia" aria-current="page">Guía</a><button class="chip" data-a="go" data-t="reservar">Reservar</button>'
      : links.map(([t, l]) => `<button class="chip" data-a="go" data-t="${t}">${l}</button>`).join('') + '<a class="chip" href="#/guia">Guía</a><a class="chip" href="#/panel">Panel</a>')
    : '<a class="chip" href="#/">Ver sitio</a>'}<button class="chip" data-a="theme">Tema: ${TN[th] || 'Auto'}</button></nav></header>`;
}

function render() {
  S.mode = location.hash.startsWith('#/panel') ? 'panel' : 'public';
  S.guide = S.mode === 'public' && location.hash.startsWith('#/guia');
  $('#app').innerHTML = header() + `<main class="${S.mode === 'public' ? 'pub' : ''}">${S.mode === 'public' ? (S.guide ? guideHTML() : pubHTML()) : panelShell()}</main>` + (S.mode === 'public' && S.shop ? footer() : '') + (S.mode === 'public' && S.shop ? fabBar() : '');
  if (S.guide) { drawCmp(); reveal(); }
  else if (S.mode === 'public' && !S.loading && !S.err) { renderBook(); drawGallery(); drawQz(); reveal(); }
  if (S.mode === 'panel') loadPanel();
}

function footer() {
  const sh = S.shop;
  const ic = {
    instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 2h10a5 5 0 015 5v10a5 5 0 01-5 5H7a5 5 0 01-5-5V7a5 5 0 015-5zm0 2a3 3 0 00-3 3v10a3 3 0 003 3h10a3 3 0 003-3V7a3 3 0 00-3-3H7zm5 3.5a4.5 4.5 0 110 9 4.5 4.5 0 010-9zm0 2a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM17.5 6a1 1 0 110 2 1 1 0 010-2z"/></svg>',
    tiktok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.5 3c.4 2.3 1.8 3.8 4 4v3a7 7 0 01-4-1.3V15a6 6 0 11-6-6c.3 0 .7 0 1 .1v3.2a3 3 0 103 2.7V3h2z"/></svg>',
    youtube: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.6 7.2a2.5 2.5 0 00-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 002.4 7.2C2 8.8 2 12 2 12s0 3.2.4 4.8a2.5 2.5 0 001.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 001.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8zM10 15V9l5.2 3L10 15z"/></svg>'
  };
  // Una red sin enlace configurado no aparece. Instagram usa el de config.js si todavía no cargaste uno en Ajustes.
  const links = [['instagram', sh.instagramUrl || CFG.instagram, 'Instagram'], ['tiktok', sh.tiktokUrl, 'TikTok'], ['youtube', sh.youtubeUrl, 'YouTube']].filter(l => l[1]);
  const hours = sh.openingHours || [];
  const day = d => { const h = hours.find(x => x.weekday === d); return `<li><span>${WD[d]}</span><b>${h ? esc(h.open) + ' a ' + esc(h.close) : 'Cerrado'}</b></li>`; };
  const place = [sh.address, [sh.neighborhood, sh.city].filter(Boolean).join(', ')].filter(Boolean);
  return `<footer class="site-foot" id="contacto"><div class="fgrid">
 <div><h3>Contacto</h3><p>Escribinos para consultar o reservar.</p><a class="btn wa sm" target="_blank" rel="noopener" href="${esc(sh.whatsappUrl)}">Escribir por WhatsApp</a></div>
 ${links.length ? `<div><h3>Redes</h3><div class="socials">${links.map(([k, u, l]) => `<a href="${esc(u)}" target="_blank" rel="noopener" aria-label="${l}">${ic[k]}<span>${l}</span></a>`).join('')}</div></div>` : ''}
 ${place.length || sh.mapsUrl ? `<div><h3>Ubicación</h3>${place.map(p => `<p>${esc(p)}</p>`).join('')}${sh.mapsUrl ? `<a class="btn sm ghost" href="${esc(sh.mapsUrl)}" target="_blank" rel="noopener">Cómo llegar</a>` : ''}</div>` : ''}
 ${hours.length || sh.hoursNote ? `<div><h3>Horarios</h3><ul class="hrs">${[1, 2, 3, 4, 5, 6, 7].map(day).join('')}</ul>${sh.hoursNote ? `<p class="mu">${esc(sh.hoursNote)}</p>` : ''}</div>` : ''}
 </div><p class="mu copy">${CFG.footerTagline ? `<span class="foot-tag">${esc(CFG.footerTagline)}</span>` : ''}${esc(sh.name)}</p></footer>`;
}

function pubHTML() {
  if (S.loading) return '<div class="spin">Cargando… si el servidor estaba dormido puede tardar hasta un minuto.</div>';
  if (S.err) return `<div class="empty"><p>${esc(S.err)}</p><button class="btn" data-a="reload">Reintentar</button></div>`;
  const sh = S.shop;
  return `<div class="pole"></div>
 <section class="hero ${sh.logoUrl ? 'has-art' : ''} ${sh.heroBgUrl ? 'has-bg' : ''} ${sh.logoUrl && sh.heroArtMode === 'logo' ? 'art-logo' : ''} ${CFG.heroLayout === 'centered' ? 'centered' : ''}" id="inicio">${sh.heroBgUrl ? `<div class="hero-bg" data-par=".18" aria-hidden="true" style="background-image:url('${esc(imgUrl(sh.heroBgUrl))}')"></div>` : ''}<div class="hero-txt"><p class="h-brand">${esc(sh.name)}${CFG.tagline ? `<span class="h-tag">${esc(CFG.tagline)}</span>` : ''}</p><h1><span class="hd">${esc(sh.name)}</span><span class="hs">${goldTail(CFG.heroTitle || 'El estilo habla por vos.')}</span><span class="hu">${urbanTitle()}</span></h1><p class="h-about">${esc(sh.aboutText || 'Elegí tu servicio, tu barbero y reservá tu turno online.')}</p><p class="h-sub">${esc(CFG.heroSub || 'Cortes con carácter. Identidad propia. Cultura urbana.')}</p>
 <div class="row"><button class="btn" data-a="go" data-t="reservar">Reservar turno</button><a class="btn wa" target="_blank" rel="noopener" href="${esc(sh.whatsappUrl)}">Consultar por WhatsApp</a></div>${sh.city ? `<p class="h-where">${esc(sh.city)} · ${esc(CFG.country || 'Uruguay')}</p>` : ''}</div>${sh.logoUrl ? `<div class="hero-art ${sh.heroArtMode === 'logo' ? 'logo' : ''}"><img src="${esc(imgUrl(sh.logoUrl))}" alt="${esc(sh.name)}"></div>` : ''}${stickersHTML()}</section>
 ${marqHTML()}
 ${philHTML(sh)}
 <section id="servicios"><h2>Servicios</h2>${S.services.length
    ? `<div class="svc-grid">${S.services.map(s => `<article class="svc-card"><div><h3>${esc(s.name)}</h3>${s.description ? `<p>${esc(s.description)}</p>` : ''}</div><div class="svc-meta"><span>${s.durationMinutes} min</span><b>${money(s.price)}</b></div><button class="btn sm ghost" data-a="svcbook" data-id="${s.id}">Reservar</button></article>`).join('')}</div>`
    : '<div class="empty">Muy pronto vas a ver acá los servicios y precios.</div>'}</section>
 ${S.items.length ? `<section id="portfolio"><h2>Portfolio</h2><div class="row"><input id="q" type="search" placeholder="Buscar por nombre o etiqueta" aria-label="Buscar" style="max-width:280px" value="${esc(S.q)}"><button class="btn ghost" data-a="reset">Restablecer filtros</button></div><div id="chips" class="row" style="margin-top:10px"></div><div id="grid" class="grid"></div>${igFollow()}</section>` : ''}
 ${expHTML(sh)}
 ${acercaHTML(sh)}
 ${S.barbers.length ? `<section id="sobre-mi"><h2>${S.barbers.length === 1 ? 'Sobre mí' : 'El equipo'}</h2>${aboutStoryHTML()}<div class="opts">${S.barbers.map(b => `<button class="opt tm" data-a="team" data-id="${b.id}" aria-label="Ver más sobre ${esc(b.name)}">${teamPhoto(b)}<b>${esc(b.name)}</b>${b.specialties ? `<span>${esc(b.specialties)}</span>` : ''}<span class="tm-more">Ver más</span></button>`).join('')}</div></section>` : ''}
 ${S.items.length ? `<section id="encontrar"><h2>Encontrá tu corte</h2><div class="qz" id="qz"></div></section>` : ''}
 ${marqHTML()}
 <section id="reservar"><h2>Reservá tu turno</h2><div id="book"></div></section>
 ${finaleHTML(sh)}`;
}

/* ---- reserva con calendario ---- */
const renderBook = () => { const el = $('#book'); if (el) el.innerHTML = bookHTML(); };
const monthRange = () => { const last = new Date(B.y, B.m + 1, 0).getDate(); return [`${B.y}-${pad(B.m + 1)}-01`, `${B.y}-${pad(B.m + 1)}-${pad(last)}`]; };

function bookHTML() {
  if (B.done) {
    const d = B.done;
    return `<div class="okbox"><h3 class="st" style="margin-top:0">¡Gracias, ${esc(B.f.name || '')}!</h3><p>${esc(d.message)}</p>${d.serviceName ? `<ul><li>${esc(d.serviceName)} con ${esc(d.barberName)}</li><li>${esc(dlong(d.startAt))} a las ${esc(hm(d.startAt))}</li><li>${money(d.price)}</li></ul>` : ''}
    <div class="row"><a class="btn wa" target="_blank" rel="noopener" href="${esc(d.whatsappUrl)}">Avisar por WhatsApp</a><button class="btn ghost" data-a="again">Hacer otra reserva</button></div></div>`;
  }
  const sv = S.services.find(x => x.id === B.svc);
  let h = `<h3 class="st">1. Elegí el servicio</h3><div class="opts">${S.services.map(s => `<button class="opt" data-a="svc" data-id="${s.id}" aria-pressed="${B.svc === s.id}"><b>${esc(s.name)}</b><span>${s.durationMinutes} min</span><span>${money(s.price)}</span></button>`).join('') || '<div class="empty">Todavía no hay servicios cargados.</div>'}</div>`;
  if (!sv) return h;
  const bs = S.barbers.filter(x => x.serviceIds.includes(sv.id));
  if (!bs.length) return h + '<div class="empty">Por ahora no hay barberos para este servicio.</div>';
  h += `<h3 class="st">2. Elegí el barbero</h3><div class="opts"><button class="opt" data-a="brb" data-id="0" aria-pressed="${B.barber === null}"><b>Cualquier barbero disponible</b></button>${bs.map(x => `<button class="opt" data-a="brb" data-id="${x.id}" aria-pressed="${B.barber === x.id}"><b>${esc(x.name)}</b>${x.specialties ? `<span>${esc(x.specialties)}</span>` : ''}</button>`).join('')}</div>`;
  h += `<h3 class="st">3. Elegí el día</h3>${calHTML()}`;
  if (B.day) h += `<h3 class="st">4. Elegí la hora</h3>${slotsHTML()}`;
  if (B.slot !== null) h += `<h3 class="st">5. Tus datos</h3>${formHTML(sv)}`;
  return h;
}

function calHTML() {
  const first = new Date(B.y, B.m, 1), n = new Date(B.y, B.m + 1, 0).getDate(), lead = (first.getDay() + 6) % 7;
  const t = ymd(new Date()).split('-').map(Number), canPrev = B.y * 12 + B.m > t[0] * 12 + (t[1] - 1);
  let cells = ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => `<small>${x}</small>`).join('') + '<span></span>'.repeat(lead);
  for (let d = 1; d <= n; d++) {
    const ds = `${B.y}-${pad(B.m + 1)}-${pad(d)}`, info = B.days[ds], st = info ? info.status : 'LOADING', ok = st === 'AVAILABLE';
    cells += `<button class="day ${st} ${B.day === ds ? 'sel' : ''}" data-a="day" data-d="${ds}" ${ok ? '' : 'disabled'} title="${esc((info && info.reason) || DAYLBL[st] || '')}" aria-label="${d}, ${esc((info && info.reason) || DAYLBL[st] || 'cargando')}">${d}</button>`;
  }
  return `<div class="cal"><div class="cal-h"><button class="btn sm ghost" data-a="mprev" ${canPrev ? '' : 'disabled'} aria-label="Mes anterior">‹</button><span>${esc(first.toLocaleDateString('es-UY', { month: 'long', year: 'numeric' }))}</span><button class="btn sm ghost" data-a="mnext" aria-label="Mes siguiente">›</button></div><div class="cal-g">${cells}</div>
  <div class="legend"><span>Con borde: disponible</span><span>Tachado: completo</span><span>Rayado: cerrado</span></div></div>`;
}

function slotsHTML() {
  if (!B.slots.length) return '<div class="empty">No quedan horarios para ese día. Probá con otro.</div>';
  return `<div class="slots">${B.slots.map((s, i) => `<button class="chip" data-a="slot" data-i="${i}" aria-pressed="${B.slot === i}">${esc(s.label)}</button>`).join('')}</div>`;
}

function formHTML(sv) {
  const f = B.f, s = B.slots[B.slot];
  return `<p class="mu">${esc(sv.name)}, ${esc(dlong(s.startAt))} a las ${esc(s.label)}. ${money(sv.price)}.</p>
 <form data-f="book" class="stack" novalidate>
 <label>Nombre<input data-bf="name" value="${esc(f.name || '')}" autocomplete="name" maxlength="120"></label>
 <label>WhatsApp<input data-bf="whatsapp" value="${esc(f.whatsapp || '')}" inputmode="tel" autocomplete="tel" placeholder="099 123 456"></label>
 <label>Fecha de nacimiento (opcional)<input type="date" data-bf="birth" value="${esc(f.birth || '')}"></label>
 <label>Comentarios (opcional)<textarea data-bf="notes" rows="2" maxlength="500">${esc(f.notes || '')}</textarea></label>
 ${S.ref ? `<p class="mu">Referencia: ${esc(S.ref.title)} <button type="button" class="btn sm ghost" data-a="unref">Quitar</button></p>` : ''}
 <label style="font-weight:400"><input type="checkbox" data-bf="optin" ${f.optin ? 'checked' : ''} style="width:auto"> Acepto recibir mensajes por WhatsApp con novedades y beneficios (opcional)</label>
 <input class="hp" data-bf="website" tabindex="-1" autocomplete="off" aria-hidden="true">
 <small class="err" id="e-book"></small><button class="btn" ${B.busy ? 'disabled' : ''}>${B.busy ? 'Reservando…' : 'Confirmar reserva'}</button></form>`;
}

async function loadDays() {
  const tok = ++B.tokD, [from, to] = monthRange();
  B.days = {}; renderBook();
  try {
    const r = await api(`/api/public/${SLUG}/availability/days?serviceId=${B.svc}${B.barber ? '&barberId=' + B.barber : ''}&from=${from}&to=${to}`);
    if (tok !== B.tokD) return;
    B.days = Object.fromEntries(r.map(x => [x.date, x])); renderBook();
  } catch (e) { toast(e.message, 1); }
}

async function loadSlots() {
  const tok = ++B.tokS; B.slots = []; B.slot = null; renderBook();
  try {
    const r = await api(`/api/public/${SLUG}/availability/slots?serviceId=${B.svc}${B.barber ? '&barberId=' + B.barber : ''}&date=${B.day}`);
    if (tok !== B.tokS) return;
    B.slots = r; renderBook();
  } catch (e) { toast(e.message, 1); }
}

/* ---- portfolio público ---- */
const styleOf = id => S.styles.find(s => s.id === id);
const coverAlt = i => ((i.images.find(x => x.cover) || i.images[0] || {}).altText) || i.title;
const card = i => `<div class="cw ${i.featured ? 'feat' : ''}">${i.featured ? '<span class="ribbon">Destacado</span>' : ''}<button class="heart" data-a="fav" data-id="${i.id}" aria-pressed="${S.fav.has(i.id)}" aria-label="Favorito: ${esc(i.title)}">♥</button><button class="card" data-a="open" data-id="${i.id}">${i.instagramUrl ? '<span class="igb" aria-label="Con video">▶</span>' : ''}<span class="pw">${i.coverUrl
  ? `<img class="pic" loading="lazy" src="${esc(imgUrl(i.coverUrl))}" alt="${esc(coverAlt(i))}">`
  : `<div class="ph" style="--h:${(i.id * 47) % 360}" role="img" aria-label="${esc(i.title)}"></div>`}</span><div class="cap"><b>${esc(i.title)}</b><small>${esc(i.style.name)}</small></div></button></div>`;

const igFollow = () => { const u = (S.shop && S.shop.instagramUrl) || CFG.instagram; return u ? `<p class="ig-follow"><a class="btn ghost" target="_blank" rel="noopener" href="${esc(u)}">Ver más trabajos en Instagram</a></p>` : ''; };

function drawGallery() {
  if (!$('#chips')) return;
  const sub = S.cat ? S.styles.filter(s => s.category === S.cat && S.items.some(i => i.style.id === s.id)) : [];
  $('#chips').innerHTML = [['', 'Todo'], ...CATS, ['FAV', '♥ Favoritos (' + S.fav.size + ')']].map(([v, l]) => `<button class="chip" data-a="cat" data-v="${v}" aria-pressed="${S.cat === v}">${l}</button>`).join('')
    + (sub.length ? '<span style="width:100%"></span>' + sub.map(s => `<button class="chip" data-a="sty" data-v="${s.id}" aria-pressed="${String(S.sty) === String(s.id)}">${esc(s.name)}</button>`).join('') : '');
  const q = S.q.trim().toLowerCase();
  S.list = S.items.filter(i => (!S.cat || (S.cat === 'FAV' ? S.fav.has(i.id) : (styleOf(i.style.id) || {}).category === S.cat)) && (!S.sty || i.style.id == S.sty)
    && (i.title.toLowerCase().includes(q) || i.tags.some(t => t.includes(q))));
  $('#grid').innerHTML = S.list.length ? S.list.map(card).join('')
    : `<div class="empty" style="grid-column:1/-1">${S.items.length ? 'No hay publicaciones con esos filtros.' : 'Muy pronto vas a ver acá los trabajos.'}</div>`;
}

function openItem(id) {
  const i = S.items.find(x => x.id === id); if (!i) return;
  const main = i.images[0];
  dopen(`<div id="igbox">${main ? `<img id="mainpic" class="pic" style="aspect-ratio:4/3" src="${esc(imgUrl(main.url))}" alt="${esc(main.altText)}">` : `<div class="ph" style="--h:${(i.id * 47) % 360};aspect-ratio:4/3"></div>`}${i.instagramUrl ? `<button class="btn igplay" data-a="igplay" data-id="${i.id}">▶ Ver el video</button>` : ''}</div>
 ${i.images.length > 1 ? `<div class="thumbs">${i.images.map(m => `<img src="${esc(imgUrl(m.url))}" alt="${esc(m.altText)}" data-a="pic" data-src="${esc(imgUrl(m.url))}">`).join('')}</div>` : ''}
 <h2>${esc(i.title)}</h2><p class="mu">${esc(i.style.name)}</p>${i.description ? `<p>${esc(i.description)}</p>` : ''}
 ${i.tags.length ? `<p class="row">${i.tags.map(t => `<span class="bd">#${esc(t)}</span>`).join('')}</p>` : ''}
 <div class="row"><a class="btn wa" target="_blank" rel="noopener" href="${esc(i.whatsappUrl)}">Consultar por este estilo</a><button class="btn" data-a="ref" data-id="${i.id}">Reservar con este corte</button>
 <button class="btn ghost" data-a="nav" data-d="-1" data-id="${i.id}" aria-label="Anterior">‹</button><button class="btn ghost" data-a="nav" data-d="1" data-id="${i.id}" aria-label="Siguiente">›</button><button class="btn ghost" data-a="close">Cerrar</button></div>`);
}

/* Orden de servicios: primero el corte simple y las combinaciones; el resto conserva el orden del servidor */
const svcRank = s => { const n = String(s.name || '').trim().toLowerCase(); return n === 'corte' ? 0 : n.startsWith('corte') ? 1 : 2; };

async function loadPublic() {
  S.loading = true; S.err = null; render();
  try {
    const base = `/api/public/${SLUG}`;
    const [shop, barbers, styles, items] = await retry(() => Promise.all([api(base + '/shop'), api(base + '/barbers'), api(base + '/styles'), api(base + '/portfolio?size=50')]));
    shop.name = String(shop.name || '').replace(/[\s_]+$/, '');   // sin guiones bajos finales (ej: el de Instagram)
    S.shop = shop; S.services = shop.services.slice().sort((a, b) => svcRank(a) - svcRank(b)); S.barbers = barbers; S.styles = styles; S.items = items.items;
  } catch (e) { S.err = e.status === 404 ? 'No encontramos esta barbería. Revisá el identificador en config.js.' : e.message; }
  S.loading = false; render();
}

/* ============================ PANEL DE GESTIÓN ============================ */
const TABS = [['agenda', 'Agenda'], ['barberos', 'Barberos'], ['cierres', 'Cierres'], ['servicios', 'Servicios'], ['clientes', 'Clientes'], ['portfolio', 'Portfolio'], ['ajustes', 'Ajustes']];

function panelShell() {
  if (!S.me) {
    return `<section><h2>Panel de gestión</h2><form data-f="login" class="stack" novalidate>
 <label>Email<input name="email" type="email" autocomplete="username"></label>
 <label>Contraseña<input name="password" type="password" autocomplete="current-password"></label>
 ${LOCAL ? '<p class="mu"><small>Desarrollo: demo@barberstudio.test / demo1234</small></p>' : ''}
 <small class="err" id="e-login"></small><button class="btn">Ingresar</button></form></section>`;
  }
  return `<div class="pole"></div><div class="tabs">${TABS.map(([k, l]) => `<button class="chip" data-a="tab" data-v="${k}" aria-pressed="${P.tab === k}">${l}</button>`).join('')}
 <span class="mu" style="margin-left:auto">${esc(S.me.email)}</span><button class="chip" data-a="logout">Cerrar sesión</button></div><div id="pbody" class="spin">Cargando…</div>`;
}

async function loadPanel() {
  if (!S.me && !S.meChecked) {
    S.meChecked = true;
    try { S.me = await api('/api/auth/me'); } catch (e) { S.me = null; }
    render(); return;
  }
  if (!S.me) return;
  const el = $('#pbody'); if (!el) return;
  try { const html = await T[P.tab](); const el2 = $('#pbody'); if (el2) { el2.className = ''; el2.innerHTML = html; } }
  catch (e) {
    if (e.status === 401) { S.me = null; render(); toast('Tu sesión venció. Ingresá de nuevo.', 1); }
    else { const el2 = $('#pbody'); if (el2) { el2.className = ''; el2.innerHTML = `<div class="empty">${esc(e.message)}<p><button class="btn" data-a="tab" data-v="${P.tab}">Reintentar</button></p></div>`; } }
  }
}

const acts = a => (a.status === 'PENDING' ? `<button class="btn sm" data-a="pconf" data-id="${a.id}">Confirmar</button>` : '')
  + (a.status === 'CONFIRMED' ? `<button class="btn sm" data-a="pdone" data-id="${a.id}">Completar</button>` : '')
  + (a.status === 'PENDING' || a.status === 'CONFIRMED' ? `<button class="btn sm ghost" data-a="preas" data-id="${a.id}">Cambiar barbero</button><button class="btn sm ghost" data-a="pcancel" data-id="${a.id}">Cancelar</button>` : '');

const T = {
  async agenda() {
    const q = `from=${P.date}&to=${P.date}${P.barber ? '&barberId=' + P.barber : ''}`;
    const [sum, ap, bs, up] = await Promise.all([api('/api/dashboard/summary'), api('/api/appointments?' + q), api('/api/barbers'),
      api('/api/appointments?from=' + ymd(new Date()) + '&to=' + ymd(new Date(Date.now() + 60 * 864e5)))]);
    P.barbers = bs; P.appts = [...ap, ...up.filter(x => !ap.some(y => y.id === x.id))];
    const pend = up.filter(a => a.status === 'PENDING');
    const pendingBox = pend.length ? `<div class="okbox" style="margin-bottom:18px"><h2 style="font-size:1.3rem;margin:0 0 8px">Reservas por confirmar (${pend.length})</h2><ul class="list">${pend.map(a => `<li><div class="tm">${esc(new Date(a.startAt).toLocaleDateString('es-UY', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ }))}<small>${hm(a.startAt)}</small></div><div class="gr"><b>${esc(a.clientName)}</b> <span class="mu">${esc(a.clientWhatsapp)}</span><br><span class="mu">${esc(a.serviceName)} con ${esc(a.barberName)}</span></div><div class="acts"><button class="btn sm" data-a="pconf" data-id="${a.id}">Confirmar</button><button class="btn sm ghost" data-a="pgo" data-d="${ymd(a.startAt)}">Ver día</button><button class="btn sm ghost" data-a="pcancel" data-id="${a.id}">Rechazar</button></div></li>`).join('')}</ul></div>` : '';
    const k = (b, l, n) => `<div class="kpi"><b>${b}</b>${l}${n ? `<br><small>${n}</small>` : ''}</div>`;
    const rows = ap.map(a => `<li><div class="tm">${hm(a.startAt)}<small>${a.durationMinutes} min</small></div><div class="gr"><b>${esc(a.clientName)}</b> <span class="mu">${esc(a.clientWhatsapp)}</span><br><span class="mu">${esc(a.serviceName)} con ${esc(a.barberName)}, ${money(a.priceAgreed)}</span>${a.notes ? `<br><small class="mu">${esc(a.notes)}</small>` : ''}</div><span class="bd ${a.status}">${ST[a.status]}</span><div class="acts">${acts(a)}</div></li>`).join('');
    return `${pendingBox}<div class="kpis">${k(money(sum.registeredIncomeToday), 'Ingresos registrados hoy', 'Solo servicios completados. No es ganancia neta.')}${k(sum.completedToday, 'Completados hoy')}${k(sum.pendingToConfirm, 'Por confirmar')}${k(sum.cancelledToday, 'Cancelados hoy')}</div>
 <div class="row" style="margin-bottom:12px"><button class="btn sm ghost" data-a="pday" data-d="-1" aria-label="Día anterior">‹</button><input type="date" id="pdate" value="${P.date}" style="width:auto"><button class="btn sm ghost" data-a="pday" data-d="1" aria-label="Día siguiente">›</button><button class="btn sm ghost" data-a="ptoday">Hoy</button>
 <select id="pbarber" aria-label="Barbero" style="width:auto"><option value="">Todos los barberos</option>${bs.map(b => `<option value="${b.id}" ${String(P.barber) === String(b.id) ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select><button class="btn" data-a="pnew">Nuevo turno</button></div>
 <h2 class="dayh" style="font-size:1.4rem">${esc(dlong(P.date + 'T12:00:00' + OFF))}</h2>${rows ? `<ul class="list">${rows}</ul>` : '<div class="empty">No hay turnos para este día.</div>'}`;
  },

  async barberos() {
    const [bs, sv] = await Promise.all([api('/api/barbers'), api('/api/services')]); P.barbers = bs; P.services = sv;
    return `<div class="row" style="margin-bottom:12px"><button class="btn" data-a="bnew">Nuevo barbero</button></div>${bs.length
      ? `<ul class="list">${bs.map(b => `<li><div class="gr"><b>${esc(b.name)}</b> ${b.active ? '' : '<span class="bd">Inactivo</span>'}<br><span class="mu">${esc(b.specialties || '')} ${b.serviceIds.length} servicio(s), ${b.futureAppointments} turno(s) próximos</span></div><div class="acts"><button class="btn sm" data-a="bhours" data-id="${b.id}">Horario y días libres</button><button class="btn sm ghost" data-a="bedit" data-id="${b.id}">Editar</button><button class="btn sm ghost" data-a="bdel" data-id="${b.id}">Borrar</button></div></li>`).join('')}</ul>`
      : '<div class="empty">Todavía no hay barberos.</div>'}<p class="mu"><small>Mientras un barbero no tenga horario cargado, no recibe reservas. Para licencias y vacaciones usá la pestaña Cierres.</small></p>`;
  },

  async cierres() {
    const [cl, bs] = await Promise.all([api('/api/closures'), api('/api/barbers')]); P.barbers = bs;
    return `<h2 style="font-size:1.4rem">Nuevo bloqueo</h2><form data-f="closure" class="two" novalidate>
 <label>Quién<select name="barber"><option value="">Todo el negocio</option>${bs.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join('')}</select></label>
 <label>Motivo<select name="reason">${Object.entries(REASONS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
 <label>Desde<input type="date" name="sd" required></label><label>Hasta (opcional)<input type="date" name="ed"></label>
 <label>Hora desde (opcional)<input type="time" name="st"></label><label>Hora hasta (opcional)<input type="time" name="et"></label>
 <label style="grid-column:1/-1">Observaciones internas<input name="notes"></label><div><button class="btn">Revisar y crear</button></div></form><small class="err" id="e-f"></small>
 <h2 style="font-size:1.4rem;margin-top:24px">Bloqueos cargados</h2>${cl.length ? `<ul class="list">${cl.map(c => `<li><div class="gr"><b>${c.barberName ? esc(c.barberName) : 'Todo el negocio'}</b>, ${REASONS[c.reason]}<br><span class="mu">${c.startDate}${c.endDate !== c.startDate ? ' al ' + c.endDate : ''}${c.startTime ? `, de ${t5(c.startTime)} a ${t5(c.endTime)}` : ', día completo'}${c.notes ? '. ' + esc(c.notes) : ''}</span></div><button class="btn sm ghost" data-a="cdel" data-id="${c.id}">Eliminar</button></li>`).join('')}</ul>` : '<div class="empty">No hay bloqueos cargados.</div>'}`;
  },

  async servicios() {
    const sv = await api('/api/services'); P.services = sv;
    return `<div class="row" style="margin-bottom:12px"><button class="btn" data-a="snew">Nuevo servicio</button></div>${sv.length
      ? `<ul class="list">${sv.map(s => `<li><div class="gr"><b>${esc(s.name)}</b> <span class="bd ${s.active ? 'on' : ''}">${s.active ? 'Visible en el sitio' : 'Oculto'}</span><br><span class="mu">${money(s.price)}, ${s.durationMinutes} min${s.description ? '. ' + esc(s.description) : ''}</span></div><div class="acts"><button class="btn sm ghost" data-a="stoggle" data-id="${s.id}">${s.active ? 'Ocultar' : 'Mostrar'}</button><button class="btn sm ghost" data-a="sedit" data-id="${s.id}">Editar</button><button class="btn sm ghost" data-a="sdel" data-id="${s.id}">Borrar</button></div></li>`).join('')}</ul>`
      : '<div class="empty">Cargá tu primer servicio para poder recibir reservas.</div>'}<p class="mu"><small>"Ocultar" saca el servicio del sitio y de las reservas sin perderlo: lo volvés a mostrar cuando quieras. "Borrar" lo elimina del todo, pero solo si nunca se usó en un turno; si ya tiene historial, ocultalo. Los turnos ya reservados mantienen el precio y la duración con que se hicieron.</small></p>`;
  },

  async clientes() {
    const cl = await api('/api/clients' + (P.q ? '?q=' + encodeURIComponent(P.q) : '')); P.clients = cl;
    return `<div class="row" style="margin-bottom:12px"><input id="cq" type="search" placeholder="Buscar por nombre o teléfono" aria-label="Buscar cliente" style="max-width:300px" value="${esc(P.q)}"><button class="btn" data-a="cnew">Nuevo cliente</button></div>${cl.length
      ? `<ul class="list">${cl.map(c => `<li><div class="gr"><b>${esc(c.name)}</b><br><span class="mu">${esc(c.whatsapp)}${c.birthDate ? ' | Cumpleaños: ' + bday(c.birthDate) : ''}</span>${c.preferences ? `<br><small class="mu">Prefiere: ${esc(c.preferences)}</small>` : ''}<br>${c.marketingOptIn ? '<span class="bd on">Acepta promociones</span>' : '<span class="bd">Sin autorización para promociones</span>'}</div>
 <div class="acts"><a class="btn sm" target="_blank" rel="noopener" href="${esc(waLink(c.whatsapp, 'Hola ' + first(c.name) + ', '))}">Escribir</a>
 <button class="btn sm" data-a="cpromo" data-id="${c.id}" ${c.marketingOptIn ? '' : 'disabled title="El cliente no aceptó recibir promociones. Si te lo pidió, marcalo en Editar."'}>Enviar promoción</button>
 <button class="btn sm ghost" data-a="cvis" data-id="${c.id}">Historial</button><button class="btn sm ghost" data-a="cedit" data-id="${c.id}">Editar</button><button class="btn sm ghost" data-a="carch" data-id="${c.id}">Archivar</button></div></li>`).join('')}</ul>`
      : '<div class="empty">No hay clientes para mostrar.</div>'}<p class="mu"><small>Los mensajes se abren en WhatsApp con el texto listo y los enviás vos con un toque: no se manda nada automáticamente. Las promociones solo se ofrecen a clientes que aceptaron recibirlas.</small></p>`;
  },

  async portfolio() {
    const [items, styles] = await Promise.all([api('/api/portfolio'), api('/api/styles')]); P.items = items; P.styles = styles;
    return `<div class="row" style="margin-bottom:12px"><button class="btn" data-a="pnewitem">Nueva publicación</button></div>
 <form data-f="style" class="row" style="margin-bottom:14px"><input name="name" placeholder="Nuevo estilo (ej: Barba candado)" aria-label="Nombre del estilo" style="max-width:260px"><select name="category" aria-label="Categoría" style="width:auto">${CATS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select><button class="btn sm ghost">Agregar estilo</button></form>
 ${items.length ? `<ul class="list">${items.map(i => `<li>${i.coverUrl ? `<img class="sw" style="object-fit:cover" src="${esc(imgUrl(i.coverUrl))}" alt="">` : '<div class="sw" style="--h:200"></div>'}<div class="gr"><b>${esc(i.title)}</b><br><span class="mu">${esc(i.style.name)}</span></div><span class="bd ${i.status === 'PUBLISHED' ? 'on' : ''}">${i.status === 'PUBLISHED' ? 'Publicado' : i.status === 'DRAFT' ? 'Borrador' : 'Archivado'}</span>${i.featured ? '<span class="bd on">Destacado</span>' : ''}<div class="acts"><button class="btn sm ghost" data-a="ifeat" data-id="${i.id}">${i.featured ? 'Quitar destacado' : 'Destacar'}</button><button class="btn sm ghost" data-a="iedit" data-id="${i.id}">Editar</button><button class="btn sm ghost" data-a="itog" data-id="${i.id}">${i.status === 'PUBLISHED' ? 'Despublicar' : 'Publicar'}</button><button class="btn sm ghost" data-a="idel" data-id="${i.id}">Borrar</button></div></li>`).join('')}</ul>` : '<div class="empty">Todavía no hay publicaciones. Los borradores nunca se ven en el sitio público.</div>'}
 <p class="mu"><small>Las fotos se guardan en el servidor. En el plan gratuito de hosting conviene conectar Cloudinary antes de subir fotos definitivas (ver docs/DEPLOY.md).</small></p>`;
  },

  async ajustes() {
    const s = await api('/api/settings'); P.settings = s;
    const n = (k, l, min, max) => `<label>${l}<input type="number" name="${k}" min="${min}" max="${max}" value="${s[k]}"></label>`;
    return `<form data-f="settings" class="two" novalidate>
 <label>Nombre del negocio<input name="name" value="${esc(s.name)}"></label><label>WhatsApp<input name="whatsapp" value="${esc(s.whatsapp)}" placeholder="099 123 456"></label>
 <label>Dirección<input name="address" value="${esc(s.address || '')}"></label><label>Zona horaria<input name="timezone" value="${esc(s.timezone)}"></label>
 <label style="grid-column:1/-1">Presentación (se muestra en la portada)<textarea name="aboutText" rows="3">${esc(s.aboutText || '')}</textarea></label>
 <label style="grid-column:1/-1">Título de la sección "Acerca de" (ej: Acerca de IKONOSTUDIO)<input name="aboutTitle" maxlength="120" value="${esc(s.aboutTitle || '')}"></label>
 <label style="grid-column:1/-1">Texto de "Acerca de" (qué representa tu barbería; separá los párrafos con una línea en blanco; si lo dejás vacío, la sección no se muestra)<textarea name="aboutBody" rows="8" maxlength="4000">${esc(s.aboutBody || '')}</textarea></label>
 ${n('slotMinutes', 'Intervalo entre turnos (minutos)', 5, 120)}${n('bufferMinutes', 'Tiempo de preparación entre turnos (minutos)', 0, 120)}${n('maxDaysAhead', 'Reservas hasta (días hacia adelante)', 1, 365)}${n('minNoticeMinutes', 'Aviso mínimo para reservar (minutos)', 0, 10080)}
 <label>Barrio<input name="neighborhood" value="${esc(s.neighborhood || '')}"></label><label>Ciudad<input name="city" value="${esc(s.city || '')}"></label>
 <label style="grid-column:1/-1">Enlace de Google Maps (para el botón "Cómo llegar")<input name="mapsUrl" placeholder="https://maps.app.goo.gl/..." value="${esc(s.mapsUrl || '')}"></label>
 <label>Instagram (enlace)<input name="instagramUrl" placeholder="https://www.instagram.com/..." value="${esc(s.instagramUrl || '')}"></label>
 <label>TikTok (enlace)<input name="tiktokUrl" placeholder="https://www.tiktok.com/@..." value="${esc(s.tiktokUrl || '')}"></label>
 <label>YouTube (enlace)<input name="youtubeUrl" placeholder="https://www.youtube.com/@..." value="${esc(s.youtubeUrl || '')}"></label>
 <label style="grid-column:1/-1">Nota de horarios (ej: Atención con reserva previa)<input name="hoursNote" value="${esc(s.hoursNote || '')}"></label>
 <label style="grid-column:1/-1">La imagen de portada se muestra como<select name="heroArtMode"><option value="photo" ${s.heroArtMode !== 'logo' ? 'selected' : ''}>Foto (en blanco y negro, con marco)</option><option value="logo" ${s.heroArtMode === 'logo' ? 'selected' : ''}>Logo (tal cual, sin marco; mejor un PNG con fondo transparente)</option></select></label>
 <p class="mu" style="grid-column:1/-1"><small>Las redes sin enlace no se muestran. Los días y horarios del footer se calculan solos con el horario de tus barberos.</small></p>
 <label style="grid-column:1/-1;font-weight:400"><input type="checkbox" name="autoConfirm" ${s.autoConfirm ? 'checked' : ''} style="width:auto"> Confirmar automáticamente las reservas (si no, quedan pendientes hasta que las confirmes)</label>
 <div><button class="btn">Guardar ajustes</button></div></form><small class="err" id="e-f"></small>
 <h2 style="font-size:1.4rem;margin-top:28px">Imagen de portada (opcional)</h2>
 <p class="mu">Se muestra a la derecha de tu nombre en la portada: tu logo, la foto del barbero o lo que prefieras. Si no subís nada, la portada queda solo con el texto. Recomendado: imagen cuadrada.</p>
 ${s.logoUrl ? `<img class="thumb" src="${esc(imgUrl(s.logoUrl))}" alt="Imagen de portada actual">` : '<p class="mu">Todavía no hay imagen.</p>'}
 <form data-f="logo" class="row"><input type="file" name="file" accept="image/jpeg,image/png,image/webp" aria-label="Imagen de portada" style="max-width:320px"><button class="btn">Subir imagen</button>${s.logoUrl ? '<button type="button" class="btn ghost" data-a="logodel">Quitar imagen</button>' : ''}</form><small class="err" id="e-logo"></small>
 <h2 style="font-size:1.4rem;margin-top:28px">Fondo de portada (opcional)</h2>
 <p class="mu">Una foto de ambiente (el sillón, la navaja, el local) que queda <b>detrás</b> de tu imagen. Se oscurece sola para que el texto se lea bien. Recomendado: horizontal, de 1600 px de ancho o más, y de menos de 500 KB.</p>
 ${s.heroBgUrl ? `<img class="thumb" src="${esc(imgUrl(s.heroBgUrl))}" alt="Fondo de portada actual">` : '<p class="mu">Todavía no hay fondo.</p>'}
 <form data-f="bg" class="row"><input type="file" name="file" accept="image/jpeg,image/png,image/webp" aria-label="Fondo de portada" style="max-width:320px"><button class="btn">Subir fondo</button>${s.heroBgUrl ? '<button type="button" class="btn ghost" data-a="bgdel">Quitar fondo</button>' : ''}</form><small class="err" id="e-bg"></small>`;
  }
};

/* ---- diálogos ---- */
const sel = (name, opts, cur) => `<select name="${name}">${opts.map(([v, l]) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
const btns = (ok) => `<small class="err" id="e-f"></small><div class="row"><button class="btn">${ok}</button><button type="button" class="btn ghost" data-a="close">Cancelar</button></div>`;

async function newAppt() {
  const [cl, sv, bs] = await Promise.all([api('/api/clients'), api('/api/services?activeOnly=true'), api('/api/barbers')]);
  if (!cl.length || !sv.length || !bs.some(b => b.active)) { toast('Para agendar necesitás al menos un cliente, un servicio y un barbero activo.', 1); return; }
  P.services = sv; P.barbers = bs;
  dopen(`<h2>Nuevo turno</h2><form data-f="appt" class="stack" novalidate>
 <label>Cliente${sel('clientId', cl.map(c => [c.id, c.name + ' ' + c.whatsapp]))}</label><label>Servicio${sel('serviceId', sv.map(s => [s.id, s.name + ', ' + money(s.price)]))}</label>
 <label>Barbero${sel('barberId', bs.filter(b => b.active).map(b => [b.id, b.name]), P.barber)}</label>
 <label>Día<input type="date" name="date" value="${P.date}"></label><label>Hora<input type="time" name="time" value="10:00"></label>
 <label>Estado${sel('status', [['CONFIRMED', 'Confirmado'], ['PENDING', 'Pendiente']])}</label><label>Notas<input name="notes"></label>${btns('Agendar')}</form>`);
}

async function reassign(id) {
  const a = P.appts.find(x => x.id == id), bs = P.barbers.filter(b => b.active && b.serviceIds.includes(a.serviceId) && b.id !== a.barberId);
  if (!bs.length) { toast('No hay otro barbero activo que realice este servicio.', 1); return; }
  dopen(`<h2>Cambiar de barbero</h2><p class="mu">${esc(a.clientName)}, ${esc(hm(a.startAt))}</p><form data-f="reassign" class="stack"><input type="hidden" name="id" value="${id}"><label>Nuevo barbero${sel('barberId', bs.map(b => [b.id, b.name]))}</label>${btns('Reasignar')}</form>`);
}

function bform(id) {
  const b = id ? P.barbers.find(x => x.id == id) : { serviceIds: P.services.map(s => s.id), active: true };
  const photoBlock = id ? `<form data-f="bphoto" class="stack" style="margin-bottom:14px"><input type="hidden" name="id" value="${id}"><div class="row" style="align-items:center">${teamPhoto(b)}<div class="stack" style="flex:1;min-width:200px"><label>Foto del barbero (JPG, PNG o WebP, hasta 5 MB)<input type="file" name="file" accept="image/jpeg,image/png,image/webp"></label><div class="row"><button class="btn sm">Subir foto</button>${b.photoUrl ? `<button type="button" class="btn ghost sm" data-a="bphotodel" data-id="${id}">Quitar foto</button>` : ''}</div></div></div><small class="err" id="e-bphoto"></small></form>` : '<p class="mu">Guardá el barbero y después podés subir su foto.</p>';
  dopen(`<h2>${id ? 'Editar' : 'Nuevo'} barbero</h2>${photoBlock}<form data-f="barber" class="stack" novalidate><input type="hidden" name="id" value="${id || ''}">
 <label>Nombre<input name="name" value="${esc(b.name || '')}" maxlength="120"></label><label>Especialidades<input name="specialties" value="${esc(b.specialties || '')}"></label>
 <label>Descripción<textarea name="bio" rows="2">${esc(b.bio || '')}</textarea></label>
 <fieldset><legend>Servicios que realiza</legend>${P.services.map(s => `<label style="font-weight:400"><input type="checkbox" name="svc" value="${s.id}" ${b.serviceIds.includes(s.id) ? 'checked' : ''} style="width:auto"> ${esc(s.name)}</label>`).join('') || '<p class="mu">Primero cargá servicios.</p>'}</fieldset>
 <label style="font-weight:400"><input type="checkbox" name="active" ${b.active ? 'checked' : ''} style="width:auto"> Activo (recibe reservas)</label>${btns('Guardar')}</form>`);
}

async function bhours(id) {
  const [hrs, ovs] = await Promise.all([api(`/api/barbers/${id}/hours`), api(`/api/barbers/${id}/overrides`)]);
  const by = Object.fromEntries(hrs.map(h => [h.weekday, h])), name = (P.barbers.find(x => x.id == id) || {}).name || '';
  const row = d => {
    const h = by[d], off = h ? '' : 'disabled';
    return `<div class="wk ${h ? '' : 'off'}"><label style="font-weight:400;margin:0"><input type="checkbox" name="on${d}" ${h ? 'checked' : ''} style="width:auto"> ${WD[d]} <small class="mu tag">${h ? '' : '(día libre)'}</small></label>
 <input type="time" name="s${d}" value="${t5(h && h.startTime) || '10:00'}" ${off} aria-label="Inicio ${WD[d]}"><input type="time" name="e${d}" value="${t5(h && h.endTime) || '19:00'}" ${off} aria-label="Fin ${WD[d]}">
 <input type="time" name="bs${d}" value="${t5(h && h.breakStart)}" ${off} aria-label="Inicio del descanso ${WD[d]}"><input type="time" name="be${d}" value="${t5(h && h.breakEnd)}" ${off} aria-label="Fin del descanso ${WD[d]}"></div>`;
  };
  dopen(`<h2>Horario y días libres${name ? ': ' + esc(name) : ''}</h2>
 <p class="mu">Marcá los días que trabaja. <b>Los días sin marcar son sus días libres de todas las semanas.</b> El descanso es opcional.</p>
 <form data-f="hours" novalidate><input type="hidden" name="id" value="${id}">
 <div class="wk"><span></span><small>Inicio</small><small>Fin</small><small>Descanso desde (opcional)</small><small>Descanso hasta (opcional)</small></div>
 ${[1, 2, 3, 4, 5, 6, 7].map(row).join('')}<p class="mu" style="margin:4px 0 10px"><small>El descanso no es obligatorio: si dejás esos dos campos vacíos, trabaja corrido. <button type="button" class="btn sm ghost" data-a="nobreaks">Quitar todos los descansos</button></small></p>${btns('Guardar horario')}</form>
 <h3 class="st">Un día libre puntual o un horario especial</h3>
 <p class="mu"><small>Sirve para una sola fecha: no cambia las demás semanas. Para vacaciones de varios días usá la pestaña Cierres.</small></p>
 ${ovs.length ? `<ul class="list" style="margin-bottom:14px">${ovs.map(o => `<li><div class="gr"><b>${o.date}</b> ${o.dayOff ? 'Día libre' : `Trabaja de ${t5(o.startTime)} a ${t5(o.endTime)}`}${o.note ? `<br><small class="mu">${esc(o.note)}</small>` : ''}</div><button class="btn sm ghost" data-a="odel" data-b="${id}" data-id="${o.id}">Quitar</button></li>`).join('')}</ul>` : '<p class="mu">No hay fechas especiales cargadas.</p>'}
 <form data-f="override" class="two" novalidate><input type="hidden" name="id" value="${id}"><label>Fecha<input type="date" name="date"></label>
 <label style="font-weight:400"><input type="checkbox" name="dayOff" checked style="width:auto"> Día libre (no trabaja)</label>
 <label>Si trabaja, desde<input type="time" name="st" value="10:00"></label><label>hasta<input type="time" name="et" value="19:00"></label>
 <label style="grid-column:1/-1">Nota (opcional)<input name="note" placeholder="Ej: turno médico"></label>
 <div><button class="btn">Agregar fecha</button> <button type="button" class="btn ghost" data-a="close">Cerrar</button></div></form><small class="err" id="e-o"></small>`, 'wide');
}

function affectedDialog(list) {
  dopen(`<h2>Este bloqueo afecta ${list.length} turno(s)</h2><p class="mu">Ningún turno se cancela solo. Elegí qué hacer:</p>
 <ul class="list" style="margin-bottom:14px">${list.map(a => `<li><div class="gr"><b>${esc(dlong(a.startAt))} ${esc(hm(a.startAt))}</b><br><span class="mu">${esc(a.clientName)} (${esc(a.clientWhatsapp)}), ${esc(a.serviceName)} con ${esc(a.barberName)}</span></div><span class="bd ${a.status}">${ST[a.status]}</span></li>`).join('')}</ul>
 <div class="row"><button class="btn" data-a="cgo" data-m="keep">Crear el bloqueo y dejar esos turnos</button><button class="btn ghost" data-a="cgo" data-m="cancel">Crear el bloqueo y cancelarlos</button><button class="btn ghost" data-a="close">Volver</button></div>
 <p class="mu"><small>Si los cancelás, avisales por WhatsApp desde la agenda.</small></p>`, 'wide');
}

function sform(id) {
  const s = id ? P.services.find(x => x.id == id) : { active: true, durationMinutes: 30 };
  dopen(`<h2>${id ? 'Editar' : 'Nuevo'} servicio</h2><form data-f="service" class="stack" novalidate><input type="hidden" name="id" value="${id || ''}">
 <label>Nombre<input name="name" value="${esc(s.name || '')}" maxlength="120"></label><label>Descripción<input name="description" value="${esc(s.description || '')}"></label>
 <label>Precio<input type="number" name="price" min="0" step="1" value="${s.price ?? ''}"></label><label>Duración (minutos)<input type="number" name="duration" min="5" max="480" step="5" value="${s.durationMinutes}"></label>
 <label style="font-weight:400"><input type="checkbox" name="active" ${s.active ? 'checked' : ''} style="width:auto"> Mostrar en el sitio (se puede reservar)</label>${btns('Guardar')}</form>`);
}

function cform(id) {
  const c = id ? P.clients.find(x => x.id == id) : {};
  dopen(`<h2>${id ? 'Editar' : 'Nuevo'} cliente</h2><form data-f="client" class="stack" novalidate><input type="hidden" name="id" value="${id || ''}">
 <label>Nombre<input name="name" maxlength="120" value="${esc(c.name || '')}"></label>
 <label>WhatsApp<input name="whatsapp" inputmode="tel" placeholder="099 123 456" value="${esc(c.whatsapp || '')}"></label>
 <label>Fecha de nacimiento (opcional)<input type="date" name="birth" value="${esc(c.birthDate || '')}"></label>
 <label>Preferencias de corte<input name="preferences" value="${esc(c.preferences || '')}"></label>
 <label>Notas del servicio<textarea name="notes" rows="2">${esc(c.notes || '')}</textarea></label>
 <label style="font-weight:400"><input type="checkbox" name="optin" ${c.marketingOptIn ? 'checked' : ''} style="width:auto"> El cliente aceptó recibir promociones y mensajes por WhatsApp</label>${btns('Guardar')}</form>`);
}

function cpromo(id) {
  const c = P.clients.find(x => x.id == id), n = first(c.name), shop = S.shop ? S.shop.name : 'la barbería';
  P.tpls = [
    ['Promoción', `¡Hola ${n}! Esta semana tenemos una promo para vos en ${shop}: [escribí acá la promo]. Reservá tu turno cuando quieras.`],
    ['Te extrañamos', `¡Hola ${n}! Hace un tiempo que no te vemos por ${shop} y nos encantaría recibirte de nuevo. Tenemos un beneficio para tu próximo corte. ¡Reservá cuando quieras!`],
    ['Cumpleaños', `¡Feliz cumpleaños ${n}! De parte de todo el equipo de ${shop}, un saludo y un regalo para tu próximo corte. ¡Te esperamos!`]];
  P.promoPhone = c.whatsapp;
  dopen(`<h2>Mensaje para ${esc(c.name)}</h2><p class="mu">Elegí una plantilla o escribí tu mensaje. Se abre WhatsApp con el texto listo y lo enviás vos con un toque.</p>
 <div class="row" style="margin-bottom:10px">${P.tpls.map((t, i) => `<button type="button" class="chip" data-a="ptpl" data-i="${i}">${t[0]}</button>`).join('')}</div>
 <textarea id="pmsg" rows="5" aria-label="Mensaje">${esc(P.tpls[0][1])}</textarea>
 <div class="row" style="margin-top:12px"><a id="pwa" class="btn wa" target="_blank" rel="noopener" href="${esc(waLink(c.whatsapp, P.tpls[0][1]))}">Abrir WhatsApp</a><button type="button" class="btn ghost" data-a="close">Cerrar</button></div>`);
}

/* Fotos de una publicacion dentro del formulario de edicion: quitar y elegir portada */
function pthumbs(it) {
  return `<p class="mu pt-hint"><small>Tocá ✕ para quitar una foto o "Portada" para elegir la que se ve en la grilla.</small></p><div class="thumbs pth">${it.images.map(m => `<span class="pt ${m.cover ? 'cov' : ''}"><img src="${esc(imgUrl(m.url))}" alt="${esc(m.altText)}"><button type="button" class="pt-x" data-a="pimgdel" data-id="${it.id}" data-img="${m.id}" aria-label="Quitar esta foto">✕</button>${m.cover ? '<em>Portada</em>' : `<button type="button" class="pt-c" data-a="pimgcover" data-id="${it.id}" data-img="${m.id}">Portada</button>`}</span>`).join('')}</div>`;
}
const pthRefresh = (r) => { const i = P.items.findIndex(x => x.id == r.id); if (i >= 0) P.items[i] = r; const box = $('#pth'); if (box) box.innerHTML = r.images.length ? pthumbs(r) : '<p class="mu"><small>Esta publicación ya no tiene fotos.</small></p>'; };

function pform(id) {
  const it = id ? P.items.find(x => x.id == id) : null;
  const groups = CATS.map(([k, l]) => `<optgroup label="${l}">${P.styles.filter(s => s.category === k).map(s => `<option value="${s.id}" ${it && it.style.id === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</optgroup>`).join('');
  dopen(`<h2>${id ? 'Editar' : 'Nueva'} publicación</h2><form data-f="item" class="stack" novalidate><input type="hidden" name="id" value="${id || ''}">
 <label>Título<input name="title" maxlength="140" value="${esc(it ? it.title : '')}"></label><label>Estilo<select name="style">${groups}</select></label>
 <label>Descripción<textarea name="desc" rows="2">${esc(it ? it.description || '' : '')}</textarea></label><label>Etiquetas (separadas por coma)<input name="tags" value="${esc(it ? it.tags.join(', ') : '')}"></label>
 <label>${it && it.images.length ? 'Agregar más imágenes' : 'Imágenes'} (JPG, PNG o WebP, máx. 5 MB cada una, hasta 8 por publicación; podés elegir varias a la vez)<input type="file" name="img" multiple accept="image/jpeg,image/png,image/webp"></label>
 <label>Enlace de Instagram (opcional: video o publicación para mostrar en el trabajo)<input name="ig" type="url" maxlength="300" placeholder="https://www.instagram.com/reel/..." value="${esc(it ? it.instagramUrl || '' : '')}"></label>
 <label>Texto alternativo de la imagen (accesibilidad)<input name="alt" placeholder="Ej: Degradé bajo visto de costado"></label>
 ${it && it.images.length ? `<div id="pth">${pthumbs(it)}</div>` : ''}
 <label style="font-weight:400"><input type="checkbox" name="pub" ${it && it.status === 'PUBLISHED' ? 'checked' : ''} style="width:auto"> Publicar en el sitio</label>
 <label style="font-weight:400"><input type="checkbox" name="feat" ${it && it.featured ? 'checked' : ''} style="width:auto"> Destacar este trabajo (aparece primero y con una cinta)</label>
 <label>Orden (el número menor aparece primero)<input type="number" name="ord" step="1" value="${it ? it.sortOrder : 0}"></label>${btns('Guardar')}</form>`);
}

/* ============================ ACCIONES ============================ */
const done = (msg) => { dclose(); if (msg) toast(msg); loadPanel(); };
const A = {
  close: dclose, yes() { dclose(); if (pending) pending(); pending = null; },
  reload: loadPublic,
  theme(d, b) { const r = document.documentElement, cur = r.dataset.theme || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light'), n = TO[(TO.indexOf(cur) + 1) % TO.length]; r.dataset.theme = n; try { localStorage.setItem('theme', n); } catch (e) { /* ok */ } b.textContent = 'Tema: ' + TN[n]; },
  team(d) {   // ficha del barbero: foto grande y descripcion breve (si la cargaron en el panel)
    const b = S.barbers.find(x => x.id == d.id); if (!b) return;
    dopen(`<div class="tm-dlg">${teamPhoto(b, true)}<h2>${esc(b.name)}</h2>${b.specialties ? `<p class="mu">${esc(b.specialties)}</p>` : ''}${b.bio ? `<p class="tm-bio">${esc(b.bio).replace(/\n/g, '<br>')}</p>` : '<p class="mu">Todavía no hay una descripción cargada.</p>'}<div class="row" style="justify-content:center"><button class="btn" data-a="teamgo">Reservar turno</button><button type="button" class="btn ghost" data-a="close">Cerrar</button></div></div>`);
  },
  teamgo() { dclose(); const el = document.getElementById('reservar'); if (el) el.scrollIntoView({ behavior: 'smooth' }); },
  go(d) {
    const h = document.querySelector('header.bar'); if (h) h.classList.remove('open');
    const el = document.getElementById(d.t);
    if (!el && S.guide) { if (d.t === 'reservar') A.gbook(); else location.hash = '#/'; return; }   // desde la guía vuelve al sitio
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  },
  // reserva pública
  svc(d) { B.svc = +d.id; B.barber = null; B.day = null; B.slots = []; B.slot = null; loadDays(); },
  brb(d) { B.barber = +d.id || null; B.day = null; B.slots = []; B.slot = null; loadDays(); },
  mprev() { if (B.m === 0) { B.m = 11; B.y--; } else B.m--; B.day = null; B.slots = []; B.slot = null; loadDays(); },
  mnext() { if (B.m === 11) { B.m = 0; B.y++; } else B.m++; B.day = null; B.slots = []; B.slot = null; loadDays(); },
  day(d) { B.day = d.d; loadSlots(); },
  slot(d) { B.slot = +d.i; renderBook(); const f = document.querySelector('[data-f=book]'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'center' }); },
  again() { B = fresh(); renderBook(); },
  unref() { S.ref = null; renderBook(); },
  // portfolio público
  cat(d) { S.cat = d.v; S.sty = ''; drawGallery(); }, sty(d) { S.sty = d.v; drawGallery(); },
  reset() { S.cat = ''; S.sty = ''; S.q = ''; const q = $('#q'); if (q) q.value = ''; drawGallery(); },
  open(d) { openItem(+d.id); },
  igplay(d) { const i = S.items.find(x => x.id == d.id), b = $('#igbox'); if (!i || !i.instagramUrl || !b) return; b.innerHTML = `<iframe class="igframe" src="${esc(i.instagramUrl)}embed/" title="Video de Instagram: ${esc(i.title)}" loading="lazy" allowfullscreen scrolling="no"></iframe><a class="btn ghost sm" target="_blank" rel="noopener" href="${esc(i.instagramUrl)}">Abrir en Instagram</a>`; }, pic(d) { const m = $('#mainpic'); if (!m) return; m.style.opacity = 0; setTimeout(() => { m.src = d.src; m.style.opacity = 1; }, 170); },
  nav(d) { const l = S.list.length ? S.list : S.items, k = l.findIndex(i => i.id == d.id); openItem(l[(k + Number(d.d) + l.length) % l.length].id); },
  ref(d) { S.ref = S.items.find(i => i.id == d.id); dclose(); renderBook(); toast('Elegí servicio, día y hora: tu corte de referencia va incluido.'); const el = $('#reservar'); if (el) el.scrollIntoView({ behavior: 'smooth' }); },
  // panel
  tab(d) { P.tab = d.v; render(); },
  async logout() { try { await api('/api/auth/logout', { method: 'POST' }); } catch (e) { /* ok */ } S.me = null; S.meChecked = true; render(); },
  pday(d) { const t = new Date(P.date + 'T12:00:00' + OFF); t.setDate(t.getDate() + Number(d.d)); P.date = ymd(t); loadPanel(); },
  ptoday() { P.date = ymd(new Date()); loadPanel(); },
  pnew() { newAppt().catch(e => toast(e.message, 1)); },
  async pconf(d) { try { await api(`/api/appointments/${d.id}/confirm`, { method: 'POST' }); toast('Turno confirmado.'); loadPanel(); } catch (e) { toast(e.message, 1); } },
  async pdone(d) { try { await api(`/api/appointments/${d.id}/complete`, { method: 'POST', body: {} }); toast('Visita registrada.'); loadPanel(); } catch (e) { toast(e.message, 1); } },
  pcancel(d) { ask('¿Cancelar este turno?', async () => { try { await api(`/api/appointments/${d.id}/cancel`, { method: 'POST' }); toast('Turno cancelado. No genera ingresos.'); loadPanel(); } catch (e) { toast(e.message, 1); } }); },
  preas(d) { reassign(d.id); },
  bnew() { bform(); }, bedit(d) { bform(d.id); },
  bhours(d) { bhours(d.id).catch(e => toast(e.message, 1)); },
  bdel(d) { ask('¿Borrar este barbero?', async () => { try { await api(`/api/barbers/${d.id}`, { method: 'DELETE' }); toast('Barbero borrado.'); loadPanel(); } catch (e) { toast(e.message, 1); } }); },
  odel(d) { api(`/api/barbers/${d.b}/overrides/${d.id}`, { method: 'DELETE' }).then(() => bhours(d.b)).catch(e => toast(e.message, 1)); },
  cdel(d) { ask('¿Eliminar este bloqueo?', async () => { try { await api(`/api/closures/${d.id}`, { method: 'DELETE' }); toast('Bloqueo eliminado.'); loadPanel(); } catch (e) { toast(e.message, 1); } }); },
  async cgo(d) { try { await api('/api/closures', { method: 'POST', body: { ...P.cbody, authorizeAffected: true, cancelAffected: d.m === 'cancel' } }); done(d.m === 'cancel' ? 'Bloqueo creado y turnos cancelados.' : 'Bloqueo creado. Los turnos afectados siguen en la agenda.'); } catch (e) { toast(e.message, 1); } },
  snew() { sform(); }, sedit(d) { sform(d.id); },
  nobreaks() { document.querySelectorAll('form[data-f=hours] input[name^=bs],form[data-f=hours] input[name^=be]').forEach(i => { i.value = ''; }); toast('Descansos quitados: tocá Guardar horario para confirmar.'); },
  async stoggle(d) {
    const s = P.services.find(x => x.id == d.id); if (!s) return;
    try { await api(`/api/services/${s.id}`, { method: 'PUT', body: { name: s.name, description: s.description || null, price: Number(s.price), durationMinutes: s.durationMinutes, active: !s.active } }); toast(s.active ? 'Servicio oculto: ya no se muestra en el sitio.' : 'Servicio visible en el sitio.'); loadPanel(); } catch (e) { toast(e.message, 1); }
  },
  sdel(d) {
    const s = P.services.find(x => x.id == d.id); if (!s) return;
    ask('¿Borrar "' + s.name + '"?', async () => { try { await api(`/api/services/${s.id}`, { method: 'DELETE' }); toast('Servicio borrado.'); loadPanel(); } catch (e) { toast(e.status === 409 ? e.message : e.message, 1); } }, 'Sí, borrar');
  },
  cnew() { cform(); },
  carch(d) { ask('¿Archivar este cliente?', async () => { try { await api(`/api/clients/${d.id}/archive`, { method: 'POST' }); toast('Cliente archivado.'); loadPanel(); } catch (e) { toast(e.message, 1); } }, 'Archivar'); },
  async cvis(d) { try { const v = await api(`/api/clients/${d.id}/visits`); dopen(`<h2>Historial de visitas</h2>${v.length ? `<ul class="list">${v.map(x => `<li><div class="gr"><b>${esc(x.serviceName)}</b><br><span class="mu">${esc(dlong(x.performedAt))}</span></div><b>${money(x.finalPrice)}</b></li>`).join('')}</ul>` : '<p class="mu">Todavía no tiene visitas completadas.</p>'}<div class="row" style="margin-top:12px"><button class="btn ghost" data-a="close">Cerrar</button></div>`); } catch (e) { toast(e.message, 1); } },
  pnewitem() { pform(); }, iedit(d) { pform(d.id); },
  async pimgdel(d, el) {
    if (!el.dataset.sure) { el.dataset.sure = '1'; el.textContent = '¿Quitar?'; el.classList.add('sure'); setTimeout(() => { if (el.isConnected) { delete el.dataset.sure; el.textContent = '✕'; el.classList.remove('sure'); } }, 3500); return; }
    try { const r = await api(`/api/portfolio/${d.id}/images/${d.img}`, { method: 'DELETE' }); pthRefresh(r); toast('Foto quitada.'); loadPanel(); } catch (e) { toast(e.message, 1); }
  },
  async pimgcover(d) {
    try { const r = await api(`/api/portfolio/${d.id}/images/${d.img}/cover`, { method: 'PUT' }); pthRefresh(r); toast('Portada cambiada.'); loadPanel(); } catch (e) { toast(e.message, 1); }
  },
  async itog(d) { const i = P.items.find(x => x.id == d.id); try { await api(`/api/portfolio/${d.id}/${i.status === 'PUBLISHED' ? 'unpublish' : 'publish'}`, { method: 'POST' }); toast(i.status === 'PUBLISHED' ? 'Pasó a borrador.' : 'Publicado.'); loadPanel(); } catch (e) { toast(e.message, 1); } },
  idel(d) { ask('¿Borrar esta publicación?', async () => { try { await api(`/api/portfolio/${d.id}`, { method: 'DELETE' }); toast('Publicación borrada.'); loadPanel(); } catch (e) { toast(e.message, 1); } }); }
};

const err = m => { const e = $('#e-f'); if (e) e.textContent = m; };
const F = {
  async book() {
    const f = B.f, s = B.slots[B.slot], e = $('#e-book'); e.textContent = '';
    if (!(f.name || '').trim()) { e.textContent = 'Ingresá tu nombre.'; return; }
    if (!(f.whatsapp || '').trim()) { e.textContent = 'Ingresá tu WhatsApp.'; return; }
    B.busy = true; renderBook();
    try {
      B.done = await api(`/api/public/${SLUG}/bookings`, { method: 'POST', body: { serviceId: B.svc, barberId: B.barber, startAt: s.startAt, name: f.name.trim(), whatsapp: f.whatsapp.trim(), birthDate: f.birth || null, marketingOptIn: !!f.optin, notes: f.notes || null, portfolioItemId: S.ref ? S.ref.id : null, website: f.website || '' } });
      B.busy = false; S.ref = null; renderBook(); burst(); const el = $('#reservar'); if (el) el.scrollIntoView({ behavior: 'smooth' });
    } catch (x) {
      B.busy = false; toast(x.message, 1);
      if (x.status === 409) { B.slot = null; await loadSlots(); loadDays(); } else renderBook();
    }
  },
  async login(f) {
    const d = fv(f); $('#e-login').textContent = '';
    try { S.me = await api('/api/auth/login', { method: 'POST', body: { email: d.email, password: d.password } }); S.meChecked = true; render(); }
    catch (e) { $('#e-login').textContent = e.message; }
  },
  async appt(f) {
    const d = fv(f);
    try { await api('/api/appointments', { method: 'POST', body: { clientId: +d.clientId, serviceId: +d.serviceId, barberId: +d.barberId, startAt: toISO(d.date, d.time), status: d.status, notes: d.notes || null } }); done('Turno agendado.'); }
    catch (e) { err(e.message); }
  },
  async reassign(f) { const d = fv(f); try { await api(`/api/appointments/${d.id}/reassign`, { method: 'POST', body: { barberId: +d.barberId } }); done('Turno reasignado.'); } catch (e) { err(e.message); } },
  async barber(f) {
    const fd = new FormData(f), id = fd.get('id');
    if (!fd.get('name').trim()) return err('Ingresá el nombre.');
    const body = { name: fd.get('name').trim(), specialties: fd.get('specialties') || null, bio: fd.get('bio') || null, active: !!fd.get('active'), serviceIds: fd.getAll('svc').map(Number) };
    try { const r = await api(id ? `/api/barbers/${id}` : '/api/barbers', { method: id ? 'PUT' : 'POST', body });
      done(!r.active && r.futureAppointments ? `Barbero desactivado. Atención: tiene ${r.futureAppointments} turno(s) próximos para reasignar.` : 'Barbero guardado.'); }
    catch (e) { err(e.message); }
  },
  async hours(f) {
    const fd = new FormData(f), id = fd.get('id'), items = [];
    for (let d = 1; d <= 7; d++) {
      if (!fd.get('on' + d)) continue;
      const it = { weekday: d, startTime: fd.get('s' + d), endTime: fd.get('e' + d) };
      const bs = fd.get('bs' + d), be = fd.get('be' + d);
      if (bs && be && bs < be) {   // descanso opcional: vacio (o sin duracion) = trabaja corrido
        if (bs < it.startTime || be > it.endTime) return err('El descanso del ' + WD[d].toLowerCase() + ' tiene que estar dentro de su horario (' + it.startTime + ' a ' + it.endTime + '). Si no hace descanso, dejá esos campos vacíos o tocá "Quitar todos los descansos".');
        it.breakStart = bs; it.breakEnd = be;
      } else if ((bs && !be) || (!bs && be)) return err('El descanso del ' + WD[d].toLowerCase() + ' necesita hora de inicio y de fin. Si no hace descanso, dejá los dos campos vacíos.');
      items.push(it);
    }
    try { await api(`/api/barbers/${id}/hours`, { method: 'PUT', body: { items } }); done('Horario guardado.'); } catch (e) { err(e.message); }
  },
  async override(f) {
    const d = fv(f), eo = m => { const e = $('#e-o'); if (e) e.textContent = m; };
    if (!d.date) return eo('Elegí la fecha.');
    const body = { date: d.date, dayOff: !!d.dayOff, startTime: d.dayOff ? null : d.st || null, endTime: d.dayOff ? null : d.et || null, note: d.note || null };
    try { await api(`/api/barbers/${d.id}/overrides`, { method: 'POST', body }); toast('Fecha guardada.'); bhours(d.id); } catch (e) { eo(e.message); }
  },
  async closure(f) {
    const d = fv(f); err('');
    if (!d.sd) return err('Elegí la fecha de inicio.');
    P.cbody = { barberId: d.barber ? +d.barber : null, startDate: d.sd, endDate: d.ed || d.sd, startTime: d.st || null, endTime: d.et || null, reason: d.reason, notes: d.notes || null };
    try { await api('/api/closures', { method: 'POST', body: P.cbody }); done('Bloqueo creado.'); }
    catch (e) { if (e.status === 409 && e.data && e.data.affected) affectedDialog(e.data.affected); else err(e.message); }
  },
  async service(f) {
    const d = fv(f);
    if (!d.name.trim() || d.price === '') return err('Completá nombre y precio.');
    const body = { name: d.name.trim(), description: d.description || null, price: Number(d.price), durationMinutes: Number(d.duration), active: !!d.active };
    try { await api(d.id ? `/api/services/${d.id}` : '/api/services', { method: d.id ? 'PUT' : 'POST', body }); done('Servicio guardado.'); } catch (e) { err(e.message); }
  },
  async client(f) {
    const d = fv(f), id = d.id;
    if (!d.name.trim()) return err('Ingresá el nombre.');
    const body = { name: d.name.trim(), whatsapp: d.whatsapp, preferences: d.preferences || null, notes: d.notes || null, birthDate: d.birth || null, marketingOptIn: !!d.optin };
    try { await api(id ? `/api/clients/${id}` : '/api/clients', { method: id ? 'PUT' : 'POST', body }); done('Cliente guardado.'); }
    catch (e) { err(e.status === 409 ? 'Ya existe un cliente con ese WhatsApp.' : e.message); }
  },
  async style(f) {
    const d = fv(f); if (!d.name.trim()) return toast('Escribí el nombre del estilo.', 1);
    try { await api('/api/styles', { method: 'POST', body: { name: d.name.trim(), category: d.category } }); toast('Estilo agregado.'); loadPanel(); } catch (e) { toast(e.message, 1); }
  },
  async item(f) {
    const fd = new FormData(f), id = fd.get('id'), files = [...f.img.files];
    if (!fd.get('title').trim()) return err('Ingresá un título.');
    if (files.some(x => !['image/jpeg', 'image/png', 'image/webp'].includes(x.type))) return err('Formato no permitido. Usá JPG, PNG o WebP.');
    if (files.some(x => x.size > 5 * 1024 * 1024)) return err('Alguna imagen supera los 5 MB.');
    const had = id ? ((P.items.find(x => x.id == id) || {}).images || []).length : 0;
    if (had + files.length > 8) return err('Máximo 8 imágenes por publicación (ya tiene ' + had + ').');
    const body = { styleId: Number(fd.get('style')), title: fd.get('title').trim(), description: fd.get('desc') || null, tags: fd.get('tags').split(',').map(s => s.trim()).filter(Boolean), featured: !!fd.get('feat'), sortOrder: Number(fd.get('ord') || 0), instagramUrl: (fd.get('ig') || '').trim() || null };
    try {
      let it = await api(id ? `/api/portfolio/${id}` : '/api/portfolio', { method: id ? 'PUT' : 'POST', body });
      for (const file of files) { const form = new FormData(); form.append('file', file); form.append('alt', fd.get('alt') || it.title); it = await api(`/api/portfolio/${it.id}/images`, { method: 'POST', form }); }   // una por una, en orden
      if (fd.get('pub') && it.status !== 'PUBLISHED') await api(`/api/portfolio/${it.id}/publish`, { method: 'POST' });
      done('Publicación guardada.');
    } catch (e) { err(e.message); }
  },
  async settings(f) {
    const d = fv(f), n = k => Number(d[k]);
    const body = { name: d.name, aboutText: d.aboutText || null, whatsapp: d.whatsapp, address: d.address || null, timezone: d.timezone, slotMinutes: n('slotMinutes'), bufferMinutes: n('bufferMinutes'), autoConfirm: !!d.autoConfirm, maxDaysAhead: n('maxDaysAhead'), minNoticeMinutes: n('minNoticeMinutes'),
      neighborhood: d.neighborhood || null, city: d.city || null, mapsUrl: d.mapsUrl || null, instagramUrl: d.instagramUrl || null, tiktokUrl: d.tiktokUrl || null, youtubeUrl: d.youtubeUrl || null, hoursNote: d.hoursNote || null, aboutTitle: d.aboutTitle || null, aboutBody: d.aboutBody || null, heroArtMode: d.heroArtMode || 'photo' };
    try { await api('/api/settings', { method: 'PUT', body }); err(''); toast('Ajustes guardados.'); loadPublic(); } catch (e) { err(e.message); }
  }
};

let tq;
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && A[b.dataset.a]) A[b.dataset.a](b.dataset, b); });
document.addEventListener('submit', e => { const f = e.target.closest('form[data-f]'); if (f) { e.preventDefault(); F[f.dataset.f](f); } });
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset && t.dataset.bf) B.f[t.dataset.bf] = t.type === 'checkbox' ? t.checked : t.value;
  if (t.id === 'q') { S.q = t.value; drawGallery(); }
  if (t.id === 'cq') { clearTimeout(tq); tq = setTimeout(() => { P.q = t.value; loadPanel().then(() => { const c = $('#cq'); if (c) { c.focus(); c.setSelectionRange(c.value.length, c.value.length); } }); }, 350); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset && t.dataset.bf && t.type === 'checkbox') B.f[t.dataset.bf] = t.checked;
  if (t.id === 'pdate' && t.value) { P.date = t.value; loadPanel(); }
  if (t.id === 'pbarber') { P.barber = t.value; loadPanel(); }
});
document.addEventListener('keydown', e => {
  if (!dlg.open || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
  const b = dlg.querySelector('[data-a=nav]'); if (b) A.nav({ id: b.dataset.id, d: e.key === 'ArrowRight' ? 1 : -1 });
});
addEventListener('hashchange', () => {
  const prev = S.mode, next = location.hash.startsWith('#/panel') ? 'panel' : 'public';
  if (prev === 'panel' && next === 'public') loadPublic(); else render();   // al volver al sitio se actualizan portfolio, servicios y ajustes
  scrollTo(0, 0);
});
addEventListener('scroll', () => { const h = document.documentElement, b = document.querySelector('header.bar'); if (b) b.style.setProperty('--p', (scrollY / ((h.scrollHeight - innerHeight) || 1) * 100) + '%'); }, { passive: true });
document.addEventListener('pointermove', e => {
  const hero = e.target.closest && e.target.closest('.hero');
  if (hero) { const r = hero.getBoundingClientRect(); hero.style.setProperty('--mx', (e.clientX - r.left) + 'px'); hero.style.setProperty('--my', (e.clientY - r.top) + 'px'); }
  if (document.documentElement.dataset.theme === 'street') { const s = document.documentElement.style; s.setProperty('--cx', e.clientX + 'px'); s.setProperty('--cy', e.clientY + 'px'); }
});

/* ============ Extras: favoritos, test de cortes, sugerencias por rostro, confeti ============ */
try { S.fav = new Set(JSON.parse(localStorage.getItem('fav') || '[]')); } catch (e) { S.fav = new Set(); }
const saveFav = () => { try { localStorage.setItem('fav', JSON.stringify([...S.fav])); } catch (e) { /* ok */ } };
const Q = { mode: 'life', step: 0, ans: [], face: {} };
// Las reglas usan el identificador (slug) del estilo, así funcionan con tus publicaciones reales.
const QZ = [
  { q: '¿Cómo llevás el pelo?', o: [['Corto y prolijo', ['taper-fade', 'low-fade', 'mid-fade', 'corte-clasico']], ['Con contraste y marcado', ['high-fade', 'mohicano', 'crop']], ['Natural, con volumen o rulos', ['cortes-con-rulos', 'corte-clasico']]] },
  { q: '¿Cuánto mantenimiento querés?', o: [['Poco: cada 4 a 6 semanas', ['corte-clasico', 'mid-fade', 'cortes-con-rulos']], ['Cada 2 o 3 semanas', ['taper-fade', 'low-fade', 'mid-fade', 'high-fade']], ['Me gusta cambiar seguido', ['mohicano', 'crop', 'high-fade']]] },
  { q: '¿Qué buscás con el corte?', o: [['Algo clásico y formal', ['corte-clasico', 'taper-fade']], ['Moderno y urbano', ['low-fade', 'mid-fade', 'high-fade', 'mohicano']], ['Cómodo para todos los días', ['crop', 'cortes-con-rulos', 'mid-fade']]] }
];
const FACE = [['', 'Elegí…'], ['ovalado', 'Ovalado'], ['redondo', 'Redondo'], ['cuadrado', 'Cuadrado'], ['alargado', 'Alargado'], ['corazon', 'Corazón (frente amplia)'], ['diamante', 'Diamante (pómulos marcados)']];
const SKULL = [['', 'Elegí…'], ['redondeado', 'Redondeado (más ancho que largo)'], ['alargado', 'Alargado (más largo que ancho)'], ['equilibrado', 'Equilibrado'], ['planonuca', 'Nuca plana']];
const HAIR = [['', 'Elegí…'], ['liso-fino', 'Liso y fino'], ['liso-grueso', 'Liso y grueso'], ['ondulado', 'Ondulado'], ['rizado', 'Rizado'], ['crespo', 'Afro o crespo']];
const FW = { ovalado: { 'taper-fade': 2, 'low-fade': 2, 'mid-fade': 2, 'corte-clasico': 2, crop: 2, mohicano: 1 }, redondo: { 'high-fade': 3, 'mid-fade': 2, mohicano: 2, 'taper-fade': 1 }, cuadrado: { crop: 3, 'corte-clasico': 2, 'low-fade': 2, 'taper-fade': 1 }, alargado: { 'low-fade': 3, crop: 3, 'cortes-con-rulos': 2, 'corte-clasico': 1 }, corazon: { 'corte-clasico': 2, 'cortes-con-rulos': 3, 'low-fade': 2, crop: 2 }, diamante: { crop: 2, 'cortes-con-rulos': 2, 'taper-fade': 2, 'mid-fade': 1 } };
const SW = { redondeado: { 'taper-fade': 1, 'mid-fade': 1, 'high-fade': 1 }, alargado: { 'low-fade': 1, crop: 1, 'cortes-con-rulos': 1 }, equilibrado: { 'taper-fade': 1, 'low-fade': 1, 'mid-fade': 1, 'corte-clasico': 1 }, planonuca: { 'cortes-con-rulos': 2, 'corte-clasico': 1, mohicano: 1 } };
const HW = { 'liso-fino': { crop: 2, 'corte-clasico': 1, 'low-fade': 1 }, 'liso-grueso': { 'taper-fade': 2, 'mid-fade': 2, 'high-fade': 1, mohicano: 1 }, ondulado: { 'corte-clasico': 2, 'taper-fade': 1, 'mid-fade': 1 }, rizado: { 'cortes-con-rulos': 3, 'low-fade': 1 }, crespo: { 'cortes-con-rulos': 3, 'high-fade': 1, 'taper-fade': 1 } };
const TIP = { ovalado: 'Tu rostro es muy versátil: casi cualquier corte te funciona.', redondo: 'Volumen arriba y laterales bajos alargan visualmente tu rostro.', cuadrado: 'Líneas limpias y algo de textura suavizan la mandíbula marcada.', alargado: 'Conviene volumen en los laterales y poca altura arriba para equilibrar.', corazon: 'Un poco de flequillo o volumen frontal equilibra la frente amplia.', diamante: 'Textura arriba y laterales prolijos destacan sin acentuar los pómulos.' };
const HT = { 'liso-fino': 'Con cabello liso y fino rinden los cortes cortos con textura.', 'liso-grueso': 'Tu cabello grueso aguanta bien degradados y formas definidas.', ondulado: 'La ondulación luce con largo medio arriba y laterales controlados.', rizado: 'Los rizos piden largo arriba para marcar la forma.', crespo: 'El cabello crespo se ve muy bien con degradé limpio y volumen arriba.' };
const SKT = { redondeado: 'Con cráneo redondeado, evitá laterales demasiado altos.', alargado: 'Con cráneo alargado no conviene dejar mucho largo arriba.', planonuca: 'Con nuca plana, dejá más volumen atrás.', equilibrado: '' };
const BT = { ovalado: 'Casi cualquier barba te queda: elegí según el mantenimiento que quieras.', redondo: 'Una barba más larga en el mentón y bien perfilada estiliza tu rostro.', cuadrado: 'Una barba corta y pareja respeta tu mandíbula.', alargado: 'Una barba más ancha en los costados y corta en el mentón equilibra.', corazon: 'Una barba llena en el mentón compensa la frente amplia.', diamante: 'Una barba pareja y prolija suaviza los pómulos marcados.' };

const isCut = i => (styleOf(i.style.id) || {}).category === 'CORTE' && i.style.slug !== 'cortes-infantiles';
const recCard = (i, label) => `<div>${card(i)}<small class="mu">${esc(label)}</small></div>`;
const noMatch = '<div class="empty">Todavía no hay publicaciones para sugerirte. Escribinos por WhatsApp y te asesoramos.</div>';

function lifeHTML() {
  if (Q.step < QZ.length) {
    const q = QZ[Q.step];
    return `<div class="bar-p"><i style="width:${Q.step / QZ.length * 100}%"></i></div><h3 class="st">${q.q}</h3><div class="opts">${q.o.map((o, i) => `<button class="btn" data-a="qa" data-i="${i}">${o[0]}</button>`).join('')}</div><small class="mu">Pregunta ${Q.step + 1} de ${QZ.length}</small>`;
  }
  const list = S.items.filter(isCut).map(i => ({ i, n: Q.ans.filter(a => a.includes(i.style.slug)).length })).sort((a, b) => b.n - a.n).slice(0, 3);
  return `<div class="bar-p"><i style="width:100%"></i></div><h3 class="st">Estos cortes van con vos</h3><div class="grid">${list.map(({ i, n }) => recCard(i, `Coincidencia: ${n} de ${QZ.length}`)).join('') || noMatch}</div><div class="row" style="margin-top:12px"><button class="btn ghost" data-a="qr">Volver a empezar</button></div>`;
}

function faceHTML() {
  const q = Q.face, sel = (k, l, o) => `<label>${l}<select data-k="${k}">${o.map(([v, t]) => `<option value="${v}" ${q[k] === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  return `<h3 class="st" style="margin-top:0">Elegí tus rasgos</h3><div class="two">${sel('f', 'Forma de rostro', FACE)}${sel('s', 'Forma de cráneo', SKULL)}${sel('h', 'Tipo de cabello', HAIR)}${sel('b', '¿Usás barba?', [['no', 'No'], ['corta', 'Corta'], ['full', 'Full']])}</div>
 <div class="row"><button class="btn" data-a="facego">Ver mis cortes</button></div><small class="mu">Son guías de estilo, no una regla: el barbero lo ajusta mirándote en persona.</small>${q.go ? faceRes() : ''}`;
}

function faceRes() {
  const q = Q.face, sc = {}, add = w => Object.entries(w || {}).forEach(([k, v]) => { sc[k] = (sc[k] || 0) + v; });
  add(FW[q.f]); add(SW[q.s]); add(HW[q.h]);
  const cuts = S.items.filter(isCut).map(i => ({ i, n: sc[i.style.slug] || 0 })).sort((a, b) => b.n - a.n).slice(0, 3);
  const bs = q.b === 'full' ? 'barba-full' : q.b === 'corta' ? 'barba-perfilada' : '', beard = bs ? S.items.filter(i => i.style.slug === bs) : [];
  return `<h3 class="st">Cortes sugeridos para vos</h3><p>${esc([TIP[q.f], SKT[q.s], HT[q.h]].filter(Boolean).join(' '))}</p>
 <div class="grid">${cuts.map(({ i }, k) => recCard(i, ['Muy recomendado', 'Recomendado', 'Para probar'][k])).join('') || noMatch}</div>
 ${bs ? `<h3 class="st">Y para tu barba</h3><p>${esc(BT[q.f] || '')}</p><div class="grid">${beard.map(i => recCard(i, 'Barba')).join('') || '<div class="empty">Todavía no hay publicaciones de barba.</div>'}</div>` : ''}`;
}

function drawQz() {
  const el = $('#qz'); if (!el) return;
  el.innerHTML = `<div class="row" style="margin-bottom:14px"><button class="chip" data-a="qm" data-v="life" aria-pressed="${Q.mode !== 'face'}">Por tu estilo (3 preguntas)</button><button class="chip" data-a="qm" data-v="face" aria-pressed="${Q.mode === 'face'}">Por tu rostro y cabello</button></div>${Q.mode === 'face' ? faceHTML() : lifeHTML()}`;
}

function burst() {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const c = ['#ff5d6c', '#7c5cff', '#19c2ff', '#ffd166', '#2ee59d'];
  for (let i = 0; i < 28; i++) {
    const p = document.createElement('i'); p.className = 'pop'; p.style.cssText = `left:50%;top:60%;background:${c[i % 5]}`; document.body.append(p);
    const a = Math.random() * Math.PI * 2, r = 80 + Math.random() * 180;
    p.animate([{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: `translate(${Math.cos(a) * r}px,${Math.sin(a) * r + 120}px) rotate(${Math.random() * 720}deg)`, opacity: 0 }], { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => p.remove();
  }
}

Object.assign(A, {
  fav(d) { const id = +d.id; if (S.fav.has(id)) S.fav.delete(id); else S.fav.add(id); saveFav(); toast(S.fav.has(id) ? 'Guardado en favoritos.' : 'Quitado de favoritos.'); drawGallery(); },
  qm(d) { Q.mode = d.v; drawQz(); },
  qa(d) { Q.ans.push(QZ[Q.step].o[d.i][1]); Q.step++; drawQz(); },
  qr() { Q.step = 0; Q.ans = []; drawQz(); },
  facego() { if (!Q.face.f || !Q.face.h) { toast('Elegí al menos tu rostro y tu tipo de cabello.', true); return; } Q.face.go = true; drawQz(); }
});
document.addEventListener('change', e => { const t = e.target; if (t.dataset && t.dataset.k) Q.face[t.dataset.k] = t.value; });

/* ============ Panel: clientes, dias libres y efectos del sitio ============ */
function waLink(phone, text) { return 'https://wa.me/' + String(phone).replace('+', '') + '?text=' + encodeURIComponent(text); }
function first(name) { return String(name || '').trim().split(/\s+/)[0]; }
function bday(d) { const [y, m, dd] = String(d).split('-'); return `${dd}/${m}/${y}`; }

function teamPhoto(b, big) {   // foto del barbero; si no hay, sus iniciales
  if (b.photoUrl) return `<img class="tm-ph${big ? ' big' : ''}" loading="lazy" src="${esc(imgUrl(b.photoUrl))}" alt="Foto de ${esc(b.name)}">`;
  const ini = String(b.name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0].toUpperCase()).join('');
  return `<span class="tm-ph tm-ini${big ? ' big' : ''}" aria-hidden="true">${esc(ini)}</span>`;
}
function acercaHTML(sh) {   // "Acerca de": el texto lo escribe el dueño desde Ajustes (no hay texto inventado)
  if (!sh.aboutBody) return '';
  const paras = String(sh.aboutBody).split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)
    .map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  return `<section id="acerca" class="acerca"><h2>${esc(sh.aboutTitle || 'Acerca de ' + sh.name)}</h2><div class="ac-body">${paras}</div></section>`;
}
function goldTail(t) {   // la ultima palabra del titular va en cursiva dorada (tema Clasico)
  const w = String(t || '').trim().split(' '), last = w.pop();
  return (w.length ? esc(w.join(' ')) + ' ' : '') + `<em class="gw">${esc(last)}</em>`;
}
function reveal() {   // secciones y elementos aparecen de a poco al hacer scroll
  if (!('IntersectionObserver' in window)) return;
  const secs = [...document.querySelectorAll('main > section')];
  const items = [...document.querySelectorAll('#app .svc-card, #app #grid > *, #app .exp-list li, #app #sobre-mi .opt, #app .site-foot .fgrid > div, #app .gd-cw, #app .gd-art')];
  secs.forEach(el => el.classList.add('rv'));
  items.forEach(el => { el.classList.add('rv-item'); el.style.setProperty('--d', ([...el.parentElement.children].indexOf(el) % 6) * 90 + 'ms'); });
  const all = [...secs, ...items];
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.05, rootMargin: '0px 0px -6% 0px' });
  all.forEach(el => io.observe(el));
  // solo si el observador no funciona (ninguna seccion llego a mostrarse), se muestra todo
  setTimeout(() => { if (!document.querySelector('main > section.in')) all.forEach(el => el.classList.add('in')); }, 1800);
  navSpy();
}

function philHTML(sh) {
  return `<section id="filosofia" class="phil"><span class="gl" aria-hidden="true"></span><h2 class="sr">Filosofía</h2><p class="phil-q">${esc(CFG.philosophy || 'Cada corte tiene su técnica. Cada detalle, su intención.')}</p>${sh.aboutText ? `<p class="phil-a">${esc(sh.aboutText)}</p>` : ''}<span class="gl" aria-hidden="true"></span></section>`;
}

function expHTML(sh) {
  const bg = CFG.experienceImage || sh.heroBgUrl, words = CFG.pillars || [];
  return `<section id="experiencia" class="exp">${bg ? `<div class="exp-bg" data-par=".12" aria-hidden="true" style="background-image:url('${esc(imgUrl(bg))}')"></div>` : ''}<h2 class="sr">La experiencia</h2><ul class="exp-list">${words.map(w => `<li>${esc(w)}</li>`).join('')}</ul></section>`;
}

Object.assign(A, {
  pgo(d) { P.date = d.d; loadPanel(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
  cedit(d) { cform(d.id); },
  svcbook(d) { A.svc({ id: d.id }); const el = $('#reservar'); if (el) el.scrollIntoView({ behavior: 'smooth' }); },
  async ifeat(d) { try { const r = await api(`/api/portfolio/${d.id}/feature`, { method: 'POST' }); toast(r.featured ? 'Marcado como destacado.' : 'Ya no es destacado.'); loadPanel(); } catch (e) { toast(e.message, 1); } },
  cpromo(d) { cpromo(d.id); },
  ptpl(d) { const t = P.tpls[d.i][1]; $('#pmsg').value = t; $('#pwa').href = waLink(P.promoPhone, t); },
  async bphotodel(d) {
    try { const r = await api(`/api/barbers/${d.id}/photo`, { method: 'DELETE' }); Object.assign(P.barbers.find(x => x.id == d.id), r); bform(d.id); toast('Foto quitada.'); loadPanel(); } catch (e) { toast(e.message, 1); }
  },
  logodel() {
    ask('¿Quitar la imagen de portada?', async () => { try { await api('/api/settings/logo', { method: 'DELETE' }); toast('Imagen quitada.'); loadPanel(); } catch (e) { toast(e.message, 1); } }, 'Quitar');
  }
});
Object.assign(F, {
  async bphoto(f) {
    const file = f.file.files[0], e = $('#e-bphoto'); e.textContent = '';
    if (!file) { e.textContent = 'Elegí una imagen.'; return; }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { e.textContent = 'Formato no permitido. Usá JPG, PNG o WebP.'; return; }
    if (file.size > 5 * 1024 * 1024) { e.textContent = 'La imagen supera los 5 MB.'; return; }
    const bid = f.querySelector('[name=id]').value, form = new FormData(); form.append('file', file);
    try { const r = await api(`/api/barbers/${bid}/photo`, { method: 'POST', form }); Object.assign(P.barbers.find(x => x.id == bid), r); bform(bid); toast('Foto guardada.'); loadPanel(); } catch (x) { e.textContent = x.message; }
  },
  async logo(f) {
    const file = f.file.files[0], e = $('#e-logo'); e.textContent = '';
    if (!file) { e.textContent = 'Elegí una imagen.'; return; }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { e.textContent = 'Formato no permitido. Usá JPG, PNG o WebP.'; return; }
    if (file.size > 5 * 1024 * 1024) { e.textContent = 'La imagen supera los 5 MB.'; return; }
    const form = new FormData(); form.append('file', file);
    try { await api('/api/settings/logo', { method: 'POST', form }); toast('Imagen de portada guardada.'); loadPanel(); } catch (x) { e.textContent = x.message; }
  }
});

document.addEventListener('change', e => {   // al desmarcar un dia, queda como "dia libre"
  const t = e.target;
  if (t.name && /^on[1-7]$/.test(t.name)) {
    const row = t.closest('.wk'); row.classList.toggle('off', !t.checked);
    row.querySelectorAll('input[type=time]').forEach(i => { i.disabled = !t.checked; });
    const tag = row.querySelector('.tag'); if (tag) tag.textContent = t.checked ? '' : '(día libre)';
  }
});
document.addEventListener('input', e => { if (e.target.id === 'pmsg') { const a = $('#pwa'); if (a) a.href = waLink(P.promoPhone, e.target.value); } });
document.addEventListener('pointermove', e => {   // la imagen de portada se inclina suavemente hacia el cursor
  const art = document.querySelector('.hero-art'); if (!art) return;
  const hero = art.closest('.hero'), r = hero.getBoundingClientRect();
  if (e.clientY < r.top - 80 || e.clientY > r.bottom + 80) return;
  const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5, img = art.querySelector('img');
  if (img) { img.style.setProperty('--ry', (x * 14) + 'deg'); img.style.setProperty('--rx', (-y * 14) + 'deg'); }
});

Object.assign(A, {
  bgdel() {
    ask('¿Quitar el fondo de portada?', async () => { try { await api('/api/settings/background', { method: 'DELETE' }); toast('Fondo quitado.'); loadPanel(); } catch (e) { toast(e.message, 1); } }, 'Quitar');
  }
});
Object.assign(F, {
  async bg(f) {
    const file = f.file.files[0], e = $('#e-bg'); e.textContent = '';
    if (!file) { e.textContent = 'Elegí una imagen.'; return; }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { e.textContent = 'Formato no permitido. Usá JPG, PNG o WebP.'; return; }
    if (file.size > 5 * 1024 * 1024) { e.textContent = 'La imagen supera los 5 MB.'; return; }
    const form = new FormData(); form.append('file', file);
    try { await api('/api/settings/background', { method: 'POST', form }); toast('Fondo de portada guardado.'); loadPanel(); } catch (x) { e.textContent = x.message; }
  }
});
document.addEventListener('pointermove', e => {   // el fondo se desplaza apenas al revés que el cursor: da sensación de profundidad
  const bg = document.querySelector('.hero-bg'); if (!bg) return;
  const r = bg.parentElement.getBoundingClientRect();
  if (e.clientY < r.top - 60 || e.clientY > r.bottom + 60) return;
  bg.style.setProperty('--px', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
  bg.style.setProperty('--py', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
});

/* ============ Tema Skate: elementos graficos, parallax y navegacion ============ */
function urbanTitle() {   // "NO ES SOLO UN CORTE." + "ES TU ESTILO." (la segunda parte en contorno)
  const parts = String(CFG.heroTitleUrban || 'No es solo un corte. Es tu estilo.').split(/(?<=\.)\s+/);
  return `${esc(parts[0])}${parts.length > 1 ? ` <em>${esc(parts.slice(1).join(' '))}</em>` : ''}`;
}
function stickersHTML() {   // stickers originales de IKONOSTUDIO (solo se ven en el tema Skate)
  return `<div class="stk stk-a" data-par="-.3" aria-hidden="true"><svg viewBox="0 0 120 120"><defs><path id="cp" d="M60,60 m-45,0 a45,45 0 1,1 90,0 a45,45 0 1,1 -90,0"/></defs><circle cx="60" cy="60" r="58" style="fill:var(--acc)"/><circle cx="60" cy="60" r="52" fill="none" style="stroke:var(--on)" stroke-width="1.5" stroke-dasharray="3 3"/><text font-size="12" letter-spacing="3.2" style="fill:var(--on)" font-family="Anton,Impact,sans-serif"><textPath href="#cp">IKONOSTUDIO · BARBER · MONTEVIDEO ·</textPath></text><text x="60" y="73" text-anchor="middle" font-size="34" style="fill:var(--on)" font-family="Anton,Impact,sans-serif">MVD</text></svg></div><div class="stk stk-b" data-par=".25" aria-hidden="true">Cortes · Actitud</div>`;
}
function marqHTML() {
  const t = `${esc(CFG.brandName || 'IKONOSTUDIO')} ✕ SKATE ✕ BARBER ✕ MONTEVIDEO ✕ `.repeat(4);
  return `<div class="marq" aria-hidden="true"><div class="marq-in"><span>${t}</span><span>${t}</span></div></div>`;
}
function aboutStoryHTML() {
  return CFG.aboutStory ? `<p class="about-story">${esc(CFG.aboutStory)}</p><ul class="about-tags">${(CFG.aboutTags || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
}
function finaleHTML(sh) {
  const lines = String(CFG.finalPhrase || 'Tu estilo. Tu identidad. Tu corte.').split(/(?<=\.)\s+/).map(l => `<span>${esc(l)}</span>`).join('');
  return `<section id="cierre" class="finale${CFG.finaleImage ? ' has-photo' : ''}"${CFG.finaleImage ? ` style="--fin-img:url('${esc(CFG.finaleImage)}')"` : ''}><h2 class="sr">Reservá tu turno</h2>${CFG.monogramUrl ? `<img class="fin-mark" src="${esc(CFG.monogramUrl)}" alt="">` : ''}<p class="fin-brand">${esc(CFG.brandName || sh.name)}</p><p class="fin-q">${lines}</p><button class="btn fin-btn" data-a="go" data-t="reservar">Reservar turno</button></section>`;
}
function fabBar() {   // acceso fijo a Reservar y WhatsApp desde cualquier seccion (tema Skate)
  return `<div class="fab-bar"><button class="fab-r btn" data-a="go" data-t="reservar">Reservar</button><a class="fab-wa" target="_blank" rel="noopener" href="${esc(S.shop.whatsappUrl)}" aria-label="Escribir por WhatsApp"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.2-.4.2-.4.7-1.3a.5.5 0 000-.5c-.1-.1-.6-1.4-.8-1.9s-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.8 11.9 11.9 0 004.5 4c2.2.9 2.2.6 2.6.6a2.2 2.2 0 001.5-1.1 1.9 1.9 0 00.1-1.1c0-.1-.2-.2-.5-.3z"/></svg></a></div>`;
}
let navIO;
function navSpy() {   // resalta en el menu la seccion que se esta viendo
  if (!('IntersectionObserver' in window)) return;
  if (navIO) navIO.disconnect();
  navIO = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    document.querySelectorAll('header.bar nav [data-t]').forEach(b => { if (b.dataset.t === e.target.id) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  }), { rootMargin: '-45% 0px -50% 0px' });
  document.querySelectorAll('main > section[id]').forEach(el => navIO.observe(el));
}
(function parallax() {   // desplazamiento sutil de fondos y stickers (solo transform; mas suave en celulares)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let tick = false;
  addEventListener('scroll', () => {
    if (tick) return; tick = true;
    requestAnimationFrame(() => {
      tick = false;
      const vh = innerHeight, k = innerWidth < 760 ? 0.5 : 1;
      document.querySelectorAll('.cw .pic, .cw .ph').forEach(el => {   // las fotos se deslizan dentro de su marco al hacer scroll
        const r = el.parentElement.getBoundingClientRect(); if (r.bottom < -60 || r.top > vh + 60) return;
        el.style.setProperty('--pp', Math.max(-1, Math.min(1, (r.top + r.height / 2 - vh / 2) / (vh / 2))).toFixed(3));
      });
      document.querySelectorAll('[data-par]').forEach(el => {
        const r = el.getBoundingClientRect(); if (r.bottom < -120 || r.top > vh + 120) return;
        el.style.setProperty('--py2', ((r.top + r.height / 2 - vh / 2) * parseFloat(el.dataset.par) * -1 * k).toFixed(1) + 'px');
      });
    });
  }, { passive: true });
})();
Object.assign(A, {
  menu() { const h = document.querySelector('header.bar'); const open = h.classList.toggle('open'); const b = h.querySelector('.menu-btn'); if (b) { b.setAttribute('aria-expanded', open); b.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú'); } }
});

/* ============ Guía de Cortes y Barbas (#/guia). Contenido en guia-data.js ============ */
const GS = { cmp: [] };   // cortes marcados para comparar (máximo 2)
const gdata = () => window.GUIA || { cortes: [], barbas: [], cabello: [], cuidados: [], densidad: null };
const gfind = (k, id) => (gdata()[k] || []).find(x => x.id === id);
const gini = n => String(n || '').replace(/[^\p{L}\s]/gu, '').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const gimg = (it, big) => `<span class="gd-ph${big ? ' big' : ''}"><span class="gd-mono" aria-hidden="true">${esc(gini(it.name))}</span>${it.img ? `<img src="${esc(it.img)}" alt="${esc(it.name)}" loading="${big ? 'eager' : 'lazy'}" decoding="async" onerror="this.remove()">` : ''}</span>`;
const gcard = (k, it, withCmp) => `<div class="gd-cw"><button class="gd-card" data-a="gopen" data-k="${k}" data-id="${esc(it.id)}" aria-label="Ver ficha: ${esc(it.name)}">${gimg(it)}<span class="gd-txt"><b>${esc(it.name)}</b><span class="mu">${esc(it.resumen)}</span><span class="gd-more">Ver ficha</span></span></button>${withCmp ? `<button class="gd-cmp" data-a="gcmp" data-id="${esc(it.id)}" aria-pressed="${GS.cmp.includes(it.id)}" aria-label="Comparar ${esc(it.name)}">Comparar</button>` : ''}</div>`;

function guideHTML() {
  const G = gdata();
  const sec = (id, title, sub, body) => `<section id="${id}" class="gd-sec"><h2>${title}</h2><p class="mu gd-sub">${sub}</p>${body}</section>`;
  const dens = G.densidad ? `<div class="gd-dens"><h3>${esc(G.densidad.titulo)}</h3><div class="gd-dgrid">${G.densidad.bloques.map(b => `<div class="gd-art"><b>${esc(b.n)}</b><p>${esc(b.d)}</p></div>`).join('')}</div><p class="mu"><small>${esc(G.densidad.nota)}</small></p></div>` : '';
  return `<section class="gd-hero"><p class="gd-kick">IKONOSTUDIO · El estilo habla por vos</p><h1>Guía de Cortes <em>y Barbas</em></h1>
 <p class="gd-lead">Descubrí el corte y el estilo que mejor se adaptan a vos: conocé las opciones, aprendé sobre tu tipo de cabello y encontrá tu próximo look.</p>
 <div class="gd-tabs" role="navigation" aria-label="Categorías de la guía"><button class="chip" data-a="gsec" data-t="gd-cortes">Cortes de cabello</button><button class="chip" data-a="gsec" data-t="gd-barbas">Estilos de barba</button><button class="chip" data-a="gsec" data-t="gd-cabello">Tipos de cabello</button><button class="chip" data-a="gsec" data-t="gd-cuidados">Cuidados</button></div>
 <p class="mu gd-note">${esc(G.nota || '')}</p></section>
 ${sec('gd-cortes', 'Cortes de cabello', 'Tocá un corte para ver su ficha. Marcá hasta dos con “Comparar” para verlos lado a lado.', `<div class="gd-grid">${G.cortes.map(c => gcard('cortes', c, true)).join('')}</div><div id="gd-cmpbar" class="gd-cmpbar" hidden></div>`)}
 ${sec('gd-barbas', 'Estilos de barba', 'Formas, perfiles y cuidados para cada una.', `<div class="gd-grid">${G.barbas.map(c => gcard('barbas', c)).join('')}</div>`)}
 ${sec('gd-cabello', 'Tipos de cabello', 'Identificá el tuyo y descubrí cómo trabajarlo.', `<div class="gd-grid gd-grid4">${G.cabello.map(c => gcard('cabello', c)).join('')}</div>${dens}`)}
 ${sec('gd-cuidados', 'Cuidados y mantenimiento', 'Consejos cortos y prácticos para que tu estilo dure más.', `<div class="gd-arts">${G.cuidados.map(a => `<details class="gd-art"><summary>${esc(a.name)}</summary><ul>${a.pasos.map(p => `<li>${esc(p)}</li>`).join('')}</ul></details>`).join('')}</div>`)}
 <section class="gd-end"><p>Invertí en tu estilo, verte bien también es actitud.</p><button class="btn" data-a="gbook">Reservá tu turno</button></section>`;
}

function drawCmp() {
  const bar = $('#gd-cmpbar'); if (!bar) return;
  document.querySelectorAll('.gd-cmp').forEach(b => b.setAttribute('aria-pressed', GS.cmp.includes(b.dataset.id)));
  if (!GS.cmp.length) { bar.hidden = true; bar.innerHTML = ''; return; }
  const names = GS.cmp.map(id => (gfind('cortes', id) || {}).name).filter(Boolean);
  bar.hidden = false;
  bar.innerHTML = `<span>${names.map(esc).join(' · ')}${GS.cmp.length < 2 ? ' <small class="mu">(elegí uno más)</small>' : ''}</span><span class="row"><button class="btn sm" data-a="gcmpgo" ${GS.cmp.length < 2 ? 'disabled' : ''}>Comparar</button><button class="btn sm ghost" data-a="gcmpclr">Limpiar</button></span>`;
}

function guideDlg(k, it) {
  const list = (t, a) => `<h3>${t}</h3><ul>${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  const row = (t, v) => v ? `<div class="gd-row"><dt>${t}</dt><dd>${esc(v)}</dd></div>` : '';
  let body = '';
  if (k === 'cortes') body = `<dl>${row('Qué es', it.resumen)}${row('Cómo se hace', it.tecnica)}${row('Cabello recomendado', it.cabello)}${row('Rostros que favorece', it.rostro)}${row('Mantenimiento', it.nivel)}${row('Frecuencia', it.frecuencia)}</dl>${list('Características', it.caracteristicas)}<div class="gd-ask"><b>Qué pedirle al barbero</b><p>${esc(it.pedir)}</p></div>`;
  else if (k === 'barbas') body = `<p>${esc(it.resumen)}</p><dl>${row('Mantenimiento', it.nivel)}</dl>${list('Perfilado y cuidado', it.cuidado)}`;
  else body = `<p>${esc(it.resumen)}</p><dl>${row('Cómo trabajarlo', it.como)}${row('Productos que ayudan', it.productos)}${row('Estilos que suelen funcionar', it.estilos)}</dl>`;
  const want = k === 'cabello' ? '' : `<button class="btn" data-a="gwant" data-k="${k}" data-id="${esc(it.id)}">Quiero este estilo</button>`;
  dopen(`<div class="gd-dlg">${gimg(it, true)}<h2>${esc(it.name)}</h2>${body}<p class="mu"><small>${esc(gdata().nota || '')}</small></p><div class="row">${want}<button class="btn ghost" data-a="close">Cerrar</button></div></div>`, 'gd');
}

Object.assign(A, {
  gopen(d) { const it = gfind(d.k, d.id); if (it) guideDlg(d.k, it); },
  gsec(d) { const el = document.getElementById(d.t); if (el) el.scrollIntoView({ behavior: 'smooth' }); },
  gcmp(d) { const i = GS.cmp.indexOf(d.id); if (i >= 0) GS.cmp.splice(i, 1); else { if (GS.cmp.length >= 2) GS.cmp.shift(); GS.cmp.push(d.id); } drawCmp(); },
  gcmpclr() { GS.cmp = []; drawCmp(); },
  gcmpgo() {
    const [a, b] = GS.cmp.map(id => gfind('cortes', id)); if (!a || !b) return;
    const rows = [['Mantenimiento', 'nivel'], ['Frecuencia', 'frecuencia'], ['Cabello', 'cabello'], ['Rostros', 'rostro'], ['Cómo se hace', 'tecnica'], ['Qué pedir', 'pedir']];
    dopen(`<div class="gd-dlg"><h2>Comparar cortes</h2><div class="gd-cmpt"><div></div><div>${gimg(a)}<b>${esc(a.name)}</b></div><div>${gimg(b)}<b>${esc(b.name)}</b></div>${rows.map(([t, k]) => `<div class="gd-ct">${t}</div><div>${esc(a[k])}</div><div>${esc(b[k])}</div>`).join('')}</div><div class="row"><button class="btn" data-a="gwant" data-k="cortes" data-id="${esc(a.id)}">Quiero ${esc(a.name)}</button><button class="btn" data-a="gwant" data-k="cortes" data-id="${esc(b.id)}">Quiero ${esc(b.name)}</button><button class="btn ghost" data-a="close">Cerrar</button></div></div>`, 'gd');
  },
  gwant(d) {   // lleva a la reserva existente y deja el estilo en Comentarios (sin tocar la lógica de reserva)
    const it = gfind(d.k, d.id); if (!it) return;
    const line = 'Estilo que quiero: ' + it.name;
    const cur = B.f.notes || '';
    if (!cur.includes(line)) B.f.notes = (cur ? cur + '\n' : '') + line;
    dclose(); A.gbook(); toast('Elegí servicio, día y hora: te dejamos “' + it.name + '” en los comentarios.');
  },
  gbook() {
    const go = () => { const el = document.getElementById('reservar'); if (el) el.scrollIntoView({ behavior: 'smooth' }); };
    if (S.guide) { location.hash = '#/'; setTimeout(go, 250); } else go();
  }
});

loadPublic();


/* Menu movil (poste de barbero): se cierra al tocar fuera o con Esc */
(function () {
  const close = () => { const h = document.querySelector('header.bar.open'); if (!h) return; h.classList.remove('open'); const b = h.querySelector('.menu-btn'); if (b) { b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-label', 'Abrir menú'); } };
  document.addEventListener('click', e => { const h = document.querySelector('header.bar.open'); if (h && !h.contains(e.target)) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
})();
