import api from '@/lib/axios';
import type { AiCodesResult, AiNote, AiNotesList } from '@/lib/ai-notes';

/** AI notes (Amazon Connect Health). See lib/ai-notes.ts and app/ai_notes.py in the API. */
export const aiNoteService = {
  list: async (appointmentId: string): Promise<AiNotesList> =>
    (await api.get(`/appointments/${appointmentId}/ai-notes`)).data,

  /** A new note plus a ten-minute link to upload exactly its audio. */
  start: async (appointmentId: string, template: string): Promise<{
    note: AiNote; upload: { url: string; method: 'PUT'; headers: Record<string, string> }; maxSeconds: number;
  }> => (await api.post(`/appointments/${appointmentId}/ai-notes`, { template })).data,

  /** Straight to the bucket — not through our API, and without our sign-in token. */
  upload: async (url: string, headers: Record<string, string>, audio: Blob): Promise<void> => {
    const res = await fetch(url, { method: 'PUT', headers, body: audio });
    if (!res.ok) throw new Error(`Upload failed (${res.status})`);
  },

  uploaded: async (id: string): Promise<AiNote> => (await api.post(`/ai-notes/${id}/uploaded`, {})).data,
  markUsed: async (id: string): Promise<AiNote> => (await api.put(`/ai-notes/${id}`, { used: true })).data,
  discard: async (id: string): Promise<void> => { await api.delete(`/ai-notes/${id}`); },

  startCodes: async (appointmentId: string, text: string): Promise<AiCodesResult> =>
    (await api.post(`/appointments/${appointmentId}/ai-codes`, { text })).data,
  getCodes: async (jobId: string): Promise<AiCodesResult> => (await api.get(`/ai-codes/${jobId}`)).data,
};
