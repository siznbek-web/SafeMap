import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase.ts';
import type {
  CreateDispatchInput,
  CreateIncidentInput,
  CreatePatrolInput,
  DispatchOrder,
  DispatchStatus,
  Incident,
  IncidentCategory,
  IncidentStatus,
  PatrolStatus,
  PatrolType,
  PatrolUnit,
  SafetyAlert,
  SafetyStateSnapshot,
  SeverityLevel,
  UserProfile,
  UserRole,
} from '../types/safety.ts';
import { findNearestAvailablePatrol } from '../utils/safetyLogic.ts';

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  return new Date().toISOString();
}

function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  const tail = Date.now().toString(36).slice(-4).toUpperCase();
  return `${prefix}-${tail}${rand}`;
}

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 36);
  return cleaned.length >= 3 ? cleaned : generateDocId(fallbackPrefix);
}

function mapIncidentDoc(id: string, data: DocumentData): Incident {
  const lat = typeof data.lat === 'number' ? data.lat : 41.2995;
  const lng = typeof data.lng === 'number' ? data.lng : 69.2401;
  const inc: Incident = {
    id,
    title: String(data.title ?? ''),
    category: (data.category as IncidentCategory) ?? 'other',
    severity: (data.severity as SeverityLevel) ?? 'medium',
    status: (data.status as IncidentStatus) ?? 'new',
    regionId: String(data.regionId ?? 'tashkent'),
    address: String(data.address ?? ''),
    description: String(data.description ?? ''),
    location: { lat, lng },
    reportedAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    anonymous: Boolean(data.anonymous),
  };
  if (typeof data.photoUrl === 'string' && data.photoUrl.length > 0) {
    inc.photoUrl = data.photoUrl;
  }
  if (typeof data.reporterUid === 'string' || data.reporterUid === null) {
    inc.reporterUid = data.reporterUid;
  }
  if (typeof data.assignedPatrolId === 'string' && data.assignedPatrolId.length > 0) {
    inc.assignedPatrolId = data.assignedPatrolId;
  }
  if (typeof data.estimatedEtaMinutes === 'number') {
    inc.estimatedEtaMinutes = data.estimatedEtaMinutes;
  }
  return inc;
}

function mapPatrolDoc(id: string, data: DocumentData): PatrolUnit {
  const lat = typeof data.lat === 'number' ? data.lat : 41.2995;
  const lng = typeof data.lng === 'number' ? data.lng : 69.2401;
  const patrol: PatrolUnit = {
    id,
    callsign: String(data.callsign ?? id),
    type: (data.type as PatrolType) ?? 'car',
    regionId: String(data.regionId ?? 'tashkent'),
    district: String(data.district ?? ''),
    status: (data.status as PatrolStatus) ?? 'available',
    location: { lat, lng },
    officersCount: typeof data.officersCount === 'number' ? data.officersCount : 2,
    updatedAt: timestampToIso(data.updatedAt),
  };
  if (typeof data.assignedIncidentId === 'string' && data.assignedIncidentId.length > 0) {
    patrol.assignedIncidentId = data.assignedIncidentId;
  }
  return patrol;
}

function mapAlertDoc(id: string, data: DocumentData): SafetyAlert {
  return {
    id,
    regionId: String(data.regionId ?? 'tashkent'),
    severity: (data.severity as SeverityLevel) ?? 'medium',
    title: String(data.title ?? ''),
    message: String(data.message ?? ''),
    createdAt: timestampToIso(data.createdAt),
  };
}

