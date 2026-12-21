// scripts/lib/__verify__/verify-bronx-rank.js
//
// Proves the Bronx ranking basket (scripts/lib/bronx-rank.js) on the shape that
// misled the owner on 2026-11-10: the Bronx searches held still while an
// unrelated "luxury property management new york" query at position ~85 pulled
// the site-wide average from ~10 to ~12. Offline, no secrets.
//   node scripts/lib/__verify__/verify-bronx-rank.js

import { readFileSync } from 'fs';
import { isBronxTarget, hostPart, summariseBronxRank, positionMove, summariseFixedBronxRank, reliablePositionMove, FIXED_BRONX_TERMS } from '../bronx-rank.js';

let failures = 0, checks = 0;
function check(label, cond) {
  checks++;
  if (!cond) { failures++; console.error(`FAIL: ${label}`); }
}

// ── Which searches count ──
for (const q of [
  'property management bronx', 'property management companies bronx', 'property management bronx ny',
  'bronx property management', 'property management in the bronx', 'Bronx Property Management Companies',
  'bronx property manager', 'bronx apartment management companies', 'property management company bronx ny',
]) check(`"${q}" is a Bronx target`, isBronxTarget(q));
for (const q of [
  'luxury property management new york', 'nyc property management', 'property management queens',
  'bronx apartments for rent', '2050 grand concourse bronx', 'doryangel',
  'property management jobs bronx', 'bronx property manager salary', '', null,
]) check(`"${q}" is not a Bronx target`, !isBronxTarget(q));

// ── Which half of the result a page belongs to ──
check('apex homepage (http) is the legacy apex bucket', hostPart('http://doryangel.com/') === 'profile');
check('apex homepage (https) is the legacy apex bucket', hostPart('https://doryangel.com/') === 'profile');
check('www homepage is the website', hostPart('https://www.doryangel.com/') === 'site');
check('www blog post is the website', hostPart('https://www.doryangel.com/blog/x/') === 'site');
check('old apex path is "other", not the apex homepage', hostPart('http://doryangel.com/home') === 'other');
check('beta is "other"', hostPart('https://beta.doryangel.com/blog/x/') === 'other');

// ── The 2026-11-10 shape ──
const row = (date, page, query, impressions, position, clicks = 0) =>
  ({ keys: [date, page, query], impressions, position, clicks });
const P = 'http://doryangel.com/', W = 'https://www.doryangel.com/';
const rows = [];
// Two steady weeks for the Bronx searches.
for (const d of ['2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02',
                 '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09']) {
  rows.push(row(d, P, 'property management bronx', 10, 1, 1));
  rows.push(row(d, W, 'property management bronx', 6, 18));
  rows.push(row(d, W, 'bronx property management', 4, 22));
}
// The unrelated query that moved the site average, only in the second week.
for (const d of ['2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09'])
  rows.push(row(d, W, 'luxury property management new york', 30, 85));

const windows = {
  month: { from: '2026-10-13', to: '2026-11-09' },
  week: { from: '2026-11-03', to: '2026-11-09' },
  prevWeek: { from: '2026-10-27', to: '2026-11-02' },
};
const b = summariseBronxRank(rows, windows);
check('legacy apex position is 1 in both weeks', b.week.profile.position === 1 && b.prevWeek.profile.position === 1);
check('website position is impression-weighted (6@18 + 4@22 = 19.6)', b.week.site.position === 19.6);
check('the luxury NY query does not move the website number', b.week.site.position === b.prevWeek.site.position);
check('no move in either half', positionMove(b.week.profile.position, b.prevWeek.profile.position) === 0
  && positionMove(b.week.site.position, b.prevWeek.site.position) === 0);
check('only Bronx searches are listed', b.queries.length === 2 && !b.queries.some(q => q.includes('luxury')));
check('7-day impressions per half', b.week.profile.impressions === 70 && b.week.site.impressions === 70);
check('clicks are summed', b.week.profile.clicks === 7);
check('the 28-day window covers both weeks', b.month.profile.impressions === 140);
check('"other" is empty, not mixed in', b.week.other.impressions === 0 && b.week.other.position === null);

// The trap itself: a blended site average over the same rows DOES move.
const blend = (from, to) => {
  const r = rows.filter(x => x.keys[0] >= from && x.keys[0] <= to);
  const i = r.reduce((n, x) => n + x.impressions, 0);
  return r.reduce((n, x) => n + x.position * x.impressions, 0) / i;
};
check('a blended average over the same data would have shown a fall',
  blend(windows.week.from, windows.week.to) - blend(windows.prevWeek.from, windows.prevWeek.to) > 10);

