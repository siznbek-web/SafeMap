import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AIAnalysisReport,
  CreateDispatchInput,
  CreateIncidentInput,
  CreatePatrolInput,
  DispatchOrder,
  DispatchStatus,
  Incident,
  IncidentStatus,
  LatLngPoint,
  PatrolStatus,
  UserProfile,
  UserRole,
  ViewTab,
} from './types/safety.ts';
import {
  computeRiskZones,
  getRegionBounds,
  UZBEKISTAN_MAP_BOUNDS,
} from './utils/safetyLogic.ts';
import { useSafetySocket } from './hooks/useSafetySocket.ts';
import { useFirestoreSafety } from './hooks/useFirestoreSafety.ts';
import { useLanguage } from './i18n/LanguageContext.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { rememberMyReport } from './components/MyReportsTracker.tsx';
import { TopBar } from './components/TopBar.tsx';
import { SnowOverlay } from './components/SnowOverlay.tsx';
import { SafetyMapView } from './components/SafetyMapView.tsx';
import { IncidentsView } from './components/IncidentsView.tsx';
import { PatrolsView } from './components/PatrolsView.tsx';
import { AnalyticsView } from './components/AnalyticsView.tsx';
import { AboutRoiView } from './components/AboutRoiView.tsx';
import { CitizenReportView } from './components/CitizenReportView.tsx';
import { SafeRouteView } from './components/SafeRouteView.tsx';
import { OfficerOrdersView } from './components/OfficerOrdersView.tsx';
import { ReportIncidentModal } from './components/ReportIncidentModal.tsx';
import { AddPatrolModal } from './components/AddPatrolModal.tsx';
import { SendDispatchModal } from './components/SendDispatchModal.tsx';
import { SosModal } from './components/SosModal.tsx';
import { WorkspaceSkeleton } from './components/WorkspaceSkeleton.tsx';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

// The map runs on OpenStreetMap tiles (no key, no quota); the value only marks the map as enabled.
const MAPS_API_KEY = 'openstreetmap';
const PROFILE_STORAGE_KEY = 'safemap_user_profile_v1';
const SNOW_STORAGE_KEY = 'safemap_snow_enabled_v1';

interface ToastItem {
  id: number;
  tone: 'info' | 'error' | 'success';
  message: string;
}

