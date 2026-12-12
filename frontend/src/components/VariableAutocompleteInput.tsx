import { useEffect, useMemo, useRef, useState } from 'react';
import { Globe, Layers, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';

export interface VariableSuggestion {
  name: string;
  value: string;
  source: 'env' | 'global';
}

interface Props {
  value: string;
  onChange: (val: string) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  placeholder?: string;
  className?: string;
  suggestions: VariableSuggestion[];
}

export default function VariableAutocompleteInput({
  value,
  onChange,
  onKeyDown,
  placeholder,
  className,
  suggestions,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [triggerIndex, setTriggerIndex] = useState<number | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const knownVariables = useMemo(() => {
    return new Set(suggestions.map((s) => s.name));
  }, [suggestions]);

  const filteredSuggestions = useMemo(() => {
    return suggestions.filter((s) =>
      s.name.toLowerCase().includes(filterText.toLowerCase()),
    );
  }, [suggestions, filterText]);

  const checkTrigger = (text: string, cursor: number) => {
    const textBeforeCursor = text.slice(0, cursor);
    const lastTrigger = textBeforeCursor.lastIndexOf('{{');

    if (lastTrigger !== -1) {
      const query = textBeforeCursor.slice(lastTrigger + 2);
      // If there's no closing braces between trigger and cursor and no newlines
      if (!query.includes('}}') && !query.includes('\n')) {
        setTriggerIndex(lastTrigger);
        setFilterText(query.trim());
        setIsOpen(true);
        setSelectedIndex(0);
        return;
      }
    }

    setIsOpen(false);
    setTriggerIndex(null);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextVal = e.target.value;
    onChange(nextVal);
    const cursor = e.target.selectionStart ?? nextVal.length;
    checkTrigger(nextVal, cursor);
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    const cursor = e.target.selectionStart ?? value.length;
    checkTrigger(value, cursor);
  };

  const handleClick = (e: React.MouseEvent<HTMLInputElement>) => {
    const cursor = e.currentTarget.selectionStart ?? value.length;
    checkTrigger(value, cursor);
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
      const cursor = e.currentTarget.selectionStart ?? value.length;
      checkTrigger(value, cursor);
    }
  };

  const handleScroll = (e: React.UIEvent<HTMLInputElement>) => {
    if (backdropRef.current) {
      backdropRef.current.scrollLeft = e.currentTarget.scrollLeft;
    }
  };

  const insertSuggestion = (suggestion: VariableSuggestion) => {
    if (triggerIndex === null || !inputRef.current) return;

    const cursor = inputRef.current.selectionStart ?? value.length;
    const textBeforeTrigger = value.slice(0, triggerIndex);
    const textAfterCursor = value.slice(cursor);

    // If the text after cursor already starts with '}}', remove it or avoid duplicate
    const startsWithClosing = textAfterCursor.startsWith('}}');
    const remainder = startsWithClosing ? textAfterCursor.slice(2) : textAfterCursor;

    const replacement = `{{${suggestion.name}}}`;
    const nextValue = `${textBeforeTrigger}${replacement}${remainder}`;
    onChange(nextValue);

    setIsOpen(false);
    setTriggerIndex(null);

    // Reposition cursor right after '}}'
    const newCursor = textBeforeTrigger.length + replacement.length;
    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.setSelectionRange(newCursor, newCursor);
      }
    }, 0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (isOpen && filteredSuggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % filteredSuggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + filteredSuggestions.length) % filteredSuggestions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const selected = filteredSuggestions[selectedIndex];
        if (selected) {
          insertSuggestion(selected);
          return;
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsOpen(false);
        return;
      }
    }

    if (onKeyDown) {
      onKeyDown(e);
    }
  };

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (ev: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(ev.target as Node) &&
        inputRef.current &&
        !inputRef.current.contains(ev.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Split value into text parts and {{variable}} tags for highlighting
  const highlightedParts = useMemo(() => {
    const parts: React.ReactNode[] = [];
    const regex = /\{\{([^}]+)\}\}/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(value)) !== null) {
      if (match.index > lastIndex) {
        parts.push(
          <span key={`txt-${lastIndex}`} className="text-neutral-900 dark:text-neutral-100">
            {value.slice(lastIndex, match.index)}
          </span>,
        );
      }

      const varName = match[1].trim();
      const isKnown = knownVariables.has(varName);

      parts.push(
        <span
          key={`var-${match.index}`}
          className={`rounded px-1 py-0.5 font-bold ${
            isKnown
              ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300 ring-1 ring-amber-500/40 shadow-xs'
              : 'bg-red-500/20 text-red-600 dark:text-red-300 ring-1 ring-red-500/40'
          }`}
          title={isKnown ? `Змінна: ${varName}` : `Невідома змінна: ${varName}`}
        >
          {match[0]}
        </span>,
      );

      lastIndex = regex.lastIndex;
    }

    if (lastIndex < value.length) {
      parts.push(
        <span key={`txt-${lastIndex}`} className="text-neutral-900 dark:text-neutral-100">
          {value.slice(lastIndex)}
        </span>,
      );
    }

    return parts;
  }, [value, knownVariables]);

  return (
    <div className="relative flex-1 flex items-center min-w-0">
      {/* Syntax Highlight Backdrop (mirrors the exact font, padding, scroll) */}
      <div
        ref={backdropRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-x-hidden whitespace-pre px-3.5 py-2.5 font-mono text-sm leading-normal"
      >
        {highlightedParts}
      </div>

      {/* Real Interactive Input */}
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={handleInputChange}
        onFocus={handleFocus}
        onClick={handleClick}
        onKeyUp={handleKeyUp}
        onKeyDown={handleKeyDown}
        onScroll={handleScroll}
        placeholder={placeholder}
        spellCheck={false}
        className={`${className} relative z-10 !text-transparent caret-neutral-900 dark:caret-neutral-100 selection:bg-blue-600/30 selection:text-transparent`}
      />

      {/* Autocomplete Dropdown */}
      {isOpen && (
        <div
          ref={dropdownRef}
          className="absolute left-0 top-full mt-1.5 w-80 max-h-60 overflow-y-auto rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141414] shadow-2xl z-50 p-1 flex flex-col gap-0.5"
        >
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-850 mb-0.5 flex items-center justify-between">
            <span>Змінні (Variables)</span>
            <span className="text-[9px] lowercase font-normal text-neutral-400 dark:text-neutral-500">
              {filteredSuggestions.length > 0 ? 'Enter або Tab для вибору' : ''}
            </span>
          </div>

          {filteredSuggestions.length > 0 ? (
            filteredSuggestions.map((s, idx) => {
              const isSelected = idx === selectedIndex;
              return (
                <button
                  key={`${s.source}-${s.name}`}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => insertSuggestion(s)}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-xs text-left cursor-pointer transition-colors
                    ${
                      isSelected
                        ? 'bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100'
                        : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-850'
                    }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {s.source === 'global' ? (
                      <Globe size={13} className="text-amber-500 dark:text-amber-400 shrink-0" />
                    ) : (
                      <Layers size={13} className="text-emerald-500 dark:text-emerald-400 shrink-0" />
                    )}
                    <span className="font-mono font-medium text-neutral-900 dark:text-neutral-100 truncate">
                      {s.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono text-[11px] text-neutral-500 truncate max-w-[95px]">
                      {s.value}
                    </span>
                    <span
                      className={`text-[9px] px-1 py-0.5 rounded uppercase font-semibold
                        ${
                          s.source === 'global'
                            ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400'
                            : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                        }`}
                    >
                      {s.source}
                    </span>
                  </div>
                </button>
              );
            })
          ) : (
            <div className="px-3 py-3 text-xs text-center text-neutral-500">
              {suggestions.length === 0 ? (
                <div className="space-y-1">
                  <p className="font-medium text-neutral-800 dark:text-neutral-200">
                    Змінні ще не створені
                  </p>
                  <p className="text-[11px] text-neutral-500">
                    Натисніть{' '}
                    <Link
                      to="/environments"
                      className="text-blue-500 dark:text-blue-400 inline-flex items-center gap-0.5 underline font-medium hover:text-blue-600"
                    >
                      Середовища <ArrowUpRight size={11} />
                    </Link>{' '}
                    щоб додати глобальні або профільні змінні.
                  </p>
                </div>
              ) : (
                <p>Не знайдено змінних за запитом «{filterText}»</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