// ── Moves and empties ──
check('moving from 3 to 1 is +2 (up)', positionMove(1, 3) === 2);
check('moving from 1 to 3 is -2 (down)', positionMove(3, 1) === -2);
check('no data on one side is null, not 0', positionMove(null, 4) === null && positionMove(4, null) === null);
const none = summariseBronxRank([], windows);
check('no rows gives null positions, not 0', none.week.profile.position === null && none.week.site.position === null);
check('no rows gives an empty query list', none.queries.length === 0);

// ── Wiring in daily-audit.js ──
const audit = readFileSync('./scripts/daily-audit.js', 'utf8');
const fetchSrc = audit.slice(audit.indexOf('async function fetchBronxRank'), audit.indexOf('// Sums a slice of the daily series.'));
check('the fetch uses one filter with groupType "and"', /groupType:\s*'and'/.test(fetchSrc) && (fetchSrc.match(/dimension:\s*'query'/g) || []).length === 2);
check('the fetch splits by date, page and query', /dimensions:\s*\['date',\s*'page',\s*'query'\]/.test(fetchSrc));
check('a failed fetch fails soft', /Bronx basket unavailable/.test(audit));
check('the email leads with the Bronx searches', /Bronx property-management searches: position/.test(audit));
check('the email shows legacy and website apart, never as Maps', /bronxHalf\('Legacy apex homepage \(GSC\)'/.test(audit) && /bronxHalf\('Website/.test(audit));
check('the site-wide average is kept, labelled as all searches', /Avg position, ALL searches \(site-wide\)/.test(audit));
check('no unlabelled "Avg position" row is left', !/>Avg position</.test(audit));
check('the email explains how the two rankings differ', /Read the two side by side/.test(audit));

// Regression: fixed basket retains missing terms, excludes out-of-basket terms and uses property rows.
const f = summariseFixedBronxRank([
  {keys:['2026-11-03','bronx property management'], impressions:10,position:4,clicks:1},
  {keys:['2026-11-04','bronx property management'], impressions:20,position:7,clicks:2},
  {keys:['2026-10-28','bronx property management'], impressions:30,position:10,clicks:0},
  {keys:['2026-11-03','luxury property management new york'], impressions:100,position:99},
  {keys:['2026-11-03','property management bronx'], impressions:2,position:1},
],windows);
check('fixed set is 10 unique terms', FIXED_BRONX_TERMS.length === 10 && new Set(FIXED_BRONX_TERMS).size === 10 && f.length === 10);
check('fixed query weighted position and clicks', f[0].week.position === 6 && f[0].week.impressions === 30 && f[0].week.clicks === 3);
check('fixed query compares independent windows', reliablePositionMove(f[0].week,f[0].prevWeek) === 4);
check('low volume does not produce a movement arrow', reliablePositionMove(f[1].week,f[0].prevWeek) === null);
check('zero impressions stay null', f[2].week.position === null && f[2].week.impressions === 0);
check('unrelated query never enters fixed basket', !f.some(q=>q.query.includes('luxury')));
check('fixed fetch is property-level, without page dimension', /dimensions:\s*\['date',\s*'query'\],\s*aggregationType:\s*'byProperty'/.test(fetchSrc));
check('Maps is explicitly not measured', audit.includes('Google Maps / Local Pack: not measured.'));
const malformed = summariseFixedBronxRank([
  {keys:['2026-11-03',FIXED_BRONX_TERMS[0]], impressions:30,position:null,clicks:2},
  {keys:['2026-11-04',FIXED_BRONX_TERMS[0]], impressions:20,position:8,clicks:1},
],windows);
check('missing fixed position remains null without hiding impressions or clicks',malformed[0].week.position === null && malformed[0].week.impressions === 50 && malformed[0].week.clicks === 3);
const malformedHost = summariseBronxRank([row('2026-11-03', W, FIXED_BRONX_TERMS[0], 30, null, 2)],windows);
check('missing host position is null, not zero',malformedHost.week.site.position === null && malformedHost.week.site.impressions === 30);
check('nonfinite or zero movement is suppressed',positionMove(0,10)===null && positionMove(NaN,10)===null);
console.log(`verify-bronx-rank: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
