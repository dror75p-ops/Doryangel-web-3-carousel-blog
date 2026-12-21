// scripts/lib/__verify__/verify-recommendation-evidence.js
//
// SEO-01C: a change recommendation reaches approval only when measured data
// supports that operation on that exact page. Section numbers follow the
// acceptance list in the owner's brief (2026-12-22). Offline, no secrets.
//   node scripts/lib/__verify__/verify-recommendation-evidence.js

import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync, rmSync, existsSync } from 'fs';
import { execFileSync } from 'child_process';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  buildEvidence, readRequest, validateChange, supportedChanges, canonicalUrl, successMet,
  evidenceProblem, otherAddresses, unsupportedTopic, newPostScope, OPERATIONS, UNSUPPORTED_OPERATIONS,
} from '../recommendation-evidence.js';
import { screenRecommendation, buildHandledList } from '../arlo-memory.js';

process.env.RESEND_API_KEY = 're_stub';
process.env.ANTHROPIC_API_KEY = 'sk-ant-stub';
const audit = await import('../../daily-audit.js');

let failures = 0, checks = 0;
function check(label, cond) {
  checks++;
  if (!cond) { failures++; console.error(`FAIL: ${label}`); }
}
const section = name => console.log(`── ${name}`);

// ─── Fixture ─────────────────────────────────────────────────────────────────
// Dates are relative to today because the approval gate judges freshness as of
// the day it runs.
const iso = daysAgo => new Date(Date.now() - daysAgo * 864e5).toISOString().slice(0, 10);
const today = iso(0);
const window = { startDate: iso(30), endDate: iso(3) };
const W = 'https://www.doryangel.com';
const post = (slug, title, daysOld, content = 'Body.') => ({
  slug, title, category: 'property-management', excerpt: 'x', publishedDate: iso(daysOld), content,
  seoTitle: `${title.slice(0, 40)} | DoryAngel`, seoDescription: 'd',
});
const posts = [
  post('yonkers-vs-bronx-rental', 'Yonkers vs. Bronx: Which Is the Better Rental Investment?', 238, 'See [boilers](/blog/bronx-boiler-care/) and [roofs](/blog/bronx-roof-check/).'),
  post('bronx-boiler-care', 'How Do You Care for a Bronx Boiler Before Winter?', 300, 'See [Yonkers](/blog/yonkers-vs-bronx-rental/).'),
  post('bronx-roof-check', 'What Should a Bronx Landlord Check on the Roof?', 90),
  post('bronx-lobby-paint', 'Which Lobby Paint Lasts in a Bronx Walk-Up?', 60),
  post('bronx-window-drafts', 'Why Do Bronx Windows Leak Cold Air?', 60),
];
const sitePages = [`${W}/`, `${W}/faq/`, `${W}/flat-fee-vs-commission/`, `${W}/broker-partner.html`];
const row = (keys, clicks, impressions, position) => ({ keys, clicks, impressions, position });
const evidence = buildEvidence({
  window, capturedOn: today,
  pageRows: [
    row([`${W}/`], 11, 744, 20.08),
    row(['http://doryangel.com/'], 23, 537, 5.18),
    row([`${W}/faq/`], 0, 102, 7.9),
    row([`${W}/flat-fee-vs-commission/`], 0, 94, 11.5),
    row([`${W}/blog/yonkers-vs-bronx-rental/`], 2, 323, 9.5),
    row([`${W}/blog/bronx-boiler-care/`], 0, 88, 12.4),
    row([`${W}/blog/bronx-roof-check/`], 0, 31, 9.9),
    row([`${W}/blog/bronx-lobby-paint/`], 0, 75, 14.2),
    row([`${W}/blog/bronx-window-drafts/`], 0, 80, null),
  ],
  pageQueryRows: [
    row([`${W}/`, 'bronx property management'], 0, 51, 20.27),
    row(['http://doryangel.com/', 'bronx property management'], 0, 3, 7.67),
    row([`${W}/`, 'property management in the bronx'], 0, 29, 19.03),
    row(['http://doryangel.com/', 'property management in the bronx'], 0, 37, 1.97),
    row([`${W}/faq/`, 'flat fee manager questions'], 0, 2, 8),
    row([`${W}/flat-fee-vs-commission/`, 'flat fee vs commission property management'], 0, 41, 11.2),
    row([`${W}/blog/yonkers-vs-bronx-rental/`, 'yonkers vs bronx'], 0, 64, 8.3),
    row([`${W}/blog/yonkers-vs-bronx-rental/`, 'yonkers rent'], 0, 9, 9),
    row([`${W}/blog/bronx-roof-check/`, 'bronx roof inspection'], 0, 25, 10.8),
  ],
});
const sources = { evidence, sitePages };

