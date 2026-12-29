# Stansky Construction

The website for Stansky Construction, Jack Stansky's remodeling and carpentry company in Winston-Salem, NC. Designed and built by Darrough West.

It replaces a GoDaddy builder site that had three pages, no phone number, and a 4.8 second load. The new site is static, loads in about 1.5 seconds on a throttled mobile connection, scores 100 on Lighthouse accessibility, and gives Jack an editor he can use from his phone.

| | |
|---|---|
| Preview site | https://stansky.netlify.app |
| Editor (Sanity Studio) | https://stansky.sanity.studio |
| Production domain | stanskyconstruction.com (still on GoDaddy until launch) |
| Repo | https://github.com/darroughw/stansky |

## For Jack: editing the site

Sign in at **stansky.sanity.studio**. Everything on the site that changes lives there:

- **Projects:** add a job with a few photos and a short story. Turn on "Show on the home page" for the best ones.
- **Questions & answers:** replace anything in [brackets] with your real answer, turn off "Placeholder answer", and publish.
- **Reviews:** copy reviews word for word from Google, Angi or HomeAdvisor. Add as many as you like: the home page shows the newest 4 and links to a Reviews page with all of them.
- **Services:** "Page heading" is the big title on the service's own page; "Short name" (e.g. "Remodeling") is what the Services page, menus and cards show. To break up long text, click **+** in "Page text" and choose **Photo**; it always fills the width of the text.
- **Business info:** phone, email, towns, license and profile links. This shows on every page and is what Google reads. Its **About page** tab holds the photo of you shown beside your bio.

Nothing goes live until you click **Publish**. After that the site rebuilds itself and the change is up in a minute or two. Every edit has a history, so anything can be undone.

## How it works

1. Content is edited in **Sanity** (project `983tg09r`, dataset `production`).
2. Publishing fires a Sanity webhook at a **Netlify** build hook.
3. Netlify builds the **Astro** site in `web/`, pulling content and photos from Sanity.
4. Astro writes plain HTML with no client-side JavaScript, apart from the analytics below once they're switched on. Photos are resized and converted to AVIF and WebP at build time.

Pushing to `main` also deploys.

## Running it locally

Node 22 or newer.

```sh
cd web
npm install
npm run dev        # site at http://localhost:4321
npm run build      # production build in web/dist
npx astro check    # type check
npm test           # unit tests (Vitest)
npm run test:a11y  # WCAG 2.1 AA check of every built page in Chrome; run after a build

cd ../studio
npm install
npm run dev        # editor at http://localhost:3333
npx sanity deploy  # publish editor changes to stansky.sanity.studio
```

The site reads published content from Sanity, so local builds need a network connection but no keys.

## Project layout

```text
web/                        the website (Astro 7 + TypeScript)
  src/content.config.ts     loads Sanity into Astro content collections
  src/data/business.ts      name, phone, service area from Sanity's Business info
  src/lib/schema.ts         structured data for Google (GeneralContractor, Service, FAQPage)
  src/lib/og.ts             branded 1200x630 share card for every page
  src/pages/                pages, plus /llms.txt, /robots.txt and /og/*.jpg
  src/assets/               logo art, fonts and the two photos the layout uses directly
  scripts/make-icons.mjs    regenerates the favicon, touch icon and logo.png
studio/                     the editor (Sanity Studio)
  schemaTypes/              the editing forms, written for Jack
  scripts/                  one-time content import and the placeholder FAQ answers
netlify.toml                build settings, caching and security headers
clientAssets/               Jack's original photos and logo files (not in git)
```

## Analytics and ad tracking

Off until an ID is set in Netlify (**Site configuration > Environment variables**), then live on the next production deploy. Deploy previews and local builds never load trackers. The privacy policy at `/privacy/` names whichever trackers have an ID set, so it updates itself when one is switched on.

| Variable | What it turns on |
|---|---|
| `PUBLIC_POSTHOG_KEY` | PostHog: visitors, funnels, session replay (project API key, `phc_...`) |
| `PUBLIC_POSTHOG_HOST` | Only if the PostHog project is in the EU: `https://eu.i.posthog.com` |
| `PUBLIC_META_PIXEL_ID` | Meta (Facebook/Instagram) pixel |
| `PUBLIC_NEXTDOOR_PIXEL_ID` | Nextdoor pixel |
| `PUBLIC_GOOGLE_ADS_ID` | Google Ads tag (`AW-...`) |
| `PUBLIC_GOOGLE_ADS_LEAD_LABEL` | Google Ads conversion label for an estimate request |
| `PUBLIC_GOOGLE_ADS_CALL_LABEL` | Google Ads conversion label for a phone tap |

