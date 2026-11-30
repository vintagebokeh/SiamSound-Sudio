import crypto from "node:crypto";
import fsSync from "node:fs";
import path from "node:path";
import {
  type ActiveModelRouting,
  DEFAULT_ACTIVE_MODELS,
  isAllowedModelForPipeline,
} from "./src/utils/modelCatalog.ts";

interface FirebaseClientConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

const configPath = path.resolve(process.cwd(), "firebase-applet-config.json");
const firebaseConfig: FirebaseClientConfig = JSON.parse(
  fsSync.readFileSync(configPath, "utf8")
);

export const BOOTSTRAPPED_ADMIN_EMAIL = "vintagebokeh@gmail.com";

let lastObservedModels: ActiveModelRouting = { ...DEFAULT_ACTIVE_MODELS };

export function getLastObservedActiveModels(): ActiveModelRouting {
  return { ...lastObservedModels };
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  idToken: string;
}

export interface UsageAccumulator {
  promptTokens: number;
  candidatesTokens: number;
  totalTokens: number;
  rateLimitHits: number;
  modelUsed: string;
  audioSeconds: number;
}

export function createUsageAccumulator(audioSeconds = 0): UsageAccumulator {
  return {
    promptTokens: 0,
    candidatesTokens: 0,
    totalTokens: 0,
    rateLimitHits: 0,
    modelUsed: "",
    audioSeconds: Math.max(0, Math.round(audioSeconds)),
  };
}

export function addResponseUsage(
  acc: UsageAccumulator | undefined,
  modelName: string,
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  }
) {
  if (!acc) return;
  if (modelName) acc.modelUsed = modelName;
  if (!usageMetadata) return;
  const prompt = Number(usageMetadata.promptTokenCount || 0);
  const cand = Number(usageMetadata.candidatesTokenCount || 0);
  const total = Number(usageMetadata.totalTokenCount || prompt + cand);
  acc.promptTokens += prompt;
  acc.candidatesTokens += cand;
  acc.totalTokens += total;
}

export function getBangkokDateKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

// Short 30-second cache of verified Firebase ID tokens
const tokenCache = new Map<
  string,
  { user: Omit<VerifiedFirebaseUser, "idToken">; expiresAt: number }
>();

export async function verifyFirebaseIdToken(
  idToken: string
): Promise<VerifiedFirebaseUser> {
  if (!idToken || idToken.length < 20) {
    throw new Error("UNAUTHENTICATED: Missing Firebase ID token.");
  }

  const hash = crypto.createHash("sha256").update(idToken).digest("hex");
  const cached = tokenCache.get(hash);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.user, idToken };
  }

  const resp = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${firebaseConfig.apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
      signal: AbortSignal.timeout(8_000),
    }
  );

  if (!resp.ok) {
    throw new Error("UNAUTHENTICATED: Invalid or expired Google sign-in session.");
  }

  const data = (await resp.json()) as {
    users?: Array<{
      localId?: string;
      email?: string;
      emailVerified?: boolean;
      displayName?: string;
    }>;
  };

  const u = data.users?.[0];
  if (!u?.localId || !u.email) {
    throw new Error("UNAUTHENTICATED: Unable to resolve authenticated Google user.");
  }
  if (!u.emailVerified) {
    throw new Error("UNAUTHENTICATED: Google account email must be verified.");
  }

  const user = {
    uid: u.localId,
    email: u.email,
    emailVerified: Boolean(u.emailVerified),
    displayName: u.displayName || u.email,
  };

  tokenCache.set(hash, {
    user,
    expiresAt: Date.now() + 30_000,
  });

  return { ...user, idToken };
}

function firestoreDocUrl(docPath: string): string {
  return `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/${docPath}`;
}

function firestoreCommitUrl(): string {
  return `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents:commit`;
}

function firestoreDocResourceName(docPath: string): string {
  return `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/${docPath}`;
}

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
}

interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

async function getFirestoreDoc(
  docPath: string,
  idToken: string
): Promise<FirestoreDocument | null> {
  const resp = await fetch(firestoreDocUrl(docPath), {
    headers: { Authorization: `Bearer ${idToken}` },
    signal: AbortSignal.timeout(8_000),
  });
  if (resp.status === 404) return null;
  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    console.warn(`[SiamSound Firestore GET ${docPath}] ${resp.status}: ${errText.slice(0, 160)}`);
    return null;
  }
  return (await resp.json()) as FirestoreDocument;
}

