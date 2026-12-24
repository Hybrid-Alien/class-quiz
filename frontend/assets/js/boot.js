/* boot.js — runs first in <head>.
   Sets language / direction / dark-light mode / theme colour BEFORE the page paints,
   then loads Bootstrap (LTR or RTL), icons, our CSS and the shared scripts in order. */
(function () {
  var LS = window.localStorage, h = document.documentElement;
  var lang = LS.getItem('cqs_lang') ||
    ((navigator.language || 'en').toLowerCase().indexOf('ar') === 0 ? 'ar' : 'en'); // default: browser language
  var mode = LS.getItem('cqs_mode') || 'light';
  var color = LS.getItem('cqs_color') || '#3b2a57';

  /* Central place for names shown in the UI */
  window.CQS = {
    lang: lang, mode: mode, color: color,
    appName: 'Class Quiz System',
    university: { en: 'Elsewedy University', ar: 'جامعة السويدي' },
    logoLight: 'assets/img/logo-light.png',
    logoDark: 'assets/img/logo-dark.png'
  };

  h.lang = lang;
  h.dir = lang === 'ar' ? 'rtl' : 'ltr';
  h.setAttribute('data-bs-theme', mode);

  /* Apply the theme colour. In dark mode the picked colour is lifted toward white,
     so dark text on a filled button or badge keeps its contrast; --on-brand is the
     colour that goes on top of a fill in the current mode. */
  window.applyBrand = function (hex) {
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    var dark = h.getAttribute('data-bs-theme') === 'dark';
    var lift = function (v, t) { return Math.round(v + (255 - v) * t); };
    var dim = function (v) { return Math.round(v * 0.82); };
    var hx = function (x, y, z) {
      return '#' + [x, y, z].map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join('');
    };
    var R = dark ? lift(r, .42) : r, G = dark ? lift(g, .42) : g, B = dark ? lift(b, .42) : b;
    var main = hx(R, G, B);
    var alt = dark ? hx(lift(r, .58), lift(g, .58), lift(b, .58)) : hx(dim(r), dim(g), dim(b));
    var s = h.style, rgb = R + ',' + G + ',' + B;
    s.setProperty('--brand', main);
    s.setProperty('--brand-rgb', rgb);
    s.setProperty('--brand-dark', alt);
    s.setProperty('--on-brand', dark ? '#17161f' : '#ffffff');
    s.setProperty('--bs-primary', main);
    s.setProperty('--bs-primary-rgb', rgb);
    s.setProperty('--bs-link-color', main);
    s.setProperty('--bs-link-color-rgb', rgb);
    s.setProperty('--bs-link-hover-color', alt);
  };
  window.applyBrand(color);

  h.style.backgroundColor = mode === 'dark' ? '#121118' : '#f4f2ee';
  document.write('<link rel="icon" href="data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="' + color + '"/><text x="16" y="23" font-size="18" font-weight="bold" text-anchor="middle" fill="#fff">Q</text></svg>') + '">');
  var v = 'assets/vendor/';
  [
    v + 'bootstrap/bootstrap' + (lang === 'ar' ? '.rtl' : '') + '.min.css',
    v + 'icons/bootstrap-icons.min.css',
    'assets/css/tokens.css',
    'assets/css/base.css',
    'assets/css/layout.css',
    'assets/css/components.css',
    'assets/css/pages.css'
  ].forEach(function (u) { document.write('<link rel="stylesheet" href="' + u + '">'); });

  [
    v + 'bootstrap/bootstrap.bundle.min.js',
    'assets/js/api.js',
    'assets/js/core.js'
  ].forEach(function (u) { document.write('<script src="' + u + '"><\/script>'); });
})();
