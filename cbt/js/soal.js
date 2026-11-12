// ============================================================
//  Bank Soal (khusus guru) — CRUD ke tabel public.bank_soal
// ============================================================

const db = window.CBT.db;
const $ = (id) => document.getElementById(id);
const friendly = window.CBT.friendlyError;

const state = {
  soal: [],
  editingId: null,
  user: null,
};

const LABEL = { A: "opsi_a", B: "opsi_b", C: "opsi_c", D: "opsi_d" };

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
  $("alert-error").textContent = message;
  $("alert-error").classList.remove("hidden");
}

function showOk(message) {
  $("alert-error").classList.add("hidden");
  $("alert-ok").textContent = message;
  $("alert-ok").classList.remove("hidden");
  window.clearTimeout(showOk._timer);
  showOk._timer = window.setTimeout(() => $("alert-ok").classList.add("hidden"), 2500);
}

function formatDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function setBusy(busy) {
  const button = $("btn-save");
  button.disabled = busy;
  button.textContent = busy ? "Menyimpan…" : state.editingId ? "Simpan perubahan" : "Simpan soal";
}

// ------------------------------------------------------------
//  Render
// ------------------------------------------------------------
function renderKategoriOptions() {
  const kategori = [...new Set(state.soal.map((item) => item.kategori))].sort((a, b) => a.localeCompare(b));

  // datalist pada form
  $("kategori-list").innerHTML = kategori
    .map((name) => `<option value="${esc(name)}"></option>`)
    .join("");

  // filter
  const select = $("filter-kategori");
  const current = select.value;
  select.innerHTML =
    '<option value="">Semua kategori</option>' +
    kategori.map((name) => `<option value="${esc(name)}">${esc(name)}</option>`).join("");
  select.value = kategori.includes(current) ? current : "";
}

function opsiRow(letter, text, kunci) {
  const correct = letter === kunci;
  const style = correct
    ? "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200"
    : "bg-slate-50 text-slate-600";

  return `
    <div class="flex items-start gap-2 rounded-md px-2 py-1.5 text-xs leading-relaxed ${style}">
      <span class="font-bold ${correct ? "text-emerald-700" : "text-slate-400"}">${letter}</span>
      <span class="min-w-0 break-words">${esc(text)}</span>
      ${correct ? '<span class="ml-auto shrink-0 text-[10px] font-semibold uppercase tracking-wide text-emerald-600">kunci</span>' : ""}
    </div>`;
}

function renderList() {
  const keyword = $("search").value.trim().toLowerCase();
  const kategori = $("filter-kategori").value;

  const filtered = state.soal.filter((item) => {
    const cocokKategori = !kategori || item.kategori === kategori;
    const cocokKata = !keyword || item.pertanyaan.toLowerCase().includes(keyword);
    return cocokKategori && cocokKata;
  });

  const totalKategori = new Set(state.soal.map((item) => item.kategori)).size;
  $("count").textContent = `${filtered.length} dari ${state.soal.length} soal · ${totalKategori} kategori`;

  const container = $("soal-list");

  if (state.soal.length === 0) {
    container.innerHTML = `
      <div class="rounded-xl border border-dashed border-slate-300 bg-white/60 p-10 text-center">
        <p class="text-3xl">📝</p>
        <p class="mt-3 text-sm font-semibold text-slate-700">Belum ada soal</p>
        <p class="mt-1 text-xs text-slate-500">Tambahkan soal pertama lewat formulir di samping.</p>
      </div>`;
    return;
  }

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="rounded-xl border border-dashed border-slate-300 bg-white/60 p-10 text-center">
        <p class="text-sm font-semibold text-slate-700">Tidak ada soal yang cocok</p>
        <p class="mt-1 text-xs text-slate-500">Ubah kata kunci atau pilih kategori lain.</p>
      </div>`;
    return;
  }

  container.innerHTML = filtered
    .map(
      (item) => `
      <article class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-indigo-200">
        <div class="flex items-start justify-between gap-3">
          <span class="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
            ${esc(item.kategori)}
          </span>
          <span class="shrink-0 text-[11px] text-slate-400">#${item.id} · ${formatDate(item.created_at)}</span>
        </div>

        <p class="mt-2.5 text-sm font-medium leading-relaxed text-slate-900">${esc(item.pertanyaan)}</p>

        <div class="mt-3 grid gap-1.5 sm:grid-cols-2">
          ${opsiRow("A", item.opsi_a, item.kunci_jawaban)}
          ${opsiRow("B", item.opsi_b, item.kunci_jawaban)}
          ${opsiRow("C", item.opsi_c, item.kunci_jawaban)}
          ${opsiRow("D", item.opsi_d, item.kunci_jawaban)}
        </div>

        <div class="mt-3 flex items-center justify-end gap-1.5 border-t border-slate-100 pt-3">
          <button type="button" data-action="edit" data-id="${item.id}"
            class="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-indigo-300 hover:text-indigo-700">
            Edit
          </button>
          <button type="button" data-action="delete" data-id="${item.id}"
            class="rounded-md border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50">
            Hapus
          </button>
        </div>
      </article>`
    )
    .join("");
}

// ------------------------------------------------------------
//  Data
// ------------------------------------------------------------
async function loadSoal() {
  const { data, error } = await db
    .from("bank_soal")
    .select("id, pertanyaan, opsi_a, opsi_b, opsi_c, opsi_d, kunci_jawaban, kategori, created_at")
    .order("kategori", { ascending: true })
    .order("id", { ascending: false });

  if (error) throw error;

  state.soal = data || [];
  renderKategoriOptions();
  renderList();
}

function resetForm() {
  state.editingId = null;
  $("form-soal").reset();
  $("kunci").value = "A";
  $("form-title").textContent = "Tambah soal";
  $("form-sub").textContent = "Soal baru masuk ke bank soal.";
  $("edit-badge").classList.add("hidden");
  $("btn-cancel").classList.add("hidden");
  $("btn-save").textContent = "Simpan soal";
}

function startEdit(id) {
  const item = state.soal.find((row) => row.id === id);
  if (!item) return;

  state.editingId = id;
  $("kategori").value = item.kategori;
  $("pertanyaan").value = item.pertanyaan;
  $("opsi_a").value = item.opsi_a;
  $("opsi_b").value = item.opsi_b;
  $("opsi_c").value = item.opsi_c;
  $("opsi_d").value = item.opsi_d;
  $("kunci").value = item.kunci_jawaban;

  $("form-title").textContent = `Edit soal #${item.id}`;
  $("form-sub").textContent = "Perubahan akan menimpa soal ini.";
  $("edit-badge").classList.remove("hidden");
  $("btn-cancel").classList.remove("hidden");
  $("btn-save").textContent = "Simpan perubahan";

  $("form-soal").scrollIntoView({ behavior: "smooth", block: "start" });
  $("pertanyaan").focus({ preventScroll: true });
}

