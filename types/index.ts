import type { IndustrySlug } from '@/constants/industry';

export type Status = 'active' | 'inactive' | 'pending' | 'completed' | 'cancelled' | 'confirmed' | 'checked_in' | 'checked_out';

// Defined once in constants/roles.ts — the same list the backend and mobile app use.
export type { UserRole } from '@/constants/roles';
import type { UserRole } from '@/constants/roles';

export interface User {
  id: string;
  /** API may not return name (Cognito doesn't always populate it) */
  name?: string;
  email: string;
  role: UserRole;
  tenant_id?: string;
  /**
   * The tenant's industry, which decides what the product calls people,
   * visits and places. Resolved by the backend from the company record rather
   * than carried in the token, so it is absent on a stale cached user — read
   * it through `useTerminology()`, which defaults safely.
   */
  industry?: IndustrySlug;
  avatar?: string;
  phone?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthResponse {
  user: User;
  token: string;
  /** Cognito Access Token — required for PUT /settings/password */
  accessToken?: string;
  refreshToken?: string;
  /** Present on first-time login: must complete challenge before getting a token */
  ChallengeName?: string;
  Session?: string;
  email?: string;
  /** Set when the challenge asks for an authenticator-app code. */
  mfaRequired?: boolean;
  message?: string;
  /** This browser, remembered after the code ("Remember this browser"): kept by lib/remembered-browser. */
  device?: { key: string; groupKey: string; secret: string; name?: string; days?: number };
  /** Remembering was asked for but could not be done; the sign-in itself succeeded. */
  rememberFailed?: boolean;
  /** The browser this sign-in named is no longer remembered; drop it. */
  forgetDevice?: boolean;
}

export interface LoginCredentials {
  email: string;
  password: string;
}


/** The NPI Registry's answer for a staff member's NPI, stored by the server. */
export interface NpiRegistryRecord {
  name?: string;
  firstName?: string;
  lastName?: string;
  credential?: string;
  specialty?: string;
  /** Practice city and state, e.g. "AUSTIN, TX". */
  location?: string;
  type?: 'individual' | 'organization';
  status?: string;
  verifiedAt?: string;
}

/**
 * GET /npi/{npi}: the registry's answer while the staff form is being filled in.
 * `problem` is the code a save would be refused with, if any.
 */
export interface NpiLookupResult extends NpiRegistryRecord {
  npi: string;
  problem: 'NPI_ORGANIZATION' | 'NPI_INACTIVE' | 'NPI_IN_USE' | null;
  message: string | null;
}

/** A patient's insurance as the desk records it. Self-pay carries nothing else. */
export interface PatientInsurance {
  selfPay?: boolean;
  carrier?: string;
  plan?: string;
  memberId?: string;
  groupNumber?: string;
}

export interface Guest {
  id: string;
  PK?: string;
  entity_type?: string;
  name: string;
  email: string;
  phone: string;
  address?: string;
  /**
   * Free-form: the options come from the tenant's industry (constants/industry.ts),
   * so a hospital stores "Inpatient" where a hotel stores "VIP". It was a closed
   * union of the old fixed vocabulary, which every industry value had to be cast
   * through — the type claimed a guarantee the data had stopped honouring.
   * Readers must tolerate a value from another industry or an import.
   */
  category: string;
  status: Status;
  checkedIn: boolean;
  checkInTime?: string;
  registrationDate?: string;
  created_at?: string;
  createdAt?: string;
  /** True once a face has been indexed for this guest. */
  face_enrolled?: boolean;
  /** Backend-hosted URL of the enrolled face photo. */
  face_photo_url?: string;
  /**
   * The latest biometric consent decision, written by the backend on every enrolment, refusal and
   * withdrawal. False with no face enrolled means they declined: check them in another way.
   */
  face_consent?: boolean;
  face_consent_at?: string;
  /** "explicit", "staff_attested", "refused", "withdrawn" or "expired" (unused for a year, deleted automatically). */
  face_consent_source?: string;
  /** The pharmacy this patient's prescriptions are sent to by default (a hospital's patients). */
  preferredPharmacyTenantId?: string;
  preferredPharmacyName?: string;
  /** Set on a patient a pharmacy received with a prescription: who referred them. */
  referredBy?: string;
  avatar?: string;
  qrCode?: string;
  notes?: string;
  tags?: string[];

