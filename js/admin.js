import { sb, publicUrl, el, fmtDate, toast } from './lib.js';

const $ = (id) => document.getElementById(id);
const VIEWS = ['view-auth', 'view-newpass', 'view-claim', 'view-noaccess', 'view-dash'];
const data = { albums: [], photos: [], settings: null };
let authMode = 'login'; // 'login' | 'signup' | 'reset'
let recovering = false;

function show(view) {
  $('loading').hidden = true;
  for (const v of VIEWS) $(v).hidden = v !== view;
}

/* ================= Autenticación ================= */
sb.auth.onAuthStateChange((event, session) => {
  if (event === 'PASSWORD_RECOVERY') recovering = true;
  // No llamar a Supabase dentro del callback directamente (recomendación de supabase-js)
  setTimeout(() => route(session), 0);
});

async function route(session) {
  $('admin-user').hidden = !session;
  if (!session) { await showAuth(); return; }
  $('user-email').textContent = session.user.email;
  if (recovering) { show('view-newpass'); return; }
  const { data: isAdmin } = await sb.rpc('is_admin');
  if (isAdmin) { if ($('view-dash').hidden) await openDash(); return; }
  const { data: exists } = await sb.rpc('admin_exists');
  show(exists ? 'view-noaccess' : 'view-claim');
}

async function showAuth() {
  const { data: exists } = await sb.rpc('admin_exists');
  $('toggle-signup').hidden = !!exists;
  if (!exists && authMode === 'login') {
    $('auth-sub').textContent = 'Primera vez aquí: crea la cuenta del fotógrafo.';
  }
  setAuthMode(authMode);
  show('view-auth');
}

function setAuthMode(mode) {
  authMode = mode;
  const titles = { login: 'Iniciar sesión', signup: 'Crear cuenta', reset: 'Recuperar contraseña' };
  const buttons = { login: 'Entrar', signup: 'Crear cuenta', reset: 'Enviar enlace' };
  $('auth-title').textContent = titles[mode];
  $('auth-submit').textContent = buttons[mode];
  // Para entrar sirve el nombre de usuario; crear cuenta y recuperar contraseña necesitan el correo
  $('auth-email').type = mode === 'login' ? 'text' : 'email';
  $('auth-email-label').textContent = mode === 'login' ? 'Nombre o correo' : 'Correo';
  $('auth-pass-wrap').hidden = mode === 'reset';
  $('auth-pass').required = mode !== 'reset';
  $('auth-pass').autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
  $('toggle-signup').textContent = mode === 'signup' ? 'Ya tengo cuenta · Entrar' : '¿Primera vez? Crear cuenta';
  $('toggle-reset').textContent = mode === 'reset' ? 'Volver a iniciar sesión' : '¿Olvidaste tu contraseña?';
  $('auth-msg').hidden = true;
}

function authMsg(text, kind = 'info') {
  const m = $('auth-msg');
  m.textContent = text; m.className = `notice notice-${kind}`; m.hidden = false;
}

const AUTH_ERRORS = {
  'Invalid login credentials': 'Nombre, correo o contraseña incorrectos.',
  'Email not confirmed': 'Primero confirma tu correo con el enlace que te enviamos.',
  'User already registered': 'Ese correo ya tiene cuenta. Inicia sesión.',
};

async function signInWithName(username, password) {
  const { data: tokens, error } = await sb.functions.invoke('login-nombre', { body: { username, password } });
  if (!error) return sb.auth.setSession(tokens);
  const status = error.context?.status;
  const message = status === 429 ? 'Demasiados intentos. Espera 15 minutos o entra con tu correo.'
    : status === 401 || status === 400 ? 'Invalid login credentials'
    : 'No se pudo conectar. Intenta de nuevo o entra con tu correo.';
  return { error: { message } };
}

