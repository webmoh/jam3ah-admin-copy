// ═══════════════════════════════════════════
// Jam3ah – Charts (Run 10, the Dashboard)
// ═══════════════════════════════════════════
//
// window.Charts — dependency-free chart builders (no library, no CDN: house rule).
// PURE string builders: no DOM queries, no fetches, no listeners — every function
// takes data + options and returns an HTML/SVG string, so the whole file is
// unit-testable in isolation (plan §6.2).
//
// RTL / Arabic / XSS safety (plan D8, BINDING): student/teacher/customer NAMES
// render ONLY inside HTML elements (escaped; bidi-isolated by the .dash-bar-label
// class) — NEVER inside SVG <text>. In fact NO builder here emits SVG <text> at
// all: every label — axis ticks, direct labels, legends — is HTML, which
// sidesteps SVG bidi entirely and keeps text crisp at every width. The only SVG
// is the line chart's 2px path (vector-effect keeps the stroke true under
// responsive scaling) and the fixed-size sparkline. Everything that lands in
// markup goes through esc(), so a hostile label can never break out of an
// attribute or a title.
//
// Theming: colors come from admin.css custom properties (--chart-1/2/3,
// --chart-deemph, --chart-grid). The palette behind those tokens was VALIDATED
// with the dataviz six-checks script against the panel's real card surface
// (#0E1224 — the card wash over the page): ALL CHECKS PASS (worst adjacent CVD
// ΔE 9.4, normal-vision ΔE 26.0, contrast ≥ 3:1) — values documented in admin.css.
//
// Mark specs (dataviz skill): columns ≤ 24px thick, 4px-rounded DATA END and a
// square baseline, a 2px surface gap between touching marks; 2px lines with
// round joins; ≥ 8px markers ringed in the surface color; hairline solid
// gridlines; a legend whenever ≥ 2 series (none for one — the card title names
// it); selective direct labels (the extreme / the endpoint, never every point);
// native title tooltips on every mark so no value is hover-gated (each chart's
// numbers are also on its card in text).

