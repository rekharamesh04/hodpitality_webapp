'use client';

import { useState } from 'react';
import {
  BadgeCheck, Camera, Car, ConciergeBell, CreditCard, ExternalLink, FileText, IdCard, PenLine, ScanLine, Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { CardScanDialog } from '@/components/intake/CardScanDialog';
import { VerifyIdDialog } from '@/components/intake/VerifyIdDialog';
import { IdReadSummary, readMatches } from '@/components/intake/IdBarcodeCheck';
import { LicenceScanDialog } from '@/components/intake/LicenceScanDialog';
import { RecordCardDialog, RegistrationDialog, VehicleDialog } from './HotelDialogs';
import { useRemoveId, useSaveIdFromBarcode, useScanId, useVerifyId } from '@/hooks/useIntake';
import { useCreateRegistration, useHotelPersonIntake, useUpdateRegistration } from '@/hooks/useHotelCheckin';
import { useBillingSettings } from '@/hooks/usePharmacies';
import { ID_STATUS_LABEL, formatPlainDate, type IdStatus } from '@/constants/intake';
import { cardBrandLabel, vehicleSummary } from '@/constants/hotel-checkin';
import { formatCurrency, formatDate } from '@/lib/utils';
import type { PersonEntity } from '@/services/document.service';
import type { HotelPersonIntake, HotelRegistration } from '@/services/hotel-checkin.service';

const ID_TONE: Record<IdStatus, 'success' | 'warning' | 'destructive' | 'muted'> = {
  verified: 'success', pending: 'warning', expired: 'destructive', missing: 'muted',
};

/** What this hotel requires that is still missing for today's check-in. */
function missingCount(intake: HotelPersonIntake): number {
  const s = intake.settings;
  let n = 0;
  if (s.requireId && (intake.id.status === 'missing' || intake.id.status === 'expired')) n += 1;
  const latest = intake.registration.registeredToday ? intake.registration.latest : null;
  if (s.requireCard && !latest?.incidentalsAgreed) n += 1;
  if (s.requireVehicle && !latest?.vehicle) n += 1;
  if (s.requireSignature && !latest?.signedAt) n += 1;
  return n;
}

/**
 * A hotel guest's check-in on their record: the driver's license, and each stay's registration —
 * the car, the agreement to the incidentals hold, the signature, and the card the desk took on its
 * terminal. The kiosk fills these in as the guest checks in; here the desk sees them, verifies the
 * license, records the card, corrects the car, or registers a guest who came to the desk.
 */
export function GuestCheckinCard({ entity, personId, personName }: { entity: PersonEntity; personId: string; personName: string }) {
  const { data: intake, isLoading, isError, refetch } = useHotelPersonIntake(entity, personId);
  const { data: billing } = useBillingSettings();
  const currency = billing?.currency ?? 'USD';
  const money = (n: number) => formatCurrency(n, currency);
  const scanId = useScanId(entity, personId);
  const saveIdFromBarcode = useSaveIdFromBarcode(entity, personId);
  const verifyId = useVerifyId(entity, personId);
  const removeId = useRemoveId(entity, personId);
  const createRegistration = useCreateRegistration(entity, personId);
  const updateRegistration = useUpdateRegistration(entity, personId);

  const [dialog, setDialog] = useState<null | 'scanId' | 'scanIdBarcode' | 'verifyId' | 'removeId' | 'register' | 'card' | 'removeCard' | 'vehicle'>(null);
  const [showHistory, setShowHistory] = useState(false);
  const close = () => setDialog(null);

  const title = (
    <CardTitle className="flex items-center gap-2 text-base">
      <ConciergeBell className="h-4 w-4 text-primary" aria-hidden="true" /> Guest check-in
    </CardTitle>
  );

  if (isLoading) {
    return (
      <Card>
        <CardHeader>{title}</CardHeader>
        <CardContent className="space-y-3"><Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" /></CardContent>
      </Card>
    );
  }
  if (isError || !intake) {
    return (
      <Card>
        <CardHeader>{title}</CardHeader>
        <CardContent className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
          Could not load the guest&rsquo;s check-in.
          <Button size="sm" variant="outline" onClick={() => refetch()}>Try again</Button>
        </CardContent>
      </Card>
    );
  }
  // Not a hotel (or an API from before hotel check-in): nothing to show.
  if (intake.kind !== 'hotel' || !intake.settings.available) return null;

  const { id, settings, registration } = intake;
  const latest = registration.latest;
  const older = registration.history.filter((r) => r.id !== latest?.id);
  const missing = missingCount(intake);
  // This hotel reads licence barcodes (its own setting): the desk can save a licence from its barcode alone.
  const readsBarcode = settings.readIdBarcode === true;
  // The licence on file is what its barcode said; nobody has taken photos of it.
  const barcodeOnly = id.status !== 'missing' && !id.documents.length && !!id.read;
  // Photos added at the desk keep the barcode's read, unless that card has expired: then they are a new
  // ID (the API does the same), and the kiosk's photos always are.
  const addsPhotos = barcodeOnly && id.status !== 'expired';
  const confirmable = id.status === 'pending' && !!id.read && readMatches(id.read);

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          {title}
          <CardDescription>License, card for incidentals, car and signature — the kiosk asks for these at check-in.</CardDescription>
        </div>
        {missing > 0
          ? <Badge variant="warning">{missing} to complete today</Badge>
          : <Badge variant="success">Complete</Badge>}
      </CardHeader>

      <CardContent className="space-y-5">
        {/* ── License ── */}
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <IdCard className="h-4 w-4 text-primary" aria-hidden="true" /> Driver&rsquo;s license or photo ID
              {!settings.requireId && <span className="text-xs font-normal text-muted-foreground">(not required)</span>}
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
              {barcodeOnly ? 'License barcode read' : 'Scanned'} {id.source === 'kiosk' ? 'at the kiosk' : 'at the desk'}
              {id.uploadedAt ? ` on ${formatDate(id.uploadedAt)}` : ''}{barcodeOnly ? ' \u2014 no photos taken' : ''}.
              {barcodeOnly ? ' Look at the license the guest is holding, then ' : ' Compare it with the guest, then '}
              {confirmable ? 'confirm.' : 'verify.'}
            </p>
          )}
          {id.read && id.status !== 'verified' && <IdReadSummary read={id.read} />}
          <Thumbs files={id.documents.map((d) => ({ id: d.id, url: d.url, contentType: d.contentType, label: d.side ?? 'file' }))} />
          <div className="flex flex-wrap gap-2">
            {confirmable && (
              <Button size="sm" loading={verifyId.isPending} onClick={() => verifyId.mutate({ fromRead: true })}>
                <BadgeCheck className="mr-2 h-4 w-4" /> Confirm ID
              </Button>
            )}
            {id.status === 'pending' && (
              <Button size="sm" variant={confirmable ? 'outline' : 'default'} onClick={() => setDialog('verifyId')}>
                {confirmable ? 'Check details' : <><BadgeCheck className="mr-2 h-4 w-4" /> Verify ID</>}
              </Button>
            )}
            {readsBarcode && (
              <Button size="sm" variant={id.status === 'missing' || id.status === 'expired' ? 'default' : 'outline'}
                onClick={() => setDialog('scanIdBarcode')}>
                <ScanLine className="mr-2 h-4 w-4" /> {id.status === 'missing' ? 'Scan license barcode' : 'Scan a new license'}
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

        {/* ── This stay ── */}
        <section className="space-y-3 border-t pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <PenLine className="h-4 w-4 text-primary" aria-hidden="true" /> Registration
            </p>
            <Badge variant={registration.registeredToday ? 'success' : 'muted'}>
              {registration.registeredToday ? 'Registered today' : latest ? 'Not registered today' : 'Never registered'}
            </Badge>
          </div>

          {latest ? (
            <RegistrationDetails registration={latest} money={money} />
          ) : (
            <p className="text-sm text-muted-foreground">No registration yet. The kiosk asks at check-in, or register the guest here.</p>
          )}

          <div className="flex flex-wrap gap-2">
            {latest && (
              <>
                <Button size="sm" variant={latest.card ? 'outline' : 'default'} onClick={() => setDialog('card')}>
                  <CreditCard className="mr-2 h-4 w-4" /> {latest.card ? 'Replace card' : 'Record card'}
                </Button>
                {latest.card && (
                  <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDialog('removeCard')}>Remove card</Button>
                )}
                <Button size="sm" variant="outline" onClick={() => setDialog('vehicle')}>
                  <Car className="mr-2 h-4 w-4" /> {latest.vehicle ? 'Edit car' : 'Add car'}
                </Button>
              </>
            )}
            <Button size="sm" variant={latest && registration.registeredToday ? 'ghost' : latest ? 'outline' : 'default'} onClick={() => setDialog('register')}>
              <PenLine className="mr-2 h-4 w-4" /> {latest ? 'New registration' : 'Register at the desk'}
            </Button>
            {older.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setShowHistory((v) => !v)}>
                {showHistory ? 'Hide earlier stays' : `Earlier stays (${older.length})`}
              </Button>
            )}
          </div>
          {showHistory && (
            <ul className="space-y-3">
              {older.map((r) => (
                <li key={r.id} className="rounded-md border p-3"><RegistrationDetails registration={r} money={money} /></li>
              ))}
            </ul>
          )}
        </section>
      </CardContent>

      <CardScanDialog
        open={dialog === 'scanId'}
        onOpenChange={(v) => !v && close()}
        title={addsPhotos ? 'Add license photos' : "Add driver's license or photo ID"}
        description={addsPhotos
          ? 'Photos of the license whose barcode was read. What the barcode said is kept. Front required; add the back if you like.'
          : "A driver's license, passport or other government photo ID. Front required; add the back if it has details on it. A new ID replaces the one on file."}
        submitLabel="Save ID"
        isSubmitting={scanId.isPending}
        readBarcode={readsBarcode}
        onSubmit={(front, back, barcode) => scanId.mutate({ front, back, barcode }, { onSuccess: close })}
      />
      <LicenceScanDialog
        open={dialog === 'scanIdBarcode'}
        onOpenChange={(v) => !v && close()}
        title="Scan license barcode"
        description="Reads the barcode on the back of a US driver's license or state ID and saves it as the guest's license. No photos are taken; add them afterwards if you want them. A new license replaces the one on file."
        useLabel="Save license"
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
        description="The ID and any photos of it are deleted. The next check-in asks the guest to scan their license again."
        confirmLabel="Remove ID"
        confirmingLabel="Removing…"
        destructive
        isConfirming={removeId.isPending}
        onConfirm={() => removeId.mutate(undefined, { onSuccess: close })}
      />
      <RegistrationDialog
        open={dialog === 'register'}
        onOpenChange={(v) => !v && close()}
        personName={personName}
        settings={settings}
        money={money}
        currency={currency}
        isSubmitting={createRegistration.isPending}
        onSubmit={(input) => createRegistration.mutate(input, { onSuccess: close })}
      />
      {latest && (
        <>
          <RecordCardDialog
            open={dialog === 'card'}
            onOpenChange={(v) => !v && close()}
            defaultHold={latest.incidentalsHold ?? settings.incidentalsHold}
            currency={currency}
            isSubmitting={updateRegistration.isPending}
            onSubmit={(card) => updateRegistration.mutate({ registrationId: latest.id, card }, { onSuccess: close })}
          />
          <ConfirmDialog
            open={dialog === 'removeCard'}
            onOpenChange={(v) => !v && close()}
            title="Remove the recorded card?"
            description="Only this app's note of the card is removed. Release any hold on the card from your terminal."
            confirmLabel="Remove card"
            confirmingLabel="Removing…"
            destructive
            isConfirming={updateRegistration.isPending}
            onConfirm={() => updateRegistration.mutate({ registrationId: latest.id, card: null }, { onSuccess: close })}
          />
          <VehicleDialog
            open={dialog === 'vehicle'}
            onOpenChange={(v) => !v && close()}
            vehicle={latest.vehicle}
            isSubmitting={updateRegistration.isPending}
            onSubmit={(vehicle) => updateRegistration.mutate({ registrationId: latest.id, vehicle }, { onSuccess: close })}
          />
        </>
      )}
    </Card>
  );
}

