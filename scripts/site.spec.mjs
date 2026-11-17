import { test, expect } from '@playwright/test';
import { statSync } from 'node:fs';
import { join } from 'node:path';

function deployedAssetSize(url) {
    return statSync(join(process.cwd(), 'pages-upload', ...decodeURI(new URL(url).pathname).split('/').filter(Boolean))).size;
}

async function open(page, path) {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#preloader')).toHaveCount(0);
    return errors;
}

async function expectNoOverflow(page) {
    await page.evaluate(async () => {
        for (const element of document.querySelectorAll('.reveal, .reveal-left, .reveal-right')) {
            if (!element.getClientRects().length) continue;
            element.scrollIntoView({ behavior: 'instant' });
            await new Promise(resolve => requestAnimationFrame(resolve));
        }
    });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test('branded loader fits every page, dismisses on readiness and respects reduced motion', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    async function checkLoader(path, reduced) {
        await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
        let release;
        const ready = new Promise(resolve => { release = resolve; });
        const handler = async route => {
            await ready;
            await route.continue();
        };
        await page.route('**/js/fordm.js', handler);
        try {
            await page.goto(path, { waitUntil: 'commit' });
            const loader = page.getByRole('status', { name: 'Loading FOR DM' });
            await expect(loader).toBeVisible();
            await expect(loader.locator('img')).toHaveCount(2);
            for (const image of await loader.locator('img').all()) {
                await image.evaluate(element => element.decode());
                await expect(image).toBeVisible();
                await expect(image).toHaveAttribute('loading', 'eager');
            }
            const layout = await loader.evaluate(element => ({
                fits: [...element.querySelectorAll('.preloader-brand, .pre-status')].every(child => {
                    const bounds = child.getBoundingClientRect();
                    return bounds.left >= 0 && bounds.top >= 0 && bounds.right <= innerWidth && bounds.bottom <= innerHeight;
                }),
                animation: getComputedStyle(element.querySelector('.pre-orbit'), '::before').animationName,
                progress: getComputedStyle(element.querySelector('.pre-progress'), '::after').animationName
            }));
            expect(layout.fits).toBe(true);
            expect(layout.animation === 'none').toBe(reduced);
            expect(layout.progress === 'none').toBe(reduced);
        } finally {
            release();
        }
        await expect(page.locator('#preloader')).toHaveCount(0);
        await page.unroute('**/js/fordm.js', handler);
        await expect(page.locator('.site-nav')).toBeVisible();
    }
    for (const path of ['/', '/story', '/services', '/work']) await checkLoader(path, false);
    await page.setViewportSize({ width: 320, height: 240 });
    await checkLoader('/', true);
    expect(errors).toEqual([]);
});

test('new agency logo and favicon load on every page', async ({ page }) => {
    for (const path of ['/', '/story', '/services', '/work']) {
        const errors = await open(page, path);
        const logo = page.locator('.nav-logo img');
        await expect(logo).toHaveAttribute('src', 'images/ForDMLogo-nav.png');
        await expect(logo).toHaveAttribute('loading', 'eager');
        await expect.poll(() => logo.evaluate(element => element.complete && element.naturalWidth > 0)).toBe(true);
        const dimensions = await logo.evaluate(element => ({
            width: element.clientWidth, height: element.clientHeight
        }));
        expect(dimensions.width / dimensions.height).toBeGreaterThan(4);
        const favicon = page.locator('link[rel="icon"]');
        await expect(favicon).toHaveAttribute('href', 'images/ForDMLogo-icon.png');
        const response = await page.request.get(await favicon.getAttribute('href'));
        expect(response.ok()).toBe(true);
        expect(errors).toEqual([]);
    }
});

test('showreel button keeps readable text and play icon on hover', async ({ page }) => {
    await open(page, '/');
    const showreel = page.getByRole('link', { name: 'Watch Showreel' });
    await showreel.hover();
    await showreel.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
    await expect.poll(() => showreel.evaluate(element => {
        function luminance(color) {
            const channels = color.match(/\d+/g).slice(0, 3).map(value => {
                const channel = Number(value) / 255;
                return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
            });
            return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
        }
        const background = luminance(getComputedStyle(element).backgroundColor);
        return Math.min(...[element, element.querySelector('i')].map(target => {
            const foreground = luminance(getComputedStyle(target).color);
            return (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05);
        }));
    })).toBeGreaterThanOrEqual(4.5);
    await expect(showreel).toBeVisible();
});

