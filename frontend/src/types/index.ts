export type UserRole = 'CUSTOMER' | 'STAFF' | 'ADMIN';
export type MemberRole = 'ADMIN' | 'STAFF';
export type OrganisationType =
  | 'HOSPITAL'
  | 'BANK'
  | 'EDUCATION'
  | 'GOVERNMENT'
  | 'SALON'
  | 'LABORATORY'
  | 'SERVICE_CENTRE'
  | 'OTHER';
export type QueueStatus = 'OPEN' | 'PAUSED' | 'CLOSED';
export type CounterStatus = 'OPEN' | 'CLOSED';
export type TokenStatus = 'WAITING' | 'CALLED' | 'SERVING' | 'COMPLETED' | 'SKIPPED' | 'CANCELLED' | 'NO_SHOW';
export type JoiningType = 'REMOTE' | 'WALK_IN';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  createdAt: string;
  memberships?: {
    id: string;
    role: MemberRole;
    organisation: { id: string; name: string; slug: string; organisationType: OrganisationType };
  }[];
  stats?: { totalVisits: number; completed: number; cancelled: number; noShow: number };
}

export interface DayHours {
  open: string;
  close: string;
  closed?: boolean;
}
export type OperatingHours = Partial<Record<'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun', DayHours>>;

export interface NowServingItem {
  tokenNumber: string;
  status: TokenStatus;
  counterName: string | null;
  calledAt: string | null;
}

export interface PublicQueueSummary {
  id: string;
  name: string;
  tokenPrefix: string;
  status: QueueStatus;
  organisationId: string;
  serviceId: string;
  serviceName: string;
  serviceDescription: string | null;
  serviceActive: boolean;
  remoteJoiningEnabled: boolean;
  walkInEnabled: boolean;
  maxCapacity: number | null;
  isFull: boolean;
  waitingCount: number;
  inServiceCount: number;
  nowServing: NowServingItem[];
  nextTokenNumbers: string[];
  activeCounters: number;
  noCountersOpen: boolean;
  averageServiceMinutes: number;
  estimatedWaitMinutes: number;
  operatingDay: string;
  // Admin fields when member:
  operatingHours?: OperatingHours | null;
  nextTokenNumber?: number;
  counters?: { id: string; name: string; status: CounterStatus; isActive: boolean }[];
}

export interface OrganisationCard {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  organisationType: OrganisationType;
  address: string | null;
  city: string | null;
  logoUrl: string | null;
  services: { id: string; name: string }[];
  openNow: boolean;
  queueStatus: QueueStatus;
  openQueues: number;
  totalWaiting: number;
  shortestWaitMinutes: number | null;
  remoteJoiningAvailable: boolean;
}

export interface OrganisationDetail {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  organisationType: OrganisationType;
  address: string | null;
  city: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  logoUrl: string | null;
  timezone: string;
  operatingHours: OperatingHours | null;
  enforceOperatingHours: boolean;
  allowCustomerCancel: boolean;
  staffCanCancel: boolean;
  approachingThreshold: number;
  displayAnnouncement: string | null;
  openNow: boolean;
  queueStatus: QueueStatus;
  openQueues: number;
  totalWaiting: number;
  shortestWaitMinutes: number | null;
  remoteJoiningAvailable: boolean;
  services: (Omit<ServiceItem, 'queues'> & { queues: PublicQueueSummary[] })[];
}

export interface ServiceItem {
  id: string;
  organisationId: string;
  name: string;
  description: string | null;
  averageServiceTime: number;
  remoteJoiningEnabled: boolean;
  walkInEnabled: boolean;
  isActive: boolean;
  queues?: { id: string; name: string; tokenPrefix: string; status: QueueStatus }[];
}

export interface TokenRecord {
  id: string;
  tokenNumber: string;
  sequence: number;
  status: TokenStatus;
  joiningType: JoiningType;
  queueId: string;
  queueName: string | null;
  serviceName: string | null;
  counterId: string | null;
  counterName: string | null;
  customerName?: string;
  customerPhone?: string | null;
  isRegisteredCustomer?: boolean;
  recallCount: number;
  cancelReason: string | null;
  operatingDay: string;
  joinedAt: string;
  calledAt: string | null;
  serviceStartedAt: string | null;
  completedAt: string | null;
  skippedAt: string | null;
  cancelledAt: string | null;
  organisation?: {
    id: string;
    name: string;
    slug: string;
    address?: string | null;
    city?: string | null;
    allowCustomerCancel?: boolean;
  };
  queueStatus?: QueueStatus;
  position?: number | null;
  peopleAhead?: number | null;
  estimatedWaitMinutes?: number | null;
  nowServing?: NowServingItem[];
  activeCounters?: number;
  totalWaiting?: number;
  canCancel?: boolean;
}

export interface CounterItem {
  id: string;
  name: string;
  status: CounterStatus;
  isActive: boolean;
  organisation: { id: string; name: string; slug: string };
  queues: { id: string; name: string; tokenPrefix: string; status: QueueStatus }[];
  staff: { id: string; name: string; email: string }[];
  currentToken: TokenRecord | null;
  servedToday: number;
}

export interface StaffMember {
  id: string;
  userId: string;
  role: MemberRole;
  isActive: boolean;
  name: string;
  email: string;
  phone: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  counters: { id: string; name: string }[];
  servedToday: number;
}

export interface NotificationItem {
  id: string;
  tokenId: string | null;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export interface AnalyticsOverview {
  rangeDays: number;
  today: {
    operatingDay: string;
    served: number;
    waiting: number;
    inService: number;
    skipped: number;
    cancelled: number;
    noShow: number;
    totalIssued: number;
  };
  period: {
    totalIssued: number;
    completed: number;
    servedThisWeek: number;
    cancelled: number;
    noShow: number;
    cancellationRate: number;
    avgWaitMinutes: number | null;
    avgServiceMinutes: number | null;
  };
  resources: { activeQueues: number; totalCounters: number; openCounters: number };
  recentActivity: {
    id: string;
    eventType: string;
    queueName: string | null;
    counterName: string | null;
    tokenNumber: string | null;
    staffName: string | null;
    createdAt: string;
  }[];
}

export interface QueueAnalytics {
  rangeDays: number;
  daily: { day: string; served: number; cancelled: number; total: number; avgWaitMinutes: number | null }[];
  weekly: { week: string; served: number; total: number }[];
  peakHours: { hour: number; label: string; count: number }[];
  byQueue: {
    queueId: string;
    name: string;
    total: number;
    served: number;
    cancelled: number;
    cancellationRate: number;
    avgWaitMinutes: number | null;
    avgServiceMinutes: number | null;
  }[];
}

export interface CounterPerformance {
  counterId: string;
  name: string;
  served: number;
  skippedOrNoShow: number;
  avgServiceMinutes: number | null;
  avgWaitMinutes: number | null;
}

export interface DisplayPayload {
  organisation: {
    id: string;
    slug: string;
    name: string;
    organisationType: OrganisationType;
    timezone: string;
    announcement: string | null;
  };
  serverTime: string;
  counters: {
    id: string;
    name: string;
    status: CounterStatus;
    serving: { tokenNumber: string; status: TokenStatus; queueName: string; calledAt: string | null } | null;
  }[];
  recentlyCalled: {
    tokenNumber: string;
    status: TokenStatus;
    counterName: string | null;
    queueName: string;
    calledAt: string | null;
  }[];
  queues: {
    id: string;
    name: string;
    tokenPrefix: string;
    status: QueueStatus;
    waitingCount: number;
    nextTokens: string[];
  }[];
}
