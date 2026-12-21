import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, MapPin, Trash2, X } from 'lucide-react';
import type {
  CreateIncidentInput,
  IncidentCategory,
  LatLngPoint,
  SeverityLevel,
} from '../types/safety.ts';
import {
  CATEGORY_LABELS,
  findNearestRegionId,
  formatCoord,
  SEVERITY_LABELS,
  UZBEKISTAN_REGIONS,
  validateIncidentInput,
} from '../utils/safetyLogic.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';

interface ReportIncidentModalProps {
  isOpen: boolean;
  initialLocation: LatLngPoint | null;
  onClose: () => void;
  onRequestMapPick: () => void;
  onSubmit: (payload: CreateIncidentInput) => Promise<void>;
}

const DEFAULT_POINT: LatLngPoint = { lat: 41.3111, lng: 69.2797 };
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_RAW_FILE_BYTES = 10 * 1024 * 1024;
const MAX_DIMENSION_PX = 1000;

async function compressImageToJpegDataUrl(file: File): Promise<{ dataUrl: string; approxKb: number }> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Image read error'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file'));
    el.src = rawDataUrl;
  });

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > MAX_DIMENSION_PX || height > MAX_DIMENSION_PX) {
    const scale = MAX_DIMENSION_PX / Math.max(width, height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas unavailable');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.76);
  const base64Part = dataUrl.split(',')[1] ?? '';
  const approxKb = Math.max(1, Math.round((base64Part.length * 0.75) / 1024));
  if (approxKb > 2400) {
    throw new Error('Image too large');
  }
  return { dataUrl, approxKb };
}

export function ReportIncidentModal({
  isOpen,
  initialLocation,
  onClose,
  onRequestMapPick,
  onSubmit,
}: ReportIncidentModalProps) {
  const { lang, t, regionName, categoryLabel, severityLabel } = useLanguage();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<IncidentCategory>('public_order');
  const [severity, setSeverity] = useState<SeverityLevel>('medium');
  const [regionId, setRegionId] = useState('tashkent');
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [latText, setLatText] = useState(DEFAULT_POINT.lat.toFixed(5));
  const [lngText, setLngText] = useState(DEFAULT_POINT.lng.toFixed(5));
  const [anonymous, setAnonymous] = useState(true);
  const [reporterContact, setReporterContact] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [photoName, setPhotoName] = useState<string | null>(null);
  const [photoSizeKb, setPhotoSizeKb] = useState<number>(0);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen && initialLocation) {
      setLatText(initialLocation.lat.toFixed(5));
      setLngText(initialLocation.lng.toFixed(5));
      setRegionId(findNearestRegionId(initialLocation));
    }
  }, [isOpen, initialLocation]);

  if (!isOpen) return null;

  const translateValidationError = (key: string, fallback: string) => {
    if (lang !== 'uz') return fallback;
    const map: Record<string, string> = {
      title: 'Qisqa sarlavha kiriting (kamida 5 ta belgi).',
      address: 'Manzil yoki mo‘ljalni kiriting.',
      description: 'Hodisa tavsifini kiriting (kamida 10 ta belgi).',
      location: 'O‘zbekiston hududidagi to‘g‘ri koordinatalarni kiriting.',
      reporterContact: 'Telefon yoki elektron pochtani kiriting.',
    };
    return map[key] ?? fallback;
  };

  const clearPhoto = () => {
    setPhotoDataUrl(null);
    setPhotoName(null);
    setPhotoSizeKb(0);
    setPhotoError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setPhotoError(null);
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setPhotoError(
        t(
          'Поддерживаются только изображения JPG, PNG или WebP.',
          'Faqat JPG, PNG yoki WebP formatidagi suratlar qo‘llab-quvvatlanadi.'
        )
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size > MAX_RAW_FILE_BYTES) {
      setPhotoError(
        t(
          'Файл превышает допустимый размер 10 МБ.',
          'Fayl hajmi ruxsat etilgan 10 MB dan oshib ketdi.'
        )
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setProcessingPhoto(true);
    try {
      const compressed = await compressImageToJpegDataUrl(file);
      setPhotoDataUrl(compressed.dataUrl);
      setPhotoName(file.name);
      setPhotoSizeKb(compressed.approxKb);
    } catch {
      setPhotoError(
        t(
          'Не удалось обработать фотографию. Попробуйте другой файл.',
          'Suratni qayta ishlab bo‘lmadi. Boshqa faylni tanlang.'
        )
      );
      clearPhoto();
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const parsedLat = Number(latText.replace(',', '.'));
    const parsedLng = Number(lngText.replace(',', '.'));
    const payload: CreateIncidentInput = {
      title,
      category,
      severity,
      regionId,
      address,
      description,
      location: { lat: parsedLat, lng: parsedLng },
      anonymous,
      reporterContact: anonymous ? undefined : reporterContact,
    };

    const nextErrors = validateIncidentInput(payload);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setSubmitting(true);
    try {
      if (photoDataUrl) {
        const uploadRes = await fetch('/api/uploads', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl: photoDataUrl }),
        });
        const uploadBody = (await uploadRes.json().catch(() => ({}))) as {
          url?: string;
          message?: string;
        };
        if (!uploadRes.ok || !uploadBody.url) {
          throw new Error(
            uploadBody.message ??
              t(
                'Не удалось загрузить фотографию на сервер.',
                'Suratni serverga yuklab bo‘lmadi.'
              )
          );
        }
        payload.photoUrl = uploadBody.url;
      }

      await onSubmit(payload);
      setTitle('');
      setAddress('');
      setDescription('');
      setReporterContact('');
      setAnonymous(true);
      clearPhoto();
      setErrors({});
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : t(
              'Не удалось отправить сообщение. Попробуйте ещё раз.',
              'Xabar yuborib bo‘lmadi. Qayta urinib ko‘ring.'
            )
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
        aria-labelledby="report-incident-title"
        className="sheet-enter frost-card rounded-b-none sm:rounded-b-2xl flex max-h-[94vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white/95"
      >
        <div className="flex items-center justify-between border-b border-slate-200/70 px-5 py-4">
          <div>
            <h2
              id="report-incident-title"
              className="text-base font-semibold text-slate-900"
            >
              {t('Сообщить о происшествии', 'Hodisa haqida xabar berish')}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {t(
                'При непосредственной угрозе жизни немедленно звоните 102 или 112.',
                'Hayotga bevosita xavf tug‘ilsa, darhol 102 yoki 112 raqamiga qo‘ng‘iroq qiling.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Закрыть окно', 'Oynani yopish')}
            className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4 space-y-4">
          {submitError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {submitError}
            </div>
          )}

          <div>
            <label
              htmlFor="inc-title"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              {t('Краткий заголовок', 'Qisqa sarlavha')}
            </label>
            <input
              id="inc-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t(
                'Например: Не работает светофор на перекрёстке',
                'Masalan: Chorrahada svetofor ishlamayapti'
              )}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
            {errors.title && (
              <p className="mt-1 text-xs text-red-700">
                {translateValidationError('title', errors.title)}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="inc-category"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                {t('Категория', 'Toifa')}
              </label>
              <select
                id="inc-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as IncidentCategory)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {(Object.keys(CATEGORY_LABELS) as IncidentCategory[]).map((key) => (
                  <option key={key} value={key}>
                    {categoryLabel(key)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="inc-severity"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                {t('Уровень опасности', 'Xavf darajasi')}
              </label>
              <select
                id="inc-severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {(Object.keys(SEVERITY_LABELS) as SeverityLevel[]).map((key) => (
                  <option key={key} value={key}>
                    {severityLabel(key)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="inc-region"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                {t('Регион', 'Hudud')}
              </label>
              <select
                id="inc-region"
                value={regionId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setRegionId(nextId);
                  const found = UZBEKISTAN_REGIONS.find((r) => r.id === nextId);
                  if (found && found.id !== 'all') {
                    setLatText(found.center.lat.toFixed(5));
                    setLngText(found.center.lng.toFixed(5));
                  }
                }}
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
                htmlFor="inc-address"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                {t('Адрес или ориентир', 'Manzil yoki mo‘ljal')}
              </label>
              <input
                id="inc-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={t('Улица, дом или ориентир', 'Ko‘cha, uy yoki mo‘ljal')}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
              {errors.address && (
                <p className="mt-1 text-xs text-red-700">
                  {translateValidationError('address', errors.address)}
                </p>
              )}
            </div>
          </div>

          <div className="frost-panel-soft rounded-xl p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-slate-600">
                {t('Координаты точки:', 'Nuqta koordinatalari:')}{' '}
                <span className="font-mono font-medium text-slate-900 tabular-nums">
                  {formatCoord({
                    lat: Number(latText) || DEFAULT_POINT.lat,
                    lng: Number(lngText) || DEFAULT_POINT.lng,
                  })}
                </span>
              </div>
              <button
                type="button"
                onClick={onRequestMapPick}
                className="btn-tactile inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <MapPin className="h-3.5 w-3.5 text-blue-700" />
                {t('Выбрать на карте', 'Xaritadan tanlash')}
              </button>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="inc-lat" className="sr-only">
                  {t('Широта', 'Kenglik')}
                </label>
                <input
                  id="inc-lat"
                  type="text"
                  inputMode="decimal"
                  value={latText}
                  onChange={(e) => setLatText(e.target.value)}
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="inc-lng" className="sr-only">
                  {t('Долгота', 'Uzunlik')}
                </label>
                <input
                  id="inc-lng"
                  type="text"
                  inputMode="decimal"
                  value={lngText}
                  onChange={(e) => setLngText(e.target.value)}
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 tabular-nums"
                />
              </div>
            </div>
            {errors.location && (
              <p className="mt-1.5 text-xs text-red-700">
                {translateValidationError('location', errors.location)}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="inc-description"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              {t('Подробное описание', 'Batafsil tavsif')}
            </label>
            <textarea
              id="inc-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t(
                'Опишите, что произошло, есть ли угроза для пешеходов или транспорта...',
                'Nima sodir bo‘lganini, piyodalar yoki transport uchun xavf bor-yo‘qligini yozing...'
              )}
              className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
            {errors.description && (
              <p className="mt-1 text-xs text-red-700">
                {translateValidationError('description', errors.description)}
              </p>
            )}
          </div>

          <div className="frost-panel-soft rounded-xl p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-medium text-slate-700">
                  {t('Фотография (необязательно)', 'Surat (ixtiyoriy)')}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  {t(
                    'JPG, PNG или WebP · сжимается автоматически перед отправкой',
                    'JPG, PNG yoki WebP · yuborishdan oldin avtomatik siqiladi'
                  )}
                </div>
              </div>
              <input
                ref={fileInputRef}
                id="inc-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void handlePhotoChange(e)}
                className="sr-only"
              />
              <label
                htmlFor="inc-photo"
                className="btn-tactile inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <Camera className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                {processingPhoto
                  ? t('Обработка...', 'Qayta ishlanmoqda...')
                  : photoDataUrl
                    ? t('Заменить фото', 'Suratni almashtirish')
                    : t('Прикрепить фото', 'Surat biriktirish')}
              </label>
            </div>

            {photoError && (
              <p className="mt-2 text-xs text-red-700">{photoError}</p>
            )}

            {photoDataUrl && (
              <div className="mt-3 flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-2">
                <img
                  src={photoDataUrl}
                  alt={t('Предпросмотр прикреплённого фото', 'Biriktirilgan surat ko‘rinishi')}
                  className="h-16 w-20 rounded-md object-cover border border-slate-200 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-slate-800">
                    {photoName ?? t('Фотография инцидента', 'Hodisa surati')}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                    <span className="font-mono">~{photoSizeKb}</span> {t('КБ', 'KB')} · JPEG
                  </div>
                </div>
                <button
                  type="button"
                  onClick={clearPhoto}
                  aria-label={t('Удалить прикреплённое фото', 'Biriktirilgan suratni o‘chirish')}
                  className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer shrink-0"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          <div className="space-y-2 border-t border-slate-200/70 pt-3">
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={anonymous}
                onChange={(e) => setAnonymous(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              {t('Отправить анонимно', 'Anonim yuborish')}
            </label>
            {!anonymous && (
              <div>
                <label
                  htmlFor="inc-contact"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  {t('Телефон или электронная почта', 'Telefon yoki elektron pochta')}
                </label>
                <input
                  id="inc-contact"
                  type="text"
                  value={reporterContact}
                  onChange={(e) => setReporterContact(e.target.value)}
                  placeholder="+998 90 123 45 67"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
                {errors.reporterContact && (
                  <p className="mt-1 text-xs text-red-700">
                    {translateValidationError('reporterContact', errors.reporterContact)}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200/70 pt-4">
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
              {submitting ? t('Отправка...', 'Yuborilmoqda...') : t('Отправить сообщение', 'Xabar yuborish')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
