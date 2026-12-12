import api from '@/lib/axios';
import { unwrapList, FULL_LIST_LIMIT } from '@/lib/axios';
import { API_ENDPOINTS } from '@/constants';
import { uploadService } from './upload.service';
import type { CheckIn, CheckInStats, TableFilters } from '@/types';
import type { QuestionnaireAnswers } from '@/constants/intake';
import type { RegistrationInput } from './hotel-checkin.service';

/** What POST /check-ins answers: the visit, and how its questionnaire or registration went. */
type CheckInReply = CheckIn & {
  intakeId?: string; intakeSaved?: boolean; intakeUrgent?: string[];
  registrationId?: string; registrationSaved?: boolean;
};

export interface CheckInFilters extends TableFilters {
  /** One person's visits — their history on the profile page. */
  guestId?: string;
}

/** A person whose enrolled face matched, as the backend describes them. */
export interface FaceMatch {
  id: string;
  entityType: 'GUEST' | 'CUSTOMER';
  name: string;
  email?: string;
  phone?: string;
  similarity: number;
  photoUrl?: string;
}

export interface FaceLookupResult {
  success: boolean;
  guestId?: string;
  guestName?: string;
  matchConfidence?: number;
  /** Best first. More than one means the same person was registered twice. */
  matches: FaceMatch[];
}

export interface FacialCheckInResult {
  success: boolean;
  message?: string;
  error?: string;
  guestId?: string;
  guestName?: string;
  matchConfidence?: number;
  matchThreshold?: number;
  checkin?: CheckIn;
}

function buildParams(filters: CheckInFilters): URLSearchParams {
  const p = new URLSearchParams();
  if (filters.status) p.set('status', filters.status);
  if (filters.search) p.set('search', filters.search);
  if (filters.guestId) p.set('guestId', filters.guestId);
  p.set('limit', String(filters.limit ?? FULL_LIST_LIMIT));
  if (filters.page) p.set('page', String(filters.page));
  return p;
}

export const checkInService = {
  /** The Check-ins page filters and pages this set in the browser, so it asks for the whole list rather than one server page. */
  async getCheckIns(filters: CheckInFilters = {}): Promise<CheckIn[]> {
    const p = buildParams(filters);
    const { data } = await api.get(`${API_ENDPOINTS.CHECK_INS}?${p}`);
    return unwrapList<CheckIn>(data);
  },

  async getStats(): Promise<CheckInStats> {
    const { data } = await api.get<CheckInStats>(
      `${API_ENDPOINTS.CHECK_INS}/stats`
    );
    return data;
  },

  /**
   * POST /check-ins. With `appointmentId` the visit is matched to that booking, which the
   * backend marks arrived and stamps with the arrival time — the OPD queue's token order.
   *
   * `intake` is the visit's questionnaire (a hospital's kiosk): saved with the check-in, on the
   * visit it matches. `intakeSaved: false` in the reply means the visit was logged but the answers
   * were not — the patient should give them to the desk.
   *
   * `registration` is a hotel stay's car, agreement to the incidentals hold and signature (a
   * hotel's kiosk), the same way: `registrationSaved: false` means the guest is checked in but
   * should sign at the desk. A 409 TERMS_CHANGED means the hotel changed its terms while the guest
   * was signing; nothing was written.
   */
  async checkIn(payload: {
    guestId?: string; method?: string; venue?: string; event?: string; appointmentId?: string;
    intake?: QuestionnaireAnswers; intakeSource?: 'kiosk' | 'desk';
    registration?: RegistrationInput; registrationSource?: 'kiosk' | 'desk';
  }): Promise<CheckInReply> {
    const { data } = await api.post<CheckInReply>(API_ENDPOINTS.CHECK_INS, {
      ...payload,
      checkInMethod: payload.method ?? 'Manual',
    });
    return data;
  },

  async quickCheckIn(payload: { guestId: string; method?: string; venue?: string }): Promise<CheckIn> {
    const { data } = await api.post<CheckIn>(`${API_ENDPOINTS.CHECK_INS}/quick`, {
      guestId: payload.guestId,
      method: payload.method ?? 'Manual',
      venue: payload.venue ?? 'Lobby',
    });
    return data;
  },

  async checkInByQr(qrCode: string, venue?: string): Promise<CheckIn> {
    const { data } = await api.post<CheckIn>(`${API_ENDPOINTS.CHECK_INS}/qr`, { qrCode, venue });
    return data;
  },

  /**
   * Facial check-in. The captured photo goes to S3 first and only its object key is posted — the
   * contract the backend's Rekognition handler expects, and what the mobile app sends.
   *
   * Failures arrive as real HTTP codes, not a 200 body flag: 400 no face in the image,
   * 404 no matching enrolment, 409 this guest already checked in for the event today.
   */
  async checkInByFacial(payload: { image: string; venue?: string; eventId?: string }): Promise<FacialCheckInResult> {
    const s3Key = await uploadService.uploadImageDataUrl(payload.image, 'face_checkin', 'face_scan');
    const { data } = await api.post(`${API_ENDPOINTS.CHECK_INS}/facial-recognition`, {
      s3_key: s3Key,
      venue: payload.venue,
      eventId: payload.eventId,
    });
    return data;
  },

  /**
   * Who does this face belong to? Same endpoint as facial check-in with `lookupOnly`, so
   * nothing is written — no visit is logged. 404 means nobody here has this face enrolled.
   */
  async findByFace(image: string): Promise<FaceLookupResult> {
    const s3Key = await uploadService.uploadImageDataUrl(image, 'face_lookup', 'face_scan');
    const { data } = await api.post(`${API_ENDPOINTS.CHECK_INS}/facial-recognition`, {
      s3_key: s3Key,
      lookupOnly: true,
    });
    return { ...data, matches: Array.isArray(data?.matches) ? data.matches : [] };
  },

  /** POST /check-ins/checkout — ends every open visit for this person (the kiosk's "Check out"). */
  async checkOutGuest(guestId: string, note?: string): Promise<{ success?: boolean; closed?: number }> {
    const { data } = await api.post(`${API_ENDPOINTS.CHECK_INS}/checkout`, note ? { guestId, note } : { guestId });
    return data ?? {};
  },

  /** Only flags the record as printed — the browser does the actual printing. */
  async printBadge(checkInId: string): Promise<{ printed: boolean }> {
    const { data } = await api.post<{ printed: boolean }>(
      `${API_ENDPOINTS.CHECK_INS}/${checkInId}/badge`
    );
    return data;
  },
};
