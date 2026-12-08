'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle, ClipboardCopy, FileText, Loader2, Mic, Receipt, Sparkles, Square, Trash2, X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAiNotes, useDiscardAiNote, useMarkAiNoteUsed, useRecordAiNote, useSuggestCodes } from '@/hooks/useAiNotes';
import {
  DEFAULT_MAX_SECONDS, SHORT_RECORDING_SECONDS, SECTION_LINE_IS_HEADING, clock, confidencePct, isLowConfidence,
  noteToText, sectionTitle, type AiCode, type AiNote,
} from '@/lib/ai-notes';
import { PcmRecorder } from '@/lib/pcm-recorder';
import { popup } from '@/lib/popup';
import { cn } from '@/lib/utils';

/**
 * AI notes in the Consultation room (Amazon Connect Health).
 *
 * Record the consultation → the AI writes a draft note, a summary for the patient and (where
 * switched on) billing codes → the doctor reads it and either puts it into the consultation notes or discards it.
 * Nothing reaches the visit record without the doctor pressing "Use this note".
 *
 * Renders nothing unless the API says this organisation has AI notes and this login may use them.
 */
export function AiNotesPanel({
  appointmentId, notes, onUseNote,
}: { appointmentId: string; notes: string; onUseNote: (text: string) => void }) {
  const { data } = useAiNotes(appointmentId);
  const record = useRecordAiNote();
  const markUsed = useMarkAiNoteUsed();
  const discard = useDiscardAiNote();
  const suggest = useSuggestCodes();

  const [template, setTemplate] = useState('PHYSICAL_SOAP');
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [meter, setMeter] = useState(0);
  const recorder = useRef<PcmRecorder | null>(null);
  const maxSeconds = data?.maxSeconds ?? DEFAULT_MAX_SECONDS;

  // Leaving the page mid-recording must release the microphone.
  useEffect(() => () => recorder.current?.cancel(), []);

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => {
      const r = recorder.current;
      if (!r) return;
      setSeconds(r.seconds);
      setMeter(r.level);
      if (r.seconds >= maxSeconds) void stop();
    }, 250);
    return () => clearInterval(timer);
    // stop() only reads refs and stable mutation functions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording, maxSeconds]);

  async function start() {
    const r = new PcmRecorder();
    try {
      await r.start();
    } catch (err: any) {
      r.cancel();
      popup.error('Could not use the microphone', {
        description: err?.name === 'NotAllowedError'
          ? 'Allow microphone access for this site in the browser, then try again.'
          : String(err?.message ?? err),
      });
      return;
    }
    recorder.current = r;
    setSeconds(0);
    setRecording(true);
  }

  async function stop() {
    const r = recorder.current;
    if (!r) return;
    recorder.current = null;
    const length = r.seconds;
    setRecording(false);
    const audio = await r.stop();
    if (length < 2) {
      popup.warning('Nothing recorded', { description: 'The recording was too short to use.' });
      return;
    }
    record.mutate({ appointmentId, template, audio });
  }

  function cancel() {
    recorder.current?.cancel();
    recorder.current = null;
    setRecording(false);
  }

  function applyNote(n: AiNote) {
    onUseNote(noteToText(n.note));
    markUsed.mutate({ id: n.id, appointmentId });
    popup.success('Draft added to the consultation notes', { description: 'Read it through and edit anything the AI got wrong.' });
  }

  if (!data?.enabled) return null;

  const busy = record.isPending;
  const notesList = data.data ?? [];

  return (
    <section className="space-y-3 rounded-lg border border-violet-200 bg-violet-50/40 p-3 dark:border-violet-900 dark:bg-violet-950/10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <Sparkles className="h-4 w-4 text-violet-600" aria-hidden="true" /> AI notes
          {data.testOnly !== false && (
            <Badge variant="warning" className="text-[10px]">Test · made-up patients only</Badge>
          )}
        </p>
        {!recording && (
          <Select value={template} onValueChange={setTemplate} disabled={busy}>
            <SelectTrigger className="h-8 w-[190px] text-xs" aria-label="Note style">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(data.templates ?? [{ value: 'PHYSICAL_SOAP', label: 'SOAP note' }]).map((t) => (
                <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {recording ? (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-red-200 bg-background p-3 dark:border-red-900">
          <span className="relative flex h-3 w-3" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-red-600" />
          </span>
          <span className="text-sm font-medium tabular-nums" aria-live="polite">
            Recording {clock(seconds)} <span className="text-muted-foreground">/ {clock(maxSeconds)}</span>
          </span>
          <div className="h-2 w-24 overflow-hidden rounded-full bg-muted" role="meter" aria-label="Microphone level"
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(meter * 100)}>
            <div className="h-full bg-green-500 transition-[width] duration-200" style={{ width: `${Math.round(meter * 100)}%` }} />
          </div>
          <div className="ml-auto flex gap-2">
            <Button size="sm" variant="ghost" onClick={cancel}><X className="mr-1 h-4 w-4" /> Cancel</Button>
            <Button size="sm" onClick={() => void stop()}><Square className="mr-1 h-4 w-4" /> Stop &amp; write note</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" onClick={() => void start()} loading={busy}>
            <Mic className="mr-2 h-4 w-4" /> {busy ? 'Sending…' : 'Record consultation'}
          </Button>
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">
            Tell the patient you are recording. The audio is deleted once the draft is written, and nothing is added
            to the notes until you choose to.
          </p>
        </div>
      )}

      {notesList.map((n) => (
        <DraftCard
          key={n.id}
          note={n}
          onUse={() => applyNote(n)}
          onDiscard={() => discard.mutate({ id: n.id, appointmentId })}
          discarding={discard.isPending && discard.variables?.id === n.id}
        />
      ))}

      {data.codesEnabled !== false && <div className="space-y-2 border-t border-violet-200 pt-3 dark:border-violet-900">
        <Button
          size="sm"
          variant="outline"
          loading={suggest.isPending}
          disabled={notes.trim().length < 20}
          onClick={() => suggest.mutate({ appointmentId, text: notes })}
        >
          <Receipt className="mr-2 h-4 w-4" /> Suggest billing codes from my notes
        </Button>
        {notes.trim().length < 20 && !suggest.data && (
          <p className="text-xs text-muted-foreground">Write a few lines of notes first.</p>
        )}
        {suggest.data?.status === 'failed' && <p className="text-xs text-destructive">{suggest.data.error}</p>}
        {suggest.data?.status === 'ready' && <CodeList codes={suggest.data.codes ?? []} />}
      </div>}
    </section>
  );
}

function DraftCard({
  note: n, onUse, onDiscard, discarding,
}: { note: AiNote; onUse: () => void; onDiscard: () => void; discarding: boolean }) {
  const [showSummary, setShowSummary] = useState(false);

  if (n.status === 'recording' || n.status === 'processing') {
    return (
      <div className="flex items-center gap-3 rounded-md border bg-background p-3 text-sm" aria-live="polite">
        <Loader2 className="h-4 w-4 animate-spin text-violet-600" aria-hidden="true" />
        <span>Writing the note… usually under a minute.</span>
      </div>
    );
  }

  if (n.status === 'failed') {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-destructive/40 bg-background p-3 text-sm">
        <AlertTriangle className="h-4 w-4 text-destructive" aria-hidden="true" />
        <span className="min-w-0 flex-1">{n.error || 'The AI could not write this note.'}</span>
        <Button size="sm" variant="ghost" onClick={onDiscard} loading={discarding}>
          <Trash2 className="mr-1 h-4 w-4" /> Remove
        </Button>
      </div>
    );
  }

  const used = n.status === 'used';
  return (
    <div className={cn('space-y-3 rounded-md border bg-background p-3', used && 'opacity-80')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <FileText className="h-4 w-4 text-violet-600" aria-hidden="true" />
          AI draft {used ? '· added to notes' : '· needs your review'}
          {n.audioSeconds ? <span className="font-normal text-muted-foreground">({clock(n.audioSeconds)} recorded)</span> : null}
        </p>
        <div className="flex gap-2">
          {!used && (
            <Button size="sm" onClick={onUse}>
              <ClipboardCopy className="mr-1 h-4 w-4" /> Use this note
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={onDiscard} loading={discarding} aria-label="Discard AI draft">
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {(n.warnings ?? []).map((w) => (
        <p key={w} className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-400">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> {w}
        </p>
      ))}
      {(n.audioSeconds ?? 0) > 0 && (n.audioSeconds ?? 0) < SHORT_RECORDING_SECONDS && !(n.warnings ?? []).length && (
        <p className="text-xs text-amber-700 dark:text-amber-400">Very short recording: the draft may be incomplete.</p>
      )}

      {!used && (
        <div className="space-y-2 text-sm">
          {(n.note ?? []).length === 0 ? (
            <p className="text-muted-foreground">The AI found nothing to write from this recording.</p>
          ) : (n.note ?? []).map((s) => (
            <div key={s.section}>
              <p className="text-xs font-semibold uppercase tracking-wide text-violet-700 dark:text-violet-400">{sectionTitle(s.section)}</p>
              {s.lines.map((line, i) => (
                SECTION_LINE_IS_HEADING(line)
                  ? <p key={i} className="mt-1 text-xs font-medium text-muted-foreground">{sectionTitle(line)}</p>
                  : <p key={i} className="whitespace-pre-wrap">{line}</p>
              ))}
            </div>
          ))}
        </div>
      )}

      {(n.codes ?? []).length > 0 && <CodeList codes={n.codes ?? []} />}

      {(n.summary ?? []).length > 0 && (
        <div className="rounded-md bg-muted/50 p-2">
          <button type="button" className="text-xs font-medium text-primary underline-offset-2 hover:underline"
            onClick={() => setShowSummary((v) => !v)} aria-expanded={showSummary}>
            {showSummary ? 'Hide' : 'Show'} the summary for the patient
          </button>
          {showSummary && (
            <div className="mt-2 space-y-1 text-sm">
              {(n.summary ?? []).map((line, i) => <p key={i}>{line}</p>)}
              <Button size="sm" variant="outline" className="mt-1" onClick={() => {
                void navigator.clipboard?.writeText((n.summary ?? []).join('\n'))
                  .then(() => popup.success('Summary copied'))
                  .catch(() => popup.error('Could not copy'));
              }}>
                <ClipboardCopy className="mr-1 h-4 w-4" /> Copy summary
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CodeList({ codes }: { codes: AiCode[] }) {
  if (!codes.length) return <p className="text-xs text-muted-foreground">No billing codes suggested.</p>;
  return (
    <div className="space-y-1">
      <p className="text-xs font-semibold text-muted-foreground">Suggested billing codes — check before billing</p>
      <ul className="flex flex-wrap gap-1.5">
        {codes.map((c) => (
          <li key={`${c.system}-${c.code}`} title={[c.description, ...c.evidence.map((e) => `“${e}”`)].join('\n')}
            className={cn('rounded-md border px-2 py-1 text-xs',
              isLowConfidence(c) ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-300' : 'bg-background')}>
            <span className="font-semibold">{c.system === 'ICD10' ? 'ICD-10' : c.system} {c.code}</span>
            <span className="text-muted-foreground"> · {confidencePct(c)}%{isLowConfidence(c) ? ' · a guess' : ''}</span>
            <span className="block max-w-[260px] truncate text-muted-foreground">{c.description}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
