// Dados de exemplo dos apps Finanças e Treino. Hoje é quinta, 26 nov 2026. (Os do Diário, que é nativo, estão em dados/diario.js.)
// No produto real tudo isto são arquivos de texto da memória (financas/*.md, treino/*.md) lidos pelo servidor local.

// ------------------------------------------------------------------ datas
const SEM = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const dt = (iso) => new Date(iso + 'T12:00:00Z');
export const HOJE = '2026-11-26';
export const dataLonga = (iso) => { const d = dt(iso); return `${SEM[d.getUTCDay()]}, ${d.getUTCDate()} de ${MES[d.getUTCMonth()]}`; };
export const dataCurta = (iso) => { const d = dt(iso); return `${d.getUTCDate()} ${MES[d.getUTCMonth()].slice(0, 3)}`; };
export const diaSem = (iso) => SEM[dt(iso).getUTCDay()].slice(0, 3);
export const brl = (v, sinal = false) => (sinal && v > 0 ? '+' : v < 0 ? '−' : '') + 'R$ ' + Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const brl0 = (v) => 'R$ ' + Math.round(v).toLocaleString('pt-BR');

// ------------------------------------------------------------------ FINANÇAS (novembro de 2026, até 25/11: o extrato parou de sincronizar)
export const fin = {
  mes: 'novembro de 2026', orcamento: 9200, gastoOutubro: 6130, ultimaSinc: '25 nov, 08:12', lancamentosMes: 61,
  categorias: [ // [nome, gasto, orçamento]
    ['Moradia', 2206, 3000], ['Mercado', 1142, 1800], ['Restaurantes', 486, 500], ['Transporte', 412, 800], ['Saúde', 380, 700],
    ['Lazer', 328, 700], ['Educação', 290, 700], ['Outros', 246, 700], ['Assinaturas', 214, 300],
  ],
  semanas: [ // [rótulo, novembro, outubro]
    ['1–7', 2640, 2710], ['8–14', 1012, 1240], ['15–21', 1186, 1090], ['22–25', 866, 1090],
  ],
  contas: [
    { nome: 'Condomínio Ed. Aurora', valor: 742, vence: '30 nov', estado: 'aprovar', rota: 'aprovacoes/1044', nota: 'o Claude conferiu: igual a outubro' },
    { nome: 'Fatura do cartão', valor: 2318.4, vence: '5 dez', estado: 'aberta', nota: 'fecha em 28 nov' },
    { nome: 'Aluguel', valor: 1900, vence: '5 dez', estado: 'agendada', nota: 'débito automático' },
    { nome: 'Internet Fibra+', valor: 119.9, vence: '18 nov', estado: 'paga', nota: 'paga em 18 nov' },
    { nome: 'Energia elétrica', valor: 186.42, vence: '15 nov', estado: 'paga', nota: 'paga em 15 nov' },
  ],
  meta: { nome: 'Reserva da viagem a Lisboa', tem: 8400, alvo: 14000, quando: 'março de 2027', porMes: 1400 },
};
// [id, data, descrição, categoria | null, valor (negativo = saída), conta, sugestão do Claude?, porquê?]
const L = [
  [1, '25 nov', 'PIX recebido · Ana C.', null, 150, 'Conta ····4821', 'Reembolso', 'mesmo valor do presente que você comprou no dia 21'],
  [2, '25 nov', 'Padaria Estação', 'Restaurantes', -23.8, 'Cartão ····7730'],
  [3, '25 nov', 'Uber *Trip', 'Transporte', -31.9, 'Cartão ····7730'],
  [4, '24 nov', 'Mercado Bom Dia', 'Mercado', -214.37, 'Cartão ····7730'],
  [5, '24 nov', 'PAG*LIVRARIACULT', null, -89.9, 'Cartão ····7730', 'Educação', 'livraria; as 3 compras anteriores foram em Educação'],
  [6, '23 nov', 'Farmácia São João', 'Saúde', -64.2, 'Cartão ····7730'],
  [7, '23 nov', 'iFood *Cantina da Nonna', 'Restaurantes', -78, 'Cartão ····7730'],
  [8, '22 nov', 'Cinema Lumière', 'Lazer', -56, 'Cartão ····7730'],
  [9, '22 nov', 'Posto Avenida', 'Transporte', -180, 'Cartão ····7730'],
  [10, '21 nov', 'PIX enviado · João M.', null, -120, 'Conta ····4821', 'Lazer', 'na agenda: churrasco na casa do João no sábado'],
  [11, '20 nov', 'Spotify', 'Assinaturas', -21.9, 'Cartão ····7730'],
  [12, '20 nov', 'Mercado Bom Dia', 'Mercado', -163.55, 'Cartão ····7730'],
  [13, '19 nov', 'Academia Pulso', 'Saúde', -129.9, 'Conta ····4821'],
  [14, '18 nov', 'Internet Fibra+', 'Moradia', -119.9, 'Conta ····4821'],
  [15, '18 nov', 'Restaurante Tordesilhas', 'Restaurantes', -142, 'Cartão ····7730'],
  [16, '17 nov', 'MP*FEIRAORGANICA', null, -47, 'Cartão ····7730', 'Mercado', 'feira de domingo; mesmo recebedor de outubro'],
  [17, '16 nov', 'Curso de Inglês', 'Educação', -290, 'Conta ····4821'],
  [18, '15 nov', 'Energia elétrica', 'Moradia', -186.42, 'Conta ····4821'],
  [19, '15 nov', 'Netflix', 'Assinaturas', -44.9, 'Cartão ····7730'],
  [20, '14 nov', 'Uber *Trip', 'Transporte', -27.4, 'Cartão ····7730'],
  [21, '14 nov', 'Mercado Bom Dia', 'Mercado', -198.1, 'Cartão ····7730'],
];
export const lancamentos = L.map(([id, data, desc, cat, valor, conta, sug, porque]) => ({ id, data, desc, cat, valor, conta, sug: sug || null, porque: porque || '' }));

