// ============================================================
//  Dashboard: guard sesi, muat profil, tampilkan statistik
// ============================================================

const db = window.CBT.db;
const $ = (id) => document.getElementById(id);

if (!db) {
  location.replace("index.html");
}

// ------------------------------------------------------------
//  Helper
// ------------------------------------------------------------
function initials(name) {
  return String(name || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function showError(message) {
  const box = $("alert-error");
  box.textContent = message;
  box.classList.remove("hidden");
}

async function countRows(table, filter) {
  let query = db.from(table).select("*", { count: "exact", head: true });
  if (filter) query = filter(query);
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

// Profil diambil dari tabel profiles; kalau trigger tidak sempat
// membuatnya, profil dibuat manual sebagai fallback.
const KOLOM_DASAR = "id, nama_lengkap, nomor_induk, role";
const KOLOM_KELAS = KOLOM_DASAR + ", kelas:kelas_id ( nama )";

const bukanKolomKelas = (error) =>
  error &&
  (error.code === "PGRST200" ||
    /kelas/i.test(String(error.message || "")) ||
    /could not find/i.test(String(error.message || "")));

async function ambilProfil(user) {
  const denganKelas = await db
    .from("profiles")
    .select(KOLOM_KELAS)
    .eq("id", user.id)
    .maybeSingle();

  if (!denganKelas.error) return denganKelas.data;

  // Migrasi 02_kelas.sql belum dijalankan -> tetap bisa dipakai
  // (tanpa kolom kelas).
  if (!bukanKolomKelas(denganKelas.error)) throw denganKelas.error;

  const tanpaKelas = await db
    .from("profiles")
    .select(KOLOM_DASAR)
    .eq("id", user.id)
    .maybeSingle();

  if (tanpaKelas.error) throw tanpaKelas.error;
  return tanpaKelas.data ? { ...tanpaKelas.data, kelas: null } : null;
}

async function loadProfile(user) {
  const ada = await ambilProfil(user);
  if (ada) return ada;

  const meta = user.user_metadata || {};
  const dasar = {
    id: user.id,
    nama_lengkap: (meta.nama_lengkap || String(user.email).split("@")[0]).trim(),
    nomor_induk: meta.nomor_induk || null,
  };

  // Coba dengan kelas; kalau kolomnya belum ada, ulangi tanpa kelas.
  const penuh = await db
    .from("profiles")
    .insert({ ...dasar, kelas_id: meta.kelas_id || null })
    .select(KOLOM_KELAS)
    .single();

  if (!penuh.error) return penuh.data;
  if (!bukanKolomKelas(penuh.error)) throw penuh.error;

  const cadangan = await db.from("profiles").insert(dasar).select(KOLOM_DASAR).single();
  if (cadangan.error) throw cadangan.error;
  return { ...cadangan.data, kelas: null };
}

// ------------------------------------------------------------
//  Render
// ------------------------------------------------------------
const MENU = {
  admin: [
    { icon: "👥", title: "Kelola Siswa", desc: "Import, edit, reset password, dan hapus akun siswa.", href: "guru-siswa.html" },
    { icon: "👨‍🏫", title: "Kelola Guru", desc: "Buat akun guru dan atur kelas yang diajar.", href: "admin-guru.html" },
    { icon: "📡", title: "Monitoring Ujian", desc: "Lihat siswa yang sedang mengerjakan ujian.", href: "admin-monitor.html" },
  ],
  guru: [
    {
      icon: "📚",
      title: "Bank Soal",
      desc: "Tambah, ubah, dan hapus soal per kategori.",
      href: "guru-soal.html",
    },
    {
      icon: "📦",
      title: "Paket Ujian",
      desc: "Susun paket, pilih soal, atur durasi, lalu aktifkan.",
      href: "guru-ujian.html",
    },
    {
      icon: "👥",
      title: "Import Siswa",
      desc: "Unggah Excel untuk membuat akun siswa massal.",
      href: "guru-siswa.html",
    },
    {
      icon: "📊",
      title: "Hasil Ujian",
      desc: "Lihat nilai seluruh murid beserta waktunya.",
      href: "guru-hasil.html",
    },
  ],
  murid: [
    {
      icon: "📝",
      title: "Mulai Ujian",
      desc: "Kerjakan paket ujian yang sudah dibuka guru.",
      href: "ujian.html",
    },
    { icon: "📈", title: "Riwayat Nilai", desc: "Lihat skor ujian yang sudah Anda kerjakan." },
  ],
};

function renderMenu(role) {
  const container = $("menu");
  container.innerHTML = "";

  (MENU[role] || []).forEach((item) => {
    const card = document.createElement(item.href ? "a" : "article");
    if (item.href) card.href = item.href;

    card.className =
      "rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-200 hover:shadow-md";
    card.innerHTML = `
      <div class="flex items-start justify-between gap-3">
        <span class="grid h-10 w-10 place-items-center rounded-lg bg-slate-100 text-lg">${item.icon}</span>
        ${
          item.href
            ? '<span class="text-slate-300">→</span>'
            : '<span class="rounded bg-slate-200 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-600">Segera</span>'
        }
      </div>
      <h3 class="mt-4 text-sm font-semibold text-slate-900">${item.title}</h3>
      <p class="mt-1 text-xs leading-relaxed text-slate-500">${item.desc}</p>
    `;
    container.appendChild(card);
  });
}

function renderStats(stats) {
  // stats: [{ label, value }, ...] maksimal 3
  ["a", "b", "c"].forEach((key, index) => {
    const item = stats[index];
    const labelEl = document.querySelector(`[data-label="stat-${key}"]`);
    const valueEl = document.querySelector(`[data-value="stat-${key}"]`);

    if (!item) {
      labelEl.closest("div").classList.add("hidden");
      return;
    }

    labelEl.textContent = item.label;
    valueEl.textContent = item.value;
  });
}

async function loadStats(role) {
  if (role === "admin") {
    const [murid, kelas, paket] = await Promise.all([
      countRows("profiles", (q) => q.eq("role", "murid")),
      countRows("kelas"),
      countRows("ujian"),
    ]);
    return [
      { label: "Siswa terdaftar", value: murid },
      { label: "Kelas", value: kelas },
      { label: "Paket ujian", value: paket },
    ];
  }

  if (role === "guru") {
    const [soal, hasil, murid] = await Promise.all([
      countRows("bank_soal"),
      countRows("hasil_ujian"),
      countRows("profiles", (q) => q.eq("role", "murid")),
    ]);

    return [
      { label: "Soal di bank", value: soal },
      { label: "Hasil ujian masuk", value: hasil },
      { label: "Murid terdaftar", value: murid },
    ];
  }

  // Murid tidak boleh membaca bank_soal langsung (kunci jawaban dilindungi RLS),
  // jadi hitungan diambil dari paket ujian yang aktif.
  const { data: daftar, error: daftarError } = await db.rpc("daftar_ujian");
  const tersedia = daftarError ? 0 : (daftar || []).filter((item) => !item.sudah_selesai).length;
  const selesai = daftarError ? 0 : (daftar || []).filter((item) => item.sudah_selesai).length;

  return [
    { label: "Ujian tersedia", value: tersedia },
    { label: "Ujian selesai", value: selesai },
    { label: "Nilai", value: "Dirahasiakan" },
  ];
}

// ------------------------------------------------------------
//  Boot
// ------------------------------------------------------------
async function boot() {
  const {
    data: { session },
  } = await db.auth.getSession();

  if (!session) {
    location.replace("index.html");
    return;
  }

  const user = session.user;

  try {
    const profile = await loadProfile(user);
    const role = ["admin", "guru"].includes(profile.role) ? profile.role : "murid";
    $("status-aplikasi").classList.toggle("hidden", role === "admin");
    const name = profile.nama_lengkap || user.email;
    const kelas = profile.kelas && profile.kelas.nama;

    $("user-name").textContent = name;
    $("user-nis").textContent = [
      profile.nomor_induk ? `NIS ${profile.nomor_induk}` : user.email,
      kelas ? `Kelas ${kelas}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    $("user-initials").textContent = initials(name);
    $("greet-name").textContent = name.split(" ")[0];
    $("greet-sub").textContent =
      role === "admin"
        ? "Kelola akun siswa dan administrasi CBT."
        : role === "guru"
          ? "Kelola bank soal dan pantau hasil ujian murid."
        : kelas
          ? `Kelas ${kelas} · siap mengerjakan ujian hari ini?`
          : "Siap mengerjakan ujian hari ini?";
    $("role-text").textContent = role === "admin" ? "Administrator" : role === "guru" ? "Guru" : "Murid";

    $("role-badge").className =
      "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold " +
      (role === "admin"
        ? "bg-amber-100 text-amber-700"
        : role === "guru"
        ? "bg-indigo-100 text-indigo-700"
        : "bg-emerald-100 text-emerald-700");

    $("role-badge").querySelector("span").className =
      "h-1.5 w-1.5 rounded-full " + (role === "admin" ? "bg-amber-500" : role === "guru" ? "bg-indigo-500" : "bg-emerald-500");

    renderMenu(role);
    renderStats(await loadStats(role));
  } catch (error) {
    showError(
      "Gagal memuat data profil: " +
        (error.message || error) +
        ". Pastikan schema.sql sudah dijalankan dan RLS aktif."
    );
  }

  $("boot").classList.add("hidden");
  $("app").classList.remove("hidden");
  $("app").classList.add("flex");
}

// ------------------------------------------------------------
//  Keluar
// ------------------------------------------------------------
$("year").textContent = new Date().getFullYear();

if (db) {
  $("logout").addEventListener("click", async () => {
    await db.auth.signOut();
    location.replace("index.html");
  });

  db.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") location.replace("index.html");
  });

  boot();
}
