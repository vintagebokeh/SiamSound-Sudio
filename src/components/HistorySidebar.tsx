import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, FileAudio, Link2, Mic, Search, Trash2 } from 'lucide-react';
import { copy } from '../i18n';
import { ReviewStatus, TranscriptSession, UiLanguage } from '../types';
import { formatTimecode } from '../utils/exportDoc';

interface HistorySidebarProps {
  uiLang: UiLanguage;
  sessions: TranscriptSession[];
  activeSessionId: string | null;
  onSelectSession: (id: string) => void;
  onDeleteSession: (id: string) => void;
}

export const HistorySidebar: React.FC<HistorySidebarProps> = ({
  uiLang,
  sessions,
  activeSessionId,
  onSelectSession,
  onDeleteSession,
}) => {
  const t = copy[uiLang];
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ReviewStatus>('all');

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sessions.filter((s) => {
      if (statusFilter !== 'all' && s.reviewStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      if (s.title.toLowerCase().includes(q)) return true;
      return s.segments.some(
        (seg) =>
          seg.text.toLowerCase().includes(q) ||
          (seg.proofreadText && seg.proofreadText.toLowerCase().includes(q))
      );
    });
  }, [sessions, searchQuery, statusFilter]);

  return (
    <aside className="w-full lg:w-[272px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white flex flex-col">
      <div className="p-4 border-b border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">{t.sidebar.title}</h2>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {sessions.length}
          </span>
        </div>

        <div className="relative">
          <Search
            className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.sidebar.searchPlaceholder}
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-md">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap truncate ${
              statusFilter === 'all'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.sidebar.filterAll}
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('needs_review')}
            className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap truncate ${
              statusFilter === 'needs_review'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.sidebar.filterNeedsReview}
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('verified')}
            className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap truncate ${
              statusFilter === 'verified'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.sidebar.filterVerified}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-[280px] lg:max-h-none">
        {filteredSessions.length === 0 ? (
          <div className="p-6 text-center space-y-1.5">
            <p className="text-xs font-medium text-slate-700">{t.sidebar.emptyTitle}</p>
            <p className="text-xs text-slate-500 leading-relaxed">
              {t.sidebar.emptyDesc}
            </p>
          </div>
        ) : (
          filteredSessions.map((session) => {
            const isActive = session.id === activeSessionId;
            return (
              <div
                key={session.id}
                className={`group flex items-start justify-between gap-2 px-4 py-3 transition-colors cursor-pointer ${
                  isActive ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                }`}
                onClick={() => onSelectSession(session.id)}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5">
                    {session.sourceType === 'mic' ? (
                      <Mic className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    ) : session.sourceType === 'url' ? (
                      <Link2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    ) : (
                      <FileAudio className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    )}
                    <p
                      className={`text-xs font-semibold truncate ${
                        isActive ? 'text-blue-700' : 'text-slate-900'
                      }`}
                    >
                      {session.title}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 tabular-nums font-mono">
                    <span>{formatTimecode(session.durationSec)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {session.wordCount} {t.common.wordsUnit}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 text-[11px]">
                    {session.reviewStatus === 'verified' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                        <CheckCircle2 className="w-3 h-3" />
                        {t.dashboard.statusVerified}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                        <Clock className="w-3 h-3" />
                        {t.dashboard.statusNeedsReview}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteSession(session.id);
                  }}
                  title={t.sidebar.deleteConfirm}
                  aria-label={t.sidebar.deleteConfirm}
                  className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
