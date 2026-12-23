// build-blog.js — Generate /blog/[slug]/index.html for every post
// Each page is fully self-contained with SEO, Open Graph, JSON-LD, and CTA.

import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'fs';
import { marked } from 'marked';

const SITE_URL = 'https://www.doryangel.com';
const BOOKING_URL = 'https://cal.com/dory-angel-management-v5o0ke/30min';
const CONTACT_URL = 'https://www.doryangel.com/#contact';
const COMPANY_NAME = 'DoryAngel LLC';

// NOTE: the 'diy-property-management' slug is displayed as "Maintenance & Repairs".
// The slug is deliberately unchanged — it is baked into published pages, the blog
// filter tabs and the digest signup topic values. Display name ≠ slug here, same
// as /guides/bronx-landlord-compliance/ reading "NYC". Do not rename the slug.
const CATEGORY_LABEL = {
  'property-management':     'Property Management',
  'diy-property-management': 'Maintenance & Repairs',
  'investments':             'Investments',
  'property-automation':     'Property Automation',
  'broker-partnerships':     'Broker Partnerships',
};

function escape(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Hero images come from Unsplash with a width baked into the query string (usually w=1600).
 * These helpers re-point that width so a phone can fetch a 640px file for a 240px-tall box
 * instead of the 1600px original. Every post image on the site is an images.unsplash.com URL,
 * but a non-Unsplash URL still degrades safely: with no `w=` param to rewrite, srcset() returns
 * an empty string and the caller falls back to a plain src.
 */
function imageAtWidth(url, width) {
  return /([?&])w=\d+/.test(url)
    ? url.replace(/([?&])w=\d+/, `$1w=${width}`)
    : null;
}

function srcset(url, widths) {
  const entries = widths
    .map(w => {
      const at = imageAtWidth(url, w);
      return at ? `${escape(at)} ${w}w` : null;
    })
    .filter(Boolean);
  return entries.length ? entries.join(', ') : '';
}

const HERO_WIDTHS = [640, 960, 1280, 1600];
const THUMB_WIDTHS = [320, 480, 640];

function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric',
  });
}

function extractFAQs(markdown) {
  const lines = markdown.split('\n');
  const faqs = [];
  let currentQ = null;
  let currentALines = [];

  const flush = () => {
    if (currentQ && currentALines.length > 0) {
      const answer = currentALines
        .join(' ')
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/\*(.+?)\*/g, '$1')
        .replace(/\[(.+?)\]\(.+?\)/g, '$1')
        .replace(/`(.+?)`/g, '$1')
        .trim()
        .slice(0, 500);
      if (answer) faqs.push({ q: currentQ, a: answer });
    }
    currentQ = null;
    currentALines = [];
  };

  for (const line of lines) {
    const headingMatch = line.match(/^#{2,3}\s+(.+)$/);
    if (headingMatch) {
      flush();
      const heading = headingMatch[1].trim();
      if (heading.endsWith('?')) currentQ = heading;
    } else if (currentQ) {
      const stripped = line.trim();
      if (stripped.startsWith('- ') || stripped.startsWith('* ')) {
        currentALines.push(stripped.slice(2));
      } else if (stripped && !stripped.startsWith('#')) {
        currentALines.push(stripped);
      }
    }
  }
  flush();
  return faqs;
}

// Topic-cluster hubs: posts in a hub's slug set get a prominent up-link to the
// pillar page. Keeps the individual posts and their hub woven together.
const GUIDE_HUBS = [
  {
    url: `${SITE_URL}/guides/bronx-landlord-compliance/`,
    label: 'Read the full NYC Landlord Compliance Guide →',
    slugs: new Set([
      'nyc-local-law-compliance-guide-2026',
      'nyc-rent-stabilization-rules-every-landlord-must-know',
      'good-cause-eviction-nyc-landlord-guide',
      'nyc-housing-court-and-the-eviction-process-explained-for-lan',
      'tenant-screening-bronx-landlord-guide',
      'rent-control-tenant-screening-rules-bronx-landlords',
      'why-your-bronx-tenants-security-deposit-claim-could-sink-you',
      'what-bronx-landlords-need-to-know-about-property-taxes-2026',
      '5-bronx-landlord-tax-deductions-youre-likely-missing-this-su',
    ]),
  },
];

function hubForPost(post) {
  return GUIDE_HUBS.find(h => h.slugs.has(post.slug)) || null;
}

// Low-signal words to ignore when scoring topical overlap between two posts.
const STOP_WORDS = new Set([
  'the','and','for','you','your','are','with','that','this','what','why','how',
  'could','should','does','from','into','when','will','have','has','its','our',
  'bronx','nyc','landlord','landlords','2026','2025','new','york','city',
]);

function topicTokens(post) {
  const text = `${post.title} ${post.excerpt || ''}`.toLowerCase();
  const words = text.replace(/[^a-z0-9 ]/g, ' ').split(/\s+/)
    .filter(w => w.length > 3 && !STOP_WORDS.has(w));
  return new Set(words);
}

// Relevance of candidate `b` to the post we're rendering (`a`): shared hashtags
// weigh heavily, plus title/excerpt word overlap.
function relevanceScore(a, aTokens, b) {
  const aTags = new Set(a.hashtags || []);
  const tagScore = (b.hashtags || []).filter(t => aTags.has(t)).length * 3;
  let overlap = 0;
  for (const w of topicTokens(b)) if (aTokens.has(w)) overlap++;
  return tagScore + overlap;
}

