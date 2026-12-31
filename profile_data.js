// ==========================================
// AU Esportz — PROFILE FIRESTORE & DATA LOGIC
// ==========================================

(function () {
    'use strict';

    const APP_CONFIG_CACHE_KEY = 'au_app_config_cache_v1';

    // old_profile.html had an empty #about-tags-container (populated from app_settings/app_config/about).
    // Paste old About Us sections here as { title, desc, hasEmail, email } when provided.
    const DEFAULT_ABOUT_SECTIONS = [];

    // Firebase initialization (same web config as index.html)
    const firebaseConfig = {
        apiKey: 'AIzaSyBF2FID4SXBjvfeIYD5J2yQTsIQ3mSjEfk',
        authDomain: 'au-esport-016.firebaseapp.com',
        projectId: 'au-esport-016',
        storageBucket: 'au-esport-016.firebasestorage.app',
        messagingSenderId: '211192555070',
        appId: '1:211192555070:web:d95dcc3a7318c4c9e9536f'
    };

    if (!firebase.apps.length) {
        firebase.initializeApp(firebaseConfig);
    }

    window.auth = firebase.auth();
    window.fs = firebase.firestore();

    // Shared runtime profile state
    window.auProfileLoadState = 'loading';
    window.auProfileState = {
        uid: null,
        fullName: '',
        username: '',
        email: '',
        ign: '',
        ffUid: '',
        avatarUrl: '',
        team: null
    };

    let pendingTeamLogoUrl = '';
    let isTeamLogoUploading = false;
    const unsubscribers = [];

    function cleanupListeners() {
        while (unsubscribers.length) {
            const unsub = unsubscribers.pop();
            try { if (typeof unsub === 'function') unsub(); } catch (_) {}
        }
        if (typeof window.auSupportCleanup === 'function') {
            window.auSupportCleanup();
        }
    }

    window.addEventListener('beforeunload', cleanupListeners);

    // ==========================================
    // RENDER PROFILE, WALLET & STATS
    // ==========================================
    function paintUserIdentity() {
        const s = window.auProfileState;
        const nameEl = document.getElementById('profile-name');
        const userEl = document.getElementById('profile-username');
        const emailEl = document.getElementById('profile-email');
        if (nameEl) nameEl.textContent = s.fullName || 'USER';
        if (userEl) userEl.textContent = (s.username || '').toLowerCase();
        if (emailEl) emailEl.textContent = s.email || '';
    }

    function paintPlayerProfile() {
        const s = window.auProfileState;
        const ignEl = document.getElementById('profile-ign');
        const uidEl = document.getElementById('profile-uid');
        if (ignEl) ignEl.textContent = s.ign || 'Not Set';
        if (uidEl) uidEl.textContent = s.ffUid || 'Not Set';

        window.aeroRenderAvatar(s.avatarUrl);
        window.aeroRenderTeamRow(s.team);
    }

    function paintWalletAndStats(deposit, winning) {
        const dep = Number(deposit) || 0;
        const win = Number(winning) || 0;
        const total = dep + win;

        document.querySelectorAll('.wallet-balance-text').forEach(function (el) {
            el.textContent = '₹ ' + total;
        });

        const matchesEl = document.getElementById('stat-matches');
        const booyahsEl = document.getElementById('stat-booyahs');
        const winningsEl = document.getElementById('stat-winnings');
        if (matchesEl) matchesEl.textContent = '0';
        if (booyahsEl) booyahsEl.textContent = '0';
        if (winningsEl) winningsEl.textContent = String(win);
    }

    // ==========================================
    // SAFE DOM RENDERING FOR APP_CONFIG
    // ==========================================
    function setAboutSocialLink(elementId, url) {
        const el = document.getElementById(elementId);
        if (!el) return;
        el.classList.remove('hidden');
        if (window.isSafeHttpsUrl(url)) {
            el.href = url.trim();
            el.target = '_blank';
            el.rel = 'noopener noreferrer';
            el.onclick = null;
        } else {
            el.href = '#';
            el.removeAttribute('target');
            el.onclick = function (e) {
                e.preventDefault();
                window.aeroShowToast('LINK NOT ADDED');
            };
        }
    }

    function renderRulesList(containerId, items) {
        const box = document.getElementById(containerId);
        if (!box) return;
        box.textContent = '';

        const list = Array.isArray(items) ? items : [];
        if (!list.length) {
            const empty = document.createElement('p');
            empty.className = 'text-center text-textMuted text-xs font-bold py-6';
            empty.textContent = 'No content available yet.';
            box.appendChild(empty);
            return;
        }

        list.forEach(function (item) {
            if (!item || typeof item !== 'object') return;
            const card = document.createElement('div');
            card.className = 'bg-white rounded-2xl p-4 shadow-raised border border-white';

            if (item.title) {
                const h4 = document.createElement('h4');
                h4.className = 'text-royalBlue font-black text-sm mb-1.5';
                h4.textContent = String(item.title);
                card.appendChild(h4);
            }
            if (item.desc) {
                const p = document.createElement('p');
                p.className = 'text-ink text-xs leading-relaxed font-medium';
                p.style.whiteSpace = 'pre-line';
                p.textContent = String(item.desc);
                card.appendChild(p);
            }
            box.appendChild(card);
        });
    }

    function renderAboutSection(data) {
        const cfg = data && typeof data === 'object' ? data : {};
        const descEl = document.getElementById('display-about-desc');
        if (descEl && cfg.about_header && cfg.about_header.desc) {
            descEl.textContent = String(cfg.about_header.desc);
        }

        const sl = cfg.about_social_links || {};
        setAboutSocialLink('link-about-ig', sl.instagram);
        setAboutSocialLink('link-about-yt', sl.youtube);
        setAboutSocialLink('link-about-discord', sl.discord);
        setAboutSocialLink('link-about-wa', sl.whatsapp);

        const tagsBox = document.getElementById('about-tags-container');
        if (!tagsBox) return;
        tagsBox.textContent = '';

        const rawAbout = Array.isArray(cfg.about) ? cfg.about : [];
        const hasAdminAbout = rawAbout.some(function (item) {
            return item && typeof item === 'object' && (String(item.title || '').trim() !== '' || String(item.desc || '').trim() !== '');
        });
        const aboutItems = hasAdminAbout ? rawAbout : DEFAULT_ABOUT_SECTIONS;

        aboutItems.forEach(function (item) {
            if (!item || typeof item !== 'object') return;
            const titleText = String(item.title || '').trim();
            const descText = String(item.desc || '').trim();
            if (!titleText && !descText) return;

            const wrap = document.createElement('div');
            wrap.className = 'mb-5 w-full';

            if (titleText) {
                const h4 = document.createElement('h4');
                h4.className = 'text-ink font-black text-[16px] uppercase tracking-wide mb-1';
                h4.textContent = titleText;
                wrap.appendChild(h4);
            }
            if (descText) {
                const p = document.createElement('p');
                p.className = 'text-textMuted text-xs leading-relaxed font-bold whitespace-pre-line mb-1';
                p.textContent = descText;
                wrap.appendChild(p);
            }
            if (item.hasEmail && window.isSafeEmail(item.email)) {
                const cleanEmail = item.email.trim();
                const a = document.createElement('a');
                a.href = 'mailto:' + cleanEmail;
                a.className = 'flex items-center gap-2 mt-1 mb-2 no-underline scale-btn w-fit border border-gray-200 px-3 py-1.5 rounded-full bg-white shadow-sm';

                const iconWrap = document.createElement('div');
                iconWrap.className = 'bg-royalBlue w-6 h-6 rounded-full flex items-center justify-center shrink-0';
                const icon = document.createElement('i');
                icon.className = 'fa-solid fa-envelope text-white text-[10px]';
                iconWrap.appendChild(icon);

                const span = document.createElement('span');
                span.className = 'text-ink font-black text-[12px] tracking-wide';
                span.textContent = cleanEmail;

                a.appendChild(iconWrap);
                a.appendChild(span);
                wrap.appendChild(a);
            }
            tagsBox.appendChild(wrap);
        });
    }

    function renderTutorialSection(rawTutorial) {
        const tutBox = document.getElementById('tutorial-content-box');
        if (!tutBox) return;
        tutBox.textContent = '';

        const list = Array.isArray(rawTutorial) ? rawTutorial : [];
        if (!list.length) {
            const empty = document.createElement('p');
            empty.className = 'text-center text-textMuted text-xs font-bold py-8';
            empty.textContent = 'No tutorials available yet.';
            tutBox.appendChild(empty);
            return;
        }

        const svgNS = 'http://www.w3.org/2000/svg';

        list.forEach(function (item) {
            if (!item || typeof item !== 'object') return;
            const ytLink = window.isSafeHttpsUrl(item.ytLink) ? item.ytLink.trim() : '';
            const thumbUrl = window.isSafeHttpsUrl(item.thumbUrl) ? item.thumbUrl.trim() : '';

            const wrapper = document.createElement('div');
            wrapper.className = 'bg-white rounded-2xl p-3.5 shadow-raised border border-white mb-4';

            const card = document.createElement('div');
            card.className = 'w-full h-44 rounded-xl border border-borderLight flex items-center justify-center relative overflow-hidden mb-3 group cursor-pointer bg-[#7A7A7A] scale-btn';
            if (ytLink) {
                card.addEventListener('click', function () {
                    window.open(ytLink, '_blank', 'noopener,noreferrer');
                });
            }

            const poster = document.createElement('div');
            poster.className = 'w-full h-full bg-[#7A7A7A] flex items-center justify-center pointer-events-none';

            const posterSvg = document.createElementNS(svgNS, 'svg');
            posterSvg.setAttribute('viewBox', '0 0 1000 440');
            posterSvg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
            posterSvg.setAttribute('role', 'img');
            posterSvg.setAttribute('aria-label', 'AU Esportz');
            posterSvg.setAttribute('class', 'w-full h-full block');

            const textEl = document.createElementNS(svgNS, 'text');
            textEl.setAttribute('x', '0');
            textEl.setAttribute('y', '0');
            textEl.setAttribute('text-anchor', 'middle');
            textEl.setAttribute('textLength', '845');
            textEl.setAttribute('lengthAdjust', 'spacingAndGlyphs');
            textEl.setAttribute('fill', '#FFFFFF');
            textEl.setAttribute('transform', 'translate(482, 290) skewX(-13)');
            textEl.style.fontFamily = "'Teko', sans-serif";
            textEl.style.fontWeight = '700';
            textEl.style.fontSize = '235px';
            textEl.style.textTransform = 'none';
            textEl.style.filter = 'drop-shadow(0 4px 10px rgba(0,0,0,0.22))';
            textEl.textContent = 'AU Esportz';

            posterSvg.appendChild(textEl);
            poster.appendChild(posterSvg);
            card.appendChild(poster);

            if (thumbUrl) {
                const img = document.createElement('img');
                img.alt = item.title ? String(item.title) : 'Tutorial Thumbnail';
                img.className = 'w-full h-full object-cover opacity-0 transition-opacity duration-300 pointer-events-none absolute inset-0 z-[1]';
                img.onload = function () {
                    img.classList.remove('opacity-0');
                    img.classList.add('opacity-100');
                };
                img.onerror = function () { img.remove(); };
                img.src = thumbUrl;
                card.appendChild(img);
            }

            const playWrap = document.createElement('div');
            playWrap.className = 'absolute bottom-1.5 right-1.5 z-[3] pointer-events-none';
            const playBtn = document.createElement('div');
            playBtn.className = 'flex items-center justify-center w-[30px] h-[20px] bg-[#FF0000] rounded-md group-hover:scale-110 transition-transform shadow-md';
            const tri = document.createElement('div');
            tri.className = 'w-0 h-0 border-t-[4px] border-t-transparent border-l-[7px] border-l-white border-b-[4px] border-b-transparent ml-0.5';
            playBtn.appendChild(tri);
            playWrap.appendChild(playBtn);
            card.appendChild(playWrap);

            wrapper.appendChild(card);

            if (item.title) {
                const h3 = document.createElement('h3');
                h3.className = 'text-ink font-black text-sm mb-1';
                h3.textContent = String(item.title);
                wrapper.appendChild(h3);
            }
            if (item.desc) {
                const p = document.createElement('p');
                p.className = 'text-textMuted text-xs leading-relaxed font-medium';
                p.style.whiteSpace = 'pre-line';
                p.textContent = String(item.desc);
                wrapper.appendChild(p);
            }

            tutBox.appendChild(wrapper);
        });
    }

    function applyAppConfig(data) {
        if (!data || typeof data !== 'object') return;

        const bannerTextEl = document.getElementById('dynamic-rules-banner-text');
        if (bannerTextEl && data.rules_header && data.rules_header.title) {
            bannerTextEl.textContent = String(data.rules_header.title);
        }

        renderAboutSection(data);
        renderTutorialSection(data.tutorial);
        renderRulesList('privacy-content-box', data.privacy_rules);
        renderRulesList('tc-content-box', data.terms_rules);
        renderRulesList('rules-list-container', data.rules);
    }

    async function loadAppConfig() {
        // Instant paint from cache
        try {
            const cached = localStorage.getItem(APP_CONFIG_CACHE_KEY);
            if (cached) applyAppConfig(JSON.parse(cached));
        } catch (_) {}

        // Refresh from Firestore
        try {
            const snap = await window.fs.collection('app_settings').doc('app_config').get();
            if (snap.exists) {
                const data = snap.data() || {};
                applyAppConfig(data);
                try { localStorage.setItem(APP_CONFIG_CACHE_KEY, JSON.stringify(data)); } catch (_) {}
            }
        } catch (err) {
            console.error('app_config fetch error:', err);
        }
    }

    // Initialize About Us social buttons and fallback sections immediately
    renderAboutSection({});

    // ==========================================
    // AVATAR UPLOAD HANDLER
    // ==========================================
    function mapUploadErrorToToast(err) {
        const msg = err && err.message;
        if (msg === 'UPLOAD_NOT_READY') return 'UPLOAD NOT READY';
        if (msg === 'INVALID_TYPE') return 'ONLY JPG, PNG, WEBP';
        if (msg === 'FILE_TOO_LARGE') return 'MAX 8 MB IMAGE';
        if (msg === 'RATE_LIMIT_EXCEEDED') return 'LIMIT REACHED (10/HR)';
        return 'UPLOAD FAILED';
    }

    window.aeroPreviewProfileImage = async function (event) {
        const input = event && event.target;
        const file = input && input.files && input.files[0];
        if (!file) return;
        input.value = '';

        const uid = window.auProfileState.uid;
        if (!uid) return;

        window.aeroSetAvatarLoading(true);
        try {
            const uploadedUrl = await window.auUploadCompressedImage(file, 512, 0.8);
            await window.fs.collection('player_profiles').doc(uid).set({
                avatarUrl: uploadedUrl,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true });

            window.auProfileState.avatarUrl = uploadedUrl;
            window.aeroRenderAvatar(uploadedUrl);
            window.aeroShowToast('SAVED');
        } catch (err) {
            console.error('Avatar upload error:', err);
            window.aeroRenderAvatar(window.auProfileState.avatarUrl);
            window.aeroShowToast(mapUploadErrorToToast(err));
        } finally {
            window.aeroSetAvatarLoading(false);
        }
    };

    // ==========================================
    // EDIT PROFILE (FULL NAME ALWAYS EDITABLE; IGN + UID OPTIONAL PAIR)
    // ==========================================
    window.aeroSaveProfile = async function () {
        if (window.auProfileLoadState === 'loading') {
            window.aeroShowToast('LOADING PROFILE');
            return;
        }
        const uid = window.auProfileState.uid;
        if (!uid) return;

        const nameEl = document.getElementById('edit-fullname');
        const ignEl = document.getElementById('edit-ign');
        const uidEl = document.getElementById('edit-uid');
        const saveBtn = document.getElementById('btn-save-profile');

        const fullName = (nameEl ? nameEl.value : '').trim();
        const ign = (ignEl ? ignEl.value : '').trim();
        const ffUid = (uidEl ? uidEl.value : '').trim();

        window.aeroClearFieldErrors(['edit-fullname', 'edit-ign', 'edit-uid']);

        let firstErr = '';
        if (fullName.length < 1 || fullName.length > 60) {
            window.aeroMarkFieldError('edit-fullname');
            firstErr = 'NAME MUST BE 1-60 CHARS';
        }

        const hasIgn = ign.length > 0;
        const hasFfUid = ffUid.length > 0;
        const wantsGamingUpdate = hasIgn || hasFfUid;

        if (wantsGamingUpdate) {
            if (!hasIgn) {
                window.aeroMarkFieldError('edit-ign');
                if (!firstErr) firstErr = 'FILL BOTH IGN & UID';
            } else if (ign.length > 30) {
                window.aeroMarkFieldError('edit-ign');
                if (!firstErr) firstErr = 'IGN MUST BE 1-30 CHARS';
            }

            if (!hasFfUid) {
                window.aeroMarkFieldError('edit-uid');
                if (!firstErr) firstErr = 'FILL BOTH IGN & UID';
            } else if (!/^[0-9]{5,15}$/.test(ffUid)) {
                window.aeroMarkFieldError('edit-uid');
                if (!firstErr) firstErr = 'UID MUST BE 5-15 DIGITS';
            }
        }

        if (firstErr) {
            window.aeroShowToast(firstErr);
            return;
        }

        if (saveBtn) saveBtn.disabled = true;
        try {
            // 1. Update Full Name on users/{uid} if changed
            if (fullName !== window.auProfileState.fullName) {
                await window.fs.collection('users').doc(uid).update({
                    fullName: fullName
                });

                window.auProfileState.fullName = fullName;
                paintUserIdentity();

                try {
                    localStorage.setItem('aero_fullname', fullName);
                    localStorage.setItem('active_user', JSON.stringify({
                        uid: window.auProfileState.uid,
                        fullName: window.auProfileState.fullName,
                        username: window.auProfileState.username,
                        email: window.auProfileState.email
                    }));
                } catch (_) {}

                if (typeof window.auSupportUpdateUserName === 'function') {
                    window.auSupportUpdateUserName(fullName);
                }
            }

            // 2. Update IGN + Free Fire UID only when both are filled & valid
            if (wantsGamingUpdate && (ign !== window.auProfileState.ign || ffUid !== window.auProfileState.ffUid)) {
                await window.fs.collection('player_profiles').doc(uid).set({
                    ign: ign,
                    ffUid: ffUid,
                    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true });

                window.auProfileState.ign = ign;
                window.auProfileState.ffUid = ffUid;
                paintPlayerProfile();
            }

            window.aeroCloseEditProfile();
            window.aeroShowToast('SAVED');
        } catch (err) {
            console.error('Save profile error:', err);
            window.aeroShowToast('SAVE FAILED');
        } finally {
            if (saveBtn) saveBtn.disabled = false;
        }
    };
    window.saveProfile = window.aeroSaveProfile;

    // ==========================================
    // CREATE / EDIT TEAM (LOGO + NAME + ALL 4 PLAYERS COMPULSORY)
    // ==========================================
    const TEAM_INPUT_IDS = [
        'input-team-name',
        'team-p1-ign', 'team-p1-uid',
        'team-p2-ign', 'team-p2-uid',
        'team-p3-ign', 'team-p3-uid',
        'team-p4-ign', 'team-p4-uid'
    ];

    window.populateCreateTeamForm = function () {
        const team = window.auProfileState.team || {};
        pendingTeamLogoUrl = window.isSafeHttpsUrl(team.logoUrl) ? team.logoUrl.trim() : '';

        window.aeroClearFieldErrors(TEAM_INPUT_IDS);
        window.aeroClearTeamLogoError();

        const nameInput = document.getElementById('input-team-name');
        if (nameInput) nameInput.value = team.name || '';

        window.aeroRenderTeamFormLogo(pendingTeamLogoUrl);

        const players = Array.isArray(team.players) ? team.players : [];
        for (let i = 1; i <= 4; i++) {
            const p = players[i - 1] || {};
            const ignInput = document.getElementById('team-p' + i + '-ign');
            const uidInput = document.getElementById('team-p' + i + '-uid');
            if (ignInput) ignInput.value = p.ign || '';
            if (uidInput) uidInput.value = p.uid || '';
        }
    };

    window.aeroPreviewTeamLogo = async function (event) {
        const input = event && event.target;
        const file = input && input.files && input.files[0];
        if (!file) return;
        input.value = '';

        const uid = window.auProfileState.uid;
        if (!uid) return;

        isTeamLogoUploading = true;
        window.aeroSetTeamLogoLoading(true);
        try {
            const uploadedUrl = await window.auUploadCompressedImage(file, 512, 0.8);
            pendingTeamLogoUrl = uploadedUrl;
            window.aeroRenderTeamFormLogo(uploadedUrl);
            window.aeroClearTeamLogoError();
            window.aeroShowToast('LOGO READY');
        } catch (err) {
            console.error('Team logo upload error:', err);
            window.aeroRenderTeamFormLogo(pendingTeamLogoUrl);
            window.aeroShowToast(mapUploadErrorToToast(err));
        } finally {
            isTeamLogoUploading = false;
            window.aeroSetTeamLogoLoading(false);
        }
    };

    window.aeroSaveTeamDetails = async function () {
        if (isTeamLogoUploading) {
            window.aeroShowToast('WAIT FOR LOGO UPLOAD');
            return;
        }
        const uid = window.auProfileState.uid;
        if (!uid) return;

        window.aeroClearFieldErrors(TEAM_INPUT_IDS);
        window.aeroClearTeamLogoError();

        let hasEmpty = false;
        let firstInvalidMsg = '';

        // 1. Team logo compulsory
        const validLogo = window.isSafeHttpsUrl(pendingTeamLogoUrl) ? pendingTeamLogoUrl.trim() : '';
        if (!validLogo) {
            window.aeroMarkTeamLogoError();
            hasEmpty = true;
        }

        // 2. Team name compulsory (2-30 chars)
        const teamName = (document.getElementById('input-team-name')?.value || '').trim();
        if (!teamName) {
            window.aeroMarkFieldError('input-team-name');
            hasEmpty = true;
        } else if (teamName.length < 2 || teamName.length > 30) {
            window.aeroMarkFieldError('input-team-name');
            if (!firstInvalidMsg) firstInvalidMsg = 'TEAM NAME: 2-30 CHARS';
        }

        // 3. All 4 players compulsory (IGN 1-30 chars, UID digits only 5-15)
        const players = [];
        for (let i = 1; i <= 4; i++) {
            const ignId = 'team-p' + i + '-ign';
            const uidId = 'team-p' + i + '-uid';
            const pIgn = (document.getElementById(ignId)?.value || '').trim();
            const pUid = (document.getElementById(uidId)?.value || '').trim();

            if (!pIgn) {
                window.aeroMarkFieldError(ignId);
                hasEmpty = true;
            } else if (pIgn.length > 30) {
                window.aeroMarkFieldError(ignId);
                if (!firstInvalidMsg) firstInvalidMsg = 'PLAYER ' + i + ' IGN: 1-30 CHARS';
            }

            if (!pUid) {
                window.aeroMarkFieldError(uidId);
                hasEmpty = true;
            } else if (!/^[0-9]{5,15}$/.test(pUid)) {
                window.aeroMarkFieldError(uidId);
                if (!firstInvalidMsg) firstInvalidMsg = 'PLAYER ' + i + ' UID: 5-15 DIGITS';
            }

            players.push({ ign: pIgn, uid: pUid });
        }

        if (hasEmpty) {
            window.aeroShowToast('FILL ALL DETAILS');
            return;
        }
        if (firstInvalidMsg) {
            window.aeroShowToast(firstInvalidMsg);
            return;
        }

        const isFirstCreate = !(window.auProfileState.team && window.auProfileState.team.name);
        const teamPayload = {
            name: teamName,
            logoUrl: validLogo,
            players: players
        };

        const saveBtn = document.getElementById('btn-save-team');
        if (saveBtn) saveBtn.disabled = true;

        try {
            await window.fs.collection('player_profiles').doc(uid).set({
                team: teamPayload,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true });

            window.auProfileState.team = teamPayload;
            window.aeroRenderTeamRow(teamPayload);
            window.aeroCloseScreen('screen-create-team');
            window.aeroShowToast(isFirstCreate ? 'TEAM CREATED' : 'SAVED');
        } catch (err) {
            console.error('Save team error:', err);
            window.aeroShowToast('SAVE FAILED');
        } finally {
            if (saveBtn) saveBtn.disabled = false;
        }
    };

    // ==========================================
    // REAL LOGOUT
    // ==========================================
    window.aeroProcessLogout = async function () {
        const btn = document.getElementById('btn-confirm-logout');
        if (btn) btn.disabled = true;

        try {
            cleanupListeners();
            await window.auth.signOut();

            // Clear user caches; preserve device_already_registered
            const keysToClear = [
                'active_user',
                'aero_fullname',
                'aero_username',
                'aero_email',
                'aero_wallet',
                'aero_winning',
                'aero_profile_pic',
                'aero_team_name',
                'aero_team_logo',
                'aero_team_players',
                'ign_1',
                'uid_1',
                'isMiniAdmin'
            ];
            keysToClear.forEach(function (k) {
                try { localStorage.removeItem(k); } catch (_) {}
            });

            // Remove any old ticket caches
            try {
                Object.keys(localStorage).forEach(function (k) {
                    if (k.startsWith('aero_active_ticket_') || k.startsWith('au_chat_')) {
                        localStorage.removeItem(k);
                    }
                });
            } catch (_) {}

            window.aeroCloseLogout();
            window.aeroShowToast('LOGGED OUT');
            setTimeout(function () {
                window.location.replace('login.html');
            }, 450);
        } catch (err) {
            console.error('Logout error:', err);
            if (btn) btn.disabled = false;
            window.aeroShowToast('LOGOUT FAILED');
        }
    };
    window.processLogout = window.aeroProcessLogout;

    // ==========================================
    // AUTH GUARD & SINGLE INITIALIZATION
    // ==========================================
    let hasInitializedForUid = null;

    async function initProfileForUser(user) {
        if (!user || !user.uid) {
            window.location.replace('login.html');
            return;
        }
        if (hasInitializedForUid === user.uid) return;
        hasInitializedForUid = user.uid;

        window.auProfileLoadState = 'loading';

        // Clean up deprecated localStorage keys
        try {
            localStorage.removeItem('aero_wallet');
            localStorage.removeItem('isMiniAdmin');
        } catch (_) {}

        // 1. Verify users/{uid}
        try {
            const userDoc = await window.fs.collection('users').doc(user.uid).get();
            if (!userDoc.exists) {
                window.location.replace('login.html');
                return;
            }
            const uData = userDoc.data() || {};
            if (uData.status !== 'active') {
                await window.auth.signOut();
                window.location.replace('login.html');
                return;
            }

            window.auProfileState.uid = user.uid;
            window.auProfileState.fullName = String(uData.fullName || '').trim();
            window.auProfileState.username = String(uData.username || '').trim().toLowerCase();
            window.auProfileState.email = String(uData.email || user.email || '').trim();

            // Refresh instant-paint cache keys for other pages without wiping non-empty fallbacks
            try {
                if (window.auProfileState.fullName) {
                    localStorage.setItem('aero_fullname', window.auProfileState.fullName);
                }
                if (window.auProfileState.username) {
                    localStorage.setItem('aero_username', window.auProfileState.username);
                }
                if (window.auProfileState.email) {
                    localStorage.setItem('aero_email', window.auProfileState.email);
                }
                localStorage.setItem('active_user', JSON.stringify({
                    uid: window.auProfileState.uid,
                    fullName: window.auProfileState.fullName,
                    username: window.auProfileState.username,
                    email: window.auProfileState.email
                }));
            } catch (_) {}

            paintUserIdentity();
            window.auProfileLoadState = 'loaded';
            if (typeof window.aeroSyncEditProfileModal === 'function') {
                window.aeroSyncEditProfileModal(false);
            }
        } catch (err) {
            console.error('Profile users/{uid} load error:', err);
            if (window.auProfileLoadState !== 'loaded') {
                window.auProfileLoadState = 'error';
                if (typeof window.aeroSyncEditProfileModal === 'function') {
                    window.aeroSyncEditProfileModal(false);
                }
            }
            window.aeroShowToast('FAILED TO LOAD PROFILE');
        }

        // 2. Load player_profiles/{uid} (live single-doc listener)
        try {
            const unsubProfile = window.fs.collection('player_profiles').doc(user.uid)
                .onSnapshot(function (snap) {
                    const p = snap.exists ? (snap.data() || {}) : {};
                    window.auProfileState.ign = String(p.ign || '').trim();
                    window.auProfileState.ffUid = String(p.ffUid || '').trim();
                    window.auProfileState.avatarUrl = window.isSafeHttpsUrl(p.avatarUrl) ? p.avatarUrl.trim() : '';
                    window.auProfileState.team = (p.team && typeof p.team === 'object') ? p.team : null;
                    paintPlayerProfile();
                }, function (err) {
                    console.error('player_profiles listener error:', err);
                });
            unsubscribers.push(unsubProfile);
        } catch (err) {
            console.error('player_profiles listener setup error:', err);
        }

        // 3. Load wallets/{uid} (own doc, display only)
        try {
            const unsubWallet = window.fs.collection('wallets').doc(user.uid)
                .onSnapshot(function (snap) {
                    const w = snap.exists ? (snap.data() || {}) : {};
                    paintWalletAndStats(w.deposit || 0, w.winning || 0);
                }, function (err) {
                    console.error('wallets listener error:', err);
                    paintWalletAndStats(0, 0);
                });
            unsubscribers.push(unsubWallet);
        } catch (err) {
            console.error('wallets listener setup error:', err);
        }

        // 4. Check admins/{uid} for Mini Admin Dashboard button (live listener)
        try {
            const unsubAdmin = window.fs.collection('admins').doc(user.uid).onSnapshot(function (snap) {
                const miniBtn = document.getElementById('btn-mini-admin');
                if (!miniBtn) return;
                const d = snap.exists ? (snap.data() || {}) : null;
                if (d && d.role === 'mini') miniBtn.classList.remove('hidden');
                else miniBtn.classList.add('hidden');
            }, function (err) {
                console.error('admins listener error:', err && err.code, err && err.message);
                const miniBtn = document.getElementById('btn-mini-admin');
                if (miniBtn) miniBtn.classList.add('hidden');
            });
            unsubscribers.push(unsubAdmin);
        } catch (err) {
            console.error('admins listener setup error:', err && err.code, err && err.message);
            const miniBtn = document.getElementById('btn-mini-admin');
            if (miniBtn) miniBtn.classList.add('hidden');
        }

        // 5. Load public app_settings/app_config
        try {
            loadAppConfig();
        } catch (err) {
            console.error('app_config setup error:', err);
        }

        // 6. Initialize shared Support & Live Chat module
        try {
            if (typeof window.auSupportInit === 'function') {
                window.auSupportInit({
                    uid: window.auProfileState.uid,
                    email: window.auProfileState.email,
                    userName: window.auProfileState.fullName || window.auProfileState.username || 'Player'
                });
            }
        } catch (err) {
            console.error('support init error:', err);
        }
    }

    window.auth.onAuthStateChanged(function (user) {
        if (!user) {
            cleanupListeners();
            window.location.replace('login.html');
            return;
        }
        initProfileForUser(user);
    });
})();
