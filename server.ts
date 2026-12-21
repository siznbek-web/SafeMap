import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  CreateIncidentInput,
  CreatePatrolInput,
  Incident,
  IncidentStatus,
  PatrolStatus,
  PatrolUnit,
  SafetyAlert,
  WsServerMessage,
} from './src/types/safety.ts';
import {
  computeRiskZones,
  findNearestAvailablePatrol,
  findNearestRegionId,
  getRegionName,
  isPointInUzbekistan,
  PATROL_STATUS_LABELS,
  PATROL_TYPE_LABELS,
  validateIncidentInput,
} from './src/utils/safetyLogic.ts';
import { SafetyStore } from './server/store.ts';
import { generateSafetyAnalysis } from './server/ai.ts';
import {
  publicSnapshot,
  rateLimit,
  requireAdminToken,
  securityHeaders,
  stripIncidentPii,
  verifyStaffCode,
} from './server/security.ts';

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');

async function bootstrap() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(securityHeaders);
  app.use(express.json({ limit: '4mb' }));

  const generalApiLimit = rateLimit({ name: 'api', windowMs: 60_000, max: 120 });
  const writeLimit = rateLimit({ name: 'write', windowMs: 10 * 60_000, max: 10 });
  const uploadLimit = rateLimit({ name: 'upload', windowMs: 10 * 60_000, max: 12 });
  const aiLimit = rateLimit({ name: 'ai', windowMs: 60_000, max: 3 });
  const staffLimit = rateLimit({ name: 'staff', windowMs: 15 * 60_000, max: 8 });
  app.use('/api', generalApiLimit);

  // Cache AI reports per region to protect Gemini quota from repeated clicks.
  const AI_CACHE_MS = 45_000;
  const aiCache = new Map<string, { at: number; report: unknown }>();
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });

  const store = new SafetyStore();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4 * 1024 });

  const broadcast = (message: WsServerMessage) => {
    const safeMessage =
      message.type === 'incident:created' || message.type === 'incident:updated'
        ? ({ ...message, payload: stripIncidentPii(message.payload as Incident) } as WsServerMessage)
        : message;
    const raw = JSON.stringify(safeMessage);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(raw);
      }
    }
  };

  const broadcastPresence = () => {
    broadcast({
      type: 'presence:count',
      payload: { count: wss.clients.size },
    });
  };

  wss.on('connection', (socket) => {
    const snapshot = store.getSnapshot();
    const initMessage: WsServerMessage = {
      type: 'state:init',
      payload: {
        ...publicSnapshot(snapshot),
        connectedClients: wss.clients.size,
      },
    };
    socket.send(JSON.stringify(initMessage));
    broadcastPresence();

    socket.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as { type?: string };
        if (parsed.type === 'state:request') {
          const fresh = store.getSnapshot();
          socket.send(
            JSON.stringify({
              type: 'state:init',
              payload: {
                ...publicSnapshot(fresh),
                connectedClients: wss.clients.size,
              },
            } satisfies WsServerMessage)
          );
        }
      } catch {
        // Ignore malformed client frames.
      }
    });

    socket.on('close', () => {
      broadcastPresence();
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', clients: wss.clients.size });
  });

  app.post('/api/uploads', uploadLimit, (req, res) => {
    const dataUrl = (req.body as { dataUrl?: unknown } | undefined)?.dataUrl;
    if (typeof dataUrl !== 'string') {
      res.status(400).json({ message: 'Файл изображения не передан.' });
      return;
    }

    const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ message: 'Поддерживаются только изображения JPG, PNG или WebP.' });
      return;
    }

    const mime = match[1];
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 2.5 * 1024 * 1024) {
      res.status(413).json({ message: 'Размер фотографии не должен превышать 2.5 МБ.' });
      return;
    }

    const safeName = `inc_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
    const fullPath = path.join(UPLOADS_DIR, safeName);
    fs.writeFileSync(fullPath, buffer);
    res.status(201).json({ url: `/api/uploads/${safeName}` });
  });

  app.get('/api/uploads/:filename', (req, res) => {
    const filename = req.params.filename;
    if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(filename)) {
      res.status(400).json({ message: 'Некорректное имя файла.' });
      return;
    }
    const fullPath = path.resolve(UPLOADS_DIR, filename);
    if (!fullPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ message: 'Недопустимый путь к файлу.' });
      return;
    }
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ message: 'Файл не найден.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(fullPath);
  });

  app.get('/api/state', (_req, res) => {
    res.json({
      ...publicSnapshot(store.getSnapshot()),
      connectedClients: wss.clients.size,
    });
  });

  app.post('/api/incidents', writeLimit, (req, res) => {
    const body = req.body as Partial<CreateIncidentInput>;
    const errors = validateIncidentInput(body);
    if (Object.keys(errors).length > 0) {
      res.status(400).json({ message: 'Проверьте корректность заполнения полей.', errors });
      return;
    }

    const location = {
      lat: Number(body.location!.lat.toFixed(5)),
      lng: Number(body.location!.lng.toFixed(5)),
    };
    const regionId =
      body.regionId && body.regionId !== 'all'
        ? body.regionId
        : findNearestRegionId(location);

    const now = new Date().toISOString();
    const numericId = Math.floor(2500 + Math.random() * 7000);
    const incident: Incident = {
      id: `INC-${numericId}`,
      title: body.title!.trim(),
      category: body.category!,
      severity: body.severity!,
      status: 'new',
      regionId,
      address: body.address!.trim(),
      description: body.description!.trim(),
      location,
      reportedAt: now,
      updatedAt: now,
      anonymous: Boolean(body.anonymous),
      reporterContact: body.anonymous ? undefined : body.reporterContact?.trim(),
    };

    store.addIncident(incident);
    broadcast({ type: 'incident:created', payload: incident });

    if (incident.severity === 'high') {
      const alert: SafetyAlert = {
        id: `ALT-${Date.now()}`,
        regionId: incident.regionId,
        severity: 'high',
        title: `Новое критичное сообщение: ${getRegionName(incident.regionId)}`,
        message: `${incident.title} — ${incident.address}.`,
        createdAt: now,
      };
      store.addAlert(alert);
      broadcast({ type: 'alert:created', payload: alert });
    }

    res.status(201).json(incident);
  });

  const allowedIncidentStatuses: IncidentStatus[] = [
    'new',
    'in_progress',
    'resolved',
    'dismissed',
  ];

  app.patch('/api/incidents/:id', requireAdminToken, (req, res) => {
    const { id } = req.params;
    const existing = store.getIncident(id);
    if (!existing) {
      res.status(404).json({ message: 'Инцидент не найден.' });
      return;
    }

    const body = req.body as { status?: IncidentStatus };
    if (body.status && !allowedIncidentStatuses.includes(body.status)) {
      res.status(400).json({ message: 'Недопустимый статус инцидента.' });
      return;
    }

    const nextStatus = body.status ?? existing.status;
    const updated = store.updateIncident(id, { status: nextStatus });
    if (!updated) {
      res.status(404).json({ message: 'Инцидент не найден.' });
      return;
    }

    broadcast({ type: 'incident:updated', payload: updated });

    // Free assigned patrol when incident is resolved or dismissed.
    if (
      (nextStatus === 'resolved' || nextStatus === 'dismissed') &&
      updated.assignedPatrolId
    ) {
      const freed = store.updatePatrol(updated.assignedPatrolId, {
        status: 'available',
        assignedIncidentId: undefined,
      });
      if (freed) {
        broadcast({ type: 'patrol:updated', payload: freed });
      }
    }

    res.json(updated);
  });

  app.delete('/api/incidents/:id', requireAdminToken, (req, res) => {
    const { id } = req.params;
    const existing = store.getIncident(id);
    if (!existing) {
      res.status(404).json({ message: 'Инцидент не найден.' });
      return;
    }

    const assignedId = existing.assignedPatrolId;
    const deleted = store.deleteIncident(id);
    if (!deleted) {
      res.status(404).json({ message: 'Инцидент не найден.' });
      return;
    }

    broadcast({ type: 'incident:deleted', payload: { id } });
    if (assignedId) {
      const patrol = store.getPatrol(assignedId);
      if (patrol) {
        broadcast({ type: 'patrol:updated', payload: patrol });
      }
    }

    res.json({ deleted: true, id });
  });

  app.post('/api/incidents/:id/dispatch', requireAdminToken, (req, res) => {
    const { id } = req.params;
    const incident = store.getIncident(id);
    if (!incident) {
      res.status(404).json({ message: 'Инцидент не найден.' });
      return;
    }

    const requestedPatrolId = (req.body as { patrolId?: string } | undefined)?.patrolId;
    const snapshot = store.getSnapshot();

    let targetPatrol: PatrolUnit | undefined;
    let etaMinutes = 5;
    let distanceKm = 1;

    if (requestedPatrolId) {
      const found = snapshot.patrols.find((p) => p.id === requestedPatrolId);
      if (!found || found.status !== 'available') {
        res.status(400).json({ message: 'Выбранный патруль сейчас недоступен.' });
        return;
      }
      targetPatrol = found;
      const match = findNearestAvailablePatrol(incident.location, [found], incident.regionId);
      etaMinutes = match?.etaMinutes ?? 5;
      distanceKm = match?.distanceKm ?? 1;
    } else {
      const match = findNearestAvailablePatrol(
        incident.location,
        snapshot.patrols,
        incident.regionId
      );
      if (!match) {
        res.status(409).json({
          message: 'Сейчас нет свободных патрулей. Переведите резервный экипаж в статус «Свободен».',
        });
        return;
      }
      targetPatrol = match.patrol;
      etaMinutes = match.etaMinutes;
      distanceKm = match.distanceKm;
    }

    const updatedPatrol = store.updatePatrol(targetPatrol.id, {
      status: 'en_route',
      assignedIncidentId: incident.id,
    });
    const updatedIncident = store.updateIncident(incident.id, {
      status: 'in_progress',
      assignedPatrolId: targetPatrol.id,
      estimatedEtaMinutes: etaMinutes,
    });

    if (updatedPatrol) {
      broadcast({ type: 'patrol:updated', payload: updatedPatrol });
    }
    if (updatedIncident) {
      broadcast({ type: 'incident:updated', payload: updatedIncident });
    }

    const alert: SafetyAlert = {
      id: `ALT-${Date.now()}`,
      regionId: incident.regionId,
      severity: 'medium',
      title: `Направлен экипаж ${targetPatrol.callsign}`,
      message: `К инциденту ${incident.id} (${distanceKm} км, расчётное время ~${etaMinutes} мин).`,
      createdAt: new Date().toISOString(),
    };
    store.addAlert(alert);
    broadcast({ type: 'alert:created', payload: alert });

    res.json({
      incident: updatedIncident,
      patrol: updatedPatrol,
      distanceKm,
      etaMinutes,
    });
  });

  const allowedPatrolStatuses: PatrolStatus[] = [
    'available',
    'en_route',
    'on_scene',
    'reserve',
  ];

  app.post('/api/patrols', requireAdminToken, (req, res) => {
    const body = req.body as Partial<CreatePatrolInput>;
    const callsign = (body.callsign ?? '').trim();
    const district = (body.district ?? '').trim();
    if (callsign.length < 3 || district.length < 3) {
      res.status(400).json({ message: 'Укажите позывной и район дежурства (минимум 3 символа).' });
      return;
    }
    if (!body.type || !(body.type in PATROL_TYPE_LABELS)) {
      res.status(400).json({ message: 'Выберите тип патруля.' });
      return;
    }
    if (!body.location || !isPointInUzbekistan(body.location)) {
      res.status(400).json({ message: 'Координаты патруля должны находиться в Узбекистане.' });
      return;
    }

    const officersCount = Math.min(6, Math.max(1, Number(body.officersCount ?? 2)));
    const regionId =
      body.regionId && body.regionId !== 'all'
        ? body.regionId
        : findNearestRegionId(body.location);

    const patrol: PatrolUnit = {
      id: `PAT-${Date.now().toString().slice(-4)}`,
      callsign,
      type: body.type,
      regionId,
      district,
      status: 'available',
      location: {
        lat: Number(body.location.lat.toFixed(5)),
        lng: Number(body.location.lng.toFixed(5)),
      },
      officersCount,
      updatedAt: new Date().toISOString(),
    };

    store.addPatrol(patrol);
    broadcast({ type: 'patrol:created', payload: patrol });
    res.status(201).json(patrol);
  });

  app.patch('/api/patrols/:id', requireAdminToken, (req, res) => {
    const { id } = req.params;
    const existing = store.getPatrol(id);
    if (!existing) {
      res.status(404).json({ message: 'Патруль не найден.' });
      return;
    }
    const body = req.body as { status?: PatrolStatus };
    if (!body.status || !allowedPatrolStatuses.includes(body.status)) {
      res.status(400).json({ message: 'Недопустимый статус патруля.' });
      return;
    }

    const nextAssignedIncidentId =
      body.status === 'available' || body.status === 'reserve'
        ? undefined
        : existing.assignedIncidentId;

    const updated = store.updatePatrol(id, {
      status: body.status,
      assignedIncidentId: nextAssignedIncidentId,
    });
    if (!updated) {
      res.status(404).json({ message: 'Патруль не найден.' });
      return;
    }

    if (
      (body.status === 'available' || body.status === 'reserve') &&
      existing.assignedIncidentId
    ) {
      const incident = store.getIncident(existing.assignedIncidentId);
      if (incident && incident.status === 'in_progress') {
        const updatedInc = store.updateIncident(incident.id, {
          status: 'new',
          assignedPatrolId: undefined,
          estimatedEtaMinutes: undefined,
        });
        if (updatedInc) {
          broadcast({ type: 'incident:updated', payload: updatedInc });
        }
      }
    }

    broadcast({ type: 'patrol:updated', payload: updated });
    res.json({
      ...updated,
      statusLabel: PATROL_STATUS_LABELS[updated.status],
    });
  });

  app.post('/api/staff/verify', staffLimit, (req, res) => {
    const code = (req.body as { code?: unknown } | undefined)?.code;
    if (!process.env.STAFF_ACCESS_CODE) {
      res.status(503).json({
        ok: false,
        message: 'Регистрация служебных ролей отключена: STAFF_ACCESS_CODE не настроен.',
      });
      return;
    }
    if (!verifyStaffCode(code)) {
      res.status(403).json({ ok: false, message: 'Неверный служебный код доступа.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/ai/analyze', aiLimit, async (req, res) => {
    try {
      const rawRegion = (req.body as { regionId?: unknown } | undefined)?.regionId;
      const regionId =
        typeof rawRegion === 'string' && /^[a-z_]{2,24}$/.test(rawRegion) ? rawRegion : 'all';
      const cached = aiCache.get(regionId);
      if (cached && Date.now() - cached.at < AI_CACHE_MS) {
        res.setHeader('X-Cache', 'HIT');
        res.json(cached.report);
        return;
      }
      const snapshot = store.getSnapshot();
      const riskZones = computeRiskZones(snapshot.incidents);
      const report = await generateSafetyAnalysis(
        snapshot.incidents,
        snapshot.patrols,
        riskZones,
        regionId
      );
      store.setAiReport(report);
      aiCache.set(regionId, { at: Date.now(), report });
      broadcast({ type: 'ai:updated', payload: report });
      res.json(report);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Ошибка выполнения ИИ-анализа.';
      console.error('AI analysis error:', err);
      res.status(502).json({
        message: message.includes('GEMINI_API_KEY')
          ? message
          : 'Не удалось выполнить ИИ-анализ обстановки. Проверьте доступность ключа API и попробуйте снова.',
      });
    }
  });

  if (isProduction) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache');
          else if (filePath.includes(`${path.sep}assets${path.sep}`))
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        },
      })
    );
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SafeMap AI server listening on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start SafeMap AI server:', err);
  process.exit(1);
});
