import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AVATAR_MAX_BYTES, acceptAvatar, avatarDataUrl } from './azure-person.js';

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const gif = Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
const webp = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);

test('the kind of the picture is read from its bytes: png, jpeg, gif, webp', () => {
  assert.equal(acceptAvatar(png)?.type, 'image/png');
  assert.equal(acceptAvatar(jpeg)?.type, 'image/jpeg');
  assert.equal(acceptAvatar(gif)?.type, 'image/gif');
  assert.equal(acceptAvatar(webp)?.type, 'image/webp');
});

test('svg, html, text, an empty body and a RIFF that is not webp are not pictures', () => {
  const text = (s: string) => new TextEncoder().encode(s);
  for (const raw of [text('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), text('<html></html>'), text('hello'), new Uint8Array(), Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x41, 0x56, 0x45])]) {
    assert.equal(acceptAvatar(raw), null);
  }
});

test('a picture over the limit is refused, one at the limit is kept', () => {
  const sized = (n: number) => Uint8Array.from({ length: n }, (_, i) => png[i] ?? 0);
  assert.ok(acceptAvatar(sized(AVATAR_MAX_BYTES)));
  assert.equal(acceptAvatar(sized(AVATAR_MAX_BYTES + 1)), null);
});

test('the data URL carries the kind and the base64 of the bytes', () => {
  const image = acceptAvatar(png);
  assert.ok(image);
  assert.equal(avatarDataUrl(image), `data:image/png;base64,${Buffer.from(png).toString('base64')}`);
});
