export type ModelTier = 'free' | 'paid';

export type ModelPipelineKey =
  | 'sttModel'
  | 'youtubeModel'
  | 'analysisModel'
  | 'liveModel'
  | 'ttsModel';

export interface ActiveModelRouting {
  sttModel: string;
  youtubeModel: string;
  analysisModel: string;
  liveModel: string;
  ttsModel: string;
}

export interface ModelOption {
  id: string;
  label: string;
  tier: ModelTier;
  descTh: string;
  descEn: string;
  recommended?: boolean;
}

export const DEFAULT_ACTIVE_MODELS: ActiveModelRouting = {
  sttModel: 'gemini-3.5-transcribe',
  youtubeModel: 'gemini-2.5-flash',
  analysisModel: 'gemini-4-hydrogen',
  liveModel: 'gemini-3.5-transcribe-live',
  ttsModel: 'gemini-3.8-flash-tts',
};

export const MODEL_CATALOG: Record<ModelPipelineKey, ModelOption[]> = {
  sttModel: [
    {
      id: 'gemini-3.5-transcribe',
      label: 'Gemini 3.5 Transcribe',
      tier: 'free',
      descTh: 'โมเดลเฉพาะทางถอดเสียงพูด แม่นยำสูง (แนะนำ)',
      descEn: 'Dedicated audio transcription model (Recommended)',
      recommended: true,
    },
    {
      id: 'gemini-2.5-flash',
      label: 'Gemini 2.5 Flash',
      tier: 'free',
      descTh: 'ถอดเสียงเร็ว เสถียร ประหยัดโควตา ใช้ได้ทั้ง Free & Paid',
      descEn: 'Fast, reliable multimodal audio (Free & Paid)',
    },
    {
      id: 'gemini-3.1-flash-lite',
      label: 'Gemini 3.1 Flash Lite',
      tier: 'free',
      descTh: 'ประหยัดโควตาสูงสุด เหมาะกับงานปริมาณมากใน Free Tier',
      descEn: 'Most economical lightweight model for high throughput',
    },
    {
      id: 'gemini-4-hydrogen',
      label: 'Gemini 4 Flash (Hydrogen)',
      tier: 'free',
      descTh: 'สมดุลความเร็วและภาษาไทยสละสลวย รองรับคำทับศัพท์ดีมาก',
      descEn: 'Balanced speed & crisp Thai/English accuracy',
    },
    {
      id: 'gemini-2.5-pro',
      label: 'Gemini 2.5 Pro',
      tier: 'paid',
      descTh: 'ความแม่นยำสูงสำหรับเสียงซับซ้อนหรือหลายผู้พูด (Paid Tier)',
      descEn: 'High accuracy for complex multi-speaker audio (Paid Tier)',
    },
    {
      id: 'gemini-4-neon',
      label: 'Gemini 4 Pro (Neon)',
      tier: 'paid',
      descTh: 'ระดับสตูดิโอความละเอียดสูงสุด (ต้องใช้ Paid API Key)',
      descEn: 'Studio flagship precision (Requires Paid API Key)',
    },
  ],
  youtubeModel: [
    {
      id: 'gemini-2.5-flash',
      label: 'Gemini 2.5 Flash',
      tier: 'free',
      descTh: 'อ่านลิงก์ YouTube ตรงได้เสถียรและเร็ว (แนะนำ)',
      descEn: 'Fast, reliable native YouTube URL fallback (Recommended)',
      recommended: true,
    },
    {
      id: 'gemini-4-hydrogen',
      label: 'Gemini 4 Flash (Hydrogen)',
      tier: 'free',
      descTh: 'เข้าใจบริบทวิดีโอไทย-อังกฤษได้ดีเยี่ยม',
      descEn: 'Strong Thai-English video/audio comprehension',
    },
    {
      id: 'gemini-3.1-flash-lite',
      label: 'Gemini 3.1 Flash Lite',
      tier: 'free',
      descTh: 'รุ่นประหยัดสำหรับคลิปยาวบน Free Tier',
      descEn: 'Budget-friendly fallback for long clips',
    },
    {
      id: 'gemini-2.5-pro',
      label: 'Gemini 2.5 Pro',
      tier: 'paid',
      descTh: 'เก็บรายละเอียดเนื้อหาคลิปยาวแม่นยำขึ้น (Paid Tier)',
      descEn: 'Higher detail retention on long videos (Paid Tier)',
    },
    {
      id: 'gemini-4-neon',
      label: 'Gemini 4 Pro (Neon)',
      tier: 'paid',
      descTh: 'วิเคราะห์คลิปซับซ้อนระดับสูงสุด (Paid API Key)',
      descEn: 'Flagship video/audio transcription (Paid API Key)',
    },
  ],
  analysisModel: [
    {
      id: 'gemini-4-hydrogen',
      label: 'Gemini 4 Flash (Hydrogen)',
      tier: 'free',
      descTh: 'เกลาคำไทย วรรณยุกต์ และสรุปใจความคมชัด (แนะนำ)',
      descEn: 'Sharp Thai proofreading & executive summaries (Recommended)',
      recommended: true,
    },
    {
      id: 'gemini-3.1-flash-lite',
      label: 'Gemini 3.1 Flash Lite',
      tier: 'free',
      descTh: 'ประหยัด Token สูงสุด เหมาะสำหรับ Free Tier',
      descEn: 'Lowest token cost for Free Tier proofreading',
    },
    {
      id: 'gemini-2.5-flash',
      label: 'Gemini 2.5 Flash',
      tier: 'free',
      descTh: 'เร็ว เสถียร ตอบกลับไว รองรับไฟล์ยาว',
      descEn: 'Fast, stable analysis for long transcripts',
    },
    {
      id: 'gemini-2.5-pro',
      label: 'Gemini 2.5 Pro',
      tier: 'paid',
      descTh: 'บรรณาธิการภาษาไทยละเอียดสูง (Paid Tier)',
      descEn: 'High-precision Thai editorial proofreading (Paid Tier)',
    },
    {
      id: 'gemini-4-neon',
      label: 'Gemini 4 Pro (Neon)',
      tier: 'paid',
      descTh: 'เกลาสำนวนมืออาชีพและสรุปเชิงลึก (ต้องใช้ Paid API Key)',
      descEn: 'Deep editorial Thai refinement & synthesis (Paid API Key)',
    },
    {
      id: 'gemini-4-carbon',
      label: 'Gemini 4 Ultra (Carbon)',
      tier: 'paid',
      descTh: 'วิเคราะห์เอกสารวิชาการ/กฎหมายเชิงลึกสูงสุด (Tier 2 Paid)',
      descEn: 'Deepest reasoning for complex legal/academic transcripts',
    },
  ],
  liveModel: [
    {
      id: 'gemini-3.5-transcribe-live',
      label: 'Gemini 3.5 Transcribe Live',
      tier: 'free',
      descTh: 'โมเดลถอดเสียงสดเฉพาะทาง หน่วงต่ำสุด (แนะนำ)',
      descEn: 'Dedicated low-latency real-time transcription (Recommended)',
      recommended: true,
    },
    {
      id: 'gemini-3.8-live',
      label: 'Gemini 3.8 Live',
      tier: 'free',
      descTh: 'Live API เสียงเนทีฟรุ่นใหม่ รองรับหลายสำเนียง',
      descEn: 'Next-gen Native Audio Live API',
    },
    {
      id: 'gemini-2.5-flash-native-audio-preview-12-2025',
      label: 'Gemini 2.5 Flash Native Audio',
      tier: 'free',
      descTh: 'โมเดล Live Audio สำรองที่มีความเสถียรสูง',
      descEn: 'Reliable fallback Native Audio Live model',
    },
  ],
  ttsModel: [
    {
      id: 'gemini-3.8-flash-tts',
      label: 'Gemini 3.8 Flash TTS',
      tier: 'free',
      descTh: 'เสียงสตูดิโอ 2 ผู้พูด ใส่อารมณ์ <laugh> ได้ (แนะนำ)',
      descEn: 'Studio dual-speaker & expressive vocal cues (Recommended)',
      recommended: true,
    },
    {
      id: 'gemini-3.8-flash-lite-tts',
      label: 'Gemini 3.8 Flash Lite TTS',
      tier: 'free',
      descTh: 'สังเคราะห์เสียงเร็ว ประหยัดโควตา เหมาะกับ Free Tier',
      descEn: 'Fast, lightweight TTS ideal for Free Tier',
    },
    {
      id: 'gemini-2.5-flash-preview-tts',
      label: 'Gemini 2.5 Flash Preview TTS',
      tier: 'free',
      descTh: 'โมเดลสังเคราะห์เสียงสำรองมาตรฐาน',
      descEn: 'Standard fallback TTS model',
    },
  ],
};

