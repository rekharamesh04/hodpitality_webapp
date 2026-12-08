'use client';

import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, CheckCircle2, Loader2, Phone, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VisitLinkError, clock12, longDate, visitLink, type OpenDay, type Visit } from '@/lib/visit-link';

type Step = 'details' | 'cancel' | 'change';

/**
 * Confirm, change or cancel one visit from a reminder. Opening the page only reads: mail scanners
 * open links by themselves, so every change needs a press, and cancelling needs two.
 */
export function VisitLink({ token }: { token: string }) {
  const [visit, setVisit] = useState<Visit | null>(null);
  const [step, setStep] = useState<Step>('details');
  const [days, setDays] = useState<OpenDay[] | null>(null);
  const [day, setDay] = useState('');
  const [time, setTime] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [invalid, setInvalid] = useState(false);

  const fail = useCallback((e: unknown) => {
    setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    if (e instanceof VisitLinkError && e.code === 'LINK_INVALID') setInvalid(true);
  }, []);

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      setVisit(await visitLink(token, 'view'));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }, [token, fail]);

  useEffect(() => { void load(); }, [load]);

  async function loadTimes() {
    const { days: open } = await visitLink<{ days: OpenDay[] }>(token, 'times');
    setDays(open);
    setDay((d) => (open.some((o) => o.date === d) ? d : open[0]?.date ?? ''));
    setTime('');
  }

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      fail(e);
      const code = e instanceof VisitLinkError ? e.code : '';
      // Show the truth again: new times after one was taken, the visit itself after the desk changed it.
      if (code === 'TIME_TAKEN') await loadTimes().catch(() => undefined);
      if (code === 'VISIT_CHANGED' || code === 'VISIT_CLOSED' || code === 'CALL_TO_CHANGE') {
        setStep('details');
        await visitLink(token, 'view').then(setVisit).catch(() => undefined);
      }
    } finally {
      setBusy(false);
    }
  }

  const answer = (action: 'confirm' | 'cancel') => run(async () => {
    setVisit(await visitLink(token, action));
    setStep('details');
  });
  const openChange = () => run(async () => { await loadTimes(); setStep('change'); });
  const saveChange = () => run(async () => {
    setVisit(await visitLink(token, 'change', { date: day, time }));
    setStep('details');
  });

  const active = visit?.state === 'open' || visit?.state === 'confirmed';
  const times = days?.find((d) => d.date === day)?.times ?? [];

  return (
    <main className="flex min-h-screen items-start justify-center bg-muted/40 px-4 py-10 text-foreground sm:items-center">
      <div className="w-full max-w-md space-y-5 rounded-xl border bg-background p-6 shadow-sm">
        {!visit ? (
          <div className="space-y-4 text-center" aria-live="polite">
            {busy ? (
              <><Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" aria-hidden="true" /><p>Loading…</p></>
            ) : (
              <>
                <h1 className="text-xl font-semibold">{invalid ? 'This link no longer works' : 'We could not open this page'}</h1>
                <p className="text-sm text-muted-foreground">
                  {invalid ? 'Use the newest reminder you received, or contact the office directly.' : error}
                </p>
                {!invalid && <Button onClick={() => void load()}>Try again</Button>}
              </>
            )}
          </div>
        ) : (
          <>
            <header className="space-y-1">
              <p className="text-sm text-muted-foreground">{visit.organisation}</p>
              <h1 className="text-2xl font-semibold tracking-tight">Your {visit.visit}</h1>
            </header>

            <div className="flex items-start gap-3 rounded-lg bg-muted/50 p-4">
              <CalendarDays className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <p className="font-medium">{longDate(visit.date)}</p>
                {visit.time && <p>{clock12(visit.time)}</p>}
              </div>
            </div>

            <div aria-live="polite" className="space-y-2 text-sm">
              {visit.state === 'confirmed' && step === 'details' && (
                <p className="flex items-center gap-2 font-medium text-green-700 dark:text-green-400">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Confirmed. See you then!
                </p>
              )}
              {visit.state === 'cancelled' && (
                <p className="flex items-center gap-2 font-medium">
                  <XCircle className="h-4 w-4 text-destructive" aria-hidden="true" /> This {visit.visit} is cancelled.
                </p>
              )}
              {visit.state === 'past' && <p>This {visit.visit} can no longer be changed here.</p>}
              {error && <p role="alert" className="text-destructive">{error}</p>}
            </div>

            {active && step === 'details' && (
              <div className="space-y-2">
                {visit.state === 'open' && (
                  <Button className="h-11 w-full" disabled={busy} onClick={() => void answer('confirm')}>Yes, I will be there</Button>
                )}
                {visit.canChange && (
                  <Button className="h-11 w-full" variant="outline" disabled={busy} onClick={() => void openChange()}>
                    Change the day or time
                  </Button>
                )}
                <Button className="h-11 w-full text-destructive" variant="ghost" disabled={busy}
                  onClick={() => { setError(''); setStep('cancel'); }}>
                  Cancel this {visit.visit}
                </Button>
                {!visit.canChange && <p className="text-center text-xs text-muted-foreground">To change the time, please call.</p>}
              </div>
            )}

            {active && step === 'cancel' && (
              <div className="space-y-2">
                <p className="text-sm font-medium">Cancel this {visit.visit}? Your time will be given to someone else.</p>
                <Button className="h-11 w-full" variant="destructive" disabled={busy} onClick={() => void answer('cancel')}>Yes, cancel it</Button>
                <Button className="h-11 w-full" variant="outline" disabled={busy} onClick={() => setStep('details')}>No, keep it</Button>
              </div>
            )}

            {active && step === 'change' && (
              <div className="space-y-3">
                {!days?.length ? (
                  <p className="text-sm">There are no open times in the next 3 weeks. Please call to change it.</p>
                ) : (
                  <>
                    <label className="block space-y-1 text-sm font-medium">
                      <span>Day</span>
                      <select className="h-11 w-full rounded-md border bg-background px-3 text-base font-normal" value={day} disabled={busy}
                        onChange={(e) => { setDay(e.target.value); setTime(''); }}>
                        {days.map((d) => <option key={d.date} value={d.date}>{longDate(d.date)}</option>)}
                      </select>
                    </label>
                    <div role="group" aria-label="Time" className="grid max-h-60 grid-cols-3 gap-2 overflow-y-auto">
                      {times.map((t) => (
                        <Button key={t} variant={t === time ? 'default' : 'outline'} aria-pressed={t === time} disabled={busy}
                          onClick={() => setTime(t)}>
                          {clock12(t)}
                        </Button>
                      ))}
                    </div>
                    <Button className="h-11 w-full" disabled={busy || !time} onClick={() => void saveChange()}>
                      {time ? `Move to ${longDate(day)}, ${clock12(time)}` : 'Choose a time'}
                    </Button>
                  </>
                )}
                <Button className="h-11 w-full" variant="ghost" disabled={busy} onClick={() => { setError(''); setStep('details'); }}>Back</Button>
              </div>
            )}

            {visit.phone && (
              <p className="border-t pt-4 text-center text-sm text-muted-foreground">
                Questions? <a className="inline-flex items-center gap-1 font-medium text-primary hover:underline" href={`tel:${visit.phone.replace(/[^+\d]/g, '')}`}>
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />{visit.phone}
                </a>
              </p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
