import type { Language, UserProfile } from '../types/safety.ts';

export interface DemoAccountPreset {
  id: string;
  profile: UserProfile;
  labelRu: string;
  labelUz: string;
  subtitleRu: string;
  subtitleUz: string;
  emailHint: string;
}

export const DEMO_ACCOUNT_PRESETS: DemoAccountPreset[] = [
  {
    id: 'demo-citizen-tashkent',
    profile: {
      uid: 'demo-citizen-tashkent',
      displayName: 'Азиза Рахимова',
      role: 'citizen',
      regionId: 'tashkent',
      phone: '+998 90 412 18 35',
      district: 'Мирабадский район',
      registeredAt: '2026-12-10T09:15:00.000Z',
    },
    labelRu: 'Азиза Рахимова',
    labelUz: 'Aziza Rahimova',
    subtitleRu: 'Гражданский · Ташкент · SOS и безопасный путь',
    subtitleUz: 'Fuqaro · Toshkent · SOS va xavfsiz yo‘l',
    emailHint: 'aziza.r@safemap.demo',
  },
  {
    id: 'demo-officer-tashkent',
    profile: {
      uid: 'demo-officer-tashkent',
      displayName: 'Сардор Юсупов',
      role: 'officer',
      regionId: 'tashkent',
      callsign: 'Беркут-01',
      phone: '+998 93 550 01 02',
      district: 'Юнусабадский сектор',
      registeredAt: '2026-12-08T07:30:00.000Z',
    },
    labelRu: 'Сардор Юсупов',
    labelUz: 'Sardor Yusupov',
    subtitleRu: 'Офицер (Беркут-01) · Ташкент',
    subtitleUz: 'Ofitser (Berkut-01) · Toshkent',
    emailHint: 'berkut01@safemap.demo',
  },
  {
    id: 'demo-officer-samarkand',
    profile: {
      uid: 'demo-officer-samarkand',
      displayName: 'Бекзод Тошматов',
      role: 'officer',
      regionId: 'samarkand',
      callsign: 'Регистан-02',
      phone: '+998 91 312 02 10',
      district: 'Сектор Регистан',
      registeredAt: '2026-12-09T08:00:00.000Z',
    },
    labelRu: 'Бекзод Тошматов',
    labelUz: 'Bekzod Toshmatov',
    subtitleRu: 'Офицер (Регистан-02) · Самарканд',
    subtitleUz: 'Ofitser (Registon-02) · Samarqand',
    emailHint: 'registan02@safemap.demo',
  },
  {
    id: 'demo-callcenter-102',
    profile: {
      uid: 'demo-callcenter-102',
      displayName: 'Дилноза Каримова',
      role: 'call_center',
      regionId: 'tashkent',
      phone: '+998 71 232 10 20',
      district: 'ЦУС 102 Узбекистан',
      registeredAt: '2026-12-05T06:00:00.000Z',
    },
    labelRu: 'Дилноза Каримова',
    labelUz: 'Dilnoza Karimova',
    subtitleRu: 'Кол-центр 102 · Весь Узбекистан · ИИ и ROI',
    subtitleUz: 'Koll-markaz 102 · Butun O‘zbekiston · SI va ROI',
    emailHint: 'operator102@safemap.demo',
  },
];

const ACCOUNTS_STORAGE_KEY = 'safemap_registered_accounts_v1';

export function loadSavedAccounts(): UserProfile[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ACCOUNTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as UserProfile[]) : [];
  } catch {
    return [];
  }
}

export function saveAccountLocally(profile: UserProfile): UserProfile[] {
  const existing = loadSavedAccounts();
  const normalizedPhone = (profile.phone ?? '').replace(/\D+/g, '');
  const filtered = existing.filter((item) => {
    if (profile.uid && item.uid && item.uid === profile.uid) return false;
    if (normalizedPhone.length >= 9 && (item.phone ?? '').replace(/\D+/g, '') === normalizedPhone) {
      return false;
    }
    return item.displayName.toLowerCase() !== profile.displayName.toLowerCase();
  });
  const updated = [profile, ...filtered].slice(0, 8);
  try {
    window.localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors.
  }
  return updated;
}

export function formatAccountSubtitle(account: UserProfile, lang: Language, regionName: (id: string) => string): string {
  const roleStr =
    account.role === 'citizen'
      ? lang === 'uz'
        ? 'Fuqaro'
        : 'Гражданский'
      : account.role === 'officer'
        ? lang === 'uz'
          ? `Ofitser${account.callsign ? ` (${account.callsign})` : ''}`
          : `Офицер${account.callsign ? ` (${account.callsign})` : ''}`
        : lang === 'uz'
          ? 'Koll-markaz 102'
          : 'Кол-центр 102';
  return `${roleStr} · ${regionName(account.regionId)}${account.district ? ` · ${account.district}` : ''}`;
}
