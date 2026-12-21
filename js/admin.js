/* PakPani admin page
 * Login, messages from the contact form, and donations.
 * Data access is protected by Supabase Row Level Security (supabase/setup.sql):
 * only emails in the "admins" table can read anything.
 */
(function () {
    "use strict";

    var cfg = window.PAKPANI_SUPABASE || {};
    var client = window.supabase.createClient(cfg.url, cfg.publishableKey, {
        auth: { persistSession: true, autoRefreshToken: true }
    });

    var state = {
        messages: [],
        donations: [],
        giftAid: [],
        filter: 'all',
        search: '',
        openId: null
    };

    var $ = function (id) { return document.getElementById(id); };
    var views = ['loadingView', 'loginView', 'deniedView', 'dashboardView'];

    function showView(name) {
        views.forEach(function (v) { $(v).classList.toggle('admin-hidden', v !== name); });
    }

    function el(tag, attrs, children) {
        var node = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (key) {
            if (key === 'class') { node.className = attrs[key]; }
            else if (key === 'text') { node.textContent = attrs[key]; }
            else { node.setAttribute(key, attrs[key]); }
        });
        (children || []).forEach(function (child) {
            if (child == null) { return; }
            node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
        });
        return node;
    }

    function toast(text, type) {
        var box = $('toast');
        box.className = 'alert shadow alert-' + (type || 'success');
        box.textContent = text;
        clearTimeout(toast.timer);
        toast.timer = setTimeout(function () { box.classList.add('admin-hidden'); }, 3500);
    }

    function formatDate(value) {
        var d = new Date(value);
        return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' +
            d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    }

    function money(amount, currency) {
        var n = Number(amount) || 0;
        try {
            return new Intl.NumberFormat('en-GB', { style: 'currency', currency: currency || 'GBP' }).format(n);
        } catch (e) {
            return '£' + n.toFixed(2);
        }
    }

    /* ---------- Auth ---------- */

    function start() {
        client.auth.getSession().then(function (result) {
            var session = result.data && result.data.session;
            if (session) { enter(session.user); } else { showView('loginView'); }
        }).catch(function () { showView('loginView'); });
    }

    function enter(user) {
        showView('loadingView');
        client.rpc('is_admin').then(function (result) {
            if (result.error) { throw result.error; }
            if (result.data === true) {
                $('userEmail').textContent = user.email;
                showView('dashboardView');
                loadAll();
            } else {
                $('deniedEmail').textContent = user.email;
                showView('deniedView');
            }
        }).catch(function () {
            showView('loginView');
            showLoginError('Could not check admin access. Please try again.');
        });
    }

    function showLoginError(text) {
        var box = $('loginError');
        box.textContent = text;
        box.classList.remove('admin-hidden');
    }

    $('loginForm').addEventListener('submit', function (event) {
        event.preventDefault();
        $('loginError').classList.add('admin-hidden');
        var email = $('loginEmail').value.trim();
        var password = $('loginPassword').value;
        if (!email || !password) { showLoginError('Please enter your email and password.'); return; }

        var button = this.querySelector('button[type="submit"]');
        button.disabled = true;
        button.textContent = 'Signing in...';
        client.auth.signInWithPassword({ email: email, password: password }).then(function (result) {
            if (result.error) {
                showLoginError(/invalid/i.test(result.error.message) ?
                    'Incorrect email or password.' : result.error.message);
                return;
            }
            $('loginPassword').value = '';
            enter(result.data.user);
        }).catch(function () {
            showLoginError('Could not connect. Check your internet connection and try again.');
        }).finally(function () {
            button.disabled = false;
            button.textContent = 'Sign In';
        });
    });

    function signOut() {
        client.auth.signOut().finally(function () {
            state.messages = [];
            state.donations = [];
            state.giftAid = [];
            $('giftAidList').innerHTML = '';
            showView('loginView');
        });
    }

    $('passwordForm').addEventListener('submit', function (event) {
        event.preventDefault();
        var p1 = $('newPassword').value;
        var p2 = $('newPassword2').value;
        var err = $('passwordError');
        err.classList.add('admin-hidden');
        if (p1.length < 8) { err.textContent = 'Password must be at least 8 characters.'; err.classList.remove('admin-hidden'); return; }
        if (p1 !== p2) { err.textContent = 'The two passwords do not match.'; err.classList.remove('admin-hidden'); return; }

        client.auth.updateUser({ password: p1 }).then(function (result) {
            if (result.error) { throw result.error; }
            this.reset();
            (bootstrap.Modal.getInstance($('passwordModal')) || new bootstrap.Modal($('passwordModal'))).hide();
            toast('Password changed.');
        }.bind(this)).catch(function (e) {
            var same = e && (e.code === 'same_password' || /different from the old password/i.test(e.message || ''));
            err.textContent = same ?
                'This is already your current password, so nothing needed changing. To use a different one, enter a new password.' :
                ((e && e.message) || 'Could not change password.');
            err.classList.remove('admin-hidden');
        });
    });

    /* ---------- Data ---------- */

    function loadAll() {
        loadGiftAid();
        $('messageList').innerHTML = '<div class="empty-state"><div class="spinner-border text-primary"></div></div>';
        $('donationList').innerHTML = '<div class="empty-state"><div class="spinner-border text-primary"></div></div>';

        Promise.all([
            client.from('messages').select('*').order('created_at', { ascending: false }).limit(1000),
            client.from('donations').select('*').order('created_at', { ascending: false }).limit(1000)
        ]).then(function (results) {
            if (results[0].error) { throw results[0].error; }
            if (results[1].error) { throw results[1].error; }
            state.messages = results[0].data || [];
            state.donations = results[1].data || [];
            renderAll();
        }).catch(function () {
            var html = '<div class="empty-state"><i class="fa fa-exclamation-triangle d-block"></i>' +
                'Could not load data. Please press Refresh.</div>';
            $('messageList').innerHTML = html;
            $('donationList').innerHTML = html;
        });
    }

    // Loaded on its own, so a problem here never hides messages or donations.
    function loadGiftAid() {
        var box = $('giftAidList');
        box.textContent = 'Loading...';
        client.from('gift_aid').select('*').order('created_at', { ascending: false }).limit(1000).then(function (result) {
            if (result.error) { throw result.error; }
            state.giftAid = result.data || [];
            box.innerHTML = '';
            if (!state.giftAid.length) {
                box.appendChild(el('div', { class: 'empty-state' }, ['No Gift Aid declarations yet.']));
                return;
            }
            var head = ['Submitted', 'Full name', 'Home address', 'Postcode', 'Declaration date'];
            box.appendChild(el('div', { class: 'table-responsive' }, [
                el('table', { class: 'table align-middle mb-0' }, [
                    el('thead', {}, [el('tr', {}, head.map(function (h) { return el('th', { class: 'px-3', text: h }); }))]),
                    el('tbody', {}, state.giftAid.map(function (g) {
                        return el('tr', {}, [formatDate(g.created_at), g.full_name, g.home_address, g.postcode, g.declaration_date]
                            .map(function (v) { return el('td', { class: 'px-3', text: v }); }));
                    }))
                ])
            ]));
        }).catch(function () {
            box.innerHTML = '<div class="empty-state">Could not load Gift Aid declarations. Please press Refresh.</div>';
        });
    }

    function renderAll() {
        renderStats();
        renderMessages();
        renderDonations();
    }

    function renderStats() {
        var newCount = state.messages.filter(function (m) { return m.status === 'new'; }).length;
        var completed = state.donations.filter(function (d) { return d.status === 'completed'; });
        var total = completed.reduce(function (sum, d) { return sum + (Number(d.amount) || 0); }, 0);

        $('statNew').textContent = newCount;
        $('statMessages').textContent = state.messages.length;
        $('statRaised').textContent = money(total, 'GBP');
        $('statDonations').textContent = completed.length;

        var badge = $('tabNewCount');
        badge.textContent = newCount;
        badge.classList.toggle('admin-hidden', newCount === 0);
    }

    function visibleMessages() {
        var q = state.search.toLowerCase();
        return state.messages.filter(function (m) {
            if (state.filter !== 'all' && m.status !== state.filter) { return false; }
            if (!q) { return true; }
            return [m.name, m.email, m.subject, m.message].some(function (v) {
                return (v || '').toLowerCase().indexOf(q) !== -1;
            });
        });
    }

    function renderMessages() {
        var list = $('messageList');
        list.innerHTML = '';
        var items = visibleMessages();

        if (!items.length) {
            var text = state.messages.length ? 'No messages match this filter.' :
                'No messages yet. Messages from the website contact form will appear here.';
            list.appendChild(el('div', { class: 'empty-state' }, [
                el('i', { class: 'fa fa-inbox d-block' }), text
            ]));
            return;
        }

        items.forEach(function (m) {
            var isOpen = state.openId === m.id;
            var row = el('button', {
                type: 'button', class: 'msg-row', 'aria-expanded': String(isOpen), 'data-id': m.id
            }, [
                el('span', { class: 'msg-dot', 'aria-hidden': 'true' }),
                el('span', { class: 'msg-main' }, [
                    el('span', { class: 'd-flex flex-wrap align-items-center gap-2' }, [
                        el('span', { class: 'msg-name', text: m.name }),
                        el('span', { class: 'text-muted small', text: m.email }),
                        el('span', { class: 'status-badge status-' + m.status, text: m.status })
                    ]),
                    el('span', { class: 'd-block msg-preview', text: (m.subject ? m.subject + ' — ' : '') + m.message })
                ]),
                el('span', { class: 'msg-date', text: formatDate(m.created_at) })
            ]);

            var detail = null;
            if (isOpen) {
                var replyHref = 'mailto:' + encodeURIComponent(m.email) +
                    '?subject=' + encodeURIComponent('Re: ' + (m.subject || 'Your message to PakPani'));
                var actions = el('div', { class: 'd-flex flex-wrap gap-2 mt-3' }, [
                    el('a', { class: 'btn btn-primary btn-sm rounded-pill px-3', href: replyHref }, [
                        el('i', { class: 'fa fa-reply me-1' }), 'Reply by email'
                    ]),
                    m.status !== 'replied' ? actionButton('Mark as replied', 'fa-check', 'status', m.id, 'replied') : null,
                    m.status !== 'archived' ? actionButton('Archive', 'fa-archive', 'status', m.id, 'archived') : null,
                    m.status !== 'new' ? actionButton('Mark as new', 'fa-envelope', 'status', m.id, 'new') : null,
                    actionButton('Delete', 'fa-trash', 'delete', m.id, null, 'btn-outline-danger')
                ]);
                detail = el('div', { class: 'msg-detail' }, [
                    m.subject ? el('h6', { class: 'mb-2', text: m.subject }) : null,
                    el('div', { class: 'msg-body', text: m.message }),
                    actions
                ]);
            }

            list.appendChild(el('div', { class: 'msg-item' + (m.status === 'new' ? ' is-new' : '') }, [row, detail]));
        });
    }

    function actionButton(label, icon, action, id, value, style) {
        var attrs = {
            type: 'button', class: 'btn btn-sm rounded-pill px-3 ' + (style || 'btn-light'),
            'data-msg-action': action, 'data-id': id
        };
        if (value) { attrs['data-value'] = value; }
        return el('button', attrs, [el('i', { class: 'fa ' + icon + ' me-1' }), label]);
    }

    function renderDonations() {
        var box = $('donationList');
        box.innerHTML = '';
        if (!state.donations.length) {
            box.appendChild(el('div', { class: 'empty-state' }, [
                el('i', { class: 'fa fa-hand-holding-heart d-block' }),
                'No donations recorded here yet. Card donations made through SumUp are listed in the PakPani SumUp account.'
            ]));
            return;
        }

        var rows = state.donations.map(function (d) {
            var name = [d.first_name, d.last_name].filter(Boolean).join(' ') || '—';
            return el('tr', {}, [
                el('td', { class: 'text-nowrap', text: formatDate(d.created_at) }),
                el('td', { text: name }),
                el('td', { text: d.email || '—' }),
                el('td', { class: 'amount text-end', text: money(d.amount, d.currency) }),
                el('td', { text: d.gift_aid ? 'Yes' : 'No' }),
                el('td', {}, [el('span', { class: 'status-badge ' + (d.status === 'completed' ? 'status-replied' : 'status-archived'), text: d.status })]),
                el('td', { class: 'small text-muted', text: d.transaction_id || '' })
            ]);
        });

        box.appendChild(el('div', { class: 'table-responsive' }, [
            el('table', { class: 'table align-middle mb-0' }, [
                el('thead', {}, [el('tr', {}, ['Date', 'Name', 'Email', 'Amount', 'Gift Aid', 'Status', 'Transaction'].map(function (h, i) {
                    return el('th', { class: (i === 3 ? 'text-end ' : '') + 'px-3', text: h });
                }))]),
                el('tbody', {}, rows)
            ])
        ]));
    }

    function updateStatus(id, status) {
        client.from('messages').update({ status: status }).eq('id', id).then(function (result) {
            if (result.error) { throw result.error; }
            state.messages.forEach(function (m) { if (m.id === id) { m.status = status; } });
            renderAll();
            toast('Message marked as ' + status + '.');
        }).catch(function () { toast('Could not update the message.', 'danger'); });
    }

    function deleteMessage(id) {
        if (!window.confirm('Delete this message permanently? This cannot be undone.')) { return; }
        client.from('messages').delete().eq('id', id).then(function (result) {
            if (result.error) { throw result.error; }
            state.messages = state.messages.filter(function (m) { return m.id !== id; });
            state.openId = null;
            renderAll();
            toast('Message deleted.');
        }).catch(function () { toast('Could not delete the message.', 'danger'); });
    }

    /* ---------- CSV export ---------- */

    function csvCell(value) {
        var s = value == null ? '' : String(value);
        if (/^[=+\-@]/.test(s)) { s = "'" + s; }   // stop spreadsheet formula injection
        return '"' + s.replace(/"/g, '""') + '"';
    }

    function downloadCsv(filename, header, rows) {
        var lines = [header].concat(rows).map(function (r) { return r.map(csvCell).join(','); });
        var blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        var link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        setTimeout(function () { URL.revokeObjectURL(link.href); link.remove(); }, 500);
    }

    function today() { return new Date().toISOString().slice(0, 10); }

    /* ---------- Events ---------- */

    document.addEventListener('click', function (event) {
        var target = event.target.closest('[data-action], [data-msg-action], .msg-row, .filter-btn');
        if (!target) { return; }

        if (target.matches('.filter-btn')) {
            document.querySelectorAll('.filter-btn').forEach(function (b) { b.classList.toggle('active', b === target); });
            state.filter = target.getAttribute('data-filter');
            renderMessages();
            return;
        }
        if (target.matches('.msg-row')) {
            var id = target.getAttribute('data-id');
            state.openId = state.openId === id ? null : id;
            renderMessages();
            return;
        }

        var msgAction = target.getAttribute('data-msg-action');
        if (msgAction === 'status') { updateStatus(target.getAttribute('data-id'), target.getAttribute('data-value')); return; }
        if (msgAction === 'delete') { deleteMessage(target.getAttribute('data-id')); return; }

        switch (target.getAttribute('data-action')) {
            case 'signout': signOut(); break;
            case 'refresh': loadAll(); break;
            case 'export-messages':
                downloadCsv('pakpani-messages-' + today() + '.csv',
                    ['Date', 'Name', 'Email', 'Subject', 'Message', 'Status'],
                    visibleMessages().map(function (m) {
                        return [formatDate(m.created_at), m.name, m.email, m.subject, m.message, m.status];
                    }));
                break;
            case 'export-giftaid':
                downloadCsv('pakpani-giftaid-' + today() + '.csv',
                    ['Submitted', 'Full name', 'Home address', 'Postcode', 'Declaration date', 'Agreed', 'Declaration'],
                    state.giftAid.map(function (g) {
                        return [formatDate(g.created_at), g.full_name, g.home_address, g.postcode, g.declaration_date, 'Yes', g.declaration];
                    }));
                break;
            case 'export-donations':
                downloadCsv('pakpani-donations-' + today() + '.csv',
                    ['Date', 'First name', 'Last name', 'Email', 'Amount', 'Currency', 'Gift Aid', 'Status', 'Transaction ID'],
                    state.donations.map(function (d) {
                        return [formatDate(d.created_at), d.first_name, d.last_name, d.email, d.amount, d.currency,
                            d.gift_aid ? 'Yes' : 'No', d.status, d.transaction_id];
                    }));
                break;
        }
    });

    $('messageSearch').addEventListener('input', function () {
        state.search = this.value.trim();
        renderMessages();
    });

    client.auth.onAuthStateChange(function (event) {
        if (event === 'SIGNED_OUT') { showView('loginView'); }
    });

    start();
})();
