import React, { useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Terminal,
} from 'lucide-react';
import { copy } from '../i18n';
import { UiLanguage } from '../types';

interface ApiMcpPortalProps {
  uiLang: UiLanguage;
}

interface HealthResponse {
  service: string;
  version: string;
  status: string;
  geminiConfigured: boolean;
  apiTokenProtected?: boolean;
  ytDlpVersion: string;
  ffmpegAvailable: boolean;
  mcpTools?: McpToolInfo[];
}

interface McpToolInfo {
  name: string;
  description: string;
}

export const ApiMcpPortal: React.FC<ApiMcpPortalProps> = ({ uiLang }) => {
  const t = copy[uiLang];
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const [checking, setChecking] = useState(false);
  const [healthData, setHealthData] = useState<HealthResponse | null>(null);
  const [mcpTools, setMcpTools] = useState<McpToolInfo[] | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    });
  };

  const runLiveDiagnostics = async () => {
    setChecking(true);
    setCheckError(null);
    try {
      const [healthResp, mcpResp] = await Promise.all([
        fetch('/api/v1/health'),
        fetch('/mcp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/list',
          }),
        }),
      ]);

      if (!healthResp.ok) {
        throw new Error(`REST Health check failed (${healthResp.status})`);
      }
      const healthJson = (await healthResp.json()) as HealthResponse;
      setHealthData(healthJson);

      if (mcpResp.ok) {
        const mcpJson = await mcpResp.json();
        setMcpTools(mcpJson?.result?.tools || healthJson.mcpTools || []);
      } else if (healthJson.mcpTools) {
        setMcpTools(healthJson.mcpTools);
      }
    } catch (err) {
      setCheckError(err instanceof Error ? err.message : String(err));
    } finally {
      setChecking(false);
    }
  };

  const authHeaderLine = healthData?.apiTokenProtected
    ? ` \\\n  -H "Authorization: Bearer <SIAMSOUND_API_TOKEN>"`
    : '';

  const curlSnippet = `curl -X POST "${origin}/api/v1/transcribe-url"${authHeaderLine} \\
  -H "Content-Type: application/json" \\
  -d '{
    "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "mode": "diarize",
    "languageHint": "th-en",
    "includeSummary": true,
    "outputFormat": "json"
  }'`;

  const mcpRemoteConfig = healthData?.apiTokenProtected
    ? `{
  "mcpServers": {
    "siamsound-studio": {
      "url": "${origin}/mcp",
      "headers": {
        "Authorization": "Bearer <SIAMSOUND_API_TOKEN>"
      }
    }
  }
}`
    : `{
  "mcpServers": {
    "siamsound-studio": {
      "url": "${origin}/mcp"
    }
  }
}`;

  const mcpStdioConfig = `{
  "mcpServers": {
    "siamsound-studio-local": {
      "command": "npx",
      "args": ["tsx", "mcp-server.ts"],
      "env": {
        "SIAMSOUND_MCP_URL": "${origin}/mcp"
      }
    }
  }
}`;

  return (
    <div className="max-w-5xl mx-auto p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {t.api.heading}
          </h1>
          <p className="text-sm text-slate-600">{t.api.subheading}</p>
        </div>

        <button
          type="button"
          onClick={runLiveDiagnostics}
          disabled={checking}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          {checking ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Activity className="w-3.5 h-3.5" />
          )}
          {checking ? t.api.checkingBtn : t.api.checkBtn}
        </button>
      </div>

      {/* Live Diagnostics Result */}
      {(healthData || checkError) && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          {checkError ? (
            <p className="text-xs text-red-600 font-medium">{checkError}</p>
          ) : (
            healthData && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-xs">
                  <div className="space-y-1">
                    <span className="text-slate-500">{t.api.statusService}</span>
                    <p className="font-semibold text-emerald-700 inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {healthData.service} v{healthData.version}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-slate-500">{t.api.statusGemini}</span>
                    <p className="font-mono font-semibold text-slate-900">
                      {healthData.geminiConfigured ? 'Ready' : 'Missing Key'}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-slate-500">{t.api.statusAuth}</span>
                    <p className="font-mono font-semibold text-slate-900">
                      {healthData.apiTokenProtected ? 'Bearer Token' : 'Open'}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-slate-500">yt-dlp</span>
                    <p className="font-mono font-semibold text-slate-900">
                      {healthData.ytDlpVersion}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-slate-500">ffmpeg</span>
                    <p className="font-mono font-semibold text-slate-900">
                      {healthData.ffmpegAvailable ? 'Available' : 'Missing'}
                    </p>
                  </div>
                </div>

                {mcpTools && mcpTools.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <p className="text-xs font-semibold text-slate-800">
                      {t.api.mcpToolsDiscovered} ({mcpTools.length})
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {mcpTools.map((tool) => (
                        <div
                          key={tool.name}
                          className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1"
                        >
                          <p className="text-xs font-mono font-semibold text-blue-700">
                            {tool.name}
                          </p>
                          <p className="text-xs text-slate-600 leading-relaxed">
                            {tool.description}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          )}
        </section>
      )}

      {/* REST API Endpoints Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold text-slate-900">
            {t.api.restSectionTitle}
          </h2>
          <a
            href="/api/v1/openapi.json"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
          >
            OpenAPI JSON
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                <th className="py-2.5 px-4">Method</th>
                <th className="py-2.5 px-4">Endpoint</th>
                <th className="py-2.5 px-4">{t.api.purposeCol}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr className="h-10">
                <td className="px-4 font-mono font-semibold text-emerald-700">GET</td>
                <td className="px-4 font-mono text-slate-900">/api/v1/health</td>
                <td className="px-4 text-slate-600">{t.api.endpoints.health}</td>
              </tr>
              <tr className="h-10">
                <td className="px-4 font-mono font-semibold text-blue-700">POST</td>
                <td className="px-4 font-mono text-slate-900">/api/v1/transcribe-url</td>
                <td className="px-4 text-slate-600">{t.api.endpoints.transcribeUrl}</td>
              </tr>
              <tr className="h-10">
                <td className="px-4 font-mono font-semibold text-blue-700">POST</td>
                <td className="px-4 font-mono text-slate-900">/api/v1/transcribe-file</td>
                <td className="px-4 text-slate-600">{t.api.endpoints.transcribeFile}</td>
              </tr>
              <tr className="h-10">
                <td className="px-4 font-mono font-semibold text-blue-700">POST</td>
                <td className="px-4 font-mono text-slate-900">/api/v1/analyze</td>
                <td className="px-4 text-slate-600">{t.api.endpoints.analyze}</td>
              </tr>
              <tr className="h-10">
                <td className="px-4 font-mono font-semibold text-blue-700">POST</td>
                <td className="px-4 font-mono text-slate-900">/api/v1/tts</td>
                <td className="px-4 text-slate-600">{t.api.endpoints.tts}</td>
              </tr>
              <tr className="h-10">
                <td className="px-4 font-mono font-semibold text-indigo-700">POST</td>
                <td className="px-4 font-mono text-slate-900">/mcp</td>
                <td className="px-4 text-slate-600">{t.api.endpoints.mcp}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Code & MCP Client Config Snippets */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-900 inline-flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-slate-500" />
              {t.api.curlExampleTitle}
            </h3>
            <button
              type="button"
              onClick={() => handleCopy('curl', curlSnippet)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              {copiedId === 'curl' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedId === 'curl' ? t.api.copied : t.api.copy}
            </button>
          </div>
          <pre className="p-3.5 bg-slate-900 text-slate-100 rounded-lg text-[11px] font-mono overflow-x-auto leading-relaxed">
            {curlSnippet}
          </pre>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-900 inline-flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-slate-500" />
              {t.api.mcpConfigTitle}
            </h3>
            <button
              type="button"
              onClick={() => handleCopy('mcp-http', mcpRemoteConfig)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              {copiedId === 'mcp-http' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedId === 'mcp-http' ? t.api.copied : t.api.copy}
            </button>
          </div>
          <pre className="p-3.5 bg-slate-900 text-slate-100 rounded-lg text-[11px] font-mono overflow-x-auto leading-relaxed">
            {mcpRemoteConfig}
          </pre>

          <div className="flex items-center justify-between pt-2">
            <span className="text-[11px] font-medium text-slate-500">
              {t.api.mcpStdioLabel}
            </span>
            <button
              type="button"
              onClick={() => handleCopy('mcp-stdio', mcpStdioConfig)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              {copiedId === 'mcp-stdio' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedId === 'mcp-stdio' ? t.api.copied : t.api.copy}
            </button>
          </div>
          <pre className="p-3.5 bg-slate-900 text-slate-100 rounded-lg text-[11px] font-mono overflow-x-auto leading-relaxed">
            {mcpStdioConfig}
          </pre>
        </section>
      </div>
    </div>
  );
};
