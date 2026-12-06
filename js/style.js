// Estilo personalizable del sitio (tipografías y color).
// Es un script clásico que se carga en <head> antes de pintar la página, y aplica el último
// estilo guardado en este navegador para evitar que la letra "salte" al cargar.
(function () {
  var FONTS = {
    cormorant:  { label: 'Elegante (Cormorant)',            family: "'Cormorant Garamond', Georgia, serif", gf: 'Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400', weight: 500, scale: 1 },
    special:    { label: 'Máquina de escribir antigua',     family: "'Special Elite', 'Courier New', monospace", gf: 'Special+Elite', weight: 400, scale: 0.74 },
    courier:    { label: 'Máquina de escribir limpia',      family: "'Courier Prime', 'Courier New', monospace", gf: 'Courier+Prime:ital,wght@0,400;0,700;1,400', weight: 400, scale: 0.76 },
    playfair:   { label: 'Clásica (Playfair Display)',      family: "'Playfair Display', Georgia, serif", gf: 'Playfair+Display:ital,wght@0,400;0,500;0,600;1,400', weight: 500, scale: 0.86 },
    montserrat: { label: 'Moderna (Montserrat)',            family: "'Montserrat', system-ui, sans-serif", gf: 'Montserrat:ital,wght@0,300;0,400;0,500;0,600;1,400', weight: 500, scale: 0.8 },
    caveat:     { label: 'Manuscrita (Caveat)',             family: "'Caveat', cursive", gf: 'Caveat:wght@400;500;600', weight: 500, scale: 1.12 },
    inter:      { label: 'Moderna simple (Inter)',          family: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif", gf: 'Inter:wght@300;400;500;600', weight: 400, scale: 0.8 },
    lora:       { label: 'Clásica de libro (Lora)',         family: "'Lora', Georgia, serif", gf: 'Lora:ital,wght@0,400;0,500;0,600;1,400', weight: 500, scale: 0.86 },
  };
  var HEADING = ['cormorant', 'special', 'courier', 'playfair', 'montserrat', 'caveat'];
  var BODY = ['inter', 'courier', 'lora', 'montserrat'];
  var DEFAULTS = { heading_font: 'cormorant', body_font: 'inter', accent_color: '#c9a36a' };

  function pick(key, list, fallback) { return list.indexOf(key) >= 0 ? key : fallback; }

  function textOn(hex) { // negro o blanco, lo que se lea mejor sobre el color de acento
    var n = parseInt(hex.slice(1), 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
    var lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    return lum > 0.55 ? '#17140f' : '#ffffff';
  }

  function apply(s) {
    s = s || {};
    var h = FONTS[pick(s.heading_font, HEADING, DEFAULTS.heading_font)];
    var b = FONTS[pick(s.body_font, BODY, DEFAULTS.body_font)];
    var accent = /^#[0-9a-f]{6}$/i.test(s.accent_color || '') ? s.accent_color : DEFAULTS.accent_color;
    var root = document.documentElement.style;
    root.setProperty('--serif', h.family);
    root.setProperty('--heading-weight', h.weight);
    root.setProperty('--heading-scale', h.scale);
    root.setProperty('--sans', b.family);
    root.setProperty('--accent', accent);
    root.setProperty('--on-accent', textOn(accent));

    var href = 'https://fonts.googleapis.com/css2?family=' + h.gf + (b.gf !== h.gf ? '&family=' + b.gf : '') + '&display=swap';
    var link = document.getElementById('font-link');
    if (link && link.getAttribute('href') !== href) link.setAttribute('href', href);
  }

  window.SiteStyle = {
    FONTS: FONTS, HEADING: HEADING, BODY: BODY, DEFAULTS: DEFAULTS,
    apply: apply,
    // Aplica y recuerda el estilo en este navegador para la próxima visita
    applyAndRemember: function (s) {
      apply(s);
      try { localStorage.setItem('site_style', JSON.stringify({ heading_font: s.heading_font, body_font: s.body_font, accent_color: s.accent_color })); } catch (e) { /* sin almacenamiento */ }
    },
  };

  try { var cached = JSON.parse(localStorage.getItem('site_style') || 'null'); if (cached) apply(cached); } catch (e) { /* nada guardado */ }
})();