function mapDispatchDoc(id: string, data: DocumentData): DispatchOrder {
  return {
    id,
    incidentId: String(data.incidentId ?? ''),
    regionId: String(data.regionId ?? 'tashkent'),
    targetCallsign: String(data.targetCallsign ?? 'Дежурный экипаж'),
    message: String(data.message ?? ''),
    priority: (data.priority as SeverityLevel) ?? 'medium',
    status: (data.status as DispatchStatus) ?? 'sent',
    location: {
      lat: typeof data.lat === 'number' ? data.lat : 41.2995,
      lng: typeof data.lng === 'number' ? data.lng : 69.2401,
    },
    address: String(data.address ?? ''),
    createdByName: String(data.createdByName ?? 'Кол-центр 102'),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function buildDemoDispatches(incidents: Incident[]): DispatchOrder[] {
  const active = incidents.filter(
    (i) => i.status === 'new' || i.status === 'in_progress'
  );
  const now = Date.now();
  return active.slice(0, 6).map((inc, idx) => ({
    id: `DSP-DEMO-${idx + 1}`,
    incidentId: inc.id,
    regionId: inc.regionId,
    targetCallsign:
      inc.regionId === 'tashkent'
        ? idx % 2 === 0
          ? 'Беркут-01'
          : 'Щит-04'
        : inc.regionId === 'samarkand'
          ? 'Регистан-02'
          : inc.regionId === 'bukhara'
            ? 'Минора-01'
            : inc.regionId === 'fergana'
              ? 'Водий-03'
              : inc.regionId === 'nukus'
                ? 'Арал-01'
                : 'Дежурный экипаж',
    message: `Выдвигайтесь по адресу ${inc.address}. ${inc.title}. Доложите по прибытии в кол-центр.`,
    priority: inc.severity,
    status: idx === 0 ? 'sent' : idx % 2 === 0 ? 'acknowledged' : 'sent',
    location: inc.location,
    address: inc.address,
    createdByName: 'Кол-центр 102',
    createdAt: new Date(now - (idx + 1) * 14 * 60000).toISOString(),
    updatedAt: new Date(now - (idx + 1) * 10 * 60000).toISOString(),
    isDemoPreview: true,
  }));
}

export function isValidPhotoUrl(url: string | undefined): url is string {
  if (!url) return false;
  return /^(\/api\/uploads\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)|https:\/\/.+)$/.test(url);
}

const SESSION_DISPATCHES_KEY = 'safemap_session_dispatches_v1';

function loadSessionDispatches(): DispatchOrder[] {
  try {
    const raw = window.localStorage.getItem(SESSION_DISPATCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as DispatchOrder[]) : [];
  } catch {
    return [];
  }
}

export function useFirestoreSafety(previewSnapshot: SafetyStateSnapshot) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [hasAdminDoc, setHasAdminDoc] = useState(false);

  const [fsIncidents, setFsIncidents] = useState<Incident[]>([]);
  const [fsPatrols, setFsPatrols] = useState<PatrolUnit[]>([]);
  const [fsAlerts, setFsAlerts] = useState<SafetyAlert[]>([]);
  const [fsDispatches, setFsDispatches] = useState<DispatchOrder[]>([]);
  const [sessionDispatches, setSessionDispatches] = useState<DispatchOrder[]>(() =>
    typeof window !== 'undefined' ? loadSessionDispatches() : []
  );

  const [incidentsLoaded, setIncidentsLoaded] = useState(false);
  const [patrolsLoaded, setPatrolsLoaded] = useState(false);
  const [alertsLoaded, setAlertsLoaded] = useState(false);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const previewRef = useRef(previewSnapshot);
  previewRef.current = previewSnapshot;

  useEffect(() => {
    try {
      window.localStorage.setItem(
        SESSION_DISPATCHES_KEY,
        JSON.stringify(sessionDispatches.slice(0, 40))
      );
    } catch {
      // Ignore storage quota issues.
    }
  }, [sessionDispatches]);

  // Auth listener & optional /admins/{uid} lookup.
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setHasAdminDoc(false);
        setAuthReady(true);
        return;
      }
      if (BOOTSTRAP_ADMIN_EMAIL && nextUser.emailVerified && nextUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL) {
        setHasAdminDoc(true);
        setAuthReady(true);
        return;
      }
      try {
        const snap = await getDoc(doc(db, 'admins', nextUser.uid));
        setHasAdminDoc(snap.exists());
      } catch {
        setHasAdminDoc(false);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsubscribe();
  }, []);

  const isAdmin = Boolean(
    user &&
      ((Boolean(BOOTSTRAP_ADMIN_EMAIL) && user.emailVerified && user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL) || hasAdminDoc)
  );

  // Realtime Firestore listeners with rule-matching filters and bounded limits.
  useEffect(() => {
    const incidentsQuery = query(
      collection(db, 'incidents'),
      where('status', 'in', ['new', 'in_progress', 'resolved', 'dismissed']),
      limit(80)
    );

    const patrolsQuery = query(
      collection(db, 'patrols'),
      where('status', 'in', ['available', 'en_route', 'on_scene', 'reserve']),
      limit(80)
    );

    const alertsQuery = query(
      collection(db, 'alerts'),
      where('severity', 'in', ['low', 'medium', 'high']),
      limit(40)
    );

    const dispatchesQuery = query(
      collection(db, 'dispatches'),
      where('status', 'in', ['sent', 'acknowledged', 'completed']),
      limit(60)
    );

    const unsubIncidents = onSnapshot(
      incidentsQuery,
      (snapshot) => {
        const items = snapshot.docs
          .map((d) => mapIncidentDoc(d.id, d.data()))
          .sort(
            (a, b) =>
              new Date(b.reportedAt).getTime() - new Date(a.reportedAt).getTime()
          );
        setFsIncidents(items);
        setIncidentsLoaded(true);
        setFirestoreError(null);
      },
      (err) => {
        setIncidentsLoaded(true);
        setFirestoreError('Не удалось синхронизировать обращения с базой данных.');
        console.error('Firestore incidents listener error:', err);
      }
    );

    const unsubPatrols = onSnapshot(
      patrolsQuery,
      (snapshot) => {
        const items = snapshot.docs
          .map((d) => mapPatrolDoc(d.id, d.data()))
          .sort((a, b) => a.callsign.localeCompare(b.callsign, 'ru'));
        setFsPatrols(items);
        setPatrolsLoaded(true);
      },
      (err) => {
        setPatrolsLoaded(true);
        console.error('Firestore patrols listener error:', err);
      }
    );

    const unsubAlerts = onSnapshot(
      alertsQuery,
      (snapshot) => {
        const items = snapshot.docs
          .map((d) => mapAlertDoc(d.id, d.data()))
          .sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        setFsAlerts(items);
        setAlertsLoaded(true);
      },
      (err) => {
        setAlertsLoaded(true);
        console.error('Firestore alerts listener error:', err);
      }
    );

    const unsubDispatches = onSnapshot(
      dispatchesQuery,
      (snapshot) => {
        const items = snapshot.docs
          .map((d) => mapDispatchDoc(d.id, d.data()))
          .sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        setFsDispatches(items);
      },
      (err) => {
        console.error('Firestore dispatches listener error:', err);
      }
    );

    return () => {
      unsubIncidents();
      unsubPatrols();
      unsubAlerts();
      unsubDispatches();
    };
  }, []);

  const hasFirestoreIncidents = fsIncidents.length > 0;
  const hasFirestorePatrols = fsPatrols.length > 0;
  const hasFirestoreAlerts = fsAlerts.length > 0;
  const canSeedDemoData = fsIncidents.length < 4 || fsPatrols.length < 4;

  const incidents = useMemo<Incident[]>(() => {
    if (fsIncidents.length >= 3) return fsIncidents;
    const byId = new Map<string, Incident>();
    for (const item of previewSnapshot.incidents) {
      byId.set(item.id, { ...item, isDemoPreview: true });
    }
    for (const real of fsIncidents) {
      byId.set(real.id, real);
    }
    return Array.from(byId.values()).sort(
      (a, b) =>
        new Date(b.reportedAt).getTime() - new Date(a.reportedAt).getTime()
    );
  }, [fsIncidents, previewSnapshot.incidents]);

  const patrols = useMemo<PatrolUnit[]>(() => {
    if (fsPatrols.length >= 3) return fsPatrols;
    const byId = new Map<string, PatrolUnit>();
    for (const item of previewSnapshot.patrols) {
      byId.set(item.id, { ...item, isDemoPreview: true });
    }
    for (const real of fsPatrols) {
      byId.set(real.id, real);
    }
    return Array.from(byId.values()).sort((a, b) =>
      a.callsign.localeCompare(b.callsign, 'ru')
    );
  }, [fsPatrols, previewSnapshot.patrols]);

  const alerts = useMemo<SafetyAlert[]>(() => {
    if (hasFirestoreAlerts) return fsAlerts;
    return previewSnapshot.alerts;
  }, [hasFirestoreAlerts, fsAlerts, previewSnapshot.alerts]);

  const dispatches = useMemo<DispatchOrder[]>(() => {
    const base: DispatchOrder[] =
      fsDispatches.length > 0 ? fsDispatches : buildDemoDispatches(incidents);
    const byId = new Map<string, DispatchOrder>();
    for (const item of base) {
      byId.set(item.id, item);
    }
    for (const s of sessionDispatches) {
      byId.set(s.id, s);
    }
    return Array.from(byId.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [fsDispatches, sessionDispatches, incidents]);

  const firestoreReady = incidentsLoaded && patrolsLoaded && alertsLoaded;

  const signInWithGoogle = useCallback(async () => {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
  }, []);

  const saveUserProfileToFirestore = useCallback(
    async (profile: UserProfile) => {
      const currentUser = auth.currentUser;
      if (!currentUser) return;
      const uid = currentUser.uid;
      const payload: Record<string, unknown> = {
        uid,
        displayName: profile.displayName.trim().slice(0, 100) || 'Пользователь',
        role: profile.role as UserRole,
        regionId: profile.regionId === 'all' ? 'tashkent' : profile.regionId,
        updatedAt: serverTimestamp(),
      };
      if (profile.callsign && profile.callsign.trim().length > 0) {
        payload.callsign = profile.callsign.trim().slice(0, 60);
      }
      try {
        await setDoc(doc(db, 'users', uid), payload, { merge: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
      }
    },
    []
  );

  const loadUserProfileFromFirestore = useCallback(async (uid: string) => {
    try {
      const snap = await getDoc(doc(db, 'users', uid));
      if (!snap.exists()) return null;
      const d = snap.data();
      return {
        uid,
        displayName: String(d.displayName ?? ''),
        role: (d.role as UserRole) ?? 'citizen',
        regionId: String(d.regionId ?? 'tashkent'),
        callsign: typeof d.callsign === 'string' ? d.callsign : undefined,
        registeredAt: timestampToIso(d.updatedAt),
      } satisfies UserProfile;
    } catch {
      return null;
    }
  }, []);

  const requireAdmin = useCallback(
    (actionLabel: string) => {
      if (!user) {
        throw new Error(
          `Войдите как оператор (Google) в панели карты, чтобы ${actionLabel}.`
        );
      }
      if (!isAdmin) {
        throw new Error(
          `У вашей учётной записи нет прав оператора для действия: ${actionLabel}.`
        );
      }
    },
    [user, isAdmin]
  );

  const createIncident = useCallback(
    async (input: CreateIncidentInput): Promise<Incident> => {
      const id = generateDocId('INC');
      const incidentRef = doc(db, 'incidents', id);
      const docPayload: Record<string, unknown> = {
        id,
        title: input.title.trim(),
        category: input.category,
        severity: input.severity,
        status: 'new',
        regionId: input.regionId === 'all' ? 'tashkent' : input.regionId,
        address: input.address.trim(),
        description: input.description.trim(),
        lat: Number(input.location.lat),
        lng: Number(input.location.lng),
        anonymous: Boolean(input.anonymous),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (isValidPhotoUrl(input.photoUrl)) {
        docPayload.photoUrl = input.photoUrl;
      }
      if (user?.uid) {
        docPayload.reporterUid = user.uid;
      }

      const trimmedContact = (input.reporterContact ?? '').trim();
      const shouldWritePrivateContact = !input.anonymous && trimmedContact.length >= 5;

      try {
        const batch = writeBatch(db);
        batch.set(incidentRef, docPayload);

        if (shouldWritePrivateContact) {
          const contactRef = doc(db, 'incidents', id, 'private', 'contact');
          const contactPayload: Record<string, unknown> = {
            reporterContact: trimmedContact.slice(0, 160),
            createdAt: serverTimestamp(),
          };
          if (user?.uid) {
            contactPayload.reporterUid = user.uid;
          }
          batch.set(contactRef, contactPayload);
        }

        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `incidents/${id}`);
      }

      const nowIso = new Date().toISOString();
      return {
        id,
        title: input.title.trim(),
        category: input.category,
        severity: input.severity,
        status: 'new',
        regionId: input.regionId === 'all' ? 'tashkent' : input.regionId,
        address: input.address.trim(),
        description: input.description.trim(),
        location: { lat: Number(input.location.lat), lng: Number(input.location.lng) },
        reportedAt: nowIso,
        updatedAt: nowIso,
        anonymous: Boolean(input.anonymous),
        photoUrl: isValidPhotoUrl(input.photoUrl) ? input.photoUrl : undefined,
        reporterUid: user?.uid ?? null,
      };
    },
    [user]
  );

  const updateIncidentStatus = useCallback(
    async (id: string, status: IncidentStatus) => {
      requireAdmin('менять статус обращений');
      const target = fsIncidents.find((i) => i.id === id);
      if (!target) {
        throw new Error(
          'Это демо-запись предпросмотра. Нажмите «Загрузить демо-данные», чтобы сохранить её в базу.'
        );
      }
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'incidents', id), {
          status,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `incidents/${id}`);
      }
    },
    [requireAdmin, fsIncidents]
  );

  const deleteIncident = useCallback(
    async (id: string) => {
      requireAdmin('удалять обращения');
      const target = fsIncidents.find((i) => i.id === id);
      if (!target) {
        throw new Error(
          'Это демо-запись предпросмотра. Сначала загрузите демо-данные в базу.'
        );
      }
      try {
        await deleteDoc(doc(db, 'incidents', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `incidents/${id}`);
      }
    },
    [requireAdmin, fsIncidents]
  );

  const dispatchNearestPatrol = useCallback(
    async (incidentId: string): Promise<{ patrol: PatrolUnit; etaMinutes: number }> => {
      requireAdmin('направлять патрули');
      const incident = fsIncidents.find((i) => i.id === incidentId);
      if (!incident) {
        throw new Error(
          'Это демо-запись предпросмотра. Нажмите «Загрузить демо-данные», чтобы работать с патрулями.'
        );
      }
      const match = findNearestAvailablePatrol(
        incident.location,
        fsPatrols,
        incident.regionId
      );
      if (!match) {
        throw new Error('Нет свободных патрульных экипажей в базе данных.');
      }

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'incidents', incidentId), {
          status: 'in_progress',
          assignedPatrolId: match.patrol.id,
          estimatedEtaMinutes: match.etaMinutes,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'patrols', match.patrol.id), {
          status: 'en_route',
          assignedIncidentId: incidentId,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `incidents/${incidentId}`);
      }

      return { patrol: match.patrol, etaMinutes: match.etaMinutes };
    },
    [requireAdmin, fsIncidents, fsPatrols]
  );

  const createDispatchOrder = useCallback(
    async (input: CreateDispatchInput): Promise<{ order: DispatchOrder; syncedCloud: boolean }> => {
      const id = generateDocId('DSP');
      const nowIso = new Date().toISOString();
      const regionId = input.regionId === 'all' ? 'tashkent' : input.regionId;
      const order: DispatchOrder = {
        id,
        incidentId: sanitizeId(input.incidentId, 'INC'),
        regionId,
        targetCallsign: input.targetCallsign.trim().slice(0, 60),
        message: input.message.trim().slice(0, 600),
        priority: input.priority,
        status: 'sent',
        location: input.location,
        address: input.address.trim().slice(0, 200),
        createdByName: input.createdByName.trim().slice(0, 100) || 'Кол-центр 102',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      if (isAdmin) {
        try {
          const batch = writeBatch(db);
          batch.set(doc(db, 'dispatches', id), {
            id,
            incidentId: order.incidentId,
            regionId: order.regionId,
            targetCallsign: order.targetCallsign,
            message: order.message,
            priority: order.priority,
            status: 'sent',
            lat: Number(order.location.lat),
            lng: Number(order.location.lng),
            address: order.address,
            createdByName: order.createdByName,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
          return { order, syncedCloud: true };
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `dispatches/${id}`);
        }
      }

      // MVP local session mode when operator is not signed in via verified Google account.
      setSessionDispatches((prev) => [{ ...order, isDemoPreview: true }, ...prev]);
      return { order: { ...order, isDemoPreview: true }, syncedCloud: false };
    },
    [isAdmin]
  );

  const updateDispatchStatus = useCallback(
    async (id: string, status: DispatchStatus): Promise<boolean> => {
      const inCloud = fsDispatches.some((d) => d.id === id);
      if (inCloud && isAdmin) {
        try {
          const batch = writeBatch(db);
          batch.update(doc(db, 'dispatches', id), {
            status,
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
          return true;
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `dispatches/${id}`);
        }
      }

      const nowIso = new Date().toISOString();
      setSessionDispatches((prev) => {
        const exists = prev.some((d) => d.id === id);
        if (exists) {
          return prev.map((d) => (d.id === id ? { ...d, status, updatedAt: nowIso } : d));
        }
        const fromCurrent = dispatches.find((d) => d.id === id);
        if (!fromCurrent) return prev;
        return [{ ...fromCurrent, status, updatedAt: nowIso, isDemoPreview: true }, ...prev];
      });
      return false;
    },
    [fsDispatches, isAdmin, dispatches]
  );

  const updatePatrolStatus = useCallback(
    async (id: string, status: PatrolStatus) => {
      requireAdmin('менять статус патруля');
      const target = fsPatrols.find((p) => p.id === id);
      if (!target) {
        throw new Error(
          'Это демо-экипаж предпросмотра. Сначала загрузите демо-данные в базу.'
        );
      }
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'patrols', id), {
          status,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `patrols/${id}`);
      }
    },
    [requireAdmin, fsPatrols]
  );

  const createPatrol = useCallback(
    async (input: CreatePatrolInput): Promise<PatrolUnit> => {
      requireAdmin('добавлять патрульные экипажи');
      const id = generateDocId('PAT');
      const payload: Record<string, unknown> = {
        id,
        callsign: input.callsign.trim(),
        type: input.type,
        regionId: input.regionId === 'all' ? 'tashkent' : input.regionId,
        district: input.district.trim(),
        status: 'available',
        lat: Number(input.location.lat),
        lng: Number(input.location.lng),
        officersCount: Math.min(10, Math.max(1, Math.round(input.officersCount))),
        updatedAt: serverTimestamp(),
      };
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'patrols', id), payload);
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `patrols/${id}`);
      }
      return {
        id,
        callsign: input.callsign.trim(),
        type: input.type,
        regionId: input.regionId === 'all' ? 'tashkent' : input.regionId,
        district: input.district.trim(),
        status: 'available',
        location: { lat: Number(input.location.lat), lng: Number(input.location.lng) },
        officersCount: Math.min(10, Math.max(1, Math.round(input.officersCount))),
        updatedAt: new Date().toISOString(),
      };
    },
    [requireAdmin]
  );

  const seedDemoData = useCallback(async () => {
    requireAdmin('загружать демо-данные');
    setSeeding(true);
    try {
      const snap = previewRef.current;
      const batch = writeBatch(db);

      const sampleIncidents = snap.incidents.slice(0, 8);
      for (const item of sampleIncidents) {
        const id = sanitizeId(item.id, 'INC');
        const docData: Record<string, unknown> = {
          id,
          title: item.title.slice(0, 140),
          category: item.category,
          severity: item.severity,
          status: item.status,
          regionId: item.regionId,
          address: item.address.slice(0, 200),
          description: item.description.slice(0, 1200),
          lat: item.location.lat,
          lng: item.location.lng,
          anonymous: Boolean(item.anonymous),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (isValidPhotoUrl(item.photoUrl)) {
          docData.photoUrl = item.photoUrl;
        }
        if (item.assignedPatrolId) {
          docData.assignedPatrolId = sanitizeId(item.assignedPatrolId, 'PAT');
        }
        if (
          typeof item.estimatedEtaMinutes === 'number' &&
          item.estimatedEtaMinutes >= 1 &&
          item.estimatedEtaMinutes <= 240
        ) {
          docData.estimatedEtaMinutes = item.estimatedEtaMinutes;
        }
        batch.set(doc(db, 'incidents', id), docData);
      }

      const samplePatrols = snap.patrols.slice(0, 10);
      for (const p of samplePatrols) {
        const id = sanitizeId(p.id, 'PAT');
        const pData: Record<string, unknown> = {
          id,
          callsign: p.callsign.slice(0, 60),
          type: p.type,
          regionId: p.regionId,
          district: p.district.slice(0, 120),
          status: p.status,
          lat: p.location.lat,
          lng: p.location.lng,
          officersCount: Math.min(10, Math.max(1, Math.round(p.officersCount))),
          updatedAt: serverTimestamp(),
        };
        if (p.assignedIncidentId) {
          pData.assignedIncidentId = sanitizeId(p.assignedIncidentId, 'INC');
        }
        batch.set(doc(db, 'patrols', id), pData);
      }

      const sampleAlerts = snap.alerts.slice(0, 3);
      for (const a of sampleAlerts) {
        const id = sanitizeId(a.id, 'ALT');
        batch.set(doc(db, 'alerts', id), {
          id,
          regionId: a.regionId,
          severity: a.severity,
          title: a.title.slice(0, 160),
          message: a.message.slice(0, 600),
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'seed_demo_data');
    } finally {
      setSeeding(false);
    }
  }, [requireAdmin]);

  return {
    user,
    authReady,
    isAdmin,
    incidents,
    patrols,
    alerts,
    dispatches,
    hasFirestoreIncidents,
    hasFirestorePatrols,
    canSeedDemoData,
    firestoreReady,
    firestoreError,
    seeding,
    signInWithGoogle,
    signOutUser,
    saveUserProfileToFirestore,
    loadUserProfileFromFirestore,
    createIncident,
    updateIncidentStatus,
    deleteIncident,
    dispatchNearestPatrol,
    createDispatchOrder,
    updateDispatchStatus,
    updatePatrolStatus,
    createPatrol,
    seedDemoData,
  };
}
