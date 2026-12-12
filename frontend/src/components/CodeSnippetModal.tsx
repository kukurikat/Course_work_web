import { useState } from 'react';
import { X, Copy, Check, Terminal } from 'lucide-react';
import { generateCodeSnippet, type SnippetLanguage } from '../utils/codeGenerator';
import type { KeyValue } from '../types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  method: string;
  url: string;
  headers: KeyValue[];
  body: string;
}

const LANGUAGES: { id: SnippetLanguage; label: string }[] = [
  { id: 'curl', label: 'cURL' },
  { id: 'fetch', label: 'JavaScript (Fetch)' },
  { id: 'axios', label: 'Axios' },
  { id: 'python', label: 'Python (requests)' },
];

export default function CodeSnippetModal({
  isOpen,
  onClose,
  method,
  url,
  headers,
  body,
}: Props) {
  const [selectedLang, setSelectedLang] = useState<SnippetLanguage>('curl');
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const snippet = generateCodeSnippet(selectedLang, method, url, headers, body);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-2xl rounded-xl border border-neutral-800 bg-[#141414] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-neutral-800 bg-[#161616]">
          <div className="flex items-center gap-2">
            <Terminal size={16} className="text-blue-400" />
            <h2 className="text-sm font-semibold text-neutral-100">Generate Request Code</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-500 hover:text-neutral-200 transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Language Tabs */}
        <div className="flex items-center justify-between px-5 py-2.5 border-b border-neutral-800 bg-[#121212]">
          <div className="flex items-center gap-1.5">
            {LANGUAGES.map((lang) => (
              <button
                key={lang.id}
                type="button"
                onClick={() => setSelectedLang(lang.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer
                  ${
                    selectedLang === lang.id
                      ? 'bg-neutral-800 text-neutral-100 border border-neutral-700'
                      : 'text-neutral-500 hover:text-neutral-300'
                  }`}
              >
                {lang.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-neutral-800
                       bg-[#181818] hover:bg-neutral-800 text-neutral-200 transition-colors cursor-pointer"
          >
            {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
            {copied ? 'Copied' : 'Copy Code'}
          </button>
        </div>

        {/* Code Content */}
        <div className="p-4 bg-[#0d0d0d] overflow-x-auto max-h-96">
          <pre className="font-mono text-xs text-neutral-200 leading-relaxed whitespace-pre">
            {snippet}
          </pre>
        </div>
      </div>
    </div>
  );
}
