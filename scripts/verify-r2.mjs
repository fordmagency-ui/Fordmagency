import { createHash } from 'node:crypto';
import { media, r2BaseUrl } from './build-pages.mjs';

const originals = {
    'lingesh.png': {
        size: 26991775,
        sha256: '809926dc61ec7003bfe7618f92debf7954744b7af4a3ccc45f6e46776fd45a22'
    },
    'Marketing 2.mp4': {
        size: 45598711,
        sha256: '1eb7fbceed1b7e5cd3117a397f50288b26ba6283d4abc5bed6a260d2d92b3d90',
        tailSha256: '243d35e7b84ecfa53e45a698f2c8efb1cf8437fd6f70e3fd5a251ec7b9863605'
    },
    'V-4.mp4': {
        size: 32566279,
        sha256: 'e62ba960c3922953f59832cdb24ab21f79e25b968ff73198abadc23895a4527f',
        tailSha256: 'c25b42a5a3dc48556d7878c09f1125ad458a6c9bf500f8d0ea590368dabc4852'
    },
    'V-5.mp4': {
        size: 84413471,
        sha256: '92233c2a588a7652c36f794aa71ec0fbba4f5084d0120804ede673800e0f15ce',
        tailSha256: 'f1c5da87d16923b34188ee9a9e57fe2e1cd74fa4c4ce64883d3c566bec69794f'
    },
    'V-6.mp4': {
        size: 119217765,
        sha256: '0c24b28ec5c4b0b538dc4d042372a08ff52641a6f41993cfb172b190d53f0a0e',
        tailSha256: '487ebfa6a5687f00cf648fbbc80d335e67af9457c4ba245be1af849d37a47b24'
    },
    'V-7.mp4': {
        size: 95532538,
        sha256: 'abefcc00ef8fb30a055e2a03f46b6be2dbe653451a326fe429dfe211d0c4f765',
        tailSha256: 'f0adb7049e82d5cedd9c3196d0afcc883e661a0f40011add2ef2e693c7129328'
    }
};
const args = process.argv.slice(2);
if (args.length !== 0) {
    throw new Error('Usage: node scripts/verify-r2.mjs');
}

for (const asset of media) {
    const original = originals[asset.key];
    if (!original) throw new Error(`No verified integrity baseline for: ${asset.key}`);
    const { size } = original;
    const url = `${r2BaseUrl}/${encodeURIComponent(asset.key)}`;
    const contentType = asset.key.endsWith('.png') ? 'image/png' : 'video/mp4';
    const response = await fetch(url, { signal: AbortSignal.timeout(300000) });
    if (response.status !== 200 || !response.body ||
        response.headers.get('content-type')?.split(';')[0] !== contentType ||
        Number(response.headers.get('content-length')) !== size) {
        await response.body?.cancel();
        throw new Error(`R2 object status, type, or size differs from the original: ${url}`);
    }
    const remoteHash = createHash('sha256');
    let downloaded = 0;
    for await (const chunk of response.body) {
        remoteHash.update(chunk);
        downloaded += chunk.length;
    }
    if (downloaded !== size || remoteHash.digest('hex') !== original.sha256) {
        throw new Error(`R2 file differs from its verified original integrity baseline: ${url}`);
    }
    if (contentType === 'video/mp4') {
        const start = Math.max(0, size - 1024);
        const range = await fetch(url, {
            headers: { Range: `bytes=${start}-${size - 1}` },
            signal: AbortSignal.timeout(30000)
        });
        if (range.status !== 206 ||
            range.headers.get('content-range') !== `bytes ${start}-${size - 1}/${size}`) {
            await range.body?.cancel();
            throw new Error(`R2 video seeking is unavailable: ${url}`);
        }
        const bytes = Buffer.from(await range.arrayBuffer());
        if (bytes.length !== size - start ||
            createHash('sha256').update(bytes).digest('hex') !== original.tailSha256) {
            throw new Error(`R2 video Range bytes differ: ${url}`);
        }
    }
    console.log(`Verified ${asset.key}: ${size} bytes, matching SHA-256, correct content type${contentType === 'video/mp4' ? ', and working video seeking' : ''}.`);
}
console.log('All six R2 objects match their recorded original integrity baselines.');