// Pick 3 related posts that deliberately reach BEYOND the current post's own
// category: up to 2 most-relevant in-cluster + at least 1 most-relevant
// cross-cluster, so no post stays siloed in its category.
function getRelatedPosts(currentPost, allPosts) {
  const aTokens = topicTokens(currentPost);
  const byDate = (x, y) => new Date(y.publishedDate) - new Date(x.publishedDate);
  const byRelevance = (x, y) =>
    relevanceScore(currentPost, aTokens, y) - relevanceScore(currentPost, aTokens, x)
    || byDate(x, y);

  const others = allPosts.filter(p => p.slug !== currentPost.slug);
  const sameCat = others.filter(p => p.category === currentPost.category).sort(byRelevance);
  const otherCat = others.filter(p => p.category !== currentPost.category).sort(byRelevance);

  const picks = sameCat.slice(0, 2);
  if (otherCat.length) picks.push(otherCat[0]); // guaranteed cross-cluster link
  for (const p of [...sameCat.slice(2), ...otherCat.slice(1)]) {
    if (picks.length >= 3) break;
    if (!picks.some(x => x.slug === p.slug)) picks.push(p);
  }
  return picks.slice(0, 3);
}

// marked emits a bare <table>; a wide one made the whole page scroll sideways on
// a phone. Wrapping it in a focusable, labelled scroll box keeps the table intact
// and the page reflowing. Markdown tables never nest, so this pairing is safe.
function wrapTables(html) {
  return html
    .replace(/<table>/g, '<div class="table-scroll" tabindex="0" role="region" aria-label="Comparison table, scrollable"><table>')
    .replace(/<\/table>/g, '</table></div>');
}

function renderPage(post, related) {
  const url = `${SITE_URL}/blog/${post.slug}/`;
  const categoryLabel = CATEGORY_LABEL[post.category] || post.category;
  const hashtagText = (post.hashtags || []).map(t => '#' + t).join(' ');
  const faqs = extractFAQs(post.content);
  const faqLd = faqs.length >= 2 ? {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(f => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  } : null;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    image: post.heroImage,
    datePublished: post.publishedDate,
    author: { '@type': 'Organization', name: post.author || COMPANY_NAME },
    publisher: {
      '@type': 'Organization',
      name: COMPANY_NAME,
      url: SITE_URL,
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    description: post.excerpt,
    url,
  };

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: `${SITE_URL}/#blog` },
      { '@type': 'ListItem', position: 3, name: post.title, item: url },
    ],
  };

  const heroSrcset = srcset(post.heroImage, HERO_WIDTHS);

  const relatedHtml = related.length === 0 ? '' : `
    <section class="related-posts">
      <h2>Continue reading</h2>
      <div class="related-grid">
        ${related.map(r => `
          <a href="../${r.slug}/" class="related-card">
            <div class="related-image"><img src="${escape(imageAtWidth(r.heroImage, 640) || r.heroImage)}"${srcset(r.heroImage, THUMB_WIDTHS) ? ` srcset="${srcset(r.heroImage, THUMB_WIDTHS)}" sizes="(max-width: 800px) 100vw, 33vw"` : ''} alt="" width="640" height="160" loading="lazy" decoding="async"></div>
            <div class="related-body">
              <div class="related-cat">${escape(CATEGORY_LABEL[r.category] || r.category)}</div>
              <h3>${escape(r.title)}</h3>
              <div class="related-meta">${r.minutesToRead} min read</div>
            </div>
          </a>
        `).join('')}
      </div>
    </section>
  `;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escape(post.seoTitle)}</title>
<meta name="description" content="${escape(post.seoDescription)}">
<link rel="canonical" href="${url}">
<meta name="robots" content="index, follow">
<meta name="geo.region" content="US-NY">
<meta name="geo.placename" content="Bronx, New York City">
<meta name="geo.position" content="40.8177;-73.9278">
<meta name="ICBM" content="40.8177, -73.9278">

<meta property="og:type" content="article">
<meta property="og:title" content="${escape(post.title)}">
<meta property="og:description" content="${escape(post.excerpt)}">
<meta property="og:image" content="${escape(post.heroImage)}">
<meta property="og:url" content="${url}">
<meta property="og:site_name" content="${COMPANY_NAME}">
<meta property="article:published_time" content="${post.publishedDate}">
<meta property="article:section" content="${escape(categoryLabel)}">
${(post.hashtags || []).map(t => `<meta property="article:tag" content="${escape(t)}">`).join('\n')}

<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escape(post.title)}">
<meta name="twitter:description" content="${escape(post.excerpt)}">
<meta name="twitter:image" content="${escape(post.heroImage)}">

<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<!-- The hero and the "Continue reading" thumbnails are all served from images.unsplash.com, and
     the hero is this page's LCP element. Warm the connection up front so the cross-origin fetch
     doesn't stall on a cold DNS+TLS handshake. -->
<link rel="preconnect" href="https://images.unsplash.com">
<!-- Load the Google Fonts CSS non-render-blocking (preload + onload rel-swap), matching the
     homepage. All page CSS is inline below, so this is the only external stylesheet and the only
     render-blocking request — taking it off the critical path is the biggest LCP lever here.
     display=swap (in the URL) paints text immediately in the fallback face, then swaps. -->
<link rel="preload" as="style"
      href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=DM+Serif+Display:ital@0;1&display=swap"
      onload="this.onload=null;this.rel='stylesheet'">
<noscript><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=DM+Serif+Display:ital@0;1&display=swap"></noscript>
<!-- Preload the LCP hero. The <img> below is discoverable by the preload scanner on its own, but
     this starts the fetch at the top of the document and marks it high priority. -->
<link rel="preload" as="image" href="${escape(post.heroImage)}" fetchpriority="high"${heroSrcset ? `
      imagesrcset="${heroSrcset}" imagesizes="100vw"` : ''}>

<script type="application/ld+json">
${JSON.stringify(jsonLd, null, 2)}
</script>
<script type="application/ld+json">
${JSON.stringify(breadcrumbLd, null, 2)}
</script>
${faqLd ? `<script type="application/ld+json">
${JSON.stringify(faqLd, null, 2)}
</script>` : ''}

