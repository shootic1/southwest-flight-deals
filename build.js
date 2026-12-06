/*
 * Builds the finished website into the "dist" folder.
 * Vercel runs this automatically on every push. To run it yourself: node build.js
 * It needs nothing installed apart from Node.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = __dirname;
const SRC = path.join(ROOT, 'src');
const OUT = path.join(ROOT, 'dist');
const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');
const fail = (msg) => { console.error('\nBuild stopped: ' + msg + '\n'); process.exit(1); };

// ---- settings ---------------------------------------------------------------
let cfg;
try { cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'site.config.json'), 'utf8')); }
catch (e) { fail('site.config.json is not valid JSON (' + e.message + '). Check for a missing comma or quote.'); }

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
if (!String(cfg.brand || '').trim()) fail('"brand" is empty in site.config.json.');
if (String(cfg.phone || '').replace(/\D/g, '').length < 10) fail('"phone" needs a full 10-digit number, for example (888) 910-0597.');
if (!/^https:\/\//.test(String(cfg.resultsSite || ''))) fail('"resultsSite" must start with https://');
const deals = cfg.deals || {};
const fares = Array.isArray(deals.fares) ? deals.fares : [];
if (fares.length) {
  if (!isDate(deals.found) || !isDate(deals.depart) || !isDate(deals['return'])) fail('"deals" needs "found", "depart" and "return" dates written as YYYY-MM-DD.');
  if (deals['return'] < deals.depart) fail('"deals.return" is before "deals.depart".');
}

const props = {
  brand: cfg.brand, legal: cfg.legalName, phone: cfg.phone, hours: cfg.callHours || '', accent: cfg.accentColor || '#FFB020',
  supportEmail: cfg.supportEmail || '', resultsSite: cfg.resultsSite, deals: { found: deals.found, depart: deals.depart, 'return': deals['return'], fares: fares }
};

// ---- render the page once, so the phone number, fares and notices are in the HTML itself --------
const runtimeSrc = read('runtime.js');
const logicSrc = read('logic.js');
const template = read('template.html');
const css = read('styles.css');

const box = { console };
box.globalThis = box;
vm.createContext(box);
vm.runInContext(runtimeSrc, box, { filename: 'runtime.js' });
vm.runInContext(logicSrc + '\n;globalThis.Component = Component;', box, { filename: 'logic.js' });

const page = new box.Component(props);
fares.forEach((f) => {
  if (!page.ap(f.from) || !page.ap(f.to)) fail('Deal ' + f.from + ' to ' + f.to + ' uses an airport code the page does not know. Use a 3-letter code from the airport list in src/logic.js.');
  if (!(Number(f.price) > 0)) fail('Deal ' + f.from + ' to ' + f.to + ' needs a price as a number, for example 187.');
});
const tree = box.SiteRuntime.parse(template);
const bodyHtml = box.SiteRuntime.toHTML(box.SiteRuntime.render(tree, page.renderVals(), []));

// ---- write the files ---------------------------------------------------------------------------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const title = 'Southwest Airlines Flight Deals | ' + cfg.brand;
const description = 'Call a ' + cfg.brand + ' travel expert or search online for Southwest Airlines flights. ' + cfg.brand + ' is an independent travel agency, not Southwest Airlines.';
const icon = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='9' fill='%232459E6'/%3E%3Cpath d='M7 15.5 25 7l-7.5 18-2-7.800z' fill='%23fff'/%3E%3C/svg%3E";

const html = [
  '<!doctype html>',
  '<html lang="en">',
  '<head>',
  '<meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width, initial-scale=1">',
  '<title>' + esc(title) + '</title>',
  '<meta name="description" content="' + esc(description) + '">',
  cfg.hideFromSearchEngines ? '<meta name="robots" content="noindex, follow">' : '',
  '<meta name="theme-color" content="#071226">',
  '<meta name="format-detection" content="telephone=yes">',
  '<link rel="icon" href="' + icon + '">',
  '<link rel="preconnect" href="https://fonts.googleapis.com">',
  '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
  '<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&amp;family=Manrope:wght@600;700;800&amp;display=swap" rel="stylesheet">',
  '<link rel="preload" as="image" href="images/hero-sky.jpg">',
  '<link rel="stylesheet" href="styles.css">',
  '</head>',
  '<body>',
  '<div id="app">' + bodyHtml + '</div>',
  '<script src="app.js" defer></script>',
  '</body>',
  '</html>',
  ''
].filter((line, i, all) => line !== '' || i === all.length - 1).join('\n');

const boot = [
  ';(function () {',
  '  var TEMPLATE = ' + JSON.stringify(template) + ';',
  '  var SETTINGS = ' + JSON.stringify(props) + ';',
  '  function start() { SiteRuntime.mount(document.getElementById("app"), Component, SETTINGS, SiteRuntime.parse(TEMPLATE)); }',
  '  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();',
  '})();',
  ''
].join('\n');

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'images'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'index.html'), html);
fs.writeFileSync(path.join(OUT, 'styles.css'), css);
fs.writeFileSync(path.join(OUT, 'app.js'), runtimeSrc + '\n' + logicSrc + '\n' + boot);
fs.readdirSync(path.join(SRC, 'images')).forEach((f) => fs.copyFileSync(path.join(SRC, 'images', f), path.join(OUT, 'images', f)));

const kb = (f) => (fs.statSync(path.join(OUT, f)).size / 1024).toFixed(0) + ' KB';
console.log('Built dist/  index.html ' + kb('index.html') + ', app.js ' + kb('app.js') + ', styles.css ' + kb('styles.css'));
console.log('Brand: ' + cfg.brand + ' | Phone: ' + cfg.phone + ' | Deals shown: ' + page.renderVals().deals.length + (cfg.hideFromSearchEngines ? ' | Hidden from search engines' : ''));
