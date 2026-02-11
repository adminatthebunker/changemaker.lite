// TypeScript interfaces mirroring API response shapes

export type UserRole = 'SUPER_ADMIN' | 'INFLUENCE_ADMIN' | 'MAP_ADMIN' | 'USER' | 'TEMP';

export type UserStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'EXPIRED';

export type CreatedVia = 'ADMIN' | 'PUBLIC_SHIFT_SIGNUP' | 'STANDARD';

export interface User {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  role: UserRole;
  status: UserStatus;
  permissions: Record<string, unknown> | null;
  createdVia: CreatedVia;
  expiresAt: string | null;
  expireDays: number | null;
  lastLoginAt: string | null;
  emailVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface UsersListResponse {
  users: User[];
  pagination: PaginationMeta;
}

export interface ApiError {
  error: {
    message: string;
    code: string;
    details?: Record<string, string[]>;
  };
}

export interface CreateUserPayload {
  email: string;
  password: string;
  name?: string;
  phone?: string;
  role?: UserRole;
  status?: UserStatus;
  expiresAt?: string;
  expireDays?: number;
}

export interface UpdateUserPayload {
  email?: string;
  password?: string;
  name?: string;
  phone?: string;
  role?: UserRole;
  status?: UserStatus;
  expiresAt?: string | null;
  expireDays?: number;
}

export interface UsersListParams {
  page?: number;
  limit?: number;
  search?: string;
  role?: UserRole;
  status?: UserStatus;
}

export const ADMIN_ROLES: UserRole[] = ['SUPER_ADMIN', 'INFLUENCE_ADMIN', 'MAP_ADMIN'];

// --- Campaigns ---

export type CampaignStatus = 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'ARCHIVED';

export type GovernmentLevel = 'FEDERAL' | 'PROVINCIAL' | 'MUNICIPAL' | 'SCHOOL_BOARD';

export interface Campaign {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  emailSubject: string;
  emailBody: string;
  callToAction: string | null;
  coverPhoto: string | null;
  status: CampaignStatus;
  allowSmtpEmail: boolean;
  allowMailtoLink: boolean;
  collectUserInfo: boolean;
  showEmailCount: boolean;
  showCallCount: boolean;
  allowEmailEditing: boolean;
  allowCustomRecipients: boolean;
  showResponseWall: boolean;
  highlightCampaign: boolean;
  targetGovernmentLevels: GovernmentLevel[];
  createdByUserId: string | null;
  createdByUserEmail: string | null;
  createdByUserName: string | null;
  createdAt: string;
  updatedAt: string;
  _count: {
    emails: number;
    responses: number;
  };
}

export interface CampaignsListResponse {
  campaigns: Campaign[];
  pagination: PaginationMeta;
}

export interface CreateCampaignPayload {
  title: string;
  emailSubject: string;
  emailBody: string;
  description?: string;
  callToAction?: string;
  status?: CampaignStatus;
  targetGovernmentLevels?: GovernmentLevel[];
  allowSmtpEmail?: boolean;
  allowMailtoLink?: boolean;
  collectUserInfo?: boolean;
  showEmailCount?: boolean;
  showCallCount?: boolean;
  allowEmailEditing?: boolean;
  allowCustomRecipients?: boolean;
  showResponseWall?: boolean;
  highlightCampaign?: boolean;
  coverPhoto?: string;
}

export interface UpdateCampaignPayload {
  title?: string;
  emailSubject?: string;
  emailBody?: string;
  description?: string | null;
  callToAction?: string | null;
  status?: CampaignStatus;
  targetGovernmentLevels?: GovernmentLevel[];
  allowSmtpEmail?: boolean;
  allowMailtoLink?: boolean;
  collectUserInfo?: boolean;
  showEmailCount?: boolean;
  showCallCount?: boolean;
  allowEmailEditing?: boolean;
  allowCustomRecipients?: boolean;
  showResponseWall?: boolean;
  highlightCampaign?: boolean;
  coverPhoto?: string | null;
}

export interface CampaignsListParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: CampaignStatus;
}

// --- Representatives ---

export interface RepresentativeOffice {
  type?: string;
  tel?: string;
  fax?: string;
  postal?: string;
}

export interface Representative {
  id: string | null;
  postalCode: string;
  name: string | null;
  email: string | null;
  districtName: string | null;
  electedOffice: string | null;
  partyName: string | null;
  representativeSetName: string | null;
  url: string | null;
  photoUrl: string | null;
  offices: RepresentativeOffice[] | null;
  cachedAt: string;
}

export interface RepresentativesListResponse {
  representatives: Representative[];
  pagination: PaginationMeta;
}

