// scripts/lib/recommendation-evidence.js
//
// SEO-01C: a recommendation to change something reaches the owner only when the
// measured data supports that exact change on that exact page.
//
// ⚠️ WHY THIS EXISTS. The SEO-01B review showed that the model can label an
// infrastructure change "improve-existing" and point it at a real but unrelated
// post. Filtering on words cannot close that: any wording filter can be
// re-worded. So this module does not judge the wording. It works like this:
//
//   1. The model picks an OPERATION from a closed list, an exact page, and
//      (where needed) a search query. Nothing outside the list is approvable.
//   2. Code looks the page and the query up in the measured data and compares
//      the numbers the model quoted. A page/query pair that Search Console never
//      reported, or a number that does not match, fails.
//   3. Each operation has its own evidence rule (e.g. a snippet rewrite needs a
//      page-one position with a weak CTR).
//   4. The approved work is WRITTEN BY CODE from operation + page + query. The
//      model's own text is kept as a note and never becomes the work order. So a
//      mislabelled recommendation can, at worst, authorise a small measured
//      edit to a page that needed it. It can never authorise a redirect, a
//      Google profile change, or an edit to another page.
//
// Used twice with the same inputs, by daily-audit.js before the email and by
// queue-approved-post.js at approval time. The second run does not trust the
// first: it recomputes everything from the committed evidence file.
//
// PURE: no network, no git, no file access.

import { titleTokens, findPII } from './improvement-governance.js';

export const EVIDENCE_FILE = './project/seo/evidence.json';
export const SITE_ORIGIN = 'https://www.doryangel.com';

export const MEASURE_DAYS = 28;
// Same number as MIN_IMPRESSIONS_FOR_VERDICT in daily-audit.js, on purpose: with
// fewer impressions the 28-day check cannot give a verdict, so approving the
// change would be an experiment nobody can read.
export const MIN_PAGE_IMPRESSIONS = 60;
// Same reporting floor as MIN_RANK_IMPRESSIONS in bronx-rank.js.
export const MIN_QUERY_IMPRESSIONS = 20;
export const MAX_LEGACY_SHARE = 0.5;
export const WEAK_CTR = 0.02;
// 0 clicks from 20 impressions is noise. The CTR is judged on the whole page,
// with enough impressions; the query only proves what people were looking for.
export const MIN_CTR_IMPRESSIONS = 100;
export const REFRESH_AGE_DAYS = 270;
// A cycle lasts 14 days and Search Console lags 3; past this the data is stale.
export const MAX_EVIDENCE_AGE_DAYS = 21;
// Rows below this are not kept: they cannot support a change, and the file is
// committed to a public repository.
const MIN_STORED_QUERY_IMPRESSIONS = MIN_QUERY_IMPRESSIONS;

const isNum = v => typeof v === 'number' && Number.isFinite(v);
const DAY = 86400000;
const dayMs = iso => Date.parse(`${iso}T00:00:00Z`);

// ─── The closed list of operations ───────────────────────────────────────────

const inBand = (p, lo, hi) => isNum(p) && p >= lo && p <= hi;

