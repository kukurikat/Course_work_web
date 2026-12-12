// Reused in: Workspace (request builder), Collections (request list), History (history list)
// — satisfies the "one component in 3+ places" coursework requirement

import type { HttpMethod } from '../types';

const METHOD_STYLES: Record<string, string> = {
  GET:     'bg-emerald-950/60 text-emerald-400 border border-emerald-800/40',
  POST:    'bg-blue-950/60 text-blue-400 border border-blue-800/40',
  PUT:     'bg-amber-950/60 text-amber-400 border border-amber-800/40',
  PATCH:   'bg-orange-950/60 text-orange-400 border border-orange-800/40',
  DELETE:  'bg-red-950/60 text-red-400 border border-red-800/40',
  HEAD:    'bg-purple-950/60 text-purple-400 border border-purple-800/40',
  OPTIONS: 'bg-neutral-800 text-neutral-300 border border-neutral-700',
};

interface Props {
  method: string;
  size?: 'sm' | 'md';
}

export default function MethodBadge({ method, size = 'md' }: Props) {
  const upper = (method as HttpMethod).toUpperCase();
  const colorClass = METHOD_STYLES[upper] ?? 'bg-neutral-800 text-neutral-300 border border-neutral-700';
  const sizeClass = size === 'sm'
    ? 'text-[10px] px-1.5 py-0.5'
    : 'text-xs px-2 py-0.5';

  return (
    <span className={`${colorClass} ${sizeClass} rounded font-mono font-semibold uppercase tracking-wide shrink-0`}>
      {upper}
    </span>
  );
}
