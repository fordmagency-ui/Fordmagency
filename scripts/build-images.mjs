import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import sharp from 'sharp';

export const covers = [
    { source: 'images/media/Cover Image/HomePageCoverImage.jpeg', property: '--home-cover' },
    { source: 'images/media/Cover Image/OurserviceCoverImage.jpeg', property: '--services-cover' }
];

function attribute(tag, name) {
    return tag.match(new RegExp(`\\b${name}=["']([^"']*)["']`, 'i'))?.[1];
}

function setAttribute(tag, name, value) {
    const pattern = new RegExp(`\\s${name}=["'][^"']*["']`, 'i');
    const replacement = ` ${name}="${value}"`;
    return pattern.test(tag) ? tag.replace(pattern, replacement) : tag.replace(/\s*\/?>$/, `${replacement} />`);
}

export async function optimizeImages(root, portraitUrl) {
    const sources = new Set();
    for (const page of readdirSync(root).filter(name => name.endsWith('.html'))) {
        for (const tag of readFileSync(join(root, page), 'utf8').matchAll(/<img\b[^>]*>/gi)) {
            const source = attribute(tag[0], 'src');
            if (source && (source.startsWith('images/') || source === portraitUrl)) sources.add(source);
        }
    }
    for (const cover of covers) {
        if (existsSync(join(root, ...cover.source.split('/')))) sources.add(encodeURI(cover.source));
    }
    const directory = join(root, 'images', 'media', 'responsive');
    mkdirSync(directory, { recursive: true });
    const images = new Map();
    const retainedVariants = new Set();
    for (const source of sources) {
        let input;
        if (source === portraitUrl) {
            const cache = join(root, '.cache', 'images', 'lingesh.png');
            if (existsSync(cache)) {
                input = readFileSync(cache);
            } else {
                const response = await fetch(source, { signal: AbortSignal.timeout(60000) });
                if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) {
                    throw new Error(`Unable to load the R2 portrait: ${response.status}`);
                }
                input = Buffer.from(await response.arrayBuffer());
                await sharp(input).metadata();
                mkdirSync(join(root, '.cache', 'images'), { recursive: true });
                writeFileSync(cache, input);
            }
        } else {
            input = readFileSync(join(root, ...decodeURI(source).split('/')));
        }
        const metadata = await sharp(input).metadata();
        const rotated = metadata.orientation >= 5 && metadata.orientation <= 8;
        const width = rotated ? metadata.height : metadata.width;
        const height = rotated ? metadata.width : metadata.height;
        if (!width || !height) throw new Error(`Missing image dimensions: ${source}`);
        const isCover = covers.some(cover => encodeURI(cover.source) === source);
        const maxWidth = Math.min(width, isCover ? 2560 : 1920);
        const widths = [...new Set([320, 640, 960, 1440, 1920, 2560, maxWidth]
            .filter(size => size <= maxWidth))].sort((a, b) => a - b);
        const stem = basename(decodeURI(source)).replace(/\.[^.]+$/, '').replace(/[^a-z0-9-]/gi, '-').toLowerCase();
        const isSocialPoster = decodeURI(source).startsWith('images/media/Social Media Posters/');
        const encoding = isSocialPoster ? { quality: 82, effort: 4 } : { lossless: true, effort: 4 };
        const hash = createHash('sha256').update(input)
            .update(isSocialPoster ? 'social-webp-q82-v1' : 'lossless-webp-v1').digest('hex').slice(0, 12);
        let variants = [];
        for (const size of widths) {
            const name = `${stem}-${hash}-${size}.webp`;
            const path = join(directory, name);
            if (!existsSync(path)) {
                await sharp(input).rotate().resize({ width: size, withoutEnlargement: true })
                    .webp(encoding).toFile(path);
            }
            variants.push({ width: size, url: `images/media/responsive/${name}` });
        }
        const smallerVariants = variants.filter(variant =>
            statSync(join(root, ...variant.url.split('/'))).size < input.length);
        if (smallerVariants.length !== variants.length) {
            variants = [...smallerVariants, { width, url: source }].sort((a, b) => a.width - b.width);
        }
        for (const variant of variants) {
            if (variant.url.startsWith('images/media/responsive/')) {
                retainedVariants.add(basename(variant.url));
            }
        }
        images.set(source, { width, height, variants, isSocialPoster });
    }
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
        if (entry.isFile() && entry.name.endsWith('.webp') && !retainedVariants.has(entry.name)) {
            unlinkSync(join(directory, entry.name));
        }
    }
    return images;
}

