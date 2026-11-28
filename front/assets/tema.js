// O tema antes de pintar: o que você escolheu, senão o do sistema. É um <script src> síncrono no <head> (e não um
// script em linha) para a CSP do app não precisar de 'unsafe-inline' em script-src.
try {
  const t = localStorage.getItem('lifeos-tema');
  document.documentElement.dataset.tema = t || (matchMedia('(prefers-color-scheme: light)').matches ? 'claro' : 'escuro');
} catch { /* fica no escuro */ }