const snippet = {
  action: 'improve-existing', operation: 'rewrite-snippet',
  target_slug: 'yonkers-vs-bronx-rental', target_url: `${W}/blog/yonkers-vs-bronx-rental/`,
  query: 'yonkers vs bronx',
  baseline: { clicks: 2, impressions: 323, position: 9.5 },
  query_baseline: { clicks: 0, impressions: 64, position: 8.3 },
  title: 'Answer "Yonkers vs Bronx" in the title',
  what: 'Rewrite the title and description so the Yonkers comparison is clear.',
  why: 'The query has 64 impressions and 0 clicks on this page.',
  evidence_link: 'The page is already on page one for this search but nobody clicks, so the snippet is the weak part.',
  success_metric: 'clicks', success_target: 6,
  expected_result: 'more clicks', metric: 'clicks', category: null, impact: 4, confidence: 4, effort: 1,
  legal_review_required: false,
};
const siteChange = {
  ...snippet, action: 'site-change', operation: 'expand-content', target_slug: null,
  target_url: `${W}/`, query: 'bronx property management',
  baseline: { clicks: 11, impressions: 744, position: 20.08 },
  query_baseline: { clicks: 0, impressions: 51, position: 20.27 },
  title: 'Cover "bronx property management" better on the homepage',
  what: 'Expand the homepage text on Bronx property management.',
  why: 'The query has 51 impressions and 0 clicks.',
  evidence_link: 'Google already shows the homepage for this search near page two, so fuller coverage is the lever.',
  success_metric: 'position', success_target: 16,
};

const run = (raw, extra = {}) => {
  const held = [];
  const offered = audit.finaliseRecommendations([].concat(raw), {
    posts, experiments: [], todayISO: today, screenedOut: held, sources, ...extra,
  });
  return { offered, held };
};
const isHeld = (r, re) => r.offered.length === 0 && r.held.length === 1
  && r.held[0].status === 'needs-verification' && re.test(r.held[0].reason);

// ─── 1 ───────────────────────────────────────────────────────────────────────
section('1. Valid change, real page and measured numbers');
const good = run(snippet);
const rec = good.offered[0];
check('it is offered for approval', good.offered.length === 1 && good.held.length === 0);
check('it carries operation, exact page, query, source and period',
  rec?.operation === 'rewrite-snippet' && rec.targetUrl === snippet.target_url && rec.query === 'yonkers vs bronx'
  && /Search Console/.test(rec.evidence.source) && rec.evidence.window.from === window.startDate && rec.evidence.window.to === window.endDate);
check('the baseline is the measured one', rec?.baseline.impressions === 323 && rec.baseline.clicks === 2 && rec.baseline.position === 9.5);
check('it explains the link from evidence to action', rec?.evidence.link.includes('yonkers vs bronx'));
check('it has a 28-day success number and acceptance conditions',
  rec?.success.metric === 'clicks' && rec.success.target === 6 && rec.success.afterDays === 28 && rec.acceptance.length === 3);
check('the work order is written by code, not by the model',
  rec?.what === OPERATIONS['rewrite-snippet'].scope(snippet.target_url, snippet.query) && rec.title !== snippet.title);
check('the email shows the evidence', (() => {
  const html = audit.renderImprovementSections({ ran: true, reportDate: today, recommendations: good.offered, screenedOut: [], experiments: [], opportunities: [], scout: {}, gscCalls: 0 });
  return html.includes('Checked against the measured data for this exact page') && html.includes('Done when:') && html.includes(rec.what);
})());

