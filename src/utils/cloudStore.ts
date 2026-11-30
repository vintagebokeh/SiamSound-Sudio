import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  DailyMemberUsage,
  DailySystemStats,
  MemberProfile,
  MemberRole,
  MemberStatus,
  SystemQuotaConfig,
  TranscriptSegment,
  TranscriptSession,
  TtsClipItem,
  UsageEventLog,
} from '../types';
import {
  loadAllSessions as loadLocalSessions,
  loadAllTtsClips as loadLocalTtsClips,
  removeSession as removeLocalSession,
  removeTtsClip as removeLocalTtsClip,
  saveSession as saveLocalSession,
  saveTtsClip as saveLocalTtsClip,
} from './storage';

import {
  DEFAULT_ACTIVE_MODELS,
  isAllowedModelForPipeline,
} from './modelCatalog';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'vintagebokeh@gmail.com';

export const DEFAULT_SYSTEM_QUOTA_CONFIG: Omit<
  SystemQuotaConfig,
  'updatedByUid'
> = {
  id: 'quota',
  tierName: 'Free Tier',
  dailySystemTokenLimit: 1_000_000,
  dailySystemRequestLimit: 500,
  dailySystemAudioMinutesLimit: 180,
  defaultMemberDailyTokens: 250_000,
  defaultMemberDailyRequests: 100,
  defaultMemberDailyAudioMinutes: 45,
  alertThresholdPct: 80,
  ...DEFAULT_ACTIVE_MODELS,
};

export function getBangkokDateKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function sanitizeId(raw: string, maxLen = 128): string {
  const cleaned = (raw || 'item').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, maxLen);
  return cleaned || `id_${Date.now()}`;
}

