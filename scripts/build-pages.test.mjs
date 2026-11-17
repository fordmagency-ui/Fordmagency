import assert from 'node:assert/strict';
import {
    existsSync, mkdirSync, mkdtempSync, openSync, closeSync, ftruncateSync,
    readFileSync, readdirSync, rmSync, writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildPages, prepareR2, r2BaseUrl } from './build-pages.mjs';

function fixture(t) {
    const root = mkdtempSync(join(tmpdir(), 'fordm-r2-test-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    for (const directory of ['css', 'js', 'lib', 'images/media/Videos',
        'images/media/Motion Graphics', 'images/media/Individual Photos/Founders', 'images/media/AI Videos']) {
        mkdirSync(join(root, ...directory.split('/')), { recursive: true });
    }
    for (const number of [4, 5, 6, 7]) {
        writeFileSync(join(root, 'images', 'media', 'Videos', `V-${number}.mp4`),
            Buffer.from([0, 255, number, 0, 128]));
    }
    writeFileSync(join(root, 'images', 'media', 'Motion Graphics', 'Marketing 2.mp4'), 'animation');
    writeFileSync(join(root, 'images', 'media', 'AI Videos', 'Ai Video 1.mp4'), 'ai video');
    writeFileSync(join(root, 'images', 'media', 'Individual Photos', 'Founders', 'lingesh.png'), 'portrait');
    writeFileSync(join(root, 'images', 'local.png'), 'local image');
    writeFileSync(join(root, 'css', 'fordm.css'), '.hero { color: blue; }');
    writeFileSync(join(root, 'index.html'), '<a href="work.html">Work</a>');
    writeFileSync(join(root, 'story.html'),
        '<img src="images/media/Individual%20Photos/Founders/lingesh.png" alt="Lingeshwar" loading="lazy">');
    writeFileSync(join(root, 'work.html'), [
        ...[4, 5, 6, 7].map(number =>
            `<video src="images/media/Videos/V-${number}.mp4" controls playsinline preload="metadata"></video>`),
        '<video src="images/media/Motion%20Graphics/Marketing%202.mp4" controls playsinline></video>',
        '<video src="images/media/AI%20Videos/Ai%20Video%201.mp4" controls playsinline preload="metadata"></video>',
        '<img src="images/local.png">'
    ].join('\n'));
    return root;
}

test('R2 staging preserves bytes and Pages rewrites only remote media references', t => {
    const root = fixture(t);
    const upload = prepareR2(root);
    assert.equal(readdirSync(upload).length, 7);
    assert.deepEqual(readFileSync(join(upload, 'Ai Video 1.mp4')),
        readFileSync(join(root, 'images', 'media', 'AI Videos', 'Ai Video 1.mp4')));
    assert.deepEqual(readFileSync(join(upload, 'V-6.mp4')),
        readFileSync(join(root, 'images', 'media', 'Videos', 'V-6.mp4')));
    assert.deepEqual(readFileSync(join(upload, 'lingesh.png')),
        readFileSync(join(root, 'images', 'media', 'Individual Photos', 'Founders', 'lingesh.png')));
    const original = readFileSync(join(root, 'work.html'));
    const pages = buildPages(root, 'https://media.example.com/');
    assert.deepEqual(readFileSync(join(root, 'work.html')), original);
    const expected = original.toString()
        .replaceAll('images/media/Motion%20Graphics/Marketing%202.mp4', 'https://media.example.com/Marketing%202.mp4')
        .replaceAll('images/media/AI%20Videos/Ai%20Video%201.mp4', 'https://media.example.com/Ai%20Video%201.mp4')
        .replace(/images\/media\/Videos\/(V-[4567]\.mp4)/g, 'https://media.example.com/$1');
    assert.equal(readFileSync(join(pages, 'work.html'), 'utf8'), expected);
    assert.equal(readFileSync(join(pages, 'story.html'), 'utf8'),
        '<img src="https://media.example.com/lingesh.png" alt="Lingeshwar" loading="lazy">');
    assert.deepEqual(readFileSync(join(pages, 'images', 'local.png')),
        readFileSync(join(root, 'images', 'local.png')));
    assert.ok(!existsSync(join(pages, 'images', 'media', 'Videos', 'V-6.mp4')));
    assert.ok(!existsSync(join(pages, 'images', 'media', 'AI Videos', 'Ai Video 1.mp4')));
    assert.ok(!existsSync(join(pages, 'r2-upload')));
});

