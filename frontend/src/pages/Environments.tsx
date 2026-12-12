import { useEffect, useMemo, useState } from 'react';
import {
  Settings2,
  Plus,
  Trash2,
  CheckCircle2,
  Save,
  Loader2,
  Power,
  Globe,
} from 'lucide-react';
import { environmentsApi } from '../api';
import type { Environment, KeyValue } from '../types';
import KeyValueEditor from '../components/KeyValueEditor';

function varsToKeyValues(variablesJson: string | Record<string, string>): KeyValue[] {
  try {
    const parsed = typeof variablesJson === 'string'
      ? (JSON.parse(variablesJson) as Record<string, string>)
      : variablesJson;
    return Object.entries(parsed).map(([key, value]) => ({
      key,
      value: String(value),
      enabled: true,
    }));
  } catch {
    return [];
  }
}

function keyValuesToVars(items: KeyValue[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const item of items) {
    const key = item.key.trim();
    if (item.enabled && key) {
      result[key] = item.value;
    }
  }
  return result;
}

export default function Environments() {
  const [environments, setEnvironments] = useState<Environment[]>([]);
  const [globalVars, setGlobalVars] = useState<KeyValue[]>([]);
  const [selectedId, setSelectedId] = useState<number | 'globals' | null>('globals');
  const [editName, setEditName] = useState('');
  const [editVars, setEditVars] = useState<KeyValue[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newEnvName, setNewEnvName] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectGlobals = (gVars = globalVars) => {
    setSelectedId('globals');
    setEditName('Global Variables');
    setEditVars(gVars);
    setStatusMessage(null);
    setError(null);
  };

  const selectEnvironment = (env: Environment) => {
    setSelectedId(env.id);
    setEditName(env.name);
    setEditVars(varsToKeyValues(env.variables));
    setStatusMessage(null);
    setError(null);
  };

  useEffect(() => {
    let active = true;
    Promise.all([environmentsApi.getAll(), environmentsApi.getGlobals()])
      .then(([list, gRes]) => {
        if (!active) return;
        setEnvironments(list);
        const parsedGlobals = varsToKeyValues(gRes.variables || {});
        setGlobalVars(parsedGlobals);
        setSelectedId('globals');
        setEditName('Global Variables');
        setEditVars(parsedGlobals);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load environments');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedEnv = useMemo(
    () => (typeof selectedId === 'number' ? environments.find((e) => e.id === selectedId) ?? null : null),
    [environments, selectedId],
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEnvName.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const created = await environmentsApi.create(newEnvName.trim(), {
        BASE_URL: 'https://jsonplaceholder.typicode.com',
      });
      setEnvironments((prev) => [created, ...prev]);
      selectEnvironment(created);
      setNewEnvName('');
      setShowCreate(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create environment');
    } finally {
      setCreating(false);
    }
  };

  const handleSave = async () => {
    if (!editName.trim()) return;
    setSaving(true);
    setError(null);
    setStatusMessage(null);

    try {
      if (selectedId === 'globals') {
        const payload = keyValuesToVars(editVars);
        await environmentsApi.updateGlobals(payload);
        setGlobalVars(editVars);
        setStatusMessage('Global variables saved.');
      } else if (selectedEnv) {
        const updated = await environmentsApi.update(selectedEnv.id, {
          name: editName.trim(),
          variables: keyValuesToVars(editVars),
        });
        setEnvironments((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
        setStatusMessage('Environment saved.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save environment');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (env: Environment) => {
    setError(null);
    setStatusMessage(null);
    try {
      if (env.is_active === 1) {
        await environmentsApi.deactivateAll();
        setEnvironments((prev) => prev.map((e) => ({ ...e, is_active: 0 })));
      } else {
        await environmentsApi.activate(env.id);
        setEnvironments((prev) =>
          prev.map((e) => ({ ...e, is_active: e.id === env.id ? 1 : 0 })),
        );
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update active environment');
    }
  };

  const handleDelete = async (id: number) => {
    const confirmed = window.confirm('Delete this environment?');
    if (!confirmed) return;
    try {
      await environmentsApi.remove(id);
      const remaining = environments.filter((e) => e.id !== id);
      setEnvironments(remaining);
      if (selectedId === id) {
        selectGlobals();
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete environment');
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#0d0d0d] text-neutral-100">
      {/* Header */}
      <header className="flex items-center justify-between px-4 md:px-6 py-3.5 border-b border-neutral-800 bg-[#111111]">
        <div className="flex items-center gap-2.5">
          <Settings2 size={18} className="text-neutral-400" />
          <h1 className="text-sm font-semibold text-neutral-100">Environments & Globals</h1>
          <span className="text-xs px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-400">
            {environments.length} envs
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500
                     text-white text-xs font-medium transition-colors cursor-pointer"
        >
          <Plus size={14} />
          New Environment
        </button>
      </header>

      {error && (
        <div className="mx-4 md:mx-6 mt-4 px-3.5 py-2.5 rounded-lg border border-red-900/50 bg-red-950/30 text-xs text-red-400">
          {error}
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="mx-4 md:mx-6 mt-4 p-4 rounded-xl border border-neutral-800 bg-[#141414] flex flex-col sm:flex-row gap-3 items-start sm:items-end"
        >
          <div className="flex-1 w-full flex flex-col gap-1">
            <label className="text-xs text-neutral-400">Environment Name</label>
            <input
              type="text"
              value={newEnvName}
              onChange={(e) => setNewEnvName(e.target.value)}
              placeholder="e.g. Development, Production"
              className="w-full rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-sm
                         text-neutral-100 placeholder-neutral-600 outline-none focus:border-neutral-600"
              autoFocus
            />
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              type="submit"
              disabled={creating || !newEnvName.trim()}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50
                         text-white text-xs font-medium transition-colors cursor-pointer"
            >
              {creating ? 'Creating...' : 'Create'}
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-3 py-2 rounded-lg border border-neutral-800 text-neutral-400
                         hover:text-neutral-100 hover:bg-neutral-800 text-xs transition-colors cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex-1 flex items-center justify-center text-neutral-500 gap-2">
          <Loader2 size={20} className="animate-spin" />
          <span className="text-sm">Loading environments...</span>
        </div>
      ) : (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-4 p-4 md:p-6 overflow-hidden">
          {/* Left: Environments & Globals List */}
          <aside className="rounded-xl border border-neutral-800 bg-[#121212] flex flex-col overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-neutral-800 bg-[#151515] text-xs font-medium text-neutral-400">
              Profiles & Scope
            </div>
            <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
              {/* Globals Row */}
              <div
                onClick={() => selectGlobals()}
                className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg cursor-pointer transition-colors mb-1 border border-neutral-800/80
                  ${
                    selectedId === 'globals'
                      ? 'bg-neutral-800 text-neutral-100 border-neutral-700'
                      : 'text-neutral-300 hover:bg-neutral-900'
                  }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Globe size={15} className="text-amber-400 shrink-0" />
                  <span className="text-sm font-medium">Globals</span>
                </div>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-950/60 text-amber-400 border border-amber-800/40">
                  Always active
                </span>
              </div>

              <div className="text-[11px] font-medium text-neutral-500 px-2 py-1 uppercase tracking-wider">
                Environments
              </div>

              {environments.length === 0 ? (
                <p className="text-xs text-neutral-500 text-center py-6 px-3">
                  No custom environments yet.
                </p>
              ) : (
                environments.map((env) => {
                  const isSelected = selectedId === env.id;
                  const isActive = env.is_active === 1;
                  return (
                    <div
                      key={env.id}
                      onClick={() => selectEnvironment(env)}
                      className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg cursor-pointer transition-colors
                        ${
                          isSelected
                            ? 'bg-neutral-800 text-neutral-100'
                            : 'text-neutral-400 hover:bg-neutral-900 hover:text-neutral-200'
                        }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isActive ? 'bg-emerald-400' : 'bg-neutral-700'
                          }`}
                        />
                        <span className="text-sm font-medium truncate">{env.name}</span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {isActive && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950/60 text-emerald-400 border border-emerald-800/40">
                            Active
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(env.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded text-neutral-400 hover:text-red-400 hover:bg-red-950/40 transition-opacity cursor-pointer"
                          title="Delete environment"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right: Variable Editor */}
          <section className="rounded-xl border border-neutral-800 bg-[#121212] flex flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-neutral-800 bg-[#151515]">
              <div className="flex items-center gap-2">
                {selectedId === 'globals' ? (
                  <div className="flex items-center gap-2">
                    <Globe size={16} className="text-amber-400" />
                    <span className="font-semibold text-sm text-neutral-100">Global Variables</span>
                  </div>
                ) : (
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="bg-[#0d0d0d] border border-neutral-800 rounded-lg px-3 py-1.5 text-sm font-medium
                               text-neutral-100 outline-none focus:border-neutral-600"
                  />
                )}
              </div>

              <div className="flex items-center gap-2">
                {selectedId !== 'globals' && selectedEnv && (
                  <button
                    type="button"
                    onClick={() => handleToggleActive(selectedEnv)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer
                      ${
                        selectedEnv.is_active === 1
                          ? 'border-emerald-800/50 bg-emerald-950/40 text-emerald-400 hover:bg-emerald-950/70'
                          : 'border-neutral-700 bg-[#161616] text-neutral-300 hover:bg-neutral-800'
                      }`}
                  >
                    <Power size={13} />
                    {selectedEnv.is_active === 1 ? 'Active (Click to Deactivate)' : 'Set Active'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving || !editName.trim()}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500
                             disabled:opacity-50 text-white text-xs font-medium transition-colors cursor-pointer"
                >
                  <Save size={13} />
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
              <div className="rounded-lg border border-neutral-800/80 bg-[#161616] px-3.5 py-2.5 text-xs text-neutral-400">
                {selectedId === 'globals' ? (
                  <>
                    <strong className="text-neutral-200">Global variables</strong> are always accessible in requests via{' '}
                    <code className="text-neutral-200 font-mono bg-neutral-800 px-1.5 py-0.5 rounded">
                      {'{{VAR_NAME}}'}
                    </code>
                    , regardless of which environment profile is currently active.
                  </>
                ) : (
                  <>
                    Variables defined in this environment override global variables with the same name. Use syntax{' '}
                    <code className="text-neutral-200 font-mono bg-neutral-800 px-1.5 py-0.5 rounded">
                      {'{{VAR_NAME}}'}
                    </code>
                    .
                  </>
                )}
              </div>

              {statusMessage && (
                <div className="flex items-center gap-1.5 text-xs text-emerald-400 bg-emerald-950/30 border border-emerald-900/40 rounded-lg px-3 py-2">
                  <CheckCircle2 size={14} />
                  <span>{statusMessage}</span>
                </div>
              )}

              <KeyValueEditor
                items={editVars}
                onChange={setEditVars}
                keyPlaceholder="Variable"
                valuePlaceholder="Value"
              />
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
