export type EmailDomainStatus = "pending" | "verified" | "failed";

export type EmailDnsRecordType = "TXT" | "MX" | "CNAME";

// Reflet exact d'un enregistrement DNS tel que retourné par l'API Resend —
// jamais construit à la main côté application (cf. migration 0045).
export type EmailDnsRecord = {
  // Libellé réel renvoyé par Resend (ex. "SPF", "DKIM", "Tracking") —
  // distinct de `type` (le type DNS technique : TXT/MX/CNAME).
  record?: string;
  type: EmailDnsRecordType;
  name: string;
  value: string;
  status?: "verified" | "pending" | "failed" | "not_started" | string;
  ttl?: string | null;
  priority?: number | null;
};

export type EmailDomain = {
  id: string;
  workspace_id: string;
  workspace_integration_id: string;
  domain: string;
  provider_domain_id: string | null;
  region: string | null;
  status: EmailDomainStatus;
  dns_records: EmailDnsRecord[];
  last_checked_at: string | null;
  last_check_error: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
};

export type EmailSender = {
  id: string;
  workspace_id: string;
  email_domain_id: string;
  local_part: string;
  display_name: string | null;
  is_default: boolean;
  created_at: string;
};