(function () {
    'use strict';

    // Pure-string escaping (no DOM — this file must stay DOM-free).
    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    const COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)'];

    function fmtDefault(v) {
        const n = Number(v);
        if (isNaN(n)) return '0';
        return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
    }

    // "Clean numbers" for the y axis: 1/2/2.5/5 × 10^k at or above the data max.
    function niceMax(max) {
        if (!(max > 0)) return 1;
        const pow = Math.pow(10, Math.floor(Math.log10(max)));
        for (const m of [1, 2, 2.5, 5, 10]) { if (m * pow >= max) return m * pow; }
        return 10 * pow;
    }

    function emptyBlock(text) {
        return `<div class="chart-empty">${esc(text || 'No data in this range')}</div>`;
    }

    // Legend: only for ≥ 2 series (a single series is named by the card title).
    function legendHtml(series) {
        if (!series || series.length < 2) return '';
        return '<div class="chart-legend">' + series.map((s, i) =>
            `<span class="chart-key"><i style="background:${esc(s.color || COLORS[i % COLORS.length])}"></i>${esc(s.label)}</span>`
        ).join('') + '</div>';
    }

    // y gutter (top / middle / bottom tick values) + the 3 hairline gridlines.
    function yAxisHtml(max, fmt) {
        return `<div class="chart-y"><span>${esc(fmt(max))}</span><span>${esc(fmt(max / 2))}</span><span>${esc(fmt(0))}</span></div>`;
    }
    const GRID_LINES = '<i class="chart-grid-line" style="top:0"></i><i class="chart-grid-line" style="top:50%"></i><i class="chart-grid-line" style="bottom:0"></i>';

    // Label every k-th bucket so labels never collide (≈ 52px per label on the
    // ~420px plot a dashboard card gives us — width-independent heuristic).
    function labelStepFor(n) { return Math.max(1, Math.ceil(n / 8)); }

    const round1 = v => Math.round(v * 10) / 10;

    // ── Grouped column chart (pure HTML flex columns) ────────────────────
    // buckets: [{ label, values: [n, …], extra? }]  (labels: Latin-only, caller-built)
    // opts:    { series: [{label, color?}], height?, valueFmt?, emptyText? }
    function columns(buckets, opts) {
        opts = opts || {};
        const series = opts.series && opts.series.length ? opts.series : [{ label: '' }];
        const rows = Array.isArray(buckets) ? buckets : [];
        const fmt = opts.valueFmt || fmtDefault;
        const anyValue = rows.some(b => (b.values || []).some(v => Number(v) > 0));
        if (!rows.length || !anyValue) return emptyBlock(opts.emptyText);

        const height = opts.height || 150;
        const max = niceMax(Math.max(...rows.map(b => Math.max(...(b.values || [0]).map(v => Number(v) || 0)))));
        const nS = series.length;
        const step = labelStepFor(rows.length);

        // Direct label: ONE mark only — the first occurrence of the extreme
        // (selective labeling; a run of equal maxima must not flood the chart),
        // and only when the column leaves headroom for the text.
        let peak = -1, peakIdx = -1;
        rows.forEach((b, i) => { const v = Number((b.values || [])[0]) || 0; if (v > peak) { peak = v; peakIdx = i; } });
        if (peak / max > 0.86) peakIdx = -1; // no headroom — the y axis already carries it

        let cols = '';
        let xlab = '';
        rows.forEach((b, bi) => {
            let group = '';
            (b.values || []).slice(0, nS).forEach((v, si) => {
                const val = Number(v) || 0;
                const pct = round1((val / max) * 100);
                const color = series[si].color || COLORS[si % COLORS.length];
                const tip = `${b.label}${series[si].label ? ' · ' + series[si].label : ''}: ${fmt(val)}${b.extra ? ' — ' + b.extra : ''}`;
                const lab = (si === 0 && nS === 1 && bi === peakIdx && val > 0)
                    ? `<span class="chart-peak">${esc(fmt(val))}</span>` : '';
                group += `<span class="chart-col" style="height:${val > 0 ? Math.max(pct, 1.5) : 0}%;background:${esc(color)}" title="${esc(tip)}">${lab}</span>`;
            });
            cols += `<div class="chart-col-group" style="height:100%">${group}</div>`;
            xlab += `<span class="chart-x-slot">${bi % step === 0 ? esc(b.label) : ''}</span>`;
        });

        return legendHtml(series)
            + '<div class="chart-wrap">'
            + yAxisHtml(max, fmt)
            + `<div class="chart-plot chart-cols" style="height:${height}px">${GRID_LINES}${cols}</div>`
            + `<div class="chart-x">${xlab}</div>`
            + '</div>';
    }

    // ── Line chart (SVG path + HTML dots/labels) ─────────────────────────
    // points: [{ label, value|null, title? }] — null breaks the line.
    // opts:   { color?, height?, yMin?, yMax?, valueFmt?, emptyText? }
    function line(points, opts) {
        opts = opts || {};
        const rows = Array.isArray(points) ? points : [];
        const has = rows.some(p => p.value != null);
        if (!rows.length || !has) return emptyBlock(opts.emptyText);
        const fmt = opts.valueFmt || fmtDefault;
        const color = opts.color || COLORS[0];
        const height = opts.height || 140;

        const yMin = opts.yMin != null ? opts.yMin : 0;
        const yMax = opts.yMax != null ? opts.yMax
            : niceMax(Math.max(...rows.filter(p => p.value != null).map(p => Number(p.value))));
        const span = (yMax - yMin) || 1;
        const px = i => rows.length === 1 ? 50 : (i / (rows.length - 1)) * 100;
        const py = v => (1 - (Number(v) - yMin) / span) * 100;

        // The 2px stroke lives in a stretched SVG; vector-effect keeps it 2px.
        let d = '', pen = false;
        rows.forEach((p, i) => {
            if (p.value == null) { pen = false; return; }
            d += `${pen ? 'L' : 'M'}${round1(px(i))},${round1(py(p.value))} `;
            pen = true;
        });
        const svg = `<svg class="chart-line-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">`
            + `<path d="${d.trim()}" fill="none" stroke="${esc(color)}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`
            + '</svg>';

        // Markers (8px + 2px surface ring, CSS) and labels are HTML at % positions.
        let dots = '';
        let lastIdx = -1;
        rows.forEach((p, i) => { if (p.value != null) lastIdx = i; });
        rows.forEach((p, i) => {
            if (p.value == null) return;
            const tip = `${p.label}: ${fmt(p.value)}${p.title ? ' — ' + p.title : ''}`;
            dots += `<i class="chart-dot" style="left:${round1(px(i))}%;top:${round1(py(p.value))}%;background:${esc(color)}" title="${esc(tip)}"></i>`;
            if (i === lastIdx) {
                dots += `<span class="chart-dot-label" style="left:${round1(px(i))}%;top:${round1(py(p.value))}%">${esc(fmt(p.value))}</span>`;
            }
        });

        // X labels at the points' true positions (edges clamped inward). Sparser
        // than the column chart's — absolute labels near the left edge collide
        // sooner than flex-centered slots do.
        const step = Math.max(1, Math.ceil(rows.length / 6));
        let xlab = '';
        rows.forEach((p, i) => {
            if (i % step !== 0) return;
            const pos = i === 0 ? 'left:0;transform:none;text-align:left'
                : (i >= rows.length - 1 ? 'right:0;left:auto;transform:none;text-align:right'
                    : `left:${round1(px(i))}%`);
            xlab += `<span class="chart-x-abs" style="${pos}">${esc(p.label)}</span>`;
        });

        return '<div class="chart-wrap">'
            + yAxisHtml(yMax, fmt)
            + `<div class="chart-plot" style="height:${height}px">${GRID_LINES}${svg}${dots}</div>`
            + `<div class="chart-x chart-x-rel">${xlab}</div>`
            + '</div>';
    }

    // ── Horizontal bar list (HTML — extends the shipped su-bar-* pattern) ─
    // The one chart form that carries NAMES, which is exactly why it is HTML:
    // labels are escaped and bidi-isolated by .dash-bar-label (D8).
    // rows: [{ label, value, display?, title?, cls? }]
    // opts: { color?, valueFmt?, max?, emptyText? }
    function bars(rows, opts) {
        opts = opts || {};
        const list = Array.isArray(rows) ? rows : [];
        if (!list.length) return emptyBlock(opts.emptyText);
        const fmt = opts.valueFmt || fmtDefault;
        const max = opts.max != null ? opts.max : Math.max(...list.map(r => Number(r.value) || 0));
        let html = '<div class="dash-bars">';
        list.forEach(r => {
            const v = Number(r.value) || 0;
            const pct = max > 0 ? Math.max(v > 0 ? 2 : 0, Math.round((v / max) * 100)) : 0;
            html += `<div class="dash-bar-row${r.cls ? ' ' + esc(r.cls) : ''}"${r.title ? ` title="${esc(r.title)}"` : ''}>`
                + `<span class="dash-bar-label">${esc(r.label)}</span>`
                + `<span class="dash-bar-track"><span class="dash-bar-fill" style="width:${pct}%;${r.color || opts.color ? `background:${esc(r.color || opts.color)};` : ''}"></span></span>`
                + `<span class="dash-bar-value">${esc(r.display != null ? r.display : fmt(v))}</span>`
                + '</div>';
        });
        return html + '</div>';
    }

    // ── Sparkline (KPI cards; fixed-size SVG, no text) ───────────────────
    // De-emphasis stroke with the CURRENT (last) period marked in the accent —
    // the stat-tile contract. points: plain numbers. Returns '' when there is
    // nothing worth drawing (the card's value already says 0).
    function spark(points) {
        const vals = (Array.isArray(points) ? points : []).map(Number).filter(v => !isNaN(v));
        if (vals.length < 2 || !vals.some(v => v !== 0)) return '';
        const W = 96, H = 26, pad = 3;
        const max = Math.max(...vals), min = Math.min(...vals);
        const span = (max - min) || 1;
        const px = i => pad + (W - 2 * pad) * (i / (vals.length - 1));
        const py = v => pad + (H - 2 * pad) * (1 - (v - min) / span);
        const pts = vals.map((v, i) => `${round1(px(i))},${round1(py(v))}`).join(' ');
        const li = vals.length - 1;
        return `<svg class="dash-spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`
            + `<polyline points="${pts}" fill="none" stroke="var(--chart-deemph)" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>`
            + `<circle cx="${round1(px(li))}" cy="${round1(py(vals[li]))}" r="2.5" fill="${COLORS[0]}"/>`
            + '</svg>';
    }

    window.Charts = { columns, line, bars, spark };
})();