<style>
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
:root {
  --navy: #0F2847;
  --blue: #1E5AA8;
  --blue-light: #5B9FEA;
  --blue-dim: #EBF3FD;
  --grey: #8B9BAE;
  --grey-light: #F4F7FA;
  --grey-mid: #E2E8F0;
  --text: #1A2740;
  --text-muted: #556070;
}
html { scroll-behavior: smooth; }
body {
  font-family: 'DM Sans', sans-serif;
  color: var(--text); background: white; line-height: 1.65;
  -webkit-font-smoothing: antialiased;
}
a { color: var(--blue); }

.post-nav {
  background: white; border-bottom: 1px solid var(--grey-mid);
  padding: 14px 24px;
  display: flex; align-items: center; justify-content: space-between;
  position: sticky; top: 0; z-index: 50;
  backdrop-filter: blur(10px); background: rgba(255,255,255,0.95);
}
.post-nav a.back { color: var(--navy); font-weight: 600; font-size: 14px; text-decoration: none; }
.post-nav a.cta {
  background: var(--blue); color: white; text-decoration: none;
  padding: 10px 18px; border-radius: 8px; font-weight: 600; font-size: 13px;
  transition: background 0.2s;
}
.post-nav a.cta:hover { background: var(--navy); }

.hero-image-wrap {
  width: 100%; height: 400px;
  position: relative;
}
/* The hero is a real <img> rather than a CSS background so the preload scanner can discover it
   immediately and so srcset can hand phones a smaller file. object-fit reproduces exactly what
   background-size:cover / background-position:center did before. */
.hero-image-wrap img {
  width: 100%; height: 100%;
  object-fit: cover; object-position: center;
  display: block;
}
.hero-image-wrap::after {
  content: ''; position: absolute; inset: 0;
  background: linear-gradient(180deg, transparent 50%, rgba(15,40,71,0.5) 100%);
}
@media (max-width: 700px) { .hero-image-wrap { height: 240px; } }

article {
  max-width: 720px; margin: 0 auto; padding: 48px 24px 64px;
}
.post-meta {
  display: flex; gap: 12px; align-items: center; flex-wrap: wrap;
  font-size: 13px; color: var(--text-muted); margin-bottom: 16px;
}
.post-cat {
  background: var(--blue-dim); color: var(--blue);
  padding: 4px 12px; border-radius: 100px;
  font-size: 11px; font-weight: 700;
  text-transform: uppercase; letter-spacing: 1px;
}
.post-meta-divider { color: var(--grey-mid); }
h1.post-title {
  font-family: 'DM Serif Display', serif;
  font-size: clamp(28px, 4vw, 44px);
  color: var(--navy); line-height: 1.2;
  margin-bottom: 18px; font-weight: 400;
  text-wrap: pretty;
}
.post-excerpt {
  font-size: 19px; color: var(--text-muted);
  line-height: 1.6; margin-bottom: 36px;
  border-left: 3px solid var(--blue); padding-left: 16px;
}

.post-body { font-size: 17px; color: var(--text); line-height: 1.8; }
.post-body h1 { font-family: 'DM Serif Display', serif; font-size: 28px; color: var(--navy); margin: 36px 0 14px; font-weight: 400; }
.post-body h2 { font-size: 22px; color: var(--navy); margin: 32px 0 12px; font-weight: 700; }
.post-body h3 { font-size: 16px; color: var(--blue); margin: 24px 0 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; }
.post-body p { margin-bottom: 18px; }
.post-body ul, .post-body ol { padding-left: 24px; margin-bottom: 18px; }
.post-body li { margin-bottom: 8px; }
.post-body a { text-decoration: underline; }
.post-body strong { color: var(--navy); }
.post-body em { color: var(--text-muted); }
.post-body hr { border: none; border-top: 1px solid var(--grey-mid); margin: 36px 0; }
/* Comparison tables are wider than a phone. WCAG 2.1 SC 1.4.10 exempts content
   that genuinely needs two-dimensional layout, but only if the PAGE itself does
   not scroll sideways — so the table scrolls inside its own box instead. It is
   focusable so a keyboard user can reach that scroll, and labelled so a screen
   reader announces the region. */
.post-body .table-scroll { overflow-x: auto; margin: 24px 0; -webkit-overflow-scrolling: touch; }
.post-body .table-scroll:focus-visible { outline: 2px solid var(--blue); outline-offset: 2px; }
.post-body table { width: 100%; border-collapse: collapse; margin: 0; font-size: 15px; }
.post-body th { background: var(--navy); color: white; padding: 12px 14px; text-align: left; font-weight: 600; }
.post-body td { border: 1px solid var(--grey-mid); padding: 12px 14px; }
.post-body tr:nth-child(even) td { background: var(--grey-light); }
.post-body blockquote { border-left: 4px solid var(--blue); padding: 4px 0 4px 18px; margin: 24px 0; color: var(--text-muted); font-style: italic; }

.cta-block {
  margin: 48px 0 0;
  background: var(--navy); color: white;
  border-radius: 14px; padding: 32px 28px;
  text-align: center;
}
.cta-block .city { font-family: 'DM Serif Display', serif; font-size: 22px; margin-bottom: 10px; }
.cta-block p { font-size: 15px; color: rgba(255,255,255,0.85); line-height: 1.6; margin-bottom: 24px; }
.cta-block .btn {
  background: white; color: var(--navy);
  padding: 14px 28px; border-radius: 8px;
  font-size: 15px; font-weight: 700; text-decoration: none;
  display: inline-flex; align-items: center; gap: 8px;
  transition: transform 0.15s, box-shadow 0.2s;
}
.cta-block .btn:hover { transform: translateY(-2px); box-shadow: 0 12px 28px rgba(0,0,0,0.25); }

