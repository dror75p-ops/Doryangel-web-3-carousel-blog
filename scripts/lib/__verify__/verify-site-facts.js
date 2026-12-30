// Guards the contract-accuracy facts from Issue #313 against drifting back.
// Scans the hand-written pages, the blog generator templates and Nave's prompt for
// claims that contradict the confirmed business rules. Offline, no dependencies.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
let failed = 0;
function check(name, ok, detail) {
  if (ok) return;
  failed++;
  console.error('FAIL: ' + name + (detail ? '\n  ' + detail : ''));
}
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

// Phrases that must not appear anywhere on a live, hand-written page or template.
const FORBIDDEN = [
  [/online rent collection/i, 'DoryAngel does not collect rent; tenants pay owners directly'],
  [/owner disbursements?/i, 'DoryAngel does not disburse funds'],
  [/automated monthly rent collection/i, 'DoryAngel does not collect rent'],
  [/rent is collected online/i, 'DoryAngel does not collect rent; tenants pay owners directly'],
  [/collect rent and send owner/i, 'DoryAngel does not collect rent or send deposits'],
  [/Ideal for single-unit owners/i, '$99 applies to 10+ units in one agreement'],
  [/"@type":\s*"RealEstateAgent"|"RealEstateAgent"/, 'DoryAngel is not a real estate agent; brokerage is done by licensed partners'],
  [/Licensed\s*(?:&|&amp;)\s*Insured/i, 'only insurance is substantiated'],
  [/Licensed Property Manager/i, 'licence claim is not substantiated'],
  [/\$99[^<"]{0,40}(?:per|\/)\s*unit[^<"]{0,15}(?:\/|per)\s*month[^<"]{0,3}<\/strong>\s*—\s*no hidden fees/i, 'blog CTA must not claim a universal $99 or "no hidden fees"'],
  [/lease renewal fee<\/td><td[^>]*>[^<]*<\/td><td[^>]*>\s*Included/i, '$100 per completed renewal is an extra fee'],
  [/\bno hidden fees\b/i, 'extras exist ($100 renewal, brokerage, vendor costs); say they are disclosed up front'],
  [/\$[23],000[–-]\$8,000/, 'unsubstantiated savings range'],
  [/340\+[^A-Za-z]*(?:<[^>]*>)*\s*Bronx landlords enrolled/i, 'no source for this enrollment count'],
  [/avoidable HPD fines|Today Only<|M\. Rivera/i, 'unsourced fine total, fake deadline or unverified quote (removed from the calendar 2026-12-30)'],
  [/delivered (?:free )?(?:on the 1st|every month|to your inbox on the 1st)|Monthly inbox delivery|(?:first|monthly) reminder arrives/i, 'the monthly calendar email is not running (Make 5546729); say "coming soon"'],
  [/avg\. additional deductions found/i, 'no source for an average deduction amount'],
];
const PAGES = [
  'index.html', 'faq/index.html', 'flat-fee-vs-commission/index.html', 'sample-owner-statement/index.html',
  'tax-checklist/index.html', 'tax-checklist/checklist.html', 'tools/pl-dashboard/index.html',
  'tools/compliance-calendar/index.html', 'guides/bronx-landlord-compliance/index.html',
  'scripts/build-blog.js',
];
for (const f of PAGES) {
  const txt = read(f);
  for (const [re, why] of FORBIDDEN) {
    const m = txt.match(re);
    check(`${f} has no ${re}`, !m, m ? `found "${m[0].slice(0, 80)}" — ${why}` : '');
  }
}

// Every generated blog page carries the same CTA, so one sample per run is enough,
// but scan them all: it is cheap and catches a stale rebuild.
const blogDir = path.join(root, 'blog');
let pages = 0;
for (const d of fs.readdirSync(blogDir)) {
  const f = path.join(blogDir, d, 'index.html');
  if (!fs.existsSync(f)) continue;
  pages++;
  const t = fs.readFileSync(f, 'utf8');
  check(`blog/${d} CTA is current`, !/no hidden fees, no percentage tricks/i.test(t) && !/from \$99\/month/i.test(t), 'stale CTA — rerun node scripts/build-blog.js');
}
check('blog pages were scanned', pages > 0);

// Facts that MUST be present.
const idx = read('index.html');
check('index.html shows the Bronx meeting office', idx.includes('440 E 140th St, Bronx, NY 10454'));
check('index.html keeps 557 Grand Concourse as Headquarters', /Headquarters<\/div>\s*<div class="contact-detail-val">557 Grand Concourse #4123/.test(idx));
check('440 E 140th is labelled as appointment-only meetings, not HQ', /Bronx Office Meetings<\/div>/.test(idx) && /Face-to-face meetings by appointment only/.test(idx));
check('index.html states the 10+ unit threshold next to $99', /\$99<span>\/occupied unit\/mo<\/span>/.test(idx) && /10 or more units/.test(idx));
check('index.html states the $100 renewal fee', /\$100 per completed (?:lease )?renewal/.test(idx));
check('index.html says rent is paid directly to the owner', /Your Rent Goes Directly to You/.test(idx));
check('hero CTA stays Free Rental Analysis', /Get My Free Rental Analysis/.test(idx));
check('Nave prompt carries the 10+ rule', /at least 10 units are covered by one management agreement the rate is \$99 per occupied managed unit per month for the first 6 months, then \$125/.test(read('scripts/generate-post.js')));


// Batch 2: the online-enrollment teaser is an interest test only.
check('teaser says coming soon with no payment or agreement', /Coming soon\. No payment or agreement is processed here yet\./.test(idx));
check('teaser CTA is Notify Me, not Enroll', /I&rsquo;m Interested &mdash; Notify Me/.test(idx) && !/Enroll Now|Sign Up Now|Pay Now/i.test(idx));
const modal = (idx.match(/id="enrollOverlay"[\s\S]*?<!-- FAQPage structured data/) || [''])[0];
check('interest form is tagged with a source and interest', /name="source" value="website_online_enrollment_preview"/.test(modal) && /name="interest" value="online_enrollment_preview/.test(modal));
check('interest form uses the Web3Forms honeypot (botcheck), not _honey', /name="botcheck"/.test(modal) && !/_honey/.test(modal));
check('interest form keeps call/text consent optional', /name="tcpa_consent"/.test(modal) && !/name="tcpa_consent"[^>]*required/.test(modal));
check('interest form does not hit the Make webhook', !/hook\.eu1\.make\.com/.test((idx.match(/Online enrollment interest: open[\s\S]*?<\/script>/) || [''])[0]));
check('teaser states eligibility, the 48-hour $99 offer, $150 after six months, and written confirmation', /of any size/.test(idx) && /within 48 hours pay \$99 per occupied unit per month for the first 6 months/.test(idx) && /After 6 months the price is \$150 per occupied unit per month/.test(idx) && /shown and confirmed in writing before you enroll/.test(idx));
check('1-9 unit card shows the $150 regular price', /\$150<span>\/occupied unit\/mo<\/span>/.test(idx));
check('10+ units: $99 for the first 6 months, then $125 (owner, 2026-11-08); no ongoing-$99 claim', /\$99 for the first 6 months, then \$125 per occupied unit per month/.test(idx) && /or \$125 for buildings with 10 or more units/.test(idx) && !/standard long-term rate is \$99|ongoing \$99/.test(idx + read('faq/index.html')));
check('no unverified compliance-check or unit-count claims; one unit count (500+)', !/Email and PDF report/.test(idx) && !/1,200\+ NYC landlords/.test(idx) && !/1000\+ units/.test(idx) && !/ct-stat-num">158/.test(idx) && /500\+ units/.test(idx));
// phone_click / whatsapp_click moved to /lead-source.js (every page) on 2026-11-25.
const leadSrc = read('lead-source.js');
check('phone and WhatsApp taps tracked site-wide', /'phone_click'/.test(leadSrc) && /'whatsapp_click'/.test(leadSrc) && /src="\/lead-source\.js"/.test(idx) && !/name = 'phone_click'/.test(idx));
const pl = read('tools/pl-dashboard/index.html');
check('DAWEB-24 click tracking is wired', /'booking_click'/.test(idx) && /'pl_download'/.test(pl) && /src="\/analytics\.js"/.test(pl));
// The P&L file is free while demand is tested (owner, 2026-12-30): no price or checkout, and only sheets the file has.
check('P&L page has no price or checkout', !/29\.99|\$79|paypal/i.test(pl) && !/29\.99|paypal/i.test(idx));
check('P&L page names no sheet the file lacks', !/Rent Roll|Tax Summary|Month-over-Month/i.test(pl));
check('P&L page names the source and limits of the Bronx averages', /2026 Income and Expense Study/.test(pl) && /11 units or more/.test(pl) && /rough guide/.test(pl));
check('P&L file is linked from the homepage', (idx.match(/href="\/tools\/pl-dashboard\/"/g) || []).length === 3);
check('teaser GA4 events are wired', /online_enrollment_interest_open/.test(idx) && /online_enrollment_interest_submit/.test(idx));

check('hero keeps the office card and trust strip', /class="hero-office"/.test(idx) && /class="hero-trust"/.test(idx));
check('hero no longer ships the eager portal screenshot', !/class="hero-shot"/.test(idx.split('<!-- DIRECT RENT -->')[0].split('id="hero-promise"')[1] || ''));

// Calculator must never compute $99 below 10 units.
const calc = read('flat-fee-vs-commission/index.html');
check('calculator has no unconditional units*99', !/units\s*\*\s*99/.test(calc));
check('calculator gates the standard rate at 10 units', /MIN_UNITS\s*=\s*10/.test(calc) && /units\s*>=\s*MIN_UNITS/.test(calc));
check('calculator uses $125 for 10+ (after 6 months at $99) and $150 under 10 (owner, 2026-11-08)', /LARGE_RATE = 125/.test(calc) && /SMALL_RATE = 150/.test(calc) && /INTRO_RATE = 99/.test(calc) && !/no standard rate/i.test(calc));
check('blog CTA and Nave prompt carry the 6-month $99, then $125 rule', /then \$125; for smaller properties, \$150/.test(read('scripts/build-blog.js')) && /first 6 months, then \$125/.test(read('scripts/generate-post.js')) && !/long-term rate is \$99/.test(read('scripts/generate-post.js')));

// Sample Owner Statement: invented data, and the numbers must add up.
const stmt = read('sample-owner-statement/index.html');
const money = (s) => Number(s.replace(/[$,]/g, ''));
const [rentT, expT] = [...stmt.matchAll(/<tbody>([\s\S]*?)<\/tbody>[\s\S]*?<tfoot>([\s\S]*?)<\/tfoot>/g)].map((m) => ({
  rows: [...m[1].matchAll(/<tr[\s\S]*?<\/tr>/g)].map((r) => [...r[0].matchAll(/<td[^>]*>(\$[\d,]+)/g)].map((c) => money(c[1]))),
  total: [...m[2].matchAll(/<td[^>]*>(\$[\d,]+)/g)].map((c) => money(c[1])),
}));
const addsUp = (t) => t.total.every((v, i) => v === t.rows.reduce((a, r) => a + r[i], 0));
const [received, spent, net] = [...stmt.matchAll(/<dd>(\$[\d,]+)/g)].map((m) => money(m[1]));
check('sample statement totals add up', addsUp(rentT) && addsUp(expT) && received === rentT.total[1] && spent === expT.total[0] && net === received - spent);
check('sample statement is labelled as invented', /Sample only\. The building, tenants and amounts are invented\./.test(stmt));

if (failed) { console.error(`${failed} site-fact check(s) FAILED.`); process.exit(1); }
console.log('All site-fact checks passed.');
