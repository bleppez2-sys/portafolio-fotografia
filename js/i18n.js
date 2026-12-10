// Idiomas de la página pública. Inglés australiano es el principal; el visitante puede
// cambiar a español desde el pie de página y la elección queda guardada en su navegador.
import { readStore, writeStore } from './lib.js';

const STRINGS = {
  en: {
    htmlLang: 'en-AU',
    locale: 'en-AU',
    work: 'Work',
    albums: 'Albums',
    about: 'About me',
    contact: 'Contact',
    viewWork: 'View work',
    filterPhotos: 'Filter photos',
    all: 'All',
    featured: 'Featured',
    empty: 'No photos published yet.',
    loadError: "Couldn't load the photos. Please try reloading the page.",
    photo: 'Photo',
    photos: 'photos',
    photoOne: 'photo',
    viewPhoto: 'View photo',
    untitled: 'Untitled',
    close: 'Close',
    prev: 'Previous',
    next: 'Next',
    camera: 'Camera',
    lens: 'Lens',
    settings: 'Settings',
    date: 'Date',
    like: 'Like',
    liked: 'Liked',
    likeError: "Couldn't save your like",
    share: 'Share',
    linkCopied: 'Link copied',
    comments: 'Comments',
    loading: 'Loading…',
    commentsError: "Couldn't load the comments.",
    firstComment: 'Be the first to comment.',
    yourName: 'Your name',
    writeComment: 'Write a comment…',
    post: 'Post',
    commentError: "Couldn't post your comment",
    email: 'Email',
    website: 'Website',
    location: 'Location',
    signIn: 'Sign in',
    language: 'Language',
    contactBtn: 'Send me a message',
    contactTitle: 'Get in touch',
    contactIntro: "Tell me what you're after and I'll get back to you.",
    fName: 'Name',
    fPhone: 'Phone / WhatsApp',
    fEmail: 'Email',
    fReason: 'Reason',
    fMessage: 'Message',
    rPhotoshoot: 'Photoshoot',
    rPrint: 'Buy a print',
    rCollab: 'Collaboration',
    rOther: 'Other',
    send: 'Send',
    sending: 'Sending…',
    sentTitle: 'Thank you!',
    sent: "Your message has been sent. I'll be in touch soon.",
    sendError: "Couldn't send your message. Please try again in a moment.",
    needName: 'Please add your name.',
    needReply: 'Please leave a phone number or email so I can reply.',
    badEmail: "That email doesn't look right.",
    needMessage: 'Please write a message.',
  },
  es: {
    htmlLang: 'es',
    locale: 'es',
    work: 'Trabajo',
    albums: 'Álbumes',
    about: 'Sobre mí',
    contact: 'Contacto',
    viewWork: 'Ver trabajo',
    filterPhotos: 'Filtrar fotos',
    all: 'Todas',
    featured: 'Destacadas',
    empty: 'Todavía no hay fotos publicadas.',
    loadError: 'No se pudieron cargar las fotos. Intenta recargar la página.',
    photo: 'Foto',
    photos: 'fotos',
    photoOne: 'foto',
    viewPhoto: 'Ver foto',
    untitled: 'Sin título',
    close: 'Cerrar',
    prev: 'Anterior',
    next: 'Siguiente',
    camera: 'Cámara',
    lens: 'Lente',
    settings: 'Ajustes',
    date: 'Fecha',
    like: 'Me gusta',
    liked: 'Te gusta',
    likeError: 'No se pudo registrar el me gusta',
    share: 'Compartir',
    linkCopied: 'Enlace copiado',
    comments: 'Comentarios',
    loading: 'Cargando…',
    commentsError: 'No se pudieron cargar los comentarios.',
    firstComment: 'Sé el primero en comentar.',
    yourName: 'Tu nombre',
    writeComment: 'Escribe un comentario…',
    post: 'Publicar',
    commentError: 'No se pudo publicar el comentario',
    email: 'Correo',
    website: 'Web',
    location: 'Ubicación',
    signIn: 'Acceso',
    language: 'Idioma',
    contactBtn: 'Envíame un mensaje',
    contactTitle: 'Escríbeme',
    contactIntro: 'Cuéntame qué necesitas y te respondo.',
    fName: 'Nombre',
    fPhone: 'Teléfono / WhatsApp',
    fEmail: 'Correo',
    fReason: 'Motivo',
    fMessage: 'Mensaje',
    rPhotoshoot: 'Sesión de fotos',
    rPrint: 'Comprar una foto',
    rCollab: 'Colaboración',
    rOther: 'Otro',
    send: 'Enviar',
    sending: 'Enviando…',
    sentTitle: '¡Gracias!',
    sent: 'Tu mensaje fue enviado. Te responderé pronto.',
    sendError: 'No se pudo enviar el mensaje. Intenta de nuevo en un momento.',
    needName: 'Escribe tu nombre.',
    needReply: 'Deja un teléfono o correo para poder responderte.',
    badEmail: 'Ese correo no parece válido.',
    needMessage: 'Escribe un mensaje.',
  },
};

export const LANGS = ['en', 'es'];

function initialLang() {
  const fromUrl = new URLSearchParams(location.search).get('lang');
  if (LANGS.includes(fromUrl)) return fromUrl;
  const saved = readStore('lang', null);
  return LANGS.includes(saved) ? saved : 'en';
}

export let lang = initialLang();

export const t = (key) => STRINGS[lang][key] ?? STRINGS.en[key] ?? key;

// Texto escrito por el fotógrafo: usa la versión del idioma elegido y, si falta, la otra.
export function pick(obj, field) {
  if (!obj) return '';
  const en = obj[`${field}_en`]?.trim();
  const es = obj[field]?.trim();
  return (lang === 'en' ? en || es : es || en) || '';
}

// Aplica los textos fijos marcados en el HTML:
//   data-i18n="clave"            → textContent
//   data-i18n-attr="attr:clave"  → atributos (varios separados por ;)
export function applyStatic(root = document) {
  document.documentElement.lang = t('htmlLang');
  root.querySelectorAll('[data-i18n]').forEach((n) => { n.textContent = t(n.dataset.i18n); });
  root.querySelectorAll('[data-i18n-attr]').forEach((n) => {
    for (const pair of n.dataset.i18nAttr.split(';')) {
      const [attr, key] = pair.split(':').map((s) => s.trim());
      if (attr && key) n.setAttribute(attr, t(key));
    }
  });
  root.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
}

export function setLang(next) {
  if (!LANGS.includes(next) || next === lang) return false;
  lang = next;
  writeStore('lang', next);
  applyStatic();
  return true;
}