function readNum(
  doc: FirestoreDocument | null,
  field: string,
  fallback = 0
): number {
  const val = doc?.fields?.[field];
  if (!val) return fallback;
  if (val.integerValue !== undefined) return Number(val.integerValue) || 0;
  if (val.doubleValue !== undefined) return Number(val.doubleValue) || 0;
  return fallback;
}

function readStr(
  doc: FirestoreDocument | null,
  field: string,
  fallback = ""
): string {
  return doc?.fields?.[field]?.stringValue ?? fallback;
}

function numField(val: number): FirestoreValue {
  const rounded = Math.max(0, Math.round(val));
  return { integerValue: String(rounded) };
}

function strField(val: string, maxLen: number): FirestoreValue {
  return { stringValue: String(val ?? "").slice(0, maxLen) };
}

export async function enforceQuotaForUser(
  user: VerifiedFirebaseUser,
  requestedAudioSeconds = 0
): Promise<{
  isAdmin: boolean;
  tierName: string;
  activeModels: ActiveModelRouting;
}> {
  const dateKey = getBangkokDateKey();
  const safeUid = user.uid.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);

  const [memberDoc, configDoc, sysStatsDoc, memberDailyDoc] = await Promise.all([
    getFirestoreDoc(`members/${safeUid}`, user.idToken),
    getFirestoreDoc("system_config/quota", user.idToken),
    getFirestoreDoc(`system_stats/${dateKey}`, user.idToken),
    getFirestoreDoc(`daily_usage/${dateKey}_${safeUid}`, user.idToken),
  ]);

  const role = readStr(
    memberDoc,
    "role",
    user.email === BOOTSTRAPPED_ADMIN_EMAIL ? "admin" : "member"
  );
  const status = readStr(memberDoc, "status", "active");
  const isAdmin = role === "admin" || user.email === BOOTSTRAPPED_ADMIN_EMAIL;

  const tierName = readStr(configDoc, "tierName", "Free Tier");
  const rawStt = readStr(configDoc, "sttModel", "");
  const rawYt = readStr(configDoc, "youtubeModel", "");
  const rawAnalysis = readStr(configDoc, "analysisModel", "");
  const rawLive = readStr(configDoc, "liveModel", "");
  const rawTts = readStr(configDoc, "ttsModel", "");

  const activeModels: ActiveModelRouting = {
    sttModel: isAllowedModelForPipeline("sttModel", rawStt)
      ? rawStt
      : DEFAULT_ACTIVE_MODELS.sttModel,
    youtubeModel: isAllowedModelForPipeline("youtubeModel", rawYt)
      ? rawYt
      : DEFAULT_ACTIVE_MODELS.youtubeModel,
    analysisModel: isAllowedModelForPipeline("analysisModel", rawAnalysis)
      ? rawAnalysis
      : DEFAULT_ACTIVE_MODELS.analysisModel,
    liveModel: isAllowedModelForPipeline("liveModel", rawLive)
      ? rawLive
      : DEFAULT_ACTIVE_MODELS.liveModel,
    ttsModel: isAllowedModelForPipeline("ttsModel", rawTts)
      ? rawTts
      : DEFAULT_ACTIVE_MODELS.ttsModel,
  };
  lastObservedModels = activeModels;

  if (status === "suspended") {
    throw new Error(
      "ACCOUNT_SUSPENDED: บัญชีของท่านถูกระงับการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ (Admin)"
    );
  }

  // Non-admin quota checks against configured Tier limits
  if (!isAdmin) {
    const sysTokenLimit = readNum(configDoc, "dailySystemTokenLimit", 1_000_000);
    const sysReqLimit = readNum(configDoc, "dailySystemRequestLimit", 500);
    const sysMinLimit = readNum(configDoc, "dailySystemAudioMinutesLimit", 180);

    const sysTokensUsed = readNum(sysStatsDoc, "totalTokens", 0);
    const sysReqUsed = readNum(sysStatsDoc, "totalRequests", 0);
    const sysMinUsed = readNum(sysStatsDoc, "totalAudioSeconds", 0) / 60;

    if (
      sysTokensUsed >= sysTokenLimit ||
      sysReqUsed >= sysReqLimit ||
      sysMinUsed + requestedAudioSeconds / 60 > sysMinLimit + 5
    ) {
      throw new Error(
        "SYSTEM_QUOTA_EXCEEDED: โควตาเครดิตรวมของระบบประจำวันนี้เต็มแล้ว กรุณาแจ้งแอดมินเพื่อตรวจสอบหรือขยายเพดาน Tier"
      );
    }

    const customTok = readNum(memberDoc, "dailyTokenLimit", 0);
    const customReq = readNum(memberDoc, "dailyRequestLimit", 0);
    const customMin = readNum(memberDoc, "dailyAudioMinutesLimit", 0);

    const defTok = readNum(configDoc, "defaultMemberDailyTokens", 250_000);
    const defReq = readNum(configDoc, "defaultMemberDailyRequests", 100);
    const defMin = readNum(configDoc, "defaultMemberDailyAudioMinutes", 45);

    const effTokLimit = customTok > 0 ? customTok : defTok;
    const effReqLimit = customReq > 0 ? customReq : defReq;
    const effMinLimit = customMin > 0 ? customMin : defMin;

    const myTokUsed = readNum(memberDailyDoc, "tokensUsed", 0);
    const myReqUsed = readNum(memberDailyDoc, "requestsCount", 0);
    const myMinUsed = readNum(memberDailyDoc, "audioSeconds", 0) / 60;

    if (
      (effTokLimit > 0 && myTokUsed >= effTokLimit) ||
      (effReqLimit > 0 && myReqUsed >= effReqLimit) ||
      (effMinLimit > 0 && myMinUsed >= effMinLimit)
    ) {
      throw new Error(
        "MEMBER_QUOTA_EXCEEDED: คุณใช้งานเกินโควตาประจำวันนี้แล้ว กรุณารอรีเซ็ตเวลา 00:00 น. หรือติดต่อแอดมินเพื่อขอเพิ่มโควตา"
      );
    }
  }

  return { isAdmin, tierName, activeModels };
}

