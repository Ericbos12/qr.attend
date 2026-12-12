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

  // Contact inquiry form
  // EDIT HERE: Once you create your company email or Formspree endpoint,
  // set CONTACT_EMAIL (e.g. 'contact@ricloop.site') below to enable mailto.
  const CONTACT_EMAIL = '';

  const form = document.getElementById('inquiry-form');
  const note = document.getElementById('form-note');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('f-name')?.value.trim() || '';
      const contact = document.getElementById('f-contact')?.value.trim() || '';
      const topic = document.getElementById('f-topic')?.value || 'Ricloop Inquiry';
      const message = document.getElementById('f-message')?.value.trim() || '';

      if (CONTACT_EMAIL) {
        const body = `Name: ${name}\nContact: ${contact}\nTopic: ${topic}\n\n${message}`;
        window.location.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
          `[Ricloop] ${topic}`
        )}&body=${encodeURIComponent(body)}`;
        if (note) note.textContent = `Opening your email app to send to ${CONTACT_EMAIL}...`;
      } else {
        if (note) {
          note.textContent =
            'Thanks! Direct inbox routing is being finalized—please add your email in app.js when ready.';
        }
        form.reset();
      }
    });
  }

  // Dynamic footer year
  const yearEl = document.getElementById('year');
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }
})();
