import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  FileDown,
  FileText,
  Loader2,
  Printer,
  Replace,
  Sparkles,
  Users,
  Volume2,
} from 'lucide-react';
import { copy } from '../i18n';
import { getFirebaseIdToken } from '../firebase';
import {
  ExportOptions,
  ExportRecord,
  TranscriptSession,
  UiLanguage,
} from '../types';
import {
  countThaiAwareWords,
  exportAsDocx,
  exportAsPdf,
  exportAsSrt,
  exportAsTxt,
  formatTimecode,
  resolveSegmentText,
} from '../utils/exportDoc';
import {
  getStoredExportDefaults,
  setStoredExportDefaults,
} from '../utils/storage';

interface ReviewExportDashboardProps {
  uiLang: UiLanguage;
  sessions: TranscriptSession[];
  activeSession: TranscriptSession | null;
  onSelectSession: (id: string) => void;
  onUpdateSession: (session: TranscriptSession) => Promise<void>;
  onGoToStt: () => void;
  onSendToTts: (text: string) => void;
  onError: (msg: string) => void;
}

export const ReviewExportDashboard: React.FC<ReviewExportDashboardProps> = ({
  uiLang,
  sessions,
  activeSession,
  onSelectSession,
  onUpdateSession,
  onGoToStt,
  onSendToTts,
  onError,
}) => {
  const t = copy[uiLang];
  const [isProofreading, setIsProofreading] = useState(false);
  const [isExporting, setIsExporting] = useState<string | null>(null);

  // Find & Replace
  const [findTerm, setFindTerm] = useState('');
  const [replaceTerm, setReplaceTerm] = useState('');
  const [replaceNotice, setReplaceNotice] = useState<string | null>(null);

  // Batch Speaker Rename
  const [selectedSpeaker, setSelectedSpeaker] = useState('');
  const [newSpeakerName, setNewSpeakerName] = useState('');

  // Export configuration
  const [exportOpts, setExportOpts] = useState<ExportOptions>(() => ({
    documentTitle: activeSession?.title || '',
    ...getStoredExportDefaults(),
  }));

  useEffect(() => {
    if (activeSession) {
      setExportOpts((prev) => ({
        ...prev,
        documentTitle: activeSession.title,
      }));
      const uniqueSpeakers = Array.from(
        new Set(activeSession.segments.map((s) => s.speaker))
      );
      setSelectedSpeaker(uniqueSpeakers[0] || '');
      setNewSpeakerName('');
    }
  }, [activeSession?.id]);

  const updateExportPref = (
    key: keyof Omit<ExportOptions, 'documentTitle'>,
    val: boolean
  ) => {
    setExportOpts((prev) => {
      const next = { ...prev, [key]: val };
      setStoredExportDefaults({
        includeTimestamps: next.includeTimestamps,
        includeSpeakers: next.includeSpeakers,
        includeSummary: next.includeSummary,
        useProofreadText: next.useProofreadText,
      });
      return next;
    });
  };

  // Aggregate KPI metrics
  const kpis = useMemo(() => {
    const totalJobs = sessions.length;
    const totalSec = sessions.reduce((acc, s) => acc + (s.durationSec || 0), 0);
    const totalWords = sessions.reduce((acc, s) => acc + (s.wordCount || 0), 0);
    const verifiedCount = sessions.filter(
      (s) => s.reviewStatus === 'verified'
    ).length;
    return { totalJobs, totalSec, totalWords, verifiedCount };
  }, [sessions]);

  const uniqueSpeakers = useMemo(() => {
    if (!activeSession) return [];
    return Array.from(new Set(activeSession.segments.map((s) => s.speaker)));
  }, [activeSession]);

  const handleRunProofreadAndSummary = async () => {
    if (!activeSession || activeSession.segments.length === 0) return;
    setIsProofreading(true);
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
        throw new Error(data.error || 'Analysis failed');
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
        wordCount: countThaiAwareWords(nextSegments),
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
      setIsProofreading(false);
    }
  };

  const handleAcceptProofread = (segId?: string) => {
    if (!activeSession) return;
    const nextSegments = activeSession.segments.map((seg) => {
      if (segId && seg.id !== segId) return seg;
      if (!seg.proofreadText) return seg;
      return {
        ...seg,
        text: seg.proofreadText,
        proofreadAccepted: true,
      };
    });
    onUpdateSession({
      ...activeSession,
      updatedAt: Date.now(),
      segments: nextSegments,
      wordCount: countThaiAwareWords(nextSegments),
    });
  };

  const handleFindReplace = () => {
    if (!activeSession || !findTerm) return;
    let replacements = 0;
    const escaped = findTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'g');

    const nextSegments = activeSession.segments.map((seg) => {
      const countText = (seg.text.match(regex) || []).length;
      const countProof = seg.proofreadText
        ? (seg.proofreadText.match(regex) || []).length
        : 0;
      replacements += countText + countProof;
      return {
        ...seg,
        text: seg.text.replace(regex, replaceTerm),
        proofreadText: seg.proofreadText
          ? seg.proofreadText.replace(regex, replaceTerm)
          : undefined,
      };
    });

    onUpdateSession({
      ...activeSession,
      updatedAt: Date.now(),
      segments: nextSegments,
      wordCount: countThaiAwareWords(nextSegments),
    });

    setReplaceNotice(`${t.dashboard.replacedToast} (${replacements})`);
    setTimeout(() => setReplaceNotice(null), 3000);
  };

  const handleRenameSpeaker = () => {
    if (!activeSession || !selectedSpeaker || !newSpeakerName.trim()) return;
    const nextName = newSpeakerName.trim();
    const nextSegments = activeSession.segments.map((seg) =>
      seg.speaker === selectedSpeaker ? { ...seg, speaker: nextName } : seg
    );
    onUpdateSession({
      ...activeSession,
      updatedAt: Date.now(),
      segments: nextSegments,
    });
    setSelectedSpeaker(nextName);
    setNewSpeakerName('');
  };

  const toggleReviewStatus = () => {
    if (!activeSession) return;
    onUpdateSession({
      ...activeSession,
      updatedAt: Date.now(),
      reviewStatus:
        activeSession.reviewStatus === 'verified' ? 'needs_review' : 'verified',
    });
  };

  const recordExport = async (format: ExportRecord['format']) => {
    if (!activeSession) return;
    const record: ExportRecord = {
      id: `exp-${Date.now()}`,
      format,
      exportedAt: Date.now(),
    };
    await onUpdateSession({
      ...activeSession,
      updatedAt: Date.now(),
      exportHistory: [record, ...(activeSession.exportHistory || [])],
    });
  };

  const handleExport = async (format: 'txt' | 'srt' | 'docx' | 'pdf') => {
    if (!activeSession) return;
    setIsExporting(format);
    try {
      if (format === 'txt') {
        exportAsTxt(activeSession, exportOpts);
      } else if (format === 'srt') {
        exportAsSrt(activeSession, exportOpts);
      } else if (format === 'docx') {
        await exportAsDocx(activeSession, exportOpts);
      } else if (format === 'pdf') {
        await exportAsPdf(
          'printable-export-sheet',
          exportOpts.documentTitle || activeSession.title
        );
      }
      await recordExport(format);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsExporting(null);
    }
  };

  const hasProofreadSuggestions = Boolean(
    activeSession?.segments.some(
      (s) => s.proofreadText && s.proofreadText !== s.text
    )
  );

  return (
    <div className="max-w-6xl mx-auto p-6 lg:p-8 space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {t.dashboard.heading}
        </h1>
        <p className="text-sm text-slate-600">{t.dashboard.subheading}</p>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">
            {t.dashboard.kpis.totalJobs}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {kpis.totalJobs}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">
            {t.dashboard.kpis.totalDuration}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatTimecode(kpis.totalSec)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">
            {t.dashboard.kpis.totalWords}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {kpis.totalWords.toLocaleString()}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">
            {t.dashboard.kpis.verifiedRatio}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {kpis.verifiedCount} / {kpis.totalJobs}
          </p>
        </div>
      </div>

      {/* Conversion Queue Data Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            {t.dashboard.queueTitle}
          </h2>
        </div>

        {sessions.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-slate-600">{t.dashboard.noSessionSelected}</p>
            <button
              type="button"
              onClick={onGoToStt}
              className="inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
            >
              {t.dashboard.goToSttBtn}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">{t.dashboard.cols.title}</th>
                  <th className="py-2.5 px-4">{t.dashboard.cols.source}</th>
                  <th className="py-2.5 px-4 text-right">{t.dashboard.cols.duration}</th>
                  <th className="py-2.5 px-4 text-right">{t.dashboard.cols.words}</th>
                  <th className="py-2.5 px-4">{t.dashboard.cols.status}</th>
                  <th className="py-2.5 px-4">{t.dashboard.cols.exports}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {sessions.map((s) => {
                  const isSelected = activeSession?.id === s.id;
                  const lastExp = s.exportHistory?.[0];
                  return (
                    <tr
                      key={s.id}
                      onClick={() => onSelectSession(s.id)}
                      className={`h-11 cursor-pointer transition-colors ${
                        isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="px-4 font-semibold text-slate-900 max-w-[240px] truncate">
                        {s.title}
                      </td>
                      <td className="px-4 text-slate-600 whitespace-nowrap">
                        {s.sourceType === 'mic'
                          ? t.dashboard.sourceMic
                          : s.sourceType === 'url'
                          ? t.dashboard.sourceUrl
                          : t.dashboard.sourceUpload}
                      </td>
                      <td className="px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatTimecode(s.durationSec)}
                      </td>
                      <td className="px-4 text-right font-mono tabular-nums text-slate-700">
                        {s.wordCount.toLocaleString()}
                      </td>
                      <td className="px-4 whitespace-nowrap">
                        {s.reviewStatus === 'verified' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {t.dashboard.statusVerified}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <Clock className="w-3.5 h-3.5" />
                            {t.dashboard.statusNeedsReview}
                          </span>
                        )}
                      </td>
                      <td className="px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {lastExp ? lastExp.format.toUpperCase() : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Active Session QA & Pre-Export Preview */}
      {activeSession && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Column: Pre-Export QA & Thai Proofreading */}
          <div className="xl:col-span-6 space-y-5">
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  {t.dashboard.qaSectionTitle}
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleReviewStatus}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                      activeSession.reviewStatus === 'verified'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    {activeSession.reviewStatus === 'verified'
                      ? t.dashboard.markNeedsReview
                      : t.dashboard.markVerified}
                  </button>

                  <button
                    type="button"
                    onClick={handleRunProofreadAndSummary}
                    disabled={isProofreading}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {isProofreading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    {isProofreading
                      ? t.dashboard.runningProofread
                      : t.dashboard.runProofreadBtn}
                  </button>
                </div>
              </div>

              {/* Find & Replace + Speaker Rename */}
              <div className="grid grid-cols-1 gap-4">
                <div className="space-y-2">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <Replace className="w-3.5 h-3.5 text-slate-500" />
                    {t.dashboard.findReplaceTitle}
                  </label>
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <input
                      type="text"
                      value={findTerm}
                      onChange={(e) => setFindTerm(e.target.value)}
                      placeholder={t.dashboard.findPlaceholder}
                      className="flex-1 min-w-[120px] px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                    />
                    <input
                      type="text"
                      value={replaceTerm}
                      onChange={(e) => setReplaceTerm(e.target.value)}
                      placeholder={t.dashboard.replacePlaceholder}
                      className="flex-1 min-w-[120px] px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={handleFindReplace}
                      disabled={!findTerm}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
                    >
                      {t.dashboard.replaceAllBtn}
                    </button>
                  </div>
                  {replaceNotice && (
                    <p className="text-xs text-emerald-700 font-medium">
                      {replaceNotice}
                    </p>
                  )}
                </div>

                {uniqueSpeakers.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <Users className="w-3.5 h-3.5 text-slate-500" />
                      {t.dashboard.speakerBatchTitle}
                    </label>
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                      <select
                        value={selectedSpeaker}
                        onChange={(e) => setSelectedSpeaker(e.target.value)}
                        className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                      >
                        {uniqueSpeakers.map((sp) => (
                          <option key={sp} value={sp}>
                            {sp}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={newSpeakerName}
                        onChange={(e) => setNewSpeakerName(e.target.value)}
                        placeholder={t.stt.speakerPlaceholder}
                        className="flex-1 min-w-[120px] px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                      />
                      <button
                        type="button"
                        onClick={handleRenameSpeaker}
                        disabled={!newSpeakerName.trim()}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
                      >
                        {t.dashboard.renameBtn}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Thai Proofreading Side-by-Side Diff */}
              <div className="space-y-3 pt-3 border-t border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    {t.dashboard.rawLabel} vs. {t.dashboard.proofreadLabel}
                  </span>
                  {hasProofreadSuggestions && (
                    <button
                      type="button"
                      onClick={() => handleAcceptProofread()}
                      className="text-xs font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap"
                    >
                      {t.dashboard.acceptAllProofread}
                    </button>
                  )}
                </div>

                <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {activeSession.segments.map((seg) => {
                    const hasDiff =
                      seg.proofreadText && seg.proofreadText !== seg.text;
                    return (
                      <div key={seg.id} className="p-3 space-y-2 text-xs">
                        <div className="flex items-center justify-between text-slate-500">
                          <span className="font-mono tabular-nums">
                            [{formatTimecode(seg.startTime)}] {seg.speaker}
                          </span>
                          {hasDiff && (
                            <button
                              type="button"
                              onClick={() => handleAcceptProofread(seg.id)}
                              className="text-blue-600 hover:text-blue-700 font-semibold"
                            >
                              {t.dashboard.acceptOne}
                            </button>
                          )}
                        </div>
                        <p className="text-slate-600 thai-prose">{seg.text}</p>
                        {seg.proofreadText && (
                          <div
                            className={`p-2 rounded border ${
                              hasDiff
                                ? 'bg-blue-50/60 border-blue-200 text-slate-900'
                                : 'bg-slate-50 border-slate-200 text-slate-700'
                            }`}
                          >
                            <span className="block text-[10px] font-semibold text-blue-700 mb-0.5">
                              {t.dashboard.proofreadLabel}
                            </span>
                            <p className="thai-prose">{seg.proofreadText}</p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* AI Summary View */}
              <div className="space-y-2.5 pt-3 border-t border-slate-200">
                <h3 className="text-xs font-semibold text-slate-800">
                  {t.dashboard.summaryTitle}
                </h3>
                {activeSession.summary ? (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3 text-xs thai-prose">
                    <div>
                      <p className="font-semibold text-slate-700 mb-1">
                        {t.dashboard.overviewLabel}
                      </p>
                      <p className="text-slate-800">{activeSession.summary.overview}</p>
                    </div>
                    {activeSession.summary.keyPoints.length > 0 && (
                      <div>
                        <p className="font-semibold text-slate-700 mb-1">
                          {t.dashboard.keyPointsLabel}
                        </p>
                        <ul className="list-disc pl-4 space-y-1 text-slate-800">
                          {activeSession.summary.keyPoints.map((kp, idx) => (
                            <li key={idx}>{kp}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {activeSession.summary.actionItems.length > 0 && (
                      <div>
                        <p className="font-semibold text-slate-700 mb-1">
                          {t.dashboard.actionItemsLabel}
                        </p>
                        <ul className="list-disc pl-4 space-y-1 text-slate-800">
                          {activeSession.summary.actionItems.map((ai, idx) => (
                            <li key={idx}>{ai}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">{t.dashboard.noSummaryYet}</p>
                )}
              </div>
            </section>
          </div>

          {/* Right Column: Live Document Preview & Export */}
          <div className="xl:col-span-6 space-y-4">
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  {t.dashboard.previewSectionTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    const text = activeSession.segments
                      .map((s) => resolveSegmentText(s, exportOpts.useProofreadText))
                      .join('\n');
                    onSendToTts(text);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  {t.dashboard.sendToTtsBtn}
                </button>
              </div>

              {/* Export Options */}
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.dashboard.exportSettings.docTitle}
                  </label>
                  <input
                    type="text"
                    value={exportOpts.documentTitle}
                    onChange={(e) =>
                      setExportOpts((prev) => ({
                        ...prev,
                        documentTitle: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-700">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={exportOpts.includeTimestamps}
                      onChange={(e) =>
                        updateExportPref('includeTimestamps', e.target.checked)
                      }
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    {t.dashboard.exportSettings.includeTimestamps}
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={exportOpts.includeSpeakers}
                      onChange={(e) =>
                        updateExportPref('includeSpeakers', e.target.checked)
                      }
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    {t.dashboard.exportSettings.includeSpeakers}
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={exportOpts.includeSummary}
                      onChange={(e) =>
                        updateExportPref('includeSummary', e.target.checked)
                      }
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    {t.dashboard.exportSettings.includeSummary}
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={exportOpts.useProofreadText}
                      onChange={(e) =>
                        updateExportPref('useProofreadText', e.target.checked)
                      }
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    {t.dashboard.exportSettings.useProofread}
                  </label>
                </div>
              </div>

              {/* Export Action Buttons */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => handleExport('txt')}
                  disabled={Boolean(isExporting)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" />
                  {t.dashboard.exportBtns.txt}
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('srt')}
                  disabled={Boolean(isExporting)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" />
                  {t.dashboard.exportBtns.srt}
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('docx')}
                  disabled={Boolean(isExporting)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  {isExporting === 'docx' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileDown className="w-3.5 h-3.5" />
                  )}
                  {t.dashboard.exportBtns.docx}
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('pdf')}
                  disabled={Boolean(isExporting)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  {isExporting === 'pdf' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileDown className="w-3.5 h-3.5" />
                  )}
                  {t.dashboard.exportBtns.pdf}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    window.print();
                    recordExport('pdf');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {t.dashboard.exportBtns.printPdf}
                </button>
              </div>

              {/* Live A4 Printable Preview Sheet (Explicit Hex Colors for Reliable PDF Capture) */}
              <div className="border border-slate-200 rounded-lg bg-slate-100 p-4 max-h-[560px] overflow-y-auto">
                <div
                  id="printable-export-sheet"
                  style={{
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                    padding: '28px',
                    borderRadius: '6px',
                    border: '1px solid #e2e8f0',
                    fontFamily:
                      '"IBM Plex Sans Thai", "Plus Jakarta Sans", sans-serif',
                  }}
                >
                  <div
                    style={{
                      borderBottom: '1px solid #cbd5e1',
                      paddingBottom: '12px',
                      marginBottom: '16px',
                    }}
                  >
                    <h3
                      style={{
                        fontSize: '18px',
                        fontWeight: 700,
                        color: '#0f172a',
                        margin: 0,
                      }}
                    >
                      {exportOpts.documentTitle || activeSession.title}
                    </h3>
                    <p
                      style={{
                        fontSize: '11px',
                        color: '#64748b',
                        marginTop: '6px',
                        marginBottom: 0,
                      }}
                    >
                      {new Date(activeSession.createdAt).toLocaleString('th-TH')} ·{' '}
                      {formatTimecode(activeSession.durationSec)} ·{' '}
                      {activeSession.wordCount.toLocaleString()} {t.common.wordsUnit}
                    </p>
                  </div>

                  {exportOpts.includeSummary && activeSession.summary && (
                    <div
                      style={{
                        backgroundColor: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: '6px',
                        padding: '12px 14px',
                        marginBottom: '18px',
                        fontSize: '12px',
                        lineHeight: 1.7,
                        color: '#1e293b',
                      }}
                    >
                      <p
                        style={{
                          fontWeight: 700,
                          fontSize: '13px',
                          marginTop: 0,
                          marginBottom: '6px',
                          color: '#0f172a',
                        }}
                      >
                        {t.dashboard.summaryTitle}
                      </p>
                      <p style={{ marginTop: 0, marginBottom: '8px' }}>
                        {activeSession.summary.overview}
                      </p>
                      {activeSession.summary.keyPoints.length > 0 && (
                        <ul style={{ margin: '4px 0', paddingLeft: '18px' }}>
                          {activeSession.summary.keyPoints.map((kp, i) => (
                            <li key={i}>{kp}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {activeSession.segments.map((seg) => (
                      <div
                        key={seg.id}
                        style={{
                          fontSize: '13px',
                          lineHeight: 1.75,
                          color: '#1e293b',
                        }}
                      >
                        {exportOpts.includeTimestamps && (
                          <span
                            style={{
                              fontFamily: '"JetBrains Mono", monospace',
                              fontSize: '11px',
                              color: '#2563eb',
                              marginRight: '8px',
                            }}
                          >
                            [{formatTimecode(seg.startTime)}]
                          </span>
                        )}
                        {exportOpts.includeSpeakers && (
                          <strong style={{ color: '#0f172a', marginRight: '6px' }}>
                            {seg.speaker}:
                          </strong>
                        )}
                        <span>
                          {resolveSegmentText(seg, exportOpts.useProofreadText)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
