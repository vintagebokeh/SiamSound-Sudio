import React, { useEffect, useState } from 'react';
import { Download, Loader2, Trash2, Volume2 } from 'lucide-react';
import { copy } from '../i18n';
import { getFirebaseIdToken } from '../firebase';
import { TtsClipItem, UiLanguage } from '../types';

interface TextToSpeechStudioProps {
  uiLang: UiLanguage;
  clips: TtsClipItem[];
  prefillText: string;
  onConsumePrefill: () => void;
  onSaveClip: (clip: TtsClipItem) => Promise<void>;
  onDeleteClip: (id: string) => Promise<void>;
  onError: (message: string) => void;
}

const VOICE_OPTIONS = [
  { id: 'Kore', label: 'Kore (Balanced, Clear)' },
  { id: 'Puck', label: 'Puck (Bright, Expressive)' },
  { id: 'Charon', label: 'Charon (Deep, Steady)' },
  { id: 'Fenrir', label: 'Fenrir (Warm, Grounded)' },
  { id: 'Zephyr', label: 'Zephyr (Soft, Conversational)' },
];

export const TextToSpeechStudio: React.FC<TextToSpeechStudioProps> = ({
  uiLang,
  clips,
  prefillText,
  onConsumePrefill,
  onSaveClip,
  onDeleteClip,
  onError,
}) => {
  const t = copy[uiLang];
  const [mode, setMode] = useState<'single' | 'dialogue'>('single');
  const [title, setTitle] = useState('');
  const [voiceName, setVoiceName] = useState('Kore');
  const [secondaryVoiceName, setSecondaryVoiceName] = useState('Puck');
  const [stylePrompt, setStylePrompt] = useState(
    'Clear, natural, articulate studio voice'
  );
  const [speaker1Name, setSpeaker1Name] = useState('ผู้พูด 1');
  const [speaker2Name, setSpeaker2Name] = useState('ผู้พูด 2');
  const [script, setScript] = useState('');
  const [secondaryScript, setSecondaryScript] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [clipUrls, setClipUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (prefillText.trim()) {
      setScript(prefillText);
      if (!title.trim()) {
        setTitle(uiLang === 'th' ? 'เสียงอ่านจากเอกสาร' : 'Transcript Voiceover');
      }
      onConsumePrefill();
    }
  }, [prefillText, onConsumePrefill, title, uiLang]);

  useEffect(() => {
    const nextUrls: Record<string, string> = {};
    for (const clip of clips) {
      if (clip.audioBlob) {
        nextUrls[clip.id] = URL.createObjectURL(clip.audioBlob);
      }
    }
    setClipUrls(nextUrls);
    return () => {
      Object.values(nextUrls).forEach((url) => URL.revokeObjectURL(url));
    };
  }, [clips]);

  const insertCue = (cue: string) => {
    setScript((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${cue} `);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!script.trim()) return;
    setIsGenerating(true);
    try {
      const idToken = await getFirebaseIdToken();
      const resp = await fetch('/api/tts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          mode,
          script,
          secondaryScript: mode === 'dialogue' ? secondaryScript : undefined,
          voiceName,
          secondaryVoiceName,
          stylePrompt,
          speaker1Name,
          speaker2Name,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to synthesize speech');
      }

      const binary = atob(data.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const audioBlob = new Blob([bytes], { type: 'audio/wav' });

      const newClip: TtsClipItem = {
        id: `tts-${Date.now()}`,
        title:
          title.trim() ||
          script.trim().slice(0, 36) + (script.trim().length > 36 ? '...' : ''),
        mode,
        voiceName,
        secondaryVoiceName: mode === 'dialogue' ? secondaryVoiceName : undefined,
        stylePrompt,
        script: script.trim(),
        secondaryScript: mode === 'dialogue' ? secondaryScript.trim() : undefined,
        speaker1Name: mode === 'dialogue' ? speaker1Name : undefined,
        speaker2Name: mode === 'dialogue' ? speaker2Name : undefined,
        createdAt: Date.now(),
        audioBlob,
      };

      await onSaveClip(newClip);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadClip = (clip: TtsClipItem) => {
    const url = clipUrls[clip.id];
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${clip.title.replace(/[\\/:*?"<>|]+/g, '_') || 'speech'}.wav`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="max-w-5xl mx-auto p-6 lg:p-8 space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {t.tts.heading}
        </h1>
        <p className="text-sm text-slate-600">{t.tts.subheading}</p>
      </div>

      <form
        onSubmit={handleGenerate}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="inline-flex p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('single')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'single'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.tts.modeSingle}
            </button>
            <button
              type="button"
              onClick={() => setMode('dialogue')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'dialogue'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.tts.modeDialogue}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              {t.tts.titleLabel}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.tts.titlePlaceholder}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              {t.tts.styleLabel}
            </label>
            <input
              type="text"
              value={stylePrompt}
              onChange={(e) => setStylePrompt(e.target.value)}
              placeholder={t.tts.stylePlaceholder}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              {t.tts.voiceLabel}
            </label>
            <select
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          {mode === 'dialogue' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                {t.tts.secondaryVoiceLabel}
              </label>
              <select
                value={secondaryVoiceName}
                onChange={(e) => setSecondaryVoiceName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {mode === 'dialogue' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                {t.tts.speaker1Label}
              </label>
              <input
                type="text"
                value={speaker1Name}
                onChange={(e) => setSpeaker1Name(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                {t.tts.speaker2Label}
              </label>
              <input
                type="text"
                value={speaker2Name}
                onChange={(e) => setSpeaker2Name(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>
        )}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-semibold text-slate-700">
              {t.tts.scriptLabel}
            </label>
            <div className="flex items-center gap-1.5">
              {['<breath>', '<laugh>', '|yeah|', '|mhm|'].map((cue) => (
                <button
                  key={cue}
                  type="button"
                  onClick={() => insertCue(cue)}
                  className="px-2 py-0.5 text-[11px] font-mono bg-slate-100 hover:bg-slate-200 text-slate-700 rounded transition-colors"
                >
                  {cue}
                </button>
              ))}
            </div>
          </div>
          <textarea
            rows={4}
            value={script}
            onChange={(e) => setScript(e.target.value)}
            placeholder={t.tts.scriptPlaceholder}
            className="w-full px-3.5 py-2.5 text-sm thai-prose bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
          <p className="text-xs text-slate-500">{t.tts.cuesHint}</p>
        </div>

        {mode === 'dialogue' && (
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              {t.tts.secondaryScriptLabel}
            </label>
            <textarea
              rows={3}
              value={secondaryScript}
              onChange={(e) => setSecondaryScript(e.target.value)}
              placeholder={t.tts.secondaryScriptPlaceholder}
              className="w-full px-3.5 py-2.5 text-sm thai-prose bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isGenerating || !script.trim()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {t.tts.generating}
              </>
            ) : (
              <>
                <Volume2 className="w-4 h-4" />
                {t.tts.generateBtn}
              </>
            )}
          </button>
        </div>
      </form>

      <div className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          {t.tts.savedClipsTitle}
        </h2>
        {clips.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            {t.tts.emptyClips}
          </div>
        ) : (
          <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {clips.map((clip) => (
              <div
                key={clip.id}
                className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {clip.title}
                  </p>
                  <p className="text-xs text-slate-500">
                    {clip.mode === 'dialogue' ? t.tts.modeDialogue : t.tts.modeSingle}
                    <span aria-hidden="true"> · </span>
                    {clip.voiceName}
                    {clip.secondaryVoiceName ? ` / ${clip.secondaryVoiceName}` : ''}
                    <span aria-hidden="true"> · </span>
                    {new Date(clip.createdAt).toLocaleString(
                      uiLang === 'th' ? 'th-TH' : 'en-US'
                    )}
                  </p>
                  <p className="text-xs text-slate-600 line-clamp-1 thai-prose">
                    {clip.script}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {clipUrls[clip.id] ? (
                    <>
                      <audio
                        controls
                        src={clipUrls[clip.id]}
                        className="h-9 max-w-[240px]"
                      />
                      <button
                        type="button"
                        onClick={() => handleDownloadClip(clip)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {t.tts.downloadWav}
                      </button>
                    </>
                  ) : (
                    <span className="text-[11px] text-slate-400">
                      {t.auth.cloudAudioMissingNote}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteClip(clip.id)}
                    aria-label={t.common.delete}
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
