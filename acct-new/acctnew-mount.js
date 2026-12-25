/* ═══════════════════════════════════════════════════════════════════════════
   acctnew-mount.js — puts the redesigned Accounting panel inside the shell.
   Loaded LAST of the /acct-new/ scripts (defer keeps that order), so JamAcctNew
   and its ten tabs already exist. It only observes the existing DOM: admin.js is
   never edited, so every other section keeps working exactly as it did.
   If anything fails, the legacy Accounting section is left in place untouched.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    'use strict';

    function mount() {
        var view = document.getElementById('view-accounting');
        if (!view || view.getAttribute('data-acct-new') === '1') return;
        if (!window.JamAcctNew || typeof window.JamAcctNew.show !== 'function') {
            if (window.console) console.error('[acct-new] JamAcctNew is missing — legacy Accounting kept');
            return;
        }
        var host = document.createElement('div');
        host.id = 'acctNewRoot';
        view.appendChild(host);
        view.setAttribute('data-acct-new', '1');
        try {
            window.JamAcctNew.show(host);
            // Lets acctnew-mount.css retire the shell's own Accounting title row
            // (the panel prints the same four buttons in its own header).
            document.documentElement.setAttribute('data-acct-new', '1');
        } catch (err) {
            view.removeAttribute('data-acct-new');
            document.documentElement.removeAttribute('data-acct-new');
            if (host.parentNode) host.parentNode.removeChild(host);
            if (window.console) console.error('[acct-new] mount failed — legacy Accounting kept', err);
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
    else mount();
})();