// ─── 2 ───────────────────────────────────────────────────────────────────────
section('2. Page that does not exist');
check('an unknown post is held', isHeld(run({ ...snippet, target_slug: 'yonkers-vs-bronx', target_url: `${W}/blog/yonkers-vs-bronx/` }), /not a published page/));
check('an unknown site page is held', isHeld(run({ ...siteChange, target_url: `${W}/services/` }), /not a published page/));
check('no page at all is held', isHeld(run({ ...snippet, target_url: null }), /no exact www/));

// ─── 3 ───────────────────────────────────────────────────────────────────────
section('3. Real post that has nothing to do with the claim');
check('the query must be measured on that page',
  isHeld(run({ ...snippet, target_slug: 'bronx-boiler-care', target_url: `${W}/blog/bronx-boiler-care/`, baseline: { clicks: 0, impressions: 88, position: 12.4 } }), /search intent is unproven/));
check('numbers of another page do not transfer',
  isHeld(run({ ...snippet, target_slug: 'bronx-boiler-care', target_url: `${W}/blog/bronx-boiler-care/` }), /search intent is unproven/));
const refresh = {
  ...snippet, operation: 'refresh-content', target_slug: 'bronx-boiler-care', target_url: `${W}/blog/bronx-boiler-care/`,
  query: null, query_baseline: null, baseline: { clicks: 0, impressions: 88, position: 12.4 },
  title: 'Refresh the boiler care post', what: 'Update the boiler service costs.', why: '88 impressions and 0 clicks.',
  evidence_link: 'The boiler post is 300 days old and still shown, but it earns no clicks.', success_target: 3,
};
check('(control) the matching refresh is offered', run(refresh).offered.length === 1);
check('a description about something else is held', isHeld(run({ ...refresh, title: 'Improve company visibility', what: 'Make the brand easier to discover.' }), /not about/));
check('slug and address must be the same page', isHeld(run({ ...snippet, target_slug: 'bronx-boiler-care' }), /different pages/));

// ─── 4 ───────────────────────────────────────────────────────────────────────
section('4. Replace 308 with 301, no proven fault');
const redirect = { ...siteChange, operation: 'redirect-or-canonical', title: 'Replace 308 redirects with 301', what: 'Switch the apex redirect to 301.' };
check('it is held and the reason is stated', isHeld(run(redirect), /301 and 308 are both permanent/));
check('"301 impressions" is a count, not a redirect', unsupportedTopic('It has 301 impressions and 308 clicks') === null);
check('"301s" is still a redirect', unsupportedTopic('Use 301s for the old pages') !== null);

// ─── 5 ───────────────────────────────────────────────────────────────────────
section('5. Google Business Profile change from apex data only');
check('the profile operation is held', isHeld(run({ ...siteChange, operation: 'business-profile', title: 'Refresh the Google Business Profile', what: 'Add photos.' }), /GBP|Business Profile/));
check('the old address can never be the target', isHeld(run({ ...siteChange, target_url: 'http://doryangel.com/' }), /no exact www/));
check('a query that lives on the old address is held',
  isHeld(run({ ...siteChange, query: 'property management in the bronx', query_baseline: { clicks: 0, impressions: 29, position: 19.03 },
    title: 'Cover "property management in the bronx"', why: 'It has 29 impressions.' }), /56% of the impressions/));

// ─── 6 ───────────────────────────────────────────────────────────────────────
section('6. FAQ change without search-intent evidence');
const faq = {
  ...siteChange, operation: 'rewrite-snippet', target_url: `${W}/faq/`, query: 'flat fee manager questions',
  baseline: { clicks: 0, impressions: 102, position: 7.9 }, query_baseline: { clicks: 0, impressions: 2, position: 8 },
  title: 'Rewrite the FAQ title', what: 'Lead with flat fee manager questions.', why: 'The page has 102 impressions and 0 clicks.', success_metric: 'clicks', success_target: 3,
};
check('page totals alone are not enough', isHeld(run(faq), /FAQ exact page\/query intent review required.*search intent is unproven/));
check('with no query it is held', isHeld(run({ ...faq, query: null }), /needs a search query/));