  /** Agreed to appointment reminders by text message. The time is stamped by the server. */
  smsConsent?: boolean;
  smsConsentAt?: string;

  // ── Family and school (see constants/family.ts) ──
  /** YYYY-MM-DD. */
  dateOfBirth?: string;
  /** The parent or guardian — another patient record. With one, email and phone are optional. */
  guardianId?: string;
  guardianRelationship?: string;
  schoolName?: string;
  schoolGrade?: string;
  /** The school's attendance office, where notes go with permission. */
  schoolEmail?: string;
  /** The parent's permission to send notes straight to the school. Stamped by the server. */
  schoolShareConsent?: boolean;
  schoolShareConsentAt?: string;
  schoolShareConsentBy?: string;
  schoolShareConsentGivenBy?: string;
  /** Clinical industries only (lib/clinical.ts). `{}` or absent = nothing on file. */
  insurance?: PatientInsurance;
  /** YYYY-MM-DD; none means until withdrawn. */
  schoolShareConsentExpires?: string;
  /** The school email the permission covers. A different current email is not covered. */
  schoolShareConsentEmail?: string;
  /** Read-only, on GET /guests/{id}: who this person's guardian is… */
  guardian?: GuardianSummary | null;
  /** …and whose guardian they are. */
  dependants?: DependantSummary[];
}

export interface GuardianSummary {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  relationship?: string;
}

export interface DependantSummary {
  id: string;
  name: string;
  dateOfBirth?: string;
  relationship?: string;
}

export interface CheckIn {
  id: string;
  PK?: string;
  entity_type?: string;
  guestId: string;
  guestName: string;
  guestEmail: string;
  checkInTime: string;
  checkInMethod: 'QR' | 'Manual' | 'Self';
  /** Raw API field */
  method?: string;
  /** Raw API ISO timestamp */
  timestamp?: string;
  venue?: string;
  event?: string;
  badgePrinted: boolean;
  verifiedBy?: string;
  notes?: string;
  /** Present on records created via facial recognition (confirmed in the backend's own check-in creation payload); not guaranteed on every check-in method. */
  status?: string;
  /** The appointment this visit was matched to on arrival; empty for a walk-in with no booking. */
  appointmentId?: string;
}

export interface CheckInStats {
  expected: number;
  arrived: number;
  onSite: number;
  completed: number;
  noShows: number;
  cancelled: number;
}

// ============ Payment types ============
// Backed by the /payments API added in the Payments & Billing patch — manual payment
// recording only (no gateway integrated). See hodpitality_backend_patch/payments_patch.py.

export type PaymentStatus =
  | 'pending' | 'processing' | 'paid' | 'failed' | 'cancelled' | 'refunded' | 'partially_refunded';

export type PaymentMethodType = 'cash' | 'card' | 'credit_card' | 'upi' | 'bank_transfer' | 'online' | 'other';

export interface Payment {
  id: string;
  PK?: string;
  entity_type?: string;
  registrationId?: string;
  customerId?: string;
  guestId?: string;
  /** Denormalized display fields populated client-side when available. */
  customerName?: string;
  /** Who paid — returned directly by GET /payments. */
  guestName?: string;
  guestEmail?: string;
  guestPhone?: string;
  /** Which event the payment is for — returned directly by GET /payments. */
  event?: string;
  eventId?: string;
  /** Consultation (appointment) equivalent of the event fields above — returned directly by GET /payments. */
  appointmentId?: string;
  staffId?: string;
  service?: string;
  date?: string;
  startTime?: string;
  /** What the payment was for — never merge with `status`. "prescription" = a pharmacy collection; "other" = anything else, see `description`. */
  type?: 'event' | 'consultation' | 'prescription' | 'other' | '';
  /** The prescriptions a collection payment covered. */
  prescriptionIds?: string[];
  /** The person was deleted; the payment is kept for the accounts. */
  personDeleted?: boolean;
  /** GUEST or CUSTOMER — which page the person opens on. */
  personType?: 'GUEST' | 'CUSTOMER';
  amount: number;
  currency: string;
  status: PaymentStatus;
  paymentMethod: PaymentMethodType;
  method?: string;
  provider?: string;
  transactionId?: string;
  description?: string;
  paidAt?: string;
  recordedBy?: string;
  refundAmount?: number;
  refundStatus?: string;
  refundReason?: string;
  createdAt?: string;
  created_at?: string;
  updatedAt?: string;
}

export interface PaymentStats {
  totalPayments: number;
  successfulPayments: number;
  pendingPayments: number;
  failedPayments: number;
  refundedPayments: number;
  totalAmount: number;
  refundedAmount: number;
  netAmount: number;
}

export interface Registration {
  id: string;
  guestId?: string;
  eventId?: string;
  guestName: string;
  guestEmail: string;
  phone: string;
  event: string;
  registrationDate?: string;
  status: Status;
  paymentStatus: 'paid' | 'pending' | 'failed' | 'refunded';
  amount?: number;
  category: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Hospitality {
  id: string;
  guestId: string;
  guestName: string;
  /**
   * Free-form: the options come from the tenant's industry (requestTypes), so a
   * hospital raises "Ward Service" where a hotel raises "Airport Pickup". The
   * API accepts any string and never validated this union.
   */
  type: string;
  description: string;
  details?: string;
  status: Status;
  bookingDate: string;
  serviceDate: string;
  scheduledAt?: string;
  venue?: string;
  vendor?: string;
  notes?: string;
  cost?: number;
  createdAt?: string;
}

export interface Venue {
  id: string;
  PK?: string;
  entity_type?: string;
  name?: string;
  capacity: number;
  /** Raw API field – prefer over currentOccupancy */
  occupancy?: number;
  currentOccupancy?: number;
  type?: string;
  location?: string;
  status: Status;
  amenities: string[];
  image?: string;
}

export interface Event {
  id: string;
  PK?: string;
  entity_type?: string;
  is_deleted?: boolean;
  title: string;
  description?: string;
  startDate: string;
  /** Raw API date field */
  date?: string;
  endDate?: string;
  venue?: string;
  venueId?: string;
  status: Status;
  attendees?: number;
  /** Raw API registered count */
  registered?: number;
  capacity?: number;
  category?: string;
  organizer?: string;
  image?: string;
}

/**
 * Which organisation a row belongs to. The API adds these to list rows for super admins and
 * resellers only, whose lists span many companies; nobody else ever receives them.
 */
export interface TenantTag {
  tenantName?: string;
  /** The organisation's industry slug, normalised by the API. */
  tenantIndustry?: string;
}

export interface Staff extends TenantTag {
  id: string;
  PK?: string;
  entity_type?: string;
  name: string;
  email?: string;
  phone?: string;
  role: UserRole | string;
  department?: string;
  status: Status;
  joinedDate?: string;
  createdAt?: string;
  avatar?: string;
  schedule?: Record<string, unknown>;
  /** US National Provider Identifier (10 digits). Optional; clinical industries only. */
  npi?: string;
  /** What the official US NPI Registry said when the NPI was saved. Absent = never verified. */
  npiRegistry?: NpiRegistryRecord;
  /** Cognito tenant scope — required when a Reseller invites a company_admin */
  tenant_id?: string;
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  read: boolean;
  createdAt: string;
  actionUrl?: string;
}

export interface DashboardStats {
  todayCheckIns: number;
  guestsArrived: number;
  pendingGuests: number;
  hospitalityBookings: number;
  venueOccupancy: number;
  totalGuests: number;
  totalEvents: number;
  activeStaff: number;
}

export type ActivityType = 'check_in' | 'registration' | 'hospitality' | 'event' | 'system';

/** Normalised shape the UI renders — produced by reportService.getActivityFeed() from whatever the API actually returns. */
export interface ActivityFeedItem {
  id: string;
  type: ActivityType | (string & {});
  title: string;
  description?: string;
  timestamp: string;
  user?: string;
  icon?: string;
}

export interface ChartData {
  name: string;
  value: number;
  label?: string;
}

export interface Report {
  id: string;
  title: string;
  type: 'daily' | 'weekly' | 'monthly' | 'custom';
  generatedAt: string;
  generatedBy: string;
  format: 'PDF' | 'CSV' | 'XLSX';
  status: Status;
  downloadUrl?: string;
}

// ============ Hospitality Spa / Appointment types ============

/**
 * Free-form for the same reason as Guest.category: the tiers come from the
 * tenant's industry, so an airline stores "Platinum" and a bank "Private".
 */
export type MembershipTier = string;
export type AppointmentStatus = 'scheduled' | 'checked_in' | 'completed' | 'cancelled' | 'no_show';

export interface Customer {
  id: string;
  name: string;
  initials: string;
  email: string;
  phone: string;
  preferredContact: 'SMS' | 'Email' | 'Call';
  preferences: string;
  homeLocation: string;
  balance: number;
  tier: MembershipTier;
  memberSince: string;
  visits: number;
  upcomingCount: number;
  missedVisits: number;
  notes: string;
  hasAllergy?: boolean;
  allergyNote?: string;
  customerId: string;
  lastVisit?: string;
  nextAppointment?: string;
  photoUrl?: string;
}

export interface SpaAppointment {
  id: string;
  customerId: string;
  customerName: string;
  customerInitials: string;
  customerTier: MembershipTier;
  customerPhone: string;
  staffId: string;
  staffName: string;
  service: string;
  duration: number;
  room: string;
  date: string;
  startTime: string;
  status: AppointmentStatus;
  checkInTime?: string;
  checkOutTime?: string;
  cancelledTime?: string;
  noShowTime?: string;
}

export interface CalendarStaff {
  id: string;
  shortName: string;
  rooms: string;
}

export interface SpaService {
  id: string;
  name: string;
  duration: number;
  room: string;
}

export interface Settings {
  organization: {
    name: string;
    logo?: string;
    email: string;
    phone: string;
    address: string;
    website?: string;
  };
  branding: {
    primaryColor: string;
    logo?: string;
    favicon?: string;
  };
  features: {
    enableNotifications: boolean;
    enableAnalytics: boolean;
    enableQRCheckIn: boolean;
    enableBadgePrinting: boolean;
  };
  notifications: {
    email: boolean;
    push: boolean;
    sms: boolean;
  };
}

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
}

/** The single list envelope every paginated GET returns. */
export interface PaginatedResponse<T = any> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  nextCursor?: string | null;
}

