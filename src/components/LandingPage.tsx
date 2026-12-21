import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  Headphones,
  KeyRound,
  LogIn,
  MapPinned,
  Phone,
  Radio,
  Route,
  Shield,
  Siren,
  Snowflake,
  User,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type { Incident, PatrolUnit, UserProfile, UserRole } from '../types/safety.ts';
import { UZBEKISTAN_REGIONS } from '../utils/safetyLogic.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';
import {
  DEMO_ACCOUNT_PRESETS,
  formatAccountSubtitle,
  loadSavedAccounts,
  saveAccountLocally,
} from '../data/demoAccounts.ts';
import { BrandMark } from './BrandMark.tsx';

interface LandingPageProps {
  snowEnabled: boolean;
  onToggleSnow: () => void;
  onRegister: (profile: UserProfile) => void;
  onGoogleSignIn: (selectedRole: UserRole, selectedRegionId: string, callsign?: string) => Promise<void>;
  googleUserEmail: string | null;
  incidents?: Incident[];
  patrols?: PatrolUnit[];
}

type AuthTab = 'register' | 'signin';

/* ---------- Live region constellation (real coordinates, equirectangular) ---------- */

// Frame fitted to the 14 regional centres (Nukus 59.6°E … Andijan 72.3°E, Termez 37.2°N … Nukus 42.5°N).
const VIEW_W = 630;
const VIEW_H = 340;
const LNG_MIN = 59.0;
const LAT_MAX = 42.95;
const K = 50; // px per degree, longitude scaled by cos 40°
const project = (lat: number, lng: number) => ({
  x: 28 + (lng - LNG_MIN) * 0.766 * K,
  y: 24 + (LAT_MAX - lat) * K,
});

function RegionConstellation({
  incidents,
  patrols,
}: {
  incidents: Incident[];
  patrols: PatrolUnit[];
}) {
  const { regionName, t } = useLanguage();
  const regions = useMemo(() => UZBEKISTAN_REGIONS.filter((r) => r.id !== 'all'), []);
  const hub = regions.find((r) => r.id === 'tashkent') ?? regions[0]!;
  const hubP = project(hub.center.lat, hub.center.lng);

  const activeByRegion = useMemo(() => {
    const map = new Map<string, number>();
    for (const inc of incidents) {
      if (inc.status === 'new' || inc.status === 'in_progress') {
        map.set(inc.regionId, (map.get(inc.regionId) ?? 0) + 1);
      }
    }
    return map;
  }, [incidents]);

  const patrolsByRegion = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of patrols) map.set(p.regionId, (map.get(p.regionId) ?? 0) + 1);
    return map;
  }, [patrols]);

  // Labels that would collide get nudged left/up.
  const labelOffset: Record<string, { dx: number; dy: number; anchor: 'start' | 'end' | 'middle' }> = {
    tashkent: { dx: -12, dy: -10, anchor: 'end' },
    tashkent_region: { dx: -12, dy: 6, anchor: 'end' },
    sirdarya: { dx: -12, dy: 6, anchor: 'end' },
    namangan: { dx: 0, dy: -13, anchor: 'middle' },
    andijan: { dx: 10, dy: 5, anchor: 'start' },
    fergana: { dx: 0, dy: 21, anchor: 'middle' },
    jizzakh: { dx: 6, dy: 21, anchor: 'middle' },
    samarkand: { dx: 0, dy: 21, anchor: 'middle' },
    navoi: { dx: 0, dy: -12, anchor: 'middle' },
    bukhara: { dx: 0, dy: 21, anchor: 'middle' },
    kashkadarya: { dx: 0, dy: 21, anchor: 'middle' },
    surkhandarya: { dx: 12, dy: 5, anchor: 'start' },
    khorezm: { dx: 0, dy: 21, anchor: 'middle' },
    nukus: { dx: 12, dy: 5, anchor: 'start' },
  };

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      className="h-auto w-full"
      role="img"
      aria-label={t(
        'Схема связи кол-центра 102 с 14 регионами Узбекистана. Пульсируют регионы с активными обращениями.',
        '102 koll-markazining O‘zbekistonning 14 hududi bilan aloqa sxemasi.'
      )}
    >
      <defs>
        <pattern id="lp-grid" width="32" height="32" patternUnits="userSpaceOnUse">
          <path d="M32 0H0V32" fill="none" stroke="rgba(148,178,230,0.07)" strokeWidth="1" />
        </pattern>
        <radialGradient id="lp-hub" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#2F6BFF" stopOpacity="0.5" />
          <stop offset="1" stopColor="#2F6BFF" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width={VIEW_W} height={VIEW_H} fill="url(#lp-grid)" />
      <circle cx={hubP.x} cy={hubP.y} r="90" fill="url(#lp-hub)" />

      {regions
        .filter((r) => r.id !== hub.id)
        .map((r) => {
          const p = project(r.center.lat, r.center.lng);
          const active = (activeByRegion.get(r.id) ?? 0) > 0;
          return (
            <line
              key={`l-${r.id}`}
              x1={hubP.x}
              y1={hubP.y}
              x2={p.x}
              y2={p.y}
              className={active ? 'lp-link lp-link-active' : 'lp-link'}
            />
          );
        })}

      {regions.map((r) => {
        const p = project(r.center.lat, r.center.lng);
        const active = activeByRegion.get(r.id) ?? 0;
        const isHub = r.id === hub.id;
        const off: { dx: number; dy: number; anchor: 'start' | 'end' | 'middle' } = labelOffset[r.id] ?? { dx: 10, dy: 4, anchor: 'start' };
        return (
          <g key={r.id}>
            {active > 0 && (
              <circle cx={p.x} cy={p.y} r={8 + Math.min(active, 4) * 2} className="lp-ping" />
            )}
            <circle
              cx={p.x}
              cy={p.y}
              r={isHub ? 7 : 4.5}
              fill={active > 0 ? '#FF5468' : isHub ? '#2F6BFF' : '#16B5A3'}
              stroke="#08142B"
              strokeWidth="2"
            />
            <text
              x={p.x + off.dx}
              y={p.y + off.dy}
              textAnchor={off.anchor}
              className={active > 0 || isHub ? 'lp-label' : 'lp-label lp-label-quiet'}
              fontWeight={isHub ? 700 : 500}
            >
              {regionName(r.id)}
              {active > 0 ? ` · ${active}` : ''}
            </text>
            <title>
              {`${regionName(r.id)}: ${t('активных обращений', 'faol murojaatlar')} ${active}, ${t(
                'патрулей',
                'patrullar'
              )} ${patrolsByRegion.get(r.id) ?? 0}`}
            </title>
          </g>
        );
      })}
    </svg>
  );
}

