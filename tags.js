/* ═══════════════════════════════════════════════════════════════════════════
   tags.js — customer tags in the admin panel (Run 36, feature B; E5).

   THE OWNER'S ASK, verbatim: "i want tags system ( new cutomer / old customer )
   to be showed in the crm and also while booking it says that this is a new/old
   customer - the tags not automatice i set it in the crm ( single or as bulk )".

   ⚠ NOTHING IS EVER INFERRED. "New customer" and "old customer" are tags he will
   CREATE, not a hardcoded pair and not a computed property. The only input this
   file renders from is the stored link table (GET /api/customer-tags/assignments):
   a customer with no link renders `No tags yet` (muted) — never the word "new",
   never a guess from created_at. A tag appears only because a human put it there.
   The committed guard (student-app/tests/run36-tags.test.js) asserts this file
   contains neither "new customer" nor "old customer" as a literal.

   ── WHY IT OBSERVES THE DOM INSTEAD OF BEING CALLED (the nav.js / docview.js
   precedent) ──
   admin.js is E3's file this wave and is not edited for B. Everything this
   module needs is a DOM seam E3 writes (contract §6.5, attribute
   `data-customer-id`, event-free):
     1. CRM rows        #custTableBody tr[data-customer-id]   → chips in td.td-name
     2. Customer page   #custTagsSlot[data-customer-id]        → chips + "Edit tags"
     3. Booking form    #apptCustTagsSlot[data-customer-id]    → chips ('' = no customer → nothing)
     4. Appt detail     #apptDetailTagsSlot[data-customer-id]  → chips
   Plus a toolbar it injects itself into `#view-customers .filters-bar`
   ("Manage tags", "Select") and a bulk bar after it — `customers` area only.

   ── THE LOOP GUARD, STATED (brief item 3) ──
   WRITES — this file assigns innerHTML through ONE helper, paint(), and only to
   nodes it created or the three slots: the `div.tag-chips-row` and the
   `span.tag-sel` it inserts into td.td-name; the contents of #custTagsSlot,
   #apptCustTagsSlot, #apptDetailTagsSlot; its own toolbar, bulk bar and modal.
   It writes NO attribute on any observed node and never touches a <tr>.
   OBSERVES — #custTableBody (childList, NO subtree), #custDetailBody and
   #apptDetailBody (childList, NO subtree), and the `data-customer-id` ATTRIBUTE
   of the three slot elements. The chips/checkbox are GRANDchildren of the
   tbody (not seen without subtree), the slot contents are BELOW an element
   watched for one attribute only, and the toolbar/bar/modal hang off nodes
   nobody observes — so no write here can wake an observer here. Renders also
   coalesce into one animation frame (`schedule()`), and the harness reads
   `window.__tagsRenders` to prove the count settles.

   ── ESCAPE ──
   The modal is appended LAST in <body>, so it paints above the panel's own
   overlays (equal z-index, later in DOM order). admin.js's Escape chain
   (admin.js:16375) does not know it and would peel the window UNDERNEATH it
   (the Run 16 "Escape closed the wrong window" defect), so this file listens
   in the CAPTURE phase and stops propagation while its modal is open.

   ── XSS ──
   Tag names are operator-typed and reach innerHTML: every one goes through
   esc() (text) or escAttr() (attributes) — the same two functions admin.js
   defines (admin.js:47-58), copied because this file cannot reach them.
   Colours are palette CLASS NAMES (`tag-<id>`), never a value in a `style`
   attribute; an unknown stored colour renders `tag-grey`.
   ═══════════════════════════════════════════════════════════════════════════ */
