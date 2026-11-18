// ============================================================
//  Paket Ujian (khusus guru)
//  Membuat paket ujian + memilih soal dari bank_soal.
// ============================================================

const db = window.CBT.db;
const $ = (id) => document.getElementById(id);
const friendly = window.CBT.friendlyError;

const state = {
  ujian: [],
  ujianSoal: [],        // semua baris { ujian_id, soal_id, urutan }
  bank: [],
  kelas: [],
  targetKelas: new Set(),
  editingId: null,
  selectedUjianId: null,
  picked: new Set(),    // soal_id yang dicentang untuk paket terpilih
  user: null,
};

// ------------------------------------------------------------
//  Helper
// ------------------------------------------------------------
const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch]);

const plainText = (value) => {
  const doc = new DOMParser().parseFromString(String(value || ""), "text/html");
  return (doc.body.textContent || "").replace(/\s+/g, " ").trim();
};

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
  $("alert-ok").classList.add("hidden");
  $("alert-error").textContent = friendly(message);
  $("alert-error").classList.remove("hidden");
}

function showOk(message) {
  $("alert-error").classList.add("hidden");
  $("alert-ok").textContent = message;
  $("alert-ok").classList.remove("hidden");
  window.clearTimeout(showOk._timer);
  showOk._timer = window.setTimeout(() => $("alert-ok").classList.add("hidden"), 2500);
}

const ujianById = (id) => state.ujian.find((row) => row.id === id) || null;

function jumlahSoal(ujianId) {
  return state.ujianSoal.filter((row) => row.ujian_id === ujianId).length;
}

function renderTargetKelas() {
  const box = $("kelas-target-list");
  box.innerHTML = state.kelas.map((kelas) => `<label class="flex cursor-pointer items-center gap-1.5 rounded border border-slate-200 px-2 py-1.5 text-[11px] text-slate-600 hover:border-indigo-300"><input type="checkbox" data-kelas-id="${kelas.id}" ${state.targetKelas.has(kelas.id) ? "checked" : ""} class="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600" />${esc(kelas.nama)}</label>`).join("");
}

async function simpanTargetKelas(ujianId) {
  const hapus = await db.from("ujian_kelas").delete().eq("ujian_id", ujianId);
  if (hapus.error) throw hapus.error;
  const rows = [...state.targetKelas].map((kelasId) => ({ ujian_id: ujianId, kelas_id: kelasId }));
  if (!rows.length) return;
  const tambah = await db.from("ujian_kelas").insert(rows);
  if (tambah.error) throw tambah.error;
}

function soalidsUntuk(ujianId) {
  return state.ujianSoal
    .filter((row) => row.ujian_id === ujianId)
    .sort((a, b) => a.urutan - b.urutan)
    .map((row) => row.soal_id);
}

// ------------------------------------------------------------
//  Render daftar paket
// ------------------------------------------------------------
function renderPaket() {
  const container = $("daftar-paket");
  $("count").textContent = `${state.ujian.length} paket`;

  if (state.ujian.length === 0) {
    container.innerHTML = `
      <div class="rounded-xl border border-dashed border-slate-300 bg-white/60 p-8 text-center">
        <p class="text-2xl">📦</p>
        <p class="mt-2 text-sm font-semibold text-slate-700">Belum ada paket</p>
        <p class="mt-1 text-xs text-slate-500">Buat paket pertama lewat formulir di atas.</p>
      </div>`;
    return;
  }

  container.innerHTML = state.ujian
    .map((item) => {
      const jumlah = jumlahSoal(item.id);
      const dipilih = state.selectedUjianId === item.id;
      const target = (state._targetRows || []).filter((row) => row.ujian_id === item.id).length;

      return `
      <article data-id="${item.id}"
        class="cursor-pointer rounded-xl border bg-white p-4 shadow-sm transition ${
          dipilih ? "border-indigo-400 ring-2 ring-indigo-100" : "border-slate-200 hover:border-indigo-200"
        }">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <h3 class="truncate text-sm font-semibold text-slate-900">${esc(item.judul)}</h3>
            <p class="mt-1 text-xs text-slate-500">
              ${item.durasi_menit} menit · ${jumlah} soal${item.acak_soal ? " · urutan acak" : ""} · ${target ? `${target} kelas` : "semua kelas"}
            </p>
          </div>
          <span class="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            item.aktif ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"
          }">${item.aktif ? "Aktif" : "Nonaktif"}</span>
        </div>

        ${item.deskripsi ? `<p class="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-500">${esc(item.deskripsi)}</p>` : ""}

        ${
          item.aktif && jumlah === 0
            ? '<p class="mt-2 rounded-md bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-700">Paket aktif tapi belum ada soal — murid akan melihat pesan error.</p>'
            : ""
        }

        <div class="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
          <button type="button" data-action="atur" data-id="${item.id}"
            class="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700">
            Atur soal
          </button>
          <button type="button" data-action="edit" data-id="${item.id}"
            class="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-indigo-300 hover:text-indigo-700">
            Edit
          </button>
          <button type="button" data-action="toggle" data-id="${item.id}"
            class="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50">
            ${item.aktif ? "Tutup" : "Aktifkan"}
          </button>
          <button type="button" data-action="delete" data-id="${item.id}"
            class="ml-auto rounded-md border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50">
            Hapus
          </button>
        </div>
      </article>`;
    })
    .join("");
}

