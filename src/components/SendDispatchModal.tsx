import { useEffect, useState, type FormEvent } from 'react';
import { Send, X } from 'lucide-react';
import type {
  CreateDispatchInput,
  Incident,
  PatrolUnit,
  SeverityLevel,
} from '../types/safety.ts';
import { SEVERITY_LABELS } from '../utils/safetyLogic.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';

interface SendDispatchModalProps {
  incident: Incident | null;
  patrols: PatrolUnit[];
  operatorName: string;
  onClose: () => void;
  onSubmit: (input: CreateDispatchInput) => Promise<void>;
}

export function SendDispatchModal({
  incident,
  patrols,
  operatorName,
  onClose,
  onSubmit,
}: SendDispatchModalProps) {
  const { lang, t, regionName, severityLabel } = useLanguage();
  const [targetCallsign, setTargetCallsign] = useState(t('Дежурный экипаж', 'Navbatchi ekipaj'));
  const [priority, setPriority] = useState<SeverityLevel>('high');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const regionalPatrols = incident
    ? patrols.filter((p) => p.regionId === incident.regionId)
    : [];

  useEffect(() => {
    if (!incident) return;
    const assigned = incident.assignedPatrolId
      ? patrols.find((p) => p.id === incident.assignedPatrolId)
      : undefined;
    const firstRegional = assigned ?? regionalPatrols[0];
    setTargetCallsign(
      firstRegional?.callsign ??
        (lang === 'uz'
          ? `Navbatchi naryad (${regionName(incident.regionId)})`
          : `Дежурный наряд (${regionName(incident.regionId)})`)
    );
    setPriority(incident.severity);
    setMessage(
      lang === 'uz'
        ? `Zudlik bilan manzilga chiqing: ${incident.address}. Hodisa ${incident.id} (${incident.title}). Yetib borgach koll-markazga xabar bering.`
        : `Срочно выдвигайтесь по адресу: ${incident.address}. Инцидент ${incident.id} (${incident.title}). Доложите обстановку по прибытии.`
    );
    setError(null);
  }, [incident?.id, lang]);

  if (!incident) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (message.trim().length < 4) {
      setError(
        t(
          'Введите текст указания для офицера (минимум 4 символа).',
          'Ofitser uchun topshiriq matnini kiriting (kamida 4 ta belgi).'
        )
      );
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        incidentId: incident.id,
        regionId: incident.regionId,
        targetCallsign: targetCallsign.trim() || t('Дежурный экипаж', 'Navbatchi ekipaj'),
        message: message.trim(),
        priority,
        location: incident.location,
        address: incident.address,
        createdByName: operatorName || t('Кол-центр 102', 'Koll-markaz 102'),
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('Не удалось отправить указание офицеру.', 'Ofitserga topshiriq yuborib bo‘lmadi.')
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
        aria-labelledby="dispatch-modal-title"
        className="sheet-enter frost-card max-h-[94vh] overflow-y-auto rounded-b-none sm:rounded-b-2xl w-full max-w-lg rounded-2xl bg-white/95"
      >
        <div className="flex items-center justify-between border-b border-slate-200/70 px-5 py-4">
          <div>
            <h2 id="dispatch-modal-title" className="text-base font-semibold text-slate-900">
              {t('Отправить задание офицеру', 'Ofitserga topshiriq yuborish')}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {incident.id} · {regionName(incident.regionId)} · {incident.address}
            </p>
          </div>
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
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.55fr_1fr]">
            <div>
              <label htmlFor="dsp-callsign" className="mb-1 block text-xs font-medium text-slate-700">
                {t('Позывной / наряд', 'Chaqiruv nomi / naryad')}
              </label>
              {regionalPatrols.length > 0 ? (
                <select
                  id="dsp-callsign"
                  value={targetCallsign}
                  onChange={(e) => setTargetCallsign(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {regionalPatrols.map((p) => (
                    <option key={p.id} value={p.callsign}>
                      {p.callsign} ({p.district})
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="dsp-callsign"
                  type="text"
                  value={targetCallsign}
                  onChange={(e) => setTargetCallsign(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              )}
            </div>

            <div>
              <label htmlFor="dsp-priority" className="mb-1 block text-xs font-medium text-slate-700">
                {t('Приоритет', 'Muhimlik darajasi')}
              </label>
              <select
                id="dsp-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as SeverityLevel)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {(Object.keys(SEVERITY_LABELS) as SeverityLevel[]).map((sev) => (
                  <option key={sev} value={sev}>
                    {severityLabel(sev)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="dsp-message" className="mb-1 block text-xs font-medium text-slate-700">
              {t('Сообщение офицеру', 'Ofitserga xabar')}
            </label>
            <textarea
              id="dsp-message"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200/70 pt-3">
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
              className="btn-tactile btn-primary-frost inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-60 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {submitting ? t('Отправка...', 'Yuborilmoqda...') : t('Отправить задание', 'Topshiriq yuborish')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