/* Free-consultation box (2026-11-22). Most Facebook visitors land on a post,
   never the homepage, and the old bottom block only linked away to /#contact.
   The form now sits in the post itself and posts to the same Web3Forms inbox
   as every other site form. lead-source.js (injected by analytics.js) stamps
   lead_channel / lead_landing_page / lead_form_page on it, so a lead from a
   ?src=facebook post arrives tagged "facebook" + the post path. */
.consult-top {
  margin: 0 0 32px; padding: 18px 22px;
  background: var(--blue-dim); border-left: 4px solid var(--blue); border-radius: 12px;
  display: flex; flex-wrap: wrap; align-items: center; gap: 12px 20px;
}
.consult-top p { margin: 0; flex: 1 1 260px; font-size: 15px; line-height: 1.5; color: var(--navy); }
.consult-top p strong { display: block; font-size: 16px; }
.consult-top .consult-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
.consult-top a.btn { background: var(--blue); color: white; padding: 11px 18px; border-radius: 8px; font-size: 14px; font-weight: 700; text-decoration: none; white-space: nowrap; }
.consult-top a.btn:hover { background: var(--navy); }
.consult-top a.tel { color: var(--navy); font-size: 14px; font-weight: 600; white-space: nowrap; }
.cta-block { text-align: left; scroll-margin-top: 80px; }
.cta-block .city, .cta-block > p { text-align: center; }
.post-lead-form { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; max-width: 560px; margin: 0 auto; }
.post-lead-form .full { grid-column: 1 / -1; }
.post-lead-form .field { display: flex; flex-direction: column; gap: 6px; }
.post-lead-form label { font-size: 12px; font-weight: 600; color: rgba(255,255,255,0.9); }
.post-lead-form label span { font-weight: 400; color: rgba(255,255,255,0.65); }
.post-lead-form input[type=text], .post-lead-form input[type=email], .post-lead-form input[type=tel], .post-lead-form select {
  width: 100%; padding: 12px 14px; border-radius: 9px; border: 1px solid rgba(255,255,255,0.25);
  background: rgba(255,255,255,0.1); color: white; font-size: 15px; font-family: inherit;
}
.post-lead-form select option { color: #0F2847; }
.post-lead-form input::placeholder { color: rgba(255,255,255,0.55); }
.post-lead-form input:focus-visible, .post-lead-form select:focus-visible { outline: 2px solid var(--blue-light); background: rgba(255,255,255,0.16); }
.post-lead-form .consent { grid-column: 1 / -1; display: flex; gap: 10px; align-items: flex-start; font-size: 12px; line-height: 1.5; color: rgba(255,255,255,0.75); }
.post-lead-form .consent input { margin-top: 3px; flex: 0 0 auto; }
.post-lead-form .consent label { font-size: 12px; font-weight: 400; color: rgba(255,255,255,0.75); }
.post-lead-form .consent a { color: white; }
.post-lead-form button { grid-column: 1 / -1; background: white; color: var(--navy); border: none; padding: 14px; border-radius: 9px; font-size: 16px; font-weight: 700; cursor: pointer; font-family: inherit; }
.post-lead-form button:hover { box-shadow: 0 12px 28px rgba(0,0,0,0.25); }
.post-lead-form button:disabled { opacity: 0.7; cursor: default; }
.cta-block .price-note { margin: 20px auto 0; max-width: 560px; font-size: 13px; color: rgba(255,255,255,0.7); text-align: center; }
.cta-block .price-note a { color: white; }
@media (max-width: 560px) { .post-lead-form { grid-template-columns: 1fr; } }

.internal-links {
  margin-top: 40px; padding: 24px 28px;
  background: var(--blue-dim); border-radius: 12px;
  border-left: 4px solid var(--blue);
}
.internal-links p { font-size: 13px; font-weight: 700; color: var(--blue); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 12px; }
.internal-links ul { list-style: none; padding: 0; margin: 0; }
.internal-links li { margin-bottom: 8px; }
.internal-links li a { color: var(--navy); font-size: 15px; font-weight: 600; text-decoration: none; }
.internal-links li a:hover { text-decoration: underline; color: var(--blue); }

.hashtag-row {
  margin-top: 36px; padding-top: 24px; border-top: 1px solid var(--grey-mid);
  font-size: 13px; color: var(--text-muted);
  /* The tags are emitted with no whitespace between them (.join('') below), so
     as plain inline spans the browser saw the whole row as one unbreakable word
     and it ran off the side of the screen: 68/68 posts overflowed horizontally
     at 320px, by up to 247px — WCAG 2.1 SC 1.4.10 Reflow. margin-right gave the
     chips visual spacing but a margin is not a line-break opportunity. Flex wrap
     gives every chip its own; the gap reproduces the old 6px. */
  display: flex; flex-wrap: wrap; gap: 6px;
}
.hashtag-row span { color: var(--blue); }

.related-posts {
  background: var(--grey-light);
  padding: 56px 24px;
  margin-top: 64px;
}
.related-posts > * { max-width: 1080px; margin-inline: auto; }
.related-posts h2 {
  font-family: 'DM Serif Display', serif;
  font-size: 28px; color: var(--navy); margin-bottom: 28px; font-weight: 400;
}
.related-grid {
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px;
}
@media (max-width: 800px) { .related-grid { grid-template-columns: 1fr; } }
.related-card {
  background: white; border-radius: 12px; overflow: hidden;
  text-decoration: none; color: inherit;
  border: 1px solid var(--grey-mid);
  transition: transform 0.2s, box-shadow 0.2s;
}
.related-card:hover { transform: translateY(-4px); box-shadow: 0 12px 32px rgba(15,40,71,0.12); }
.related-image { width: 100%; height: 160px; }
.related-image img { width: 100%; height: 100%; object-fit: cover; object-position: center; display: block; }
.related-body { padding: 18px 18px 22px; }
.related-cat { font-size: 11px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; color: var(--blue); margin-bottom: 8px; }
.related-card h3 { font-family: 'DM Serif Display', serif; font-size: 17px; color: var(--navy); line-height: 1.35; font-weight: 400; margin-bottom: 10px; }
.related-meta { font-size: 12px; color: var(--text-muted); }

footer.post-footer {
  text-align: center; padding: 32px 24px;
  background: var(--navy); color: rgba(255,255,255,0.7);
  font-size: 13px;
}
footer.post-footer a { color: white; text-decoration: none; }
</style>
</head>
<body>

<nav class="post-nav">
  <a href="../" class="back">← All articles</a>
  <a href="${BOOKING_URL}" target="_blank" class="cta">Book Free Consultation</a>
</nav>

<div class="hero-image-wrap"><img src="${escape(post.heroImage)}"${heroSrcset ? ` srcset="${heroSrcset}" sizes="100vw"` : ''} alt="${escape(post.heroImageAlt)}" width="1600" height="400" fetchpriority="high" decoding="async"></div>

<article>
  <div class="post-meta">
    <span class="post-cat">${escape(categoryLabel)}</span>
    <span>${formatDate(post.publishedDate)}</span>
    <span class="post-meta-divider">·</span>
    <span>${post.minutesToRead} min read</span>
  </div>

  <h1 class="post-title">${escape(post.title)}</h1>
  <p class="post-excerpt">${escape(post.excerpt)}</p>

  <aside class="consult-top" aria-label="Free consultation">
    <p><strong>Own 1 to 10 rental units in NYC?</strong>Get a free, no-obligation consultation with a DoryAngel property manager.</p>
    <div class="consult-actions">
      <a class="btn" href="#free-consultation">Get a Free Consultation</a>
      <a class="tel" href="tel:+15168474999">or call (516) 847-4999</a>
    </div>
  </aside>

  <div class="post-body">
    ${wrapTables(marked.parse(post.content))}
  </div>

  <section class="cta-block" id="free-consultation" aria-labelledby="consult-title">
    <div class="city" id="consult-title">Free consultation for NYC owners of 1 to 10 units</div>
    <p>We manage your building up close and respond fast when something goes wrong, so you can relax wherever you are. Your owner portal shows open tasks and rent payments, all for a fixed monthly fee with full expense transparency.</p>
    <form class="post-lead-form" action="https://api.web3forms.com/submit" method="POST">
      <input type="hidden" name="access_key" value="6991fa6b-8f6c-4c24-9167-b7ee52026a98">
      <input type="hidden" name="subject" value="New owner lead (blog): ${escape(post.title)}">
      <input type="hidden" name="from_name" value="DoryAngel Website">
      <input type="hidden" name="source" value="blog/${escape(post.slug)}">
      <input type="hidden" name="redirect" value="${SITE_URL}/thank-you.html">
      <input type="checkbox" name="botcheck" style="display:none" tabindex="-1" autocomplete="off" aria-hidden="true">
      <div class="field full">
        <label for="consultName">Your name</label>
        <input type="text" id="consultName" name="name" placeholder="Your name" autocomplete="name" required>
      </div>
      <div class="field">
        <label for="consultEmail">Email</label>
        <input type="email" id="consultEmail" name="email" placeholder="you@example.com" autocomplete="email" required>
      </div>
      <div class="field">
        <label for="consultPhone">Phone <span>(optional)</span></label>
        <input type="tel" id="consultPhone" name="phone" placeholder="(212) 000-0000" autocomplete="tel">
      </div>
      <div class="field">
        <label for="consultUnits">How many units? <span>(optional)</span></label>
        <select id="consultUnits" name="units">
          <option value="">Select</option>
          <option>1</option>
          <option>2–4</option>
          <option>5–10</option>
          <option>11+</option>
        </select>
      </div>
      <div class="field">
        <label for="consultAddress">Property address <span>(optional)</span></label>
        <input type="text" id="consultAddress" name="property-address" placeholder="e.g. Grand Concourse, Bronx" autocomplete="street-address">
      </div>
      <div class="consent">
        <input type="checkbox" id="consultTcpa" name="tcpa-consent" value="yes">
        <label for="consultTcpa">Optional: DoryAngel LLC may call or text me about this request. Not required to submit. Msg &amp; data rates may apply. Reply STOP to opt out. <a href="/sms-consent.html">SMS Consent</a> &middot; <a href="/privacy.html">Privacy</a></label>
      </div>
      <button type="submit">Request My Free Consultation &rarr;</button>
    </form>
    <p class="price-note">DoryAngel offers flat-fee management instead of a percentage of your rent: for 10+ units under one agreement, $99 per occupied unit per month for the first 6 months, then $125; for smaller properties, $150. Extras are disclosed before you authorize them. Bronx, Manhattan, Queens, Brooklyn. <a href="${SITE_URL}/#pricing">See pricing</a></p>
  </section>

  <div class="internal-links">
    <p>Explore DoryAngel:</p>
    <ul>
      ${hubForPost(post) ? `<li><a href="${hubForPost(post).url}">${escape(hubForPost(post).label)}</a></li>` : ''}
      <li><a href="${SITE_URL}/#pricing">View flat-fee pricing and request a quote →</a></li>
      <li><a href="${SITE_URL}/#services">Full list of property management services →</a></li>
      <li><a href="${SITE_URL}/blog/">More articles for NYC landlords →</a></li>
      <li><a href="${SITE_URL}/faq/">Bronx landlord FAQ: costs, compliance &amp; more →</a></li>
      <li><a href="${CONTACT_URL}">Request a free rental analysis →</a></li>
    </ul>
  </div>

  ${hashtagText ? `<div class="hashtag-row">${(post.hashtags || []).map(t => `<span>#${escape(t)}</span>`).join('')}</div>` : ''}

  <p class="legal-note" style="font-size:12px;color:#888;margin-top:32px;line-height:1.5;">This article is for informational purposes only and does not constitute legal, financial, or professional advice. Consult a qualified attorney or advisor for guidance specific to your situation.</p>
</article>

${relatedHtml}

<footer class="post-footer">
  <p>${COMPANY_NAME} · <a href="mailto:office@doryangel.com">office@doryangel.com</a> · (516) 847-4999</p>
  <p style="margin-top:6px;">557 Grand Concourse Ave #4123, Bronx NY 10451</p>
  <p style="margin-top:10px;font-size:12px;"><a href="/privacy.html">Privacy Policy</a> &middot; <a href="/disclaimer.html">Disclaimer</a> &middot; <a href="/sms-consent.html">SMS Consent</a> &middot; <a href="/terms.html">Terms of Service</a> &middot; <a href="/accessibility.html">Accessibility Statement</a></p>
</footer>

<script defer src="/_vercel/insights/script.js"></script>
<script defer src="/_vercel/speed-insights/script.js"></script>

<!-- Consent-gated GA4 + Clarity (shared loader) -->
<script src="/analytics.js"></script>

<script>
document.addEventListener('submit', function (e) {
  var f = e.target;
  if (!f || !f.classList || !f.classList.contains('post-lead-form')) return;
  var b = f.querySelector('button[type=submit]');
  if (b) { b.disabled = true; b.textContent = 'Sending...'; }
  if (typeof gtag !== 'undefined') { gtag('event', 'generate_lead', { event_category: 'lead', event_label: 'blog_post_consultation' }); }
});
</script>

<!-- UserWay accessibility widget. Deliberately WITHOUT the
     #userwayAccessibilityIcon off-screen park rule used on index.html and the
     landing pages: those carry their own in-nav accessibility button, these do
     not, so UserWay's own floating icon is the only trigger here and must stay
     visible. These pages have no other fixed corner element to collide with. -->
<script>
(function(d){
  var s = d.createElement("script");
  s.setAttribute("data-account", "lKWv8TGXed");
  s.setAttribute("data-position", "2");
  s.setAttribute("data-size", "small");
  s.setAttribute("data-color", "#3A7BDD");
  s.setAttribute("data-mobile", true);
  s.setAttribute("src", "https://cdn.userway.org/widget.js");
  (d.body || d.head).appendChild(s);
})(document)
</script>

</body>
</html>
`;
}

const CATEGORY_ORDER = ['property-management', 'diy-property-management', 'investments', 'property-automation', 'broker-partnerships'];

function labelForCategory(cat) {
  return CATEGORY_LABEL[cat] || String(cat).replace(/-/g, ' ').replace(/\b\w/g, m => m.toUpperCase());
}

// Order categories by the canonical list first, then any others as they appear.
function orderedCategories(sortedPosts) {
  const seen = new Set();
  const cats = [];
  for (const c of CATEGORY_ORDER) {
    if (sortedPosts.some(p => p.category === c)) { cats.push(c); seen.add(c); }
  }
  for (const p of sortedPosts) {
    if (!seen.has(p.category)) { cats.push(p.category); seen.add(p.category); }
  }
  return cats;
}

// Static, fully-crawlable blog index. Gives every post a plain-HTML internal
// link (the JS carousel on the homepage is invisible to non-rendering crawlers),
// which is the fix for "Crawled - currently not indexed" on the post URLs.
function renderHub(posts) {
  const url = `${SITE_URL}/blog/`;
  const sorted = [...posts].sort((a, b) => new Date(b.publishedDate) - new Date(a.publishedDate));
  const total = sorted.length;
  const cats = orderedCategories(sorted);

  const sectionsHtml = cats.map(cat => {
    const items = sorted.filter(p => p.category === cat);
    return `
    <section class="hub-cat">
      <h2 class="hub-cat-title">${escape(labelForCategory(cat))} <span class="hub-cat-count">${items.length}</span></h2>
      <ul class="hub-list">
        ${items.map(p => `
        <li class="hub-item">
          <a class="hub-link" href="/blog/${p.slug}/">
            <span class="hub-item-title">${escape(p.title)}</span>
            <span class="hub-item-meta">${formatDate(p.publishedDate)} &middot; ${p.minutesToRead || 5} min read</span>
          </a>
          <p class="hub-item-excerpt">${escape(p.excerpt)}</p>
        </li>`).join('')}
      </ul>
    </section>`;
  }).join('');

  const collectionLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'DoryAngel Blog — Bronx & NYC Property Management Guides',
    url,
    description: `Guides for Bronx and NYC landlords on property management, tenant screening, NYC law, investments and automation. ${total} articles from DoryAngel.`,
    isPartOf: { '@type': 'WebSite', name: COMPANY_NAME, url: SITE_URL },
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: sorted.map((p, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: `${SITE_URL}/blog/${p.slug}/`,
        name: p.title,
      })),
    },
  };

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: url },
    ],
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>DoryAngel Blog | Bronx &amp; NYC Property Management Guides</title>
<meta name="description" content="Practical guides for Bronx &amp; NYC landlords: flat-fee property management, tenant screening, NYC law, investments and automation. ${total} articles from the DoryAngel team.">
<link rel="canonical" href="${url}">
<meta name="robots" content="index, follow">
<meta name="geo.region" content="US-NY">
<meta name="geo.placename" content="Bronx, New York City">

<meta property="og:type" content="website">
<meta property="og:title" content="DoryAngel Blog | Bronx &amp; NYC Property Management Guides">
<meta property="og:description" content="Practical guides for Bronx &amp; NYC landlords: property management, tenant screening, NYC law, investments and automation.">
<meta property="og:image" content="${SITE_URL}/assets/logo.jpg">
<meta property="og:url" content="${url}">
<meta property="og:site_name" content="${COMPANY_NAME}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="DoryAngel Blog | Bronx &amp; NYC Property Management Guides">
<meta name="twitter:description" content="Practical guides for Bronx &amp; NYC landlords: property management, tenant screening, NYC law, investments and automation.">
<meta name="twitter:image" content="${SITE_URL}/assets/logo.jpg">

<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<!-- Non-render-blocking font load (preload + onload rel-swap), matching the homepage and the post
     pages. All page CSS is inline below, so this is the only render-blocking request. -->
<link rel="preload" as="style"
      href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=DM+Serif+Display:ital@0;1&display=swap"
      onload="this.onload=null;this.rel='stylesheet'">
<noscript><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=DM+Serif+Display:ital@0;1&display=swap"></noscript>

<script type="application/ld+json">
${JSON.stringify(collectionLd, null, 2)}
</script>
<script type="application/ld+json">
${JSON.stringify(breadcrumbLd, null, 2)}
</script>

<style>
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
:root {
  --navy: #0F2847; --blue: #1E5AA8; --blue-light: #5B9FEA; --blue-dim: #EBF3FD;
  --grey: #8B9BAE; --grey-light: #F4F7FA; --grey-mid: #E2E8F0;
  --text: #1A2740; --text-muted: #556070;
}
html { scroll-behavior: smooth; }
body { font-family: 'DM Sans', sans-serif; color: var(--text); background: white; line-height: 1.65; -webkit-font-smoothing: antialiased; }
a { color: var(--blue); }

.post-nav {
  border-bottom: 1px solid var(--grey-mid); padding: 14px 24px;
  display: flex; align-items: center; justify-content: space-between;
  position: sticky; top: 0; z-index: 50;
  backdrop-filter: blur(10px); background: rgba(255,255,255,0.95);
}
.post-nav a.back { color: var(--navy); font-weight: 600; font-size: 14px; text-decoration: none; }
.post-nav a.cta { background: var(--blue); color: white; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-weight: 600; font-size: 13px; transition: background 0.2s; }
.post-nav a.cta:hover { background: var(--navy); }

.hub-head { background: var(--navy); color: white; padding: 56px 24px; text-align: center; }
.hub-head .eyebrow { font-size: 12px; font-weight: 700; letter-spacing: 2px; text-transform: uppercase; color: var(--blue-light); margin-bottom: 14px; }
.hub-head h1 { font-family: 'DM Serif Display', serif; font-size: clamp(30px, 5vw, 48px); font-weight: 400; line-height: 1.15; margin-bottom: 16px; }
.hub-head p { font-size: 17px; color: rgba(255,255,255,0.82); max-width: 620px; margin: 0 auto; }

main.hub { max-width: 860px; margin: 0 auto; padding: 48px 24px 24px; }
.hub-cat { margin-bottom: 48px; }
.hub-cat-title { font-family: 'DM Serif Display', serif; font-weight: 400; font-size: 26px; color: var(--navy); padding-bottom: 12px; border-bottom: 2px solid var(--blue-dim); margin-bottom: 20px; display: flex; align-items: baseline; gap: 10px; }
.hub-cat-count { font-family: 'DM Sans', sans-serif; font-size: 13px; font-weight: 700; color: var(--blue); background: var(--blue-dim); border-radius: 100px; padding: 2px 10px; }
.hub-list { list-style: none; }
.hub-item { padding: 18px 0; border-bottom: 1px solid var(--grey-mid); }
.hub-item:last-child { border-bottom: none; }
.hub-link { display: flex; flex-direction: column; gap: 4px; text-decoration: none; }
.hub-item-title { font-size: 19px; font-weight: 700; color: var(--navy); line-height: 1.35; }
.hub-link:hover .hub-item-title { color: var(--blue); text-decoration: underline; }
.hub-item-meta { font-size: 12px; color: var(--text-muted); }
.hub-item-excerpt { font-size: 15px; color: var(--text-muted); line-height: 1.6; margin-top: 6px; }

.hub-cta { background: var(--blue-dim); border-radius: 14px; padding: 32px 28px; text-align: center; margin: 8px auto 64px; max-width: 860px; }
.hub-cta .t { font-family: 'DM Serif Display', serif; font-size: 22px; color: var(--navy); margin-bottom: 10px; }
.hub-cta p { font-size: 15px; color: var(--text-muted); margin-bottom: 20px; }
.hub-cta a.btn { background: var(--blue); color: white; padding: 14px 28px; border-radius: 8px; font-size: 15px; font-weight: 700; text-decoration: none; display: inline-block; }
.hub-cta a.btn:hover { background: var(--navy); }

footer.post-footer { text-align: center; padding: 32px 24px; background: var(--navy); color: rgba(255,255,255,0.7); font-size: 13px; }
footer.post-footer a { color: white; text-decoration: none; }
</style>
</head>
<body>

<nav class="post-nav">
  <a href="/" class="back">&larr; DoryAngel home</a>
  <a href="${BOOKING_URL}" target="_blank" class="cta">Book Free Consultation</a>
</nav>

<header class="hub-head">
  <div class="eyebrow">Property Insights</div>
  <h1>The DoryAngel Blog</h1>
  <p>Practical, no-fluff guides for Bronx &amp; NYC landlords — property management, tenant screening, NYC law, investments and automation. ${total} articles and counting.</p>
</header>

<main class="hub">
${sectionsHtml}
</main>

<div class="hub-cta">
  <div class="t">Managing rental property in NYC?</div>
  <p>DoryAngel offers flat-fee management instead of a percentage of your rent: for 10+ units under one agreement, $99 per occupied unit per month for the first 6 months, then $125; for smaller properties, $150.</p>
  <a class="btn" href="${CONTACT_URL}">Get a Free Consultation &rarr;</a>
</div>

<footer class="post-footer">
  <p>${COMPANY_NAME} &middot; <a href="mailto:office@doryangel.com">office@doryangel.com</a> &middot; (516) 847-4999</p>
  <p style="margin-top:6px;">557 Grand Concourse Ave #4123, Bronx NY 10451</p>
  <p style="margin-top:10px;font-size:12px;"><a href="/privacy.html">Privacy Policy</a> &middot; <a href="/disclaimer.html">Disclaimer</a> &middot; <a href="/sms-consent.html">SMS Consent</a> &middot; <a href="/terms.html">Terms of Service</a> &middot; <a href="/accessibility.html">Accessibility Statement</a></p>
</footer>

<script defer src="/_vercel/insights/script.js"></script>
<script defer src="/_vercel/speed-insights/script.js"></script>
<script src="/analytics.js"></script>

<!-- UserWay accessibility widget. Deliberately WITHOUT the
     #userwayAccessibilityIcon off-screen park rule used on index.html and the
     landing pages: those carry their own in-nav accessibility button, these do
     not, so UserWay's own floating icon is the only trigger here and must stay
     visible. These pages have no other fixed corner element to collide with. -->
<script>
(function(d){
  var s = d.createElement("script");
  s.setAttribute("data-account", "lKWv8TGXed");
  s.setAttribute("data-position", "2");
  s.setAttribute("data-size", "small");
  s.setAttribute("data-color", "#3A7BDD");
  s.setAttribute("data-mobile", true);
  s.setAttribute("src", "https://cdn.userway.org/widget.js");
  (d.body || d.head).appendChild(s);
})(document)
</script>

</body>
</html>
`;
}

function buildSitemap(posts) {
  const newestPost = posts.reduce((a, b) =>
    new Date(a.publishedDate) > new Date(b.publishedDate) ? a : b
  );
  const urls = [
    `  <url><loc>${SITE_URL}/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>`,
    `  <url><loc>${SITE_URL}/blog/</loc><lastmod>${newestPost.publishedDate}</lastmod><changefreq>weekly</changefreq><priority>0.9</priority></url>`,
    `  <url><loc>${SITE_URL}/broker-partner.html</loc><lastmod>2026-11-10</lastmod><changefreq>monthly</changefreq><priority>0.9</priority></url>`,
    `  <url><loc>${SITE_URL}/flat-fee-vs-commission/</loc><lastmod>2026-07-08</lastmod><changefreq>monthly</changefreq><priority>0.9</priority></url>`,
    `  <url><loc>${SITE_URL}/sample-owner-statement/</loc><lastmod>2026-12-23</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>`,
    `  <url><loc>${SITE_URL}/tax-checklist/</loc><lastmod>2026-06-26</lastmod><changefreq>monthly</changefreq><priority>0.9</priority></url>`,
    `  <url><loc>${SITE_URL}/guides/bronx-landlord-compliance/</loc><lastmod>2026-07-24</lastmod><changefreq>monthly</changefreq><priority>0.9</priority></url>`,
    `  <url><loc>${SITE_URL}/faq/</loc><lastmod>2026-07-15</lastmod><changefreq>monthly</changefreq><priority>0.9</priority></url>`,
    `  <url><loc>${SITE_URL}/accessibility.html</loc><lastmod>2026-08-24</lastmod><changefreq>yearly</changefreq><priority>0.4</priority></url>`,
    `  <url><loc>${SITE_URL}/tools/compliance-calendar/</loc><lastmod>2026-07-31</lastmod><changefreq>monthly</changefreq><priority>0.9</priority></url>`,
    `  <url><loc>${SITE_URL}/tools/pl-dashboard/</loc><lastmod>2026-10-26</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>`,
    ...posts.map(p =>
      `  <url><loc>${SITE_URL}/blog/${p.slug}/</loc><lastmod>${p.publishedDate}</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>`
    ),
  ].join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

const posts = JSON.parse(readFileSync('./content/blog/posts-index.json', 'utf8'));

// The homepage blog section (blog-loader.js) only needs card fields. Loading the
// full index there pulled every article's body (~260 KB gzipped) on each visit,
// so write a light copy without `content` for it to read instead.
const CARD_FIELDS = ['slug', 'title', 'category', 'excerpt', 'publishedDate', 'date',
  'minutesToRead', 'heroImage', 'heroImageAlt', 'featured', 'author'];
writeFileSync('./content/blog/posts-cards.json', JSON.stringify(posts.map(p => {
  const card = {};
  for (const k of CARD_FIELDS) if (p[k] !== undefined) card[k] = p[k];
  return card;
})));

// Two entries with one slug render as ONE page, and the later write (the older
// post) silently replaces the newer one — six posts disappeared that way in
// Aug–Sep 2026. Warn loudly rather than fail: failing here would throw away a
// freshly generated post mid-publish.
const seenSlugs = new Map();
for (const p of posts) {
  if (seenSlugs.has(p.slug)) {
    console.log(`::warning::Duplicate slug "${p.slug}" (${seenSlugs.get(p.slug)} and ${p.publishedDate}) — only one of these posts will render.`);
  } else seenSlugs.set(p.slug, p.publishedDate);
}

if (existsSync('./blog')) rmSync('./blog', { recursive: true, force: true });

let count = 0;
for (const post of posts) {
  const dir = `./blog/${post.slug}`;
  mkdirSync(dir, { recursive: true });
  const related = getRelatedPosts(post, posts);
  writeFileSync(`${dir}/index.html`, renderPage(post, related));
  count++;
}

writeFileSync('./blog/index.html', renderHub(posts));
writeFileSync('./sitemap.xml', buildSitemap(posts));
console.log(`Built ${count} blog post pages + /blog/ hub + sitemap.xml`);
