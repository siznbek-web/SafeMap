export type IncidentCategory =
  | 'traffic'
  | 'public_order'
  | 'theft'
  | 'road_hazard'
  | 'fire_emergency'
  | 'lighting'
  | 'other';

export type SeverityLevel = 'low' | 'medium' | 'high';

export type IncidentStatus = 'new' | 'in_progress' | 'resolved' | 'dismissed';

export type PatrolStatus = 'available' | 'en_route' | 'on_scene' | 'reserve';

export type PatrolType = 'car' | 'foot' | 'traffic';

export type ViewTab =
  | 'map'
  | 'incidents'
  | 'patrols'
  | 'analytics'
  | 'about'
  | 'citizen_report'
  | 'safe_route'
  | 'officer_orders';

export type Language = 'ru' | 'uz';

export type ForecastHorizon = 'now' | '24h' | '7d';

export interface ForecastSlot {
  id: string;
  label: string;
  riskIndex: number;
  expectedIncidents: number;
  dominantCategory: IncidentCategory;
  isPeak: boolean;
}

export interface ForecastRegionAdvice {
  regionId: string;
  activeCount: number;
  patrolCount: number;
  projectedLoad: number;
  recommendedExtraPatrols: number;
  riskLevel: SeverityLevel;
}

export interface ForecastResult {
  horizon: ForecastHorizon;
  slots: ForecastSlot[];
  peakSlot: ForecastSlot;
  averageIndex: number;
  totalExpected: number;
  regionAdvice: ForecastRegionAdvice[];
}

export interface RoiInputs {
  districtsCount: number;
  patrolsPerDistrict: number;
  avgResponseMinutes: number;
  targetReductionPct: number;
  shiftHourlyCostUzs: number;
  pilotBudgetMlnUzs: number;
}

export interface RoiMonthlyPoint {
  month: number;
  cumulativeSavingsMln: number;
  investmentMln: number;
}

export interface RoiResult {
  totalPatrols: number;
  annualFuelAndTimeSavingsMln: number;
  annualPreventedDelayValueMln: number;
  annualGrossSavingsMln: number;
  paybackMonths: number;
  netYear1Mln: number;
  roiPercent: number;
  minutesSavedPerCall: number;
  monthlyCurve: RoiMonthlyPoint[];
}

export type UserRole = 'citizen' | 'officer' | 'call_center';

export type DispatchStatus = 'sent' | 'acknowledged' | 'completed';

export type RouteMode = 'walk' | 'drive';

export interface MapBounds {
  north: number;
  south: number;
  west: number;
  east: number;
}

export interface UserProfile {
  uid?: string;
  displayName: string;
  role: UserRole;
  regionId: string;
  callsign?: string;
  phone?: string;
  district?: string;
  registeredAt: string;
}

export interface DispatchOrder {
  id: string;
  incidentId: string;
  regionId: string;
  targetCallsign: string;
  message: string;
  priority: SeverityLevel;
  status: DispatchStatus;
  location: LatLngPoint;
  address: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  isDemoPreview?: boolean;
}

export interface CreateDispatchInput {
  incidentId: string;
  regionId: string;
  targetCallsign: string;
  message: string;
  priority: SeverityLevel;
  location: LatLngPoint;
  address: string;
  createdByName: string;
}

export interface RouteStepInstruction {
  instruction: string;
  distanceMeters?: number;
  durationSeconds?: number;
}

export interface SafeRouteOption {
  id: string;
  label: string;
  kind: 'safest' | 'balanced' | 'direct';
  points: LatLngPoint[];
  distanceKm: number;
  durationMinutes: number;
  safetyScore: number;
  riskLevel: SeverityLevel;
  nearbyIncidents: Incident[];
  highRiskCount: number;
  avoidedCount: number;
  summary: string;
  source?: 'google_routes' | 'corridor';
  steps?: RouteStepInstruction[];
}

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface UzbekistanRegion {
  id: string;
  name: string;
  center: LatLngPoint;
  zoom: number;
}

export interface Incident {
  id: string;
  title: string;
  category: IncidentCategory;
  severity: SeverityLevel;
  status: IncidentStatus;
  regionId: string;
  address: string;
  description: string;
  location: LatLngPoint;
  reportedAt: string;
  updatedAt: string;
  anonymous: boolean;
  reporterContact?: string;
  photoUrl?: string;
  reporterUid?: string | null;
  assignedPatrolId?: string;
  estimatedEtaMinutes?: number;
  isDemoPreview?: boolean;
}

export interface PatrolUnit {
  id: string;
  callsign: string;
  type: PatrolType;
  regionId: string;
  district: string;
  status: PatrolStatus;
  location: LatLngPoint;
  officersCount: number;
  assignedIncidentId?: string;
  updatedAt: string;
  isDemoPreview?: boolean;
}

export interface RiskZone {
  id: string;
  regionId: string;
  label: string;
  center: LatLngPoint;
  radiusMeters: number;
  riskLevel: SeverityLevel;
  incidentCount: number;
  riskScore: number;
  dominantCategory: IncidentCategory;
}

export interface SafetyAlert {
  id: string;
  regionId: string;
  severity: SeverityLevel;
  title: string;
  message: string;
  createdAt: string;
}

export interface AIHotspotPrediction {
  regionId: string;
  areaName: string;
  riskLevel: SeverityLevel;
  timeWindow: string;
  rationale: string;
  recommendedPatrols: number;
}

export interface AIAnalysisReport {
  generatedAt: string;
  summary: string;
  overallTrend: 'improving' | 'stable' | 'elevated';
  hotspots: AIHotspotPrediction[];
  dispatchRecommendations: string[];
  citizenAdvisories: string[];
}

export interface CreateIncidentInput {
  title: string;
  category: IncidentCategory;
  severity: SeverityLevel;
  regionId: string;
  address: string;
  description: string;
  location: LatLngPoint;
  anonymous: boolean;
  reporterContact?: string;
  photoUrl?: string;
}

export interface CreatePatrolInput {
  callsign: string;
  type: PatrolType;
  regionId: string;
  district: string;
  location: LatLngPoint;
  officersCount: number;
}

export interface SafetyStateSnapshot {
  incidents: Incident[];
  patrols: PatrolUnit[];
  alerts: SafetyAlert[];
  lastAiReport: AIAnalysisReport | null;
  connectedClients: number;
}

export type WsServerMessage =
  | { type: 'state:init'; payload: SafetyStateSnapshot }
  | { type: 'incident:created'; payload: Incident }
  | { type: 'incident:updated'; payload: Incident }
  | { type: 'incident:deleted'; payload: { id: string } }
  | { type: 'patrol:created'; payload: PatrolUnit }
  | { type: 'patrol:updated'; payload: PatrolUnit }
  | { type: 'alert:created'; payload: SafetyAlert }
  | { type: 'ai:updated'; payload: AIAnalysisReport }
  | { type: 'presence:count'; payload: { count: number } };
