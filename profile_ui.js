// ==========================================
// AU Esportz — PROFILE UI CONTROLS & HELPERS
// ==========================================

(function () {
    'use strict';

    window.AU_APP_NAME = 'AU Esportz';
    window.auEditFullNameDirty = false;

    // 1. Safe URL & Email Validators
    window.isSafeHttpsUrl = function (url) {
        if (typeof url !== 'string') return false;
        const trimmed = url.trim();
        if (!trimmed) return false;
        try {
            const parsed = new URL(trimmed);
            return parsed.protocol === 'https:';
        } catch (_) {
            return false;
        }
    };

    window.isSafeEmail = function (email) {
        if (typeof email !== 'string') return false;
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    };

    // 2. Field Validation Highlight Helpers
    window.aeroMarkFieldError = function (id) {
        const el = document.getElementById(id);
        if (el) el.classList.add('input-error');
    };

    window.aeroClearFieldError = function (id) {
        const el = document.getElementById(id);
        if (el) el.classList.remove('input-error');
    };

    window.aeroClearFieldErrors = function (ids) {
        (ids || []).forEach(function (id) {
            window.aeroClearFieldError(id);
        });
    };

    window.aeroMarkTeamLogoError = function () {
        const el = document.getElementById('team-logo-circle');
        if (el) el.classList.add('logo-error');
    };

    window.aeroClearTeamLogoError = function () {
        const el = document.getElementById('team-logo-circle');
        if (el) el.classList.remove('logo-error');
    };

    function bindErrorClearListeners() {
        const ids = [
            'edit-fullname', 'edit-ign', 'edit-uid',
            'input-team-name',
            'team-p1-ign', 'team-p1-uid',
            'team-p2-ign', 'team-p2-uid',
            'team-p3-ign', 'team-p3-uid',
            'team-p4-ign', 'team-p4-uid'
        ];
        ids.forEach(function (id) {
            const el = document.getElementById(id);
            if (!el || el.dataset.auErrBound) return;
            el.dataset.auErrBound = '1';
            el.addEventListener('input', function () {
                el.classList.remove('input-error');
                if (id === 'edit-fullname') {
                    window.auEditFullNameDirty = true;
                }
            });
        });
    }

    // 3. Delayed Navigation & Press Animation Helpers
    window.delayedNav = function (url) {
        setTimeout(function () {
            window.location.href = url;
        }, 200);
    };

    window.delayedAction = function (callback) {
        if (typeof callback !== 'function') return;
        setTimeout(callback, 200);
    };

    // 4. Clean White Pill Toast (1.4s Auto-Hide, Safe textContent)
    window.aeroShowToast = function (message) {
        const container = document.getElementById('toast-container');
        if (!container) return;

        const toast = document.createElement('div');
        toast.className = 'bg-white px-6 py-2.5 rounded-full shadow-[0_8px_20px_rgba(11,11,18,0.16)] border border-borderLight flex items-center justify-center toast-animate-bottom mb-2 z-[9999]';

        const span = document.createElement('span');
        span.className = 'text-ink font-black text-xs uppercase tracking-widest';
        span.textContent = String(message || '').trim();
        toast.appendChild(span);

        container.appendChild(toast);

        setTimeout(function () {
            toast.style.opacity = '0';
            toast.style.transform = 'translateY(16px)';
            toast.style.transition = 'all 0.25s ease';
            setTimeout(function () { toast.remove(); }, 260);
        }, 1400);
    };

    window.showToastNotification = function (title, message) {
        window.aeroShowToast(message || title || '');
    };

    // 5. Clipboard Copy Helper (with textarea fallback)
    window.aeroCopyText = async function (text, toastMsg) {
        const value = String(text || '').trim();
        if (!value) return false;
        try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                await navigator.clipboard.writeText(value);
                window.aeroShowToast(toastMsg || 'COPIED');
                return true;
            }
        } catch (_) {}

        try {
            const ta = document.createElement('textarea');
            ta.value = value;
            ta.setAttribute('readonly', '');
            ta.style.position = 'fixed';
            ta.style.top = '-9999px';
            document.body.appendChild(ta);
            ta.select();
            ta.setSelectionRange(0, value.length);
            document.execCommand('copy');
            document.body.removeChild(ta);
            window.aeroShowToast(toastMsg || 'COPIED');
            return true;
        } catch (_) {
            window.aeroShowToast('COPY FAILED');
            return false;
        }
    };

    // 6. Default AU Logo SVG Builder
    function createDefaultAuSvg(bladeId) {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '200 120 830 840');
        svg.setAttribute('class', 'w-full h-full');
        svg.style.transform = 'scale(0.8)';

        const defs = document.createElementNS(ns, 'defs');
        const blade = document.createElementNS(ns, 'path');
        blade.setAttribute('id', bladeId);
        blade.setAttribute('d', 'M332,790 C365,835 405,862 449,881 L370,996 C320,1020 230,1015 185,998 Z');
        defs.appendChild(blade);
        svg.appendChild(defs);

        const g = document.createElementNS(ns, 'g');
        g.setAttribute('fill', '#ffffff');

        const p1 = document.createElementNS(ns, 'path');
        p1.setAttribute('d', 'M240,125 L335,218 C365,248 395,275 425,291 L405,319 V620 C405,725 505,796 626,796 C747,796 847,725 847,620 V319 L827,291 C857,275 887,248 917,218 L1013,125 C998,160 996,190 998,205 C1000,255 1018,295 1043,320 C1020,343 1009,370 1009,400 V630 C970,690 940,730 922,758 C852,850 752,898 626,898 C500,898 400,850 330,758 C312,730 282,690 243,630 V400 C243,370 232,343 210,320 C240,290 254,250 254,200 C254,170 250,145 240,125 Z');
        g.appendChild(p1);

        const p2 = document.createElementNS(ns, 'path');
        p2.setAttribute('d', 'M432,640 L566,415 C580,395 605,388 626,388 C647,388 674,395 688,415 L818,642 C808,690 772,727 732,747 L626,547 L520,747 C480,727 445,690 432,640 Z');
        g.appendChild(p2);

        const u1 = document.createElementNS(ns, 'use');
        u1.setAttribute('href', '#' + bladeId);
        g.appendChild(u1);

        const u2 = document.createElementNS(ns, 'use');
        u2.setAttribute('href', '#' + bladeId);
        u2.setAttribute('transform', 'translate(1252,0) scale(-1,1)');
        g.appendChild(u2);

        svg.appendChild(g);
        return svg;
    }

    // 7. Avatar Rendering & Loader States
    window.aeroRenderAvatar = function (url) {
        const container = document.getElementById('profile-img-container');
        if (!container) return;
        container.textContent = '';

        if (window.isSafeHttpsUrl(url)) {
            const img = document.createElement('img');
            img.id = 'profile-img';
            img.alt = 'Profile Avatar';
            img.className = 'w-full h-full object-cover';
            img.onerror = function () {
                container.textContent = '';
                container.classList.add('p-1');
                container.appendChild(createDefaultAuSvg('blade-avatar-fb'));
            };
            img.src = url.trim();
            container.classList.remove('p-1');
            container.appendChild(img);
        } else {
            container.classList.add('p-1');
            container.appendChild(createDefaultAuSvg('blade-avatar-def'));
        }
    };

    window.aeroSetAvatarLoading = function (isLoading) {
        const loader = document.getElementById('profile-avatar-loader');
        const label = document.getElementById('profile-camera-label');
        const input = document.getElementById('img-upload');
        if (loader) loader.classList.toggle('hidden', !isLoading);
        if (input) input.disabled = !!isLoading;
        if (label) {
            label.classList.toggle('opacity-50', !!isLoading);
            label.classList.toggle('pointer-events-none', !!isLoading);
        }
    };

    // 8. Team Logo & Row Rendering + Loader States
    window.aeroRenderTeamRow = function (team) {
        const nameEl = document.getElementById('team-name-display');
        const smallLabel = document.getElementById('team-label-small');
        const iconEl = document.getElementById('display-team-icon');
        const imgEl = document.getElementById('display-team-avatar-img');

        const hasTeam = team && typeof team.name === 'string' && team.name.trim().length >= 2;
        if (nameEl) nameEl.textContent = hasTeam ? team.name.trim() : 'CREATE TEAM';
        if (smallLabel) smallLabel.style.display = hasTeam ? 'none' : '';

        if (hasTeam && window.isSafeHttpsUrl(team.logoUrl)) {
            if (iconEl) iconEl.classList.add('hidden');
            if (imgEl) {
                imgEl.onerror = function () {
                    imgEl.classList.add('hidden');
                    if (iconEl) iconEl.classList.remove('hidden');
                };
                imgEl.src = team.logoUrl.trim();
                imgEl.classList.remove('hidden');
            }
        } else {
            if (imgEl) {
                imgEl.src = '';
                imgEl.classList.add('hidden');
            }
            if (iconEl) iconEl.classList.remove('hidden');
        }
    };

    window.aeroRenderTeamFormLogo = function (logoUrl) {
        const iconEl = document.getElementById('team-avatar-icon');
        const imgEl = document.getElementById('team-avatar-img-tag');
        if (window.isSafeHttpsUrl(logoUrl)) {
            if (iconEl) iconEl.classList.add('hidden');
            if (imgEl) {
                imgEl.onerror = function () {
                    imgEl.classList.add('hidden');
                    if (iconEl) iconEl.classList.remove('hidden');
                };
                imgEl.src = logoUrl.trim();
                imgEl.classList.remove('hidden');
            }
        } else {
            if (imgEl) {
                imgEl.src = '';
                imgEl.classList.add('hidden');
            }
            if (iconEl) iconEl.classList.remove('hidden');
        }
    };

    window.aeroSetTeamLogoLoading = function (isLoading) {
        const loader = document.getElementById('team-logo-loader');
        const label = document.getElementById('team-camera-label');
        const input = document.getElementById('team-logo-upload');
        const saveBtn = document.getElementById('btn-save-team');
        if (loader) loader.classList.toggle('hidden', !isLoading);
        if (input) input.disabled = !!isLoading;
        if (saveBtn) saveBtn.disabled = !!isLoading;
        if (label) {
            label.classList.toggle('opacity-50', !!isLoading);
            label.classList.toggle('pointer-events-none', !!isLoading);
        }
    };

    // 9. Screen Navigation
    window.aeroOpenScreen = function (id) {
        const target = document.getElementById(id);
        if (!target) return;
        const main = document.getElementById('screen-profile-main');
        if (main) main.classList.add('hidden');
        target.classList.remove('hidden');
        bindErrorClearListeners();
        if (id === 'screen-create-team' && typeof window.populateCreateTeamForm === 'function') {
            window.populateCreateTeamForm();
        }
    };

    window.aeroCloseScreen = function (id) {
        const target = document.getElementById(id);
        if (!target) return;
        target.classList.add('hidden');
        const main = document.getElementById('screen-profile-main');
        if (main) main.classList.remove('hidden');
    };

    window.openPageScreen = window.aeroOpenScreen;
    window.closePageScreen = window.aeroCloseScreen;

    // 10. Edit Profile Modal
    window.aeroResolveProfileEmail = function () {
        const state = window.auProfileState || {};
        if (state.email && String(state.email).trim()) {
            return String(state.email).trim();
        }
        const authUser = window.auth && window.auth.currentUser;
        if (authUser && authUser.email && String(authUser.email).trim()) {
            return String(authUser.email).trim();
        }
        try {
            const cached = localStorage.getItem('aero_email');
            if (cached && String(cached).trim()) {
                return String(cached).trim();
            }
        } catch (_) {}
        return '';
    };

    window.aeroResolveProfileUsername = function () {
        const state = window.auProfileState || {};
        if (state.username && String(state.username).trim()) {
            return String(state.username).trim().toLowerCase();
        }
        try {
            const cached = localStorage.getItem('aero_username');
            if (cached && String(cached).trim()) {
                return String(cached).trim().toLowerCase();
            }
        } catch (_) {}
        return '';
    };

    window.aeroSyncEditProfileModal = function (isOpening) {
        const modal = document.getElementById('modal-edit-profile');
        if (!isOpening && (!modal || modal.classList.contains('hidden'))) {
            return;
        }

        const state = window.auProfileState || {};
        const loadState = window.auProfileLoadState || 'loading';
        const fullNameInput = document.getElementById('edit-fullname');
        const userInput = document.getElementById('edit-username-locked');
        const emailInput = document.getElementById('edit-email-locked');
        const ignInput = document.getElementById('edit-ign');
        const uidInput = document.getElementById('edit-uid');
        const saveBtn = document.getElementById('btn-save-profile');

        const username = window.aeroResolveProfileUsername();
        const email = window.aeroResolveProfileEmail();

        if (userInput) {
            if (username) {
                userInput.value = username;
                userInput.classList.add('lowercase');
            } else {
                userInput.classList.remove('lowercase');
                userInput.value = (loadState === 'loading') ? 'Loading...' : 'Not available';
            }
        }

        if (emailInput) {
            if (email) {
                emailInput.value = email;
            } else {
                emailInput.value = (loadState === 'loading') ? 'Loading...' : 'Not available';
            }
        }

        if (fullNameInput) {
            if (isOpening) {
                if (state.fullName) {
                    fullNameInput.value = state.fullName;
                    fullNameInput.placeholder = 'Enter your full name';
                } else if (loadState === 'loading') {
                    fullNameInput.value = '';
                    fullNameInput.placeholder = 'Loading...';
                } else {
                    fullNameInput.value = '';
                    fullNameInput.placeholder = 'Enter your full name';
                }
            } else {
                if (!window.auEditFullNameDirty && state.fullName) {
                    fullNameInput.value = state.fullName;
                }
                if (loadState !== 'loading') {
                    fullNameInput.placeholder = 'Enter your full name';
                }
            }
        }

        if (isOpening) {
            if (ignInput) ignInput.value = state.ign || '';
            if (uidInput) uidInput.value = state.ffUid || '';
        }

        if (saveBtn) {
            saveBtn.disabled = (loadState === 'loading' || (loadState === 'error' && !state.uid));
        }
    };

    window.aeroOpenEditProfile = function () {
        window.auEditFullNameDirty = false;
        bindErrorClearListeners();
        window.aeroClearFieldErrors(['edit-fullname', 'edit-ign', 'edit-uid']);
        window.aeroSyncEditProfileModal(true);

        const modal = document.getElementById('modal-edit-profile');
        if (modal) modal.classList.remove('hidden');
    };

    window.aeroCloseEditProfile = function () {
        const modal = document.getElementById('modal-edit-profile');
        if (modal) modal.classList.add('hidden');
    };

    window.openEditProfile = window.aeroOpenEditProfile;
    window.closeEditProfile = window.aeroCloseEditProfile;

    // 11. Logout Modal
    window.aeroConfirmLogout = function () {
        const modal = document.getElementById('modal-logout');
        if (modal) modal.classList.remove('hidden');
    };

    window.aeroCloseLogout = function () {
        const modal = document.getElementById('modal-logout');
        if (modal) modal.classList.add('hidden');
    };

    window.confirmLogout = window.aeroConfirmLogout;
    window.closeLogoutModal = window.aeroCloseLogout;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindErrorClearListeners);
    } else {
        bindErrorClearListeners();
    }
})();