// ─── 7 ───────────────────────────────────────────────────────────────────────
section('7. Missing data and small samples');
const thin = {
  ...snippet, operation: 'expand-content', target_slug: 'bronx-roof-check', target_url: `${W}/blog/bronx-roof-check/`,
  query: 'bronx roof inspection', baseline: { clicks: 0, impressions: 31, position: 9.9 }, query_baseline: { clicks: 0, impressions: 25, position: 10.8 },
  title: 'Expand the roof inspection section', what: 'Add roof inspection detail.', why: '25 impressions.',
};
check('a page under the sample floor is held', isHeld(run(thin), /only 31 impressions on this page/));
check('a query under the sample floor is held',
  isHeld(run({ ...snippet, query: 'yonkers rent', query_baseline: { clicks: 0, impressions: 9, position: 9 }, why: '9 impressions.', title: 'Answer Yonkers rent' }), /at least 20 impressions, so the search intent is unproven/));
check('a weak CTR on a thin page is noise, not evidence', (() => {
  const ev = structuredClone(evidence);
  Object.assign(ev.pages[snippet.target_url], { clicks: 0, impressions: 99, ctr: 0 });
  return isHeld(run({ ...snippet, baseline: { clicks: 0, impressions: 99, position: 9.5 } }, { sources: { evidence: ev, sitePages } }), /at least 100 page impressions/);
})());
check('a page that already earns clicks needs no new snippet, whatever one query shows', (() => {
  const ev = structuredClone(evidence);
  Object.assign(ev.pages[snippet.target_url], { clicks: 16, ctr: 16 / 323 });
  return isHeld(run({ ...snippet, baseline: { clicks: 16, impressions: 323, position: 9.5 }, success_target: 25 }, { sources: { evidence: ev, sitePages } }), /does not support this operation/);
})());
check('a missing position is unknown, not zero',
  isHeld(run({ ...refresh, operation: 'add-internal-links', action: 'site-change', target_slug: 'bronx-window-drafts', target_url: `${W}/blog/bronx-window-drafts/`, title: 'Link to the drafts post', what: 'Add links to the window drafts post.' }), /position of .* is missing/));
check('no evidence this cycle holds every change', isHeld(run(snippet, { sources: { evidence: null, sitePages } }), /no measured page data/));
check('no sources at all holds every change', isHeld(run(snippet, { sources: undefined }), /no measured page data/));
check('an empty evidence file is "no data", not a crash', evidenceProblem({}, today) !== null && evidenceProblem(null, today) !== null);
check('old data is refused', /too far/.test(evidenceProblem(evidence, iso(-30)) || ''));
check('a partial window is refused', /28 full days/.test(evidenceProblem({ ...evidence, window: { from: iso(20), to: iso(3) } }, today) || ''));
check('a page row absent from the data is held, not read as zero',
  isHeld(run({ ...siteChange, target_url: `${W}/broker-partner.html` }), /no measured row/));

// ─── 8 ───────────────────────────────────────────────────────────────────────
section('8. Valid site-change');
const okSite = run(siteChange);
check('a homepage change with matching evidence is offered', okSite.offered.length === 1 && okSite.offered[0].action === 'site-change');
check('...with its own acceptance conditions', okSite.offered[0]?.acceptance.length === 3 && okSite.offered[0].targetUrl === `${W}/`);
const links = {
  ...refresh, action: 'site-change', operation: 'add-internal-links', target_slug: 'bronx-lobby-paint', target_url: `${W}/blog/bronx-lobby-paint/`,
  baseline: { clicks: 0, impressions: 75, position: 14.2 }, title: 'Link older posts to the lobby paint post', what: 'Add links to the lobby paint post.',
  why: '75 impressions and 0 clicks.', evidence_link: 'No other post links to the lobby paint post, although Google already shows it.', success_metric: 'impressions', success_target: 110,
};
check('internal links to an unlinked post are offered', run(links).offered.length === 1);
check('...but not once another post links to it',
  isHeld(run({ ...links, target_slug: 'bronx-boiler-care', target_url: `${W}/blog/bronx-boiler-care/`, baseline: { clicks: 0, impressions: 88, position: 12.4 }, title: 'Link to boiler care', what: 'Boiler links.', why: '88 impressions.' }), /does not support this operation/));