export const OPERATIONS = Object.freeze({
  'rewrite-snippet': {
    label: 'Rewrite the title tag and meta description',
    actions: ['improve-existing', 'site-change'],
    needsQuery: true,
    metrics: ['clicks', 'ctr'],
    rule: `the page and the query both rank 1-10 with a CTR below ${WEAK_CTR * 100}%, on at least ${MIN_CTR_IMPRESSIONS} page impressions`,
    test: ({ page, query }) => [page, query].every(r => inBand(r.position, 1, 10) && r.ctr < WEAK_CTR) && page.impressions >= MIN_CTR_IMPRESSIONS,
    scope: (url, q) => `Rewrite only the title tag and meta description of ${url} so they answer the search "${q}". No other change.`,
    link: ({ page, query }) => `This page already ranks at position ${page.position.toFixed(1)} but only ${(page.ctr * 100).toFixed(1)}% of ${page.impressions} views became clicks. "${query.query}" is a search it is shown for, so the text shown in Google is the part to change.`,
    accept: url => [`Only the title tag and meta description of ${url} changed`, 'Title is at most 60 characters and description at most 155', 'The page address did not change'],
  },
  'expand-content': {
    label: 'Expand the page content',
    actions: ['improve-existing', 'site-change'],
    needsQuery: true,
    metrics: ['position', 'clicks', 'impressions'],
    rule: 'the query ranks 8-25 on this page',
    test: ({ query }) => inBand(query.position, 8, 25),
    scope: (url, q) => `Expand the body text of ${url} so it covers the search "${q}" more fully. No change to the page address, title tag or other pages.`,
    link: ({ query }) => `Google already ranks this page for "${query.query}" at position ${query.position.toFixed(1)}, close to page one, so fuller coverage of that search on this page is the direct lever.`,
    accept: url => [`Only the body text of ${url} changed`, 'The new text answers the named search', 'The page address did not change'],
  },
  'refresh-content': {
    label: 'Refresh dated content',
    actions: ['improve-existing'],
    needsQuery: false,
    metrics: ['clicks', 'impressions', 'position'],
    rule: `the post is at least ${REFRESH_AGE_DAYS} days old and earned at most 1 click`,
    test: ({ page, post, asOf }) => page.clicks <= 1 && Boolean(post) && (dayMs(asOf) - dayMs(post.publishedDate)) / DAY >= REFRESH_AGE_DAYS,
    scope: url => `Refresh the dated figures and details in the body text of ${url}. No change to the page address or other pages.`,
    link: ({ page, post }) => `The post is from ${post.publishedDate} and still earns ${page.impressions} impressions but only ${page.clicks} click(s). Dated details are the likely cause; the 28-day check tests that assumption.`,
    accept: url => [`Only the body text of ${url} changed`, 'Dated figures were checked and updated', 'The page address did not change'],
  },
  'add-internal-links': {
    label: 'Add internal links to this post',
    actions: ['site-change'],
    needsQuery: false,
    metrics: ['impressions', 'clicks', 'position'],
    rule: 'no other post links to this post',
    test: ({ post, posts }) => Boolean(post) && inboundLinks(post.slug, posts) === 0,
    scope: url => `Add 1-2 internal links from related older posts to ${url}. No other change.`,
    link: ({ page }) => `Google shows this post (${page.impressions} impressions) but no other post links to it, so internal links are the missing part.`,
    accept: url => [`At least one other post links to ${url}`, 'Only link lines were added', 'No broken links'],
  },
});

// Known kinds of change with NO measured source connected. Listed so the reason
// says what is missing. An operation in neither list is refused as well.
export const UNSUPPORTED_OPERATIONS = Object.freeze({
  'redirect-or-canonical': 'no verified redirect or canonical fault on file; 301 and 308 are both permanent, so swapping them is not a fix',
  'business-profile': 'no independent Google Business Profile or local-rank data is connected; Search Console addresses do not measure Maps',
  other: 'the change is not one of the operations that can be checked against data',
});

export function inboundLinks(slug, posts) {
  const re = new RegExp(`/blog/${slug}(?![a-z0-9-])`);
  return (posts || []).filter(p => p.slug !== slug && re.test(String(p.content || ''))).length;
}

// ─── Evidence file ───────────────────────────────────────────────────────────

/** Canonical www address with a trailing slash, or null for any other address. */
export function canonicalUrl(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return null;
  let u;
  try { u = new URL(raw, SITE_ORIGIN); } catch { return null; }
  if (u.origin !== SITE_ORIGIN || u.search || u.hash || u.username || u.password) return null;
  const path = u.pathname.toLowerCase();
  return SITE_ORIGIN + (path.endsWith('/') || /\.html$/.test(path) ? path : `${path}/`);
}

const metrics = r => ({
  clicks: r.clicks ?? 0,
  impressions: r.impressions,
  ctr: (r.clicks ?? 0) / r.impressions,
  position: isNum(r.position) && r.position > 0 ? Number(r.position.toFixed(2)) : null,
});

