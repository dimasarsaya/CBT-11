// ============================================================
//  Autentikasi: masuk dan pengalihan ke app.html
// ============================================================

const db = window.CBT.db;
const friendly = window.CBT.friendlyError;

const $ = (id) => document.getElementById(id);

const alertError = $("alert-error");
const alertSuccess = $("alert-success");
const formLogin = $("form-login");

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

function setBusy(button, busy) {
  button.disabled = busy;
  button.textContent = busy ? "Memproses…" : button.dataset.label;
}

// ------------------------------------------------------------
//  Cek konfigurasi
// ------------------------------------------------------------
if (window.CBT.configMissing) {
  $("alert-config-reason").textContent = window.CBT.configError;
  $("alert-config").classList.remove("hidden");
  formLogin.querySelector("button[type=submit]").disabled = true;
}

// Simpan label asli tombol untuk fitur loading
document.querySelectorAll("button[type=submit]").forEach((btn) => {
  btn.dataset.label = btn.textContent.trim();
});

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
//  Inisialisasi
// ------------------------------------------------------------
$("year").textContent = new Date().getFullYear();
$("login-email").focus();
