import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  FileAudio,
  Link2,
  Loader2,
  Mic,
  Plus,
  Sparkles,
  Square,
  Upload,
} from 'lucide-react';
import { copy } from '../i18n';
import { getFirebaseIdToken } from '../firebase';
import {
  TranscriptSegment,
  TranscriptSession,
  TranscriptionMode,
  UiLanguage,
} from '../types';
import { countThaiAwareWords, formatTimecode } from '../utils/exportDoc';

interface SpeechToTextWorkspaceProps {
  uiLang: UiLanguage;
  activeSession: TranscriptSession | null;
  onCreateSession: (session: TranscriptSession) => Promise<void>;
  onUpdateSession: (session: TranscriptSession) => Promise<void>;
  onGoToDashboard: () => void;
  onError: (msg: string) => void;
}

function floatTo16BitPcmBase64(float32Array: Float32Array): string {
  const buffer = new ArrayBuffer(float32Array.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32Array.length; i++) {
    const s = Math.max(-1, Math.min(1, float32Array[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function measureAudioDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(
      file.type.startsWith('video/') ? 'video' : 'audio'
    );
    el.preload = 'metadata';
    el.onloadedmetadata = () => {
      const dur = Number.isFinite(el.duration) ? Math.round(el.duration) : 0;
      URL.revokeObjectURL(url);
      resolve(dur);
    };
    el.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(0);
    };
    el.src = url;
  });
}

export const SpeechToTextWorkspace: React.FC<SpeechToTextWorkspaceProps> = ({
  uiLang,
  activeSession,
  onCreateSession,
  onUpdateSession,
  onGoToDashboard,
  onError,
}) => {
  const t = copy[uiLang];
  const [captureTab, setCaptureTab] = useState<'upload' | 'url' | 'mic'>('upload');
  const [mode, setMode] = useState<TranscriptionMode>('diarize');
  const [languageHint, setLanguageHint] = useState<'th-en' | 'th' | 'en'>('th-en');
  const [mediaUrl, setMediaUrl] = useState('');
  const [cookiesTxt, setCookiesTxt] = useState('');
  const [showCookiesBox, setShowCookiesBox] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isFetchingUrl, setIsFetchingUrl] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  // Audio playback for active session
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);

  // Live Microphone state
  const [micStatus, setMicStatus] = useState<'idle' | 'connecting' | 'recording'>('idle');
  const [liveFinalLines, setLiveFinalLines] = useState<
    Array<{ id: string; text: string; timeSec: number }>
  >([]);
  const [liveInterim, setLiveInterim] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [micElapsedSec, setMicElapsedSec] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const micTimerRef = useRef<number | null>(null);
  const micStartTsRef = useRef<number>(0);
  const liveFinalRef = useRef<Array<{ id: string; text: string; timeSec: number }>>([]);
  const liveInterimRef = useRef<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cookiesInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    liveFinalRef.current = liveFinalLines;
  }, [liveFinalLines]);

  useEffect(() => {
    liveInterimRef.current = liveInterim;
  }, [liveInterim]);

  useEffect(() => {
    if (activeSession?.audioBlob) {
      const url = URL.createObjectURL(activeSession.audioBlob);
      setAudioUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setAudioUrl(null);
    return undefined;
  }, [activeSession?.id, activeSession?.audioBlob]);

  useEffect(() => {
    return () => {
      cleanupMicResources();
    };
  }, []);

  const cleanupMicResources = () => {
    if (micTimerRef.current) {
      window.clearInterval(micTimerRef.current);
      micTimerRef.current = null;
    }
    try {
      processorRef.current?.disconnect();
    } catch {
      // Ignore
    }
    processorRef.current = null;
    try {
      audioCtxRef.current?.close();
    } catch {
      // Ignore
    }
    audioCtxRef.current = null;
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((track) => track.stop());
      micStreamRef.current = null;
    }
    try {
      wsRef.current?.close();
    } catch {
      // Ignore
    }
    wsRef.current = null;
    setMicLevel(0);
  };

  const handleFileUpload = async (file: File) => {
    if (file.size > 25 * 1024 * 1024) {
      onError(
        uiLang === 'th'
          ? 'ไฟล์มีขนาดใหญ่เกิน 25 MB กรุณาบีบอัดหรือตัดแบ่งไฟล์ก่อนอัปโหลด'
          : 'File exceeds 25 MB limit. Please compress or split the audio file.'
      );
      return;
    }

    setIsUploading(true);
    try {
      const idToken = await getFirebaseIdToken();
      const durationSec = await measureAudioDuration(file);
      const formData = new FormData();
      formData.append('audio', file);
      formData.append('mode', mode);
      formData.append('durationSec', String(durationSec));
      formData.append('languageHint', languageHint);

      const resp = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
        body: formData,
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Transcription failed');
      }

      const segments: TranscriptSegment[] = data.segments || [];
      const baseTitle = file.name.replace(/\.[^.]+$/, '');
      const session: TranscriptSession = {
        id: `stt-${Date.now()}`,
        title: baseTitle,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        sourceType: 'upload',
        mode,
        reviewStatus: 'needs_review',
        durationSec:
          durationSec ||
          Math.max(
            segments.reduce((max, s) => Math.max(max, s.endTime), 0),
            5
          ),
        wordCount: countThaiAwareWords(segments),
        detectedLanguages: data.detectedLanguages || ['Thai'],
        fileName: file.name,
        mimeType: file.type,
        audioBlob: file,
        segments,
        exportHistory: [],
      };

      await onCreateSession(session);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsUploading(false);
    }
  };

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mediaUrl.trim() || isFetchingUrl) return;
    setIsFetchingUrl(true);
    try {
      const idToken = await getFirebaseIdToken();
      const resp = await fetch('/api/transcribe-url', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          url: mediaUrl.trim(),
          mode,
          languageHint,
          ...(cookiesTxt.trim() ? { cookiesTxt: cookiesTxt.trim() } : {}),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'URL transcription failed');
      }

      let audioBlob: Blob | undefined;
      if (data.audioBase64) {
        const binary = atob(data.audioBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        audioBlob = new Blob([bytes], { type: data.mimeType || 'audio/mpeg' });
      }

      const segments: TranscriptSegment[] = data.segments || [];
      const session: TranscriptSession = {
        id: `stt-${Date.now()}`,
        title: data.title || mediaUrl.trim(),
        createdAt: Date.now(),
        updatedAt: Date.now(),
        sourceType: 'url',
        sourceUrl: mediaUrl.trim(),
        mode,
        reviewStatus: 'needs_review',
        durationSec:
          Number(data.durationSec) ||
          Math.max(
            segments.reduce((max, s) => Math.max(max, s.endTime), 0),
            5
          ),
        wordCount: countThaiAwareWords(segments),
        detectedLanguages: data.detectedLanguages || ['Thai'],
        mimeType: data.mimeType || 'audio/mpeg',
        audioBlob,
        segments,
        exportHistory: [],
      };

      setMediaUrl('');
      await onCreateSession(session);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsFetchingUrl(false);
    }
  };

  const startLiveMic = async () => {
    setMicStatus('connecting');
    setLiveFinalLines([]);
    setLiveInterim('');
    setMicElapsedSec(0);
    recordedChunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.start(250);

      const idToken = await getFirebaseIdToken();
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${protocol}//${window.location.host}/ws/live?token=${encodeURIComponent(idToken)}`
      );
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ready') {
            setMicStatus('recording');
          } else if (msg.type === 'interim') {
            setLiveInterim(msg.text || '');
          } else if (msg.type === 'final' && msg.text?.trim()) {
            const elapsed = Math.max(
              0,
              Math.round((Date.now() - micStartTsRef.current) / 1000)
            );
            setLiveFinalLines((prev) => [
              ...prev,
              { id: `live-${Date.now()}-${prev.length}`, text: msg.text.trim(), timeSec: elapsed },
            ]);
            setLiveInterim('');
          } else if (msg.type === 'error') {
            onError(msg.message || 'Live transcription error');
            stopLiveMic(false);
          }
        } catch {
          // Ignore malformed ws message
        }
      };

      ws.onerror = () => {
        onError(
          uiLang === 'th'
            ? 'ไม่สามารถเชื่อมต่อระบบถอดเสียงสดได้'
            : 'Unable to connect to live transcription stream.'
        );
        stopLiveMic(false);
      };

      ws.onopen = () => {
        const audioCtx = new AudioContext({ sampleRate: 16000 });
        audioCtxRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const processor = audioCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (e) => {
          const inputData = e.inputBuffer.getChannelData(0);
          let sum = 0;
          for (let i = 0; i < inputData.length; i++) {
            sum += inputData[i] * inputData[i];
          }
          const rms = Math.sqrt(sum / inputData.length);
          setMicLevel(Math.min(100, Math.round(rms * 420)));

          if (ws.readyState === WebSocket.OPEN) {
            const base64 = floatTo16BitPcmBase64(inputData);
            ws.send(JSON.stringify({ audio: base64 }));
          }
        };

        source.connect(processor);
        processor.connect(audioCtx.destination);

        micStartTsRef.current = Date.now();
        micTimerRef.current = window.setInterval(() => {
          setMicElapsedSec(
            Math.max(0, Math.round((Date.now() - micStartTsRef.current) / 1000))
          );
        }, 500);
      };
    } catch (err) {
      cleanupMicResources();
      setMicStatus('idle');
      onError(
        err instanceof Error
          ? err.message
          : 'Microphone access denied or unavailable.'
      );
    }
  };

  const stopLiveMic = async (shouldSave = true) => {
    const durationSec = Math.max(
      1,
      Math.round((Date.now() - micStartTsRef.current) / 1000)
    );

    const recorder = mediaRecorderRef.current;
    let recordedBlob: Blob | undefined;
    if (recorder && recorder.state !== 'inactive') {
      recordedBlob = await new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          resolve(
            new Blob(recordedChunksRef.current, {
              type: recorder.mimeType || 'audio/webm',
            })
          );
        };
        recorder.stop();
      });
    }
    mediaRecorderRef.current = null;
    cleanupMicResources();
    setMicStatus('idle');

    if (!shouldSave) return;

    const lines = [...liveFinalRef.current];
    if (liveInterimRef.current.trim()) {
      lines.push({
        id: `live-tail-${Date.now()}`,
        text: liveInterimRef.current.trim(),
        timeSec: durationSec,
      });
    }

    if (lines.length === 0 && !recordedBlob) return;

    const segments: TranscriptSegment[] =
      lines.length > 0
        ? lines.map((line, i) => ({
            id: `seg-${Date.now()}-${i}`,
            speaker: 'ผู้พูด 1',
            startTime: line.timeSec,
            endTime:
              i + 1 < lines.length
                ? Math.max(line.timeSec + 1, lines[i + 1].timeSec)
                : durationSec,
            text: line.text,
          }))
        : [
            {
              id: `seg-${Date.now()}-0`,
              speaker: 'ผู้พูด 1',
              startTime: 0,
              endTime: durationSec,
              text:
                uiLang === 'th'
                  ? '(บันทึกเสียงแล้ว — สามารถแก้ไขหรือถอดเสียงใหม่ได้)'
                  : '(Audio recorded — edit text here)',
            },
          ];

    const timeLabel = new Date().toLocaleTimeString(
      uiLang === 'th' ? 'th-TH' : 'en-US',
      { hour: '2-digit', minute: '2-digit' }
    );
    const session: TranscriptSession = {
      id: `stt-${Date.now()}`,
      title:
        uiLang === 'th'
          ? `บันทึกเสียงสด ${timeLabel}`
          : `Live Recording ${timeLabel}`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      sourceType: 'mic',
      mode: 'standard',
      reviewStatus: 'needs_review',
      durationSec,
      wordCount: countThaiAwareWords(segments),
      detectedLanguages: ['Thai'],
      mimeType: recordedBlob?.type || 'audio/webm',
      audioBlob: recordedBlob,
      segments,
      exportHistory: [],
    };

    setLiveFinalLines([]);
    setLiveInterim('');
    await onCreateSession(session);
  };

  const handleSeekTo = (seconds: number) => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = Math.max(0, seconds);
    audioRef.current.play().catch(() => {});
  };

  const handleSegmentChange = (
    segId: string,
    field: 'speaker' | 'text',
    value: string
  ) => {
    if (!activeSession) return;
    const nextSegments = activeSession.segments.map((s) =>
      s.id === segId ? { ...s, [field]: value } : s
    );
    onUpdateSession({
      ...activeSession,
      updatedAt: Date.now(),
      segments: nextSegments,
      wordCount: countThaiAwareWords(nextSegments),
    });
  };

  const handleAddSegment = () => {
    if (!activeSession) return;
    const lastSeg = activeSession.segments[activeSession.segments.length - 1];
    const start = lastSeg ? lastSeg.endTime : 0;
    const nextSegments = [
      ...activeSession.segments,
      {
        id: `seg-${Date.now()}`,
        speaker: lastSeg?.speaker || 'ผู้พูด 1',
        startTime: start,
        endTime: start + 5,
        text: '',
      },
    ];
    onUpdateSession({
      ...activeSession,
      updatedAt: Date.now(),
      segments: nextSegments,
    });
  };

  const handleAiEnhance = async () => {
    if (!activeSession || activeSession.segments.length === 0) return;
    setIsAnalyzing(true);
    try {
      const idToken = await getFirebaseIdToken();
      const resp = await fetch('/api/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          segments: activeSession.segments.map((s) => ({
            id: s.id,
            speaker: s.speaker,
            text: s.text,
          })),
          task: 'both',
          uiLang,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'AI analysis failed');
      }

      const proofMap = new Map<string, string>();
      for (const item of data.proofreadSegments || []) {
        proofMap.set(item.id, item.proofreadText);
      }

      const nextSegments = activeSession.segments.map((seg) => ({
        ...seg,
        proofreadText: proofMap.get(seg.id) || seg.proofreadText,
      }));

      await onUpdateSession({
        ...activeSession,
        updatedAt: Date.now(),
        segments: nextSegments,
        summary: data.summary
          ? {
              overview: data.summary.overview || '',
              keyPoints: data.summary.keyPoints || [],
              actionItems: data.summary.actionItems || [],
              generatedAt: Date.now(),
            }
          : activeSession.summary,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto p-6 lg:p-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {t.stt.heading}
          </h1>
          <p className="text-sm text-slate-600">{t.stt.subheading}</p>
        </div>

        <div className="inline-flex flex-wrap p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setCaptureTab('upload')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              captureTab === 'upload'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            {t.stt.inputUpload}
          </button>
          <button
            type="button"
            onClick={() => setCaptureTab('url')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              captureTab === 'url'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            {t.stt.inputUrl}
          </button>
          <button
            type="button"
            onClick={() => setCaptureTab('mic')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              captureTab === 'mic'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            {t.stt.inputMic}
          </button>
        </div>
      </div>

      {/* Capture Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        {(captureTab === 'upload' || captureTab === 'url') && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                {t.stt.modeLabel}
              </label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as TranscriptionMode)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="diarize">{t.stt.modes.diarize}</option>
                <option value="standard">{t.stt.modes.standard}</option>
                <option value="clean_thai">{t.stt.modes.clean_thai}</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                {t.stt.langHintLabel}
              </label>
              <select
                value={languageHint}
                onChange={(e) =>
                  setLanguageHint(e.target.value as 'th-en' | 'th' | 'en')
                }
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="th-en">{t.stt.langHints.thEn}</option>
                <option value="th">{t.stt.langHints.thOnly}</option>
                <option value="en">{t.stt.langHints.enOnly}</option>
              </select>
            </div>
          </div>
        )}

        {captureTab === 'upload' ? (
          <>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) handleFileUpload(file);
              }}
              onClick={() => !isUploading && fileInputRef.current?.click()}
              className={`border border-dashed rounded-xl p-8 text-center transition-colors cursor-pointer ${
                isDragging
                  ? 'border-blue-600 bg-blue-50/60'
                  : 'border-slate-300 bg-slate-50/70 hover:bg-slate-50 hover:border-slate-400'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,video/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileUpload(file);
                  e.target.value = '';
                }}
              />
              <div className="flex flex-col items-center gap-2.5">
                {isUploading ? (
                  <>
                    <Loader2 className="w-7 h-7 text-blue-600 animate-spin" />
                    <p className="text-sm font-semibold text-slate-900">
                      {t.stt.transcribingBtn}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-blue-600">
                      <FileAudio className="w-5 h-5" />
                    </div>
                    <p className="text-sm font-semibold text-slate-900">
                      {t.stt.dropzoneTitle}
                    </p>
                    <p className="text-xs text-slate-500">
                      {t.stt.dropzoneSubtitle}
                      <span aria-hidden="true"> · </span>
                      {t.stt.dropzoneLimit}
                    </p>
                    <span className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      {t.stt.selectFileBtn}
                    </span>
                  </>
                )}
              </div>
            </div>
          </>
        ) : captureTab === 'url' ? (
          <form onSubmit={handleUrlSubmit} className="space-y-3 pt-1">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-900">
                {t.stt.urlTitle}
              </h2>
              <p className="text-xs text-slate-500">{t.stt.urlDesc}</p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="url"
                  required
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  placeholder={t.stt.urlPlaceholder}
                  disabled={isFetchingUrl}
                  className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:opacity-60"
                />
              </div>
              <button
                type="submit"
                disabled={isFetchingUrl || !mediaUrl.trim()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {isFetchingUrl ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {t.stt.transcribingBtn}
                  </>
                ) : (
                  <>
                    <Link2 className="w-4 h-4" />
                    {t.stt.urlSubmitBtn}
                  </>
                )}
              </button>
            </div>

            {isFetchingUrl ? (
              <p className="text-xs font-medium text-blue-700">
                {t.stt.urlProcessing}
              </p>
            ) : (
              <p className="text-xs text-slate-500">{t.stt.urlPlatformsHint}</p>
            )}

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowCookiesBox((prev) => !prev)}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 underline underline-offset-2"
              >
                {t.stt.urlCookiesToggle}
              </button>

              {showCookiesBox && (
                <div className="mt-2.5 p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-600">{t.stt.urlCookiesHint}</p>
                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        ref={cookiesInputRef}
                        type="file"
                        accept=".txt,text/plain"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            const text = await file.text();
                            setCookiesTxt(text);
                          }
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => cookiesInputRef.current?.click()}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors"
                      >
                        {t.stt.urlCookiesFileBtn}
                      </button>
                      {cookiesTxt.trim() && (
                        <button
                          type="button"
                          onClick={() => setCookiesTxt('')}
                          className="px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded-md transition-colors"
                        >
                          {t.stt.urlCookiesClear}
                        </button>
                      )}
                    </div>
                  </div>
                  {cookiesTxt.trim() && (
                    <p className="text-xs font-medium text-emerald-700">
                      {t.stt.urlCookiesLoaded}
                    </p>
                  )}
                </div>
              )}
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-slate-900">
                  {t.stt.micReadyTitle}
                </h2>
                <p className="text-xs text-slate-500">{t.stt.micReadyDesc}</p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {micStatus !== 'idle' && (
                  <span className="font-mono tabular-nums text-xs font-semibold text-slate-700">
                    {formatTimecode(micElapsedSec)}
                  </span>
                )}
                {micStatus === 'idle' ? (
                  <button
                    type="button"
                    onClick={startLiveMic}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Mic className="w-4 h-4" />
                    {t.stt.micStartBtn}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => stopLiveMic(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    {t.stt.micStopBtn}
                  </button>
                )}
              </div>
            </div>

            {micStatus !== 'idle' && (
              <div className="border border-slate-200 bg-slate-50 rounded-lg p-4 space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <span className="inline-flex items-center gap-2 text-xs font-medium text-emerald-700">
                    <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
                    {micStatus === 'connecting'
                      ? t.stt.micConnecting
                      : t.stt.micListening}
                  </span>
                  <div className="w-32 h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all duration-75"
                      style={{ width: `${micLevel}%` }}
                    />
                  </div>
                </div>

                <div className="min-h-[84px] max-h-48 overflow-y-auto space-y-1.5 text-sm thai-prose text-slate-800">
                  {liveFinalLines.map((line) => (
                    <p key={line.id}>
                      <span className="font-mono text-xs text-slate-400 mr-2 tabular-nums">
                        [{formatTimecode(line.timeSec)}]
                      </span>
                      {line.text}
                    </p>
                  ))}
                  {liveInterim && (
                    <p className="text-slate-500 italic">{liveInterim}</p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Active Transcript Editor */}
      {!activeSession ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <h2 className="text-base font-semibold text-slate-900">
            {t.stt.emptySessionTitle}
          </h2>
          <p className="text-sm text-slate-500 max-w-xl mx-auto leading-relaxed">
            {t.stt.emptySessionDesc}
          </p>
        </div>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Session Toolbar & Audio Player */}
          <div className="p-5 border-b border-slate-200 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="min-w-0 flex-1 space-y-1">
                <input
                  type="text"
                  value={activeSession.title}
                  onChange={(e) =>
                    onUpdateSession({
                      ...activeSession,
                      title: e.target.value,
                      updatedAt: Date.now(),
                    })
                  }
                  className="w-full text-lg font-bold text-slate-900 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-blue-600 focus:outline-none pb-0.5"
                />
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                  <span>{formatTimecode(activeSession.durationSec)}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {activeSession.wordCount} {t.common.wordsUnit}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans">
                    {activeSession.detectedLanguages.join(' / ')}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={handleAiEnhance}
                  disabled={isAnalyzing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  {isAnalyzing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                  )}
                  {isAnalyzing ? t.stt.aiEnhancing : t.stt.aiEnhanceBtn}
                </button>

                <button
                  type="button"
                  onClick={onGoToDashboard}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  {t.stt.goToReviewBtn}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {audioUrl ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-2 border-t border-slate-100">
                <span className="text-xs font-medium text-slate-500 shrink-0">
                  {t.stt.playbackTitle}
                </span>
                <audio
                  ref={audioRef}
                  controls
                  src={audioUrl}
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  className="w-full h-9"
                />
              </div>
            ) : (
              <p className="pt-2 border-t border-slate-100 text-[11px] text-slate-400">
                {t.auth.cloudAudioMissingNote}
              </p>
            )}
          </div>

          {/* Segment List */}
          <div className="divide-y divide-slate-100">
            {activeSession.segments.map((seg) => {
              const isPlayingHere =
                audioUrl &&
                currentTime >= seg.startTime &&
                currentTime <= seg.endTime;
              return (
                <div
                  key={seg.id}
                  className={`p-4 flex flex-col sm:flex-row items-start gap-3 transition-colors ${
                    isPlayingHere ? 'bg-blue-50/50' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-center gap-2 shrink-0 sm:w-44 pt-1">
                    <button
                      type="button"
                      onClick={() => handleSeekTo(seg.startTime)}
                      className="px-2 py-0.5 text-xs font-mono tabular-nums font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded transition-colors"
                      title="Jump to timestamp"
                    >
                      {formatTimecode(seg.startTime)}
                    </button>
                    <input
                      type="text"
                      value={seg.speaker}
                      onChange={(e) =>
                        handleSegmentChange(seg.id, 'speaker', e.target.value)
                      }
                      placeholder={t.stt.speakerPlaceholder}
                      className="w-24 text-xs font-semibold text-slate-800 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-blue-600 focus:outline-none truncate"
                    />
                  </div>

                  <div className="flex-1 w-full">
                    <textarea
                      rows={Math.max(1, Math.ceil(seg.text.length / 72))}
                      value={seg.text}
                      onChange={(e) =>
                        handleSegmentChange(seg.id, 'text', e.target.value)
                      }
                      placeholder={t.stt.textPlaceholder}
                      className="w-full text-sm thai-prose text-slate-900 bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-600 focus:bg-white rounded-md px-2 py-1 focus:outline-none resize-y"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
            <button
              type="button"
              onClick={handleAddSegment}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              {t.stt.addSegmentBtn}
            </button>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {activeSession.segments.length} {t.sidebar.segmentsUnit}
            </span>
          </div>
        </section>
      )}
    </div>
  );
};
