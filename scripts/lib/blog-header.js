// The site header (logo, menu, mobile drawer) shared by every generated blog page:
// the posts and the /blog/ archive. Edit it here, then run scripts/build-blog.js.
// Links are root-relative, because posts sit two levels deep and the archive one.

const MENU = [
  ['Services', '/#services'],
  ['About', '/#about'],
  ['Pricing', '/#pricing'],
  ['Reviews', '/#testimonials'],
  ['FAQ', '/faq/'],
  ['Blog', '/blog/'],
];

export const BLOG_HEADER_CSS = `
html { scroll-padding-top: 84px; }
.skip-link { position: absolute; left: -9999px; top: 0; z-index: 400; background: #fff; color: var(--navy); padding: 12px 18px; font-weight: 700; }
.skip-link:focus { left: 8px; top: 8px; }
.site-nav { position: sticky; top: 0; z-index: 50; background: #fff; border-bottom: 1px solid var(--grey-mid); }
.site-nav-inner { max-width: 1200px; margin: 0 auto; padding: 0 24px; height: 68px; display: flex; align-items: center; gap: 28px; }
.site-nav-logo { display: block; flex-shrink: 0; margin-right: auto; }
.site-nav-logo img { display: block; height: 38px; width: auto; }
.site-nav-links { list-style: none; display: flex; gap: 4px; }
.site-nav-links a { display: block; padding: 11px 12px; font-size: 15px; font-weight: 500; color: var(--text-muted); text-decoration: none; white-space: nowrap; }
.site-nav-links a:hover { color: var(--navy); }
.site-nav-links a[aria-current] { color: var(--navy); font-weight: 700; }
.site-nav-cta { display: flex; align-items: center; min-height: 44px; padding: 0 18px; border-radius: 8px; background: var(--blue); color: #fff; font-size: 14px; font-weight: 700; text-decoration: none; white-space: nowrap; transition: background 0.2s; }
.site-nav-cta:hover { background: var(--navy); }
.site-nav-btn { display: none; align-items: center; justify-content: center; width: 44px; height: 44px; flex-shrink: 0; border: 0; border-radius: 8px; background: var(--blue-dim); color: var(--navy); cursor: pointer; }
.site-overlay { display: none; position: fixed; inset: 0; z-index: 300; background: rgba(15,40,71,0.55); }
.site-overlay.is-open { display: block; }
/* Hidden, not only moved aside: otherwise its links stay in the tab order. */
.site-drawer { position: fixed; top: 0; right: 0; bottom: 0; z-index: 301; width: min(340px, 90vw); background: #fff; padding: 12px 20px 28px; overflow-y: auto; display: flex; flex-direction: column; visibility: hidden; transform: translateX(100%); transition: transform 0.3s ease-out, visibility 0.3s; }
.site-drawer.is-open { visibility: visible; transform: none; transition: transform 0.3s ease-out, visibility 0s; }
.site-drawer .site-nav-btn { display: flex; margin-left: auto; }
.site-drawer ul { list-style: none; margin: 8px 0 24px; }
.site-drawer li a { display: block; padding: 13px 10px; font-size: 17px; font-weight: 600; color: var(--navy); text-decoration: none; border-bottom: 1px solid var(--grey-mid); }
.site-drawer li a[aria-current] { color: var(--blue); }
.site-drawer .site-nav-cta { justify-content: center; min-height: 50px; font-size: 16px; }
.site-drawer .site-drawer-tel { display: block; margin-top: 10px; padding: 12px; text-align: center; font-weight: 600; color: var(--blue); }
.site-nav a:focus-visible, .site-nav-btn:focus-visible, .site-drawer a:focus-visible { outline: 3px solid var(--blue); outline-offset: 2px; }
@media (max-width: 960px) {
  .site-nav-links { display: none; }
  .site-nav-btn { display: flex; }
  .site-nav-inner { gap: 10px; }
}
@media (max-width: 480px) {
  .site-nav-inner { padding: 0 16px; height: 62px; }
  .site-nav-logo img { height: 28px; }
  .site-nav-inner .site-nav-cta { padding: 0 12px; font-size: 13px; }
  .site-nav-cta .long { display: none; }
}
@media (max-width: 360px) {
  .site-nav-inner { gap: 8px; }
  .site-nav-logo img { height: 22px; }
  .site-nav-inner .site-nav-cta { padding: 0 9px; }
}
@media (prefers-reduced-motion: reduce) { .site-drawer, .site-drawer.is-open { transition: none; } }
`;

/**
 * @param {{bookingUrl: string, current: 'page'|'true'}} o  current: 'page' on the
 *   archive itself, 'true' on a post (it sits inside the Blog section).
 */
export function blogHeaderHtml({ bookingUrl, current }) {
  const items = (indent) => MENU.map(([label, href]) =>
    `${indent}<li><a href="${href}"${href === '/blog/' ? ` aria-current="${current}"` : ''}>${label}</a></li>`).join('\n');
  const cta = `<a href="${bookingUrl}" target="_blank" rel="noopener" class="site-nav-cta"><span class="long">Book&nbsp;</span>Free Consultation</a>`;
  return `<a href="#main" class="skip-link">Skip to content</a>

<nav class="site-nav" aria-label="Main">
  <div class="site-nav-inner">
    <a href="/" class="site-nav-logo"><img src="/assets/logo.jpg" alt="DoryAngel home" width="181" height="38"></a>
    <ul class="site-nav-links">
${items('      ')}
    </ul>
    ${cta}
    <button type="button" class="site-nav-btn" id="menuOpen" aria-label="Open menu" aria-expanded="false" aria-controls="siteDrawer"><svg width="22" height="16" viewBox="0 0 22 16" fill="currentColor" aria-hidden="true"><rect width="22" height="2.5" rx="1.25"/><rect y="6.75" width="22" height="2.5" rx="1.25"/><rect y="13.5" width="22" height="2.5" rx="1.25"/></svg></button>
  </div>
</nav>
<div class="site-overlay" id="siteOverlay"></div>
<div class="site-drawer" id="siteDrawer" role="dialog" aria-modal="true" aria-label="Menu">
  <button type="button" class="site-nav-btn" id="menuClose" aria-label="Close menu"><svg width="18" height="18" viewBox="0 0 18 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M2 2l14 14M16 2L2 16"/></svg></button>
  <ul>
    <li><a href="/">Home</a></li>
${items('    ')}
    <li><a href="/#contact">Contact</a></li>
  </ul>
  ${cta}
  <a class="site-drawer-tel" href="tel:+15168474999">Call (516) 847-4999</a>
</div>`;
}

export const BLOG_HEADER_JS = `<script>
(function () {
  var drawer = document.getElementById('siteDrawer');
  var overlay = document.getElementById('siteOverlay');
  var openBtn = document.getElementById('menuOpen');
  var closeBtn = document.getElementById('menuClose');
  function set(open) {
    drawer.classList.toggle('is-open', open);
    overlay.classList.toggle('is-open', open);
    openBtn.setAttribute('aria-expanded', String(open));
    document.body.style.overflow = open ? 'hidden' : '';
    (open ? closeBtn : openBtn).focus();
  }
  openBtn.addEventListener('click', function () { set(true); });
  closeBtn.addEventListener('click', function () { set(false); });
  overlay.addEventListener('click', function () { set(false); });
  drawer.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { set(false); return; }
    if (e.key !== 'Tab') return;
    var f = drawer.querySelectorAll('a, button');
    var edge = e.shiftKey ? f[0] : f[f.length - 1];
    if (document.activeElement === edge) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); }
  });
})();
</script>`;
