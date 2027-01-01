// ==========================================
// AU Esportz — MINI ADMIN HOME, PROFILE & NAVIGATION (FIRESTORE)
// ==========================================

(function () {
    'use strict';

    let profileBoundUid = null;
    let profileListenerAttached = false;
    let savingProfile = false;

    function cacheKey(uid) {
        return 'mini_profile_cache_' + uid;
    }

    function readCache(uid) {
        try {
            const raw = localStorage.getItem(cacheKey(uid));
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            return {
                name: typeof parsed.name === 'string' ? parsed.name.trim() : '',
                whatsappUrl: window.miniIsSafeHttpsUrl(parsed.whatsappUrl) ? parsed.whatsappUrl.trim() : ''
            };
        } catch (_) {
            return null;
        }
    }

    function writeCache(uid, profile) {
        try {
            localStorage.setItem(cacheKey(uid), JSON.stringify({
                name: profile.name || '',
                whatsappUrl: profile.whatsappUrl || ''
            }));
        } catch (_) {}
    }

    function renderHomeProfile() {
        const ctx = window.MiniCtx || {};
        const prof = ctx.profile || {};
        const hostName = String(ctx.hostName || '').trim();
        const displayName = String(prof.name || '').trim() || hostName || 'ADMIN';
        const waUrl = window.miniIsSafeHttpsUrl(prof.whatsappUrl) ? prof.whatsappUrl.trim() : '';

        const headerNameEl = document.getElementById('header-admin-name');
        if (headerNameEl) headerNameEl.textContent = displayName;

        const hostEl = document.getElementById('display-host-name');
        if (hostEl) hostEl.textContent = hostName || 'NOT SET';

        const cardNameEl = document.getElementById('display-admin-name');
        if (cardNameEl) cardNameEl.textContent = displayName;

        const waLink = document.getElementById('display-whatsapp-link');
        const waEmpty = document.getElementById('display-whatsapp-empty');
        if (waLink && waEmpty) {
            if (waUrl) {
                waLink.href = waUrl;
                waLink.classList.remove('hidden');
                waEmpty.classList.add('hidden');
            } else {
                waLink.href = '#';
                waLink.classList.add('hidden');
                waEmpty.classList.remove('hidden');
            }
        }
    }

    function attachProfileListener() {
        const uid = window.MiniCtx && window.MiniCtx.uid;
        if (!uid || !window.fs) return;
        if (profileListenerAttached && profileBoundUid === uid) return;

        profileBoundUid = uid;
        profileListenerAttached = true;

        const cached = readCache(uid);
        if (cached && !window.MiniCtx.profile.name && !window.MiniCtx.profile.whatsappUrl) {
            window.MiniCtx.profile = cached;
            renderHomeProfile();
        }

        const unsub = window.fs.collection('mini_profiles').doc(uid).onSnapshot(function (snap) {
            const d = snap.exists ? (snap.data() || {}) : {};
            const nextProfile = {
                name: typeof d.name === 'string' ? d.name.trim() : '',
                whatsappUrl: window.miniIsSafeHttpsUrl(d.whatsappUrl) ? d.whatsappUrl.trim() : ''
            };
            window.MiniCtx.profile = nextProfile;
            writeCache(uid, nextProfile);
            renderHomeProfile();
            window.miniNotifyCtxChange();
        }, function (err) {
            console.error('mini_profiles listener error:', err && err.code, err && err.message);
        });

        window.miniAddUnsub(unsub);
    }

    window.openEditProfileModal = function () {
        const ctx = window.MiniCtx || {};
        const prof = ctx.profile || {};

        const hostInput = document.getElementById('input-host-name');
        const nameInput = document.getElementById('input-admin-name');
        const waInput = document.getElementById('input-admin-whatsapp');
        const modal = document.getElementById('edit-profile-modal');

        if (hostInput) {
            hostInput.value = ctx.hostName || '';
            hostInput.disabled = true;
        }
        if (nameInput) {
            nameInput.value = prof.name || ctx.hostName || '';
        }
        if (waInput) {
            waInput.value = prof.whatsappUrl || '';
        }
        if (modal) modal.classList.remove('hidden');
    };

    window.closeEditProfileModal = function () {
        const modal = document.getElementById('edit-profile-modal');
        if (modal) modal.classList.add('hidden');
    };

    window.saveAdminProfile = async function () {
        if (savingProfile) return;
        const uid = window.MiniCtx && window.MiniCtx.uid;
        if (!uid || !window.fs) return;

        const nameEl = document.getElementById('input-admin-name');
        const waEl = document.getElementById('input-admin-whatsapp');
        const saveBtn = document.getElementById('btn-save-mini-profile');

        const name = (nameEl ? nameEl.value : '').trim();
        const whatsappUrl = (waEl ? waEl.value : '').trim();

        if (name.length < 2 || name.length > 40) {
            window.miniToast('NAME: 2-40 CHARS');
            if (nameEl) nameEl.focus();
            return;
        }
        if (!window.miniIsSafeHttpsUrl(whatsappUrl) || whatsappUrl.length > 300) {
            window.miniToast('VALID HTTPS WHATSAPP URL');
            if (waEl) waEl.focus();
            return;
        }

        savingProfile = true;
        if (saveBtn) saveBtn.disabled = true;

        try {
            await window.fs.collection('mini_profiles').doc(uid).set({
                name: name,
                whatsappUrl: whatsappUrl,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            });

            window.MiniCtx.profile = { name: name, whatsappUrl: whatsappUrl };
            writeCache(uid, window.MiniCtx.profile);
            renderHomeProfile();
            window.closeEditProfileModal();
            window.miniNotifyCtxChange();
            window.miniToast('PROFILE SAVED');
        } catch (err) {
            console.error('Save mini profile error:', err && err.code, err && err.message);
            window.miniToast(err && err.code === 'permission-denied' ? 'PERMISSION DENIED' : 'SAVE FAILED');
        } finally {
            savingProfile = false;
            if (saveBtn) saveBtn.disabled = false;
        }
    };

    window.switchTab = function (tabId) {
        const tabs = ['home', 'tasks', 'tools', 'wallet'];
        const target = tabs.indexOf(tabId) !== -1 ? tabId : 'home';

        document.querySelectorAll('.tab-content').forEach(function (el) {
            el.classList.remove('block');
            el.classList.add('hidden');
        });

        const selected = document.getElementById('tab-' + target);
        if (selected) {
            selected.classList.remove('hidden');
            selected.classList.add('block');
        }

        const topHeader = document.getElementById('home-top-header');
        if (topHeader) {
            topHeader.classList.toggle('hidden', target !== 'home');
        }

        document.querySelectorAll('.nav-item').forEach(function (el) {
            el.classList.remove('active');
        });
        const navBtn = document.getElementById('nav-' + target);
        if (navBtn) navBtn.classList.add('active');

        if (target === 'tools' && window.MiniTools && typeof window.MiniTools.init === 'function') {
            window.MiniTools.init();
        }
        if (target === 'wallet' && window.MiniWallet && typeof window.MiniWallet.init === 'function') {
            window.MiniWallet.init();
        }
    };

    window.MiniHome = {
        init: function () {
            // Remove legacy Realtime DB cache keys
            ['mini_admin_profile', 'mini_remote_host_name', 'mini_remote_is_mini'].forEach(function (k) {
                try { localStorage.removeItem(k); } catch (_) {}
            });
            attachProfileListener();
            renderHomeProfile();
            window.miniOnCtxChange(renderHomeProfile);
        }
    };
})();
