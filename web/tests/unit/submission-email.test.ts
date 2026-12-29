import { afterEach, describe, expect, it, vi } from 'vitest';
import { confirmationEmail, handler, photosFrom, requestEmail } from '../../netlify/functions/submission-created.mjs';

const opts = { to: 'jack@example.com', from: 'Stansky Construction <estimates@stanskyconstruction.com>' };
const data = {
  name: 'Pat Doe',
  phone: '336-555-0100',
  email: 'pat@example.com',
  town: 'Clemmons',
  project: 'Kitchen remodeling',
  message: 'New cabinets <and> counters',
  lead_source: 'facebook / paid, campaign: Kitchens Fall, ad: Video 1, landed on /services/kitchen-remodeling/',
  photo_1: { url: 'https://files.example.com/a.jpg', filename: 'kitchen.jpg' },
  photo_2: { url: 'https://files.example.com/b.jpg' },
};

describe('estimate request email', () => {
  it('goes to Jack with the details, the ad it came from, and the photos attached', () => {
    const email = requestEmail(data, opts);
    expect(email.to).toEqual(['jack@example.com']);
    expect(email.reply_to).toBe('pat@example.com');
    expect(email.subject).toBe('New consultation request: Pat Doe (Clemmons)');
    expect(email.text).toContain('Came from: facebook / paid, campaign: Kitchens Fall');
    expect(email.text).toContain('Photos: 2 attached');
    expect(email.html).toContain('New cabinets &lt;and&gt; counters');
    expect(email.attachments).toEqual([
      { path: 'https://files.example.com/a.jpg', filename: 'kitchen.jpg' },
      { path: 'https://files.example.com/b.jpg', filename: 'photo-2.jpg' },
    ]);
  });

  it('has no reply-to or attachments when the visitor left no email or photos', () => {
    const email = requestEmail({ name: 'Sam', phone: '555', town: 'Advance', project: 'Decks' }, opts);
    expect(email.reply_to).toBeUndefined();
    expect(email.attachments).toBeUndefined();
    expect(email.text).toContain('(no message)');
  });

  it('only accepts https photo links', () => {
    expect(photosFrom({ photo_1: { url: 'javascript:alert(1)' }, photo_3: 'https://x.example/c.png' })).toEqual([
      { url: 'https://x.example/c.png', filename: 'photo-1.jpg' },
    ]);
  });
});

describe('confirmation email', () => {
  it('thanks the visitor by first name and replies go to Jack', () => {
    const email = confirmationEmail(data, { replyTo: 'jack@example.com', from: opts.from, phone: '(336) 399-5500' })!;
    expect(email.to).toEqual(['pat@example.com']);
    expect(email.reply_to).toBe('jack@example.com');
    expect(email.text).toContain('Thanks, Pat.');
    expect(email.text).toContain('(336) 399-5500');
  });

  it('is skipped without a valid email', () => {
    expect(confirmationEmail({ name: 'Sam', email: 'not-an-email' }, { replyTo: 'x', from: 'y', phone: 'z' })).toBeNull();
  });
});

describe('handler', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const event = (payload: unknown) => ({ body: JSON.stringify({ payload }) });

  it('ignores other forms', async () => {
    expect((await handler(event({ form_name: 'other', data }))).body).toBe('ignored');
  });

  it('retries without photos when sending with them fails', async () => {
    vi.stubEnv('RESEND_API_KEY', 're_test');
    vi.stubEnv('SEND_CONFIRMATION', 'false');
    const sent: Record<string, unknown>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: { body?: string }) => {
        if (url.includes('sanity')) return new Response(JSON.stringify({ result: { email: 'jack@example.com', phone: '1' } }));
        const body = JSON.parse(init!.body!);
        sent.push(body);
        return body.attachments ? new Response('bad attachment', { status: 422 }) : new Response('{"id":"1"}');
      }),
    );
    const res = await handler(event({ form_name: 'estimate', data }));
    expect(res.body).toBe('sent');
    expect(sent).toHaveLength(2);
    expect(sent[1].attachments).toBeUndefined();
    expect(sent[1].text).toContain("2 photo(s) couldn't be attached");
  });
});
