# Sitemap Submission Guide

The sitemap is ready at:
- https://www.shield-assurance.com/sitemap.xml

## Google Search Console
1. Open: https://search.google.com/search-console
2. Select property: `https://www.shield-assurance.com/`
3. Go to `Sitemaps`
4. Submit: `https://www.shield-assurance.com/sitemap.xml`

Direct page after login:
- https://search.google.com/search-console/sitemaps?resource_id=https://www.shield-assurance.com/

## Bing Webmaster Tools
1. Open: https://www.bing.com/webmasters
2. Select property: `https://www.shield-assurance.com/`
3. Go to `Sitemaps`
4. Submit: `https://www.shield-assurance.com/sitemap.xml`

Direct page after login:
- https://www.bing.com/webmasters/sitemaps

## Notes
- Legacy sitemap ping endpoints now return deprecation errors (`404` for Google, `410` for Bing).
- Manual submission through Search Console and Bing Webmaster Tools is the reliable method.
- Re-submit sitemap after major URL additions.

## Shared dashboard analytics

1. Run [analytics-schema.sql](./analytics-schema.sql) in the Supabase SQL Editor after the existing [base schema](./supabase-schema.sql). It creates the event collector and admin-only aggregated reporting function; no new API keys are needed. Then run [lead-report-schema.sql](./lead-report-schema.sql) (after the account-access schema) so Overview can show real lead totals.
2. Deploy [app.js](./app.js), [backend.js](./backend.js), and the [admin dashboard](./admin/). Public pages already load the shared scripts. Purge any deployment/CDN cache so public pages receive the updated collector.
3. Visit a public page, accept analytics, navigate, and start a coverage request. Sign in as an active admin, open Overview, and refresh. Check the browser console if collection fails. Missing schema or permission failures are shown explicitly rather than replaced with browser-only counters.
4. Schedule the retention statement at the end of the analytics schema as a daily Supabase Cron job. The intended raw-event retention is 180 days; the report supports 7, 28, or 90 days with an equally sized prior comparison.

Reports are site-wide, UTC-based, and consent-limited. Visitor IDs represent browsers; sessions expire after 30 minutes of inactivity. Attribution is fixed at session entry (UTM source/medium/campaign, search click markers, or external referrer hostname); raw query strings, click IDs, contact fields, and IP addresses are not sent to event storage. Use non-personal campaign names. Heartbeats measure visible-page time, not guaranteed active attention. Regions are approximate and may be unknown.

The Overview "Leads received" card, chart, daily table, and lead-source list count every row in the CRM `leads` table (by UTC received date) through `get_lead_report`, which returns aggregate counts only and requires `analytics.view`. Everything else on Overview is consent-limited analytics: visitors who decline analytics still create leads but are not in the traffic or funnel numbers. "Tracked success confirmations" are wired to the manual personal/business review and coverage landing-page flows; generic HTML submit attempts are not treated as confirmed requests. The cross-origin EZLynx embed cannot expose its internal activity or completed quotes without a provider integration. Tracked completion requires a consented request start and success in the same tab-scoped session and reporting period; with no tracked starts it shows "No tracked starts" rather than 0%. The funnel card states when tracking began and how many all-time leads arrived after it. Top breakdowns are limited to ten rows; percentage bars use all period page views (or all coverage selections), not just the displayed rows. Daily unique visitors must not be summed to calculate period unique visitors.

Search impressions, search queries, rankings, ad impressions, and spend require authorized Search Console/ad-platform data connections; browser tracking cannot provide those measurements. Existing browser-only history cannot be reconstructed as site-wide history.

For local use, serve the repository and open `/admin/`. Sign in with an active admin account to read the real shared Supabase report. The dashboard has no generated-data mode or authentication bypass. An empty reporting period shows zero activity; connection and permission errors are displayed explicitly.

## Lead workspace

The Leads tab reads shared Supabase lead records in pages of 25, with exact server-side totals and stable newest-first ordering. Search, coverage, source and UTC date filters apply to the list and status cards; the selected status only narrows the list. Coverage and source are exact stored-value filters. CSV export downloads the current filtered page or the individual request opened in the detail drawer. Status updates, pipeline pushes and carrier routing remain available in that drawer.

Browser-local queued submissions and incomplete-form snapshots are not counted as shared leads. Reach and conversion measurements remain in Overview. No additional database migration is required for this workspace; the existing lead table and admin access policies apply.

## Content workspaces

Article Studio shows shared Draft, In Review, Published, and Archived queues with server-side search and pagination. Status cards count all records accessible to the signed-in user, independent of the current search. Authors retain their existing draft/review permissions; publishing, assignments, revision drafts, cover uploads, autosave, and browser recovery continue through the existing editor. Count and list failures are shown explicitly; use Refresh to retry.

