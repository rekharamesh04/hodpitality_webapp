// Brand Colors
export const BRAND_COLORS = {
  primary: '#4F46E5',
  primaryHover: '#4338CA',
  primaryLight: '#E0E7FF',
  secondary: '#0F172A',
  accent: '#8B5CF6',
  success: '#22C55E',
  danger: '#EF4444',
  warning: '#F59E0B',
  info: '#3B82F6',
} as const;

// Status Types
export const STATUS_TYPES = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  PENDING: 'pending',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  CONFIRMED: 'confirmed',
  CHECKED_IN: 'checked_in',
  CHECKED_OUT: 'checked_out',
} as const;

// User Roles — the full list and helpers live in ./roles (shared with backend + mobile).
export const USER_ROLES = {
  SUPER_ADMIN: 'super_admin',
  RESELLER: 'reseller',
  COMPANY_ADMIN: 'company_admin',
  STAFF: 'staff',
  RECEPTIONIST: 'receptionist',
  DOCTOR: 'doctor',
  NURSE: 'nurse',
} as const;

// Date Formats
export const DATE_FORMATS = {
  DISPLAY: 'MMM dd, yyyy',
  DISPLAY_LONG: 'MMMM dd, yyyy',
  DISPLAY_TIME: 'MMM dd, yyyy HH:mm',
  API: 'yyyy-MM-dd',
  TIME: 'HH:mm',
} as const;

// Pagination
export const PAGINATION = {
  DEFAULT_PAGE_SIZE: 10,
  PAGE_SIZE_OPTIONS: [10, 25, 50, 100],
} as const;

// API Endpoints
export const API_ENDPOINTS = {
  AUTH: {
    LOGIN: '/auth/login',
    GOOGLE: '/auth/google',
    LOGOUT: '/auth/logout',
    ME: '/auth/me',
    FORGOT_PASSWORD: '/auth/forgot-password',
    VERIFY_OTP: '/auth/verify-otp',
    RESET_PASSWORD: '/auth/reset-password',
    RESPOND_CHALLENGE: '/auth/respond-challenge',
    /**
     * NOT YET CONFIRMED against the backend — this app's API Gateway requires an
     * `Authorization` header on every non-public route (including truly nonexistent
     * ones), so an unauthenticated probe can't distinguish "route exists" from
     * "route missing"; a real Cognito-backed refresh call needs a valid refresh
     * token we don't have in this environment. `/auth/refresh` is the conventional
     * path matching this API's existing `/auth/*` naming — verify (or correct) it
     * with the backend team before relying on it in production. See lib/axios.ts.
     */
    REFRESH: '/auth/refresh',
    /** Answers the authenticator-app code a login asked for. Runs before there is a session. */
    MFA_RESPOND: '/auth/mfa/respond',
  },
  /**
   * The signed-in user's own two-factor settings. Kept out of AUTH on purpose: every AUTH path is
   * treated as unauthenticated by lib/axios.ts, and these need the session (and its refresh).
   */
  MFA: {
    STATUS: '/auth/mfa',
    SETUP: '/auth/mfa/setup',
    VERIFY: '/auth/mfa/verify',
    /** Browsers the person asked to remember (no code there for 30 days). */
    DEVICES: '/auth/mfa/devices',
  },
  /**
   * Sign-in help for administrators: someone else's invite status, a new invitation, and taking the
   * authenticator off a person who lost their phone. POST with the email in the body, so it stays
   * out of URLs and access logs.
   */
  LOGINS: {
    STATUS: '/logins/status',
    RESEND_INVITE: '/logins/resend-invite',
    RESET_MFA: '/logins/reset-mfa',
  },
  SETTINGS: {
    PROFILE: '/settings/profile',
    ORGANISATION: '/settings/organisation',
    NOTIFICATIONS: '/settings/notifications',
    PASSWORD: '/settings/password',
    /** The standard visit fee checkout charges. */
    BILLING: '/settings/billing',
    /** The organisation's timezone — what "today" means for its appointments and reports. */
    TIMEZONE: '/settings/timezone',
    /** Approved networks: desk logins only from the clinic's own internet connections. */
    NETWORK: '/settings/network',
    /** Which of ID, insurance card and questionnaire a hospital's check-in asks for. */
    INTAKE: '/settings/intake',
  },
  INDUSTRIES: '/industries',
  RESELLERS: '/resellers',
  COMPANIES: '/companies',
  PAYMENTS: '/payments',
  GUESTS: '/guests',
  CUSTOMERS: '/customers',
  CHECK_INS: '/check-ins',
  EVENTS: '/events',
  VENUES: '/venues',
  STAFF: '/staff',
  APPOINTMENTS: '/appointments',
  CALENDAR: '/calendar',
  DASHBOARD: {
    ACTIVITY: '/dashboard/activity',
    CHARTS: (type: string) => `/dashboard/charts/${type}`,
  },
  REPORTS: {
    DASHBOARD_STATS: '/reports/dashboard-stats',
    DAILY: '/reports/daily',
    GUEST_ARRIVALS: '/reports/guest-arrivals',
    MONTHLY_EVENTS: '/reports/monthly-events',
    REVENUE_TREND: '/reports/revenue-trend',
    EXPORT: '/reports/export',
  },
  UPLOADS: {
    PRESIGNED_URL: '/uploads/presigned-url',
  },
  NOTIFICATIONS: '/notifications',
  HOSPITALITY: '/hospitality',
  REGISTRATIONS: '/registrations',
  PRESCRIPTIONS: '/prescriptions',
  SERVICES: '/services',
  /** Smart-glasses photos, taken by the signed-in user's own phone (see services/glasses.service.ts). */
  GLASSES_CAPTURES: '/glasses-captures',
  /** Super admin / reseller: counts by industry and by company. */
  PLATFORM_OVERVIEW: '/platform/overview',
  /** Pharmacies a prescription can be sent to. */
  PHARMACIES: '/pharmacies',
  /** School excuse notes a doctor issues for a visit (see services/school-note.service.ts). */
  SCHOOL_NOTES: '/school-notes',
} as const;

