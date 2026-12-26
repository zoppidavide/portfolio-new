(function () {
    // "Introducing the change": push notification -> tutorial -> Home, in one phone.
    // Drives the prototype frame's light/dark switch (frame + prototype only, not the whole page).
    var frame = document.getElementById('tutorial-frame');
    if (!frame) return;

    var sw = frame.querySelector('.proto-switch');
    var iframe = frame.querySelector('.proto-iframe');
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    var visible = false;

    function post(message) {
        try { iframe.contentWindow.postMessage(message, '*'); } catch (e) {}
    }

    function apply() {
        frame.setAttribute('data-theme', dark ? 'dark' : 'light');
        sw.setAttribute('aria-checked', String(dark));
        sw.setAttribute('aria-label', dark ? 'Switch the prototype to light mode' : 'Switch the prototype to dark mode');
        post({ type: 'home-tutorial-theme', theme: dark ? 'dark' : 'light' });
    }

    iframe.src = 'home-tutorial-prototype.html?embed=1&cursor=touch' + (dark ? '&theme=dark' : '');
    iframe.addEventListener('load', function () {
        apply();
        post({ type: 'home-tutorial-visible', visible: visible });
    });
    sw.addEventListener('click', function () { dark = !dark; apply(); });
    apply();

    // Animations pause when the prototype is scrolled out of view
    new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        post({ type: 'home-tutorial-visible', visible: visible });
    }, { threshold: 0.2 }).observe(frame);
})();
