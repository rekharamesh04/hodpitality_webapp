'use client';

import { useState } from 'react';
import { BadgeCheck, CheckCircle2, ExternalLink, IdCard, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VerifyIdDialog } from './VerifyIdDialog';
import { formatPlainDate } from '@/constants/intake';
import { usePersonIntake, useVerifyId } from '@/hooks/useIntake';
import { cn } from '@/lib/utils';
import type { IdBarcodeCheck } from '@/services/intake.service';

/** Everything the barcode says lines up with the record: staff may confirm it with one click. */
export function readMatches(read: IdBarcodeCheck): boolean {
  return read.nameMatches && read.birthDateMatches !== false;
}

function Check({ ok, children }: { ok: boolean | null; children: React.ReactNode }) {
  const Icon = ok === false ? XCircle : CheckCircle2;
  return (
    <span className={cn(
      'inline-flex items-center gap-1 text-xs font-medium',
      ok === true && 'text-emerald-700 dark:text-emerald-400',
      ok === false && 'text-red-700 dark:text-red-400',
      ok === null && 'text-muted-foreground',
    )}>
      {ok !== null && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
      {children}
    </span>
  );
}

/**
 * What the kiosk read from the barcode on the back of the ID, for staff: the ID's details, and whether
 * the card's name and birth date match the record. The card's own name and birth date were never kept.
 */
export function IdReadSummary({ read }: { read: IdBarcodeCheck }) {
  return (
    <div className="space-y-1 rounded-md border bg-muted/40 p-2">
      <p className="text-xs text-muted-foreground">
        Read from the barcode:{' '}
        <span className="text-foreground">
          {[read.idTypeLabel, read.issuer, read.idLast4 ? `ending ${read.idLast4}` : '', `expires ${formatPlainDate(read.expiresOn)}`]
            .filter(Boolean).join(' · ')}
        </span>
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        <Check ok={read.nameMatches}>{read.nameMatches ? 'Name matches the record' : 'Name does not match the record'}</Check>
        <Check ok={read.birthDateMatches}>
          {read.birthDateMatches === true ? 'Birth date matches'
            : read.birthDateMatches === false ? 'Birth date does not match'
              : 'No birth date to compare'}
        </Check>
      </div>
    </div>
  );
}

/**
 * The ID check on a visit, for the desk (the OPD queue): the photo to compare with the person, what the
 * barcode said, and Confirm — without opening the patient's record. Nothing when the ID is verified.
 */
export function IdCheckPanel({ personId, personName, onOpenRecord }: {
  personId: string;
  personName: string;
  onOpenRecord: () => void;
}) {
  const { data } = usePersonIntake('guest', personId);
  const verify = useVerifyId('guest', personId);
  const [checking, setChecking] = useState(false);
  if (!data || !data.settings.available) return null;
  const id = data.id;
  if (id.status === 'verified' || (id.status === 'missing' && !data.settings.requireId)) return null;

  const front = id.documents.find((d) => d.side === 'front' && d.url && d.contentType?.startsWith('image/'));
  const read = id.status === 'pending' ? id.read : undefined;

  return (
    <div className="rounded-lg border p-3">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <IdCard className="h-4 w-4 text-primary" aria-hidden="true" /> ID check
      </p>
      {id.status === 'missing' && <p className="mt-1 text-sm text-muted-foreground">No ID on file yet.</p>}
      {id.status === 'expired' && (
        <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">The ID on file has expired. Ask for a valid photo ID.</p>
      )}
      {id.status === 'pending' && (
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          {front && (
            <a href={front.url} target="_blank" rel="noopener noreferrer" className="block shrink-0 overflow-hidden rounded-md border bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link */}
              <img src={front.url} alt="Front of the ID" className="h-28 w-44 object-contain" />
            </a>
          )}
          <div className="min-w-0 flex-1 space-y-2">
            <p className="text-sm text-muted-foreground">
              {front
                ? <>Compare the photo with {personName || 'the patient'}{read ? '.' : ', then check the details.'}</>
                : <>Read from the ID&rsquo;s barcode, no photo taken. Look at the card {personName || 'the patient'} is holding.</>}
            </p>
            {read && <IdReadSummary read={read} />}
            <div className="flex flex-wrap gap-2">
              {read && readMatches(read) ? (
                <>
                  <Button size="sm" loading={verify.isPending} onClick={() => verify.mutate({ fromRead: true })}>
                    <BadgeCheck className="mr-2 h-4 w-4" /> Confirm ID
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setChecking(true)} disabled={verify.isPending}>Check details</Button>
                </>
              ) : (
                <Button size="sm" onClick={() => setChecking(true)}>
                  <BadgeCheck className="mr-2 h-4 w-4" /> Verify ID
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
      {id.status !== 'pending' && (
        <Button size="sm" variant="outline" className="mt-2" onClick={onOpenRecord}>
          <ExternalLink className="mr-2 h-4 w-4" /> Open record
        </Button>
      )}
      <VerifyIdDialog
        open={checking}
        onOpenChange={setChecking}
        personName={personName}
        documents={id.documents}
        initialType={id.idType ?? read?.idType}
        initialExpiry={id.expiresOn ?? read?.expiresOn}
        initialLast4={id.idLast4 ?? read?.idLast4}
        isSubmitting={verify.isPending}
        onSubmit={(input) => verify.mutate(input, { onSuccess: () => setChecking(false) })}
      />
    </div>
  );
}
