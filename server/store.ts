import fs from 'node:fs';
import path from 'node:path';
import type {
  AIAnalysisReport,
  Incident,
  PatrolUnit,
  SafetyAlert,
} from '../src/types/safety.ts';
import {
  createSeedAlerts,
  createSeedIncidents,
  createSeedPatrols,
} from './seedData.ts';

export interface PersistedStore {
  incidents: Incident[];
  patrols: PatrolUnit[];
  alerts: SafetyAlert[];
  lastAiReport: AIAnalysisReport | null;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.join(DATA_DIR, 'safemap-store.json');

export class SafetyStore {
  private data: PersistedStore;

  constructor() {
    this.data = this.load();
  }

  private load(): PersistedStore {
    try {
      if (fs.existsSync(STORE_FILE)) {
        const raw = fs.readFileSync(STORE_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<PersistedStore>;
        if (
          Array.isArray(parsed.incidents) &&
          Array.isArray(parsed.patrols) &&
          Array.isArray(parsed.alerts)
        ) {
          return {
            incidents: parsed.incidents,
            patrols: parsed.patrols,
            alerts: parsed.alerts,
            lastAiReport: parsed.lastAiReport ?? null,
          };
        }
      }
    } catch (err) {
      console.warn('Не удалось прочитать сохранённый файл данных, используются стартовые данные:', err);
    }

    const seeded: PersistedStore = {
      incidents: createSeedIncidents(),
      patrols: createSeedPatrols(),
      alerts: createSeedAlerts(),
      lastAiReport: null,
    };
    this.save(seeded);
    return seeded;
  }

  private save(next: PersistedStore = this.data): void {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(STORE_FILE, JSON.stringify(next, null, 2), 'utf-8');
  }

  getSnapshot(): Omit<PersistedStore, never> {
    return {
      incidents: [...this.data.incidents],
      patrols: [...this.data.patrols],
      alerts: [...this.data.alerts],
      lastAiReport: this.data.lastAiReport,
    };
  }

  addIncident(incident: Incident): Incident {
    this.data.incidents = [incident, ...this.data.incidents];
    this.save();
    return incident;
  }

  getIncident(id: string): Incident | undefined {
    return this.data.incidents.find((i) => i.id === id);
  }

  updateIncident(id: string, patch: Partial<Incident>): Incident | null {
    const idx = this.data.incidents.findIndex((i) => i.id === id);
    if (idx === -1) return null;
    const updated: Incident = {
      ...this.data.incidents[idx],
      ...patch,
      id,
      updatedAt: new Date().toISOString(),
    };
    this.data.incidents[idx] = updated;
    this.save();
    return updated;
  }

  deleteIncident(id: string): boolean {
    const prevLen = this.data.incidents.length;
    this.data.incidents = this.data.incidents.filter((i) => i.id !== id);
    if (this.data.incidents.length === prevLen) return false;
    // Free any patrol that was assigned to this deleted incident.
    this.data.patrols = this.data.patrols.map((p) =>
      p.assignedIncidentId === id
        ? {
            ...p,
            assignedIncidentId: undefined,
            status: 'available',
            updatedAt: new Date().toISOString(),
          }
        : p
    );
    this.save();
    return true;
  }

  getPatrol(id: string): PatrolUnit | undefined {
    return this.data.patrols.find((p) => p.id === id);
  }

  addPatrol(patrol: PatrolUnit): PatrolUnit {
    this.data.patrols = [...this.data.patrols, patrol];
    this.save();
    return patrol;
  }

  updatePatrol(id: string, patch: Partial<PatrolUnit>): PatrolUnit | null {
    const idx = this.data.patrols.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    const updated: PatrolUnit = {
      ...this.data.patrols[idx],
      ...patch,
      id,
      updatedAt: new Date().toISOString(),
    };
    this.data.patrols[idx] = updated;
    this.save();
    return updated;
  }

  addAlert(alert: SafetyAlert): SafetyAlert {
    this.data.alerts = [alert, ...this.data.alerts].slice(0, 20);
    this.save();
    return alert;
  }

  setAiReport(report: AIAnalysisReport): AIAnalysisReport {
    this.data.lastAiReport = report;
    this.save();
    return report;
  }
}