$('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('auth-email').value.trim();
  const password = $('auth-pass').value;
  const btn = $('auth-submit');
  btn.disabled = true;
  const redirect = location.origin + location.pathname;
  let res;
  if (authMode === 'login') res = email.includes('@')
    ? await sb.auth.signInWithPassword({ email, password })
    : await signInWithName(email, password);
  else if (authMode === 'signup') res = await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirect } });
  else res = await sb.auth.resetPasswordForEmail(email, { redirectTo: redirect });
  btn.disabled = false;
  if (res.error) { authMsg(AUTH_ERRORS[res.error.message] || res.error.message, 'err'); return; }
  if (authMode === 'signup' && !res.data.session) {
    setAuthMode('login');
    authMsg('¡Cuenta creada! Te enviamos un correo: abre el enlace para confirmarla y luego vuelve aquí a iniciar sesión.', 'ok');
  } else if (authMode === 'reset') {
    authMsg('Si el correo existe, te llegará un enlace para elegir una contraseña nueva.', 'ok');
  }
});

$('toggle-signup').addEventListener('click', () => setAuthMode(authMode === 'signup' ? 'login' : 'signup'));
$('toggle-reset').addEventListener('click', () => setAuthMode(authMode === 'reset' ? 'login' : 'reset'));
$('logout').addEventListener('click', async () => { await sb.auth.signOut(); location.reload(); });

$('newpass-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { error } = await sb.auth.updateUser({ password: $('newpass').value });
  if (error) { toast(error.message, 'err'); return; }
  toast('Contraseña actualizada');
  recovering = false;
  const { data: { session } } = await sb.auth.getSession();
  route(session);
});

$('claim').addEventListener('click', async () => {
  const { data: ok, error } = await sb.rpc('claim_admin');
  if (error || !ok) { toast('No se pudo activar: ya existe un administrador.', 'err'); show('view-noaccess'); return; }
  toast('¡Listo! Ya puedes subir tus fotos.');
  await openDash();
});

/* ================= Panel ================= */
async function openDash() {
  show('view-dash');
  await reloadData();
  selectTab('upload');
}

async function reloadData() {
  const [a, p, s] = await Promise.all([
    sb.from('albums').select('*').order('sort_order').order('created_at', { ascending: false }),
    sb.from('photos').select('*').order('sort_order').order('created_at', { ascending: false }),
    sb.from('site_settings').select('*').eq('id', 1).single(),
  ]);
  if (a.error || p.error || s.error) { toast('Error al cargar los datos', 'err'); return; }
  data.albums = a.data; data.photos = p.data; data.settings = s.data;
  window.SiteStyle?.applyAndRemember(s.data);
  renderAlbumSelects();
}

function albumOptions(selected, { includeNone = true, includeAll = false } = {}) {
  const opts = [];
  if (includeAll) opts.push(el('option', { value: '__all' }, 'Todas las fotos'));
  if (includeNone) opts.push(el('option', { value: '' }, includeAll ? 'Sin álbum' : '— Sin álbum —'));
  for (const a of data.albums) opts.push(el('option', { value: a.id, selected: a.id === selected }, a.title));
  return opts;
}

function renderAlbumSelects() {
  const up = $('up-album'); const prev = up.value;
  up.replaceChildren(...albumOptions(prev));
  const pf = $('photos-filter'); const prevF = pf.value || '__all';
  pf.replaceChildren(...albumOptions(null, { includeAll: true }));
  pf.value = [...pf.options].some((o) => o.value === prevF) ? prevF : '__all';
}

document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => selectTab(t.dataset.tab)));

function selectTab(name) {
  document.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
  document.querySelectorAll('.panel').forEach((p) => { p.hidden = p.id !== `tab-${name}`; });
  if (name === 'photos') renderPhotos();
  if (name === 'albums') renderAlbums();
  if (name === 'comments') loadComments();
  if (name === 'messages') loadMessages();
  if (name === 'profile') fillProfile();
}

/* ---------- Subir ---------- */
const dz = $('dropzone');
const input = $('file-input');
dz.addEventListener('click', () => input.click());
dz.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('over'); });
dz.addEventListener('dragleave', () => dz.classList.remove('over'));
dz.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('over'); handleFiles(e.dataTransfer.files); });
input.addEventListener('change', () => { handleFiles(input.files); input.value = ''; });

