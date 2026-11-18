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
  gambarUrl: null,
  gambarPath: null,
  gambarBaru: null,
  hapusGambar: false,
  selectedIds: new Set(),
  importRows: [],
  pernyataan: [],
};

const editors = {};
const EDITOR_FIELDS = ["pertanyaan", "opsi_a", "opsi_b", "opsi_c", "opsi_d"];

function initEditors() {
  const toolbar = [["bold", "italic", "underline"], [{ list: "ordered" }, { list: "bullet" }], ["clean"]];
  EDITOR_FIELDS.forEach((field) => {
    editors[field] = new Quill(`#editor-${field}`, {
      theme: "snow",
      placeholder: field === "pertanyaan" ? "Tulis pertanyaan di sini…" : `Pilihan ${field.slice(-1).toUpperCase()}`,
      modules: { toolbar: field === "pertanyaan" ? toolbar : false },
    });
  });
}

function editorValue(field) {
  const html = editors[field]?.root.innerHTML || "";
  return html === "<p><br></p>" ? "" : html.trim();
}

function setEditorValue(field, value) {
  editors[field]?.clipboard.dangerouslyPasteHTML(String(value || ""));
}

function plainText(value) {
  const doc = new DOMParser().parseFromString(String(value || ""), "text/html");
  return (doc.body.textContent || "").replace(/\s+/g, " ").trim();
}

function richHtml(value) {
  const doc = new DOMParser().parseFromString(String(value || ""), "text/html");
  const allowed = new Set(["P", "BR", "STRONG", "B", "EM", "I", "U", "OL", "UL", "LI", "SUB", "SUP", "CODE", "SPAN"]);
  doc.body.querySelectorAll("*").forEach((node) => {
    if (!allowed.has(node.tagName)) node.replaceWith(...node.childNodes);
    else [...node.attributes].forEach((attr) => node.removeAttribute(attr.name));
  });
  return doc.body.innerHTML;
}

function importHeader(value) {
  return String(value || "").toLowerCase().replace(/[\s_-]+/g, "");
}

function importValue(row, ...names) {
  const entries = Object.entries(row);
  const found = entries.find(([key]) => names.includes(importHeader(key)));
  return found ? String(found[1] ?? "").trim() : "";
}

function normalizeImportType(value) {
  const type = importHeader(value);
  if (["multiple", "multipleanswer"].includes(type)) return "multiple";
  if (["benarsalah", "benar/salah", "truefalse"].includes(type)) return "benar_salah";
  return "tunggal";
}

function validateImportRow(raw, index) {
  const kategori = importValue(raw, "kategori");
  const tipe_soal = normalizeImportType(importValue(raw, "tipesoal", "tipe"));
  const pertanyaan = importValue(raw, "pertanyaan", "soal");
  let opsi_a = importValue(raw, "opsia", "a");
  let opsi_b = importValue(raw, "opsib", "b");
  let opsi_c = importValue(raw, "opsic", "c");
  let opsi_d = importValue(raw, "opsid", "d");
  let kunci_jawaban = importValue(raw, "kuncijawaban", "kunci").toUpperCase().replace(/\s+/g, "");
  const poin = ["a", "b", "c", "d"].map((letter) => Number(importValue(raw, `po${letter}`, `poin${letter}`) || 0));
  const errors = [];

  if (!kategori) errors.push("kategori kosong");
  if (!pertanyaan) errors.push("pertanyaan kosong");
  if (tipe_soal === "benar_salah") { opsi_a = "Benar"; opsi_b = "Salah"; opsi_c = "—"; opsi_d = "—"; }
  if (!opsi_a || !opsi_b || !opsi_c || !opsi_d) errors.push("opsi belum lengkap");
  if (tipe_soal === "multiple") {
    kunci_jawaban = [...new Set(kunci_jawaban.split(",").filter((letter) => "ABCD".includes(letter)))].sort().join(",");
    if (!kunci_jawaban) errors.push("kunci multiple tidak valid");
  } else if (!/^[ABCD]$/.test(kunci_jawaban) || (tipe_soal === "benar_salah" && !["A", "B"].includes(kunci_jawaban))) errors.push("kunci tidak valid");
  if (poin.some((value) => !Number.isFinite(value) || value < 0)) errors.push("poin tidak valid");
  if (poin.every((value) => value === 0)) errors.push("minimal satu poin harus lebih dari 0");

  return { row: { kategori, tipe_soal, pertanyaan, opsi_a, opsi_b, opsi_c, opsi_d, kunci_jawaban, poin_a: poin[0], poin_b: poin[1], poin_c: poin[2], poin_d: poin[3], created_by: state.user?.id }, line: index + 2, error: errors.join(", ") };
}

