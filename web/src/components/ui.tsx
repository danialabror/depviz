import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { SEVERITY_META } from '../lib/graphIndex';
import type { Severity } from '../types';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export function Button({ active, variant = 'ghost', className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; variant?: 'ghost' | 'primary' | 'outline' }) {
  return (
    <button
      {...props}
      className={cx(
        'inline-flex items-center gap-1.5 rounded-md text-[13px] font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-accent',
        variant === 'primary' && 'bg-accent text-accent-ink px-3 h-8 hover:brightness-110',
        variant === 'outline' && 'border border-line bg-panel px-2.5 h-8 hover:bg-panel-2',
        variant === 'ghost' && 'px-2 h-7 hover:bg-panel-2 text-ink-2',
        active && 'bg-accent-soft text-ink',
        className,
      )}
    />
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; title?: string }[] }) {
  return (
    <div className="inline-flex rounded-md border border-line bg-panel-2 p-0.5" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          title={o.title}
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'inline-flex items-center gap-1.5 rounded px-2.5 h-7 text-[13px] font-medium transition-colors',
            value === o.value ? 'bg-panel text-ink shadow-sm' : 'text-ink-3 hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  const meta = SEVERITY_META[severity];
  return (
    <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide" style={{ color: meta.color, background: meta.color + '1a' }}>
      <span className="size-1.5 rounded-full" style={{ background: meta.color }} />
      {meta.label}
    </span>
  );
}

export function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center rounded bg-panel-2 border border-line px-1.5 py-0.5 text-[11px] text-ink-2', className)}>{children}</span>;
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-4 pt-4 pb-2">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">{children}</h3>
      {right}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-panel-2 px-1.5 py-0.5 font-mono text-[10px] text-ink-3">{children}</kbd>;
}
