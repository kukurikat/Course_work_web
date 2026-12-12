import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Clock,
  Gauge,
  HardDrive,
  RefreshCw,
  Sigma,
  TrendingUp,
} from 'lucide-react';
import { historyApi } from '../api';
import type { HistoryAnalytics } from '../types';
import MethodBadge from '../components/MethodBadge';
import { formatBytes, formatDuration } from '../utils/requestUtils';
import { type Language, translations } from '../utils/i18n';

const STATUS_GROUP_STYLE: Record<string, { bar: string; badge: string }> = {
  '2xx': { bar: 'bg-emerald-500', badge: 'text-emerald-400 bg-emerald-950/50 border-emerald-800/50' },
  '3xx': { bar: 'bg-blue-500', badge: 'text-blue-400 bg-blue-950/50 border-blue-800/50' },
  '4xx': { bar: 'bg-amber-500', badge: 'text-amber-400 bg-amber-950/50 border-amber-800/50' },
  '5xx': { bar: 'bg-red-500', badge: 'text-red-400 bg-red-950/50 border-red-800/50' },
  ERR: { bar: 'bg-neutral-500', badge: 'text-neutral-400 bg-neutral-900 border-neutral-700' },
};

export default function Analytics() {
  const [data, setData] = useState<HistoryAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [lang, setLang] = useState<Language>(() => {
    return (localStorage.getItem('app_lang') as Language) || 'uk';
  });

  useEffect(() => {
    const handleLangChange = () => {
      setLang((localStorage.getItem('app_lang') as Language) || 'uk');
    };
    window.addEventListener('app_lang_change', handleLangChange);
    return () => window.removeEventListener('app_lang_change', handleLangChange);
  }, []);

  const t = translations[lang];

  const fetchAnalytics = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await historyApi.getAnalytics();
      setData(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
  }, []);

  const timeline = data?.recentTimeline ?? [];
  const maxTimelineMs = Math.max(100, ...timeline.map((item) => item.durationMs));

  return (
    <div className="flex flex-col h-full bg-[#0d0d0d] text-neutral-100">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 md:px-6 py-3.5 md:py-4 border-b border-neutral-800 bg-[#111111]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-600/15 text-blue-400 flex items-center justify-center border border-blue-500/25">
            <BarChart3 size={18} />
          </div>
          <div>
            <h1 className="text-base font-semibold text-neutral-100">{t.analyticsTitle}</h1>
            <p className="text-xs text-neutral-400">{t.analyticsSubtitle}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchAnalytics}
          disabled={loading}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-neutral-800 bg-[#161616]
                     hover:bg-neutral-800 text-xs font-medium text-neutral-200 transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          <span>{t.analyticsRefresh}</span>
        </button>
      </header>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-4 md:p-6 flex flex-col gap-5 md:gap-6">
        {error && (
          <div className="rounded-xl border border-red-800/60 bg-red-950/30 p-4 text-xs text-red-400">
            {error}
          </div>
        )}

        {!loading && data && data.summary.totalRequests === 0 && (
          <div className="rounded-xl border border-neutral-800 bg-[#121212] p-10 text-center text-sm text-neutral-400">
            {t.analyticsEmpty}
          </div>
        )}

        {data && data.summary.totalRequests > 0 && (
          <>
            {/* KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
              <div className="rounded-xl border border-neutral-800 bg-[#121212] p-4 flex flex-col gap-1.5">
                <span className="text-[11px] text-neutral-400 flex items-center gap-1.5">
                  <Activity size={13} className="text-blue-400" />
                  {t.analyticsTotalRequests}
                </span>
                <span className="text-2xl font-bold text-neutral-100">
                  {data.summary.totalRequests}
                </span>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-[#121212] p-4 flex flex-col gap-1.5">
                <span className="text-[11px] text-neutral-400 flex items-center gap-1.5">
                  <CheckCircle2 size={13} className="text-emerald-400" />
                  {t.analyticsSuccessRate}
                </span>
                <span className="text-2xl font-bold text-emerald-400">
                  {data.summary.successRate}%
                </span>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-[#121212] p-4 flex flex-col gap-1.5">
                <span className="text-[11px] text-neutral-400 flex items-center gap-1.5">
                  <Clock size={13} className="text-amber-400" />
                  {t.analyticsAvgLatency}
                </span>
                <span className="text-2xl font-bold text-neutral-100">
                  {formatDuration(data.summary.avgDurationMs)}
                </span>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-[#121212] p-4 flex flex-col gap-1.5">
                <span className="text-[11px] text-neutral-400 flex items-center gap-1.5">
                  <Gauge size={13} className="text-purple-400" />
                  {t.analyticsP95Latency}
                </span>
                <span className="text-2xl font-bold text-purple-300">
                  {formatDuration(data.summary.p95DurationMs)}
                </span>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-[#121212] p-4 flex flex-col gap-1.5">
                <span className="text-[11px] text-neutral-400 flex items-center gap-1.5">
                  <Sigma size={13} className="text-orange-400" />
                  {t.analyticsStdDev}
                </span>
                <span className="text-2xl font-bold text-neutral-100">
                  {formatDuration(data.summary.stdDevDurationMs)}
                </span>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-[#121212] p-4 flex flex-col gap-1.5">
                <span className="text-[11px] text-neutral-400 flex items-center gap-1.5">
                  <HardDrive size={13} className="text-cyan-400" />
                  {t.analyticsAvgSize}
                </span>
                <span className="text-2xl font-bold text-neutral-100">
                  {formatBytes(data.summary.avgSizeBytes)}
                </span>
              </div>
            </div>

            {/* Latency Trend Chart + Status & Method Distribution */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* SVG Bar/Trend Chart */}
              <section className="lg:col-span-2 rounded-xl border border-neutral-800 bg-[#121212] p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-neutral-200 flex items-center gap-1.5">
                    <TrendingUp size={14} className="text-blue-400" />
                    {t.analyticsLatencyTrend}
                  </h2>
                  <span className="text-[11px] text-neutral-500 font-mono">
                    min: {formatDuration(data.summary.minDurationMs)} · max: {formatDuration(data.summary.maxDurationMs)}
                  </span>
                </div>

                <div className="h-48 w-full flex items-end gap-1.5 pt-4 pb-1 px-2 rounded-lg bg-[#0d0d0d] border border-neutral-800/80">
                  {timeline.map((item) => {
                    const heightPct = Math.max(6, Math.round((item.durationMs / maxTimelineMs) * 100));
                    const isErr = item.statusCode === null || item.statusCode >= 400;
                    return (
                      <div
                        key={item.id}
                        className="flex-1 h-full flex flex-col justify-end items-center group relative"
                      >
                        <div
                          style={{ height: `${heightPct}%` }}
                          className={`w-full max-w-[22px] rounded-t transition-all ${
                            isErr
                              ? 'bg-red-500/80 group-hover:bg-red-400'
                              : 'bg-blue-500/80 group-hover:bg-blue-400'
                          }`}
                        />
                        {/* Hover Tooltip */}
                        <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute -top-9 z-20 whitespace-nowrap rounded bg-neutral-900 border border-neutral-700 px-2 py-1 text-[10px] font-mono text-neutral-100 shadow-lg">
                          {item.method} · {item.statusCode ?? 'ERR'} · {formatDuration(item.durationMs)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Status & Methods */}
              <section className="rounded-xl border border-neutral-800 bg-[#121212] p-4 flex flex-col gap-4">
                <div>
                  <h2 className="text-xs font-semibold text-neutral-200 mb-3">
                    {t.analyticsStatusDist}
                  </h2>
                  <div className="flex flex-col gap-2">
                    {Object.entries(data.statusGroups).map(([group, count]) => {
                      const pct = Math.round((count / data.summary.totalRequests) * 100);
                      const style = STATUS_GROUP_STYLE[group] ?? STATUS_GROUP_STYLE.ERR;
                      return (
                        <div key={group} className="flex items-center gap-2 text-xs">
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono w-10 text-center ${style.badge}`}>
                            {group}
                          </span>
                          <div className="flex-1 h-2 rounded-full bg-neutral-800 overflow-hidden">
                            <div
                              className={`h-full ${style.bar} transition-all`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-mono text-neutral-400 w-14 text-right">
                            {count} ({pct}%)
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-neutral-800 pt-3">
                  <h2 className="text-xs font-semibold text-neutral-200 mb-2.5">
                    {t.analyticsMethodDist}
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(data.methodCounts).map(([m, count]) => (
                      <div
                        key={m}
                        className="flex items-center gap-1.5 px-2 py-1 rounded-lg border border-neutral-800 bg-[#161616]"
                      >
                        <MethodBadge method={m} size="sm" />
                        <span className="text-xs font-mono text-neutral-300">{count}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            </div>

            {/* Top Endpoints Table + Math Model Card */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <section className="lg:col-span-2 rounded-xl border border-neutral-800 bg-[#121212] overflow-hidden">
                <div className="px-4 py-3 border-b border-neutral-800 bg-[#151515]">
                  <h2 className="text-xs font-semibold text-neutral-200">
                    {t.analyticsTopEndpoints}
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-neutral-800 text-neutral-400 bg-[#141414]">
                        <th className="py-2.5 px-4 font-medium">{t.analyticsEndpointCol}</th>
                        <th className="py-2.5 px-4 font-medium text-right">{t.analyticsCallsCol}</th>
                        <th className="py-2.5 px-4 font-medium text-right">{t.analyticsAvgTimeCol}</th>
                        <th className="py-2.5 px-4 font-medium text-right">{t.analyticsErrRateCol}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-800/70">
                      {data.topEndpoints.map((ep, idx) => (
                        <tr key={idx} className="hover:bg-neutral-800/30 transition-colors">
                          <td className="py-2.5 px-4 flex items-center gap-2 min-w-0">
                            <MethodBadge method={ep.method} size="sm" />
                            <span className="font-mono text-neutral-200 truncate max-w-md">
                              {ep.url}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-neutral-300">
                            {ep.count}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-neutral-300">
                            {formatDuration(ep.avgDurationMs)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono">
                            <span
                              className={
                                ep.errorRate > 0 ? 'text-red-400' : 'text-emerald-400'
                              }
                            >
                              {ep.errorRate}%
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Math Model Info Card */}
              <section className="rounded-xl border border-neutral-800 bg-[#121212] p-4 flex flex-col gap-3">
                <h2 className="text-xs font-semibold text-neutral-200 flex items-center gap-1.5">
                  <Sigma size={14} className="text-orange-400" />
                  {t.analyticsMathModelTitle}
                </h2>
                <div className="rounded-lg border border-neutral-800 bg-[#0d0d0d] p-3 font-mono text-[11px] text-neutral-300 flex flex-col gap-1.5">
                  <div>μ = (1 / N) · Σ t_i = {data.summary.avgDurationMs} ms</div>
                  <div>σ = √[(1 / N) · Σ (t_i − μ)²] = {data.summary.stdDevDurationMs} ms</div>
                  <div>R_ok = (N_2xx / N) · 100% = {data.summary.successRate}%</div>
                  <div>P95 = t_(⌈0.95 · N⌉) = {data.summary.p95DurationMs} ms</div>
                </div>
                <p className="text-[11px] text-neutral-400 leading-relaxed">
                  {t.analyticsMathAvgDesc}
                </p>
                <p className="text-[11px] text-neutral-400 leading-relaxed">
                  {t.analyticsMathP95Desc}
                </p>
              </section>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
