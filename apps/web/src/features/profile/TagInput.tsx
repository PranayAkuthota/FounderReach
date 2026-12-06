import * as React from 'react';
import { Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface TagInputProps {
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  suggestions?: string[];
  needsReview?: boolean;
}

export function TagInput({
  label,
  values,
  onChange,
  placeholder = 'Type and press Enter',
  suggestions = [],
  needsReview = false,
}: TagInputProps) {
  const [draft, setDraft] = React.useState('');

  function addTag(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const exists = values.some((v) => v.toLowerCase() === trimmed.toLowerCase());
    if (!exists) {
      onChange([...values, trimmed]);
    }
    setDraft('');
  }

  function removeTag(index: number) {
    onChange(values.filter((_, i) => i !== index));
  }

  const unusedSuggestions = suggestions.filter(
    (s) => !values.some((v) => v.toLowerCase() === s.toLowerCase()),
  );

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label className="block text-xs font-medium text-foreground">{label}</label>
        {needsReview && (
          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 border border-amber-200">
            Review
          </span>
        )}
      </div>

      <div
        className={cn(
          'flex flex-wrap items-center gap-1.5 rounded-md border border-input bg-card p-2 shadow-subtle focus-within:ring-2 focus-within:ring-ring',
        )}
      >
        {values.map((tag, idx) => (
          <span
            key={`${tag}-${idx}`}
            className="inline-flex items-center gap-1 rounded bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground"
          >
            {tag}
            <button
              type="button"
              onClick={() => removeTag(idx)}
              aria-label={`Remove ${tag}`}
              className="rounded-sm text-muted-foreground hover:text-foreground"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              addTag(draft);
            } else if (e.key === 'Backspace' && draft === '' && values.length > 0) {
              removeTag(values.length - 1);
            }
          }}
          placeholder={values.length === 0 ? placeholder : 'Add more...'}
          className="min-w-[140px] flex-1 bg-transparent py-0.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
        {draft.trim() && (
          <button
            type="button"
            onClick={() => addTag(draft)}
            className="inline-flex items-center gap-1 rounded bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20"
          >
            <Plus className="h-3 w-3" />
            Add
          </button>
        )}
      </div>

      {unusedSuggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 pt-0.5">
          <span className="text-[11px] text-muted-foreground">Suggestions:</span>
          {unusedSuggestions.slice(0, 6).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => addTag(item)}
              className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
            >
              + {item}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

