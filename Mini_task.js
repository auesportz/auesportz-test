// ==========================================
// AU Esportz — MINI ADMIN TASK FLOW (CLOUD FIRESTORE)
// ==========================================

(function () {
    'use strict';

    const SECTION_LABELS = {
        battle_ground: 'Battle Ground',
        clash_squad: 'Clash Squad',
        lone_wolf: 'Lone Wolf',
        scrims: 'Scrims'
    };

    const MODE_OPTIONS = ['Squad', 'Duo', 'Solo', '4v4', '1v1'];
    const MAP_OPTIONS = ['Bermuda', 'Purgatory', 'Kalahari', 'Alpine', 'Nexterra', 'Iron Cage'];

    let initializedForUid = null;
    let newTasks = [];
    let pendingTasks = [];
    let liveTasks = [];
    let completedTasks = [];

    const roomData = {};
    const roomUnsubs = {};
    const pendingDrafts = {};
    const pendingRoomDrafts = {};
    let editingRoomTaskId = '';

    function FV() {
        return firebase.firestore.FieldValue;
    }

    function hasTasksPerm() {
        return !!(window.MiniCtx && window.MiniCtx.perms && window.MiniCtx.perms.tasksHost === true);
    }

    function hasSavedWhatsapp() {
        const url = window.MiniCtx && window.MiniCtx.profile && window.MiniCtx.profile.whatsappUrl;
        return window.miniIsSafeHttpsUrl(url);
    }

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function sectionLabel(sec) {
        return SECTION_LABELS[sec] || 'Match';
    }

    function sortByTimeDesc(list) {
        return list.slice().sort(function (a, b) {
            const ta = a.updatedAt && typeof a.updatedAt.toMillis === 'function' ? a.updatedAt.toMillis()
                : (a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0);
            const tb = b.updatedAt && typeof b.updatedAt.toMillis === 'function' ? b.updatedAt.toMillis()
                : (b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0);
            return tb - ta;
        });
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

    function emptyCard(iconClass, msg) {
        const box = el('div', 'bg-white border border-dashed border-gray-300 rounded-2xl p-6 text-center shadow-sm');
        const icon = el('i', 'fa-solid ' + iconClass + ' text-2xl text-gray-300 mb-1.5 block');
        const p = el('p', 'text-[10px] text-gray-400 font-black uppercase tracking-widest', msg);
        box.appendChild(icon);
        box.appendChild(p);
        return box;
    }

    function updateStatsAndCounts() {
        const approvedEarned = completedTasks.reduce(function (sum, t) {
            return sum + (t.rewardStatus === 'approved' ? (Number(t.reward) || 0) : 0);
        }, 0);

        const statsComp = document.getElementById('stats-completed');
        const statsEarn = document.getElementById('stats-earned');
        if (statsComp) statsComp.textContent = String(completedTasks.length);
        if (statsEarn) statsEarn.textContent = '₹' + approvedEarned;

        const newBadge = document.getElementById('new-tasks-count');
        const cPend = document.getElementById('count-pending');
        const cLive = document.getElementById('count-live');
        const cComp = document.getElementById('count-completed');

        if (newBadge) newBadge.textContent = String(newTasks.length);
        if (cPend) cPend.textContent = String(pendingTasks.length);
        if (cLive) cLive.textContent = String(liveTasks.length);
        if (cComp) cComp.textContent = String(completedTasks.length);
    }

    function syncRoomListeners() {
        const activeIds = {};
        liveTasks.forEach(function (t) { activeIds[t.id] = true; });

        Object.keys(roomUnsubs).forEach(function (taskId) {
            if (!activeIds[taskId]) {
                try { roomUnsubs[taskId](); } catch (_) {}
                delete roomUnsubs[taskId];
                delete roomData[taskId];
            }
        });

        liveTasks.forEach(function (t) {
            if (roomUnsubs[t.id]) return;
            roomUnsubs[t.id] = window.fs.collection('match_rooms').doc(t.id).onSnapshot(function (snap) {
                roomData[t.id] = snap.exists ? (snap.data() || {}) : null;
                renderLiveTab();
            }, function (err) {
                console.error('match_rooms listener error:', err && err.code, err && err.message);
            });
        });
    }

    function cleanupRoomListeners() {
        Object.keys(roomUnsubs).forEach(function (taskId) {
            try { roomUnsubs[taskId](); } catch (_) {}
            delete roomUnsubs[taskId];
            delete roomData[taskId];
        });
    }

    // ==========================================
    // RENDER: HOME -> NEW TASKS
    // ==========================================
    function renderNewTasks() {
        const box = document.getElementById('new-tasks-container');
        if (!box) return;
        box.textContent = '';

        if (!hasTasksPerm()) {
            const lock = el('div', 'bg-white border border-danger/30 rounded-2xl p-4 text-center shadow-sm flex items-center justify-center gap-2.5');
            lock.appendChild(el('i', 'fa-solid fa-lock text-danger text-sm'));
            lock.appendChild(el('span', 'text-[10px] font-black uppercase tracking-wider text-textMuted', 'Tasks Host permission locked'));
            box.appendChild(lock);
            return;
        }

        if (!newTasks.length) {
            box.appendChild(emptyCard('fa-clipboard-list', 'No task yet'));
            return;
        }

        sortByTimeDesc(newTasks).forEach(function (t) {
            const card = el('div', 'bg-white border border-borderLight p-3.5 rounded-2xl shadow-raised');
            const top = el('div', 'flex justify-between items-start gap-2 mb-2.5 min-w-0');

            const left = el('div', 'flex-1 min-w-0');
            left.appendChild(el('span', 'inline-block bg-lilac text-royalBlue text-[8.5px] font-black uppercase tracking-wider px-2 py-0.5 rounded mb-1', sectionLabel(t.section)));
            left.appendChild(el('h4', 'text-ink font-black text-[13px] uppercase tracking-wide truncate', t.title || 'Untitled Task'));

            const meta = el('p', 'text-[10px] text-textMuted font-bold mt-0.5 truncate');
            meta.appendChild(el('i', 'fa-regular fa-clock mr-1'));
            meta.appendChild(document.createTextNode(t.startTime || t.time || 'Schedule pending'));
            left.appendChild(meta);

            const rewardBadge = el('span', 'bg-greenPro text-white px-2.5 py-1.5 rounded-xl shrink-0 flex flex-col items-center leading-tight');
            rewardBadge.appendChild(el('span', 'text-[7.5px] font-black opacity-90 uppercase', 'REWARD'));
            rewardBadge.appendChild(el('span', 'text-sm font-black', '₹' + (Number(t.reward) || 0)));

            top.appendChild(left);
            top.appendChild(rewardBadge);
            card.appendChild(top);

            const joinBtn = el('button', 'w-full bg-sunflower text-ink font-black text-[11px] py-2.5 rounded-xl shadow-sunflower-glow uppercase tracking-widest scale-btn', 'JOIN TASK');
            joinBtn.type = 'button';
            joinBtn.addEventListener('click', function () { window.joinMiniTask(t.id, joinBtn); });
            card.appendChild(joinBtn);

            box.appendChild(card);
        });
    }

    // ==========================================
    // RENDER: PENDING TAB (EDIT DETAILS, PUBLISH, GO LIVE)
    // ==========================================
    function makeLabeledField(labelText, inputEl) {
        const wrap = el('div', 'min-w-0');
        wrap.appendChild(el('label', 'text-[8.5px] text-textMuted font-black uppercase tracking-wider block mb-1', labelText));
        wrap.appendChild(inputEl);
        return wrap;
    }

    function getDraftForPending(t) {
        if (!pendingDrafts[t.id]) {
            pendingDrafts[t.id] = {
                entryFee: t.entryFee !== undefined ? String(t.entryFee) : '0',
                prizePool: t.prizePool !== undefined ? String(t.prizePool) : '0',
                perKill: t.perKill !== undefined ? String(t.perKill) : '0',
                slots: t.slots !== undefined ? String(t.slots) : '48',
                mode: t.mode || 'Squad',
                map: t.map || 'Bermuda',
                startTime: t.startTime || t.time || '',
                rules: t.rules || ''
            };
        }
        return pendingDrafts[t.id];
    }

    function getRoomDraftForPending(taskId) {
        if (!pendingRoomDrafts[taskId]) {
            pendingRoomDrafts[taskId] = { roomId: '', roomPassword: '', liveLink: '' };
        }
        return pendingRoomDrafts[taskId];
    }

    function renderPendingTab() {
        const box = document.getElementById('task-sec-pending');
        if (!box) return;
        box.textContent = '';

        if (!hasTasksPerm()) return;
        if (!pendingTasks.length) {
            box.appendChild(emptyCard('fa-hourglass-half', 'No pending task yet'));
            return;
        }

        sortByTimeDesc(pendingTasks).forEach(function (t) {
            const draft = getDraftForPending(t);
            const rDraft = getRoomDraftForPending(t.id);
            const isPublished = t.published === true;

            const card = el('div', 'bg-white border border-borderLight border-l-4 border-l-orangePro p-3.5 rounded-2xl shadow-raised space-y-3 min-w-0');

            // Header
            const head = el('div', 'flex justify-between items-start gap-2 min-w-0');
            const hLeft = el('div', 'min-w-0 flex-1');
            const badges = el('div', 'flex items-center gap-1.5 flex-wrap mb-1');
            badges.appendChild(el('span', 'bg-lilac text-royalBlue text-[8.5px] font-black px-2 py-0.5 rounded uppercase tracking-wider', sectionLabel(t.section)));
            badges.appendChild(el(
                'span',
                isPublished
                    ? 'bg-green-50 text-greenPro text-[8.5px] font-black px-2 py-0.5 rounded uppercase tracking-wider'
                    : 'bg-orange-50 text-orangePro text-[8.5px] font-black px-2 py-0.5 rounded uppercase tracking-wider',
                isPublished ? 'PUBLISHED' : 'DRAFT'
            ));
            hLeft.appendChild(badges);
            hLeft.appendChild(el('h4', 'text-ink font-black text-sm uppercase tracking-wide break-words', t.title || 'Untitled Task'));

            const rBadge = el('span', 'bg-green-50 text-greenPro font-esports text-[22px] px-2.5 py-0.5 rounded-lg border border-green-200 leading-none shrink-0', '₹' + (Number(t.reward) || 0));
            head.appendChild(hLeft);
            head.appendChild(rBadge);
            card.appendChild(head);

            // Match settings form
            const grid = el('div', 'grid grid-cols-2 gap-2');

            const inpEntry = el('input', 'auth-input text-xs px-2.5 py-2');
            inpEntry.type = 'number'; inpEntry.min = '0'; inpEntry.max = '100000'; inpEntry.inputMode = 'numeric';
            inpEntry.value = draft.entryFee;
            inpEntry.addEventListener('input', function () { draft.entryFee = inpEntry.value; });
            grid.appendChild(makeLabeledField('Entry Fee (₹)', inpEntry));

            const inpPrize = el('input', 'auth-input text-xs px-2.5 py-2');
            inpPrize.type = 'number'; inpPrize.min = '0'; inpPrize.max = '1000000'; inpPrize.inputMode = 'numeric';
            inpPrize.value = draft.prizePool;
            inpPrize.addEventListener('input', function () { draft.prizePool = inpPrize.value; });
            grid.appendChild(makeLabeledField('Prize Pool (₹)', inpPrize));

            const inpKill = el('input', 'auth-input text-xs px-2.5 py-2');
            inpKill.type = 'number'; inpKill.min = '0'; inpKill.max = '100000'; inpKill.inputMode = 'numeric';
            inpKill.value = draft.perKill;
            inpKill.addEventListener('input', function () { draft.perKill = inpKill.value; });
            grid.appendChild(makeLabeledField('Per Kill (₹)', inpKill));

            const inpSlots = el('input', 'auth-input text-xs px-2.5 py-2');
            inpSlots.type = 'number'; inpSlots.min = '1'; inpSlots.max = '100'; inpSlots.inputMode = 'numeric';
            inpSlots.value = draft.slots;
            inpSlots.addEventListener('input', function () { draft.slots = inpSlots.value; });
            grid.appendChild(makeLabeledField('Slots (1–100)', inpSlots));

            const selMode = el('select', 'auth-input text-xs px-2.5 py-2');
            MODE_OPTIONS.forEach(function (opt) {
                const o = document.createElement('option');
                o.value = opt; o.textContent = opt;
                if (draft.mode === opt) o.selected = true;
                selMode.appendChild(o);
            });
            selMode.addEventListener('change', function () { draft.mode = selMode.value; });
            grid.appendChild(makeLabeledField('Mode', selMode));

            const selMap = el('select', 'auth-input text-xs px-2.5 py-2');
            MAP_OPTIONS.forEach(function (opt) {
                const o = document.createElement('option');
                o.value = opt; o.textContent = opt;
                if (draft.map === opt) o.selected = true;
                selMap.appendChild(o);
            });
            selMap.addEventListener('change', function () { draft.map = selMap.value; });
            grid.appendChild(makeLabeledField('Map', selMap));

            card.appendChild(grid);

            const inpTime = el('input', 'auth-input text-xs px-2.5 py-2');
            inpTime.type = 'text'; inpTime.maxLength = 60; inpTime.placeholder = 'e.g. 08:00 PM, 2 Jan';
            inpTime.value = draft.startTime;
            inpTime.addEventListener('input', function () { draft.startTime = inpTime.value; });
            card.appendChild(makeLabeledField('Start Time', inpTime));

            const inpRules = el('textarea', 'auth-input text-xs px-2.5 py-2 resize-none h-14');
            inpRules.maxLength = 1000; inpRules.placeholder = 'Optional match rules / notes';
            inpRules.value = draft.rules;
            inpRules.addEventListener('input', function () { draft.rules = inpRules.value; });
            card.appendChild(makeLabeledField('Notes / Rules (Optional)', inpRules));

            const pubBtn = el('button', 'w-full bg-sunflower text-ink font-black text-[11px] py-2.5 rounded-xl shadow-sunflower-glow uppercase tracking-widest scale-btn', isPublished ? 'UPDATE DETAILS' : 'PUBLISH MATCH');
            pubBtn.type = 'button';
            pubBtn.addEventListener('click', function () { window.publishMiniTask(t, pubBtn); });
            card.appendChild(pubBtn);

            // Room details + Go Live section
            const roomWrap = el('div', 'border-t border-borderLight pt-3 space-y-2');
            roomWrap.appendChild(el('p', 'text-[9.5px] font-black uppercase tracking-widest text-royalBlue', isPublished ? 'ROOM DETAILS & GO LIVE' : 'ROOM DETAILS (PUBLISH FIRST)'));

            const rGrid = el('div', 'grid grid-cols-2 gap-2');
            const inpRid = el('input', 'auth-input text-xs px-2.5 py-2 font-mono');
            inpRid.type = 'text'; inpRid.maxLength = 40; inpRid.placeholder = 'Room ID';
            inpRid.value = rDraft.roomId;
            inpRid.addEventListener('input', function () { rDraft.roomId = inpRid.value; });

            const inpRpass = el('input', 'auth-input text-xs px-2.5 py-2 font-mono');
            inpRpass.type = 'text'; inpRpass.maxLength = 40; inpRpass.placeholder = 'Room Password';
            inpRpass.value = rDraft.roomPassword;
            inpRpass.addEventListener('input', function () { rDraft.roomPassword = inpRpass.value; });

            rGrid.appendChild(inpRid);
            rGrid.appendChild(inpRpass);
            roomWrap.appendChild(rGrid);

            const inpLive = el('input', 'auth-input text-xs px-2.5 py-2 font-mono');
            inpLive.type = 'url'; inpLive.maxLength = 300; inpLive.placeholder = 'Optional YouTube / Live Link (https://...)';
            inpLive.value = rDraft.liveLink;
            inpLive.addEventListener('input', function () { rDraft.liveLink = inpLive.value; });
            roomWrap.appendChild(inpLive);

            const liveBtn = el(
                'button',
                isPublished
                    ? 'w-full bg-royalBlue text-white font-black text-[11px] py-2.5 rounded-xl shadow-header-blue uppercase tracking-widest scale-btn'
                    : 'w-full bg-gray-200 text-gray-500 font-black text-[11px] py-2.5 rounded-xl uppercase tracking-widest',
                'GO LIVE'
            );
            liveBtn.type = 'button';
            liveBtn.addEventListener('click', function () { window.goLiveMiniTask(t, liveBtn); });
            roomWrap.appendChild(liveBtn);

            card.appendChild(roomWrap);
            box.appendChild(card);
        });
    }

    // ==========================================
    // RENDER: LIVE TAB (ROOM INFO, UPDATE ROOM, UPLOAD RESULT)
    // ==========================================
    function renderLiveTab() {
        const box = document.getElementById('task-sec-live');
        if (!box) return;
        box.textContent = '';

        if (!hasTasksPerm()) return;
        if (!liveTasks.length) {
            box.appendChild(emptyCard('fa-tower-broadcast', 'No live task yet'));
            return;
        }

        sortByTimeDesc(liveTasks).forEach(function (t) {
            const room = roomData[t.id] || {};
            const card = el('div', 'bg-white border border-borderLight border-l-4 border-l-danger p-3.5 rounded-2xl shadow-raised space-y-2.5 min-w-0');

            const head = el('div', 'flex justify-between items-start gap-2 min-w-0');
            const hLeft = el('div', 'min-w-0 flex-1');
            const badges = el('div', 'flex items-center gap-1.5 flex-wrap mb-1');
            const liveBadge = el('span', 'bg-red-50 text-danger text-[8.5px] font-black px-2 py-0.5 rounded uppercase tracking-wider inline-flex items-center gap-1');
            liveBadge.appendChild(el('i', 'fa-solid fa-circle text-[6px]'));
            liveBadge.appendChild(document.createTextNode('LIVE'));
            badges.appendChild(liveBadge);
            badges.appendChild(el('span', 'bg-lilac text-royalBlue text-[8.5px] font-black px-2 py-0.5 rounded uppercase tracking-wider', sectionLabel(t.section)));
            hLeft.appendChild(badges);
            hLeft.appendChild(el('h4', 'text-ink font-black text-sm uppercase tracking-wide break-words', t.title || 'Untitled Task'));
            hLeft.appendChild(el('p', 'text-[10px] text-textMuted font-bold mt-0.5', (t.map || 'Map') + ' • ' + (t.mode || 'Mode') + ' • ' + (t.startTime || t.time || '')));

            const rBadge = el('span', 'bg-green-50 text-greenPro font-esports text-[22px] px-2.5 py-0.5 rounded-lg border border-green-200 leading-none shrink-0', '₹' + (Number(t.reward) || 0));
            head.appendChild(hLeft);
            head.appendChild(rBadge);
            card.appendChild(head);

            // Room details box
            const roomBox = el('div', 'bg-lilac border border-borderLight rounded-xl p-2.5 space-y-1.5');
            const idRow = el('div', 'flex items-center justify-between gap-2 min-w-0');
            idRow.appendChild(el('span', 'text-[10px] font-black text-textMuted uppercase', 'Room ID'));
            const idRight = el('div', 'flex items-center gap-1.5 min-w-0');
            idRight.appendChild(el('span', 'text-xs font-black text-ink font-mono truncate', room.roomId || 'Loading...'));
            if (room.roomId) {
                const cBtn = el('button', 'text-royalBlue text-xs px-1 scale-btn');
                cBtn.type = 'button'; cBtn.title = 'Copy Room ID';
                cBtn.appendChild(el('i', 'fa-regular fa-copy'));
                cBtn.addEventListener('click', function () { copyText(room.roomId); });
                idRight.appendChild(cBtn);
            }
            idRow.appendChild(idRight);
            roomBox.appendChild(idRow);

            const pwRow = el('div', 'flex items-center justify-between gap-2 min-w-0');
            pwRow.appendChild(el('span', 'text-[10px] font-black text-textMuted uppercase', 'Password'));
            const pwRight = el('div', 'flex items-center gap-1.5 min-w-0');
            pwRight.appendChild(el('span', 'text-xs font-black text-ink font-mono truncate', room.roomPassword || 'Loading...'));
            if (room.roomPassword) {
                const cpBtn = el('button', 'text-royalBlue text-xs px-1 scale-btn');
                cpBtn.type = 'button'; cpBtn.title = 'Copy Password';
                cpBtn.appendChild(el('i', 'fa-regular fa-copy'));
                cpBtn.addEventListener('click', function () { copyText(room.roomPassword); });
                pwRight.appendChild(cpBtn);
            }
            pwRow.appendChild(pwRight);
            roomBox.appendChild(pwRow);

            if (room.liveLink && window.miniIsSafeHttpsUrl(room.liveLink)) {
                const linkRow = el('div', 'flex items-center justify-between gap-2 min-w-0');
                linkRow.appendChild(el('span', 'text-[10px] font-black text-textMuted uppercase', 'Live Link'));
                const a = el('a', 'text-[10px] font-black text-royalBlue underline truncate max-w-[180px]', 'Open Stream');
                a.href = room.liveLink.trim();
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
                linkRow.appendChild(a);
                roomBox.appendChild(linkRow);
            }
            card.appendChild(roomBox);

            // Buttons
            const btnRow = el('div', 'grid grid-cols-2 gap-2');
            const updBtn = el('button', 'bg-royalBlue text-white font-black text-[10px] py-2.5 rounded-xl uppercase tracking-wider scale-btn', 'UPDATE ROOM');
            updBtn.type = 'button';
            updBtn.addEventListener('click', function () { window.openUpdateRoomModal(t.id); });

            const resBtn = el('button', 'bg-sunflower text-ink font-black text-[10px] py-2.5 rounded-xl uppercase tracking-wider scale-btn', 'UPLOAD RESULT');
            resBtn.type = 'button';
            resBtn.addEventListener('click', function () { window.openResultModal(t.id); });

            btnRow.appendChild(updBtn);
            btnRow.appendChild(resBtn);
            card.appendChild(btnRow);

            box.appendChild(card);
        });
    }

    // ==========================================
    // RENDER: COMPLETED TAB
    // ==========================================
    function renderCompletedTab() {
        const box = document.getElementById('task-sec-completed');
        if (!box) return;
        box.textContent = '';

        if (!hasTasksPerm()) return;
        if (!completedTasks.length) {
            box.appendChild(emptyCard('fa-circle-check', 'No completed task yet'));
            return;
        }

        sortByTimeDesc(completedTasks).forEach(function (t) {
            const approved = t.rewardStatus === 'approved';
            const card = el('div', 'bg-white border border-borderLight border-l-4 border-l-greenPro p-3.5 rounded-2xl shadow-sm flex items-center justify-between gap-2.5 min-w-0');

            const left = el('div', 'min-w-0 flex-1');
            const badges = el('div', 'flex items-center gap-1.5 flex-wrap mb-1');
            badges.appendChild(el('span', 'bg-green-50 text-greenPro text-[8px] font-black px-1.5 py-0.5 rounded uppercase tracking-wider', 'COMPLETED'));
            badges.appendChild(el(
                'span',
                approved
                    ? 'bg-royalBlue/10 text-royalBlue text-[8px] font-black px-1.5 py-0.5 rounded uppercase tracking-wider'
                    : 'bg-orange-50 text-orangePro text-[8px] font-black px-1.5 py-0.5 rounded uppercase tracking-wider',
                approved ? 'APPROVED' : 'REWARD PENDING'
            ));
            left.appendChild(badges);
            left.appendChild(el('h4', 'text-ink font-black text-sm uppercase tracking-wide truncate', t.title || 'Untitled Task'));
            left.appendChild(el('p', 'text-[10px] text-textMuted font-bold mt-0.5 truncate', sectionLabel(t.section) + ' • ' + (t.startTime || t.time || '')));

            const rBox = el('span', (approved ? 'bg-greenPro' : 'bg-gray-400') + ' text-white font-esports text-[22px] px-2.5 py-1 rounded-xl leading-none shrink-0', '+₹' + (Number(t.reward) || 0));

            card.appendChild(left);
            card.appendChild(rBox);
            box.appendChild(card);
        });
    }

    function applyTasksPermissionUI() {
        const lockEl = document.getElementById('tasks-perm-lock');
        const allowed = hasTasksPerm();
        if (lockEl) lockEl.classList.toggle('hidden', allowed);

        ['pending', 'live', 'completed'].forEach(function (sec) {
            const node = document.getElementById('task-sec-' + sec);
            if (!node) return;
            if (!allowed) {
                node.classList.add('hidden');
            }
        });

        if (allowed) {
            const active = document.querySelector('.task-rect-btn.active');
            const activeId = active ? active.id.replace('task-tab-', '') : 'pending';
            window.switchTaskTab(activeId);
        }
    }

    function renderAll() {
        updateStatsAndCounts();
        renderNewTasks();
        renderPendingTab();
        renderLiveTab();
        renderCompletedTab();
        applyTasksPermissionUI();
    }

    // ==========================================
    // TASK ACTIONS
    // ==========================================
    window.joinMiniTask = async function (taskId, btn) {
        if (!hasTasksPerm()) {
            window.miniToast('ACCESS DENIED');
            return;
        }
        if (!hasSavedWhatsapp()) {
            window.miniToast('ADD WHATSAPP LINK FIRST');
            if (typeof window.openEditProfileModal === 'function') window.openEditProfileModal();
            return;
        }
        const ctx = window.MiniCtx;
        if (!ctx.uid || !ctx.hostName) {
            window.miniToast('HOST NAME MISSING');
            return;
        }

        if (btn) btn.disabled = true;
        try {
            await window.fs.collection('tasks').doc(taskId).update({
                status: 'pending',
                hostUid: ctx.uid,
                hostName: ctx.hostName,
                hostWhatsapp: ctx.profile.whatsappUrl,
                updatedAt: FV().serverTimestamp()
            });
            window.miniToast('TASK JOINED');
            window.switchTab('tasks');
            window.switchTaskTab('pending');
        } catch (err) {
            console.error('joinMiniTask error:', err && err.code, err && err.message);
            window.miniToast(err && err.code === 'permission-denied' ? 'ADD WHATSAPP / PERMISSION DENIED' : 'JOIN FAILED');
        } finally {
            if (btn) btn.disabled = false;
        }
    };

    window.publishMiniTask = async function (task, btn) {
        if (!hasTasksPerm()) {
            window.miniToast('ACCESS DENIED');
            return;
        }
        const draft = getDraftForPending(task);

        const entryFee = Number(draft.entryFee);
        const prizePool = Number(draft.prizePool);
        const perKill = Number(draft.perKill);
        const slots = Number(draft.slots);
        const mode = String(draft.mode || '').trim();
        const map = String(draft.map || '').trim();
        const startTime = String(draft.startTime || '').trim();
        const rules = String(draft.rules || '').trim();

        if (!Number.isInteger(entryFee) || entryFee < 0 || entryFee > 100000) return window.miniToast('INVALID ENTRY FEE');
        if (!Number.isInteger(prizePool) || prizePool < 0 || prizePool > 1000000) return window.miniToast('INVALID PRIZE POOL');
        if (!Number.isInteger(perKill) || perKill < 0 || perKill > 100000) return window.miniToast('INVALID PER KILL');
        if (!Number.isInteger(slots) || slots < 1 || slots > 100) return window.miniToast('SLOTS: 1-100');
        if (!mode || mode.length > 20) return window.miniToast('SELECT MODE');
        if (!map || map.length > 30) return window.miniToast('SELECT MAP');
        if (!startTime || startTime.length > 60) return window.miniToast('ENTER START TIME');
        if (rules.length > 1000) return window.miniToast('RULES MAX 1000 CHARS');

        if (btn) btn.disabled = true;
        try {
            const batch = window.fs.batch();
            const taskRef = window.fs.collection('tasks').doc(task.id);
            const pubRef = window.fs.collection('published_matches').doc(task.id);

            batch.update(taskRef, {
                entryFee: entryFee,
                prizePool: prizePool,
                perKill: perKill,
                slots: slots,
                mode: mode,
                map: map,
                startTime: startTime,
                time: startTime,
                rules: rules,
                published: true,
                updatedAt: FV().serverTimestamp()
            });

            batch.set(pubRef, {
                section: task.section,
                title: task.title || '',
                entryFee: entryFee,
                prizePool: prizePool,
                perKill: perKill,
                slots: slots,
                mode: mode,
                map: map,
                startTime: startTime,
                time: startTime,
                rules: rules,
                hostName: task.hostName || window.MiniCtx.hostName,
                status: 'pending',
                createdAt: task.createdAt || FV().serverTimestamp(),
                updatedAt: FV().serverTimestamp()
            });

            await batch.commit();
            delete pendingDrafts[task.id];
            window.miniToast(task.published ? 'DETAILS UPDATED' : 'MATCH PUBLISHED');
        } catch (err) {
            console.error('publishMiniTask error:', err && err.code, err && err.message);
            window.miniToast(err && err.code === 'permission-denied' ? 'PERMISSION DENIED' : 'PUBLISH FAILED');
        } finally {
            if (btn) btn.disabled = false;
        }
    };

    window.goLiveMiniTask = async function (task, btn) {
        if (!hasTasksPerm()) {
            window.miniToast('ACCESS DENIED');
            return;
        }
        if (task.published !== true) {
            window.miniToast('PUBLISH MATCH FIRST');
            return;
        }
        const rDraft = getRoomDraftForPending(task.id);
        const roomId = String(rDraft.roomId || '').trim();
        const roomPassword = String(rDraft.roomPassword || '').trim();
        const liveLink = String(rDraft.liveLink || '').trim();

        if (!roomId || roomId.length > 40) return window.miniToast('ENTER ROOM ID');
        if (!roomPassword || roomPassword.length > 40) return window.miniToast('ENTER ROOM PASSWORD');
        if (liveLink && (!window.miniIsSafeHttpsUrl(liveLink) || liveLink.length > 300)) {
            return window.miniToast('LIVE LINK MUST BE HTTPS');
        }

        if (btn) btn.disabled = true;
        try {
            const batch = window.fs.batch();
            batch.set(window.fs.collection('match_rooms').doc(task.id), {
                hostUid: window.MiniCtx.uid,
                roomId: roomId,
                roomPassword: roomPassword,
                liveLink: liveLink,
                updatedAt: FV().serverTimestamp()
            });
            batch.update(window.fs.collection('tasks').doc(task.id), {
                status: 'live',
                updatedAt: FV().serverTimestamp()
            });
            batch.update(window.fs.collection('published_matches').doc(task.id), {
                status: 'live',
                updatedAt: FV().serverTimestamp()
            });
            batch.set(window.fs.collection('notify_queue').doc(), {
                type: 'room_live',
                taskId: task.id,
                createdAt: FV().serverTimestamp()
            });

            await batch.commit();
            delete pendingRoomDrafts[task.id];
            window.miniToast('MATCH IS LIVE');
            window.switchTaskTab('live');
            await window.callPayWorker('notify_room_live', { taskId: task.id });
        } catch (err) {
            console.error('goLiveMiniTask error:', err && err.code, err && err.message);
            window.miniToast(err && err.code === 'permission-denied' ? 'PERMISSION DENIED' : 'GO LIVE FAILED');
        } finally {
            if (btn) btn.disabled = false;
        }
    };

    window.openUpdateRoomModal = function (taskId) {
        if (!hasTasksPerm()) {
            window.miniToast('ACCESS DENIED');
            return;
        }
        editingRoomTaskId = taskId;
        const room = roomData[taskId] || {};
        const idEl = document.getElementById('upd-room-id');
        const pwEl = document.getElementById('upd-room-pass');
        const lvEl = document.getElementById('upd-room-live');
        if (idEl) idEl.value = room.roomId || '';
        if (pwEl) pwEl.value = room.roomPassword || '';
        if (lvEl) lvEl.value = room.liveLink || '';
        const modal = document.getElementById('update-room-modal');
        if (modal) modal.classList.remove('hidden');
    };

    window.closeUpdateRoomModal = function () {
        editingRoomTaskId = '';
        const modal = document.getElementById('update-room-modal');
        if (modal) modal.classList.add('hidden');
    };

    window.confirmUpdateLiveRoom = async function () {
        if (!editingRoomTaskId || !hasTasksPerm()) return;
        const taskId = editingRoomTaskId;
        const roomId = (document.getElementById('upd-room-id')?.value || '').trim();
        const roomPassword = (document.getElementById('upd-room-pass')?.value || '').trim();
        const liveLink = (document.getElementById('upd-room-live')?.value || '').trim();

        if (!roomId || roomId.length > 40) return window.miniToast('ENTER ROOM ID');
        if (!roomPassword || roomPassword.length > 40) return window.miniToast('ENTER ROOM PASSWORD');
        if (liveLink && (!window.miniIsSafeHttpsUrl(liveLink) || liveLink.length > 300)) {
            return window.miniToast('LIVE LINK MUST BE HTTPS');
        }

        const btn = document.getElementById('btn-save-room-update');
        if (btn) btn.disabled = true;
        try {
            const batch = window.fs.batch();
            batch.set(window.fs.collection('match_rooms').doc(taskId), {
                hostUid: window.MiniCtx.uid,
                roomId: roomId,
                roomPassword: roomPassword,
                liveLink: liveLink,
                updatedAt: FV().serverTimestamp()
            });
            batch.set(window.fs.collection('notify_queue').doc(), {
                type: 'room_updated',
                taskId: taskId,
                createdAt: FV().serverTimestamp()
            });
            await batch.commit();
            window.closeUpdateRoomModal();
            window.miniToast('ROOM UPDATED');
            await window.callPayWorker('notify_room_live', { taskId: taskId, updated: true });
        } catch (err) {
            console.error('confirmUpdateLiveRoom error:', err && err.code, err && err.message);
            window.miniToast(err && err.code === 'permission-denied' ? 'PERMISSION DENIED' : 'UPDATE FAILED');
        } finally {
            if (btn) btn.disabled = false;
        }
    };

    window.openResultModal = function () {
        if (!hasTasksPerm()) {
            window.miniToast('ACCESS DENIED');
            return;
        }
        const modal = document.getElementById('result-placeholder-modal');
        if (modal) modal.classList.remove('hidden');
    };

    window.closeResultModal = function () {
        const modal = document.getElementById('result-placeholder-modal');
        if (modal) modal.classList.add('hidden');
    };

    // Clean hook for future result/poster upload system
    window.submitResult = async function (taskId, resultData) {
        if (!hasTasksPerm()) {
            window.miniToast('ACCESS DENIED');
            throw new Error('PERMISSION_DENIED');
        }
        if (!taskId) throw new Error('MISSING_TASK_ID');

        const updatePayload = {
            status: 'completed',
            updatedAt: FV().serverTimestamp(),
            completedAt: FV().serverTimestamp()
        };
        if (resultData && typeof resultData === 'object') {
            if (typeof resultData.note === 'string') {
                updatePayload.resultNote = resultData.note.trim().slice(0, 500);
            }
            updatePayload.resultData = resultData;
        }

        const batch = window.fs.batch();
        batch.update(window.fs.collection('tasks').doc(taskId), updatePayload);
        batch.update(window.fs.collection('published_matches').doc(taskId), {
            status: 'completed',
            updatedAt: FV().serverTimestamp()
        });
        await batch.commit();
        window.miniToast('TASK COMPLETED');
        window.switchTaskTab('completed');
    };

    window.switchTaskTab = function (subTabId) {
        const tabs = ['pending', 'live', 'completed'];
        const target = tabs.indexOf(subTabId) !== -1 ? subTabId : 'pending';

        tabs.forEach(function (id) {
            const btn = document.getElementById('task-tab-' + id);
            if (btn) btn.classList.toggle('active', id === target);
        });

        const allowed = hasTasksPerm();
        document.querySelectorAll('.task-sec').forEach(function (sec) {
            sec.classList.remove('block');
            sec.classList.add('hidden');
        });
        if (allowed) {
            const activeSec = document.getElementById('task-sec-' + target);
            if (activeSec) {
                activeSec.classList.remove('hidden');
                activeSec.classList.add('block');
            }
        }
    };

    window.getMiniTaskStats = function () {
        const approvedEarned = completedTasks.reduce(function (sum, t) {
            return sum + (t.rewardStatus === 'approved' ? (Number(t.reward) || 0) : 0);
        }, 0);
        return {
            completedCount: completedTasks.length,
            approvedEarned: approvedEarned
        };
    };

    function mapSnap(snap) {
        const out = [];
        snap.forEach(function (doc) {
            out.push(Object.assign({ id: doc.id }, doc.data() || {}));
        });
        return out;
    }

    function attachListeners(uid) {
        const unsubNew = window.fs.collection('tasks')
            .where('sentTo', '==', uid)
            .where('status', '==', 'new')
            .onSnapshot(function (snap) {
                newTasks = mapSnap(snap);
                updateStatsAndCounts();
                renderNewTasks();
            }, function (err) {
                console.error('new tasks listener error:', err && err.code, err && err.message);
            });

        const unsubPending = window.fs.collection('tasks')
            .where('hostUid', '==', uid)
            .where('status', '==', 'pending')
            .onSnapshot(function (snap) {
                pendingTasks = mapSnap(snap);
                updateStatsAndCounts();
                renderPendingTab();
            }, function (err) {
                console.error('pending tasks listener error:', err && err.code, err && err.message);
            });

        const unsubLive = window.fs.collection('tasks')
            .where('hostUid', '==', uid)
            .where('status', '==', 'live')
            .onSnapshot(function (snap) {
                liveTasks = mapSnap(snap);
                updateStatsAndCounts();
                syncRoomListeners();
                renderLiveTab();
            }, function (err) {
                console.error('live tasks listener error:', err && err.code, err && err.message);
            });

        const unsubCompleted = window.fs.collection('tasks')
            .where('hostUid', '==', uid)
            .where('status', '==', 'completed')
            .onSnapshot(function (snap) {
                completedTasks = mapSnap(snap);
                updateStatsAndCounts();
                renderCompletedTab();
            }, function (err) {
                console.error('completed tasks listener error:', err && err.code, err && err.message);
            });

        window.miniAddUnsub(unsubNew);
        window.miniAddUnsub(unsubPending);
        window.miniAddUnsub(unsubLive);
        window.miniAddUnsub(unsubCompleted);
        window.miniAddUnsub(cleanupRoomListeners);
    }

    window.MiniTasks = {
        init: function () {
            const uid = window.MiniCtx && window.MiniCtx.uid;
            if (!uid || !window.fs) return;
            if (initializedForUid === uid) return;
            initializedForUid = uid;

            attachListeners(uid);
            window.miniOnCtxChange(renderAll);
            renderAll();
        }
    };
})();