(() => {
    'use strict';
    // Loaded twice (admin.html's <script> plus a harness addScriptTag) → one instance.
    if (window.__jam3ahTags) return;
    window.__jam3ahTags = { ready: false, reload: null };

    // Pinned to routes/tags.js's TAG_PALETTE by run36-tags.test.js (the panel
    // cannot require the server file).
    const TAG_PALETTE = ['grey', 'blue', 'green', 'amber', 'red', 'purple', 'teal', 'pink', 'brown', 'navy'];
    const READ_AREAS = ['customers', 'subscriptions', 'payments', 'appointments', 'refunds']; // auth.js's GET row
    const MANAGE_AREA = 'customers';
    const NAME_MAX = 40;
    const BULK_MAX = 500;    // routes/tags.js caps a batch; a larger selection is split here
    const NO_TAGS = 'No tags yet';

    // ── helpers (the admin.js algorithms, verbatim) ──
    function esc(text) {
        if (text == null) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
    function escAttr(text) {
        return esc(text).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    // THE one innerHTML sink in this file. Every caller passes a node this file
    // owns or one of the three slots (see the header's write census).
    function paint(el, html) {
        el.innerHTML = html;
    }
    const $ = (id) => document.getElementById(id);

    function gotoLogin() {
        const here = window.location.pathname + window.location.search;
        const next = here && here !== '/' ? '?next=' + encodeURIComponent(here) : '';
        window.location.href = '/login' + next;
    }

    // ── state ──
    let me = null;
    let canManage = false;     // `customers` area (or full access) → toolbar + editors
    let loaded = false;        // ⚠ nothing renders before BOTH loads succeed: "No tags yet"
                               // over data we could not read would be a lie, not an empty state
    let tags = [];             // the whole catalogue (disabled included), server order
    const tagById = new Map();
    const links = new Map();   // customer_id → Set(tag_id)
    let selectMode = false;
    const selected = new Set();
    let bulkBusy = false;
    window.__tagsRenders = 0;

    // ── network ──
    async function call(method, url, body) {
        const opts = { method, headers: {} };
        if (body !== undefined) {
            opts.headers['Content-Type'] = 'application/json';
            opts.body = JSON.stringify(body);
        }
        const res = await fetch(url, opts);
        if (res.status === 401) { gotoLogin(); throw new Error('unauthorized'); }
        let json = null;
        try { json = await res.json(); } catch (_) { /* not JSON */ }
        return { ok: res.ok, status: res.status, json };
    }
    const errText = (r, fallback) => (r && r.json && r.json.error) || fallback;

    async function loadMe() {
        const r = await call('GET', '/api/admin/me');
        if (!r.ok || !r.json) return false;      // a role 403 → inert; the panel shows its own card
        me = r.json;
        const areas = Array.isArray(me.areas) ? me.areas : [];
        canManage = me.full_access === true || areas.indexOf(MANAGE_AREA) >= 0;
        return me.full_access === true || READ_AREAS.some((a) => areas.indexOf(a) >= 0);
    }
    async function loadCatalogue() {
        // ?all=1 for everyone: a chip on a customer who carries a DISABLED tag
        // still renders (struck through), so the reader needs the whole list.
        const r = await call('GET', '/api/customer-tags?all=1');
        if (!r.ok || !r.json || !Array.isArray(r.json.tags)) return false;
        tags = r.json.tags;
        tagById.clear();
        tags.forEach((t) => tagById.set(t.id, t));
        return true;
    }
    async function loadAssignments() {
        const r = await call('GET', '/api/customer-tags/assignments');
        if (!r.ok || !r.json || !Array.isArray(r.json.assignments)) return false;
        links.clear();
        r.json.assignments.forEach((a) => {
            let s = links.get(a.customer_id);
            if (!s) { s = new Set(); links.set(a.customer_id, s); }
            s.add(a.tag_id);
        });
        return true;
    }
    async function reload() {
        const [c, a] = await Promise.all([loadCatalogue(), loadAssignments()]);
        if (c && a) loaded = true;
        renderAll();
    }

    // ── rendering primitives ──
    function colorClass(c) { return 'tag-' + (TAG_PALETTE.indexOf(c) >= 0 ? c : 'grey'); }
    function tagsOf(custId) {
        const s = links.get(String(custId));
        return s ? tags.filter((t) => s.has(t.id)) : [];   // catalogue order
    }
    function chipHtml(t) {
        return `<span class="tag-chip ${colorClass(t.color)}${t.active ? '' : ' tag-disabled'}" title="${escAttr(t.name)}${t.active ? '' : ' (disabled)'}">${esc(t.name)}</span>`;
    }
    function chipsHtml(custId) { return tagsOf(custId).map(chipHtml).join(''); }
    // What a KNOWN customer with nothing shows. The only input is the link
    // table — there is no second branch, so there is nothing to infer from.
    function innerHtml(custId) {
        return chipsHtml(custId) || `<span class="tag-none">${NO_TAGS}</span>`;
    }

    // ── 1. CRM rows ──
    function shownIds() {
        const tbody = $('custTableBody');
        if (!tbody) return [];
        return Array.prototype.map.call(tbody.querySelectorAll('tr[data-customer-id]'), (tr) => tr.getAttribute('data-customer-id'));
    }
    function renderRows() {
        const tbody = $('custTableBody');
        if (!tbody) return;
        tbody.querySelectorAll('tr[data-customer-id]').forEach((tr) => {
            const id = tr.getAttribute('data-customer-id');
            const cell = tr.querySelector('td.td-name');
            if (!cell) return;
            // select-mode checkbox: a span this file owns, first in the cell
            let sel = cell.querySelector(':scope > .tag-sel');
            if (selectMode) {
                if (!sel) {
                    sel = document.createElement('span');
                    sel.className = 'tag-sel';
                    paint(sel, '<input type="checkbox" aria-label="Select this customer">');
                    sel.firstChild.addEventListener('change', (e) => setSelected(id, e.target.checked));
                    cell.insertBefore(sel, cell.firstChild);
                }
                sel.firstChild.checked = selected.has(id);
            } else if (sel) {
                sel.remove();
            }
            // chips: a BLOCK under the name (td.td-name is nowrap + ellipsis; an
            // inline chip there is replaced by the ellipsis and paints nothing)
            const html = chipsHtml(id);
            let box = cell.querySelector(':scope > .tag-chips-row');
            if (!html) { if (box) box.remove(); return; }
            if (!box) {
                box = document.createElement('div');
                box.className = 'tag-chips tag-chips-row';
                cell.appendChild(box);
            }
            paint(box, html);
        });
    }

    // ── 2/3/4. the slots ──
    function renderSlot(slot, kind) {
        if (!slot) return;
        const id = (slot.getAttribute('data-customer-id') || '').trim();
        if (!id) { if (slot.firstChild) paint(slot, ''); return; }   // no customer → NOTHING
        let html;
        if (kind === 'customer') {
            html = `<div class="tag-slot-block"><div class="tag-slot-head"><span class="detail-label">Tags</span>`
                + (canManage ? `<button type="button" class="action-btn tags-edit-btn" data-customer-id="${escAttr(id)}">Edit tags</button>` : '')
                + `</div><div class="tag-slot-inner">${innerHtml(id)}</div></div>`;
        } else if (kind === 'form') {
            html = `<div class="tag-slot-inner"><span class="tag-slot-label">Tags</span>${innerHtml(id)}</div>`;
        } else {
            html = `<span class="tag-chips tag-chips-inline">${innerHtml(id)}</span>`;
        }
        paint(slot, html);
    }

    function renderAll() {
        window.__tagsRenders++;
        watchSlots();
        if (!loaded) return;
        renderRows();
        renderSlot($('custTagsSlot'), 'customer');
        renderSlot($('apptCustTagsSlot'), 'form');
        renderSlot($('apptDetailTagsSlot'), 'detail');
        renderBulkBar();
    }

    // ── observers ──
    let queued = false;
    function schedule() {
        if (queued) return;
        queued = true;
        const run = () => { queued = false; renderAll(); };
        // rAF never fires in a hidden tab; fall back to a macrotask (the nav.js rule).
        if (typeof requestAnimationFrame === 'function' && !document.hidden) requestAnimationFrame(run);
        else setTimeout(run, 0);
    }
    const listObs = new MutationObserver(schedule);
    const bodyObs = new MutationObserver(schedule);
    const attrObs = new MutationObserver(schedule);
    const watched = new WeakSet();
    // The customer-page and detail slots are re-created on every render of
    // their modal (innerHTML), so each new element is watched when first seen.
    function watchSlots() {
        ['custTagsSlot', 'apptCustTagsSlot', 'apptDetailTagsSlot'].forEach((id) => {
            const el = $(id);
            if (el && !watched.has(el)) {
                watched.add(el);
                attrObs.observe(el, { attributes: true, attributeFilter: ['data-customer-id'] });
            }
        });
    }
    function mountObservers() {
        const tbody = $('custTableBody');
        if (tbody) listObs.observe(tbody, { childList: true });
        ['custDetailBody', 'apptDetailBody'].forEach((id) => {
            const el = $(id);
            if (el) bodyObs.observe(el, { childList: true });
        });
        watchSlots();
    }

    // ── selection (bulk mode) ──
    function setSelected(id, on) {
        if (on) selected.add(id); else selected.delete(id);
        renderRows();
        renderBulkBar();
    }
    function setSelectMode(on) {
        selectMode = on;
        if (!on) selected.clear();
        const btn = document.querySelector('.tags-select-btn');
        if (btn) {
            btn.classList.toggle('active', on);
            btn.textContent = on ? '☑ Selecting…' : '☑ Select';
        }
        if (!on) setStatus('');
        renderAll();
    }
    // CAPTURE phase: in select mode a click anywhere on a row toggles it and must
    // not reach admin.js's own row handler (which opens the customer detail).
    document.addEventListener('click', (e) => {
        if (!selectMode) return;
        const tbody = $('custTableBody');
        if (!tbody || !tbody.contains(e.target)) return;
        const tr = e.target.closest('tr[data-customer-id]');
        if (!tr) return;
        e.stopPropagation();
        const cb = tr.querySelector('.tag-sel input');
        if (e.target === cb) return;                 // the checkbox's own `change` handles it
        e.preventDefault();
        setSelected(tr.getAttribute('data-customer-id'), !selected.has(tr.getAttribute('data-customer-id')));
    }, true);

    function bulkTop() {
        // On phones the panel header is sticky (admin.css:789); the bar docks under it.
        const h = document.querySelector('.admin-header');
        if (!h) return 0;
        return getComputedStyle(h).position === 'sticky' ? Math.ceil(h.getBoundingClientRect().height) : 0;
    }
    function setStatus(msg, isError) {
        const el = document.querySelector('.tags-bulk-status');
        if (!el) return;
        el.textContent = msg || '';           // may carry server text → textContent
        el.classList.toggle('error', !!isError);
    }
    function fillTagSelect(sel, placeholder) {
        const active = tags.filter((t) => t.active);
        const sig = active.map((t) => t.id + ':' + t.name).join('|');
        if (sel.dataset.sig === sig) return;      // options rebuilt only when the catalogue changed
        sel.dataset.sig = sig;
        paint(sel, `<option value="">${esc(placeholder)}</option>`
            + active.map((t) => `<option value="${escAttr(t.id)}">${esc(t.name)}</option>`).join(''));
    }
    function renderBulkBar() {
        const bb = document.querySelector('.tags-bulkbar');
        if (!bb) return;
        bb.hidden = !selectMode;
        if (!selectMode) return;
        bb.style.top = bulkTop() + 'px';
        bb.querySelector('.tags-bulk-count').textContent = `${selected.size} selected`;
        const shown = shownIds();
        const all = bb.querySelector('.tags-bulk-all-cb');
        all.checked = shown.length > 0 && shown.every((id) => selected.has(id));
        all.indeterminate = !all.checked && shown.some((id) => selected.has(id));
        fillTagSelect(bb.querySelector('.tags-bulk-add'), 'Add tag…');
        fillTagSelect(bb.querySelector('.tags-bulk-remove'), 'Remove tag…');
        // Never a dead control: with nothing ticked the pickers stay live and
        // applyBulk() SAYS what is missing (the project's named "looks dead" class).
        bb.querySelectorAll('select').forEach((s) => { s.disabled = bulkBusy; });
    }
    async function applyBulk(kind, tagId) {
        const t = tagById.get(tagId);
        if (!t) return;
        const ids = Array.from(selected);
        if (!ids.length) { setStatus('Tick at least one customer first.', true); return; }
        bulkBusy = true;
        renderBulkBar();
        setStatus(`${kind === 'add' ? 'Adding' : 'Removing'} "${t.name}"…`);
        try {
            let added = 0, removed = 0, unknown = 0;
            for (let i = 0; i < ids.length; i += BULK_MAX) {
                const body = { customer_ids: ids.slice(i, i + BULK_MAX) };
                body[kind] = [tagId];
                const r = await call('POST', '/api/customer-tags/bulk', body);
                if (!r.ok) { setStatus(errText(r, 'Failed to apply the tag.'), true); return; }
                added += Number(r.json.added) || 0;
                removed += Number(r.json.removed) || 0;
                unknown += Number(r.json.unknown_customers) || 0;
            }
            await reload();
            const n = ids.length;
            if (kind === 'add') {
                const had = n - added - unknown;
                setStatus(`Added "${t.name}" to ${added} of ${n} selected`
                    + (had > 0 || unknown > 0
                        ? ` (${[had > 0 ? `${had} already had it` : '', unknown > 0 ? `${unknown} no longer exist` : ''].filter(Boolean).join(', ')})`
                        : '') + '.');
            } else {
                setStatus(`Removed "${t.name}" from ${removed} of ${n} selected`
                    + (n - removed > 0 ? ` (${n - removed} did not have it)` : '') + '.');
            }
        } catch (err) {
            if (err.message !== 'unauthorized') setStatus('Failed to apply the tag.', true);
        } finally {
            bulkBusy = false;
            renderBulkBar();
        }
    }

    // ── the toolbar + the bulk bar (customers area only) ──
    function mountToolbar() {
        if (!canManage) return;
        const bar = document.querySelector('#view-customers .filters-bar');
        if (!bar || bar.querySelector('.tags-toolbar')) return;
        const tb = document.createElement('div');
        tb.className = 'tags-toolbar';
        paint(tb, '<button type="button" class="action-btn tags-manage-btn">🏷 Manage tags</button>'
            + '<button type="button" class="action-btn tags-select-btn">☑ Select</button>');
        bar.appendChild(tb);
        tb.querySelector('.tags-manage-btn').addEventListener('click', openManage);
        tb.querySelector('.tags-select-btn').addEventListener('click', () => setSelectMode(!selectMode));

        const bb = document.createElement('div');
        bb.className = 'tags-bulkbar';
        bb.hidden = true;
        bb.setAttribute('role', 'region');
        bb.setAttribute('aria-label', 'Tag the selected customers');
        paint(bb, '<span class="tags-bulk-count">0 selected</span>'
            + '<label class="tags-bulk-all"><input type="checkbox" class="tags-bulk-all-cb"> All shown</label>'
            + '<select class="filter-select tags-bulk-add" aria-label="Add a tag to the selected customers"></select>'
            + '<select class="filter-select tags-bulk-remove" aria-label="Remove a tag from the selected customers"></select>'
            + '<button type="button" class="action-btn tags-bulk-done">Done</button>'
            + '<div class="tags-bulk-status" aria-live="polite"></div>');
        bar.insertAdjacentElement('afterend', bb);
        bb.querySelector('.tags-bulk-add').addEventListener('change', (e) => {
            const v = e.target.value; e.target.value = '';
            if (v) applyBulk('add', v);
        });
        bb.querySelector('.tags-bulk-remove').addEventListener('change', (e) => {
            const v = e.target.value; e.target.value = '';
            if (v) applyBulk('remove', v);
        });
        bb.querySelector('.tags-bulk-all-cb').addEventListener('change', (e) => {
            const ids = shownIds();
            if (e.target.checked) ids.forEach((id) => selected.add(id)); else ids.forEach((id) => selected.delete(id));
            renderRows();
            renderBulkBar();
        });
        bb.querySelector('.tags-bulk-done').addEventListener('click', () => setSelectMode(false));
        window.addEventListener('resize', () => { if (selectMode) renderBulkBar(); });
    }

    // ── the modal (Manage tags / Edit tags) ──
    let modal = null;
    const CLOSE_SVG = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>';
    function ensureModal() {
        if (modal) return modal;
        modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.id = 'tagsModal';
        paint(modal, '<div class="modal-content detail-modal-content tags-modal-content">'
            + '<div class="detail-header"><h2 class="modal-title" id="tagsModalTitle">Tags</h2>'
            + `<button type="button" class="modal-close" id="tagsModalClose" aria-label="Close">${CLOSE_SVG}</button></div>`
            + '<div class="detail-body" id="tagsModalBody"></div>'
            + '<div class="detail-footer" id="tagsModalFooter"></div></div>');
        document.body.appendChild(modal);
        modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
        modal.querySelector('#tagsModalClose').addEventListener('click', closeModal);
        modal.querySelector('#tagsModalBody').addEventListener('click', onModalClick);
        modal.querySelector('#tagsModalBody').addEventListener('input', onModalInput);
        return modal;
    }
    function modalOpen() { return !!(modal && modal.classList.contains('active')); }
    function openModal() { ensureModal(); modal.classList.add('active'); }
    function closeModal() { if (modal) modal.classList.remove('active'); }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modalOpen()) { e.stopPropagation(); closeModal(); }
    }, true);
    function showModalError(msg) {
        const el = $('tagsModalError');
        if (el) el.textContent = msg || '';      // server sentences → textContent
    }
    function swatchesHtml(selColor) {
        return `<span class="tag-swatches" role="group" aria-label="Colour">${TAG_PALETTE.map((c) =>
            `<button type="button" class="tag-swatch tag-${c}${c === selColor ? ' sel' : ''}" data-color="${c}" title="${c}" aria-label="${c}" aria-pressed="${c === selColor}"></button>`).join('')}</span>`;
    }
    function paletteId(color) { return colorClass(color).slice(4); }

    // Manage: the catalogue, inline-editable, plus an add row.
    function renderManage() {
        $('tagsModalTitle').textContent = 'Manage tags';
        paint($('tagsModalFooter'), '<span></span><button type="button" class="modal-btn" id="tagsModalCloseBtn">Close</button>');
        $('tagsModalCloseBtn').addEventListener('click', closeModal);
        const rows = tags.map((t) => `
            <div class="tag-mrow${t.active ? '' : ' tag-mrow-disabled'}" data-tag-id="${escAttr(t.id)}" data-color="${paletteId(t.color)}">
                <span class="tag-chip ${colorClass(t.color)}${t.active ? '' : ' tag-disabled'} tag-preview">${esc(t.name)}</span>
                <input type="text" class="filter-input no-icon tag-name" maxlength="${NAME_MAX}" value="${escAttr(t.name)}" aria-label="Tag name">
                <input type="number" class="filter-input no-icon tag-order" min="0" max="9999" value="${escAttr(t.sort_order)}" title="Order in lists" aria-label="Order">
                ${swatchesHtml(paletteId(t.color))}
                <span class="tag-mrow-actions">
                    <button type="button" class="action-btn gdrive-btn tag-save" disabled>Save</button>
                    <button type="button" class="action-btn tag-toggle">${t.active ? 'Disable' : 'Enable'}</button>
                </span>
            </div>`).join('');
        paint($('tagsModalBody'), `
            <p class="tags-modal-hint">Tags are labels you give a customer yourself — nothing is applied automatically. Disabling a tag hides it from the pickers; customers who already carry it keep it, struck through.</p>
            <div class="tag-mrow tag-add-row" data-color="grey">
                <span class="tag-chip tag-grey tag-preview">New tag</span>
                <input type="text" class="filter-input no-icon tag-name" maxlength="${NAME_MAX}" placeholder="Tag name" aria-label="New tag name">
                ${swatchesHtml('grey')}
                <span class="tag-mrow-actions"><button type="button" class="action-btn gdrive-btn tag-add">+ Add tag</button></span>
            </div>
            ${rows || '<p class="timeline-empty">No tags exist yet — add the first one above.</p>'}
            <p class="tags-modal-error" id="tagsModalError"></p>`);
    }
    function openManage() { openModal(); renderManage(); }

    function rowOf(el) { return el.closest('.tag-mrow'); }
    function markDirty(row) {
        const save = row.querySelector('.tag-save');
        if (save) save.disabled = false;
    }
    function onModalInput(e) {
        const row = rowOf(e.target);
        if (!row) return;
        if (e.target.classList.contains('tag-name')) {
            const preview = row.querySelector('.tag-preview');
            if (preview) preview.textContent = e.target.value.trim() || (row.classList.contains('tag-add-row') ? 'New tag' : '');
        }
        markDirty(row);
    }
    async function onModalClick(e) {
        const swatch = e.target.closest('.tag-swatch');
        if (swatch) {
            const row = rowOf(swatch);
            row.dataset.color = paletteId(swatch.dataset.color);
            row.querySelectorAll('.tag-swatch').forEach((b) => {
                const on = b === swatch;
                b.classList.toggle('sel', on);
                b.setAttribute('aria-pressed', String(on));
            });
            const preview = row.querySelector('.tag-preview');
            if (preview) preview.className = `tag-chip ${colorClass(row.dataset.color)}${row.classList.contains('tag-mrow-disabled') ? ' tag-disabled' : ''} tag-preview`;
            markDirty(row);
            return;
        }
        const btn = e.target.closest('button');
        if (!btn) return;
        const row = rowOf(btn);
        showModalError('');
        if (btn.classList.contains('tag-add')) {
            const name = row.querySelector('.tag-name').value;
            btn.disabled = true;
            try {
                const r = await call('POST', '/api/customer-tags', { name, color: row.dataset.color });
                if (!r.ok) { showModalError(errText(r, 'Failed to create the tag.')); return; }
                await reload();
                renderManage();
                const input = $('tagsModalBody').querySelector('.tag-add-row .tag-name');
                if (input) input.focus();
            } catch (err) { if (err.message !== 'unauthorized') showModalError('Failed to create the tag.'); }
            finally { btn.disabled = false; }
            return;
        }
        if (btn.classList.contains('tag-save') || btn.classList.contains('tag-toggle')) {
            const id = row.dataset.tagId;
            const cur = tagById.get(id);
            if (!cur) return;
            const body = btn.classList.contains('tag-toggle')
                ? { active: !cur.active }
                : { name: row.querySelector('.tag-name').value, color: row.dataset.color, sort_order: Number(row.querySelector('.tag-order').value) };
            btn.disabled = true;
            try {
                const r = await call('PATCH', `/api/customer-tags/${encodeURIComponent(id)}`, body);
                if (!r.ok) { showModalError(errText(r, 'Failed to update the tag.')); btn.disabled = false; return; }
                await reload();
                renderManage();
            } catch (err) { if (err.message !== 'unauthorized') { showModalError('Failed to update the tag.'); btn.disabled = false; } }
        }
    }

    // Edit: one customer's set (customer page → "Edit tags").
    function customerLabel(custId) {
        const title = $('custDetailTitle');
        const open = $('customerDetailModal');
        if (title && open && open.classList.contains('active') && title.firstChild && title.firstChild.nodeType === 3) {
            const s = title.firstChild.textContent.trim();
            if (s) return s;
        }
        const tbody = $('custTableBody');
        const tr = tbody && typeof CSS !== 'undefined' && CSS.escape ? tbody.querySelector(`tr[data-customer-id="${CSS.escape(custId)}"]`) : null;
        const cell = tr && tr.querySelector('td.td-name');
        if (cell) {
            for (const n of cell.childNodes) if (n.nodeType === 3 && n.textContent.trim()) return n.textContent.trim();
        }
        return 'this customer';
    }
    function openEdit(custId) {
        if (!custId) return;
        openModal();
        $('tagsModalTitle').textContent = `Tags — ${customerLabel(custId)}`;
        const have = links.get(String(custId)) || new Set();
        const active = tags.filter((t) => t.active);
        const kept = tags.filter((t) => !t.active && have.has(t.id));
        paint($('tagsModalBody'), `
            <p class="tags-modal-hint">Tick the tags this customer should carry. Only you decide — nothing is applied automatically.</p>
            <div class="tag-pick-list">${active.length
                ? active.map((t) => `<label class="check-row"><input type="checkbox" class="tag-pick" value="${escAttr(t.id)}"${have.has(t.id) ? ' checked' : ''}> ${chipHtml(t)}</label>`).join('')
                : '<p class="timeline-empty">No tags exist yet — create one with “Manage tags” on the Customers tab.</p>'}</div>
            ${kept.length ? `<p class="tag-pick-kept">Also carries, disabled and kept as is: ${kept.map(chipHtml).join(' ')}</p>` : ''}
            <p class="tags-modal-error" id="tagsModalError"></p>`);
        paint($('tagsModalFooter'), '<button type="button" class="modal-btn" id="tagsEditCancel">Cancel</button>'
            + '<button type="button" class="action-btn gdrive-btn" id="tagsEditSave">Save</button>');
        $('tagsEditCancel').addEventListener('click', closeModal);
        const save = $('tagsEditSave');
        save.addEventListener('click', async () => {
            const ids = Array.prototype.map.call($('tagsModalBody').querySelectorAll('.tag-pick:checked'), (cb) => cb.value);
            save.disabled = true;
            try {
                const r = await call('PUT', `/api/customers/${encodeURIComponent(custId)}/tags`, { tag_ids: ids });
                if (!r.ok) { showModalError(errText(r, 'Failed to save the tags.')); save.disabled = false; return; }
                await reload();
                closeModal();
            } catch (err) { if (err.message !== 'unauthorized') { showModalError('Failed to save the tags.'); save.disabled = false; } }
        });
    }
    // The "Edit tags" button is re-rendered with its slot; one delegated listener covers every instance.
    document.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('.tags-edit-btn');
        if (b && canManage) openEdit(b.getAttribute('data-customer-id'));
    });

    // ── boot ──
    async function boot() {
        try {
            if (!(await loadMe())) return;        // not a reader of customer rows → inert
        } catch (_) { return; }                   // 401 → gotoLogin already ran
        mountObservers();
        try {
            await reload();                       // sets `loaded` only when both reads succeed
        } catch (_) { return; }
        if (!loaded) return;
        mountToolbar();
        window.__jam3ahTags.reload = () => reload();
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') reload().catch(() => { /* offline — keep the last known tags */ });
        });
        window.__jam3ahTags.ready = true;
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
