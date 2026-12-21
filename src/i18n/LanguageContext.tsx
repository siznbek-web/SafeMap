import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type {
  DispatchStatus,
  IncidentCategory,
  IncidentStatus,
  Language,
  PatrolStatus,
  PatrolType,
  SeverityLevel,
  UserRole,
} from '../types/safety.ts';
import { LANDMARK_UZ_MAP } from '../utils/safeRouteLogic.ts';

const LANG_STORAGE_KEY = 'safemap_lang_v1';

function loadStoredLanguage(): Language {
  try {
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
    return raw === 'uz' ? 'uz' : 'ru';
  } catch {
    return 'ru';
  }
}

export const REGION_NAMES_I18N: Record<Language, Record<string, string>> = {
  ru: {
    all: 'Весь Узбекистан',
    tashkent: 'Ташкент',
    samarkand: 'Самарканд',
    bukhara: 'Бухара',
    fergana: 'Фергана',
    andijan: 'Андижан',
    namangan: 'Наманган',
    nukus: 'Нукус',
    tashkent_region: 'Ташкентская обл.',
    sirdarya: 'Сырдарья',
    jizzakh: 'Джизак',
    kashkadarya: 'Кашкадарья',
    surkhandarya: 'Сурхандарья',
    navoi: 'Навои',
    khorezm: 'Хорезм',
  },
  uz: {
    all: 'Butun O‘zbekiston',
    tashkent: 'Toshkent',
    samarkand: 'Samarqand',
    bukhara: 'Buxoro',
    fergana: 'Farg‘ona',
    andijan: 'Andijon',
    namangan: 'Namangan',
    nukus: 'Nukus',
    tashkent_region: 'Toshkent vil.',
    sirdarya: 'Sirdaryo',
    jizzakh: 'Jizzax',
    kashkadarya: 'Qashqadaryo',
    surkhandarya: 'Surxondaryo',
    navoi: 'Navoiy',
    khorezm: 'Xorazm',
  },
};

export const ROLE_LABELS_I18N: Record<Language, Record<UserRole, string>> = {
  ru: {
    citizen: 'Гражданский',
    officer: 'Офицер',
    call_center: 'Кол-центр',
  },
  uz: {
    citizen: 'Fuqaro',
    officer: 'Ofitser',
    call_center: 'Koll-markaz',
  },
};

export const CATEGORY_LABELS_I18N: Record<Language, Record<IncidentCategory, string>> = {
  ru: {
    traffic: 'ДТП и трафик',
    public_order: 'Общественный порядок',
    theft: 'Кража / имущество',
    road_hazard: 'Опасный участок дороги',
    fire_emergency: 'Возгорание / ЧС',
    lighting: 'Освещение и среда',
    other: 'Другое обращение',
  },
  uz: {
    traffic: 'YTH va tirbandlik',
    public_order: 'Jamoat tartibi',
    theft: 'O‘g‘rilik / mulk',
    road_hazard: 'Xavfli yo‘l qismi',
    fire_emergency: 'Yong‘in / Favqulodda holat',
    lighting: 'Yoritish va muhit',
    other: 'Boshqa murojaat',
  },
};

export const SEVERITY_LABELS_I18N: Record<Language, Record<SeverityLevel, string>> = {
  ru: { low: 'Низкий', medium: 'Средний', high: 'Высокий' },
  uz: { low: 'Past', medium: 'O‘rta', high: 'Yuqori' },
};

export const INCIDENT_STATUS_I18N: Record<Language, Record<IncidentStatus, string>> = {
  ru: {
    new: 'Новое',
    in_progress: 'В работе',
    resolved: 'Решено',
    dismissed: 'Отклонено',
  },
  uz: {
    new: 'Yangi',
    in_progress: 'Jarayonda',
    resolved: 'Hal etildi',
    dismissed: 'Rad etildi',
  },
};

export const PATROL_STATUS_I18N: Record<Language, Record<PatrolStatus, string>> = {
  ru: {
    available: 'Свободен',
    en_route: 'В пути',
    on_scene: 'На месте',
    reserve: 'В резерве',
  },
  uz: {
    available: 'Bo‘sh',
    en_route: 'Yo‘lda',
    on_scene: 'Joyida',
    reserve: 'Zaxirada',
  },
};

