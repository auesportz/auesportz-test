// ==========================================
// AU Esportz — MINI ADMIN WALLET (CLOUD FIRESTORE)
// Depends on globals from mini_admin.html:
//   window.fs, window.MiniCtx, window.miniToast,
//   window.miniAddUnsub, window.miniOnCtxChange
// ==========================================

(function () {
    'use strict';

    const MIN_WITHDRAW = 50;
    const COOLDOWN_MS = 12 * 60 * 60 * 1000;
    const UPI_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9.-]{1,32}$/;

    let initializedForUid = null;
    let approvedEarned = 0;
    let committedAmount = 0;
    let payoutsList = [];
    let lastRequestAtMs = 0;

    let tasksLoaded = false;
    let payoutsLoaded = false;
    let stateLoaded = false;
    let submitting = false;
    let countdownTimer = null;

    function FV() {
        return firebase.firestore.FieldValue;
    }

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function toMillis(ts) {
        if (!ts) return 0;
        if (typeof ts.toMillis === 'function') return ts.toMillis();
        if (typeof ts.seconds === 'number') return ts.seconds * 1000;
        if (typeof ts === 'number') return ts;
        return 0;
    }

    function formatDate(ts) {
        const ms = toMillis(ts);
        if (!ms) return 'Just now';
        try {
            return new Date(ms).toLocaleString('en-IN', {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit'
            });
        } catch (_) {
            return '';
        }
    }

    function getAvailableBalance() {
        return Math.max(0, approvedEarned - committedAmount);
    }

    function getCooldownRemainingMs() {
        if (!lastRequestAtMs) return 0;
        const diff = (lastRequestAtMs + COOLDOWN_MS) - Date.now();
        return diff > 0 ? diff : 0;
    }

    function formatCountdown(ms) {
        const totalSec = Math.max(0, Math.ceil(ms / 1000));
        const h = Math.floor(totalSec / 3600);
        const m = Math.floor((totalSec % 3600) / 60);
        const s = totalSec % 60;
        if (h > 0) return h + 'h ' + m + 'm';
        if (m > 0) return m + 'm ' + s + 's';
        return s + 's';
    }

    function isDataReady() {
        return tasksLoaded && payoutsLoaded && stateLoaded;
    }

    // ==========================================
    // SUCCESS POPUP (MATCHES OLD WALLET COPY)
    // ==========================================
    function ensureSuccessPopup() {
        let pop = document.getElementById('mini-withdraw-success-popup');
        if (pop) return pop;

        pop = el('div', 'hidden fixed inset-0 z-[550] bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm');
        pop.id = 'mini-withdraw-success-popup';

        const box = el('div', 'bg-white border-t-4 border-greenPro rounded-2xl w-full max-w-sm relative p-6 shadow-2xl text-center pop-animate');

        const circle = el('div', 'w-16 h-16 mx-auto bg-green-50 rounded-full flex items-center justify-center mb-4 border border-green-200');
        circle.appendChild(el('i', 'fa-solid fa-check text-3xl text-greenPro'));

        box.appendChild(circle);
        box.appendChild(el('h2', 'font-esports text-[32px] text-ink leading-none mb-2 tracking-wider', 'SUCCESSFULLY SUBMITTED!'));
        box.appendChild(el('p', 'text-[11px] text-textMuted font-black mb-5 uppercase tracking-wider', 'Your request submitted to Main Admin.'));

        const noteBox = el('div', 'bg-lilac border border-borderLight p-3.5 rounded-xl mb-5');
        const noteP = el('p', 'text-[10px] text-ink font-black uppercase tracking-wider inline-flex items-center gap-1.5');
        noteP.appendChild(el('i', 'fa-solid fa-clock text-greenPro'));
        noteP.appendChild(document.createTextNode('Please wait 12 hours for processing.'));
        noteBox.appendChild(noteP);
        box.appendChild(noteBox);

        // Ticket number (AWN...) shown after a successful request
        const ticketBox = el('div', 'bg-lilac border border-borderLight p-3 rounded-xl mb-5 flex items-center justify-between gap-2');
        ticketBox.appendChild(el('span', 'text-[10px] text-textMuted font-black uppercase tracking-wider', 'Ticket No'));
        const ticketVal = el('span', 'text-xs font-black font-mono text-ink bg-white border border-borderLight px-2 py-1 rounded-lg', '---');
        ticketVal.id = 'mini-withdraw-ticket-no';
        ticketBox.appendChild(ticketVal);
        box.appendChild(ticketBox);

        const closeBtn = el('button', 'w-full bg-lilac text-ink border border-borderLight font-black text-xs py-3 rounded-xl uppercase tracking-widest scale-btn', 'Close');
        closeBtn.type = 'button';
        closeBtn.addEventListener('click', window.closeMiniSuccessPopup);
        box.appendChild(closeBtn);

        pop.appendChild(box);
        document.body.appendChild(pop);
        return pop;
    }

    window.closeMiniSuccessPopup = function () {
        const pop = document.getElementById('mini-withdraw-success-popup');
        if (pop) pop.classList.add('hidden');
    };

    // ==========================================
    // BUILD WALLET TAB UI (SAFE DOM)
    // ==========================================
    function buildWalletTab() {
        const root = document.getElementById('tab-wallet');
        if (!root) return;
        root.textContent = '';

        // Balance card
        const balCard = el('div', 'bg-white border border-borderLight border-l-4 border-l-greenPro p-4 rounded-2xl shadow-raised space-y-3 min-w-0');
        const topRow = el('div', 'flex justify-between items-center gap-3 min-w-0');
        const bLeft = el('div', 'min-w-0');
        bLeft.appendChild(el('p', 'text-[9.5px] text-textMuted font-black uppercase mb-1 tracking-widest', 'Available to Withdraw'));
        const balVal = el('h2', 'font-esports text-[44px] text-greenPro leading-none m-0', '₹0');
        balVal.id = 'wallet-balance';
        bLeft.appendChild(balVal);

        const iconCircle = el('div', 'w-12 h-12 bg-green-50 rounded-full flex items-center justify-center border border-green-200 shrink-0');
        iconCircle.appendChild(el('i', 'fa-solid fa-wallet text-2xl text-greenPro'));

        topRow.appendChild(bLeft);
        topRow.appendChild(iconCircle);
        balCard.appendChild(topRow);

        const breakdown = el('div', 'grid grid-cols-2 gap-2 pt-2.5 border-t border-borderLight');
        const earnedBox = el('div', 'bg-lilac rounded-xl px-2.5 py-1.5 min-w-0');
        earnedBox.appendChild(el('p', 'text-[8px] font-black text-textMuted uppercase tracking-wider', 'Approved Earned'));
        const earnedEl = el('p', 'text-xs font-black text-ink truncate mt-0.5', '₹0');
        earnedEl.id = 'wallet-approved-total';
        earnedBox.appendChild(earnedEl);

        const usedBox = el('div', 'bg-lilac rounded-xl px-2.5 py-1.5 min-w-0');
        usedBox.appendChild(el('p', 'text-[8px] font-black text-textMuted uppercase tracking-wider', 'Pending / Paid'));
        const usedEl = el('p', 'text-xs font-black text-ink truncate mt-0.5', '₹0');
        usedEl.id = 'wallet-committed-total';
        usedBox.appendChild(usedEl);

        breakdown.appendChild(earnedBox);
        breakdown.appendChild(usedBox);
        balCard.appendChild(breakdown);
        root.appendChild(balCard);

        // Withdraw Form Card
        const formBox = el('div', 'bg-white p-4 rounded-2xl border border-borderLight shadow-raised space-y-3 min-w-0');
        formBox.id = 'mini-withdraw-form-box';
        formBox.appendChild(el('h4', 'text-xs font-black text-ink uppercase tracking-wider', 'Withdraw Earnings'));

        const statusBanner = el('div', 'hidden rounded-xl p-3 text-center border');
        statusBanner.id = 'mini-withdraw-status-banner';
        const statusTitle = el('p', 'text-[11px] font-black uppercase tracking-wider');
        statusTitle.id = 'mini-withdraw-status-title';
        const statusSub = el('p', 'text-[9.5px] font-bold mt-0.5');
        statusSub.id = 'mini-withdraw-status-sub';
        statusBanner.appendChild(statusTitle);
        statusBanner.appendChild(statusSub);
        formBox.appendChild(statusBanner);

        const upiInp = el('input', 'auth-input text-xs p-3 h-11 font-mono');
        upiInp.type = 'text';
        upiInp.id = 'mini-withdraw-upi';
        upiInp.maxLength = 100;
        upiInp.autocomplete = 'off';
        upiInp.autocapitalize = 'none';
        upiInp.spellcheck = false;
        upiInp.placeholder = 'Enter UPI ID (e.g. name@bank)';
        formBox.appendChild(upiInp);

        const amtInp = el('input', 'auth-input text-xs p-3 h-11 font-black');
        amtInp.type = 'number';
        amtInp.inputMode = 'numeric';
        amtInp.min = String(MIN_WITHDRAW);
        amtInp.step = '1';
        amtInp.id = 'mini-withdraw-amount';
        amtInp.placeholder = 'Amount (Min ₹50)';
        formBox.appendChild(amtInp);

        const submitBtn = el('button', 'w-full bg-sunflower text-ink font-esports text-[24px] py-2.5 rounded-xl shadow-sunflower-glow tracking-widest flex justify-center items-center gap-2 uppercase scale-btn');
        submitBtn.type = 'button';
        submitBtn.id = 'mini-withdraw-submit-btn';
        submitBtn.appendChild(el('i', 'fa-solid fa-paper-plane text-xs'));
        submitBtn.appendChild(el('span', '', 'SEND REQUEST'));
        submitBtn.addEventListener('click', window.requestMiniWithdraw);
        formBox.appendChild(submitBtn);
        root.appendChild(formBox);

        // Loader card
        const loader = el('div', 'hidden flex-col items-center justify-center py-7 bg-white border border-borderLight rounded-2xl shadow-raised');
        loader.id = 'mini-withdraw-loader';
        loader.appendChild(el('i', 'fa-solid fa-circle-notch fa-spin text-royalBlue text-3xl'));
        loader.appendChild(el('p', 'text-[10px] text-textMuted font-black mt-3 uppercase tracking-widest', 'Processing Request...'));
        root.appendChild(loader);

        // History section
        const histWrap = el('div', 'pt-1 pb-4 min-w-0');
        const histHead = el('h4', 'text-[10.5px] font-black text-textMuted uppercase border-b border-borderLight pb-2 mb-3 tracking-widest flex items-center gap-1.5');
        histHead.appendChild(el('i', 'fa-solid fa-clock-rotate-left'));
        histHead.appendChild(document.createTextNode('Payout History'));
        histWrap.appendChild(histHead);

        const histBox = el('div', 'space-y-2.5');
        histBox.id = 'mini-payout-history';
        histWrap.appendChild(histBox);
        root.appendChild(histWrap);
    }

    function updateFormState() {
        const balEl = document.getElementById('wallet-balance');
        const earnedEl = document.getElementById('wallet-approved-total');
        const usedEl = document.getElementById('wallet-committed-total');
        const banner = document.getElementById('mini-withdraw-status-banner');
        const bannerTitle = document.getElementById('mini-withdraw-status-title');
        const bannerSub = document.getElementById('mini-withdraw-status-sub');
        const upiInp = document.getElementById('mini-withdraw-upi');
        const amtInp = document.getElementById('mini-withdraw-amount');
        const submitBtn = document.getElementById('mini-withdraw-submit-btn');

        const avail = getAvailableBalance();
        if (balEl) balEl.textContent = '₹' + avail;
        if (earnedEl) earnedEl.textContent = '₹' + approvedEarned;
        if (usedEl) usedEl.textContent = '₹' + committedAmount;
        if (amtInp) amtInp.max = avail > 0 ? String(avail) : '';

        if (!banner || !bannerTitle || !bannerSub || !submitBtn) return;

        const ready = isDataReady();
        const cooldownMs = getCooldownRemainingMs();
        const btnSpan = submitBtn.querySelector('span');
        const btnIcon = submitBtn.querySelector('i');

        if (!ready) {
            banner.className = 'rounded-xl p-3 text-center border bg-lilac border-borderLight';
            bannerTitle.className = 'text-[10.5px] font-black uppercase tracking-wider text-textMuted';
            bannerTitle.textContent = 'LOADING WALLET...';
            bannerSub.className = 'hidden';
            if (upiInp) upiInp.disabled = true;
            if (amtInp) amtInp.disabled = true;
            submitBtn.disabled = true;
            if (btnSpan) btnSpan.textContent = 'LOADING...';
            if (btnIcon) btnIcon.className = 'fa-solid fa-circle-notch fa-spin text-xs';
            return;
        }

        if (approvedEarned <= 0) {
            banner.className = 'rounded-xl p-3 text-center border bg-lilac border-borderLight';
            bannerTitle.className = 'text-[11px] font-black uppercase tracking-wider text-ink';
            bannerTitle.textContent = 'NO EARNINGS YET';
            bannerSub.className = 'text-[9.5px] font-bold text-textMuted mt-0.5 block';
            bannerSub.textContent = 'Complete tasks and wait for Main Admin reward approval.';
            if (upiInp) upiInp.disabled = true;
            if (amtInp) amtInp.disabled = true;
            submitBtn.disabled = true;
            if (btnSpan) btnSpan.textContent = 'NO EARNINGS YET';
            if (btnIcon) btnIcon.className = 'fa-solid fa-lock text-xs';
            return;
        }

        if (cooldownMs > 0) {
            const label = 'NEXT WITHDRAWAL IN ' + formatCountdown(cooldownMs);
            banner.className = 'rounded-xl p-3 text-center border bg-amber-50 border-amber-200';
            bannerTitle.className = 'text-[11px] font-black uppercase tracking-wider text-amber-800';
            bannerTitle.textContent = label;
            bannerSub.className = 'text-[9.5px] font-bold text-amber-700 mt-0.5 block';
            bannerSub.textContent = 'Only 1 withdrawal request is allowed every 12 hours.';
            if (upiInp) upiInp.disabled = true;
            if (amtInp) amtInp.disabled = true;
            submitBtn.disabled = true;
            if (btnSpan) btnSpan.textContent = 'WAIT ' + formatCountdown(cooldownMs);
            if (btnIcon) btnIcon.className = 'fa-solid fa-clock text-xs';
            return;
        }

        if (avail < MIN_WITHDRAW) {
            banner.className = 'rounded-xl p-2.5 text-center border bg-lilac border-borderLight';
            bannerTitle.className = 'text-[10px] font-black uppercase tracking-wider text-ink';
            bannerTitle.textContent = 'MINIMUM WITHDRAWAL ₹50';
            bannerSub.className = 'text-[9px] font-bold text-textMuted mt-0.5 block';
            bannerSub.textContent = 'Available balance is below ₹50.';
            if (upiInp) upiInp.disabled = false;
            if (amtInp) amtInp.disabled = false;
            submitBtn.disabled = submitting;
            if (btnSpan) btnSpan.textContent = 'SEND REQUEST';
            if (btnIcon) btnIcon.className = 'fa-solid fa-paper-plane text-xs';
            return;
        }

        banner.className = 'hidden';
        if (upiInp) upiInp.disabled = false;
        if (amtInp) amtInp.disabled = false;
        submitBtn.disabled = submitting;
        if (btnSpan) btnSpan.textContent = 'SEND REQUEST';
        if (btnIcon) btnIcon.className = 'fa-solid fa-paper-plane text-xs';
    }

    function renderHistory() {
        const box = document.getElementById('mini-payout-history');
        if (!box) return;
        box.textContent = '';

        if (!payoutsLoaded) {
            const p = el('p', 'text-center text-xs text-textMuted font-bold mt-4 uppercase tracking-widest', 'Loading...');
            box.appendChild(p);
            return;
        }

        if (!payoutsList.length) {
            const empty = el('p', 'text-center text-xs text-gray-400 font-bold mt-4 tracking-wider', 'No withdrawals yet.');
            box.appendChild(empty);
            return;
        }

        const sorted = payoutsList.slice().sort(function (a, b) {
            return toMillis(b.createdAt) - toMillis(a.createdAt);
        });

        sorted.forEach(function (w) {
            let badgeClass = 'bg-amber-100 text-amber-700';
            let label = 'PENDING';
            if (w.status === 'paid') {
                badgeClass = 'bg-green-100 text-greenPro';
                label = 'PAID';
            } else if (w.status === 'rejected') {
                badgeClass = 'bg-red-100 text-danger';
                label = 'REJECTED';
            }

            const card = el('div', 'bg-white border border-borderLight p-3.5 rounded-2xl shadow-sm flex items-center justify-between gap-3 min-w-0');
            const left = el('div', 'min-w-0 flex-1');
            if (w.ticketNo) left.appendChild(el('p', 'text-[10px] font-black text-royalBlue font-mono tracking-wider mb-0.5', w.ticketNo));
            left.appendChild(el('p', 'text-xs font-black text-ink font-mono break-all truncate', w.upi || ''));
            left.appendChild(el('p', 'text-[10px] text-textMuted font-bold mt-0.5', formatDate(w.createdAt)));

            const right = el('div', 'text-right shrink-0');
            right.appendChild(el('p', 'font-esports text-2xl text-ink leading-none', '₹' + (Number(w.amount) || 0)));
            right.appendChild(el('span', 'inline-block text-[8px] font-black uppercase px-2 py-0.5 rounded mt-1 ' + badgeClass, label));

            card.appendChild(left);
            card.appendChild(right);
            box.appendChild(card);
        });
    }

    function renderAll() {
        updateFormState();
        renderHistory();
    }

    // ==========================================
    // SUBMIT WITHDRAWAL REQUEST (ATOMIC BATCH)
    // ==========================================
    window.requestMiniWithdraw = async function () {
        if (submitting) return;
        const uid = window.MiniCtx && window.MiniCtx.uid;
        if (!uid || !window.fs) return;

        if (!isDataReady()) {
            window.miniToast('LOADING WALLET');
            return;
        }
        if (approvedEarned <= 0) {
            window.miniToast('NO EARNINGS YET');
            return;
        }
        const remMs = getCooldownRemainingMs();
        if (remMs > 0) {
            window.miniToast('WAIT ' + formatCountdown(remMs));
            return;
        }

        const upiInput = document.getElementById('mini-withdraw-upi');
        const amtInput = document.getElementById('mini-withdraw-amount');
        if (!upiInput || !amtInput) return;

        const upi = upiInput.value.trim();
        const rawAmt = amtInput.value.trim();

        if (!upi || !rawAmt) {
            window.miniToast('ENTER UPI & AMOUNT');
            return;
        }
        if (!UPI_REGEX.test(upi) || upi.length < 5 || upi.length > 100) {
            window.miniToast('INVALID UPI ID');
            upiInput.focus();
            return;
        }
        if (!/^[0-9]+$/.test(rawAmt)) {
            window.miniToast('WHOLE RUPEES ONLY');
            amtInput.focus();
            return;
        }

        const amt = Number(rawAmt);
        const maxBal = getAvailableBalance();
        if (!Number.isInteger(amt) || amt < MIN_WITHDRAW) {
            window.miniToast('MINIMUM ₹50');
            amtInput.focus();
            return;
        }
        if (amt > maxBal) {
            window.miniToast('INSUFFICIENT BALANCE');
            amtInput.focus();
            return;
        }

        const ctx = window.MiniCtx;
        const hostName = String(ctx.hostName || '').trim().slice(0, 40);
        const username = String(ctx.username || '').trim().toLowerCase().slice(0, 40);

        submitting = true;
        const formBox = document.getElementById('mini-withdraw-form-box');
        const loader = document.getElementById('mini-withdraw-loader');
        if (formBox) formBox.classList.add('hidden');
        if (loader) {
            loader.classList.remove('hidden');
            loader.classList.add('flex');
        }

        try {
            // One atomic transaction: next AWN ticket number + payout request + 12h cooldown marker
            const counterRef = window.fs.collection('counters').doc('admin_payout_tickets');
            const stateRef = window.fs.collection('admin_payout_state').doc(uid);
            let ticketNo = '';

            await window.fs.runTransaction(async function (tx) {
                const cSnap = await tx.get(counterRef);
                if (!cSnap.exists) throw new Error('COUNTER_MISSING');
                const cur = Number((cSnap.data() || {}).next);
                if (!Number.isInteger(cur) || cur < 0) throw new Error('COUNTER_MISSING');
                const nextNo = cur + 1;
                ticketNo = 'AWN' + nextNo;
                const payoutRef = window.fs.collection('admin_payouts').doc(ticketNo);

                tx.update(counterRef, { next: nextNo });
                tx.set(payoutRef, {
                    ticketNo: ticketNo,
                    uid: uid,
                    hostName: hostName,
                    username: username,
                    upi: upi,
                    amount: amt,
                    status: 'pending',
                    createdAt: FV().serverTimestamp()
                });
                tx.set(stateRef, {
                    lastRequestAt: FV().serverTimestamp()
                });
            });

            upiInput.value = '';
            amtInput.value = '';
            const popEl = ensureSuccessPopup();
            const tEl = document.getElementById('mini-withdraw-ticket-no');
            if (tEl) tEl.textContent = ticketNo;
            popEl.classList.remove('hidden');
        } catch (err) {
            console.error('Mini payout submit error:', err && err.code, err && err.message);
            if (err && err.message === 'COUNTER_MISSING') {
                window.miniToast('SETUP PENDING. TELL MAIN ADMIN');
            } else if (err && err.code === 'permission-denied') {
                window.miniToast('WAIT 12H OR CHECK DETAILS');
            } else {
                window.miniToast('REQUEST FAILED');
            }
        } finally {
            submitting = false;
            if (loader) {
                loader.classList.add('hidden');
                loader.classList.remove('flex');
            }
            if (formBox) formBox.classList.remove('hidden');
            updateFormState();
        }
    };

    // ==========================================
    // FIRESTORE LISTENERS + LIVE COUNTDOWN
    // ==========================================
    function attachListeners(uid) {
        // 1. Approved earnings from tasks where hostUid == my uid (satisfiable by Part 1 rules, no composite index)
        const unsubTasks = window.fs.collection('tasks')
            .where('hostUid', '==', uid)
            .onSnapshot(function (snap) {
                let sum = 0;
                snap.forEach(function (doc) {
                    const t = doc.data() || {};
                    if (t.rewardStatus === 'approved') {
                        const r = Number(t.reward);
                        if (Number.isFinite(r) && r > 0) sum += Math.floor(r);
                    }
                });
                approvedEarned = sum;
                tasksLoaded = true;
                updateFormState();
            }, function (err) {
                console.error('wallet tasks listener error:', err && err.code, err && err.message);
                tasksLoaded = true;
                updateFormState();
            });

        // 2. My admin_payouts (no orderBy to avoid composite index; sorted client-side newest first)
        const unsubPayouts = window.fs.collection('admin_payouts')
            .where('uid', '==', uid)
            .onSnapshot(function (snap) {
                const list = [];
                let committed = 0;
                snap.forEach(function (doc) {
                    const d = doc.data({ serverTimestamps: 'estimate' }) || {};
                    list.push(Object.assign({ id: doc.id }, d));
                    if (d.status === 'pending' || d.status === 'paid') {
                        const a = Number(d.amount);
                        if (Number.isFinite(a) && a > 0) committed += Math.floor(a);
                    }
                });
                payoutsList = list;
                committedAmount = committed;
                payoutsLoaded = true;
                renderAll();
            }, function (err) {
                console.error('admin_payouts listener error:', err && err.code, err && err.message);
                payoutsLoaded = true;
                renderAll();
                window.miniToast('WALLET LOAD FAILED');
            });

        // 3. 12-hour cooldown doc
        const unsubState = window.fs.collection('admin_payout_state')
            .doc(uid)
            .onSnapshot(function (snap) {
                if (snap.exists) {
                    const d = snap.data({ serverTimestamps: 'estimate' }) || {};
                    lastRequestAtMs = toMillis(d.lastRequestAt);
                } else {
                    lastRequestAtMs = 0;
                }
                stateLoaded = true;
                updateFormState();
            }, function (err) {
                console.error('admin_payout_state listener error:', err && err.code, err && err.message);
                stateLoaded = true;
                updateFormState();
            });

        countdownTimer = setInterval(function () {
            if (getCooldownRemainingMs() > 0 || (stateLoaded && lastRequestAtMs > 0)) {
                updateFormState();
            }
        }, 1000);

        window.miniAddUnsub(unsubTasks);
        window.miniAddUnsub(unsubPayouts);
        window.miniAddUnsub(unsubState);
        window.miniAddUnsub(function () {
            if (countdownTimer) {
                clearInterval(countdownTimer);
                countdownTimer = null;
            }
        });
    }

    // ==========================================
    // PUBLIC INIT
    // ==========================================
    window.MiniWallet = {
        init: function () {
            const uid = window.MiniCtx && window.MiniCtx.uid;
            if (!uid || !window.fs) return;
            if (initializedForUid === uid) {
                renderAll();
                return;
            }
            initializedForUid = uid;

            ensureSuccessPopup();
            buildWalletTab();
            renderAll();
            attachListeners(uid);
            window.miniOnCtxChange(updateFormState);
        }
    };
})();
