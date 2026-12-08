import type { TajweedColorKey } from '../types/quran';

export interface TajweedColorControl {
  key: TajweedColorKey;
  label: string;
  arabicName: string;
  cssVar: string;
  defaultLight: string;
  defaultDark: string;
}

export const TAJWEED_COLOR_CONTROLS: TajweedColorControl[] = [
  {
    key: 'takhfeem',
    label: 'Tafkheem',
    arabicName: 'تفخيم',
    cssVar: '--tajweed-takhfeem',
    defaultLight: '#2a6fb0',
    defaultDark: '#5fa8e0',
  },
  {
    key: 'ghunnah',
    label: 'Ghunnah & Idgham',
    arabicName: 'غنّة',
    cssVar: '--tajweed-ghunnah',
    defaultLight: '#2e7d4f',
    defaultDark: '#5fbf8a',
  },
  {
    key: 'ikhfa',
    label: 'Ikhfa',
    arabicName: 'إخفاء',
    cssVar: '--tajweed-ikhfa',
    defaultLight: '#c7860b',
    defaultDark: '#e0a93b',
  },
  {
    key: 'iqlab',
    label: 'Iqlab',
    arabicName: 'إقلاب',
    cssVar: '--tajweed-iqlab',
    defaultLight: '#0097a7',
    defaultDark: '#26c6da',
  },
  {
    key: 'qalaqah',
    label: 'Qalqalah',
    arabicName: 'قلقلة',
    cssVar: '--tajweed-qalqalah',
    defaultLight: '#6d28d9',
    defaultDark: '#a78bfa',
  },
  {
    key: 'madda_permissible',
    label: 'Madd Jaaiz / Munfasil',
    arabicName: 'مدّ جائز',
    cssVar: '--tajweed-madd-permissible',
    defaultLight: '#e67e00',
    defaultDark: '#fb923c',
  },
  {
    key: 'madda_obligatory',
    label: 'Madd Muttasil',
    arabicName: 'مدّ متّصل',
    cssVar: '--tajweed-madd-obligatory',
    defaultLight: '#d32f2f',
    defaultDark: '#f87171',
  },
  {
    key: 'madda_necessary',
    label: 'Madd Lazim',
    arabicName: 'مدّ لازم',
    cssVar: '--tajweed-madd-necessary',
    defaultLight: '#8e24aa',
    defaultDark: '#c084fc',
  },
  {
    key: 'silent',
    label: 'Silent Letters',
    arabicName: 'حروف صامتة',
    cssVar: '--tajweed-silent',
    defaultLight: '#8c7b72',
    defaultDark: '#8d827a',
  },
];

export interface TajweedColorPreset {
  id: string;
  label: string;
  colors: Partial<Record<TajweedColorKey, string>>;
}

export const TAJWEED_COLOR_PRESETS: TajweedColorPreset[] = [
  {
    id: 'default',
    label: 'Default',
    colors: {},
  },
  {
    id: 'classic',
    label: 'Classic Mushaf',
    colors: {
      takhfeem: '#1d4ed8',
      ghunnah: '#15803d',
      ikhfa: '#d97706',
      iqlab: '#0891b2',
      qalaqah: '#0284c7',
      madda_permissible: '#ea580c',
      madda_obligatory: '#dc2626',
      madda_necessary: '#7e22ce',
      silent: '#78716c',
    },
  },
  {
    id: 'high_contrast',
    label: 'High Contrast',
    colors: {
      takhfeem: '#38bdf8',
      ghunnah: '#4ade80',
      ikhfa: '#facc15',
      iqlab: '#22d3ee',
      qalaqah: '#c084fc',
      madda_permissible: '#fb923c',
      madda_obligatory: '#f43f5e',
      madda_necessary: '#e879f9',
      silent: '#a8a29e',
    },
  },
];

export interface TajweedRuleInfo {
  key: string;
  label: string;
  arabicName: string;
  countsHint: string;
  colorVar: string;
  badgeBg: string;
  tipRo: string;
  gestureHint?: string;
}

