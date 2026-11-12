// ============================================================
//  Autentikasi: masuk, daftar, dan pengalihan ke app.html
// ============================================================

const db = window.CBT.db;
const friendly = window.CBT.friendlyError;

const $ = (id) => document.getElementById(id);

const alertError = $("alert-error");
const alertSuccess = $("alert-success");
const tabLogin = $("tab-login");
const tabSignup = $("tab-signup");
const formLogin = $("form-login");
const formSignup = $("form-signup");

// ------------------------------------------------------------
//  Utilitas tampilan
// ------------------------------------------------------------
function hideAlerts() {
  alertError.classList.add("hidden");
  alertSuccess.classList.add("hidden");
}

function showError(message) {
  hideAlerts();
  alertError.textContent = message;
  alertError.classList.remove("hidden");
}

function showSuccess(message) {
  hideAlerts();
  alertSuccess.textContent = message;
  alertSuccess.classList.remove("hidden");
}

function setBusy(button, busy) {
  button.disabled = busy;
  button.textContent = busy ? "Memproses…" : button.dataset.label;
}

function switchTab(mode) {
  if (mode === "signup" && !window.CBT.izinkanDaftar) return;

  hideAlerts();
  const isLogin = mode === "login";

  // panel
  formLogin.classList.toggle("hidden", !isLogin);
  formSignup.classList.toggle("hidden", isLogin);

  // gaya tab aktif / non-aktif
  const active = "bg-white text-slate-900 shadow-sm";
  const idle = "text-slate-500 hover:text-slate-700";

  tabLogin.className =
    "rounded-lg px-4 py-2 text-sm font-semibold transition " + (isLogin ? active : idle);
  tabSignup.className =
    "rounded-lg px-4 py-2 text-sm font-semibold transition " + (!isLogin ? active : idle);

  const firstInput = isLogin ? $("login-email") : $("signup-name");
  firstInput.focus();
}

tabLogin.addEventListener("click", () => switchTab("login"));
tabSignup.addEventListener("click", () => switchTab("signup"));

// ------------------------------------------------------------
//  Cek konfigurasi
// ------------------------------------------------------------
if (window.CBT.configMissing) {
  $("alert-config-reason").textContent = window.CBT.configError;
  $("alert-config").classList.remove("hidden");
  formLogin.querySelector("button[type=submit]").disabled = true;
  formSignup.querySelector("button[type=submit]").disabled = true;
}

// Simpan label asli tombol untuk fitur loading
document.querySelectorAll("button[type=submit]").forEach((btn) => {
  btn.dataset.label = btn.textContent.trim();
});

// ------------------------------------------------------------
//  Daftar kelas untuk form pendaftaran
// ------------------------------------------------------------
const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch]);

async function loadKelas() {
  if (!db) return;

  const select = $("signup-kelas");
  const hint = $("kelas-hint");

  const { data, error } = await db.from("kelas").select("id, nama, urutan").order("urutan").order("nama");

  if (error) {
    select.innerHTML = '<option value="">Gagal memuat kelas</option>';
    hint.textContent = "Daftar kelas gagal dimuat: " + friendly(error.message);
    hint.className = "mt-1 text-xs text-rose-500";
    return;
  }

  if (!data || data.length === 0) {
    select.innerHTML = '<option value="">Belum ada kelas</option>';
    hint.textContent = "Admin belum mengisi tabel kelas (jalankan supabase/02_kelas.sql).";
    hint.className = "mt-1 text-xs text-amber-600";
    return;
  }

  // Kelompokkan per tingkat: 7.1-7.11, 8.1-8.11, 9.1-9.11
  const grup = new Map();
  data.forEach((row) => {
    const tingkat = String(row.nama).split(".")[0] || "Lainnya";
    if (!grup.has(tingkat)) grup.set(tingkat, []);
    grup.get(tingkat).push(row);
  });

  const opsi = [...grup.entries()]
    .map(
      ([tingkat, rows]) =>
        `<optgroup label="Kelas ${escapeHtml(tingkat)}">` +
        rows.map((row) => `<option value="${row.id}">${escapeHtml(row.nama)}</option>`).join("") +
        "</optgroup>"
    )
    .join("");

  select.innerHTML = '<option value="">Pilih kelas…</option>' + opsi;
  select.disabled = false;

  hint.textContent = `${data.length} kelas tersedia. Pilih sesuai kelas Anda.`;
  hint.className = "mt-1 text-xs text-slate-400";
}

// ------------------------------------------------------------
//  Kalau sudah login, langsung ke dashboard
// ------------------------------------------------------------
if (db) {
  db.auth.getSession().then(({ data }) => {
    if (data.session) location.replace("app.html");
  });
}

// ------------------------------------------------------------
//  Form masuk
// ------------------------------------------------------------
formLogin.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!db) return;

  const email = window.CBT.emailDariLogin($("login-email").value);
  const password = $("login-password").value;

  if (!email || !password) {
    showError("NIS/email dan password wajib diisi.");
    return;
  }

  const button = formLogin.querySelector("button[type=submit]");
  setBusy(button, true);
  hideAlerts();

  const { error } = await db.auth.signInWithPassword({ email, password });

  setBusy(button, false);

  if (error) {
    showError(friendly(error.message));
    return;
  }

  location.replace("app.html");
});

// ------------------------------------------------------------
//  Form daftar
// ------------------------------------------------------------
formSignup.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!db) return;

  const nama_lengkap = $("signup-name").value.trim();
  const nomor_induk = $("signup-nis").value.trim();
  const kelas_id = $("signup-kelas").value;
  const email = $("signup-email").value.trim();
  const password = $("signup-password").value;

  if (!nama_lengkap || !email || !password) {
    showError("Nama lengkap, email, dan password wajib diisi.");
    return;
  }

  if (!kelas_id) {
    showError("Pilih kelas Anda terlebih dahulu.");
    return;
  }

  if (password.length < 6) {
    showError("Password minimal 6 karakter.");
    return;
  }

  const button = formSignup.querySelector("button[type=submit]");
  setBusy(button, true);
  hideAlerts();

  // Metadata ini dibaca oleh trigger handle_new_user() di database
  // untuk mengisi tabel profiles.
  const { data, error } = await db.auth.signUp({
    email,
    password,
    options: {
      data: {
        nama_lengkap,
        nomor_induk: nomor_induk || null,
        kelas_id: Number(kelas_id),
      },
    },
  });

  setBusy(button, false);

  if (error) {
    showError(friendly(error.message));
    return;
  }

  // Kalau "Confirm email" dimatikan di Supabase, session langsung ada.
  if (data.session) {
    location.replace("app.html");
    return;
  }

  formSignup.reset();
  switchTab("login");
  showSuccess(
    "Pendaftaran berhasil. Cek kotak masuk email Anda untuk konfirmasi, lalu masuk."
  );
});

// ------------------------------------------------------------
//  Inisialisasi
// ------------------------------------------------------------
$("year").textContent = new Date().getFullYear();

// Kalau akun dibuat sekolah, pendaftaran mandiri disembunyikan.
if (!window.CBT.izinkanDaftar) {
  tabLogin.parentElement.classList.add("hidden");
  formSignup.classList.add("hidden");
} else {
  loadKelas();
}

switchTab("login");
