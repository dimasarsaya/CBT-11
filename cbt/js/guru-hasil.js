// Rekap hasil ujian untuk guru.
const db = window.CBT.db;
const $ = (id) => document.getElementById(id);
const state = { user: null, rows: [], filtered: [], relasiSoal: [] };

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const initials = (name) => String(name || "?").trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase();
const tanggal = (value) => value ? new Date(value).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "—";
const namaKelas = (row) => row.profiles?.kelas?.nama || "—";
const namaMurid = (row) => row.profiles?.nama_lengkap || row.profiles?.nomor_induk || "—";
const namaUjian = (row) => row.ujian?.judul || row.kategori || "Ujian lama";

function richHtml(value) {
  const doc = new DOMParser().parseFromString(String(value || ""), "text/html");
  const allowed = new Set(["P", "BR", "STRONG", "B", "EM", "I", "U", "OL", "UL", "LI", "SUB", "SUP", "CODE", "SPAN"]);
  doc.body.querySelectorAll("*").forEach((node) => {
    if (!allowed.has(node.tagName)) node.replaceWith(...node.childNodes);
    else [...node.attributes].forEach((attr) => node.removeAttribute(attr.name));
  });
  return doc.body.innerHTML;
}

function daftarJawaban(value) {
  return String(value || "").split(",").filter(Boolean);
}

function teksJawaban(soal, value) {
  const labels = { A: soal.opsi_a, B: soal.opsi_b, C: soal.opsi_c, D: soal.opsi_d };
  const letters = daftarJawaban(value);
  if (!letters.length) return "Tidak dijawab";
  return letters.map((letter) => `${letter} — ${labels[letter] || ""}`).join("; ");
}

function teksJawabanHtml(soal, value) {
  const labels = { A: soal.opsi_a, B: soal.opsi_b, C: soal.opsi_c, D: soal.opsi_d };
  const letters = daftarJawaban(value);
  if (!letters.length) return "Tidak dijawab";
  return letters.map((letter) => `<span class="inline-block">${esc(letter)} — ${richHtml(labels[letter] || "")}</span>`).join("; ");
}