function loadStoredProfile(): UserProfile | null {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    if (
      !parsed ||
      !parsed.displayName ||
      !parsed.regionId ||
      (parsed.role !== 'citizen' &&
        parsed.role !== 'officer' &&
        parsed.role !== 'call_center')
    ) {
      return null;
    }
    return {
      uid: parsed.uid,
      displayName: parsed.displayName,
      role: parsed.role,
      regionId: parsed.regionId,
      callsign: parsed.callsign,
      phone: parsed.phone,
      district: parsed.district,
      registeredAt: parsed.registeredAt ?? new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function loadSnowPreference(): boolean {
  try {
    // Festive snow is opt-in: an emergency service should open calm and neutral.
    return window.localStorage.getItem(SNOW_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function getDefaultTabForRole(role: UserRole): ViewTab {
  if (role === 'citizen') return 'citizen_report';
  return 'map';
}

function formatActionError(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    if (err.message.trim().startsWith('{')) {
      return fallback;
    }
    return err.message;
  }
  return fallback;
}

export default function App() {
  const { t } = useLanguage();
  const { state, isLoading, loadError, connectionState, refetch } = useSafetySocket();
  const fs = useFirestoreSafety(state);

  const [snowEnabled, setSnowEnabled] = useState<boolean>(() =>
    typeof window !== 'undefined' ? loadSnowPreference() : false
  );
  const [profile, setProfile] = useState<UserProfile | null>(() =>
    typeof window !== 'undefined' ? loadStoredProfile() : null
  );
  const [activeTab, setActiveTab] = useState<ViewTab>(() => {
    const stored = typeof window !== 'undefined' ? loadStoredProfile() : null;
    return stored ? getDefaultTabForRole(stored.role) : 'map';
  });
  const [selectedRegionId, setSelectedRegionId] = useState<string>(() => {
    const stored = typeof window !== 'undefined' ? loadStoredProfile() : null;
    if (!stored) return 'tashkent';
    return stored.role === 'call_center' ? 'all' : stored.regionId;
  });

  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [selectedPatrolId, setSelectedPatrolId] = useState<string | null>(null);
  const [focusTriggerKey, setFocusTriggerKey] = useState('init');

  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportInitialPoint, setReportInitialPoint] = useState<LatLngPoint | null>(null);
  const [sosModalOpen, setSosModalOpen] = useState(false);
  const [sosFallbackPoint, setSosFallbackPoint] = useState<LatLngPoint>({ lat: 41.2995, lng: 69.2401 });
  const [dispatchTargetIncident, setDispatchTargetIncident] = useState<Incident | null>(null);
  const [pickMode, setPickMode] = useState(false);
  const [addPatrolModalOpen, setAddPatrolModalOpen] = useState(false);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [toast, setToast] = useState<ToastItem | null>(null);

  const toggleSnow = useCallback(() => {
    setSnowEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SNOW_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage quota errors.
      }
      return next;
    });
  }, []);

  const showToast = useCallback(
    (message: string, tone: ToastItem['tone'] = 'info') => {
      const id = Date.now();
      setToast({ id, tone, message });
      window.setTimeout(() => {
        setToast((curr) => (curr?.id === id ? null : curr));
      }, 4600);
    },
    []
  );

  // PWA home-screen shortcuts: /?action=sos and /?action=report
  useEffect(() => {
    if (!profile) return;
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    if (action === 'sos') setSosModalOpen(true);
    else if (action === 'report' && profile.role !== 'officer') setReportModalOpen(true);
    if (action) {
      params.delete('action');
      const qs = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
    }
  }, [profile]);

  useEffect(() => {
    const handleQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  const persistProfile = useCallback((next: UserProfile | null) => {
    setProfile(next);
    try {
      if (next) {
        window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
      } else {
        window.localStorage.removeItem(PROFILE_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota issues.
    }
  }, []);

  const enterWorkspace = useCallback(
    (nextProfile: UserProfile) => {
      persistProfile(nextProfile);
      setActiveTab(getDefaultTabForRole(nextProfile.role));
      setSelectedRegionId(
        nextProfile.role === 'call_center' ? 'all' : nextProfile.regionId
      );
      setSelectedIncidentId(null);
      setSelectedPatrolId(null);
      setFocusTriggerKey(`enter-${nextProfile.role}-${nextProfile.regionId}-${Date.now()}`);
    },
    [persistProfile]
  );

  const handleRegister = (nextProfile: UserProfile) => {
    enterWorkspace(nextProfile);
    if (fs.user) {
      void fs.saveUserProfileToFirestore({ ...nextProfile, uid: fs.user.uid }).catch(() => {});
    }
    showToast(
      t(`Добро пожаловать, ${nextProfile.displayName}!`, `Xush kelibsiz, ${nextProfile.displayName}!`),
      'success'
    );
  };

  const handleGoogleSignInFromLanding = async (
    selectedRole: UserRole,
    selectedRegionIdChoice: string,
    callsign?: string
  ) => {
    const authUser = await fs.signInWithGoogle();
    const existing = await fs.loadUserProfileFromFirestore(authUser.uid);
    const nextProfile: UserProfile = {
      uid: authUser.uid,
      displayName:
        existing?.displayName ||
        authUser.displayName ||
        authUser.email?.split('@')[0] ||
        t('Пользователь', 'Foydalanuvchi'),
      role: existing?.role || selectedRole,
      regionId: existing?.regionId || selectedRegionIdChoice,
      callsign:
        (existing?.role || selectedRole) === 'officer'
          ? callsign || existing?.callsign
          : undefined,
      registeredAt: new Date().toISOString(),
    };
    await fs.saveUserProfileToFirestore(nextProfile);
    enterWorkspace(nextProfile);
    showToast(
      t(
        'Вход через Google выполнен, профиль синхронизирован.',
        'Google orqali kirildi, profil sinxronlashtirildi.'
      ),
      'success'
    );
  };

  const handleSwitchProfile = () => {
    persistProfile(null);
    setPickMode(false);
    setReportModalOpen(false);
    setDispatchTargetIncident(null);
  };

  const handleSignIn = async () => {
    try {
      await fs.signInWithGoogle();
      showToast(
        t('Вы вошли в систему через Google.', 'Google orqali tizimga kirdingiz.'),
        'success'
      );
    } catch (err) {
      showToast(
        formatActionError(
          err,
          t('Не удалось выполнить вход через Google.', 'Google orqali kirib bo‘lmadi.')
        ),
        'error'
      );
    }
  };

  const handleSignOut = async () => {
    try {
      await fs.signOutUser();
      showToast(
        t('Вы вышли из учётной записи Google.', 'Google hisobidan chiqdingiz.'),
        'info'
      );
    } catch {
      showToast(
        t('Не удалось выйти из учётной записи.', 'Hisobdan chiqib bo‘lmadi.'),
        'error'
      );
    }
  };

  const handleSeedDemoData = async () => {
    try {
      await fs.seedDemoData();
      showToast(
        t(
          'Демонстрационные данные успешно сохранены в базу.',
          'Demo ma’lumotlar bazaga muvaffaqiyatli saqlandi.'
        ),
        'success'
      );
    } catch (err) {
      showToast(
        formatActionError(
          err,
          t(
            'Не удалось загрузить демо-данные в базу.',
            'Demo ma’lumotlarni bazaga yuklab bo‘lmadi.'
          )
        ),
        'error'
      );
    }
  };

  const riskZones = useMemo(
    () => computeRiskZones(fs.incidents),
    [fs.incidents]
  );

  const unreadOfficerOrders = useMemo(() => {
    if (!profile || profile.role !== 'officer') return 0;
    return fs.dispatches.filter(
      (d) => d.regionId === profile.regionId && d.status === 'sent'
    ).length;
  }, [fs.dispatches, profile]);

  const handleCreateIncident = async (payload: CreateIncidentInput) => {
    let created;
    try {
      created = await fs.createIncident(payload);
    } catch (err) {
      throw new Error(
        formatActionError(
          err,
          t(
            'Не удалось сохранить обращение в базу данных.',
            'Murojaatni ma’lumotlar bazasiga saqlab bo‘lmadi.'
          )
        )
      );
    }
    rememberMyReport(created.id);
    if (profile?.role !== 'citizen') {
      setSelectedRegionId(created.regionId);
      setSelectedIncidentId(created.id);
      setSelectedPatrolId(null);
      setFocusTriggerKey(`created-${created.id}`);
      setActiveTab('map');
    }
    showToast(
      t(
        `Сообщение ${created.id} сохранено и передано диспетчерам 102.`,
        `${created.id} xabari saqlandi va 102 dispetcherlariga yuborildi.`
      ),
      'success'
    );
  };

  const handleUpdateIncidentStatus = async (id: string, status: IncidentStatus) => {
    try {
      await fs.updateIncidentStatus(id, status);
      showToast(
        t(`Статус обращения ${id} обновлён.`, `${id} murojaati holati yangilandi.`),
        'success'
      );
    } catch (err) {
      showToast(
        formatActionError(
          err,
          t('Не удалось обновить статус инцидента.', 'Hodisa holatini yangilab bo‘lmadi.')
        ),
        'error'
      );
    }
  };

  const handleDeleteIncident = async (id: string) => {
    try {
      await fs.deleteIncident(id);
      if (selectedIncidentId === id) setSelectedIncidentId(null);
      showToast(
        t(`Обращение ${id} удалено.`, `${id} murojaati o‘chirildi.`),
        'info'
      );
    } catch (err) {
      showToast(
        formatActionError(
          err,
          t('Не удалось удалить обращение.', 'Murojaatni o‘chirib bo‘lmadi.')
        ),
        'error'
      );
    }
  };

  const handleDispatchNearest = async (incidentId: string) => {
    try {
      const result = await fs.dispatchNearestPatrol(incidentId);
      showToast(
        t(
          `Экипаж ${result.patrol.callsign} направлен (~${result.etaMinutes} мин).`,
          `${result.patrol.callsign} ekipaji yuborildi (~${result.etaMinutes} daq).`
        ),
        'success'
      );
    } catch (err) {
      showToast(
        formatActionError(
          err,
          t('Не удалось направить патруль.', 'Patrulni yuborib bo‘lmadi.')
        ),
        'error'
      );
    }
  };

  const handleSendDispatchOrder = async (input: CreateDispatchInput) => {
    const res = await fs.createDispatchOrder(input);
    showToast(
      res.syncedCloud
        ? t(
            `Задание ${res.order.id} отправлено офицеру (${res.order.targetCallsign}).`,
            `${res.order.id} topshirig‘i ofitserga yuborildi (${res.order.targetCallsign}).`
          )
        : t(
            `Задание ${res.order.id} создано в текущей сессии (${res.order.targetCallsign}).`,
            `${res.order.id} topshirig‘i joriy seansda yaratildi (${res.order.targetCallsign}).`
          ),
      'success'
    );
  };

  const handleUpdateDispatchStatus = async (id: string, status: DispatchStatus) => {
    try {
      await fs.updateDispatchStatus(id, status);
      showToast(
        status === 'acknowledged'
          ? t(
              'Выезд подтверждён. Следуйте по маршруту.',
              'Chiqish tasdiqlandi. Marshrut bo‘yicha harakatlaning.'
            )
          : t(
              'Задание отмечено как выполненное.',
              'Topshiriq bajarilgan deb belgilandi.'
            ),
        'success'
      );
    } catch (err) {
      showToast(
        formatActionError(
          err,
          t('Не удалось обновить статус задания.', 'Topshiriq holatini yangilab bo‘lmadi.')
        ),
        'error'
      );
    }
  };

  const handleUpdatePatrolStatus = async (id: string, status: PatrolStatus) => {
    try {
      await fs.updatePatrolStatus(id, status);
      showToast(
        t('Статус патрульного экипажа обновлён.', 'Patrul ekipaji holati yangilandi.'),
        'success'
      );
    } catch (err) {
      showToast(
        formatActionError(
          err,
          t('Не удалось обновить статус патруля.', 'Patrul holatini yangilab bo‘lmadi.')
        ),
        'error'
      );
    }
  };

  const handleCreatePatrol = async (payload: CreatePatrolInput) => {
    let created;
    try {
      created = await fs.createPatrol(payload);
    } catch (err) {
      throw new Error(
        formatActionError(
          err,
          t('Не удалось добавить патруль.', 'Patrul qo‘shib bo‘lmadi.')
        )
      );
    }
    showToast(
      t(
        `Экипаж ${created.callsign} добавлен на смену.`,
        `${created.callsign} ekipaji navbatga qo‘shildi.`
      ),
      'success'
    );
  };

  const handleRunAiAnalysis = async (regionId: string) => {
    const response = await fetch('/api/ai/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ regionId }),
    });
    const data = (await response.json()) as AIAnalysisReport & { message?: string };
    if (!response.ok) {
      throw new Error(
        data.message ??
          t('Не удалось выполнить ИИ-анализ.', 'SI tahlilini bajarib bo‘lmadi.')
      );
    }
    showToast(
      t('Прогноз и рекомендации ИИ обновлены.', 'SI prognozi va tavsiyalari yangilandi.'),
      'success'
    );
  };

  const handleFocusOrderOnMap = (order: DispatchOrder) => {
    setSelectedRegionId(order.regionId);
    setSelectedIncidentId(order.incidentId);
    setSelectedPatrolId(null);
    setFocusTriggerKey(`order-${order.id}-${Date.now()}`);
    setActiveTab('map');
  };

  const quotaBanner = mapsQuotaExceeded && (
    <div className="sticky top-0 z-50 border-b border-amber-200 bg-amber-50/95 px-4 py-2 text-center text-xs text-amber-900 backdrop-blur-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold underline"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  );

  const ToastIcon =
    toast?.tone === 'error' ? AlertCircle : toast?.tone === 'success' ? CheckCircle2 : Info;
  const toastNode = toast && (
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      className={`toast-host toast-enter fixed bottom-4 left-4 right-4 z-[60] flex items-start gap-3 overflow-hidden rounded-2xl bg-white py-3 pl-3.5 pr-2 text-sm text-slate-900 shadow-xl ring-1 ring-slate-900/5 sm:left-auto sm:right-5 sm:bottom-5 sm:w-[380px] ${
        toast.tone === 'error'
          ? 'text-red-700'
          : toast.tone === 'success'
            ? 'text-emerald-700'
            : 'text-blue-700'
      }`}
    >
      <span
        className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
          toast.tone === 'error' ? 'bg-red-50' : toast.tone === 'success' ? 'bg-emerald-50' : 'bg-blue-50'
        }`}
        aria-hidden="true"
      >
        <ToastIcon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="text-[13px] font-semibold">
          {toast.tone === 'error'
            ? t('Внимание', 'Diqqat')
            : toast.tone === 'success'
              ? t('Готово', 'Tayyor')
              : t('Уведомление', 'Bildirishnoma')}
        </div>
        <div className="mt-0.5 text-[13px] leading-snug text-slate-700">{toast.message}</div>
      </div>
      <button
        type="button"
        onClick={() => setToast(null)}
        aria-label={t('Закрыть уведомление', 'Bildirishnomani yopish')}
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
      <span className="toast-progress" aria-hidden="true" />
    </div>
  );

  if (!profile) {
    return (
      <>
        <SnowOverlay enabled={snowEnabled} />
        {quotaBanner}
        <LandingPage
          snowEnabled={snowEnabled}
          onToggleSnow={toggleSnow}
          onRegister={handleRegister}
          onGoogleSignIn={handleGoogleSignInFromLanding}
          googleUserEmail={fs.user?.email ?? null}
          incidents={fs.incidents}
          patrols={fs.patrols}
        />
        {toastNode}
      </>
    );
  }

  const isOfficer = profile.role === 'officer';
  const effectiveMapRegionId = isOfficer ? profile.regionId : selectedRegionId;
  const effectiveMapBounds = isOfficer
    ? getRegionBounds(profile.regionId)
    : UZBEKISTAN_MAP_BOUNDS;
  const effectiveMinZoom = isOfficer ? 10 : 6;

  return (
    <div className="frost-canvas has-tabbar flex min-h-screen flex-col text-slate-900">
      {quotaBanner}

      <TopBar
        profile={profile}
        activeTab={activeTab}
        unreadOrdersCount={unreadOfficerOrders}
        onTabChange={setActiveTab}
        onOpenSos={() => setSosModalOpen(true)}
        onOpenReport={() => {
          setPickMode(false);
          setReportInitialPoint(null);
          setReportModalOpen(true);
        }}
        onSwitchProfile={handleSwitchProfile}
      />

      {(loadError || fs.firestoreError) && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-red-200 bg-red-50/95 px-4 py-2.5 text-sm text-red-800 backdrop-blur-sm"
        >
          <span>{fs.firestoreError ?? loadError}</span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="btn-tactile rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-800 hover:bg-red-100 cursor-pointer"
          >
            {t('Повторить', 'Qayta urinish')}
          </button>
        </div>
      )}

      {(isLoading || !fs.firestoreReady) && fs.incidents.length === 0 ? (
        <WorkspaceSkeleton
          label={t(
            'Загрузка оперативной сводки SafeMap AI...',
            'SafeMap AI tezkor ma’lumotlari yuklanmoqda...'
          )}
        />
      ) : profile.role === 'citizen' ? (
        activeTab === 'safe_route' ? (
          <SafeRouteView
            profile={profile}
            incidents={fs.incidents}
            mapsApiKey={MAPS_API_KEY}
            mapsQuotaExceeded={mapsQuotaExceeded}
          />
        ) : (
          <CitizenReportView
            profile={profile}
            incidents={fs.incidents}
            alerts={fs.alerts}
            mapsApiKey={MAPS_API_KEY}
            mapsQuotaExceeded={mapsQuotaExceeded}
            onOpenReportModal={(pt) => {
              setReportInitialPoint(pt);
              setReportModalOpen(true);
            }}
            onOpenSos={(pt) => {
              setSosFallbackPoint(pt);
              setSosModalOpen(true);
            }}
            onOpenSafeRoute={() => setActiveTab('safe_route')}
          />
        )
      ) : profile.role === 'officer' && activeTab === 'officer_orders' ? (
        <OfficerOrdersView
          profile={profile}
          dispatches={fs.dispatches}
          onFocusOrderOnMap={handleFocusOrderOnMap}
          onUpdateOrderStatus={handleUpdateDispatchStatus}
        />
      ) : activeTab === 'map' ? (
        <SafetyMapView
          incidents={
            isOfficer
              ? fs.incidents.filter((i) => i.regionId === profile.regionId)
              : fs.incidents
          }
          patrols={
            isOfficer
              ? fs.patrols.filter((p) => p.regionId === profile.regionId)
              : fs.patrols
          }
          riskZones={
            isOfficer
              ? riskZones.filter((z) => z.regionId === profile.regionId)
              : riskZones
          }
          alerts={
            isOfficer
              ? fs.alerts.filter((a) => a.regionId === profile.regionId)
              : fs.alerts
          }
          connectionState={connectionState}
          connectedClients={state.connectedClients}
          selectedRegionId={effectiveMapRegionId}
          onRegionChange={(regionId) => {
            if (isOfficer) return;
            setSelectedRegionId(regionId);
            setFocusTriggerKey(`region-${Date.now()}`);
          }}
          selectedIncidentId={selectedIncidentId}
          onSelectIncident={setSelectedIncidentId}
          selectedPatrolId={selectedPatrolId}
          onSelectPatrol={setSelectedPatrolId}
          pickMode={pickMode}
          onCancelPickMode={() => {
            setPickMode(false);
            setReportModalOpen(true);
          }}
          onMapPointPicked={(point) => {
            setPickMode(false);
            setReportInitialPoint(point);
            setReportModalOpen(true);
          }}
          onDispatchNearest={handleDispatchNearest}
          onUpdateIncidentStatus={handleUpdateIncidentStatus}
          onUpdatePatrolStatus={handleUpdatePatrolStatus}
          onOpenReportAt={(point) => {
            setReportInitialPoint(point);
            setReportModalOpen(true);
          }}
          focusTriggerKey={focusTriggerKey}
          mapsApiKey={MAPS_API_KEY}
          mapsQuotaExceeded={mapsQuotaExceeded}
          userRole={profile.role}
          mapBounds={effectiveMapBounds}
          minZoom={effectiveMinZoom}
          regionLocked={isOfficer}
          onSendDispatch={
            profile.role === 'call_center'
              ? (inc) => setDispatchTargetIncident(inc)
              : undefined
          }
          user={fs.user ? { email: fs.user.email, displayName: fs.user.displayName } : null}
          isAdmin={fs.isAdmin}
          canSeedDemoData={fs.canSeedDemoData}
          seeding={fs.seeding}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onSeedDemoData={handleSeedDemoData}
        />
      ) : activeTab === 'incidents' ? (
        <IncidentsView
          incidents={fs.incidents}
          patrols={fs.patrols}
          onFocusOnMap={(inc) => {
            setSelectedRegionId(inc.regionId);
            setSelectedIncidentId(inc.id);
            setSelectedPatrolId(null);
            setFocusTriggerKey(`focus-inc-${inc.id}-${Date.now()}`);
            setActiveTab('map');
          }}
          onDispatchNearest={handleDispatchNearest}
          onUpdateStatus={handleUpdateIncidentStatus}
          onDelete={handleDeleteIncident}
          onOpenReport={() => setReportModalOpen(true)}
        />
      ) : activeTab === 'patrols' ? (
        <PatrolsView
          patrols={fs.patrols}
          incidents={fs.incidents}
          onFocusOnMap={(patrol) => {
            setSelectedRegionId(patrol.regionId);
            setSelectedPatrolId(patrol.id);
            setSelectedIncidentId(null);
            setFocusTriggerKey(`focus-pat-${patrol.id}-${Date.now()}`);
            setActiveTab('map');
          }}
          onUpdateStatus={handleUpdatePatrolStatus}
          onOpenAddPatrol={() => setAddPatrolModalOpen(true)}
        />
      ) : activeTab === 'about' ? (
        <AboutRoiView
          incidents={fs.incidents}
          patrols={fs.patrols}
          riskZonesCount={riskZones.length}
        />
      ) : (
        <AnalyticsView
          incidents={fs.incidents}
          patrols={fs.patrols}
          riskZones={riskZones}
          aiReport={state.lastAiReport}
          onRunAnalysis={handleRunAiAnalysis}
          onFocusRegion={(regionId) => {
            setSelectedRegionId(regionId);
            setSelectedIncidentId(null);
            setSelectedPatrolId(null);
            setFocusTriggerKey(`ai-region-${regionId}-${Date.now()}`);
            setActiveTab('map');
          }}
        />
      )}

      <ReportIncidentModal
        isOpen={reportModalOpen}
        initialLocation={reportInitialPoint}
        onClose={() => setReportModalOpen(false)}
        onRequestMapPick={() => {
          setReportModalOpen(false);
          setActiveTab(profile.role === 'citizen' ? 'citizen_report' : 'map');
          setPickMode(true);
        }}
        onSubmit={handleCreateIncident}
      />

      <AddPatrolModal
        isOpen={addPatrolModalOpen}
        onClose={() => setAddPatrolModalOpen(false)}
        onSubmit={handleCreatePatrol}
      />

      <SendDispatchModal
        incident={dispatchTargetIncident}
        patrols={fs.patrols}
        operatorName={profile.displayName}
        onClose={() => setDispatchTargetIncident(null)}
        onSubmit={handleSendDispatchOrder}
      />

      <SosModal
        isOpen={sosModalOpen}
        profile={profile}
        fallbackLocation={sosFallbackPoint}
        onClose={() => setSosModalOpen(false)}
        onConfirmSos={async (payload) => {
          await handleCreateIncident(payload);
          showToast(
            t(
              'Экстренный сигнал SOS передан в кол-центр 102.',
              'Favqulodda SOS signali 102 koll-markaziga uzatildi.'
            ),
            'error'
          );
        }}
      />

      {toastNode}
    </div>
  );
}