function RegistrationDetails({ registration: r, money }: { registration: HotelRegistration; money: (n: number) => string }) {
  const card = r.card;
  return (
    <div className="space-y-2 text-sm">
      <p className="text-xs text-muted-foreground">
        {r.createdAt ? formatDate(r.createdAt) : ''}{r.source ? ` · ${r.source === 'kiosk' ? 'at the kiosk' : 'at the desk'}` : ''}
        {r.recordedBy && r.source === 'desk' ? ` · by ${r.recordedBy}` : ''}
      </p>
      <dl className="grid gap-x-4 gap-y-1.5 sm:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">Car</dt>
        <dd>{r.vehicle ? vehicleSummary(r.vehicle) : <span className="text-muted-foreground">Not asked</span>}</dd>

        <dt className="text-muted-foreground">Incidentals</dt>
        <dd>
          {r.incidentalsAgreed
            ? `Guest agreed to the hold${r.incidentalsHold != null ? ` of ${money(r.incidentalsHold)}` : ''}`
            : <span className="text-muted-foreground">Not agreed here</span>}
        </dd>

        <dt className="text-muted-foreground">Card</dt>
        <dd>
          {card ? (
            <>
              {card.brandLabel ?? cardBrandLabel(card.brand)} •••• {card.last4}
              {card.holdAmount != null ? ` · hold ${money(card.holdAmount)}` : ''}
              {card.reference ? ` · approval ${card.reference}` : ''}
              {card.recordedBy ? <span className="text-muted-foreground"> · recorded by {card.recordedBy}</span> : null}
            </>
          ) : (
            <span className="text-amber-700 dark:text-amber-400">Not recorded — take the card on your terminal, then record it.</span>
          )}
        </dd>

        <dt className="text-muted-foreground">Signature</dt>
        <dd>
          {r.signedAt
            ? `Signed ${formatDate(r.signedAt)}`
            : <span className="text-muted-foreground">Not signed</span>}
        </dd>
      </dl>
      {r.signature && (
        <Thumbs files={[{ id: r.signature.id, url: r.signature.url, contentType: r.signature.contentType, label: 'Signed registration' }]} wide />
      )}
    </div>
  );
}

/** Thumbnails; each opens the full picture (a short-lived signed link). */
function Thumbs({ files, wide = false }: { files: { id: string; url?: string; contentType?: string; label: string }[]; wide?: boolean }) {
  if (!files.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {files.map((f) => (
        <a key={f.id} href={f.url} target="_blank" rel="noopener noreferrer"
          className={`group relative block overflow-hidden rounded-md border bg-muted ${wide ? 'w-60' : 'w-36'}`}
          aria-label={`Open ${f.label}`}>
          {f.contentType?.startsWith('image/') && f.url ? (
            // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link
            <img src={f.url} alt="" className={`w-full bg-white ${wide ? 'aspect-[3/1] object-contain' : 'aspect-[4/3] object-cover'}`} />
          ) : (
            <div className="flex aspect-[4/3] w-full items-center justify-center text-muted-foreground">
              <FileText className="h-6 w-6" aria-hidden="true" />
            </div>
          )}
          <span className="flex items-center justify-between px-1.5 py-0.5 text-[11px] capitalize text-muted-foreground">
            {f.label} <ExternalLink className="h-3 w-3 opacity-60 group-hover:opacity-100" aria-hidden="true" />
          </span>
        </a>
      ))}
    </div>
  );
}
