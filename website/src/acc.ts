/**
 * Astron Command Center (admin.astronlabs.in): visitor analytics + enquiry form.
 * - Visitor analytics: privacy-friendly tracker (no cookies, no personal data).
 * - Digital marketing: remembers the ad/social campaign (utm_source, utm_medium, utm_campaign) the visitor
 *   arrived with during this visit, so an enquiry can be credited to it.
 * - Enquiries from the contact form go straight into Leads & CRM.
 * Override with VITE_ACC_URL / VITE_ACC_SITE_ID; set VITE_ACC_URL=off to disable.
 */
const ACC_URL = ((import.meta.env.VITE_ACC_URL as string | undefined) ?? 'https://admin.astronlabs.in').replace(/\/+$/, '');
const SITE_ID = (import.meta.env.VITE_ACC_SITE_ID as string | undefined) ?? 'acc_sahaasra';
const enabled = ACC_URL !== 'off' && !!SITE_ID;
const KEY = 'acc_visit';

interface Visit {
  landing: string;
  q: { source?: string; medium?: string; campaign?: string };
}

function readVisit(): Visit | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Visit | null;
  } catch {
    return null;
  }
}

export function initAcc() {
  if (!enabled || typeof window === 'undefined') return;
  // Campaign of this visit: the first page's utm_* (kept only for this browser tab session).
  const p = new URLSearchParams(window.location.search);
  const q = { source: p.get('utm_source') ?? undefined, medium: p.get('utm_medium') ?? undefined, campaign: p.get('utm_campaign') ?? undefined };
  const current = readVisit();
  if (!current || q.source || q.campaign) {
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ landing: window.location.pathname, q: q.source || q.campaign ? q : (current?.q ?? {}) }));
    } catch {
      /* storage blocked */
    }
  }
  if (/^(localhost|127\.)/.test(window.location.hostname)) return;
  const s = document.createElement('script');
  s.src = `${ACC_URL}/t/tracker.js`;
  s.defer = true;
  s.dataset.siteId = SITE_ID;
  document.head.appendChild(s);
}

export interface Enquiry {
  name: string;
  phone?: string;
  email?: string;
  company?: string;
  interest?: string;
  message?: string;
  /** Honeypot field (must stay empty). */
  website?: string;
}

/** Sends an enquiry to Leads & CRM. Throws with a readable message on failure. */
export async function sendEnquiry(e: Enquiry) {
  if (!enabled) throw new Error('The form is not available right now. Please call or WhatsApp us.');
  const v = readVisit();
  let res: Response;
  try {
    res = await fetch(`${ACC_URL}/t/lead`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ s: SITE_ID, ...e, page: window.location.pathname, landing: v?.landing ?? '', q: v?.q ?? {} }),
    });
  } catch {
    throw new Error('Could not send your message. Please check your connection, or call / WhatsApp us.');
  }
  const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!res.ok || !body.ok) throw new Error(body.error ?? 'Could not send your message. Please call or WhatsApp us.');
}