/* ---------- Page ---------- */

export function LandingPage({
  snowEnabled,
  onToggleSnow,
  onRegister,
  onGoogleSignIn,
  googleUserEmail,
  incidents = [],
  patrols = [],
}: LandingPageProps) {
  const { lang, setLang, t, regionName } = useLanguage();
  const [authTab, setAuthTab] = useState<AuthTab>('register');

  // Sections ease into view once as the visitor scrolls (skipped for reduced motion).
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (
      typeof IntersectionObserver === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      nodes.forEach((n) => n.classList.add('is-revealed'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('is-revealed');
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
    );
    nodes.forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, []);
  const [role, setRole] = useState<UserRole>('citizen');
  const [regionId, setRegionId] = useState('tashkent');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('+998 ');
  const [district, setDistrict] = useState('');
  const [callsign, setCallsign] = useState('');
  const [staffCode, setStaffCode] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<UserProfile[]>(() => loadSavedAccounts());

  const cityRegions = useMemo(() => UZBEKISTAN_REGIONS.filter((r) => r.id !== 'all'), []);
  const isStaffRole = role !== 'citizen';

  const activeCount = incidents.filter((i) => i.status === 'new' || i.status === 'in_progress').length;
  const freePatrols = patrols.filter((p) => p.status === 'available').length;
  const resolvedCount = incidents.filter((i) => i.status === 'resolved').length;

  const roleOptions: Array<{ id: UserRole; title: string; capabilities: string; icon: typeof User }> = [
    {
      id: 'citizen',
      title: t('Гражданин', 'Fuqaro'),
      capabilities: t('Сообщить о проблеме, SOS и безопасный маршрут', 'Xabar berish, SOS va xavfsiz yo‘l'),
      icon: User,
    },
    {
      id: 'officer',
      title: t('Офицер', 'Ofitser'),
      capabilities: t('Карта своей области и задания от 102', 'O‘z viloyati xaritasi va 102 topshiriqlari'),
      icon: Shield,
    },
    {
      id: 'call_center',
      title: t('Кол-центр', 'Koll-markaz'),
      capabilities: t('Вся страна, патрули и ИИ-прогноз', 'Butun mamlakat, patrullar va SI prognozi'),
      icon: Headphones,
    },
  ];

  const demoByRole = (r: UserRole) => DEMO_ACCOUNT_PRESETS.find((p) => p.profile.role === r);

  const verifyStaff = async (): Promise<boolean> => {
    if (!isStaffRole) return true;
    if (staffCode.trim().length < 4) {
      setFormError(
        t(
          'Введите служебный код доступа. Его выдаёт дежурная часть.',
          'Xizmat kirish kodini kiriting. Uni navbatchilik qismi beradi.'
        )
      );
      return false;
    }
    try {
      const res = await fetch('/api/staff/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: staffCode }),
      });
      if (res.ok) return true;
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      setFormError(
        res.status === 429
          ? t('Слишком много попыток. Подождите 15 минут.', 'Juda ko‘p urinish. 15 daqiqa kuting.')
          : body.message ?? t('Код доступа не подошёл.', 'Kirish kodi mos kelmadi.')
      );
      return false;
    } catch {
      setFormError(t('Сервер недоступен. Проверьте подключение.', 'Server mavjud emas. Ulanishni tekshiring.'));
      return false;
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmedName = displayName.trim();
    const cleanedPhone = phone.replace(/\D+/g, '');

    if (trimmedName.length < 2) {
      setFormError(t('Укажите имя и фамилию, хотя бы 2 буквы.', 'Ism va familiyangizni kiriting, kamida 2 harf.'));
      return;
    }
    if (cleanedPhone.length > 3 && cleanedPhone.length !== 12) {
      setFormError(
        t('Номер должен быть в формате +998 90 123 45 67.', 'Raqam +998 90 123 45 67 formatida bo‘lsin.')
      );
      return;
    }
    if (role === 'officer' && callsign.trim().length > 0 && callsign.trim().length < 2) {
      setFormError(t('Позывной слишком короткий.', 'Chaqiruv nomi juda qisqa.'));
      return;
    }

    setAuthBusy(true);
    const ok = await verifyStaff();
    setAuthBusy(false);
    if (!ok) return;

    const nextProfile: UserProfile = {
      uid: `local-${Date.now().toString(36)}`,
      displayName: trimmedName,
      role,
      regionId,
      phone: cleanedPhone.length >= 12 ? phone.trim() : undefined,
      district: district.trim() || undefined,
      callsign: role === 'officer' ? callsign.trim() || undefined : undefined,
      registeredAt: new Date().toISOString(),
    };
    setSavedAccounts(saveAccountLocally(nextProfile));
    onRegister(nextProfile);
  };

  const handleQuickLogin = (presetProfile: UserProfile) => {
    onRegister({ ...presetProfile, registeredAt: new Date().toISOString() });
  };

  const handleDemo = (r: UserRole) => {
    const preset = demoByRole(r);
    if (!preset) return;
    handleQuickLogin({
      ...preset.profile,
      displayName: lang === 'uz' ? preset.labelUz : preset.labelRu,
    });
  };

  const handleGoogle = async () => {
    setFormError(null);
    setAuthBusy(true);
    try {
      if (!(await verifyStaff())) return;
      await onGoogleSignIn(role, regionId, role === 'officer' ? callsign.trim() : undefined);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : t('Вход через Google не выполнен. Попробуйте ещё раз.', 'Google orqali kirilmadi. Qayta urinib ko‘ring.')
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const submitLabel =
    role === 'citizen'
      ? t('Создать профиль гражданина', 'Fuqaro profilini yaratish')
      : role === 'officer'
        ? t('Войти как офицер', 'Ofitser sifatida kirish')
        : t('Войти в кол-центр', 'Koll-markazga kirish');

  const steps = [
    {
      icon: MapPinned,
      title: t('Житель отмечает точку', 'Fuqaro nuqtani belgilaydi'),
      text: t(
        'Нажмите на карту, выберите, что случилось, и приложите фото. Контакты видит только дежурный.',
        'Xaritani bosing, nima bo‘lganini tanlang va rasm qo‘shing. Kontaktlarni faqat navbatchi ko‘radi.'
      ),
    },
    {
      icon: Radio,
      title: t('Кол-центр назначает экипаж', 'Koll-markaz ekipajni tayinlaydi'),
      text: t(
        'Система предлагает ближайший свободный патруль и считает время прибытия.',
        'Tizim eng yaqin bo‘sh patrulni taklif qiladi va yetib kelish vaqtini hisoblaydi.'
      ),
    },
    {
      icon: CheckCircle2,
      title: t('Офицер закрывает задание', 'Ofitser topshiriqni yopadi'),
      text: t(
        'Статус обновляется у всех сразу, а ИИ учитывает случай в прогнозе рисков.',
        'Holat hamma uchun darhol yangilanadi, SI esa holatni xavf prognoziga qo‘shadi.'
      ),
    },
  ];

  const inputCls =
    'lp-input w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-[15px] text-slate-900 placeholder:text-slate-400';

  return (
    <div className="lp-root flex min-h-screen flex-col">
      <a href="#auth" className="skip-link">
        {t('Перейти к входу', 'Kirishga o‘tish')}
      </a>

      {/* ---------- Night hero ---------- */}
      <div className="lp-night relative overflow-hidden text-white">
        <div className="lp-ornament" aria-hidden="true" />
        <header className="relative z-10">
          <div className="mx-auto flex h-[76px] max-w-[1320px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <a href="#" aria-label="SafeMap AI — главная" className="shrink-0">
              <BrandMark festive={snowEnabled} size="md" tone="dark" />
            </a>
            <nav aria-label={t('Главная навигация', 'Asosiy navigatsiya')} className="hidden items-center gap-7 text-sm font-semibold text-white/65 md:flex">
              <a href="#lp-how" className="transition-colors hover:text-white">{t('Как это работает', 'Qanday ishlaydi')}</a>
              <a href="#auth" className="transition-colors hover:text-white">{t('Возможности', 'Imkoniyatlar')}</a>
            </nav>
            <div className="flex items-center gap-2">
              <div
                role="group"
                aria-label={t('Язык интерфейса', 'Interfeys tili')}
                className="inline-flex rounded-lg bg-white/[0.07] p-0.5 text-xs font-semibold ring-1 ring-white/10"
              >
                {(['ru', 'uz'] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setLang(code)}
                    aria-pressed={lang === code}
                    className={`rounded-md px-2.5 py-1.5 cursor-pointer transition-colors ${
                      lang === code ? 'bg-white text-[#08142B]' : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {code === 'ru' ? 'Рус' : 'O‘zb'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={onToggleSnow}
                aria-pressed={snowEnabled}
                aria-label={t('Новогоднее оформление', 'Yangi yil bezagi')}
                title={t('Новогоднее оформление', 'Yangi yil bezagi')}
                className={`hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-lg ring-1 cursor-pointer transition-colors ${
                  snowEnabled ? 'bg-[#16B5A3]/20 text-[#5FE3D2] ring-[#16B5A3]/40' : 'bg-white/[0.07] text-white/60 ring-white/10'
                }`}
              >
                <Snowflake className="h-4 w-4" aria-hidden="true" />
              </button>
              <a
                href="tel:102"
                className="lp-sos-pill ml-1 inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-sm font-bold"
              >
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                102
              </a>
            </div>
          </div>
        </header>

        <section className="relative z-10 mx-auto grid w-full max-w-[1320px] grid-cols-1 items-center gap-12 px-4 pb-20 pt-12 sm:px-6 lg:grid-cols-[1.02fr_0.98fr] lg:gap-14 lg:px-8 lg:pb-28 lg:pt-16">
          <div className="lp-hero-copy">
            <div className="lp-eyebrow mb-6 inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[11px] font-bold uppercase tracking-[0.16em] text-[#A9C0EA]">
              <span className="lp-live-dot" aria-hidden="true" />
              {t('Платформа городской безопасности · Узбекистан', 'Shahar xavfsizligi platformasi · O‘zbekiston')}
            </div>
            <h1 className="max-w-[700px] font-display text-[36px] font-semibold leading-[1.08] tracking-[-0.045em] text-balance sm:text-[48px] lg:text-[58px] xl:text-[64px]">
              {t('Вся безопасность города на одной карте', 'Shahar xavfsizligi bitta xaritada')}
            </h1>
            <p className="mt-6 max-w-[36rem] text-[16px] leading-[1.8] text-[#B5C3DA] sm:text-[17px]">
              {t(
                'SafeMap AI соединяет жителей, патрули и кол-центр 102 в одной живой карте Узбекистана. Сообщение доходит до ближайшего экипажа за секунды, а ИИ заранее показывает, где завтра будет опасно.',
                'SafeMap AI fuqarolar, patrullar va 102 koll-markazini O‘zbekistonning yagona jonli xaritasida birlashtiradi. Xabar soniyalarda eng yaqin ekipajga yetadi, SI esa ertaga qayer xavfli bo‘lishini oldindan ko‘rsatadi.'
              )}
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <a href="#auth" className="lp-hero-cta inline-flex h-[54px] items-center justify-center gap-2 rounded-xl px-6 text-[15px] font-bold text-white">
                {t('Начать работу', 'Boshlash')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <a href="#lp-how" className="lp-hero-secondary inline-flex h-[54px] items-center justify-center rounded-xl px-5 text-[14px] font-semibold text-white/80">
                {t('Как это работает', 'Qanday ishlaydi')}
              </a>
            </div>

            <div className="mt-9">
              <p className="text-xs font-bold uppercase tracking-[0.13em] text-[#8FA3C4]">
                {t('Быстрый демо-доступ для жюри', 'Hakamlar uchun tezkor demo-kirish')}
              </p>
              <div className="mt-3 flex flex-wrap gap-2.5">
                {roleOptions.map((opt) => {
                  const Icon = opt.icon;
                  const primary = opt.id === 'citizen';
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleDemo(opt.id)}
                      className={`lp-demo-btn group inline-flex h-12 items-center gap-2.5 rounded-xl px-4 text-[15px] font-semibold cursor-pointer ${
                        primary ? 'lp-demo-primary' : 'lp-demo-ghost'
                      }`}
                    >
                      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                      {opt.title}
                      <ArrowRight className="h-4 w-4 opacity-60 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <figure className="lp-board relative rounded-[28px] p-4 sm:p-5 lg:p-6">
            <div className="flex items-start justify-between gap-4 px-1">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <span className="lp-live-dot" aria-hidden="true" />
                  {t('Сейчас на связи с 102', 'Hozir 102 bilan aloqada')}
                </div>
                <p className="mt-0.5 text-[13px] text-[#8FA3C4]">
                  {t('14 регионов, данные обновляются вживую', '14 hudud, ma’lumotlar jonli yangilanadi')}
                </p>
              </div>
            </div>
            <div className="mt-2">
              <RegionConstellation incidents={incidents} patrols={patrols} />
            </div>
            <dl className="grid grid-cols-3 gap-2 border-t border-white/10 px-1 pt-4">
              <div>
                <dd className="font-display text-2xl font-semibold tabular-nums text-[#FF8796]">{activeCount}</dd>
                <dt className="text-[13px] text-[#8FA3C4]">{t('активных обращений', 'faol murojaat')}</dt>
              </div>
              <div>
                <dd className="font-display text-2xl font-semibold tabular-nums text-[#5FE3D2]">{freePatrols}</dd>
                <dt className="text-[13px] text-[#8FA3C4]">{t('свободных экипажей', 'bo‘sh ekipaj')}</dt>
              </div>
              <div>
                <dd className="font-display text-2xl font-semibold tabular-nums text-white">{resolvedCount}</dd>
                <dt className="text-[13px] text-[#8FA3C4]">{t('решено', 'hal qilindi')}</dt>
              </div>
            </dl>
          </figure>
        </section>
      </div>

      {/* ---------- How it works (a real sequence) ---------- */}
      <section className="mx-auto w-full max-w-[1320px] px-4 py-20 sm:px-6 lg:px-8 lg:py-28" aria-labelledby="lp-how">
        <h2 id="lp-how" className="font-display text-2xl font-semibold text-[#08142B] sm:text-[30px]">
          {t('Путь одного обращения', 'Bitta murojaatning yo‘li')}
        </h2>
        <ol data-reveal className="reveal lp-steps mt-8 grid gap-8 md:grid-cols-3 md:gap-6">
          {steps.map((step, idx) => {
            const Icon = step.icon;
            return (
              <li key={step.title} className="lp-step relative">
                <div className="flex items-center gap-3">
                  <span className="lp-step-num font-display" aria-hidden="true">
                    {idx + 1}
                  </span>
                  <Icon className="h-5 w-5 text-[#1A4FD6]" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-lg font-bold text-[#08142B]">{step.title}</h3>
                <p className="mt-1.5 max-w-[30ch] text-[15px] leading-relaxed text-slate-600">{step.text}</p>
              </li>
            );
          })}
        </ol>

        <div data-reveal className="reveal mt-14 grid gap-4 sm:grid-cols-3">
          <div className="lp-feature">
            <Siren className="h-5 w-5 text-[#E5384A]" aria-hidden="true" />
            <p className="mt-3 font-bold text-[#08142B]">{t('SOS одним касанием', 'Bir bosishda SOS')}</p>
            <p className="mt-1 text-[14px] leading-relaxed text-slate-600">
              {t('Координаты уходят дежурному, звонок 102 начинается сразу.', 'Koordinatalar navbatchiga ketadi, 102 qo‘ng‘irog‘i darhol boshlanadi.')}
            </p>
          </div>
          <div className="lp-feature">
            <Route className="h-5 w-5 text-[#0E8F80]" aria-hidden="true" />
            <p className="mt-3 font-bold text-[#08142B]">{t('Маршрут в обход опасных мест', 'Xavfli joylarni chetlab o‘tuvchi yo‘l')}</p>
            <p className="mt-1 text-[14px] leading-relaxed text-slate-600">
              {t('Живой GPS от А до Б с оценкой риска на каждом участке.', 'A dan B gacha jonli GPS va har bir qismda xavf bahosi.')}
            </p>
          </div>
          <div className="lp-feature">
            <BellRing className="h-5 w-5 text-[#1A4FD6]" aria-hidden="true" />
            <p className="mt-3 font-bold text-[#08142B]">{t('Работает как приложение', 'Ilova kabi ishlaydi')}</p>
            <p className="mt-1 text-[14px] leading-relaxed text-slate-600">
              {t('Установите на телефон. Без сети остаются кнопки 102, 112 и 103.', 'Telefonga o‘rnating. Internet bo‘lmasa ham 102, 112 va 103 tugmalari qoladi.')}
            </p>
          </div>
        </div>
      </section>

      {/* ---------- Auth ---------- */}
      <section id="auth" className="lp-auth-band scroll-mt-4" aria-labelledby="lp-auth-title">
        <div className="mx-auto grid max-w-[1320px] gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[0.78fr_1.22fr] lg:px-8 lg:py-28">
          <div>
            <h2 id="lp-auth-title" className="font-display text-2xl font-semibold text-[#08142B] sm:text-[30px]">
              {t('Ваш профиль', 'Sizning profilingiz')}
            </h2>
            <p className="mt-3 max-w-[36ch] text-[15px] leading-relaxed text-slate-600">
              {t(
                'Жителям нужен только номер телефона. Офицеры и операторы входят по коду, который выдаёт дежурная часть, поэтому посторонний не увидит служебную карту.',
                'Fuqarolarga faqat telefon raqami kerak. Ofitserlar va operatorlar navbatchilik qismi beradigan kod bilan kiradi, shuning uchun begona odam xizmat xaritasini ko‘rmaydi.'
              )}
            </p>
            <ul className="mt-6 space-y-2.5 text-[14px] text-slate-700">
              <li className="flex gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0E8F80]" aria-hidden="true" />
                {t('Телефон заявителя скрыт от других жителей', 'Murojaatchining telefoni boshqalardan yashirin')}
              </li>
              <li className="flex gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0E8F80]" aria-hidden="true" />
                {t('Можно сообщать анонимно', 'Anonim xabar berish mumkin')}
              </li>
              <li className="flex gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0E8F80]" aria-hidden="true" />
                {t('Русский и узбекский язык', 'Rus va o‘zbek tillari')}
              </li>
            </ul>
          </div>

          <div className="lp-auth-card rounded-[24px] p-5 sm:p-7">
            <div
              role="tablist"
              aria-label={t('Регистрация или вход', 'Ro‘yxatdan o‘tish yoki kirish')}
              className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1"
            >
              {(
                [
                  { id: 'register', label: t('Новый профиль', 'Yangi profil'), icon: UserPlus },
                  { id: 'signin', label: t('Уже есть профиль', 'Profilim bor'), icon: UserCheck },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={authTab === tab.id}
                  onClick={() => {
                    setAuthTab(tab.id);
                    setFormError(null);
                  }}
                  className={`inline-flex h-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold cursor-pointer transition-all ${
                    authTab === tab.id ? 'bg-white text-[#08142B] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <tab.icon className="h-4 w-4" aria-hidden="true" />
                  {tab.label}
                </button>
              ))}
            </div>

            {formError && (
              <div role="alert" className="view-enter mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                {formError}
              </div>
            )}

            {authTab === 'register' ? (
              <form onSubmit={(e) => void handleSubmit(e)} className="view-enter mt-6 space-y-5" noValidate>
                <fieldset>
                  <legend className="mb-2.5 text-sm font-semibold text-slate-800">{t('Кто вы', 'Siz kimsiz')}</legend>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {roleOptions.map((option) => {
                      const Icon = option.icon;
                      const selected = role === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => {
                            setRole(option.id);
                            setFormError(null);
                          }}
                          aria-pressed={selected}
                          className={`lp-role flex flex-col items-start rounded-xl border-2 p-3.5 text-left cursor-pointer ${
                            selected ? 'border-[#1A4FD6] bg-[#EEF3FF]' : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <Icon className={`h-4 w-4 ${selected ? 'text-[#1A4FD6]' : 'text-slate-500'}`} aria-hidden="true" />
                            <span className="text-[15px] font-bold text-[#08142B]">{option.title}</span>
                          </span>
                          <span className="mt-1 text-[13px] leading-snug text-slate-600">{option.capabilities}</span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="reg-name" className="mb-1.5 block text-sm font-medium text-slate-700">
                      {t('Имя и фамилия', 'Ism va familiya')}
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      autoComplete="name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder={t('Алишер Каримов', 'Alisher Karimov')}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-phone" className="mb-1.5 block text-sm font-medium text-slate-700">
                      {t('Телефон', 'Telefon')}
                    </label>
                    <input
                      id="reg-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+998 90 123 45 67"
                      className={`${inputCls} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-region" className="mb-1.5 block text-sm font-medium text-slate-700">
                      {isStaffRole ? t('Область службы', 'Xizmat hududi') : t('Где вы живёте', 'Qayerda yashaysiz')}
                    </label>
                    <select id="reg-region" value={regionId} onChange={(e) => setRegionId(e.target.value)} className={inputCls}>
                      {cityRegions.map((region) => (
                        <option key={region.id} value={region.id}>
                          {regionName(region.id)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="reg-district" className="mb-1.5 block text-sm font-medium text-slate-700">
                      {t('Район или махалля', 'Tuman yoki mahalla')}{' '}
                      <span className="font-normal text-slate-400">{t('по желанию', 'ixtiyoriy')}</span>
                    </label>
                    <input
                      id="reg-district"
                      type="text"
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      placeholder={t('Юнусабад, 4-й квартал', 'Yunusobod, 4-mavze')}
                      className={inputCls}
                    />
                  </div>

                  {role === 'officer' && (
                    <div className="view-enter">
                      <label htmlFor="reg-callsign" className="mb-1.5 block text-sm font-medium text-slate-700">
                        {t('Позывной экипажа', 'Ekipaj chaqiruv nomi')}
                      </label>
                      <input
                        id="reg-callsign"
                        type="text"
                        value={callsign}
                        onChange={(e) => setCallsign(e.target.value)}
                        placeholder={t('Беркут-01', 'Berkut-01')}
                        className={inputCls}
                      />
                    </div>
                  )}
                  {isStaffRole && (
                    <div className={`view-enter ${role === 'call_center' ? 'sm:col-span-2' : ''}`}>
                      <label htmlFor="reg-staff-code" className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700">
                        <KeyRound className="h-3.5 w-3.5 text-[#1A4FD6]" aria-hidden="true" />
                        {t('Служебный код доступа', 'Xizmat kirish kodi')}
                      </label>
                      <input
                        id="reg-staff-code"
                        type="password"
                        autoComplete="one-time-code"
                        value={staffCode}
                        onChange={(e) => setStaffCode(e.target.value)}
                        placeholder={t('Выдаёт дежурная часть', 'Navbatchilik qismi beradi')}
                        className={inputCls}
                        aria-describedby="staff-code-hint"
                      />
                      <p id="staff-code-hint" className="mt-1.5 text-[13px] text-slate-500">
                        {t('Для демо выберите служебный профиль на вкладке «Уже есть профиль».', 'Demo uchun «Profilim bor» bo‘limida xizmat profilini tanlang.')}
                      </p>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={authBusy}
                  className="lp-submit flex h-[52px] w-full items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-bold text-white disabled:opacity-60 cursor-pointer"
                >
                  {authBusy ? t('Проверяем...', 'Tekshirilmoqda...') : submitLabel}
                </button>

                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleGoogle()}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 cursor-pointer transition-colors"
                >
                  <LogIn className="h-4 w-4 text-[#1A4FD6]" aria-hidden="true" />
                  {googleUserEmail
                    ? t(`Продолжить как ${googleUserEmail}`, `${googleUserEmail} sifatida davom etish`)
                    : t('Войти через Google', 'Google orqali kirish')}
                </button>
              </form>
            ) : (
              <div className="view-enter mt-6 space-y-6">
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleGoogle()}
                  className="lp-submit flex h-[52px] w-full items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-bold text-white disabled:opacity-60 cursor-pointer"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  {authBusy
                    ? t('Выполняется вход...', 'Kirilmoqda...')
                    : googleUserEmail
                      ? t(`Продолжить как ${googleUserEmail}`, `${googleUserEmail} sifatida davom etish`)
                      : t('Войти через Google', 'Google orqali kirish')}
                </button>

                {savedAccounts.length > 0 && (
                  <div>
                    <h3 className="mb-2.5 text-sm font-semibold text-slate-800">
                      {t('Профили на этом устройстве', 'Ushbu qurilmadagi profillar')}
                    </h3>
                    <div className="space-y-2">
                      {savedAccounts.map((acc) => (
                        <button
                          key={`${acc.uid ?? acc.displayName}-${acc.role}`}
                          type="button"
                          onClick={() => handleQuickLogin(acc)}
                          className="lp-account flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left cursor-pointer"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-[15px] font-semibold text-slate-900">{acc.displayName}</span>
                            <span className="block truncate text-[13px] text-slate-600">
                              {formatAccountSubtitle(acc, lang, regionName)}
                            </span>
                          </span>
                          <ArrowRight className="h-4 w-4 shrink-0 text-[#1A4FD6]" aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <h3 className="text-sm font-semibold text-slate-800">{t('Демо-профили для жюри', 'Hakamlar uchun demo profillar')}</h3>
                  <p className="mb-2.5 mt-0.5 text-[13px] text-slate-500">
                    {t('Тестовые данные, войти можно без кода.', 'Sinov ma’lumotlari, kodsiz kirish mumkin.')}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {DEMO_ACCOUNT_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          handleQuickLogin({
                            ...preset.profile,
                            displayName: lang === 'uz' ? preset.labelUz : preset.labelRu,
                          })
                        }
                        className="lp-account flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left cursor-pointer"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-[15px] font-semibold text-slate-900">
                            {lang === 'uz' ? preset.labelUz : preset.labelRu}
                          </span>
                          <span className="block truncate text-[13px] text-slate-600">
                            {lang === 'uz' ? preset.subtitleUz : preset.subtitleRu}
                          </span>
                        </span>
                        <ArrowRight className="h-4 w-4 shrink-0 text-[#0E8F80]" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      <footer className="lp-night text-[#8FA3C4]">
        <div className="mx-auto flex max-w-[1320px] flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div>
            <BrandMark festive={false} size="sm" tone="dark" />
            <p className="mt-2 max-w-[44ch] text-[13px] leading-relaxed">
              {t(
                'Прототип для хакатона «Общественная безопасность 2026». Не заменяет экстренные службы: при угрозе жизни звоните сразу.',
                '«Jamoat xavfsizligi 2026» hakatoni uchun prototip. Favqulodda xizmatlar o‘rnini bosmaydi: hayotga xavf bo‘lsa, darhol qo‘ng‘iroq qiling.'
              )}
            </p>
          </div>
          <nav aria-label={t('Экстренные номера', 'Favqulodda raqamlar')} className="flex flex-wrap gap-2">
            {[
              { n: '102', l: t('Полиция', 'Politsiya') },
              { n: '112', l: t('Единая служба', 'Yagona xizmat') },
              { n: '103', l: t('Скорая', 'Tez yordam') },
              { n: '101', l: t('Пожарная', 'O‘t o‘chirish') },
            ].map((x) => (
              <a key={x.n} href={`tel:${x.n}`} className="lp-tel rounded-xl px-3.5 py-2 text-white">
                <span className="font-display text-lg font-semibold tabular-nums">{x.n}</span>
                <span className="ml-2 text-[13px] text-[#8FA3C4]">{x.l}</span>
              </a>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}
