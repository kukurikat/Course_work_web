// Reused in: Query Params (Workspace), Request Headers (Workspace), Environment Variables (Environments)
// — satisfies the "one component in 3+ places" coursework requirement

import { Plus, Trash2 } from 'lucide-react';
import type { KeyValue } from '../types';

interface Props {
  items: KeyValue[];
  onChange: (items: KeyValue[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  disabled?: boolean;
}

export default function KeyValueEditor({
  items,
  onChange,
  keyPlaceholder = 'Key',
  valuePlaceholder = 'Value',
  disabled = false,
}: Props) {
  const update = (index: number, field: keyof KeyValue, value: string | boolean) => {
    const next = items.map((item, i) =>
      i === index ? { ...item, [field]: value } : item,
    );
    onChange(next);
  };

  const add = () => {
    onChange([...items, { key: '', value: '', enabled: true }]);
  };

  const remove = (index: number) => {
    onChange(items.filter((_, i) => i !== index));
  };

  return (
    <div className="flex flex-col gap-1.5">
      {items.length > 0 && (
        <div className="grid grid-cols-[auto_1fr_1fr_auto] gap-2 text-xs text-neutral-500 px-1 mb-0.5">
          <span className="w-4" />
          <span>{keyPlaceholder}</span>
          <span>{valuePlaceholder}</span>
          <span className="w-7" />
        </div>
      )}

      {items.map((item, i) => (
        <div key={i} className="grid grid-cols-[auto_1fr_1fr_auto] gap-2 items-center">
          <input
            type="checkbox"
            checked={item.enabled}
            onChange={(e) => update(i, 'enabled', e.target.checked)}
            disabled={disabled}
            className="w-4 h-4 rounded accent-blue-500 cursor-pointer bg-neutral-900 border-neutral-700"
            title="Enable / disable this row"
          />
          <input
            type="text"
            value={item.key}
            placeholder={keyPlaceholder}
            onChange={(e) => update(i, 'key', e.target.value)}
            disabled={disabled}
            className="w-full rounded-md border border-neutral-800 bg-[#161616]
                       px-2.5 py-1.5 text-sm text-neutral-100 placeholder-neutral-600 outline-none
                       focus:border-neutral-600 focus:ring-1 focus:ring-neutral-600 disabled:opacity-50 font-mono"
          />
          <input
            type="text"
            value={item.value}
            placeholder={valuePlaceholder}
            onChange={(e) => update(i, 'value', e.target.value)}
            disabled={disabled}
            className="w-full rounded-md border border-neutral-800 bg-[#161616]
                       px-2.5 py-1.5 text-sm text-neutral-100 placeholder-neutral-600 outline-none
                       focus:border-neutral-600 focus:ring-1 focus:ring-neutral-600 disabled:opacity-50 font-mono"
          />
          <button
            type="button"
            onClick={() => remove(i)}
            disabled={disabled}
            className="w-7 h-7 flex items-center justify-center rounded-md text-neutral-500
                       hover:text-red-400 hover:bg-red-950/40
                       transition-colors disabled:opacity-30 cursor-pointer"
            title="Remove row"
          >
            <Trash2 size={14} />
          </button>
        </div>
      ))}

      <button
        type="button"
        onClick={add}
        disabled={disabled}
        className="mt-1 flex items-center gap-1.5 text-xs text-neutral-400 hover:text-neutral-100
                   transition-colors w-fit px-1.5 py-1 rounded hover:bg-neutral-800/60
                   disabled:opacity-30 cursor-pointer"
      >
        <Plus size={13} />
        Add row
      </button>
    </div>
  );
}
