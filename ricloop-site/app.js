(() => {
  // Mobile menu toggle
  const menuBtn = document.getElementById('menu-toggle');
  const drawer = document.getElementById('mobile-drawer');
  if (menuBtn && drawer) {
    menuBtn.addEventListener('click', () => {
      const open = drawer.classList.toggle('is-open');
      menuBtn.setAttribute('aria-expanded', String(open));
    });
    drawer.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        drawer.classList.remove('is-open');
        menuBtn.setAttribute('aria-expanded', 'false');
      });
    });
  }

  // Scroll reveal
  const revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    revealEls.forEach((el) => observer.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('is-visible'));
  }

  // Interactive AttendLoop Live Preview (simulated rotating QR + live check-ins)
  const qrGrid = document.getElementById('qr-grid');
  const qrTokenEl = document.getElementById('qr-token');
  const timerEl = document.getElementById('qr-timer');
  const meterFill = document.getElementById('rotation-fill');
  const countEl = document.getElementById('present-count');
  const feedList = document.getElementById('feed-list');

  const FINDER_SET = new Set([
    0, 1, 2, 9, 11, 18, 19, 20,
    6, 7, 8, 15, 17, 24, 25, 26,
    54, 55, 56, 63, 65, 72, 73, 74,
  ]);
  const FINDER_CENTER = new Set([10, 16, 64]);

  const SAMPLE_STUDENTS = [
    { name: 'Ama Mensah', id: 'CS-20418' },
    { name: 'Daniel Osei', id: 'CS-20429' },
    { name: 'Zainab Bello', id: 'CS-20451' },
    { name: 'Kwame Boateng', id: 'CS-20463' },
    { name: 'Chidinma Okafor', id: 'CS-20477' },
    { name: 'Samuel Adjei', id: 'CS-20492' },
    { name: 'Nadia Suleiman', id: 'CS-20504' },
  ];

  function randomToken() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = 'AL-';
    for (let i = 0; i < 6; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  if (qrGrid) {
    const cells = [];
    for (let i = 0; i < 81; i++) {
      const cell = document.createElement('span');
      cell.className = 'qr-cell';
      qrGrid.appendChild(cell);
      cells.push(cell);
    }

    function renderQrPattern() {
      cells.forEach((cell, idx) => {
        cell.classList.remove('is-on', 'is-accent');
        if (FINDER_SET.has(idx)) {
          cell.classList.add('is-on');
        } else if (FINDER_CENTER.has(idx)) {
          cell.classList.add('is-accent');
        } else if (Math.random() > 0.46) {
          cell.classList.add(Math.random() > 0.84 ? 'is-accent' : 'is-on');
        }
      });
      if (qrTokenEl) qrTokenEl.textContent = randomToken();
    }

    renderQrPattern();

    const DURATION_MS = 10000;
    let elapsed = 0;
    const STEP_MS = 200;

    setInterval(() => {
      elapsed += STEP_MS;
      if (elapsed >= DURATION_MS) {
        elapsed = 0;
        renderQrPattern();
      }
      const remaining = Math.ceil((DURATION_MS - elapsed) / 1000);
      if (timerEl) timerEl.textContent = `${remaining}s`;
      if (meterFill) {
        meterFill.style.width = `${Math.max(0, 100 - (elapsed / DURATION_MS) * 100)}%`;
      }
    }, STEP_MS);
  }

  if (feedList && countEl) {
    let presentCount = 46;
    let studentIdx = 2;

    setInterval(() => {
      const s = SAMPLE_STUDENTS[studentIdx % SAMPLE_STUDENTS.length];
      studentIdx += 1;
      presentCount = presentCount >= 62 ? 46 : presentCount + 1;
      countEl.textContent = `${presentCount} checked in`;

      const row = document.createElement('div');
      row.className = 'feed-row';
      row.innerHTML = `
        <div>
          <span class="feed-name">${s.name}</span>
          <span class="feed-id mono"> · ${s.id}</span>
        </div>
        <span class="feed-status">Verified</span>
      `;
      feedList.prepend(row);
      while (feedList.children.length > 3) {
        feedList.lastElementChild.remove();
      }
    }, 3600);
  }

  // Copy contact email
  const copyBtn = document.getElementById('copy-email-btn');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const email = 'hello@ricloop.site';
      try {
        await navigator.clipboard.writeText(email);
        copyBtn.textContent = 'Copied!';
      } catch {
        copyBtn.textContent = email;
      }
      setTimeout(() => {
        copyBtn.textContent = 'Copy';
      }, 2000);
    });
  }

  // Dynamic footer year
  const yearEl = document.getElementById('year');
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }
})();
