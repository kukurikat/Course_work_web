import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Clock,
  Download,
  Trash2,
  ArrowUpRight,
  Search,
  ChevronDown,
  ChevronRight,
  Loader2,
  HardDrive,
} from 'lucide-react';
import { historyApi } from '../api';
import type { HistoryEntry } from '../types';
import MethodBadge from '../components/MethodBadge';
import {
  formatBytes,
  formatDuration,
  formatTimestamp,
  tryPrettyPrintBody,
} from '../utils/requestUtils';

const PAGE_SIZE = 30;

function getStatusColor(status: number | null): string {
  if (status === null) return 'text-red-400 bg-red-950/50 border-red-900/40';
  if (status >= 200 && status < 300) return 'text-emerald-400 bg-emerald-950/50 border-emerald-900/40';
  if (status >= 300 && status < 400) return 'text-blue-400 bg-blue-950/50 border-blue-900/40';
  if (status >= 400 && status < 500) return 'text-amber-400 bg-amber-950/50 border-amber-900/40';
  return 'text-red-400 bg-red-950/50 border-red-900/40';
}

export default function History() {
  const navigate = useNavigate();

  const [items, setItems] = useState<HistoryEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState<string>('ALL');
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await historyApi.getPage(PAGE_SIZE, 0);
      setItems(page.items);
      setTotal(page.total);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load history');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    historyApi
      .getPage(PAGE_SIZE, 0)
      .then((page) => {
        if (!active) return;
        setItems(page.items);
        setTotal(page.total);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load history');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLoadMore = async () => {
    setLoadingMore(true);
    try {
      const page = await historyApi.getPage(PAGE_SIZE, items.length);
      setItems((prev) => [...prev, ...page.items]);
      setTotal(page.total);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load more entries');
    } finally {
      setLoadingMore(false);
    }
  };

  const handleDeleteEntry = async (id: number) => {
    try {
      await historyApi.remove(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      setTotal((t) => Math.max(0, t - 1));
      if (expandedId === id) setExpandedId(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete history entry');
    }
  };

  const handleClearAll = async () => {
    if (items.length === 0) return;
    const confirmed = window.confirm('Clear all request execution history?');
    if (!confirmed) return;
    try {
      await historyApi.clearAll();
      setItems([]);
      setTotal(0);
      setExpandedId(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to clear history');
    }
  };

  const handleOpenInWorkspace = (entry: HistoryEntry) => {
    navigate('/', { state: { loadHistory: entry } });
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (methodFilter !== 'ALL' && item.method.toUpperCase() !== methodFilter) {
        return false;
      }
      if (q && !item.url.toLowerCase().includes(q) && !item.method.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [items, searchQuery, methodFilter]);

  return (
    <div className="flex flex-col h-full bg-[#0d0d0d] text-neutral-100">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 md:px-6 py-3.5 border-b border-neutral-800 bg-[#111111]">
        <div className="flex items-center gap-2.5">
          <Clock size={18} className="text-neutral-400" />
          <h1 className="text-sm font-semibold text-neutral-100">History</h1>
          <span className="text-xs px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-400">
            {total}
          </span>
        </div>

        {/* Reporting Export + Clear All */}
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={historyApi.exportUrl('json')}
            download="history.json"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-800 bg-[#161616]
                       hover:bg-neutral-800 text-neutral-200 text-xs font-medium transition-colors"
          >
            <Download size={13} />
            Export JSON
          </a>
          <a
            href={historyApi.exportUrl('csv')}
            download="history.csv"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-800 bg-[#161616]
                       hover:bg-neutral-800 text-neutral-200 text-xs font-medium transition-colors"
          >
            <Download size={13} />
            Export CSV
          </a>
          <button
            type="button"
            onClick={handleClearAll}
            disabled={items.length === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-900/40 bg-red-950/20
                       hover:bg-red-950/40 text-red-400 disabled:opacity-40 text-xs font-medium transition-colors cursor-pointer"
          >
            <Trash2 size={13} />
            Clear All
          </button>
        </div>
      </header>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-2.5 px-4 md:px-6 pt-4">
        <div className="flex-1 flex items-center gap-2 rounded-lg border border-neutral-800 bg-[#141414] px-3 py-2 focus-within:border-neutral-600">
          <Search size={14} className="text-neutral-500 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by URL or method..."
            className="w-full bg-transparent text-xs text-neutral-100 placeholder-neutral-600 outline-none font-mono"
          />
        </div>

        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
          className="rounded-lg border border-neutral-800 bg-[#141414] px-3 py-2 text-xs text-neutral-200 outline-none cursor-pointer"
        >
          <option value="ALL">All Methods</option>
          <option value="GET">GET</option>
          <option value="POST">POST</option>
          <option value="PUT">PUT</option>
          <option value="PATCH">PATCH</option>
          <option value="DELETE">DELETE</option>
          <option value="HEAD">HEAD</option>
          <option value="OPTIONS">OPTIONS</option>
        </select>

        <button
          type="button"
          onClick={loadInitial}
          className="px-3 py-2 rounded-lg border border-neutral-800 bg-[#141414] hover:bg-neutral-800
                     text-xs text-neutral-300 transition-colors cursor-pointer"
        >
          Refresh
        </button>
      </div>

      {error && (
        <div className="mx-4 md:mx-6 mt-3 px-3.5 py-2.5 rounded-lg border border-red-900/50 bg-red-950/30 text-xs text-red-400">
          {error}
        </div>
      )}

      {/* History List */}
      <div className="flex-1 overflow-y-auto p-4 md:p-6">
        {loading ? (
          <div className="flex items-center justify-center h-48 text-neutral-500 gap-2">
            <Loader2 size={20} className="animate-spin" />
            <span className="text-sm">Loading history...</span>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-56 text-neutral-500 gap-2">
            <Clock size={36} className="opacity-20" />
            <p className="text-sm">No request history found</p>
            <p className="text-xs text-neutral-600">
              Send requests in Workspace to automatically log them here.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {filteredItems.map((entry) => {
              const isExpanded = expandedId === entry.id;
              const formattedBody = isExpanded
                ? tryPrettyPrintBody(entry.response_body).formatted
                : '';

              return (
                <div
                  key={entry.id}
                  className="rounded-xl border border-neutral-800 bg-[#121212] overflow-hidden"
                >
                  {/* Summary Row */}
                  <div
                    onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-[#161616] cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="text-neutral-500 shrink-0">
                        {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                      </span>
                      <MethodBadge method={entry.method} size="sm" />
                      <span className="text-xs font-mono text-neutral-200 truncate">
                        {entry.url}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <span
                        className={`text-[11px] font-mono px-2 py-0.5 rounded border ${getStatusColor(
                          entry.status_code,
                        )}`}
                      >
                        {entry.status_code !== null
                          ? `${entry.status_code} ${entry.status_text ?? ''}`
                          : entry.status_text ?? 'Error'}
                      </span>

                      {entry.duration_ms !== null && (
                        <span className="text-[11px] font-mono text-neutral-400">
                          {formatDuration(entry.duration_ms)}
                        </span>
                      )}

                      {entry.size_bytes !== null && (
                        <span className="hidden sm:flex items-center gap-1 text-[11px] font-mono text-neutral-500">
                          <HardDrive size={11} />
                          {formatBytes(entry.size_bytes)}
                        </span>
                      )}

                      <span className="hidden md:inline text-[11px] text-neutral-500">
                        {formatTimestamp(entry.executed_at)}
                      </span>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenInWorkspace(entry);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs border border-neutral-700
                                   text-neutral-200 hover:bg-neutral-800 transition-colors cursor-pointer"
                        title="Replay in Workspace"
                      >
                        <span>Replay</span>
                        <ArrowUpRight size={12} />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteEntry(entry.id);
                        }}
                        className="p-1 rounded text-neutral-500 hover:text-red-400 hover:bg-red-950/40 transition-colors cursor-pointer"
                        title="Delete entry"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Expanded Details */}
                  {isExpanded && (
                    <div className="border-t border-neutral-800 bg-[#0e0e0e] p-4 grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                      <div className="flex flex-col gap-1.5">
                        <span className="font-semibold text-neutral-400 uppercase tracking-wider text-[10px]">
                          Request Headers & Body
                        </span>
                        <pre className="p-3 rounded-lg border border-neutral-800 bg-[#141414] font-mono text-neutral-300 overflow-x-auto max-h-48">
                          {entry.request_headers}
                          {entry.request_body ? `\n\n${entry.request_body}` : ''}
                        </pre>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <span className="font-semibold text-neutral-400 uppercase tracking-wider text-[10px]">
                          Response Body Preview
                        </span>
                        <pre className="p-3 rounded-lg border border-neutral-800 bg-[#141414] font-mono text-neutral-300 overflow-x-auto max-h-48 whitespace-pre-wrap break-words">
                          {formattedBody || '(Empty body)'}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {items.length < total && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={handleLoadMore}
                  disabled={loadingMore}
                  className="px-4 py-2 rounded-lg border border-neutral-800 bg-[#141414] hover:bg-neutral-800
                             text-xs text-neutral-300 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {loadingMore ? 'Loading...' : `Load more (${total - items.length} remaining)`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
