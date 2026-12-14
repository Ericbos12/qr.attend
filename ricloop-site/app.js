(() => {
  // Mobile menu toggle
  const menuBtn = document.getElementById('menu-btn');
  const mobileNav = document.getElementById('mobile-nav');
  if (menuBtn && mobileNav) {
    menuBtn.addEventListener('click', () => {
      const open = mobileNav.classList.toggle('is-open');
      menuBtn.setAttribute('aria-expanded', String(open));
    });
    mobileNav.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        mobileNav.classList.remove('is-open');
        menuBtn.setAttribute('aria-expanded', 'false');
      });
    });
  }

  // Interactive rotating QR preview on homepage hero card
  const qrGrid = document.getElementById('hero-qr-matrix');
  const qrTimer = document.getElementById('hero-qr-timer');
  if (qrGrid) {
    const baseMatrix = [
      1, 1, 1, 0, 1, 0, 1, 1, 1,
      1, 0, 1, 0, 0, 1, 1, 0, 1,
      1, 1, 1, 1, 0, 0, 1, 1, 1,
      0, 0, 1, 1, 1, 0, 0, 1, 0,
      1, 0, 0, 1, 0, 1, 1, 0, 1,
      0, 1, 1, 0, 1, 1, 0, 1, 0,
      1, 1, 1, 0, 1, 0, 1, 0, 1,
      1, 0, 1, 1, 0, 1, 0, 1, 1,
      1, 1, 1, 0, 1, 0, 1, 1, 0,
    ];

    const cells = [];
    for (let i = 0; i < baseMatrix.length; i += 1) {
      const cell = document.createElement('span');
      if (baseMatrix[i]) cell.classList.add('is-on');
      qrGrid.appendChild(cell);
      cells.push(cell);
    }

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!reducedMotion) {
      let countdown = 6;
      let cycle = 0;
      window.setInterval(() => {
        countdown -= 1;
        if (countdown <= 0) {
          countdown = 6;
          cycle = (cycle + 1) % 4;
          for (let i = 0; i < cells.length; i += 1) {
            const isDynamic = i > 26 && i < 54 && i % 2 === 1;
            const active = isDynamic ? (baseMatrix[i] + cycle + i) % 2 === 1 : Boolean(baseMatrix[i]);
            cells[i].classList.toggle('is-on', active);
          }
        }
        if (qrTimer) {
          qrTimer.textContent = `Rotates in ${countdown}s`;
        }
      }, 1000);
    }
  }

  // Pre-select inquiry topic from URL query (?topic=...)
  const form = document.getElementById('inquiry-form');
  const note = document.getElementById('form-note');
  const topicSelect = document.getElementById('f-topic');
  if (topicSelect && typeof URLSearchParams !== 'undefined') {
    const topicParam = new URLSearchParams(window.location.search).get('topic');
    if (topicParam) {
      const matched = Array.from(topicSelect.options).find(
        (opt) => opt.value.toLowerCase() === topicParam.toLowerCase()
      );
      if (matched) {
        topicSelect.value = matched.value;
      }
    }
  }

  // Contact inquiry form — submits privately to /api/contact (Resend serverless function)
  if (form) {
    const submitBtn = form.querySelector('button[type="submit"]');
    const defaultBtnText = submitBtn ? submitBtn.textContent : 'Send Inquiry';

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('f-name')?.value.trim() || '';
      const contact = document.getElementById('f-contact')?.value.trim() || '';
      const topic = document.getElementById('f-topic')?.value || 'Ricloop Inquiry';
      const org = document.getElementById('f-org')?.value.trim() || '';
      const rawMessage = document.getElementById('f-message')?.value.trim() || '';
      const message = org ? `Organization / School: ${org}\n\n${rawMessage}` : rawMessage;
      const website = document.getElementById('f-website')?.value || '';

      if (note) {
        note.classList.remove('is-error');
        note.textContent = 'Sending your inquiry...';
      }
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Sending...';
      }

      const idempotencyKey =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `inquiry-${crypto.randomUUID()}`
          : `inquiry-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

      try {
        const res = await fetch('/api/contact', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify({ name, contact, topic, message, website }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Could not send your inquiry. Please try again.');
        }

        if (note) {
          note.classList.remove('is-error');
          note.textContent =
            "Received! Your inquiry was delivered to Ricloop — expect a direct reply within 24 hours.";
        }
        form.reset();
      } catch (err) {
        if (note) {
          note.classList.add('is-error');
          note.textContent = err?.message || 'Something went wrong. Please try again.';
        }
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = defaultBtnText;
        }
      }
    });
  }

  // Dynamic footer year
  const yearEl = document.getElementById('year');
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }
})();