// ─── 9 ───────────────────────────────────────────────────────────────────────
section('9. Getting around the check');
const infra = {
  title: 'Unify how the brand appears', what: 'Send people from the bare address permanently to the main one.',
  why: 'Two versions compete.', evidence_link: 'Both versions are shown, which splits the authority between them.',
};
check('an address change relabelled as a snippet fix on a real post is held', isHeld(run({ ...snippet, ...infra }), /not about/));
check('...and as a content refresh', isHeld(run({ ...refresh, ...infra }), /not about/));
check('...and as a new post', isHeld(run({ action: 'new-content', target_slug: 'bronx-brand', ...infra, title: 'Unify the Bronx hostname' }), /not an article/));
check('...and as a new post naming an existing page', isHeld(run({ action: 'new-content', target_slug: 'faq', title: 'Bronx owner questions', what: 'Better headings.' }), /already a page/));
check('...and with an operation name of its own', isHeld(run({ ...snippet, operation: 'tidy-hosts' }), /not an approved operation/));
check('...and with an inherited object key as the operation', isHeld(run({ ...snippet, operation: 'constructor' }), /not an approved operation/));
check('...and with no operation', isHeld(run({ ...snippet, operation: undefined }), /no operation/));
check('a made-up action falls to site-change and is still checked', isHeld(run({ ...snippet, action: 'quick-win' }), /must be filed as "improve-existing"/));
check('a site page cannot be filed as a post', isHeld(run({ ...siteChange, action: 'improve-existing' }), /published posts/));
check('invented page numbers are held', isHeld(run({ ...snippet, baseline: { clicks: 2, impressions: 900, position: 9.5 } }), /baseline quoted for the page/));
check('invented query numbers are held', isHeld(run({ ...snippet, query_baseline: { clicks: 0, impressions: 640, position: 8.3 } }), /baseline quoted for the query/));
check('numbers as text do not count as measured', isHeld(run({ ...snippet, baseline: { clicks: '2', impressions: '323', position: '9.5' } }), /baseline quoted for the page/));
check('invented numbers in the explanation are held', isHeld(run({ ...snippet, why: 'It has 5,000 impressions.' }), /"5,000 impressions" does not match/));
check('naming another address in the text is held', isHeld(run({ ...snippet, what: 'Fix the Yonkers post and move doryangel.com to www.' }), /different address/));
check('the wrong operation for the data is held', isHeld(run({ ...siteChange, operation: 'rewrite-snippet', success_metric: 'clicks', success_target: 20 }), /does not support this operation/));
check('a target that is no real gain, or absurd, is held', [2, 2.0001, 3, 5.5, 1e9].every(t => isHeld(run({ ...snippet, success_target: t }), /28-day target/)));
check('...for position too', [20.0799, 19.5, 0].every(t => isHeld(run({ ...siteChange, success_target: t }), /28-day target/)));
check('the target may be quoted in the explanation', run({ ...snippet, evidence_link: `${snippet.evidence_link} It could reach 6 clicks.` }).offered.length === 1);
check('"homepage" is enough to name the homepage', run({ ...siteChange, title: 'Expand the homepage', what: 'Add a fuller section on property managers in the Bronx.' }).offered.length === 1);
check('a missing success metric is held', isHeld(run({ ...snippet, success_metric: null }), /success metric/));
check('a missing explanation is held', isHeld(run({ ...snippet, evidence_link: '' }), /no explanation/));
// The strongest attempt: perfect structure, and wording that repeats the query.
const smuggle = run({ ...snippet, title: 'For yonkers vs bronx, tidy the hosts', what: 'Point every visitor of the bare address to the main one.' });
check('⚠️ if wording ever slips through, the work order still only covers the measured page',
  smuggle.offered.every(r => r.what === OPERATIONS['rewrite-snippet'].scope(snippet.target_url, snippet.query)
    && !/hosts|bare address/i.test([r.title, r.what, r.why, r.expectedResult, r.evidence.link, ...r.acceptance].join(' '))));
check('two changes to one page in one cycle: only the first is offered', (() => {
  const r = run([snippet, { ...snippet, success_target: 9 }]);
  return r.offered.length === 1 && /already changes this page/.test(r.held[0]?.reason || '');
})());
check('a changed letter case or missing slash is the same page', canonicalUrl('https://www.doryangel.com/FAQ') === `${W}/faq/`);
check('look-alike and non-canonical addresses are not pages',
  ['http://www.doryangel.com/', 'https://doryangel.com/', 'https://www.doryangel.com.evil.com/', 'https://www.doryangel.com/?x=1', 'https://www.doryangel.com/#faq', '//evil.com/', ''].every(u => canonicalUrl(u) === null));