let queue = Promise.resolve();
function handleFiles(fileList) {
  const files = [...fileList].filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type));
  const skipped = fileList.length - files.length;
  if (skipped) toast(`${skipped} archivo(s) omitido(s): solo JPG, PNG o WebP`, 'err');
  const albumId = $('up-album').value || null;
  const featured = $('up-featured').checked;
  for (const file of files) {
    const bar = el('span', { class: 'bar' });
    const status = el('span', { class: 'muted small' }, 'En espera…');
    const item = el('li', { class: 'upload-item' },
      el('span', { class: 'up-name' }, file.name), status, el('span', { class: 'progress' }, bar));
    $('upload-list').prepend(item);
    // De una en una, para no saturar la memoria con archivos grandes
    queue = queue.then(() => uploadOne(file, { albumId, featured }, { item, status, bar }));
  }
}

let exifLib = null;
async function readExif(file) {
  try {
    if (!exifLib) {
      const mod = await import('https://cdn.jsdelivr.net/npm/exifr@7.1.3/dist/full.esm.mjs');
      exifLib = mod.parse ? mod : mod.default;
    }
    const x = await exifLib.parse(file, ['Make', 'Model', 'LensModel', 'FNumber', 'ExposureTime', 'ISO', 'FocalLength', 'DateTimeOriginal']);
    if (!x) return {};
    let camera = [x.Make, x.Model].filter(Boolean).join(' ').trim();
    if (x.Make && x.Model && x.Model.toLowerCase().startsWith(x.Make.split(' ')[0].toLowerCase())) camera = x.Model;
    const parts = [];
    if (x.FocalLength) parts.push(`${Math.round(x.FocalLength)}mm`);
    if (x.FNumber) parts.push(`f/${+x.FNumber.toFixed(1)}`);
    if (x.ExposureTime) parts.push(x.ExposureTime >= 1 ? `${+x.ExposureTime.toFixed(1)}s` : `1/${Math.round(1 / x.ExposureTime)}s`);
    if (x.ISO) parts.push(`ISO ${x.ISO}`);
    const d = x.DateTimeOriginal instanceof Date && !isNaN(x.DateTimeOriginal) ? x.DateTimeOriginal.toISOString() : null;
    return { camera: camera || null, lens: x.LensModel || null, exposure: parts.join(' · ') || null, taken_at: d };
  } catch (err) {
    console.warn('EXIF', err);
    return {};
  }
}

function resize(bitmap, max, quality) {
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, w, h);
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res({ blob: b, width: w, height: h }) : rej(new Error('No se pudo procesar la imagen'))), 'image/jpeg', quality));
}

const cleanName = (name) => name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().replace(/^(IMG|DSC|DSCF|_?MG|P\d{3})\s*\d+$/i, '').trim();

async function uploadOne(file, { albumId, featured }, ui) {
  const setStep = (text, pct) => { ui.status.textContent = text; ui.bar.style.width = `${pct}%`; };
  try {
    setStep('Leyendo datos de la cámara…', 10);
    const meta = await readExif(file);
    setStep('Optimizando…', 30);
    const bitmap = await createImageBitmap(file);
    const full = await resize(bitmap, 2560, 0.9);
    const thumb = await resize(bitmap, 900, 0.82);
    bitmap.close?.();

    const id = crypto.randomUUID();
    const path = `full/${id}.jpg`;
    const thumbPath = `thumb/${id}.jpg`;
    setStep('Subiendo…', 55);
    const opts = { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false };
    const u1 = await sb.storage.from('photos').upload(path, full.blob, opts);
    if (u1.error) throw u1.error;
    setStep('Subiendo miniatura…', 80);
    const u2 = await sb.storage.from('photos').upload(thumbPath, thumb.blob, opts);
    if (u2.error) throw u2.error;

    const { data: row, error } = await sb.from('photos').insert({
      album_id: albumId, featured, path, thumb_path: thumbPath,
      width: full.width, height: full.height,
      title: cleanName(file.name) || null, ...meta,
    }).select().single();
    if (error) { await sb.storage.from('photos').remove([path, thumbPath]); throw error; }

    data.photos.unshift(row);
    setStep('Publicada ✓', 100);
    ui.item.classList.add('done');
    ui.item.prepend(el('img', { src: publicUrl(thumbPath), alt: '' }));
  } catch (err) {
    console.error(err);
    setStep(`Error: ${err.message || err}`, 100);
    ui.item.classList.add('failed');
  }
}