/** Alias kept for backwards compatibility – prefer PaginatedResponse for guests/customers */
export interface CursorPaginatedResponse<T = any> {
  data: T[];
  nextCursor?: string;
}

export interface TableFilters {
  search?: string;
  status?: Status;
  category?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  limit?: number;
  cursor?: string;
}

// ============ Multi-Tenant types ============

export interface Reseller {
  id: string;
  /** DynamoDB raw PK e.g. "RESELLER#<uuid>" – present on list/detail responses */
  PK?: string;
  entity_type?: string;
  name: string;
  /** Optional at the backend — POST /resellers only requires `name` */
  email?: string;
  phone?: string;
  /** Not part of the confirmed POST /resellers response fields — render defensively */
  status?: Status;
  createdAt?: string;
  updatedAt?: string;
}

export interface Company {
  id: string;
  /** DynamoDB raw PK e.g. "COMPANY#<uuid>" – present on list/detail responses */
  PK?: string;
  entity_type?: string;
  name: string;
  /** Optional at the backend — POST /companies only requires `name` */
  email?: string;
  phone?: string;
  /** Not part of the confirmed POST /companies response fields — render defensively */
  status?: Status;
  /** Owning reseller — backend field name, snake_case on the wire like `tenant_id` */
  reseller_id?: string;
  /** Backend-generated (`tenant-{company_id}`) — never sent as an editable field */
  tenant_id?: string;
  /** Decides the vocabulary every user of this tenant sees. Always present on reads. */
  industry?: IndustrySlug;
  createdAt?: string;
  updatedAt?: string;
}

