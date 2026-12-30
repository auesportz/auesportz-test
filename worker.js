// Cloudflare Worker: auesportz-upload
// Required bindings/secrets:
//   - Secret: IMGBB_KEY
//   - KV Namespace binding: UPLOAD_LIMITS

const FIREBASE_PROJECT_ID = 'au-esport-016';
const JWK_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const MAX_BYTES = 1024 * 1024; // 1 MB
const MAX_UPLOADS_PER_HOUR = 10;

const ALLOWED_ORIGINS = new Set([
    'https://auesportz.site',
    'https://auesportz.github.io',
    'https://localhost',
    'http://localhost',
    'capacitor://localhost'
]);

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

let cachedJwks = null;
let cachedJwksExpiry = 0;

function corsHeaders(origin) {
    const allowed = origin && ALLOWED_ORIGINS.has(origin) ? origin : 'https://auesportz.site';
    return {
        'Access-Control-Allow-Origin': allowed,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Vary': 'Origin'
    };
}

function jsonResponse(body, status, origin) {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            'Content-Type': 'application/json',
            ...corsHeaders(origin)
        }
    });
}

function base64UrlToUint8Array(str) {
    const base64 = str.replace(/-/g, '+').replace(/_/g, '/');
    const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
    const bin = atob(base64 + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
}

function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
}

async function getFirebaseJwks() {
    const now = Date.now();
    if (cachedJwks && now < cachedJwksExpiry) return cachedJwks;

    const res = await fetch(JWK_URL);
    if (!res.ok) throw new Error('JWK_FETCH_FAILED');
    const data = await res.json();
    cachedJwks = data.keys || [];
    cachedJwksExpiry = now + 55 * 60 * 1000;
    return cachedJwks;
}

async function verifyFirebaseIdToken(token) {
    const parts = token.split('.');
    if (parts.length !== 3) throw new Error('INVALID_TOKEN');

    const header = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(parts[0])));
    const payload = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(parts[1])));

    if (header.alg !== 'RS256' || !header.kid) throw new Error('INVALID_HEADER');

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== FIREBASE_PROJECT_ID) throw new Error('INVALID_AUD');
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) throw new Error('INVALID_ISS');
    if (!payload.sub || typeof payload.sub !== 'string') throw new Error('INVALID_SUB');
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) throw new Error('TOKEN_EXPIRED');

    const keys = await getFirebaseJwks();
    const jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) throw new Error('KEY_NOT_FOUND');

    const cryptoKey = await crypto.subtle.importKey(
        'jwk',
        jwk,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
    );

    const data = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const sig = base64UrlToUint8Array(parts[2]);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, sig, data);
    if (!valid) throw new Error('BAD_SIGNATURE');

    return payload.sub;
}

function hasValidImageSignature(bytes) {
    if (bytes.length < 12) return false;
    // JPEG: FF D8 FF
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true;
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return true;
    // WEBP: RIFF....WEBP
    if (
        bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
        bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
    ) return true;
    return false;
}

async function checkRateLimit(env, uid) {
    const hourBucket = Math.floor(Date.now() / 3600000);
    const kvKey = `upload:${uid}:${hourBucket}`;

    const rawCount = await env.UPLOAD_LIMITS.get(kvKey);
    const count = rawCount ? (parseInt(rawCount, 10) || 0) : 0;
    if (count >= MAX_UPLOADS_PER_HOUR) return false;

    await env.UPLOAD_LIMITS.put(kvKey, String(count + 1), {
        expirationTtl: 3700
    });
    return true;
}

export default {
    async fetch(request, env) {
        const origin = request.headers.get('Origin') || '';

        if (request.method === 'OPTIONS') {
            if (origin && !ALLOWED_ORIGINS.has(origin)) {
                return new Response('Forbidden', { status: 403 });
            }
            return new Response(null, { status: 204, headers: corsHeaders(origin) });
        }

        if (request.method !== 'POST') {
            return jsonResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, origin);
        }

        if (origin && !ALLOWED_ORIGINS.has(origin)) {
            return jsonResponse({ error: 'FORBIDDEN_ORIGIN' }, 403, origin);
        }

        const authHeader = request.headers.get('Authorization') || '';
        const match = authHeader.match(/^Bearer\s+(.+)$/i);
        if (!match) {
            return jsonResponse({ error: 'UNAUTHORIZED' }, 401, origin);
        }

        let uid;
        try {
            uid = await verifyFirebaseIdToken(match[1].trim());
        } catch (_) {
            return jsonResponse({ error: 'INVALID_TOKEN' }, 401, origin);
        }

        if (!env.IMGBB_KEY || !env.UPLOAD_LIMITS) {
            return jsonResponse({ error: 'SERVER_NOT_CONFIGURED' }, 500, origin);
        }

        let allowed = false;
        try {
            allowed = await checkRateLimit(env, uid);
        } catch (_) {
            return jsonResponse({ error: 'RATE_LIMIT_CHECK_FAILED' }, 500, origin);
        }

        if (!allowed) {
            return jsonResponse({ error: 'RATE_LIMIT_EXCEEDED' }, 429, origin);
        }

        let fileBuffer;
        const contentType = request.headers.get('Content-Type') || '';
        try {
            if (contentType.includes('multipart/form-data')) {
                const form = await request.formData();
                const file = form.get('image');
                if (!file || typeof file.arrayBuffer !== 'function') {
                    return jsonResponse({ error: 'MISSING_IMAGE' }, 400, origin);
                }
                if (file.type && !ALLOWED_MIMES.has(file.type)) {
                    return jsonResponse({ error: 'INVALID_TYPE' }, 415, origin);
                }
                fileBuffer = await file.arrayBuffer();
            } else if (ALLOWED_MIMES.has(contentType.split(';')[0].trim())) {
                fileBuffer = await request.arrayBuffer();
            } else {
                return jsonResponse({ error: 'INVALID_CONTENT_TYPE' }, 415, origin);
            }
        } catch (_) {
            return jsonResponse({ error: 'BAD_BODY' }, 400, origin);
        }

        if (!fileBuffer || fileBuffer.byteLength === 0 || fileBuffer.byteLength > MAX_BYTES) {
            return jsonResponse({ error: 'FILE_TOO_LARGE' }, 413, origin);
        }

        const bytes = new Uint8Array(fileBuffer);
        if (!hasValidImageSignature(bytes)) {
            return jsonResponse({ error: 'INVALID_IMAGE_FILE' }, 415, origin);
        }

        const imgbbForm = new FormData();
        imgbbForm.append('image', arrayBufferToBase64(fileBuffer));

        const imgbbRes = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(env.IMGBB_KEY)}`, {
            method: 'POST',
            body: imgbbForm
        });

        let imgbbJson = null;
        try { imgbbJson = await imgbbRes.json(); } catch (_) {}

        const url = imgbbJson && imgbbJson.data && imgbbJson.data.url;
        if (!imgbbRes.ok || typeof url !== 'string' || !url.startsWith('https://')) {
            return jsonResponse({ error: 'UPSTREAM_UPLOAD_FAILED' }, 502, origin);
        }

        return jsonResponse({ url }, 200, origin);
    }
};
