import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Loader2,
  RefreshCw,
  Save,
  Shield,
  ShieldAlert,
  Sparkles,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { copy } from '../i18n';
import { getFirebaseIdToken } from '../firebase';
import {
  DailyMemberUsage,
  DailySystemStats,
  MemberProfile,
  SystemQuotaConfig,
  UiLanguage,
  UsageEventLog,
} from '../types';
import {
  adminSaveSystemQuotaConfig,
  adminUpdateMemberSettings,
  BOOTSTRAPPED_ADMIN_EMAIL,
  getBangkokDateKey,
  subscribeAllMembers,
  subscribeDailySystemStats,
  subscribeDailyUsageForDate,
  subscribeUsageLogsForDate,
} from '../utils/cloudStore';
import {
  getModelOption,
  isPaidOnlyModel,
  MODEL_CATALOG,
  ModelPipelineKey,
  PLAN_TIER_PRESETS,
} from '../utils/modelCatalog';

interface AdminDashboardProps {
  uiLang: UiLanguage;
  currentAdmin: MemberProfile;
  quotaConfig: SystemQuotaConfig;
  onError: (msg: string) => void;
}

const PIPELINE_ORDER: ModelPipelineKey[] = [
  'sttModel',
  'youtubeModel',
  'analysisModel',
  'liveModel',
  'ttsModel',
];

const PIPELINE_ACTIONS: Record<ModelPipelineKey, UsageEventLog['action'][]> = {
  sttModel: ['stt_file', 'stt_url'],
  youtubeModel: ['stt_url'],
  analysisModel: ['analyze'],
  liveModel: ['stt_live'],
  ttsModel: ['tts'],
};

