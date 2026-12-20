'use client';

import type { ReactNode } from 'react';
import { Ban, Check, CheckCircle2, Clock, Shield, X } from 'lucide-react';
import { isNoRefereeValue, NO_REFEREE_DISPLAY_LABEL, NO_REFEREE_VALUE } from '@/lib/labels';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export function RefereeNameField({
  id,
  name = 'refereeName',
  value,
  savedValue,
  showStatusBadge = false,
  compact = false,
  hideHeader = false,
  onChange,
  suggestions = [],
  label = 'Nama Wasit yang Memimpin',
  helperText = 'Isi atau pilih nama wasit agar jam kerja wasit otomatis tercatat.',
  placeholder = 'Ketik atau pilih nama wasit (mis. Pak Budi)',
  actionSlot,
  className,
}: {
  id: string;
  name?: string;
  value: string;
  savedValue?: string | null;
  showStatusBadge?: boolean;
  compact?: boolean;
  hideHeader?: boolean;
  onChange: (next: string) => void;
  suggestions?: string[];
  label?: string;
  helperText?: string;
  placeholder?: string;
  actionSlot?: ReactNode;
  className?: string;
}) {
  const uniqueSuggestions = Array.from(
    new Map(
      suggestions
        .map((s) => s.trim().replace(/\s+/g, ' '))
        .filter((s) => Boolean(s) && !isNoRefereeValue(s))
        .map((s) => [s.toLowerCase(), s]),
    ).values(),
  ).slice(0, 10);

  const listId = `${id}-referee-list`;
  const trimmedValue = value.trim();
  const trimmedSaved = (savedValue ?? '').trim();
  const isNoReferee = isNoRefereeValue(trimmedValue);
  const isSavedNoReferee = isNoRefereeValue(trimmedSaved);
  const isSyncedWithSaved =
    Boolean(trimmedSaved) &&
    (isNoReferee && isSavedNoReferee ? true : trimmedValue === trimmedSaved);
  const hasUnsavedChange = isNoReferee ? !isSavedNoReferee : trimmedValue !== trimmedSaved;

  return (
    <div className={cn(compact ? 'space-y-2' : 'space-y-2.5', className)}>
      {hideHeader ? (
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <FieldLabel
            htmlFor={id}
            className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100"
          >
            <span className="inline-flex size-5 items-center justify-center rounded-md bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-sky-300">
              <Shield className="size-3.5" />
            </span>
            <span>{label}</span>
          </FieldLabel>

          {showStatusBadge ? (
            isSyncedWithSaved && isSavedNoReferee ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200">
                <Ban className="size-3" />
                Tercatat: {NO_REFEREE_VALUE}
              </span>
            ) : isSyncedWithSaved ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <CheckCircle2 className="size-3" />
                Tercatat: {trimmedSaved}
              </span>
            ) : hasUnsavedChange ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                <Clock className="size-3" />
                Belum disimpan
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                Belum ditetapkan
              </span>
            )
          ) : null}
        </div>
      )}

      <Field className="gap-0">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Input
              id={id}
              name={name}
              type="text"
              list={uniqueSuggestions.length > 0 ? listId : undefined}
              maxLength={100}
              autoComplete="off"
              placeholder={placeholder}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              className={cn(
                'border-slate-300 bg-white pr-8 font-medium text-slate-900 shadow-2xs focus-visible:border-blue-500 focus-visible:ring-blue-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100',
                compact ? 'h-9 rounded-lg text-xs sm:text-sm' : 'h-10 rounded-xl pr-9 text-sm',
              )}
            />
            {value.length > 0 ? (
              <button
                type="button"
                aria-label="Kosongkan nama wasit"
                onClick={() => onChange('')}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </div>
          {actionSlot ? <div className="shrink-0">{actionSlot}</div> : null}
        </div>
        {uniqueSuggestions.length > 0 ? (
          <datalist id={listId}>
            {uniqueSuggestions.map((refName) => (
              <option key={refName} value={refName} />
            ))}
          </datalist>
        ) : null}
      </Field>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          Pilih cepat:
        </span>
        <button
          type="button"
          aria-pressed={isNoReferee}
          onClick={() => onChange(isNoReferee ? '' : NO_REFEREE_VALUE)}
          className={cn(
            'inline-flex items-center gap-1 rounded-lg border font-semibold transition-all',
            compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-[11px]',
            isNoReferee
              ? 'border-slate-800 bg-slate-800 text-white shadow-2xs dark:border-slate-200 dark:bg-slate-200 dark:text-slate-900'
              : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200',
          )}
        >
          {isNoReferee ? <Check className="size-3" /> : <Ban className="size-3 text-slate-500" />}
          <span>{NO_REFEREE_DISPLAY_LABEL}</span>
        </button>
        {uniqueSuggestions.map((refName) => {
          const active = trimmedValue.toLowerCase() === refName.toLowerCase();
          return (
            <button
              key={refName}
              type="button"
              onClick={() => onChange(refName)}
              className={cn(
                'inline-flex items-center gap-1 rounded-lg border font-semibold transition-all',
                compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-[11px]',
                active
                  ? 'border-blue-600 bg-blue-600 text-white shadow-2xs'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200',
              )}
            >
              {active ? <Check className="size-3" /> : null}
              <span>{refName}</span>
            </button>
          );
        })}
      </div>

      {isNoReferee ? (
        <p className="text-[11px] leading-relaxed font-medium text-slate-700 dark:text-slate-300">
          Dipilih: <strong>{NO_REFEREE_DISPLAY_LABEL}</strong> — booking tetap diproses tanpa
          mencatat jam kerja wasit.
        </p>
      ) : helperText ? (
        <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          {helperText}
        </p>
      ) : null}
    </div>
  );
}