function clampStr(val: string | undefined, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

function sanitizeSegments(segments: TranscriptSegment[]): TranscriptSegment[] {
  return (segments || []).slice(0, 2000).map((s, idx) => ({
    id: clampStr(s.id || `seg-${idx}`, 128),
    speaker: clampStr(s.speaker || 'ผู้พูด 1', 80),
    startTime: Math.max(0, Number(s.startTime) || 0),
    endTime: Math.max(0, Number(s.endTime) || 0),
    text: clampStr(s.text, 8000),
    ...(s.proofreadText !== undefined
      ? { proofreadText: clampStr(s.proofreadText, 8000) }
      : {}),
    ...(s.proofreadAccepted !== undefined
      ? { proofreadAccepted: Boolean(s.proofreadAccepted) }
      : {}),
  }));
}

function sanitizeSessionPayload(ownerId: string, session: TranscriptSession) {
  const safeId = sanitizeId(session.id, 128);
  return {
    id: safeId,
    ownerId: sanitizeId(ownerId, 128),
    title: clampStr(session.title || 'Untitled Transcript', 300) || 'Untitled',
    sourceType: session.sourceType,
    ...(session.sourceUrl
      ? { sourceUrl: clampStr(session.sourceUrl, 1000) }
      : {}),
    mode: session.mode,
    reviewStatus: session.reviewStatus,
    durationSec: Math.min(86400, Math.max(0, Number(session.durationSec) || 0)),
    wordCount: Math.min(500000, Math.max(0, Number(session.wordCount) || 0)),
    detectedLanguages: (session.detectedLanguages || ['Thai'])
      .slice(0, 10)
      .map((l) => clampStr(l, 40)),
    ...(session.fileName ? { fileName: clampStr(session.fileName, 300) } : {}),
    ...(session.mimeType ? { mimeType: clampStr(session.mimeType, 100) } : {}),
    segments: sanitizeSegments(session.segments),
    ...(session.summary
      ? {
          summary: {
            overview: clampStr(session.summary.overview, 6000),
            keyPoints: (session.summary.keyPoints || [])
              .slice(0, 20)
              .map((k) => clampStr(k, 1000)),
            actionItems: (session.summary.actionItems || [])
              .slice(0, 20)
              .map((a) => clampStr(a, 1000)),
            generatedAt: Number(session.summary.generatedAt) || Date.now(),
          },
        }
      : {}),
    exportHistory: (session.exportHistory || []).slice(0, 100).map((e) => ({
      id: clampStr(e.id, 64),
      format: e.format,
      exportedAt: Number(e.exportedAt) || Date.now(),
    })),
    createdAtMs: Number(session.createdAt) || Date.now(),
    updatedAtMs: Number(session.updatedAt) || Date.now(),
  };
}

export async function ensureMemberRegistered(user: User): Promise<MemberProfile> {
  const ref = doc(db, 'members', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      // Keep display name / photo fresh & update lastActiveAt if active
      if (data.status === 'active') {
        await updateDoc(ref, {
          displayName: clampStr(user.displayName || user.email || 'Member', 120),
          ...(user.photoURL ? { photoURL: clampStr(user.photoURL, 1024) } : {}),
          lastActiveAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      return {
        uid: data.uid,
        email: data.email,
        displayName: data.displayName,
        photoURL: data.photoURL,
        role: data.role,
        status: data.status,
        dailyTokenLimit: Number(data.dailyTokenLimit) || 0,
        dailyRequestLimit: Number(data.dailyRequestLimit) || 0,
        dailyAudioMinutesLimit: Number(data.dailyAudioMinutesLimit) || 0,
        totalRequests: Number(data.totalRequests) || 0,
        totalTokens: Number(data.totalTokens) || 0,
        totalAudioSeconds: Number(data.totalAudioSeconds) || 0,
      };
    }

    const isBootstrapAdmin = user.email === BOOTSTRAPPED_ADMIN_EMAIL;
    const role: MemberRole = isBootstrapAdmin ? 'admin' : 'member';
    const profilePayload = {
      uid: sanitizeId(user.uid, 128),
      email: clampStr(user.email || '', 256),
      displayName: clampStr(user.displayName || user.email || 'Member', 120),
      ...(user.photoURL ? { photoURL: clampStr(user.photoURL, 1024) } : {}),
      role,
      status: 'active' as MemberStatus,
      dailyTokenLimit: 0,
      dailyRequestLimit: 0,
      dailyAudioMinutesLimit: 0,
      totalRequests: 0,
      totalTokens: 0,
      totalAudioSeconds: 0,
      lastActiveAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profilePayload);

    // Ensure system_config/quota exists when bootstrapped admin first signs in
    if (isBootstrapAdmin) {
      const cfgRef = doc(db, 'system_config', 'quota');
      const cfgSnap = await getDoc(cfgRef);
      if (!cfgSnap.exists()) {
        await setDoc(cfgRef, {
          ...DEFAULT_SYSTEM_QUOTA_CONFIG,
          updatedByUid: sanitizeId(user.uid, 128),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    return {
      uid: profilePayload.uid,
      email: profilePayload.email,
      displayName: profilePayload.displayName,
      photoURL: profilePayload.photoURL,
      role,
      status: 'active',
      dailyTokenLimit: 0,
      dailyRequestLimit: 0,
      dailyAudioMinutesLimit: 0,
      totalRequests: 0,
      totalTokens: 0,
      totalAudioSeconds: 0,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `members/${user.uid}`);
  }
}

export function subscribeMyMemberProfile(
  uid: string,
  onData: (profile: MemberProfile | null) => void,
  onErr?: (err: Error) => void
): Unsubscribe {
  const path = `members/${uid}`;
  return onSnapshot(
    doc(db, 'members', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        uid: d.uid,
        email: d.email,
        displayName: d.displayName,
        photoURL: d.photoURL,
        role: d.role,
        status: d.status,
        dailyTokenLimit: Number(d.dailyTokenLimit) || 0,
        dailyRequestLimit: Number(d.dailyRequestLimit) || 0,
        dailyAudioMinutesLimit: Number(d.dailyAudioMinutesLimit) || 0,
        totalRequests: Number(d.totalRequests) || 0,
        totalTokens: Number(d.totalTokens) || 0,
        totalAudioSeconds: Number(d.totalAudioSeconds) || 0,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (e) {
        onErr?.(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export function subscribeUserSessions(
  uid: string,
  onData: (sessions: TranscriptSession[]) => void,
  onErr?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'sessions'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    async (snap) => {
      let localAudioMap = new Map<string, Blob>();
      try {
        const localSessions = await loadLocalSessions();
        for (const ls of localSessions) {
          if (ls.audioBlob) localAudioMap.set(ls.id, ls.audioBlob);
        }
      } catch {
        // Ignore IndexedDB lookup issues
      }

      const items: TranscriptSession[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        const id = d.id || docSnap.id;
        return {
          id,
          ownerId: d.ownerId,
          title: d.title,
          createdAt: Number(d.createdAtMs) || Date.now(),
          updatedAt: Number(d.updatedAtMs) || Date.now(),
          sourceType: d.sourceType || 'upload',
          sourceUrl: d.sourceUrl,
          mode: d.mode || 'diarize',
          reviewStatus: d.reviewStatus || 'needs_review',
          durationSec: Number(d.durationSec) || 0,
          wordCount: Number(d.wordCount) || 0,
          detectedLanguages: Array.isArray(d.detectedLanguages)
            ? d.detectedLanguages
            : ['Thai'],
          fileName: d.fileName,
          mimeType: d.mimeType,
          audioBlob: localAudioMap.get(id),
          segments: Array.isArray(d.segments) ? d.segments : [],
          summary: d.summary,
          exportHistory: Array.isArray(d.exportHistory) ? d.exportHistory : [],
        };
      });

      items.sort((a, b) => b.createdAt - a.createdAt);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'sessions');
      } catch (e) {
        onErr?.(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export async function createSessionInCloud(
  uid: string,
  session: TranscriptSession
): Promise<void> {
  const safeId = sanitizeId(session.id, 128);
  const normalizedSession: TranscriptSession = {
    ...session,
    id: safeId,
    ownerId: uid,
  };
  await saveLocalSession(normalizedSession).catch(() => {});

  const payload = sanitizeSessionPayload(uid, normalizedSession);
  try {
    await setDoc(doc(db, 'sessions', safeId), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `sessions/${safeId}`);
  }
}

export async function updateSessionInCloud(
  uid: string,
  session: TranscriptSession
): Promise<void> {
  const safeId = sanitizeId(session.id, 128);
  const normalizedSession: TranscriptSession = {
    ...session,
    id: safeId,
    ownerId: uid,
  };
  await saveLocalSession(normalizedSession).catch(() => {});

  const payload = sanitizeSessionPayload(uid, normalizedSession);
  const patch: Record<string, unknown> = {
    title: payload.title,
    reviewStatus: payload.reviewStatus,
    durationSec: payload.durationSec,
    wordCount: payload.wordCount,
    detectedLanguages: payload.detectedLanguages,
    segments: payload.segments,
    exportHistory: payload.exportHistory,
    updatedAtMs: payload.updatedAtMs,
    updatedAt: serverTimestamp(),
  };
  if (payload.summary) {
    patch.summary = payload.summary;
  }

  try {
    await updateDoc(doc(db, 'sessions', safeId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sessions/${safeId}`);
  }
}

export async function deleteSessionInCloud(id: string): Promise<void> {
  const safeId = sanitizeId(id, 128);
  await removeLocalSession(safeId).catch(() => {});
  try {
    await deleteDoc(doc(db, 'sessions', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `sessions/${safeId}`);
  }
}

export async function importLocalSessionsToCloud(uid: string): Promise<number> {
  const locals = await loadLocalSessions();
  if (locals.length === 0) return 0;

  let imported = 0;
  for (const s of locals) {
    const safeId = sanitizeId(s.id, 128);
    const ref = doc(db, 'sessions', safeId);
    const existing = await getDoc(ref).catch(() => null);
    if (existing && existing.exists()) continue;

    await createSessionInCloud(uid, { ...s, id: safeId, ownerId: uid });
    imported++;
  }
  return imported;
}

export function subscribeUserTtsClips(
  uid: string,
  onData: (clips: TtsClipItem[]) => void,
  onErr?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'tts_clips'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    async (snap) => {
      const localBlobMap = new Map<string, Blob>();
      try {
        const locals = await loadLocalTtsClips();
        for (const c of locals) {
          if (c.audioBlob) localBlobMap.set(c.id, c.audioBlob);
        }
      } catch {
        // Ignore
      }

      const items: TtsClipItem[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        const id = d.id || docSnap.id;
        return {
          id,
          ownerId: d.ownerId,
          title: d.title,
          mode: d.mode || 'single',
          voiceName: d.voiceName || 'Kore',
          secondaryVoiceName: d.secondaryVoiceName,
          stylePrompt: d.stylePrompt || '',
          script: d.script || '',
          secondaryScript: d.secondaryScript,
          speaker1Name: d.speaker1Name,
          speaker2Name: d.speaker2Name,
          createdAt: Number(d.createdAtMs) || Date.now(),
          audioBlob: localBlobMap.get(id),
        };
      });
      items.sort((a, b) => b.createdAt - a.createdAt);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'tts_clips');
      } catch (e) {
        onErr?.(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export async function createTtsClipInCloud(
  uid: string,
  clip: TtsClipItem
): Promise<void> {
  const safeId = sanitizeId(clip.id, 128);
  if (clip.audioBlob) {
    await saveLocalTtsClip({ ...clip, id: safeId, ownerId: uid }).catch(() => {});
  }

  try {
    await setDoc(doc(db, 'tts_clips', safeId), {
      id: safeId,
      ownerId: sanitizeId(uid, 128),
      title: clampStr(clip.title || 'Voiceover', 200),
      mode: clip.mode,
      voiceName: clampStr(clip.voiceName, 64),
      ...(clip.secondaryVoiceName
        ? { secondaryVoiceName: clampStr(clip.secondaryVoiceName, 64) }
        : {}),
      stylePrompt: clampStr(clip.stylePrompt, 500),
      script: clampStr(clip.script, 12000),
      ...(clip.secondaryScript
        ? { secondaryScript: clampStr(clip.secondaryScript, 12000) }
        : {}),
      ...(clip.speaker1Name
        ? { speaker1Name: clampStr(clip.speaker1Name, 80) }
        : {}),
      ...(clip.speaker2Name
        ? { speaker2Name: clampStr(clip.speaker2Name, 80) }
        : {}),
      createdAtMs: Number(clip.createdAt) || Date.now(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tts_clips/${safeId}`);
  }
}

export async function deleteTtsClipInCloud(id: string): Promise<void> {
  const safeId = sanitizeId(id, 128);
  await removeLocalTtsClip(safeId).catch(() => {});
  try {
    await deleteDoc(doc(db, 'tts_clips', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tts_clips/${safeId}`);
  }
}

export function subscribeSystemQuotaConfig(
  onData: (config: SystemQuotaConfig) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'system_config', 'quota'),
    (snap) => {
      if (!snap.exists()) {
        onData({ ...DEFAULT_SYSTEM_QUOTA_CONFIG, updatedByUid: 'system' });
        return;
      }
      const d = snap.data();
      onData({
        id: d.id || 'quota',
        tierName: d.tierName || DEFAULT_SYSTEM_QUOTA_CONFIG.tierName,
        dailySystemTokenLimit:
          Number(d.dailySystemTokenLimit) ||
          DEFAULT_SYSTEM_QUOTA_CONFIG.dailySystemTokenLimit,
        dailySystemRequestLimit:
          Number(d.dailySystemRequestLimit) ||
          DEFAULT_SYSTEM_QUOTA_CONFIG.dailySystemRequestLimit,
        dailySystemAudioMinutesLimit:
          Number(d.dailySystemAudioMinutesLimit) ||
          DEFAULT_SYSTEM_QUOTA_CONFIG.dailySystemAudioMinutesLimit,
        defaultMemberDailyTokens:
          Number(d.defaultMemberDailyTokens) ??
          DEFAULT_SYSTEM_QUOTA_CONFIG.defaultMemberDailyTokens,
        defaultMemberDailyRequests:
          Number(d.defaultMemberDailyRequests) ??
          DEFAULT_SYSTEM_QUOTA_CONFIG.defaultMemberDailyRequests,
        defaultMemberDailyAudioMinutes:
          Number(d.defaultMemberDailyAudioMinutes) ??
          DEFAULT_SYSTEM_QUOTA_CONFIG.defaultMemberDailyAudioMinutes,
        alertThresholdPct:
          Number(d.alertThresholdPct) ||
          DEFAULT_SYSTEM_QUOTA_CONFIG.alertThresholdPct,
        sttModel: isAllowedModelForPipeline('sttModel', d.sttModel)
          ? d.sttModel
          : DEFAULT_ACTIVE_MODELS.sttModel,
        youtubeModel: isAllowedModelForPipeline('youtubeModel', d.youtubeModel)
          ? d.youtubeModel
          : DEFAULT_ACTIVE_MODELS.youtubeModel,
        analysisModel: isAllowedModelForPipeline('analysisModel', d.analysisModel)
          ? d.analysisModel
          : DEFAULT_ACTIVE_MODELS.analysisModel,
        liveModel: isAllowedModelForPipeline('liveModel', d.liveModel)
          ? d.liveModel
          : DEFAULT_ACTIVE_MODELS.liveModel,
        ttsModel: isAllowedModelForPipeline('ttsModel', d.ttsModel)
          ? d.ttsModel
          : DEFAULT_ACTIVE_MODELS.ttsModel,
        updatedByUid: d.updatedByUid || 'system',
      });
    },
    () => {
      onData({ ...DEFAULT_SYSTEM_QUOTA_CONFIG, updatedByUid: 'system' });
    }
  );
}

export function subscribeDailySystemStats(
  dateKey: string,
  onData: (stats: DailySystemStats) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'system_stats', dateKey),
    (snap) => {
      if (!snap.exists()) {
        onData({
          dateKey,
          totalRequests: 0,
          totalTokens: 0,
          promptTokens: 0,
          candidatesTokens: 0,
          totalAudioSeconds: 0,
          rateLimitHits: 0,
          lastModelUsed: '—',
        });
        return;
      }
      const d = snap.data();
      onData({
        dateKey: d.dateKey || dateKey,
        totalRequests: Number(d.totalRequests) || 0,
        totalTokens: Number(d.totalTokens) || 0,
        promptTokens: Number(d.promptTokens) || 0,
        candidatesTokens: Number(d.candidatesTokens) || 0,
        totalAudioSeconds: Number(d.totalAudioSeconds) || 0,
        rateLimitHits: Number(d.rateLimitHits) || 0,
        lastModelUsed: d.lastModelUsed || '—',
      });
    },
    () => {
      onData({
        dateKey,
        totalRequests: 0,
        totalTokens: 0,
        promptTokens: 0,
        candidatesTokens: 0,
        totalAudioSeconds: 0,
        rateLimitHits: 0,
        lastModelUsed: '—',
      });
    }
  );
}

export function subscribeMyDailyUsage(
  uid: string,
  dateKey: string,
  onData: (usage: DailyMemberUsage | null) => void
): Unsubscribe {
  const usageId = `${dateKey}_${sanitizeId(uid, 128)}`;
  return onSnapshot(
    doc(db, 'daily_usage', usageId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        id: d.id || usageId,
        dateKey: d.dateKey || dateKey,
        uid: d.uid,
        email: d.email,
        displayName: d.displayName,
        requestsCount: Number(d.requestsCount) || 0,
        tokensUsed: Number(d.tokensUsed) || 0,
        promptTokens: Number(d.promptTokens) || 0,
        candidatesTokens: Number(d.candidatesTokens) || 0,
        audioSeconds: Number(d.audioSeconds) || 0,
        rateLimitHits: Number(d.rateLimitHits) || 0,
        lastAction: d.lastAction || '',
        lastModelUsed: d.lastModelUsed || '',
      });
    },
    () => {
      onData(null);
    }
  );
}

// --- Admin Subscriptions & Mutations ---

export function subscribeAllMembers(
  onData: (members: MemberProfile[]) => void,
  onErr?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'members'),
    (snap) => {
      const list: MemberProfile[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          uid: d.uid || docSnap.id,
          email: d.email || '',
          displayName: d.displayName || d.email || 'Member',
          photoURL: d.photoURL,
          role: d.role || 'member',
          status: d.status || 'active',
          dailyTokenLimit: Number(d.dailyTokenLimit) || 0,
          dailyRequestLimit: Number(d.dailyRequestLimit) || 0,
          dailyAudioMinutesLimit: Number(d.dailyAudioMinutesLimit) || 0,
          totalRequests: Number(d.totalRequests) || 0,
          totalTokens: Number(d.totalTokens) || 0,
          totalAudioSeconds: Number(d.totalAudioSeconds) || 0,
        };
      });
      list.sort((a, b) => b.totalTokens - a.totalTokens);
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'members');
      } catch (e) {
        onErr?.(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export function subscribeDailyUsageForDate(
  dateKey: string,
  onData: (rows: DailyMemberUsage[]) => void,
  onErr?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'daily_usage'),
    where('dateKey', '==', dateKey)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows: DailyMemberUsage[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id || docSnap.id,
          dateKey: d.dateKey || dateKey,
          uid: d.uid,
          email: d.email || '',
          displayName: d.displayName || d.email || 'Member',
          requestsCount: Number(d.requestsCount) || 0,
          tokensUsed: Number(d.tokensUsed) || 0,
          promptTokens: Number(d.promptTokens) || 0,
          candidatesTokens: Number(d.candidatesTokens) || 0,
          audioSeconds: Number(d.audioSeconds) || 0,
          rateLimitHits: Number(d.rateLimitHits) || 0,
          lastAction: d.lastAction || '',
          lastModelUsed: d.lastModelUsed || '',
        };
      });
      rows.sort((a, b) => b.tokensUsed - a.tokensUsed);
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'daily_usage');
      } catch (e) {
        onErr?.(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export function subscribeUsageLogsForDate(
  dateKey: string,
  onData: (logs: UsageEventLog[]) => void,
  onErr?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'usage_logs'),
    where('dateKey', '==', dateKey)
  );
  return onSnapshot(
    q,
    (snap) => {
      const logs: UsageEventLog[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: d.id || docSnap.id,
          dateKey: d.dateKey || dateKey,
          uid: d.uid,
          email: d.email || '',
          displayName: d.displayName || '',
          action: d.action,
          model: d.model || '',
          promptTokens: Number(d.promptTokens) || 0,
          candidatesTokens: Number(d.candidatesTokens) || 0,
          totalTokens: Number(d.totalTokens) || 0,
          audioSeconds: Number(d.audioSeconds) || 0,
          status: d.status || 'ok',
          createdAtMs: Number(d.createdAtMs) || 0,
        };
      });
      logs.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(logs.slice(0, 100));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'usage_logs');
      } catch (e) {
        onErr?.(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export async function adminSaveSystemQuotaConfig(
  adminUid: string,
  config: Omit<SystemQuotaConfig, 'id' | 'updatedByUid'>
): Promise<void> {
  const ref = doc(db, 'system_config', 'quota');
  try {
    const snap = await getDoc(ref);
    const sanitized = {
      tierName: clampStr(config.tierName || 'Free Tier', 100),
      dailySystemTokenLimit: Math.max(
        1000,
        Math.round(Number(config.dailySystemTokenLimit) || 1_000_000)
      ),
      dailySystemRequestLimit: Math.max(
        1,
        Math.round(Number(config.dailySystemRequestLimit) || 500)
      ),
      dailySystemAudioMinutesLimit: Math.max(
        1,
        Math.round(Number(config.dailySystemAudioMinutesLimit) || 180)
      ),
      defaultMemberDailyTokens: Math.max(
        0,
        Math.round(Number(config.defaultMemberDailyTokens) || 0)
      ),
      defaultMemberDailyRequests: Math.max(
        0,
        Math.round(Number(config.defaultMemberDailyRequests) || 0)
      ),
      defaultMemberDailyAudioMinutes: Math.max(
        0,
        Math.round(Number(config.defaultMemberDailyAudioMinutes) || 0)
      ),
      alertThresholdPct: Math.min(
        100,
        Math.max(1, Math.round(Number(config.alertThresholdPct) || 80))
      ),
      sttModel: isAllowedModelForPipeline('sttModel', config.sttModel)
        ? config.sttModel
        : DEFAULT_ACTIVE_MODELS.sttModel,
      youtubeModel: isAllowedModelForPipeline('youtubeModel', config.youtubeModel)
        ? config.youtubeModel
        : DEFAULT_ACTIVE_MODELS.youtubeModel,
      analysisModel: isAllowedModelForPipeline('analysisModel', config.analysisModel)
        ? config.analysisModel
        : DEFAULT_ACTIVE_MODELS.analysisModel,
      liveModel: isAllowedModelForPipeline('liveModel', config.liveModel)
        ? config.liveModel
        : DEFAULT_ACTIVE_MODELS.liveModel,
      ttsModel: isAllowedModelForPipeline('ttsModel', config.ttsModel)
        ? config.ttsModel
        : DEFAULT_ACTIVE_MODELS.ttsModel,
      updatedByUid: sanitizeId(adminUid, 128),
      updatedAt: serverTimestamp(),
    };

    if (!snap.exists()) {
      await setDoc(ref, {
        id: 'quota',
        ...sanitized,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, sanitized);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'system_config/quota');
  }
}

export async function adminUpdateMemberSettings(
  adminUid: string,
  targetMember: MemberProfile,
  patch: {
    role?: MemberRole;
    status?: MemberStatus;
    dailyTokenLimit?: number;
    dailyRequestLimit?: number;
    dailyAudioMinutesLimit?: number;
  }
): Promise<void> {
  const targetUid = sanitizeId(targetMember.uid, 128);
  const memberRef = doc(db, 'members', targetUid);
  const adminMarkerRef = doc(db, 'admins', targetUid);
  try {
    const nextRole = patch.role ?? targetMember.role;
    await updateDoc(memberRef, {
      role: nextRole,
      status: patch.status ?? targetMember.status,
      dailyTokenLimit: Math.max(
        0,
        Math.round(patch.dailyTokenLimit ?? targetMember.dailyTokenLimit)
      ),
      dailyRequestLimit: Math.max(
        0,
        Math.round(patch.dailyRequestLimit ?? targetMember.dailyRequestLimit)
      ),
      dailyAudioMinutesLimit: Math.max(
        0,
        Math.round(
          patch.dailyAudioMinutesLimit ?? targetMember.dailyAudioMinutesLimit
        )
      ),
      updatedAt: serverTimestamp(),
    });

    if (patch.role === 'admin') {
      const snap = await getDoc(adminMarkerRef);
      if (!snap.exists()) {
        await setDoc(adminMarkerRef, {
          uid: targetUid,
          email: clampStr(targetMember.email, 256),
          grantedBy: sanitizeId(adminUid, 128),
          createdAt: serverTimestamp(),
        });
      }
    } else if (patch.role === 'member' && targetMember.email !== BOOTSTRAPPED_ADMIN_EMAIL) {
      const snap = await getDoc(adminMarkerRef);
      if (snap.exists()) {
        await deleteDoc(adminMarkerRef);
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `members/${targetUid}`);
  }
}
