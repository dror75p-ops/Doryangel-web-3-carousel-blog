// scripts/lib/__verify__/verify-report-hygiene.js
//
// Arlo stage C (2026-11-11): the email says which listing an opportunity is
// about, approving ends in a receipt, and the daily noise is gone. Offline, no
// secrets: Clarity and Resend are stubbed through fetch.
//   node scripts/lib/__verify__/verify-report-hygiene.js

import { readFileSync } from 'fs';
import { labelOpportunityHost, labelOpportunityHosts, hostShare, LEVERS } from '../opportunity-host.js';
import { isLiveSitePage, splitClarityPages, runScheduleLine, SCHEDULED_UTC } from '../report-hygiene.js';
import { parseApprovalLog, idFromTitle, buildReceipt } from '../approval-receipt.js';

let failures = 0, checks = 0;
function check(label, cond) {
  checks++;
  if (!cond) { failures++; console.error(`FAIL: ${label}`); }
}

// ── 1. Opportunities by address ──────────────────────────────────────────────
// The 2026-10-25 shape: one blended "weak CTR at ~3-4" that was really the
// legacy apex attribution at ~1.5 and www at ~17; Maps unknown.
const hostQueries = [
  { query: 'bronx property management companies', hosts: {
    apex: { clicks: 2, impressions: 140, position: 1.5 },
    www:  { clicks: 1, impressions: 60,  position: 17.2 },
  } },
  { query: 'bronx property management', hosts: {
    www:  { clicks: 3, impressions: 90, position: 14.1 },
    apex: { clicks: 0, impressions: 30, position: 6.0 },
  } },
  { query: 'apex only query', hosts: { apex: { clicks: 0, impressions: 50, position: 2 } } },
  { query: 'empty query', hosts: {} },
];
const weak = { kind: 'weak-ctr', subject: 'Bronx Property Management Companies', evidence: 'Blended evidence.' };
const profile = labelOpportunityHost(weak, hostQueries);
check('legacy-heavy query is unverified', profile.lever === LEVERS.UNKNOWN);
check('match is case-insensitive', profile.evidence.includes('70% of the impressions'));
check('profile evidence keeps the original text', profile.evidence.startsWith('Blended evidence.'));
check('profile evidence gives the share on the old address', /70% of the impressions are on the old address/.test(profile.evidence));
check('profile evidence quotes www position on its own', /www\) sits at position 17\.2/.test(profile.evidence));
check('legacy evidence does not infer Maps or a lever', /Maps ranking and the appropriate lever are unverified/.test(profile.evidence));
check('the input opportunity is not mutated', weak.lever === undefined && weak.evidence === 'Blended evidence.');

const site = labelOpportunityHost({ kind: 'striking-distance', subject: 'bronx property management', evidence: 'E.' }, hostQueries);
check('www-led query is labelled website', site.lever === LEVERS.WEBSITE);
check('website evidence quotes www position', /www\) sits at position 14\.1/.test(site.evidence));
check('website evidence does not call the profile the lever', !/Google Business Profile is the lever/.test(site.evidence));

const apexOnly = labelOpportunityHost({ kind: 'weak-ctr', subject: 'apex only query', evidence: 'E.' }, hostQueries);
check('apex-only query is unverified', apexOnly.lever === LEVERS.UNKNOWN);
check('apex-only evidence says www does not appear', /no recorded www observation for it/.test(apexOnly.evidence));

const unknown = labelOpportunityHost({ kind: 'weak-ctr', subject: 'not in the split', evidence: 'E.' }, hostQueries);
check('query missing from the split is unknown', unknown.lever === LEVERS.UNKNOWN);
check('unknown evidence is unchanged', unknown.evidence === 'E.');
check('empty host entry is unknown', labelOpportunityHost({ kind: 'weak-ctr', subject: 'empty query', evidence: 'E.' }, hostQueries).lever === LEVERS.UNKNOWN);
check('no hostQueries at all is unknown, not a crash', labelOpportunityHost({ kind: 'weak-ctr', subject: 'x', evidence: 'E.' }, undefined).lever === LEVERS.UNKNOWN);

