import { sb, publicUrl, el, fmtDate, readStore, writeStore, toast } from './lib.js';

const $ = (id) => document.getElementById(id);

const state = {
  settings: null,
  albums: [],
  photos: [],
  filter: 'all',   // 'all' | 'featured' | <album id>
  visible: [],
  index: -1,
};

const liked = new Set(readStore('liked', []));
const visitorId = (() => {
  let id = readStore('visitor_id', null);
  if (!id) { id = crypto.randomUUID(); writeStore('visitor_id', id); }
  return id;
})();

/* ---------- Carga ---------- */
async function load() {
  const [s, a, p] = await Promise.all([
    sb.from('site_settings').select('*').eq('id', 1).single(),
    sb.from('albums').select('*').order('sort_order').order('created_at', { ascending: false }),
    sb.from('photos').select('*, likes(count), comments(count)')
      .order('sort_order').order('created_at', { ascending: false }),
  ]);
  $('grid').removeAttribute('aria-busy');
  if (s.error || a.error || p.error) {
    console.error(s.error || a.error || p.error);
    $('empty').textContent = 'No se pudieron cargar las fotos. Intenta recargar la página.';
    $('empty').hidden = false;
    return;
  }
  state.settings = s.data;
  state.albums = a.data;
  state.photos = p.data.map((ph) => ({
    ...ph,
    likeCount: ph.likes?.[0]?.count ?? 0,
    commentCount: ph.comments?.[0]?.count ?? 0,
  }));

  renderSettings();
  renderHero();
  renderFilters();
  renderGrid();
  renderAlbums();

  const fid = new URLSearchParams(location.search).get('foto');
  if (fid) openById(fid);
}

/* ---------- Perfil ---------- */
function renderSettings() {
  const s = state.settings;
  window.SiteStyle?.applyAndRemember(s);
  document.title = s.tagline ? `${s.name} · ${s.tagline}` : s.name;
  const aboutTitle = s.about_title?.trim() || 'Sobre mí';
  $('about-title').textContent = aboutTitle;
  $('nav-about').textContent = aboutTitle;
  document.querySelector('.hero-logo').hidden = s.show_hero_logo === false;
  renderAboutPhoto();
  $('brand').textContent = s.name;
  $('hero-name').textContent = s.name;
  $('hero-tagline').textContent = s.tagline || '';
  $('hero-location').textContent = s.location || '';
  $('footer-name').textContent = `© ${new Date().getFullYear()} ${s.name}`;

  const bio = $('bio');
  bio.replaceChildren(...(s.bio || '').split(/\n{2,}/).filter(Boolean).map((para) => el('p', {}, para)));

  const list = $('contact-list');
  list.replaceChildren(...contactItems(s).map(([label, text, href]) =>
    el('li', {}, el('span', { class: 'muted' }, label),
      href ? el('a', { href, target: href.startsWith('http') ? '_blank' : null, rel: 'noopener' }, text) : el('span', {}, text))));
  $('contacto').hidden = !list.children.length;
}

