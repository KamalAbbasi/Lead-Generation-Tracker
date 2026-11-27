// Shared types for the East River LeadGen dashboard data model.

export interface EmailMetrics {
  sent: number; // A1: leads emailed
  delivered: number;
  opened: number;
  replied: number;
  followups: number; // leads that received ≥1 follow-up (used in the funnel)
  followupMessages: number; // B2: total follow-up messages (sum of the counts)
  totalSends: number; // A2: leads emailed + follow-up messages
  deliveryRate: number;
  openRate: number;
  replyRate: number;
}

export interface LinkedInMetrics {
  sent: number;
  delivered: number;
  accepted: number;
  followup: number;
  acceptRate: number;
  deliveryRate: number;
}

export interface Qualification {
  qualified: number;
  disqualified: number;
}

export interface TrendPoint {
  date: string;
  emailSent: number;
  emailOpen: number;
  emailReply: number;
  emailFollowup: number; // follow-up messages dated by last_contacted
  liSent: number;
  liAccepted: number;
  liFollowup: number; // LinkedIn follow-ups dated by Outreach Date
}

export interface Lead {
  company: string;
  name: string;
  title: string;
  email: string;
  channel: 'li' | 'email' | '-';
  stage: 'Replied' | 'Accepted' | 'Opened' | 'Sent' | '-'; // combined furthest stage (mixed-channel tables)
  emailStage: 'Replied' | 'Opened' | 'Sent' | '-'; // email-only status
  liStage: 'Accepted' | 'Sent' | '-'; // LinkedIn-only status (never "Opened")
  phone: string;
  seniority: string;
  country: string;
  industry: string;
  website: string;
  status: string;
  lastContact: string;
  linkedinUrl: string;
  firstMessage: string;
  followupMessage: string;
  followupCount: number;
  emailDate: string; // last_contacted (ISO)
  outreachDate: string; // LinkedIn Outreach Date (ISO)
}

export interface Scraper {
  key: 'api' | 'gmap';
  name: string;
  totalLeads: number;
  hasCountry: boolean;
  hasQualification: boolean;
  email: EmailMetrics;
  linkedin: LinkedInMetrics;
  qualification: Qualification | null;
  country: Record<string, number> | null;
  trend: TrendPoint[];
  leads: Lead[];
}

export interface Combined {
  totalLeads: number;
  email: EmailMetrics;
  linkedin: LinkedInMetrics;
}

// ---- WARM (Master Sheet — inbound/marketplace leads) ----
export interface WarmLead {
  sno: string;
  name: string;
  business: string;
  email: string;
  emails: string[];
  phone: string;
  phones: string[];
  country: string;
  cityState: string;
  service: string;
  source: string;
  qualification: string; // Yes / No / Maybe / ''
  emailSentStatus: string; // Yes / No / Email Address NIL / ''
  emailSent: boolean;
  emailOpenStatus: string; // raw (Opened / Bounced / Replied / …)
  opened: boolean;
  replied: boolean;
  bounced: boolean;
  linkedin: string; // No / Only Note / Note & Mail / ''
  linkedinStatus: string; // raw LinkedIn Outreach Status
  connected: boolean;
  active: string; // Email / LinkedIn / Facebook / ''
  isActive: boolean;
  leadStatus: string; // Intrested / Already Hired / … / ''
  followup: boolean;
  details: string;
  link: string;
  date: string; // ISO yyyy-mm-dd, carried down from the sheet's date-separator rows
}

export interface WarmTrendPoint {
  date: string;
  leads: number;
  qualified: number;
  active: number; // responses received
  emailSent: number;
  opened: number;
  replied: number;
  linkedinOutreach: number;
  connected: number;
  followups: number;
  interested: number;
}

export interface NameValue {
  name: string;
  value: number;
}

export interface SourcePerf {
  name: string;
  total: number;
  qualified: number;
  active: number;
  interested: number;
}

export interface WarmData {
  total: number;
  qualified: number;
  contacted: number;
  emailSent: number;
  opened: number;
  replied: number;
  bounced: number;
  linkedinOutreach: number;
  connected: number;
  active: number;
  interested: number;
  followups: number;
  qualifiedRate: number;
  activeRate: number;
  bySource: SourcePerf[];
  byStatus: NameValue[];
  byQualification: NameValue[];
  byActiveChannel: NameValue[];
  byService: NameValue[];
  byCountry: NameValue[];
  byEmailOpen: NameValue[];
  trend: WarmTrendPoint[];
  dateRange: { from: string; to: string } | null;
  options: {
    source: string[];
    qualification: string[];
    emailSent: string[];
    linkedin: string[];
    activeLeads: string[];
    leadStatus: string[];
  };
  leads: WarmLead[];
}

export interface DashboardData {
  updatedAt: string;
  scrapers: {
    api: Scraper;
    gmap: Scraper;
  };
  combined: Combined;
  warm: WarmData;
  cached?: boolean;
}
