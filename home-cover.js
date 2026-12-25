(function () {
    // Home case study cover: a dotLottie that plays only while the project card is hovered
    // (or keyboard-focused) and switches to its "dark" theme together with the site.
    var PLAYER = 'https://cdn.jsdelivr.net/npm/@lottiefiles/dotlottie-web@0.84.0/+esm';

    var stage = document.querySelector('[data-home-cover]');
    if (!stage) return;
    var card = stage.closest('.project-content');
    var canvas = stage.querySelector('canvas');
    var root = document.documentElement;
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    var player = null;
    var ready = false;
    var hovering = false;
    var focused = false;

    // If the player or the file can't load, show the static image instead
    function fail() { stage.classList.add('is-failed'); }

    function sync() {
        if (!ready) return;
        if ((hovering || focused) && !reduced.matches) player.play();
        else player.pause();
    }

    function theme() {
        if (!ready) return;
        if (root.getAttribute('data-theme') === 'dark') player.setTheme('dark');
        else player.resetTheme();
    }

    card.addEventListener('pointerenter', function (e) {
        if (e.pointerType === 'touch') return;
        hovering = true;
        sync();
    });
    card.addEventListener('pointerleave', function () { hovering = false; sync(); });
    card.addEventListener('focus', function () { focused = card.matches(':focus-visible'); sync(); });
    card.addEventListener('blur', function () { focused = false; sync(); });

    new MutationObserver(theme).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

    if (!window.HOME_COVER_LOTTIE) return fail();

    import(PLAYER).then(function (lib) {
        var bytes = Uint8Array.from(atob(window.HOME_COVER_LOTTIE), function (c) { return c.charCodeAt(0); });
        player = new lib.DotLottie({
            canvas: canvas,
            data: bytes.buffer,
            autoplay: false,
            loop: true,
            layout: { fit: 'contain', align: [0.5, 0] },
            renderConfig: { autoResize: true }
        });
        player.addEventListener('load', function () {
            ready = true;
            theme();
            player.setFrame(0);
            sync();
        });
        player.addEventListener('loadError', fail);
    }).catch(fail);
})();
