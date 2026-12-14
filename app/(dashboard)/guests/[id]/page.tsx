'use client';

import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { customerService } from '@/services/customer.service';
import {
  ArrowLeft, Pencil, Trash2, Camera, Mail, Phone, MapPin,
  StickyNote, CalendarClock, UserRoundCheck, UserCheck, Clock, CalendarDays, Hotel, CalendarPlus, ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { ErrorState } from '@/components/common/ErrorState';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { GuestFormDialog } from '@/components/dialogs/GuestFormDialog';
import { FaceEnrollDialog } from '@/components/faces/FaceEnrollDialog';
import { PersonHistory } from '@/components/people/PersonHistory';
import { FaceCheckInCard } from '@/components/faces/FaceCheckInCard';
import { CreateAppointmentDialog } from '@/components/dialogs/CreateAppointmentDialog';
import { PatientPrescriptionsCard } from '@/components/prescriptions/PatientPrescriptionsCard';
import { PreferredPharmacyCard } from '@/components/pharmacy/PreferredPharmacyCard';
import { FamilyCard } from '@/components/people/FamilyCard';
import { SchoolNotesCard } from '@/components/school-notes/SchoolNotesCard';
import { PatientIntakeCard } from '@/components/intake/PatientIntakeCard';
import { GuestCheckinCard } from '@/components/hotel/GuestCheckinCard';

import {
  useGuest, useUpdateGuest, useDeleteGuest, useUnenrollFace, useRecordFaceDeclined,
} from '@/hooks/use-guests';
import { useCheckIn } from '@/hooks/useCheckins';
import { useAppointments } from '@/hooks/useAppointments';
import { useGuestHospitality } from '@/hooks/useHospitality';
import { cn, formatDate, formatCheckInTimestamp, getInitials, getFriendlyErrorMessage, toLocalDateInput } from '@/lib/utils';
import { ageLabel } from '@/constants/family';
import { guestCategoryBadgeClass } from '@/constants';
import { usePermissions, useTerminology } from '@/hooks';
import { hasInsurance, insuranceSummary, isClinicalIndustry } from '@/lib/clinical';
import { personDeleteWarning } from '@/lib/person-delete';
import type { UpdateGuestPayload } from '@/services/guest.service';

function getGuestId(id: string, pk?: string): string {
  return id || (pk ? pk.replace('GUEST#', '') : '');
}

export default function GuestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const t = useTerminology();
  const { isAdmin } = usePermissions();
  const industry = t.slug;
  const { id } = use(params);
  const router = useRouter();

  const { data: guest, isLoading, isError, error, refetch } = useGuest(id);
  // Lists that do not know which kind of record a person is (check-ins, the dashboard, events…)
  // link every person here, but GET /guests/{id} knows only guests. On a 404, look the id up as a
  // customer and open that page instead of "not found".
  const guestNotFound = isError && (error as any)?.response?.status === 404;
  const asCustomer = useQuery({
    queryKey: ['guest-page-as-customer', id],
    queryFn: () => customerService.getCustomer(id),
    enabled: guestNotFound,
    retry: false,
  });
  const isCustomer = guestNotFound && asCustomer.isSuccess && !!asCustomer.data;
  useEffect(() => {
    if (isCustomer) router.replace(`/customers/${id}`);
  }, [isCustomer, id, router]);
  const updateMutation = useUpdateGuest();
  const deleteMutation = useDeleteGuest();
  const unenrollFace = useUnenrollFace();
  const recordDeclined = useRecordFaceDeclined();
  const checkIn = useCheckIn();

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [faceOpen, setFaceOpen] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);

  const { data: appointmentsData } = useAppointments({ guestId: id }, { enabled: !!guest && t.has('appointments') });
  const relatedAppointments = appointmentsData ?? [];
  const { data: hospitalityData, isLoading: hospitalityLoading } = useGuestHospitality(id, { enabled: !!guest && t.has('hospitality') });
  const hospitalityRequests = hospitalityData ?? [];

  function handleUpdate(payload: UpdateGuestPayload) {
    updateMutation.mutate({ id, data: payload }, { onSuccess: () => setEditOpen(false) });
  }

  function handleDelete() {
    deleteMutation.mutate(id, {
      onSuccess: () => {
        router.push('/guests');
      },
    });
  }

  function handleCheckIn() {
    checkIn.mutate({ guestId: id }, { onSuccess: () => refetch() });
  }

  if (isLoading || (guestNotFound && (asCustomer.isPending || isCustomer))) {
    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-16 w-full rounded-2xl" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Skeleton className="h-64 w-full rounded-2xl lg:col-span-4" />
          <Skeleton className="h-64 w-full rounded-2xl lg:col-span-8" />
        </div>
      </div>
    );
  }

  if (isError || !guest) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <Button variant="ghost" size="sm" onClick={() => router.push('/guests')} className="-ml-2">
          <ArrowLeft className="mr-2 h-4 w-4" />
          All {t.person.many.toLowerCase()}
        </Button>
        <ErrorState
          title={`Unable to load this ${t.person.one.toLowerCase()}`}
          message={getFriendlyErrorMessage(error, 'This guest could not be found.')}
          onRetry={() => refetch()}
        />
      </div>
    );
  }

  const resolvedId = getGuestId(guest.id, guest.PK);
  const photoSrc = guest.face_photo_url ?? guest.avatar;
  const hasFacePhoto = !!guest.face_enrolled || !!photoSrc;

  return (
    <TooltipProvider delayDuration={200}>
      <div className="mx-auto max-w-6xl space-y-6">
        <Button variant="ghost" size="sm" onClick={() => router.push('/guests')} className="-ml-2">
          <ArrowLeft className="mr-2 h-4 w-4" />
          All {t.person.many.toLowerCase()}
        </Button>

        {/* Identity — who this is, and everything the desk can do with them */}
        <Card className="overflow-hidden">
          <CardContent className="flex flex-col gap-5 p-4 sm:p-6 md:flex-row md:items-center md:justify-between">
            <div className="flex min-w-0 items-center gap-4">
              <Avatar className="h-16 w-16 border-4 border-card shadow-[var(--shadow-medium)] sm:h-20 sm:w-20">
                <AvatarImage src={photoSrc} alt={guest.name} />
                <AvatarFallback className="bg-primary/10 text-2xl font-bold text-primary">
                  {guest.name ? getInitials(guest.name) : '?'}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-bold tracking-tight">{guest.name || 'Unnamed guest'}</h1>
                  {guest.category && (
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold',
                        guestCategoryBadgeClass(guest.category, industry)
                      )}
                    >
                      {guest.category}
                    </span>
                  )}
                  <StatusBadge status={guest.status} />
                </div>
                <p className="mt-1 truncate text-sm text-muted-foreground">{guest.email || 'No email on file'}</p>
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-wrap items-center gap-2">
              {!guest.checkedIn && (
                <Button size="sm" variant="secondary" onClick={handleCheckIn} loading={checkIn.isPending}>
                  {!checkIn.isPending && <UserCheck className="mr-2 h-4 w-4" />}
                  Check In
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => setBookOpen(true)}>
                <CalendarPlus className="mr-2 h-4 w-4" />
                Book {t.visit.one}
              </Button>
              <Button size="sm" onClick={() => setEditOpen(true)}>
                <Pencil className="mr-2 h-4 w-4" />
                Edit
              </Button>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button size="icon" variant="outline" aria-label={hasFacePhoto ? 'Retake face photo' : 'Enroll face'} onClick={() => setFaceOpen(true)}>
                    <Camera className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{hasFacePhoto ? 'Retake face photo' : 'Enroll face'}</TooltipContent>
              </Tooltip>
              {isAdmin && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button size="icon" variant="outline" className="text-destructive hover:bg-destructive/10 hover:text-destructive" aria-label={`Delete ${t.person.one.toLowerCase()}`} onClick={() => setDeleteOpen(true)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Delete {t.person.one.toLowerCase()}</TooltipContent>
                </Tooltip>
              )}
            </div>
          </CardContent>
        </Card>

        {/* The record at a glance */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatChip
            icon={guest.checkedIn ? UserRoundCheck : UserCheck}
            label="Check-in"
            value={guest.checkedIn ? formatCheckInTimestamp(guest.checkInTime) : 'Not checked in'}
          />
          <StatChip icon={CalendarDays} label="Registered" value={guest.registrationDate ? formatDate(guest.registrationDate) : '—'} />
          <StatChip icon={CalendarClock} label="Appointments" value={String(relatedAppointments.length)} />
          <StatChip icon={Clock} label={`${t.person.one} Since`} value={guest.created_at ? formatDate(guest.created_at) : '—'} />
        </div>

        {/* Record: who they are (left) beside what has happened and what is next (right) */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <aside className="min-w-0 space-y-6 lg:col-span-4" aria-label={`${t.person.one} details`}>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t.person.one} Information</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <InfoRow icon={Mail} label="Email" value={guest.email} />
                <InfoRow icon={Phone} label="Phone" value={guest.phone} />
                <InfoRow icon={MapPin} label="Address" value={guest.address} />
                {guest.notes && <InfoRow icon={StickyNote} label="Notes" value={guest.notes} />}
                {/* A hospital shows the date of birth in its Family card; other clinical industries show it here. */}
                {isClinicalIndustry(industry) && !t.has('opd') && guest.dateOfBirth && (
                  <InfoRow
                    icon={CalendarDays}
                    label="Date of birth"
                    value={[formatDate(`${guest.dateOfBirth}T12:00:00`), ageLabel(guest.dateOfBirth, toLocalDateInput())].filter(Boolean).join(' · ')}
                  />
                )}
                {isClinicalIndustry(industry) && hasInsurance(guest.insurance) && (
                  <InfoRow icon={ShieldCheck} label="Insurance" value={insuranceSummary(guest.insurance)} />
                )}
                {!guest.email && !guest.phone && !guest.address && !guest.notes && (
                  <p className="text-sm text-muted-foreground">No contact details yet — add them with Edit.</p>
                )}
                {!guest.email && guest.guardian && (
                  <p className="text-xs text-muted-foreground">Emails about this {t.person.one.toLowerCase()} go to {guest.guardian.name}.</p>
                )}
              </CardContent>
            </Card>

            {/* A hospital's patient: date of birth, parent or guardian, school — for school excuse notes. */}
            {t.has('opd') && <FamilyCard guestId={resolvedId} guest={guest} />}

            <FaceCheckInCard
              enrolled={hasFacePhoto}
              consent={guest.face_consent}
              consentAt={guest.face_consent_at}
              consentSource={guest.face_consent_source}
              onEnroll={() => setFaceOpen(true)}
              onRemove={() => unenrollFace.mutate(id)}
              removing={unenrollFace.isPending}
              onDecline={() => recordDeclined.mutate(id)}
              declining={recordDeclined.isPending}
            />
            {/* A hospital sends prescriptions to the patient's own pharmacy. */}
            {t.slug === 'healthcare' && <PreferredPharmacyCard guestId={resolvedId} guest={guest} />}
          </aside>

          <div className="min-w-0 space-y-6 lg:col-span-8">
            {/* What a hospital asks at check-in: ID, insurance and the questionnaire */}
            {t.slug === 'healthcare' && <PatientIntakeCard entity="guest" personId={resolvedId} personName={guest.name} />}
            {/* What a hotel asks at check-in: license, card for incidentals, car and signature */}
            {t.slug === 'hospitality' && <GuestCheckinCard entity="guest" personId={resolvedId} personName={guest.name} />}

            {/* Current, upcoming and past visits, payments and reports */}
            <PersonHistory entity="guest" personId={resolvedId} personName={guest.name} onBook={() => setBookOpen(true)} />

            {/* Prescriptions */}
            {t.has('prescriptions') && <PatientPrescriptionsCard guest={guest} guestId={resolvedId} />}

            {/* School excuse notes */}
            {t.has('opd') && <SchoolNotesCard personId={resolvedId} guest={guest} />}

            {/* Hospitality */}
            {t.has('hospitality') && (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0">
                  <CardTitle className="text-base">Hospitality Requests</CardTitle>
                  <Button size="sm" variant="outline" onClick={() => router.push('/hospitality?action=add')}>
                    <Hotel className="mr-2 h-4 w-4" aria-hidden="true" />
                    New Request
                  </Button>
                </CardHeader>
                <CardContent>
                  {hospitalityLoading ? (
                    <div className="space-y-2">
                      <Skeleton className="h-12 w-full" />
                      <Skeleton className="h-12 w-full" />
                    </div>
                  ) : hospitalityRequests.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No hospitality requests for this {t.person.one.toLowerCase()}.</p>
                  ) : (
                    <ul className="divide-y rounded-lg border">
                      {hospitalityRequests.map((h) => (
                        <li key={h.id}>
                          <button
                            type="button"
                            className="flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-accent"
                            onClick={() => router.push(`/hospitality/${h.id}`)}
                          >
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                              <Hotel className="h-4 w-4 text-primary" aria-hidden="true" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium">{h.type}{h.description ? ` — ${h.description}` : ''}</p>
                              <p className="text-xs text-muted-foreground">
                                {formatDate(h.scheduledAt || h.serviceDate)}{h.venue ? ` · ${h.venue}` : ''}
                              </p>
                            </div>
                            <StatusBadge status={h.status} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </div>

        {/* Edit dialog */}
        <GuestFormDialog
          open={editOpen}
          onOpenChange={setEditOpen}
          guest={guest}
          isSubmitting={updateMutation.isPending}
          submitError={updateMutation.error ? getFriendlyErrorMessage(updateMutation.error, 'Unable to save guest.') : null}
          onSubmit={handleUpdate}
        />

        {/* Delete confirmation */}
        <ConfirmDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          title={`Delete ${t.person.one}?`}
          description={guest.dependants?.length
            // The server refuses this (409 HAS_DEPENDANTS): the child would be left with nobody to contact.
            ? `${guest.name || `This ${t.person.one.toLowerCase()}`} is the parent or guardian of `
              + `${guest.dependants.map((d) => d.name).join(', ')}. Link `
              + `${guest.dependants.length === 1 ? guest.dependants[0].name : 'them'} to another parent or guardian, `
              + `or delete them first.`
            : `Delete ${guest.name || `this ${t.person.one.toLowerCase()}`}? ${personDeleteWarning(t.person.one)}`}
          confirmLabel="Delete"
          confirmingLabel="Deleting…"
          destructive
          isConfirming={deleteMutation.isPending}
          confirmDisabled={!!guest.dependants?.length}
          onConfirm={handleDelete}
        />

        <CreateAppointmentDialog
        open={bookOpen}
        onOpenChange={setBookOpen}
        defaultCustomer={{ id: resolvedId, name: guest.name }}
      />

      {/* Face enrollment */}
      <FaceEnrollDialog
          entity="guest"
          personId={resolvedId}
          open={faceOpen}
          onOpenChange={setFaceOpen}
          title="Enroll Face"
          description={`Capture a clear front-facing photo to enroll this ${t.person.one.toLowerCase()}.`}
          personName={guest?.name}
        />

      </div>
    </TooltipProvider>
  );
}

function StatChip({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border bg-card p-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
        <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold leading-tight">{value}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

function InfoRow({
  icon,
  label,
  value,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  label: string;
  value?: string;
}) {
  if (!value) return null;
  const Icon = icon;
  return (
    <div className="flex items-start gap-3">
      {Icon && (
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted">
          <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        </div>
      )}
      <div className="min-w-0">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="text-sm font-medium break-words">{value}</p>
      </div>
    </div>
  );
}
