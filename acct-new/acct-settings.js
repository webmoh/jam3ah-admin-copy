/* acct-settings.js — Accounting → Settings (NEW).
   Fee rates for Payzah (KNET / Card), Deema and Wamd. Wamd is a fixed rate.
   Fees are NOT booked when a link is paid: they are booked when the payout
   reaches the bank (Payment links → Mark payout received). Rate = % of gross
   + fixed amount per payment. Rates here are fake. */
(function () {
  var J = window.JamAcctNew, S = J.store, U = J.util, h = U.h;
  function render(el) {
    el.appendChild(h('div', { class: 'an-head' }, [h('h2', { text: 'Settings' })]));
    var tb = h('tbody');
    S.fees.forEach(function (f) {
      function inp(k, step) { var i = h('input', { class: 'an-input num', type: 'number', step: step, min: 0, value: f[k], 'data-k': k }); i.addEventListener('input', function () { f[k] = parseFloat(i.value) || 0; }); return i; }
      tb.appendChild(h('tr', { 'data-fee': f.gw + '-' + f.method }, [h('td', { text: f.gw }), h('td', { text: f.method }), h('td', { class: 'an-num' }, [inp('pct', '0.01')]), h('td', { class: 'an-num' }, [inp('fixed', '0.001')]), h('td', { text: f.gw === 'Wamd' ? 'Fixed rate' : '' })]));
    });
    el.appendChild(h('div', { class: 'an-tablewrap' }, [h('table', { class: 'an-table', id: 'anFees' }, [h('thead', {}, [h('tr', {}, ['Gateway', 'Method', '% of amount', 'Fixed per payment (KWD)', ''].map(function (x, i) { return h('th', { class: i === 2 || i === 3 ? 'an-num' : '', text: x }); }))]), tb])]));
    el.appendChild(h('div', { class: 'an-btnrow' }, [h('button', { class: 'an-btn primary', id: 'btnSaveFees', text: 'Save fee rates', onclick: function () { J.toast('Fee rates saved'); } })]));
    el.appendChild(h('p', { class: 'an-note', text: 'Fees are booked when the payout reaches the bank, not when the customer pays. Example: paid 17.000 by KNET, payout shows Dr Bank 16.730 + Dr Gateway fee 0.270 / Cr Gateway (uncleared) 17.000. (Assumption: Wamd = 1% + 0.000 here; you said it is a fixed rate, set the real one.)' }));
  }
  J.register('settings', { label: 'Settings', tag: 'NEW', render: render });
})();