// ============ Appointment types ============

export interface Appointment {
  id: string;
  PK?: string;
  entity_type?: string;
  /** ISO date string – required by API on create */
  date?: string;
  /** Required by API on create — the backend also accepts guestId as an alias */
  customerId?: string;
  guestId?: string;
  guestName?: string;
  customerName?: string;
  /** Enrichment the day-calendar endpoint adds when it can resolve the customer record */
  customerTier?: string;
  allergyNotes?: string;
  /** Required by API on create */
  staffId?: string;
  staffName?: string;
  title?: string;
  /** Required by API on create (HH:mm) */
  startTime?: string;
  endTime?: string;
  /** Service name/id — defaults server-side if omitted. The backend also accepts serviceId/serviceName as aliases. */
  service?: string;
  serviceId?: string;
  serviceName?: string;
  /** Minutes — defaults to 30 server-side if omitted */
  duration?: number;
  room?: string;
  status?: 'scheduled' | 'confirmed' | 'pending' | 'arrived' | 'in-progress' | 'completed' | 'incomplete' | 'cancelled' | 'no-show' | 'no_show';
  /** Consultation fee status — separate from `status`, set by POST /appointments/{id}/payment. Never merge into one badge. "waived" = closed with no charge. */
  paymentStatus?: 'paid' | 'pending' | 'failed' | 'refunded' | 'waived';
  /** Consultation fee amount. */
  amount?: number;
  notes?: string;
  venueId?: string;
  createdAt?: string;
  /** Set by the backend automatically when a matching check-in arrives — never write these from the frontend */
  arrivedAt?: string;
  checkinId?: string;
  /** Set by the backend automatically when status becomes "completed" — never write this from the frontend */
  checkoutAt?: string;
  /** Set by the backend when the patient is called in (status "in-progress") — never write this from the frontend. */
  consultStartedAt?: string;
  /** List enrichment: the person's category, e.g. "Emergency" in a hospital. */
  customerCategory?: string;
  /** List enrichment: whether the tenant's industry treats this person as priority. */
  isPriority?: boolean;
  /** Set at triage. Overrides the person's standing priority for this one visit. */
  visitPriority?: VisitPriority;
  /** Vitals recorded at triage, stored on the visit. */
  triage?: Triage;
  /**
   * The patient's check-in questionnaire for this visit, in brief — written by the backend when
   * the questionnaire is saved, never from the frontend. The full answers are on the patient's
   * record (GET /guests/{id}/intake).
   */
  intake?: VisitIntakeSummary;
  /**
   * A hotel stay's registration, in brief — written by the backend when the guest signs at the
   * kiosk or the desk, or the desk records the card. The full record is on the guest
   * (GET /guests/{id}/intake).
   */
  registration?: StayRegistrationSummary;
  /**
   * The patient's ID, from their record as the visit list is read (never stored on the visit): its
   * status, and while it waits for staff, whether the barcode the kiosk read matched the record.
   * Absent when no ID is on file.
   */
  idCheck?: VisitIdCheck;
  /** What the doctor wrote in the consultation: findings, diagnosis, advice. */
  consultNotes?: string;
  /** Set by the backend when the session is closed as completed or incomplete. */
  sessionClosedAt?: string;
  sessionClosedBy?: string;
  /** Why an incomplete session ended early, or any note left when closing it. */
  sessionNote?: string;
  incompleteAt?: string;
}