// Convierte "@usuario", "usuario" o un enlace completo en el nombre de usuario
function handleOf(value, domain) {
  return value.trim().replace(new RegExp(`^https?://(www\\.|m\\.)?${domain.replace('.', '\\.')}/`, 'i'), '')
    .replace(/^@/, '').replace(/[/?#].*$/, '');
}

function contactItems(s) {
  const items = [];
  if (s.email) items.push(['Correo', s.email, `mailto:${s.email}`]);
  if (s.whatsapp) {
    const digits = s.whatsapp.replace(/\D/g, '');
    if (digits.length >= 6) items.push(['WhatsApp', s.whatsapp, `https://wa.me/${digits}`]);
  }
  const social = [['instagram', 'Instagram', 'instagram.com', (h) => `https://instagram.com/${h}`, '@'],
    ['facebook', 'Facebook', 'facebook.com', (h) => `https://facebook.com/${h}`, ''],
    ['tiktok', 'TikTok', 'tiktok.com', (h) => `https://www.tiktok.com/@${h}`, '@'],
    ['youtube', 'YouTube', 'youtube.com', (h) => `https://www.youtube.com/@${h}`, '@']];
  for (const [key, label, domain, url, prefix] of social) {
    if (!s[key]) continue;
    const h = handleOf(s[key], domain).replace(/^@/, '');
    if (h) items.push([label, `${prefix}${h}`, url(encodeURIComponent(h))]);
  }
  if (s.website && /^https?:\/\//i.test(s.website)) {
    items.push(['Web', s.website.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''), s.website]);
  }
  if (s.location) items.push(['Ubicación', s.location, null]);
  return items;
}

function renderAboutPhoto() {
  const s = state.settings;
  const box = $('about-photo');
  // Si eligió una foto propia, queda fija. Si no, se usa una foto destacada del portafolio.
  let src = s.about_photo_path ? publicUrl(s.about_photo_path) : null;
  if (!src) {
    const hero = heroPhoto();
    const alt = state.photos.find((x) => x.featured && x.id !== hero?.id) || state.photos.find((x) => x.id !== hero?.id) || hero;
    if (alt) src = publicUrl(alt.thumb_path);
  }
  box.replaceChildren(...(src ? [el('img', { src, alt: s.about_photo_path ? s.name : '', loading: 'lazy', draggable: 'false' })] : []));
}

function heroPhoto() {
  const s = state.settings;
  return state.photos.find((p) => p.id === s.hero_photo_id)
    || state.photos.find((p) => p.featured)
    || state.photos[0];
}

function renderHero() {
  const p = heroPhoto();
  const hero = $('hero');
  if (!p) { hero.classList.add('hero-empty'); return; }
  const img = new Image();
  img.onload = () => { $('hero-img').style.backgroundImage = `url("${img.src}")`; hero.classList.add('loaded'); };
  img.src = publicUrl(p.path);

}

/* ---------- Filtros y galería ---------- */
function renderFilters() {
  const box = $('filters');
  const chips = [{ id: 'all', label: 'Todas' }];
  if (state.photos.some((p) => p.featured)) chips.push({ id: 'featured', label: 'Destacadas' });
  for (const a of state.albums) {
    if (state.photos.some((p) => p.album_id === a.id)) chips.push({ id: a.id, label: a.title });
  }
  box.replaceChildren(...chips.map((c) => el('button', {
    class: 'chip', role: 'tab', 'aria-selected': String(state.filter === c.id),
    onclick: () => setFilter(c.id),
  }, c.label)));
  box.hidden = chips.length < 2;
}

function setFilter(id) {
  state.filter = id;
  renderFilters();
  renderGrid();
}

function renderGrid() {
  const f = state.filter;
  state.visible = state.photos.filter((p) =>
    f === 'all' ? true : f === 'featured' ? p.featured : p.album_id === f);
  const grid = $('grid');
  grid.replaceChildren(...state.visible.map((p, i) => {
    const img = el('img', {
      src: publicUrl(p.thumb_path), alt: p.title || 'Fotografía', loading: 'lazy', decoding: 'async',
      width: p.width || null, height: p.height || null, draggable: 'false',
    });
    img.addEventListener('load', () => img.classList.add('in'));
    return el('button', { class: 'tile', onclick: () => openAt(i), 'aria-label': p.title || 'Ver foto' },
      img,
      el('span', { class: 'tile-meta' },
        el('span', { class: 'tile-title' }, p.title || ''),
        el('span', { class: 'tile-stats' }, `♥ ${p.likeCount}  ·  💬 ${p.commentCount}`)));
  }));
  $('empty').hidden = state.visible.length > 0;
}

function renderAlbums() {
  const withPhotos = state.albums
    .map((a) => ({ a, photos: state.photos.filter((p) => p.album_id === a.id) }))
    .filter((x) => x.photos.length);
  $('albumes').hidden = !withPhotos.length;
  $('nav-albums').hidden = !withPhotos.length;
  $('albums').replaceChildren(...withPhotos.map(({ a, photos }) => {
    const cover = photos.find((p) => p.id === a.cover_photo_id) || photos[0];
    return el('button', {
      class: 'album-card',
      onclick: () => { setFilter(a.id); $('trabajo').scrollIntoView({ behavior: 'smooth' }); },
    },
      el('img', { src: publicUrl(cover.thumb_path), alt: '', loading: 'lazy', draggable: 'false' }),
      el('span', { class: 'album-info' },
        el('span', { class: 'album-title' }, a.title),
        el('span', { class: 'muted' }, `${photos.length} ${photos.length === 1 ? 'foto' : 'fotos'}`)));
  }));
}

/* ---------- Visor ---------- */
function openById(id) {
  let i = state.visible.findIndex((p) => p.id === id);
  if (i < 0 && state.photos.some((p) => p.id === id)) {
    setFilter('all');
    i = state.visible.findIndex((p) => p.id === id);
  }
  if (i >= 0) openAt(i);
}

function openAt(i) {
  const n = state.visible.length;
  if (!n) return;
  state.index = (i + n) % n;
  const p = state.visible[state.index];
  const lb = $('lightbox');
  const img = $('lb-img');

  img.classList.remove('in');
  img.src = publicUrl(p.thumb_path);           // se ve al instante
  const full = new Image();
  full.onload = () => { if (state.visible[state.index]?.id === p.id) img.src = full.src; };
  full.src = publicUrl(p.path);
  img.onload = () => img.classList.add('in');
  img.alt = p.title || 'Fotografía';

  // precargar vecinas
  for (const d of [1, -1]) {
    const q = state.visible[(state.index + d + n) % n];
    if (q) new Image().src = publicUrl(q.path);
  }

  const album = state.albums.find((a) => a.id === p.album_id);
  $('lb-album').textContent = album ? album.title : '';
  $('lb-title').textContent = p.title || 'Sin título';
  $('lb-desc').textContent = p.description || '';

  const exif = $('lb-exif');
  exif.replaceChildren();
  const rows = [['Cámara', p.camera], ['Lente', p.lens], ['Ajustes', p.exposure], ['Fecha', fmtDate(p.taken_at)]];
  for (const [k, v] of rows) if (v) exif.append(el('dt', {}, k), el('dd', {}, v));

  renderLike(p);
  $('lb-prev').hidden = $('lb-next').hidden = n < 2;

  lb.hidden = false;
  document.body.classList.add('no-scroll');
  history.replaceState(null, '', `?foto=${p.id}`);
  loadComments(p);
}

function closeLightbox() {
  $('lightbox').hidden = true;
  document.body.classList.remove('no-scroll');
  history.replaceState(null, '', location.pathname);
  state.index = -1;
}

function renderLike(p) {
  const btn = $('lb-like');
  const on = liked.has(p.id);
  btn.classList.toggle('on', on);
  btn.setAttribute('aria-pressed', String(on));
  btn.setAttribute('aria-label', on ? 'Te gusta' : 'Me gusta');
  $('lb-like-count').textContent = p.likeCount;
}

async function like() {
  const p = state.visible[state.index];
  if (!p || liked.has(p.id)) return;
  liked.add(p.id); p.likeCount++; renderLike(p);
  const { error } = await sb.from('likes').insert({ photo_id: p.id, visitor_id: visitorId });
  if (error && error.code !== '23505') {
    liked.delete(p.id); p.likeCount--; renderLike(p);
    toast('No se pudo registrar el me gusta', 'err');
    return;
  }
  if (error) p.likeCount--; // ya estaba contado
  writeStore('liked', [...liked]);
  renderLike(p);
  renderGrid();
}

async function loadComments(p) {
  const list = $('lb-comment-list');
  list.replaceChildren(el('li', { class: 'muted' }, 'Cargando…'));
  const { data, error } = await sb.from('comments').select('id, author_name, body, created_at')
    .eq('photo_id', p.id).order('created_at');
  if (state.visible[state.index]?.id !== p.id) return;
  if (error) { list.replaceChildren(el('li', { class: 'muted' }, 'No se pudieron cargar los comentarios.')); return; }
  renderComments(data);
}

function renderComments(comments) {
  const list = $('lb-comment-list');
  $('lb-ccount').textContent = comments.length ? `(${comments.length})` : '';
  if (!comments.length) { list.replaceChildren(el('li', { class: 'muted' }, 'Sé el primero en comentar.')); return; }
  list.replaceChildren(...comments.map(commentItem));
}

function commentItem(c) {
  return el('li', { class: 'comment' },
    el('div', { class: 'comment-head' },
      el('strong', {}, c.author_name),
      el('span', { class: 'muted' }, fmtDate(c.created_at, { day: 'numeric', month: 'short', year: 'numeric' }))),
    el('p', {}, c.body));
}

async function submitComment(e) {
  e.preventDefault();
  const p = state.visible[state.index];
  const name = $('c-name').value.trim();
  const body = $('c-body').value.trim();
  if (!p || !name || !body) return;
  const btn = e.submitter || e.target.querySelector('button');
  btn.disabled = true;
  const { data, error } = await sb.from('comments')
    .insert({ photo_id: p.id, author_name: name, body })
    .select('id, author_name, body, created_at').single();
  btn.disabled = false;
  if (error) { toast('No se pudo publicar el comentario', 'err'); return; }
  writeStore('comment_name', name);
  $('c-body').value = '';
  p.commentCount++;
  const list = $('lb-comment-list');
  if (list.querySelector('.muted')) list.replaceChildren();
  list.append(commentItem(data));
  $('lb-ccount').textContent = `(${list.children.length})`;
  list.lastElementChild.scrollIntoView({ block: 'nearest' });
  renderGrid();
}

async function share() {
  const p = state.visible[state.index];
  const url = `${location.origin}${location.pathname}?foto=${p.id}`;
  try {
    if (navigator.share) await navigator.share({ title: p.title || state.settings.name, url });
    else { await navigator.clipboard.writeText(url); toast('Enlace copiado'); }
  } catch { /* cancelado */ }
}

/* ---------- Eventos ---------- */
$('lb-close').addEventListener('click', closeLightbox);
$('lb-prev').addEventListener('click', () => openAt(state.index - 1));
$('lb-next').addEventListener('click', () => openAt(state.index + 1));
$('lb-like').addEventListener('click', like);
$('lb-share').addEventListener('click', share);
$('comment-form').addEventListener('submit', submitComment);
$('lightbox').addEventListener('click', (e) => { if (e.target.classList.contains('lb-stage')) closeLightbox(); });
document.addEventListener('keydown', (e) => {
  if ($('lightbox').hidden || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
  if (e.key === 'Escape') closeLightbox();
  if (e.key === 'ArrowLeft') openAt(state.index - 1);
  if (e.key === 'ArrowRight') openAt(state.index + 1);
});
// deslizar en el celular
let touchX = null;
$('lb-img').addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
$('lb-img').addEventListener('touchend', (e) => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  if (Math.abs(dx) > 50) openAt(state.index + (dx < 0 ? 1 : -1));
  touchX = null;
});
// protección básica contra "guardar imagen"
document.addEventListener('contextmenu', (e) => { if (e.target.tagName === 'IMG') e.preventDefault(); });
window.addEventListener('scroll', () => $('header').classList.toggle('scrolled', scrollY > 40), { passive: true });

$('c-name').value = readStore('comment_name', '');
load();