export interface RepresentativeLookupResponse {
  source: 'cache' | 'api';
  postalCode: string;
  location: {
    city: string | null;
    province: string | null;
  };
  representatives: Representative[];
}

export interface CacheStats {
  totalRepresentatives: number;
  postalCodesWithRepresentatives: number;
  totalPostalCodes: number;
}

export interface RepresentativesListParams {
  page?: number;
  limit?: number;
  search?: string;
  postalCode?: string;
}

// --- Campaign Emails ---

export type EmailMethod = 'SMTP' | 'MAILTO';

export type CampaignEmailStatus = 'QUEUED' | 'SENT' | 'FAILED' | 'CLICKED' | 'USER_INFO_CAPTURED';

export interface CampaignEmail {
  id: string;
  userEmail: string | null;
  userName: string | null;
  userPostalCode: string | null;
  recipientEmail: string;
  recipientName: string | null;
  recipientLevel: GovernmentLevel | null;
  emailMethod: EmailMethod;
  subject: string;
  status: CampaignEmailStatus;
  sentAt: string;
}

export interface CampaignEmailsListResponse {
  emails: CampaignEmail[];
  pagination: PaginationMeta;
}

export interface CampaignEmailStats {
  total: number;
  queued: number;
  sent: number;
  failed: number;
  clicked: number;
  smtpCount: number;
  mailtoCount: number;
}

export interface QueueStats {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  paused: boolean;
}

// --- Representative Responses ---

export type ResponseType = 'EMAIL' | 'LETTER' | 'PHONE_CALL' | 'MEETING' | 'SOCIAL_MEDIA' | 'OTHER';

export type ResponseStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface RepresentativeResponse {
  id: string;
  representativeName: string;
  representativeTitle: string | null;
  representativeLevel: GovernmentLevel;
  representativeEmail: string | null;
  responseType: ResponseType;
  responseText: string;
  userComment: string | null;
  submittedByName: string | null;
  submittedByEmail: string | null;
  isAnonymous: boolean;
  status: ResponseStatus;
  isVerified: boolean;
  verifiedAt: string | null;
  verifiedBy: string | null;
  upvoteCount: number;
  createdAt: string;
  campaign?: {
    id: string;
    title: string;
    slug: string;
  };
}

export interface ResponsesListResponse {
  responses: RepresentativeResponse[];
  pagination: PaginationMeta;
}

export interface ResponseStats {
  total: number;
  verified: number;
  totalUpvotes: number;
  byLevel: Record<string, number>;
}

export interface SubmitResponsePayload {
  representativeName: string;
  representativeLevel: GovernmentLevel;
  responseType: ResponseType;
  responseText: string;
  representativeTitle?: string;
  representativeEmail?: string;
  userComment?: string;
  submittedByName?: string;
  submittedByEmail?: string;
  isAnonymous?: boolean;
  sendVerification?: boolean;
}

export interface ResponsesListParams {
  page?: number;
  limit?: number;
  status?: ResponseStatus;
  campaignId?: string;
  search?: string;
}

export interface PublicResponsesListParams {
  page?: number;
  limit?: number;
  sort?: 'recent' | 'upvotes' | 'verified';
  level?: GovernmentLevel;
}

export const RESPONSE_TYPE_LABELS: Record<ResponseType, string> = {
  EMAIL: 'Email',
  LETTER: 'Letter',
  PHONE_CALL: 'Phone Call',
  MEETING: 'Meeting',
  SOCIAL_MEDIA: 'Social Media',
  OTHER: 'Other',
};

export const RESPONSE_STATUS_COLORS: Record<ResponseStatus, string> = {
  PENDING: 'orange',
  APPROVED: 'green',
  REJECTED: 'red',
};

export const GOVERNMENT_LEVEL_COLORS: Record<GovernmentLevel, string> = {
  FEDERAL: 'blue',
  PROVINCIAL: 'purple',
  MUNICIPAL: 'green',
  SCHOOL_BOARD: 'orange',
};

export const GOVERNMENT_LEVEL_LABELS: Record<GovernmentLevel, string> = {
  FEDERAL: 'Federal',
  PROVINCIAL: 'Provincial',
  MUNICIPAL: 'Municipal',
  SCHOOL_BOARD: 'School Board',
};

// --- Map / Locations ---

export type SupportLevel = 'LEVEL_1' | 'LEVEL_2' | 'LEVEL_3' | 'LEVEL_4';

export type GeocodeProvider = 'MAPBOX' | 'NOMINATIM' | 'PHOTON' | 'LOCATIONIQ' | 'ARCGIS' | 'UNKNOWN';