// ------------------------------------------------------------------ TREINO (semana de 23 a 29 nov)
export const treino = {
  semana: [ // dia, data, treino, detalhe, estado
    { d: 'seg', n: 23, nome: 'Força A', det: 'inferiores · 52 min', estado: 'feito' },
    { d: 'ter', n: 24, nome: 'Corrida leve', det: '5 km · 29:10', estado: 'feito' },
    { d: 'qua', n: 25, nome: 'Força B', det: 'superiores · 48 min', estado: 'feito' },
    { d: 'qui', n: 26, nome: 'Força C', det: 'corpo todo · reduzido', estado: 'hoje' },
    { d: 'sex', n: 27, nome: 'Mobilidade', det: '20 min + caminhada', estado: 'pendente' },
    { d: 'sáb', n: 28, nome: 'Corrida longa', det: '10 km', estado: 'pendente' },
    { d: 'dom', n: 29, nome: 'Descanso', det: '', estado: 'descanso' },
  ],
  hoje: [ // id, exercício, séries × reps, carga, o que era antes do ajuste, feito
    { id: 'agach', nome: 'Agachamento livre', serie: '3 × 8', carga: '60 kg', antes: '4 × 8', feito: true },
    { id: 'supino', nome: 'Supino reto', serie: '3 × 8', carga: '47,5 kg', antes: '', feito: true },
    { id: 'remada', nome: 'Remada curvada', serie: '3 × 10', carga: '40 kg', antes: '', feito: false },
    { id: 'terra', nome: 'Levantamento terra', serie: '2 × 5', carga: '80 kg', antes: '3 × 5', feito: false },
    { id: 'prancha', nome: 'Prancha', serie: '3 × 45 s', carga: 'peso do corpo', antes: '', feito: false },
    { id: 'mob', nome: 'Mobilidade de quadril', serie: '5 min', carga: '—', antes: '', feito: false },
  ],
  nota: 'Volume reduzido: você dormiu 5 h 40 na quarta e 6 h 05 na terça (meta: 7 h 30). Tirei uma série do agachamento e uma do terra; as cargas ficam iguais.',
  cargas: { // 8 semanas (kg)
    semanas: ['5 out', '12 out', '19 out', '26 out', '2 nov', '9 nov', '16 nov', '23 nov'],
    series: [
      { nome: 'Levantamento terra', cor: 'feito', v: [65, 67.5, 70, 70, 72.5, 75, 80, 80] },
      { nome: 'Agachamento', cor: 'marca', v: [50, 52.5, 52.5, 55, 55, 57.5, 60, 60] },
      { nome: 'Supino', cor: 'link', v: [40, 40, 42.5, 42.5, 45, 45, 45, 47.5] },
    ],
  },
  recordes: [
    { nome: 'Supino reto', val: '47,5 kg × 8', quando: 'qua, 25 nov', ic: 'dumbbell' },
    { nome: 'Corrida de 10 km', val: '56:40', quando: 'sáb, 21 nov', ic: 'route' },
    { nome: 'Levantamento terra', val: '80 kg × 5', quando: 'sex, 20 nov', ic: 'dumbbell' },
  ],
  sono: [ // últimos 7 dias: dia, horas, treinou
    ['sex', 6.8, true], ['sáb', 7.4, true], ['dom', 8 + 10 / 60, false], ['seg', 7 + 35 / 60, true], ['ter', 6 + 5 / 60, true], ['qua', 5 + 40 / 60, true], ['qui', 6.4, null],
  ],
  metaSono: 7.5,
  aneis: [ // os anéis de recuperação (3D)
    { id: 'recup', nome: 'Recuperação', valor: 0.64, cor: 'marca', txt: 'moderada: 2 noites curtas' },
    { id: 'sono', nome: 'Sono (7 dias)', valor: 0.72, cor: 'link', txt: '6 h 53 de média · meta 7 h 30' },
    { id: 'carga', nome: 'Carga da semana', valor: 0.5, cor: 'sucesso', txt: '3 de 6 sessões' },
  ],
};
// volume de treino: 52 semanas × 7 dias (seg..dom), 0..1 — mesmo formato de loja.habitos, para o Skyline
export const volume = Array.from({ length: 52 }, (_, s) => Array.from({ length: 7 }, (_, d) => {
  if (s === 51) return [0.72, 0.42, 0.68, 0.3, 0, 0, 0][d]; // esta semana: seg–qua feitos, hoje em andamento
  if (d === 6) return 0; // domingo é descanso
  if (d === 4 && s % 3 !== 0) return 0.18; // sexta: mobilidade
  const base = 0.3 + s / 110; // progressão ao longo do ano
  const onda = (Math.sin(s * 0.9 + d * 1.9) + 1) / 2;
  const ferias = (s >= 14 && s <= 15) || s === 33 ? 0.15 : 1; // duas pausas no ano
  const corrida = d === 5 ? 0.22 : 0;
  return Math.max(0, Math.min(1, (base + onda * 0.3 + corrida) * ferias - (d === 1 ? 0.18 : 0)));
}));
