// Cidade-polo de cada DDD (latitude, longitude), para a distância até São José dos Campos.
// O DDD dá a região do telefone, não a cidade onde a pessoa mora: a distância é aproximada.
export const DDD_POLO: Record<number, [string, number, number]> = {
  11: ['sp', -23.55, -46.63],
  12: ['sp', -23.18, -45.88],
  13: ['sp', -23.96, -46.33],
  14: ['sp', -22.31, -49.06],
  15: ['sp', -23.50, -47.46],
  16: ['sp', -21.18, -47.81],
  17: ['sp', -20.82, -49.38],
  18: ['sp', -22.12, -51.39],
  19: ['sp', -22.91, -47.06],
  21: ['rj', -22.91, -43.17],
  22: ['rj', -21.75, -41.32],
  24: ['rj', -22.52, -44.10],
  27: ['es', -20.32, -40.34],
  28: ['es', -20.85, -41.11],
  31: ['mg', -19.92, -43.94],
  32: ['mg', -21.76, -43.35],
  33: ['mg', -18.85, -41.95],
  34: ['mg', -18.92, -48.28],
  35: ['mg', -22.23, -45.94],
  37: ['mg', -20.14, -44.88],
  38: ['mg', -16.73, -43.86],
  41: ['pr', -25.43, -49.27],
  42: ['pr', -25.09, -50.16],
  43: ['pr', -23.31, -51.16],
  44: ['pr', -23.42, -51.94],
  45: ['pr', -24.96, -53.46],
  46: ['pr', -26.23, -52.67],
  47: ['sc', -26.30, -48.85],
  48: ['sc', -27.59, -48.55],
  49: ['sc', -27.10, -52.62],
  51: ['rs', -30.03, -51.23],
  53: ['rs', -31.77, -52.34],
  54: ['rs', -29.17, -51.18],
  55: ['rs', -29.69, -53.81],
  61: ['df', -15.79, -47.88],
  62: ['go', -16.69, -49.26],
  63: ['to', -10.18, -48.33],
  64: ['go', -17.80, -50.93],
  65: ['mt', -15.60, -56.10],
  66: ['mt', -16.47, -54.64],
  67: ['ms', -20.47, -54.62],
  68: ['ac', -9.97, -67.81],
  69: ['ro', -8.76, -63.90],
  71: ['ba', -12.97, -38.51],
  73: ['ba', -14.79, -39.05],
  74: ['ba', -9.41, -40.50],
  75: ['ba', -12.27, -38.97],
  77: ['ba', -14.86, -40.84],
  79: ['se', -10.91, -37.07],
  81: ['pe', -8.05, -34.88],
  82: ['al', -9.67, -35.74],
  83: ['pb', -7.12, -34.86],
  84: ['rn', -5.79, -35.21],
  85: ['ce', -3.73, -38.52],
  86: ['pi', -5.09, -42.80],
  87: ['pe', -9.39, -40.50],
  88: ['ce', -7.21, -39.32],
  89: ['pi', -7.08, -41.47],
  91: ['pa', -1.46, -48.49],
  92: ['am', -3.12, -60.02],
  93: ['pa', -2.44, -54.71],
  94: ['pa', -5.37, -49.12],
  95: ['rr', 2.82, -60.67],
  96: ['ap', 0.03, -51.07],
  97: ['am', -4.09, -63.14],
  98: ['ma', -2.53, -44.30],
  99: ['ma', -5.52, -47.47],
};

/** "do Amazonas", "de Minas Gerais"… */
export const ESTADO_COM_PREPOSICAO: Record<string, string> = {
  ac: 'do Acre',
  al: 'de Alagoas',
  ap: 'do Amapá',
  am: 'do Amazonas',
  ba: 'da Bahia',
  ce: 'do Ceará',
  df: 'do Distrito Federal',
  es: 'do Espírito Santo',
  go: 'de Goiás',
  ma: 'do Maranhão',
  mt: 'do Mato Grosso',
  ms: 'do Mato Grosso do Sul',
  mg: 'de Minas Gerais',
  pa: 'do Pará',
  pb: 'da Paraíba',
  pr: 'do Paraná',
  pe: 'de Pernambuco',
  pi: 'do Piauí',
  rj: 'do Rio de Janeiro',
  rn: 'do Rio Grande do Norte',
  rs: 'do Rio Grande do Sul',
  ro: 'de Rondônia',
  rr: 'de Roraima',
  sc: 'de Santa Catarina',
  sp: 'de São Paulo',
  se: 'de Sergipe',
  to: 'do Tocantins',
};

export const ufDoDDD = (ddd: number | null | undefined) => (ddd && DDD_POLO[ddd] ? DDD_POLO[ddd][0] : null);

const SJC: [number, number] = [-23.18, -45.88];

/** DDD de um número brasileiro (com ou sem 55 na frente). */
export function dddDoTelefone(tel: string | null | undefined): number | null {
  let d = (tel ?? '').replace(/\D/g, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return null;
  const ddd = Number(d.slice(0, 2));
  return DDD_POLO[ddd] ? ddd : null;
}

/** Distância em linha reta (km) da cidade-polo do DDD até São José dos Campos. */
export function kmAteSJC(ddd: number): number {
  const polo = DDD_POLO[ddd];
  if (!polo) return 0;
  const a = [polo[1], polo[2]];
  const r = Math.PI / 180, dLat = (SJC[0] - a[0]) * r, dLon = (SJC[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(SJC[0] * r) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}
