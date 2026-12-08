export type ReciterId =
  | 'husary_muallim'
  | 'husary_murattal'
  | 'alafasy'
  | 'minshawi'
  | 'abdulbaset'
  | 'dosari'
  | 'sudais'
  | 'shuraim';

export interface ReciterInfo {
  id: ReciterId;
  qdcId: number;
  name: string;
  shortName: string;
  style: string;
  paceHint: string;
  bismillahMs: number;
  relativeSpeed: number;
  bundled: boolean;
}

export const DEFAULT_RECITER_ID: ReciterId = 'husary_muallim';

export const RECITERS: ReciterInfo[] = [
  {
    id: 'husary_muallim',
    qdcId: 12,
    name: 'Mahmoud Khalil Al-Husary (Muallim)',
    shortName: 'Al-Husary (Muallim)',
    style: 'Slow · Teaching',
    paceHint: 'Very clear Tajweed holds',
    bismillahMs: 4085,
    relativeSpeed: 1.0,
    bundled: true,
  },
  {
    id: 'husary_murattal',
    qdcId: 6,
    name: 'Mahmoud Khalil Al-Husary (Murattal)',
    shortName: 'Al-Husary',
    style: 'Classic Tajweed',
    paceHint: 'Measured · continuous flow',
    bismillahMs: 4250,
    relativeSpeed: 0.95,
    bundled: false,
  },
  {
    id: 'alafasy',
    qdcId: 7,
    name: 'Mishary Rashid Alafasy',
    shortName: 'Mishary Alafasy',
    style: 'Balanced · Murattal',
    paceHint: 'Smooth everyday pace',
    bismillahMs: 3900,
    relativeSpeed: 0.84,
    bundled: false,
  },
  {
    id: 'minshawi',
    qdcId: 9,
    name: 'Mohamed Siddiq Al-Minshawi',
    shortName: 'Al-Minshawi',
    style: 'Measured · Soulful',
    paceHint: 'Warm, deliberate Tajweed',
    bismillahMs: 3945,
    relativeSpeed: 0.86,
    bundled: false,
  },
  {
    id: 'abdulbaset',
    qdcId: 2,
    name: 'Abdul Basit Abdus Samad',
    shortName: 'Abdul Basit',
    style: 'Clear · Steady',
    paceHint: 'Crisp articulation',
    bismillahMs: 4325,
    relativeSpeed: 0.82,
    bundled: false,
  },
  {
    id: 'dosari',
    qdcId: 97,
    name: 'Yasser Al-Dosari',
    shortName: 'Yasser Al-Dosari',
    style: 'Moderate · Resonant',
    paceHint: 'Flowing Haram style',
    bismillahMs: 2983,
    relativeSpeed: 0.72,
    bundled: false,
  },
  {
    id: 'sudais',
    qdcId: 3,
    name: 'Abdur-Rahman as-Sudais',
    shortName: 'As-Sudais',
    style: 'Brisk · Haram',
    paceHint: 'Energetic, quicker flow',
    bismillahMs: 2725,
    relativeSpeed: 0.65,
    bundled: false,
  },
  {
    id: 'shuraim',
    qdcId: 10,
    name: 'Saud Al-Shuraim',
    shortName: 'Al-Shuraim',
    style: 'Fast · Hadr',
    paceHint: 'Brisk rhythmic pace',
    bismillahMs: 2551,
    relativeSpeed: 0.56,
    bundled: false,
  },
];

export function getReciterById(id: string | undefined): ReciterInfo {
  return RECITERS.find((r) => r.id === id) ?? RECITERS[0];
}