// Query Keys
export const QUERY_KEYS = {
  DASHBOARD: ['dashboard'],
  HOSPITALITY: ['hospitality'],
  GUESTS: ['guests'],
  GUEST_DETAIL: (id: string) => ['guests', id],
  CUSTOMERS: ['customers'],
  CUSTOMER_DETAIL: (id: string) => ['customers', id],
  CHECKINS: ['check-ins'],
  CHECKIN_STATS: ['check-ins', 'stats'],
  REGISTRATIONS: ['registrations'],
  VENUES: ['venues'],
  VENUE_DETAIL: (id: string) => ['venues', id],
  EVENTS: ['events'],
  EVENT_DETAIL: (id: string) => ['events', id],
  EVENT_ATTENDEES: (id: string) => ['events', id, 'attendees'],
  UPCOMING_EVENTS: ['events', 'upcoming'],
  STAFF: ['staff'],
  STAFF_DETAIL: (id: string) => ['staff', id],
  APPOINTMENTS: ['appointments'],
  CALENDAR: ['calendar'],
  REPORTS: ['reports'],
  ANALYTICS: ['analytics'],
  NOTIFICATIONS: ['notifications'],
  SETTINGS: ['settings'],
  USER: ['user'],
  RESELLERS: ['resellers'],
  RESELLER_DETAIL: (id: string) => ['resellers', id],
  INDUSTRIES: ['industries'],
  COMPANIES: ['companies'],
  COMPANY_DETAIL: (id: string) => ['companies', id],
  PAYMENTS: ['payments'],
  PAYMENT_DETAIL: (id: string) => ['payments', id],
  PAYMENT_STATS: ['payments', 'stats'],
  PRESCRIPTIONS: ['prescriptions'],
  PRESCRIPTION_DETAIL: (id: string) => ['prescriptions', id],
} as const;

// Local Storage Keys
export const STORAGE_KEYS = {
  AUTH_TOKEN: 'entryflow_auth_token',
  ACCESS_TOKEN: 'entryflow_access_token',
  REFRESH_TOKEN: 'entryflow_refresh_token',
  USER: 'entryflow_user',
  THEME: 'entryflow_theme',
  SIDEBAR_STATE: 'entryflow_sidebar_collapsed',
} as const;

// Chart Colors
export const CHART_COLORS = {
  PRIMARY: '#4F46E5',
  SECONDARY: '#8B5CF6',
  SUCCESS: '#22C55E',
  WARNING: '#F59E0B',
  DANGER: '#EF4444',
  INFO: '#3B82F6',
  PURPLE: '#A855F7',
  PINK: '#EC4899',
} as const;

// Display names for check-in methods; anything unlisted falls back to the raw value, de-underscored.
export const CHECKIN_METHOD_LABELS: Record<string, string> = {
  qr: 'QR code',
  qr_scan: 'QR code',
  facial_recognition: 'Face scan',
  manual: 'Manual',
  quick: 'Quick',
  self: 'Self',
};

// Toast Duration
export const TOAST_DURATION = 3000;

// Animation Durations
export const ANIMATION = {
  FAST: 0.15,
  NORMAL: 0.25,
  SLOW: 0.35,
} as const;

export * from './industry';
export * from './badge-tone';
export * from './navigation';
export * from './customer';
export * from './appointment';
export * from './guest';
