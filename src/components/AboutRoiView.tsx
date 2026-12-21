import { useMemo, useState } from 'react';
import { Download, Lock, Printer, ShieldCheck } from 'lucide-react';
import type { Incident, PatrolUnit, RoiInputs } from '../types/safety.ts';
import {
  buildIncidentsCsv,
  calculateRoi,
  DEFAULT_ROI_INPUTS,
} from '../utils/roiLogic.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';

interface AboutRoiViewProps {
  incidents: Incident[];
  patrols: PatrolUnit[];
  riskZonesCount: number;
}

function formatNum(val: number, lang: 'ru' | 'uz'): string {
  return new Intl.NumberFormat(lang === 'uz' ? 'uz-UZ' : 'ru-RU', {
    maximumFractionDigits: 1,
  }).format(val);
}

function formatMln(val: number, lang: 'ru' | 'uz'): string {
  return `${formatNum(val, lang)} ${lang === 'uz' ? 'mln so‘m' : 'млн сум'}`;
}

export function AboutRoiView({
  incidents,
  patrols,
  riskZonesCount,
}: AboutRoiViewProps) {
  const { lang, t } = useLanguage();
  const [inputs, setInputs] = useState<RoiInputs>(DEFAULT_ROI_INPUTS);

  const roi = useMemo(() => calculateRoi(inputs), [inputs]);

  const activeCount = useMemo(
    () =>
      incidents.filter((i) => i.status === 'new' || i.status === 'in_progress')
        .length,
    [incidents]
  );

  const handleExportCsv = () => {
    const csv = buildIncidentsCsv(incidents);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `safemap-incidents-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  // Payback SVG chart dimensions
  const chartW = 560;
  const chartH = 190;
  const padL = 48;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const maxVal = Math.max(
    inputs.pilotBudgetMlnUzs * 1.2,
    roi.monthlyCurve[roi.monthlyCurve.length - 1]?.cumulativeSavingsMln ?? 100
  );

  const xFor = (idx: number) => padL + (idx / 11) * plotW;
  const yFor = (val: number) => padT + plotH - (val / maxVal) * plotH;

  const savingsPath = roi.monthlyCurve
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(pt.cumulativeSavingsMln).toFixed(1)}`)
    .join(' ');
  const savingsArea = `${savingsPath} L ${xFor(11).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${xFor(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
  const investY = yFor(inputs.pilotBudgetMlnUzs);

  const update = <K extends keyof RoiInputs>(key: K, value: number) => {
    setInputs((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <main className="view-enter mx-auto max-w-[1320px] px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-blue-700">
            {t(
              'Паспорт проекта и обоснование внедрения',
              'Loyiha pasporti va joriy etish asoslari'
            )}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 text-balance">
            {t(
              'Экономический эффект, безопасность и дорожная карта',
              'Iqtisodiy samaradorlik, xavfsizlik va yo‘l xaritasi'
            )}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            {t(
              'Прозрачный расчёт окупаемости пилота SafeMap AI в сумах (UZS), требования информационной безопасности и план поэтапного подключения подразделений ОВД.',
              'SafeMap AI pilot loyihasining so‘mdagi (UZS) shaffof o‘zini oqlash hisobi, axborot xavfsizligi talablari va IIB bo‘linmalarini bosqichma-bosqich ulash rejasi.'
            )}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
            {t('Экспорт CSV', 'CSV eksport')}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            {t('Печать сводки / PDF', 'Hisobotni chop etish / PDF')}
          </button>
        </div>
      </div>

      {/* Live platform context summary strip */}
      <div className="frost-card mt-6 grid grid-cols-2 divide-y divide-slate-200/70 rounded-2xl sm:grid-cols-4 sm:divide-y-0 sm:divide-x">
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">
            {t('Активных событий', 'Faol hodisalar')}
          </div>
          <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {activeCount}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">
            {t('Экипажей на карте', 'Xaritadagi patrullar')}
          </div>
          <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {patrols.length}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">
            {t('Локальных зон риска', 'Xavf hududlari')}
          </div>
          <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {riskZonesCount}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500">
            {t('Окупаемость пилота', 'O‘zini oqlash muddati')}
          </div>
          <div className="mt-1 text-xl font-semibold text-emerald-700">
            <span className="font-mono tabular-nums">{roi.paybackMonths}</span>{' '}
            <span className="text-sm font-medium">{t('мес.', 'oy')}</span>
          </div>
        </div>
      </div>

      {/* Interactive ROI Calculator */}
      <section className="frost-card mt-6 grid grid-cols-1 gap-6 rounded-2xl p-5 sm:p-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {t('Калькулятор финансового эффекта (ROI)', 'Moliyaviy samara kalkulyatori (ROI)')}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {t(
                'Измените масштаб пилота, чтобы пересчитать годовую экономию и срок возврата инвестиций.',
                'Yillik tejash va sarmoya qaytish muddatini qayta hisoblash uchun pilot ko‘lamini o‘zgartiring.'
              )}
            </p>
          </div>

          <div className="space-y-3.5 text-xs">
            <label className="block">
              <div className="mb-1 flex justify-between text-slate-700">
                <span>{t('Число районов / отделов ОВД', 'Tumanlar / IIB bo‘limlari soni')}</span>
                <span className="font-mono font-semibold tabular-nums">{inputs.districtsCount}</span>
              </div>
              <input
                type="range"
                min={2}
                max={40}
                step={1}
                value={inputs.districtsCount}
                onChange={(e) => update('districtsCount', Number(e.target.value))}
                className="w-full accent-blue-700"
              />
            </label>

            <label className="block">
              <div className="mb-1 flex justify-between text-slate-700">
                <span>{t('Патрулей на один район', 'Bir tumandagi patrullar')}</span>
                <span className="font-mono font-semibold tabular-nums">{inputs.patrolsPerDistrict}</span>
              </div>
              <input
                type="range"
                min={2}
                max={15}
                step={1}
                value={inputs.patrolsPerDistrict}
                onChange={(e) => update('patrolsPerDistrict', Number(e.target.value))}
                className="w-full accent-blue-700"
              />
            </label>

            <label className="block">
              <div className="mb-1 flex justify-between text-slate-700">
                <span>{t('Снижение времени прибытия', 'Yetib borish vaqtini qisqartirish')}</span>
                <span className="font-mono font-semibold tabular-nums">
                  {inputs.targetReductionPct}% ({roi.minutesSavedPerCall} {t('мин', 'daq')})
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={45}
                step={1}
                value={inputs.targetReductionPct}
                onChange={(e) => update('targetReductionPct', Number(e.target.value))}
                className="w-full accent-blue-700"
              />
            </label>

            <label className="block">
              <div className="mb-1 flex justify-between text-slate-700">
                <span>{t('Бюджет пилота (интеграция и облако)', 'Pilot byudjeti (integratsiya va bulut)')}</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatMln(inputs.pilotBudgetMlnUzs, lang)}
                </span>
              </div>
              <input
                type="range"
                min={150}
                max={1800}
                step={30}
                value={inputs.pilotBudgetMlnUzs}
                onChange={(e) => update('pilotBudgetMlnUzs', Number(e.target.value))}
                className="w-full accent-blue-700"
              />
            </label>
          </div>

          <p className="border-t border-slate-100 pt-3 text-[11px] leading-relaxed text-slate-500">
            {t(
              'Допущения: 3,5 выезда на экипаж в сутки, стоимость часа работы экипажа 145 000 сум, экономия 22% на холостом пробеге и снижение повторных выездов на 4%.',
              'Asoslar: sutkasiga 3,5 chaqiruv, ekipaj soatlik narxi 145 000 so‘m, bo‘sh yurishda 22% tejash va takroriy chaqiruvlarning 4% kamayishi.'
            )}
          </p>
        </div>

        <div className="flex flex-col justify-between lg:col-span-7">
          <div className="grid grid-cols-1 gap-4 border-b border-slate-100 pb-4 sm:grid-cols-3">
            <div>
              <div className="text-xs text-slate-500">
                {t('Годовой эффект', 'Yillik samara')}
              </div>
              <div className="mt-1 text-lg font-semibold text-slate-900">
                <span className="font-mono tabular-nums">{formatNum(roi.annualGrossSavingsMln, lang)}</span>{' '}
                <span className="text-xs font-medium text-slate-600">{t('млн сум', 'mln so‘m')}</span>
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                {roi.totalPatrols} {t('экипажей в контуре', 'ta ekipaj tizimda')}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">
                {t('Чистая выгода (1-й год)', 'Sof foyda (1-yil)')}
              </div>
              <div
                className={`mt-1 text-lg font-semibold ${
                  roi.netYear1Mln >= 0 ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                <span className="font-mono tabular-nums">
                  {roi.netYear1Mln >= 0 ? '+' : ''}
                  {formatNum(roi.netYear1Mln, lang)}
                </span>{' '}
                <span className="text-xs font-medium">{t('млн сум', 'mln so‘m')}</span>
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                ROI: {roi.roiPercent}%
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">
                {t('Экономия времени на вызов', 'Chaqiruvga tejash')}
              </div>
              <div className="mt-1 text-lg font-semibold text-blue-700">
                <span className="font-mono tabular-nums">−{roi.minutesSavedPerCall}</span>{' '}
                <span className="text-xs font-medium">{t('мин', 'daq')}</span>
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                {t('от среднего', 'o‘rtacha')} {inputs.avgResponseMinutes} {t('мин', 'daq')}
              </div>
            </div>
          </div>

          <div className="mt-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span className="font-medium text-slate-800">
                {t('Кумулятивная экономия за 12 месяцев', '12 oylik jamg‘arilgan samara')}
              </span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {t('Линия бюджета:', 'Byudjet chizig‘i:')} {formatMln(inputs.pilotBudgetMlnUzs, lang)}
              </span>
            </div>
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="w-full overflow-visible"
              role="img"
              aria-label={t(
                'График окупаемости SafeMap AI на 12 месяцев',
                'SafeMap AI 12 oylik o‘zini oqlash grafigi'
              )}
            >
              {[0, 0.5, 1].map((tStep) => {
                const y = padT + plotH - tStep * plotH;
                const val = Math.round(maxVal * tStep);
                return (
                  <g key={tStep}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={chartW - padR}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      textAnchor="end"
                      fill="#64748B"
                      fontSize="10"
                      fontFamily="var(--font-mono)"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              <path d={savingsArea} fill="rgba(29, 78, 216, 0.08)" />
              <path
                d={savingsPath}
                fill="none"
                stroke="#1D4ED8"
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
              />

              <line
                x1={padL}
                y1={investY}
                x2={chartW - padR}
                y2={investY}
                stroke="#DC2626"
                strokeWidth="1.5"
                strokeDasharray="5 4"
              />

              {roi.monthlyCurve.map((pt, i) => (
                <g key={pt.month}>
                  {(i === 0 || i === 2 || i === 5 || i === 8 || i === 11) && (
                    <text
                      x={xFor(i)}
                      y={chartH - 8}
                      textAnchor="middle"
                      fill="#64748B"
                      fontSize="10"
                      fontFamily="var(--font-mono)"
                    >
                      {pt.month} {t('м', 'oy')}
                    </text>
                  )}
                  <circle
                    cx={xFor(i)}
                    cy={yFor(pt.cumulativeSavingsMln)}
                    r="3"
                    fill="#1D4ED8"
                  />
                </g>
              ))}
            </svg>
          </div>
        </div>
      </section>

      {/* Roadmap + InfoSec & IP */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="frost-card rounded-2xl p-5 sm:p-6">
          <h2 className="text-base font-semibold text-slate-900">
            {t('Дорожная карта внедрения', 'Joriy etish yo‘l xaritasi')}
          </h2>
          <ol className="mt-4 divide-y divide-slate-100">
            <li className="py-3.5 first:pt-0">
              <div className="flex items-baseline justify-between gap-2 text-xs text-slate-500">
                <span className="font-semibold text-slate-900">
                  01. {t('Пилот в одном районе Ташкента', 'Toshkentning bir tumanida pilot')}
                </span>
                <span className="font-mono tabular-nums">{t('1–2 мес.', '1–2 oy')}</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {t(
                  'Подключение дежурной части, обучение диспетчеров 102, проверка точности маршрутов и сбор обратной связи от жителей.',
                  'Navbatchi qismni ulash, 102 dispetcherlarini o‘qitish, marshrut aniqligini sinash va aholi fikrini yig‘ish.'
                )}
              </p>
            </li>
            <li className="py-3.5">
              <div className="flex items-baseline justify-between gap-2 text-xs text-slate-500">
                <span className="font-semibold text-slate-900">
                  02. {t('Масштабирование на область', 'Viloyat miqyosiga kengaytirish')}
                </span>
                <span className="font-mono tabular-nums">{t('3–6 мес.', '3–6 oy')}</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {t(
                  'Интеграция с потоком вызовов 102/112, мобильными планшетами патрулей и автоматической тепловой аналитикой смен.',
                  '102/112 chaqiruv oqimi, patrul planshetlari va avtomatik issiqlik tahlili bilan integratsiya.'
                )}
              </p>
            </li>
            <li className="py-3.5 last:pb-0">
              <div className="flex items-baseline justify-between gap-2 text-xs text-slate-500">
                <span className="font-semibold text-slate-900">
                  03. {t('Республиканский контур', 'Respublika konturi')}
                </span>
                <span className="font-mono tabular-nums">{t('6–12 мес.', '6–12 oy')}</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {t(
                  'Единая сеть по всем областям и Каракалпакстану с прогнозированием сезонных пиков и межведомственной отчётностью.',
                  'Barcha viloyatlar va Qoraqalpog‘iston bo‘yicha yagona tarmoq, mavsumiy prognoz va idoralararo hisobotlar.'
                )}
              </p>
            </li>
          </ol>
        </section>

        <section className="frost-card rounded-2xl p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <ShieldCheck className="h-4 w-4 text-blue-700" aria-hidden="true" />
            {t(
              'Информационная безопасность и права',
              'Axborot xavfsizligi va mualliflik huquqlari'
            )}
          </h2>
          <ul className="mt-4 space-y-3 text-xs leading-relaxed text-slate-700">
            <li className="flex items-start gap-2.5">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
              <span>
                <strong className="font-semibold text-slate-900">
                  {t('Разграничение доступа (RBAC):', 'Kirishni cheklash (RBAC):')}
                </strong>{' '}
                {t(
                  'права оператора и диспетчера подтверждаются сервером и правилами безопасности базы данных по верифицированной учётной записи.',
                  'operator va dispetcher huquqlari tasdiqlangan hisob qaydnoma asosida server va ma’lumotlar bazasi qoidalari orqali tekshiriladi.'
                )}
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
              <span>
                <strong className="font-semibold text-slate-900">
                  {t('Защита персональных данных:', 'Shaxsiy ma’lumotlarni himoyalash:')}
                </strong>{' '}
                {t(
                  'контакты заявителей хранятся изолированно от публичных карточек инцидентов, доступна анонимная подача обращений.',
                  'murojaatchilar aloqa ma’lumotlari ommaviy kartalardan alohida saqlanadi, anonim murojaat imkoniyati mavjud.'
                )}
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
              <span>
                <strong className="font-semibold text-slate-900">
                  {t('Безопасная работа с файлами и CSV:', 'Fayl va CSV xavfsizligi:')}
                </strong>{' '}
                {t(
                  'проверка типов и размеров изображений, строгая привязка выдачи к директории загрузок и защита CSV от формульных инъекций.',
                  'rasm turi va hajmi tekshiriladi, fayllar faqat yuklash katalogidan beriladi va CSV formula inyeksiyasidan himoyalangan.'
                )}
              </span>
            </li>
          </ul>
          <p className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
            {t(
              'Авторское право: собственная разработка команды SafeMap AI (Apache-2.0). Картографическая основа: OpenStreetMap (CARTO), маршруты OSRM, поиск Nominatim. Стек: TypeScript, React, Express, WebSockets, Firestore, Gemini AI.',
              'Mualliflik huquqi: SafeMap AI jamoasining shaxsiy ishlanmasi (Apache-2.0). Xarita asosi: OpenStreetMap (CARTO), marshrutlar OSRM, qidiruv Nominatim. Texnologiyalar: TypeScript, React, Express, WebSockets, Firestore, Gemini AI.'
            )}
          </p>
        </section>
      </div>
    </main>
  );
}
