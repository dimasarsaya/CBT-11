const db = window.CBT.db;
const $ = (id) => document.getElementById(id);
const state = { rows: [], hasil: [], page: 0, siswa: [], siswaPage: 0, kelas: [], importKelas: "", step: 1 };
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function alertBox(message, ok = false) {
  const box = $("alert"); box.textContent = message; box.className = `mt-6 rounded-lg border p-3 text-sm ${ok ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-rose-200 bg-rose-50 text-rose-700"}`;
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const workbook = XLSX.read(event.target.result, { type: "array" });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        resolve(XLSX.utils.sheet_to_json(sheet, { defval: "" }));
      } catch (error) { reject(error); }
    };
    reader.onerror = () => reject(new Error("File tidak dapat dibaca."));
    reader.readAsArrayBuffer(file);
  });
}

function renderPreview() {
  const visibleRows = state.rows.filter((row) => !state.importKelas || String(row.Kelas ?? row.kelas).trim() === state.importKelas);
  const perPage = 100;
  const totalPage = Math.max(1, Math.ceil(visibleRows.length / perPage));
  state.page = Math.min(state.page, totalPage - 1);
  const start = state.page * perPage;
  $("preview-count").textContent = `${visibleRows.length} dari ${state.rows.length} baris · menampilkan ${visibleRows.length ? start + 1 : 0}–${Math.min(start + perPage, visibleRows.length)}`;
  $("preview").innerHTML = visibleRows.slice(start, start + perPage).map((row) => `<tr><td class="px-3 py-2">${esc(row.NIS ?? row.nis)}</td><td class="px-3 py-2">${esc(row.Nama ?? row.nama)}</td><td class="px-3 py-2">${esc(row.Kelas ?? row.kelas)}</td><td class="px-3 py-2 text-xs text-slate-500">Siap diperiksa server</td></tr>`).join("");
  $("preview-page").textContent = `Halaman ${visibleRows.length ? state.page + 1 : 0} dari ${visibleRows.length ? totalPage : 0}`;
  $("btn-prev-preview").disabled = state.page === 0;
  $("btn-next-preview").disabled = state.page >= totalPage - 1 || !visibleRows.length;
  $("btn-import").disabled = !state.rows.length;
}

function showStep(step) {
  state.step = step;
  $("step-upload").classList.toggle("hidden", step !== 1);
  $("step-preview").classList.toggle("hidden", step !== 2);
  $("result-section").classList.toggle("hidden", step !== 3);
  document.querySelectorAll("[data-step-label]").forEach((item) => {
    const active = Number(item.dataset.stepLabel) === step;
    item.className = `rounded-lg px-3 py-2 ${active ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-500"}`;
  });
}

function renderImportKelas() {
  const kelas = [...new Set(state.rows.map((row) => String(row.Kelas ?? row.kelas).trim()).filter(Boolean))].sort();
  $("import-filter-kelas").innerHTML = '<option value="">Semua kelas</option>' + kelas.map((nama) => `<option value="${esc(nama)}">${esc(nama)}</option>`).join("");
}

function csv(rows) {
  const headers = ["NIS", "Nama", "Kelas", "Email", "Password", "Status"];
  return [headers, ...rows.map((r) => headers.map((h) => r[h] || ""))].map((row) => row.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(",")).join("\r\n");
}

