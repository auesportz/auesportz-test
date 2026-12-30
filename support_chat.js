// ==========================================
// AU Esportz — SHARED CUSTOMER SUPPORT & 24/7 LIVE CHAT
// Load on both profile.html and wallet.html
// ==========================================

(function () {
    'use strict';

    const SUPPORT_CACHE_KEY = 'au_support_links_v1';

    let currentUser = null;
    let activeTicketNo = '';
    let unsubMessages = null;
    let isSending = false;

    function getFs() {
        return window.fs || (typeof firebase !== 'undefined' && firebase.apps.length ? firebase.firestore() : null);
    }

    function getAuth() {
        return window.auth || (typeof firebase !== 'undefined' && firebase.apps.length ? firebase.auth() : null);
    }

    function showToast(msg) {
        if (typeof window.aeroShowToast === 'function') {
            window.aeroShowToast(msg);
        } else if (typeof window.showToastNotification === 'function') {
            window.showToastNotification('', msg);
        }
    }

    function isHttps(url) {
        if (typeof window.isSafeHttpsUrl === 'function') return window.isSafeHttpsUrl(url);
        if (typeof url !== 'string') return false;
        try { return new URL(url.trim()).protocol === 'https:'; } catch (_) { return false; }
    }

    function isUploadUrlReady(url) {
        return typeof url === 'string' &&
            url.trim() !== '' &&
            url.indexOf('PASTE_WORKER_URL_HERE') === -1 &&
            isHttps(url);
    }

    function copyText(text) {
        if (typeof window.aeroCopyText === 'function') {
            window.aeroCopyText(text, 'COPIED');
            return;
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () { showToast('COPIED'); }).catch(function () {});
        }
    }

    // ==========================================
    // 1. INJECT IDENTICAL SUPPORT POPUP + CHAT UI
    // ==========================================
    function ensureSupportDom() {
        if (document.getElementById('modal-support')) return;

        const wrapper = document.createElement('div');
        wrapper.id = 'au-shared-support-root';
        wrapper.innerHTML = `
            <!-- CUSTOMER SUPPORT MODAL -->
            <div id="modal-support" class="hidden fixed inset-0 z-[200] bg-black/50 flex items-center justify-center p-4 backdrop-blur-md">
                <div class="bg-white/95 backdrop-blur-xl border border-white rounded-[2rem] w-full max-w-sm relative p-8 shadow-[0_10px_40px_rgba(11,11,18,0.2)] pop-animate">
                    <button onclick="aeroCloseSupportModal()" class="absolute top-4 right-4 text-textMuted hover:text-royalBlue bg-lilac w-8 h-8 rounded-full flex items-center justify-center border border-borderLight scale-btn">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                    <div class="text-center mb-6 mt-2">
                        <div class="w-20 h-20 mx-auto bg-lilac rounded-2xl flex items-center justify-center mb-4 shadow-raised border border-white">
                            <i class="fa-solid fa-headset text-royalBlue text-4xl"></i>
                        </div>
                        <h3 class="font-esports text-3xl font-bold text-ink leading-none">CUSTOMER SUPPORT</h3>
                    </div>
                    <div class="space-y-3">
                        <a href="#" id="link-wa" target="_blank" rel="noopener noreferrer" class="flex items-center gap-4 bg-white border border-borderLight p-4 rounded-2xl shadow-raised scale-btn">
                            <div class="bg-lilac w-10 h-10 rounded-xl flex items-center justify-center border border-borderLight"><i class="fa-brands fa-whatsapp text-xl" style="color: #25D366;"></i></div>
                            <span class="text-ink text-sm font-bold tracking-wide">WhatsApp Support</span>
                        </a>
                        <a href="#" id="link-ig" target="_blank" rel="noopener noreferrer" class="flex items-center gap-4 bg-white border border-borderLight p-4 rounded-2xl shadow-raised scale-btn">
                            <div class="bg-lilac w-10 h-10 rounded-xl flex items-center justify-center border border-borderLight"><i class="fa-brands fa-instagram text-xl" style="color: #E1306C;"></i></div>
                            <span class="text-ink text-sm font-bold tracking-wide">Instagram Support</span>
                        </a>
                        <a href="#" id="link-tg" target="_blank" rel="noopener noreferrer" class="flex items-center gap-4 bg-white border border-borderLight p-4 rounded-2xl shadow-raised scale-btn">
                            <div class="bg-lilac w-10 h-10 rounded-xl flex items-center justify-center border border-borderLight"><i class="fa-brands fa-telegram text-xl" style="color: #0088cc;"></i></div>
                            <span class="text-ink text-sm font-bold tracking-wide">Telegram Support</span>
                        </a>
                        <button type="button" id="link-chat" onclick="openLiveChat()" class="w-full text-left flex items-center gap-4 bg-white border border-borderLight p-4 rounded-2xl shadow-raised scale-btn">
                            <div class="bg-lilac w-10 h-10 rounded-xl flex items-center justify-center border border-borderLight"><i class="fa-solid fa-comments text-xl text-royalBlue"></i></div>
                            <span class="text-royalBlue text-sm font-bold tracking-wide">24/7 Live Chat Support</span>
                        </button>
                    </div>
                </div>
            </div>

            <!-- 24/7 LIVE CHAT SCREEN -->
            <div id="screen-live-chat" class="hidden fixed inset-0 z-[300] bg-lilac flex flex-col slide-right">
                <div class="w-full h-16 bg-white border-b border-borderLight px-4 flex items-center justify-between shrink-0 shadow-sm z-10">
                    <div class="flex items-center gap-3 min-w-0">
                        <button onclick="closeLiveChat()" class="text-ink hover:text-royalBlue text-xl transition scale-btn px-2"><i class="fa-solid fa-arrow-left"></i></button>
                        <div class="flex items-center gap-2.5 min-w-0">
                            <div class="relative shrink-0">
                                <div class="w-10 h-10 rounded-full bg-royalBlue flex items-center justify-center shadow-colored-glow">
                                    <i class="fa-solid fa-headset text-white text-sm"></i>
                                </div>
                                <div class="absolute bottom-0 right-0 w-3 h-3 bg-green-500 border-2 border-white rounded-full"></div>
                            </div>
                            <div class="min-w-0">
                                <h1 class="font-esports text-[24px] font-bold text-ink leading-none m-0 mt-0.5 tracking-wide">LIVE SUPPORT</h1>
                                <button type="button" id="chat-ticket-badge" class="hidden text-[10px] text-royalBlue font-black uppercase tracking-wider items-center gap-1 mt-0.5 scale-btn" title="Tap to copy ticket">
                                    <span id="chat-ticket-badge-text">TICKET</span>
                                    <i class="fa-regular fa-copy text-[9px]"></i>
                                </button>
                                <p id="chat-online-status" class="text-[9px] text-green-600 font-bold uppercase tracking-widest leading-none mt-0.5">Online 24/7</p>
                            </div>
                        </div>
                    </div>
                    <button onclick="startNewChatSession()" class="text-textMuted hover:text-royalBlue p-2 transition scale-btn shrink-0" title="Start New Ticket">
                        <i class="fa-solid fa-rotate-right text-lg"></i>
                    </button>
                </div>

                <div class="flex-1 overflow-y-auto p-4 space-y-3 bg-lilac custom-scrollbar max-w-md mx-auto w-full" id="chat-messages-container"></div>

                <div class="w-full bg-white border-t border-borderLight p-3 shrink-0 shadow-[0_-5px_15px_rgba(11,11,18,0.04)]" style="padding-bottom: calc(0.75rem + env(safe-area-inset-bottom));">
                    <div class="max-w-md mx-auto flex items-center gap-2.5">
                        <input type="file" id="chat-image-upload" accept="image/jpeg,image/png,image/webp" class="hidden" onchange="handleChatImageUpload(event)">
                        <button type="button" id="btn-chat-attach" onclick="document.getElementById('chat-image-upload').click()" class="text-textMuted hover:text-royalBlue transition p-2 scale-btn shrink-0">
                            <i class="fa-solid fa-paperclip text-xl"></i>
                        </button>
                        <input type="text" id="chat-message-input" maxlength="1000" class="flex-1 auth-input text-sm py-3 px-4 rounded-2xl" placeholder="Type a message...">
                        <button type="button" id="btn-chat-send" onclick="sendChatMessage()" class="bg-royalBlue text-white w-11 h-11 rounded-2xl flex items-center justify-center shadow-[0_4px_12px_rgba(0,85,255,0.3)] scale-btn shrink-0">
                            <i class="fa-solid fa-paper-plane text-base"></i>
                        </button>
                    </div>
                </div>
            </div>

            <!-- CHAT REFRESH CONFIRM MODAL -->
            <div id="modal-confirm-chat-clear" class="hidden fixed inset-0 z-[400] bg-black/50 flex items-center justify-center p-4 backdrop-blur-md">
                <div class="bg-white/95 backdrop-blur-xl border border-white rounded-[2rem] w-full max-w-sm relative p-8 shadow-[0_10px_40px_rgba(11,11,18,0.2)] text-center pop-animate">
                    <div class="w-20 h-20 mx-auto bg-lilac rounded-full flex items-center justify-center mb-4 border border-borderLight">
                        <i class="fa-solid fa-rotate-right text-royalBlue text-3xl"></i>
                    </div>
                    <h3 class="font-esports text-4xl font-bold text-ink leading-none mb-2">START FRESH?</h3>
                    <p class="text-xs text-textMuted font-bold mb-6 px-2">This will close your current ticket and start a brand new conversation on your next message.</p>
                    <div class="flex gap-3 w-full">
                        <button type="button" onclick="closeConfirmChatClear()" class="flex-1 bg-lilac text-ink border border-borderLight font-bold text-sm py-3 rounded-2xl shadow-sm scale-btn">Cancel</button>
                        <button type="button" id="btn-confirm-chat-clear" onclick="executeClearChat()" class="flex-1 btn-primary-yellow font-bold text-sm py-3 rounded-2xl scale-btn">Confirm</button>
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(wrapper);

        const badge = document.getElementById('chat-ticket-badge');
        if (badge) {
            badge.addEventListener('click', function () {
                if (activeTicketNo) copyText(activeTicketNo);
            });
        }

        const input = document.getElementById('chat-message-input');
        if (input) {
            input.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    window.sendChatMessage();
                }
            });
        }
    }

    // ==========================================
    // 2. SUPPORT LINKS (Firestore app_settings/support)
    // ==========================================
    function applySupportLinks(data) {
        const links = data || {};
        const map = [
            { id: 'link-wa', url: links.whatsapp },
            { id: 'link-ig', url: links.instagram },
            { id: 'link-tg', url: links.telegram }
        ];
        map.forEach(function (entry) {
            const el = document.getElementById(entry.id);
            if (!el) return;
            if (isHttps(entry.url)) {
                el.href = entry.url.trim();
                el.classList.remove('hidden');
            } else {
                el.href = '#';
                el.classList.add('hidden');
            }
        });
    }

    async function fetchSupportLinks() {
        ensureSupportDom();
        try {
            const cached = localStorage.getItem(SUPPORT_CACHE_KEY);
            if (cached) applySupportLinks(JSON.parse(cached));
        } catch (_) {}

        const fs = getFs();
        if (!fs) return;
        try {
            const snap = await fs.collection('app_settings').doc('support').get();
            if (snap.exists) {
                const data = snap.data() || {};
                applySupportLinks(data);
                try { localStorage.setItem(SUPPORT_CACHE_KEY, JSON.stringify(data)); } catch (_) {}
            }
        } catch (err) {
            console.error('Support links fetch error:', err);
        }
    }

    window.fetchSupportLinks = fetchSupportLinks;

    window.aeroOpenSupportModal = function () {
        ensureSupportDom();
        const modal = document.getElementById('modal-support');
        if (modal) modal.classList.remove('hidden');
        fetchSupportLinks();
    };
    window.openSupportModal = window.aeroOpenSupportModal;

    window.aeroCloseSupportModal = function () {
        const modal = document.getElementById('modal-support');
        if (modal) modal.classList.add('hidden');
    };
    window.closeSupportModal = window.aeroCloseSupportModal;

    // ==========================================
    // 3. LIVE CHAT RENDERING (SAFE DOM ONLY)
    // ==========================================
    function updateTicketHeaderBadge(ticketNo) {
        const badge = document.getElementById('chat-ticket-badge');
        const badgeText = document.getElementById('chat-ticket-badge-text');
        const onlineStatus = document.getElementById('chat-online-status');
        if (!badge || !badgeText) return;

        if (ticketNo) {
            badgeText.textContent = 'TICKET ' + ticketNo;
            badge.classList.remove('hidden');
            badge.classList.add('inline-flex');
            if (onlineStatus) onlineStatus.classList.add('hidden');
        } else {
            badge.classList.add('hidden');
            badge.classList.remove('inline-flex');
            if (onlineStatus) onlineStatus.classList.remove('hidden');
        }
    }

    function createWelcomeBubble(ticketNo) {
        const row = document.createElement('div');
        row.className = 'flex justify-start';

        const bubble = document.createElement('div');
        bubble.className = 'chat-admin-bubble p-3.5 rounded-2xl rounded-tl-sm max-w-[85%]';

        const p1 = document.createElement('p');
        p1.className = 'text-xs font-bold leading-relaxed text-ink';
        p1.textContent = 'Welcome to AU Esportz! We have received your query. Your ';

        const ticketBtn = document.createElement('button');
        ticketBtn.type = 'button';
        ticketBtn.className = 'inline-flex items-center gap-1 bg-lilac text-royalBlue font-black px-2 py-0.5 rounded-md border border-borderLight mx-0.5 scale-btn';
        ticketBtn.addEventListener('click', function () { copyText(ticketNo); });

        const tSpan = document.createElement('span');
        tSpan.textContent = 'TICKET NO - ' + ticketNo;
        const tIcon = document.createElement('i');
        tIcon.className = 'fa-regular fa-copy text-[10px]';
        ticketBtn.appendChild(tSpan);
        ticketBtn.appendChild(tIcon);

        const p2 = document.createElement('span');
        p2.textContent = ' has been generated. Our support team will join shortly.';

        p1.appendChild(ticketBtn);
        p1.appendChild(p2);
        bubble.appendChild(p1);
        row.appendChild(bubble);
        return row;
    }

    function renderChatMessages(messages) {
        const container = document.getElementById('chat-messages-container');
        if (!container) return;
        container.textContent = '';

        if (!activeTicketNo && (!messages || !messages.length)) {
            const empty = document.createElement('div');
            empty.className = 'text-center text-textMuted text-xs mt-12 px-4';

            const icon = document.createElement('i');
            icon.className = 'fa-solid fa-comments text-4xl mb-3 opacity-30 text-royalBlue block';
            const p1 = document.createElement('p');
            p1.className = 'font-black text-ink text-sm';
            p1.textContent = 'How can we help you?';
            const p2 = document.createElement('p');
            p2.className = 'text-[11px] mt-1 font-medium text-textMuted';
            p2.textContent = 'Send a message to start chatting with AU Esportz 24/7 Support.';

            empty.appendChild(icon);
            empty.appendChild(p1);
            empty.appendChild(p2);
            container.appendChild(empty);
            return;
        }

        if (activeTicketNo) {
            container.appendChild(createWelcomeBubble(activeTicketNo));
        }

        (messages || []).forEach(function (msg) {
            const isUser = msg.sender === 'user';
            const row = document.createElement('div');
            row.className = isUser ? 'flex justify-end' : 'flex justify-start';

            const bubble = document.createElement('div');
            bubble.className = isUser
                ? 'bg-royalBlue text-white p-3.5 rounded-2xl rounded-tr-sm max-w-[82%] shadow-[0_4px_12px_rgba(0,85,255,0.28)]'
                : 'chat-admin-bubble p-3.5 rounded-2xl rounded-tl-sm max-w-[82%]';

            if (isHttps(msg.image)) {
                const img = document.createElement('img');
                img.src = msg.image.trim();
                img.alt = 'Chat attachment';
                img.className = 'w-48 max-w-full h-auto rounded-xl mb-1.5 shadow-sm cursor-pointer';
                img.addEventListener('click', function () {
                    window.open(msg.image.trim(), '_blank', 'noopener,noreferrer');
                });
                bubble.appendChild(img);
            }

            if (msg.text) {
                const p = document.createElement('p');
                p.className = 'text-xs font-bold leading-relaxed break-words';
                p.style.whiteSpace = 'pre-wrap';
                p.textContent = String(msg.text);
                bubble.appendChild(p);
            }

            if (msg.time) {
                const t = document.createElement('p');
                t.className = isUser
                    ? 'text-[8px] text-lilac text-right mt-1.5 font-bold uppercase tracking-widest'
                    : 'time-text text-[8px] text-right mt-1.5 font-bold uppercase tracking-widest';
                t.textContent = String(msg.time);
                bubble.appendChild(t);
            }

            row.appendChild(bubble);
            container.appendChild(row);
        });

        container.scrollTop = container.scrollHeight;
    }

    function appendUploadingImageBubble() {
        const container = document.getElementById('chat-messages-container');
        if (!container) return null;

        const row = document.createElement('div');
        row.className = 'flex justify-end';
        const bubble = document.createElement('div');
        bubble.className = 'bg-royalBlue/90 text-white p-4 rounded-2xl rounded-tr-sm flex items-center gap-2.5 shadow-md';

        const spinner = document.createElement('i');
        spinner.className = 'fa-solid fa-circle-notch fa-spin text-sunflower text-base';
        const label = document.createElement('span');
        label.className = 'text-xs font-bold';
        label.textContent = 'Uploading image...';

        bubble.appendChild(spinner);
        bubble.appendChild(label);
        row.appendChild(bubble);
        container.appendChild(row);
        container.scrollTop = container.scrollHeight;
        return row;
    }

    // ==========================================
    // 4. FIRESTORE TICKET & MESSAGE SYNC
    // ==========================================
    function detachMessagesListener() {
        if (typeof unsubMessages === 'function') {
            try { unsubMessages(); } catch (_) {}
        }
        unsubMessages = null;
    }

    function attachMessagesListener(ticketNo) {
        detachMessagesListener();
        const fs = getFs();
        if (!fs || !ticketNo) return;

        updateTicketHeaderBadge(ticketNo);

        unsubMessages = fs.collection('support_chats')
            .doc(ticketNo)
            .collection('messages')
            .orderBy('ts', 'asc')
            .limit(200)
            .onSnapshot(function (snap) {
                const list = [];
                snap.forEach(function (doc) {
                    list.push(doc.data() || {});
                });
                renderChatMessages(list);
            }, function (err) {
                console.error('Chat messages listener error:', err);
                showToast('CHAT SYNC ERROR');
            });
    }

    function getIdentity() {
        if (currentUser && currentUser.uid) return currentUser;
        const auth = getAuth();
        const u = auth && auth.currentUser;
        if (!u) return null;
        const state = window.auProfileState || {};
        return {
            uid: u.uid,
            email: state.email || u.email || '',
            userName: state.fullName || state.username || u.displayName || 'Player'
        };
    }

    async function loadActiveTicketState() {
        const fs = getFs();
        const identity = getIdentity();
        if (!fs || !identity) return;

        try {
            const stateDoc = await fs.collection('support_state').doc(identity.uid).get();
            const ticket = stateDoc.exists ? String((stateDoc.data() || {}).activeTicket || '').trim() : '';
            activeTicketNo = ticket;
            if (activeTicketNo) {
                attachMessagesListener(activeTicketNo);
            } else {
                updateTicketHeaderBadge('');
                renderChatMessages([]);
            }
        } catch (err) {
            console.error('Load support_state error:', err);
            showToast('FAILED TO LOAD CHAT');
        }
    }

    async function createTicketTransaction(identity) {
        const fs = getFs();
        const counterRef = fs.collection('counters').doc('support_tickets');
        const stateRef = fs.collection('support_state').doc(identity.uid);

        const newTicketNo = await fs.runTransaction(async function (tx) {
            const counterSnap = await tx.get(counterRef);
            if (!counterSnap.exists || typeof counterSnap.data().next !== 'number') {
                throw new Error('COUNTER_NOT_INITIALIZED');
            }
            const nextVal = counterSnap.data().next + 1;
            const ticketNo = 'STP' + String(nextVal);
            const chatRef = fs.collection('support_chats').doc(ticketNo);

            tx.update(counterRef, { next: nextVal });
            tx.set(chatRef, {
                uid: identity.uid,
                email: identity.email,
                userName: identity.userName,
                ticketNo: ticketNo,
                createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                lastTime: firebase.firestore.FieldValue.serverTimestamp(),
                unread: true,
                hidden: false,
                status: 'open'
            });
            tx.set(stateRef, { activeTicket: ticketNo }, { merge: true });
            return ticketNo;
        });

        activeTicketNo = newTicketNo;
        attachMessagesListener(newTicketNo);
        return newTicketNo;
    }

    async function pushUserMessage(text, imageUrl) {
        const fs = getFs();
        const identity = getIdentity();
        if (!fs || !identity) {
            showToast('LOGIN REQUIRED');
            return;
        }

        let ticketNo = activeTicketNo;
        const wasNew = !ticketNo;
        if (wasNew) {
            ticketNo = await createTicketTransaction(identity);
        }

        const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const chatRef = fs.collection('support_chats').doc(ticketNo);

        await chatRef.collection('messages').add({
            sender: 'user',
            text: text || '',
            image: imageUrl || '',
            time: nowTime,
            ts: firebase.firestore.FieldValue.serverTimestamp()
        });

        if (!wasNew) {
            await chatRef.update({
                lastTime: firebase.firestore.FieldValue.serverTimestamp(),
                unread: true
            });
        }
    }

    // ==========================================
    // 5. USER ACTIONS (OPEN, CLOSE, SEND, IMAGE, CLEAR)
    // ==========================================
    window.openLiveChat = async function () {
        ensureSupportDom();
        window.aeroCloseSupportModal();
        const chatScreen = document.getElementById('screen-live-chat');
        if (chatScreen) chatScreen.classList.remove('hidden');
        await loadActiveTicketState();
    };

    window.closeLiveChat = function () {
        detachMessagesListener();
        const chatScreen = document.getElementById('screen-live-chat');
        if (chatScreen) chatScreen.classList.add('hidden');
    };

    window.sendChatMessage = async function () {
        if (isSending) return;
        const inputEl = document.getElementById('chat-message-input');
        if (!inputEl) return;

        const text = inputEl.value.trim();
        if (!text) return;
        if (text.length > 1000) {
            showToast('MAX 1000 CHARACTERS');
            return;
        }

        isSending = true;
        const sendBtn = document.getElementById('btn-chat-send');
        if (sendBtn) sendBtn.disabled = true;
        inputEl.value = '';

        try {
            await pushUserMessage(text, '');
        } catch (err) {
            console.error('Send message error:', err);
            inputEl.value = text;
            showToast('SEND FAILED');
        } finally {
            isSending = false;
            if (sendBtn) sendBtn.disabled = false;
        }
    };
    window.aeroSendChatMessage = window.sendChatMessage;

    window.handleChatImageUpload = async function (event) {
        const input = event && event.target;
        const file = input && input.files && input.files[0];
        if (!file) return;
        input.value = '';

        if (!isUploadUrlReady(window.AU_UPLOAD_URL)) {
            showToast('UPLOAD NOT READY');
            return;
        }

        const attachBtn = document.getElementById('btn-chat-attach');
        if (attachBtn) attachBtn.disabled = true;
        const tempBubble = appendUploadingImageBubble();

        try {
            let uploadedUrl = '';
            if (typeof window.auUploadCompressedImage === 'function') {
                uploadedUrl = await window.auUploadCompressedImage(file, 800, 0.78);
            } else {
                const uploadUrl = window.AU_UPLOAD_URL;
                if (!isUploadUrlReady(uploadUrl)) throw new Error('UPLOAD_NOT_READY');
                const auth = getAuth();
                const user = auth && auth.currentUser;
                if (!user) throw new Error('NOT_SIGNED_IN');
                const token = await user.getIdToken();
                const fd = new FormData();
                fd.append('image', file);
                const res = await fetch(uploadUrl.trim(), {
                    method: 'POST',
                    headers: { Authorization: 'Bearer ' + token },
                    body: fd
                });
                const json = await res.json();
                if (!res.ok || !isHttps(json.url)) {
                    throw new Error((json && json.error) || 'UPLOAD_FAILED');
                }
                uploadedUrl = json.url.trim();
            }

            if (tempBubble) tempBubble.remove();
            await pushUserMessage('', uploadedUrl);
        } catch (err) {
            console.error('Chat image upload error:', err);
            if (tempBubble) tempBubble.remove();
            if (err && err.message === 'UPLOAD_NOT_READY') {
                showToast('UPLOAD NOT READY');
            } else if (err && err.message === 'INVALID_TYPE') {
                showToast('ONLY JPG, PNG, WEBP');
            } else if (err && err.message === 'FILE_TOO_LARGE') {
                showToast('MAX 8 MB IMAGE');
            } else if (err && err.message === 'RATE_LIMIT_EXCEEDED') {
                showToast('LIMIT REACHED (10/HR)');
            } else {
                showToast('UPLOAD FAILED');
            }
        } finally {
            if (attachBtn) attachBtn.disabled = false;
        }
    };
    window.aeroHandleChatImageUpload = window.handleChatImageUpload;

    window.startNewChatSession = function () {
        ensureSupportDom();
        if (!activeTicketNo) {
            showToast('NO ACTIVE TICKET');
            return;
        }
        const modal = document.getElementById('modal-confirm-chat-clear');
        if (modal) modal.classList.remove('hidden');
    };
    window.aeroStartNewChatSession = window.startNewChatSession;

    window.closeConfirmChatClear = function () {
        const modal = document.getElementById('modal-confirm-chat-clear');
        if (modal) modal.classList.add('hidden');
    };
    window.aeroCloseConfirmChatClear = window.closeConfirmChatClear;

    window.executeClearChat = async function () {
        const fs = getFs();
        const identity = getIdentity();
        if (!fs || !identity) return;

        const btn = document.getElementById('btn-confirm-chat-clear');
        if (btn) btn.disabled = true;

        try {
            const oldTicket = activeTicketNo;
            detachMessagesListener();

            await fs.collection('support_state').doc(identity.uid).set({
                activeTicket: ''
            }, { merge: true });

            if (oldTicket) {
                try {
                    await fs.collection('support_chats').doc(oldTicket).update({
                        status: 'closed',
                        closedBy: 'user',
                        lastTime: firebase.firestore.FieldValue.serverTimestamp()
                    });
                } catch (e) {
                    console.warn('Could not mark old ticket closed:', e);
                }
            }

            activeTicketNo = '';
            updateTicketHeaderBadge('');
            renderChatMessages([]);
            window.closeConfirmChatClear();
            showToast('NEW TICKET READY');
        } catch (err) {
            console.error('Clear chat error:', err);
            showToast('FAILED TO CLEAR');
        } finally {
            if (btn) btn.disabled = false;
        }
    };
    window.aeroExecuteClearChat = window.executeClearChat;

    // ==========================================
    // 6. LIFECYCLE HOOKS
    // ==========================================
    window.auSupportInit = function (userInfo) {
        currentUser = userInfo || null;
        ensureSupportDom();
        fetchSupportLinks();
    };

    window.auSupportUpdateUserName = function (newName) {
        const clean = String(newName || '').trim();
        if (!clean) return;
        if (currentUser) {
            currentUser.userName = clean;
        }
    };

    window.auSupportCleanup = function () {
        detachMessagesListener();
        activeTicketNo = '';
        currentUser = null;
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', ensureSupportDom);
    } else {
        ensureSupportDom();
    }
})();
