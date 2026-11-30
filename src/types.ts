export type UiLanguage = 'th' | 'en';

export type WorkspaceTab = 'stt' | 'dashboard' | 'tts' | 'api' | 'admin';

export type TranscriptionMode = 'standard' | 'diarize' | 'clean_thai';

export type ReviewStatus = 'needs_review' | 'verified';

export interface TranscriptSegment {
  id: string;
  speaker: string;
  startTime: number; // seconds
  endTime: number; // seconds
  text: string;
  proofreadText?: string;
  proofreadAccepted?: boolean;
}

export interface TranscriptSummary {
  overview: string;
  keyPoints: string[];
  actionItems: string[];
  generatedAt: number;
}

export interface ExportRecord {
  id: string;
  format: 'txt' | 'srt' | 'docx' | 'pdf';
  exportedAt: number;
}

export interface TranscriptSession {
  id: string;
  ownerId?: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  sourceType: 'upload' | 'mic' | 'url';
  sourceUrl?: string;
  mode: TranscriptionMode;
  reviewStatus: ReviewStatus;
  durationSec: number;
  wordCount: number;
  detectedLanguages: string[];
  fileName?: string;
  mimeType?: string;
  audioBlob?: Blob;
  segments: TranscriptSegment[];
  summary?: TranscriptSummary;
  exportHistory: ExportRecord[];
}

export interface TtsClipItem {
  id: string;
  ownerId?: string;
  title: string;
  mode: 'single' | 'dialogue';
  voiceName: string;
  secondaryVoiceName?: string;
  stylePrompt: string;
  script: string;
  secondaryScript?: string;
  speaker1Name?: string;
  speaker2Name?: string;
  createdAt: number;
  audioBlob?: Blob;
}

export interface ExportOptions {
  documentTitle: string;
  includeTimestamps: boolean;
  includeSpeakers: boolean;
  includeSummary: boolean;
  useProofreadText: boolean;
}

export type MemberRole = 'admin' | 'member';
export type MemberStatus = 'active' | 'suspended';

export interface MemberProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: MemberRole;
  status: MemberStatus;
  dailyTokenLimit: number; // 0 = use system default
  dailyRequestLimit: number; // 0 = use system default
  dailyAudioMinutesLimit: number; // 0 = use system default
  totalRequests: number;
  totalTokens: number;
  totalAudioSeconds: number;
  lastActiveAtMs?: number;
  createdAtMs?: number;
}

export interface SystemQuotaConfig {
  id: string;
  tierName: string;
  dailySystemTokenLimit: number;
  dailySystemRequestLimit: number;
  dailySystemAudioMinutesLimit: number;
  defaultMemberDailyTokens: number;
  defaultMemberDailyRequests: number;
  defaultMemberDailyAudioMinutes: number;
  alertThresholdPct: number;
  sttModel: string;
  youtubeModel: string;
  analysisModel: string;
  liveModel: string;
  ttsModel: string;
  updatedByUid: string;
}

export interface DailySystemStats {
  dateKey: string;
  totalRequests: number;
  totalTokens: number;
  promptTokens: number;
  candidatesTokens: number;
  totalAudioSeconds: number;
  rateLimitHits: number;
  lastModelUsed: string;
}

export interface DailyMemberUsage {
  id: string;
  dateKey: string;
  uid: string;
  email: string;
  displayName: string;
  requestsCount: number;
  tokensUsed: number;
  promptTokens: number;
  candidatesTokens: number;
  audioSeconds: number;
  rateLimitHits: number;
  lastAction: string;
  lastModelUsed: string;
}

export interface UsageEventLog {
  id: string;
  dateKey: string;
  uid: string;
  email: string;
  displayName: string;
  action: 'stt_file' | 'stt_url' | 'stt_live' | 'analyze' | 'tts';
  model: string;
  promptTokens: number;
  candidatesTokens: number;
  totalTokens: number;
  audioSeconds: number;
  status: 'ok' | 'rate_limited' | 'error';
  createdAtMs: number;
}