export const PATROL_TYPE_I18N: Record<Language, Record<PatrolType, string>> = {
  ru: {
    car: 'Автопатруль',
    foot: 'Пеший наряд',
    traffic: 'ДПС / трафик',
  },
  uz: {
    car: 'Avtopatrul',
    foot: 'Piyoda naryad',
    traffic: 'YPX / tirbandlik',
  },
};

export const DISPATCH_STATUS_I18N: Record<Language, Record<DispatchStatus, string>> = {
  ru: {
    sent: 'Новое задание',
    acknowledged: 'Принял выезд',
    completed: 'Выполнено',
  },
  uz: {
    sent: 'Yangi topshiriq',
    acknowledged: 'Chiqish qabul qilindi',
    completed: 'Bajarildi',
  },
};

function formatRelTime(iso: string, lang: Language): string {
  const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 1) return lang === 'uz' ? 'hozirgina' : 'только что';
  if (diffMin < 60) return lang === 'uz' ? `${diffMin} daq oldin` : `${diffMin} мин назад`;
  const hours = Math.round(diffMin / 60);
  if (hours < 24) return lang === 'uz' ? `${hours} soat oldin` : `${hours} ч назад`;
  const days = Math.round(hours / 24);
  return lang === 'uz' ? `${days} kun oldin` : `${days} дн назад`;
}

interface LanguageContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (ru: string, uz: string) => string;
  regionName: (regionId: string) => string;
  roleLabel: (role: UserRole) => string;
  categoryLabel: (category: IncidentCategory) => string;
  severityLabel: (severity: SeverityLevel) => string;
  incidentStatusLabel: (status: IncidentStatus) => string;
  patrolStatusLabel: (status: PatrolStatus) => string;
  patrolTypeLabel: (type: PatrolType) => string;
  dispatchStatusLabel: (status: DispatchStatus) => string;
  formatRelativeTime: (iso: string) => string;
  landmarkLabel: (labelRu: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(() =>
    typeof window !== 'undefined' ? loadStoredLanguage() : 'ru'
  );

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota errors.
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      setLang,
      t: (ru, uz) => (lang === 'uz' ? uz : ru),
      regionName: (id) =>
        REGION_NAMES_I18N[lang][id] ?? (lang === 'uz' ? 'O‘zbekiston' : 'Узбекистан'),
      roleLabel: (role) => ROLE_LABELS_I18N[lang][role],
      categoryLabel: (cat) => CATEGORY_LABELS_I18N[lang][cat],
      severityLabel: (sev) => SEVERITY_LABELS_I18N[lang][sev],
      incidentStatusLabel: (st) => INCIDENT_STATUS_I18N[lang][st],
      patrolStatusLabel: (st) => PATROL_STATUS_I18N[lang][st],
      patrolTypeLabel: (pt) => PATROL_TYPE_I18N[lang][pt],
      dispatchStatusLabel: (st) => DISPATCH_STATUS_I18N[lang][st],
      formatRelativeTime: (iso) => formatRelTime(iso, lang),
      landmarkLabel: (labelRu) => (lang === 'uz' ? LANDMARK_UZ_MAP[labelRu] ?? labelRu : labelRu),
    }),
    [lang, setLang]
  );

  return (
    <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      lang: 'ru',
      setLang: () => {},
      t: (ru) => ru,
      regionName: (id) => REGION_NAMES_I18N.ru[id] ?? 'Узбекистан',
      roleLabel: (role) => ROLE_LABELS_I18N.ru[role],
      categoryLabel: (cat) => CATEGORY_LABELS_I18N.ru[cat],
      severityLabel: (sev) => SEVERITY_LABELS_I18N.ru[sev],
      incidentStatusLabel: (st) => INCIDENT_STATUS_I18N.ru[st],
      patrolStatusLabel: (st) => PATROL_STATUS_I18N.ru[st],
      patrolTypeLabel: (pt) => PATROL_TYPE_I18N.ru[pt],
      dispatchStatusLabel: (st) => DISPATCH_STATUS_I18N.ru[st],
      formatRelativeTime: (iso) => formatRelTime(iso, 'ru'),
      landmarkLabel: (labelRu) => labelRu,
    };
  }
  return ctx;
}
