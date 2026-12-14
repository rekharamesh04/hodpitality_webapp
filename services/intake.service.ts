import api from '@/lib/axios';
import { API_ENDPOINTS } from '@/constants';
import { uploadService } from './upload.service';
import type { PersonEntity } from './document.service';
import type {
  CardSide, IdStatus, IdType, InsuranceStatus, IntakeSource, IntakeStep, QuestionnaireAnswers, UrgentSymptom,
} from '@/constants/intake';
import type { PatientInsurance } from '@/types';
import type { LicenceIdType, LicenceRead } from '@/lib/licence-barcode';

/** What a hospital's check-in asks for. `available` is false for every other industry. */
export interface IntakeSettings {
  available: boolean;
  isDefault: boolean;
  requireId: boolean;
  requireInsurance: boolean;
  requireQuestionnaire: boolean;
  /** Read the barcode on the back of a US driver's license or state ID, to check the ID (kiosk and desk). */
  readIdBarcode: boolean;
  /** Let the desk fill in a patient's name, birth date and address from a licence's barcode. */
  fillFromIdBarcode: boolean;
}

export type IntakeSettingsKey = 'requireId' | 'requireInsurance' | 'requireQuestionnaire' | 'readIdBarcode' | 'fillFromIdBarcode';

/**
 * What the kiosk read from the ID's barcode, as staff see it: the ID's details, and whether the name and
 * birth date on the card match the record. The card's name and birth date themselves are never kept.
 */
export interface IdBarcodeCheck {
  method: 'barcode';
  idType: LicenceIdType;
  idTypeLabel?: string;
  expiresOn: string;
  idLast4?: string;
  issuer?: string;
  nameMatches: boolean;
  /** null: the record or the card has no birth date to compare. */
  birthDateMatches: boolean | null;
  readAt?: string;
}

export interface IntakeFile {
  id: string;
  side?: CardSide;
  /** Freshly signed on every read; expires, so never store it. */
  url?: string;
  contentType?: string;
  fileName?: string;
  created_at?: string;
  source?: IntakeSource;
}

export interface QuestionnaireRecord {
  id: string;
  personId: string;
  personName?: string;
  checkinId?: string;
  appointmentId?: string;
  source?: IntakeSource;
  /** Missing, with the questions below, when an urgent symptom sent the patient straight to the desk. */
  reason?: string;
  symptoms?: { has: boolean; details?: string };
  conditions?: { has: boolean; details?: string };
  medications?: { has: boolean; details?: string };
  allergies?: { has: boolean; details?: string };
  urgent?: UrgentSymptom[];
  /** False when the patient was sent to the desk before answering everything. */
  complete?: boolean;
  recordedBy?: string;
  createdAt?: string;
}

/** The kiosk's view: statuses only — it faces the waiting room. */
export interface IntakeStatus {
  personId: string;
  settings: IntakeSettings;
  steps: IntakeStep[];
  id: { status: IdStatus };
  insurance: { status: InsuranceStatus; confirmedToday: boolean };
  questionnaire: { answeredToday: boolean };
}

/** The desk's view: everything on file. */
export interface PersonIntake extends IntakeStatus {
  id: {
    status: IdStatus;
    idType?: IdType;
    idTypeLabel?: string;
    expiresOn?: string;
    idLast4?: string;
    uploadedAt?: string;
    uploadedBy?: string;
    source?: IntakeSource;
    verifiedAt?: string;
    verifiedBy?: string;
    /** How staff verified it: by confirming the barcode's details, or by typing them. */
    verifiedFrom?: 'barcode' | 'typed';
    read?: IdBarcodeCheck;
    documents: IntakeFile[];
  };
  insurance: {
    status: InsuranceStatus;
    confirmedToday: boolean;
    confirmedAt?: string | null;
    details: PatientInsurance;
    card: { uploadedAt?: string; uploadedBy?: string; source?: IntakeSource; documents: IntakeFile[] } | null;
  };
  questionnaire: {
    answeredToday: boolean;
    latest: QuestionnaireRecord | null;
    history: QuestionnaireRecord[];
  };
}

export type VerifyIdInput = { idType: IdType; expiresOn: string; idLast4?: string } | { fromRead: true };

/** One side of a card, uploaded and ready to file. */
export interface UploadedSide {
  s3_key: string;
  contentType: string;
  fileName: string;
  size?: number;
}

/** A photo taken on screen (a data URL) or a file chosen at the desk. */
export type CardImage = { dataUrl: string } | { file: File };

function base(entity: PersonEntity, personId: string): string {
  return `${entity === 'customer' ? API_ENDPOINTS.CUSTOMERS : API_ENDPOINTS.GUESTS}/${personId}/intake`;
}

