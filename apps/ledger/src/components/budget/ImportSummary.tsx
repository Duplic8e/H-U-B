import React, { useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { useTriageStore } from '../../store/useTriageStore';
import { captureTriageUndo } from '../../utils/budget/triageUndo';
import { Sheet } from '../ui/Sheet';

type Part = 'skipped' | 'excluded';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const decisionLabel = (d: string) => (d === 'ignored' ? 'Ignored' : d === 'pending' ? 'Awaiting review' : d === 'duplicate' ? 'Matched to an existing charge' : 'Accepted');

// What the last import did, on one line: only the outcomes that happened. Skipped
// and excluded open a sheet with the detail.
export const ImportSummary: React.FC<{ onViewExcluded?: () => void }> = ({ onViewExcluded }) => {
  const report = useTriageStore((s) => s.lastImport);
  const records = useTriageStore((s) => s.importRecords);
  const sources = useTriageStore((s) => s.importSources);
  const restore = useTriageStore((s) => s.restoreImportRecord);
  const [limit, setLimit] = useState(50);
  const [sheet, setSheet] = useState<Part | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  if (!report) return null;

  const skipped = report.skippedIds.map((id) => records[id]).filter(Boolean);
  const excludedIds = report.excludedIds ?? [];
  const excluded = excludedIds.map((id) => records[id]).filter(Boolean);
  const review = report.addedIds.filter((id) => !excludedIds.includes(id)).length - (report.autoAddedIds?.length ?? 0);
  const changed = report.changedDays;
  const restoreWithUndo = (id: string) => {
    const offer = captureTriageUndo({ pendingIds: [id], recordIds: [id] });
    restore(id);
    offer('Restored 1 transaction to review');
  };
  const closeSheet = () => { setSheet(null); setInfoOpen(false); };

  const item = (record: (typeof skipped)[number], index: number, action?: React.ReactNode) => (
    <li key={`${record.id}:${index}`} className="flex items-center justify-between gap-2 border-t border-border py-2 first:border-t-0">
      <div className="min-w-0 break-words flex-1">
        <p className="text-[14px]">{record.original.description} · ${record.original.amount.toFixed(2)}</p>
        <p className="text-[12px] text-text-secondary">{sources[record.sourceId]?.name} · {record.original.date} · {decisionLabel(record.decision)}</p>
      </div>
      {action}
    </li>
  );

  const parts = [
    { n: review, label: 'new' },
    { n: report.autoAddedIds?.length ?? 0, label: 'filed automatically' },
    { n: skipped.length, label: 'skipped', opens: 'skipped' as const },
    { n: excludedIds.length, label: 'excluded', opens: 'excluded' as const },
  ].filter((part) => part.n > 0);

  return (
    <>
      <div data-testid="import-summary" className="themed-card pl-4 flex items-center text-[14px]">
        <p role="status" aria-live="polite" className="flex-1 min-w-0 text-text-secondary">
          Last import:{' '}
          {parts.length === 0 && 'nothing new'}
          {parts.map(({ n, label, opens }, i) => (
            <React.Fragment key={label}>
              {i > 0 && ' · '}
              {opens
                ? <button type="button" onClick={() => setSheet(opens)} className="min-h-11 text-accent whitespace-nowrap">{n} {label}</button>
                : <span className="whitespace-nowrap">{n} {label}</span>}
            </React.Fragment>
          ))}
        </p>
        <button type="button" aria-label="Dismiss import summary" onClick={() => useTriageStore.setState({ lastImport: null })} className="shrink-0 h-11 w-11 flex items-center justify-center text-text-secondary">
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <Sheet open={!!sheet} onClose={closeSheet} ariaLabel={sheet === 'excluded' ? 'Excluded' : 'Skipped'}>
        {sheet === 'skipped' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center min-h-8">
              <p className="text-[16px] font-semibold">Skipped ({skipped.length})</p>
              {changed.length > 0 && (
                <button aria-label="What does this mean?" aria-expanded={infoOpen} onClick={() => setInfoOpen(!infoOpen)} className="h-11 w-11 shrink-0 flex items-center justify-center text-accent">
                  <span className="h-[22px] w-[22px] rounded-full border border-accent flex items-center justify-center text-[13px] italic font-bold font-serif">i</span>
                </button>
              )}
            </div>
            <div className="max-h-[60vh] overflow-y-auto flex flex-col gap-2">
              {infoOpen && (
                <div className="rounded-lg bg-bg-primary/60 p-3 flex flex-col gap-2 text-[13px] text-text-secondary">
                  {changed.map((day) => (
                    <p key={`${day.sourceId}:${day.date}`}>
                      Your earlier import of {sources[day.sourceId]?.name} included {plural(day.missingCount, 'charge')} dated {day.date} that this file does not have.
                    </p>
                  ))}
                  <p>Banks sometimes drop or change pending charges between downloads. Nothing was deleted from your transactions.</p>
                </div>
              )}
              <ul>
                {skipped.slice(0, limit).map((record, index) => item(record, index, record.decision === 'ignored' && (
                  <button onClick={() => restoreWithUndo(record.id)} className="min-h-11 px-3 shrink-0 text-[13px] text-accent border border-border rounded-lg">Review again</button>
                )))}
              </ul>
              {skipped.length > limit && <button onClick={() => setLimit(limit + 50)} className="min-h-11 text-[13px] text-accent">Show 50 more</button>}
            </div>
          </div>
        )}
        {sheet === 'excluded' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between min-h-8">
              <p className="text-[16px] font-semibold">Excluded ({excludedIds.length})</p>
              {onViewExcluded && (
                <button aria-label="Manage Excluded Imports" onClick={() => { closeSheet(); onViewExcluded(); }} className="min-h-11 pl-3 text-[13px] text-accent flex items-center gap-0.5">
                  Manage <ChevronRight size={14} aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="max-h-[60vh] overflow-y-auto">
              <ul>{excluded.map((record, index) => item(record, index))}</ul>
            </div>
          </div>
        )}
      </Sheet>
    </>
  );
};
