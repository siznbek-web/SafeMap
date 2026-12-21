import { GoogleGenAI } from '@google/genai';
import type {
  AIAnalysisReport,
  Incident,
  PatrolUnit,
  RiskZone,
} from '../src/types/safety.ts';
import {
  CATEGORY_LABELS,
  getRegionName,
  PATROL_STATUS_LABELS,
  SEVERITY_LABELS,
} from '../src/utils/safetyLogic.ts';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY не настроен на сервере. Проверьте раздел Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function generateSafetyAnalysis(
  incidents: Incident[],
  patrols: PatrolUnit[],
  riskZones: RiskZone[],
  focusRegionId: string
): Promise<AIAnalysisReport> {
  const ai = getClient();

  const scopedIncidents =
    focusRegionId === 'all'
      ? incidents
      : incidents.filter((i) => i.regionId === focusRegionId);
  const scopedPatrols =
    focusRegionId === 'all'
      ? patrols
      : patrols.filter((p) => p.regionId === focusRegionId);

  const incidentDigest = scopedIncidents.slice(0, 25).map((item) => ({
    id: item.id,
    region: getRegionName(item.regionId),
    regionId: item.regionId,
    category: CATEGORY_LABELS[item.category],
    severity: SEVERITY_LABELS[item.severity],
    status: item.status,
    address: item.address,
    title: item.title,
  }));

  const patrolDigest = scopedPatrols.map((p) => ({
    callsign: p.callsign,
    region: getRegionName(p.regionId),
    district: p.district,
    status: PATROL_STATUS_LABELS[p.status],
    type: p.type,
  }));

  const zoneDigest = riskZones.slice(0, 8).map((z) => ({
    regionId: z.regionId,
    region: getRegionName(z.regionId),
    riskLevel: z.riskLevel,
    riskScore: z.riskScore,
    incidentCount: z.incidentCount,
    dominantCategory: CATEGORY_LABELS[z.dominantCategory],
  }));

  const prompt = [
    `Проанализируй текущую оперативную сводку платформы SafeMap AI (регион фокуса: ${getRegionName(focusRegionId)}).`,
    `Активные и недавние обращения (${incidentDigest.length}): ${JSON.stringify(incidentDigest)}`,
    `Патрульные подразделения (${patrolDigest.length}): ${JSON.stringify(patrolDigest)}`,
    `Кластеры повышенного риска (${zoneDigest.length}): ${JSON.stringify(zoneDigest)}`,
    'Сформируй практическую аналитику на русском языке для дежурного оператора и предупреждения для граждан.',
    'Не выдумывай несуществующие законы или экстренные номера кроме 102 и 112. Опирайся только на переданные данные.',
  ].join('\n\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    system_instruction:
      'Ты — старший аналитик городской безопасности Узбекистана в системе SafeMap AI. Отвечай строго валидным JSON на русском языке, кратко, конкретно и по делу. Используй только валидные regionId: tashkent, samarkand, bukhara, fergana, andijan, namangan, nukus, tashkent_region, sirdarya, jizzakh, kashkadarya, surkhandarya, navoi, khorezm.',
    store: false,
    generation_config: {
      thinking_level: 'low',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: {
            type: 'string',
            description: 'Краткая сводка обстановки в 2-3 предложениях.',
          },
          overallTrend: {
            type: 'string',
            enum: ['improving', 'stable', 'elevated'],
            description: 'Общая тенденция нагрузки.',
          },
          hotspots: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                regionId: {
                  type: 'string',
                  description:
                    'Один из кодов: tashkent, samarkand, bukhara, fergana, andijan, namangan, nukus',
                },
                areaName: {
                  type: 'string',
                  description: 'Название района или улицы на русском языке.',
                },
                riskLevel: {
                  type: 'string',
                  enum: ['low', 'medium', 'high'],
                },
                timeWindow: {
                  type: 'string',
                  description: 'Например: 18:00–22:00',
                },
                rationale: {
                  type: 'string',
                  description: 'Почему участок требует внимания.',
                },
                recommendedPatrols: {
                  type: 'integer',
                  description: 'Рекомендуемое число патрулей (1-4).',
                },
              },
              required: [
                'regionId',
                'areaName',
                'riskLevel',
                'timeWindow',
                'rationale',
                'recommendedPatrols',
              ],
            },
          },
          dispatchRecommendations: {
            type: 'array',
            items: { type: 'string' },
            description: '3-4 конкретных шага по распределению патрулей.',
          },
          citizenAdvisories: {
            type: 'array',
            items: { type: 'string' },
            description: '2-3 понятных предупреждения для граждан.',
          },
        },
        required: [
          'summary',
          'overallTrend',
          'hotspots',
          'dispatchRecommendations',
          'citizenAdvisories',
        ],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Модель не вернула текстовый ответ. Попробуйте повторить анализ.');
  }

  const parsed = JSON.parse(text) as Omit<AIAnalysisReport, 'generatedAt'>;
  return {
    ...parsed,
    hotspots: Array.isArray(parsed.hotspots) ? parsed.hotspots.slice(0, 5) : [],
    dispatchRecommendations: Array.isArray(parsed.dispatchRecommendations)
      ? parsed.dispatchRecommendations.slice(0, 5)
      : [],
    citizenAdvisories: Array.isArray(parsed.citizenAdvisories)
      ? parsed.citizenAdvisories.slice(0, 4)
      : [],
    generatedAt: new Date().toISOString(),
  };
}
