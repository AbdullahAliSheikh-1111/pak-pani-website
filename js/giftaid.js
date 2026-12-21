/* Gift Aid declaration: sends to the PakPani Formspree form (contactus@pakpani.co.uk) */
(function () {
    "use strict";
    var form = document.getElementById('giftAidForm');
    if (!form) { return; }
    var box = document.getElementById('giftAidStatus');
    var button = form.querySelector('button[type="submit"]');
    function today() {
        var d = new Date();
        d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
        form.elements.date.value = d.toISOString().slice(0, 10);
    }
    function show(type, text) {
        box.className = 'alert alert-' + type + ' mt-3 mb-0';
        box.textContent = text;
    }
    today();
    form.addEventListener('submit', function (event) {
        event.preventDefault();
        button.disabled = true;
        button.textContent = 'Sending...';
        var data = new FormData(form);
        var ok = function (r) { return r.ok; };
        var fail = function () { return false; };
        var requests = [fetch(form.action, { method: 'POST', body: data, headers: { Accept: 'application/json' } }).then(ok, fail)];
        var sb = window.PAKPANI_SUPABASE;
        if (sb && !data.get('_gotcha')) {
            requests.push(fetch(sb.url + '/rest/v1/gift_aid', {
                method: 'POST',
                headers: { apikey: sb.publishableKey, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
                body: JSON.stringify({
                    full_name: data.get('full_name'),
                    home_address: data.get('home_address'),
                    postcode: data.get('postcode'),
                    declaration_date: data.get('date'),
                    declaration: data.get('declaration'),
                    agreed: true
                })
            }).then(ok, fail));
        }
        Promise.all(requests)
            .then(function (results) {
                if (results.indexOf(true) === -1) { throw new Error(); }
                form.reset();
                today();
                show('success', 'Thank you. Your Gift Aid declaration has been sent.');
            })
            .catch(function () {
                show('danger', 'Your declaration could not be sent. Please try again or email contactus@pakpani.co.uk.');
            })
            .finally(function () {
                button.disabled = false;
                button.textContent = 'Send declaration';
            });
    });
})();
