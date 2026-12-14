// CheapBacklinks: zero-dependency Node server (Node 22.5+). SQLite database, JSON API, static files.
'use strict';
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const { DatabaseSync } = require('node:sqlite');
const ROOT = __dirname, PUB = path.join(ROOT, 'public'), DBF = path.join(ROOT, 'data', 'sites.db'), CSV = path.join(ROOT, 'data', 'cheapbacklinks-sites.csv');
const PORT = +process.env.PORT || 3000, PAGE = 50;

/* ---------- CSV import ---------- */
function parseCSV(t) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
const num = x => { x = (x || '').trim(); if (!x || x === '-') return null; const v = parseFloat(x); return isNaN(v) ? null : v; };
const trafficNum = s => { if (!s) return null; let x = s.replace(/[,+\s]/g, '').toLowerCase(), m = 1; if (x.endsWith('k')) { m = 1e3; x = x.slice(0, -1); } else if (x.endsWith('m')) { m = 1e6; x = x.slice(0, -1); } const v = parseFloat(x); return isNaN(v) ? null : Math.round(v * m); };
function importCSV() {
  console.log('Importing CSV into SQLite ...');
  const rows = parseCSV(fs.readFileSync(CSV, 'utf8').replace(/^\uFEFF/, '')); const h = rows.shift().map(x => x.trim()); const ix = k => h.indexOf(k);
  const I = { d: ix('domain'), da: ix('da'), dr: ix('dr'), t: ix('traffic'), n: ix('niche'), p: ix('post_type'), g: ix('general_price_usdt'), y: ix('grey_price_usdt'), s: ix('samples') };
  if (fs.existsSync(DBF)) fs.unlinkSync(DBF);
  const db = new DatabaseSync(DBF);
  db.exec(`PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;
    CREATE TABLE sites(id INTEGER PRIMARY KEY, domain TEXT NOT NULL, da INTEGER, dr INTEGER, traffic TEXT, traffic_num INTEGER, niche TEXT, post_type TEXT, general REAL, grey REAL, price REAL, samples TEXT);`);
  const ins = db.prepare('INSERT INTO sites(domain,da,dr,traffic,traffic_num,niche,post_type,general,grey,price,samples) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
  db.exec('BEGIN'); let n = 0;
  for (const r of rows) {
    if (!r[I.d] || !r[I.d].trim()) continue;
    const g = num(r[I.g]), y = num(r[I.y]), da = num(r[I.da]), dr = num(r[I.dr]), tr = (r[I.t] || '').trim().replace(/^-$/, '');
    const sm = (r[I.s] || '').split('|').map(u => u.trim()).filter(u => /^https?:\/\//.test(u)).join(' | ');
    ins.run(r[I.d].trim().toLowerCase(), da == null ? null : Math.round(da), dr == null ? null : Math.round(dr), tr, trafficNum(tr), (r[I.n] || '').trim(), (r[I.p] || '').trim(), g, y, g != null ? g : y, sm || null); n++;
  }
  db.exec('COMMIT');
  db.exec(`CREATE INDEX i_da ON sites(da); CREATE INDEX i_dr ON sites(dr); CREATE INDEX i_tr ON sites(traffic_num); CREATE INDEX i_pr ON sites(price);
    CREATE INDEX i_dom ON sites(domain); CREATE INDEX i_ni ON sites(niche); CREATE INDEX i_pt ON sites(post_type);`);
  db.close(); console.log('Imported', n, 'sites.');
}
if (process.argv.includes('--import') || !fs.existsSync(DBF)) importCSV();
if (process.argv.includes('--import')) process.exit(0);

/* ---------- API ---------- */
const db = new DatabaseSync(DBF, { readOnly: true });
const TOTAL = db.prepare('SELECT COUNT(*) c FROM sites').get().c;
const NICHES = db.prepare('SELECT niche FROM sites GROUP BY niche ORDER BY niche COLLATE NOCASE').all().map(r => r.niche);
const SORTS = {
  da: 'da IS NULL, da DESC, domain', dr: 'dr IS NULL, dr DESC, domain', traffic: 'traffic_num IS NULL, traffic_num DESC, domain',
  price_asc: 'price IS NULL, price ASC, domain', price_desc: 'price IS NULL, price DESC, domain', az: 'domain'
};
const int = (v, d, lo, hi) => { v = parseInt(v, 10); return isNaN(v) ? d : Math.min(hi, Math.max(lo, v)); };
function sites(u) {
  const q = (u.get('q') || '').trim().toLowerCase().slice(0, 80), niche = (u.get('niche') || '').slice(0, 60), type = u.get('type') || '';
  const da = int(u.get('da'), 0, 0, 100), max = int(u.get('max'), 0, 0, 1e7), sort = SORTS[u.get('sort')] ? u.get('sort') : 'da';
  const w = [], p = [];
  if (q) { w.push("domain LIKE ? ESCAPE '\\'"); p.push('%' + q.replace(/[\\%_]/g, c => '\\' + c) + '%'); }
  if (niche) { w.push('niche = ?'); p.push(niche); }
  if (type === 'grey') w.push("post_type = 'Grey Niche Post'"); else if (type === 'general') w.push("post_type <> 'Grey Niche Post'");
  if (da) { w.push('da >= ?'); p.push(da); }
  if (max) { w.push('price IS NOT NULL AND price <= ?'); p.push(max); }
  const where = w.length ? 'WHERE ' + w.join(' AND ') : '';
  const total = db.prepare('SELECT COUNT(*) c FROM sites ' + where).get(...p).c, pages = Math.max(1, Math.ceil(total / PAGE)), page = int(u.get('page'), 1, 1, pages);
  const rows = db.prepare('SELECT id,domain,niche,post_type,da,dr,traffic,general,grey,samples FROM sites ' + where + ' ORDER BY ' + SORTS[sort] + ' LIMIT ? OFFSET ?').all(...p, PAGE, (page - 1) * PAGE)
    .map(r => ({ id: r.id, domain: r.domain, niche: r.niche, type: r.post_type === 'Grey Niche Post' ? 'grey' : 'general', da: r.da, dr: r.dr, traffic: r.traffic || null, general: r.general, grey: r.grey, samples: r.samples ? r.samples.split(' | ') : null }));
  return { total, page, pages, per: PAGE, rows };
}

/* ---------- Blog (server-rendered, same URLs as the WordPress blog: /blog/ and /<slug>/) ---------- */
const mdToHtml = require('./public/js/md.js');
let POSTS = []; try { POSTS = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'blog.json'), 'utf8')); } catch (e) { console.warn('No data/blog.json found.'); }
const BY = new Map(POSTS.map(p => [p.slug, p])), PERB = 10, SITE = 'https://cheapbacklinks.blog';
const he = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
let SHELL = null;
function shell(o) {
  if (!SHELL) SHELL = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8');
  return SHELL.replace(/<title>[\s\S]*?<\/title>/, '<title>' + he(o.title) + '</title>')
    .replace(/(<meta name="description" content=")[^"]*(")/, '$1' + he(o.desc) + '$2').replace(/(<meta property="og:title" content=")[^"]*(")/, '$1' + he(o.title) + '$2')
    .replace(/(<meta property="og:description" content=")[^"]*(")/, '$1' + he(o.desc) + '$2').replace(/(<meta property="og:url" content=")[^"]*(")/, '$1' + o.canon + '$2')
    .replace(/<link rel="canonical"[^>]*>/, '<link rel="canonical" href="' + o.canon + '">').replace('<head>', '<head><base href="/">')
    .replace('<main id="app"></main>', '<main id="app">' + o.html + '</main>').replace('<script src="js/app.js" defer></script>', '<script>window.SSR=1</script><script src="js/app.js" defer></script>');
}
function blogIndex(n) {
  const tp = Math.max(1, Math.ceil(POSTS.length / PERB)); n = Math.min(Math.max(1, n || 1), tp);
  const cards = POSTS.slice((n - 1) * PERB, n * PERB).map(x => `<a class="cd" href="/${x.slug}/"><div class="bd2">${he(x.date)}</div><h3>${he(x.title)}</h3><p>${he(x.excerpt)}</p></a>`).join('');
  const nav = tp > 1 ? `<div class="pg"><a class="b bo" ${n < 2 ? 'style="opacity:.4;pointer-events:none"' : ''} href="${n - 1 <= 1 ? '/blog/' : '/blog/page/' + (n - 1) + '/'}">← Newer</a><span>Page ${n} of ${tp}</span><a class="b bo" ${n >= tp ? 'style="opacity:.4;pointer-events:none"' : ''} href="/blog/page/${n + 1}/">Older →</a></div>` : '';
  return shell({ title: 'Blog - CheapBacklinks' + (n > 1 ? ' (Page ' + n + ')' : ''), desc: 'Guest posting and link building guides from CheapBacklinks.', canon: SITE + (n > 1 ? '/blog/page/' + n + '/' : '/blog/'),
    html: `<div class="pi"><div class="ey">Blog</div><h1>Blog</h1><p>Guest posting and link building guides from CheapBacklinks.</p></div><section style="padding:28px 0"><div class="w"><div class="g g3">${cards}</div>${nav}</div></section>` });
}
function blogPost(x) {
  return shell({ title: x.title + ' - CheapBacklinks', desc: x.excerpt.slice(0, 155), canon: SITE + '/' + x.slug + '/',
    html: `<div class="pi"><div class="bd2">${he(x.date)}</div><h1>${he(x.title)}</h1></div><section style="padding:20px 0 50px"><div class="w"><div class="art">${mdToHtml(x.body, '/#/contact')}</div><div class="acts" style="margin-top:26px"><a class="b bo" href="/blog/">← Back to blog</a><a class="b bp" href="/#/marketplace">Browse the marketplace</a></div></div></section>` });
}

