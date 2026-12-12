import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FolderOpen,
  FolderPlus,
  Trash2,
  Pencil,
  Check,
  X,
  ArrowUpRight,
  Loader2,
  Inbox,
} from 'lucide-react';
import { collectionsApi, requestsApi } from '../api';
import type { ApiRequest, Collection } from '../types';
import MethodBadge from '../components/MethodBadge';
import { formatTimestamp } from '../utils/requestUtils';

export default function Collections() {
  const navigate = useNavigate();

  const [collections, setCollections] = useState<Collection[]>([]);
  const [requests, setRequests] = useState<ApiRequest[]>([]);
  const [selectedId, setSelectedId] = useState<number | 'unassigned' | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create collection state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creating, setCreating] = useState(false);

  // Edit collection state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([collectionsApi.getAll(), requestsApi.getAll()])
      .then(([cols, reqs]) => {
        if (!active) return;
        setCollections(cols);
        setRequests(reqs);
        if (cols.length > 0) {
          setSelectedId(cols[0].id);
        } else if (reqs.some((r) => r.collection_id === null)) {
          setSelectedId('unassigned');
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load collections');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const unassignedRequests = useMemo(
    () => requests.filter((r) => r.collection_id === null),
    [requests],
  );

  const selectedCollection = useMemo(
    () =>
      typeof selectedId === 'number'
        ? collections.find((c) => c.id === selectedId) ?? null
        : null,
    [collections, selectedId],
  );

  const visibleRequests = useMemo(() => {
    if (selectedId === 'unassigned') return unassignedRequests;
    if (typeof selectedId === 'number') {
      return requests.filter((r) => r.collection_id === selectedId);
    }
    return [];
  }, [requests, selectedId, unassignedRequests]);

  const requestCountByCollection = useMemo(() => {
    const counts = new Map<number, number>();
    for (const r of requests) {
      if (r.collection_id !== null) {
        counts.set(r.collection_id, (counts.get(r.collection_id) ?? 0) + 1);
      }
    }
    return counts;
  }, [requests]);

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const created = await collectionsApi.create(newName.trim(), newDescription.trim());
      setCollections((prev) => [created, ...prev]);
      setSelectedId(created.id);
      setNewName('');
      setNewDescription('');
      setShowCreateForm(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create collection');
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (col: Collection) => {
    setEditingId(col.id);
    setEditName(col.name);
    setEditDescription(col.description);
  };

  const handleSaveEdit = async (id: number) => {
    if (!editName.trim()) return;
    try {
      const updated = await collectionsApi.update(id, {
        name: editName.trim(),
        description: editDescription.trim(),
      });
      setCollections((prev) => prev.map((c) => (c.id === id ? updated : c)));
      setEditingId(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update collection');
    }
  };

  const handleDeleteCollection = async (id: number) => {
    const confirmed = window.confirm(
      'Delete this collection and all requests inside it?',
    );
    if (!confirmed) return;
    try {
      await collectionsApi.remove(id);
      const remaining = collections.filter((c) => c.id !== id);
      setCollections(remaining);
      setRequests((prev) => prev.filter((r) => r.collection_id !== id));
      if (selectedId === id) {
        setSelectedId(remaining.length > 0 ? remaining[0].id : null);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete collection');
    }
  };

  const handleDeleteRequest = async (id: number) => {
    try {
      await requestsApi.remove(id);
      setRequests((prev) => prev.filter((r) => r.id !== id));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete request');
    }
  };

  const handleOpenInWorkspace = (req: ApiRequest) => {
    navigate('/', { state: { loadRequest: req } });
  };

  return (
    <div className="flex flex-col h-full bg-[#0d0d0d] text-neutral-100">
      {/* Header */}
      <header className="flex items-center justify-between px-4 md:px-6 py-3.5 border-b border-neutral-800 bg-[#111111]">
        <div className="flex items-center gap-2.5">
          <FolderOpen size={18} className="text-neutral-400" />
          <h1 className="text-sm font-semibold text-neutral-100">Collections</h1>
          <span className="text-xs px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-400">
            {collections.length}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500
                     text-white text-xs font-medium transition-colors cursor-pointer"
        >
          <FolderPlus size={14} />
          New Collection
        </button>
      </header>

      {error && (
        <div className="mx-4 md:mx-6 mt-4 px-3.5 py-2.5 rounded-lg border border-red-900/50 bg-red-950/30 text-xs text-red-400">
          {error}
        </div>
      )}

      {/* Create form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateCollection}
          className="mx-4 md:mx-6 mt-4 p-4 rounded-xl border border-neutral-800 bg-[#141414] flex flex-col sm:flex-row gap-3 items-start sm:items-end"
        >
          <div className="flex-1 w-full flex flex-col gap-1">
            <label className="text-xs text-neutral-400">Collection Name</label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. GitHub API"
              className="w-full rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-sm
                         text-neutral-100 placeholder-neutral-600 outline-none focus:border-neutral-600"
              autoFocus
            />
          </div>
          <div className="flex-1 w-full flex flex-col gap-1">
            <label className="text-xs text-neutral-400">Description (optional)</label>
            <input
              type="text"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Short description..."
              className="w-full rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-sm
                         text-neutral-100 placeholder-neutral-600 outline-none focus:border-neutral-600"
            />
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              type="submit"
              disabled={creating || !newName.trim()}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50
                         text-white text-xs font-medium transition-colors cursor-pointer"
            >
              {creating ? 'Creating...' : 'Create'}
            </button>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-3 py-2 rounded-lg border border-neutral-800 text-neutral-400
                         hover:text-neutral-100 hover:bg-neutral-800 text-xs transition-colors cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Body Grid */}
      {loading ? (
        <div className="flex-1 flex items-center justify-center text-neutral-500 gap-2">
          <Loader2 size={20} className="animate-spin" />
          <span className="text-sm">Loading collections...</span>
        </div>
      ) : (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-4 p-4 md:p-6 overflow-hidden">
          {/* Left: Collections List */}
          <aside className="rounded-xl border border-neutral-800 bg-[#121212] flex flex-col overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-neutral-800 bg-[#151515] text-xs font-medium text-neutral-400">
              Folders
            </div>
            <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
              {collections.length === 0 && unassignedRequests.length === 0 && (
                <p className="text-xs text-neutral-500 text-center py-8 px-3">
                  No collections yet. Create one or save a request from Workspace.
                </p>
              )}

              {collections.map((col) => {
                const isSelected = selectedId === col.id;
                const count = requestCountByCollection.get(col.id) ?? 0;

                if (editingId === col.id) {
                  return (
                    <div
                      key={col.id}
                      className="p-2 rounded-lg border border-neutral-700 bg-[#181818] flex flex-col gap-2"
                    >
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full rounded border border-neutral-700 bg-[#0d0d0d] px-2 py-1 text-xs text-neutral-100 outline-none"
                      />
                      <input
                        type="text"
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                        placeholder="Description"
                        className="w-full rounded border border-neutral-700 bg-[#0d0d0d] px-2 py-1 text-xs text-neutral-300 outline-none"
                      />
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(col.id)}
                          className="p-1 rounded text-emerald-400 hover:bg-neutral-800 cursor-pointer"
                          title="Save"
                        >
                          <Check size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="p-1 rounded text-neutral-400 hover:bg-neutral-800 cursor-pointer"
                          title="Cancel"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={col.id}
                    onClick={() => setSelectedId(col.id)}
                    className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg cursor-pointer transition-colors
                      ${
                        isSelected
                          ? 'bg-neutral-800 text-neutral-100'
                          : 'text-neutral-400 hover:bg-neutral-900 hover:text-neutral-200'
                      }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <FolderOpen size={14} className="shrink-0 text-neutral-400" />
                        <span className="text-sm font-medium truncate">{col.name}</span>
                      </div>
                      {col.description && (
                        <p className="text-[11px] text-neutral-500 truncate pl-5 mt-0.5">
                          {col.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[11px] text-neutral-500 px-1.5">{count}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          startEdit(col);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded text-neutral-400 hover:text-neutral-100 hover:bg-neutral-700 transition-opacity cursor-pointer"
                        title="Rename collection"
                      >
                        <Pencil size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteCollection(col.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded text-neutral-400 hover:text-red-400 hover:bg-red-950/40 transition-opacity cursor-pointer"
                        title="Delete collection"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}

              {unassignedRequests.length > 0 && (
                <div
                  onClick={() => setSelectedId('unassigned')}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg cursor-pointer transition-colors mt-1 border-t border-neutral-800/70 pt-3
                    ${
                      selectedId === 'unassigned'
                        ? 'bg-neutral-800 text-neutral-100'
                        : 'text-neutral-400 hover:bg-neutral-900 hover:text-neutral-200'
                    }`}
                >
                  <div className="flex items-center gap-2">
                    <Inbox size={14} className="text-neutral-500" />
                    <span className="text-sm font-medium">Unassigned</span>
                  </div>
                  <span className="text-[11px] text-neutral-500 px-1.5">
                    {unassignedRequests.length}
                  </span>
                </div>
              )}
            </div>
          </aside>

          {/* Right: Requests in Selected Collection */}
          <section className="rounded-xl border border-neutral-800 bg-[#121212] flex flex-col overflow-hidden">
            <div className="px-4 py-2.5 border-b border-neutral-800 bg-[#151515] flex items-center justify-between">
              <div className="min-w-0">
                <h2 className="text-xs font-semibold text-neutral-200 truncate">
                  {selectedId === 'unassigned'
                    ? 'Unassigned Requests'
                    : selectedCollection?.name ?? 'Select a collection'}
                </h2>
                {selectedCollection?.description && (
                  <p className="text-[11px] text-neutral-500 truncate">
                    {selectedCollection.description}
                  </p>
                )}
              </div>
              <span className="text-[11px] text-neutral-500">
                {visibleRequests.length} {visibleRequests.length === 1 ? 'request' : 'requests'}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              {visibleRequests.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full py-12 text-neutral-500 gap-2">
                  <FolderOpen size={32} className="opacity-25" />
                  <p className="text-xs">
                    {selectedId
                      ? 'No saved requests in this collection yet.'
                      : 'Select or create a collection to view saved requests.'}
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {visibleRequests.map((req) => (
                    <div
                      key={req.id}
                      onClick={() => handleOpenInWorkspace(req)}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg
                                 border border-neutral-800/80 bg-[#161616] hover:border-neutral-700 hover:bg-[#191919]
                                 cursor-pointer transition-colors"
                    >
                      <div className="flex items-start sm:items-center gap-3 min-w-0">
                        <MethodBadge method={req.method} />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-neutral-100 truncate">
                            {req.name}
                          </p>
                          <p className="text-xs font-mono text-neutral-400 truncate mt-0.5">
                            {req.url || '(empty URL)'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 shrink-0">
                        <span className="text-[11px] text-neutral-500 hidden md:inline">
                          {formatTimestamp(req.created_at)}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenInWorkspace(req);
                          }}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs border border-neutral-700
                                     text-neutral-200 hover:bg-neutral-800 transition-colors cursor-pointer"
                        >
                          <span>Open</span>
                          <ArrowUpRight size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteRequest(req.id);
                          }}
                          className="p-1.5 rounded-md text-neutral-500 hover:text-red-400 hover:bg-red-950/40 transition-colors cursor-pointer"
                          title="Delete request"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