const page = labelOpportunityHost({ kind: 'impressions-no-clicks', subject: 'https://www.doryangel.com/blog/x/', evidence: 'P.' }, hostQueries);
check('page-level opportunity is website and untouched', page.lever === LEVERS.WEBSITE && page.evidence === 'P.');
check('orphan-links opportunity is website', labelOpportunityHost({ kind: 'missing-internal-links', subject: '5 posts', evidence: 'O.' }, hostQueries).lever === LEVERS.WEBSITE);
check('labelOpportunityHosts maps every item', labelOpportunityHosts([weak, page], hostQueries).length === 2);
check('labelOpportunityHosts tolerates null', labelOpportunityHosts(null, hostQueries).length === 0);
check('hostShare: exactly half on apex requires verification',
  labelOpportunityHost({ kind: 'weak-ctr', subject: 'q', evidence: 'E.' },
    [{ query: 'q', hosts: { apex: { impressions: 50, clicks: 0, position: 2 }, www: { impressions: 50, clicks: 0, position: 20 } } }]).lever === LEVERS.UNKNOWN);
check('beta-only is unverified, never website or maps',labelOpportunityHost({kind:'weak-ctr',subject:'q',evidence:'E.'},[{query:'q',hosts:{beta:{impressions:60,position:1}}}]).lever===LEVERS.UNKNOWN);
check('hostShare counts beta in the total', Math.round(hostShare({ hosts: { apex: { impressions: 40 }, www: { impressions: 40 }, beta: { impressions: 20 } } }).apexShare * 100) === 40);

// ── 2. Clarity without Vercel previews ───────────────────────────────────────
check('www page is live', isLiveSitePage('https://www.doryangel.com/'));
check('apex page is live', isLiveSitePage('http://doryangel.com/blog/x'));
check('host without scheme is live', isLiveSitePage('www.doryangel.com/faq/'));
check('vercel preview is not live', !isLiveSitePage('https://doryangel-web-3-carousel-blog-git-x-dror.vercel.app/'));
check('look-alike host is not live', !isLiveSitePage('https://doryangel.com.evil.example/'));
check('beta is not live', !isLiveSitePage('https://beta.doryangel.com/'));
check('empty url is not live', !isLiveSitePage('') && !isLiveSitePage(null));
const split = splitClarityPages([
  { url: 'https://www.doryangel.com/', visits: 20 },
  { url: 'https://abc-dror.vercel.app/', visits: 5 },
  { url: 'https://www.doryangel.com/blog/x/', visits: 7 },
  { url: 'https://def-dror.vercel.app/blog/', visits: 2 },
]);
check('the 2026-11-09 shape: 7 preview visits are excluded', split.excludedVisits === 7);
check('live pages are kept', split.live.length === 2);

