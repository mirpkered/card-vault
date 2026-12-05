import test from 'node:test';
import assert from 'node:assert/strict';
import { NUMBERED_OPUS_SET_NAMES, numberedOpusSetForStarterNumber, parseOfficialStarterPage } from './fftcg-starter-utils.mjs';

test('maps a printed Starter number prefix to its numbered Opus set', () => {
  assert.equal(numberedOpusSetForStarterNumber('17-131S'), "Rebellion's Call");
  assert.equal(numberedOpusSetForStarterNumber('21-134S'), 'Beyond Destiny');
  assert.equal(numberedOpusSetForStarterNumber('27-129S'), 'Journey of Discovery');
  assert.equal(numberedOpusSetForStarterNumber('30-130S'), 'Memories of Life');
  assert.equal(numberedOpusSetForStarterNumber('PR-092'), null);
  assert.equal(numberedOpusSetForStarterNumber('Re-017C/10-132S'), null);
  assert.equal(numberedOpusSetForStarterNumber('31-001S'), null);
  assert.equal(numberedOpusSetForStarterNumber('31-001S', [...NUMBERED_OPUS_SET_NAMES, 'Opus XXXI', 'Boss Deck Chaos']), 'Opus XXXI');
});

test('reads official English names, original image links and full-art files from source pages', () => {
  const sourceUrl = 'https://www.square-enix-shop.com/jp/ff-tcg/products/starter.html';
  const html = `
    <li>Wuk Lamat [27-122S]
      <a href="../card/cimg/large/opus27/27-122S.png"><img src="../card/cimg/thumbnail/opus27/27-122S.png"></a>
    </li>
    <li>Zack [27-123S] / Zack
      <a href="../card/cimg/large/opus27/27-123S_FL.png"></a>
      <a href="../card/cimg/large/opus27/27-123S.png"></a>
    </li>`;
  const parsed = parseOfficialStarterPage(html, sourceUrl);
  assert.deepEqual(parsed.map((entry) => [entry.number, entry.name]), [['27-122S', 'Wuk Lamat'], ['27-123S', 'Zack']]);
  assert.deepEqual(parsed[0].imageUrls, ['https://www.square-enix-shop.com/jp/ff-tcg/card/cimg/large/opus27/27-122S.png']);
  assert.deepEqual(parsed[1].imageUrls, [
    'https://www.square-enix-shop.com/jp/ff-tcg/card/cimg/large/opus27/27-123S_FL.png',
    'https://www.square-enix-shop.com/jp/ff-tcg/card/cimg/large/opus27/27-123S.png',
  ]);
  assert.deepEqual(parsed[1].sourceUrls, [sourceUrl]);
});

test('does not treat unrelated hosts or thumbnails as verified card art', () => {
  const sourceUrl = 'https://www.square-enix-shop.com/jp/ff-tcg/products/starter.html';
  const html = `<li>Example [27-122S] <img src="https://example.com/27-122S.png"><img src="../card/cimg/thumbnail/opus27/27-122S.png"></li>`;
  assert.deepEqual(parseOfficialStarterPage(html, sourceUrl), []);
});