/* ---------- HTTP ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };
const gz = new Map();
function send(req, res, code, body, type, cache) {
  const h = { 'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' };
  if (body.length > 800 && /(text|json|javascript|svg|xml)/.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { body = zlib.gzipSync(body); h['Content-Encoding'] = 'gzip'; h.Vary = 'Accept-Encoding'; }
  h['Content-Length'] = body.length; res.writeHead(code, h); res.end(req.method === 'HEAD' ? undefined : body);
}
http.createServer((req, res) => {
  try {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/api/meta') return send(req, res, 200, Buffer.from(JSON.stringify({ total: TOTAL, per: PAGE, niches: NICHES })), MIME['.json'], 'public, max-age=3600');
    if (u.pathname === '/api/sites') return send(req, res, 200, Buffer.from(JSON.stringify(sites(u.searchParams))), MIME['.json'], 'public, max-age=60');
    if (u.pathname === '/blog') { res.writeHead(301, { Location: '/blog/' }); return res.end(); }
    let bm = /^\/blog\/(?:page\/(\d+)\/?)?$/.exec(u.pathname);
    if (bm) return send(req, res, 200, Buffer.from(blogIndex(+bm[1] || 1)), MIME['.html'], 'public, max-age=300');
    bm = /^\/([a-z0-9-]+)\/?$/.exec(u.pathname);
    if (bm && BY.has(bm[1])) { if (!u.pathname.endsWith('/')) { res.writeHead(301, { Location: '/' + bm[1] + '/' }); return res.end(); } return send(req, res, 200, Buffer.from(blogPost(BY.get(bm[1]))), MIME['.html'], 'public, max-age=300'); }
    let rel = decodeURIComponent(u.pathname); if (rel.endsWith('/')) rel += 'index.html';
    const file = path.normalize(path.join(PUB, rel));
    if (!file.startsWith(PUB + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { const idx = path.join(PUB, 'index.html'); return send(req, res, rel === '/index.html' || !path.extname(rel) ? 200 : 404, fs.readFileSync(idx), MIME['.html'], 'no-cache'); }
    const ext = path.extname(file).toLowerCase();
    if (ext === '.mp4' && req.headers.range) {
      const size = fs.statSync(file).size, m = /bytes=(\d*)-(\d*)/.exec(req.headers.range) || [];
      let s = m[1] ? parseInt(m[1], 10) : 0, e = m[2] ? parseInt(m[2], 10) : size - 1; if (isNaN(s) || s >= size) { res.writeHead(416, { 'Content-Range': 'bytes */' + size }); return res.end(); } e = Math.min(e, size - 1);
      res.writeHead(206, { 'Content-Type': MIME['.mp4'], 'Content-Range': `bytes ${s}-${e}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': e - s + 1, 'Cache-Control': 'public, max-age=86400' });
      return fs.createReadStream(file, { start: s, end: e }).pipe(res);
    }
    send(req, res, 200, fs.readFileSync(file), MIME[ext] || 'application/octet-stream', ext === '.html' ? 'no-cache' : 'public, max-age=86400');
  } catch (e) { console.error(e); res.writeHead(500); res.end('Server error'); }
}).listen(PORT, () => console.log(`CheapBacklinks running on http://localhost:${PORT}  (${TOTAL} sites)`));
