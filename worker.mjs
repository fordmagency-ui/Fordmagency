const contactPath = '/api/contact';
const recipient = 'fordmagency@gmail.com';
const sender = 'website@fordmagency.com';
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function jsonResponse(body, status = 200, headers = {}) {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            'Cache-Control': 'no-store',
            'Content-Type': 'application/json; charset=utf-8',
            ...headers
        }
    });
}

function readField(form, name, maxLength) {
    const value = form.get(name);
    if (typeof value !== 'string') return null;
    const normalized = value.replace(/\u0000/g, '').trim();
    return normalized && normalized.length <= maxLength ? normalized : null;
}

async function submitContact(request, env, requestUrl) {
    const origin = request.headers.get('Origin');
    if (origin && origin !== requestUrl.origin) {
        return jsonResponse({ error: 'This form submission is not allowed.' }, 403);
    }

    const contentLength = Number(request.headers.get('Content-Length'));
    if (Number.isFinite(contentLength) && contentLength > 16_384) {
        return jsonResponse({ error: 'Your message is too large.' }, 413);
    }

    const contentType = request.headers.get('Content-Type') || '';
    if (!contentType.startsWith('multipart/form-data') &&
        !contentType.startsWith('application/x-www-form-urlencoded')) {
        return jsonResponse({ error: 'Please submit the contact form.' }, 415);
    }

    let form;
    try {
        form = await request.formData();
    } catch (error) {
        return jsonResponse({ error: 'The submitted form could not be read.' }, 400);
    }

    if (readField(form, 'Website', 200)) {
        return jsonResponse({ error: 'Please retry the form.' }, 400);
    }

    const name = readField(form, 'Name', 100);
    const email = readField(form, 'Email', 254);
    const phone = readField(form, 'Phone', 40);
    const message = readField(form, 'Message', 5000);
    if (!name || !email || !phone || !message || !emailPattern.test(email)) {
        return jsonResponse({ error: 'Please check the form fields and try again.' }, 400);
    }

    // Wrangler's local email binding resolves successfully without delivering mail.
    if (['localhost', '127.0.0.1', '[::1]'].includes(requestUrl.hostname)) {
        return jsonResponse({
            error: 'Your message was not sent. This is a local preview; email delivery is disabled. Please email info@fordmagency.com directly.'
        }, 503);
    }

    if (!env.EMAIL || typeof env.EMAIL.send !== 'function') {
        return jsonResponse({
            error: 'Email delivery is not configured yet. Please email info@fordmagency.com directly.'
        }, 503);
    }

    try {
        await env.EMAIL.send({
            to: recipient,
            from: sender,
            replyTo: { email, name: name.replace(/[\r\n\t]+/g, ' ').trim() },
            subject: 'New enquiry from the FOR DM website',
            text: `Name: ${name}\nEmail: ${email}\nPhone: ${phone}\n\nMessage:\n${message}`
        });
        return jsonResponse({ success: true });
    } catch (error) {
        const code = error && typeof error.code === 'string' ? error.code : 'unknown';
        console.error('Contact form email delivery failed:', code);
        return jsonResponse({
            error: 'We could not send your message. Please try again later or email info@fordmagency.com directly.'
        }, 503);
    }
}

export default {
    async fetch(request, env) {
        const requestUrl = new URL(request.url);
        if (requestUrl.pathname !== contactPath) {
            return env.ASSETS.fetch(request);
        }
        if (request.method !== 'POST') {
            return jsonResponse({ error: 'Use POST to submit the contact form.' }, 405, { Allow: 'POST' });
        }
        return submitContact(request, env, requestUrl);
    }
};