function renderImportPreview() {
  const valid = state.importRows.filter((item) => !item.error).length;
  $("import-soal-count").textContent = `${state.importRows.length} baris terbaca · ${valid} siap diimport`;
  $("preview-soal-import").innerHTML = state.importRows.slice(0, 100).map((item) => `<tr><td class="px-3 py-2">${item.line}</td><td class="px-3 py-2">${esc(item.row.kategori)}</td><td class="px-3 py-2">${esc(item.row.tipe_soal)}</td><td class="max-w-xs px-3 py-2">${esc(plainText(item.row.pertanyaan))}</td><td class="px-3 py-2">${esc(item.row.kunci_jawaban)}</td><td class="px-3 py-2">${item.row.poin_a + item.row.poin_b + item.row.poin_c + item.row.poin_d}</td><td class="px-3 py-2 ${item.error ? "text-rose-600" : "text-emerald-600"}">${esc(item.error || "Siap")}</td></tr>`).join("");
  $("btn-import-soal").disabled = !valid;
}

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
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.remove("hidden");
  toast.classList.remove("opacity-0");
  window.clearTimeout(showOk._toastTimer);
  showOk._toastTimer = window.setTimeout(() => {
    toast.classList.add("opacity-0");
    window.setTimeout(() => toast.classList.add("hidden"), 250);
  }, 3000);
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
  const correct = String(kunci || "").split(",").includes(letter);
  const style = correct
    ? "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200"
    : "bg-slate-50 text-slate-600";

  return `
    <div class="flex items-start gap-2 rounded-md px-2 py-1.5 text-xs leading-relaxed ${style}">
       <span class="font-bold ${correct ? "text-emerald-700" : "text-slate-400"}">${letter}</span>
       <span class="min-w-0 break-words">${richHtml(text)}</span>
      ${correct ? '<span class="ml-auto shrink-0 text-[10px] font-semibold uppercase tracking-wide text-emerald-600">kunci</span>' : ""}
    </div>`;
}

function pernyataanPreview(item) {
  const rows = Array.isArray(item.pernyataan) ? item.pernyataan : [];
  if (!rows.length) return '<p class="col-span-full text-xs text-amber-600">Belum ada pernyataan. Klik Edit untuk menambahkannya.</p>';
  return `<div class="col-span-full overflow-hidden rounded-lg border border-slate-200"><div class="grid grid-cols-[1fr_80px_80px] bg-slate-50 px-2 py-2 text-[11px] font-semibold text-slate-500"><span>Pernyataan</span><span class="text-center">Benar</span><span class="text-center">Salah</span></div>${rows.map((row) => `<div class="grid grid-cols-[1fr_80px_80px] items-center border-t border-slate-100 px-2 py-2 text-xs"><span>${richHtml(row.teks)}</span><span class="text-center font-bold ${row.kunci === "A" ? "text-emerald-600" : "text-slate-300"}">${row.kunci === "A" ? "✓" : "—"}</span><span class="text-center font-bold ${row.kunci === "B" ? "text-emerald-600" : "text-slate-300"}">${row.kunci === "B" ? "✓" : "—"}</span></div>`).join("")}<p class="px-2 py-1.5 text-[10px] text-slate-400">Poin dihitung per pernyataan</p></div>`;
}

