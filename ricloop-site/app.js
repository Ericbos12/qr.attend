(() => {
  // 1. Products dropdown in floating pill navbar
  const dropdownWrap = document.getElementById('products-dropdown');
  const dropdownBtn = document.getElementById('products-dropdown-btn');
  if (dropdownWrap && dropdownBtn) {
    dropdownBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = dropdownWrap.classList.toggle('is-open');
      dropdownBtn.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('click', (e) => {
      if (!dropdownWrap.contains(e.target)) {
        dropdownWrap.classList.remove('is-open');
        dropdownBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // 2. Mobile menu drawer
  const mobileBtn = document.getElementById('mobile-menu-btn');
  const mobilePanel = document.getElementById('mobile-menu-panel');
  if (mobileBtn && mobilePanel) {
    mobileBtn.addEventListener('click', () => {
      const open = mobilePanel.classList.toggle('is-open');
      mobileBtn.setAttribute('aria-expanded', String(open));
    });
    mobilePanel.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        mobilePanel.classList.remove('is-open');
        mobileBtn.setAttribute('aria-expanded', 'false');
      });
    });
  }

  // 3. Semi-circular SVG segmented tick gauges
  function renderTickGauge(svgEl, percent) {
    if (!svgEl) return;
    const totalTicks = 28;
    const filledTicks = Math.round((Math.max(0, Math.min(100, percent)) / 100) * totalTicks);
    const cx = 90;
    const cy = 90;
    const rInner = 64;
    const rOuter = 78;

    let markup = '';
    for (let i = 0; i < totalTicks; i++) {
      const angle = Math.PI + (i / (totalTicks - 1)) * Math.PI;
      const x1 = (cx + Math.cos(angle) * rInner).toFixed(2);
      const y1 = (cy + Math.sin(angle) * rInner).toFixed(2);
      const x2 = (cx + Math.cos(angle) * rOuter).toFixed(2);
      const y2 = (cy + Math.sin(angle) * rOuter).toFixed(2);
      const color = i < filledTicks ? '#059669' : '#e5e5e5';
      markup += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="3.2" stroke-linecap="round" />`;
    }
    svgEl.innerHTML = markup;
  }

  const gaugeLeft = document.getElementById('gauge-left');
  const gaugeRight = document.getElementById('gauge-right');

  const GAUGE_STATES = {
    left: {
      present: { kpi: '2,480', delta: '+18% verified', period: 'this week', pct: 96, sub: 'on-time rate' },
      sessions: { kpi: '64', delta: '100% exported', period: 'this month', pct: 88, sub: 'avg attendance' },
    },
    right: {
      security: { kpi: '0', delta: 'proxy check-ins', period: 'live QR', pct: 99, sub: 'QR verified' },
      speed: { kpi: '3.4s', delta: 'avg phone scan', period: 'no app needed', pct: 94, sub: 'check-in speed' },
    },
  };

  renderTickGauge(gaugeLeft, GAUGE_STATES.left.present.pct);
  renderTickGauge(gaugeRight, GAUGE_STATES.right.security.pct);

  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const side = btn.dataset.gauge;
      const mode = btn.dataset.mode;
      const data = GAUGE_STATES[side]?.[mode];
      if (!data) return;

      btn.parentElement.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');

      const kpiEl = document.getElementById(`${side}-kpi`);
      const deltaEl = document.getElementById(`${side}-delta`);
      const periodEl = document.getElementById(`${side}-period`);
      const pctEl = document.getElementById(`${side}-pct`);
      const subEl = document.getElementById(`${side}-sub`);

      if (kpiEl) kpiEl.textContent = data.kpi;
      if (deltaEl) deltaEl.textContent = data.delta;
      if (periodEl) periodEl.textContent = data.period;
      if (pctEl) pctEl.textContent = `${data.pct}%`;
      if (subEl) subEl.textContent = data.sub;

      renderTickGauge(side === 'left' ? gaugeLeft : gaugeRight, data.pct);
    });
  });

  // 4. Center Hero Mini-Form -> launch AttendLoop or prefill Contact form
  const miniForm = document.getElementById('hero-mini-form');
  const miniNeed = document.getElementById('mini-need');
  const miniSubmitBtn = document.getElementById('mini-submit-btn');

  if (miniNeed && miniSubmitBtn) {
    const syncBtnLabel = () => {
      miniSubmitBtn.textContent =
        miniNeed.value === 'AttendLoop for my classes' ? 'Open AttendLoop' : 'Request quote';
    };
    miniNeed.addEventListener('change', syncBtnLabel);
    syncBtnLabel();
  }

  if (miniForm && miniNeed) {
    miniForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (miniNeed.value === 'AttendLoop for my classes') {
        window.open('https://attend.ricloop.site', '_blank', 'noopener,noreferrer');
        return;
      }
      const timeline = document.getElementById('mini-timeline')?.value || '';
      const courses = document.getElementById('mini-courses')?.value || '';
      const users = document.getElementById('mini-users')?.value || '';
      const subjectEl = document.getElementById('contact-subject');
      const msgEl = document.getElementById('contact-message');
      if (subjectEl) subjectEl.value = miniNeed.value;
      if (msgEl) {
        msgEl.value = `Hi Ricloop team,\n\nI'm interested in: ${miniNeed.value}\nTimeline: ${timeline}\nEstimated scope: ${courses} courses/pages, ~${users} users.\n`;
      }
      document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' });
      document.getElementById('contact-name')?.focus();
    });
  }

  // 5. Dark Contact Form (mailto + feedback)
  const contactForm = document.getElementById('contact-form');
  const contactStatus = document.getElementById('contact-status');
  if (contactForm) {
    contactForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('contact-name')?.value.trim() || '';
      const email = document.getElementById('contact-email')?.value.trim() || '';
      const org = document.getElementById('contact-org')?.value.trim() || '';
      const subject = document.getElementById('contact-subject')?.value.trim() || 'Ricloop Inquiry';
      const message = document.getElementById('contact-message')?.value.trim() || '';

      const body = [
        `Name: ${name}`,
        `Email: ${email}`,
        org ? `Organization: ${org}` : null,
        '',
        message,
      ]
        .filter(Boolean)
        .join('\n');

      const mailto = `mailto:hello@ricloop.site?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      window.location.href = mailto;

      if (contactStatus) {
        contactStatus.textContent = 'Opening your email app addressed to hello@ricloop.site…';
      }
    });
  }

  // 6. Copy email button
  const copyBtn = document.getElementById('copy-email-btn');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText('hello@ricloop.site');
        copyBtn.textContent = 'Copied!';
      } catch {
        copyBtn.textContent = 'hello@ricloop.site';
      }
      setTimeout(() => {
        copyBtn.textContent = 'Copy email';
      }, 2000);
    });
  }

  // 7. Scroll reveal
  const revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1 }
    );
    revealEls.forEach((el) => obs.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('is-visible'));
  }

  // 8. Footer year
  const yearEl = document.getElementById('year');
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }
})();
