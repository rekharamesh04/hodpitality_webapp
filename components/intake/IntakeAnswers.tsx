'use client';

import { AlertOctagon } from 'lucide-react';
import { REASON_QUESTION, YES_NO_QUESTIONS, urgentLabel } from '@/constants/intake';
import { formatDate } from '@/lib/utils';
import type { QuestionnaireRecord } from '@/services/intake.service';

/** Short labels for the answers list; the questions themselves are long. */
const SHORT_LABEL: Record<string, string> = {
  symptoms: 'Symptoms',
  conditions: 'Medical conditions',
  medications: 'Medications',
  allergies: 'Allergies',
};

/** When it was answered and where: "Today, 10:42 · at the kiosk". */
export function answeredWhen(record: Pick<QuestionnaireRecord, 'createdAt' | 'source' | 'recordedBy'>): string {
  const when = record.createdAt ? new Date(record.createdAt) : null;
  const valid = when && !Number.isNaN(when.getTime());
  const isToday = valid && when!.toDateString() === new Date().toDateString();
  const time = valid ? when!.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '';
  const day = !valid ? '' : isToday ? `Today, ${time}` : `${formatDate(record.createdAt!)} ${time}`;
  const where = record.source === 'kiosk' ? 'at the kiosk' : record.recordedBy ? `at the desk (${record.recordedBy})` : 'at the desk';
  return [day, where].filter(Boolean).join(' · ');
}

/** The urgent symptoms a patient reported, in red: they need someone to look now. */
export function UrgentSymptoms({ urgent }: { urgent?: string[] }) {
  if (!urgent?.length) return null;
  return (
    <div className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 p-2.5 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300" role="alert">
      <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div>
        <p className="font-semibold">Urgent symptoms reported</p>
        <p>{urgent.map(urgentLabel).join(' · ')}</p>
      </div>
    </div>
  );
}

/** One questionnaire, as the patient answered it. */
export function IntakeAnswers({ record, showWhen = true }: { record: QuestionnaireRecord; showWhen?: boolean }) {
  return (
    <div className="space-y-2.5 text-sm">
      {showWhen && <p className="text-xs text-muted-foreground">Answered {answeredWhen(record)}</p>}
      <UrgentSymptoms urgent={record.urgent} />
      {record.complete === false && (
        <p className="text-xs text-muted-foreground">
          Sent straight to the desk because of an urgent symptom — the other questions were not asked.
        </p>
      )}
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{REASON_QUESTION.replace(' today?', '')}</p>
        <p className="whitespace-pre-wrap break-words">{record.reason || <span className="text-muted-foreground">Not asked</span>}</p>
      </div>
      <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
        {YES_NO_QUESTIONS.map((q) => {
          const answer = record[q.key];
          return (
            <div key={q.key} className="min-w-0">
              <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{SHORT_LABEL[q.key]}</dt>
              <dd className="whitespace-pre-wrap break-words">
                {!answer
                  ? <span className="text-muted-foreground">Not asked</span>
                  : answer.has ? answer.details : <span className="text-muted-foreground">None reported</span>}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
