import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  AlertCircle,
  CloudUpload,
  Gauge,
  Loader2,
  LogIn,
  LogOut,
  Shield,
  ShieldAlert,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import { ApiMcpPortal } from './components/ApiMcpPortal';
import { HistorySidebar } from './components/HistorySidebar';
import { ReviewExportDashboard } from './components/ReviewExportDashboard';
import { SpeechToTextWorkspace } from './components/SpeechToTextWorkspace';
import { TextToSpeechStudio } from './components/TextToSpeechStudio';
import { auth, googleProvider } from './firebase';
import { copy } from './i18n';
import {
  DailyMemberUsage,
  DailySystemStats,
  MemberProfile,
  SystemQuotaConfig,
  TranscriptSession,
  TtsClipItem,
  UiLanguage,
  WorkspaceTab,
} from './types';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  createSessionInCloud,
  createTtsClipInCloud,
  DEFAULT_SYSTEM_QUOTA_CONFIG,
  deleteSessionInCloud,
  deleteTtsClipInCloud,
  ensureMemberRegistered,
  getBangkokDateKey,
  importLocalSessionsToCloud,
  subscribeDailySystemStats,
  subscribeMyDailyUsage,
  subscribeMyMemberProfile,
  subscribeSystemQuotaConfig,
  subscribeUserSessions,
  subscribeUserTtsClips,
  updateSessionInCloud,
} from './utils/cloudStore';
import {
  getStoredLanguage,
  loadAllSessions as loadLocalSessions,
  setStoredLanguage,
} from './utils/storage';

