(() => {
  // Mobile menu toggle
  const menuBtn = document.getElementById('menu-btn');
  const mobileNav = document.getElementById('mobile-nav');
  if (menuBtn && mobileNav) {
    menuBtn.addEventListener('click', () => {
      const open = mobileNav.classList.toggle('is-open');
      menuBtn.setAttribute('aria-expanded', String(open));
      window.dispatchEvent(new CustomEvent('ricloop:mobile-menu', { detail: { open } }));
    });
    mobileNav.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        mobileNav.classList.remove('is-open');
        menuBtn.setAttribute('aria-expanded', 'false');
        window.dispatchEvent(new CustomEvent('ricloop:mobile-menu', { detail: { open: false } }));
      });
    });
  }

  // Contact inquiry form — submits privately to /api/contact (Resend serverless function)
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
  if (form) {
    const submitBtn = form.querySelector('button[type="submit"]');
    const defaultBtnText = submitBtn ? submitBtn.textContent : 'Send Inquiry';

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('f-name')?.value.trim() || '';
      const contact = document.getElementById('f-contact')?.value.trim() || '';
      const topic = document.getElementById('f-topic')?.value || 'Ricloop Inquiry';
      const message = document.getElementById('f-message')?.value.trim() || '';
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
          note.textContent = "Thanks! Your inquiry has been received. We'll get back to you soon.";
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
