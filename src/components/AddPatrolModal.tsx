import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { CreatePatrolInput, PatrolType } from '../types/safety.ts';
import { PATROL_TYPE_LABELS, UZBEKISTAN_REGIONS } from '../utils/safetyLogic.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';

interface AddPatrolModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: CreatePatrolInput) => Promise<void>;
}

export function AddPatrolModal({
  isOpen,
  onClose,
  onSubmit,
}: AddPatrolModalProps) {
  const { t, regionName, patrolTypeLabel } = useLanguage();
  const [callsign, setCallsign] = useState('');
  const [type, setType] = useState<PatrolType>('car');
  const [regionId, setRegionId] = useState('tashkent');
  const [district, setDistrict] = useState('');
  const [officersCount, setOfficersCount] = useState(2);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (callsign.trim().length < 3) {
      setError(t('Укажите позывной (минимум 3 символа).', 'Chaqiruv nomini kiriting (kamida 3 ta belgi).'));
      return;
    }
    if (district.trim().length < 3) {
      setError(t('Укажите район или сектор дежурства.', 'Tuman yoki navbatchilik sektorini kiriting.'));
      return;
    }
    const region = UZBEKISTAN_REGIONS.find((r) => r.id === regionId);
    const center = region && region.id !== 'all' ? region.center : { lat: 41.2995, lng: 69.2401 };
    const jitterLat = (Math.random() - 0.5) * 0.025;
    const jitterLng = (Math.random() - 0.5) * 0.03;

    setSubmitting(true);
    try {
      await onSubmit({
        callsign: callsign.trim(),
        type,
        regionId,
        district: district.trim(),
        officersCount,
        location: {
          lat: Number((center.lat + jitterLat).toFixed(5)),
          lng: Number((center.lng + jitterLng).toFixed(5)),
        },
      });
      setCallsign('');
      setDistrict('');
      setOfficersCount(2);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('Не удалось добавить патруль.', 'Patrul qo‘shib bo‘lmadi.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="backdrop-enter fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-[3px] sm:items-center sm:p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-patrol-title"
        className="sheet-enter frost-card max-h-[94vh] overflow-y-auto rounded-b-none sm:rounded-b-2xl w-full max-w-md rounded-2xl bg-white/95"
      >
        <div className="flex items-center justify-between border-b border-slate-200/70 px-5 py-4">
          <h2 id="add-patrol-title" className="text-base font-semibold text-slate-900">
            {t('Добавить патрульный экипаж', 'Patrul ekipajini qo‘shish')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Закрыть окно', 'Oynani yopish')}
            className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="pat-callsign"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              {t('Позывной', 'Chaqiruv nomi')}
            </label>
            <input
              id="pat-callsign"
              type="text"
              value={callsign}
              onChange={(e) => setCallsign(e.target.value)}
              placeholder={t('Например: Беркут-12', 'Masalan: Berkut-12')}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="pat-type"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                {t('Тип наряда', 'Naryad turi')}
              </label>
              <select
                id="pat-type"
                value={type}
                onChange={(e) => setType(e.target.value as PatrolType)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {(Object.keys(PATROL_TYPE_LABELS) as PatrolType[]).map((key) => (
                  <option key={key} value={key}>
                    {patrolTypeLabel(key)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="pat-officers"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                {t('Сотрудников', 'Xodimlar')}
              </label>
              <input
                id="pat-officers"
                type="number"
                min={1}
                max={6}
                value={officersCount}
                onChange={(e) => setOfficersCount(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="pat-region"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              {t('Регион', 'Hudud')}
            </label>
            <select
              id="pat-region"
              value={regionId}
              onChange={(e) => setRegionId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {UZBEKISTAN_REGIONS.filter((r) => r.id !== 'all').map((r) => (
                <option key={r.id} value={r.id}>
                  {regionName(r.id)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="pat-district"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              {t('Район или сектор', 'Tuman yoki sektor')}
            </label>
            <input
              id="pat-district"
              type="text"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              placeholder={t('Например: Яккасарайский район', 'Masalan: Yakkasaroy tumani')}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200/70 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="btn-tactile rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {t('Отмена', 'Bekor qilish')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="btn-tactile btn-primary-frost rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-60 cursor-pointer"
            >
              {submitting ? t('Сохранение...', 'Saqlanmoqda...') : t('Добавить экипаж', 'Ekipaj qo‘shish')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
