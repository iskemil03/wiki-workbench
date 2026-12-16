# Wiki Workbench

A web toolbox for English Wikipedia editors, built for MIS325 (Building an Application with AI).

- **User & Admin Stats**: a user's edits by namespace and logged actions by type, for a chosen period and the equal-length period before it, side by side.
- **Title Grep**, **TemplateCount**, **Recent Changes Listener**, **Shared Source Finder**: in progress.

All data is read live from the public [MediaWiki Action API](https://www.mediawiki.org/wiki/API:Action_API). No login or database; recent searches are kept in the browser's local storage.

## Run locally

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

Built with Next.js, hosted on Vercel.
