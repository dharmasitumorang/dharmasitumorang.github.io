// ===== Tema gelap/terang (disimpan di browser) =====
const root = document.documentElement;
const savedTheme = localStorage.getItem('theme');
if (savedTheme === 'dark') root.dataset.theme = 'dark';

document.getElementById('theme').addEventListener('click', () => {
  const dark = root.dataset.theme !== 'dark';
  root.dataset.theme = dark ? 'dark' : '';
  localStorage.setItem('theme', dark ? 'dark' : 'light');
});

// ===== Filter proyek Karaya =====
const filterButtons = document.querySelectorAll('.filters button');
const filterCards = document.querySelectorAll('.pc[data-cat]');

function applyFilter(f) {
  filterButtons.forEach((b) => b.classList.toggle('on', b.dataset.f === f));
  filterCards.forEach((c) => {
    const show = f === 'all' || (f === 'featured' ? c.hasAttribute('data-featured') : c.dataset.cat === f);
    c.hidden = !show;
  });
}
filterButtons.forEach((b) => b.addEventListener('click', () => applyFilter(b.dataset.f)));
applyFilter('featured');

// ===== Animasi muncul saat scroll =====
const io = new IntersectionObserver(
  (entries) => entries.forEach((e) => e.isIntersecting && e.target.classList.add('in')),
  { threshold: 0.12 }
);
document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

// ===== Form kontak (Netlify Forms, dikirim tanpa pindah halaman) =====
const form = document.getElementById('form-kontak');
const statusEl = form.querySelector('.form-status');
const submitBtn = form.querySelector('button[type="submit"]');
const FALLBACK_EMAIL = 'dharmasitumorang5146@gmail.com';

function setStatus(type, html) {
  statusEl.className = 'form-status ' + type;
  statusEl.innerHTML = html;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!form.checkValidity()) {
    form.reportValidity();
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Mengirim…';
  setStatus('', '');

  try {
    const res = await fetch('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(new FormData(form)).toString(),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);

    form.reset();
    setStatus('ok', '✓ Terima kasih! Pesan Anda sudah terkirim, saya akan membalas lewat email.');
  } catch (err) {
    setStatus(
      'err',
      `Maaf, pesan gagal terkirim. Coba lagi, atau email langsung ke <a href="mailto:${FALLBACK_EMAIL}">${FALLBACK_EMAIL}</a>.`
    );
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Kirim pesan →';
  }
});