Resources shows the shared link catalog with title/description/link search, type and visibility filters, and published/hidden totals. Add resource or Edit opens a separate form with an unsaved card preview. Saving updates the existing shared resource record; hiding a resource removes it from the public listing without deleting it. Open link checks the saved destination, not its availability or health. Published articles are listed on the public Resources page automatically and are managed separately in Article Studio. No new database migration is needed for either workspace.

## Website Editor and Agency Settings

Website Editor retains separate unpublished page-copy drafts in the current tab while changing pages or reloading the preview. The change indicator counts the selected page and identifies drafts on other pages. Publish applies only to the selected page; Discard page draft clears only that page after confirmation. Returning a field to its original value removes its pending change. Drafts are not stored across a dashboard reload; the browser warns before leaving with unpublished changes.

Use section expansion, copy search, and Show in preview to locate text. Desktop and Mobile adjust the preview width; actual small screens constrain both to the available space. The Edit / Navigate toggle controls preview clicks: Edit opens content options with blue hover outlines; Navigate follows internal links, updates the selected page, and allows menus and FAQs to expand normally, without opening edit options. Query parameters and anchors are retained, and page drafts remain available when navigating away and back. External/contact/admin links, action buttons, and form submissions are blocked with an explanation; use Open Page for the full website. The editor becomes available when the page DOM is ready, without waiting for third-party quote embeds; failed preview loads display a retry message.

Website Editor opens on Home, not the shared-chrome-only scope. Click text, an image, or a link in the preview to open its edit options. Text and accessibility labels, image URLs/alt text, and link destinations can be applied to a private page draft; Close or Escape cancels the options without applying them. Image changes use a URL or site asset path, not an upload. Link/image destinations are validated before application. Changing an image overrides responsive sources so the replacement is visible on mobile and desktop. Publish page changes uses the existing shared storage and public renderer; deployment of the updated public script is required for new image/link overrides.

Click a collapsed FAQ heading or mobile-menu button and use Expand/Show menu in preview to reveal its contents, then click the content to edit it. Revealing a section changes only the preview state, not the published draft.

Clicking the header or footer selects the shared scope automatically; clicking body content returns to that page's scope. Both drafts remain available across selection changes. Agency contact/social fields, public agent profiles, legal documents, article records, resource records, and service-to-article destinations remain managed in their existing workspaces. Clicking managed content offers its workspace instead of a competing website override. Layout, generated icons, user-entered form answers, and cross-origin provider embeds are not editable page content.

### Legal PDF updates

Agency Settings > Legal documents accepts text-based PDFs up to 10 MB and 100 pages. PDF.js (loaded on demand from a pinned CDN version) extracts text locally; documents are not submitted to a conversion service. Scanned/image-only pages are rejected, including mixed PDFs, to avoid silently omitting legal text. The importer produces editable HTML paragraphs, headings, and bullet lists, not an embedded PDF. Extraction can change reading order, paragraph boundaries, or list structure: compare every section with the original, edit the body as necessary, set the title/revision dates, and confirm review before publishing. Fonts, inline styles, classes, and arbitrary markup are stripped. Admin preview and the public Terms/Privacy routes use the same renderer and the actual legal page stylesheet, preserving the site's format rather than the PDF's appearance.

Source PDFs stay on the admin's device and are never uploaded. Publishing saves only the formatted content through the existing legal document table, so no Storage bucket or migration is needed. Visitors can use **Print / Save PDF** on either legal page and choose their browser's Save as PDF destination. A shared print stylesheet removes site navigation, cookie banners, controls, decorative backgrounds, borders, and shadows, while preserving the policy title, dates, text, lists, and headings. This produces a clean copy of the current published policy rather than an outdated original attachment. Browser print headers/footers can be disabled in the print dialog. The optional external PDF URL remains available for previously hosted attachments; importing a replacement clears that link to avoid publishing a stale PDF. No OCR is included.

### Integrations and Team

Integrations shows saved webhook/route counts and whether the private CRM key is configured; it does not claim endpoint health or delivery success. Integration and routing forms have independent drafts, discard actions, validated HTTP(S) destinations, serialized same-tab saves, and unload protection. Saving routes does not overwrite credentials or webhook settings. Webhook URLs remain public runtime configuration, so do not embed secrets in them. A private-key save and runtime endpoint save are separate database operations; partial failures are reported explicitly and require retrying.

