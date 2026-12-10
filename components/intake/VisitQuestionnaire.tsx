'use client';

import { ClipboardList } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { IntakeAnswers, UrgentSymptoms, answeredWhen } from './IntakeAnswers';
import { usePersonIntake } from '@/hooks/useIntake';
import type { Appointment } from '@/types';
import type { QuestionnaireRecord } from '@/services/intake.service';

function isToday(iso?: string): boolean {
  if (!iso) return false;
  const when = new Date(iso);
  return !Number.isNaN(when.getTime()) && when.toDateString() === new Date().toDateString();
}

/**
 * The questionnaire the patient answered for this visit, on the doctor's screen.
 *
 * The visit carries the id of the answers given at check-in; those are shown. Answers given today
 * without a visit to link to (at the desk before the visit was booked) count as this visit's too.
 * Older answers are still worth a look, so they are shown marked as from an earlier visit.
 */
export function VisitQuestionnaire({ appointment: a }: { appointment: Appointment }) {
  const personId = a.customerId || a.guestId || '';
  const { data, isLoading, isError, refetch } = usePersonIntake('guest', personId);

  // Not an organisation that asks the questionnaire, and nothing was ever answered.
  if (data && !data.settings.available && !data.questionnaire.latest) return null;
  if (!personId) return null;

  const latest = data?.questionnaire.latest ?? null;
  const history = data?.questionnaire.history ?? [];
  const visitId = a.intake?.id;
  const linked: QuestionnaireRecord | undefined = visitId
    ? [latest, ...history].find((r): r is QuestionnaireRecord => !!r && r.id === visitId)
    : undefined;
  const record = linked ?? latest;
  const forThisVisit = !!linked || isToday(latest?.createdAt);

  return (
    <section className="rounded-lg border p-3" aria-label="Patient questionnaire">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <ClipboardList className="h-4 w-4 text-primary" aria-hidden="true" /> Patient questionnaire
      </p>
      <div className="mt-2">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading the answers…</p>
        ) : isError ? (
          <div className="space-y-2">
            {/* The visit's own summary still says what matters most. */}
            <UrgentSymptoms urgent={a.intake?.urgent} />
            <p className="text-sm text-muted-foreground">
              Couldn&apos;t load the answers.{' '}
              <Button variant="link" size="sm" className="h-auto p-0" onClick={() => refetch()}>Try again</Button>
            </p>
          </div>
        ) : !record ? (
          <p className="text-sm text-muted-foreground">Not answered yet — ask what brings them in today.</p>
        ) : forThisVisit ? (
          <IntakeAnswers record={record} />
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-amber-800 dark:text-amber-400">
              Not answered for this visit. These answers are from an earlier one ({answeredWhen(record)}) — check what has changed.
            </p>
            <IntakeAnswers record={record} showWhen={false} />
          </div>
        )}
      </div>
    </section>
  );
}
