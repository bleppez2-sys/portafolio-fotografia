// Formulario "Contactar": guarda el mensaje en Supabase (respaldo, se ve en el panel)
// y lo reenvía al correo de Claudio con FormSubmit.
import { sb } from './lib.js';
import { t, lang } from './i18n.js';
import { CONTACT_ENDPOINT } from '../config.js';

const $ = (id) => document.getElementById(id);
const dialog = $('contact-dialog');
const form = $('contact-form');
const done = $('contact-done');
const errorBox = $('contact-error');

// El motivo siempre se guarda y se envía en español, para que Claudio lo lea igual
// sin importar el idioma del visitante.
const REASON_ES = { photoshoot: 'Sesión de fotos', print: 'Comprar una foto', collab: 'Colaboración', other: 'Otro' };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function open() {
  form.hidden = false;
  done.hidden = true;
  showError('');
  if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
  document.body.classList.add('no-scroll');
  form.elements.name.focus();
}

function close() {
  if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open');
}

function showError(msg, field) {
  errorBox.textContent = msg;
  errorBox.hidden = !msg;
  if (field) field.focus();
}

function read() {
  const f = form.elements;
  const v = (name) => f[name].value.trim();
  return {
    name: v('name'), phone: v('phone'), email: v('email'), reason: f.reason.value, body: v('body'),
    trap: v('website'),
  };
}

function validate(m) {
  const f = form.elements;
  if (!m.name) return [t('needName'), f.name];
  if (!m.phone && !m.email) return [t('needReply'), f.phone];
  if (m.email && !EMAIL_RE.test(m.email)) return [t('badEmail'), f.email];
  if (!m.body) return [t('needMessage'), f.body];
  return null;
}

async function sendEmail(m) {
  const payload = {
    _subject: `Nuevo mensaje desde leppeph.com — ${REASON_ES[m.reason] || 'Contacto'}`,
    _template: 'table',
    _captcha: 'false',
    Nombre: m.name,
    'Teléfono': m.phone || '—',
    Motivo: REASON_ES[m.reason] || m.reason,
    Mensaje: m.body,
    Idioma: lang === 'es' ? 'Español' : 'Inglés',
  };
  // FormSubmit usa el campo "email" como dirección de respuesta: así Claudio puede contestar directo.
  if (m.email) payload.email = m.email;
  const res = await fetch(CONTACT_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || String(json.success) !== 'true') throw new Error(json.message || `HTTP ${res.status}`);
}

async function saveCopy(m) {
  const { error } = await sb.from('contact_messages').insert({
    name: m.name, phone: m.phone || null, email: m.email || null,
    reason: REASON_ES[m.reason] || m.reason, body: m.body, lang,
  });
  if (error) throw error;
}

async function submit(e) {
  e.preventDefault();
  const m = read();
  const problem = validate(m);
  if (problem) { showError(...problem); return; }
  showError('');

  const btn = form.querySelector('button[type="submit"]');
  btn.disabled = true;
  btn.textContent = t('sending');
  try {
    if (m.trap) return finish(); // un bot llenó el campo oculto: fingimos éxito y no enviamos nada
    // Se intentan las dos cosas; basta con que una funcione para que el mensaje no se pierda.
    const [mail, copy] = await Promise.allSettled([sendEmail(m), saveCopy(m)]);
    if (mail.status === 'rejected') console.warn('Correo no enviado:', mail.reason);
    if (copy.status === 'rejected') console.warn('Respaldo no guardado:', copy.reason);
    if (mail.status === 'rejected' && copy.status === 'rejected') { showError(t('sendError')); return; }
    finish();
  } finally {
    btn.disabled = false;
    btn.textContent = t('send');
  }
}

function finish() {
  form.reset();
  form.hidden = true;
  done.hidden = false;
  $('contact-done-close').focus();
}

$('contact-open').addEventListener('click', open);
$('contact-close').addEventListener('click', close);
$('contact-done-close').addEventListener('click', close);
dialog.addEventListener('close', () => document.body.classList.remove('no-scroll'));
// Clic fuera del recuadro cierra la ventana
dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
form.addEventListener('submit', submit);