async function callManage(body) {
  const { data: { session } } = await db.auth.getSession();
  const response = await fetch(`${window.CBT.supabaseUrl}/functions/v1/kelola-siswa`, { method: "POST", headers: { Authorization: `Bearer ${session.access_token}`, apikey: window.CBT.supabaseKey, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Operasi siswa gagal.");
  return result;
}

function renderSiswa() {
  const search = $("siswa-search").value.trim().toLowerCase();
  const kelas = $("siswa-kelas").value;
  if (kelas === "__none") {
    $("siswa-count").textContent = "Pilih kelas atau Semua kelas untuk menampilkan siswa";
    $("siswa-list").innerHTML = '<tr><td colspan="4" class="px-3 py-8 text-center text-xs text-slate-400">Belum ada kelas yang dipilih.</td></tr>';
    $("siswa-page").textContent = "-";
    $("btn-prev-siswa").disabled = true;
    $("btn-next-siswa").disabled = true;
    return;
  }
  const rows = state.siswa.filter((row) => (!kelas || row.kelas?.nama === kelas) && `${row.nomor_induk || ""} ${row.nama_lengkap || ""}`.toLowerCase().includes(search));
  const perPage = 100;
  const totalPage = Math.max(1, Math.ceil(rows.length / perPage));
  state.siswaPage = Math.min(state.siswaPage, totalPage - 1);
  const start = state.siswaPage * perPage;
  $("siswa-count").textContent = `${rows.length} dari ${state.siswa.length} siswa · menampilkan ${rows.length ? start + 1 : 0}–${Math.min(start + perPage, rows.length)}`;
  $("siswa-list").innerHTML = rows.slice(start, start + perPage).map((row) => `<tr><td class="px-3 py-2 font-mono text-xs">${esc(row.nomor_induk)}</td><td class="px-3 py-2">${esc(row.nama_lengkap)}</td><td class="px-3 py-2">${esc(row.kelas?.nama || "—")}</td><td class="px-3 py-2"><button data-action="edit" data-id="${row.id}" class="mr-1 rounded border border-indigo-200 px-2 py-1 text-[11px] font-semibold text-indigo-700">Edit</button><button data-action="reset" data-id="${row.id}" class="mr-1 rounded border border-amber-200 px-2 py-1 text-[11px] font-semibold text-amber-700">Reset password</button><button data-action="delete" data-id="${row.id}" class="rounded border border-rose-200 px-2 py-1 text-[11px] font-semibold text-rose-700">Hapus</button></td></tr>`).join("");
  $("siswa-page").textContent = `Halaman ${rows.length ? state.siswaPage + 1 : 0} dari ${rows.length ? totalPage : 0}`;
  $("btn-prev-siswa").disabled = state.siswaPage === 0;
  $("btn-next-siswa").disabled = state.siswaPage >= totalPage - 1 || !rows.length;
}

function renderKelasFilter() {
  $("siswa-kelas").innerHTML = '<option value="__none">Pilih kelas...</option><option value="">Semua kelas</option>' + state.kelas.map((kelas) => `<option value="${esc(kelas.nama)}">${esc(kelas.nama)}</option>`).join("");
  $("reset-kelas").innerHTML = '<option value="">Semua siswa</option>' + state.kelas.map((kelas) => `<option value="${kelas.id}">${esc(kelas.nama)}</option>`).join("");
  $("hapus-kelas").innerHTML = '<option value="">Pilih kelas</option>' + state.kelas.map((kelas) => `<option value="${kelas.id}">${esc(kelas.nama)}</option>`).join("");
}

async function loadSiswa() {
  const result = await callManage({ action: "list" });
  state.siswa = result.siswa || [];
  renderSiswa();
}

$("file").addEventListener("change", async () => {
  const file = $("file").files[0]; if (!file) return;
  $("file-name").textContent = file.name;
  try { state.rows = await readFile(file); state.page = 0; state.importKelas = ""; renderImportKelas(); renderPreview(); showStep(2); alertBox("File berhasil dibaca. Periksa pratinjau, lalu klik Buat akun siswa.", true); }
  catch (error) { state.rows = []; renderPreview(); alertBox(error.message); }
});

$("btn-prev-preview").addEventListener("click", () => { if (state.page > 0) { state.page -= 1; renderPreview(); } });
$("btn-next-preview").addEventListener("click", () => { if ((state.page + 1) * 100 < state.rows.length) { state.page += 1; renderPreview(); } });
$("import-filter-kelas").addEventListener("change", () => { state.importKelas = $("import-filter-kelas").value; state.page = 0; renderPreview(); });

$("btn-template").addEventListener("click", () => {
  const blob = new Blob(["NIS,Nama,Kelas\n9900001,Dimas Pratama,7.1\n9900002,Siti Nurhaliza,7.1\n"], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "template-siswa.csv"; link.click(); URL.revokeObjectURL(link.href);
});

$("btn-import").addEventListener("click", async () => {
  const { data: { session } } = await db.auth.getSession();
  if (!session) return location.replace("index.html");
  const button = $("btn-import"); button.disabled = true; button.textContent = "Membuat akun…";
  try {
    const response = await fetch(`${window.CBT.supabaseUrl}/functions/v1/import-siswa`, { method: "POST", headers: { Authorization: `Bearer ${session.access_token}`, apikey: window.CBT.supabaseKey, "Content-Type": "application/json" }, body: JSON.stringify({ rows: state.rows }) });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Import gagal.");
    state.hasil = body.hasil || [];
    $("result").innerHTML = state.hasil.map((r) => `<tr><td class="px-3 py-2">${esc(r.NIS)}</td><td class="px-3 py-2">${esc(r.Nama)}</td><td class="px-3 py-2">${esc(r.Kelas)}</td><td class="px-3 py-2 font-mono text-xs">${esc(r.Password || "—")}</td><td class="px-3 py-2 text-xs">${esc(r.Status)}</td></tr>`).join("");
    showStep(3); alertBox("Import selesai. Simpan daftar akun sebelum menutup halaman.", true);
  } catch (error) { alertBox(error.message); }
  button.disabled = false; button.textContent = "Buat akun siswa";
});

$("btn-download").addEventListener("click", () => { const blob = new Blob(["\ufeff" + csv(state.hasil)], { type: "text/csv;charset=utf-8" }); const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = `akun-siswa-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(link.href); });
$("btn-import-baru").addEventListener("click", () => { state.rows = []; state.hasil = []; $("file").value = ""; $("file-name").textContent = "Belum ada file dipilih"; showStep(1); });

$("btn-load-siswa").addEventListener("click", async () => { try { await loadSiswa(); alertBox("Daftar siswa berhasil dimuat.", true); } catch (error) { alertBox(error.message); } });
$("siswa-search").addEventListener("input", () => { state.siswaPage = 0; renderSiswa(); });
$("siswa-kelas").addEventListener("change", () => { state.siswaPage = 0; renderSiswa(); });
$("btn-prev-siswa").addEventListener("click", () => { if (state.siswaPage > 0) { state.siswaPage -= 1; renderSiswa(); } });
$("btn-next-siswa").addEventListener("click", () => { const kelas = $("siswa-kelas").value; const search = $("siswa-search").value.trim().toLowerCase(); const total = Math.ceil(state.siswa.filter((row) => (!kelas || row.kelas?.nama === kelas) && `${row.nomor_induk || ""} ${row.nama_lengkap || ""}`.toLowerCase().includes(search)).length / 100); if (state.siswaPage + 1 < total) { state.siswaPage += 1; renderSiswa(); } });
$("siswa-list").addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]"); if (!button) return;
  const row = state.siswa.find((item) => item.id === button.dataset.id); if (!row) return;
  try {
    if (button.dataset.action === "delete") {
      if (!confirm(`Hapus akun ${row.nomor_induk} — ${row.nama_lengkap}?`)) return;
      await callManage({ action: "delete", id: row.id }); alertBox("Akun siswa dihapus.", true);
    } else if (button.dataset.action === "reset") {
      if (!confirm(`Buat password baru untuk ${row.nama_lengkap}?`)) return;
      const result = await callManage({ action: "reset_password", id: row.id });
      alertBox(`Password baru ${row.nama_lengkap}: ${result.password}`, true);
    } else {
      const nama = prompt("Nama siswa:", row.nama_lengkap); if (nama === null) return;
      const kelas = prompt(`Kelas siswa (saat ini ${row.kelas?.nama || "kosong"}):\nIsi nama kelas, contoh 7.1`, row.kelas?.nama || ""); if (kelas === null) return;
      const found = state.kelas.find((item) => item.nama === kelas.trim());
      if (!found) throw new Error("Kelas tidak ditemukan. Gunakan nama seperti 7.1 atau 8.5.");
      await callManage({ action: "update", id: row.id, nama: nama.trim(), kelas_id: found.id }); alertBox("Data siswa diperbarui.", true);
    }
    await loadSiswa();
  } catch (error) { alertBox(error.message); }
});

$("btn-reset-semua").addEventListener("click", async () => {
  const kelasId = $("reset-kelas").value;
  const kelasNama = $("reset-kelas").selectedOptions[0]?.textContent || "semua siswa";
  if (!confirm(`Reset password untuk ${kelasNama}?\n\nPassword lama langsung tidak berlaku dan password baru akan dibuat.`)) return;
  const button = $("btn-reset-semua"); button.disabled = true; button.textContent = "Memproses…";
  try {
    const result = await callManage({ action: "reset_by_class", kelas_id: kelasId || null });
    state.hasil = result.hasil || [];
    $("result").innerHTML = state.hasil.map((r) => `<tr><td class="px-3 py-2">${esc(r.NIS)}</td><td class="px-3 py-2">${esc(r.Nama)}</td><td class="px-3 py-2">${esc(r.Kelas)}</td><td class="px-3 py-2 font-mono text-xs">${esc(r.Password || "—")}</td><td class="px-3 py-2 text-xs">${esc(r.Status)}</td></tr>`).join("");
    $("result-section").classList.remove("hidden"); alertBox(`Reset selesai untuk ${state.hasil.length} siswa. Segera unduh daftar password baru.`, true);
  } catch (error) { alertBox(error.message); }
  button.disabled = false; button.textContent = "Reset password";
});

$("btn-hapus-massal").addEventListener("click", async () => {
  const kelasId = $("hapus-kelas").value;
  const kelasNama = $("hapus-kelas").selectedOptions[0]?.textContent || "";
  if (!kelasId) { alertBox("Pilih kelas terlebih dahulu."); return; }
  const jumlah = state.siswa.filter((row) => String(row.kelas_id) === String(kelasId)).length;
  if (!confirm(`PERINGATAN! Hapus ${jumlah} siswa kelas ${kelasNama}?\n\nAkun login dan profil akan dihapus permanen.`)) return;
  const button = $("btn-hapus-massal"); button.disabled = true; button.textContent = "Menghapus…";
  try {
    const result = await callManage({ action: "delete_by_class", kelas_id: Number(kelasId) });
    state.hasil = result.hasil || [];
    $("result").innerHTML = state.hasil.map((r) => `<tr><td class="px-3 py-2">${esc(r.NIS)}</td><td class="px-3 py-2">${esc(r.Nama)}</td><td class="px-3 py-2">${esc(r.Kelas)}</td><td class="px-3 py-2 font-mono text-xs">—</td><td class="px-3 py-2 text-xs">${esc(r.Status)}</td></tr>`).join("");
    $("result-section").classList.remove("hidden"); alertBox(`Penghapusan kelas ${kelasNama} selesai.`, true); await loadSiswa();
  } catch (error) { alertBox(error.message); }
  button.disabled = false; button.textContent = "Hapus satu kelas";
});

async function boot() {
  const { data: { session } } = await db.auth.getSession(); if (!session) return location.replace("index.html");
  const { data: profile } = await db.from("profiles").select("nama_lengkap,role").eq("id", session.user.id).maybeSingle();
  if (!profile || !["guru", "admin"].includes(profile.role)) return location.replace("app.html");
  const kelas = await db.from("kelas").select("id,nama").order("urutan");
  state.kelas = kelas.data || [];
  renderKelasFilter();
  $("user-name").textContent = profile.nama_lengkap || session.user.email; $("year").textContent = new Date().getFullYear(); $("boot").classList.add("hidden"); $("app").classList.remove("hidden"); $("app").classList.add("flex");
  try { await loadSiswa(); } catch (error) { alertBox("Daftar siswa belum tersedia: " + error.message); }
}
$("logout").addEventListener("click", async () => { await db.auth.signOut(); location.replace("index.html"); });
if (db) boot(); else location.replace("index.html");
