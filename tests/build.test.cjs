const assert = require('node:assert/strict');
const { readdirSync, readFileSync, statSync } = require('node:fs');
const { test } = require('node:test');
const { gzipSync } = require('node:zlib');

const files = readdirSync('build', { recursive: true });

test('the installed app has correctly sized PNG icons, including 192px and 512px', () => {
  const { icons } = JSON.parse(readFileSync('build/manifest.json', 'utf8'));
  for (const size of ['192x192', '512x512']) {
    assert.ok(icons.some(icon => icon.sizes === size), 'Missing icon ' + size);
  }
  for (const { src, sizes, type } of icons) {
    const png = readFileSync('build/' + src);
    assert.equal(type, 'image/png', src);
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', src);
    // The PNG header stores width and height in adjacent 32-bit fields.
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), sizes, src);
  }
});

test('compressed JavaScript and CSS stay within 80 KiB combined', () => {
  const scriptsAndStyles = files.filter(path => /\.(js|css)$/.test(path));
  const bytes = scriptsAndStyles.reduce((total, path) =>
    total + gzipSync(readFileSync('build/' + path)).length, 0);
  assert.ok(bytes <= 80 * 1024, 'Compressed scripts and styles total ' + bytes + ' bytes');
});

test('the static poster stays under 110 KiB and each clip under 250,000 bytes', () => {
  const posters = files.filter(path => path.endsWith('.webp'));
  assert.ok(posters.length > 0, 'Missing WebP poster');
  for (const path of files.filter(path => /\.(webp|webm|mp4)$/.test(path))) {
    const bytes = statSync('build/' + path).size;
    const limit = path.endsWith('.webp') ? 110 * 1024 : 250000;
    assert.ok(bytes > 0 && bytes <= limit, path + ' is ' + bytes + ' bytes, limit ' + limit);
  }
});