test('homepage typography, removals, contact links and showreel navigation', async ({ page }) => {
    const errors = await open(page, '/');
    await expect(page.locator('video, .showreel-frame, .hero-eyebrow')).toHaveCount(0);
    await expect(page.locator('a[href^="tel:"]')).toHaveAttribute('href', 'tel:+917871135423');
    await expect(page.locator('a[href^="tel:"]')).toHaveText('+91 78711 35423');
    await expect(page.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', 'https://wa.me/917871135423');
    for (const [name, url] of [
        ['Instagram', 'https://www.instagram.com/fordm_agency?xtok=MW90OWg2MW9lZHo3bA=='],
        ['Facebook', 'https://www.facebook.com/share/1Qa7EhwgZK/'],
        ['LinkedIn', 'https://www.linkedin.com/company/for-dm/']
    ]) {
        await expect(page.getByRole('link', { name, exact: true })).toHaveAttribute('href', url);
    }
    const typography = await page.evaluate(() => {
        const marquee = getComputedStyle(document.querySelector('.marquee-track span'));
        const meta = getComputedStyle(document.querySelector('.hero-meta'));
        const line = document.querySelector('.hero h1 .line:last-child');
        const track = document.querySelector('.marquee-track');
        const loopWidth = track.children[5].getBoundingClientRect().left - track.children[0].getBoundingClientRect().left;
        return {
            matches: ['fontFamily', 'fontSize', 'fontWeight', 'letterSpacing', 'textTransform'].every(key => marquee[key] === meta[key]),
            uppercase: [...document.querySelectorAll('.marquee-track span')].every(span => span.textContent === span.textContent.toUpperCase()),
            padding: parseFloat(getComputedStyle(line).paddingBottom),
            fontSize: parseFloat(getComputedStyle(line).fontSize),
            continuous: loopWidth >= track.parentElement.clientWidth - .1 &&
                Math.abs(loopWidth - track.getBoundingClientRect().width / 2) < 1
        };
    });
    expect(typography.matches).toBe(true);
    expect(typography.uppercase).toBe(true);
    expect(typography.continuous).toBe(true);
    const dotAlignment = await page.locator('.marquee-track span').first().evaluate(span => {
        const range = document.createRange();
        range.selectNode(span.firstChild);
        const text = range.getBoundingClientRect();
        const dot = span.querySelector('i').getBoundingClientRect();
        return Math.abs((text.top + text.bottom) / 2 - (dot.top + dot.bottom) / 2);
    });
    expect(dotAlignment).toBeLessThanOrEqual(2);
    const horizontalAlignment = await page.locator('.marquee-track').evaluate(track => {
        function textBounds(span) {
            const range = document.createRange();
            range.selectNode(span.firstChild);
            return range.getBoundingClientRect();
        }
        return [...track.children].slice(0, -1).map((span, index) => {
            const left = textBounds(span).right;
            const right = textBounds(track.children[index + 1]).left;
            const dot = span.querySelector('i').getBoundingClientRect();
            return Math.abs((dot.left + dot.right) / 2 - (left + right) / 2);
        });
    });
    for (const offset of horizontalAlignment) expect(offset).toBeLessThanOrEqual(1);
    expect(typography.padding).toBeGreaterThanOrEqual(typography.fontSize * .15);
    await page.locator('.marquee-band').hover();
    const before = await page.locator('.marquee-track').evaluate(element => getComputedStyle(element).transform);
    await expect.poll(() => page.locator('.marquee-track').evaluate(element => getComputedStyle(element).transform)).not.toBe(before);
    await expectNoOverflow(page);
    for (const image of await page.locator('.w-img img').all()) {
        await image.scrollIntoViewIfNeeded();
        await image.evaluate(element => element.decode());
        const sources = await image.evaluate(element => ({
            original: element.dataset.preview ? new URL(element.dataset.preview, document.baseURI).href : element.src,
            selected: element.currentSrc
        }));
        expect(deployedAssetSize(sources.selected)).toBeLessThanOrEqual(deployedAssetSize(sources.original));
    }
    await page.getByRole('link', { name: 'Watch Showreel' }).click();
    await expect(page).toHaveURL(/\/work#motion-graphics$/);
    await expect(page.locator('#motion-graphics')).toHaveClass(/active/);
    await expect(page.locator('#motion-graphics')).toBeVisible();
    await expect.poll(() => page.locator('#motion-graphics').evaluate(element =>
        element.getBoundingClientRect().top >= document.querySelector('.site-nav').getBoundingClientRect().bottom - 1
    )).toBe(true);
    expect(errors).toEqual([]);
});

test('six paired logo cards crossfade and open both original images side by side', async ({ page }, testInfo) => {
    const errors = await open(page, '/work');
    const cards = page.locator('#brand .logo-pair');
    await expect(cards).toHaveCount(6);
    await expect(page.locator('#brand button')).toHaveCount(0);
    for (let index = 0; index < 6; index++) {
        const primary = index < 4 ? `workfile-${11 + index * 2}\\.jpg$` : `Logos/logo%20mock%20ups-0${1 + (index - 4) * 2}\\.png$`;
        const secondary = index < 4 ? `workfile-${12 + index * 2}\\.jpg$` : `Logos/logo%20mock%20ups-0${2 + (index - 4) * 2}\\.png$`;
        const card = cards.nth(index);
        await card.scrollIntoViewIfNeeded();
        await page.mouse.move(0, 0);
        await expect(card.locator('.logo-primary')).toHaveCSS('opacity', '1');
        await expect(card.locator('.logo-secondary')).toHaveCSS('opacity', '0');
        if (testInfo.project.name === 'desktop') {
            await card.hover();
            await expect(card.locator('.logo-secondary')).toHaveCSS('opacity', '1');
            await expect(card.locator('.logo-primary')).toHaveCSS('opacity', '0');
            await card.locator('.reference-work-image').click();
            await expect(page.locator('#workImageModal img')).toHaveCount(2);
            await expect(page.locator('#workImageModal img').last()).toHaveAttribute('src', new RegExp(secondary));
            await page.getByRole('button', { name: 'Close image preview' }).click();
            await page.mouse.move(0, 0);
        }
        const trigger = card.locator('.reference-work-image');
        if (testInfo.project.use.hasTouch) {
            await trigger.tap();
        } else {
            await trigger.focus();
            await trigger.press('Enter');
        }
        await expect(page.locator('#workImageModal')).toBeVisible();
        const previews = page.locator('#workImageModal img');
        await expect(previews).toHaveCount(2);
        await expect(previews.first()).toHaveAttribute('src', new RegExp(primary));
        await expect(previews.last()).toHaveAttribute('src', new RegExp(secondary));
        for (const image of await previews.all()) {
            await image.evaluate(element => element.decode());
            await expect(image).toBeVisible();
        }
        const firstBounds = await previews.first().boundingBox();
        const secondBounds = await previews.last().boundingBox();
        expect(secondBounds.x).toBeGreaterThanOrEqual(firstBounds.x + firstBounds.width);
        expect(Math.abs(firstBounds.y + firstBounds.height / 2 - secondBounds.y - secondBounds.height / 2)).toBeLessThan(1);
        await expect(page.locator('#workImageModal [role="alert"]')).toHaveCount(0);
        await page.getByRole('button', { name: 'Next image' }).click();
        await expect(page.locator('#workImageCaption')).toContainText(`(${(index + 1) % 6 + 1} / 6)`);
        await page.keyboard.press('ArrowLeft');
        await expect(previews.first()).toHaveAttribute('src', new RegExp(primary));
        await page.getByRole('button', { name: 'Close image preview' }).click();
        await expect(trigger).toBeFocused();
        await page.mouse.move(0, 0);
        await expect(card.locator('.logo-primary')).toHaveCSS('opacity', '1');
    }
    const tabs = await page.locator('.reference-tabs').evaluate(element => ({
        border: getComputedStyle(element).borderBottomWidth,
        before: getComputedStyle(element, '::before').content,
        after: getComputedStyle(element, '::after').content
    }));
    expect(tabs).toEqual({ border: '0px', before: 'none', after: 'none' });
    await expectNoOverflow(page);
    expect(errors).toEqual([]);
});

test('replacement poster gallery loads lightweight thumbnails and enlarged previews', async ({ page }) => {
    const errors = await open(page, '/work');
    await page.getByRole('tab', { name: 'Social Media Poster' }).click();
    await expect(page.locator('#social .reference-work-card')).toHaveCount(5);
    const images = page.locator('#social img');
    for (let index = 0; index < 5; index++) {
        const image = images.nth(index);
        await image.scrollIntoViewIfNeeded();
        await expect(image).toHaveAttribute('src', new RegExp(`pf-file-0${index + 1}-.*-640\\.webp$`));
        await expect.poll(() => image.evaluate(element => element.complete && element.naturalWidth > 0 && element.currentSrc.endsWith('.webp'))).toBe(true);
        await expect(image).toHaveAttribute('loading', 'lazy');
        await expect(image).toHaveAttribute('decoding', 'async');
        const sizing = await image.evaluate(element => ({
            natural: element.naturalWidth, display: element.clientWidth,
            reserved: element.width > 0 && element.height > 0,
            ratio: element.clientWidth / element.clientHeight
        }));
        expect(sizing.reserved).toBe(true);
        expect(sizing.natural).toBeLessThan(5625);
        expect(sizing.ratio).toBeCloseTo(1.25, 1);
        const selected = await image.evaluate(element => element.currentSrc);
        expect(deployedAssetSize(selected)).toBeLessThan(150 * 1024);
        await image.click();
        await expect(page.locator('#workImageModal img')).toHaveAttribute('src', new RegExp(`pf-file-0${index + 1}-.*-1920\\.webp$`));
        const preview = await page.locator('#workImageModal img').getAttribute('src');
        expect(deployedAssetSize(new URL(preview, page.url()).href)).toBeLessThan(350 * 1024);
        await page.locator('#workImageModal img').evaluate(element => element.decode());
        await expect(page.locator('#workImageModal img')).toBeVisible();
        await expect(page.locator('#workImageModal [role="alert"]')).toHaveCount(0);
        await page.getByRole('button', { name: 'Close image preview' }).click();
    }
    await expectNoOverflow(page);
    expect(errors).toEqual([]);
});

test('a failed paired preview keeps the other image visible and recovers when reopened', async ({ page }) => {
    await open(page, '/work');
    const failedUrl = '**/Logos/Logo%20workfile-12.jpg';
    await page.route(failedUrl, route => route.fulfill({ status: 404, body: 'Not found' }));
    const trigger = page.locator('#brand .reference-work-image').first();
    await trigger.click();
    await expect(page.locator('#workImageModal [role="alert"]')).toContainText('Unable to load Traditional Millet Food Brand branding mockups');
    await page.locator('#workImageModal img').first().evaluate(element => element.decode());
    await expect(page.locator('#workImageModal img').first()).toBeVisible();
    await page.getByRole('button', { name: 'Close image preview' }).click();
    await page.unroute(failedUrl);
    await trigger.press('Enter');
    await expect(page.locator('#workImageModal img')).toHaveCount(2);
    for (const image of await page.locator('#workImageModal img').all()) {
        await image.evaluate(element => element.decode());
        await expect(image).toBeVisible();
    }
    await expect(page.locator('#workImageModal [role="alert"]')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await expect(page.locator('#workImageModal img')).toHaveCount(0);
    await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
});

test('AI video tab replaces the web placeholders and plays its video', async ({ page }) => {
    const errors = await open(page, '/work#ai-video');
    await expect(page.getByRole('tab', { name: 'AI video' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: 'UI & UX / Web' })).toHaveCount(0);
    await expect(page.locator('#ai-video')).toBeVisible();
    const video = page.locator('#ai-video video');
    await expect(video).toHaveCount(1);
    await expect(video).toHaveAttribute('controls', '');
    await expect(video).toHaveAttribute('preload', 'metadata');
    await expect.poll(() => video.evaluate(element => element.readyState), { timeout: 30000 }).toBeGreaterThanOrEqual(1);
    const playback = await video.evaluate(async element => {
        await element.play();
        return { duration: element.duration, paused: element.paused, width: element.videoWidth };
    });
    expect(playback.duration).toBeGreaterThan(0);
    expect(playback.paused).toBe(false);
    expect(playback.width).toBeGreaterThan(0);
    await video.evaluate(element => element.pause());
    await expectNoOverflow(page);
    expect(errors).toEqual([]);
});

test('updated portfolio captions fit each tab and food video appears only in Motion Graphics', async ({ page }) => {
    const errors = await open(page, '/work');
    const sections = [
        ['Logos', '#brand', [
            'Traditional Millet Food Brand', 'Construction & Architecture',
            'Sustainable Fashion & Lifestyle', 'Financial & Business Solutions',
            'Classical Dance Academy', 'Construction Company | Logo & Brand Identity Design'
        ]],
        ['Product Packaging', '#packaging', [
            'Bakery & Food Packaging', 'Bakery & Food Packaging', 'Bakery & Food Packaging',
            'Health & Nutrition Packaging', 'Customised Event Packaging',
            'Premium Gift Box Packaging', 'Energy Drink Packaging'
        ]],
        ['Social Media Poster', '#social', ['POSTER DESIGN', 'POSTER DESIGN', 'POSTER DESIGN', 'POSTER DESIGN', 'CIEL AI'],
            ['Social Media & Advertising Creatives', 'Brand Promotional Campaigns', 'Event & Product Promotion', 'Marketing & Campaign Creatives']],
        ['Print Design', '#print', ['DRIP & DEFINE', 'STAR USA', 'BRIGHTWAVE DIGITAL', 'BRIGHTWAVE DIGITAL'],
            ['Skincare Brand | Brochure & Packaging Design', 'Corporate Brand | Visiting Card Design',
                'Digital Agency | Visiting Card Design', 'Creative Business Stationery Design | Visiting Card Design']],
        ['Videos', '#videos', [
            'KovaiVigneshwara Textile', 'Gym & Fitness', 'KovaiVigneshwara Textile',
            'Resorts & Hospitality', 'KovaiVigneshwara Textile', 'KovaiVigneshwara Textile', 'KovaiVigneshwara Textile'
        ], [
            'Fashion & Textile Promotion', 'Fitness & Motivation Video', 'Fashion & Textile Promotion',
            'Resort & Travel Promotions', 'Fashion & Textile Promotion', 'Fashion & Textile Promotion', 'Fashion & Textile Promotion'
        ]],
        ['Motion Graphics', '#motion-graphics', ['Corporate', 'Corporate', 'Food & Beverage'],
            ['Corporate Brand motion graphics', 'Corporate Brand motion graphics', 'Food Commercials Motion graphics']],
        ['AI video', '#ai-video', ['Luxury Perfume Showcase']]
    ];
    for (const [tab, selector, headings, descriptions] of sections) {
        await page.getByRole('tab', { name: tab, exact: false }).click();
        await expect(page.locator(selector)).toBeVisible();
        await expect(page.locator(`${selector} h3`)).toHaveText(headings);
        if (descriptions) await expect(page.locator(`${selector} .reference-work-copy p`)).toHaveText(descriptions);
        await expectNoOverflow(page);
    }
    await expect(page.locator('#videos video[src$="V-8.MP4"]')).toHaveCount(0);
    await page.getByRole('tab', { name: 'Motion Graphics' }).click();
    const foodVideo = page.locator('#motion-graphics video[src$="V-8.MP4"]');
    await expect(foodVideo).toHaveCount(1);
    await expect(foodVideo).toBeVisible();
    await expect.poll(() => foodVideo.evaluate(video => video.readyState >= 1 && video.videoWidth > 0)).toBe(true);
    expect(errors).toEqual([]);
});

test('Services cover positioning, loading priority and card layout', async ({ page }) => {
    const errors = await open(page, '/services');
    const cover = await page.locator('.page-hero-services').evaluate(element => {
        const style = getComputedStyle(element);
        return {
            position: style.backgroundPosition, image: style.backgroundImage,
            sources: [...style.backgroundImage.matchAll(/url\("([^"]+)"\)/g)].map(match => match[1])
        };
    });
    expect(cover.position).toContain('35%');
    expect(cover.image).toContain('image-set(');
    const originalSize = statSync(join(process.cwd(), 'images', 'media', 'Cover Image', 'OurserviceCoverImage.jpeg')).size;
    for (const source of cover.sources) expect(deployedAssetSize(source)).toBeLessThanOrEqual(originalSize);
    await expect(page.locator('link[as="image"][fetchpriority="high"]')).toHaveCount(2);
    await expect(page.locator('.services-detail .service-card')).toHaveCount(9);
    await expectNoOverflow(page);
    expect(errors).toEqual([]);
});

test('founder biography is exact and founder images load responsively', async ({ page }) => {
    const errors = await open(page, '/story');
    const founder = page.locator('.founder-profile').filter({ has: page.getByRole('heading', { name: 'Bharath Selvam' }) });
    await expect(founder.locator('p')).toHaveText([
        "A B.Com graduate with a creative mind and a passion for learning beyond boundaries. My journey began in school, where I explored short films through acting, direction and editing. Though life took me on a different path for family responsibilities, my passion for creativity never faded. I've always been curious to try something new, learn new skills and turn ideas into reality.",
        'Today, I bring that passion into filmmaking, video editing, cinematography and creative content writing. What started as a simple idea shared with three people slowly grew into a creative team. With a shared vision, dedication and endless energy, I turned that idea into something bigger.',
        'Today, I proudly stand as the Founder of FOR DM, building stories, creating ideas and bringing visions to life.'
    ]);
    for (const image of await page.locator('.founder-profile img').all()) {
        await image.scrollIntoViewIfNeeded();
        await expect.poll(() => image.evaluate(element => element.complete && element.naturalWidth > 0 && element.currentSrc.endsWith('.webp'))).toBe(true);
        await expect(image).toHaveAttribute('loading', 'lazy');
    }
    await expectNoOverflow(page);
    expect(errors).toEqual([]);
});