function renderList() {
  const keyword = $("search").value.trim().toLowerCase();
  const kategori = $("filter-kategori").value;
  const tipe = $("filter-tipe").value;
  const urutan = $("sort-soal").value;

  const filtered = state.soal.filter((item) => {
    const cocokKategori = !kategori || item.kategori === kategori;
    const cocokTipe = !tipe || (item.tipe_soal || "tunggal") === tipe;
    const cocokKata = !keyword || plainText(item.pertanyaan).toLowerCase().includes(keyword);
    return cocokKategori && cocokTipe && cocokKata;
  }).sort((a, b) => {
    if (urutan === "terlama") return Number(a.id) - Number(b.id);
    if (urutan === "nomor") return Number(a.id) - Number(b.id);
    return Number(b.id) - Number(a.id);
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
    renderBulkBar();
    return;
  }

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="rounded-xl border border-dashed border-slate-300 bg-white/60 p-10 text-center">
        <p class="text-sm font-semibold text-slate-700">Tidak ada soal yang cocok</p>
        <p class="mt-1 text-xs text-slate-500">Ubah kata kunci atau pilih kategori lain.</p>
      </div>`;
    renderBulkBar();
    return;
  }

  container.innerHTML = filtered
    .map(
      (item) => `
      <article class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-indigo-200">
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-center gap-2"><input type="checkbox" data-select-soal="${item.id}" ${state.selectedIds.has(item.id) ? "checked" : ""} class="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" /><span class="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">${esc(item.kategori)}</span></div>
          <span class="shrink-0 text-[11px] text-slate-400">#${item.id} · ${formatDate(item.created_at)}</span>
        </div>

        <div class="mt-2.5 text-sm font-medium leading-relaxed text-slate-900">${richHtml(item.pertanyaan)}</div>
        ${item.gambar_url ? `<img src="${esc(item.gambar_url)}" alt="Gambar soal" class="mt-3 max-h-56 rounded-lg border border-slate-200 object-contain" />` : ""}

         <div class="mt-3 grid gap-1.5 sm:grid-cols-2">
            ${item.tipe_soal === "benar_salah" ? pernyataanPreview(item) : `${opsiRow("A", item.opsi_a, item.kunci_jawaban)}${opsiRow("B", item.opsi_b, item.kunci_jawaban)}${opsiRow("C", item.opsi_c, item.kunci_jawaban)}${opsiRow("D", item.opsi_d, item.kunci_jawaban)}<p class="col-span-full text-[10px] text-slate-400">${esc(item.tipe_soal === "multiple" ? "Multiple answer" : "Pilihan tunggal")} · poin: A ${item.poin_a ?? 0}, B ${item.poin_b ?? 0}, C ${item.poin_c ?? 0}, D ${item.poin_d ?? 0}</p>`}
         </div>

        <div class="mt-3 flex items-center justify-end gap-1.5 border-t border-slate-100 pt-3">
           <button type="button" data-action="edit" data-id="${item.id}"
             class="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-indigo-300 hover:text-indigo-700">
             Edit
           </button>
           <button type="button" data-action="duplicate" data-id="${item.id}"
             class="rounded-md border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-50">
             Duplikat
           </button>
           <button type="button" data-action="delete" data-id="${item.id}"
            class="rounded-md border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50">
            Hapus
          </button>
        </div>
      </article>`
    )
    .join("");
  renderBulkBar();
}

function renderBulkBar() {
  const count = state.selectedIds.size;
  $("bulk-bar").classList.toggle("hidden", count === 0);
  $("bulk-count").textContent = `${count} soal dipilih`;
}

// ------------------------------------------------------------
//  Data
// ------------------------------------------------------------
async function loadSoal() {
  const { data, error } = await db
    .from("bank_soal")
    .select("id, pertanyaan, opsi_a, opsi_b, opsi_c, opsi_d, kunci_jawaban, kategori, tipe_soal, poin_a, poin_b, poin_c, poin_d, pernyataan, gambar_url, gambar_path, created_at")
    .order("kategori", { ascending: true })
    .order("id", { ascending: false });

  if (error) throw error;

  state.soal = data || [];
  state.selectedIds = new Set([...state.selectedIds].filter((id) => state.soal.some((item) => item.id === id)));
  renderKategoriOptions();
  renderList();
}

function resetForm() {
  state.editingId = null;
  $("form-soal").reset();
  EDITOR_FIELDS.forEach((field) => setEditorValue(field, ""));
  state.pernyataan = [];
  $("kunci").value = "A";
  $("tipe_soal").value = "tunggal";
  ["poin_a", "poin_b", "poin_c", "poin_d"].forEach((id, i) => { $(id).value = i === 0 ? 1 : 0; });
  $("kunci-multiple").querySelectorAll("input").forEach((input) => { input.checked = false; });
  state.gambarUrl = null;
  state.gambarPath = null;
  state.gambarBaru = null;
  state.hapusGambar = false;
  $("gambar").value = "";
  renderGambarPreview();
  updateKeyFields();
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
  $("tipe_soal").value = item.tipe_soal || "tunggal";
  setEditorValue("pertanyaan", item.pertanyaan);
  setEditorValue("opsi_a", item.opsi_a);
  setEditorValue("opsi_b", item.opsi_b);
  setEditorValue("opsi_c", item.opsi_c);
  setEditorValue("opsi_d", item.opsi_d);
  $("kunci").value = item.kunci_jawaban;
  state.pernyataan = Array.isArray(item.pernyataan) ? item.pernyataan : [];
  state.gambarUrl = item.gambar_url || null;
  state.gambarPath = item.gambar_path || null;
  state.gambarBaru = null;
  state.hapusGambar = false;
  $("gambar").value = "";
  renderGambarPreview();
  $("kunci-benar-salah").value = item.kunci_jawaban === "B" ? "B" : "A";
  $("kunci-multiple").querySelectorAll("input").forEach((input) => {
    input.checked = String(item.kunci_jawaban || "").split(",").includes(input.value);
  });
  ["a", "b", "c", "d"].forEach((letter) => { $("poin_" + letter).value = item["poin_" + letter] ?? 0; });
  updateKeyFields();

  $("form-title").textContent = `Edit soal #${item.id}`;
  $("form-sub").textContent = "Perubahan akan menimpa soal ini.";
  $("edit-badge").classList.remove("hidden");
  $("btn-cancel").classList.remove("hidden");
  $("btn-save").textContent = "Simpan perubahan";

  $("form-soal").scrollIntoView({ behavior: "smooth", block: "start" });
  editors.pertanyaan?.focus();
}

function updateKeyFields() {
  const tipe = $("tipe_soal").value;
  $("kunci").classList.toggle("hidden", tipe !== "tunggal");
  $("kunci-multiple").classList.toggle("hidden", tipe !== "multiple");
  $("kunci-benar-salah").classList.toggle("hidden", tipe !== "benar_salah");
  $("kunci-section").classList.toggle("hidden", tipe === "benar_salah");
  $("poin-section").classList.toggle("hidden", tipe === "benar_salah");
  $("opsi-section").classList.toggle("hidden", tipe === "benar_salah");
  $("pernyataan-section").classList.toggle("hidden", tipe !== "benar_salah");
  ["c", "d"].forEach((letter) => {
    $("opsi-row-" + letter).classList.toggle("hidden", tipe === "benar_salah");
    $("poin-row-" + letter).classList.toggle("hidden", tipe === "benar_salah");
  });
  $("kunci-hint").textContent = tipe === "multiple"
    ? "Centang semua pilihan yang benar. Jawaban harus lengkap untuk mendapat poin."
    : tipe === "benar_salah" ? "A = Benar, B = Salah." : "Pilih satu jawaban yang benar.";
  if (tipe === "benar_salah") {
    if (!state.pernyataan.length) state.pernyataan = [{ teks: "", kunci: "A", poin: 1 }];
    renderPernyataan();
    setEditorValue("opsi_a", "Benar");
    setEditorValue("opsi_b", "Salah");
    setEditorValue("opsi_c", "—");
    setEditorValue("opsi_d", "—");
  } else {
    if (plainText(editorValue("opsi_c")) === "—") setEditorValue("opsi_c", "");
    if (plainText(editorValue("opsi_d")) === "—") setEditorValue("opsi_d", "");
  }
}

function renderPernyataan() {
  $("pernyataan-list").innerHTML = state.pernyataan.map((item, index) => `<div class="rounded-lg border border-slate-200 bg-slate-50 p-2"><div class="flex gap-2"><input data-pernyataan-text="${index}" value="${esc(item.teks || "")}" placeholder="Teks pernyataan ${index + 1}" class="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-2 text-xs" /><button type="button" data-pernyataan-hapus="${index}" class="rounded-md px-2 text-xs font-bold text-rose-600">×</button></div><div class="mt-2 flex items-center gap-2 text-xs"><select data-pernyataan-kunci="${index}" class="rounded-md border border-slate-300 bg-white px-2 py-1.5"><option value="A" ${item.kunci === "A" ? "selected" : ""}>Benar</option><option value="B" ${item.kunci === "B" ? "selected" : ""}>Salah</option></select><label class="text-slate-500">Poin <input data-pernyataan-poin="${index}" type="number" min="0" step="0.01" value="${item.poin ?? 1}" class="ml-1 w-20 rounded-md border border-slate-300 px-2 py-1.5" /></label></div></div>`).join("");
}

$("btn-tambah-pernyataan").addEventListener("click", () => { state.pernyataan.push({ teks: "", kunci: "A", poin: 1 }); renderPernyataan(); });
$("pernyataan-list").addEventListener("input", (event) => { const text = event.target.closest("input[data-pernyataan-text]"); const point = event.target.closest("input[data-pernyataan-poin]"); if (text) state.pernyataan[Number(text.dataset.pernyataanText)].teks = text.value; if (point) state.pernyataan[Number(point.dataset.pernyataanPoin)].poin = Number(point.value) || 0; });
$("pernyataan-list").addEventListener("change", (event) => { const select = event.target.closest("select[data-pernyataan-kunci]"); if (select) state.pernyataan[Number(select.dataset.pernyataanKunci)].kunci = select.value; });
$("pernyataan-list").addEventListener("click", (event) => { const button = event.target.closest("button[data-pernyataan-hapus]"); if (!button) return; state.pernyataan.splice(Number(button.dataset.pernyataanHapus), 1); renderPernyataan(); });

async function uploadGambar(file) {
  const ext = file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const path = `${state.user.id}/${Date.now()}-${crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)}.${ext}`;
  const { error } = await db.storage.from("soal-images").upload(path, file, {
    cacheControl: "3600",
    contentType: file.type,
    upsert: false,
  });
  if (error) throw error;
  const { data } = db.storage.from("soal-images").getPublicUrl(path);
  return { path, url: data.publicUrl };
}

function renderGambarPreview() {
  const url = state.gambarBaru ? URL.createObjectURL(state.gambarBaru) : (state.hapusGambar ? null : state.gambarUrl);
  $("gambar-preview-wrap").classList.toggle("hidden", !url);
  if (url) $("gambar-preview").src = url;
}

$("gambar").addEventListener("change", () => {
  const file = $("gambar").files[0];
  if (!file) return;
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
    showError("Gunakan gambar JPG, PNG, atau WebP.");
    $("gambar").value = "";
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    showError("Ukuran gambar maksimal 5 MB.");
    $("gambar").value = "";
    return;
  }
  state.gambarBaru = file;
  state.hapusGambar = false;
  renderGambarPreview();
});

