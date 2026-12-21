import { LogOut, Menu, Plus, Snowflake, X } from 'lucide-react';
import { useState } from 'react';
import type { UserProfile, ViewTab } from '../types/safety.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';
import { BrandMark } from './BrandMark.tsx';

interface TopBarProps {
  profile: UserProfile;
  activeTab: ViewTab;
  unreadOrdersCount?: number;
  snowEnabled: boolean;
  onToggleSnow: () => void;
  onTabChange: (tab: ViewTab) => void;
  onOpenReport: () => void;
  onSwitchProfile: () => void;
}

export function TopBar({
  profile,
  activeTab,
  unreadOrdersCount = 0,
  snowEnabled,
  onToggleSnow,
  onTabChange,
  onOpenReport,
  onSwitchProfile,
}: TopBarProps) {
  const { lang, setLang, t, roleLabel, regionName } = useLanguage();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: Array<{ id: ViewTab; label: string; badge?: number }> =
    profile.role === 'citizen'
      ? [
          { id: 'citizen_report', label: t('Сообщить и 102', 'Xabar va 102') },
          { id: 'safe_route', label: t('Безопасный путь', 'Xavfsiz yo‘l') },
        ]
      : profile.role === 'officer'
        ? [
            { id: 'map', label: t('Карта области', 'Hudud xaritasi') },
            {
              id: 'officer_orders',
              label: t('Задания 102', '102 topshiriqlar'),
              badge: unreadOrdersCount > 0 ? unreadOrdersCount : undefined,
            },
          ]
        : [
            { id: 'map', label: t('Карта', 'Xarita') },
            { id: 'incidents', label: t('Инциденты', 'Hodisalar') },
            { id: 'patrols', label: t('Патрули', 'Patrullar') },
            { id: 'analytics', label: t('Аналитика', 'Tahlil') },
            { id: 'about', label: t('О проекте', 'Loyiha haqida') },
          ];

  const handleSelect = (tab: ViewTab) => {
    onTabChange(tab);
    setMobileMenuOpen(false);
  };

  return (
    <header className="app-topbar sticky top-0 z-40 text-white">
      <div className="mx-auto flex h-[60px] max-w-[1600px] items-center justify-between gap-6 px-4 sm:px-6">
        {/* Zone 1: Brand mark with tasteful Santa hat */}
        <button
          type="button"
          onClick={() => handleSelect(navItems[0].id)}
          title={`${roleLabel(profile.role)} · ${regionName(profile.regionId)}`}
          className="btn-tactile inline-flex items-center cursor-pointer"
        >
          <BrandMark festive={snowEnabled} size="sm" tone="dark" />
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav
          aria-label={t('Основная навигация', 'Asosiy navigatsiya')}
          className="hidden items-center gap-1 md:flex"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3 text-sm font-semibold cursor-pointer transition-colors ${
                  isActive
                    ? 'bg-white/[0.1] text-white'
                    : 'text-[#A9B8D0] hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                {item.label}
                {typeof item.badge === 'number' && (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#E5384A] px-1.5 text-[11px] font-bold text-white tabular-nums">
                    {item.badge}
                  </span>
                )}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="nav-indicator absolute inset-x-3 -bottom-[11px] h-[2px] rounded-full bg-[#5FE3D2]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Compact action group */}
        <div className="flex items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label={t('Выбор языка', 'Tilni tanlash')}
            className="hidden sm:inline-flex items-center rounded-lg bg-white/[0.07] p-0.5 text-[11px] font-semibold ring-1 ring-white/10"
          >
            <button
              type="button"
              onClick={() => setLang('ru')}
              aria-pressed={lang === 'ru'}
              className={`btn-tactile rounded-md px-2 py-1 whitespace-nowrap shrink-0 cursor-pointer ${
                lang === 'ru'
                  ? 'bg-white text-[#08142B]'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              RU
            </button>
            <button
              type="button"
              onClick={() => setLang('uz')}
              aria-pressed={lang === 'uz'}
              className={`btn-tactile rounded-md px-2 py-1 whitespace-nowrap shrink-0 cursor-pointer ${
                lang === 'uz'
                  ? 'bg-white text-[#08142B]'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              UZ
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleSnow}
            aria-pressed={snowEnabled}
            aria-label={
              snowEnabled
                ? t('Выключить новогодний режим', 'Yangi yil rejimini o‘chirish')
                : t('Включить новогодний режим', 'Yangi yil rejimini yoqish')
            }
            title={
              snowEnabled
                ? t('Новогодний стиль вкл.', 'Yangi yil bezagi yoqilgan')
                : t('Новогодний стиль выкл.', 'Yangi yil bezagi o‘chirilgan')
            }
            className={`hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-lg ring-1 shrink-0 cursor-pointer transition-colors ${
              snowEnabled
                ? 'bg-[#16B5A3]/20 text-[#5FE3D2] ring-[#16B5A3]/40'
                : 'bg-white/[0.07] text-white/60 ring-white/10 hover:text-white'
            }`}
          >
            <Snowflake className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onSwitchProfile}
            aria-label={t('Выйти и сменить роль', 'Chiqish va rolni almashtirish')}
            title={t('Выйти и сменить роль', 'Chiqish va rolni almashtirish')}
            className="group hidden lg:inline-flex h-9 items-center gap-2.5 rounded-lg pl-1 pr-2.5 text-left hover:bg-white/[0.06] shrink-0 cursor-pointer transition-colors"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#16B5A3]/20 text-[12px] font-bold text-[#5FE3D2]" aria-hidden="true">
              {profile.displayName.trim().charAt(0).toUpperCase()}
            </span>
            <span className="leading-tight">
              <span className="block max-w-[140px] truncate text-[13px] font-semibold text-white">{profile.displayName}</span>
              <span className="block max-w-[140px] truncate text-[11px] text-[#8FA3C4]">
                {roleLabel(profile.role)}, {regionName(profile.regionId)}
              </span>
            </span>
            <LogOut className="h-3.5 w-3.5 text-white/50 group-hover:text-white" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onSwitchProfile}
            aria-label={t('Выйти и сменить роль', 'Chiqish va rolni almashtirish')}
            className="inline-flex lg:hidden h-9 w-9 items-center justify-center rounded-lg bg-white/[0.07] text-white/80 ring-1 ring-white/10 hover:text-white shrink-0 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {profile.role !== 'officer' && (
            <button
              type="button"
              onClick={onOpenReport}
              className="btn-tactile inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-white px-3.5 text-sm font-bold text-[#08142B] hover:bg-[#EAF0FF] cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t('Сообщить', 'Xabar berish')}</span>
              <span className="sm:hidden">{t('Сигнал', 'Signal')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? t('Закрыть меню', 'Menyuni yopish') : t('Открыть меню', 'Menyuni ochish')}
            aria-expanded={mobileMenuOpen}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/[0.07] text-white ring-1 ring-white/10 md:hidden cursor-pointer"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav
          aria-label={t('Мобильная навигация', 'Mobil navigatsiya')}
          className="view-enter border-t border-white/10 bg-[#0B1A36] px-4 py-2.5 md:hidden"
        >
          <div className="mb-2 flex items-center justify-between px-2 text-xs text-[#8FA3C4]">
            <span className="truncate">
              {profile.displayName} · {roleLabel(profile.role)}
            </span>
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold shrink-0">
              <button
                type="button"
                onClick={() => setLang('ru')}
                className={`rounded-md px-2 py-0.5 cursor-pointer ${
                  lang === 'ru' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-500'
                }`}
              >
                RU
              </button>
              <button
                type="button"
                onClick={() => setLang('uz')}
                className={`rounded-md px-2 py-0.5 cursor-pointer ${
                  lang === 'uz' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-500'
                }`}
              >
                UZ
              </button>
            </div>
          </div>
          <div className="flex flex-col gap-1">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`btn-tactile flex h-11 items-center justify-between rounded-lg px-3 text-left text-sm font-medium cursor-pointer ${
                    isActive
                      ? 'bg-white/[0.1] text-white'
                      : 'text-[#C9D6EB] hover:bg-white/[0.05]'
                  }`}
                >
                  <span>{item.label}</span>
                  {typeof item.badge === 'number' && (
                    <span className="rounded-full bg-[#E5384A] px-2 text-xs font-bold text-white tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </header>
  );
}
