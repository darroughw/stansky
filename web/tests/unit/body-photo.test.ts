import { describe, expect, it } from 'vitest';
import { bodyPhotoHtml, portableTextToHtml } from '../../src/lib/sanity';

const photo = { _type: 'photo', _key: 'p1', asset: { _ref: 'image-abc123-3000x2000-jpg' }, alt: 'Finished deck with "cable" rails' };

describe('photos in page text', () => {
  it('renders a responsive, lazy image with its alt text and real proportions', () => {
    const html = bodyPhotoHtml(photo);
    expect(html).toContain('<figure class="body-photo">');
    expect(html).toContain('alt="Finished deck with &quot;cable&quot; rails"');
    expect(html).toContain('width="2000" height="1333"');
    expect(html).toContain('loading="lazy"');
    expect(html).toMatch(/srcset="[^"]*480w[^"]*2000w"/);
    expect(html).toContain('auto=format');
  });

  it('accounts for the crop Jack set in the editor', () => {
    const html = bodyPhotoHtml({ ...photo, crop: { top: 0, bottom: 0.5, left: 0, right: 0 } });
    expect(html).toContain('width="2000" height="667"');
  });

  it('is placed between paragraphs', () => {
    const html = portableTextToHtml([
      { _type: 'block', _key: 'a', style: 'normal', children: [{ _type: 'span', _key: 's', text: 'Before', marks: [] }], markDefs: [] },
      photo,
      { _type: 'block', _key: 'b', style: 'normal', children: [{ _type: 'span', _key: 't', text: 'After', marks: [] }], markDefs: [] },
    ]);
    expect(html).toMatch(/<p>Before<\/p><figure class="body-photo">.*<\/figure><p>After<\/p>/);
  });

  it('skips a photo with no uploaded file', () => {
    expect(bodyPhotoHtml({ alt: 'x' })).toBe('');
  });
});