/* ---------- Mis fotos ---------- */
$('photos-filter').addEventListener('change', renderPhotos);

function renderPhotos() {
  const f = $('photos-filter').value || '__all';
  const list = data.photos.filter((p) => f === '__all' || (f === '' ? !p.album_id : p.album_id === f));
  $('photos-count').textContent = `${list.length} ${list.length === 1 ? 'foto' : 'fotos'}`;
  const box = $('admin-photos');
  if (!list.length) { box.replaceChildren(el('p', { class: 'muted' }, 'No hay fotos aquí todavía. Súbelas en la pestaña "Subir fotos".')); return; }
  box.replaceChildren(...list.map(photoCard));
}

function photoCard(p) {
  const isHero = data.settings?.hero_photo_id === p.id;
  const title = el('input', { value: p.title || '', placeholder: 'Título', maxlength: '120' });
  const desc = el('textarea', { rows: '2', placeholder: 'Descripción (opcional)' }, p.description || '');
  const album = el('select', {}, ...albumOptions(p.album_id));
  album.value = p.album_id || '';
  const featured = el('input', { type: 'checkbox', checked: p.featured });

  const save = async () => {
    const patch = { title: title.value.trim() || null, description: desc.value.trim() || null, album_id: album.value || null, featured: featured.checked };
    const { error } = await sb.from('photos').update(patch).eq('id', p.id);
    if (error) { toast('No se pudo guardar', 'err'); return; }
    Object.assign(p, patch); toast('Foto guardada');
  };
  const setHero = async () => {
    const { error } = await sb.from('site_settings').update({ hero_photo_id: p.id, updated_at: new Date().toISOString() }).eq('id', 1);
    if (error) { toast('No se pudo cambiar la portada', 'err'); return; }
    data.settings.hero_photo_id = p.id; toast('Portada actualizada'); renderPhotos();
  };
  const remove = async () => {
    if (!confirm(`¿Eliminar "${p.title || 'esta foto'}"? También se borrarán sus comentarios y me gusta. No se puede deshacer.`)) return;
    const { error } = await sb.from('photos').delete().eq('id', p.id);
    if (error) { toast('No se pudo eliminar', 'err'); return; }
    await sb.storage.from('photos').remove([p.path, p.thumb_path]);
    data.photos = data.photos.filter((x) => x.id !== p.id);
    toast('Foto eliminada'); renderPhotos();
  };

  return el('article', { class: 'card photo-card' },
    el('div', { class: 'pc-img' },
      el('img', { src: publicUrl(p.thumb_path), alt: '', loading: 'lazy' }),
      isHero ? el('span', { class: 'badge' }, 'Portada') : null),
    el('div', { class: 'pc-body stack' },
      title, desc,
      el('div', { class: 'row' }, album, el('label', { class: 'check' }, featured, 'Destacada')),
      p.camera || p.exposure ? el('p', { class: 'muted small' }, [p.camera, p.lens, p.exposure].filter(Boolean).join(' · ')) : null,
      el('div', { class: 'row actions' },
        el('button', { class: 'btn btn-sm', onclick: save }, 'Guardar'),
        el('button', { class: 'btn-link', onclick: setHero, disabled: isHero }, isHero ? 'Es la portada' : 'Usar de portada'),
        el('button', { class: 'btn-link danger', onclick: remove }, 'Eliminar'))));
}

