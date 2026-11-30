// ============================================================
//  KONFIGURASI SUPABASE
//  Hanya dua baris di bawah ini yang perlu Anda ubah.
//
//  1. SUPABASE_URL -> Project URL  (Settings -> API Keys)
//     Bentuk: https://<project-ref>.supabase.co
//  2. SUPABASE_KEY -> publishable key (sb_publishable_...)
//     atau anon key (eyJ...) dari tab "Legacy API Keys"
//
//  JANGAN pernah menaruh secret key (sb_secret_...) atau
//  service_role di file ini. Keduanya menembus RLS.
// ============================================================

const SUPABASE_URL = "https://hnconkxhjsittvlypwyy.supabase.co";
const SUPABASE_KEY = "sb_publishable__zg5JorE9Hdcu_Vay9bf3Q_HaKGHMF8";

// ------------------------------------------------------------
//  Akun siswa
//  NIS 2210045 -> email internal 2210045@siswa.sekolah.id
//  Domain ini hanya identifier login, tidak perlu inbox nyata.
//  HARUS sama dengan -Domain pada tools/import-siswa.ps1.
// ------------------------------------------------------------
const DOMAIN_SISWA = "siswa.sekolah.id";

// false = tombol "Daftar" disembunyikan (akun dibuat oleh sekolah).
// Jadikan true kalau guru/murid boleh mendaftar sendiri.
const IZINKAN_DAFTAR = false;

// ------------------------------------------------------------
//  Validasi (tidak perlu diubah)
//  Dicek dari BENTUK nilainya, bukan teks tertentu, supaya
//  tidak ikut berubah saat Anda mengedit dua baris di atas.
// ------------------------------------------------------------
function periksaKonfigurasi(url, key) {
  const u = String(url || "").trim();
  const k = String(key || "").trim();

  if (!u) return "SUPABASE_URL masih kosong.";
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(u))
    return "SUPABASE_URL harus berbentuk https://<project-ref>.supabase.co (tanpa garis miring di akhir).";

  if (!k) return "SUPABASE_KEY masih kosong.";
  if (k.startsWith("sb_secret_") || k.startsWith("service_role") || k.includes("service_role"))
    return "Yang Anda pasang adalah secret key. Ganti dengan publishable key (sb_publishable_...) atau anon key.";

  if (k.startsWith("sb_publishable_")) {
    if (k.length < 30) return "Publishable key tampaknya terpotong. Salin ulang seluruh nilainya.";
    return null;
  }

  if (k.startsWith("eyJ")) {
    if (k.length < 100) return "Anon key tampaknya terpotong. Salin ulang seluruh nilainya.";
    return null;
  }

  return "SUPABASE_KEY tidak dikenali. Harus diawali sb_publishable_ atau eyJ.";
}

const CONFIG_ERROR = periksaKonfigurasi(SUPABASE_URL, SUPABASE_KEY);
const CONFIG_MISSING = CONFIG_ERROR !== null;

// Satu client dipakai bersama oleh auth.js dan app.js
window.CBT = {
  supabaseUrl: SUPABASE_URL,
  supabaseKey: SUPABASE_KEY,
  configMissing: CONFIG_MISSING,
  configError: CONFIG_ERROR,
  domainSiswa: DOMAIN_SISWA,
  izinkanDaftar: IZINKAN_DAFTAR,
  db: CONFIG_MISSING
    ? null
    : window.supabase.createClient(SUPABASE_URL.trim(), SUPABASE_KEY.trim()),
};

// "2210045" -> "2210045@siswa.sekolah.id"; "guru@sekolah.id" tetap.
window.CBT.emailDariLogin = function (input) {
  const value = String(input || "").trim();
  if (!value) return "";
  if (value.includes("@")) return value.toLowerCase();
  return `${value}@${DOMAIN_SISWA}`.toLowerCase();
};

if (CONFIG_MISSING) {
  console.warn("[CBT] Konfigurasi Supabase:", CONFIG_ERROR);
} else {
  console.info("[CBT] Konfigurasi Supabase terbaca. URL:", SUPABASE_URL);
}

// Membuat CBT dapat dipasang sebagai aplikasi di Android/Chrome.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.warn("Service worker CBT tidak terdaftar:", error.message);
    });
  });
}

// Pesan error Supabase -> bahasa Indonesia
window.CBT.friendlyError = function (message) {
  const m = String(message || "").toLowerCase();

  if (m.includes("invalid login credentials")) return "Email atau password salah.";
  if (m.includes("email not confirmed"))
    return "Email belum dikonfirmasi. Buka tautan verifikasi di kotak masuk Anda.";
  if (m.includes("user already registered")) return "Email ini sudah terdaftar. Silakan masuk.";
  if (m.includes("password should be at least")) return "Password minimal 6 karakter.";
  if (m.includes("unable to validate email") || m.includes("invalid email"))
    return "Format email tidak valid.";
  if (m.includes("duplicate key") && m.includes("nomor_induk"))
    return "NIS/NIP tersebut sudah dipakai akun lain.";
  if (m.includes("invalid api key") || m.includes("no api key found"))
    return "API key ditolak Supabase. Salin ulang publishable key dari Settings → API Keys.";
  if (m.includes("rate limit"))
    return "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.";
  if (m.includes("failed to fetch") || m.includes("networkerror"))
    return "Tidak dapat menghubungi server. Periksa koneksi internet Anda.";

  return message;
};