// ------------------------------------------------------------
//  Aksi form
// ------------------------------------------------------------
$("form-soal").addEventListener("submit", async (event) => {
  event.preventDefault();

  const payload = {
    kategori: $("kategori").value.trim(),
    pertanyaan: $("pertanyaan").value.trim(),
    opsi_a: $("opsi_a").value.trim(),
    opsi_b: $("opsi_b").value.trim(),
    opsi_c: $("opsi_c").value.trim(),
    opsi_d: $("opsi_d").value.trim(),
    kunci_jawaban: $("kunci").value,
  };

  const kosong = Object.entries(payload).find(([, value]) => !value);
  if (kosong) {
    showError("Semua kolom wajib diisi, termasuk kategori dan kunci jawaban.");
    return;
  }

  setBusy(true);
  $("alert-error").classList.add("hidden");

  const query = state.editingId
    ? db.from("bank_soal").update(payload).eq("id", state.editingId)
    : db.from("bank_soal").insert({ ...payload, created_by: state.user.id });

  const { error } = await query;

  setBusy(false);

  if (error) {
    showError(friendly(error.message));
    return;
  }

  showOk(state.editingId ? "Soal berhasil diperbarui." : "Soal berhasil ditambahkan.");
  resetForm();

  try {
    await loadSoal();
  } catch (err) {
    showError("Soal tersimpan, tetapi daftar gagal dimuat ulang: " + err.message);
  }
});

$("btn-cancel").addEventListener("click", resetForm);

$("search").addEventListener("input", renderList);
$("filter-kategori").addEventListener("change", renderList);

// Delegasi tombol edit/hapus
$("soal-list").addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const id = Number(button.dataset.id);

  if (button.dataset.action === "edit") {
    startEdit(id);
    return;
  }

  if (button.dataset.action === "delete") {
    const item = state.soal.find((row) => row.id === id);
    const ringkas = item ? item.pertanyaan.slice(0, 60) + (item.pertanyaan.length > 60 ? "…" : "") : `#${id}`;

    if (!window.confirm(`Hapus soal ini?\n\n"${ringkas}"\n\nTindakan ini tidak bisa dibatalkan.`)) return;

    button.disabled = true;
    const { error } = await db.from("bank_soal").delete().eq("id", id);
    button.disabled = false;

    if (error) {
      showError(friendly(error.message));
      return;
    }

    if (state.editingId === id) resetForm();
    showOk("Soal dihapus.");

    try {
      await loadSoal();
    } catch (err) {
      showError("Soal terhapus, tetapi daftar gagal dimuat ulang: " + err.message);
    }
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

  if (error) {
    showError("Gagal membaca profil: " + friendly(error.message));
  }

  if (!profile || profile.role !== "guru") {
    location.replace("app.html");
    return;
  }

  $("user-name").textContent = profile.nama_lengkap || session.user.email;
  $("user-role").textContent = "Guru";
  $("user-initials").textContent = initials(profile.nama_lengkap || session.user.email);

  try {
    await loadSoal();
  } catch (err) {
    showError("Gagal memuat bank soal: " + friendly(err.message));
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
