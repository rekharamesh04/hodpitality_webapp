import api from '@/lib/axios';
import { API_ENDPOINTS } from '@/constants';
import { uploadService } from './upload.service';
import type { PersonEntity } from './document.service';
import type { IdBarcodeCheck, IntakeFile, UploadedSide } from './intake.service';
import type { IdStatus, IdType, IntakeSource } from '@/constants/intake';
import type { CardBrand, HotelStep, IncidentalsCard, Vehicle, WifiDetails } from '@/constants/hotel-checkin';

/** What a hotel's check-in asks for (GET /settings/intake for a hotel). */
export interface HotelSettings {
  available: boolean;
  kind: 'hotel';
  isDefault?: boolean;
  requireId: boolean;
  requireCard: boolean;
  requireVehicle: boolean;
  requireSignature: boolean;
  /** The kiosk reads the barcode on a US licence and saves the licence from it (off unless the hotel turns it on). */
  readIdBarcode: boolean;
  /** The hold placed on the card for incidentals; null when the hotel has not set an amount. */
  incidentalsHold: number | null;
  wifi: WifiDetails;
  /** The registration card's wording the guest signs. */
  terms: string;
  termsIsDefault: boolean;
}

export type HotelSettingsUpdate = Partial<Pick<HotelSettings, 'requireId' | 'requireCard' | 'requireVehicle' | 'requireSignature' | 'readIdBarcode'>> & {
  incidentalsHold?: number | null;
  wifi?: WifiDetails;
  /** Empty or null goes back to the default wording. */
  terms?: string | null;
};

export interface HotelRegistration {
  id: string;
  personId: string;
  checkinId?: string;
  appointmentId?: string;
  source?: IntakeSource;
  vehicle?: Vehicle;
  incidentalsAgreed?: boolean;
  incidentalsHold?: number;
  /** Exactly what the guest was shown when they agreed or signed. */
  terms?: string;
  signedAt?: string;
  signature?: IntakeFile;
  card?: IncidentalsCard & { brandLabel?: string; recordedAt?: string; recordedBy?: string };
  recordedBy?: string;
  createdAt?: string;
  updatedAt?: string;
  updatedBy?: string;
}

/** The kiosk's view: statuses only — it faces the lobby. */
export interface HotelIntakeStatus {
  personId: string;
  kind: 'hotel';
  settings: HotelSettings;
  steps: HotelStep[];
  id: { status: IdStatus };
  registration: { registeredToday: boolean };
}

/** The desk's view: everything on file. */
export interface HotelPersonIntake extends HotelIntakeStatus {
  id: {
    status: IdStatus;
    idType?: IdType;
    idTypeLabel?: string;
    expiresOn?: string;
    idLast4?: string;
    uploadedAt?: string;
    source?: IntakeSource;
    verifiedAt?: string;
    verifiedBy?: string;
    verifiedFrom?: 'barcode' | 'typed';
    /** What the kiosk read from the licence's barcode, when the hotel reads them. */
    read?: IdBarcodeCheck;
    documents: IntakeFile[];
  };
  vehicle: (Vehicle & { updatedAt?: string; source?: IntakeSource }) | null;
  registration: {
    registeredToday: boolean;
    latest: HotelRegistration | null;
    history: HotelRegistration[];
  };
}

/** What the kiosk sends with the check-in, and the desk with its own registration. */
export interface RegistrationInput {
  vehicle?: Vehicle;
  incidentalsAgreed?: boolean;
  signature?: UploadedSide;
  /** The wording and hold the guest was shown: the API refuses a signature under words that changed. */
  terms?: string;
  incidentalsHold?: number | null;
}

function base(entity: PersonEntity, personId: string): string {
  return `${entity === 'customer' ? API_ENDPOINTS.CUSTOMERS : API_ENDPOINTS.GUESTS}/${personId}/intake`;
}

export const hotelCheckinService = {
  async getSettings(): Promise<HotelSettings> {
    const { data } = await api.get<HotelSettings>(API_ENDPOINTS.SETTINGS.INTAKE);
    return data;
  },

  async updateSettings(input: HotelSettingsUpdate): Promise<HotelSettings> {
    const { data } = await api.put<HotelSettings>(API_ENDPOINTS.SETTINGS.INTAKE, input);
    return data;
  },

  async getStatus(entity: PersonEntity, personId: string): Promise<HotelIntakeStatus> {
    const { data } = await api.get<HotelIntakeStatus>(`${base(entity, personId)}?view=status`);
    return data;
  },

  async get(entity: PersonEntity, personId: string): Promise<HotelPersonIntake> {
    const { data } = await api.get<HotelPersonIntake>(base(entity, personId));
    return data;
  },

  /** Puts a signature (a PNG drawn on screen) in the organisation's private documents folder. */
  async uploadSignature(dataUrl: string): Promise<UploadedSide> {
    const s3Key = await uploadService.uploadImageDataUrl(dataUrl, 'signature', 'document');
    const contentType = /^data:([^;,]+)/.exec(dataUrl)?.[1] ?? 'image/png';
    return { s3_key: s3Key, contentType, fileName: `signature.${contentType === 'image/png' ? 'png' : 'jpg'}` };
  },

  /** A stay's registration taken at the desk; it joins the guest's booking today when there is one. */
  async createRegistration(
    entity: PersonEntity, personId: string, input: RegistrationInput & { card?: IncidentalsCard; appointmentId?: string },
  ): Promise<HotelPersonIntake> {
    const { data } = await api.post<HotelPersonIntake>(`${base(entity, personId)}/registration`, input);
    return data;
  },

  /** Correct the car, record the card the desk took, or (card: null) remove a card recorded by mistake. */
  async updateRegistration(
    entity: PersonEntity, personId: string, registrationId: string,
    input: { vehicle?: Vehicle; card?: IncidentalsCard | null },
  ): Promise<HotelPersonIntake> {
    const { data } = await api.put<HotelPersonIntake>(`${base(entity, personId)}/registration/${registrationId}`, input);
    return data;
  },
};

export type { CardBrand };
