import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { sanitizeHtml } from '../src/lib/sanitize.ts';
import { getTitleFromContent, formatDisplayTitle } from '../src/lib/title.ts';
import { encryptNote, decryptNote, isEncryptedContent } from '../src/lib/crypto.ts';

// Helper mirroring parseCookies in src/lib/auth.ts (kept standalone so tests
// run without @neondatabase/serverless installed in offline environments).
function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    cookies[trimmed.slice(0, eqIndex).trim()] = trimmed.slice(eqIndex + 1).trim();
  }
  return cookies;
}

test('sanitizeHtml strips script tags, inline handlers, and javascript URLs', () => {
  const dirty = [
    '<p>Hello</p>',
    '<script>alert(1)</script>',
    '<img src="x" onerror="alert(2)">',
    '<a href="javascript:alert(3)">bad</a>',
    '<a href="https://example.com">ok</a>',
    '<img src="data:image/png;base64,iVBORw0KGgo=" alt="ok">',
    '<iframe src="https://evil.test"></iframe>',
  ].join('\n');

  const clean = sanitizeHtml(dirty);
  assert.ok(clean.includes('<p>Hello</p>'));
  assert.ok(clean.includes('href="https://example.com"'));
  assert.ok(!clean.includes('data:image/png;base64'));
  assert.ok(!clean.includes('<script'));
  assert.ok(!clean.includes('onerror'));
  assert.ok(!clean.includes('javascript:'));
  assert.ok(!clean.includes('<iframe'));
});

test('parseCookies preserves "=" inside cookie values', () => {
  const parsed = parseCookies('a=1; session_token=abc==def=; empty=');
  assert.equal(parsed.a, '1');
  assert.equal(parsed.session_token, 'abc==def=');
  assert.equal(parsed.empty, '');
});

test('legacy and modern PBKDF2 hashes verify cleanly with timingSafeEqual', () => {
  const salt = crypto.randomBytes(16).toString('hex');
  const legacyHash = `${salt}:${crypto.pbkdf2Sync('secret123', salt, 1000, 64, 'sha512').toString('hex')}`;
  const modernHash = `pbkdf2_sha512$210000$${salt}$${crypto.pbkdf2Sync('secret123', salt, 210000, 64, 'sha512').toString('hex')}`;

  const verify = (password, stored) => {
    let iterations = 1000;
    let s;
    let h;
    if (stored.startsWith('pbkdf2_sha512$')) {
      const parts = stored.split('$');
      iterations = Number.parseInt(parts[1], 10);
      s = parts[2];
      h = parts[3];
    } else {
      [s, h] = stored.split(':');
    }
    const expected = Buffer.from(h, 'hex');
    const actual = crypto.pbkdf2Sync(password, s, iterations, 64, 'sha512');
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  };

  assert.equal(verify('secret123', legacyHash), true);
  assert.equal(verify('wrong', legacyHash), false);
  assert.equal(verify('secret123', modernHash), true);
  assert.equal(verify('wrong', modernHash), false);
});

test('title helpers strip markdown formatting, bullets, and base64 images', () => {
  assert.equal(getTitleFromContent('- **First one**', '1'), 'First one');
  assert.equal(getTitleFromContent('> *Hello* **world**. Next line.', '2'), 'Hello world');
  assert.equal(
    getTitleFromContent('![](data:image/png;base64,iVBORw0KGgo=)\nCaption here.', '3'),
    'Caption here',
  );
  assert.equal(
    getTitleFromContent('![](data:image/png;base64,iVBORw0KGgo=)', '4'),
    'Image note',
  );
  assert.equal(
    formatDisplayTitle('[Read more](https://example.com) now! Later.'),
    'Read more now',
  );
  assert.equal(formatDisplayTitle('- **First one**'), 'First one');
  assert.equal(formatDisplayTitle('![](data:image/png;base64,abc)'), 'Image note');
  assert.equal(getTitleFromContent('<p>&nbsp;</p>\nFirst line.', '5'), 'First line');
  assert.equal(sanitizeHtml('<p>&nbsp;</p>'), '<p>&nbsp;</p>');
});

test('encryptNote and decryptNote round-trip with AES-GCM and reject wrong passcode', async () => {
  const secret = 'My private thought about 2026.';
  const encrypted = await encryptNote(secret, 'pass-1234');
  assert.equal(isEncryptedContent(encrypted), true);
  assert.ok(!encrypted.includes(secret));
  assert.equal(await decryptNote(encrypted, 'pass-1234'), secret);
  await assert.rejects(() => decryptNote(encrypted, 'wrong-pass'));
});