/** What a hotel booking carries of its stay's registration. */
export interface StayRegistrationSummary {
  id: string;
  createdAt?: string;
  source?: 'kiosk' | 'desk';
  signed: boolean;
  incidentalsAgreed: boolean;
  vehicle?: { hasVehicle: boolean; make?: string; model?: string; plate?: string } | null;
  /** Brand and last 4 digits only, once the desk has taken the card on its terminal. */
  card?: { brand: string; last4: string } | null;
}

/** What a visit list shows of the patient's ID. */
export interface VisitIdCheck {
  status: 'missing' | 'expired' | 'pending' | 'verified';
  read?: { nameMatches: boolean; birthDateMatches: boolean | null };
}

/** What a visit carries of its check-in questionnaire. */
export interface VisitIntakeSummary {
  id: string;
  createdAt?: string;
  source?: 'kiosk' | 'desk';
  /** The reason for the visit, in the patient's words. */
  reason?: string;
  /** Urgent symptoms the patient reported (constants/intake.ts URGENT_SYMPTOMS). */
  urgent?: string[];
}

/** How urgently this visit must be seen, decided at triage. */
export type VisitPriority = 'emergency' | 'urgent' | 'routine';

/**
 * Vitals taken by the nurse before the consultation. Every field is optional:
 * triage records what was measured, and an empty field means "not taken", never zero.
 */