// ------------------------------------------------------------
//  Render pemilih soal
// ------------------------------------------------------------
function renderKategori() {
  const kategori = [...new Set(state.bank.map((item) => item.kategori))].sort((a, b) => a.localeCompare(b));
  const select = $("filter-kategori");
  const current = select.value;

  select.innerHTML =
    '<option value="">Semua kategori</option>' +
    kategori.map((name) => `<option value="${esc(name)}">${esc(name)}</option>`).join("");
  select.value = kategori.includes(current) ? current : "";
}

function soalTampil() {
  const keyword = $("search").value.trim().toLowerCase();
  const kategori = $("filter-kategori").value;

  return state.bank.filter((item) => {
    const cocokKategori = !kategori || item.kategori === kategori;
    const cocokKata = !keyword || plainText(item.pertanyaan).toLowerCase().includes(keyword);
    return cocokKategori && cocokKata;
  });
}

function renderPicker() {
  const ujian = ujianById(state.selectedUjianId);

  if (!ujian) {
    $("picker-empty").classList.remove("hidden");
    $("picker-body").classList.add("hidden");
    return;
  }

  $("picker-empty").classList.add("hidden");
  $("picker-body").classList.remove("hidden");

  $("picker-title").textContent = ujian.judul;
  $("picker-sub").textContent = `${ujian.durasi_menit} menit · ${ujian.aktif ? "aktif" : "nonaktif"}`;
  $("selected-count").textContent = `${state.picked.size} soal dipilih`;

  const daftar = soalTampil();

  if (state.bank.length === 0) {
    $("soal-picker").innerHTML = `
      <div class="rounded-lg border border-dashed border-slate-300 p-6 text-center">
        <p class="text-sm font-semibold text-slate-700">Bank soal masih kosong</p>
        <p class="mt-1 text-xs text-slate-500">Tambahkan soal dulu di halaman Bank Soal.</p>
      </div>`;
    return;
  }

  if (daftar.length === 0) {
    $("soal-picker").innerHTML = `
      <div class="rounded-lg border border-dashed border-slate-300 p-6 text-center">
        <p class="text-sm font-semibold text-slate-700">Tidak ada soal yang cocok</p>
        <p class="mt-1 text-xs text-slate-500">Ubah kata kunci atau kategori.</p>
      </div>`;
    return;
  }

  $("soal-picker").innerHTML = daftar
    .map((item) => {
      const dicentang = state.picked.has(item.id);
      return `
      <label class="flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition ${
        dicentang ? "border-indigo-300 bg-indigo-50/60" : "border-slate-200 bg-white hover:border-indigo-200"
      }">
        <input type="checkbox" data-soal-id="${item.id}" ${dicentang ? "checked" : ""}
          class="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
        <span class="min-w-0">
          <span class="mb-1 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
            ${esc(item.kategori)}
          </span>
          <span class="block text-xs leading-relaxed text-slate-700">${esc(plainText(item.pertanyaan))}</span>
        </span>
      </label>`;
    })
    .join("");
}

