import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { IncidentStatus, PatrolStatus, SeverityLevel } from '../types/safety.ts';

/* Shared visual vocabulary so every screen speaks the same colours. */

export const SEVERITY_TONE: Record<SeverityLevel, { hex: string; soft: string; text: string }> = {
  high: { hex: '#DC2626', soft: 'bg-red-50', text: 'text-red-700' },
  medium: { hex: '#D97706', soft: 'bg-amber-50', text: 'text-amber-700' },
  low: { hex: '#2563EB', soft: 'bg-blue-50', text: 'text-blue-700' },
};

export const PATROL_TONE: Record<PatrolStatus, string> = {
  available: '#0F7659',
  en_route: '#1A4FD6',
  on_scene: '#D97706',
  reserve: '#64748B',
};

const INCIDENT_STATUS_CLS: Record<IncidentStatus, string> = {
  new: 'bg-red-50 text-red-700',
  in_progress: 'bg-blue-50 text-blue-700',
  resolved: 'bg-emerald-50 text-emerald-700',
  dismissed: 'bg-slate-100 text-slate-500',
};

/** Pill that softly pings once whenever its status value changes. */
export function IncidentStatusBadge({ status, label }: { status: IncidentStatus; label: string }) {
  const changed = useChangePulse(status);
  return (
    <span className={`status-badge ${INCIDENT_STATUS_CLS[status]} ${changed ? 'status-changed' : ''}`}>
      {label}
    </span>
  );
}

export function PatrolStatusBadge({ status, label }: { status: PatrolStatus; label: string }) {
  const changed = useChangePulse(status);
  const color = PATROL_TONE[status];
  return (
    <span
      className={`status-badge ${changed ? 'status-changed' : ''}`}
      style={{ color, backgroundColor: `${color}14` }}
    >
      {label}
    </span>
  );
}

function useChangePulse<T>(value: T): boolean {
  const prev = useRef(value);
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    if (prev.current === value) return;
    prev.current = value;
    setChanged(true);
    const id = window.setTimeout(() => setChanged(false), 700);
    return () => window.clearTimeout(id);
  }, [value]);
  return changed;
}

/** Labels that keep confirmed events, AI forecasts and demo data visually apart. */
export function DataTag({ kind, children }: { kind: 'fact' | 'forecast' | 'demo'; children: ReactNode }) {
  return <span className={`tag-${kind}`}>{children}</span>;
}

/**
 * Two-step button for consequential actions: first tap arms it, second tap confirms.
 * Disarms itself after a few seconds so a stray tap never commits anything.
 */
export function ConfirmButton({
  onConfirm,
  children,
  confirmLabel,
  className = '',
  armedClassName = '',
  disabled,
}: {
  onConfirm: () => void | Promise<void>;
  children: ReactNode;
  confirmLabel: ReactNode;
  className?: string;
  armedClassName?: string;
  disabled?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(id);
  }, [armed]);
  return (
    <button
      type="button"
      disabled={disabled}
      aria-live="polite"
      onClick={() => {
        if (!armed) {
          setArmed(true);
          return;
        }
        setArmed(false);
        void onConfirm();
      }}
      onBlur={() => setArmed(false)}
      className={`${className} ${armed ? armedClassName : ''}`}
    >
      {armed ? confirmLabel : children}
    </button>
  );
}

/** "Updated 12 s ago" ticker that re-renders on its own every few seconds. */
export function useSecondsSince(timestamp: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);
  return Math.max(0, Math.round((now - timestamp) / 1000));
}
