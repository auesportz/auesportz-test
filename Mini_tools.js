// ==========================================
// AU Esportz — MINI ADMIN TOOLS (CLOUD FIRESTORE)
// Depends on globals from mini_admin.html:
//   window.fs, window.MiniCtx, window.miniToast,
//   window.miniAddUnsub, window.miniOnCtxChange,
//   window.miniIsSafeHttpsUrl, window.switchTab
// ==========================================

(function () {
    'use strict';

    const TICKET_LIST_LIMIT = 50;
    const MESSAGE_LIST_LIMIT = 200;
    const MAX_REPLY_CHARS = 2000;
    const MAX_TIME_CHARS = 30;

    let initialized = false;
    let currentFilter = 'all'; // 'all' | 'open' | 'unread' | 'closed'

    let ticketsCache = [];
    let activeTicketNo = '';
    let activeTicketData = null;

    let ticketsUnsub = null;
    let activeTicketDocUnsub = null;
    let messagesUnsub = null;
    let sendingReply = false;
    let closingTicket = false;

    const toolCardRefs = {};

    function FV() {
        return firebase.firestore.FieldValue;
    }

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function hasPerm(key) {
        return !!(window.MiniCtx && window.MiniCtx.perms && window.MiniCtx.perms[key] === true);
    }

    function isSafeTicketId(id) {
        return typeof id === 'string' && id.trim() !== '' && id.indexOf('/') === -1 && id.length <= 128;
    }

    function toMillis(ts) {
        if (!ts) return 0;
        if (typeof ts.toMillis === 'function') return ts.toMillis();
        if (typeof ts.seconds === 'number') return ts.seconds * 1000;
        if (typeof ts === 'number') return ts;
        return 0;
    }

    function formatShortTime(ts) {
        const ms = toMillis(ts);
        if (!ms) return '';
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

    function formatChatTimeNow() {
        try {
            return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }).slice(0, MAX_TIME_CHARS);
        } catch (_) {
            const d = new Date();
            const hh = String(d.getHours()).padStart(2, '0');
            const mm = String(d.getMinutes()).padStart(2, '0');
            return (hh + ':' + mm).slice(0, MAX_TIME_CHARS);
        }
    }

    function copyText(value) {
        const txt = String(value || '').trim();
        if (!txt) return;
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(txt).then(function () {
                window.miniToast('COPIED');
            }).catch(function () { fallbackCopy(txt); });
        } else {
            fallbackCopy(txt);
        }
    }

    function fallbackCopy(txt) {
        try {
            const ta = document.createElement('textarea');
            ta.value = txt;
            ta.setAttribute('readonly', '');
            ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
            document.body.appendChild(ta);
            ta.select();
            ta.setSelectionRange(0, txt.length);
            document.execCommand('copy');
            document.body.removeChild(ta);
            window.miniToast('COPIED');
        } catch (_) {
            window.miniToast('COPY FAILED');
        }
    }

    function emptyBox(iconClass, text) {
        const wrap = el('div', 'bg-white border border-dashed border-gray-300 rounded-2xl p-7 text-center shadow-sm');
        wrap.appendChild(el('i', 'fa-solid ' + iconClass + ' text-2xl text-gray-300 mb-2 block'));
        wrap.appendChild(el('p', 'text-[10px] text-gray-400 font-black uppercase tracking-widest', text));
        return wrap;
    }

    // ==========================================
    // MODALS (SAFE DOM — NO innerHTML / NO alert/confirm)
    // ==========================================
    function ensurePermissionPopup() {
        let pop = document.getElementById('permission-denied-popup');
        if (pop) return pop;

        pop = el('div', 'hidden fixed inset-0 z-[600] bg-black/70 flex items-center justify-center p-4 backdrop-blur-sm');
        pop.id = 'permission-denied-popup';

        const box = el('div', 'bg-white border-t-4 border-danger rounded-2xl w-full max-w-sm relative p-6 shadow-2xl text-center pop-animate');

        const circle = el('div', 'w-16 h-16 mx-auto bg-danger rounded-full flex items-center justify-center mb-4 shadow-md');
        circle.appendChild(el('i', 'fa-solid fa-xmark text-3xl text-white'));

        box.appendChild(circle);
        box.appendChild(el('h2', 'font-esports text-[34px] text-ink leading-none mb-1.5 tracking-widest', 'ACCESS DENIED'));
        box.appendChild(el('p', 'text-[11px] text-textMuted font-black mb-4 uppercase tracking-widest', 'You do not have permission.'));

        const info = el('div', 'bg-lilac border border-borderLight p-3.5 rounded-xl mb-5 text-center');
        const infoText = el('p', 'text-[11px] text-ink font-black uppercase tracking-wider leading-relaxed');
        infoText.appendChild(document.createTextNode('Request your '));
        infoText.appendChild(el('span', 'text-royalBlue', 'Main Admin'));
        infoText.appendChild(document.createElement('br'));
        infoText.appendChild(document.createTextNode('to approve this feature.'));
        info.appendChild(infoText);
        box.appendChild(info);

        const okBtn = el('button', 'w-full bg-danger text-white font-black text-xs py-3 rounded-xl uppercase tracking-widest shadow-md scale-btn', 'Understand');
        okBtn.type = 'button';
        okBtn.addEventListener('click', window.closePermissionPopup);
        box.appendChild(okBtn);

        pop.appendChild(box);
        document.body.appendChild(pop);
        return pop;
    }

    function showDenied() {
        const pop = ensurePermissionPopup();
        pop.classList.remove('hidden');
    }

    window.closePermissionPopup = function () {
        const pop = document.getElementById('permission-denied-popup');
        if (pop) pop.classList.add('hidden');
    };

    function showConfirmDialog(opts) {
        return new Promise(function (resolve) {
            const ov = el('div', 'fixed inset-0 z-[700] bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm');
            const box = el('div', 'bg-white rounded-2xl w-full max-w-sm p-5 shadow-2xl pop-animate border-t-4 ' + (opts.danger ? 'border-danger' : 'border-royalBlue'));

            box.appendChild(el('h3', 'font-esports text-[26px] text-ink leading-none tracking-wider m-0 mb-2', opts.title || 'CONFIRM'));
            box.appendChild(el('p', 'text-[11px] text-textMuted font-bold leading-relaxed mb-4', opts.message || ''));

            const actions = el('div', 'flex gap-2.5');
            const cancelBtn = el('button', 'flex-1 bg-lilac border border-borderLight text-ink font-black text-[11px] py-3 rounded-xl uppercase tracking-widest scale-btn', 'Cancel');
            cancelBtn.type = 'button';
            const okBtn = el('button', 'flex-1 ' + (opts.danger ? 'bg-danger text-white' : 'bg-sunflower text-ink') + ' font-black text-[11px] py-3 rounded-xl uppercase tracking-widest scale-btn', opts.okText || 'Confirm');
            okBtn.type = 'button';

            function done(val) {
                ov.remove();
                resolve(val);
            }
            cancelBtn.addEventListener('click', function () { done(false); });
            okBtn.addEventListener('click', function () { done(true); });

            actions.appendChild(cancelBtn);
            actions.appendChild(okBtn);
            box.appendChild(actions);
            ov.appendChild(box);
            document.body.appendChild(ov);
        });
    }

    // ==========================================
    // FULL-SCREEN OVERLAY PANEL HELPER
    // ==========================================
    function ensurePanel(id, titleText, onClose) {
        let p = document.getElementById(id);
        if (p) return p;

        p = el('div', 'hidden fixed inset-0 z-[400] bg-lilac flex flex-col');
        p.id = id;

        const header = el('div', 'w-full bg-royalBlue h-16 px-4 flex items-center gap-3 shrink-0 shadow-header-blue');
        const backBtn = el('button', 'w-9 h-9 rounded-xl bg-white/15 border border-white/25 text-white flex items-center justify-center shrink-0 scale-btn');
        backBtn.type = 'button';
        backBtn.setAttribute('aria-label', 'Back');
        backBtn.appendChild(el('i', 'fa-solid fa-arrow-left text-sm'));
        backBtn.addEventListener('click', function () {
            if (typeof onClose === 'function') onClose();
            else window.closeMiniPanel(id);
        });

        const titleEl = el('h1', 'font-esports text-[26px] font-bold text-white leading-none tracking-wider truncate m-0 flex-1 min-w-0', titleText);
        titleEl.id = id + '-title';

        header.appendChild(backBtn);
        header.appendChild(titleEl);

        const body = el('div', 'flex-1 overflow-y-auto overflow-x-hidden flex flex-col min-h-0');
        body.id = id + '-body';

        p.appendChild(header);
        p.appendChild(body);
        document.body.appendChild(p);
        return p;
    }

    function detachActiveTicketListeners() {
        if (typeof activeTicketDocUnsub === 'function') {
            try { activeTicketDocUnsub(); } catch (_) {}
        }
        activeTicketDocUnsub = null;

        if (typeof messagesUnsub === 'function') {
            try { messagesUnsub(); } catch (_) {}
        }
        messagesUnsub = null;
    }

    function detachAllSupportListeners() {
        detachActiveTicketListeners();
        if (typeof ticketsUnsub === 'function') {
            try { ticketsUnsub(); } catch (_) {}
        }
        ticketsUnsub = null;
        activeTicketNo = '';
        activeTicketData = null;
        ticketsCache = [];
    }

    window.closeMiniPanel = function (id) {
        const p = document.getElementById(id);
        if (p) p.classList.add('hidden');
        if (id === 'mini-support-panel') {
            detachAllSupportListeners();
        }
    };

    // ==========================================
    // TOOLS TAB UI (3 PERMISSION-GATED CARDS)
    // ==========================================
    const TOOL_DEFS = [
        {
            perm: 'tasksHost',
            title: 'Tasks',
            sub: 'Manage & host matches',
            icon: 'fa-list-check',
            onOpen: function () {
                if (!hasPerm('tasksHost')) return showDenied();
                if (typeof window.switchTab === 'function') window.switchTab('tasks');
            }
        },
        {
            perm: 'liveChat',
            title: '24/7 Chat Support',
            sub: 'Reply to user queries',
            icon: 'fa-headset',
            onOpen: function () {
                window.openSupportPanel();
            }
        },
        {
            perm: 'withdraw',
            title: 'Withdrawal Requests',
            sub: 'Approve pending payouts',
            icon: 'fa-money-bill-wave',
            onOpen: function () {
                window.openWithdrawalPanel();
            }
        }
    ];

    function buildToolsTab() {
        const root = document.getElementById('tab-tools');
        if (!root) return;
        root.textContent = '';

        // Banner
        const banner = el('div', 'bg-royalBlue rounded-2xl p-4 shadow-header-blue flex justify-between items-center gap-3 min-w-0');
        const bLeft = el('div', 'min-w-0');
        bLeft.appendChild(el('p', 'text-[9px] text-white/80 font-black uppercase tracking-widest mb-1', 'Management'));
        bLeft.appendChild(el('h2', 'font-esports text-[34px] text-white leading-none tracking-wider m-0', 'ADMIN TOOLS'));
        banner.appendChild(bLeft);
        banner.appendChild(el('i', 'fa-solid fa-toolbox text-4xl text-white/85 shrink-0 mr-1'));
        root.appendChild(banner);

        // Card container
        const list = el('div', 'bg-white border border-borderLight rounded-2xl p-2 shadow-raised space-y-2');
        TOOL_DEFS.forEach(function (def) {
            const row = el('button', 'w-full text-left flex items-center justify-between gap-3 p-3 rounded-xl border border-transparent hover:bg-lilac/60 transition scale-btn min-w-0');
            row.type = 'button';
            row.addEventListener('click', def.onOpen);

            const left = el('div', 'flex items-center gap-3 min-w-0 flex-1');
            const iconBox = el('div', 'w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border');
            const iconEl = el('i', 'fa-solid ' + def.icon + ' text-lg');
            iconBox.appendChild(iconEl);

            const textWrap = el('div', 'min-w-0 flex-1');
            textWrap.appendChild(el('span', 'text-sm font-black text-ink tracking-wide uppercase block truncate', def.title));
            textWrap.appendChild(el('span', 'text-[9.5px] text-textMuted font-bold uppercase tracking-wider block truncate mt-0.5', def.sub));

            left.appendChild(iconBox);
            left.appendChild(textWrap);

            const lockWrap = el('div', 'w-8 h-8 rounded-lg flex items-center justify-center shrink-0 shadow-sm');
            const lockIcon = el('i', 'fa-solid text-xs text-white');
            lockWrap.appendChild(lockIcon);

            row.appendChild(left);
            row.appendChild(lockWrap);
            list.appendChild(row);

            toolCardRefs[def.perm] = {
                row: row,
                iconBox: iconBox,
                iconEl: iconEl,
                textWrap: textWrap,
                lockWrap: lockWrap,
                lockIcon: lockIcon
            };
        });

        root.appendChild(list);
        applyLockUI();
    }

    function applyLockUI() {
        TOOL_DEFS.forEach(function (def) {
            const ref = toolCardRefs[def.perm];
            if (!ref) return;
            const ok = hasPerm(def.perm);

            ref.iconBox.className = ok
                ? 'w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border bg-lilac border-borderLight'
                : 'w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border bg-gray-100 border-gray-200 opacity-60 grayscale';

            ref.iconEl.className = 'fa-solid ' + def.icon + ' text-lg ' + (ok ? 'text-royalBlue' : 'text-gray-500');
            ref.textWrap.className = ok ? 'min-w-0 flex-1' : 'min-w-0 flex-1 opacity-60';

            ref.lockWrap.className = 'w-8 h-8 rounded-lg flex items-center justify-center shrink-0 shadow-sm ' + (ok ? 'bg-greenPro' : 'bg-danger');
            ref.lockIcon.className = 'fa-solid text-xs text-white ' + (ok ? 'fa-lock-open' : 'fa-lock');
        });

        // Immediately close open tool panels if permission is revoked live
        const supPanel = document.getElementById('mini-support-panel');
        if (!hasPerm('liveChat') && supPanel && !supPanel.classList.contains('hidden')) {
            window.closeMiniPanel('mini-support-panel');
            window.miniToast('ACCESS REVOKED');
        }

        const wdPanel = document.getElementById('mini-wd-panel');
        if (!hasPerm('withdraw') && wdPanel && !wdPanel.classList.contains('hidden')) {
            window.closeMiniPanel('mini-wd-panel');
            window.miniToast('ACCESS REVOKED');
        }
    }

    // ==========================================
    // WITHDRAWAL REQUESTS PANEL (PLACEHOLDER UNTIL WALLET MIGRATION)
    // ==========================================
    window.openWithdrawalPanel = function () {
        if (!hasPerm('withdraw')) return showDenied();

        const panel = ensurePanel('mini-wd-panel', 'WITHDRAWAL REQUESTS', function () {
            window.closeMiniPanel('mini-wd-panel');
        });
        const body = document.getElementById('mini-wd-panel-body');
        if (body) {
            body.textContent = '';
            const wrap = el('div', 'flex-1 flex items-center justify-center p-5');
            const card = el('div', 'bg-white border border-borderLight rounded-3xl p-8 w-full max-w-xs text-center shadow-raised');
            const iconBox = el('div', 'w-14 h-14 mx-auto rounded-2xl bg-lilac flex items-center justify-center mb-3');
            iconBox.appendChild(el('i', 'fa-solid fa-money-bill-wave text-royalBlue text-2xl'));
            card.appendChild(iconBox);
            card.appendChild(el('h2', 'font-esports text-[32px] font-bold text-ink leading-none tracking-wider', 'COMING SOON'));
            card.appendChild(el('p', 'text-[11px] font-bold text-textMuted mt-2 leading-relaxed', 'Player withdrawal requests will open here after the Wallet page is migrated to Cloud Firestore.'));
            wrap.appendChild(card);
            body.appendChild(wrap);
        }

        // TODO: Once the player Wallet page is migrated to Cloud Firestore,
        // attach an onSnapshot listener here for pending payout requests (registered with
        // window.miniAddUnsub) and route approve/reject actions through window.callPayWorker(...)
        // so browser code never mutates player wallet balances.

        panel.classList.remove('hidden');
    };

    // ==========================================
    // 24/7 CHAT SUPPORT PANEL (MATCHES support_chat.js MODEL)
    // ==========================================
    function sortTickets(list) {
        return list.slice().sort(function (a, b) {
            const aClosed = a.status === 'closed' ? 1 : 0;
            const bClosed = b.status === 'closed' ? 1 : 0;
            if (aClosed !== bClosed) return aClosed - bClosed;
            return toMillis(b.lastTime) - toMillis(a.lastTime);
        });
    }

    function filterTickets(list) {
        return list.filter(function (t) {
            if (!t || t.hidden === true) return false;
            if (currentFilter === 'open') return t.status !== 'closed';
            if (currentFilter === 'closed') return t.status === 'closed';
            if (currentFilter === 'unread') return t.unread === true;
            return true;
        });
    }

    window.openSupportPanel = function () {
        if (!hasPerm('liveChat')) return showDenied();
        if (!window.fs) return window.miniToast('DATABASE NOT READY');

        const panel = ensurePanel('mini-support-panel', '24/7 CHAT SUPPORT', function () {
            if (activeTicketNo) {
                showTicketListView();
            } else {
                window.closeMiniPanel('mini-support-panel');
            }
        });
        panel.classList.remove('hidden');
        activeTicketNo = '';
        activeTicketData = null;
        startTicketsListener();
        showTicketListView();
    };

    function startTicketsListener() {
        if (typeof ticketsUnsub === 'function') return;

        // Single-field orderBy (no composite index needed); filtered & sorted client-side
        ticketsUnsub = window.fs.collection('support_chats')
            .orderBy('lastTime', 'desc')
            .limit(TICKET_LIST_LIMIT)
            .onSnapshot(function (snap) {
                const list = [];
                snap.forEach(function (doc) {
                    const data = doc.data({ serverTimestamps: 'estimate' }) || {};
                    list.push(Object.assign({ ticketNo: data.ticketNo || doc.id, docId: doc.id }, data));
                });
                ticketsCache = sortTickets(list);
                if (!activeTicketNo) renderTicketListItems();
            }, function (err) {
                console.error('support_chats listener error:', err && err.code, err && err.message);
                const listBox = document.getElementById('mini-ticket-list');
                if (listBox && !activeTicketNo) {
                    listBox.textContent = '';
                    listBox.appendChild(emptyBox('fa-triangle-exclamation', 'Could not load tickets'));
                }
            });
    }

    function showTicketListView() {
        detachActiveTicketListeners();
        activeTicketNo = '';
        activeTicketData = null;

        const titleEl = document.getElementById('mini-support-panel-title');
        if (titleEl) titleEl.textContent = '24/7 CHAT SUPPORT';

        const body = document.getElementById('mini-support-panel-body');
        if (!body) return;
        body.textContent = '';

        // Filter bar
        const filterWrap = el('div', 'px-3.5 pt-3 pb-2 shrink-0');
        const grid = el('div', 'bg-white border border-borderLight rounded-xl p-1 grid grid-cols-4 gap-1 shadow-sm');
        const filters = [
            { id: 'all', label: 'All' },
            { id: 'open', label: 'Open' },
            { id: 'unread', label: 'Unread' },
            { id: 'closed', label: 'Closed' }
        ];
        filters.forEach(function (f) {
            const btn = el(
                'button',
                currentFilter === f.id
                    ? 'py-1.5 rounded-lg text-[9.5px] font-black uppercase tracking-wider bg-royalBlue text-white'
                    : 'py-1.5 rounded-lg text-[9.5px] font-black uppercase tracking-wider text-textMuted bg-lilac/60',
                f.label
            );
            btn.type = 'button';
            btn.addEventListener('click', function () {
                currentFilter = f.id;
                showTicketListView();
            });
            grid.appendChild(btn);
        });
        filterWrap.appendChild(grid);
        body.appendChild(filterWrap);

        const listBox = el('div', 'flex-1 overflow-y-auto overflow-x-hidden px-3.5 pb-6 space-y-2.5 custom-scrollbar');
        listBox.id = 'mini-ticket-list';
        listBox.style.paddingBottom = 'calc(1.5rem + env(safe-area-inset-bottom))';
        body.appendChild(listBox);

        renderTicketListItems();
    }

    function renderTicketListItems() {
        const listBox = document.getElementById('mini-ticket-list');
        if (!listBox) return;
        listBox.textContent = '';

        if (!ticketsUnsub) {
            listBox.appendChild(emptyBox('fa-circle-notch fa-spin', 'Loading tickets...'));
            return;
        }

        const items = filterTickets(ticketsCache);
        if (!items.length) {
            listBox.appendChild(emptyBox('fa-comments', 'No tickets found'));
            return;
        }

        items.forEach(function (t) {
            const isClosed = t.status === 'closed';
            const card = el('div', 'bg-white border border-borderLight rounded-2xl p-3.5 shadow-raised flex items-center justify-between gap-2.5 cursor-pointer scale-btn min-w-0 ' + (t.unread ? 'border-l-4 border-l-royalBlue' : (isClosed ? 'opacity-80' : '')));
            card.addEventListener('click', function () { openTicketDetail(t.docId); });

            const left = el('div', 'flex items-center gap-3 min-w-0 flex-1');
            const avatar = el('div', 'w-10 h-10 rounded-full flex items-center justify-center shrink-0 ' + (isClosed ? 'bg-gray-100 text-gray-500' : 'bg-lilac text-royalBlue'));
            avatar.appendChild(el('i', 'fa-solid fa-user text-sm'));

            const meta = el('div', 'min-w-0 flex-1');
            meta.appendChild(el('p', 'text-ink text-[13px] font-black tracking-wide truncate', t.userName || 'Player'));

            const line2 = el('div', 'flex items-center gap-1.5 flex-wrap mt-0.5');
            line2.appendChild(el('span', 'text-[9.5px] text-textMuted font-bold font-mono', '#' + (t.ticketNo || t.docId)));
            line2.appendChild(el(
                'span',
                isClosed
                    ? 'text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-gray-100 text-gray-600'
                    : 'text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-green-50 text-greenPro',
                isClosed ? 'CLOSED' : 'OPEN'
            ));
            const timeStr = formatShortTime(t.lastTime);
            if (timeStr) {
                line2.appendChild(el('span', 'text-[8.5px] text-textMuted font-semibold', timeStr));
            }
            meta.appendChild(line2);

            left.appendChild(avatar);
            left.appendChild(meta);

            const right = el('div', 'flex flex-col items-end gap-1.5 shrink-0');
            if (t.unread === true) {
                right.appendChild(el('span', 'bg-danger text-white text-[8px] font-black uppercase px-1.5 py-0.5 rounded-md tracking-wider', 'NEW'));
                const readBtn = el('button', 'bg-lilac text-royalBlue text-[8px] font-black uppercase px-2 py-0.5 rounded-md border border-borderLight scale-btn', 'Mark Read');
                readBtn.type = 'button';
                readBtn.addEventListener('click', function (e) {
                    e.stopPropagation();
                    markTicketRead(t.docId);
                });
                right.appendChild(readBtn);
            } else {
                right.appendChild(el('i', 'fa-solid fa-chevron-right text-textMuted text-xs'));
            }

            card.appendChild(left);
            card.appendChild(right);
            listBox.appendChild(card);
        });
    }

    async function markTicketRead(ticketNo) {
        if (!hasPerm('liveChat') || !isSafeTicketId(ticketNo)) return;
        try {
            await window.fs.collection('support_chats').doc(ticketNo).update({
                unread: false
            });
            window.miniToast('MARKED READ');
        } catch (err) {
            console.error('markTicketRead error:', err && err.code, err && err.message);
            window.miniToast(err && err.code === 'permission-denied' ? 'PERMISSION DENIED' : 'FAILED');
        }
    }

    function openTicketDetail(ticketNo) {
        if (!hasPerm('liveChat')) return showDenied();
        if (!isSafeTicketId(ticketNo)) return window.miniToast('INVALID TICKET');

        detachActiveTicketListeners();
        activeTicketNo = ticketNo;
        activeTicketData = ticketsCache.find(function (t) { return t.docId === ticketNo; }) || { docId: ticketNo, ticketNo: ticketNo };

        const titleEl = document.getElementById('mini-support-panel-title');
        if (titleEl) titleEl.textContent = 'TICKET #' + ticketNo;

        const body = document.getElementById('mini-support-panel-body');
        if (!body) return;
        body.textContent = '';

        // Ticket info & action bar
        const infoBar = el('div', 'bg-white border-b border-borderLight px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0 min-w-0');
        infoBar.id = 'mini-chat-info-bar';

        const iLeft = el('div', 'min-w-0 flex-1');
        const nameEl = el('p', 'text-xs font-black text-ink truncate', activeTicketData.userName || 'Player');
        nameEl.id = 'mini-chat-user-name';
        const subRow = el('div', 'flex items-center gap-1.5 flex-wrap mt-0.5');

        const copyBtn = el('button', 'text-[9.5px] font-black text-royalBlue font-mono inline-flex items-center gap-1 scale-btn');
        copyBtn.type = 'button';
        copyBtn.appendChild(document.createTextNode(ticketNo));
        copyBtn.appendChild(el('i', 'fa-regular fa-copy text-[9px]'));
        copyBtn.addEventListener('click', function () { copyText(ticketNo); });

        const statusBadge = el('span', 'text-[8px] font-black uppercase px-1.5 py-0.5 rounded', 'OPEN');
        statusBadge.id = 'mini-chat-status-badge';

        subRow.appendChild(copyBtn);
        subRow.appendChild(statusBadge);
        iLeft.appendChild(nameEl);
        iLeft.appendChild(subRow);

        const emailEl = el('p', 'text-[9px] text-textMuted font-semibold truncate mt-0.5', activeTicketData.email || '');
        emailEl.id = 'mini-chat-user-email';
        iLeft.appendChild(emailEl);

        const iActions = el('div', 'flex items-center gap-1.5 shrink-0');
        const readBtn = el('button', 'hidden bg-lilac text-royalBlue border border-borderLight text-[9px] font-black uppercase px-2.5 py-1.5 rounded-lg scale-btn', 'Read');
        readBtn.type = 'button';
        readBtn.id = 'mini-chat-mark-read-btn';
        readBtn.addEventListener('click', function () { markTicketRead(ticketNo); });

        const closeBtn = el('button', 'bg-danger text-white text-[9px] font-black uppercase px-2.5 py-1.5 rounded-lg scale-btn', 'Close');
        closeBtn.type = 'button';
        closeBtn.id = 'mini-chat-close-btn';
        closeBtn.addEventListener('click', function () { confirmCloseTicket(ticketNo); });

        iActions.appendChild(readBtn);
        iActions.appendChild(closeBtn);
        infoBar.appendChild(iLeft);
        infoBar.appendChild(iActions);
        body.appendChild(infoBar);

        // Messages container
        const msgsBox = el('div', 'flex-1 overflow-y-auto overflow-x-hidden px-3.5 py-3 space-y-2.5 custom-scrollbar');
        msgsBox.id = 'mini-chat-msgs';
        msgsBox.appendChild(emptyBox('fa-circle-notch fa-spin', 'Loading messages...'));
        body.appendChild(msgsBox);

        // Closed notice banner
        const closedBanner = el('div', 'hidden bg-gray-100 border-t border-borderLight px-3.5 py-2 text-center shrink-0');
        closedBanner.id = 'mini-chat-closed-banner';
        closedBanner.appendChild(el('p', 'text-[10px] font-black uppercase tracking-wider text-textMuted', 'Ticket closed'));
        body.appendChild(closedBanner);

        // Reply composer
        const composer = el('div', 'w-full bg-white border-t border-borderLight p-3 shrink-0 shadow-[0_-4px_12px_rgba(11,11,18,0.04)]');
        composer.style.paddingBottom = 'calc(0.75rem + env(safe-area-inset-bottom))';
        const row = el('div', 'flex items-center gap-2 max-w-md mx-auto');

        const input = el('input', 'flex-1 auth-input text-xs px-3.5 py-2.5 h-10 rounded-xl');
        input.type = 'text';
        input.id = 'mini-chat-input';
        input.maxLength = MAX_REPLY_CHARS;
        input.placeholder = 'Type reply...';
        input.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendAdminReply();
            }
        });

        const sendBtn = el('button', 'bg-royalBlue text-white w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-header-blue scale-btn');
        sendBtn.type = 'button';
        sendBtn.id = 'mini-chat-send-btn';
        sendBtn.setAttribute('aria-label', 'Send reply');
        sendBtn.appendChild(el('i', 'fa-solid fa-paper-plane text-sm'));
        sendBtn.addEventListener('click', sendAdminReply);

        row.appendChild(input);
        row.appendChild(sendBtn);
        composer.appendChild(row);
        body.appendChild(composer);

        updateTicketDetailHeader(activeTicketData);

        // Auto mark read when opening an unread ticket
        if (activeTicketData.unread === true) {
            window.fs.collection('support_chats').doc(ticketNo).update({ unread: false }).catch(function () {});
        }

        // Live listener on ticket metadata
        activeTicketDocUnsub = window.fs.collection('support_chats').doc(ticketNo).onSnapshot(function (snap) {
            if (!snap.exists || activeTicketNo !== ticketNo) return;
            activeTicketData = Object.assign({ docId: snap.id, ticketNo: snap.id }, snap.data({ serverTimestamps: 'estimate' }) || {});
            updateTicketDetailHeader(activeTicketData);
        }, function (err) {
            console.error('ticket doc listener error:', err && err.code, err && err.message);
        });

        // Live listener on messages subcollection (same query as support_chat.js)
        messagesUnsub = window.fs.collection('support_chats')
            .doc(ticketNo)
            .collection('messages')
            .orderBy('ts', 'asc')
            .limit(MESSAGE_LIST_LIMIT)
            .onSnapshot(function (snap) {
                if (activeTicketNo !== ticketNo) return;
                const msgs = [];
                snap.forEach(function (doc) {
                    msgs.push(doc.data({ serverTimestamps: 'estimate' }) || {});
                });
                renderChatMessages(msgs);
            }, function (err) {
                console.error('messages listener error:', err && err.code, err && err.message);
                const box = document.getElementById('mini-chat-msgs');
                if (box) {
                    box.textContent = '';
                    box.appendChild(emptyBox('fa-triangle-exclamation', 'Chat load failed'));
                }
            });
    }

    function updateTicketDetailHeader(data) {
        const d = data || {};
        const isClosed = d.status === 'closed';

        const nameEl = document.getElementById('mini-chat-user-name');
        if (nameEl) nameEl.textContent = d.userName || 'Player';

        const emailEl = document.getElementById('mini-chat-user-email');
        if (emailEl) {
            emailEl.textContent = d.email || '';
            emailEl.classList.toggle('hidden', !d.email);
        }

        const badge = document.getElementById('mini-chat-status-badge');
        if (badge) {
            badge.className = isClosed
                ? 'text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-gray-100 text-gray-600'
                : 'text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-green-50 text-greenPro';
            badge.textContent = isClosed
                ? ('CLOSED' + (d.closedBy ? ' • ' + String(d.closedBy).toUpperCase() : ''))
                : 'OPEN';
        }

        const readBtn = document.getElementById('mini-chat-mark-read-btn');
        if (readBtn) readBtn.classList.toggle('hidden', d.unread !== true);

        const closeBtn = document.getElementById('mini-chat-close-btn');
        if (closeBtn) closeBtn.classList.toggle('hidden', isClosed);

        const closedBanner = document.getElementById('mini-chat-closed-banner');
        if (closedBanner) {
            closedBanner.classList.toggle('hidden', !isClosed);
            const p = closedBanner.querySelector('p');
            if (p) {
                p.textContent = d.closedBy
                    ? 'Ticket closed by ' + String(d.closedBy).toLowerCase()
                    : 'Ticket closed';
            }
        }

        const input = document.getElementById('mini-chat-input');
        const sendBtn = document.getElementById('mini-chat-send-btn');
        if (input) {
            input.disabled = isClosed;
            input.placeholder = isClosed ? 'Ticket is closed' : 'Type reply...';
        }
        if (sendBtn) sendBtn.disabled = isClosed || sendingReply;
    }

    function renderChatMessages(msgs) {
        const box = document.getElementById('mini-chat-msgs');
        if (!box) return;
        box.textContent = '';

        if (!msgs.length) {
            box.appendChild(emptyBox('fa-comments', 'No messages yet'));
            return;
        }

        msgs.forEach(function (m) {
            const isAdmin = m.sender === 'admin';
            const row = el('div', 'flex ' + (isAdmin ? 'justify-end' : 'justify-start'));
            const bubble = el(
                'div',
                isAdmin
                    ? 'bg-royalBlue text-white p-3 rounded-2xl rounded-tr-sm max-w-[82%] shadow-sm min-w-0'
                    : 'bg-white text-ink border border-borderLight p-3 rounded-2xl rounded-tl-sm max-w-[82%] shadow-sm min-w-0'
            );

            if (m.image && window.miniIsSafeHttpsUrl(m.image)) {
                const img = document.createElement('img');
                img.src = m.image.trim();
                img.alt = 'Attachment';
                img.className = 'w-44 max-w-full h-auto rounded-xl mb-1.5 cursor-pointer block';
                img.addEventListener('click', function () {
                    window.open(m.image.trim(), '_blank', 'noopener,noreferrer');
                });
                bubble.appendChild(img);
            }

            if (m.text) {
                const p = el('p', 'text-xs font-bold leading-relaxed break-words', m.text);
                p.style.whiteSpace = 'pre-wrap';
                bubble.appendChild(p);
            }

            if (m.time) {
                const t = el(
                    'p',
                    isAdmin
                        ? 'text-[8px] text-white/75 text-right mt-1 font-bold uppercase tracking-wider'
                        : 'text-[8px] text-textMuted text-right mt-1 font-bold uppercase tracking-wider',
                    m.time
                );
                bubble.appendChild(t);
            }

            row.appendChild(bubble);
            box.appendChild(row);
        });

        box.scrollTop = box.scrollHeight;
    }

    async function sendAdminReply() {
        if (sendingReply || !hasPerm('liveChat') || !activeTicketNo) return;
        if (activeTicketData && activeTicketData.status === 'closed') {
            window.miniToast('TICKET IS CLOSED');
            return;
        }

        const input = document.getElementById('mini-chat-input');
        const sendBtn = document.getElementById('mini-chat-send-btn');
        if (!input) return;

        const text = input.value.trim();
        if (!text) return;
        if (text.length > MAX_REPLY_CHARS) {
            window.miniToast('MAX 2000 CHARS');
            return;
        }

        const ticketNo = activeTicketNo;
        const timeStr = formatChatTimeNow();

        sendingReply = true;
        if (sendBtn) sendBtn.disabled = true;
        input.value = '';

        try {
            const chatRef = window.fs.collection('support_chats').doc(ticketNo);
            const msgRef = chatRef.collection('messages').doc();
            const batch = window.fs.batch();

            // Exact admin message fields matching support_chat.js & rules
            batch.set(msgRef, {
                sender: 'admin',
                text: text,
                image: '',
                time: timeStr,
                ts: FV().serverTimestamp()
            });

            // Only allowed admin update keys
            batch.update(chatRef, {
                lastTime: FV().serverTimestamp(),
                unread: false
            });

            await batch.commit();
        } catch (err) {
            console.error('sendAdminReply error:', err && err.code, err && err.message);
            input.value = text;
            window.miniToast(err && err.code === 'permission-denied' ? 'PERMISSION DENIED' : 'SEND FAILED');
        } finally {
            sendingReply = false;
            if (sendBtn) sendBtn.disabled = !!(activeTicketData && activeTicketData.status === 'closed');
        }
    }

    async function confirmCloseTicket(ticketNo) {
        if (closingTicket || !hasPerm('liveChat') || !isSafeTicketId(ticketNo)) return;
        const ok = await showConfirmDialog({
            title: 'CLOSE TICKET?',
            message: 'Close ticket ' + ticketNo + '? The player can start a new ticket if needed.',
            okText: 'Close Ticket',
            danger: true
        });
        if (!ok || !hasPerm('liveChat')) return;

        closingTicket = true;
        const closeBtn = document.getElementById('mini-chat-close-btn');
        if (closeBtn) closeBtn.disabled = true;

        try {
            await window.fs.collection('support_chats').doc(ticketNo).update({
                status: 'closed',
                closedBy: 'admin',
                unread: false,
                lastTime: FV().serverTimestamp()
            });
            window.miniToast('TICKET CLOSED');
        } catch (err) {
            console.error('closeTicket error:', err && err.code, err && err.message);
            window.miniToast(err && err.code === 'permission-denied' ? 'PERMISSION DENIED' : 'CLOSE FAILED');
        } finally {
            closingTicket = false;
            if (closeBtn) closeBtn.disabled = false;
        }
    }

    // ==========================================
    // PUBLIC INIT
    // ==========================================
    window.MiniTools = {
        init: function () {
            if (!initialized) {
                initialized = true;
                ensurePermissionPopup();
                buildToolsTab();
                window.miniAddUnsub(detachAllSupportListeners);
                window.miniOnCtxChange(applyLockUI);
            } else {
                applyLockUI();
            }
        }
    };
})();
