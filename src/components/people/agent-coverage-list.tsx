import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

import { deriveZipCodes, type CoverageLocation } from '@/components/people/agent-coverage';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/cn';

type AreaRow = CoverageLocation & { id?: string; caption?: string; actions?: ReactNode };

export function AgentCoverageList({ areas, editable = false }: { areas: AreaRow[]; editable?: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const id = useId();
  if (!areas.length) return <p className="font-medium text-foreground">—</p>;

  const term = query.trim().toLowerCase();
  const shown = open ? areas
    .filter(area => area.label.toLowerCase().includes(term) || area.zipCodes.some(zip => zip.includes(term)))
    .sort((a, b) => a.label.localeCompare(b.label)) : [];
  const total = new Set(areas.map(area => area.label.toLowerCase())).size;
  const zips = deriveZipCodes(areas).length;

  return (
    <div className="min-w-0">
      <button
        type="button"
        className="flex w-full flex-wrap items-center gap-x-2 rounded-md py-1 text-left text-sm font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-controls={id}
        aria-expanded={open}
        onClick={() => { setQuery(''); setOpen(!open); }}
      >
        {editable && <span>Coverage</span>}
        <span className={editable ? 'text-xs text-foreground-muted' : ''}>
          {total} {total === 1 ? 'area' : 'areas'} · {zips} {zips === 1 ? 'ZIP' : 'ZIPs'}
        </span>
        <ChevronDown aria-hidden className={cn('size-4 shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      {!open && !editable && (
        <p className="break-words text-xs text-foreground-muted">
          {areas.slice(0, 3).map(area => area.label).join(' · ')}
          {areas.length > 3 && ` · +${areas.length - 3} more`}
        </p>
      )}
      <div hidden={!open} id={id}>
        {open && (
          <div className="mt-1 space-y-2">
            <Input
              type="search"
              aria-label={editable ? 'Search coverage entries by city or ZIP' : 'Search areas by city or ZIP'}
              placeholder="Search by city or ZIP"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {term && <p role="status" className="text-xs text-foreground-muted">{shown.length} of {areas.length} shown</p>}
            <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {shown.map(({ id: rowId, label, zipCodes, caption, actions }) => (
                <li key={rowId ?? label} className="flex items-center gap-2 px-3 py-2">
                  <div className="min-w-0 flex-1 break-words">
                    <span className="font-medium text-foreground">{label}</span>
                    {caption && <span className="ml-2 text-xs text-foreground-muted">{caption}</span>}
                    {zipCodes.length > 0 && !(zipCodes.length === 1 && label === zipCodes[0]) && (
                      <p className="text-xs tabular-nums text-foreground-muted">{zipCodes.join(', ')}</p>
                    )}
                  </div>
                  {actions}
                </li>
              ))}
              {!shown.length && <li className="p-3 text-xs text-foreground-muted">No matching areas. Try another city or ZIP.</li>}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