test('existing R2 references migrate to a custom domain without changing video controls', t => {
    const root = fixture(t);
    const initial = buildPages(root);
    for (const page of ['work.html', 'story.html']) {
        writeFileSync(join(root, page), readFileSync(join(initial, page)));
    }
    const pages = buildPages(root, 'https://media.example.com');
    const work = readFileSync(join(pages, 'work.html'), 'utf8');
    assert.ok(!work.includes(r2BaseUrl));
    assert.ok(work.includes('src="https://media.example.com/Marketing%202.mp4" controls playsinline'));
    assert.ok(work.includes('src="https://media.example.com/V-6.mp4" controls playsinline preload="metadata"'));
});

test('Pages builds with R2-only originals removed from the source tree', t => {
    const root = fixture(t);
    const initial = buildPages(root);
    for (const page of ['work.html', 'story.html']) {
        writeFileSync(join(root, page), readFileSync(join(initial, page)));
    }
    for (const number of [4, 5, 6, 7]) {
        rmSync(join(root, 'images', 'media', 'Videos', `V-${number}.mp4`));
    }
    rmSync(join(root, 'images', 'media', 'Motion Graphics', 'Marketing 2.mp4'));
    rmSync(join(root, 'images', 'media', 'Individual Photos', 'Founders', 'lingesh.png'));
    const pages = buildPages(root);
    assert.equal(readFileSync(join(pages, 'work.html'), 'utf8'),
        readFileSync(join(root, 'work.html'), 'utf8'));
    assert.equal(readFileSync(join(pages, 'story.html'), 'utf8'),
        readFileSync(join(root, 'story.html'), 'utf8'));
});

test('Pages accepts a file below 25 MiB and rejects a new file exactly at the limit', t => {
    const root = fixture(t);
    const path = join(root, 'images', 'large.bin');
    const file = openSync(path, 'w');
    try {
        ftruncateSync(file, 25 * 1024 * 1024 - 1);
    } finally {
        closeSync(file);
    }
    const pages = buildPages(root, 'https://pub-example.r2.dev');
    assert.equal(readFileSync(join(pages, 'images', 'large.bin')).length, 25 * 1024 * 1024 - 1);
    const limitFile = openSync(path, 'r+');
    try {
        ftruncateSync(limitFile, 25 * 1024 * 1024);
    } finally {
        closeSync(limitFile);
    }
    assert.throws(() => buildPages(root, 'https://pub-example.r2.dev'), /exceeds the Pages limit/);
});

test('invalid or private R2 endpoints fail before deployment files are written', t => {
    const root = fixture(t);
    for (const url of ['not-a-url', 'http://media.example.com',
        'https://account.r2.cloudflarestorage.com', 'https://user:secret@media.example.com',
        'https://media.example.com?token=secret']) {
        assert.throws(() => buildPages(root, url));
        assert.ok(!existsSync(join(root, 'pages-upload')));
    }
});

test('rebuilding removes stale files from Pages output', t => {
    const root = fixture(t);
    const pages = buildPages(root, 'https://media.example.com');
    const directory = join(pages, 'images', 'media', 'Videos');
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, 'V-4.mp4'), 'stale video');
    writeFileSync(join(pages, 'unused.jpg'), 'stale image');
    const rebuilt = buildPages(root, 'https://media.example.com');
    assert.equal(existsSync(join(rebuilt, 'images', 'media', 'Videos', 'V-4.mp4')), false);
    assert.equal(existsSync(join(rebuilt, 'unused.jpg')), false);
});