// ── 3. The footer states the real schedule ───────────────────────────────────
const wf = readFileSync('.github/workflows/daily-website-audit.yml', 'utf8');
const cron = wf.match(/cron:\s*['"]?(\d+)\s+(\d+)\s/);
check('the audit workflow has a cron', Boolean(cron));
check('SCHEDULED_UTC matches the workflow cron',
  cron && SCHEDULED_UTC === `${String(cron[2]).padStart(2, '0')}:${String(cron[1]).padStart(2, '0')}`);
const line = runScheduleLine(new Date('2026-11-11T22:30:00Z'));
check('schedule line names UTC', /14:00 UTC/.test(line));
check('schedule line warns runs start late', /hours late/.test(line));
check('schedule line gives the New York build time', /11\/11 17:30 New York/.test(line));
check('schedule line gives the Israel build time', /12\/11 00:30 Israel/.test(line));
const auditSrc = readFileSync('scripts/daily-audit.js', 'utf8');
check('the old "9 AM EST" claim is gone', !/9 AM EST/.test(auditSrc));

// ── 4. The approval receipt ──────────────────────────────────────────────────
const okLog = 'Authenticated owner approval verified for ARLO-2026-11-22-02.\nAll validations passed.\n\nPull request opened (NOT merged): https://github.com/dror75p-ops/Doryangel-web-3-carousel-blog/pull/361\nReview and merge it yourself';
const badLog = 'Authenticated owner approval verified for ARLO-2026-11-22-03.\n\nREFUSED: ARLO-2026-11-22-03 is already approved.\n';
check('PR url is read from the log', parseApprovalLog(okLog).prUrl === 'https://github.com/dror75p-ops/Doryangel-web-3-carousel-blog/pull/361');
check('refusal reason is read from the log', parseApprovalLog(badLog).refusal === 'ARLO-2026-11-22-03 is already approved.');
check('the bridge refusal shape is read too', parseApprovalLog('REFUSED: actor must be dror75p-ops').refusal === 'actor must be dror75p-ops');
check('an empty log gives no PR and no reason', !parseApprovalLog('').prUrl && !parseApprovalLog(null).refusal);
check('id is read from the issue title', idFromTitle('Arlo approval: ARLO-2026-11-22-02') === 'ARLO-2026-11-22-02');
check('a bad title gives no id', idFromTitle('Arlo approval: something') === null);

const okR = buildReceipt({ outcome: 'success', id: 'ARLO-2026-11-22-02', issueUrl: 'https://github.com/dror75p-ops/Doryangel-web-3-carousel-blog/issues/360', log: okLog });
check('success subject says approval received', /approval received for ARLO-2026-11-22-02/.test(okR.subject));
check('success body links the PR', okR.html.includes('/pull/361'));
check('success body says merge is still manual', /until you merge it/.test(okR.html));
const badR = buildReceipt({ outcome: 'failure', id: 'ARLO-2026-11-22-03', issueUrl: '', log: badLog });
check('failure subject says NOT accepted', /NOT accepted for ARLO-2026-11-22-03/.test(badR.subject));
check('failure body gives the reason', badR.html.includes('is already approved'));
check('failure with no log still explains', /failed before giving a reason/.test(buildReceipt({ outcome: 'failure', log: '' }).html));
check('the receipt carries no approve link', ![okR.html, badR.html].some(h => /href="[^"]*(approve|webhook|hook\.)/i.test(h)));
check('the receipt escapes the refusal text', !buildReceipt({ outcome: 'failure', log: 'REFUSED: <script>x</script>' }).html.includes('<script>'));

const gw = readFileSync('.github/workflows/arlo-owner-approval.yml', 'utf8');
check('approval workflow sends the receipt', /node scripts\/arlo-approval-receipt\.js/.test(gw));
check('receipt step runs on success and failure', /if: always\(\) && steps\.gate\.outcome != 'skipped'/.test(gw));
check('approval step keeps its exit code through tee', /set -o pipefail/.test(gw));
check('issue title reaches the receipt through env, not shell interpolation', /ISSUE_TITLE: \$\{\{ github\.event\.issue\.title \}\}/.test(gw) && !/run:[^\n]*github\.event\.issue\.title/.test(gw));
const receiptSrc = readFileSync('scripts/arlo-approval-receipt.js', 'utf8');
check('receipt script never touches the repository', !/execFileSync|execSync|git\b|api\.github\.com/.test(receiptSrc.replace(/^\/\/.*$/gm, '')));
const page2 = readFileSync('arlo-approve.html', 'utf8');
check('approval page tells the owner to press Create', /green <strong>Create<\/strong> button/.test(page2));
check('approval page says no email means no approval', /No email means nothing was approved/.test(page2));
check('prefilled issue body still starts with APPROVE', /const body='APPROVE '\+id/.test(page2));
const reminder = readFileSync('scripts/arlo-approval-reminder.js', 'utf8');
check('decision email names the Create step and the receipt', /green <strong>Create<\/strong>/.test(reminder) && /approval received/.test(reminder));

// ── 5. The rendered daily email ──────────────────────────────────────────────
const sent = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (u.includes('resend')) { sent.push(JSON.parse(opts.body)); return new Response(JSON.stringify({ id: 'x' }), { status: 200 }); }
  if (u.includes('clarity.ms')) {
    return new Response(JSON.stringify([
      { metricName: 'Traffic', information: [{ totalSessionCount: 34, distinctUserCount: 30 }] },
      { metricName: 'PopularPages', information: [
        { url: 'https://www.doryangel.com/', visitsCount: 20 },
        { url: 'https://doryangel-web-3-carousel-blog-git-a-dror.vercel.app/', visitsCount: 5 },
        { url: 'https://www.doryangel.com/broker-partner.html', visitsCount: 7 },
        { url: 'https://doryangel-web-3-carousel-blog-b-dror.vercel.app/blog/', visitsCount: 2 },
      ] },
    ]), { status: 200 });
  }
  return new Response('{}', { status: 200 });
};
process.env.RESEND_API_KEY = 're_test';
process.env.CLARITY_API_TOKEN = 'stub';
const m = await import('../../daily-audit.js');