$("btn-hapus-gambar").addEventListener("click", () => {
  state.gambarBaru = null;
  state.hapusGambar = true;
  $("gambar").value = "";
  renderGambarPreview();
});

$("tipe_soal").addEventListener("change", updateKeyFields);

// ------------------------------------------------------------
//  Aksi form
// ------------------------------------------------------------
$("form-soal").addEventListener("submit", async (event) => {
  event.preventDefault();

  const payload = {
    kategori: $("kategori").value.trim(),
    pertanyaan: editorValue("pertanyaan"),
    opsi_a: editorValue("opsi_a"),
    opsi_b: editorValue("opsi_b"),
    opsi_c: editorValue("opsi_c"),
    opsi_d: editorValue("opsi_d"),
    tipe_soal: $("tipe_soal").value,
    kunci_jawaban: $("tipe_soal").value === "multiple"
      ? [...$("kunci-multiple").querySelectorAll("input:checked")].map((input) => input.value).join(",")
      : $("tipe_soal").value === "benar_salah" ? $("kunci-benar-salah").value : $("kunci").value,
    poin_a: Number($("poin_a").value) || 0,
    poin_b: Number($("poin_b").value) || 0,
    poin_c: Number($("poin_c").value) || 0,
    poin_d: Number($("poin_d").value) || 0,
    pernyataan: $("tipe_soal").value === "benar_salah" ? state.pernyataan.map((item) => ({ teks: String(item.teks || "").trim(), kunci: item.kunci === "B" ? "B" : "A", poin: Number(item.poin) || 0 })) : [],
  };

  if (payload.tipe_soal === "benar_salah") {
    payload.opsi_a = "Benar";
    payload.opsi_b = "Salah";
    payload.opsi_c = "—";
    payload.opsi_d = "—";
    payload.kunci_jawaban = "A";
    payload.poin_a = payload.pernyataan.reduce((total, item) => total + item.poin, 0);
    payload.poin_b = 0;
    payload.poin_c = 0;
    payload.poin_d = 0;
  }

  const kosong = [payload.kategori, payload.pertanyaan].some((value) => !value) || (payload.tipe_soal !== "benar_salah" && [payload.opsi_a, payload.opsi_b, payload.opsi_c, payload.opsi_d].some((value) => !value));
  const poinTidakValid = [payload.poin_a, payload.poin_b, payload.poin_c, payload.poin_d].some((value) => value < 0);
  if (payload.tipe_soal === "benar_salah" && (!payload.pernyataan.length || payload.pernyataan.some((item) => !item.teks || item.poin <= 0))) {
    showError("Isi setiap pernyataan, kunci, dan poin lebih dari 0.");
    return;
  }
  if (kosong || !payload.kunci_jawaban || poinTidakValid) {
    showError("Semua kolom wajib diisi, termasuk kategori dan kunci jawaban.");
    return;
  }


  setBusy(true);
  $("alert-error").classList.add("hidden");

  try {
    if (state.gambarBaru) {
      const uploaded = await uploadGambar(state.gambarBaru);
      payload.gambar_path = uploaded.path;
      payload.gambar_url = uploaded.url;
    } else if (state.hapusGambar) {
      payload.gambar_path = null;
      payload.gambar_url = null;
    } else {
      payload.gambar_path = state.gambarPath;
      payload.gambar_url = state.gambarUrl;
    }
  } catch (error) {
    setBusy(false);
    showError("Gambar gagal diunggah: " + friendly(error.message));
    return;
  }

  const query = state.editingId
    ? db.from("bank_soal").update(payload).eq("id", state.editingId)
    : db.from("bank_soal").insert({ ...payload, created_by: state.user.id });

  const { error } = await query;

  setBusy(false);

  if (error) {
    showError(friendly(error.message));
    return;
  }

  if (state.gambarPath && (state.gambarBaru || state.hapusGambar) && state.gambarPath !== payload.gambar_path) {
    await db.storage.from("soal-images").remove([state.gambarPath]);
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
$("filter-tipe").addEventListener("change", renderList);
$("sort-soal").addEventListener("change", renderList);

// Delegasi tombol edit/hapus
$("soal-list").addEventListener("click", async (event) => {
  const checkbox = event.target.closest("input[data-select-soal]");
  if (checkbox) {
    const id = Number(checkbox.dataset.selectSoal);
    if (checkbox.checked) state.selectedIds.add(id);
    else state.selectedIds.delete(id);
    renderBulkBar();
    return;
  }
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const id = Number(button.dataset.id);

  if (button.dataset.action === "edit") {
    startEdit(id);
    return;
  }

  if (button.dataset.action === "duplicate") {
    const item = state.soal.find((row) => row.id === id);
    if (!item) return;
    if (!window.confirm("Buat salinan soal ini? Gambar tidak disalin otomatis.")) return;

    button.disabled = true;
    const salinan = {
      kategori: item.kategori,
      pertanyaan: `${item.pertanyaan}<p>(Salinan)</p>`,
      opsi_a: item.opsi_a,
      opsi_b: item.opsi_b,
      opsi_c: item.opsi_c,
      opsi_d: item.opsi_d,
      kunci_jawaban: item.kunci_jawaban,
      tipe_soal: item.tipe_soal || "tunggal",
      poin_a: item.poin_a ?? 1,
      poin_b: item.poin_b ?? 0,
      poin_c: item.poin_c ?? 0,
      poin_d: item.poin_d ?? 0,
      pernyataan: item.pernyataan || [],
      created_by: state.user.id,
    };
    const { error } = await db.from("bank_soal").insert(salinan);
    button.disabled = false;

    if (error) {
      showError(friendly(error.message));
      return;
    }
    showOk("Soal berhasil diduplikat. Silakan edit angkanya atau teksnya.");
    try {
      await loadSoal();
    } catch (err) {
      showError("Duplikat tersimpan, tetapi daftar gagal dimuat ulang: " + err.message);
    }
    return;
  }

  if (button.dataset.action === "delete") {
    const item = state.soal.find((row) => row.id === id);
    const ringkas = item ? plainText(item.pertanyaan).slice(0, 60) + (plainText(item.pertanyaan).length > 60 ? "…" : "") : `#${id}`;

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

$("btn-bulk-batal").addEventListener("click", () => { state.selectedIds.clear(); renderList(); });

$("btn-bulk-hapus").addEventListener("click", async () => {
  const ids = [...state.selectedIds];
  if (!ids.length) return;
  if (!window.confirm(`Hapus ${ids.length} soal terpilih? Tindakan ini tidak dapat dibatalkan.`)) return;
  const button = $("btn-bulk-hapus"); button.disabled = true;
  const { error } = await db.from("bank_soal").delete().in("id", ids);
  button.disabled = false;
  if (error) { showError(friendly(error.message)); return; }
  state.selectedIds.clear(); showOk(`${ids.length} soal berhasil dihapus.`);
  await loadSoal();
});

$("btn-bulk-pindah").addEventListener("click", async () => {
  const ids = [...state.selectedIds];
  const kategori = $("bulk-kategori").value.trim();
  if (!ids.length) return;
  if (!kategori) { showError("Isi kategori tujuan terlebih dahulu."); return; }
  const button = $("btn-bulk-pindah"); button.disabled = true;
  const { error } = await db.from("bank_soal").update({ kategori }).in("id", ids);
  button.disabled = false;
  if (error) { showError(friendly(error.message)); return; }
  state.selectedIds.clear(); $("bulk-kategori").value = ""; showOk(`${ids.length} soal dipindahkan ke kategori ${kategori}.`);
  await loadSoal();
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

$("file-soal").addEventListener("change", async () => {
  const file = $("file-soal").files[0];
  if (!file) return;
  $("file-soal-name").textContent = file.name;
  try {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: "array" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: "" });
    state.importRows = rawRows.map((row, index) => validateImportRow(row, index));
    renderImportPreview();
    showOk("File soal berhasil dibaca. Periksa pratinjau sebelum import.");
  } catch (error) {
    state.importRows = [];
    renderImportPreview();
    showError("File Excel gagal dibaca: " + error.message);
  }
});

$("btn-template-soal").addEventListener("click", () => {
  const content = [
    ["Kategori", "Tipe Soal", "Pertanyaan", "Opsi A", "Opsi B", "Opsi C", "Opsi D", "Kunci Jawaban", "Poin A", "Poin B", "Poin C", "Poin D"],
    ["Matematika", "tunggal", "2 + 2 = ...", "3", "4", "5", "6", "B", 0, 5, 0, 0],
    ["IPA", "multiple", "Pilih planet yang termasuk planet dalam.", "Merkurius", "Bumi", "Jupiter", "Saturnus", "A,B", 3, 3, 0, 0],
    ["Umum", "benar_salah", "Air membeku pada 0 derajat Celsius.", "Benar", "Salah", "—", "—", "A", 5, 0, 0, 0],
  ];
  const csv = content.map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const link = document.createElement("a"); link.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" })); link.download = "template-bank-soal.csv"; link.click(); URL.revokeObjectURL(link.href);
});

$("btn-import-soal").addEventListener("click", async () => {
  const rows = state.importRows.filter((item) => !item.error).map((item) => item.row);
  if (!rows.length) return;
  if (!window.confirm(`Import ${rows.length} soal ke bank soal?`)) return;
  const button = $("btn-import-soal"); button.disabled = true; button.textContent = "Mengimport…";
  let gagal = null;
  for (let index = 0; index < rows.length; index += 500) {
    const { error } = await db.from("bank_soal").insert(rows.slice(index, index + 500));
    if (error) { gagal = error; break; }
  }
  button.disabled = false; button.textContent = "Import soal";
  if (gagal) { showError("Import gagal: " + friendly(gagal.message)); return; }
  state.importRows = [];
  $("file-soal").value = ""; $("file-soal-name").textContent = "Belum ada file"; renderImportPreview();
  showOk(`${rows.length} soal berhasil diimport.`);
  await loadSoal();
});

initEditors();

if (!db) {
  location.replace("index.html");
} else {
  boot();
}
