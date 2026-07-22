import * as crypto from 'crypto';
import { WebhooksService } from './webhooks.service';

describe('WebhooksService.sign', () => {
  const secret = 'top-secret';
  const body = JSON.stringify({ event: 'content.published', id: '123' });

  it('produces a sha256= prefixed HMAC', () => {
    const sig = WebhooksService.sign(secret, body);
    expect(sig.startsWith('sha256=')).toBe(true);
  });

  it('matches an independently computed HMAC', () => {
    const expected =
      'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');
    expect(WebhooksService.sign(secret, body)).toBe(expected);
  });

  it('is deterministic for the same input', () => {
    expect(WebhooksService.sign(secret, body)).toBe(WebhooksService.sign(secret, body));
  });

  it('changes when the body changes', () => {
    expect(WebhooksService.sign(secret, body)).not.toBe(
      WebhooksService.sign(secret, body + ' '),
    );
  });

  it('changes when the secret changes', () => {
    expect(WebhooksService.sign(secret, body)).not.toBe(
      WebhooksService.sign('other-secret', body),
    );
  });
});