const clarity = await m.getClarityStats();
check('Clarity stats come back', Boolean(clarity));
check('Clarity top pages hold no Vercel address', clarity && clarity.topPages.every(p => !/vercel\.app/.test(p.url)));
check('Clarity counts the excluded preview visits', clarity && clarity.previewVisits === 7);

const state = { stats: { posts: { day: 0, week: 0, month: 0, total: 1 }, commits: { day: 0, week: 0, month: 0 } }, categoryCounts: {}, postCount: 1, recentPosts: [] };
const base = { taskLabel: 'Build a cost calculator hub', taskWhy: 'Today\'s idea overlapped the open issue "Cost hub", so nothing was filed.', resultLink: 'https://github.com/x/issues', state, ga4: null, make: null, clarity, gsc: null, improvement: null };
await m.sendDigest({ ...base, resultType: 'deduped' });
await m.sendDigest({ ...base, resultType: 'issue', taskWhy: 'A real reason.' });
const [dedupedMail, issueMail] = sent;
check('deduped day: neutral subject', dedupedMail && /daily report$/.test(dedupedMail.subject) && !dedupedMail.subject.includes('cost calculator'));
check('deduped day: no "Today:" headline', dedupedMail && !dedupedMail.html.includes('Today: Build a cost calculator hub'));
check('deduped day: one grey line says no new task', dedupedMail && /No new task today\./.test(dedupedMail.html));
check('deduped day: no "Issue created" box', dedupedMail && !dedupedMail.html.includes('GitHub Issue created'));
check('issue day: headline and box still render', issueMail && issueMail.html.includes('Today: Build a cost calculator hub') && issueMail.html.includes('GitHub Issue created'));
check('issue day: subject still names the task', issueMail && issueMail.subject.includes('Build a cost calculator hub'));
check('footer states the real schedule', dedupedMail && /scheduled for 14:00 UTC/.test(dedupedMail.html) && !/9 AM EST/.test(dedupedMail.html));
check('Clarity note discloses the preview visits', dedupedMail && /leave out 7 visits to Vercel test/.test(dedupedMail.html));
check('Clarity table shows no Vercel address', dedupedMail && !/vercel\.app/.test(dedupedMail.html));

const html = m.renderImprovementSections({
  ran: true, reportDate: '2026-11-22', recommendations: [{ id: 'ARLO-2026-11-22-01', priority: 'high', action: 'site-change', title: 't', what: 'w', why: 'y', expectedResult: 'e', metric: 'm', measurementWindow: '28d', baseline: null }],
  experiments: [], scout: { used: 0 }, gscCalls: 0,
  opportunities: labelOpportunityHosts([weak, { kind: 'striking-distance', subject: 'bronx property management', evidence: 'E.' }], hostQueries),
});
check('opportunity table shows the Unverified label', html.includes('>Unverified</span>'));
check('opportunity table shows the Website label', html.includes('>Website</span>'));
check('daily email points to the decision email first', /use the separate "ACTION REQUIRED" email/.test(html));
check('daily email explains the Create step and the receipt', /green <strong>Create<\/strong>/.test(html) && /approval received/.test(html));
check('the terminal command is kept only as a backup', /Backup for a legal-review item/.test(html) && html.indexOf('ACTION REQUIRED') < html.indexOf('queue-approved-post.js --id'));
check('still no approval URL in the daily email', !/href="[^"]*(approve|webhook|hook\.make|hook\.eu1)/i.test(html));