check('the target address itself is not a stray', otherAddresses(`See ${W}/faq/ now.`, `${W}/faq/`).length === 0);

// ─── Existing mechanisms ─────────────────────────────────────────────────────
section('Content creation and history');
const article = { action: 'new-content', target_slug: 'bronx-radiator-noise', title: 'Why Does a Bronx Radiator Bang at Night?', what: 'A plain guide to water hammer.', why: 'No post covers it.', category: 'diy-property-management', impact: 3, confidence: 3, effort: 2, metric: 'clicks', expected_result: 'first clicks' };
const art = run(article);
check('a genuine new post still passes with no baseline', art.offered.length === 1 && art.offered[0].title === article.title && art.offered[0].baseline === null && art.offered[0].evidence.status === 'idea');
const infraPost = run({ ...article, target_slug: 'bronx-brand-one-address', title: 'How Should the Bronx Brand Answer at One Address?', what: 'Make every old web address forward permanently to the main domain and update the DNS records.', why: 'It has 9,000 impressions split in two.' }).offered[0];
check('⚠️ an infrastructure order inside a new-post brief is only an unverified idea; the work order is one post',
  infraPost?.what === newPostScope(infraPost.title) && !/9,000|forward/.test(`${infraPost.what} ${infraPost.why}`) && /forward/.test(infraPost.idea));
check('ordinary articles are not held over a word', [
  ['Why Does a Bronx Basement Flood After Rain?', 'A downspout extension redirects water away from the foundation.'],
  ['How Do You Heat a Big Bronx Building?', 'Lessons from a 301-unit building. Closes with a short FAQ, linking to tools on our site.'],
].every(([title, what]) => run({ ...article, target_slug: null, title, what }).offered.length === 1));
check('...and does not depend on Search Console being up', run(article, { sources: { evidence: null, sitePages } }).offered.length === 1);
const inFlight = { id: 'ARLO-2026-01-01-01', inFlight: true, sources: ['experiment'], title: 'Expand the page content: /flat-fee-vs-commission/', action: 'site-change', targetSlug: null, targetUrl: `${W}/flat-fee-vs-commission/`, topic: null };
check('code-written titles do not make two different pages look like repeats',
  screenRecommendation({ title: 'Expand the page content: /faq/', what: '', action: 'site-change', targetSlug: null, targetUrl: `${W}/faq/` }, { handled: [inFlight] }) === null);
check('the same page in flight is still a repeat',
  screenRecommendation({ title: 'x', what: '', action: 'site-change', targetSlug: null, targetUrl: inFlight.targetUrl }, { handled: [inFlight] }) !== null);
check('a recent homepage title change still blocks a homepage snippet change',
  screenRecommendation({ title: 'x', what: '', operation: 'rewrite-snippet', action: 'site-change', targetSlug: null, targetUrl: `${W}/` }, { handled: [], recentChanges: { homepageSeoChangedOn: today } }) !== null);
const slugOnly = { id: 'ARLO-2026-11-22-01', status: 'implemented', action: 'new-content', targetSlug: 'bronx-lobby-paint', title: 'Lobby paint' };
const memory = (experiments, recentChanges = {}) => ({ experiments, history: { handled: buildHandledList({ experiments }), recentChanges } });
check('link work on a post whose older experiment names only a slug is a repeat', run(links, memory([slugOnly])).offered.length === 0);
check('link work on a post changed this month waits', run(links, memory([], { changedSlugs: ['bronx-lobby-paint'] })).offered.length === 0);
check('a second kind of change to a page in flight waits', run(siteChange, memory([{ id: 'ARLO-2026-11-22-02', status: 'queued', action: 'site-change', operation: 'rewrite-snippet', targetUrl: `${W}/`, title: 'y' }])).offered.length === 0);
check('(control) an unrelated experiment does not block it', run(siteChange, memory([slugOnly])).offered.length === 1);
check('one broken item does not lose the cycle', run([null, 'x', snippet]).offered.length === 1);
check('odd query names cannot touch built-in objects', (() => {
  buildEvidence({ window, capturedOn: today, pageRows: [], pageQueryRows: [row([`${W}/`, '__proto__'], 0, 50, 5), row([`${W}/`, 'constructor'], 0, 50, 5)] });
  return ({}).all === undefined;
})());

