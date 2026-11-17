import { createHash } from 'node:crypto';
import {
    closeSync, copyFileSync, mkdirSync, openSync, rmSync,
    readFileSync, readdirSync, readSync, statSync, writeFileSync
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const pagesLimit = 25 * 1024 * 1024;
export const r2BaseUrl = 'https://pub-14df36715a0e4ed8a6e8f0d8e072eecd.r2.dev';
export const media = [
    { source: 'images/media/AI Videos/Ai Video 1.mp4', key: 'Ai Video 1.mp4' },
    { source: 'images/media/Individual Photos/Founders/lingesh.png', key: 'lingesh.png' },
    { source: 'images/media/Motion Graphics/Marketing 2.mp4', key: 'Marketing 2.mp4' },
    ...[4, 5, 6, 7].map(number => ({
        source: `images/media/Videos/V-${number}.mp4`,
        key: `V-${number}.mp4`
    }))
];

function localPath(root, source) {
    return join(root, ...source.split('/'));
}

function hashFile(path) {
    const hash = createHash('sha256');
    const buffer = Buffer.allocUnsafe(1024 * 1024);
    const file = openSync(path, 'r');
    try {
        let length;
        while ((length = readSync(file, buffer, 0, buffer.length, null)) > 0) {
            hash.update(buffer.subarray(0, length));
        }
        return hash.digest('hex');
    } finally {
        closeSync(file);
    }
}

function listFiles(directory) {
    return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
        const path = join(directory, entry.name);
        if (entry.isSymbolicLink()) {
            throw new Error(`Symbolic links are not supported in deployment assets: ${path}`);
        }
        return entry.isDirectory() ? listFiles(path) : [path];
    });
}

function publicFiles(root) {
    return [
        ...readdirSync(root, { withFileTypes: true })
            .filter(entry => entry.isFile() && entry.name.endsWith('.html'))
            .map(entry => join(root, entry.name)),
        ...['css', 'images', 'js', 'lib'].flatMap(directory => listFiles(join(root, directory)))
    ];
}

function publicOrigin(baseUrl) {
    const url = new URL(baseUrl);
    if (url.protocol !== 'https:' || url.username || url.password || url.search ||
        url.hash || url.pathname !== '/' ||
        url.hostname.endsWith('.r2.cloudflarestorage.com')) {
        throw new Error('Use a public HTTPS R2 bucket origin, not a private S3 endpoint or a URL with credentials, paths, or query parameters.');
    }
    return url.origin;
}

export function prepareR2(root) {
    const sources = media.map(asset => ({
        ...asset,
        path: localPath(root, asset.source)
    }));
    for (const asset of sources) {
        if (!statSync(asset.path).isFile()) {
            throw new Error(`R2 source is not a file: ${asset.path}`);
        }
    }
    const directory = join(root, 'r2-upload');
    mkdirSync(directory, { recursive: true });
    for (const asset of sources) {
        const destination = join(directory, asset.key);
        copyFileSync(asset.path, destination);
        if (hashFile(asset.path) !== hashFile(destination)) {
            throw new Error(`R2 upload copy failed integrity verification: ${asset.key}`);
        }
    }
    return directory;
}

export function buildPages(root, baseUrl = r2BaseUrl, imageBuild) {
    const origin = publicOrigin(baseUrl);
    const files = publicFiles(root);
    const remoteSources = new Set(media.map(asset => resolve(localPath(root, asset.source))));
    const localFiles = files.filter(path => !remoteSources.has(resolve(path)));
    for (const path of localFiles) {
        if (statSync(path).size >= pagesLimit) {
            throw new Error(`File exceeds the Pages limit and is not mapped to R2: ${path}`);
        }
    }

    const urls = new Map(media.flatMap(asset => {
        const url = `${origin}/${encodeURIComponent(asset.key)}`;
        return [
            [asset.source, url],
            [encodeURI(asset.source), url],
            [`${r2BaseUrl}/${encodeURIComponent(asset.key)}`, url]
        ];
    }));
    const replaced = new Set();
    const pages = new Map();
    for (const path of localFiles.filter(path => path.endsWith('.html'))) {
        const sourceHtml = imageBuild
            ? imageBuild.html(readFileSync(path, 'utf8'), relative(root, path))
            : readFileSync(path, 'utf8');
        const html = sourceHtml.replace(
            /(\b(?:src|href|data-video)\s*=\s*)(["'])(.*?)\2/gi,
            (attribute, prefix, quote, source) => {
                const url = urls.get(source);
                if (!url) return attribute;
                replaced.add(url);
                return `${prefix}${quote}${url}${quote}`;
            }
        );
        pages.set(path, html);
    }
    for (const asset of media) {
        if (!replaced.has(`${origin}/${encodeURIComponent(asset.key)}`)) {
            throw new Error(`No HTML media reference found for R2 asset: ${asset.source}`);
        }
    }

    const directory = join(root, 'pages-upload');
    rmSync(directory, { recursive: true, force: true });
    mkdirSync(directory, { recursive: true });
    for (const path of localFiles) {
        const destination = join(directory, relative(root, path));
        mkdirSync(dirname(destination), { recursive: true });
        if (pages.has(path)) {
            writeFileSync(destination, pages.get(path), 'utf8');
        } else if (imageBuild && relative(root, path) === join('css', 'fordm.css')) {
            writeFileSync(destination, readFileSync(path, 'utf8') + imageBuild.css, 'utf8');
        } else {
            copyFileSync(path, destination);
        }
    }
    for (const path of listFiles(directory)) {
        if (statSync(path).size >= pagesLimit || remoteSources.has(resolve(root, relative(directory, path)))) {
            throw new Error(`Deployment output contains an oversized or R2-only file: ${path}. Remove that stale file and rebuild.`);
        }
    }
    return directory;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
    const args = process.argv.slice(2);
    if (args.length === 1 && args[0] === '--prepare-r2') {
        console.log(`${media.length} byte-verified R2 upload files prepared in: ${prepareR2(root)}`);
    } else if (args.length === 0 || (args.length === 2 && args[0] === '--r2-base-url' && args[1])) {
        const { optimizeImages, responsiveHtml, responsiveCss } = await import('./build-images.mjs');
        const images = await optimizeImages(root, `${r2BaseUrl}/lingesh.png`);
        const imageBuild = {
            html: (html, page) => responsiveHtml(html, page, images),
            css: responsiveCss(images)
        };
        console.log(`Static upload folder prepared with responsive WebP images; every file is below 25 MiB: ${buildPages(root, args[1] || r2BaseUrl, imageBuild)}`);
    } else {
        throw new Error('Usage: node scripts/build-pages.mjs --prepare-r2 OR node scripts/build-pages.mjs --r2-base-url https://YOUR-PUBLIC-R2-HOST');
    }
}
