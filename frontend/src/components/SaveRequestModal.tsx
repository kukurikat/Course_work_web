import { useEffect, useState } from 'react';
import { X, FolderPlus, Save } from 'lucide-react';
import { collectionsApi, requestsApi } from '../api';
import type { ApiRequest, AssertionRule, Collection, KeyValue, VariableExtractor } from '../types';
import MethodBadge from './MethodBadge';

interface Props {
  onClose: () => void;
  initialName: string;
  method: string;
  url: string;
  headers: KeyValue[];
  params: KeyValue[];
  body: string;
  assertions?: AssertionRule[];
  extractors?: VariableExtractor[];
  existingRequestId: number | null;
  existingCollectionId: number | null;
  onSaved: (saved: ApiRequest) => void;
}

export default function SaveRequestModal({
  onClose,
  initialName,
  method,
  url,
  headers,
  params,
  body,
  assertions = [],
  extractors = [],
  existingRequestId,
  existingCollectionId,
  onSaved,
}: Props) {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [name, setName] = useState(initialName || url || 'New Request');
  const [collectionId, setCollectionId] = useState<string>(
    existingCollectionId ? String(existingCollectionId) : '',
  );
  const [creatingCollection, setCreatingCollection] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    collectionsApi
      .getAll()
      .then((list) => {
        if (!active) return;
        setCollections(list);
        if (!existingCollectionId && list.length > 0) {
          setCollectionId(String(list[0].id));
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load collections');
      });
    return () => {
      active = false;
    };
  }, [existingCollectionId]);

  const handleSave = async (asNew: boolean) => {
    if (!name.trim()) {
      setError('Request name is required');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      let targetCollectionId: number | null = collectionId ? Number(collectionId) : null;

      if (creatingCollection) {
        if (!newCollectionName.trim()) {
          setError('New collection name is required');
          setSaving(false);
          return;
        }
        const createdCollection = await collectionsApi.create(newCollectionName.trim());
        targetCollectionId = createdCollection.id;
      }

      let saved: ApiRequest;
      if (existingRequestId && !asNew) {
        saved = await requestsApi.update(existingRequestId, {
          collection_id: targetCollectionId,
          name: name.trim(),
          method,
          url,
          headers: JSON.stringify(headers),
          params: JSON.stringify(params),
          body,
          assertions: JSON.stringify(assertions),
          extractors: JSON.stringify(extractors),
        });
      } else {
        saved = await requestsApi.create({
          collection_id: targetCollectionId,
          name: name.trim(),
          method,
          url,
          headers,
          params,
          body,
          assertions,
          extractors,
        });
      }

      onSaved(saved);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save request');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md rounded-xl border border-neutral-800 bg-[#141414] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800">
          <div className="flex items-center gap-2.5">
            <Save size={16} className="text-neutral-400" />
            <h2 className="text-sm font-semibold text-neutral-100">
              {existingRequestId ? 'Save Request' : 'Save Request to Collection'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-500 hover:text-neutral-200 transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 flex flex-col gap-4">
          {/* Request summary */}
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#0d0d0d] border border-neutral-800/80">
            <MethodBadge method={method} size="sm" />
            <span className="text-xs font-mono text-neutral-400 truncate">
              {url || 'No URL'}
            </span>
          </div>

          {/* Request name */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-neutral-400">Request Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Get User Profile"
              className="w-full rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-sm
                         text-neutral-100 placeholder-neutral-600 outline-none focus:border-neutral-600"
              autoFocus
            />
          </div>

          {/* Collection picker */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-neutral-400">Collection</label>
              <button
                type="button"
                onClick={() => setCreatingCollection((v) => !v)}
                className="flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 cursor-pointer"
              >
                <FolderPlus size={12} />
                {creatingCollection ? 'Select existing' : 'New collection'}
              </button>
            </div>

            {creatingCollection ? (
              <input
                type="text"
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                placeholder="New collection name..."
                className="w-full rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-sm
                           text-neutral-100 placeholder-neutral-600 outline-none focus:border-neutral-600"
              />
            ) : (
              <select
                value={collectionId}
                onChange={(e) => setCollectionId(e.target.value)}
                className="w-full rounded-lg border border-neutral-800 bg-[#0d0d0d] px-3 py-2 text-sm
                           text-neutral-100 outline-none focus:border-neutral-600"
              >
                <option value="">No collection (Unassigned)</option>
                {collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {error && (
            <p className="text-xs text-red-400 bg-red-950/30 border border-red-900/50 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-neutral-800 bg-[#111111] rounded-b-xl">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-neutral-400
                       hover:text-neutral-100 hover:bg-neutral-800 transition-colors cursor-pointer"
          >
            Cancel
          </button>

          {existingRequestId && (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(true)}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium border border-neutral-700
                         text-neutral-200 hover:bg-neutral-800 transition-colors disabled:opacity-50 cursor-pointer"
            >
              Save as New
            </button>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(false)}
            className="px-4 py-1.5 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500
                       text-white transition-colors disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Saving...' : existingRequestId ? 'Update' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