/** Two address variants of one page become one row; an unknown position stays unknown. */
function mergeRows(a, b) {
  if (!a) return b;
  const impressions = a.impressions + b.impressions;
  return {
    clicks: (a.clicks ?? 0) + (b.clicks ?? 0),
    impressions,
    position: isNum(a.position) && isNum(b.position)
      ? (a.position * a.impressions + b.position * b.impressions) / impressions : null,
  };
}

/**
 * Shape raw Search Console rows into the evidence both scripts check against.
 * @param pageRows      rows with keys [page]
 * @param pageQueryRows rows with keys [page, query]
 */
export function buildEvidence({ window, capturedOn, pageRows = [], pageQueryRows = [] }) {
  const usable = r => isNum(r?.impressions) && r.impressions > 0;
  // Search queries become keys here, so no inherited names.
  const pages = Object.create(null);
  for (const r of pageRows.filter(usable)) {
    const url = canonicalUrl(r.keys?.[0]);
    if (url) pages[url] = mergeRows(pages[url], r);
  }
  const pairs = Object.create(null), totals = Object.create(null);
  for (const r of pageQueryRows.filter(usable)) {
    const [page, rawQuery] = r.keys || [];
    const query = String(rawQuery || '').toLowerCase().trim();
    if (!page || !query) continue;
    const t = totals[query] || (totals[query] = { all: 0, legacy: 0 });
    t.all += r.impressions;
    if (!/^https:\/\/www\.doryangel\.com\//i.test(page)) t.legacy += r.impressions;
    const url = canonicalUrl(page);
    if (!url) continue;
    const row = pairs[url] || (pairs[url] = Object.create(null));
    row[query] = mergeRows(row[query], r);
  }
  return {
    source: 'Google Search Console API, web search, final data',
    capturedOn,
    window: { from: window.startDate, to: window.endDate },
    pages: Object.fromEntries(Object.entries(pages).map(([u, r]) => [u, metrics(r)])),
    queries: Object.fromEntries(Object.entries(pairs).map(([u, byQ]) => [u,
      Object.entries(byQ)
        .filter(([q, r]) => r.impressions >= MIN_STORED_QUERY_IMPRESSIONS && !findPII(q).length)
        .sort((a, b) => b[1].impressions - a[1].impressions)
        .map(([q, r]) => ({ query: q, ...metrics(r), legacyShare: Number((totals[q].legacy / totals[q].all).toFixed(3)) })),
    ]).filter(([, list]) => list.length)),
  };
}

/** Problem with the evidence itself (missing, partial window, stale), or null. */
export function evidenceProblem(evidence, asOf) {
  if (!evidence?.pages || !evidence?.queries || !evidence?.window) return 'no measured page data is available for this cycle';
  const { from, to } = evidence.window;
  const days = Math.round((dayMs(to) - dayMs(from)) / DAY) + 1;
  if (days !== MEASURE_DAYS) return `the measured period is not ${MEASURE_DAYS} full days`;
  const age = (dayMs(asOf) - dayMs(to)) / DAY;
  if (!(age >= 0 && age <= MAX_EVIDENCE_AGE_DAYS)) return `the measured data ends ${to}, too far from ${asOf} to act on`;
  return null;
}

// ─── Checks on what the model wrote ──────────────────────────────────────────

/** Impression and click counts quoted in the text that match no measured row. */
function unmatchedNumbers(text, rows) {
  const out = [];
  const re = /(?<!(?:impressions|clicks)\s*[:=]\s*[\d,]*)(\d[\d,]*(?:\.\d+)?)\s*(?:total\s+)?(imp(?:r|ressions?)?|clicks?)\b/gi;
  for (const m of String(text || '').matchAll(re)) {
    const n = Number(m[1].replace(/,/g, ''));
    const key = /^c/i.test(m[2]) ? 'clicks' : 'impressions';
    if (!rows.some(r => r[key] === n)) out.push(m[0]);
  }
  return out;
}

/** Site addresses named in the text other than the target page. */
export function otherAddresses(text, targetUrl) {
  const out = [];
  const re = /(?:https?:\/\/)?(?:[a-z0-9-]+\.)*doryangel\.com(?:\/[^\s"'<>),;]*)?/gi;
  for (const m of String(text || '').matchAll(re)) {
    const raw = m[0].replace(/[.:]+$/, '');
    const url = canonicalUrl(/^https?:/i.test(raw) ? raw : `https://${raw}`);
    if (!targetUrl || url !== targetUrl) out.push(raw);
  }
  return out;
}

// Words that fit every page on this site, so sharing one says nothing.
const GENERIC = new Set(titleTokens(
  'bronx newyork york new city property properties management manager managers company companies landlord owner owners rental rent building '
  + 'unit apartment post page site website blog article content title meta description tag snippet search google query '
  + 'rank ranking click clicks impression impressions position improve update rewrite expand refresh add change changes '
  + 'link links internal html www doryangel com https http')
  .concat(['new', 'york', 'city']));

export const specificTokens = text =>
  new Set(titleTokens(String(text || '').replace(/[-/]/g, ' ')).filter(t => !GENERIC.has(t) && !/^\d+$/.test(t)));

const hasPhrase = (text, phrase) => ` ${norm(text)} `.includes(` ${norm(phrase)} `);
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Does the model's description talk about the page it points at? */
function describesTarget(text, { url, post, query }) {
  if (query && hasPhrase(text, query)) return true;
  if (url === `${SITE_ORIGIN}/` && /\bhome\s?page\b/i.test(text)) return true;
  const target = specificTokens(`${post?.title || ''} ${url.slice(SITE_ORIGIN.length)} ${query || ''}`);
  for (const t of specificTokens(text)) if (target.has(t)) return true;
  return false;
}

// Second layer only. The structure above is what makes the gate hold; this gives
// a clearer reason when the wording names one of these subjects, and stops a
// note that argues for one thing while the structure asks for another.
export function unsupportedTopic(text) {
  const t = String(text || '');
  if (/\b(?:google\s+(?:business\s+profile|my\s+business|maps|profile)|gbp|local\s+(?:map\s+)?pack|map\s+(?:listing|pack|rank|ranking))\b/i.test(t)) {
    return 'Unverified independent GBP / local metrics';
  }
  // "301 impressions", "impressions: 301" and "a 301-unit building" are counts.
  if (/\b(?:(?<!(?:impressions|clicks)\s*[:=]\s*)30[18]s?(?![\s-]*(?:imp|click|session|view|visit|unit|apartment))|redirects?|canonical(?:s|ization|isation)?|domain\s+(?:migration|consolidation)|consolidat\w*\s+(?:the\s+)?(?:old|legacy|apex|domain|host))\b/i.test(t)) {
    return 'No verified redirect or canonical fault; 301 and 308 are both permanent';
  }
  return null;
}

export const mentionsFaq = text => /\b(?:faqs?|frequently\s+asked\s+questions)\b/i.test(String(text || ''));
export const FAQ_REASON = 'FAQ exact page/query intent review required';

// ─── The validator ───────────────────────────────────────────────────────────

/** The fields the model declares, in one fixed shape. Stored with the recommendation. */
export function readRequest(raw) {
  const str = (v, n) => { const s = String(v ?? '').trim(); return s ? s.slice(0, n) : null; };
  const base = b => (b && typeof b === 'object'
    ? { clicks: b.clicks ?? null, impressions: b.impressions ?? null, position: b.position ?? null } : null);
  return {
    action: str(raw?.action, 40),
    operation: str(raw?.operation, 60),
    targetSlug: str(raw?.target_slug, 200),
    targetUrl: str(raw?.target_url, 300),
    query: str(raw?.query, 200)?.toLowerCase() ?? null,
    baseline: base(raw?.baseline),
    queryBaseline: base(raw?.query_baseline),
    evidenceLink: str(raw?.evidence_link, 600),
    successMetric: str(raw?.success_metric, 40),
    successTarget: isNum(raw?.success_target) ? raw.success_target : null,
    title: str(raw?.title, 160),
    what: str(raw?.what, 600),
    why: str(raw?.why, 600),
  };
}

const sameNumbers = (declared, measured) => Boolean(declared)
  && declared.clicks === measured.clicks
  && declared.impressions === measured.impressions
  && isNum(declared.position) && isNum(measured.position)
  && Math.abs(declared.position - measured.position) <= 0.1;

const queryRows = (evidence, url) => (Array.isArray(evidence.queries[url]) ? evidence.queries[url] : []);

const label = url => (url === `${SITE_ORIGIN}/` ? 'homepage' : url.slice(SITE_ORIGIN.length));

/**
 * The range a 28-day target must fall in: a gain big enough to see, and not so
 * big that it means nothing. The model gets the same range in its rows.
 */
export function targetRange(metric, page) {
  const { clicks, impressions, ctr, position } = page;
  if (metric === 'position') return [1, Number((position - 1).toFixed(1))];
  if (metric === 'ctr') return [Number((ctr + 0.005).toFixed(4)), Number(Math.max(0.1, ctr * 3).toFixed(4))];
  if (metric === 'impressions') return [Math.ceil(impressions * 1.2), impressions * 5];
  const min = clicks + Math.max(2, Math.ceil(clicks * 0.2));
  return [min, Math.max(min, clicks * 5, Math.round(impressions * 0.1))];
}

const inRange = (metric, target, page) => {
  const [lo, hi] = targetRange(metric, page);
  return target >= lo && target <= hi && (metric === 'position' || metric === 'ctr' || Number.isInteger(target));
};

export const fmtMetric = (metric, v) => (metric === 'ctr' ? `${(v * 100).toFixed(1)}%` : metric === 'position' ? v.toFixed(1) : String(v));

/**
 * Check one change request against the measured sources.
 *
 * @param request from readRequest()
 * @param sources { evidence, posts, sitePages: string[] (sitemap addresses), asOf: 'YYYY-MM-DD' }
 * @returns { ok: true, change } or { ok: false, problems: string[] }
 */
export function validateChange(request, { evidence, posts = [], sitePages = [], asOf }) {
  const no = (...problems) => ({ ok: false, problems });
  const op = Object.hasOwn(OPERATIONS, request.operation || '') ? OPERATIONS[request.operation] : null;
  if (!op) {
    return no(!request.operation ? 'no operation was named'
      : Object.hasOwn(UNSUPPORTED_OPERATIONS, request.operation) ? UNSUPPORTED_OPERATIONS[request.operation]
      : `"${request.operation}" is not an approved operation`);
  }
  const problems = [];
  if (!op.actions.includes(request.action)) problems.push(`"${request.operation}" cannot be filed as "${request.action}"`);

  // Exact page. Never guessed: a near match is a different page.
  const url = canonicalUrl(request.targetUrl);
  if (!url) return no(...problems, 'no exact www.doryangel.com page was named');
  const slug = url.match(/^https:\/\/www\.doryangel\.com\/blog\/([^/]+)\/$/)?.[1] ?? null;
  const post = slug ? posts.find(p => p.slug === slug) ?? null : null;
  const known = slug ? Boolean(post) : sitePages.some(p => canonicalUrl(p) === url);
  if (!known) return no(...problems, `${label(url)} is not a published page`);
  if (request.targetSlug && request.targetSlug !== slug) problems.push('the named post and the named page address are different pages');
  if (request.action === 'improve-existing' && !post) problems.push('"improve-existing" is for published posts; this page is not one');
  if (request.action === 'site-change' && post && request.operation !== 'add-internal-links') problems.push('a change to a published post must be filed as "improve-existing"');

  // Measured numbers, from the source rather than from the model.
  const stale = evidenceProblem(evidence, asOf);
  if (stale) return no(...problems, stale);
  const page = Object.hasOwn(evidence.pages, url) ? evidence.pages[url] : null;
  if (!page) return no(...problems, `Search Console has no measured row for ${label(url)}`);
  if (page.position === null) return no(...problems, `the position of ${label(url)} is missing in the data`);
  if (page.impressions < MIN_PAGE_IMPRESSIONS) problems.push(`only ${page.impressions} impressions on this page in ${MEASURE_DAYS} days; ${MIN_PAGE_IMPRESSIONS} are needed to judge a result`);
  if (!sameNumbers(request.baseline, page)) problems.push('the baseline quoted for the page does not match the measured one');

  let query = null;
  if (op.needsQuery) {
    if (!request.query) return no(...problems, 'this operation needs a search query and none was named');
    query = queryRows(evidence, url).find(q => q.query === request.query) ?? null;
    if (!query) return no(...problems, `Search Console does not show ${label(url)} for "${request.query}", on at least ${MIN_QUERY_IMPRESSIONS} impressions, so the search intent is unproven`);
    if (query.position === null) return no(...problems, `the position for "${request.query}" is missing in the data`);
    if (query.impressions < MIN_QUERY_IMPRESSIONS) problems.push(`only ${query.impressions} impressions for "${request.query}" on this page; at least ${MIN_QUERY_IMPRESSIONS} are needed`);
    if (query.legacyShare >= MAX_LEGACY_SHARE) problems.push(`${Math.round(query.legacyShare * 100)}% of the impressions for "${request.query}" are on the old address, so this page may not be the lever`);
    if (!sameNumbers(request.queryBaseline, query)) problems.push('the baseline quoted for the query does not match the measured one');
  } else if (request.query) {
    problems.push('this operation is not tied to a search query, but one was named');
  }

  if (!op.test({ page, query, post, posts, asOf })) problems.push(`the data does not support this operation (it needs: ${op.rule})`);

  // The explanation has to be about this page and these numbers.
  const text = [request.title, request.what, request.why, request.evidenceLink].filter(Boolean).join(' \n ');
  if (!request.evidenceLink || request.evidenceLink.length < 30) problems.push('no explanation of how the evidence leads to the change');
  if (!describesTarget([request.title, request.what].join(' '), { url, post, query: request.query })) problems.push(`the described change is not about ${label(url)}`);
  const strays = otherAddresses(text, url);
  if (strays.length) problems.push(`the description refers to a different address (${strays[0]})`);
  const wrong = unmatchedNumbers([request.why, request.evidenceLink].join(' '), [page, query, { [request.successMetric]: request.successTarget }].filter(Boolean));
  if (wrong.length) problems.push(`"${wrong[0]}" does not match the measured data for this page`);
  const topic = unsupportedTopic(text);
  if (topic) problems.push(topic);

  // A number that can be checked in 28 days, on the page as a whole.
  const metric = request.successMetric;
  if (!op.metrics.includes(metric)) problems.push(`the success metric must be one of: ${op.metrics.join(', ')}`);
  else if (!isNum(request.successTarget) || !inRange(metric, request.successTarget, page)) {
    problems.push(`the 28-day target for ${metric} must be better than the measured one and between ${targetRange(metric, page).map(v => fmtMetric(metric, v)).join(' and ')}`);
  }

  if (problems.length) return { ok: false, problems };

  const from = evidence.window.from, to = evidence.window.to;
  const nums = r => `${r.impressions} impressions, ${r.clicks} clicks, position ${r.position.toFixed(1)}`;
  return {
    ok: true,
    change: {
      operation: request.operation,
      targetUrl: url,
      // Links are added on OTHER posts, so the target's own text never changes
      // and must not be what "has it shipped?" is judged by.
      targetSlug: request.operation === 'add-internal-links' ? null : slug,
      query: request.query,
      title: `${op.label}: ${label(url)}`,
      scope: op.scope(url, request.query),
      why: `${from} to ${to}: this page had ${nums(page)}.${query ? ` For "${query.query}" it had ${nums(query)}.` : ''}`,
      expectedResult: `${metric} from ${fmtMetric(metric, page[metric])} to ${fmtMetric(metric, request.successTarget)} or better on this page`,
      metric: `${metric} for ${url}`,
      evidence: {
        status: 'measured', source: evidence.source, window: { from, to, days: MEASURE_DAYS },
        queryBaseline: query, link: op.link({ page, query, post }),
      },
      baseline: { days: MEASURE_DAYS, from, to, ...page, capturedOn: evidence.capturedOn, scope: 'exact-page', source: 'Search Console 28-day window' },
      success: { metric, baseline: page[metric], target: request.successTarget, afterDays: MEASURE_DAYS },
      acceptance: op.accept(url),
    },
  };
}

/**
 * The work order for a new post, written by code like every other one. The
 * model's own description travels beside it as an unverified idea.
 */
export const newPostScope = title =>
  `Write one new blog post titled "${title}". No change to existing pages, page addresses, redirects, DNS or the Google profile.`;
export const NEW_POST_WHY = 'A topic idea from Arlo, not a measured finding.';

/**
 * A new post is not a change to a measured page, so it needs no baseline. What
 * keeps a site change from travelling as a "new post" is newPostScope() above.
 * These checks only stop a request whose fields or title are not a post at all.
 * The body text is not judged: an article may well mention water that is
 * redirected, or a 301-unit building.
 */
export function newPostProblems(request, { sitePages = [] } = {}) {
  const problems = [];
  const title = request.title || '';
  if (request.operation && request.operation !== 'create-post') problems.push(`"${request.operation}" is a change to an existing page, not a new post`);
  if (request.targetUrl) problems.push('a new post cannot name an existing page address');
  if (request.targetSlug && sitePages.some(p => canonicalUrl(p) === canonicalUrl(`/${request.targetSlug}/`))) problems.push(`"${request.targetSlug}" is already a page on the site`);
  if (!/\bbronx\b/i.test(title)) problems.push('a new post title must name the Bronx');
  if (otherAddresses(title, null).length
      || /\b(?:www|host\s?names?|home\s?page|sitemap|title tags?|meta (?:title|description)s?|our (?:web)?site)\b/i.test(title)) {
    problems.push('the title describes a change to the site, not an article');
  }
  const topic = unsupportedTopic(title);
  if (topic) problems.push(topic);
  if (mentionsFaq(title)) problems.push(FAQ_REASON);
  return problems;
}

/** Did the change reach the number it was approved for? null when it cannot be told. */
export function successMet(success, after) {
  if (!success || !after || !isNum(after[success.metric])) return null;
  if (!(after.impressions > 0)) return null;
  return success.metric === 'position' ? after.position <= success.target : after[success.metric] >= success.target;
}

/**
 * Every page/query/operation combination the data supports right now, for the
 * prompt. The model chooses from these rows instead of inventing a target.
 */
export function supportedChanges({ evidence, posts = [], sitePages = [], asOf }, limit = 20) {
  if (evidenceProblem(evidence, asOf)) return [];
  const out = [];
  for (const [url, page] of Object.entries(evidence.pages)) {
    if (page.impressions < MIN_PAGE_IMPRESSIONS || page.position === null) continue;
    const slug = url.match(/\/blog\/([^/]+)\/$/)?.[1];
    const post = slug ? posts.find(p => p.slug === slug) : null;
    if (slug ? !post : !sitePages.some(p => canonicalUrl(p) === url)) continue;
    for (const [operation, op] of Object.entries(OPERATIONS)) {
      const action = operation === 'add-internal-links' ? 'site-change' : post ? 'improve-existing' : 'site-change';
      if (!op.actions.includes(action)) continue;
      const candidates = op.needsQuery
        ? queryRows(evidence, url).filter(q => q.impressions >= MIN_QUERY_IMPRESSIONS && q.position !== null && q.legacyShare < MAX_LEGACY_SHARE)
        : [null];
      for (const query of candidates) {
        if (!op.test({ page, query, post, posts, asOf })) continue;
        const b = r => ({ clicks: r.clicks, impressions: r.impressions, position: r.position });
        out.push({
          action, operation, target_slug: slug ?? null, target_url: url, query: query?.query ?? null,
          baseline: b(page), query_baseline: query ? b(query) : null,
          success_metrics: Object.fromEntries(op.metrics.map(m => [m, targetRange(m, page)]).filter(([, [lo, hi]]) => lo <= hi)),
        });
      }
    }
  }
  const weight = r => (r.query_baseline ?? r.baseline).impressions;
  return out.sort((a, b) => weight(b) - weight(a)).slice(0, limit);
}

/** Addresses listed in sitemap.xml. */
export function sitemapPages(xml) {
  return [...String(xml || '').matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map(m => m[1]);
}
