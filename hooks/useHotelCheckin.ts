import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { popup } from '@/lib/popup';
import { getFriendlyErrorMessage } from '@/lib/utils';
import { QUERY_KEYS } from '@/constants';
import { hotelCheckinService, type HotelSettingsUpdate, type RegistrationInput } from '@/services/hotel-checkin.service';
import type { PersonEntity } from '@/services/document.service';
import type { IncidentalsCard, Vehicle } from '@/constants/hotel-checkin';
import { intakeKeys } from './useIntake';
import { documentKeys } from './usePersonDocuments';

export const hotelKeys = {
  // Its own key: the same route answers a hospital with a different shape.
  settings: ['settings', 'intake', 'hotel'] as const,
};

export function useHotelSettings(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: hotelKeys.settings,
    queryFn: hotelCheckinService.getSettings,
    enabled: options.enabled ?? true,
    staleTime: 60_000,
  });
}

export function useUpdateHotelSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: HotelSettingsUpdate) => hotelCheckinService.updateSettings(input),
    onSuccess: (data) => {
      qc.setQueryData(hotelKeys.settings, data);
      popup.success('Guest check-in settings saved');
    },
    onError: (err: any) => popup.error(err?.backendMessage ?? getFriendlyErrorMessage(err, 'Could not save the check-in settings')),
  });
}

/**
 * Everything on file for one hotel guest. Shares its key with the hospital intake, so the licence
 * dialogs (useScanId, useVerifyId, useRemoveId) refresh it too.
 */
export function useHotelPersonIntake(entity: PersonEntity, personId: string, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: intakeKeys.person(personId),
    queryFn: () => hotelCheckinService.get(entity, personId),
    enabled: !!personId && (options.enabled ?? true),
    staleTime: 60_000,
  });
}

function useRefresh(entity: PersonEntity, personId: string) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: intakeKeys.person(personId) });
    qc.invalidateQueries({ queryKey: documentKeys.person(entity, personId) });
    qc.invalidateQueries({ queryKey: QUERY_KEYS.APPOINTMENTS });
  };
}

function onFail(fallback: string) {
  return (err: any) => popup.error(err?.backendMessage ?? getFriendlyErrorMessage(err, fallback));
}

export function useCreateRegistration(entity: PersonEntity, personId: string) {
  const refresh = useRefresh(entity, personId);
  return useMutation({
    mutationFn: async (
      input: Omit<RegistrationInput, 'signature'> & { signatureDataUrl?: string; card?: IncidentalsCard; appointmentId?: string },
    ) => {
      const { signatureDataUrl, ...rest } = input;
      const signature = signatureDataUrl ? await hotelCheckinService.uploadSignature(signatureDataUrl) : undefined;
      return hotelCheckinService.createRegistration(entity, personId, { ...rest, ...(signature ? { signature } : {}) });
    },
    onSuccess: () => { refresh(); popup.success('Registration saved'); },
    onError: onFail('Could not save the registration'),
  });
}

export function useUpdateRegistration(entity: PersonEntity, personId: string) {
  const refresh = useRefresh(entity, personId);
  return useMutation({
    mutationFn: ({ registrationId, ...input }: { registrationId: string; vehicle?: Vehicle; card?: IncidentalsCard | null }) =>
      hotelCheckinService.updateRegistration(entity, personId, registrationId, input),
    onSuccess: (_, input) => {
      refresh();
      popup.success(input.card === null ? 'Card removed' : input.card ? 'Card recorded' : 'Car updated');
    },
    onError: onFail('Could not save the change'),
  });
}
