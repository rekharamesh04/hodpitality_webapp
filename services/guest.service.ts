import api from '@/lib/axios';
import { FACE_NOTICE_VERSION } from '@/constants/face-notice';
import { unwrapList } from '@/lib/axios';
import { API_ENDPOINTS } from '@/constants';
import { uploadService } from './upload.service';
import type { Guest, PaginatedResponse, PatientInsurance, TableFilters } from '@/types';
import type { PersonDeleteResult, RemovedCounts } from '@/lib/person-delete';

export type GuestListResponse = PaginatedResponse<Guest>;

export interface FaceEnrollResult {
  success: boolean;
  message?: string;
  faceId?: string;
  face_photo_url?: string;
}

export interface FaceEnrollOptions {
  /** Company admin only: enrol even though this face already belongs to another record. */
  allowDuplicate?: boolean;
  /** The person agreed to face recognition just now (otherwise recorded as staff-attested). */
  consent?: boolean;
  /** Who agreed: the person, or a parent/guardian for them. Stored on the consent record. */
  consentGivenBy?: 'self' | 'guardian';
}

export function faceEnrollFlags(options: FaceEnrollOptions): Record<string, boolean | string> {
  const flags: Record<string, boolean | string> = {};
  if (options.allowDuplicate) flags.allowDuplicate = true;
  if (options.consent) {
    flags.consent = true;
    // Which notice they were shown, so the consent record says what they agreed to.
    flags.consentNoticeVersion = FACE_NOTICE_VERSION;
    if (options.consentGivenBy) flags.consentGivenBy = options.consentGivenBy;
  }
  return flags;
}

export interface GuestFilters extends TableFilters {
  category?: string;
}

export interface CreateGuestPayload {
  name: string;
  email: string;
  phone: string;
  /** Required by the backend — a create without it is rejected with 400. */
  address: string;
  category?: Guest['category'];
  notes?: string;
  /** Agreed to appointment reminders by text message. */
  smsConsent?: boolean;
  /** Rarely set directly by the Guest form (the backend defaults these) — used by the registration workflow, which seeds a guest record ahead of check-in. */
  status?: Guest['status'];
  checkedIn?: boolean;
  registrationDate?: string;
  tags?: string[];
  /**
   * Family and school (constants/family.ts). With a `guardianId`, `email` and `phone` may be
   * empty: the hospital writes to the guardian. On update, an empty string clears the field.
   */
  dateOfBirth?: string;
  guardianId?: string;
  guardianRelationship?: string;
  schoolName?: string;
  schoolGrade?: string;
  schoolEmail?: string;
  /** Clinical industries only. On update, `{}` clears it; leaving it out leaves it alone. */
  insurance?: PatientInsurance;
}

export type UpdateGuestPayload = Partial<CreateGuestPayload> & {
  /** The pharmacy this patient's prescriptions are sent to by default. */
  preferredPharmacyTenantId?: string;
  preferredPharmacyName?: string;
  /** Record (true, with who gave it) or withdraw (false) permission to send notes to the school. */
  schoolShareConsent?: boolean;
  schoolShareConsentGivenBy?: string;
  /** YYYY-MM-DD; empty means until withdrawn. */
  schoolShareConsentExpires?: string;
};

export interface GuestExportResult {
  downloadUrl?: string;
  data?: Guest[];
}

function buildParams(filters: GuestFilters): URLSearchParams {
  const p = new URLSearchParams();
  if (filters.page)     p.set('page',   String(filters.page));
  if (filters.limit)    p.set('limit',  String(filters.limit));
  if (filters.search)   p.set('search', filters.search);
  if (filters.category) p.set('category', filters.category);
  return p;
}