// ── 6. Rank attribution and full digest with synthetic GSC rows ───────────────
const rankWindows = {month:{from:'2026-11-04',to:'2026-12-01'},prevWeek:{from:'2026-11-18',to:'2026-11-24'},week:{from:'2026-11-25',to:'2026-12-01'}};
const rankQuery = 'bronx property management', lowQuery = 'property management bronx';
const rankPageRows = [
  {keys:['2026-11-20','http://doryangel.com/',rankQuery],impressions:60,position:1.3,clicks:0},
  {keys:['2026-11-27','http://doryangel.com/',rankQuery],impressions:12,position:2.6,clicks:1},
  {keys:['2026-11-20','https://www.doryangel.com/',rankQuery],impressions:60,position:19.5,clicks:0},
  {keys:['2026-11-27','https://www.doryangel.com/',rankQuery],impressions:73,position:20.8,clicks:0},
];
const rankFixedRows = [
  {keys:['2026-11-20',rankQuery],impressions:25,position:12,clicks:1},
  {keys:['2026-11-27',rankQuery],impressions:25,position:8,clicks:2},
  {keys:['2026-11-20',lowQuery],impressions:3,position:2,clicks:0},
  {keys:['2026-11-27',lowQuery],impressions:4,position:18,clicks:0},
];
const priorStub = globalThis.fetch;
const rankRequests = [];
let failFixed = false;
globalThis.fetch = async (url,opts) => {
  if (!String(url).includes('searchconsole.googleapis.com')) return priorStub(url,opts);
  const body=JSON.parse(opts.body);
  rankRequests.push(body);
  if (body.aggregationType==='byProperty' && failFixed) return new Response(JSON.stringify({error:{message:'synthetic fixed-query failure'}}),{status:503});
  return new Response(JSON.stringify({rows:body.aggregationType==='byProperty'?rankFixedRows:rankPageRows}),{status:200});
};
const rankWindow = {startDate:rankWindows.month.from,endDate:rankWindows.month.to};
const bronx = await m.fetchBronxRank('stub',rankWindow,rankWindows);
check('rank integration makes two distinct GSC requests',rankRequests.length===2 && rankRequests[0].dimensions.join(',')==='date,page,query' && rankRequests[1].aggregationType==='byProperty' && rankRequests[1].dimensions.join(',')==='date,query');
check('rank integration returns all ten fixed terms',bronx.fixed.length===10);
const rankSnapshot={watch:[],topPages:[],totals:{clicks:2,impressions:100},bronx,hostQueries};
await m.sendDigest({...base,resultType:'deduped',gsc:{snapshot:rankSnapshot}});
const rankHtml=sent.at(-1).html;
const rankRow=term=>rankHtml.match(new RegExp('<tr><td>'+term+'</td>[\\s\\S]*?</tr>'))?.[0]??'';
check('digest explicitly does not report a Maps rank',rankHtml.includes('Google Maps / Local Pack: not measured.') && !rankHtml.includes('Google profile listing'));
check('digest labels legacy host as diagnostic',rankHtml.includes('Legacy apex homepage (GSC)') && rankHtml.includes('NOT a Maps rank'));
check('digest high-volume row displays improvement',rankRow(rankQuery).includes('▲ 4.0'));
check('digest low-volume row has no movement arrow',rankRow(lowQuery).length>0 && !/[▲▼]/.test(rankRow(lowQuery)));
check('digest missing query is null, not zero position',rankRow('bronx property manager').includes('— / 0'));
check('digest includes exact comparison dates',rankHtml.includes('2026-11-25 – 2026-12-01') && rankHtml.includes('2026-11-18 – 2026-11-24'));
check('digest avoids unsupported consolidation diagnosis',rankHtml.includes('not proof of a consolidation problem'));
failFixed=true;
const degradedRank=await m.fetchBronxRank('stub',rankWindow,rankWindows);
check('failed fixed query retains valid legacy and www diagnostics',degradedRank.fixed===null && degradedRank.week.site.position===20.8);
await m.sendDigest({...base,resultType:'deduped',gsc:{snapshot:{...rankSnapshot,bronx:degradedRank}}});
check('digest reports unavailable fixed data without a fabricated result',sent.at(-1).html.includes('Fixed commercial query data unavailable'));
await m.sendDigest({...base,resultType:'deduped',gsc:{snapshot:{...rankSnapshot,bronx:undefined}}});
check('older snapshot safely renders explicit missing measurements',sent.at(-1).html.includes('Fixed commercial query data unavailable') && sent.at(-1).html.includes('Google Maps / Local Pack: not measured.'));
// ── 7. Frozen 20-Dec recommendation replay; model output must not bypass evidence gates ──
const archivedRecommendations = [
  {
    "action": "site-change",
    "target_slug": null,
    "title": "Fix Google Business Profile for 'property management in the Bronx'",
    "what": "Work the Google Business Profile directly: refresh primary/secondary categories to include Property Management Company, add fresh exterior/interior photos, publish weekly GBP posts, and actively request reviews. Do NOT change the website title/meta for this query — the map listing is the lever.",
    "why": "Query 'property management in the bronx' shows 63 impressions at position 14.4 with 0 clicks; 53% of impressions are on the old doryangel.com at position 1.9 which is the map listing where people call instead of click. The website arm sits at 28.7 and is not winnable with a copy change.",
    "expected_result": "GBP calls/direction requests rise; the map-listing impressions convert via calls rather than clicks",
    "metric": "GBP calls + direction requests (28d)",
    "impact": 3,
    "confidence": 3,
    "effort": 2
  },
  {
    "action": "site-change",
    "target_slug": null,
    "title": "Consolidate old doryangel.com → www.doryangel.com with 301s for Bronx PM queries",
    "what": "Audit and 301-redirect all old-domain URLs that still rank for Bronx property management queries to the canonical www equivalents; update internal links, sitemap, and GSC property. This reclaims split authority between the two hostnames.",
    "why": "Across 'bronx property management companies' (35 imp, pos 12.3), 'property management bronx ny' (50 imp, pos 15.9), 'property management companies bronx' (39 imp, pos 13.9), 'property management companies bronx ny' (37 imp, pos 14.4), and 'bronx property management' (55 imp, pos 19.6), 5–31% of impressions are splitting to the old doryangel.com address. Consolidation can move the www pages from the high teens toward page one.",
    "expected_result": "www positions on these 5 queries improve 3–6 spots; first clicks within 28 days",
    "metric": "average position for the 5 Bronx PM queries (www only)",
    "impact": 3,
    "confidence": 3,
    "effort": 2
  },
  {
    "action": "improve-existing",
    "target_slug": null,
    "title": "Rewrite /faq title and meta description",
    "what": "Rewrite the FAQ page title tag and meta description to lead with the specific questions Bronx owners ask (flat fee, response times, emergency coverage, what's included) rather than a generic 'FAQ' label. Add anchor-linked question headings so Google can surface a jump-to result.",
    "why": "/faq has 101 impressions at position 7.4 with 0 clicks. At that position it is being seen and skipped — the snippet is the problem, not rank.",
    "expected_result": "CTR moves from 0% to 2–4%; 2–4 clicks within 28 days",
    "metric": "clicks on /faq",
    "impact": 3,
    "confidence": 3,
    "effort": 2
  }
];
const faqUrl='https://www.doryangel.com/faq/';
const replaySnapshot={topPagesByImpressions:[{key:faqUrl,impressions:101,clicks:0,position:7.4,ctr:0},{key:'https://www.doryangel.com/faq-old/',impressions:102,clicks:0,position:null,ctr:0}],topQueries:[{key:'missing position',impressions:100,clicks:0,position:null,ctr:0}]};
const replayOpp=labelOpportunityHosts(m.findOpportunities({gsc:{snapshot:replaySnapshot},posts:[]}),hostQueries);
check('FAQ opportunity is exact page, not site or query; only page baseline',replayOpp.length===1 && replayOpp[0].targetUrl===faqUrl && replayOpp[0].baseline.impressions===101 && replayOpp[0].evidence.includes('FAQ intent and query-to-page fit are unverified'));
const blocked=[];
const replay=m.finaliseRecommendations([...archivedRecommendations,{action:'new-content',target_slug:'bronx-winter-heating-checklist',title:'Winter heating checklist for Bronx owners',what:'Prepare a practical checklist',why:'Existing page has 101 impressions',metric:'Clicks',expected_result:'More clicks',impact:3,confidence:3,effort:2}],{posts:[],experiments:[],todayISO:'2026-12-21',opportunities:replayOpp,screenedOut:blocked});
check('actual GBP, 301 and FAQ proposals rejected independently of model instructions',blocked.length===3 && /GBP/.test(blocked[0].reason) && /301 and 308/.test(blocked[1].reason) && /FAQ exact/.test(blocked[2].reason));
check('unrelated non-SEO recommendation preserved, no fabricated baseline',replay.length===1 && replay[0].targetSlug==='bronx-winter-heating-checklist' && replay[0].baseline===null);
const missingBlocked=[];
const missingRec=m.finaliseRecommendations([{action:'site-change',title:'Rewrite homepage title',what:'Improve title',why:'Bronx Property Management Companies shows weak CTR',metric:'Clicks'}],{posts:[],experiments:[],todayISO:'2026-12-21',opportunities:[profile],screenedOut:missingBlocked});
check('legacy-heavy query cannot become a snippet action via different title',missingRec.length===0 && missingBlocked.length===1);
const blockedHtml=m.renderImprovementSections({ran:true,reportDate:'2026-12-21',recommendations:[],screenedOut:blocked,opportunities:replayOpp,experiments:[],scout:{used:0},gscCalls:0});
check('blocked proposals explicitly diagnostic and not offered for approval',blockedHtml.includes('Screened out (not offered for approval)') && blockedHtml.includes('No recommendations this cycle.'));
// Wording-independent policy: omit the topical keywords entirely.
const paraphrases=[
  {action:'site-change',title:'Unify hostname visibility',what:'Send visitors from bare doryangel.com permanently to www',why:'Old address has 20 impressions'},
  {action:'site-change',title:'Improve business listing in local search',what:'Refresh categories, photos and reviews',why:'53% of impressions'},
  {action:'improve-existing',title:'Revise questions-and-answers page snippets',what:'Update question headings and title',why:'101 impressions at 7.4, 0 clicks'},
];
const phrasedOut=[];
check('all three alternate phrasings fail closed without relying on keywords',m.finaliseRecommendations(paraphrases,{posts:[],experiments:[],todayISO:'2026-12-21',opportunities:[],screenedOut:phrasedOut}).length===0 && phrasedOut.length===3);
globalThis.fetch=async()=>new Response(JSON.stringify({rows:[
  {keys:['https://www.doryangel.com/','bronx property management'],impressions:25,clicks:1,position:null},
  {keys:['https://www.doryangel.com/','bronx property management'],impressions:25,clicks:1,position:12},
  {keys:['http://doryangel.com/','bronx property management'],impressions:5,clicks:0,position:3},
]}),{status:200});
const missingSplit=await m.fetchHostQueries('stub',rankWindow);
check('page-query host split preserves counts and null rank',missingSplit.split[0].hosts.www.position===null && missingSplit.split[0].hosts.www.impressions===50 && missingSplit.split[0].hosts.www.clicks===2);
check('null www rank never implies website lever',labelOpportunityHost({kind:'weak-ctr',subject:'bronx property management',evidence:'E.'},missingSplit.split).lever===LEVERS.UNKNOWN);
globalThis.fetch = realFetch;
console.log(`Report hygiene: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
