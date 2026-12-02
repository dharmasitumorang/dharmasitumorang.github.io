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

// ===== Form kontak =====
// 1. Coba backend VPS (Nginx -> Node.js) di data-endpoint, default /api/kontak.
// 2. Kalau endpoint itu tidak ada (mis. situs berjalan di Netlify), kirim ke Netlify Forms.
const form = document.getElementById('form-kontak');
const statusEl = form.querySelector('.form-status');
const submitBtn = form.querySelector('button[type="submit"]');
const FALLBACK_EMAIL = 'dharmasitumorang5146@gmail.com';
const VPS_ENDPOINT = form.dataset.endpoint || '/api/kontak';
const NO_BACKEND = [404, 405, 501]; // tanda endpoint VPS tidak tersedia di host ini

async function postForm(url, body) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body,
  });
}

async function sendMessage(body) {
  let res = null;
  try {
    res = await postForm(VPS_ENDPOINT, body);
  } catch (_) {
    // jaringan/CORS gagal: lanjut ke Netlify
  }
  if (res && !NO_BACKEND.includes(res.status)) return res;
  return postForm('/', body); // Netlify Forms
}

async function errorText(res) {
  try {
    const data = await res.json();
    if (data && data.error) return data.error;
  } catch (_) {}
  return null;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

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
    const res = await sendMessage(new URLSearchParams(new FormData(form)).toString());
    if (!res.ok) {
      const msg = await errorText(res);
      throw Object.assign(new Error('HTTP ' + res.status), { userMessage: msg });
    }

    form.reset();
    setStatus('ok', '✓ Terima kasih! Pesan Anda sudah terkirim, saya akan membalas lewat email.');
  } catch (err) {
    const reason = err.userMessage ? escapeHtml(err.userMessage) + ' ' : 'Maaf, pesan gagal terkirim. ';
    setStatus(
      'err',
      `${reason}Coba lagi, atau email langsung ke <a href="mailto:${FALLBACK_EMAIL}">${FALLBACK_EMAIL}</a>.`
    );
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Kirim pesan →';
  }
});