Team is owner-only. One protected owner has unrestricted access; other accounts receive a descriptive, editable role title and explicitly selected workspace/action permissions. A title never grants access. New invitations default to no grants; Writer, Editor, Content publisher, Lead manager, Analyst, and Website manager are optional starting presets, not privileged roles. The owner cannot be deactivated or demoted through Team. Existing active writers retain draft editing/submission access during migration.

#### Account-access rollout

1. Apply the base schema and analytics schema first, then run [account-access-schema.sql](./account-access-schema.sql) in the Supabase SQL Editor. The account migration is transactional and repeatable; it refuses to choose an owner unless exactly one active legacy admin exists. Run it last whenever reapplying the base schema. It adds granular RLS and workflow checks, lifecycle reporting, protected access updates, an owner-only audit, and a service-only hashed email/IP rate limiter.
2. Deploy the updated admin, backend, [access-control.js](./access-control.js), [account email handler](./lib/account-email.js), [email transport](./lib/email.js), and both account APIs together after the migration. Credentials remain server-only: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`), `RESEND_API_KEY`, `RESEND_FROM_EMAIL` (an address or `Name <address>` on a verified Resend domain), and `RESEND_REPLY_TO`. Set these on the website's Vercel project separately from the CRM and redeploy after changes. `RESEND_SENDING_ENABLED=false` explicitly disables sending. Disable click tracking on the sender domain so one-time authentication links are not rewritten.
3. Invite an approved test recipient from Team, select grants, and open the new email. Verify password creation, a refresh before completion, sign-in, and allowed/denied workspaces. Test Forgot password and an expired or reused link separately. Do not copy one-time link tokens into logs. A static local server cannot execute the account APIs; use a Vercel deployment or `vercel dev` for email testing.
4. Confirm the lifecycle report distinguishes account creation, email confirmation, configured password, first dashboard entry, last auth sign-in, and last dashboard activity. Password timestamps come from auth password-hash changes, never client claims; historic configured passwords may have no timestamp. Activity collection failures appear in the console header. Access is rechecked on focus and every 45 seconds; server permission checks apply immediately.

Invites, setup resends, and resets generate Supabase one-time tokens but deliver them using Resend instead of Supabase's default mail service. The callback is always `https://www.shield-assurance.com/admin/`, never an origin supplied by the caller. It opens Create your password or Set a new password and retains unfinished setup across a refresh in the same tab, bound to that user. Public recovery neither creates unknown accounts nor confirms membership. Requests are limited to three per email and ten per IP per hour. Used/expired links show a fresh-link instruction. Email audit states mean requested, provider accepted, or failed; accepted is not proof of inbox delivery. The Resend message ID is stored with acceptance. Check Resend activity/bounces/spam for delivery investigations. An accepted email with an audit failure explicitly warns against immediate retry. If sending fails after creation, refresh Team and use Resend setup rather than inviting the address again.

Lead alerts, customer confirmations, saved-request resume links, and article notifications use the same Resend transport. `EMAIL_NOTIFICATION_TO` overrides the agency alert recipient (otherwise `RESEND_REPLY_TO`, then the agency address). Optional branding settings are `EMAIL_FROM_NAME`, `EMAIL_OFFICE_PHONE`, `EMAIL_POSTAL_ADDRESS`, `EMAIL_SENDER_CATEGORY`, and `SITE_URL`; existing agency defaults remain. The website does not handle CRM reply-sync webhooks; those remain on the CRM project.

Supabase Authentication > URL Configuration should still set Site URL to `https://www.shield-assurance.com/admin/` and allow both `https://www.shield-assurance.com/admin/` and `https://shield-assurance.com/admin/` as exact Redirect URLs. Keep the dashboard's legacy Invite user template acceptance link as `{{ .ConfirmationURL }}`. Old emails may retain old destinations; request a fresh setup/reset email from Team after rollout.

Viewing lead records necessarily allows reading/copying those records; the separate Export grant controls the CSV action, not an impossible prohibition on copying visible data. Integration-view access includes private integration configuration, so grant it deliberately. Article review can assign existing content without granting draft editing. Publishing a reviewed draft without Edit publishes the saved version only. Public website data remains public; permissions govern administrative workspaces and writes, not access to published site content.

Agency Settings separates Contact & social, Public profiles, and Legal documents. Each form publishes independently to existing shared storage and has separate grants. Company links can be cleared to hide them. Public profiles do not grant Team dashboard access. Legal document switching asks before discarding edits. Profile removals require confirmation. Company, profile, and page-copy writes are serialized within the tab and read the latest shared content before merging their own changes; local cached content is updated only after the remote save succeeds. This is not a cross-user database conflict lock. The account-access migration separately enforces agency and page changes inside the shared content payload.