section('The menu given to the model');
const menu = supportedChanges({ ...sources, posts, asOf: today });
check('every row in the menu passes the validator when copied', menu.length >= 4 && menu.every(r => {
  const [metric, range] = Object.entries(r.success_metrics)[0];
  const target = metric === 'position' ? range[1] : range[0];
  const title = r.query || posts.find(p => p.slug === r.target_slug).title;
  return validateChange(readRequest({ ...r, title, what: title, why: '', evidence_link: 'The measured numbers point at this page and this operation.', success_metric: metric, success_target: target }), { ...sources, posts, asOf: today }).ok;
}));
check('the menu never offers redirects, the profile, the old address or FAQ page totals',
  menu.every(r => !Object.hasOwn(UNSUPPORTED_OPERATIONS, r.operation) && r.target_url.startsWith(`${W}/`) && !r.target_url.includes('/faq/')));

section('The 28-day result');
check('target reached', successMet({ metric: 'clicks', target: 6 }, { clicks: 7, impressions: 300 }) === true);
check('target missed', successMet({ metric: 'position', target: 16 }, { position: 18, impressions: 300 }) === false);
check('no impressions afterwards is unknown, not a pass', successMet({ metric: 'position', target: 16 }, { position: null, clicks: 0, impressions: 0 }) === null);

