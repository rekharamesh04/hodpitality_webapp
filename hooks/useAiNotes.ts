import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { popup } from '@/lib/popup';
import { getFriendlyErrorMessage } from '@/lib/utils';
import { isPending, type AiCodesResult } from '@/lib/ai-notes';
import { aiNoteService } from '@/services/ai-note.service';

export const aiNoteKeys = {
  all: ['ai-notes'] as const,
  visit: (appointmentId: string) => ['ai-notes', appointmentId] as const,
};

/** This visit's AI notes. Polls every 5 s while one is being written. */
export function useAiNotes(appointmentId: string | undefined) {
  return useQuery({
    queryKey: aiNoteKeys.visit(appointmentId ?? ''),
    queryFn: () => aiNoteService.list(appointmentId!),
    enabled: !!appointmentId,
    refetchInterval: (query) => (query.state.data?.data.some((n) => isPending(n.status)) ? 5000 : false),
    // A clinic without the feature just gets { enabled: false }; never retry into a 403.
    retry: false,
  });
}

/** Create the note, upload its audio, and say so — undoing the note if the upload fails. */
export function useRecordAiNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ appointmentId, template, audio }: { appointmentId: string; template: string; audio: Blob }) => {
      const { note, upload } = await aiNoteService.start(appointmentId, template);
      try {
        await aiNoteService.upload(upload.url, upload.headers, audio);
      } catch (err) {
        await aiNoteService.discard(note.id).catch(() => undefined);
        throw err;
      }
      return aiNoteService.uploaded(note.id);
    },
    onSettled: (_d, _e, vars) => qc.invalidateQueries({ queryKey: aiNoteKeys.visit(vars.appointmentId) }),
    onError: (err: any) =>
      popup.error(err?.backendMessage ?? getFriendlyErrorMessage(err, 'Could not send the recording. Please try again.')),
  });
}

export function useMarkAiNoteUsed() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: { id: string; appointmentId: string }) => aiNoteService.markUsed(id),
    onSettled: (_d, _e, vars) => qc.invalidateQueries({ queryKey: aiNoteKeys.visit(vars.appointmentId) }),
  });
}

export function useDiscardAiNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: { id: string; appointmentId: string }) => aiNoteService.discard(id),
    onSuccess: () => popup.success('AI draft discarded'),
    onError: (err: any) => popup.error(err?.backendMessage ?? getFriendlyErrorMessage(err, 'Could not discard the draft')),
    onSettled: (_d, _e, vars) => qc.invalidateQueries({ queryKey: aiNoteKeys.visit(vars.appointmentId) }),
  });
}

/** Billing codes for typed notes: start, then wait (up to ~90 s) for the answer. */
export function useSuggestCodes() {
  return useMutation({
    mutationFn: async ({ appointmentId, text }: { appointmentId: string; text: string }): Promise<AiCodesResult> => {
      const { jobId } = await aiNoteService.startCodes(appointmentId, text);
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const result = await aiNoteService.getCodes(jobId);
        if (result.status !== 'processing') return result;
      }
      return { jobId, status: 'failed', error: 'The code suggestions took too long. Please try again.' };
    },
    onError: (err: any) =>
      popup.error(err?.backendMessage ?? getFriendlyErrorMessage(err, 'Could not suggest codes')),
  });
}
