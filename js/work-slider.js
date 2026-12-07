/* Our Work slider: auto-advances every 5 seconds, with manual controls. */
(function () {
    var slider = document.getElementById('workSlider');
    if (!slider) return;

    var track = slider.querySelector('.work-track');
    var slides = Array.prototype.slice.call(slider.querySelectorAll('.work-slide'));
    var dotsWrap = slider.querySelector('.work-dots');
    var counter = slider.querySelector('.work-counter');
    var bar = slider.querySelector('.work-progress-bar');
    var toggleBtn = slider.querySelector('.work-toggle');
    var prevBtn = slider.querySelector('.work-prev');
    var nextBtn = slider.querySelector('.work-next');
    var total = slides.length;
    var current = 0;
    var playing = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var hoverPaused = false;
    var PAUSE_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="8" y1="5" x2="8" y2="19"/><line x1="16" y1="5" x2="16" y2="19"/></svg>';
    var PLAY_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="7 4 19 12 7 20 7 4" fill="currentColor"/></svg>';

    var dots = slides.map(function (_, i) {
        var d = document.createElement('button');
        d.type = 'button';
        d.className = 'work-dot';
        d.setAttribute('aria-label', 'Go to slide ' + (i + 1));
        d.addEventListener('click', function () { goTo(i); });
        dotsWrap.appendChild(d);
        return d;
    });

    function restartBar() {
        bar.classList.remove('run');
        void bar.offsetWidth; // restart the animation
        if (playing) bar.classList.add('run');
    }

    function render() {
        track.style.transform = 'translateX(' + (-100 * current) + '%)';
        slides.forEach(function (s, i) {
            s.setAttribute('aria-hidden', i === current ? 'false' : 'true');
            s.setAttribute('aria-label', (i + 1) + ' of ' + total);
        });
        dots.forEach(function (d, i) {
            d.classList.toggle('active', i === current);
            if (i === current) d.setAttribute('aria-current', 'true');
            else d.removeAttribute('aria-current');
        });
        counter.textContent = (current + 1) + ' / ' + total;
        restartBar();
    }

    function goTo(i) {
        current = (i + total) % total;
        render();
    }

    function setPlaying(state) {
        playing = state;
        toggleBtn.innerHTML = playing ? PAUSE_ICON : PLAY_ICON;
        toggleBtn.setAttribute('aria-label', playing ? 'Pause slideshow' : 'Play slideshow');
        slider.classList.toggle('is-paused', !playing || hoverPaused);
        restartBar();
    }

    // The progress bar runs for 5 seconds; when it finishes, go to the next slide.
    bar.addEventListener('animationend', function () { goTo(current + 1); });

    prevBtn.addEventListener('click', function () { goTo(current - 1); });
    nextBtn.addEventListener('click', function () { goTo(current + 1); });
    toggleBtn.addEventListener('click', function () { setPlaying(!playing); });

    // Pause while the mouse is over the slider (only on devices that have a real hover).
    function setHover(state) {
        hoverPaused = state;
        slider.classList.toggle('is-paused', !playing || hoverPaused);
    }
    if (window.matchMedia('(hover: hover)').matches) {
        slider.addEventListener('mouseenter', function () { setHover(true); });
        slider.addEventListener('mouseleave', function () { setHover(false); });
    }

    // Pause when the browser tab is hidden.
    document.addEventListener('visibilitychange', function () {
        if (document.hidden) slider.classList.add('is-paused');
        else slider.classList.toggle('is-paused', !playing || hoverPaused);
    });

    // Keyboard arrows.
    slider.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowLeft') goTo(current - 1);
        if (e.key === 'ArrowRight') goTo(current + 1);
    });

    // Touch swipe.
    var startX = null;
    slider.addEventListener('touchstart', function (e) { startX = e.touches[0].clientX; }, { passive: true });
    slider.addEventListener('touchend', function (e) {
        if (startX === null) return;
        var dx = e.changedTouches[0].clientX - startX;
        if (Math.abs(dx) > 50) goTo(current + (dx < 0 ? 1 : -1));
        startX = null;
    });

    setPlaying(playing);
    render();
})();
