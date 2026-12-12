import { useState } from 'react';
import { Terminal, X, AlertCircle, Upload } from 'lucide-react';
import { parseCurlCommand, type ParsedCurlRequest } from '../utils/curlParser';
import { type Language, translations } from '../utils/i18n';

interface ImportCurlModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (parsed: ParsedCurlRequest) => void;
  lang: Language;
}

const SAMPLE_CURL = `curl -X POST "https://httpbin.org/post" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer my-secret-token" \\
  -d '{"name": "Antigravity", "role": "API Client"}'`;

export default function ImportCurlModal({
  isOpen,
  onClose,
  onImport,
  lang,
}: ImportCurlModalProps) {
  const [curlInput, setCurlInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const t = translations[lang];

  if (!isOpen) return null;

  const handleParseAndImport = () => {
    setError(null);
    try {
      const parsed = parseCurlCommand(curlInput);
      onImport(parsed);
      setCurlInput('');
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t.importCurlError);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl rounded-xl border border-neutral-800 bg-[#141414] shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <Terminal size={16} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-neutral-100">
                {t.importCurlTitle}
              </h2>
              <p className="text-xs text-neutral-400">
                {t.importCurlSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800 transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-neutral-300">
              cURL command
            </label>
            <button
              type="button"
              onClick={() => {
                setCurlInput(SAMPLE_CURL);
                setError(null);
              }}
              className="text-[11px] text-blue-400 hover:text-blue-300 transition-colors cursor-pointer"
            >
              {t.importCurlInsertSample}
            </button>
          </div>

          <textarea
            value={curlInput}
            onChange={(e) => {
              setCurlInput(e.target.value);
              if (error) setError(null);
            }}
            rows={8}
            spellCheck={false}
            placeholder={SAMPLE_CURL}
            className="w-full rounded-lg border border-neutral-800 bg-[#0d0d0d] p-3 text-xs font-mono text-neutral-200 placeholder-neutral-600 focus:border-blue-500 focus:outline-none resize-y"
          />

          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-red-800/60 bg-red-950/30 px-3 py-2 text-xs text-red-400">
              <AlertCircle size={14} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-neutral-800 bg-[#111111]">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg text-xs font-medium text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800 transition-colors cursor-pointer"
          >
            {t.cancel}
          </button>
          <button
            type="button"
            onClick={handleParseAndImport}
            disabled={!curlInput.trim()}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-xs font-medium text-white transition-colors cursor-pointer"
          >
            <Upload size={13} />
            <span>{t.importCurlBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
