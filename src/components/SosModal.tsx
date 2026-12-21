import { useEffect, useState } from 'react';
import { LocateFixed, Phone, ShieldAlert, X } from 'lucide-react';
import type { CreateIncidentInput, LatLngPoint, UserProfile } from '../types/safety.ts';
import { formatCoord, isPointInUzbekistan } from '../utils/safetyLogic.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';

interface SosModalProps {
  isOpen: boolean;
  profile: UserProfile;
  fallbackLocation: LatLngPoint;
  onClose: () => void;
  onConfirmSos: (payload: CreateIncidentInput) => Promise<void>;
}

export function SosModal({
  isOpen,
  profile,
  fallbackLocation,
  onClose,
  onConfirmSos,
}: SosModalProps) {
  const { t, regionName } = useLanguage();
  const [location, setLocation] = useState<LatLngPoint>(fallbackLocation);
  const [geoStatus, setGeoStatus] = useState<'idle' | 'locating' | 'found' | 'fallback'>('idle');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setLocation(fallbackLocation);
    setNote('');
    setError(null);
    setGeoStatus('locating');

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoStatus('fallback');
      return;
    }

    let cancelled = false;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (cancelled) return;
        const candidate = {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        };
        if (isPointInUzbekistan(candidate)) {
          setLocation(candidate);
          setGeoStatus('found');
        } else {
          setLocation(fallbackLocation);
          setGeoStatus('fallback');
        }
      },
      () => {
        if (cancelled) return;
        setLocation(fallbackLocation);
        setGeoStatus('fallback');
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 15000 }
    );

    return () => {
      cancelled = true;
    };
  }, [isOpen, fallbackLocation]);

  if (!isOpen) return null;

  const handleConfirm = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const regionLabel = regionName(profile.regionId);
      const userNote = note.trim();
      await onConfirmSos({
        title: t(
          `Экстренный сигнал SOS · ${regionLabel}`,
          `Favqulodda SOS signali · ${regionLabel}`
        ),
        category: 'fire_emergency',
        severity: 'high',
        regionId: profile.regionId,
        address: t(
          `SOS-координаты: ${regionLabel} (${formatCoord(location)})`,
          `SOS koordinatalari: ${regionLabel} (${formatCoord(location)})`
        ),
        description:
          userNote.length >= 10
            ? `[SOS] ${userNote}`
            : t(
                `[SOS] Экстренный вызов помощи от гражданина (${profile.displayName}). Требуется срочная проверка координат и связь 102.`,
                `[SOS] Fuqarodan (${profile.displayName}) favqulodda yordam chaqiruvi. Koordinatalarni zudlik bilan tekshirish va 102 bilan bog‘lanish talab etiladi.`
              ),
        location,
        anonymous: false,
        reporterContact: profile.displayName.trim().length >= 5 ? profile.displayName : `${profile.displayName} (SOS)`,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('Не удалось передать SOS-сигнал.', 'SOS signalini yuborib bo‘lmadi.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="backdrop-enter fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-[3px] sm:items-center sm:p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sos-modal-title"
        className="sheet-enter max-h-[94vh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-red-200 bg-white shadow-xl sm:rounded-2xl"
      >
        <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-700 text-white">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="sos-modal-title" className="text-base font-semibold text-slate-900">
                {t('Подтвердите экстренный SOS', 'Favqulodda SOS signalini tasdiqlang')}
              </h2>
              <p className="text-xs text-slate-500">
                {t(
                  'Сигнал сразу поступит в кол-центр 102 с вашими координатами',
                  'Signal koordinatalaringiz bilan darhol 102 koll-markaziga yuboriladi'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label={t('Закрыть окно', 'Oynani yopish')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              {error}
            </div>
          )}

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                <LocateFixed className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                {geoStatus === 'locating'
                  ? t('Определение геопозиции...', 'Geolokatsiya aniqlanmoqda...')
                  : geoStatus === 'found'
                    ? t('Координаты устройства получены', 'Qurilma koordinatalari olindi')
                    : t('Используется точка на карте', 'Xaritadagi nuqta ishlatilmoqda')}
              </span>
              <span className="font-mono text-slate-700 tabular-nums">
                {formatCoord(location)}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              {regionName(profile.regionId)} ·{' '}
              {t(
                'при недоступности GPS используется отмеченная на карте точка.',
                'GPS mavjud bo‘lmasa xaritada belgilangan nuqta ishlatiladi.'
              )}
            </p>
          </div>

          <div>
            <label
              htmlFor="sos-note"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              {t('Краткий комментарий (необязательно)', 'Qisqa izoh (ixtiyoriy)')}
            </label>
            <textarea
              id="sos-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t(
                'Например: нужна срочная помощь у входа в парк',
                'Masalan: park kirish qismida shoshilinch yordam kerak'
              )}
              className="w-full resize-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleConfirm()}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-red-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-red-800 disabled:opacity-60 cursor-pointer"
            >
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              {submitting
                ? t('Отправка SOS...', 'SOS yuborilmoqda...')
                : t('Отправить сигнал SOS сейчас', 'SOS signalini hozir yuborish')}
            </button>

            <div className="grid grid-cols-2 gap-2">
              <a
                href="tel:102"
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50"
              >
                <Phone className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
                {t('Позвонить 102', '102 ga qo‘ng‘iroq')}
              </a>
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                {t('Отмена', 'Bekor qilish')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