Events (`web/src/lib/track.ts`), sent to every tracker that's on:

| Event | PostHog | Meta | Nextdoor | Google Ads |
|---|---|---|---|---|
| Page view | `$pageview` | `PageView` | `PAGE_VIEW` | page view |
| First touch on the estimate form | `estimate_form_started` | | | |
| Estimate request sent | `estimate_submitted` | `Lead` | `LEAD` | lead conversion |
| Phone number tapped | `phone_clicked` | `Contact` | | call conversion |
| Email tapped | `email_clicked` | `Contact` | | |

The PostHog funnel to build is **`$pageview` → `$pageview` on `/contact/` → `estimate_form_started` → `estimate_submitted`**, broken down by `utm_source` or `utm_campaign`. No name, email, phone or message is ever sent to a tracker.

Every estimate request also carries a **`lead_source`** field, such as `facebook / paid, campaign: kitchens-fall, ad: video1, landed on /services/`, so Jack can see in the email which ad or site sent it. Tag every ad link with `utm_source`, `utm_medium=paid`, `utm_campaign` and `utm_content`.

## Estimate request emails

The estimate form on `/contact/` is a Netlify Form. Every request is stored under Netlify → Forms → estimate, spam included.

`web/netlify/functions/submission-created.mjs` runs after each request that passes Netlify's spam filter and sends two emails through [Resend](https://resend.com) from `estimates@stanskyconstruction.com`:

1. **To Jack:** name, phone, what they need done, which ad or site sent them, and their photos attached. Replying goes straight to the visitor when they left an email. If Resend can't fetch the photos, the email goes out without them and says so.
2. **To the visitor** (only if they left an email): a short confirmation with Jack's phone number.

The inbox and phone come from **Business info** in Sanity.

Netlify environment variables:

| Variable | |
|---|---|
| `RESEND_API_KEY` | Required. A Resend API key with sending access for stanskyconstruction.com. |
| `NOTIFY_EMAIL` | Optional. Send requests somewhere other than the Business info email. |
| `FROM_EMAIL` | Optional. Default `Stansky Construction <estimates@stanskyconstruction.com>`. |
| `SEND_CONFIRMATION` | Optional. `false` turns off the visitor's confirmation. |

Resend only sends from a domain it has verified: add stanskyconstruction.com in Resend and put its DNS records in GoDaddy (the domain's DNS host). Function logs are under Netlify → Logs → Functions.

## Decisions worth knowing

- **No invented facts.** Prices, timelines, license details and reviews come from Jack. Anything missing is hidden on the site, listed as a warning at build time, or marked as a placeholder.
- **Placeholders can't ship by accident.** FAQ answers flagged "Placeholder" are labeled on the site, left out of Google's FAQ data and `llms.txt`, and hidden entirely once the site launches.
- **Hidden from search until launch.** Every page is `noindex` until `SITE_LIVE=true` is set in Netlify. That keeps the netlify.app copy from competing with the live GoDaddy site.
- **Photos keep their privacy.** GPS and camera data were stripped from the original uploads so client addresses don't leak.
- **Netlify over Vercel.** Netlify's free plan allows a commercial site and handles the contact form, so Jack has nothing to pay for.

## Launch checklist

- [ ] Jack reviews the preview site and confirms the copy
- [ ] Business info filled in: phone, email, license number, insurance, profile links
- [ ] FAQ answers confirmed and placeholders turned off
- [ ] A neighborhood or town on each project
- [ ] Netlify: **Enable form detection**, redeploy, send a test request
- [ ] Resend: stanskyconstruction.com verified (DNS records in GoDaddy), `RESEND_API_KEY` set in Netlify, a test request arrives in Jack's inbox
- [ ] Jack invited to Sanity as an Editor
- [ ] Domain added in Netlify and DNS updated at GoDaddy
- [ ] `SITE_LIVE=true` set in Netlify, then redeploy
- [ ] Before running ads: tracker IDs set in Netlify, Jack reads `/privacy/` and confirms it, and a test lead checked in each ad platform's events tool
- [ ] Google Business Profile claimed and matching the site's name, phone and service area

## Credits

Logo and truck illustration: Stansky Construction. Type: [Archivo](https://fonts.google.com/specimen/Archivo) by Omnibus-Type, under the SIL Open Font License (`web/src/assets/fonts/OFL.txt`).