export interface Triage {
  /** "120/80" — systolic/diastolic, mmHg. */
  bp?: string;
  /** Beats per minute. */
  pulse?: number;
  /** Degrees Fahrenheit. */
  temperature?: number;
  /** Oxygen saturation, percent. */
  spo2?: number;
  /** Kilograms. */
  weight?: number;
  /** The reason for the visit, in the patient's words. */
  complaint?: string;
  recordedAt?: string;
  recordedBy?: string;
}

// ============ Calendar types ============

export interface CalendarEvent {
  id: string;
  title: string;
  /** ISO date string from GET /calendar/events */
  date?: string;
  /** ISO date string – alternative to date */
  start?: string;
  end?: string;
  endDate?: string;
  color?: string;
  type: string;
  status?: string;
  resourceId?: string;
  /** Present on type: "appointment" entries */
  startTime?: string;
  duration?: number;
  staffId?: string;
  customerId?: string;
  /** Present on type: "event" entries */
  venue?: string;
  category?: string;
  attendees?: number;
  capacity?: number;
}

/** Alias matching the backend's terminology for a single GET /calendar/events row. */
export type CalendarEntry = CalendarEvent;

export interface CalendarEventsResponse {
  month: string;
  entries: CalendarEvent[];
  totalAppointments?: number;
  totalEvents?: number;
}

export interface CalendarDayView {
  date: string;
  staffColumns: Array<{
    staff: {
      id: string;
      name: string;
      shortName?: string;
      rooms?: string;
      department?: string;
      role?: string;
    };
    appointments: Appointment[];
  }>;
  totalAppointments?: number;
  /** Flat list of the same appointments shown in staffColumns — some backends include both shapes */
  appointments?: Appointment[];
  onSite?: number;
}

// ============ Upload types ============

export interface PresignedUrlResponse {
  uploadUrl: string;
  fileUrl: string;
  /** Documented name for the stored object key. */
  s3_key?: string;
  /** Older name for the same value. */
  objectKey?: string;
  expiresIn?: number;
  maxBytes?: number;
  /** The Content-Type the presign was issued for — PUT must use this exact value. */
  contentType?: string;
}

// ============ Report / Chart types ============

export interface DailyReport {
  date: string;
  count?: number;
  checkIns?: number;
  registrations?: number;
  revenue?: number;
  appointments?: number;
}

export interface DailyBookingReport {
  date: string;
  count: number;
  [key: string]: unknown;
}

export interface RevenueTrendPoint {
  date: string;
  revenue: number;
  [key: string]: unknown;
}

export interface GuestArrivalPoint {
  hour: string;
  arrivals: number;
  [key: string]: unknown;
}

export interface ChartDataPoint {
  label: string;
  value: number;
  extra?: Record<string, unknown>;
}

/**
 * Raw shape returned by GET /dashboard/activity — field names aren't fully
 * confirmed against the backend (it may send `message` or `title`/`description`,
 * `actor` or `user`, etc.), so nothing is guaranteed present.
 * reportService.getActivityFeed() normalizes this into ActivityFeedItem.
 */
export interface DashboardActivityItem {
  id?: string;
  type?: string;
  title?: string;
  message?: string;
  description?: string;
  timestamp?: string;
  createdAt?: string;
  date?: string;
  user?: string;
  actor?: string;
  icon?: string;
}
