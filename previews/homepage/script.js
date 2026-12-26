(() => {
  const menu = document.querySelector('.nav-menu');
  if (menu) {
    const summary = menu.querySelector('summary');
    const desktopNav = document.querySelector('.desktop-nav');
    const mobileQuery = matchMedia('(max-width: 960px)');
    const closeMenu = restoreFocus => {
      if (!menu.open) return;
      menu.open = false;
      if (restoreFocus) summary.focus();
    };
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && menu.open) closeMenu(true);
    });
    document.addEventListener('click', event => {
      if (menu.open && !menu.contains(event.target)) closeMenu(false);
    });
    document.addEventListener('focusin', event => {
      if (menu.open && !menu.contains(event.target)) closeMenu(false);
    });
    menu.querySelectorAll('a').forEach(link => link.addEventListener('click', () => closeMenu(false)));
    mobileQuery.addEventListener('change', event => {
      if (event.matches || !menu.open) return;
      const active = document.activeElement;
      let desktopTarget = null;
      if (active && menu.contains(active) && desktopNav) {
        const href = active.getAttribute?.('href');
        if (href) {
          desktopTarget = [...desktopNav.querySelectorAll('a')].find(
            link => link.getAttribute('href') === href
          ) || null;
        }
      }
      menu.open = false;
      if (desktopTarget) desktopTarget.focus();
    });
  }

  const focusHashTarget = () => {
    const raw = location.hash.slice(1);
    if (!raw) return;
    let id = raw;
    try {
      id = decodeURIComponent(raw);
    } catch {}
    const target = document.getElementById(id);
    if (!target) return;
    const isFocusable = target.matches('a[href],button,input,select,textarea,summary,[tabindex]');
    if (!isFocusable && !target.hasAttribute('tabindex')) {
      target.setAttribute('tabindex', '-1');
      target.style.outline = 'none';
      target.addEventListener('blur', () => {
        target.removeAttribute('tabindex');
        target.style.outline = '';
      }, { once: true });
    }
    target.focus({ preventScroll: true });
  };
  window.addEventListener('hashchange', focusHashTarget);

  const show = document.getElementById('show');
  if (show) {
    const order = [2, 0, 1];
    const features = [
      {
        action: 'Try the lesson ↓',
        href: '#education',
        label: 'Education feature'
      },
      {
        action: 'Play CG Trivia ↗',
        href: 'https://cgtrivia.creativegrace.tech/',
        label: 'Build feature'
      },
      {
        action: 'Open Aerospace Command ↗',
        href: 'https://aerospace.creativegrace.tech/',
        label: 'Aerospace feature'
      }
    ];
    const action = document.getElementById('action');
    const buttons = show.querySelector('.slide-buttons');
    const status = document.getElementById('slide-status');
    const playButton = buttons.querySelector('[data-slide="play"]');
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let active = Number(show.dataset.active || 2);
    let timer = 0;

    const render = () => {
      show.dataset.active = String(active);
      const feature = features[active];
      action.textContent = feature.action;
      action.href = feature.href;
      status.textContent = feature.label;
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = 0;
      playButton.setAttribute('aria-pressed', 'false');
      playButton.setAttribute('aria-label', 'Play slideshow');
    };
    const move = direction => {
      const position = order.indexOf(active);
      active = order[(position + direction + order.length) % order.length];
      render();
    };
    const syncReducedMotion = () => {
      playButton.hidden = reducedMotion.matches;
      if (reducedMotion.matches) stop();
    };

    buttons.hidden = false;
    syncReducedMotion();
    reducedMotion.addEventListener('change', syncReducedMotion);
    buttons.querySelector('[data-slide="previous"]').addEventListener('click', () => {
      stop();
      move(-1);
    });
    buttons.querySelector('[data-slide="next"]').addEventListener('click', () => {
      stop();
      move(1);
    });
    playButton.addEventListener('click', () => {
      if (timer) {
        stop();
        return;
      }
      if (reducedMotion.matches) return;
      playButton.setAttribute('aria-pressed', 'true');
      playButton.setAttribute('aria-label', 'Pause slideshow');
      timer = setInterval(() => move(1), 7000);
    });
    show.addEventListener('focusin', event => {
      if (event.target !== playButton) stop();
    });
    show.addEventListener('focusout', event => {
      if (!event.relatedTarget || !show.contains(event.relatedTarget)) stop();
    });
    show.querySelectorAll('h1 a, #action').forEach(link => link.addEventListener('click', stop));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stop();
    });
    render();
  }

  const studio = document.getElementById('studios');
  const toggle = document.getElementById('studio-toggle');
  if (studio && toggle) {
    const study = studio.querySelector('.studio-study');
    toggle.hidden = false;
    toggle.addEventListener('click', () => {
      const showingStudy = studio.dataset.mode !== 'study';
      studio.dataset.mode = showingStudy ? 'study' : 'render';
      study.hidden = !showingStudy;
      toggle.setAttribute('aria-pressed', String(showingStudy));
      toggle.textContent = showingStudy ? 'Show render' : 'Show light study';
    });
  }
})();
