# CheapBacklinks: website with real database

All 73,427 sites from `cheapbacklinks-sites.csv` live in a SQLite database. The browser never receives the whole list:
the server sends **50 rows per request** (search, niche, post type, DA, price, sort, pagination are all done in SQL).

## Requirements
- Node.js 22.13 or newer (uses the built-in `node:sqlite`; no npm packages to install).
- A host that can run Node: a VPS, Render, Railway, Fly.io, or a cPanel with "Setup Node.js App".
  Plain static hosting cannot run this.

## Run
```
npm start            # http://localhost:3000  (set PORT to change)
```
The database `data/sites.db` is already built. To rebuild it from a new CSV (same columns), replace
`data/cheapbacklinks-sites.csv` and run `npm run import`, then restart.

## Folders
- `server.js` : server + JSON API (`/api/meta`, `/api/sites`) + static files. Only `public/` is served; `data/` stays private.
- `data/` : the CSV and the SQLite database (private, never sent to visitors).
- `public/` : the website (index.html, css, js, assets).

## API
`GET /api/sites?q=&niche=&type=general|grey&da=&max=&sort=da|dr|traffic|price_asc|price_desc|az&page=`
returns `{total, page, pages, per, rows}` with at most 50 rows.

## Notes
- Contact buttons: WhatsApp (wa.me/923085588363), LinkedIn, Email. Numbers and addresses are not written as plain text.
- GA4 `G-10ZYW46MCY`, the SEO title, meta description and canonical are set in `public/index.html`.
  The meta description is copied exactly from the current live site.
- No sitemap or blog articles are generated here. The Blog link goes to https://cheapbacklinks.blog/blog/.
  If this replaces the live site, keep the existing sitemap and the 90 articles in place.

## Blog
- The articles live in `data/blog.json` (title, date, excerpt, body). The server renders them as real pages at the **same URLs as the WordPress blog**:
  `/blog/`, `/blog/page/2/` ... and `/<article-slug>/`, with their own title, meta description, canonical link and the GA4 tag.
- To add or edit an article, edit `data/blog.json` and restart. Body format: `## heading`, `#### sub-heading`, `* bullet`, `**bold**`, `[text](https://...)`.
- The article text is copied word for word from cheapbacklinks.blog. Some articles contain the WhatsApp number as link text,
  as on the live site. Tell us if you want those changed to a plain "WhatsApp" link.