export const TAJWEED_RULES: Record<string, TajweedRuleInfo> = {
  iqlab: {
    key: 'iqlab',
    label: 'Iqlab',
    arabicName: 'إقلاب',
    countsHint: '2 counts (Meem sound)',
    colorVar: 'var(--tajweed-iqlab)',
    badgeBg: 'color-mix(in srgb, var(--tajweed-iqlab) 14%, transparent)',
    tipRo:
      'Noon Sakin ya Tanween ke baad "ب" aaye to Noon ko chhote Meem (م) mein badal kar honton ko halka sa milakar 2 harakaat ghunnah karein.',
    gestureHint:
      'Iqlab word par honton ko narmi se milakar Meem (م) ki awaaz ke saath 2 counts ghunnah par thehrein.',
  },
  madda_necessary: {
    key: 'madda_necessary',
    label: 'Madd Lazim',
    arabicName: 'مدّ لازم',
    countsHint: '6 counts (Hold steady)',
    colorVar: 'var(--tajweed-madd-necessary)',
    badgeBg: 'color-mix(in srgb, var(--tajweed-madd-necessary) 14%, transparent)',
    tipRo:
      'Zaroori lamba Madd—is harf ko pooray 6 harakaat tak bina jhatke ke khench kar padhein.',
  },
  madda_obligatory_mottasel: {
    key: 'madda_obligatory_mottasel',
    label: 'Madd Muttasil',
    arabicName: 'مدّ متّصل',
    countsHint: '4–5 counts',
    colorVar: 'var(--tajweed-madd-obligatory)',
    badgeBg: 'color-mix(in srgb, var(--tajweed-madd-obligatory) 14%, transparent)',
    tipRo:
      'Ek hi word mein Madd ke baad Hamza aaya hai—ise 4 se 5 harakaat tak lamba khenchein.',
  },
  madda_obligatory_monfasel: {
    key: 'madda_obligatory_monfasel',
    label: 'Madd Munfasil',
    arabicName: 'مدّ منفصل',
    countsHint: '4–5 counts',
    colorVar: 'var(--tajweed-madd-permissible)',
    badgeBg: 'color-mix(in srgb, var(--tajweed-madd-permissible) 14%, transparent)',
    tipRo:
      'Ek word ke akhir mein Madd aur agle word ke shuru mein Hamza—ise 4 se 5 harakaat tak khenchein.',
  },
  madda_permissible: {
    key: 'madda_permissible',
    label: 'Madd Aarid / Jaaiz',
    arabicName: 'مدّ عارض / جائز',
    countsHint: '2, 4, or 6 counts',
    colorVar: 'var(--tajweed-madd-permissible)',
    badgeBg: 'color-mix(in srgb, var(--tajweed-madd-permissible) 14%, transparent)',
    tipRo:
      'Waqf (rukne) par ya jaaiz jagah par awaaz ko 2, 4 ya 6 harakaat tak mutawazan tareeqe se khenchein.',
  },
  madda_normal: {
    key: 'madda_normal',
    label: 'Madd Asli (Tabi’i)',
    arabicName: 'مدّ أصلي',
    countsHint: '2 counts',
    colorVar: 'var(--accent-emerald)',
    badgeBg: 'var(--accent-emerald-soft)',
    tipRo:
      'Natural 2 harakaat ka kheenchao—na zyada jaldi kaatein aur na had se zyada lamba karein.',
  },
  ghunnah: {
    key: 'ghunnah',
    label: 'Ghunnah',
    arabicName: 'غنّة',
    countsHint: '2 counts (Nasal)',
    colorVar: 'var(--tajweed-ghunnah)',
    badgeBg: 'color-mix(in srgb, var(--tajweed-ghunnah) 14%, transparent)',
    tipRo:
      'Noon Mushaddad (نّ) ya Meem Mushaddad (مّ) par naak se pyari goonj (2 harakaat) ke saath thehrein.',
  },
  idgham_ghunnah: {
    key: 'idgham_ghunnah',
    label: 'Idgham with Ghunnah',
    arabicName: 'إدغام بغنّة',
    countsHint: '2 counts (Blend + Nasal)',
    colorVar: 'var(--tajweed-idgham)',
    badgeBg: 'color-mix(in srgb, var(--tajweed-idgham) 14%, transparent)',
    tipRo:
      'Noon Sakin/Tanween ko agle harf (ي ن م و) mein milakar 2 harakaat naak ki goonj ke saath padhein.',
  },
  idgham_wo_ghunnah: {
    key: 'idgham_wo_ghunnah',
    label: 'Idgham (Bina Ghunnah)',
    arabicName: 'إدغام بلا غنّة',
    countsHint: 'Clean blend',
    colorVar: 'var(--tajweed-idgham)',
    badgeBg: 'color-mix(in srgb, var(--tajweed-idgham) 14%, transparent)',
    tipRo:
      'Noon Sakin ko agle Lam (ل) ya Ra (ر) mein bilkul saaf mila dein—yahan naak se goonj nahi hogi.',
  },
  idgham_shafawi: {
    key: 'idgham_shafawi',
    label: 'Idgham Shafawi',
    arabicName: 'إدغام شفوي',
    countsHint: '2 counts (Meem + Meem)',
    colorVar: 'var(--tajweed-idgham)',
    badgeBg: 'color-mix(in srgb, var(--tajweed-idgham) 14%, transparent)',
    tipRo:
      'Meem Sakin ke baad doosra Meem aaye to dono ko milakar 2 harakaat ghunnah ke saath padhein.',
  },
  ikhfa: {
    key: 'ikhfa',
    label: 'Ikhfa',
    arabicName: 'إخفاء',
    countsHint: '2 counts (Soft nasal)',
    colorVar: 'var(--tajweed-ikhfa)',
    badgeBg: 'color-mix(in srgb, var(--tajweed-ikhfa) 14%, transparent)',
    tipRo:
      'Noon ki awaaz ko poora zaahir kiye bina chhupakar 2 harakaat naak se goonj ke saath agle harf ki tayyari karein.',
  },
  ikhafa: {
    key: 'ikhafa',
    label: 'Ikhfa',
    arabicName: 'إخفاء',
    countsHint: '2 counts (Soft nasal)',
    colorVar: 'var(--tajweed-ikhfa)',
    badgeBg: 'color-mix(in srgb, var(--tajweed-ikhfa) 14%, transparent)',
    tipRo:
      'Noon ki awaaz ko poora zaahir kiye bina chhupakar 2 harakaat naak se goonj ke saath agle harf ki tayyari karein.',
  },
  takhfeem: {
    key: 'takhfeem',
    label: 'Tafkheem (Heavy Letter)',
    arabicName: 'تفخيم',
    countsHint: 'Full-mouth heavy tone',
    colorVar: 'var(--tajweed-takhfeem)',
    badgeBg: 'color-mix(in srgb, var(--tajweed-takhfeem) 14%, transparent)',
    tipRo:
      'Mote harf (خ ص ض غ ط ق ظ) ya pur Ra/Lam ko munh bhar kar bhaari awaaz se padhein—patla na hone dein.',
  },
  ikhafa_shafawi: {
    key: 'ikhafa_shafawi',
    label: 'Ikhfa Shafawi',
    arabicName: 'إخفاء شفوي',
    countsHint: '2 counts (Lip hide)',
    colorVar: 'var(--tajweed-ikhfa)',
    badgeBg: 'color-mix(in srgb, var(--tajweed-ikhfa) 14%, transparent)',
    tipRo:
      'Meem Sakin ke baad Ba (ب) aaye to honton ko narmi se milate hue 2 harakaat ghunnah karein.',
  },
  qalaqah: {
    key: 'qalaqah',
    label: 'Qalqalah',
    arabicName: 'قلقلة',
    countsHint: 'Crisp ↑ echo bounce',
    colorVar: 'var(--tajweed-qalqalah)',
    badgeBg: 'color-mix(in srgb, var(--tajweed-qalqalah) 14%, transparent)',
    tipRo:
      'Qalqalah harf (ق ط ب ج د) jab sakin ho to makhraj se halka sa saaf bounce (goonj) nikalein, zabar/zer ki harakat na lagayein.',
    gestureHint:
      'Qalqalah harf (ق ط ب ج د) par ungli ko halka sa upar-neeche bounce (↑ flick) karein taake goonj ka ehsaas yaad rahe—lamba flat hold na karein.',
  },
  izhar_halqi: {
    key: 'izhar_halqi',
    label: 'Izhar Halqi',
    arabicName: 'إظهار حلقي',
    countsHint: 'Crisp — NO Ghunnah',
    colorVar: 'var(--tajweed-izhar)',
    badgeBg: 'color-mix(in srgb, var(--tajweed-izhar) 14%, transparent)',
    tipRo:
      'Noon Sakin ya Tanween ke baad Huroof-e-Halqi (ء ه ع ح غ خ) aaye to Noon ko saaf aur jaldi padhein—yahan Ghunnah ya lamba kheenchao NAHI hoga.',
    gestureHint:
      'Izhar Halqi par rukna ya Ghunnah karna mana hai—saaf aur tez aage glide karein.',
  },
  idgham_mutajanisayn: {
    key: 'idgham_mutajanisayn',
    label: 'Idgham Mutajanisayn',
    arabicName: 'إدغام متجانسين',
    countsHint: 'Smooth merge',
    colorVar: 'var(--tajweed-idgham)',
    badgeBg: 'color-mix(in srgb, var(--tajweed-idgham) 14%, transparent)',
    tipRo:
      'Ek hi makhraj ke do harf mil rahe hain—pehla sakin harf doosre mein poora jazb ho jayega.',
  },
  idgham_mutaqaribayn: {
    key: 'idgham_mutaqaribayn',
    label: 'Idgham Mutaqaribayn',
    arabicName: 'إدغام متقاربين',
    countsHint: 'Smooth merge',
    colorVar: 'var(--tajweed-idgham)',
    badgeBg: 'color-mix(in srgb, var(--tajweed-idgham) 14%, transparent)',
    tipRo:
      'Qareebi makhraj wale do harf—pehla sakin harf doosre mein smooth tareeqe se milakar padhein.',
  },
};

export function getRuleInfo(ruleKey: string): TajweedRuleInfo {
  return (
    TAJWEED_RULES[ruleKey] ?? {
      key: ruleKey,
      label: ruleKey.replace(/_/g, ' '),
      arabicName: 'تجويد',
      countsHint: 'Mindful pace',
      colorVar: 'var(--accent-emerald)',
      badgeBg: 'var(--accent-emerald-soft)',
      tipRo: 'Is harf ki adayegi par thoda thehrein aur makhraj saaf rakhein.',
    }
  );
}