function detailSoal(row) {
  if (!Array.isArray(row.soal_snapshot) || !row.soal_snapshot.length) return '<p class="text-xs text-amber-700">Snapshot soal tidak tersedia untuk hasil lama ini. Detail tidak ditampilkan agar tidak tertukar dengan versi bank soal terbaru.</p>';
  const rows = row.soal_snapshot.map((soal, index) => ({ urutan: index + 1, bank_soal: soal }));
  if (!rows.length || !row.jawaban) return '<p class="text-xs text-slate-500">Detail soal tidak tersedia untuk hasil lama ini.</p>';
  const jawaban = row.jawaban || {};
  return `<div class="space-y-3">${rows.map((item, index) => {
    const soal = item.bank_soal;
    if (!soal) return "";
    const rawMurid = jawaban[String(soal.id)];
    if (soal.tipe_soal === "benar_salah" && Array.isArray(soal.pernyataan)) {
      const jawabanPernyataan = rawMurid && typeof rawMurid === "object" ? rawMurid : {};
      const detail = soal.pernyataan.map((statement, statementIndex) => {
        const answer = jawabanPernyataan[String(statementIndex)] || "";
        const benarPernyataan = answer === statement.kunci;
        const teksKunci = statement.kunci === "A" ? "Benar" : "Salah";
        const teksJawabanMurid = answer ? (answer === "A" ? "Benar" : "Salah") : "Tidak dijawab";
        const poin = benarPernyataan ? Number(statement.poin || 0) : 0;
        return `<div class="grid grid-cols-[1fr_100px_100px_70px] items-center gap-2 border-t border-slate-100 px-2 py-2 text-xs"><span>${richHtml(statement.teks)}</span><span>${esc(teksJawabanMurid)}</span><span>${esc(teksKunci)}</span><span class="font-semibold ${benarPernyataan ? "text-emerald-700" : "text-rose-700"}">${poin}</span></div>`;
      }).join("");
      return `<div class="rounded-lg border border-slate-200 bg-white p-3"><p class="text-xs font-semibold text-slate-800">${index + 1}. ${richHtml(soal.pertanyaan)}</p><div class="mt-2 grid grid-cols-[1fr_100px_100px_70px] gap-2 bg-slate-50 px-2 py-2 text-[10px] font-semibold uppercase text-slate-500"><span>Pernyataan</span><span>Jawaban</span><span>Kunci</span><span>Poin</span></div>${detail}</div>`;
    }
    const murid = String(rawMurid || "");
    const kunci = String(soal.kunci_jawaban || "").replace(/\s/g, "");
    const benar = murid.replace(/\s/g, "") === kunci;
    const opsiBenar = daftarJawaban(kunci);
    const pilihanMurid = daftarJawaban(murid);
    const poin = soal.tipe_soal === "multiple"
      ? pilihanMurid.filter((letter) => opsiBenar.includes(letter)).reduce((sum, letter) => sum + Number(soal[`poin_${letter.toLowerCase()}`] || 0), 0)
      : (benar ? opsiBenar.reduce((sum, letter) => sum + Number(soal[`poin_${letter.toLowerCase()}`] || 0), 0) : 0);
    const sebagian = soal.tipe_soal === "multiple" && !benar && poin > 0;
    const status = benar ? "Benar" : sebagian ? "Sebagian benar" : "Salah";
    const warna = benar ? "emerald" : sebagian ? "amber" : "rose";
    return `<div class="rounded-lg border border-${warna}-200 bg-${warna}-50/50 p-3"><div class="flex items-start justify-between gap-3"><p class="text-xs font-semibold text-slate-800">${index + 1}. ${richHtml(soal.pertanyaan)}</p><span class="shrink-0 rounded-full bg-${warna}-100 px-2 py-0.5 text-[10px] font-bold text-${warna}-700">${status}</span></div><p class="mt-2 text-xs text-slate-600"><strong>Jawaban murid:</strong> ${teksJawabanHtml(soal, murid)}</p><p class="mt-1 text-xs text-slate-600"><strong>Kunci:</strong> ${teksJawabanHtml(soal, kunci)}</p><p class="mt-1 text-[11px] font-semibold text-${warna}-700">Poin: ${poin}</p></div>`;
  }).join("")}</div>`;
}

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
  $("hasil-list").innerHTML = state.filtered.map((row) => `<tr class="hover:bg-slate-50"><td class="px-4 py-3"><p class="font-semibold text-slate-800">${esc(namaMurid(row))}</p><p class="text-xs text-slate-500">${esc(row.profiles?.nomor_induk || "—")}</p></td><td class="px-4 py-3 text-slate-600">${esc(namaKelas(row))}</td><td class="px-4 py-3 text-slate-700">${esc(namaUjian(row))}</td><td class="px-4 py-3 text-slate-600">${row.jumlah_benar ?? "—"} / ${row.jumlah_soal ?? "—"}</td><td class="px-4 py-3"><span class="font-bold ${Number(row.total_skor) >= 75 ? "text-emerald-600" : "text-rose-600"}">${row.total_skor}</span></td><td class="px-4 py-3 text-xs text-slate-500">${tanggal(row.waktu_submit)}</td><td class="px-4 py-3">${row.lewat_waktu ? '<span class="rounded-full bg-amber-100 px-2 py-1 text-[11px] font-semibold text-amber-700">Lewat waktu</span>' : '<span class="rounded-full bg-emerald-100 px-2 py-1 text-[11px] font-semibold text-emerald-700">Tepat waktu</span>'}</td><td class="px-4 py-3"><button type="button" data-detail="${row.id}" class="rounded-md border border-indigo-200 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">Lihat</button></td></tr><tr id="detail-${row.id}" class="hidden bg-slate-50"><td colspan="8" class="px-4 py-4"><div class="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Detail jawaban</div>${detailSoal(row)}</td></tr>`).join("");
}

async function load() {
  const [hasil, relasi] = await Promise.all([
    db.from("hasil_ujian").select("id, ujian_id, id_murid, kategori, total_skor, jumlah_benar, jumlah_soal, waktu_submit, lewat_waktu, jawaban, soal_snapshot, profiles: id_murid ( nama_lengkap, nomor_induk, kelas:kelas_id ( nama ) ), ujian: ujian_id ( judul )").order("waktu_submit", { ascending: false }),
    db.from("ujian_soal").select("ujian_id, soal_id, urutan, bank_soal:soal_id ( id, pertanyaan, opsi_a, opsi_b, opsi_c, opsi_d, kunci_jawaban, tipe_soal, poin_a, poin_b, poin_c, poin_d, pernyataan )"),
  ]);
  if (hasil.error) throw hasil.error;
  if (relasi.error) throw relasi.error;
  state.rows = hasil.data || [];
  state.relasiSoal = relasi.data || [];
  renderFilters();
  render();
}

$("hasil-list").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-detail]");
  if (!button) return;
  const row = $("detail-" + button.dataset.detail);
  row.classList.toggle("hidden");
  button.textContent = row.classList.contains("hidden") ? "Lihat" : "Tutup";
});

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
