// Sanity access for the build. The dataset is public, so no token is needed;
// only published documents are read (drafts like unanswered FAQs never reach the site).
import { createClient } from '@sanity/client';
import { createImageUrlBuilder } from '@sanity/image-url';
import { toHTML } from '@portabletext/to-html';

export const sanity = createClient({
  projectId: '983tg09r',
  dataset: 'production',
  apiVersion: '2025-01-01',
  useCdn: false, // builds always read the latest published content
  perspective: 'published',
});

const builder = createImageUrlBuilder(sanity);

/** GROQ projection for a `photo` field. */
export const PHOTO = `{alt, crop, hotspot, asset->{_id, metadata{dimensions{width, height}}}}`;

type SanityPhoto = {
  alt: string;
  crop?: { top: number; bottom: number; left: number; right: number };
  hotspot?: { x: number; y: number };
  asset: { _id: string; metadata: { dimensions: { width: number; height: number } } };
};

export type Photo = { src: string; width: number; height: number; alt: string; position: string };

/**
 * Turns a Sanity photo into a remote source Astro's image pipeline can optimize
 * (it downloads it at build time and emits AVIF/WebP like a local image).
 * Jack's crop is applied in the URL; his hotspot becomes the CSS object-position.
 */
export function toPhoto(p: SanityPhoto | null | undefined): Photo | undefined {
  if (!p?.asset) return undefined;
  const { width: w, height: h } = p.asset.metadata.dimensions;
  const c = p.crop ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const cw = Math.round(w * (1 - c.left - c.right));
  const ch = Math.round(h * (1 - c.top - c.bottom));
  const scale = Math.min(1, 2400 / Math.max(cw, ch));
  const width = Math.round(cw * scale);
  const height = Math.round(ch * scale);
  const src = builder
    .image({ asset: { _ref: p.asset._id }, crop: p.crop, hotspot: p.hotspot })
    .width(width)
    .height(height)
    .quality(90)
    .url();
  const position = p.hotspot ? `${Math.round(p.hotspot.x * 100)}% ${Math.round(p.hotspot.y * 100)}%` : '50% 50%';
  return { src, width, height, alt: p.alt, position };
}

const escAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

type BodyPhoto = {
  asset?: { _ref?: string };
  crop?: { top: number; bottom: number; left: number; right: number };
  hotspot?: { x: number; y: number };
  alt?: string;
};

/**
 * A photo placed between paragraphs of page text. Served straight from Sanity's image CDN
 * (this HTML is written before Astro's image pipeline runs) in the best format the browser
 * takes, at a few widths so phones don't download desktop-sized files. The size comes from
 * the asset id ("image-<hash>-2000x1500-jpg"), so the page doesn't jump as it loads.
 */
export function bodyPhotoHtml(value: BodyPhoto) {
  const ref = value.asset?._ref ?? '';
  const size = ref.match(/-(\d+)x(\d+)-/);
  if (!size) return '';
  const c = value.crop ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const width = Math.round(Number(size[1]) * (1 - c.left - c.right));
  const height = Math.round(Number(size[2]) * (1 - c.top - c.bottom));
  const url = (w: number) =>
    builder.image({ asset: { _ref: ref }, crop: value.crop, hotspot: value.hotspot }).width(w).fit('max').auto('format').quality(80).url();
  const widths = [480, 800, 1200, 1600].filter((w) => w < width).concat(Math.min(width, 2000));
  const largest = widths[widths.length - 1];
  return `<figure class="body-photo"><img src="${escAttr(url(Math.min(1200, largest)))}" srcset="${widths
    .map((w) => `${escAttr(url(w))} ${w}w`)
    .join(', ')}" sizes="(min-width: 48rem) 40rem, 100vw" width="${largest}" height="${Math.round((largest * height) / width)}" alt="${escAttr(
    value.alt ?? '',
  )}" loading="lazy" decoding="async"></figure>`;
}

export const portableTextToHtml = (body: unknown) =>
  body
    ? toHTML(body as any, {
        components: {
          types: {
            photo: ({ value }) => bodyPhotoHtml(value),
          },
          marks: {
            link: ({ children, value }) => {
              const href = String(value?.href ?? '');
              const external = /^https?:\/\//.test(href) && !href.includes('stanskyconstruction.com');
              return `<a href="${href.replace(/"/g, '&quot;')}"${external ? ' rel="noopener"' : ''}>${children}</a>`;
            },
          },
        },
      })
    : '';
