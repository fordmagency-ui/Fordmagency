import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { optimizeImages, responsiveHtml, responsiveCss } from './build-images.mjs';

test('responsive WebP preserves resized pixels, original previews and logo layering', async t => {
    const root = mkdtempSync(join(tmpdir(), 'fordm-images-'));
    t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
    mkdirSync(join(root, 'images'), { recursive: true });
    const input = await sharp({
        create: { width: 1000, height: 700, channels: 3, background: '#F7913D' }
    }).composite([{ input: Buffer.from('<svg width="1000" height="700"><rect x="100" y="100" width="400" height="300" fill="#1B4FD8"/></svg>') }]).png().toBuffer();
    writeFileSync(join(root, 'images', 'logo.png'), input);
    const html = '<div class="reference-work-image"><img class="logo-secondary" src="images/logo.png" alt="Brand mockups" loading="lazy" /></div><img alt="" />';
    writeFileSync(join(root, 'work.html'), html);
    const images = await optimizeImages(root);
    const image = images.get('images/logo.png');
    assert.deepEqual(image.variants.map(variant => variant.width), [320, 640, 960, 1000]);
    const first = join(root, ...image.variants[0].url.split('/'));
    const expected = await sharp(input).rotate().resize({ width: 320 }).removeAlpha().raw().toBuffer();
    const actual = await sharp(readFileSync(first)).removeAlpha().raw().toBuffer();
    assert.deepEqual(actual, expected);
    assert.ok(readFileSync(first).length < input.length);
    const rendered = responsiveHtml(html, 'work.html', images);
    assert.match(rendered, /<picture class="logo-secondary"><source type="image\/webp"/);
    assert.match(rendered, /src="images\/logo.png"/);
    assert.match(rendered, /width="1000" height="700"/);
    assert.match(rendered, /loading="lazy".*decoding="async".*fetchpriority="low"/);
    assert.match(rendered, /sizes="\(min-width: 1200px\) 261px/);
    assert.ok(rendered.endsWith('<img alt="" />'));
    assert.equal(readFileSync(join(root, 'work.html'), 'utf8'), html);
    assert.deepEqual(readFileSync(join(root, 'images', 'logo.png')), input);
});

test('cover preloads select the same high-priority assets as mobile and desktop CSS', () => {
    const source = 'images/media/Cover%20Image/OurserviceCoverImage.jpeg';
    const images = new Map([[source, {
        width: 3000, height: 2000,
        variants: [960, 1440, 1920, 2560].map(width => ({
            width, url: `images/media/responsive/cover-${width}.webp`
        }))
    }]]);
    const html = responsiveHtml(`<link rel="preload" as="image" href="${source}" />`, 'services.html', images);
    const css = responsiveCss(images);
    assert.match(html, /cover-960.webp 1x, images\/media\/responsive\/cover-1920.webp 2x" media="\(max-width: 767px\)" fetchpriority="high"/);
    assert.match(html, /cover-1440.webp 1x, images\/media\/responsive\/cover-2560.webp 2x" media="\(min-width: 768px\)" fetchpriority="high"/);
    assert.match(css, /cover-960.webp"\) 1x, url\("\.\.\/images\/media\/responsive\/cover-1920.webp"\) 2x/);
    assert.match(css, /cover-1440.webp"\) 1x, url\("\.\.\/images\/media\/responsive\/cover-2560.webp"\) 2x/);
    assert.ok(!html.includes('.jpeg'));
});

test('agency wordmark and loader icon stay eager with appropriate sizing on every page', () => {
    for (const [source, size] of [['images/ForDMLogo-nav.png', 210], ['images/ForDMLogo-icon.png', 81]]) {
        const images = new Map([[source, {
            width: 840, height: 190,
            variants: [{ width: 320, url: 'images/media/responsive/brand-320.webp' }]
        }]]);
        for (const page of ['index.html', 'story.html', 'services.html', 'work.html']) {
            const html = responsiveHtml(`<img src="${source}" alt="FOR DM" />`, page, images);
            assert.match(html, new RegExp(`sizes="${size}px"`));
            assert.match(html, /loading="eager" fetchpriority="auto"/);
        }
    }
});

test('an original JPEG remains in the responsive set when lossless WebP would increase bytes', async t => {
    const root = mkdtempSync(join(tmpdir(), 'fordm-images-'));
    t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
    mkdirSync(join(root, 'images'), { recursive: true });
    const pixels = Buffer.alloc(64 * 64 * 3);
    for (let index = 0; index < pixels.length; index++) pixels[index] = (index * 79 + (index >> 3)) % 256;
    const jpeg = await sharp(pixels, { raw: { width: 64, height: 64, channels: 3 } })
        .jpeg({ quality: 10 }).toBuffer();
    writeFileSync(join(root, 'images', 'photo.jpg'), jpeg);
    mkdirSync(join(root, 'images', 'media', 'responsive'), { recursive: true });
    writeFileSync(join(root, 'images', 'media', 'responsive', 'old-variant.webp'), 'stale');
    const html = '<img src="images/photo.jpg" alt="Photograph" />';
    writeFileSync(join(root, 'index.html'), html);
    const images = await optimizeImages(root);
    assert.equal(existsSync(join(root, 'images', 'media', 'responsive', 'old-variant.webp')), false);
    assert.deepEqual(images.get('images/photo.jpg').variants, [{ width: 64, url: 'images/photo.jpg' }]);
    const rendered = responsiveHtml(html, 'index.html', images);
    assert.match(rendered, /srcset="images\/photo.jpg 64w"/);
    assert.ok(!rendered.includes('type="image/webp"'));
    assert.deepEqual(readFileSync(join(root, 'images', 'photo.jpg')), jpeg);
});