const gridSizes = '(min-width: 1200px) 261px, (min-width: 992px) 216px, (min-width: 768px) 326px, (min-width: 576px) 246px, calc(100vw - 26px)';

function coverVariants(image, width) {
    const select = target => image.variants.find(variant => variant.width >= target) || image.variants.at(-1);
    return [select(width), select(width * 2)];
}

function sizesFor(source, page) {
    if (source === 'images/ForDMLogo-nav.png') return '210px';
    if (source === 'images/ForDMLogo-icon.png') return '81px';
    if (page === 'story.html') return '(min-width: 992px) 420px, (min-width: 576px) 560px, calc(100vw - 48px)';
    if (page === 'work.html') return gridSizes;
    return '(min-width: 1200px) 546px, (min-width: 992px) 456px, (min-width: 768px) 336px, (min-width: 576px) 516px, calc(100vw - 26px)';
}

export function responsiveHtml(html, page, images) {
    html = html.replace(/<img\b[^>]*>/gi, tag => {
        const source = attribute(tag, 'src');
        if (!source) return tag;
        const image = images.get(source);
        const isBrand = source === 'images/ForDMLogo-nav.png' || source === 'images/ForDMLogo-icon.png';
        tag = setAttribute(tag, 'decoding', 'async');
        tag = setAttribute(tag, 'loading', isBrand ? 'eager' : 'lazy');
        tag = setAttribute(tag, 'fetchpriority', isBrand ? 'auto' : 'low');
        if (!image) {
            if (source.startsWith('https://picsum.photos/')) {
                tag = setAttribute(setAttribute(tag, 'width', 900), 'height', 680);
            }
            return tag;
        }
        tag = setAttribute(setAttribute(tag, 'width', image.width), 'height', image.height);
        if (image.isSocialPoster) {
            const fallback = image.variants.find(variant => variant.width >= 640) || image.variants.at(-1);
            tag = setAttribute(tag, 'src', fallback.url);
            tag = setAttribute(tag, 'data-preview', image.variants.at(-1).url);
        }
        const className = attribute(tag, 'class');
        const pairClass = ['logo-primary', 'logo-secondary'].includes(className) ? className : '';
        if (pairClass) tag = tag.replace(/\sclass=["'][^"']*["']/, '');
        const srcset = image.variants.map(variant => `${variant.url} ${variant.width}w`).join(', ');
        const type = image.variants.every(variant => variant.url.endsWith('.webp')) ? ' type="image/webp"' : '';
        return `<picture${pairClass ? ` class="${pairClass}"` : ''}><source${type} srcset="${srcset}" sizes="${sizesFor(source, page)}" />${tag}</picture>`;
    });
    for (const cover of covers) {
        const image = images.get(encodeURI(cover.source));
        if (!image) continue;
        const preloads = [[960, '(max-width: 767px)'], [1440, '(min-width: 768px)']]
            .map(([width, media]) => {
                const [normal, retina] = coverVariants(image, width);
                const type = [normal, retina].every(variant => variant.url.endsWith('.webp')) ? ' type="image/webp"' : '';
                return `<link rel="preload" as="image"${type} href="${normal.url}" imagesrcset="${normal.url} 1x, ${retina.url} 2x" media="${media}" fetchpriority="high" />`;
            }).join('\n    ');
        html = html.replace(new RegExp(`<link\\b[^>]*href="${encodeURI(cover.source)}"[^>]*>`, 'g'),
            preloads);
    }
    return html;
}

export function responsiveCss(images) {
    const rules = [];
    for (const cover of covers) {
        const image = images.get(encodeURI(cover.source));
        if (!image) continue;
        function imageSet(width) {
            const [normal, retina] = coverVariants(image, width);
            return `image-set(url("../${normal.url}") 1x, url("../${retina.url}") 2x)`;
        }
        rules.push(`:root { ${cover.property}: ${imageSet(960)}; }`);
        rules.push(`@media (min-width: 768px) { :root { ${cover.property}: ${imageSet(1440)}; } }`);
    }
    return `\n${rules.join('\n')}\n`;
}