// ------------------------------------------------------------
//  Data
// ------------------------------------------------------------
async function loadAll() {
  const [ujianRes, relasiRes, bankRes, kelasRes, targetRes] = await Promise.all([
    db
      .from("ujian")
      .select("id, judul, deskripsi, durasi_menit, aktif, acak_soal, created_at")
      .order("created_at", { ascending: false }),
    db.from("ujian_soal").select("ujian_id, soal_id, urutan"),
    db.from("bank_soal").select("id, pertanyaan, kategori, kunci_jawaban").order("kategori").order("id"),
    db.from("kelas").select("id, nama").order("urutan"),
    db.from("ujian_kelas").select("ujian_id, kelas_id"),
  ]);

  const error = ujianRes.error || relasiRes.error || bankRes.error || kelasRes.error || targetRes.error;
  if (error) throw error;

  state.ujian = ujianRes.data || [];
  state.ujianSoal = relasiRes.data || [];
  state.bank = bankRes.data || [];
  state.kelas = kelasRes.data || [];
  state._targetRows = targetRes.data || [];
  state.targetKelas = new Set(state._targetRows.filter((row) => row.ujian_id === state.selectedUjianId).map((row) => row.kelas_id));

  if (state.selectedUjianId && !ujianById(state.selectedUjianId)) {
    state.selectedUjianId = null;
    state.picked.clear();
  }

  renderKategori();
  renderTargetKelas();
  renderPaket();
  renderPicker();
}

function pilihPaket(id, { bukaSoal = true } = {}) {
  state.selectedUjianId = id;
  state.picked = new Set(soalidsUntuk(id));
  state.targetKelas = new Set(state._targetRows?.filter((row) => row.ujian_id === id).map((row) => row.kelas_id) || []);

  if (bukaSoal) {
    $("search").value = "";
    $("filter-kategori").value = "";
  }

  renderPaket();
  renderTargetKelas();
  renderPicker();
}

// ------------------------------------------------------------
//  Form paket
// ------------------------------------------------------------
function resetForm() {
  state.editingId = null;
  $("form-ujian").reset();
  $("durasi").value = 60;
  $("acak").checked = false;
  $("aktif").checked = false;
  state.targetKelas.clear();
  renderTargetKelas();
  $("form-title").textContent = "Buat paket ujian";
  $("form-sub").textContent = "Paket baru belum aktif sampai Anda buka.";
  $("edit-badge").classList.add("hidden");
  $("btn-cancel").classList.add("hidden");
  $("btn-save").textContent = "Simpan paket";
}