/* ---------- Álbumes ---------- */
$('album-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = $('album-title').value.trim();
  if (!title) return;
  const { data: row, error } = await sb.from('albums').insert({ title, title_en: $('album-title_en').value.trim() || null, description: $('album-desc').value.trim() || null }).select().single();
  if (error) { toast('No se pudo crear el álbum', 'err'); return; }
  data.albums.unshift(row);
  $('album-title').value = ''; $('album-title_en').value = ''; $('album-desc').value = '';
  renderAlbumSelects(); renderAlbums(); toast('Álbum creado');
});

function renderAlbums() {
  const box = $('admin-albums');
  if (!data.albums.length) { box.replaceChildren(el('p', { class: 'muted' }, 'Aún no hay álbumes. Crea uno para agrupar tus fotos (por ejemplo: Bodas, Retratos, Paisajes).')); return; }
  box.replaceChildren(...data.albums.map((a) => {
    const photos = data.photos.filter((p) => p.album_id === a.id);
    const title = el('input', { value: a.title, maxlength: '120', placeholder: 'Nombre (español)', 'aria-label': 'Nombre (español)' });
    const titleEn = el('input', { value: a.title_en || '', maxlength: '120', lang: 'en', placeholder: 'Nombre en inglés', 'aria-label': 'Nombre en inglés' });
    const desc = el('textarea', { rows: '2', placeholder: 'Descripción' }, a.description || '');
    const cover = el('select', {}, el('option', { value: '' }, 'Portada: primera foto'),
      ...photos.map((p) => el('option', { value: p.id, selected: p.id === a.cover_photo_id }, p.title || 'Sin título')));
    const coverPhoto = photos.find((p) => p.id === a.cover_photo_id) || photos[0];
    const save = async () => {
      const patch = { title: title.value.trim() || a.title, title_en: titleEn.value.trim() || null, description: desc.value.trim() || null, cover_photo_id: cover.value || null };
      const { error } = await sb.from('albums').update(patch).eq('id', a.id);
      if (error) { toast('No se pudo guardar', 'err'); return; }
      Object.assign(a, patch); renderAlbumSelects(); renderAlbums(); toast('Álbum guardado');
    };
    const remove = async () => {
      if (!confirm(`¿Eliminar el álbum "${a.title}"? Las fotos NO se borran, solo quedan sin álbum.`)) return;
      const { error } = await sb.from('albums').delete().eq('id', a.id);
      if (error) { toast('No se pudo eliminar', 'err'); return; }
      data.albums = data.albums.filter((x) => x.id !== a.id);
      data.photos.forEach((p) => { if (p.album_id === a.id) p.album_id = null; });
      renderAlbumSelects(); renderAlbums(); toast('Álbum eliminado');
    };
    return el('article', { class: 'card album-row' },
      el('div', { class: 'ar-img' }, coverPhoto ? el('img', { src: publicUrl(coverPhoto.thumb_path), alt: '' }) : el('span', { class: 'muted small' }, 'Sin fotos')),
      el('div', { class: 'stack' },
        title, titleEn, desc, cover,
        el('p', { class: 'muted small' }, `${photos.length} ${photos.length === 1 ? 'foto' : 'fotos'}`),
        el('div', { class: 'row actions' },
          el('button', { class: 'btn btn-sm', onclick: save }, 'Guardar'),
          el('button', { class: 'btn-link danger', onclick: remove }, 'Eliminar álbum'))));
  }));
}

/* ---------- Comentarios ---------- */
async function loadComments() {
  const box = $('admin-comments');
  box.replaceChildren(el('li', { class: 'muted' }, 'Cargando…'));
  const { data: rows, error } = await sb.from('comments')
    .select('id, author_name, body, created_at, photo_id, photos(title, thumb_path)')
    .order('created_at', { ascending: false }).limit(200);
  if (error) { box.replaceChildren(el('li', { class: 'muted' }, 'No se pudieron cargar.')); return; }
  if (!rows.length) { box.replaceChildren(el('li', { class: 'muted' }, 'Todavía no hay comentarios.')); return; }
  box.replaceChildren(...rows.map((c) => {
    const li = el('li', { class: 'card admin-comment' },
      c.photos ? el('a', { href: `index.html?foto=${c.photo_id}`, target: '_blank' }, el('img', { src: publicUrl(c.photos.thumb_path), alt: '' })) : null,
      el('div', { class: 'ac-body' },
        el('div', { class: 'comment-head' }, el('strong', {}, c.author_name),
          el('span', { class: 'muted small' }, `${fmtDate(c.created_at)} · en "${c.photos?.title || 'Sin título'}"`)),
        el('p', {}, c.body)),
      el('button', {
        class: 'btn-link danger', onclick: async () => {
          if (!confirm('¿Borrar este comentario?')) return;
          const { error: err } = await sb.from('comments').delete().eq('id', c.id);
          if (err) { toast('No se pudo borrar', 'err'); return; }
          li.remove(); toast('Comentario borrado');
        },
      }, 'Borrar'));
    return li;
  }));
}

