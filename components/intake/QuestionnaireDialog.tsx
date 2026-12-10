'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import {
  DETAILS_MAX, REASON_MAX, REASON_QUESTION, URGENT_SYMPTOMS, YES_NO_QUESTIONS, emptyDraft, toAnswers,
  type QuestionnaireAnswers, type QuestionnaireDraft, type UrgentSymptom,
} from '@/constants/intake';

/**
 * The check-in questionnaire at the desk: staff ask, or hand the screen to the patient. Saved
 * answers join the patient's visit today, when they have one, so the doctor sees them.
 */
export function QuestionnaireDialog({
  open, onOpenChange, personName, isSubmitting, onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  personName: string;
  isSubmitting?: boolean;
  onSubmit: (answers: QuestionnaireAnswers) => void;
}) {
  const [draft, setDraft] = useState<QuestionnaireDraft>(emptyDraft);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (open) { setDraft(emptyDraft()); setProblem(null); }
  }, [open]);

  function toggleUrgent(value: UrgentSymptom, on: boolean) {
    setDraft((d) => ({ ...d, urgent: on ? [...d.urgent, value] : d.urgent.filter((u) => u !== value) }));
  }

  function submit() {
    const { answers, problem: p } = toAnswers(draft);
    if (!answers) { setProblem(p ?? 'Please complete the questionnaire.'); return; }
    setProblem(null);
    onSubmit(answers);
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !isSubmitting && onOpenChange(v)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[620px]">
        <DialogHeader>
          <DialogTitle>Medical questionnaire</DialogTitle>
          <DialogDescription>
            For {personName || 'this patient'}&rsquo;s visit today. The doctor sees the answers in the consultation room.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="q-reason">{REASON_QUESTION}</Label>
            <Textarea id="q-reason" rows={2} maxLength={REASON_MAX} value={draft.reason}
              onChange={(e) => setDraft((d) => ({ ...d, reason: e.target.value }))} disabled={isSubmitting} />
          </div>

          <fieldset className="space-y-2 rounded-lg border border-red-200 p-3 dark:border-red-900">
            <legend className="px-1 text-sm font-medium">Any of these right now? <span className="font-normal text-muted-foreground">(tick all that apply)</span></legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {URGENT_SYMPTOMS.map((u) => (
                <label key={u.value} className="flex cursor-pointer items-start gap-2 text-sm">
                  <Checkbox checked={draft.urgent.includes(u.value)} onCheckedChange={(v) => toggleUrgent(u.value, v === true)}
                    disabled={isSubmitting} className="mt-0.5" />
                  {u.label}
                </label>
              ))}
            </div>
          </fieldset>

          {YES_NO_QUESTIONS.map((q) => {
            const answer = draft.answers[q.key];
            const set = (patch: Partial<typeof answer>) =>
              setDraft((d) => ({ ...d, answers: { ...d.answers, [q.key]: { ...d.answers[q.key], ...patch } } }));
            return (
              <div key={q.key} className="space-y-2">
                <Label id={`q-${q.key}-label`}>{q.question}</Label>
                <RadioGroup
                  aria-labelledby={`q-${q.key}-label`}
                  className="flex gap-6"
                  value={answer.has === null ? '' : answer.has ? 'yes' : 'no'}
                  onValueChange={(v) => set({ has: v === 'yes' })}
                  disabled={isSubmitting}
                >
                  <label className="flex cursor-pointer items-center gap-2 text-sm"><RadioGroupItem value="yes" /> Yes</label>
                  <label className="flex cursor-pointer items-center gap-2 text-sm"><RadioGroupItem value="no" /> No</label>
                </RadioGroup>
                {answer.has && (
                  <Textarea rows={2} maxLength={DETAILS_MAX} aria-label={q.detailsLabel} placeholder={q.placeholder}
                    value={answer.details} onChange={(e) => set({ details: e.target.value })} disabled={isSubmitting} />
                )}
              </div>
            );
          })}
        </div>

        {problem && <p className="text-sm text-destructive" role="alert">{problem}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>Cancel</Button>
          <Button onClick={submit} loading={isSubmitting}>Save answers</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