export const guestService = {
  async getGuests(filters: GuestFilters = {}): Promise<GuestListResponse> {
    const params = buildParams({ limit: 20, ...filters });
    const { data } = await api.get<GuestListResponse>(
      `${API_ENDPOINTS.GUESTS}?${params}`
    );
    return data;
  },

  async getGuest(id: string): Promise<Guest> {
    const { data } = await api.get<Guest>(`${API_ENDPOINTS.GUESTS}/${id}`);
    return data;
  },

  async createGuest(input: CreateGuestPayload): Promise<Guest> {
    const { data } = await api.post<Guest>(API_ENDPOINTS.GUESTS, input);
    return data;
  },

  async updateGuest(id: string, input: UpdateGuestPayload): Promise<Guest> {
    const { data } = await api.put<Guest>(`${API_ENDPOINTS.GUESTS}/${id}`, input);
    return data;
  },

  /** Deletes the person and everything that is theirs (payments are kept); returns what went. */
  async deleteGuest(id: string): Promise<PersonDeleteResult> {
    const { data } = await api.delete<PersonDeleteResult>(`${API_ENDPOINTS.GUESTS}/${id}`);
    return data ?? {};
  },

  async bulkDeleteGuests(ids: string[]): Promise<{ success: boolean; deleted: string[]; removed?: RemovedCounts }> {
    const { data } = await api.delete<{ success: boolean; deleted: string[]; removed?: RemovedCounts }>(
      `${API_ENDPOINTS.GUESTS}/bulk`, { data: { ids } }
    );
    return data;
  },

  async bulkImportGuests(guests: Array<Partial<Guest>>): Promise<{ imported: number; errors: Array<{ index: number; error: string }> }> {
    const { data } = await api.post<{ imported: number; errors: Array<{ index: number; error: string }> }>(
      `${API_ENDPOINTS.GUESTS}/bulk-import`,
      { guests }
    );
    return data;
  },

  /** Export returns the rows themselves — `downloadUrl` is always null, so never advertise a file link. */
  async exportGuests(): Promise<GuestExportResult> {
    const { data } = await api.get(`${API_ENDPOINTS.GUESTS}/export`);
    const list = unwrapList<Guest>(data);
    return list.length ? { data: list } : {};
  },

  /**
   * Enrolls the captured photo as this guest's face. The image goes to S3 first and is indexed
   * by its `s3_key`; re-enrolling replaces the previous face rather than adding a second one.
   */
  async enrollFace(guestId: string, imageDataUrl: string, options: FaceEnrollOptions = {}): Promise<FaceEnrollResult> {
    console.log('[GUEST-FACE] Step 1: Starting face enrollment for guest:', guestId);

    let s3Key: string;
    try {
      s3Key = await uploadService.uploadImageDataUrl(imageDataUrl, 'face_enroll_guest');
      console.log('[GUEST-FACE] Step 2: S3 upload complete. s3_key:', s3Key);
    } catch (err: any) {
      console.error('[GUEST-FACE] S3 upload FAILED:', err?.message);
      throw err;
    }

    try {
      const endpoint = `${API_ENDPOINTS.GUESTS}/${guestId}/face`;
      console.log('[GUEST-FACE] Step 3: Calling POST', endpoint, '{ s3_key:', s3Key, '}');
      const { data } = await api.post(endpoint, { s3_key: s3Key, ...faceEnrollFlags(options) });
      console.log('[GUEST-FACE] Step 4: API response ✅', JSON.stringify(data));
      return data;
    } catch (err: any) {
      const status = err?.response?.status;
      const msg = err?.response?.data?.error ?? err?.response?.data?.message ?? err?.message;
      console.error('[GUEST-FACE] Face enroll API FAILED — status:', status, 'error:', msg);
      throw err;
    }
  },

  async unenrollFace(guestId: string): Promise<void> {
    const endpoint = `${API_ENDPOINTS.GUESTS}/${guestId}/face`;
    console.log('[GUEST-FACE] Unenrolling face — DELETE', endpoint);
    try {
      await api.delete(endpoint);
      console.log('[GUEST-FACE] Unenroll success ✅');
    } catch (err: any) {
      const status = err?.response?.status;
      const msg = err?.response?.data?.error ?? err?.response?.data?.message ?? err?.message;
      console.error('[GUEST-FACE] Unenroll FAILED — status:', status, 'error:', msg);
      throw err;
    }
  },

  /**
   * Records that this person declined face recognition. The backend answers a refusal with 403
   * after writing the consent record, so that answer is the success case here; nothing is sent
   * to Rekognition.
   */
  async recordFaceDeclined(id: string): Promise<void> {
    try {
      await api.post(`${API_ENDPOINTS.GUESTS}/${id}/face`, { consent: false, consentMethod: 'declined_at_desk' });
    } catch (err: any) {
      if (err?.response?.status === 403) return;
      throw err;
    }
  },
};
