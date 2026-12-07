/* PakPani contact form
 * ---------------------------------------------------------------
 * Har message neeche diye gaye SAARE Formspree forms ko bheja jata hai.
 * Har form apni target email par message bhejta hai, is tarah message
 * ek se zyada emails par pahunch jata hai (Formspree free plan).
 *
 *   'xgayenyd'  -> Abdullah ki email (testing / copy)
 *   'xwlbkwrn'  -> contactus@pakpani.co.uk  (form: realpakpani)
 *
 * Khali ('') IDs ko chhor diya jata hai.
 *
 * Saath hi har message PakPani ke Supabase database (messages table)
 * mein bhi save hota hai, taake admin page (admin.html) par nazar aaye.
 * Supabase ki settings js/supabase-config.js mein hain.
 * --------------------------------------------------------------- */
(function () {
    "use strict";

    var FORMSPREE_IDS = [
        'xgayenyd', // Abdullah ki email
        'xwlbkwrn'  // contactus@pakpani.co.uk (form: realpakpani)
    ].filter(function (id) { return id; });
    var CONTACT_EMAIL = 'contactus@pakpani.co.uk';

    var form = document.getElementById('contactForm');
    if (!form) { return; }
    var statusBox = document.getElementById('contactStatus');
    var button = form.querySelector('button[type="submit"]');
    var buttonHtml = button.innerHTML;

    function show(type, html) {
        statusBox.className = 'alert alert-' + type + ' mt-3 mb-0';
        statusBox.innerHTML = html;
    }

    function value(name) {
        var el = form.elements[name];
        return el ? el.value.trim() : '';
    }

    form.addEventListener('submit', function (event) {
        event.preventDefault();
        if (!form.checkValidity()) {
            form.reportValidity();
            return;
        }

        // Form not connected yet: offer to send the same message by email.
        if (!FORMSPREE_IDS.length) {
            var subject = value('subject') || 'Message from the PakPani website';
            var body = value('message') + '\n\n' + value('name') + '\n' + value('email');
            var mailto = 'mailto:' + CONTACT_EMAIL +
                '?subject=' + encodeURIComponent(subject) +
                '&body=' + encodeURIComponent(body);
            show('info', 'Our online form is being set up. Please ' +
                '<a href="' + mailto + '" class="alert-link">send your message by email</a> to ' +
                '<a href="mailto:' + CONTACT_EMAIL + '" class="alert-link">' + CONTACT_EMAIL + '</a>.');
            return;
        }

        // Spam bots fill the hidden "_gotcha" field; real visitors never see it.
        if (value('_gotcha')) {
            form.reset();
            show('success', 'Thank you for contacting PakPani!');
            return;
        }

        button.disabled = true;
        button.textContent = 'Sending...';

        var data = new FormData(form);
        var requests = FORMSPREE_IDS.map(function (id) {
            return fetch('https://formspree.io/f/' + id, {
                method: 'POST',
                body: data,
                headers: { Accept: 'application/json' }
            }).then(function (response) { return response.ok; })
              .catch(function () { return false; });
        });

        // Save a copy in Supabase for the admin page.
        var sb = window.PAKPANI_SUPABASE;
        if (sb && sb.url && sb.publishableKey) {
            requests.push(fetch(sb.url + '/rest/v1/messages', {
                method: 'POST',
                headers: {
                    apikey: sb.publishableKey,
                    'Content-Type': 'application/json',
                    Prefer: 'return=minimal'
                },
                body: JSON.stringify({
                    name: value('name'),
                    email: value('email'),
                    subject: value('subject') || null,
                    message: value('message')
                })
            }).then(function (response) { return response.ok; })
              .catch(function () { return false; }));
        }

        // Success if at least one service received the message, so nothing is lost.
        Promise.all(requests).then(function (results) {
            if (results.indexOf(true) === -1) { throw new Error('Submission failed'); }
            form.reset();
            show('success', 'Thank you for contacting PakPani! Your message has been sent and we will get back to you soon.');
        }).catch(function () {
            show('danger', 'Sorry, your message could not be sent. Please try again or email us at ' +
                '<a href="mailto:' + CONTACT_EMAIL + '" class="alert-link">' + CONTACT_EMAIL + '</a>.');
        }).finally(function () {
            button.disabled = false;
            button.innerHTML = buttonHtml;
        });
    });
})();
