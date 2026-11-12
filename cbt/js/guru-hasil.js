// Rekap hasil ujian untuk guru.
const db = window.CBT.db;
const $ = (id) => document.getElementById(id);
const state = { user: null, rows: [], filtered: [] };

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const initials = (name) => String(name || "?").trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase();
const tanggal = (value) => value ? new Date(value).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "—";
const namaKelas = (row) => row.profiles?.kelas?.nama || "—";
const namaMurid = (row) => row.profiles?.nama_lengkap || row.profiles?.nomor_induk || "—";
const namaUjian = (row) => row.ujian?.judul || row.kategori || "Ujian lama";

function error(message) { $("alert-error").textContent = message; $("alert-error").classList.remove("hidden"); }

function renderFilters() {
  const ujian = [...new Map(state.rows.map((r) => [r.ujian_id || `old-${r.kategori}`, namaUjian(r)])).entries()];
  const kelas = [...new Set(state.rows.map(namaKelas).filter((x) => x !== "—"))].sort();
  const oldUjian = $("filter-ujian").value;
  const oldKelas = $("filter-kelas").value;
  $("filter-ujian").innerHTML = '<option value="">Semua paket ujian</option>' + ujian.map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`).join("");
  $("filter-kelas").innerHTML = '<option value="">Semua kelas</option>' + kelas.map((x) => `<option value="${esc(x)}">${esc(x)}</option>`).join("");
  $("filter-ujian").value = ujian.some(([id]) => String(id) === oldUjian) ? oldUjian : "";
  $("filter-kelas").value = kelas.includes(oldKelas) ? oldKelas : "";
}

function render() {
  const paket = $("filter-ujian").value;
  const kelas = $("filter-kelas").value;
  const cari = $("filter-cari").value.trim().toLowerCase();
  state.filtered = state.rows.filter((row) => {
    const cocokPaket = !paket || String(row.ujian_id || `old-${row.kategori}`) === paket;
    const cocokKelas = !kelas || namaKelas(row) === kelas;
    const cocokCari = !cari || `${namaMurid(row)} ${row.profiles?.nomor_induk || ""}`.toLowerCase().includes(cari);
    return cocokPaket && cocokKelas && cocokCari;
  });
  const scores = state.filtered.map((x) => Number(x.total_skor)).filter(Number.isFinite);
  $("count").textContent = `${state.filtered.length} hasil`;
  $("average").textContent = `Rata-rata: ${scores.length ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) : "—"}`;
  $("empty").classList.toggle("hidden", state.filtered.length > 0);
  $("hasil-list").innerHTML = state.filtered.map((row) => `<tr class="hover:bg-slate-50"><td class="px-4 py-3"><p class="font-semibold text-slate-800">${esc(namaMurid(row))}</p><p class="text-xs text-slate-500">${esc(row.profiles?.nomor_induk || "—")}</p></td><td class="px-4 py-3 text-slate-600">${esc(namaKelas(row))}</td><td class="px-4 py-3 text-slate-700">${esc(namaUjian(row))}</td><td class="px-4 py-3 text-slate-600">${row.jumlah_benar ?? "—"} / ${row.jumlah_soal ?? "—"}</td><td class="px-4 py-3"><span class="font-bold ${Number(row.total_skor) >= 75 ? "text-emerald-600" : "text-rose-600"}">${row.total_skor}</span></td><td class="px-4 py-3 text-xs text-slate-500">${tanggal(row.waktu_submit)}</td><td class="px-4 py-3">${row.lewat_waktu ? '<span class="rounded-full bg-amber-100 px-2 py-1 text-[11px] font-semibold text-amber-700">Lewat waktu</span>' : '<span class="rounded-full bg-emerald-100 px-2 py-1 text-[11px] font-semibold text-emerald-700">Tepat waktu</span>'}</td></tr>`).join("");
}

async function load() {
  const { data, error: err } = await db.from("hasil_ujian").select("id, ujian_id, id_murid, kategori, total_skor, jumlah_benar, jumlah_soal, waktu_submit, lewat_waktu, profiles: id_murid ( nama_lengkap, nomor_induk, kelas:kelas_id ( nama ) ), ujian: ujian_id ( judul )").order("waktu_submit", { ascending: false });
  if (err) throw err;
  state.rows = data || [];
  renderFilters();
  render();
}

function exportCsv() {
  const header = ["Nama", "NIS", "Kelas", "Paket", "Benar", "Jumlah Soal", "Nilai", "Waktu Submit", "Status"];
  const lines = [header, ...state.filtered.map((r) => [namaMurid(r), r.profiles?.nomor_induk || "", namaKelas(r), namaUjian(r), r.jumlah_benar ?? "", r.jumlah_soal ?? "", r.total_skor, tanggal(r.waktu_submit), r.lewat_waktu ? "Lewat waktu" : "Tepat waktu"])].map((row) => row.map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(","));
  const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = `rekap-hasil-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(link.href);
}

async function boot() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) return location.replace("index.html");
  state.user = session.user;
  const { data: profile, error: profileError } = await db.from("profiles").select("nama_lengkap, role").eq("id", session.user.id).maybeSingle();
  if (profileError || !profile || profile.role !== "guru") return location.replace("app.html");
  $("user-name").textContent = profile.nama_lengkap || session.user.email;
  $("user-initials").textContent = initials(profile.nama_lengkap || session.user.email);
  try { await load(); } catch (err) { error("Gagal memuat hasil: " + err.message); }
  $("boot").classList.add("hidden"); $("app").classList.remove("hidden"); $("app").classList.add("flex");
}

["filter-ujian", "filter-kelas", "filter-cari"].forEach((id) => $(id).addEventListener(id === "filter-cari" ? "input" : "change", render));
$("btn-refresh").addEventListener("click", async () => { try { await load(); } catch (err) { error("Gagal memuat ulang: " + err.message); } });
$("btn-export").addEventListener("click", exportCsv);
$("logout").addEventListener("click", async () => { await db.auth.signOut(); location.replace("index.html"); });
$("year").textContent = new Date().getFullYear();
if (db) boot(); else location.replace("index.html");
