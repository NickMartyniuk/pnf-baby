# pnfbaby.com

The website at https://pnfbaby.com. It runs as a Cloudflare Worker: `public/` holds the pages, and `src/worker.js` picks and counts the A, B and C homepages.

The older pages at the root of this repository are the ones at nickmartyniuk.github.io/pnf-baby. The app links to them, so they stay.

## Run it locally

```
cd site
npm install
npm run dev
```

Preview the homepages with `/?v=a`, `/?v=b` and `/?v=c`. The totals are at `/ab-stats`.
