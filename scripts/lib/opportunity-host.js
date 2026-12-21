// scripts/lib/opportunity-host.js
//
// Host attribution is diagnostic only, not a way to identify Maps results. Kept pure so it
// can be tested offline. daily-audit.js calls labelOpportunityHosts() on the
// opportunities findOpportunities() builds, before they reach the email or the
// recommendation prompt.
//
// Historical apex observations cannot establish the search surface. A majority
// of legacy URL impressions (or no www observation) therefore requires verification.
// The retained google-profile enum is for compatibility, not inferred from GSC.

export const LEVERS = Object.freeze({
  PROFILE: 'google-profile',
  WEBSITE: 'website',
  UNKNOWN: 'unknown',
});

export const LEVER_LABEL = Object.freeze({
  'google-profile': 'Google profile',
  'website': 'Website',
  'unknown': 'Unverified',
});

// Opportunities whose subject is a search query. Page-level kinds already name
// one address, and the orphan kind is about links, not a listing.
const QUERY_KINDS = new Set(['striking-distance', 'weak-ctr']);

export const PROFILE_SHARE = 0.5;

function fmtPos(p) {
  return Number.isFinite(p) && p > 0 ? Number(p).toFixed(1) : '?';
}

/**
 * Where a query's impressions sit, from a hostQueries entry
 * ({ query, hosts: { www, apex, beta } }).
 * @returns null when the entry is missing or has no impressions.
 */
export function hostShare(entry) {
  if (!entry || !entry.hosts) return null;
  const get = k => entry.hosts[k] || { clicks: 0, impressions: 0, position: null };
  const www = get('www'), apex = get('apex'), beta = get('beta');
  const total = (www.impressions || 0) + (apex.impressions || 0) + (beta.impressions || 0);
  if (!total) return null;
  return { total, www, apex, beta, apexShare: (apex.impressions || 0) / total };
}

/** Label one opportunity. Returns a NEW object; the input is not changed. */
export function labelOpportunityHost(opportunity, hostQueries) {
  const o = { ...opportunity };
  if (!QUERY_KINDS.has(o.kind)) {
    o.lever = o.lever || LEVERS.WEBSITE;
    return o;
  }
  const key = String(o.subject || '').toLowerCase();
  const entry = (hostQueries || []).find(e => String(e.query || '').toLowerCase() === key);
  const share = hostShare(entry);
  if (!share) {
    o.lever = LEVERS.UNKNOWN;
    return o;
  }

  const pct = Math.round(share.apexShare * 100);
  const wwwPart = share.www.impressions
    ? `the website itself (www) sits at position ${fmtPos(share.www.position)} with ${share.www.impressions} impressions and ${share.www.clicks} clicks`
    : 'there is no recorded www observation for it';

  if (share.apexShare >= PROFILE_SHARE || !share.www.impressions || !Number.isFinite(share.www.position) || share.www.position <= 0) {
    o.lever = LEVERS.UNKNOWN;
    o.evidence = `${o.evidence} Split by address: ${pct}% of the impressions are on the old address doryangel.com at position ${fmtPos(share.apex.position)} (GSC URL attribution only); ${wwwPart}. Maps ranking and the appropriate lever are unverified. Check Google-selected canonical and independent local metrics before making a change.`;
  } else {
    o.lever = LEVERS.WEBSITE;
    o.evidence = `${o.evidence} Split by address: ${wwwPart}; ${pct}% of the impressions are on the old address doryangel.com.`;
  }
  return o;
}

export function labelOpportunityHosts(opportunities, hostQueries) {
  return (opportunities || []).map(o => labelOpportunityHost(o, hostQueries));
}
