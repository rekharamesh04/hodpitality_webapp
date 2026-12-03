import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/axios';
import type { PhoneCall, PhoneCallSummary } from '@/lib/phone-ai';

export interface PhoneCallFilters {
  from?: string;
  to?: string;
  outcome?: string;
}

export const phoneCallKeys = {
  all: ['phone-calls'] as const,
  list: (filters: PhoneCallFilters) => ['phone-calls', 'list', filters] as const,
};

/** GET /phone-calls — the Phone AI call log (administrators). Refreshes every 30 seconds. */
export function usePhoneCalls(filters: PhoneCallFilters, enabled = true) {
  return useQuery({
    queryKey: phoneCallKeys.list(filters),
    queryFn: async () => {
      const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
      const res = await api.get('/phone-calls', { params });
      return res.data as { data: PhoneCall[]; total: number; summary: PhoneCallSummary };
    },
    enabled,
    refetchInterval: 30_000,
  });
}

/** PUT /phone-calls/{id}/review — mark a call as checked by staff (or undo). */
export function useReviewPhoneCall() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reviewed }: { id: string; reviewed: boolean }) =>
      (await api.put(`/phone-calls/${id}/review`, { reviewed })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: phoneCallKeys.all }),
  });
}