export interface PlanTierPreset {
  id: 'free' | 'tier1' | 'tier2';
  label: string;
  tierName: string;
  badgeTh: string;
  badgeEn: string;
  descTh: string;
  descEn: string;
  dailySystemTokenLimit: number;
  dailySystemRequestLimit: number;
  dailySystemAudioMinutesLimit: number;
  defaultMemberDailyTokens: number;
  defaultMemberDailyRequests: number;
  defaultMemberDailyAudioMinutes: number;
  models: ActiveModelRouting;
}

export const PLAN_TIER_PRESETS: PlanTierPreset[] = [
  {
    id: 'free',
    label: 'Free Tier',
    tierName: 'Free Tier',
    badgeTh: 'คีย์ฟรี / ประหยัดโควตา',
    badgeEn: 'Free API Key / Economy',
    descTh: 'เลือกใช้โมเดลรุ่นประหยัดที่รองรับ Free API Key 100% ลดโอกาสติด 429',
    descEn: 'Routes all pipelines to Free-Tier-compatible models to conserve RPD/TPM.',
    dailySystemTokenLimit: 1_000_000,
    dailySystemRequestLimit: 500,
    dailySystemAudioMinutesLimit: 180,
    defaultMemberDailyTokens: 250_000,
    defaultMemberDailyRequests: 100,
    defaultMemberDailyAudioMinutes: 45,
    models: {
      sttModel: 'gemini-3.5-transcribe',
      youtubeModel: 'gemini-2.5-flash',
      analysisModel: 'gemini-3.1-flash-lite',
      liveModel: 'gemini-3.5-transcribe-live',
      ttsModel: 'gemini-3.8-flash-lite-tts',
    },
  },
  {
    id: 'tier1',
    label: 'Tier 1 (Paid)',
    tierName: 'Tier 1 (Pay-as-you-go)',
    badgeTh: 'สมดุลคุณภาพ + ความเร็ว',
    badgeEn: 'Balanced Quality & Speed',
    descTh: 'เหมาะกับคีย์ที่ผูก Billing แล้ว ใช้ Gemini 4 Flash เกลาไทย + Studio TTS',
    descEn: 'Balanced for billing-enabled keys with Gemini 4 Flash + Studio TTS.',
    dailySystemTokenLimit: 10_000_000,
    dailySystemRequestLimit: 5_000,
    dailySystemAudioMinutesLimit: 1_500,
    defaultMemberDailyTokens: 1_500_000,
    defaultMemberDailyRequests: 500,
    defaultMemberDailyAudioMinutes: 240,
    models: {
      sttModel: 'gemini-3.5-transcribe',
      youtubeModel: 'gemini-2.5-flash',
      analysisModel: 'gemini-4-hydrogen',
      liveModel: 'gemini-3.5-transcribe-live',
      ttsModel: 'gemini-3.8-flash-tts',
    },
  },
  {
    id: 'tier2',
    label: 'Tier 2 (Studio Pro)',
    tierName: 'Tier 2 (Studio Pro)',
    badgeTh: 'ความแม่นยำสูงสุด (Pro)',
    badgeEn: 'Max Studio Accuracy (Pro)',
    descTh: 'เปิดใช้ Gemini 4 Pro (Neon) เกลาภาษาไทยเชิงลึก & 2.5 Pro สำหรับ YouTube',
    descEn: 'Uses Gemini 4 Pro (Neon) for deep Thai editorial QA & 2.5 Pro fallback.',
    dailySystemTokenLimit: 50_000_000,
    dailySystemRequestLimit: 20_000,
    dailySystemAudioMinutesLimit: 6_000,
    defaultMemberDailyTokens: 5_000_000,
    defaultMemberDailyRequests: 2_000,
    defaultMemberDailyAudioMinutes: 600,
    models: {
      sttModel: 'gemini-3.5-transcribe',
      youtubeModel: 'gemini-2.5-pro',
      analysisModel: 'gemini-4-neon',
      liveModel: 'gemini-3.5-transcribe-live',
      ttsModel: 'gemini-3.8-flash-tts',
    },
  },
];

export const PAID_ONLY_MODEL_IDS = new Set<string>([
  'gemini-2.5-pro',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-4-argon',
]);

export function isPaidOnlyModel(modelId: string): boolean {
  return PAID_ONLY_MODEL_IDS.has(modelId);
}

export function isAllowedModelForPipeline(
  pipeline: ModelPipelineKey,
  modelId: string | undefined
): modelId is string {
  if (!modelId) return false;
  return MODEL_CATALOG[pipeline].some((opt) => opt.id === modelId);
}

export function getModelOption(
  pipeline: ModelPipelineKey,
  modelId: string
): ModelOption | undefined {
  return MODEL_CATALOG[pipeline].find((opt) => opt.id === modelId);
}