// ─── 10 and the approval gate ────────────────────────────────────────────────
section('10. The approval gate, executed');
const gate = mkdtempSync(join(tmpdir(), 'arlo-evidence-'));
for (const d of ['content/blog', 'project/seo', 'scripts/lib']) mkdirSync(join(gate, d), { recursive: true });
for (const f of ['scripts/queue-approved-post.js', 'scripts/lib/improvement-governance.js', 'scripts/lib/recommendation-evidence.js']) cpSync(f, join(gate, f));
writeFileSync(join(gate, 'package.json'), '{"type":"module"}');
writeFileSync(join(gate, 'sitemap.xml'), sitePages.map(u => `<url><loc>${u}</loc></url>`).join(''));
const put = (f, v) => writeFileSync(join(gate, f), JSON.stringify(v, null, 2));
put('content/blog/posts-index.json', posts);
const gateRun = (recs, id, { ev = evidence, flags = ['--dry-run'] } = {}) => {
  put('project/seo/evidence.json', ev);
  put('project/seo/recommendations.json', { reportDate: today, recommendations: recs });
  try {
    const out = execFileSync(process.execPath, ['scripts/queue-approved-post.js', '--id', id, '--approved-by', 'Test', ...flags], {
      cwd: gate, encoding: 'utf8', stdio: 'pipe',
      env: { ...process.env, CI: 'false', GITHUB_ACTIONS: 'false', GH_TOKEN: '', GITHUB_TOKEN: '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
    });
    return { code: 0, out };
  } catch (e) { return { code: e.status, out: `${e.stdout}${e.stderr}` }; }
};
const refused = (r, re) => r.code === 1 && /held for SEO evidence review/.test(r.out) && re.test(r.out);
const site = okSite.offered[0];

check('a valid change passes the gate', gateRun([rec], rec.id).code === 0);
check('a valid site-change passes the gate', gateRun([site], site.id).code === 0);
check('a genuine new post passes the gate', gateRun([art.offered[0]], art.offered[0].id).code === 0);

// The three real December 20 recommendations, exactly as they were published.
const december = [
  { id: 'ARLO-2026-12-20-01', action: 'site-change', targetSlug: null, title: "Fix Google Business Profile for 'property management in the Bronx'", what: 'Work the Google Business Profile directly.', why: '53% of impressions are on the old doryangel.com.' },
  { id: 'ARLO-2026-12-20-02', action: 'site-change', targetSlug: null, title: 'Consolidate old doryangel.com with 301s', what: 'Audit and 301-redirect all old-domain URLs.', why: 'Impressions are splitting.' },
  { id: 'ARLO-2026-12-20-03', action: 'improve-existing', targetSlug: null, title: 'Rewrite /faq title and meta description', what: 'Rewrite the FAQ page title tag.', why: '101 impressions at position 7.4.' },
];
for (const d of december) check(`${d.id} is refused`, refused(gateRun(december, d.id), /no change may be queued/));
check('a December id stays refused even with perfect evidence attached', refused(gateRun([{ ...rec, id: 'ARLO-2026-12-20-01' }], 'ARLO-2026-12-20-01'), /./));
check('December content under a new id is refused', refused(gateRun([{ ...december[1], id: 'ARLO-2026-12-21-01', reportDate: today }], 'ARLO-2026-12-21-01'), /no structured evidence/));
check('an old-style recommendation on a real post is refused', refused(gateRun([{ ...rec, request: undefined }], rec.id), /no structured evidence/));

check('an edited work order is refused', refused(gateRun([{ ...rec, what: 'Redirect the old address.' }], rec.id), /"what" differs/));
check('an edited title is refused', refused(gateRun([{ ...rec, title: 'Unify hosts' }], rec.id), /"title" differs/));
check('an edited page is refused', refused(gateRun([{ ...rec, targetUrl: `${W}/faq/` }], rec.id), /"targetUrl" differs/));
check('an edited baseline is refused', refused(gateRun([{ ...rec, baseline: { ...rec.baseline, clicks: 0 } }], rec.id), /"baseline" differs/));
check('relabelling the action is refused', refused(gateRun([{ ...rec, action: 'site-change' }], rec.id), /"action" differs/));
check('relabelling a change as a new post is refused', refused(gateRun([{ ...rec, action: 'new-content' }], rec.id), /not a new post/));
check('an unknown action is refused', refused(gateRun([{ ...rec, action: 'misc' }], rec.id), /not a known action/));
for (const k of ['expectedResult', 'metric']) check(`an edited ${k} is refused`, refused(gateRun([{ ...rec, [k]: 'Redirect the old domain' }], rec.id), new RegExp(`"${k}" differs`)));
check('edited evidence is refused', refused(gateRun([{ ...rec, evidence: { ...rec.evidence, link: 'x' } }], rec.id), /"evidence" differs/));
check('an edited new-post order is not what gets queued', (() => {
  const r = gateRun([{ ...art.offered[0], what: 'Redirect the old domain.' }], art.offered[0].id);
  return r.code === 0 && !/Redirect the old domain/.test(r.out) && r.out.includes('No change to existing pages');
})());
check('evidence that no longer supports it is refused',
  refused(gateRun([rec], rec.id, { ev: { ...evidence, queries: {} } }), /search intent is unproven/));
check('evidence from another cycle is refused', refused(gateRun([rec], rec.id, { ev: { ...evidence, capturedOn: iso(14) } }), /same cycle/));
check('a missing evidence file is refused', refused(gateRun([rec], rec.id, { ev: {} }), /same cycle/));
check('nothing was written by any refusal or dry run', !existsSync(join(gate, 'content/blog/approved-queue.json')) && !existsSync(join(gate, 'project/seo/experiments.json')));

execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: gate });
execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'base'], { cwd: gate });
execFileSync('git', ['config', 'commit.gpgsign', 'false'], { cwd: gate });
const real = gateRun([site], site.id, { flags: ['--no-pr'] });
check('an approved site-change is queued', real.code === 0);
if (real.code === 0) {
  const ledger = JSON.parse(readFileSync(join(gate, 'project/seo/experiments.json'), 'utf8'))[0];
  const queue = JSON.parse(readFileSync(join(gate, 'content/blog/approved-queue.json'), 'utf8'))[0];
  check('...with the page, baseline and 28-day target in the ledger', ledger.targetUrl === `${W}/` && ledger.baseline.impressions === 744 && ledger.success.target === 16);
  check('...and only the code-written scope in the public queue', queue.note === site.what && !JSON.stringify(queue).includes('impressions'));
  check('...and the audit trail states when it is done', /Done when/.test(real.out));
} else console.error(real.out);
rmSync(gate, { recursive: true, force: true });

console.log(`Recommendation evidence: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