export interface Location {
  id: string;
  latitude: string | null; // Prisma Decimal comes as string
  longitude: string | null;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  unitNumber: string | null;
  supportLevel: SupportLevel | null;
  address: string | null;
  sign: boolean;
  signSize: string | null;
  notes: string | null;
  geocodeConfidence: number | null;
  geocodeProvider: GeocodeProvider | null;
  createdByUserId: string | null;
  updatedByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocationsListResponse {
  locations: Location[];
  pagination: PaginationMeta;
}

export interface LocationStats {
  total: number;
  supportLevels: {
    LEVEL_1: number;
    LEVEL_2: number;
    LEVEL_3: number;
    LEVEL_4: number;
    NONE: number;
  };
  signs: number;
  geocoded: number;
  ungeocoded: number;
}

export interface MapSettings {
  id: string;
  latitude: string | null;
  longitude: string | null;
  zoom: number | null;
  walkSheetTitle: string | null;
  walkSheetSubtitle: string | null;
  walkSheetFooter: string | null;
  qrCode1Url: string | null;
  qrCode1Label: string | null;
  qrCode2Url: string | null;
  qrCode2Label: string | null;
  qrCode3Url: string | null;
  qrCode3Label: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GeocodeResult {
  latitude: number;
  longitude: number;
  confidence: number;
  provider: GeocodeProvider;
  formattedAddress?: string;
}

export interface LocationsListParams {
  page?: number;
  limit?: number;
  search?: string;
  supportLevel?: SupportLevel;
  hasSign?: boolean;
  sortBy?: 'createdAt' | 'address' | 'supportLevel';
  sortOrder?: 'asc' | 'desc';
}

export const SUPPORT_LEVEL_LABELS: Record<SupportLevel, string> = {
  LEVEL_1: 'Strong Support',
  LEVEL_2: 'Likely Support',
  LEVEL_3: 'Unsure',
  LEVEL_4: 'Opposition',
};

export const SUPPORT_LEVEL_COLORS: Record<SupportLevel, string> = {
  LEVEL_1: '#27ae60',
  LEVEL_2: '#f1c40f',
  LEVEL_3: '#e67e22',
  LEVEL_4: '#e74c3c',
};

export interface ReverseGeocodeResult {
  address: string;
  city?: string;
  province?: string;
  country?: string;
}

// --- Map / Cuts ---

export type CutCategory = 'CUSTOM' | 'WARD' | 'NEIGHBORHOOD' | 'DISTRICT';

export interface Cut {
  id: string;
  name: string;
  description: string | null;
  color: string;
  opacity: string; // Prisma Decimal comes as string
  category: CutCategory | null;
  isPublic: boolean;
  isOfficial: boolean;
  geojson: string;
  bounds: string | null;
  showLocations: boolean;
  exportEnabled: boolean;
  assignedTo: string | null;
  filterSettings: Record<string, unknown> | null;
  lastCanvassed: string | null;
  completionPercentage: number;
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicCut {
  id: string;
  name: string;
  description: string | null;
  color: string;
  opacity: string;
  category: CutCategory | null;
  geojson: string;
  bounds: string | null;
}

export interface CutsListResponse {
  cuts: Cut[];
  pagination: PaginationMeta;
}

export interface CreateCutPayload {
  name: string;
  geojson: string;
  description?: string;
  color?: string;
  opacity?: number;
  category?: CutCategory;
  isPublic?: boolean;
  isOfficial?: boolean;
  bounds?: string;
  showLocations?: boolean;
  exportEnabled?: boolean;
  assignedTo?: string;
}

export interface UpdateCutPayload {
  name?: string;
  description?: string | null;
  color?: string;
  opacity?: number;
  category?: CutCategory | null;
  isPublic?: boolean;
  isOfficial?: boolean;
  geojson?: string;
  bounds?: string | null;
  showLocations?: boolean;
  exportEnabled?: boolean;
  assignedTo?: string | null;
  lastCanvassed?: string | null;
  completionPercentage?: number;
}

export interface CutsListParams {
  page?: number;
  limit?: number;
  category?: CutCategory;
  search?: string;
}

export interface CutStatistics {
  total: number;
  byLevel: Record<string, number>;
  withSign: number;
}

export const CUT_CATEGORY_LABELS: Record<CutCategory, string> = {
  CUSTOM: 'Custom',
  WARD: 'Ward',
  NEIGHBORHOOD: 'Neighborhood',
  DISTRICT: 'District',
};

export const CUT_CATEGORY_COLORS: Record<CutCategory, string> = {
  CUSTOM: 'default',
  WARD: 'blue',
  NEIGHBORHOOD: 'green',
  DISTRICT: 'purple',
};

export const MAP_ADMIN_ROLES: UserRole[] = ['SUPER_ADMIN', 'MAP_ADMIN'];

// --- Map / Shifts ---

export type ShiftStatus = 'OPEN' | 'FULL' | 'CANCELLED';

export type SignupStatus = 'CONFIRMED' | 'CANCELLED';

export type SignupSource = 'AUTHENTICATED' | 'PUBLIC' | 'ADMIN';

export interface Shift {
  id: string;
  title: string;
  description: string | null;
  date: string;
  startTime: string;
  endTime: string;
  location: string | null;
  maxVolunteers: number;
  currentVolunteers: number;
  status: ShiftStatus;
  isPublic: boolean;
  cutId: string | null;
  cut?: { id: string; name: string } | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: {
    signups: number;
  };
  signups?: ShiftSignup[];
}

export interface ShiftSignup {
  id: string;
  shiftId: string;
  shiftTitle: string | null;
  userId: string | null;
  userEmail: string;
  userName: string | null;
  userPhone: string | null;
  signupDate: string;
  status: SignupStatus;
  signupSource: SignupSource;
  user?: {
    id: string;
    email: string;
    name: string | null;
    phone: string | null;
  };
}

export interface ShiftsListResponse {
  shifts: Shift[];
  pagination: PaginationMeta;
}

export interface ShiftStats {
  total: number;
  open: number;
  full: number;
  cancelled: number;
  upcoming: number;
  totalSignups: number;
}

export interface ShiftsListParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: ShiftStatus;
  upcoming?: boolean;
  sortBy?: 'date' | 'createdAt' | 'title';
  sortOrder?: 'asc' | 'desc';
}

export interface CreateShiftPayload {
  title: string;
  description?: string;
  date: string;
  startTime: string;
  endTime: string;
  location?: string;
  maxVolunteers: number;
  isPublic?: boolean;
  cutId?: string;
}

export interface UpdateShiftPayload {
  title?: string;
  description?: string | null;
  date?: string;
  startTime?: string;
  endTime?: string;
  location?: string | null;
  maxVolunteers?: number;
  isPublic?: boolean;
  status?: ShiftStatus;
  cutId?: string | null;
}

export const SHIFT_STATUS_COLORS: Record<ShiftStatus, string> = {
  OPEN: 'green',
  FULL: 'orange',
  CANCELLED: 'red',
};

export const SHIFT_STATUS_LABELS: Record<ShiftStatus, string> = {
  OPEN: 'Open',
  FULL: 'Full',
  CANCELLED: 'Cancelled',
};

export const SIGNUP_SOURCE_COLORS: Record<SignupSource, string> = {
  AUTHENTICATED: 'blue',
  PUBLIC: 'green',
  ADMIN: 'purple',
};

// --- Landing Pages ---

export type EditorMode = 'VISUAL' | 'CODE';

export type MkdocsExportMode = 'THEMED' | 'STANDALONE';

export interface LandingPage {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  editorMode: EditorMode;
  blocks: unknown; // GrapesJS project data
  htmlOutput: string | null;
  cssOutput: string | null;
  mkdocsPath: string | null;
  mkdocsStubPath: string | null;
  mkdocsExportMode: MkdocsExportMode;
  mkdocsHideNav: boolean;
  mkdocsHideToc: boolean;
  published: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  seoImage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PageBlock {
  id: string;
  type: string;
  label: string;
  schema: Record<string, unknown>;
  defaults: Record<string, unknown>;
  thumbnail: string | null;
  category: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface LandingPagesListResponse {
  pages: LandingPage[];
  pagination: PaginationMeta;
}

export interface LandingPagesListParams {
  page?: number;
  limit?: number;
  search?: string;
  published?: 'true' | 'false';
}

// --- Docs / Code Server ---

export interface DocsStatus {
  mkdocs: { online: boolean; url: string };
  codeServer: { online: boolean; url: string };
  siteServer: { online: boolean; url: string };
}

export interface DocsConfig {
  codeServerPort: number;
  mkdocsPort: number;
  mkdocsSitePort: number;
}

// --- Docs / File Tree ---

export interface FileNode {
  name: string;
  path: string;
  isDirectory: boolean;
  children?: FileNode[];
}

// --- Platform Services ---

export interface ServicesStatus {
  nocodb: { online: boolean; url: string };
  n8n: { online: boolean; url: string };
  gitea: { online: boolean; url: string };
  mailhog: { online: boolean; url: string };
}

export interface ServicesConfig {
  nocodbPort: number;
  n8nPort: number;
  giteaPort: number;
  mailhogPort: number;
  domain: string;
  nocodbSubdomain: string;
  n8nSubdomain: string;
  giteaSubdomain: string;
  mailhogSubdomain: string;
}

// --- Site Settings ---

export interface SiteSettings {
  id: string;
  organizationName: string;
  organizationShortName: string;
  organizationLogoUrl: string | null;
  organizationFaviconUrl: string | null;
  adminColorPrimary: string;
  adminColorBgBase: string;
  publicColorPrimary: string;
  publicColorBgBase: string;
  publicColorBgContainer: string;
  publicHeaderGradient: string;
  footerText: string;
  loginSubtitle: string;
  emailFromName: string;
  // SMTP fields (only present from admin endpoint)
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPass?: string;
  smtpFromAddress?: string;
  smtpActiveProvider?: 'mailhog' | 'production';
  emailTestMode?: boolean;
  testEmailRecipient?: string;
  enableInfluence: boolean;
  enableMap: boolean;
  enableNewsletter: boolean;
  enableLandingPages: boolean;
  createdAt: string;
  updatedAt: string;
}

// --- MkDocs Config ---

export interface MkDocsConfigResponse {
  content: string;
}

export interface MkDocsBuildResult {
  success: boolean;
  output: string;
  duration: number;
}

// --- Pangolin ---

export interface PangolinStatus {
  configured: boolean;
  healthy: boolean;
  pangolinUrl: string | null;
  orgId: string | null;
  siteId: string | null;
  newtConfigured: boolean;
}

export interface PangolinConfig {
  pangolinApiUrl: string | null;
  pangolinEndpoint: string | null;
  orgId: string | null;
  siteId: string | null;
  newtId: string | null;
  newtConfigured: boolean;
  domain: string;
}

export interface PangolinResource {
  resourceId: string;
  siteId: string;
  orgId: string;
  name: string;
  subdomain?: string;
  fullDomain?: string;
  ssl?: boolean;
  active?: boolean;
  proxyPort?: number;
  protocol?: string;
}

// --- Listmonk ---

export interface ListmonkStatus {
  enabled: boolean;
  connected: boolean;
  initialized: boolean;
  lastSyncAt: string | null;
  lastError: string | null;
}

export interface ListmonkListStat {
  name: string;
  subscriberCount: number;
}

export interface ListmonkStats {
  lists: ListmonkListStat[];
}

export interface ListmonkSyncResult {
  success: boolean;
  message: string;
  results?: {
    total: number;
    success: number;
    failed: number;
    errors: string[];
  };
}

// --- Geocoding ---

export interface GeocodeSearchResult {
  latitude: number;
  longitude: number;
  displayName: string;
  type: string;
  provider: string;
}

// --- Bulk Import ---

export interface BulkImportResult {
  total: number;
  created: number;
  skippedDuplicate: number;
  skippedOutOfBounds: number;
  skippedInvalid: number;
  errors: string[];
}

// --- NAR Server Import ---

export interface NarDataset {
  provinceCode: string;
  provinceName: string;
  provinceAbbr: string;
  addressFiles: { filename: string; sizeFormatted: string; sizeBytes: number }[];
  locationFiles: { filename: string; sizeFormatted: string; sizeBytes: number }[];
  totalAddressSize: number;
  totalLocationSize: number;
}

export interface NarDatasetsResponse {
  narDir: string | null;
  datasets: NarDataset[];
}

export interface NarServerImportResult {
  provinceCode: string;
  provinceName: string;
  totalRows: number;
  created: number;
  skippedDuplicate: number;
  skippedOutOfBounds: number;
  skippedNonResidential: number;
  skippedInvalid: number;
  errors: string[];
  durationMs: number;
}

export interface NarImportProgress {
  status: 'loading-locations' | 'importing' | 'complete' | 'failed';
  totalRows: number;
  created: number;
  skippedDuplicate: number;
  skippedOutOfBounds: number;
  skippedNonResidential: number;
  skippedInvalid: number;
  currentFile: string;
  provinceName: string;
  error?: string;
  result?: NarServerImportResult;
}

// --- SMTP Test Results ---

export interface SmtpTestResult {
  success: boolean;
  message: string;
}

export interface SmtpSendTestResult {
  success: boolean;
  messageId?: string;
  testMode: boolean;
  recipient: string;
}

export interface ListmonkSyncAllResult {
  success: boolean;
  message: string;
  results?: {
    participants: { total: number; success: number; failed: number; errors: string[] };
    locations: { total: number; success: number; failed: number; errors: string[] };
    users: { total: number; success: number; failed: number; errors: string[] };
  };
}