export async function recordUsageToFirestore(params: {
  user: VerifiedFirebaseUser;
  action: "stt_file" | "stt_url" | "stt_live" | "analyze" | "tts";
  acc: UsageAccumulator;
  status: "ok" | "rate_limited" | "error";
}): Promise<void> {
  const { user, action, acc, status } = params;
  const dateKey = getBangkokDateKey();
  const safeUid = user.uid.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
  const dailyId = `${dateKey}_${safeUid}`;
  const logId = `log_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;

  const modelUsed = (acc.modelUsed || "gemini-2.5-flash").slice(0, 120);
  const promptTokens = Math.max(0, Math.round(acc.promptTokens));
  const candidatesTokens = Math.max(0, Math.round(acc.candidatesTokens));
  const totalTokens = Math.max(
    promptTokens + candidatesTokens,
    Math.round(acc.totalTokens)
  );
  const audioSeconds = Math.max(0, Math.round(acc.audioSeconds));
  const rateLimitHits = Math.max(0, Math.round(acc.rateLimitHits));

  try {
    const [sysStatsDoc, dailyDoc, memberDoc] = await Promise.all([
      getFirestoreDoc(`system_stats/${dateKey}`, user.idToken),
      getFirestoreDoc(`daily_usage/${dailyId}`, user.idToken),
      getFirestoreDoc(`members/${safeUid}`, user.idToken),
    ]);

    const writes: Array<Record<string, unknown>> = [];

    // 1. system_stats/{dateKey}
    const sysStatsName = firestoreDocResourceName(`system_stats/${dateKey}`);
    const sysCreatedAt = sysStatsDoc?.fields?.createdAt;
    writes.push({
      update: {
        name: sysStatsName,
        fields: {
          dateKey: strField(dateKey, 16),
          totalRequests: numField(readNum(sysStatsDoc, "totalRequests") + 1),
          totalTokens: numField(readNum(sysStatsDoc, "totalTokens") + totalTokens),
          promptTokens: numField(readNum(sysStatsDoc, "promptTokens") + promptTokens),
          candidatesTokens: numField(
            readNum(sysStatsDoc, "candidatesTokens") + candidatesTokens
          ),
          totalAudioSeconds: numField(
            readNum(sysStatsDoc, "totalAudioSeconds") + audioSeconds
          ),
          rateLimitHits: numField(
            readNum(sysStatsDoc, "rateLimitHits") + rateLimitHits
          ),
          lastModelUsed: strField(modelUsed, 120),
          ...(sysCreatedAt ? { createdAt: sysCreatedAt } : {}),
        },
      },
      updateTransforms: [
        ...(!sysCreatedAt
          ? [{ fieldPath: "createdAt", setToServerValue: "REQUEST_TIME" }]
          : []),
        { fieldPath: "updatedAt", setToServerValue: "REQUEST_TIME" },
      ],
    });

    // 2. daily_usage/{dateKey}_{uid}
    const dailyName = firestoreDocResourceName(`daily_usage/${dailyId}`);
    const dailyCreatedAt = dailyDoc?.fields?.createdAt;
    writes.push({
      update: {
        name: dailyName,
        fields: {
          id: strField(dailyId, 160),
          dateKey: strField(dateKey, 16),
          uid: strField(safeUid, 128),
          email: strField(user.email, 256),
          displayName: strField(user.displayName || user.email, 120),
          requestsCount: numField(readNum(dailyDoc, "requestsCount") + 1),
          tokensUsed: numField(readNum(dailyDoc, "tokensUsed") + totalTokens),
          promptTokens: numField(readNum(dailyDoc, "promptTokens") + promptTokens),
          candidatesTokens: numField(
            readNum(dailyDoc, "candidatesTokens") + candidatesTokens
          ),
          audioSeconds: numField(readNum(dailyDoc, "audioSeconds") + audioSeconds),
          rateLimitHits: numField(readNum(dailyDoc, "rateLimitHits") + rateLimitHits),
          lastAction: strField(action, 64),
          lastModelUsed: strField(modelUsed, 120),
          ...(dailyCreatedAt ? { createdAt: dailyCreatedAt } : {}),
        },
      },
      updateTransforms: [
        ...(!dailyCreatedAt
          ? [{ fieldPath: "createdAt", setToServerValue: "REQUEST_TIME" }]
          : []),
        { fieldPath: "updatedAt", setToServerValue: "REQUEST_TIME" },
      ],
    });

    // 3. usage_logs/{logId}
    const logName = firestoreDocResourceName(`usage_logs/${logId}`);
    writes.push({
      update: {
        name: logName,
        fields: {
          id: strField(logId, 128),
          dateKey: strField(dateKey, 16),
          uid: strField(safeUid, 128),
          email: strField(user.email, 256),
          displayName: strField(user.displayName || user.email, 120),
          action: strField(action, 32),
          model: strField(modelUsed, 120),
          promptTokens: numField(promptTokens),
          candidatesTokens: numField(candidatesTokens),
          totalTokens: numField(totalTokens),
          audioSeconds: numField(audioSeconds),
          status: strField(status, 32),
          createdAtMs: numField(Date.now()),
        },
      },
      updateTransforms: [
        { fieldPath: "createdAt", setToServerValue: "REQUEST_TIME" },
      ],
    });

    // 4. members/{uid} running totals (if memberDoc exists)
    if (memberDoc) {
      const memName = firestoreDocResourceName(`members/${safeUid}`);
      writes.push({
        update: {
          name: memName,
          fields: {
            ...memberDoc.fields,
            totalRequests: numField(readNum(memberDoc, "totalRequests") + 1),
            totalTokens: numField(readNum(memberDoc, "totalTokens") + totalTokens),
            totalAudioSeconds: numField(
              readNum(memberDoc, "totalAudioSeconds") + audioSeconds
            ),
          },
        },
        updateTransforms: [
          { fieldPath: "lastActiveAt", setToServerValue: "REQUEST_TIME" },
          { fieldPath: "updatedAt", setToServerValue: "REQUEST_TIME" },
        ],
      });
    }

    const commitResp = await fetch(firestoreCommitUrl(), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${user.idToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ writes }),
      signal: AbortSignal.timeout(8_000),
    });

    if (!commitResp.ok) {
      const errTxt = await commitResp.text().catch(() => "");
      console.warn(
        `[SiamSound Firestore commit] ${commitResp.status}: ${errTxt.slice(0, 260)}`
      );
    }
  } catch (err) {
    console.warn(
      "[SiamSound Firestore recordUsage error]",
      err instanceof Error ? err.message : String(err)
    );
  }
}
