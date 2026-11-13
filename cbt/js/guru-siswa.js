const db = window.CBT.db;
const $ = (id) => document.getElementById(id);
const state = { rows: [], hasil: [], page: 0 };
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
  const perPage = 100;
  const totalPage = Math.max(1, Math.ceil(state.rows.length / perPage));
  state.page = Math.min(state.page, totalPage - 1);
  const start = state.page * perPage;
  $("preview-count").textContent = `${state.rows.length} baris terbaca · menampilkan ${state.rows.length ? start + 1 : 0}–${Math.min(start + perPage, state.rows.length)}`;
  $("preview").innerHTML = state.rows.slice(start, start + perPage).map((row) => `<tr><td class="px-3 py-2">${esc(row.NIS ?? row.nis)}</td><td class="px-3 py-2">${esc(row.Nama ?? row.nama)}</td><td class="px-3 py-2">${esc(row.Kelas ?? row.kelas)}</td><td class="px-3 py-2 text-xs text-slate-500">Siap diperiksa server</td></tr>`).join("");
  $("preview-page").textContent = `Halaman ${state.rows.length ? state.page + 1 : 0} dari ${state.rows.length ? totalPage : 0}`;
  $("btn-prev-preview").disabled = state.page === 0;
  $("btn-next-preview").disabled = state.page >= totalPage - 1 || !state.rows.length;
  $("btn-import").disabled = !state.rows.length;
}

function csv(rows) {
  const headers = ["NIS", "Nama", "Kelas", "Email", "Password", "Status"];
  return [headers, ...rows.map((r) => headers.map((h) => r[h] || ""))].map((row) => row.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(",")).join("\r\n");
}

$("file").addEventListener("change", async () => {
  const file = $("file").files[0]; if (!file) return;
  $("file-name").textContent = file.name;
  try { state.rows = await readFile(file); state.page = 0; renderPreview(); alertBox("File berhasil dibaca. Periksa pratinjau, lalu klik Buat akun siswa.", true); }
  catch (error) { state.rows = []; renderPreview(); alertBox(error.message); }
});

$("btn-prev-preview").addEventListener("click", () => { if (state.page > 0) { state.page -= 1; renderPreview(); } });
$("btn-next-preview").addEventListener("click", () => { if ((state.page + 1) * 100 < state.rows.length) { state.page += 1; renderPreview(); } });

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
    $("result-section").classList.remove("hidden"); alertBox("Import selesai. Simpan daftar akun sebelum menutup halaman.", true);
  } catch (error) { alertBox(error.message); }
  button.disabled = false; button.textContent = "Buat akun siswa";
});

$("btn-download").addEventListener("click", () => { const blob = new Blob(["\ufeff" + csv(state.hasil)], { type: "text/csv;charset=utf-8" }); const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = `akun-siswa-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(link.href); });

async function boot() {
  const { data: { session } } = await db.auth.getSession(); if (!session) return location.replace("index.html");
  const { data: profile } = await db.from("profiles").select("nama_lengkap,role").eq("id", session.user.id).maybeSingle();
  if (!profile || profile.role !== "guru") return location.replace("app.html");
  $("user-name").textContent = profile.nama_lengkap || session.user.email; $("year").textContent = new Date().getFullYear(); $("boot").classList.add("hidden"); $("app").classList.remove("hidden"); $("app").classList.add("flex");
}
$("logout").addEventListener("click", async () => { await db.auth.signOut(); location.replace("index.html"); });
if (db) boot(); else location.replace("index.html");
