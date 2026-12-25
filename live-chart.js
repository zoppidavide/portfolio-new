/* Live charts for project.html, in the spirit of benji.org/liveline.
   Usage: <div class="live-chart" data-chart="cards"></div> + an entry in CHARTS below.
   The line streams in point by point when it scrolls into view, the Y axis eases to fit,
   the last point pulses, and hovering (or dragging on touch) scrubs through the values.
   No dependencies. With "reduce motion" on, the finished chart is drawn straight away. */
(function () {
    // Shapes only: the series are re-scaled indexes, so no real figure ships with the page.
    // Each chart shows the trend and a one-line takeaway ("note"); no values, no Y axis labels.
    var CHARTS = {
        cards: {
            x: [0, 1, 2, 3, 4, 5, 7, 10, 13, 15, 18, 20],
            series: [
                { name: 'Old Home', tone: 'muted', y: [25, 33, 37, 41, 44, 47, 52, 57, 62, 66, 75, 79] },
                { name: 'New Home', tone: 'accent', y: [36, 47, 52, 57, 61, 65, 70, 78, 83, 88, 95, 100] }
            ],
            min: 0, max: 112, step: 25, ticks: [0, 5, 10, 15, 20],
            note: '+15.8% overall',
            label: function (x) { return 'Day ' + x; }
        },
        transactions: {
            x: [0, 5, 10, 15, 20],
            series: [
                { name: 'Old Home', tone: 'muted', wide: true, y: [9, 27, 48, 72, 100] },
                { name: 'New Home', tone: 'accent', y: [9, 27, 48, 72, 100] }
            ],
            min: 0, max: 112, step: 25, ticks: [0, 5, 10, 15, 20],
            note: 'No significant difference',
            label: function (x) { return 'Day ' + x; }
        },
        nps: {
            x: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
            names: ['7 Sep', '14 Sep', '21 Sep', '28 Sep', '5 Oct', '12 Oct', '19 Oct', '26 Oct', '2 Nov', '9 Nov', '16 Nov', '23 Nov', '30 Nov', '7 Dec', '14 Dec'],
            series: [
                { name: 'NPS', tone: 'accent', y: [57, 64, 58, 66, 52, 51, 59, 67, 47, 57, 54, 64, 78, 60, 55] }
            ],
            min: 0, max: 100, step: 25, ticks: [0, 4, 8, 12],
            marks: [{ x: 9, text: 'Test starts' }, { x: 12.43, text: 'Live' }],
            note: 'Stable',
            label: function (x) { return 'Week of ' + CHARTS.nps.names[x]; },
            tick: function (x) { return CHARTS.nps.names[x]; }
        }
    };

    var STREAM_MS = 4200;
    var LERP = 0.08;
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Monotone cubic interpolation: smooth, and never overshoots the real points
    function tangents(x, y) {
        var n = x.length, d = [], m = [], i;
        for (i = 0; i < n - 1; i++) d[i] = (y[i + 1] - y[i]) / (x[i + 1] - x[i]);
        m[0] = d[0]; m[n - 1] = d[n - 2];
        for (i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
        for (i = 0; i < n - 1; i++) {
            if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
            var a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
            if (s > 9) { var t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
        }
        return m;
    }

    function valueAt(x, y, m, q) {
        var n = x.length, i = 0;
        if (q <= x[0]) return y[0];
        if (q >= x[n - 1]) return y[n - 1];
        while (q > x[i + 1]) i++;
        var h = x[i + 1] - x[i], t = (q - x[i]) / h, t2 = t * t, t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h * m[i + 1];
    }

    function mount(root) {
        var cfg = CHARTS[root.getAttribute('data-chart')];
        if (!cfg) return;
        var x0 = cfg.x[0], x1 = cfg.x[cfg.x.length - 1];
        cfg.series.forEach(function (s) { s.m = tangents(cfg.x, s.y); });

        var head = document.createElement('div');
        head.className = 'live-head';
        var when = document.createElement('span');
        when.className = 'live-when';
        var legend = document.createElement('div');
        legend.className = 'live-legend';
        cfg.series.forEach(function (s) {
            var item = document.createElement('span');
            item.className = 'live-item is-' + s.tone;
            item.innerHTML = '<i></i><span></span>';
            item.children[1].textContent = s.name;
            legend.appendChild(item);
        });
        head.appendChild(legend);
        head.appendChild(when);
        var canvas = document.createElement('canvas');
        canvas.setAttribute('aria-hidden', 'true');
        root.appendChild(head);
        root.appendChild(canvas);
        var ctx = canvas.getContext('2d');

        var W = 0, H = 0, pad = { t: 18, r: 14, b: 26, l: 8 };
        var progress = reduced ? 1 : 0, started = null, running = false, visible = false;
        var hover = null, hoverMix = 0, scrubX = x1;
        var top = reduced ? cfg.max : null;
        var colors = {};

        function readColors() {
            var cs = getComputedStyle(root);
            ['accent', 'muted', 'grid', 'label', 'bg', 'ink'].forEach(function (k) {
                colors[k] = cs.getPropertyValue('--live-' + k).trim();
            });
        }

        function size() {
            var r = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 3);
            W = r.width; H = r.height;
            canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        function px(x) { return pad.l + (x - x0) / (x1 - x0) * (W - pad.l - pad.r); }
        function py(v) { return H - pad.b - (v - cfg.min) / (top - cfg.min) * (H - pad.t - pad.b); }

        function trace(s, end) {
            ctx.beginPath();
            var steps = Math.max(2, Math.ceil((px(end) - px(x0)) / 2));
            for (var i = 0; i <= steps; i++) {
                var q = x0 + (end - x0) * i / steps, v = valueAt(cfg.x, s.y, s.m, q);
                if (i) ctx.lineTo(px(q), py(v)); else ctx.moveTo(px(q), py(v));
            }
        }

        function nearest(q, limit) {
            var best = 0;
            cfg.x.forEach(function (x, i) { if (x <= limit + 0.001 && Math.abs(x - q) < Math.abs(cfg.x[best] - q)) best = i; });
            return best;
        }

        function draw(now) {
            var eased = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;
            var end = x0 + (x1 - x0) * eased;
            var peak = Math.max.apply(null, cfg.series.map(function (s) { return valueAt(cfg.x, s.y, s.m, end); }));
            var goal = progress >= 1 ? cfg.max : Math.min(cfg.max, cfg.min + Math.max((peak - cfg.min) * 1.35, (cfg.max - cfg.min) * 0.3));
            if (top === null) top = goal;
            top += (goal - top) * (reduced ? 1 : LERP);
            if (top < peak * 1.02) top = peak * 1.02;

            ctx.clearRect(0, 0, W, H);
            ctx.font = '11px Inter, sans-serif';
            ctx.textBaseline = 'middle';

            // grid
            for (var v = cfg.min; v <= top + 0.0001; v += cfg.step) {
                var y = py(v);
                ctx.globalAlpha = 1;
                ctx.strokeStyle = colors.grid; ctx.lineWidth = 1;
                ctx.setLineDash(v === cfg.min ? [] : [2, 4]);
                ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(W - pad.r, y); ctx.stroke();
                ctx.setLineDash([]);
            }
            // x labels
            cfg.ticks.forEach(function (t, i) {
                ctx.fillStyle = colors.label;
                ctx.textAlign = i === 0 ? 'left' : (t === x1 ? 'right' : 'center');
                ctx.fillText(cfg.tick ? cfg.tick(t) : cfg.label(t), px(t), H - 9);
            });
            // event markers
            (cfg.marks || []).forEach(function (mk, i) {
                var a = Math.max(0, Math.min(1, (end - mk.x) * 2));
                if (!a) return;
                ctx.globalAlpha = a;
                ctx.strokeStyle = colors.label; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
                ctx.beginPath(); ctx.moveTo(px(mk.x), pad.t + 6); ctx.lineTo(px(mk.x), H - pad.b); ctx.stroke();
                ctx.setLineDash([]);
                ctx.fillStyle = colors.label; ctx.textAlign = i ? 'left' : 'right';
                ctx.fillText(mk.text, px(mk.x) + (i ? 5 : -5), pad.t + 10);
                ctx.globalAlpha = 1;
            });

            hoverMix += ((hover === null ? 0 : 1) - hoverMix) * (reduced ? 1 : 0.18);
            var idx = hover === null ? null : nearest(hover, end);
            if (idx !== null) scrubX += (cfg.x[idx] - scrubX) * (reduced ? 1 : 0.35);

            // lines
            cfg.series.forEach(function (s) {
                var c = colors[s.tone];
                if (s.tone === 'accent') {
                    trace(s, end);
                    ctx.lineTo(px(end), H - pad.b); ctx.lineTo(px(x0), H - pad.b); ctx.closePath();
                    var g = ctx.createLinearGradient(0, pad.t, 0, H - pad.b);
                    g.addColorStop(0, c); g.addColorStop(1, 'transparent');
                    ctx.globalAlpha = 0.12; ctx.fillStyle = g; ctx.fill(); ctx.globalAlpha = 1;
                }
                trace(s, end);
                ctx.strokeStyle = c; ctx.lineWidth = s.wide ? 7 : 2; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
                ctx.stroke();
            });

            // fade everything after the scrub line
            if (hoverMix > 0.01) {
                ctx.globalAlpha = 0.6 * hoverMix; ctx.fillStyle = colors.bg;
                ctx.fillRect(px(scrubX), pad.t, W - pad.r - px(scrubX) + 12, H - pad.t - pad.b - 1);
                ctx.globalAlpha = hoverMix; ctx.strokeStyle = colors.label; ctx.lineWidth = 1;
                ctx.beginPath(); ctx.moveTo(px(scrubX), pad.t); ctx.lineTo(px(scrubX), H - pad.b); ctx.stroke();
                ctx.globalAlpha = 1;
            }

            // dots
            var at = hoverMix > 0.5 ? scrubX : end;
            cfg.series.forEach(function (s) {
                var cx = px(at), cy = py(valueAt(cfg.x, s.y, s.m, at)), c = colors[s.tone];
                if (s.tone === 'accent' && !reduced && hoverMix < 0.5) {
                    var p = (now % 1600) / 1600;
                    ctx.globalAlpha = 0.35 * (1 - p); ctx.fillStyle = c;
                    ctx.beginPath(); ctx.arc(cx, cy, 4 + p * 11, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
                }
                ctx.fillStyle = colors.bg; ctx.beginPath(); ctx.arc(cx, cy, s.wide ? 7 : 6, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = c; ctx.beginPath(); ctx.arc(cx, cy, s.wide ? 5.5 : 4, 0, Math.PI * 2); ctx.fill();
            });

            // header: the takeaway, or the day being scrubbed
            var text = idx === null ? cfg.note : cfg.label(cfg.x[idx]);
            if (when.textContent !== text) when.textContent = text;
        }

        function frame(now) {
            if (!visible) { running = false; return; }
            if (progress < 1) {
                if (started === null) started = now;
                progress = Math.min(1, (now - started) / STREAM_MS);
            }
            draw(now);
            requestAnimationFrame(frame);
        }

        function wake() { if (!running && visible) { running = true; requestAnimationFrame(frame); } }

        readColors(); size(); draw(0);

        new IntersectionObserver(function (e) {
            visible = e[0].isIntersecting;
            if (reduced) { if (visible) draw(0); return; }
            wake();
        }, { threshold: 0.35 }).observe(canvas);

        function point(e) {
            var r = canvas.getBoundingClientRect();
            hover = x0 + (e.clientX - r.left - pad.l) / (W - pad.l - pad.r) * (x1 - x0);
            if (reduced) draw(0);
        }
        canvas.addEventListener('pointermove', point);
        canvas.addEventListener('pointerdown', point);
        ['pointerleave', 'pointercancel'].forEach(function (n) {
            canvas.addEventListener(n, function () { hover = null; if (reduced) draw(0); });
        });
        if (window.ResizeObserver) new ResizeObserver(function () { size(); draw(performance.now()); }).observe(canvas);
        new MutationObserver(function () { readColors(); draw(performance.now()); })
            .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }

    Array.prototype.forEach.call(document.querySelectorAll('.live-chart'), mount);
})();