interface AvailableModelsCheck {
  checkedAt: number;
  totalGeminiModels: number;
  availableSet: Set<string>;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  uiLang,
  currentAdmin,
  quotaConfig,
  onError,
}) => {
  const t = copy[uiLang];
  const [reportDate, setReportDate] = useState<string>(() => getBangkokDateKey());
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [dailyUsageRows, setDailyUsageRows] = useState<DailyMemberUsage[]>([]);
  const [dateSystemStats, setDateSystemStats] = useState<DailySystemStats>({
    dateKey: reportDate,
    totalRequests: 0,
    totalTokens: 0,
    promptTokens: 0,
    candidatesTokens: 0,
    totalAudioSeconds: 0,
    rateLimitHits: 0,
    lastModelUsed: '—',
  });
  const [usageLogs, setUsageLogs] = useState<UsageEventLog[]>([]);

  // Live API Key model availability check
  const [isCheckingModels, setIsCheckingModels] = useState(false);
  const [keyModelCheck, setKeyModelCheck] = useState<AvailableModelsCheck | null>(
    null
  );

  // Config + Model Routing form state
  const [formConfig, setFormConfig] = useState({
    tierName: quotaConfig.tierName,
    dailySystemTokenLimit: quotaConfig.dailySystemTokenLimit,
    dailySystemRequestLimit: quotaConfig.dailySystemRequestLimit,
    dailySystemAudioMinutesLimit: quotaConfig.dailySystemAudioMinutesLimit,
    defaultMemberDailyTokens: quotaConfig.defaultMemberDailyTokens,
    defaultMemberDailyRequests: quotaConfig.defaultMemberDailyRequests,
    defaultMemberDailyAudioMinutes: quotaConfig.defaultMemberDailyAudioMinutes,
    alertThresholdPct: quotaConfig.alertThresholdPct,
    sttModel: quotaConfig.sttModel,
    youtubeModel: quotaConfig.youtubeModel,
    analysisModel: quotaConfig.analysisModel,
    liveModel: quotaConfig.liveModel,
    ttsModel: quotaConfig.ttsModel,
  });
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [savedConfigToast, setSavedConfigToast] = useState(false);

  // Per-member inline limit edits
  const [limitDrafts, setLimitDrafts] = useState<
    Record<string, { tokens: number; minutes: number; requests: number }>
  >({});
  const [busyMemberUid, setBusyMemberUid] = useState<string | null>(null);

  useEffect(() => {
    setFormConfig({
      tierName: quotaConfig.tierName,
      dailySystemTokenLimit: quotaConfig.dailySystemTokenLimit,
      dailySystemRequestLimit: quotaConfig.dailySystemRequestLimit,
      dailySystemAudioMinutesLimit: quotaConfig.dailySystemAudioMinutesLimit,
      defaultMemberDailyTokens: quotaConfig.defaultMemberDailyTokens,
      defaultMemberDailyRequests: quotaConfig.defaultMemberDailyRequests,
      defaultMemberDailyAudioMinutes: quotaConfig.defaultMemberDailyAudioMinutes,
      alertThresholdPct: quotaConfig.alertThresholdPct,
      sttModel: quotaConfig.sttModel,
      youtubeModel: quotaConfig.youtubeModel,
      analysisModel: quotaConfig.analysisModel,
      liveModel: quotaConfig.liveModel,
      ttsModel: quotaConfig.ttsModel,
    });
  }, [quotaConfig]);

  useEffect(() => {
    const unsubMembers = subscribeAllMembers(setMembers, (err) =>
      onError(err.message)
    );
    return () => unsubMembers();
  }, [onError]);

  useEffect(() => {
    const unsubStats = subscribeDailySystemStats(reportDate, setDateSystemStats);
    const unsubDaily = subscribeDailyUsageForDate(
      reportDate,
      setDailyUsageRows,
      (err) => onError(err.message)
    );
    const unsubLogs = subscribeUsageLogsForDate(
      reportDate,
      setUsageLogs,
      (err) => onError(err.message)
    );
    return () => {
      unsubStats();
      unsubDaily();
      unsubLogs();
    };
  }, [reportDate, onError]);

  useEffect(() => {
    setLimitDrafts((prev) => {
      const next = { ...prev };
      for (const m of members) {
        if (!next[m.uid]) {
          next[m.uid] = {
            tokens: m.dailyTokenLimit,
            minutes: m.dailyAudioMinutesLimit,
            requests: m.dailyRequestLimit,
          };
        }
      }
      return next;
    });
  }, [members]);

  const dailyByUid = useMemo(() => {
    const map = new Map<string, DailyMemberUsage>();
    for (const row of dailyUsageRows) {
      map.set(row.uid, row);
    }
    return map;
  }, [dailyUsageRows]);

  const sortedMembersWithUsage = useMemo(() => {
    return [...members].sort((a, b) => {
      const da = dailyByUid.get(a.uid)?.tokensUsed || 0;
      const db = dailyByUid.get(b.uid)?.tokensUsed || 0;
      if (db !== da) return db - da;
      return b.totalTokens - a.totalTokens;
    });
  }, [members, dailyByUid]);

  // Aggregate actual daily model consumption from audit logs
  const usageByModel = useMemo(() => {
    const map = new Map<
      string,
      {
        model: string;
        requests: number;
        totalTokens: number;
        promptTokens: number;
        candidatesTokens: number;
        audioSeconds: number;
        rateLimitHits: number;
      }
    >();
    for (const log of usageLogs) {
      const key = log.model || 'unknown';
      const entry = map.get(key) || {
        model: key,
        requests: 0,
        totalTokens: 0,
        promptTokens: 0,
        candidatesTokens: 0,
        audioSeconds: 0,
        rateLimitHits: 0,
      };
      entry.requests += 1;
      entry.totalTokens += log.totalTokens;
      entry.promptTokens += log.promptTokens;
      entry.candidatesTokens += log.candidatesTokens;
      entry.audioSeconds += log.audioSeconds;
      if (log.status === 'rate_limited') entry.rateLimitHits += 1;
      map.set(key, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.totalTokens - a.totalTokens);
  }, [usageLogs]);

  // Usage per pipeline on selected date
  const usageByPipeline = useMemo(() => {
    const res: Record<ModelPipelineKey, { requests: number; tokens: number }> = {
      sttModel: { requests: 0, tokens: 0 },
      youtubeModel: { requests: 0, tokens: 0 },
      analysisModel: { requests: 0, tokens: 0 },
      liveModel: { requests: 0, tokens: 0 },
      ttsModel: { requests: 0, tokens: 0 },
    };
    for (const log of usageLogs) {
      for (const p of PIPELINE_ORDER) {
        if (PIPELINE_ACTIONS[p].includes(log.action)) {
          res[p].requests += 1;
          res[p].tokens += log.totalTokens;
        }
      }
    }
    return res;
  }, [usageLogs]);

  const hasPaidModelSelected = useMemo(
    () =>
      PIPELINE_ORDER.some((key) => isPaidOnlyModel(formConfig[key])),
    [formConfig]
  );

  const activePresetId = useMemo(() => {
    const matched = PLAN_TIER_PRESETS.find(
      (preset) =>
        preset.tierName === formConfig.tierName &&
        preset.models.sttModel === formConfig.sttModel &&
        preset.models.youtubeModel === formConfig.youtubeModel &&
        preset.models.analysisModel === formConfig.analysisModel &&
        preset.models.liveModel === formConfig.liveModel &&
        preset.models.ttsModel === formConfig.ttsModel
    );
    return matched?.id ?? null;
  }, [formConfig]);

  const systemMinutesUsed = Number((dateSystemStats.totalAudioSeconds / 60).toFixed(1));
  const tokenPct = Math.min(
    100,
    Math.round(
      (dateSystemStats.totalTokens / Math.max(1, quotaConfig.dailySystemTokenLimit)) *
        100
    )
  );
  const minutePct = Math.min(
    100,
    Math.round(
      (systemMinutesUsed / Math.max(1, quotaConfig.dailySystemAudioMinutesLimit)) *
        100
    )
  );
  const reqPct = Math.min(
    100,
    Math.round(
      (dateSystemStats.totalRequests / Math.max(1, quotaConfig.dailySystemRequestLimit)) *
        100
    )
  );

  const handleVerifyKeyModels = async () => {
    setIsCheckingModels(true);
    try {
      const idToken = await getFirebaseIdToken();
      const resp = await fetch('/api/admin/available-models', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to query available models.');
      }
      setKeyModelCheck({
        checkedAt: Number(data.checkedAt) || Date.now(),
        totalGeminiModels: Number(data.totalGeminiModels) || 0,
        availableSet: new Set<string>(
          Array.isArray(data.availableModels) ? data.availableModels : []
        ),
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsCheckingModels(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingConfig(true);
    try {
      await adminSaveSystemQuotaConfig(currentAdmin.uid, formConfig);
      setSavedConfigToast(true);
      setTimeout(() => setSavedConfigToast(false), 3000);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleSaveMemberLimits = async (member: MemberProfile) => {
    const draft = limitDrafts[member.uid];
    if (!draft) return;
    setBusyMemberUid(member.uid);
    try {
      await adminUpdateMemberSettings(currentAdmin.uid, member, {
        dailyTokenLimit: draft.tokens,
        dailyAudioMinutesLimit: draft.minutes,
        dailyRequestLimit: draft.requests,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMemberUid(null);
    }
  };

  const handleToggleSuspend = async (member: MemberProfile) => {
    if (member.uid === currentAdmin.uid) return;
    setBusyMemberUid(member.uid);
    try {
      await adminUpdateMemberSettings(currentAdmin.uid, member, {
        status: member.status === 'active' ? 'suspended' : 'active',
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMemberUid(null);
    }
  };

  const handleToggleRole = async (member: MemberProfile) => {
    if (member.uid === currentAdmin.uid || member.email === BOOTSTRAPPED_ADMIN_EMAIL) {
      return;
    }
    setBusyMemberUid(member.uid);
    try {
      await adminUpdateMemberSettings(currentAdmin.uid, member, {
        role: member.role === 'admin' ? 'member' : 'admin',
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMemberUid(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto p-6 lg:p-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700">
            <Shield className="w-4 h-4" />
            <span>{quotaConfig.tierName}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {t.admin.heading}
          </h1>
          <p className="text-sm text-slate-600">{t.admin.subheading}</p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <label className="text-xs font-semibold text-slate-700">
            {t.admin.dateLabel}
          </label>
          <input
            type="date"
            value={reportDate}
            onChange={(e) => setReportDate(e.target.value || getBangkokDateKey())}
            className="px-3 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          />
        </div>
      </div>

      {/* Honest Gemini API Tier Telemetry Note */}
      <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 text-xs text-slate-700">
          <p className="font-semibold text-blue-950">{t.admin.tierNoticeTitle}</p>
          <p className="leading-relaxed">{t.admin.tierNoticeBody}</p>
        </div>
        <a
          href="https://aistudio.google.com/rate-limits"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          {t.admin.openAiStudioLink}
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* System Pool KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">{t.admin.kpis.systemTokens}</span>
            <span className="font-mono font-semibold text-slate-700">{tokenPct}%</span>
          </div>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
            {dateSystemStats.totalTokens.toLocaleString()}
            <span className="text-xs font-normal text-slate-500">
              {' '}
              / {quotaConfig.dailySystemTokenLimit.toLocaleString()}
            </span>
          </p>
          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all ${
                tokenPct >= quotaConfig.alertThresholdPct
                  ? 'bg-amber-500'
                  : 'bg-blue-600'
              }`}
              style={{ width: `${tokenPct}%` }}
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">{t.admin.kpis.systemMinutes}</span>
            <span className="font-mono font-semibold text-slate-700">{minutePct}%</span>
          </div>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
            {systemMinutesUsed}
            <span className="text-xs font-normal text-slate-500">
              {' '}
              / {quotaConfig.dailySystemAudioMinutesLimit} {t.common.minutesUnit}
            </span>
          </p>
          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all ${
                minutePct >= quotaConfig.alertThresholdPct
                  ? 'bg-amber-500'
                  : 'bg-emerald-600'
              }`}
              style={{ width: `${minutePct}%` }}
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">{t.admin.kpis.systemRequests}</span>
            <span className="font-mono font-semibold text-slate-700">{reqPct}%</span>
          </div>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
            {dateSystemStats.totalRequests.toLocaleString()}
            <span className="text-xs font-normal text-slate-500">
              {' '}
              / {quotaConfig.dailySystemRequestLimit.toLocaleString()}
            </span>
          </p>
          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-indigo-600 transition-all"
              style={{ width: `${reqPct}%` }}
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">{t.admin.kpis.activeMembers}</span>
            {dateSystemStats.rateLimitHits > 0 && (
              <AlertTriangle className="w-4 h-4 text-red-600" />
            )}
          </div>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
            {dailyUsageRows.length}
            <span className="text-xs font-normal text-slate-500">
              {' '}
              / {members.length} ·{' '}
              <span
                className={
                  dateSystemStats.rateLimitHits > 0
                    ? 'text-red-600 font-semibold'
                    : 'text-slate-500'
                }
              >
                {dateSystemStats.rateLimitHits} {t.admin.kpis.rateLimitHits}
              </span>
            </span>
          </p>
          <p className="text-[11px] text-slate-500 font-mono truncate">
            Last model: {dateSystemStats.lastModelUsed || '—'}
          </p>
        </div>
      </div>

      {/* Active Gemini Model Fleet & Per-Model Usage Breakdown */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-blue-600" />
              {t.admin.modelsSectionTitle}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {t.admin.modelsSectionDesc}
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {keyModelCheck && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {t.admin.verifiedModelsSummary}: {keyModelCheck.totalGeminiModels}
              </span>
            )}
            <button
              type="button"
              disabled={isCheckingModels}
              onClick={handleVerifyKeyModels}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              {isCheckingModels ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              {isCheckingModels ? t.admin.verifyingModels : t.admin.verifyModelsBtn}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">{t.admin.pipelineCol}</th>
                <th className="py-2.5 px-4">{t.admin.activeModelCol}</th>
                <th className="py-2.5 px-4">{t.admin.tierCol}</th>
                <th className="py-2.5 px-4">{t.admin.keyStatusCol}</th>
                <th className="py-2.5 px-4 text-right">{t.admin.todayUsageCol}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {PIPELINE_ORDER.map((pipelineKey) => {
                const activeId = quotaConfig[pipelineKey];
                const meta = getModelOption(pipelineKey, activeId);
                const isPaid = meta?.tier === 'paid' || isPaidOnlyModel(activeId);
                const stats = usageByPipeline[pipelineKey];
                const keyStatus = keyModelCheck
                  ? keyModelCheck.availableSet.has(activeId)
                    ? 'available'
                    : 'fallback'
                  : 'unchecked';

                return (
                  <tr key={pipelineKey} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">
                        {t.admin.pipelines[pipelineKey]}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {meta
                          ? uiLang === 'th'
                            ? meta.descTh
                            : meta.descEn
                          : activeId}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-mono font-semibold text-blue-700">
                        {activeId}
                      </p>
                      {meta && (
                        <p className="text-[11px] text-slate-500">{meta.label}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${
                          isPaid
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {isPaid ? t.admin.tierPaidBadge : t.admin.tierFreeBadge}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {keyStatus === 'available' && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {t.admin.keyAvailable}
                        </span>
                      )}
                      {keyStatus === 'fallback' && (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {t.admin.keyFallbackNote}
                        </span>
                      )}
                      {keyStatus === 'unchecked' && (
                        <span className="text-slate-400">{t.admin.keyNotChecked}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <p className="font-semibold text-slate-900">
                        {stats.tokens.toLocaleString()} tok
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {stats.requests} reqs
                      </p>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Actual Per-Model Consumption Breakdown for Selected Date */}
        <div className="border-t border-slate-200 bg-slate-50/70 px-5 py-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
            <h3 className="text-xs font-semibold text-slate-700">
              {t.admin.modelBreakdownTitle} ({reportDate})
            </h3>
            <span className="text-[11px] text-slate-500">
              {t.admin.fallbackProtectionNote}
            </span>
          </div>
          {usageByModel.length === 0 ? (
            <p className="text-xs text-slate-500">{t.admin.noModelUsageYet}</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {usageByModel.map((row) => (
                <div
                  key={row.model}
                  className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-semibold text-slate-900 truncate">
                      {row.model}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono">
                      {row.requests} reqs · {(row.audioSeconds / 60).toFixed(1)}m
                      {row.rateLimitHits > 0 && (
                        <span className="text-red-600 font-semibold ml-1.5">
                          ({row.rateLimitHits}x 429)
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="text-right font-mono shrink-0">
                    <p className="text-xs font-bold text-blue-700 tabular-nums">
                      {row.totalTokens.toLocaleString()}
                    </p>
                    <p className="text-[10px] text-slate-400">tokens</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* API Tier, Plan Model Selector & Quota Config Form + Audit Log */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSaveConfig}
          className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-5"
        >
          <div className="space-y-1 border-b border-slate-200 pb-3">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600" />
              {t.admin.configTitle}
            </h2>
            <p className="text-xs text-slate-500">{t.admin.configDesc}</p>
          </div>

          {/* Plan / Tier Presets (sets BOTH quotas + recommended models) */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-700">
              {t.admin.presetsLabel}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {PLAN_TIER_PRESETS.map((preset) => {
                const isSelected = activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      setFormConfig((prev) => ({
                        ...prev,
                        tierName: preset.tierName,
                        dailySystemTokenLimit: preset.dailySystemTokenLimit,
                        dailySystemRequestLimit: preset.dailySystemRequestLimit,
                        dailySystemAudioMinutesLimit:
                          preset.dailySystemAudioMinutesLimit,
                        defaultMemberDailyTokens: preset.defaultMemberDailyTokens,
                        defaultMemberDailyRequests:
                          preset.defaultMemberDailyRequests,
                        defaultMemberDailyAudioMinutes:
                          preset.defaultMemberDailyAudioMinutes,
                        ...preset.models,
                      }))
                    }
                    className={`text-left p-3 rounded-lg border transition-colors ${
                      isSelected
                        ? 'bg-blue-50 border-blue-500 ring-1 ring-blue-500'
                        : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-slate-900">
                        {preset.label}
                      </span>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] font-medium text-blue-700 mt-0.5">
                      {uiLang === 'th' ? preset.badgeTh : preset.badgeEn}
                    </p>
                    <p className="text-[10px] text-slate-500 mt-1 leading-snug">
                      {uiLang === 'th' ? preset.descTh : preset.descEn}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Model Selection Dropdowns per Pipeline */}
          <div className="space-y-3 border-t border-slate-200 pt-4 text-xs">
            <div>
              <h3 className="font-semibold text-slate-900">
                {t.admin.modelSelectorTitle}
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {t.admin.modelSelectorHint}
              </p>
            </div>

            <div className="space-y-3">
              {PIPELINE_ORDER.map((pipelineKey) => {
                const options = MODEL_CATALOG[pipelineKey];
                const selectedOpt = getModelOption(
                  pipelineKey,
                  formConfig[pipelineKey]
                );
                return (
                  <div key={pipelineKey} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor={`model-select-${pipelineKey}`}
                        className="font-semibold text-slate-700"
                      >
                        {t.admin.pipelines[pipelineKey]}
                      </label>
                      {selectedOpt && (
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                            selectedOpt.tier === 'paid'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          {selectedOpt.tier === 'paid'
                            ? t.admin.tierPaidBadge
                            : t.admin.tierFreeBadge}
                        </span>
                      )}
                    </div>
                    <select
                      id={`model-select-${pipelineKey}`}
                      value={formConfig[pipelineKey]}
                      onChange={(e) =>
                        setFormConfig((prev) => ({
                          ...prev,
                          [pipelineKey]: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600 font-medium text-slate-900"
                    >
                      {options.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label} ({opt.id}) —{' '}
                          {opt.tier === 'paid' ? '[Paid Tier]' : '[Free / Paid]'}
                        </option>
                      ))}
                    </select>
                    {selectedOpt && (
                      <p className="text-[11px] text-slate-500">
                        {uiLang === 'th' ? selectedOpt.descTh : selectedOpt.descEn}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {hasPaidModelSelected && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-start gap-2 text-[11px] text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">{t.admin.paidModelWarning}</p>
              </div>
            )}
          </div>

          {/* Numeric Quota Limits */}
          <div className="space-y-3 border-t border-slate-200 pt-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {t.admin.tierNameLabel}
              </label>
              <input
                type="text"
                required
                value={formConfig.tierName}
                onChange={(e) =>
                  setFormConfig((p) => ({ ...p, tierName: e.target.value }))
                }
                className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-md"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.admin.sysTokensLabel}
                </label>
                <input
                  type="number"
                  min={1000}
                  value={formConfig.dailySystemTokenLimit}
                  onChange={(e) =>
                    setFormConfig((p) => ({
                      ...p,
                      dailySystemTokenLimit: Number(e.target.value) || 1000,
                    }))
                  }
                  className="w-full px-3 py-1.5 font-mono bg-slate-50 border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.admin.defTokLabel}
                </label>
                <input
                  type="number"
                  min={0}
                  value={formConfig.defaultMemberDailyTokens}
                  onChange={(e) =>
                    setFormConfig((p) => ({
                      ...p,
                      defaultMemberDailyTokens: Number(e.target.value) || 0,
                    }))
                  }
                  className="w-full px-3 py-1.5 font-mono bg-slate-50 border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.admin.sysMinsLabel}
                </label>
                <input
                  type="number"
                  min={1}
                  value={formConfig.dailySystemAudioMinutesLimit}
                  onChange={(e) =>
                    setFormConfig((p) => ({
                      ...p,
                      dailySystemAudioMinutesLimit: Number(e.target.value) || 1,
                    }))
                  }
                  className="w-full px-3 py-1.5 font-mono bg-slate-50 border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.admin.defMinLabel}
                </label>
                <input
                  type="number"
                  min={0}
                  value={formConfig.defaultMemberDailyAudioMinutes}
                  onChange={(e) =>
                    setFormConfig((p) => ({
                      ...p,
                      defaultMemberDailyAudioMinutes: Number(e.target.value) || 0,
                    }))
                  }
                  className="w-full px-3 py-1.5 font-mono bg-slate-50 border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.admin.sysReqsLabel}
                </label>
                <input
                  type="number"
                  min={1}
                  value={formConfig.dailySystemRequestLimit}
                  onChange={(e) =>
                    setFormConfig((p) => ({
                      ...p,
                      dailySystemRequestLimit: Number(e.target.value) || 1,
                    }))
                  }
                  className="w-full px-3 py-1.5 font-mono bg-slate-50 border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.admin.defReqLabel}
                </label>
                <input
                  type="number"
                  min={0}
                  value={formConfig.defaultMemberDailyRequests}
                  onChange={(e) =>
                    setFormConfig((p) => ({
                      ...p,
                      defaultMemberDailyRequests: Number(e.target.value) || 0,
                    }))
                  }
                  className="w-full px-3 py-1.5 font-mono bg-slate-50 border border-slate-200 rounded-md"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {t.admin.alertPctLabel}
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={formConfig.alertThresholdPct}
                onChange={(e) =>
                  setFormConfig((p) => ({
                    ...p,
                    alertThresholdPct: Number(e.target.value) || 80,
                  }))
                }
                className="w-28 px-3 py-1.5 font-mono bg-slate-50 border border-slate-200 rounded-md"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            {savedConfigToast ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <Check className="w-4 h-4" />
                {t.admin.savedConfigToast}
              </span>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={isSavingConfig}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              {isSavingConfig ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              {isSavingConfig ? t.admin.savingConfig : t.admin.saveConfigBtn}
            </button>
          </div>
        </form>

        {/* Usage Audit Log */}
        <section className="xl:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-600" />
              {t.admin.logsTitle}
            </h2>
            <span className="text-xs font-mono text-slate-500">
              {usageLogs.length} events
            </span>
          </div>

          {usageLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              {t.admin.emptyLogs}
            </div>
          ) : (
            <div className="max-h-[680px] overflow-y-auto overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="py-2 px-3">Time</th>
                    <th className="py-2 px-3">Member</th>
                    <th className="py-2 px-3">Action</th>
                    <th className="py-2 px-3">Model</th>
                    <th className="py-2 px-3 text-right">Audio</th>
                    <th className="py-2 px-3 text-right">Tokens (In+Out)</th>
                    <th className="py-2 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[11px]">
                  {usageLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">
                        {new Date(log.createdAtMs).toLocaleTimeString('th-TH', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </td>
                      <td className="py-2 px-3 max-w-[130px] truncate text-slate-800">
                        {log.email}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-600 max-w-[140px] truncate">
                        {log.model}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-slate-600">
                        {log.audioSeconds}s
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-slate-900">
                        {log.totalTokens.toLocaleString()}
                        <span className="text-slate-400 ml-1">
                          ({log.promptTokens}+{log.candidatesTokens})
                        </span>
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        {log.status === 'ok' ? (
                          <span className="text-emerald-700 font-semibold">OK</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-600 font-semibold">
                            <ShieldAlert className="w-3 h-3" />
                            {log.status}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Per-Member Usage Breakdown Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600" />
              {t.admin.memberUsageTitle}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{t.admin.memberUsageDesc}</p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">{t.admin.cols.member}</th>
                <th className="py-2.5 px-4">{t.admin.cols.roleStatus}</th>
                <th className="py-2.5 px-4 text-right">{t.admin.cols.todayRequests}</th>
                <th className="py-2.5 px-4 text-right">{t.admin.cols.todayAudio}</th>
                <th className="py-2.5 px-4 text-right">{t.admin.cols.todayTokens}</th>
                <th className="py-2.5 px-4">{t.admin.cols.dailyCap}</th>
                <th className="py-2.5 px-4 text-right">{t.admin.cols.allTime}</th>
                <th className="py-2.5 px-4 text-right">{t.admin.cols.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {sortedMembersWithUsage.map((m) => {
                const today = dailyByUid.get(m.uid);
                const draft = limitDrafts[m.uid] || {
                  tokens: m.dailyTokenLimit,
                  minutes: m.dailyAudioMinutesLimit,
                  requests: m.dailyRequestLimit,
                };
                const effTokCap =
                  m.dailyTokenLimit > 0
                    ? m.dailyTokenLimit
                    : quotaConfig.defaultMemberDailyTokens;
                const todayTok = today?.tokensUsed || 0;
                const pct =
                  effTokCap > 0 ? Math.round((todayTok / effTokCap) * 100) : 0;
                const isSelf = m.uid === currentAdmin.uid;
                const isBootAdmin = m.email === BOOTSTRAPPED_ADMIN_EMAIL;
                const isBusy = busyMemberUid === m.uid;

                return (
                  <tr key={m.uid} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{m.displayName}</p>
                      <p className="text-[11px] text-slate-500 font-mono">{m.email}</p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap space-y-1">
                      <div>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                            m.role === 'admin'
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {m.role === 'admin' ? 'Admin' : 'Member'}
                        </span>
                      </div>
                      <div>
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                            m.status === 'active'
                              ? 'text-emerald-700'
                              : 'text-red-600'
                          }`}
                        >
                          {m.status === 'active' ? (
                            <UserCheck className="w-3 h-3" />
                          ) : (
                            <UserX className="w-3 h-3" />
                          )}
                          {m.status === 'active' ? 'Active' : 'Suspended'}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {today?.requestsCount || 0}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {((today?.audioSeconds || 0) / 60).toFixed(1)}{' '}
                      {t.common.minutesUnit}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <p className="font-semibold text-slate-900">
                        {todayTok.toLocaleString()}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {effTokCap > 0 ? `${pct}% / ${effTokCap.toLocaleString()}` : 'Unlimited'}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          step={10000}
                          value={draft.tokens}
                          onChange={(e) =>
                            setLimitDrafts((prev) => ({
                              ...prev,
                              [m.uid]: {
                                ...draft,
                                tokens: Number(e.target.value) || 0,
                              },
                            }))
                          }
                          title={`Tokens (${t.admin.defaultHint})`}
                          className="w-24 px-2 py-1 text-[11px] font-mono bg-slate-50 border border-slate-200 rounded"
                        />
                        <input
                          type="number"
                          min={0}
                          step={5}
                          value={draft.minutes}
                          onChange={(e) =>
                            setLimitDrafts((prev) => ({
                              ...prev,
                              [m.uid]: {
                                ...draft,
                                minutes: Number(e.target.value) || 0,
                              },
                            }))
                          }
                          title={`Audio Mins (${t.admin.defaultHint})`}
                          className="w-14 px-2 py-1 text-[11px] font-mono bg-slate-50 border border-slate-200 rounded"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSaveMemberLimits(m)}
                          className="px-2 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded border border-blue-200 whitespace-nowrap"
                        >
                          {t.admin.saveLimitsBtn}
                        </button>
                      </div>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        Tokens / Mins ({t.admin.defaultHint})
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                      <p>{m.totalTokens.toLocaleString()} tok</p>
                      <p className="text-[10px] text-slate-400">
                        {m.totalRequests} reqs · {(m.totalAudioSeconds / 60).toFixed(1)}m
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                      {!isSelf && !isBootAdmin && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleSuspend(m)}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded border transition-colors ${
                              m.status === 'active'
                                ? 'text-red-700 bg-red-50 border-red-200 hover:bg-red-100'
                                : 'text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                            }`}
                          >
                            {m.status === 'active'
                              ? t.admin.suspendBtn
                              : t.admin.activateBtn}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleRole(m)}
                            className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors"
                          >
                            {m.role === 'admin'
                              ? t.admin.makeMemberBtn
                              : t.admin.makeAdminBtn}
                          </button>
                        </>
                      )}
                      {(isSelf || isBootAdmin) && (
                        <span className="text-[11px] text-slate-400 italic">
                          Primary Admin
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