/* ---------- Mensajes de contacto ---------- */
async function loadMessages() {
  const box = $('admin-messages');
  box.replaceChildren(el('li', { class: 'muted' }, 'Cargando…'));
  const { data: rows, error } = await sb.from('contact_messages')
    .select('id, name, phone, email, reason, body, lang, created_at')
    .order('created_at', { ascending: false }).limit(200);
  if (error) { box.replaceChildren(el('li', { class: 'muted' }, 'No se pudieron cargar.')); return; }
  if (!rows.length) { box.replaceChildren(el('li', { class: 'muted' }, 'Todavía no hay mensajes.')); return; }
  box.replaceChildren(...rows.map((m) => {
    const digits = (m.phone || '').replace(/\D/g, '');
    const reach = [
      m.email ? el('a', { href: `mailto:${m.email}` }, m.email) : null,
      m.phone ? el('span', {}, m.phone) : null,
      digits.length >= 6 ? el('a', { href: `https://wa.me/${digits}`, target: '_blank', rel: 'noopener' }, 'WhatsApp') : null,
    ].filter(Boolean).flatMap((n, i) => (i ? [' · ', n] : [n]));
    const li = el('li', { class: 'card admin-comment admin-message' },
      el('div', { class: 'ac-body' },
        el('div', { class: 'comment-head' }, el('strong', {}, m.name),
          el('span', { class: 'muted small' }, [fmtDate(m.created_at), m.reason, m.lang === 'en' ? 'en inglés' : null].filter(Boolean).join(' · '))),
        el('p', { class: 'small' }, ...reach),
        el('p', {}, m.body)),
      el('button', {
        class: 'btn-link danger', onclick: async () => {
          if (!confirm(`¿Borrar el mensaje de ${m.name}?`)) return;
          const { error: err } = await sb.from('contact_messages').delete().eq('id', m.id);
          if (err) { toast('No se pudo borrar', 'err'); return; }
          li.remove(); toast('Mensaje borrado');
        },
      }, 'Borrar'));
    return li;
  }));
}

/* ---------- Perfil ---------- */
const PF = ['name', 'tagline', 'tagline_en', 'location', 'about_title', 'about_title_en', 'bio', 'bio_en', 'email', 'whatsapp', 'instagram', 'facebook', 'tiktok', 'youtube', 'website'];
const SWATCHES = ['#c9a36a', '#d98b5f', '#c8584b', '#d4a5a5', '#8fb39a', '#7aa6c2', '#9a8fd1', '#e8e2d6'];
const Style = window.SiteStyle;

function fontOptions(keys) {
  return keys.map((k) => el('option', { value: k }, Style.FONTS[k].label));
}

function currentStyle() {
  return { heading_font: $('pf-heading_font').value, body_font: $('pf-body_font').value, accent_color: $('pf-accent_color').value };
}

function previewStyle() {
  Style.apply(currentStyle());
  $('sample-title').textContent = $('pf-name').value.trim() || 'Tu nombre';
  document.querySelectorAll('.swatch').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.color === $('pf-accent_color').value)));
}

function renderAboutPreview(path) {
  const box = $('about-preview');
  box.replaceChildren(path ? el('img', { src: publicUrl(path), alt: '' }) : el('span', { class: 'muted small' }, 'Sin foto'));
  $('about-remove').hidden = !path;
  $('about-pick').textContent = path ? 'Cambiar foto' : 'Elegir foto';
}

