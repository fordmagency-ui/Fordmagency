import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../worker.mjs';

function formRequest(overrides = {}, origin = 'https://fordmagency.com', url = 'https://fordmagency.com/api/contact') {
    const values = {
        Name: 'Ada Lovelace',
        Email: 'ada@example.com',
        Phone: '+1 555 123 4567',
        Message: 'I would like to discuss a new project.',
        Website: '',
        ...overrides
    };
    const form = new FormData();
    for (const [name, value] of Object.entries(values)) form.append(name, value);
    return new Request(url, {
        method: 'POST',
        headers: { Origin: origin },
        body: form
    });
}

test('contact submissions send to the business inbox and set reply-to', async () => {
    let sent;
    const response = await worker.fetch(formRequest(), {
        EMAIL: {
            send: async message => {
                sent = message;
                return { messageId: 'message-id' };
            }
        }
    });

    assert.equal(response.status, 200);
    assert.equal(sent.to, 'fordmagency@gmail.com');
    assert.equal(sent.from, 'website@fordmagency.com');
    assert.deepEqual(sent.replyTo, { email: 'ada@example.com', name: 'Ada Lovelace' });
    assert.match(sent.text, /I would like to discuss a new project\./);
});

test('invalid submissions do not send email', async () => {
    let sent = false;
    const response = await worker.fetch(formRequest({ Email: 'not-an-email' }), {
        EMAIL: { send: async () => { sent = true; } }
    });

    assert.equal(response.status, 400);
    assert.equal(sent, false);
});

test('cross-origin submissions are rejected', async () => {
    let sent = false;
    const response = await worker.fetch(formRequest({}, 'https://attacker.example'), {
        EMAIL: { send: async () => { sent = true; } }
    });

    assert.equal(response.status, 403);
    assert.equal(sent, false);
});

test('email service failures return an explicit error', async () => {
    const response = await worker.fetch(formRequest(), {
        EMAIL: { send: async () => { throw new Error('provider unavailable'); } }
    });

    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /could not send/i);
});

test('local preview never reports simulated email delivery as success', async () => {
    for (const origin of ['http://127.0.0.1:8787', 'http://localhost:8787', 'http://[::1]:8787']) {
        let sent = false;
        const response = await worker.fetch(formRequest({}, origin, `${origin}/api/contact`), {
            EMAIL: { send: async () => { sent = true; return { messageId: 'simulated' }; } }
        });

        assert.equal(response.status, 503);
        const result = await response.json();
        assert.match(result.error, /message was not sent.*local preview/i);
        assert.equal(result.success, undefined);
        assert.equal(sent, false);
    }
});

test('non-contact requests are served from static assets', async () => {
    const request = new Request('https://fordmagency.com/');
    const response = await worker.fetch(request, {
        ASSETS: { fetch: async received => {
            assert.equal(received, request);
            return new Response('homepage');
        } }
    });

    assert.equal(await response.text(), 'homepage');
});
