/* Um window.lifeos falso para a vitrine do kit (na vista de verdade, quem injeta é a ponte; docs/apps-vista.md).
   Os pedidos (rodar, abrir, ajustar) ficam anotados em window.vitrinePedidos e aparecem num aviso. */
(function () {
  var q = new URLSearchParams(location.search);
  var tema = q.get('tema');
  if (tema === 'claro' || tema === 'escuro') document.documentElement.setAttribute('data-tema', tema);
  var hoje = q.get('hoje') || '2026-11-30';
  var base = Date.parse(hoje + 'T12:00:00Z');
  var dia = function (k) { return new Date(base + k * 864e5).toISOString().slice(0, 10); };
  var tempo = [
    ['Parcialmente nublado', 2, 29.6, 19.2, 20], ['Chuva forte à tarde', 63, 24.1, 18.4, 85], ['Garoa', 53, 22.3, 17.9, 55],
    ['Nublado', 3, 25.8, 18.1, 15], ['Ensolarado', 0, 31.2, 20.4, 0], ['Tempestade', 95, 27, 21, 90],
  ];
  var notas = tempo.map(function (t, k) {
    return { caminho: 'clima/' + dia(k) + '.md', fm: { data: dia(k), condicao: t[0], codigo: t[1], max: t[2], min: t[3], chuva_chance: t[4], umidade: 64, vento_kmh: 14, uv: 8, nascer: '05:12', por: '18:41' }, corpo: '' };
  });
  window.vitrinePedidos = [];
  function pedir(m) {
    window.vitrinePedidos.push(m);
    var t = document.querySelector('.vt-toast') || document.body.appendChild(document.createElement('div'));
    t.className = 'vt-toast';
    t.textContent = 'A vista pediu ao app: ' + JSON.stringify(m);
  }
  var api = {
    app: { slug: 'clima', nome: 'Clima', pasta: 'clima/', skill: '/clima', skills: ['/clima'], icone: 'sol', descricao: 'A previsão do tempo da semana.' },
    agora: Date.parse(hoje + 'T09:05:00-03:00'), hoje: hoje, fuso: 'America/Sao_Paulo', tela: 'vista', tamanho: null,
    notas: function (k) {
      var c = JSON.parse(JSON.stringify(notas));
      return Promise.resolve(k == null ? c : c.filter(function (n) { return n.caminho === k; })[0] || null);
    },
    rodar: function (s) { pedir({ lifeos: 'rodar', skill: String(s) }); },
    abrir: function (c) { pedir({ lifeos: 'abrir', caminho: String(c) }); },
    ajustar: function (t) { pedir({ lifeos: 'ajustar', texto: String(t || '') }); },
  };
  Object.defineProperty(window, 'lifeos', { value: Object.freeze(api), enumerable: true });
})();
