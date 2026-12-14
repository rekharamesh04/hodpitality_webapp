'use client';

import { useState } from 'react';
import {
  BadgeCheck, Camera, ClipboardList, CreditCard, ExternalLink, FileText, IdCard, ScanLine, Trash2, Upload,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { CardScanDialog } from './CardScanDialog';
import { LicenceScanDialog } from './LicenceScanDialog';
import { VerifyIdDialog } from './VerifyIdDialog';
import { IdReadSummary, readMatches } from './IdBarcodeCheck';
import { QuestionnaireDialog } from './QuestionnaireDialog';
import { IntakeAnswers, answeredWhen } from './IntakeAnswers';
import {
  usePersonIntake, useRemoveId, useSaveIdFromBarcode, useScanId, useScanInsuranceCard, useSetInsurance,
  useSubmitQuestionnaire, useVerifyId,
} from '@/hooks/useIntake';
import { ID_STATUS_LABEL, INSURANCE_STATUS_LABEL, formatPlainDate, type IdStatus, type InsuranceStatus } from '@/constants/intake';
import { insuranceSummary } from '@/lib/clinical';
import { formatDate } from '@/lib/utils';
import type { PersonEntity } from '@/services/document.service';
import type { IntakeFile, PersonIntake } from '@/services/intake.service';

const ID_TONE: Record<IdStatus, 'success' | 'warning' | 'destructive' | 'muted'> = {
  verified: 'success', pending: 'warning', expired: 'destructive', missing: 'muted',
};
const INSURANCE_TONE: Record<InsuranceStatus, 'success' | 'warning' | 'muted' | 'info'> = {
  card: 'success', none: 'info', missing: 'muted',
};

/** How many of the parts this organisation requires are still missing. */
function missingCount(intake: PersonIntake): number {
  const s = intake.settings;
  let n = 0;
  if (s.requireId && (intake.id.status === 'missing' || intake.id.status === 'expired')) n += 1;
  if (s.requireInsurance && intake.insurance.status === 'missing') n += 1;
  if (s.requireQuestionnaire && !intake.questionnaire.answeredToday) n += 1;
  return n;
}

/**
 * The patient's check-in intake on their record: government ID, insurance card, and the medical
 * questionnaire. The kiosk fills these in as the patient checks in; here the desk sees them,
 * verifies the ID, and can add or replace anything.
 */
export function PatientIntakeCard({ entity, personId, personName }: { entity: PersonEntity; personId: string; personName: string }) {
  const { data: intake, isLoading, isError, refetch } = usePersonIntake(entity, personId);
  const scanId = useScanId(entity, personId);
  const saveIdFromBarcode = useSaveIdFromBarcode(entity, personId);
  const verifyId = useVerifyId(entity, personId);
  const removeId = useRemoveId(entity, personId);
  const scanCard = useScanInsuranceCard(entity, personId);
  const setInsurance = useSetInsurance(entity, personId);
  const submitQuestionnaire = useSubmitQuestionnaire(entity, personId);

  const [dialog, setDialog] = useState<null | 'scanId' | 'scanIdBarcode' | 'verifyId' | 'removeId' | 'scanCard' | 'noInsurance' | 'questionnaire'>(null);
  const [showHistory, setShowHistory] = useState(false);
  const close = () => setDialog(null);

  if (isLoading) {
    return (
      <Card>
        <CardHeader><CardTitle className="text-base">Check-in intake</CardTitle></CardHeader>
        <CardContent className="space-y-3"><Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" /></CardContent>
      </Card>
    );
  }
  if (isError || !intake) {
    return (
      <Card>
        <CardHeader><CardTitle className="text-base">Check-in intake</CardTitle></CardHeader>
        <CardContent className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
          Could not load the intake.
          <Button size="sm" variant="outline" onClick={() => refetch()}>Try again</Button>
        </CardContent>
      </Card>
    );
  }
  if (!intake.settings.available) return null;

  const missing = missingCount(intake);
  const { id, insurance, questionnaire } = intake;
  // This hospital reads licence barcodes: staff can save an ID from its barcode alone.
  const readsBarcode = intake.settings?.readIdBarcode === true;
  // The ID on file is what its barcode said; nobody has taken photos of it.
  const barcodeOnly = id.status !== 'missing' && !id.documents.length && !!id.read;
  // Photos added at the desk keep the barcode's read, unless that card has expired: then they are a new
  // ID (the API does the same), and the kiosk's photos always are.
  const addsPhotos = barcodeOnly && id.status !== 'expired';
  const latest = questionnaire.latest;
  const older = questionnaire.history.filter((r) => r.id !== latest?.id);

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <ClipboardList className="h-4 w-4 text-primary" aria-hidden="true" /> Check-in intake
          </CardTitle>
          <CardDescription>ID, insurance and the medical questionnaire — the kiosk asks for whatever is missing.</CardDescription>
        </div>
        {missing > 0
          ? <Badge variant="warning">{missing} to complete</Badge>
          : <Badge variant="success">Complete</Badge>}
      </CardHeader>

      <CardContent className="space-y-5">
        {/* ── Government ID ── */}
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <IdCard className="h-4 w-4 text-primary" aria-hidden="true" /> Government ID
              {!intake.settings.requireId && <span className="text-xs font-normal text-muted-foreground">(not required)</span>}
            </p>
            <Badge variant={ID_TONE[id.status]}>{ID_STATUS_LABEL[id.status]}</Badge>
          </div>
          {(id.status === 'verified' || id.status === 'expired') && (
            <p className="text-xs text-muted-foreground">
              {[id.idTypeLabel, id.idLast4 ? `ending ${id.idLast4}` : '', id.expiresOn ? `expires ${formatPlainDate(id.expiresOn)}` : '']
                .filter(Boolean).join(' · ')}
              {id.verifiedBy ? ` · verified by ${id.verifiedBy}${id.verifiedAt ? ` on ${formatDate(id.verifiedAt)}` : ''}` : ''}
            </p>
          )}
          {id.status === 'pending' && (
            <p className="text-xs text-muted-foreground">
              {barcodeOnly ? 'Barcode read' : 'Scanned'} {id.source === 'kiosk' ? 'at the kiosk' : 'at the desk'}
              {id.uploadedAt ? ` on ${formatDate(id.uploadedAt)}` : ''}{barcodeOnly ? ' \u2014 no photos taken' : ''}.
              Compare it with the person, then {id.read && readMatches(id.read) ? 'confirm' : 'verify'}.
            </p>
          )}
          {id.read && id.status !== 'verified' && <IdReadSummary read={id.read} />}
          <FileStrip files={id.documents} label="ID" />
          <div className="flex flex-wrap gap-2">
            {id.status === 'pending' && id.read && readMatches(id.read) && (
              <Button size="sm" loading={verifyId.isPending} onClick={() => verifyId.mutate({ fromRead: true })}>
                <BadgeCheck className="mr-2 h-4 w-4" /> Confirm ID
              </Button>
            )}
            {id.status === 'pending' && (
              <Button size="sm" variant={id.read && readMatches(id.read) ? 'outline' : 'default'} onClick={() => setDialog('verifyId')}>
                {id.read && readMatches(id.read) ? 'Check details' : <><BadgeCheck className="mr-2 h-4 w-4" /> Verify ID</>}
              </Button>
            )}
            {readsBarcode && (
              <Button size="sm" variant={id.status === 'missing' || id.status === 'expired' ? 'default' : 'outline'}
                onClick={() => setDialog('scanIdBarcode')}>
                <ScanLine className="mr-2 h-4 w-4" /> {id.status === 'missing' ? 'Scan ID barcode' : 'Scan a new ID'}
              </Button>
            )}
            <Button size="sm" variant={!readsBarcode && (id.status === 'missing' || id.status === 'expired') ? 'default' : 'outline'}
              onClick={() => setDialog('scanId')}>
              <Camera className="mr-2 h-4 w-4" />
              {id.documents.length ? 'Replace ID photos' : addsPhotos ? 'Add photos' : readsBarcode ? 'Add with photos' : 'Add ID'}
            </Button>
            {id.status === 'verified' && (
              <Button size="sm" variant="ghost" onClick={() => setDialog('verifyId')}>Edit details</Button>
            )}
            {id.status !== 'missing' && (
              <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDialog('removeId')}>
                <Trash2 className="mr-2 h-4 w-4" /> Remove
              </Button>
            )}
          </div>
        </section>

        {/* ── Insurance ── */}
        <section className="space-y-2 border-t pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <CreditCard className="h-4 w-4 text-primary" aria-hidden="true" /> Insurance
              {!intake.settings.requireInsurance && <span className="text-xs font-normal text-muted-foreground">(not required)</span>}
            </p>
            <Badge variant={INSURANCE_TONE[insurance.status]}>{INSURANCE_STATUS_LABEL[insurance.status]}</Badge>
          </div>
          {Object.keys(insurance.details ?? {}).length > 0 && (
            <p className="text-xs text-muted-foreground">On the record: {insuranceSummary(insurance.details)}</p>
          )}
          {insurance.status === 'card' && Object.keys(insurance.details ?? {}).length === 0 && (
            <p className="text-xs text-muted-foreground">Type the carrier and member ID from the card into the record with Edit.</p>
          )}
          {insurance.confirmedAt && (
            <p className="text-xs text-muted-foreground">
              {insurance.confirmedToday ? 'Confirmed today' : `Last confirmed ${formatDate(insurance.confirmedAt)}`}
            </p>
          )}
          <FileStrip files={insurance.card?.documents ?? []} label="Insurance card" />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={insurance.status === 'missing' ? 'default' : 'outline'} onClick={() => setDialog('scanCard')}>
              <Upload className="mr-2 h-4 w-4" /> {insurance.status === 'card' ? 'Replace card' : 'Add insurance card'}
            </Button>
            {insurance.status !== 'none' && (
              <Button size="sm" variant="outline" onClick={() => setDialog('noInsurance')}>No insurance</Button>
            )}
            {insurance.status !== 'missing' && !insurance.confirmedToday && (
              <Button size="sm" variant="ghost" onClick={() => setInsurance.mutate('unchanged')} loading={setInsurance.isPending}>
                Still the same today
              </Button>
            )}
          </div>
        </section>

        {/* ── Questionnaire ── */}
        <section className="space-y-2 border-t pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <ClipboardList className="h-4 w-4 text-primary" aria-hidden="true" /> Medical questionnaire
              {!intake.settings.requireQuestionnaire && <span className="text-xs font-normal text-muted-foreground">(not required)</span>}
            </p>
            <Badge variant={questionnaire.answeredToday ? 'success' : 'muted'}>
              {questionnaire.answeredToday ? 'Answered today' : latest ? 'Not answered today' : 'Never answered'}
            </Badge>
          </div>
          {latest ? <IntakeAnswers record={latest} /> : (
            <p className="text-sm text-muted-foreground">No answers yet. The kiosk asks at check-in, or fill it in here.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={questionnaire.answeredToday ? 'outline' : 'default'} onClick={() => setDialog('questionnaire')}>
              <ClipboardList className="mr-2 h-4 w-4" /> {questionnaire.answeredToday ? 'Answer again' : 'Fill in questionnaire'}
            </Button>
            {older.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setShowHistory((v) => !v)}>
                {showHistory ? 'Hide earlier answers' : `Earlier answers (${older.length})`}
              </Button>
            )}
          </div>
          {showHistory && (
            <ul className="space-y-3">
              {older.map((r) => (
                <li key={r.id} className="rounded-md border p-3">
                  <p className="mb-2 text-xs font-medium text-muted-foreground">{answeredWhen(r)}</p>
                  <IntakeAnswers record={r} showWhen={false} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </CardContent>

      <CardScanDialog
        open={dialog === 'scanId'}
        onOpenChange={(v) => !v && close()}
        title={addsPhotos ? 'Add ID photos' : 'Add government ID'}
        description={addsPhotos
          ? 'Photos of the ID whose barcode was read. What the barcode said is kept. Front required; add the back if you like.'
          : "A driver's license, state ID card, passport or military ID. Front required; add the back if it has details on it. A new ID replaces the one on file."}
        submitLabel="Save ID"
        isSubmitting={scanId.isPending}
        readBarcode={intake?.settings?.readIdBarcode === true}
        onSubmit={(front, back, barcode) => scanId.mutate({ front, back, barcode }, { onSuccess: close })}
      />
      <LicenceScanDialog
        open={dialog === 'scanIdBarcode'}
        onOpenChange={(v) => !v && close()}
        title="Scan ID barcode"
        description="Reads the barcode on the back of a US driver's license or state ID and saves it as the patient's ID. No photos are taken; add them afterwards if you want them. A new ID replaces the one on file."
        useLabel="Save ID"
        onRead={(details) => saveIdFromBarcode.mutateAsync(details.read)}
      />
      <VerifyIdDialog
        open={dialog === 'verifyId'}
        onOpenChange={(v) => !v && close()}
        personName={personName}
        documents={id.documents}
        initialType={id.idType ?? id.read?.idType}
        initialExpiry={id.expiresOn ?? id.read?.expiresOn}
        initialLast4={id.idLast4 ?? id.read?.idLast4}
        isSubmitting={verifyId.isPending}
        onSubmit={(input) => verifyId.mutate(input, { onSuccess: close })}
      />
      <ConfirmDialog
        open={dialog === 'removeId'}
        onOpenChange={(v) => !v && close()}
        title="Remove this ID?"
        description="The ID and any photos of it are deleted. The next check-in asks the patient to scan a government ID again."
        confirmLabel="Remove ID"
        confirmingLabel="Removing…"
        destructive
        isConfirming={removeId.isPending}
        onConfirm={() => removeId.mutate(undefined, { onSuccess: close })}
      />
      <CardScanDialog
        open={dialog === 'scanCard'}
        onOpenChange={(v) => !v && close()}
        title="Add insurance card"
        description="Front and back of the patient's health insurance card. A new card replaces the one on file."
        submitLabel="Save card"
        isSubmitting={scanCard.isPending}
        onSubmit={(front, back) => scanCard.mutate({ front, back }, { onSuccess: close })}
      />
      <ConfirmDialog
        open={dialog === 'noInsurance'}
        onOpenChange={(v) => !v && close()}
        title="Record no insurance?"
        description="The patient pays for their visits themselves (self-pay). Any insurance card and insurance details on file are removed."
        confirmLabel="No insurance"
        confirmingLabel="Saving…"
        isConfirming={setInsurance.isPending}
        onConfirm={() => setInsurance.mutate('none', { onSuccess: close })}
      />
      <QuestionnaireDialog
        open={dialog === 'questionnaire'}
        onOpenChange={(v) => !v && close()}
        personName={personName}
        isSubmitting={submitQuestionnaire.isPending}
        onSubmit={(answers) => submitQuestionnaire.mutate({ answers }, { onSuccess: close })}
      />
    </Card>
  );
}

/** Thumbnails of a card's sides; each opens the full picture (a short-lived signed link). */
function FileStrip({ files, label }: { files: IntakeFile[]; label: string }) {
  if (!files.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {files.map((f) => (
        <a key={f.id} href={f.url} target="_blank" rel="noopener noreferrer"
          className="group relative block w-36 overflow-hidden rounded-md border bg-muted"
          aria-label={`Open ${label}, ${f.side ?? 'file'}`}>
          {f.contentType?.startsWith('image/') && f.url ? (
            // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link
            <img src={f.url} alt="" className="aspect-[4/3] w-full object-cover" />
          ) : (
            <div className="flex aspect-[4/3] w-full items-center justify-center text-muted-foreground">
              <FileText className="h-6 w-6" aria-hidden="true" />
            </div>
          )}
          <span className="flex items-center justify-between px-1.5 py-0.5 text-[11px] capitalize text-muted-foreground">
            {f.side ?? 'file'} <ExternalLink className="h-3 w-3 opacity-60 group-hover:opacity-100" aria-hidden="true" />
          </span>
        </a>
      ))}
    </div>
  );
}
