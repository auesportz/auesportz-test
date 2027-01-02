// ==========================================
// AU Esportz — WALLET UI CONTROLS & SHARED HELPERS
// ==========================================

(function () {
    'use strict';

    window.auActiveWithdrawTab = 'upi';

    // 1. Safe URL Validator (matches profile_ui.js)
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

    // 2. Delayed Navigation & Press Action Helpers (matches profile_ui.js)
    window.delayedNav = function (url) {
        setTimeout(function () {
            window.location.href = url;
        }, 200);
    };

    window.delayedAction = function (callback) {
        if (typeof callback !== 'function') return;
        setTimeout(callback, 200);
    };

    // 3. Clean White Pill Toast (1.4s Auto-Hide, Safe textContent, matches profile_ui.js)
    window.aeroShowToast = function (message) {
        const container = document.getElementById('toast-container');
        if (!container) return;

        const toast = document.createElement('div');
        toast.className = 'bg-white px-6 py-2.5 rounded-full shadow-[0_8px_20px_rgba(11,11,18,0.16)] border border-borderLight flex items-center justify-center toast-animate-bottom mb-2 z-[9999]';

        const span = document.createElement('span');
        span.className = 'text-ink font-black text-xs uppercase tracking-widest text-center';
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

    window.showBottomToast = function () {
        window.aeroShowToast('COPIED');
    };

    // 4. Clipboard Copy Helper (matches profile_ui.js)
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

    window.copyTicketText = function (text) {
        return window.aeroCopyText(text, 'COPIED');
    };
    window.aeroCopyTicket = window.copyTicketText;

    // 5. Screen Navigation
    window.openPageScreen = function (id) {
        const main = document.getElementById('screen-wallet-main');
        if (main) main.classList.add('hidden');
        const target = document.getElementById(id);
        if (target) target.classList.remove('hidden');
    };

    window.closePageScreen = function (id) {
        const target = document.getElementById(id);
        if (target) target.classList.add('hidden');
        const main = document.getElementById('screen-wallet-main');
        if (main) main.classList.remove('hidden');
    };
    window.aeroCloseScreen = window.closePageScreen;

    window.openTransactionsScreen = function () {
        window.openPageScreen('screen-transactions');
        if (typeof window.renderTransactionsList === 'function') window.renderTransactionsList();
    };
    window.closeTransactionsScreen = function () {
        window.closePageScreen('screen-transactions');
    };

    window.openPayoutsScreen = function () {
        window.openPageScreen('screen-payouts');
        if (typeof window.renderPayoutsHistory === 'function') window.renderPayoutsHistory();
    };
    window.closePayoutsScreen = function () {
        window.closePageScreen('screen-payouts');
    };

    window.openReferralScreen = function () {
        window.openPageScreen('screen-referral');
        if (typeof window.renderReferralList === 'function') window.renderReferralList();
    };
    window.closeReferralScreen = function () {
        window.closePageScreen('screen-referral');
    };

    // 6. Add Money & Withdraw Screens
    window.openAddMoneyModal = function () {
        const addAmtEl = document.getElementById('add-amount');
        if (addAmtEl) addAmtEl.value = '';
        window.openPageScreen('screen-add-money');
    };
    window.closeAddMoneyModal = function () {
        window.closePageScreen('screen-add-money');
    };

    window.setAddAmount = function (val) {
        const el = document.getElementById('add-amount');
        if (el) el.value = Number(val) || 0;
    };

    window.setWithdrawAmount = function (inputId, val) {
        const el = document.getElementById(inputId);
        if (el) el.value = Number(val) || 0;
    };

    window.switchWithdrawTab = function (tabName) {
        if (window.auWithdrawBusy) return;
        const target = tabName === 'redeem' ? 'redeem' : 'upi';
        window.auActiveWithdrawTab = target;

        const upiTab = document.getElementById('wd-tab-upi');
        const redeemTab = document.getElementById('wd-tab-redeem');
        const btnUpi = document.getElementById('tab-btn-upi');
        const btnRedeem = document.getElementById('tab-btn-redeem');
        if (!upiTab || !redeemTab || !btnUpi || !btnRedeem) return;

        upiTab.classList.add('hidden');
        redeemTab.classList.add('hidden');
        btnUpi.className = 'flex-1 py-3 text-xs font-bold uppercase rounded-xl transition wd-tab-inactive-style scale-btn';
        btnRedeem.className = 'flex-1 py-3 text-xs font-bold uppercase rounded-xl transition wd-tab-inactive-style scale-btn';

        const activeTab = document.getElementById('wd-tab-' + target);
        const activeBtn = document.getElementById('tab-btn-' + target);
        if (activeTab) activeTab.classList.remove('hidden');
        if (activeBtn) activeBtn.className = 'flex-1 py-3 text-xs font-bold uppercase rounded-xl transition wd-tab-active-grad scale-btn';
    };
    window.aeroSwitchWithdrawTab = window.switchWithdrawTab;

    window.openWithdrawScreen = function () {
        if (!window.auWithdrawBusy) {
            const upiAmt = document.getElementById('withdraw-amount-upi');
            const upiId = document.getElementById('withdraw-upi');
            const redeemAmt = document.getElementById('withdraw-amount-redeem');
            if (upiAmt) upiAmt.value = '';
            if (upiId) upiId.value = '';
            if (redeemAmt) redeemAmt.value = '';

            const loader = document.getElementById('withdraw-loader');
            if (loader) {
                loader.classList.add('hidden');
                loader.classList.remove('flex');
            }
            window.switchWithdrawTab(window.auActiveWithdrawTab || 'upi');
        }

        const winBalEl = document.getElementById('withdraw-available-bal');
        const stateWin = (window.auWalletState && Number(window.auWalletState.winning)) || 0;
        if (winBalEl) winBalEl.textContent = '₹ ' + stateWin;

        window.openPageScreen('screen-withdraw');
        if (typeof window.renderWithdrawHistory === 'function') window.renderWithdrawHistory();
    };
    window.closeWithdrawScreen = function () {
        window.closePageScreen('screen-withdraw');
    };

    window.closeSuccessPopup = function () {
        const popup = document.getElementById('withdraw-success-popup');
        if (popup) popup.classList.add('hidden');
        window.closeWithdrawScreen();
    };

    window.closeRedeemDetailsModal = function () {
        const modal = document.getElementById('modal-redeem-details');
        if (modal) modal.classList.add('hidden');
    };

    window.copyReferCode = function () {
        const code = (window.auWalletState && window.auWalletState.username) || '';
        if (!code) {
            window.aeroShowToast('LOADING CODE');
            return;
        }
        window.aeroCopyText(code, 'COPIED');
    };
    window.aeroCopyReferCode = window.copyReferCode;

    // 7. Hash handler for #live-chat (opens shared support_chat.js live chat)
    window.addEventListener('hashchange', function () {
        if (window.location.hash === '#live-chat' && typeof window.openLiveChat === 'function') {
            window.openLiveChat();
        }
    });
})();
