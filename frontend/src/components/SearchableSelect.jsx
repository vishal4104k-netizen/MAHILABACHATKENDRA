import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Loader2, Search, X } from 'lucide-react';

export default function SearchableSelect({
  label,
  required = false,
  disabled = false,
  placeholder = 'Type to search...',
  emptyMessage = 'No matching results found',
  selectedOption = null,
  onSelect,
  onClear,
  fetchOptions,
  formatOptionLabel = (opt) => (opt.nameGu ? `${opt.name} (${opt.nameGu})` : opt.name),
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!open || disabled) return undefined;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetchOptions(query);
        if (!cancelled) {
          setOptions(res || []);
        }
      } catch {
        if (!cancelled) setOptions([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, query, disabled, fetchOptions]);

  const handleClear = (e) => {
    e.stopPropagation();
    setQuery('');
    setOptions([]);
    setOpen(false);
    onClear();
  };

  return (
    <div ref={containerRef} className="relative">
      {label && (
        <label className="block text-xs font-medium text-slate-700 mb-1">
          {label} {required && <span className="text-rose-600">*</span>}
        </label>
      )}

      <div
        onClick={() => {
          if (!disabled) setOpen(true);
        }}
        className={`flex items-center justify-between w-full px-3 py-2 text-sm border rounded-lg transition-colors ${
          disabled
            ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
            : open
              ? 'bg-white border-indigo-500 ring-2 ring-indigo-200 cursor-text'
              : 'bg-white border-slate-300 hover:border-slate-400 cursor-pointer'
        }`}
      >
        {open && !disabled ? (
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={placeholder}
              className="w-full bg-transparent text-sm text-slate-900 focus:outline-none"
            />
          </div>
        ) : (
          <span
            className={`truncate ${
              selectedOption ? 'text-slate-900 font-medium' : 'text-slate-400'
            }`}
          >
            {selectedOption ? formatOptionLabel(selectedOption) : placeholder}
          </span>
        )}

        <div className="flex items-center gap-1 shrink-0 ml-2">
          {loading && <Loader2 className="w-3.5 h-3.5 text-indigo-600 animate-spin" />}
          {selectedOption && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              aria-label={`Clear ${label}`}
              className="p-0.5 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <ChevronDown className="w-4 h-4 text-slate-400" />
        </div>
      </div>

      {open && !disabled && (
        <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 overflow-y-auto">
          {loading && options.length === 0 ? (
            <div className="px-3 py-3 text-xs text-slate-500 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Searching...</span>
            </div>
          ) : options.length === 0 ? (
            <div className="px-3 py-3 text-xs text-slate-500">{emptyMessage}</div>
          ) : (
            options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onSelect(opt);
                  setQuery('');
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-2 text-sm hover:bg-indigo-50 cursor-pointer ${
                  selectedOption?.id === opt.id
                    ? 'bg-indigo-50 text-indigo-800 font-medium'
                    : 'text-slate-700'
                }`}
              >
                {formatOptionLabel(opt)}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