/** Puts one image in the organisation's private documents folder — the only place intake accepts. */
async function uploadSide(image: CardImage, name: string): Promise<UploadedSide> {
  if ('file' in image) {
    const s3Key = await uploadService.uploadDocument(image.file);
    return { s3_key: s3Key, contentType: image.file.type, fileName: image.file.name, size: image.file.size };
  }
  const s3Key = await uploadService.uploadImageDataUrl(image.dataUrl, name, 'document');
  const contentType = /^data:([^;,]+)/.exec(image.dataUrl)?.[1] ?? 'image/jpeg';
  return { s3_key: s3Key, contentType, fileName: `${name}.${contentType === 'image/png' ? 'png' : 'jpg'}` };
}

async function uploadSides(front: CardImage, back: CardImage | null | undefined, prefix: string) {
  const [f, b] = await Promise.all([
    uploadSide(front, `${prefix}_front_${Date.now()}`),
    back ? uploadSide(back, `${prefix}_back_${Date.now()}`) : Promise.resolve(undefined),
  ]);
  return b ? { front: f, back: b } : { front: f };
}

export const intakeService = {
  async getSettings(): Promise<IntakeSettings> {
    const { data } = await api.get<IntakeSettings>(API_ENDPOINTS.SETTINGS.INTAKE);
    return data;
  },

  async updateSettings(input: Partial<Pick<IntakeSettings, IntakeSettingsKey>>): Promise<IntakeSettings> {
    const { data } = await api.put<IntakeSettings>(API_ENDPOINTS.SETTINGS.INTAKE, input);
    return data;
  },

  /** Statuses only, and what a check-in would ask now. What the kiosk uses. */
  async getStatus(entity: PersonEntity, personId: string): Promise<IntakeStatus> {
    const { data } = await api.get<IntakeStatus>(`${base(entity, personId)}?view=status`);
    return data;
  },

  async get(entity: PersonEntity, personId: string): Promise<PersonIntake> {
    const { data } = await api.get<PersonIntake>(base(entity, personId));
    return data;
  },

  /**
   * Uploads the photos, then files them as this person's ID. A new ID replaces the old one. `barcode`:
   * what the kiosk read from a US licence's barcode, for the API to check against the record.
   */
  async scanId(
    entity: PersonEntity, personId: string, front: CardImage, back: CardImage | null, source: IntakeSource,
    barcode: LicenceRead | null = null,
  ): Promise<PersonIntake> {
    const sides = await uploadSides(front, back, 'id');
    const { data } = await api.put<PersonIntake>(`${base(entity, personId)}/id`, { ...sides, source, ...(barcode ? { barcode } : {}) });
    return data;
  },

  /**
   * The ID as its barcode read it, with no photos (an organisation that reads barcodes). Staff can add
   * photos later with scanId from the desk; photos added there without a barcode of their own keep this
   * read, unless the ID has expired. Photos from the kiosk are always a new ID.
   */
  async saveIdFromBarcode(entity: PersonEntity, personId: string, barcode: LicenceRead, source: IntakeSource): Promise<PersonIntake> {
    const { data } = await api.put<PersonIntake>(`${base(entity, personId)}/id`, { barcode, source });
    return data;
  },

  /** Staff verified the ID: with the details they typed, or `{ fromRead: true }` — the barcode's, after looking. */
  async verifyId(entity: PersonEntity, personId: string, input: VerifyIdInput): Promise<PersonIntake> {
    const { data } = await api.post<PersonIntake>(`${base(entity, personId)}/id/verify`, input);
    return data;
  },

  async removeId(entity: PersonEntity, personId: string): Promise<PersonIntake> {
    const { data } = await api.delete<PersonIntake>(`${base(entity, personId)}/id`);
    return data;
  },

  async scanInsuranceCard(entity: PersonEntity, personId: string, front: CardImage, back: CardImage | null, source: IntakeSource): Promise<PersonIntake> {
    const sides = await uploadSides(front, back, 'insurance');
    const { data } = await api.put<PersonIntake>(`${base(entity, personId)}/insurance`, { status: 'card', ...sides, source });
    return data;
  },

  /** "none": no insurance (self-pay; the old card is removed). "unchanged": what is on file is still right. */
  async setInsurance(entity: PersonEntity, personId: string, status: 'none' | 'unchanged', source: IntakeSource): Promise<PersonIntake> {
    const { data } = await api.put<PersonIntake>(`${base(entity, personId)}/insurance`, { status, source });
    return data;
  },

  /** The questionnaire filled in at the desk; it joins the person's visit today when there is one. */
  async submitQuestionnaire(entity: PersonEntity, personId: string, answers: QuestionnaireAnswers, appointmentId?: string): Promise<QuestionnaireRecord> {
    const { data } = await api.post<QuestionnaireRecord>(`${base(entity, personId)}/questionnaire`, {
      answers, source: 'desk', ...(appointmentId ? { appointmentId } : {}),
    });
    return data;
  },
};
