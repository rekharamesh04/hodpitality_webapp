import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { popup } from '@/lib/popup';
import { getFriendlyErrorMessage } from '@/lib/utils';
import { QUERY_KEYS } from '@/constants';
import { intakeService, type CardImage, type IntakeSettings, type IntakeSettingsKey, type VerifyIdInput } from '@/services/intake.service';
import type { PersonEntity } from '@/services/document.service';
import type { QuestionnaireAnswers } from '@/constants/intake';
import type { LicenceRead } from '@/lib/licence-barcode';
import { documentKeys } from './usePersonDocuments';

export const intakeKeys = {
  settings: ['settings', 'intake'] as const,
  person: (personId: string) => ['person-intake', personId] as const,
};

export function useIntakeSettings(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: intakeKeys.settings,
    queryFn: intakeService.getSettings,
    enabled: options.enabled ?? true,
    staleTime: 60_000,
  });
}

export function useUpdateIntakeSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<Pick<IntakeSettings, IntakeSettingsKey>>) =>
      intakeService.updateSettings(input),
    onSuccess: (data) => {
      qc.setQueryData(intakeKeys.settings, data);
      popup.success('Check-in intake updated');
    },
    onError: (err: any) => popup.error(err?.backendMessage ?? getFriendlyErrorMessage(err, 'Could not save the intake settings')),
  });
}

/**
 * Everything on file for one person. The routes resolve guests and customers alike, so the key is
 * the person's id. Photos come back as signed links that expire, hence the short staleTime.
 */
export function usePersonIntake(entity: PersonEntity, personId: string, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: intakeKeys.person(personId),
    queryFn: () => intakeService.get(entity, personId),
    enabled: !!personId && (options.enabled ?? true),
    staleTime: 60_000,
  });
}

/** After any intake change: the intake itself, the person (insurance, allergy notes), their files, today's visits. */
function useRefreshIntake(entity: PersonEntity, personId: string) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: intakeKeys.person(personId) });
    qc.invalidateQueries({ queryKey: documentKeys.person(entity, personId) });
    qc.invalidateQueries({ queryKey: entity === 'customer' ? QUERY_KEYS.CUSTOMER_DETAIL(personId) : QUERY_KEYS.GUEST_DETAIL(personId) });
    qc.invalidateQueries({ queryKey: QUERY_KEYS.APPOINTMENTS });
  };
}

function onFail(fallback: string) {
  return (err: any) => popup.error(err?.backendMessage ?? getFriendlyErrorMessage(err, fallback));
}

export function useScanId(entity: PersonEntity, personId: string) {
  const refresh = useRefreshIntake(entity, personId);
  return useMutation({
    mutationFn: ({ front, back, barcode = null }: { front: CardImage; back: CardImage | null; barcode?: LicenceRead | null }) =>
      intakeService.scanId(entity, personId, front, back, 'desk', barcode),
    onSuccess: () => { refresh(); popup.success('ID added — verify it against the person'); },
    onError: onFail('Could not add the ID'),
  });
}

/** The desk saves the ID from its barcode alone: no photos. */
export function useSaveIdFromBarcode(entity: PersonEntity, personId: string) {
  const refresh = useRefreshIntake(entity, personId);
  return useMutation({
    mutationFn: (barcode: LicenceRead) => intakeService.saveIdFromBarcode(entity, personId, barcode, 'desk'),
    onSuccess: () => { refresh(); popup.success('ID saved from its barcode — check it against the person'); },
    onError: onFail('Could not save the ID'),
  });
}

export function useVerifyId(entity: PersonEntity, personId: string) {
  const refresh = useRefreshIntake(entity, personId);
  return useMutation({
    mutationFn: (input: VerifyIdInput) => intakeService.verifyId(entity, personId, input),
    onSuccess: (_, input) => { refresh(); popup.success('fromRead' in input ? 'ID confirmed' : 'ID verified'); },
    onError: onFail('Could not verify the ID'),
  });
}

export function useRemoveId(entity: PersonEntity, personId: string) {
  const refresh = useRefreshIntake(entity, personId);
  return useMutation({
    mutationFn: () => intakeService.removeId(entity, personId),
    onSuccess: () => { refresh(); popup.success('ID removed — check-in will ask for it again'); },
    onError: onFail('Could not remove the ID'),
  });
}

export function useScanInsuranceCard(entity: PersonEntity, personId: string) {
  const refresh = useRefreshIntake(entity, personId);
  return useMutation({
    mutationFn: ({ front, back }: { front: CardImage; back: CardImage | null }) =>
      intakeService.scanInsuranceCard(entity, personId, front, back, 'desk'),
    onSuccess: () => { refresh(); popup.success('Insurance card added'); },
    onError: onFail('Could not add the insurance card'),
  });
}

export function useSetInsurance(entity: PersonEntity, personId: string) {
  const refresh = useRefreshIntake(entity, personId);
  return useMutation({
    mutationFn: (status: 'none' | 'unchanged') => intakeService.setInsurance(entity, personId, status, 'desk'),
    onSuccess: (_, status) => {
      refresh();
      popup.success(status === 'none' ? 'Recorded: no insurance (self-pay)' : 'Insurance confirmed for today');
    },
    onError: onFail('Could not save the insurance'),
  });
}

export function useSubmitQuestionnaire(entity: PersonEntity, personId: string) {
  const refresh = useRefreshIntake(entity, personId);
  return useMutation({
    mutationFn: ({ answers, appointmentId }: { answers: QuestionnaireAnswers; appointmentId?: string }) =>
      intakeService.submitQuestionnaire(entity, personId, answers, appointmentId),
    onSuccess: () => { refresh(); popup.success('Questionnaire saved'); },
    onError: onFail('Could not save the questionnaire'),
  });
}
