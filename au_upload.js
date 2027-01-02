// ==========================================
// AU Esportz — SHARED IMAGE COMPRESS & UPLOAD (Worker -> ImgBB)
// ==========================================

(function () {
    'use strict';

    // The Worker URL is saved by the Main Admin in ap_wallet -> Image Settings
    // (Firestore app_settings/endpoints.imageWorkerUrl, public read, URL only).
    // You may still paste a fixed https URL below; a fixed URL wins over the admin setting.
    const FIXED_WORKER_URL = 'PASTE_WORKER_URL_HERE';
    let WORKER_URL = FIXED_WORKER_URL;
    let urlState = 'loading';      // 'loading' | 'ready' | 'missing'
    let urlLoadedAt = 0;
    window.AU_UPLOAD_URL = WORKER_URL;

    const MAX_RAW_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB before compression
    const MAX_COMPRESSED_BYTES = 1024 * 1024;    // 1 MB after compression
    const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

    function isSafeHttpsUrl(url) {
        if (typeof url !== 'string') return false;
        const trimmed = url.trim();
        if (!trimmed) return false;
        try {
            return new URL(trimmed).protocol === 'https:';
        } catch (_) {
            return false;
        }
    }

    function isUploadUrlConfigured(url) {
        return typeof url === 'string' &&
            url.trim() !== '' &&
            !/^PASTE_/i.test(url.trim()) &&
            isSafeHttpsUrl(url);
    }

    function getFirestore() {
        if (window.fs) return window.fs;
        if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length) return firebase.firestore();
        return null;
    }

    // Reads the Worker URL saved by the admin (cached 5 minutes). Never throws.
    async function ensureWorkerUrl() {
        if (isUploadUrlConfigured(FIXED_WORKER_URL)) {
            WORKER_URL = FIXED_WORKER_URL;
            urlState = 'ready';
            return true;
        }
        if (urlState === 'ready' && Date.now() - urlLoadedAt < 5 * 60 * 1000) return true;
        try {
            const fs = getFirestore();
            if (!fs) { if (urlState !== 'ready') urlState = 'loading'; return urlState === 'ready'; }
            const snap = await fs.collection('app_settings').doc('endpoints').get();
            const url = snap.exists ? String((snap.data() || {}).imageWorkerUrl || '').trim().replace(/\/+$/, '') : '';
            if (isUploadUrlConfigured(url)) {
                WORKER_URL = url;
                window.AU_UPLOAD_URL = url;
                urlState = 'ready';
                urlLoadedAt = Date.now();
                return true;
            }
            urlState = 'missing';
            return false;
        } catch (_) {
            if (urlState !== 'ready') urlState = 'missing';
            return urlState === 'ready';
        }
    }

    // Quick check used by pages before uploading. While the URL is still being read we say "ready";
    // the upload itself waits for the URL and reports UPLOAD_NOT_READY if it is really missing.
    window.auIsUploadReady = function () {
        if (urlState === 'loading') return true;
        return urlState === 'ready' && isUploadUrlConfigured(WORKER_URL);
    };

    // Start reading the URL soon after the page loads (firebase is initialised by then).
    setTimeout(function () { ensureWorkerUrl(); }, 1500);

    function compressImageToBlob(file, maxDim, quality) {
        return new Promise(function (resolve, reject) {
            const reader = new FileReader();
            reader.onerror = function () { reject(new Error('READ_FAILED')); };
            reader.onload = function (ev) {
                const img = new Image();
                img.onerror = function () { reject(new Error('INVALID_IMAGE')); };
                img.onload = function () {
                    let width = img.width;
                    let height = img.height;
                    if (width > height) {
                        if (width > maxDim) {
                            height = Math.round(height * (maxDim / width));
                            width = maxDim;
                        }
                    } else if (height > maxDim) {
                        width = Math.round(width * (maxDim / height));
                        height = maxDim;
                    }
                    const canvas = document.createElement('canvas');
                    canvas.width = Math.max(1, width);
                    canvas.height = Math.max(1, height);
                    const ctx = canvas.getContext('2d');
                    // JPEG has no transparency: paint white first so transparent PNG logos do not turn black
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                    canvas.toBlob(function (blob) {
                        if (!blob) return reject(new Error('COMPRESS_FAILED'));
                        resolve(blob);
                    }, 'image/jpeg', quality);
                };
                img.src = ev.target.result;
            };
            reader.readAsDataURL(file);
        });
    }

    window.auUploadCompressedImage = async function (file, maxDim, quality) {
        if (!(await ensureWorkerUrl()) || !isUploadUrlConfigured(WORKER_URL)) {
            throw new Error('UPLOAD_NOT_READY');
        }
        if (!file) throw new Error('NO_FILE');
        if (ALLOWED_IMAGE_TYPES.indexOf(file.type) === -1) {
            throw new Error('INVALID_TYPE');
        }
        if (file.size > MAX_RAW_IMAGE_BYTES) {
            throw new Error('FILE_TOO_LARGE');
        }

        const auth = window.auth || (typeof firebase !== 'undefined' && firebase.apps.length ? firebase.auth() : null);
        const user = auth && auth.currentUser;
        if (!user) throw new Error('NOT_SIGNED_IN');

        const blob = await compressImageToBlob(file, maxDim || 512, quality || 0.8);
        if (blob.size > MAX_COMPRESSED_BYTES) {
            throw new Error('COMPRESSED_TOO_LARGE');
        }

        const idToken = await user.getIdToken();
        const formData = new FormData();
        formData.append('image', blob, 'upload.jpg');

        const response = await fetch(WORKER_URL.trim(), {
            method: 'POST',
            headers: {
                Authorization: 'Bearer ' + idToken
            },
            body: formData
        });

        let json = null;
        try { json = await response.json(); } catch (_) {}

        if (!response.ok || !json || !isSafeHttpsUrl(json.url)) {
            throw new Error((json && json.error) || 'UPLOAD_FAILED');
        }
        return json.url.trim();
    };
})();