export default function App() {
  const [uiLang, setUiLang] = useState<UiLanguage>(() => getStoredLanguage());
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('stt');

  // Auth & Member state
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [memberProfile, setMemberProfile] = useState<MemberProfile | null>(null);

  // Cloud-synced user workspace state
  const [sessions, setSessions] = useState<TranscriptSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [ttsClips, setTtsClips] = useState<TtsClipItem[]>([]);
  const [ttsPrefill, setTtsPrefill] = useState('');

  // Quota & stats telemetry
  const [quotaConfig, setQuotaConfig] = useState<SystemQuotaConfig>({
    ...DEFAULT_SYSTEM_QUOTA_CONFIG,
    updatedByUid: 'system',
  });
  const [todayStats, setTodayStats] = useState<DailySystemStats>(() => ({
    dateKey: getBangkokDateKey(),
    totalRequests: 0,
    totalTokens: 0,
    promptTokens: 0,
    candidatesTokens: 0,
    totalAudioSeconds: 0,
    rateLimitHits: 0,
    lastModelUsed: '—',
  }));
  const [myDailyUsage, setMyDailyUsage] = useState<DailyMemberUsage | null>(null);

  // Local v1.0 migration state
  const [pendingLocalCount, setPendingLocalCount] = useState(0);
  const [isImportingLocal, setIsImportingLocal] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const t = copy[uiLang];

  useEffect(() => {
    document.documentElement.lang = uiLang;
  }, [uiLang]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        try {
          const prof = await ensureMemberRegistered(user);
          setMemberProfile(prof);
        } catch (err) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Unable to register member profile.'
          );
        }
      } else {
        setMemberProfile(null);
        setSessions([]);
        setActiveSessionId(null);
        setTtsClips([]);
        setMyDailyUsage(null);
        setActiveTab('stt');
      }
    });
    return () => unsub();
  }, []);

  // Attach Firestore subscriptions strictly when authenticated
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;
    const todayKey = getBangkokDateKey();

    const unsubProfile = subscribeMyMemberProfile(uid, (p) => {
      if (p) setMemberProfile(p);
    });
    const unsubSessions = subscribeUserSessions(
      uid,
      (loaded) => {
        setSessions(loaded);
        setActiveSessionId((prev) => {
          if (prev && loaded.some((s) => s.id === prev)) return prev;
          return loaded[0]?.id || null;
        });
      },
      (err) => setErrorMsg(err.message)
    );
    const unsubTts = subscribeUserTtsClips(
      uid,
      setTtsClips,
      (err) => setErrorMsg(err.message)
    );
    const unsubConfig = subscribeSystemQuotaConfig(setQuotaConfig);
    const unsubSysStats = subscribeDailySystemStats(todayKey, setTodayStats);
    const unsubMyDaily = subscribeMyDailyUsage(uid, todayKey, setMyDailyUsage);

    return () => {
      unsubProfile();
      unsubSessions();
      unsubTts();
      unsubConfig();
      unsubSysStats();
      unsubMyDaily();
    };
  }, [authReady, firebaseUser]);

  // Detect un-migrated local v1.0 sessions in IndexedDB
  useEffect(() => {
    if (!firebaseUser) {
      setPendingLocalCount(0);
      return;
    }
    let mounted = true;
    (async () => {
      try {
        const localSessions = await loadLocalSessions();
        if (!mounted) return;
        const cloudIds = new Set(sessions.map((s) => s.id));
        const unmigrated = localSessions.filter((ls) => !cloudIds.has(ls.id));
        setPendingLocalCount(unmigrated.length);
      } catch {
        // Ignore IndexedDB read issues
      }
    })();
    return () => {
      mounted = false;
    };
  }, [firebaseUser, sessions]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setErrorMsg(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleImportLocal = async () => {
    if (!firebaseUser || isImportingLocal) return;
    setIsImportingLocal(true);
    try {
      const count = await importLocalSessionsToCloud(firebaseUser.uid);
      setPendingLocalCount(0);
      setNoticeMsg(`${t.auth.importedToast} (${count})`);
      setTimeout(() => setNoticeMsg(null), 4000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsImportingLocal(false);
    }
  };

  const toggleLanguage = () => {
    setUiLang((prev) => {
      const next: UiLanguage = prev === 'th' ? 'en' : 'th';
      setStoredLanguage(next);
      return next;
    });
  };

  const isAdmin = Boolean(
    firebaseUser &&
      (memberProfile?.role === 'admin' ||
        firebaseUser.email === BOOTSTRAPPED_ADMIN_EMAIL)
  );

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || null,
    [sessions, activeSessionId]
  );

  const handleCreateSession = useCallback(
    async (session: TranscriptSession) => {
      if (!firebaseUser) return;
      await createSessionInCloud(firebaseUser.uid, session);
      setActiveSessionId(session.id);
    },
    [firebaseUser]
  );

  const handleUpdateSession = useCallback(
    async (updated: TranscriptSession) => {
      if (!firebaseUser) return;
      setSessions((prev) =>
        prev.map((s) => (s.id === updated.id ? updated : s))
      );
      await updateSessionInCloud(firebaseUser.uid, updated);
    },
    [firebaseUser]
  );

  const handleDeleteSession = useCallback(
    async (id: string) => {
      await deleteSessionInCloud(id);
      if (activeSessionId === id) {
        setActiveSessionId(sessions.find((s) => s.id !== id)?.id || null);
      }
    },
    [activeSessionId, sessions]
  );

  const handleSaveTtsClip = useCallback(
    async (clip: TtsClipItem) => {
      if (!firebaseUser) return;
      await createTtsClipInCloud(firebaseUser.uid, clip);
    },
    [firebaseUser]
  );

  const handleDeleteTtsClip = useCallback(async (id: string) => {
    await deleteTtsClipInCloud(id);
  }, []);

  const handleSendToTts = useCallback((text: string) => {
    setTtsPrefill(text);
    setActiveTab('tts');
  }, []);

  const handleConsumePrefill = useCallback(() => {
    setTtsPrefill('');
  }, []);

  // Compute quota telemetry for top status bar
  const effMemberTokensCap =
    memberProfile && memberProfile.dailyTokenLimit > 0
      ? memberProfile.dailyTokenLimit
      : quotaConfig.defaultMemberDailyTokens;
  const effMemberMinsCap =
    memberProfile && memberProfile.dailyAudioMinutesLimit > 0
      ? memberProfile.dailyAudioMinutesLimit
      : quotaConfig.defaultMemberDailyAudioMinutes;
  const effMemberReqsCap =
    memberProfile && memberProfile.dailyRequestLimit > 0
      ? memberProfile.dailyRequestLimit
      : quotaConfig.defaultMemberDailyRequests;

  const sysUsagePct = Math.min(
    100,
    Math.round(
      (todayStats.totalTokens / Math.max(1, quotaConfig.dailySystemTokenLimit)) *
        100
    )
  );
  const sysStatusLabel =
    sysUsagePct >= 100
      ? t.auth.systemFull
      : sysUsagePct >= quotaConfig.alertThresholdPct
      ? t.auth.systemNearLimit
      : t.auth.systemHealthy;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 px-6 h-14 flex items-center justify-between gap-4 shrink-0">
        {/* Zone 1: Brand Wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('stt');
          }}
          className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          {t.brand}
        </a>

        {/* Zone 2: Navigation Tabs */}
        {firebaseUser && (
          <nav className="flex items-center gap-5 overflow-x-auto h-full">
            <button
              type="button"
              onClick={() => setActiveTab('stt')}
              className={`h-full inline-flex items-center text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'stt'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.tabs.stt}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`h-full inline-flex items-center text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'dashboard'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.tabs.dashboard}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('tts')}
              className={`h-full inline-flex items-center text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'tts'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.tabs.tts}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('api')}
              className={`h-full inline-flex items-center text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'api'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.tabs.api}
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className={`h-full inline-flex items-center gap-1.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'admin'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-700 hover:text-blue-600'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                {t.tabs.admin}
              </button>
            )}
          </nav>
        )}

        {/* Zone 3: Member Identity + Language Switch */}
        <div className="flex items-center gap-2.5 shrink-0">
          {firebaseUser && (
            <div className="hidden md:flex items-center gap-2 pr-2 border-r border-slate-200">
              <span className="text-xs font-medium text-slate-700 max-w-[160px] truncate">
                {memberProfile?.displayName || firebaseUser.email}
              </span>
              {isAdmin && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 rounded">
                  ADMIN
                </span>
              )}
              <button
                type="button"
                onClick={handleSignOut}
                title={t.auth.signOutBtn}
                className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={toggleLanguage}
            className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {uiLang === 'th' ? 'ไทย / EN' : 'EN / ไทย'}
          </button>
        </div>
      </header>

      {/* Member Daily Quota Strip */}
      {firebaseUser && (
        <div className="bg-slate-100/80 border-b border-slate-200 px-6 py-1.5 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
              <Gauge className="w-3.5 h-3.5 text-blue-600" />
              {t.auth.myQuotaLabel}:
            </span>
            <span className="font-mono tabular-nums">
              {myDailyUsage?.requestsCount || 0} / {effMemberReqsCap} {t.auth.requestsUnit}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {((myDailyUsage?.audioSeconds || 0) / 60).toFixed(1)} / {effMemberMinsCap}{' '}
              {t.common.minutesUnit}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {(myDailyUsage?.tokensUsed || 0).toLocaleString()} /{' '}
              {effMemberTokensCap.toLocaleString()} {t.auth.tokensUnit}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span>
              {t.auth.systemStatusLabel}:{' '}
              <strong
                className={
                  sysUsagePct >= 100
                    ? 'text-red-600'
                    : sysUsagePct >= quotaConfig.alertThresholdPct
                    ? 'text-amber-700'
                    : 'text-emerald-700'
                }
              >
                {sysStatusLabel}
              </strong>{' '}
              <span className="font-mono">({sysUsagePct}%)</span>
            </span>
            <button
              type="button"
              onClick={handleSignOut}
              className="md:hidden text-red-600 font-medium hover:underline"
            >
              {t.auth.signOutBtn}
            </button>
          </div>
        </div>
      )}

      {/* Alerts & Notices */}
      {memberProfile?.status === 'suspended' && (
        <div className="bg-amber-50 border-b border-amber-200 px-6 py-3 flex items-center gap-3 text-xs text-amber-900">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
          <div>
            <strong className="font-semibold">{t.auth.suspendedTitle}: </strong>
            <span>{t.auth.suspendedDesc}</span>
          </div>
        </div>
      )}

      {firebaseUser && pendingLocalCount > 0 && (
        <div className="bg-blue-50 border-b border-blue-200 px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-blue-900">
          <div className="flex items-center gap-2">
            <CloudUpload className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              {t.auth.importLocalBanner} ({pendingLocalCount})
            </span>
          </div>
          <button
            type="button"
            disabled={isImportingLocal}
            onClick={handleImportLocal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-md transition-colors"
          >
            {isImportingLocal && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {isImportingLocal ? t.auth.importingLocal : t.auth.importLocalBtn}
          </button>
        </div>
      )}

      {noticeMsg && (
        <div className="bg-emerald-50 border-b border-emerald-200 px-6 py-2.5 flex items-center justify-between gap-4 text-xs text-emerald-800">
          <span>{noticeMsg}</span>
          <button
            type="button"
            onClick={() => setNoticeMsg(null)}
            className="p-1 text-emerald-700 hover:bg-emerald-100 rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="bg-red-50 border-b border-red-200 px-6 py-3 flex items-center justify-between gap-4 text-xs text-red-800"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>
              <strong className="font-semibold">{t.common.errorTitle}: </strong>
              {errorMsg}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            aria-label={t.common.dismiss}
            className="p-1 text-red-600 hover:bg-red-100 rounded transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Auth Loading or Sign-In Gate */}
      {!authReady ? (
        <div className="flex-1 flex items-center justify-center p-8">
          <Loader2 className="w-7 h-7 text-blue-600 animate-spin" />
        </div>
      ) : !firebaseUser ? (
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-xl w-full bg-white border border-slate-200 rounded-2xl p-8 space-y-6 shadow-xs">
            <div className="space-y-2 text-center">
              <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center mx-auto">
                <Sparkles className="w-6 h-6" />
              </div>
              <h1 className="text-2xl font-bold text-slate-900">
                {t.auth.gateTitle}
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                {t.auth.gateSubtitle}
              </p>
            </div>

            <div className="space-y-3 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-700">
              <div className="flex items-start gap-2.5">
                <CloudUpload className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <span>{t.auth.featureSync}</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Users className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <span>{t.auth.featureIsolation}</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Gauge className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <span>{t.auth.featureQuota}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSignIn}
              disabled={isSigningIn}
              className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-xl transition-colors"
            >
              {isSigningIn ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
              {isSigningIn ? t.auth.signingIn : t.auth.signInBtn}
            </button>
          </div>
        </main>
      ) : (
        /* Authenticated Workspace Body */
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          {activeTab !== 'tts' && activeTab !== 'api' && activeTab !== 'admin' && (
            <HistorySidebar
              uiLang={uiLang}
              sessions={sessions}
              activeSessionId={activeSessionId}
              onSelectSession={(id) => setActiveSessionId(id)}
              onDeleteSession={handleDeleteSession}
            />
          )}

          <main className="flex-1 min-w-0 overflow-y-auto">
            {activeTab === 'stt' && (
              <SpeechToTextWorkspace
                uiLang={uiLang}
                activeSession={activeSession}
                onCreateSession={handleCreateSession}
                onUpdateSession={handleUpdateSession}
                onGoToDashboard={() => setActiveTab('dashboard')}
                onError={setErrorMsg}
              />
            )}

            {activeTab === 'dashboard' && (
              <ReviewExportDashboard
                uiLang={uiLang}
                sessions={sessions}
                activeSession={activeSession}
                onSelectSession={(id) => setActiveSessionId(id)}
                onUpdateSession={handleUpdateSession}
                onGoToStt={() => setActiveTab('stt')}
                onSendToTts={handleSendToTts}
                onError={setErrorMsg}
              />
            )}

            {activeTab === 'tts' && (
              <TextToSpeechStudio
                uiLang={uiLang}
                clips={ttsClips}
                prefillText={ttsPrefill}
                onConsumePrefill={handleConsumePrefill}
                onSaveClip={handleSaveTtsClip}
                onDeleteClip={handleDeleteTtsClip}
                onError={setErrorMsg}
              />
            )}

            {activeTab === 'api' && <ApiMcpPortal uiLang={uiLang} />}

            {activeTab === 'admin' && isAdmin && memberProfile && (
              <AdminDashboard
                uiLang={uiLang}
                currentAdmin={memberProfile}
                quotaConfig={quotaConfig}
                onError={setErrorMsg}
              />
            )}
          </main>
        </div>
      )}
    </div>
  );
}