function fillProfile() {
  const st = data.settings || {};
  for (const k of PF) $(`pf-${k}`).value = st[k] || '';
  $('pf-show_hero_logo').checked = st.show_hero_logo !== false;
  $('pf-heading_font').replaceChildren(...fontOptions(Style.HEADING));
  $('pf-body_font').replaceChildren(...fontOptions(Style.BODY));
  $('pf-heading_font').value = st.heading_font || Style.DEFAULTS.heading_font;
  $('pf-body_font').value = st.body_font || Style.DEFAULTS.body_font;
  $('pf-accent_color').value = st.accent_color || Style.DEFAULTS.accent_color;
  $('swatches').replaceChildren(...SWATCHES.map((c) => el('button', {
    type: 'button', class: 'swatch', style: `background:${c}`, 'aria-label': `Color ${c}`, dataset: { color: c },
    onclick: () => { $('pf-accent_color').value = c; previewStyle(); },
  })));
  renderAboutPreview(st.about_photo_path);
  previewStyle();
}

['pf-heading_font', 'pf-body_font'].forEach((id) => $(id).addEventListener('change', previewStyle));
$('pf-accent_color').addEventListener('input', previewStyle);
$('pf-name').addEventListener('input', previewStyle);

$('profile-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const patch = Object.fromEntries(PF.map((k) => [k, $(`pf-${k}`).value.trim() || null]));
  patch.name = patch.name || 'Mi Fotografía';
  if (patch.website && !/^https?:\/\//i.test(patch.website)) patch.website = `https://${patch.website}`;
  Object.assign(patch, currentStyle(), { show_hero_logo: $('pf-show_hero_logo').checked, updated_at: new Date().toISOString() });
  const btn = e.submitter; if (btn) btn.disabled = true;
  const { error } = await sb.from('site_settings').update(patch).eq('id', 1);
  if (btn) btn.disabled = false;
  if (error) { toast('No se pudo guardar', 'err'); return; }
  Object.assign(data.settings, patch);
  Style.applyAndRemember(data.settings);
  toast('Perfil guardado');
});

// Foto fija de "Sobre mí": se guarda aparte del portafolio, en profile/
$('about-pick').addEventListener('click', () => $('about-file').click());
$('about-file').addEventListener('change', async () => {
  const file = $('about-file').files[0];
  $('about-file').value = '';
  if (!file) return;
  $('about-pick').disabled = true; $('about-pick').textContent = 'Subiendo…';
  try {
    const bitmap = await createImageBitmap(file);
    const img = await resize(bitmap, 1400, 0.88);
    bitmap.close?.();
    const path = `profile/${crypto.randomUUID()}.jpg`;
    const up = await sb.storage.from('photos').upload(path, img.blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
    if (up.error) throw up.error;
    const old = data.settings.about_photo_path;
    const { error } = await sb.from('site_settings').update({ about_photo_path: path, updated_at: new Date().toISOString() }).eq('id', 1);
    if (error) { await sb.storage.from('photos').remove([path]); throw error; }
    if (old) await sb.storage.from('photos').remove([old]);
    data.settings.about_photo_path = path;
    toast('Foto de "Sobre mí" actualizada');
  } catch (err) {
    console.error(err);
    toast('No se pudo subir la foto', 'err');
  }
  $('about-pick').disabled = false;
  renderAboutPreview(data.settings.about_photo_path);
});
$('about-remove').addEventListener('click', async () => {
  const old = data.settings.about_photo_path;
  if (!old || !confirm('¿Quitar la foto de "Sobre mí"? Se usará una foto destacada del portafolio.')) return;
  const { error } = await sb.from('site_settings').update({ about_photo_path: null, updated_at: new Date().toISOString() }).eq('id', 1);
  if (error) { toast('No se pudo quitar', 'err'); return; }
  await sb.storage.from('photos').remove([old]);
  data.settings.about_photo_path = null;
  renderAboutPreview(null);
  toast('Foto quitada');
});