function mulaiEdit(id) {
  const item = ujianById(id);
  if (!item) return;

  state.editingId = id;
  state.selectedUjianId = id;

  $("judul").value = item.judul;
  $("deskripsi").value = item.deskripsi || "";
  $("durasi").value = item.durasi_menit;
  $("acak").checked = !!item.acak_soal;
  $("aktif").checked = !!item.aktif;
  state.targetKelas = new Set(state._targetRows?.filter((row) => row.ujian_id === id).map((row) => row.kelas_id) || []);
  renderTargetKelas();

  $("form-title").textContent = "Edit paket ujian";
  $("form-sub").textContent = "Perubahan berlaku untuk pengerjaan berikutnya.";
  $("edit-badge").classList.remove("hidden");
  $("btn-cancel").classList.remove("hidden");
  $("btn-save").textContent = "Simpan perubahan";

  renderPaket();
  renderPicker();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

$("form-ujian").addEventListener("submit", async (event) => {
  event.preventDefault();

  const payload = {
    judul: $("judul").value.trim(),
    deskripsi: $("deskripsi").value.trim() || null,
    durasi_menit: Number($("durasi").value) || 0,
    acak_soal: $("acak").checked,
    aktif: $("aktif").checked,
  };

  if (!payload.judul) {
    showError("Nama paket wajib diisi.");
    return;
  }
  if (payload.durasi_menit < 1 || payload.durasi_menit > 600) {
    showError("Durasi harus antara 1 sampai 600 menit.");
    return;
  }

  $("btn-save").disabled = true;
  $("btn-save").textContent = "Menyimpan…";

  let baruId = null;

  if (state.editingId) {
    const { error } = await db.from("ujian").update(payload).eq("id", state.editingId);
    if (error) {
      showError(error.message);
      $("btn-save").disabled = false;
      $("btn-save").textContent = "Simpan perubahan";
      return;
    }
    try {
      await simpanTargetKelas(state.editingId);
    } catch (err) {
      showError("Paket tersimpan, tetapi target kelas gagal disimpan: " + err.message);
      $("btn-save").disabled = false;
      $("btn-save").textContent = "Simpan perubahan";
      return;
    }
    showOk("Paket diperbarui.");
  } else {
    const { data, error } = await db
      .from("ujian")
      .insert({ ...payload, created_by: state.user.id })
      .select("id")
      .single();

    if (error) {
      showError(error.message);
      $("btn-save").disabled = false;
      $("btn-save").textContent = "Simpan paket";
      return;
    }
    baruId = data.id;
    try {
      await simpanTargetKelas(baruId);
    } catch (err) {
      showError("Paket dibuat, tetapi target kelas gagal disimpan: " + err.message);
      $("btn-save").disabled = false;
      $("btn-save").textContent = "Simpan paket";
      return;
    }
    showOk("Paket dibuat. Sekarang pilih soalnya.");
  }

  const idTerpilih = baruId || state.editingId;
  resetForm();

  try {
    await loadAll();
    if (idTerpilih) pilihPaket(idTerpilih);
    else renderPaket();
  } catch (err) {
    showError("Tersimpan, tetapi daftar gagal dimuat ulang: " + err.message);
  } finally {
    $("btn-save").disabled = false;
    $("btn-save").textContent = "Simpan paket";
  }
});

$("kelas-target-list").addEventListener("change", (event) => {
  const checkbox = event.target.closest("input[data-kelas-id]");
  if (!checkbox) return;
  const id = Number(checkbox.dataset.kelasId);
  if (checkbox.checked) state.targetKelas.add(id);
  else state.targetKelas.delete(id);
});

$("btn-semua-kelas").addEventListener("click", () => {
  state.targetKelas = new Set(state.kelas.map((kelas) => kelas.id));
  renderTargetKelas();
});

$("btn-cancel").addEventListener("click", () => {
  resetForm();
  renderPaket();
});

// ------------------------------------------------------------
//  Aksi pada kartu paket
// ------------------------------------------------------------
$("daftar-paket").addEventListener("click", async (event) => {
  const card = event.target.closest("article[data-id]");
  const button = event.target.closest("button[data-action]");

  if (!button) {
    if (card) pilihPaket(Number(card.dataset.id));
    return;
  }

  const id = Number(button.dataset.id);
  const action = button.dataset.action;

  if (action === "atur") {
    pilihPaket(id);
    $("picker-title").scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }

  if (action === "edit") {
    mulaiEdit(id);
    return;
  }

  if (action === "toggle") {
    const item = ujianById(id);
    if (!item) return;

    button.disabled = true;
    const { error } = await db.from("ujian").update({ aktif: !item.aktif }).eq("id", id);
    button.disabled = false;

    if (error) {
      showError(error.message);
      return;
    }

    showOk(item.aktif ? "Paket ditutup untuk murid." : "Paket dibuka untuk murid.");
    try {
      await loadAll();
    } catch (err) {
      showError("Status tersimpan, tetapi daftar gagal dimuat ulang: " + err.message);
    }
    return;
  }

  if (action === "delete") {
    const item = ujianById(id);
    const judul = item ? item.judul : `#${id}`;

    if (
      !window.confirm(
        `Hapus paket "${judul}"?\n\nDaftar soal di dalamnya ikut terhapus, tetapi bank soal tetap aman.`
      )
    )
      return;

    button.disabled = true;
    const { error } = await db.from("ujian").delete().eq("id", id);
    button.disabled = false;

    if (error) {
      showError(error.message);
      return;
    }

    if (state.selectedUjianId === id) {
      state.selectedUjianId = null;
      state.picked.clear();
    }
    if (state.editingId === id) resetForm();

    showOk("Paket dihapus.");
    try {
      await loadAll();
    } catch (err) {
      showError("Paket terhapus, tetapi daftar gagal dimuat ulang: " + err.message);
    }
  }
});

// ------------------------------------------------------------
//  Pemilih soal
// ------------------------------------------------------------
$("soal-picker").addEventListener("change", (event) => {
  const checkbox = event.target.closest("input[data-soal-id]");
  if (!checkbox) return;

  const soalId = Number(checkbox.dataset.soalId);
  if (checkbox.checked) state.picked.add(soalId);
  else state.picked.delete(soalId);

  $("selected-count").textContent = `${state.picked.size} soal dipilih`;
  renderPicker();
});

$("btn-pilih-semua").addEventListener("click", () => {
  soalTampil().forEach((item) => state.picked.add(item.id));
  $("selected-count").textContent = `${state.picked.size} soal dipilih`;
  renderPicker();
});

$("btn-kosongkan").addEventListener("click", () => {
  state.picked.clear();
  $("selected-count").textContent = "0 soal dipilih";
  renderPicker();
});

$("search").addEventListener("input", renderPicker);
$("filter-kategori").addEventListener("change", renderPicker);

$("btn-simpan-soal").addEventListener("click", async () => {
  const id = state.selectedUjianId;
  if (!id) return;

  // Urutan mengikuti urutan di bank soal, supaya stabil.
  const ids = state.bank.filter((item) => state.picked.has(item.id)).map((item) => item.id);

  const button = $("btn-simpan-soal");
  button.disabled = true;
  button.textContent = "Menyimpan…";

  // 1. Buang centang yang dilepas (tanpa menghapus semuanya dulu,
  //    supaya kalau langkah berikutnya gagal, data lama tidak hilang).
  let hapusQuery = db.from("ujian_soal").delete().eq("ujian_id", id);
  if (ids.length > 0) hapusQuery = hapusQuery.not("soal_id", "in", `(${ids.join(",")})`);

  const { error: hapusError } = await hapusQuery;

  if (hapusError) {
    button.disabled = false;
    button.textContent = "Simpan daftar soal";
    showError(hapusError.message);
    return;
  }

  // 2. Tambah / perbarui urutan.
  if (ids.length > 0) {
    const rows = ids.map((soalId, index) => ({
      ujian_id: id,
      soal_id: soalId,
      urutan: index + 1,
    }));

    const { error: insertError } = await db
      .from("ujian_soal")
      .upsert(rows, { onConflict: "ujian_id,soal_id" });

    if (insertError) {
      button.disabled = false;
      button.textContent = "Simpan daftar soal";
      showError(insertError.message);
      return;
    }
  }

  button.disabled = false;
  button.textContent = "Simpan daftar soal";
  showOk(`Daftar soal tersimpan: ${ids.length} soal.`);

  try {
    await loadAll();
    pilihPaket(id);
  } catch (err) {
    showError("Tersimpan, tetapi daftar gagal dimuat ulang: " + err.message);
  }
});

// ------------------------------------------------------------
//  Boot + guard role
// ------------------------------------------------------------
async function boot() {
  const {
    data: { session },
  } = await db.auth.getSession();

  if (!session) {
    location.replace("index.html");
    return;
  }

  state.user = session.user;

  const { data: profile, error } = await db
    .from("profiles")
    .select("id, nama_lengkap, role")
    .eq("id", session.user.id)
    .maybeSingle();

  if (error) showError("Gagal membaca profil: " + error.message);

  if (!profile || profile.role !== "guru") {
    location.replace("app.html");
    return;
  }

  $("user-name").textContent = profile.nama_lengkap || session.user.email;
  $("user-role").textContent = "Guru";
  $("user-initials").textContent = initials(profile.nama_lengkap || session.user.email);

  try {
    await loadAll();
  } catch (err) {
    showError(
      "Gagal memuat paket ujian: " +
        err.message +
        " — pastikan 03_ujian.sql sudah dijalankan di SQL Editor."
    );
  }

  $("boot").classList.add("hidden");
  $("app").classList.remove("hidden");
  $("app").classList.add("flex");
}

$("logout").addEventListener("click", async () => {
  await db.auth.signOut();
  location.replace("index.html");
});

$("year").textContent = new Date().getFullYear();

if (!db) {
  location.replace("index.html");
} else {
  boot();
}
