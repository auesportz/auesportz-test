// ==========================================
// AU Esportz — WALLET FIRESTORE & DATA LOGIC
// ==========================================

(function () {
    'use strict';

    // Firebase initialization (exact match to profile_data.js)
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

    // Shared runtime wallet state
    window.auWalletState = {
        uid: null,
        username: '',
        fullName: '',
        email: '',
        deposit: 0,
        winning: 0,
        withdrawals: [],
        loaded: false
    };

    const PROMO_REGEX = /^[A-Za-z0-9]{3,20}$/;
    const UPI_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9.-]{1,32}$/;
    const FA_ICON_REGEX = /^fa-[a-z0-9-]+$/;

    const MIN_WITHDRAW = 30;
    const MAX_WITHDRAW = 1000;
    const MIN_DEPOSIT = 10;
    const MAX_DEPOSIT = 1000;
    const PENDING_DEPOSIT_KEY = 'au_pending_deposit_order_id';

    const DEFAULT_SHARE_CONFIG = {
        link: 'https://auesportz.site/',
        message: 'Free Fire ka har mode, ek hi jagah! 🎮\n\nBattle Ground ho ya Clash Squad, Lone Wolf ho ya Esports Practice Scrims Matches, AU Esportz pe sab ke tournaments milenge. Jo mode pasand, wahi khelo aur reward jeet ke dikhao 🏆\n\nSign up karte waqt mera code daalo aur extra bonus pao 🎁\n\nAb har match ek mauka hai.\nDownload Now: {LINK}\nReferral Code : {CODE}',
        reward: 5
    };

    const DEFAULT_WALLET_CONTENT = {
        addMoneyTitle: 'How to Add Money Safely',
        withdrawWhyTitle: 'Withdraw With Confidence',
        addCoinsPoints: [
            { icon: 'fa-ban', text: 'Avoid pressing back while your payment is in progress.' },
            { icon: 'fa-hourglass-half', text: 'Stay on screen until your payment is confirmed.' },
            { icon: 'fa-tags', text: 'No hidden fees added to your deposit amount.' },
            { icon: 'fa-circle-check', text: 'Instant confirmation once payment succeeds.' },
            { icon: 'fa-shield-halved', text: '100% protected payment flow for your account.' },
            { icon: 'fa-headset', text: 'Contact support if any transaction needs help.' }
        ],
        withdrawWhy: [
            { icon: 'fa-bolt', title: 'Fast Payouts', sub: 'Paid within 3 to 12 hours, processed quickly. Need it sooner? Send your Withdrawal ID to support for priority processing.' },
            { icon: 'fa-shield-halved', title: '100% Safe', sub: 'Your winning balance and details stay protected.' },
            { icon: 'fa-wallet', title: 'UPI & Redeem Code', sub: 'Withdraw directly to UPI or get a Play redeem code.' }
        ]
    };

    const TX_ICONS = {
        deposit: 'fa-arrow-down',
        promo: 'fa-tag',
        referral: 'fa-gift',
        admin_credit: 'fa-circle-plus',
        admin_debit: 'fa-circle-minus',
        entry_fee: 'fa-gamepad',
        win: 'fa-trophy',
        withdraw: 'fa-building-columns',
        refund: 'fa-rotate-left'
    };

    let shareConfig = Object.assign({}, DEFAULT_SHARE_CONFIG);
    let transactionsList = [];
    let referralsList = [];

    let endpointsLoaded = false;
    let cachedPayWorkerUrl = '';
    let hasInitializedForUid = null;
    let redeemingPromo = false;
    let submittingWithdraw = false;
    let submittingDeposit = false;
    let checkingDepositStatus = false;
    let depositStatusCheckedThisView = false;
    const unsubscribers = [];

    window.auWithdrawBusy = false;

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

    function emitWalletState() {
        window.dispatchEvent(new CustomEvent('au:wallet', { detail: window.auWalletState }));
    }

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function toMillis(v) {
        if (!v) return 0;
        if (typeof v.toMillis === 'function') return v.toMillis();
        if (typeof v.seconds === 'number') return v.seconds * 1000;
        if (typeof v === 'number') return v;
        return 0;
    }

    function formatDate(v) {
        const ms = toMillis(v);
        if (!ms) return '—';
        try {
            return new Date(ms).toLocaleString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
        } catch (_) {
            return '—';
        }
    }

    function safeFaIcon(iconVal, fallbackName) {
        const clean = String(iconVal || '').trim();
        return 'fa-solid ' + (FA_ICON_REGEX.test(clean) ? clean : fallbackName);
    }

    function emptyStateCard(iconClass, text) {
        const card = el('div', 'text-center p-8 bg-white border border-white rounded-3xl shadow-raised mt-2');
        card.appendChild(el('i', 'fa-solid ' + iconClass + ' text-4xl text-gray-200 mb-3 block'));
        card.appendChild(el('p', 'text-xs text-textMuted font-bold uppercase tracking-widest', text));
        return card;
    }

    function getPendingDepositOrderId() {
        try {
            return String(sessionStorage.getItem(PENDING_DEPOSIT_KEY) || '').trim();
        } catch (_) {
            return '';
        }
    }

    function setPendingDepositOrderId(orderId) {
        try {
            if (orderId) sessionStorage.setItem(PENDING_DEPOSIT_KEY, String(orderId).trim());
            else sessionStorage.removeItem(PENDING_DEPOSIT_KEY);
        } catch (_) {}
    }

    // ==========================================
    // CLOUDFLARE PAYMENT WORKER HELPER
    // ==========================================
    async function ensureEndpointsLoaded() {
        if (endpointsLoaded) return true;
        try {
            const snap = await window.fs.collection('app_settings').doc('endpoints').get();
            if (snap.exists) {
                const d = snap.data() || {};
                cachedPayWorkerUrl = typeof d.payWorkerUrl === 'string' ? d.payWorkerUrl.trim() : '';
            } else {
                cachedPayWorkerUrl = '';
            }
            endpointsLoaded = true;
            return true;
        } catch (err) {
            console.error('Load endpoints error:', err && err.code, err && err.message);
            if ((typeof navigator !== 'undefined' && navigator.onLine === false) ||
                (err && (err.code === 'unavailable' || err.code === 'deadline-exceeded'))) {
                window.aeroShowToast('NO INTERNET');
            } else {
                window.aeroShowToast('CONNECTION ERROR');
            }
            return false;
        }
    }

    window.callPayWorker = async function (action, payload) {
        const okLoaded = await ensureEndpointsLoaded();
        if (!okLoaded) return null;

        const rawUrl = String(cachedPayWorkerUrl || '').trim();
        if (!rawUrl || /^PASTE_/i.test(rawUrl)) {
            window.aeroShowToast('COMING SOON');
            return null;
        }
        if (!window.isSafeHttpsUrl(rawUrl)) {
            window.aeroShowToast('INVALID WORKER URL');
            return null;
        }
        const user = window.auth && window.auth.currentUser;
        if (!user) {
            window.aeroShowToast('LOGIN REQUIRED');
            return null;
        }

        const cleanUrl = rawUrl.replace(/\/+$/, '');
        const controller = new AbortController();
        const timeoutId = setTimeout(function () { controller.abort(); }, 15000);

        try {
            const token = await user.getIdToken();
            const bodyObj = Object.assign({ action: action }, payload || {});
            const res = await fetch(cleanUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: 'Bearer ' + token
                },
                body: JSON.stringify(bodyObj),
                signal: controller.signal
            });
            clearTimeout(timeoutId);

            let data = null;
            try { data = await res.json(); } catch (_) {}

            if (data && data.ok === true) {
                return data;
            }
            if (data && data.ok === false && data.error) {
                window.aeroShowToast(String(data.error).trim().toUpperCase());
                return data;
            }
            window.aeroShowToast('REQUEST FAILED');
            return null;
        } catch (err) {
            clearTimeout(timeoutId);
            console.error('callPayWorker error:', err);
            window.aeroShowToast('NO INTERNET');
            return null;
        }
    };

    // ==========================================
    // WITHDRAWAL REQUEST SUBMISSION (Worker only)
    // ==========================================
    window.requestWithdrawal = async function (type) {
        if (submittingWithdraw) return;
        const mode = type === 'redeem' ? 'redeem' : (type === 'upi' ? 'upi' : '');
        if (!mode) return;

        if (!window.auWalletState.loaded) {
            window.aeroShowToast('LOADING BALANCE');
            return;
        }

        const amtEl = document.getElementById(mode === 'upi' ? 'withdraw-amount-upi' : 'withdraw-amount-redeem');
        const upiEl = document.getElementById('withdraw-upi');
        const rawAmt = amtEl ? amtEl.value.trim() : '';

        if (!rawAmt) {
            window.aeroShowToast('ENTER AMOUNT');
            if (amtEl) amtEl.focus();
            return;
        }
        if (!/^[0-9]+$/.test(rawAmt)) {
            window.aeroShowToast('WHOLE RUPEES ONLY');
            if (amtEl) amtEl.focus();
            return;
        }

        const amount = Number(rawAmt);
        if (!Number.isInteger(amount) || amount < MIN_WITHDRAW) {
            window.aeroShowToast('MINIMUM ₹30');
            if (amtEl) amtEl.focus();
            return;
        }
        if (amount > MAX_WITHDRAW) {
            window.aeroShowToast('MAXIMUM ₹1000');
            if (amtEl) amtEl.focus();
            return;
        }

        const winningBalance = Math.max(0, Number(window.auWalletState.winning) || 0);
        if (amount > winningBalance) {
            window.aeroShowToast('INSUFFICIENT BALANCE');
            if (amtEl) amtEl.focus();
            return;
        }

        let upi = '';
        if (mode === 'upi') {
            upi = upiEl ? upiEl.value.trim() : '';
            if (!upi) {
                window.aeroShowToast('ENTER UPI ID');
                if (upiEl) upiEl.focus();
                return;
            }
            if (!UPI_REGEX.test(upi)) {
                window.aeroShowToast('INVALID UPI ID');
                if (upiEl) upiEl.focus();
                return;
            }
        }

        const btnUpi = document.getElementById('btn-withdraw-upi');
        const btnRedeem = document.getElementById('btn-withdraw-redeem');
        const tabBtnUpi = document.getElementById('tab-btn-upi');
        const tabBtnRedeem = document.getElementById('tab-btn-redeem');
        const tabUpiEl = document.getElementById('wd-tab-upi');
        const tabRedeemEl = document.getElementById('wd-tab-redeem');
        const loader = document.getElementById('withdraw-loader');

        submittingWithdraw = true;
        window.auWithdrawBusy = true;

        if (btnUpi) btnUpi.disabled = true;
        if (btnRedeem) btnRedeem.disabled = true;
        if (tabBtnUpi) tabBtnUpi.disabled = true;
        if (tabBtnRedeem) tabBtnRedeem.disabled = true;
        if (tabUpiEl) tabUpiEl.classList.add('hidden');
        if (tabRedeemEl) tabRedeemEl.classList.add('hidden');
        if (loader) {
            loader.classList.remove('hidden');
            loader.classList.add('flex');
        }

        try {
            const res = await window.callPayWorker('withdraw_request', {
                type: mode,
                amount: amount,
                upi: mode === 'upi' ? upi : ''
            });

            if (res && res.ok === true) {
                const upiAmtEl = document.getElementById('withdraw-amount-upi');
                const redeemAmtEl = document.getElementById('withdraw-amount-redeem');
                if (upiAmtEl) upiAmtEl.value = '';
                if (upiEl) upiEl.value = '';
                if (redeemAmtEl) redeemAmtEl.value = '';

                const wtnEl = document.getElementById('success-wd-id');
                if (wtnEl) wtnEl.textContent = String(res.wtn || '—');

                const popup = document.getElementById('withdraw-success-popup');
                if (popup) popup.classList.remove('hidden');
            }
        } finally {
            submittingWithdraw = false;
            window.auWithdrawBusy = false;

            if (loader) {
                loader.classList.add('hidden');
                loader.classList.remove('flex');
            }
            if (btnUpi) btnUpi.disabled = false;
            if (btnRedeem) btnRedeem.disabled = false;
            if (tabBtnUpi) tabBtnUpi.disabled = false;
            if (tabBtnRedeem) tabBtnRedeem.disabled = false;

            const activePanel = document.getElementById('wd-tab-' + mode);
            if (activePanel) activePanel.classList.remove('hidden');
        }
    };

    // ==========================================
    // ADD MONEY DEPOSIT FLOW (Worker only)
    // ==========================================
    window.processPaymentGateway = async function () {
        if (submittingDeposit) return;

        const amtEl = document.getElementById('add-amount');
        const payBtn = document.getElementById('btn-pay-now');
        const payLabel = document.getElementById('btn-pay-now-label');
        const rawAmt = amtEl ? amtEl.value.trim() : '';

        if (!rawAmt) {
            window.aeroShowToast('ENTER AMOUNT');
            if (amtEl) amtEl.focus();
            return;
        }
        if (!/^[0-9]+$/.test(rawAmt)) {
            window.aeroShowToast('WHOLE RUPEES ONLY');
            if (amtEl) amtEl.focus();
            return;
        }

        const amount = Number(rawAmt);
        if (!Number.isInteger(amount) || amount < MIN_DEPOSIT) {
            window.aeroShowToast('MINIMUM ₹10');
            if (amtEl) amtEl.focus();
            return;
        }
        if (amount > MAX_DEPOSIT) {
            window.aeroShowToast('MAXIMUM ₹1000');
            if (amtEl) amtEl.focus();
            return;
        }

        submittingDeposit = true;
        if (payBtn) payBtn.disabled = true;
        if (payLabel) payLabel.textContent = 'WAIT...';

        let navigating = false;
        try {
            const res = await window.callPayWorker('deposit_create', { amount: amount });
            if (res && res.ok === true) {
                const paymentUrl = typeof res.paymentUrl === 'string' ? res.paymentUrl.trim() : '';
                const orderId = typeof res.orderId === 'string' ? res.orderId.trim() : '';
                if (!window.isSafeHttpsUrl(paymentUrl) || !orderId) {
                    window.aeroShowToast('INVALID PAYMENT LINK');
                    return;
                }
                setPendingDepositOrderId(orderId);
                navigating = true;
                window.location.href = paymentUrl;
            }
        } finally {
            if (!navigating) {
                submittingDeposit = false;
                if (payBtn) payBtn.disabled = false;
                if (payLabel) payLabel.textContent = 'PAY NOW';
            }
        }
    };

    async function checkPendingDepositStatus() {
        const orderId = getPendingDepositOrderId();
        if (!orderId) return;
        if (!window.auth || !window.auth.currentUser) return;
        if (checkingDepositStatus || depositStatusCheckedThisView) return;

        checkingDepositStatus = true;
        depositStatusCheckedThisView = true;

        try {
            const res = await window.callPayWorker('deposit_status', { orderId: orderId });
            if (res && res.ok === true) {
                if (res.status === 'success') {
                    setPendingDepositOrderId('');
                    window.aeroShowToast('PAYMENT SUCCESS');
                } else if (res.status === 'failed') {
                    setPendingDepositOrderId('');
                    window.aeroShowToast('PAYMENT FAILED');
                } else if (res.status === 'pending') {
                    window.aeroShowToast('PAYMENT PENDING');
                }
            }
        } finally {
            checkingDepositStatus = false;
        }
    }

    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') {
            depositStatusCheckedThisView = false;
        } else if (document.visibilityState === 'visible' && hasInitializedForUid) {
            checkPendingDepositStatus();
        }
    });

    window.addEventListener('pageshow', function (ev) {
        if (ev && ev.persisted && hasInitializedForUid) {
            depositStatusCheckedThisView = false;
            checkPendingDepositStatus();
        }
    });

    // ==========================================
    // BALANCE & PAYOUTS TOTAL PAINTING
    // ==========================================
    function paintBalances() {
        const s = window.auWalletState;
        const dep = Math.max(0, Number(s.deposit) || 0);
        const win = Math.max(0, Number(s.winning) || 0);
        const total = dep + win;

        const paidTotal = (Array.isArray(s.withdrawals) ? s.withdrawals : []).reduce(function (sum, w) {
            if (w && w.status === 'paid') {
                const a = Number(w.amount);
                if (Number.isFinite(a) && a > 0) return sum + a;
            }
            return sum;
        }, 0);

        const mainBalEl = document.getElementById('wallet-main-balance');
        if (mainBalEl) mainBalEl.textContent = '₹ ' + total;

        const depEl = document.getElementById('bal-deposited');
        if (depEl) depEl.textContent = '₹ ' + dep;

        const winEl = document.getElementById('bal-winning');
        if (winEl) winEl.textContent = '₹ ' + win;

        const payEl = document.getElementById('bal-payouts');
        if (payEl) payEl.textContent = '₹ ' + paidTotal;

        const wdBalEl = document.getElementById('withdraw-available-bal');
        if (wdBalEl) wdBalEl.textContent = '₹ ' + win;
    }

    // ==========================================
    // REDEEM DETAILS MODAL (SAFE DOM)
    // ==========================================
    window.openRedeemDetailsModal = function (wtn, amount, status, code, dateText) {
        const idEl = document.getElementById('redeem-detail-id');
        const amtEl = document.getElementById('redeem-detail-amount');
        const dateEl = document.getElementById('redeem-detail-date');
        const codeEl = document.getElementById('redeem-detail-code');
        const statusEl = document.getElementById('redeem-detail-status');
        const copyHintEl = document.getElementById('redeem-detail-copy-hint');

        if (idEl) idEl.textContent = String(wtn || '—');
        if (amtEl) amtEl.textContent = '₹ ' + (Number(amount) || 0);
        if (dateEl) dateEl.textContent = String(dateText || '—');

        if (statusEl) {
            statusEl.textContent = '';
            if (status === 'paid') {
                statusEl.appendChild(el('span', 'bg-greenPro text-white text-[9px] font-black px-2.5 py-0.5 rounded uppercase tracking-wider', 'PAID'));
            } else if (status === 'rejected') {
                statusEl.appendChild(el('span', 'bg-red-100 text-danger border border-red-200 text-[9px] font-black px-2.5 py-0.5 rounded uppercase tracking-wider', 'REJECTED'));
            } else {
                statusEl.appendChild(el('span', 'bg-danger text-white text-[9px] font-black px-2.5 py-0.5 rounded uppercase tracking-wider animate-pulse', 'PENDING'));
            }
        }

        if (codeEl) {
            codeEl.onclick = null;
            if (status === 'paid') {
                const actualCode = String(code || '').trim() || 'NO-CODE';
                codeEl.textContent = actualCode;
                codeEl.className = 'font-mono text-xl font-black tracking-widest select-none text-ink cursor-pointer break-all';
                codeEl.onclick = function () { window.aeroCopyText(actualCode, 'COPIED'); };
                if (copyHintEl) copyHintEl.classList.remove('hidden');
            } else if (status === 'rejected') {
                codeEl.textContent = 'REQUEST REJECTED - amount returned to your winning balance';
                codeEl.className = 'font-body text-xs font-black text-danger tracking-wide select-none leading-relaxed';
                if (copyHintEl) copyHintEl.classList.add('hidden');
            } else {
                codeEl.textContent = 'XXXX-XXXX-XXXX-XXXX';
                codeEl.className = 'font-mono text-xl font-bold text-textMuted tracking-widest select-none';
                if (copyHintEl) copyHintEl.classList.add('hidden');
            }
        }

        const modal = document.getElementById('modal-redeem-details');
        if (modal) modal.classList.remove('hidden');
    };

    // ==========================================
    // WITHDRAW REQUEST HISTORY (live from auWalletState.withdrawals)
    // ==========================================
    window.renderWithdrawHistory = function () {
        const container = document.getElementById('withdrawal-history-list');
        if (!container) return;
        container.textContent = '';

        const list = Array.isArray(window.auWalletState.withdrawals) ? window.auWalletState.withdrawals : [];
        if (!list.length) {
            container.appendChild(emptyStateCard('fa-clock-rotate-left', 'No Withdrawals Yet'));
            return;
        }

        list.forEach(function (wd) {
            if (!wd) return;
            const isRedeem = wd.type === 'redeem';
            const wtn = String(wd.wtn || wd.id || '');
            const amount = Number(wd.amount) || 0;
            const status = String(wd.status || 'pending');
            const dateStr = formatDate(wd.createdAt);

            const card = el(
                'div',
                'bg-white p-4 rounded-2xl border border-white shadow-raised transition' + (isRedeem ? ' cursor-pointer scale-btn' : '')
            );
            if (isRedeem) {
                card.addEventListener('click', function () {
                    window.openRedeemDetailsModal(wtn, amount, status, wd.code || '', dateStr);
                });
            }

            const top = el('div', 'flex justify-between items-start gap-3 mb-2');
            const left = el('div', 'flex gap-3 items-start min-w-0 flex-1');

            const iconBox = el('div', 'bg-lilac w-10 h-10 rounded-xl flex items-center justify-center border border-borderLight shrink-0');
            if (isRedeem) {
                iconBox.appendChild(el('i', 'fa-brands fa-google-play text-greenPro text-lg'));
            } else {
                const img = document.createElement('img');
                img.src = 'https://upload.wikimedia.org/wikipedia/commons/e/e1/UPI-Logo-vector.svg';
                img.alt = 'UPI';
                img.className = 'h-3.5 w-auto';
                iconBox.appendChild(img);
            }

            const info = el('div', 'min-w-0 flex-1');
            const titleRow = el('div', 'flex items-center gap-1.5 flex-wrap');
            titleRow.appendChild(el('span', 'text-ink text-sm font-black', '₹' + amount));

            if (wtn) {
                const chip = el('button', 'text-royalBlue bg-lilac border border-borderLight px-1.5 py-0.5 rounded text-[9px] font-mono font-bold cursor-pointer inline-flex items-center gap-1 scale-btn');
                chip.type = 'button';
                chip.appendChild(document.createTextNode(wtn));
                chip.appendChild(el('i', 'fa-regular fa-copy text-[8px]'));
                chip.addEventListener('click', function (e) {
                    e.stopPropagation();
                    window.aeroCopyText(wtn, 'COPIED');
                });
                titleRow.appendChild(chip);
            }
            info.appendChild(titleRow);

            if (isRedeem) {
                info.appendChild(el('p', 'text-[10px] text-textMuted font-bold mt-1', 'Google Play Code'));
                const viewBtn = el('button', 'btn-primary-yellow text-[9px] font-black px-3 py-1 rounded-lg uppercase tracking-wide mt-1.5 scale-btn', 'Click to View');
                viewBtn.type = 'button';
                viewBtn.addEventListener('click', function (e) {
                    e.stopPropagation();
                    window.openRedeemDetailsModal(wtn, amount, status, wd.code || '', dateStr);
                });
                info.appendChild(viewBtn);
            } else if (wd.upi) {
                info.appendChild(el('p', 'text-[10px] text-textMuted font-bold mt-1 break-all', 'UPI: ' + wd.upi));
            }

            left.appendChild(iconBox);
            left.appendChild(info);

            let badge;
            if (status === 'paid') {
                badge = el('span', 'bg-greenPro text-white text-[8px] font-black px-2 py-1 rounded uppercase tracking-wider shrink-0', 'PAID');
            } else if (status === 'rejected') {
                badge = el('span', 'bg-red-100 text-danger border border-red-200 text-[8px] font-black px-2 py-1 rounded uppercase tracking-wider shrink-0', 'REJECTED');
            } else {
                badge = el('span', 'bg-danger text-white text-[8px] font-black px-2 py-1 rounded uppercase tracking-wider animate-pulse shrink-0', 'PENDING');
            }

            top.appendChild(left);
            top.appendChild(badge);
            card.appendChild(top);

            card.appendChild(el('p', 'text-[9px] text-textMuted font-bold text-right border-t border-borderLight pt-2 uppercase tracking-wider', dateStr));
            container.appendChild(card);
        });
    };

    // React to shared au:wallet event
    window.addEventListener('au:wallet', function () {
        const wdBalEl = document.getElementById('withdraw-available-bal');
        if (wdBalEl) {
            wdBalEl.textContent = '₹ ' + Math.max(0, Number(window.auWalletState.winning) || 0);
        }
        window.renderWithdrawHistory();
    });

    // ==========================================
    // PAYOUT HISTORY (paid withdrawals: UPI + Redeem)
    // ==========================================
    window.renderPayoutsHistory = function () {
        const container = document.getElementById('payouts-history-container');
        if (!container) return;
        container.textContent = '';

        const list = (window.auWalletState.withdrawals || []).filter(function (w) {
            return w && w.status === 'paid';
        });

        if (!list.length) {
            container.appendChild(emptyStateCard('fa-money-bill-wave', 'No Payouts Yet'));
            return;
        }

        list.forEach(function (wd) {
            const isRedeem = wd.type === 'redeem';
            const wtn = String(wd.wtn || wd.id || '');
            const amount = Number(wd.amount) || 0;
            const dateStr = formatDate(wd.createdAt);

            const card = el(
                'div',
                'bg-white p-4 rounded-2xl border border-white shadow-raised transition' + (isRedeem ? ' cursor-pointer scale-btn' : '')
            );
            if (isRedeem) {
                card.addEventListener('click', function () {
                    window.openRedeemDetailsModal(wtn, amount, 'paid', wd.code || '', dateStr);
                });
            }

            const top = el('div', 'flex justify-between items-start gap-3 mb-2');
            const left = el('div', 'flex gap-3 items-start min-w-0 flex-1');

            const iconBox = el('div', 'bg-lilac w-10 h-10 rounded-xl flex items-center justify-center border border-borderLight shrink-0');
            if (isRedeem) {
                iconBox.appendChild(el('i', 'fa-brands fa-google-play text-greenPro text-lg'));
            } else {
                const img = document.createElement('img');
                img.src = 'https://upload.wikimedia.org/wikipedia/commons/e/e1/UPI-Logo-vector.svg';
                img.alt = 'UPI';
                img.className = 'h-3.5 w-auto';
                iconBox.appendChild(img);
            }

            const info = el('div', 'min-w-0 flex-1');
            const titleRow = el('div', 'flex items-center gap-1.5 flex-wrap');
            titleRow.appendChild(el('span', 'text-ink text-sm font-black', '₹' + amount));

            if (wtn) {
                const chip = el('button', 'text-royalBlue bg-lilac border border-borderLight px-1.5 py-0.5 rounded text-[9px] font-mono font-bold cursor-pointer inline-flex items-center gap-1 scale-btn');
                chip.type = 'button';
                chip.appendChild(document.createTextNode(wtn));
                chip.appendChild(el('i', 'fa-regular fa-copy text-[8px]'));
                chip.addEventListener('click', function (e) {
                    e.stopPropagation();
                    window.aeroCopyText(wtn, 'COPIED');
                });
                titleRow.appendChild(chip);
            }
            info.appendChild(titleRow);
            info.appendChild(el('p', 'text-[10px] text-royalBlue font-bold mt-1', isRedeem ? 'Google Play Redeem Code' : 'UPI Transfer'));

            if (isRedeem) {
                const viewBtn = el('button', 'btn-primary-yellow text-[9px] font-black px-3 py-1 rounded-lg uppercase tracking-wide mt-1.5 scale-btn', 'Click to View');
                viewBtn.type = 'button';
                viewBtn.addEventListener('click', function (e) {
                    e.stopPropagation();
                    window.openRedeemDetailsModal(wtn, amount, 'paid', wd.code || '', dateStr);
                });
                info.appendChild(viewBtn);
            } else if (wd.upi) {
                info.appendChild(el('p', 'text-[10px] text-textMuted font-bold mt-0.5 break-all', 'UPI: ' + wd.upi));
            }

            left.appendChild(iconBox);
            left.appendChild(info);

            const badge = el('span', 'bg-greenPro text-white text-[8px] font-black px-2 py-1 rounded uppercase tracking-wider shrink-0', 'PAID');

            top.appendChild(left);
            top.appendChild(badge);
            card.appendChild(top);

            card.appendChild(el('p', 'text-[9px] text-textMuted font-bold text-right border-t border-borderLight pt-2 uppercase tracking-wider', dateStr));
            container.appendChild(card);
        });
    };

    // ==========================================
    // TRANSACTIONS SCREEN (wallets/{uid}/transactions)
    // ==========================================
    window.renderTransactionsList = function () {
        const container = document.getElementById('history-container');
        if (!container) return;
        container.textContent = '';

        if (!transactionsList.length) {
            container.appendChild(emptyStateCard('fa-clock-rotate-left', 'No Transactions Yet'));
            return;
        }

        transactionsList.forEach(function (tx) {
            const isIn = tx.direction === 'in';
            const sign = isIn ? '+' : '-';
            const colorClass = isIn ? 'text-greenPro' : 'text-danger';
            const iconClass = TX_ICONS[tx.type] || (isIn ? 'fa-arrow-down' : 'fa-arrow-up');
            const amt = Math.abs(Number(tx.amount) || 0);
            const refStr = String(tx.ref || '').trim();
            const dateStr = formatDate(tx.createdAt);

            const card = el('div', 'bg-white border border-white rounded-2xl p-4 shadow-raised');
            const top = el('div', 'flex justify-between items-start gap-3 mb-2.5');
            const left = el('div', 'flex items-start gap-3 min-w-0 flex-1');

            const iconBox = el('div', 'w-10 h-10 rounded-xl bg-lilac border border-borderLight flex items-center justify-center shrink-0');
            iconBox.appendChild(el('i', 'fa-solid ' + iconClass + ' ' + colorClass + ' text-base'));

            const meta = el('div', 'min-w-0 flex-1');
            meta.appendChild(el('h4', 'text-ink text-xs font-black uppercase tracking-wide break-words', tx.title || String(tx.type || 'Transaction')));

            if (refStr) {
                const refChip = el('button', 'mt-1.5 text-royalBlue bg-lilac border border-borderLight px-1.5 py-0.5 rounded text-[9px] font-mono font-bold inline-flex items-center gap-1 cursor-pointer scale-btn max-w-full');
                refChip.type = 'button';
                const refText = el('span', 'truncate', refStr);
                refChip.appendChild(refText);
                refChip.appendChild(el('i', 'fa-regular fa-copy text-[8px] shrink-0'));
                refChip.addEventListener('click', function (e) {
                    e.stopPropagation();
                    window.aeroCopyText(refStr, 'COPIED');
                });
                meta.appendChild(refChip);
            }

            left.appendChild(iconBox);
            left.appendChild(meta);

            const right = el('div', 'text-right shrink-0');
            right.appendChild(el('span', colorClass + ' font-black text-lg leading-none block', sign + '₹' + amt));
            if (tx.balance === 'deposit' || tx.balance === 'winning') {
                right.appendChild(el('span', 'inline-block mt-1 text-[8px] font-black uppercase tracking-wider text-textMuted', tx.balance));
            }

            top.appendChild(left);
            top.appendChild(right);
            card.appendChild(top);

            card.appendChild(el('p', 'text-[9px] text-textMuted font-bold border-t border-borderLight pt-2 text-right uppercase tracking-wider', dateStr));
            container.appendChild(card);
        });
    };

    // ==========================================
    // REFERRAL SCREEN, SHARE & PROMO REDEEM
    // ==========================================
    function paintReferralRewardText() {
        const rewardText = '₹' + shareConfig.reward;
        document.querySelectorAll('.wallet-ref-reward-amount').forEach(function (node) {
            node.textContent = rewardText;
        });
    }

    window.buildWalletShareText = function (code) {
        return String(shareConfig.message)
            .split('{CODE}').join(String(code || ''))
            .split('{LINK}').join(String(shareConfig.link || DEFAULT_SHARE_CONFIG.link))
            .split('{REWARD}').join(String(shareConfig.reward));
    };

    window.shareReferCode = async function () {
        const code = String((window.auWalletState && window.auWalletState.username) || '').trim();
        if (!code) {
            window.aeroShowToast('LOADING CODE');
            return;
        }
        const text = window.buildWalletShareText(code);
        try {
            if (navigator.share) {
                await navigator.share({ text: text });
                return;
            }
        } catch (err) {
            if (err && err.name === 'AbortError') return;
        }
        let w = null;
        try {
            w = window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener,noreferrer');
        } catch (_) {}
        if (!w) {
            await window.aeroCopyText(text, 'COPIED');
        }
    };

    window.renderReferralList = function () {
        const countEl = document.getElementById('ref-count');
        const earnedEl = document.getElementById('ref-earned');
        const container = document.getElementById('referral-list-container');

        const totalCount = referralsList.length;
        const totalEarned = referralsList.reduce(function (sum, r) {
            if (r && r.status === 'rewarded') {
                const rw = Number(r.reward);
                if (Number.isFinite(rw) && rw > 0) return sum + rw;
            }
            return sum;
        }, 0);

        if (countEl) countEl.textContent = String(totalCount);
        if (earnedEl) earnedEl.textContent = String(totalEarned);

        if (!container) return;
        container.textContent = '';

        if (!referralsList.length) {
            container.appendChild(emptyStateCard('fa-users', 'No Referrals Yet'));
            return;
        }

        referralsList.forEach(function (refDoc, idx) {
            const uname = String(refDoc.referredUsername || 'player');
            const isRewarded = refDoc.status === 'rewarded';
            const rewardAmt = Number(refDoc.reward) || 0;

            const card = el('div', 'flex items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-white shadow-raised');
            const left = el('div', 'flex items-center gap-3 min-w-0 flex-1');
            left.appendChild(el('div', 'w-8 h-8 rounded-full bg-lilac text-ink font-black text-xs flex items-center justify-center border border-borderLight shrink-0', '#' + (idx + 1)));

            const nameWrap = el('div', 'min-w-0 flex-1');
            nameWrap.appendChild(el('p', 'text-sm font-black text-ink truncate', uname));
            if (refDoc.createdAt) {
                nameWrap.appendChild(el('p', 'text-[9px] text-textMuted font-bold mt-0.5', formatDate(refDoc.createdAt)));
            }
            left.appendChild(nameWrap);

            const right = el('div', 'text-right shrink-0 max-w-[140px]');
            if (isRewarded) {
                right.appendChild(el('p', 'text-lg font-black text-greenPro leading-none', '+₹' + rewardAmt));
            } else {
                right.appendChild(el('span', 'inline-block bg-gray-200 text-gray-600 text-[9px] font-black uppercase px-2 py-0.5 rounded-md tracking-wider', 'PENDING'));
                right.appendChild(el('p', 'text-[8.5px] text-textMuted font-bold leading-tight mt-1', 'Reward after first paid match'));
            }

            card.appendChild(left);
            card.appendChild(right);
            container.appendChild(card);
        });
    };

    window.redeemPromoCode = async function () {
        if (redeemingPromo) return;
        const inputEl = document.getElementById('promo-code-input');
        const btnEl = document.getElementById('btn-redeem-promo');
        if (!inputEl) return;

        const raw = inputEl.value.trim();
        if (!raw) {
            window.aeroShowToast('ENTER PROMO CODE');
            inputEl.focus();
            return;
        }
        if (!PROMO_REGEX.test(raw)) {
            window.aeroShowToast('INVALID PROMO CODE');
            inputEl.focus();
            return;
        }
        const code = raw.toUpperCase();
        inputEl.value = code;

        redeemingPromo = true;
        const origText = btnEl ? btnEl.textContent : 'REDEEM';
        if (btnEl) {
            btnEl.disabled = true;
            btnEl.textContent = 'WAIT...';
        }

        try {
            const res = await window.callPayWorker('redeem_promo', { code: code });
            if (res && res.ok === true) {
                const reward = Number(res.reward) || 0;
                inputEl.value = '';
                window.aeroShowToast('₹' + reward + ' ADDED');
            }
        } finally {
            redeemingPromo = false;
            if (btnEl) {
                btnEl.disabled = false;
                btnEl.textContent = origText;
            }
        }
    };

    // ==========================================
    // WALLET CONTENT (app_settings/wallet_content, live onSnapshot)
    // ==========================================
    function renderWalletContent(contentObj) {
        const src = (contentObj && typeof contentObj === 'object') ? contentObj : {};
        const addTitle = (src.addMoneyTitle && String(src.addMoneyTitle).trim())
            ? String(src.addMoneyTitle).trim()
            : DEFAULT_WALLET_CONTENT.addMoneyTitle;
        const whyTitle = (src.withdrawWhyTitle && String(src.withdrawWhyTitle).trim())
            ? String(src.withdrawWhyTitle).trim()
            : DEFAULT_WALLET_CONTENT.withdrawWhyTitle;

        const addHeading = document.getElementById('add-money-heading');
        if (addHeading) addHeading.textContent = addTitle;

        const whyHeading = document.getElementById('withdraw-why-heading');
        if (whyHeading) whyHeading.textContent = whyTitle;

        const addPoints = (Array.isArray(src.addCoinsPoints) && src.addCoinsPoints.length)
            ? src.addCoinsPoints
            : DEFAULT_WALLET_CONTENT.addCoinsPoints;
        const whyCards = (Array.isArray(src.withdrawWhy) && src.withdrawWhy.length)
            ? src.withdrawWhy
            : DEFAULT_WALLET_CONTENT.withdrawWhy;

        const addBox = document.getElementById('add-coins-points-container');
        if (addBox) {
            addBox.textContent = '';
            addPoints.forEach(function (item) {
                const p = (item && typeof item === 'object') ? item : {};
                const card = el('div', 'bg-lilac border border-borderLight rounded-2xl p-3 flex items-start gap-2.5');
                const icWrap = el('div', 'w-7 h-7 rounded-lg bg-white flex items-center justify-center shrink-0 border border-borderLight text-royalBlue');
                icWrap.appendChild(el('i', safeFaIcon(p.icon, 'fa-shield-halved') + ' text-xs'));
                card.appendChild(icWrap);
                card.appendChild(el('p', 'text-[11px] font-bold text-ink leading-snug', p.text || ''));
                addBox.appendChild(card);
            });
        }

        const whyBox = document.getElementById('withdraw-why-container');
        if (whyBox) {
            whyBox.textContent = '';
            whyCards.forEach(function (item) {
                const c = (item && typeof item === 'object') ? item : {};
                const card = el('div', 'bg-lilac border border-borderLight rounded-2xl p-4 flex items-start gap-3.5');
                const icWrap = el('div', 'w-10 h-10 rounded-xl bg-white flex items-center justify-center shrink-0 border border-borderLight text-greenPro mt-0.5');
                icWrap.appendChild(el('i', safeFaIcon(c.icon, 'fa-bolt') + ' text-base'));
                const body = el('div', 'min-w-0 flex-1');
                body.appendChild(el('p', 'text-xs font-black text-ink leading-tight', c.title || ''));
                body.appendChild(el('p', 'text-[10px] font-semibold text-textMuted leading-relaxed mt-1', c.sub || ''));
                card.appendChild(icWrap);
                card.appendChild(body);
                whyBox.appendChild(card);
            });
        }
    }

    function attachWalletContentListener() {
        renderWalletContent(DEFAULT_WALLET_CONTENT);
        const unsubContent = window.fs.collection('app_settings').doc('wallet_content').onSnapshot(function (snap) {
            if (snap.exists) {
                renderWalletContent(snap.data() || {});
            } else {
                renderWalletContent(DEFAULT_WALLET_CONTENT);
            }
        }, function (err) {
            console.error('wallet_content listener error:', err && err.code, err && err.message);
        });
        unsubscribers.push(unsubContent);
    }

    // ==========================================
    // AUTH GUARD & FIRESTORE LISTENERS
    // ==========================================
    async function initWalletForUser(user) {
        if (!user || !user.uid) {
            window.location.replace('login.html');
            return;
        }
        if (hasInitializedForUid === user.uid) return;
        hasInitializedForUid = user.uid;

        paintReferralRewardText();
        attachWalletContentListener();

        // 1. Load identity from users/{uid}
        try {
            const userSnap = await window.fs.collection('users').doc(user.uid).get();
            if (!userSnap.exists) {
                window.location.replace('login.html');
                return;
            }
            const uData = userSnap.data() || {};
            if (uData.status && uData.status !== 'active') {
                await window.auth.signOut().catch(function () {});
                window.location.replace('login.html');
                return;
            }

            window.auWalletState.uid = user.uid;
            window.auWalletState.fullName = String(uData.fullName || '').trim();
            window.auWalletState.username = String(uData.username || '').trim().toLowerCase();
            window.auWalletState.email = String(uData.email || user.email || '').trim();

            const refCodeEl = document.getElementById('refer-code-text');
            if (refCodeEl) refCodeEl.textContent = window.auWalletState.username || '—';

            emitWalletState();

            // Shared support & live chat init (profile.html + wallet.html share the same ticket)
            if (typeof window.auSupportInit === 'function') {
                window.auSupportInit({
                    uid: window.auWalletState.uid,
                    email: window.auWalletState.email,
                    userName: window.auWalletState.fullName || window.auWalletState.username || 'Player',
                    username: window.auWalletState.username
                });
            }

            if (window.location.hash === '#live-chat' && typeof window.openLiveChat === 'function') {
                window.openLiveChat();
            }
        } catch (err) {
            console.error('Wallet users/{uid} load error:', err && err.code, err && err.message);
            window.aeroShowToast('FAILED TO LOAD WALLET');
            return;
        }

        const uid = user.uid;

        // 2. Live balances from wallets/{uid}
        const unsubWallet = window.fs.collection('wallets').doc(uid).onSnapshot(function (snap) {
            const w = snap.exists ? (snap.data() || {}) : {};
            window.auWalletState.deposit = Math.max(0, Number(w.deposit) || 0);
            window.auWalletState.winning = Math.max(0, Number(w.winning) || 0);
            window.auWalletState.loaded = true;
            paintBalances();
            emitWalletState();
        }, function (err) {
            console.error('wallets listener error:', err && err.code, err && err.message);
            window.auWalletState.loaded = true;
            paintBalances();
            emitWalletState();
        });
        unsubscribers.push(unsubWallet);

        // 3. Shared withdraw_requests listener (sorted newest first on client)
        const unsubWithdrawals = window.fs.collection('withdraw_requests')
            .where('uid', '==', uid)
            .limit(100)
            .onSnapshot(function (snap) {
                const list = [];
                snap.forEach(function (doc) {
                    const d = doc.data({ serverTimestamps: 'estimate' }) || {};
                    list.push(Object.assign({ wtn: d.wtn || doc.id, id: doc.id }, d));
                });
                list.sort(function (a, b) {
                    return toMillis(b.createdAt) - toMillis(a.createdAt);
                });
                window.auWalletState.withdrawals = list;
                paintBalances();
                window.renderPayoutsHistory();
                emitWalletState();
            }, function (err) {
                console.error('withdraw_requests listener error:', err && err.code, err && err.message);
            });
        unsubscribers.push(unsubWithdrawals);

        // 4. Transactions listener: wallets/{uid}/transactions
        const unsubTx = window.fs.collection('wallets')
            .doc(uid)
            .collection('transactions')
            .orderBy('createdAt', 'desc')
            .limit(50)
            .onSnapshot(function (snap) {
                const list = [];
                snap.forEach(function (doc) {
                    list.push(Object.assign({ id: doc.id }, doc.data({ serverTimestamps: 'estimate' }) || {}));
                });
                transactionsList = list;
                window.renderTransactionsList();
            }, function (err) {
                console.error('transactions listener error:', err && err.code, err && err.message);
            });
        unsubscribers.push(unsubTx);

        // 5. Referrals listener: where referrerUid == me, sorted newest first on client
        const unsubRefs = window.fs.collection('referrals')
            .where('referrerUid', '==', uid)
            .limit(100)
            .onSnapshot(function (snap) {
                const list = [];
                snap.forEach(function (doc) {
                    list.push(Object.assign({ id: doc.id }, doc.data({ serverTimestamps: 'estimate' }) || {}));
                });
                list.sort(function (a, b) {
                    return toMillis(b.createdAt) - toMillis(a.createdAt);
                });
                referralsList = list;
                window.renderReferralList();
            }, function (err) {
                console.error('referrals listener error:', err && err.code, err && err.message);
            });
        unsubscribers.push(unsubRefs);

        // 6. Live share text & referral_reward from app_settings/app_config
        const unsubConfig = window.fs.collection('app_settings').doc('app_config').onSnapshot(function (snap) {
            if (snap.exists) {
                const data = snap.data() || {};
                const nextLink = (typeof data.share_link === 'string' && window.isSafeHttpsUrl(data.share_link))
                    ? data.share_link.trim()
                    : DEFAULT_SHARE_CONFIG.link;
                const nextMsg = (typeof data.share_message === 'string' && data.share_message.trim())
                    ? data.share_message
                    : DEFAULT_SHARE_CONFIG.message;
                const nextReward = (typeof data.referral_reward === 'number' && Number.isFinite(data.referral_reward) && data.referral_reward >= 0)
                    ? Math.floor(data.referral_reward)
                    : DEFAULT_SHARE_CONFIG.reward;

                shareConfig = { link: nextLink, message: nextMsg, reward: nextReward };
                paintReferralRewardText();
            }
        }, function (err) {
            console.error('app_config listener error:', err && err.code, err && err.message);
        });
        unsubscribers.push(unsubConfig);

        // 7. Check any remembered deposit orderId returned from payment redirect
        checkPendingDepositStatus();
    }

    window.auth.onAuthStateChanged(function (user) {
        if (!user) {
            cleanupListeners();
            window.location.replace('login.html');
            return;
        }
        initWalletForUser(user);
    });
})();
