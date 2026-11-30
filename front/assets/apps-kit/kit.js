/* O kit dos apps do LifeOS (docs/apps-vista.md): window.K, com os ícones e os formatadores, e o envio da altura ao app.
   A ponte injeta este arquivo (em linha, no <head>) em toda vista e todo widget de app, depois do script que define
   window.lifeos; sem dependências e sem nada de fora (a origem isolada não alcança rede nenhuma).
   O catálogo para o Claude: cofre-modelo/.claude/skills/criar-app/kit.md. */
(function () {
  'use strict';
  var W = typeof window !== 'undefined' ? window : null, D = typeof document !== 'undefined' ? document : null, R = D ? D.documentElement : null;
  var L = function () { return W.lifeos || {}; };

  // ---------------------------------------------------------------- trecho seguro: o que K.html não escapa
  function cru(s) { var o = new String(s == null ? '' : s); o.__k = true; return o; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function parte(v) {
    if (v == null || v === false) return '';
    if (Array.isArray(v)) return v.map(parte).join('');
    if (v && v.__k) return String(v);
    return esc(v);
  }
  /** Template seguro: K.html`<b>${texto}</b>` escapa cada valor; um K.html ou K.icone dentro entra como está; listas se juntam. */
  function html(partes) {
    var s = partes[0];
    for (var i = 1; i < arguments.length; i++) s += parte(arguments[i]) + partes[i];
    return cru(s);
  }

  // ---------------------------------------------------------------- ícones (viewBox 24, traço 1.9, cantos redondos)
  // Os do LifeOS (os mesmos de front/assets/icons.js, com os mesmos nomes: o `icone` do manifesto) e os do kit.
  var LIFEOS = {
    /* @lifeos-icones-inicio (copiados de front/assets/icons.js; tests/ponte/apps-kit.test.ts confere) */
    okc: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.2 9.5"/>',
    xc: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
    pontoc: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none"/>',
    giro: '<path d="M12 3a9 9 0 1 0 9 9" /><path d="M12 3a9 9 0 0 1 9 9" opacity=".25"/>',
    relc: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    parc: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
    sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
    inbox: '<path d="M3 13.5 5.5 5h13L21 13.5V19H3z"/><path d="M3 13.5h5.5a3.5 3.5 0 0 0 7 0H21"/>',
    fluxo: '<rect x="3" y="4" width="6" height="6" rx="1.5"/><rect x="15" y="14" width="6" height="6" rx="1.5"/><path d="M9 7h3.5a2.5 2.5 0 0 1 2.5 2.5V14M6 10v4.5A2.5 2.5 0 0 0 8.5 17H15"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    pausa: '<path d="M9 5v14M15 5v14"/>',
    repetir: '<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5"/>',
    pasta: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2.5h8.4A1.5 1.5 0 0 1 21 9v8.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/>',
    chevbaixo: '<path d="m6 9 6 6 6-6"/>',
    seta: '<path d="m9 6 6 6-6 6"/>',
    olho: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    cubo3: '<path d="M12 2.5 20.5 7v10L12 21.5 3.5 17V7z"/><path d="M3.5 7 12 11.5 20.5 7M12 11.5v10"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    calendar: '<rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
    calgrid: '<rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M7.5 13h1M11.5 13h1M15.5 13h1M7.5 16.5h1M11.5 16.5h1"/>',
    calcheck: '<rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M9 15l2 2 4-4.5"/>',
    calchat: '<rect x="3" y="4.5" width="14" height="13" rx="2"/><path d="M3 9h14M7 2.5v4M13 2.5v4M6.5 12.5h4M6.5 15h2"/><path d="M14 13h7v5.5h-2.5L16.5 21v-2.5H14Z"/>',
    check: '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="m8 12 3 3 5-6"/>',
    flame: '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.3 2.4-5.4 3.6-8.3.6 1.8 1.6 2.8 2.6 3.2.2-2.6 1.3-5 3-6.7.3 3 4.3 5.7 4.3 11.1C19 18.6 16 21 12 21Z"/>',
    wallet: '<path d="M4 7.5h14a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1V7.5Z"/><path d="M4 7.5 15 4v3.5"/><circle cx="16" cy="13.8" r="1"/>',
    dumbbell: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>',
    book: '<path d="M12 6.5c-2-1.5-5-2-8.5-1.5V19c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5c-3.5-.5-6.5 0-8.5 1.5Z"/><path d="M12 6.5v14"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20Z"/>',
    heartpulse: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20Z"/><path d="M6 12h3l1.5-2.5 2 4.5 1.5-2h4"/>',
    terminal: '<path d="m5 7 5 5-5 5M12 17h7"/>',
    rocket: '<path d="M14.5 4.5c2.5-1 4.5-1 5-.5s.5 2.5-.5 5l-6 6-4-4 5.5-6.5Z"/><path d="M9 11 5.5 10.5 3.5 13l4 1M13 15l.5 3.5L11 20.5l-1-4M6.5 17.5c-1 1-1.8 2.8-1.8 2.8s1.8-.8 2.8-1.8"/>',
    cart: '<path d="M3 4h2.5l2.2 10.5h10.6L20.5 7H6.5"/><circle cx="9" cy="19" r="1.3"/><circle cx="17" cy="19" r="1.3"/>',
    pill: '<rect x="2.8" y="8.2" width="18.4" height="7.6" rx="3.8" transform="rotate(-45 12 12)"/><path d="m8.8 8.8 6.4 6.4"/>',
    plane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2Z"/>',
    coffee: '<path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9Z"/><path d="M17 10.5h1.5a2.5 2.5 0 0 1 0 5H17M8 3v3M12 3v3"/>',
    sprout: '<path d="M12 21v-9M12 12c0-4 3-6.5 8-6.5 0 4.5-3 6.5-8 6.5ZM12 14c0-3-2.5-5-7-5 0 3.5 2.5 5 7 5Z"/>',
    bars: '<path d="M4 20h16M6.5 17v-3M10.5 17v-6M14.5 17V8M18.5 17V5"/>',
    users: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.6-3.3 3-5 6-5s5.4 1.7 6 5"/><path d="M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.8c1.8.6 3 2.2 3.5 4.7"/>',
    grad: '<path d="m2.5 9.5 9.5-5 9.5 5-9.5 5-9.5-5Z"/><path d="M6.5 11.6V16c1.5 1.5 3.5 2.3 5.5 2.3s4-.8 5.5-2.3v-4.4M21.5 9.5v5"/>',
    code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14"/>',
    box: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>',
    cpu: '<rect x="6" y="6" width="12" height="12" rx="1.5"/><rect x="9.5" y="9.5" width="5" height="5"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/>',
    playbox: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m10 9 5 3-5 3V9Z"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="9.5" r="1.6"/><path d="m21 16-5-5-9 9"/>',
    camera: '<path d="M4 8h3l1.8-2.5h6.4L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.4"/>',
    headphones: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>',
    cloud: '<path d="M7 18.5h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18.5Z"/>',
    layers: '<path d="m12 3 9 4.8-9 4.8-9-4.8L12 3Z"/><path d="m3 12 9 4.8 9-4.8M3 16.2 12 21l9-4.8"/>',
    shield: '<path d="M12 3 4.5 6v5.5c0 4.5 3.2 8 7.5 9.5 4.3-1.5 7.5-5 7.5-9.5V6L12 3Z"/><path d="m8.8 12 2.3 2.3 4.2-4.6"/>',
    zap: '<path d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12l1-8Z"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
    flag: '<path d="M5 21V4M5 4h11.5l-2 4 2 4H5"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.3 2.4 3.5 5.2 3.5 8.5s-1.2 6.1-3.5 8.5c-2.3-2.4-3.5-5.2-3.5-8.5S9.7 5.9 12 3.5Z"/>',
    pin: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15l1.5-2Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
    pencil: '<path d="M4 20l1-4.5L16 4.5a2.1 2.1 0 0 1 3 3L8 18.5 4 20Z"/><path d="m14.5 6 3.5 3.5"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.4"/>',
    refresh: '<path d="M20 12a8 8 0 0 1-14.3 4.9M4 12a8 8 0 0 1 14.3-4.9"/><path d="M18.5 3v4.2h-4.2M5.5 21v-4.2h4.2"/>',
    file: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8l-5-5Z"/><path d="M14 3v5h5M8.5 13h7M8.5 16.5h7"/>',
    fileup: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8l-5-5Z"/><path d="M14 3v5h5M12 18.5v-8M9 13.5l3-3 3 3"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>',
    lotus: '<path d="M12 19c-2.6-2-3.6-5.2-2.6-9 1.4.8 2.3 1.9 2.6 3.2.3-1.3 1.2-2.4 2.6-3.2 1 3.8 0 7-2.6 9Z"/><path d="M12 19c-4 0-7.2-1.8-9-4.6 2.7-.8 5.3-.4 7.3 1.2M12 19c4 0 7.2-1.8 9-4.6-2.7-.8-5.3-.4-7.3 1.2"/>',
    drop: '<path d="M12 3.5s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z"/>',
    bed: '<path d="M3 6v13M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="11.5" r="1.8"/>',
    sparkle: '<path d="M12 3c.5 4.5 2.5 6.5 9 9-6.5 2.5-8.5 4.5-9 9-.5-4.5-2.5-6.5-9-9 6.5-2.5 8.5-4.5 9-9Z"/>',
    send: '<path d="M21 3 3 10.5l7.5 3L13.5 21 21 3Z"/><path d="m10.5 13.5 4.5-4.5"/>',
    chevdown: '<path d="m6 9 6 6 6-6"/>',
    chevright: '<path d="m9 6 6 6-6 6"/>',
    arrowleft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    home: '<path d="M4 11 12 4l8 7v9h-5.5v-6h-5v6H4v-9Z"/>',
    laptop: '<rect x="5" y="5" width="14" height="10" rx="1.2"/><path d="M2.5 19h19l-1.5-4h-16L2.5 19Z"/>',
    branch: '<circle cx="6" cy="5.5" r="2"/><circle cx="18" cy="5.5" r="2"/><circle cx="12" cy="19" r="2"/><path d="M6 7.5V9a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V7.5M12 12v5"/>',
    database: '<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
    coins: '<ellipse cx="9.5" cy="6.5" rx="6" ry="2.6"/><path d="M3.5 6.5v8c0 1.4 2.7 2.6 6 2.6M15.5 6.5v3M3.5 10.5c0 1.4 2.7 2.6 6 2.6"/><ellipse cx="16" cy="13.5" rx="5" ry="2.2"/><path d="M11 13.5v5c0 1.2 2.2 2.2 5 2.2s5-1 5-2.2v-5"/>',
    trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    card: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3"/>',
    flask: '<path d="M9.5 3h5M10 3v6L4.5 19a1.3 1.3 0 0 0 1.1 2h12.8a1.3 1.3 0 0 0 1.1-2L14 9V3"/><path d="M7 15h10"/>',
    notebook: '<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M3 7h3M3 12h3M3 17h3M9.5 8h6M9.5 12h6M9.5 16h4"/>',
    chef: '<path d="M7 17.5h10v3H7zM7 17.5V13a4 4 0 0 1-1.5-7.5A4 4 0 0 1 12 3.5a4 4 0 0 1 6.5 2A4 4 0 0 1 17 13v4.5"/>',
    route: '<circle cx="6" cy="18.5" r="2.2"/><circle cx="18" cy="5.5" r="2.2"/><path d="M8.2 18.5H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.8"/>',
    user: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="10" r="3"/><path d="M6.5 18.2c1.2-2 3.2-3.2 5.5-3.2s4.3 1.2 5.5 3.2"/>',
    gear: '<path d="M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Z"/><path d="M10.3 3h3.4l.5 2.4 1.8.8 2-1.4 2.4 2.4-1.4 2 .8 1.8 2.4.5v3.4l-2.4.5-.8 1.8 1.4 2-2.4 2.4-2-1.4-1.8.8-.5 2.4h-3.4l-.5-2.4-1.8-.8-2 1.4-2.4-2.4 1.4-2-.8-1.8L3 13.7v-3.4l2.4-.5.8-1.8-1.4-2 2.4-2.4 2 1.4 1.8-.8.5-2.4Z"/>',
    play: '<path d="M8 5.5v13l10.5-6.5L8 5.5Z" fill="currentColor" stroke="none"/>',
    dots: '<path d="M5.5 12h.01M12 12h.01M18.5 12h.01" stroke-width="2.8"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    hex: '<path d="m12 2.8 8 4.6v9.2l-8 4.6-8-4.6V7.4l8-4.6Z"/>',
    cube: '<path d="m12 2.8 8 4.6v9.2l-8 4.6-8-4.6V7.4l8-4.6Z"/><path d="m4 7.4 8 4.6 8-4.6M12 12v9.2"/>',
    list: '<rect x="4" y="3.5" width="16" height="17" rx="1.5"/><path d="M8 8.5h8M8 12h8M8 15.5h5"/>',
    apps: '<rect x="3.5" y="4" width="7" height="7" rx="1"/><path d="M14 5h6.5M14 8.5h6.5M3.5 14.5h7M3.5 18h7"/><rect x="13.5" y="13" width="7" height="7" rx="1"/>',
    monitor: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4M7 8h6M7 11h4"/>',
    board: '<rect x="3.5" y="4" width="7" height="6" rx="1"/><rect x="13.5" y="4" width="7" height="10" rx="1"/><rect x="3.5" y="13" width="7" height="7" rx="1"/><rect x="13.5" y="17" width="7" height="3" rx="1"/>',
    hook: '<path d="M12 5.5v8.5a3.5 3.5 0 0 1-7 0v-1.5"/><circle cx="12" cy="3.8" r="1.3"/><path d="M16 9.5l2.5-1.5M16.5 13h3M16 16.5l2.5 1.5"/>',
    pctimg: '<rect x="3" y="4" width="18" height="13" rx="1.5"/><path d="M8 20h8M12 17v3M6.5 13.5l3.5-3.5 2.5 2.5 2-2 3 3"/>',
    doc: '<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M8.5 7.5h7M8.5 11h7M8.5 14.5h4"/>',
    dash: '<rect x="3" y="4" width="8" height="7" rx="1"/><rect x="13" y="4" width="8" height="4" rx="1"/><rect x="13" y="10" width="8" height="10" rx="1"/><rect x="3" y="13" width="8" height="7" rx="1"/>',
    shuffle: '<path d="M3 7h3.5c4.5 0 6.5 10 11 10H21M3 17h3.5c1.8 0 3-1.5 4.2-3.5M21 7h-3.5c-1.8 0-3 1.5-4.2 3.5M18.5 4.5 21 7l-2.5 2.5M18.5 14.5 21 17l-2.5 2.5"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
    wave: '<path d="M3 12h2M7 8v8M11 5v14M15 9v6M19 11v2M21 12h0"/>',
    at: '<circle cx="12" cy="12" r="3.5"/><path d="M15.5 12v1.5a2.5 2.5 0 0 0 5 0V12a8.5 8.5 0 1 0-3.3 6.7"/>',
    tag: '<path d="M3.5 12.5V4.5h8l9 9-8 8-9-9Z"/><circle cx="8" cy="9" r="1.4"/>',
    trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>',
    video: '<rect x="3" y="6.5" width="12.5" height="11" rx="2"/><path d="m15.5 10.5 5-3v9l-5-3"/>',
    link: '<path d="M10 13.5a4 4 0 0 0 5.7.3l3-3a4 4 0 0 0-5.7-5.7l-1.6 1.6"/><path d="M14 10.5a4 4 0 0 0-5.7-.3l-3 3a4 4 0 0 0 5.7 5.7l1.6-1.6"/>',
    pulso: '<path d="M3 12h4l2.5-6 4 12 2.5-6H21"/>',
    ajuda: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.9.8c0 1.7-2.5 2.1-2.5 3.7"/><path d="M12 17.2h.01" stroke-width="2.2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    arrowup: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    list2: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" stroke-width="1.8"/>',
    /* @lifeos-icones-fim */
  };
  // as partes dos ícones do clima têm classe: com { colorido: true }, o sol fica amarelo, a chuva azul, a nuvem cinza
  var NUVEM = '<path class="k-p-nuvem" d="M7 15a4 4 0 0 1-.4-7.98A5.5 5.5 0 0 1 17.2 7.9 3.6 3.6 0 0 1 16.5 15z"/>';
  var NUVEM_BAIXA = '<path class="k-p-nuvem" d="M9 20.5a3.6 3.6 0 0 1-.3-7.18A4.8 4.8 0 0 1 17.9 14.2a3.2 3.2 0 0 1-.9 6.3z"/>';
  var KIT = {
    // clima
    'sol': '<g class="k-p-sol"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></g>',
    'sol-nuvem': '<g class="k-p-sol"><path d="M5.4 11.2A3.4 3.4 0 1 1 11.6 8"/><path d="M8.4 2.4v1.4M3.1 4.1l1 1M2.2 8.6h1.4M12.7 4.1l-1 1"/></g>' + NUVEM_BAIXA,
    'nuvem': '<path class="k-p-nuvem" d="M7.5 19a4.5 4.5 0 0 1-.4-8.98A6 6 0 0 1 18.6 11.1 4 4 0 0 1 17.5 19z"/>',
    'nublado': '<path class="k-p-nuvem" d="M6.5 20.5a3.8 3.8 0 0 1-.35-7.58A5 5 0 0 1 15.8 13.9a3.3 3.3 0 0 1-.8 6.6z"/><path class="k-p-nuvem" d="M9.4 8.4A5 5 0 0 1 18.6 9.4a3.3 3.3 0 0 1 .6 6.3" opacity=".7"/>',
    'chuva': NUVEM + '<path class="k-p-agua" d="M8.5 17.5 7.3 20.5M12.5 17.5l-1.2 3M16.5 17.5l-1.2 3"/>',
    'garoa': NUVEM + '<path class="k-p-agua" d="M8 18.3l-.5 1.1M12 18.3l-.5 1.1M16 18.3l-.5 1.1M10 21l-.5 1.1M14 21l-.5 1.1"/>',
    'tempestade': NUVEM + '<path class="k-p-raio" d="M12.8 15.5 10.6 19h3l-2.2 3.5"/><path class="k-p-agua" d="M8 17.5l-.8 2M17 17.5l-.8 2"/>',
    'neve': NUVEM + '<path class="k-p-neve" d="M8 18.4v.01M12 18.4v.01M16 18.4v.01M10 21.4v.01M14 21.4v.01" stroke-width="2.6"/>',
    'neblina': '<path class="k-p-nuvem" d="M7 12a3.5 3.5 0 0 1-.3-6.98A4.8 4.8 0 0 1 16 5.8a3.1 3.1 0 0 1 1.6 6.2"/><path class="k-p-nuvem" d="M3 15.5h12M18 15.5h3M5 19h4M12 19h9"/>',
    'vento': '<path d="M3 8.5h10a2.5 2.5 0 1 0-2.5-2.5M3 12.5h15.5a2.5 2.5 0 1 1-2.5 2.5M3 16.5h7a2.5 2.5 0 1 1-2.5 2.5"/>',
    'umidade': '<path class="k-p-agua" d="M12 3.5s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/><path class="k-p-agua" d="M9.2 14.8a2.9 2.9 0 0 0 2.6 2.7"/>',
    'termometro': '<path d="M14 14.6V5a2 2 0 0 0-4 0v9.6a4 4 0 1 0 4 0z"/><path class="k-p-quente" d="M12 9.5v7.2"/>',
    'lua': '<path class="k-p-lua" d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    'lua-nuvem': '<path class="k-p-lua" d="M10.9 11.8A4.6 4.6 0 0 1 4.6 4.1a4.6 4.6 0 0 0 6.9 6.1"/>' + NUVEM_BAIXA,
    'nascer-do-sol': '<g class="k-p-sol"><path d="M7 18a5 5 0 0 1 10 0"/><path d="M5.6 13.6l-1.2-1.2M18.4 13.6l1.2-1.2M2.5 18h1.8M19.7 18h1.8M12 3v6M9.5 5.5 12 3l2.5 2.5"/></g><path d="M3 21h18"/>',
    'por-do-sol': '<g class="k-p-sol"><path d="M7 18a5 5 0 0 1 10 0"/><path d="M5.6 13.6l-1.2-1.2M18.4 13.6l1.2-1.2M2.5 18h1.8M19.7 18h1.8M12 3v6M9.5 6.5 12 9l2.5-2.5"/></g><path d="M3 21h18"/>',
    'guarda-chuva': '<path class="k-p-agua" d="M12 3.5a9 9 0 0 0-9 9h18a9 9 0 0 0-9-9z"/><path d="M12 12.5v6a2 2 0 0 1-4 0M12 2v1.5"/>',
    'uv': '<g class="k-p-sol"><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></g>',
    // gerais (nomes em português; vários são os do LifeOS com outro nome)
    'casa': '<path d="M4 11 12 4l8 7v9h-5.5v-6h-5v6H4v-9Z"/>',
    'livro': '<path d="M12 6.5c-2-1.5-5-2-8.5-1.5V19c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5c-3.5-.5-6.5 0-8.5 1.5Z"/><path d="M12 6.5v14"/>',
    'aviao': '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2Z"/>',
    'carro': '<path d="M5.5 17H4.5a1 1 0 0 1-1-1v-3.4l2-5.3A2 2 0 0 1 7.4 6h9.2a2 2 0 0 1 1.9 1.3l2 5.3V16a1 1 0 0 1-1 1h-1M3.5 12.5h17M9.5 17h5"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/>',
    'dinheiro': '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v.01M18 14.5v.01" stroke-width="2.6"/>',
    'carteira': '<path d="M4 7.5h14a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1V7.5Z"/><path d="M4 7.5 15 4v3.5"/><circle cx="16" cy="13.8" r="1"/>',
    'grafico': '<path d="M4 20h16M7 16.5V12M12 16.5V6.5M17 16.5V10"/>',
    'tendencia': '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    'coracao': '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20Z"/>',
    'haltere': '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>',
    'comida': '<path d="M7 3v6.5a2 2 0 0 0 2 2V21M11 3v6.5a2 2 0 0 1-2 2M9 3v5M17.5 21V3c-2 1.3-3.2 3.8-3.2 7v3.5h3.2"/>',
    'agua': '<path class="k-p-agua" d="M12 3.5s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z"/>',
    'sono': '<path class="k-p-lua" d="M15.5 14.5A6.5 6.5 0 1 1 7.6 5a5.2 5.2 0 0 0 7.9 9.5z"/><path d="M15 3.5h4l-4 4.5h4M19.5 10h2.5l-2.5 3h2.5"/>',
    'relogio': '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    'calendario': '<rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
    'check': '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.2 9.5"/>',
    'caixa-check': '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="m8 12 3 3 5-6"/>',
    'alerta': '<path d="M10.3 4.3 2.6 17.8A2 2 0 0 0 4.3 20.8h15.4a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4.2M12 17.2v.01" />',
    'info': '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.4"/>',
    'estrela': '<path d="M12 3.3l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.7l-5.3 2.8 1.1-5.9-4.3-4.1 5.9-.8z"/>',
    'estrela-cheia': '<path d="M12 3.3l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.7l-5.3 2.8 1.1-5.9-4.3-4.1 5.9-.8z" fill="currentColor"/>',
    'local': '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/>',
    'pessoa': '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20.5c1.3-3.6 4.1-5.5 7.5-5.5s6.2 1.9 7.5 5.5"/>',
    'presente': '<rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8S10.8 4 8.5 4a2 2 0 0 0 0 4M12 8s1.2-4 3.5-4a2 2 0 0 1 0 4"/>',
    'compras': '<path d="M3 4h2.5l2.2 10.5h10.6L20.5 7H6.5"/><circle cx="9" cy="19" r="1.3"/><circle cx="17" cy="19" r="1.3"/>',
    'sacola': '<path d="M5 8h14l-1 12.5H6z"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/>',
    'ferramenta': '<path d="M15.3 3.7a4.6 4.6 0 0 0-5.6 6l-6 6a1.9 1.9 0 0 0 2.7 2.7l6-6a4.6 4.6 0 0 0 6-5.6l-2.8 2.8-2.6-.4-.4-2.6z"/>',
    'planta': '<path d="M12 21v-9M12 12c0-4 3-6.5 8-6.5 0 4.5-3 6.5-8 6.5ZM12 14c0-3-2.5-5-7-5 0 3.5 2.5 5 7 5Z"/>',
    'pet': '<circle cx="6.5" cy="10" r="1.8"/><circle cx="10" cy="6" r="1.8"/><circle cx="14.5" cy="6" r="1.8"/><circle cx="18" cy="10" r="1.8"/><path d="M8.4 19.2c-1.9-.5-2.2-3-.6-4.7l2.4-2.5a2.5 2.5 0 0 1 3.6 0l2.4 2.5c1.6 1.7 1.3 4.2-.6 4.7-1.4.4-2.4-.5-3.6-.5s-2.2.9-3.6.5z"/>',
    'musica': '<path d="M9 18V5.5l11-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    'filme': '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7.5 4v16M16.5 4v16M3 8.5h4.5M3 12h4.5M3 15.5h4.5M16.5 8.5H21M16.5 12H21M16.5 15.5H21"/>',
    'jogo': '<path d="M7.5 8h9a4.5 4.5 0 0 1 4.4 5.5l-.8 3.6a2.4 2.4 0 0 1-4.1 1.1L14 16h-4l-2 2.2a2.4 2.4 0 0 1-4.1-1.1l-.8-3.6A4.5 4.5 0 0 1 7.5 8z"/><path d="M8 10.5v3M6.5 12h3M15.5 11.2v.01M17.5 13v.01" />',
    'trofeu': '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4.5M16 6h3a3 3 0 0 1-3 4.5M12 13v3.5M8.5 20.5h7M9.5 16.5h5v4h-5z"/>',
    'mais': '<path d="M12 5v14M5 12h14"/>',
    'menos': '<path d="M5 12h14"/>',
    'sobe': '<path d="M12 19V5M6 11l6-6 6 6"/>',
    'desce': '<path d="M12 5v14M6 13l6 6 6-6"/>',
    'seta': '<path d="m9 6 6 6-6 6"/>',
    'fechar': '<path d="M6 6l12 12M18 6 6 18"/>',
    'atualizar': '<path d="M20 12a8 8 0 0 1-14.3 4.9M4 12a8 8 0 0 1 14.3-4.9"/><path d="M18.5 3v4.2h-4.2M5.5 21v-4.2h4.2"/>',
    'nota': '<path d="M6 3h8.5L19 7.5V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5M8.5 12.5h7M8.5 16h5"/>',
    'pasta': '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2.5h8.4A1.5 1.5 0 0 1 21 9v8.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/>',
    'marcador': '<path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"/>',
    'brilho':'<path d="M12 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7Z"/><path d="M19 15.5c.25 1.8.9 2.5 2.5 2.75-1.6.25-2.25.95-2.5 2.75-.25-1.8-.9-2.5-2.5-2.75 1.6-.25 2.25-.95 2.5-2.75Z"/>',
    'raio': '<path d="M13 2.5 4.5 13.5H12L11 21.5 19.5 10.5H12z"/>',
    'alvo': '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
    'bandeira': '<path d="M5 21V4M5 4.5c4-2 7 2 14 0v9c-7 2-10-2-14 0"/>',
    'sino': '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    'olho': '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    'busca': '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    'lapis': '<path d="M15.5 4.5l4 4L8.5 19.5H4.5v-4z"/><path d="M13.5 6.5l4 4"/>',
    'cadeado': '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
    'escola': '<path d="M2.5 9 12 4.5 21.5 9 12 13.5z"/><path d="M6.5 11v5c1.6 1.5 3.4 2.2 5.5 2.2s3.9-.7 5.5-2.2v-5M21.5 9v5"/>',
    'remedio': '<rect x="3.2" y="8.6" width="17.6" height="6.8" rx="3.4" transform="rotate(-45 12 12)"/><path d="m9.6 9.6 4.8 4.8"/>',
    'mundo': '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z"/>',
    'cafe': '<path d="M4 8.5h12.5v5a5.5 5.5 0 0 1-5.5 5.5H9.5A5.5 5.5 0 0 1 4 13.5z"/><path d="M16.5 10H18a2.5 2.5 0 0 1 0 5h-1.5M8 2.5v3M12 2.5v3"/>',
    'bebe': '<circle cx="12" cy="12" r="8.5"/><path d="M9.5 10.5v.01M14.5 10.5v.01M9.5 14.5a3.5 3.5 0 0 0 5 0M10 3.8c0 1.5 1 2.5 2.5 2.2"/>',
  };
  // os nomes do LifeOS que o Claude talvez escreva em português, sem precisar decorar os dois
  var APELIDOS = { calendário: 'calendario', relógio: 'relogio', avião: 'aviao', coração: 'coracao', 'termômetro': 'termometro', troféu: 'trofeu', música: 'musica',
    'pôr-do-sol': 'por-do-sol', 'por-do-sol': 'por-do-sol', remédio: 'remedio', café: 'cafe', bebê: 'bebe', lápis: 'lapis', 'guarda chuva': 'guarda-chuva' };

  function desenho(nome) {
    var n = String(nome == null ? '' : nome).trim().toLowerCase();
    n = APELIDOS[n] || n;
    return Object.prototype.hasOwnProperty.call(KIT, n) ? KIT[n] : Object.prototype.hasOwnProperty.call(LIFEOS, n) ? LIFEOS[n] : null;
  }
  /** Um ícone de linha: K.icone('chuva', { tamanho: 48, classe: 'k-cor', colorido: true, titulo: 'Chuva' }). */
  function icone(nome, op) {
    op = op || {};
    var d = desenho(nome) || desenho('info');
    var t = op.tamanho ? ' width="' + Number(op.tamanho) + '" height="' + Number(op.tamanho) + '"' : ' width="1.15em" height="1.15em"';
    var cls = 'k-ic' + (op.colorido ? ' k-colorido' : '') + (op.classe ? ' ' + esc(op.classe) : '');
    var aria = op.titulo ? ' role="img" aria-label="' + esc(op.titulo) + '"' : ' aria-hidden="true"';
    var tit = op.titulo ? '<title>' + esc(op.titulo) + '</title>' : '';
    return cru('<svg class="' + cls + '" data-k-icone="' + esc(String(nome)) + '" viewBox="0 0 24 24"' + t + ' fill="none" stroke="currentColor" stroke-width="' + (op.traco || 1.9) + '" stroke-linecap="round" stroke-linejoin="round"' + aria + '>' + tit + d + '</svg>');
  }
  function icones() { return Object.keys(KIT).concat(Object.keys(LIFEOS).filter(function (k) { return !KIT[k]; })); }

  // ---------------------------------------------------------------- o clima: um código WMO (Open-Meteo) ou um texto → o nome do ícone
  var semAcento = function (s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
  function iconeDoClima(x, op) {
    var noite = !!(op && op.noite);
    if (typeof x === 'number' || /^\s*\d+\s*$/.test(String(x == null ? '' : x))) {
      var c = Number(x);
      if (c === 0) return noite ? 'lua' : 'sol';
      if (c === 1 || c === 2) return noite ? 'lua-nuvem' : 'sol-nuvem';
      if (c === 3) return 'nublado';
      if (c === 45 || c === 48) return 'neblina';
      if (c >= 51 && c <= 57) return 'garoa';
      if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return 'chuva';
      if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'neve';
      if (c >= 95) return 'tempestade';
      return 'nuvem';
    }
    var t = semAcento(x);
    if (!t) return 'nuvem';
    if (/tempest|trovo|raio|temporal/.test(t)) return 'tempestade';
    if (/neve|granizo|geada/.test(t)) return 'neve';
    if (/garoa|chuvisc|fraca/.test(t) && /chuv|garoa|chuvisc/.test(t)) return 'garoa';
    if (/chuv|pancada|aguaceiro/.test(t)) return 'chuva';
    if (/neblin|nevoa|nevoeiro|bruma|cerracao/.test(t)) return 'neblina';
    if (/parcial|poucas nuvens|algumas nuvens|sol entre|sol com nuvens|entre nuvens|predominio de sol/.test(t)) return noite ? 'lua-nuvem' : 'sol-nuvem';
    if (/nublad|encobert|nuvens|nuvem/.test(t)) return 'nublado';
    if (/vent/.test(t)) return 'vento';
    if (/sol|limpo|claro|ensolarad|aberto/.test(t)) return noite ? 'lua' : 'sol';
    return 'nuvem';
  }

  // ---------------------------------------------------------------- números
  function numero(v) {
    if (typeof v === 'number') return v;
    if (v == null || v === '') return NaN;
    var s = String(v).trim().replace(/\s/g, '');
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // 1.234,5
    else s = s.replace(',', '.');
    return Number(s);
  }
  function fmt(n, casas, minimo) {
    return n.toLocaleString('pt-BR', { minimumFractionDigits: minimo == null ? 0 : minimo, maximumFractionDigits: casas });
  }
  /** K.num(29.63, { casas: 1, unidade: '°C' }) → '29,6 °C'. Sem número: '—'. */
  function num(v, op) {
    op = op || {};
    var n = numero(v);
    if (!isFinite(n)) return op.vazio != null ? op.vazio : '—';
    var casas = op.casas == null ? 1 : op.casas;
    var s = fmt(Math.abs(n), casas, op.fixo ? casas : 0);
    if (s === fmt(0, casas, op.fixo ? casas : 0)) n = 0; // nada de "−0"
    s = (n < 0 ? '−' : op.sinal && n > 0 ? '+' : '') + s;
    if (op.unidade) s += (/^(°|%|º|′|″)$/.test(op.unidade) ? '' : ' ') + op.unidade;
    return s;
  }
  /** K.pct(62) → '62%' (o número já em %); K.pct(0.62, { fracao: true }) → '62%'. */
  function pct(v, op) {
    op = op || {};
    var n = numero(v);
    if (!isFinite(n)) return op.vazio != null ? op.vazio : '—';
    if (op.fracao) n *= 100;
    return num(n, { casas: op.casas == null ? 0 : op.casas, sinal: op.sinal }) + '%';
  }
  /** K.reais(1234.5) → 'R$ 1.234,50'; { centavos: false } → 'R$ 1.235'; { sinal: true } → '+R$ 10,00'. */
  function reais(v, op) {
    op = op || {};
    var n = numero(v);
    if (!isFinite(n)) return op.vazio != null ? op.vazio : '—';
    var c = op.centavos === false ? 0 : 2;
    return (n < 0 ? '−' : op.sinal && n > 0 ? '+' : '') + 'R$ ' + fmt(Math.abs(n), c, c);
  }
  /** K.plural(3, 'nota', 'notas') → '3 notas'. */
  function plural(n, um, muitos) { var x = numero(n); return num(x, { casas: 0 }) + ' ' + (Math.abs(x) === 1 ? um : (muitos || um + 's')); }

  // ---------------------------------------------------------------- datas (relativas ao lifeos.hoje, no fuso da ponte)
  var SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  var SEM_LONGO = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  var MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  var MES_LONGO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var fuso = function () { return L().fuso || 'America/Sao_Paulo'; };
  function partesNoFuso(ms) {
    try {
      var p = new Intl.DateTimeFormat('en-CA', { timeZone: fuso(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms));
      var o = {}; p.forEach(function (x) { o[x.type] = x.value; });
      return { dia: o.year + '-' + o.month + '-' + o.day, hora: (o.hour === '24' ? '00' : o.hour) + ':' + o.minute };
    } catch (e) {
      var d = new Date(ms), z = function (k) { return (k < 10 ? '0' : '') + k; };
      return { dia: d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()), hora: z(d.getHours()) + ':' + z(d.getMinutes()) };
    }
  }
  /** O dia ('AAAA-MM-DD') de um valor: 'AAAA-MM-DD', um ISO com hora, ms ou Date. */
  function diaDe(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return partesNoFuso(v.getTime()).dia;
    if (typeof v === 'number') return partesNoFuso(v).dia;
    var s = String(v).trim(), m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (m) return s;
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s); // 30/11/2026
    if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
    var t = Date.parse(s);
    return isFinite(t) ? partesNoFuso(t).dia : null;
  }
  function hoje() { return L().hoje || partesNoFuso(L().agora || Date.now()).dia; }
  function utc(dia) { var p = dia.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  /** Quantos dias de hoje até `v` (negativo: passado). */
  function dias(v) { var d = diaDe(v); return d ? Math.round((utc(d) - utc(hoje())) / 864e5) : NaN; }
  /**
   * K.data('2026-12-01') → 'Amanhã'; 'Hoje', 'Ontem'; senão 'ter, 1 dez' (com o ano se for outro).
   * { curta: true } → 'Hoje', 'Amanhã', 'ter' (até 6 dias) ou '1 dez' · { longa: true } → 'terça, 1 de dezembro'
   * { relativa: false } → nunca 'Hoje'/'Amanhã'.
   */
  function data(v, op) {
    op = op || {};
    var d = diaDe(v);
    if (!d) return op.vazio != null ? op.vazio : '—';
    var p = d.split('-'), dt = new Date(utc(d)), sem = dt.getUTCDay(), dia = +p[2], mes = +p[1] - 1, ano = +p[0];
    var k = dias(d), outroAno = ano !== +hoje().slice(0, 4);
    if (op.relativa !== false) {
      if (k === 0) return 'Hoje';
      if (k === 1) return 'Amanhã';
      if (k === -1) return 'Ontem';
    }
    if (op.longa) return SEM_LONGO[sem] + ', ' + dia + ' de ' + MES_LONGO[mes] + (outroAno ? ' de ' + ano : '');
    if (op.curta) return k > 1 && k <= 6 ? SEM[sem] : dia + ' ' + MES[mes] + (outroAno ? ' ' + ano : '');
    return SEM[sem] + ', ' + dia + ' ' + MES[mes] + (outroAno ? ' ' + ano : '');
  }
  /** K.diaMes('2026-12-01') → '1 dez' (com o ano se for outro). */
  function diaMes(v) { var d = diaDe(v); if (!d) return '—'; var p = d.split('-'); return +p[2] + ' ' + MES[+p[1] - 1] + (p[0] !== hoje().slice(0, 4) ? ' ' + p[0] : ''); }
  /** O dia da semana: K.semana('2026-12-01') → 'ter' ({ longa: true } → 'terça'). */
  function semana(v, op) { var d = diaDe(v); if (!d) return '—'; var s = new Date(utc(d)).getUTCDay(); return (op && op.longa ? SEM_LONGO : SEM)[s]; }
  /** K.hora('2026-11-30T14:30:00-03:00') → '14:30' (no fuso da ponte); '14:30' fica '14:30'. */
  function hora(v) {
    if (v == null || v === '') return '—';
    if (typeof v === 'string' && /^\d{1,2}:\d{2}(:\d{2})?$/.test(v.trim())) { var q = v.trim().split(':'); return ('0' + q[0]).slice(-2) + ':' + q[1]; }
    var t = typeof v === 'number' ? v : v instanceof Date ? v.getTime() : Date.parse(String(v));
    return isFinite(t) ? partesNoFuso(t).hora : '—';
  }
  /** K.ha('2026-11-30T08:00:00-03:00') → 'há 2 h' (pelo lifeos.agora). */
  function ha(v) {
    var t = typeof v === 'number' ? v : v instanceof Date ? v.getTime() : Date.parse(String(v));
    if (!isFinite(t)) return '—';
    var s = Math.round(((L().agora || Date.now()) - t) / 1000);
    if (s < 0) { var f = -s; return f < 3600 ? 'em ' + Math.max(1, Math.round(f / 60)) + ' min' : f < 86400 ? 'em ' + Math.round(f / 3600) + ' h' : data(t); }
    if (s < 60) return 'agora';
    if (s < 3600) return 'há ' + Math.round(s / 60) + ' min';
    if (s < 86400) return 'há ' + Math.round(s / 3600) + ' h';
    if (s < 2 * 86400) return 'ontem';
    if (s < 7 * 86400) return 'há ' + Math.round(s / 86400) + ' dias';
    return data(t);
  }

  // ---------------------------------------------------------------- uma curva pequena (temperatura do dia, gasto do mês)
  /** K.curva([19, 22, 27, 29, 24], { largura: 300, altura: 64, area: true, pontos: true }) → SVG (traço na cor --k-cor). */
  function curva(valores, op) {
    op = op || {};
    var vs = (valores || []).map(numero).filter(function (x) { return isFinite(x); });
    var w = op.largura || 300, h = op.altura || 64, m = 4;
    if (vs.length < 2) return cru('');
    var lo = op.min != null ? op.min : Math.min.apply(null, vs), hi = op.max != null ? op.max : Math.max.apply(null, vs);
    if (hi === lo) { hi += 1; lo -= 1; }
    var pts = vs.map(function (v, i) { return [m + (i * (w - 2 * m)) / (vs.length - 1), m + (1 - (v - lo) / (hi - lo)) * (h - 2 * m)]; });
    var dl = 'M' + pts.map(function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' L');
    var area = op.area ? '<path class="k-curva-area" d="' + dl + ' L' + pts[pts.length - 1][0].toFixed(1) + ' ' + h + ' L' + pts[0][0].toFixed(1) + ' ' + h + ' Z"/>' : '';
    var bol = op.pontos ? pts.map(function (p) { return '<circle class="k-curva-ponto" cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3"/>'; }).join('') : '';
    return cru('<svg class="k-curva' + (op.classe ? ' ' + esc(op.classe) : '') + '" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true">' + area + '<path class="k-curva-linha" d="' + dl + '"/>' + bol + '</svg>');
  }

  /** K.estrelas(4) → cinco estrelas, quatro cheias (de 0 a `de`, padrão 5), com o rótulo "4 de 5". */
  function estrelas(n, op) {
    var de = (op && op.de) || 5, v = Math.max(0, Math.min(de, Math.round(numero(n) || 0))), s = '';
    for (var i = 1; i <= de; i++) s += icone(i <= v ? 'estrela-cheia' : 'estrela', { classe: i <= v ? 'k-cor' : 'k-fraco' });
    return cru('<span class="k-estrelas k-atencao" role="img" aria-label="' + v + ' de ' + de + '">' + s + '</span>');
  }

  // ---------------------------------------------------------------- o app principal: só os desenhos
  // front/assets/icons.js importa este arquivo como módulo (document.currentScript é null), para o svg() do app conhecer
  // os ícones do kit (o `icone` de um manifesto pode ser `sol-nuvem`, `livro`…): uma fonte só dos desenhos. Lá não há
  // vista nem widget, então nada de K, de altura nem de ouvintes.
  if (!W || !D || D.currentScript === null) {
    (W || globalThis).__lifeosKitDesenhos = Object.freeze({ desenho: desenho, nomes: icones });
    return;
  }

  // ---------------------------------------------------------------- tema e cores
  function tema() { var t = R.getAttribute('data-tema'); return t === 'claro' || t === 'escuro' ? t : (W.matchMedia && W.matchMedia('(prefers-color-scheme: light)').matches ? 'claro' : 'escuro'); }
  /** O valor de uma variável do tema: K.cor('marca') → '#ff6a2b' (para um canvas). */
  function cor(nome) { return getComputedStyle(R).getPropertyValue('--' + String(nome).replace(/^--/, '')).trim(); }
  var ouvintesTema = [];
  function aoMudarTema(fn) { ouvintesTema.push(fn); return function () { ouvintesTema = ouvintesTema.filter(function (f) { return f !== fn; }); }; }
  // o script da ponte já troca o data-tema quando o app manda { tema }; o kit também (a vitrine não tem a ponte)
  W.addEventListener('message', function (e) {
    if (e.source !== W.parent || W.parent === W) return;
    var t = e.data && e.data.tema;
    if ((t === 'claro' || t === 'escuro') && R.getAttribute('data-tema') !== t) R.setAttribute('data-tema', t);
  });
  if (W.MutationObserver) new MutationObserver(function () { var t = tema(); ouvintesTema.forEach(function (f) { try { f(t); } catch (e) { /* ok */ } }); }).observe(R, { attributes: true, attributeFilter: ['data-tema'] });

  // ---------------------------------------------------------------- o widget: o tamanho na grade do Início
  var tela = L().tela || (/\/widget(\?|$)/.test(location.pathname) ? 'widget' : 'vista');
  R.setAttribute('data-k-tela', tela);
  var tam = L().tamanho || null;
  if (!tam && tela === 'widget') {
    try { var q = new URLSearchParams(location.search); tam = { largura: +q.get('largura') || 3, altura: +q.get('altura') || 3 }; } catch (e) { tam = { largura: 3, altura: 3 }; }
  }
  if (tam) R.setAttribute('data-k-tam', tam.altura <= 2 || tam.largura <= 2 ? 'p' : tam.largura >= 6 && tam.altura >= 4 ? 'g' : 'm');

  // ---------------------------------------------------------------- os pedidos ao app por atributo (sem escrever ouvinte)
  // <button data-k-rodar="/clima">, <a data-k-abrir="clima/2026-11-30.md">, <button data-k-ajustar="mostrar a semana inteira">
  function pedir(tipo, campo, valor) {
    var l = L();
    if (tipo === 'rodar' && typeof l.rodar === 'function') return l.rodar(valor);
    if (tipo === 'abrir' && typeof l.abrir === 'function') return l.abrir(valor);
    if (tipo === 'ajustar' && typeof l.ajustar === 'function') return l.ajustar(valor);
    var m = { lifeos: tipo }; m[campo] = valor;
    try { W.parent.postMessage(m, '*'); } catch (e) { /* sem app em volta */ }
  }
  D.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('[data-k-rodar],[data-k-abrir],[data-k-ajustar]') : null;
    if (!a) return;
    e.preventDefault();
    if (a.hasAttribute('data-k-rodar')) pedir('rodar', 'skill', a.getAttribute('data-k-rodar') || (L().app && L().app.skill) || '');
    else if (a.hasAttribute('data-k-abrir')) pedir('abrir', 'caminho', a.getAttribute('data-k-abrir'));
    else pedir('ajustar', 'texto', a.getAttribute('data-k-ajustar') || '');
  });
  D.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var a = e.target && e.target.closest ? e.target.closest('[data-k-rodar],[data-k-abrir],[data-k-ajustar]') : null;
    if (a && !/^(A|BUTTON)$/.test(a.tagName)) { e.preventDefault(); a.click(); }
  });

  // ---------------------------------------------------------------- a altura: a vista cresce no app sem barra de rolagem própria
  var ultima = 0, agendado = null, quando = 0;
  function medir() {
    var b = D.body;
    var h = Math.max(R.getBoundingClientRect().height, b ? b.getBoundingClientRect().height : 0, b ? b.scrollHeight : 0);
    return Math.ceil(h);
  }
  function enviar() {
    agendado = null; quando = Date.now();
    var px = medir();
    if (!px || Math.abs(px - ultima) < 1) return;
    ultima = px;
    try { if (W.parent !== W) W.parent.postMessage({ lifeos: 'altura', px: px }, '*'); } catch (e) { /* ok */ }
  }
  function altura() {
    if (tela === 'widget' || agendado) return;
    var espera = Math.max(0, 80 - (Date.now() - quando)); // no máximo uma mensagem a cada 80 ms
    agendado = setTimeout(function () { (W.requestAnimationFrame || setTimeout)(enviar); }, espera);
  }
  if (tela !== 'widget') {
    if (W.ResizeObserver) new ResizeObserver(altura).observe(R);
    D.addEventListener('DOMContentLoaded', function () { if (W.ResizeObserver && D.body) new ResizeObserver(altura).observe(D.body); altura(); });
    W.addEventListener('load', altura);
    if (D.fonts && D.fonts.ready) D.fonts.ready.then(altura);
  }

  W.K = Object.freeze({
    icone: icone, icones: icones, iconeDoClima: iconeDoClima,
    num: num, pct: pct, reais: reais, plural: plural, numero: numero,
    data: data, diaMes: diaMes, semana: semana, hora: hora, ha: ha, dias: dias, dia: diaDe, hoje: hoje,
    html: html, esc: esc, cru: cru, curva: curva, estrelas: estrelas,
    tema: tema, cor: cor, aoMudarTema: aoMudarTema,
    tela: tela, tamanho: tam, altura: enviar,
  });
})();
