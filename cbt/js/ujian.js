// ============================================================
//  Halaman ujian murid
//  - daftar paket aktif      -> rpc daftar_ujian()
//  - mulai + terima soal     -> rpc mulai_ujian()   (tanpa kunci jawaban)
//  - kumpulkan + nilai       -> rpc kumpulkan_ujian() (dinilai di server)
// ============================================================

const db = window.CBT.db;
const $ = (id) => document.getElementById(id);
const friendly = window.CBT.friendlyError;

const HURUF = ["A", "B", "C", "D"];
const OPSI_KEY = { A: "opsi_a", B: "opsi_b", C: "opsi_c", D: "opsi_d" };

function richHtml(value) {
  const doc = new DOMParser().parseFromString(String(value || ""), "text/html");
  const allowed = new Set(["P", "BR", "STRONG", "B", "EM", "I", "U", "OL", "UL", "LI", "SUB", "SUP", "CODE", "SPAN"]);
  doc.body.querySelectorAll("*").forEach((node) => {
    if (!allowed.has(node.tagName)) node.replaceWith(...node.childNodes);
    else [...node.attributes].forEach((attr) => node.removeAttribute(attr.name));
  });
  return doc.body.innerHTML;
}

const state = {
  user: null,
  profile: null,
  daftar: [],
  sesi: null, // { ujian, soal, jawaban, index, batas, timerId, submitting }
  syncTimer: null,
  syncDebounce: null,
  heartbeatTimer: null,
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
  $("alert-error").textContent = friendly(message);
  $("alert-error").classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function hideError() {
  $("alert-error").classList.add("hidden");
}

function tampilkan(view) {
  ["list", "exam", "done"].forEach((name) => {
    $(`view-${name}`).classList.toggle("hidden", name !== view);
  });
}

function kunciJawaban(ujianId) {
  return `cbt:jawaban:${state.user.id}:${ujianId}`;
}

function simpanCadangan() {
  if (!state.sesi) return;
  try {
    window.localStorage.setItem(
      kunciJawaban(state.sesi.ujian.id),
      JSON.stringify(state.sesi.jawaban)
    );
  } catch {
    /* localStorage penuh / diblokir: abaikan */
  }
}

function hapusCadangan(ujianId) {
  try {
    window.localStorage.removeItem(kunciJawaban(ujianId));
  } catch {
    /* abaikan */
  }
}

function bacaCadangan(ujianId) {
  try {
    const raw = window.localStorage.getItem(kunciJawaban(ujianId));
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function setConnectionStatus(mode, message) {
  const box = $("connection-status");
  if (!box) return;
  const styles = { online: ["bg-emerald-50", "text-emerald-700", "bg-emerald-500"], offline: ["bg-rose-50", "text-rose-700", "bg-rose-500"], sync: ["bg-amber-50", "text-amber-700", "bg-amber-500"] }[mode];
  box.className = `mb-4 flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold ${styles[0]} ${styles[1]}`;
  box.innerHTML = `<span class="h-2 w-2 rounded-full ${styles[2]}"></span><span>${message}</span>`;
}

async function syncDraft() {
  if (!state.sesi || state.sesi.submitting) return;
  if (!navigator.onLine) { setConnectionStatus("offline", "Offline · jawaban tersimpan di perangkat"); return; }
  setConnectionStatus("sync", "Menyinkronkan jawaban…");
  const { error } = await db.rpc("simpan_draft_jawaban", { p_ujian_id: state.sesi.ujian.id, p_jawaban: state.sesi.jawaban });
  setConnectionStatus(error ? "offline" : "online", error ? "Belum tersinkron · jawaban tetap tersimpan di perangkat" : "Online · jawaban tersinkron");
}

function mulaiAutosave() {
  window.clearInterval(state.syncTimer);
  state.syncTimer = window.setInterval(syncDraft, 10000);
  syncDraft();
  heartbeat();
  window.clearInterval(state.heartbeatTimer);
  state.heartbeatTimer = window.setInterval(heartbeat, 20000);
}

function hentikanAutosave() {
  window.clearInterval(state.syncTimer);
  window.clearTimeout(state.syncDebounce);
  state.syncTimer = null;
  window.clearInterval(state.heartbeatTimer);
  state.heartbeatTimer = null;
}

function heartbeat() {
  if (!state.sesi || !navigator.onLine) return;
  db.rpc("heartbeat_ujian", { p_ujian_id: state.sesi.ujian.id });
}

function jadwalkanSync() {
  window.clearTimeout(state.syncDebounce);
  state.syncDebounce = window.setTimeout(syncDraft, 500);
}

// ------------------------------------------------------------
//  Daftar ujian
// ------------------------------------------------------------
function renderDaftar() {
  const container = $("daftar-ujian");

  if (state.daftar.length === 0) {
    container.innerHTML = `
      <div class="rounded-xl border border-dashed border-slate-300 bg-white/60 p-10 text-center sm:col-span-2">
        <p class="text-3xl">🎒</p>
        <p class="mt-3 text-sm font-semibold text-slate-700">Belum ada ujian yang dibuka</p>
        <p class="mt-1 text-xs text-slate-500">Tunggu sampai guru mengaktifkan paket ujian.</p>
      </div>`;
    return;
  }

  container.innerHTML = state.daftar
    .map((item) => {
      const kosong = Number(item.jumlah_soal) === 0;
      const selesai = item.sudah_selesai;

      return `
      <article class="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div class="flex items-start justify-between gap-3">
          <h3 class="text-sm font-semibold leading-snug text-slate-900">${esc(item.judul)}</h3>
          ${
            selesai
              ? '<span class="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Selesai</span>'
              : '<span class="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">Belum</span>'
          }
        </div>

        ${item.deskripsi ? `<p class="mt-1.5 text-xs leading-relaxed text-slate-500">${esc(item.deskripsi)}</p>` : ""}

        <div class="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
          <span class="rounded bg-slate-100 px-2 py-0.5 font-medium">${item.durasi_menit} menit</span>
          <span class="rounded bg-slate-100 px-2 py-0.5 font-medium">${item.jumlah_soal} soal</span>
        </div>

        ${
          selesai
            ? '<p class="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">Jawaban sudah dikumpulkan</p>'
            : ""
        }

        <div class="mt-auto pt-4">
          ${
            selesai
              ? '<button type="button" disabled class="w-full cursor-not-allowed rounded-lg bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-400">Sudah dikerjakan</button>'
              : kosong
                ? '<button type="button" disabled class="w-full cursor-not-allowed rounded-lg bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-400">Belum ada soal</button>'
                : `<button type="button" data-mulai="${item.id}"
                     class="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700">
                     Mulai ujian
                   </button>`
          }
        </div>
      </article>`;
    })
    .join("");
}

async function loadDaftar() {
  const { data, error } = await db.rpc("daftar_ujian");
  if (error) throw error;

  state.daftar = data || [];
  renderDaftar();
}

// ------------------------------------------------------------
//  Mengerjakan
// ------------------------------------------------------------
function soalAktif() {
  return state.sesi.soal[state.sesi.index];
}

function opsiTerpilih(soalId) {
  return state.sesi.jawaban[String(soalId)] || null;
}

function jawabanMultiple(value) {
  return String(value || "").split(",").filter(Boolean);
}

function soalTerjawab(soal) {
  const jawaban = opsiTerpilih(soal.id);
  if (soal.tipe_soal === "benar_salah") return jawaban && typeof jawaban === "object" ? Object.keys(jawaban).length > 0 : false;
  return !!jawaban;
}

function renderSoal() {
  const sesi = state.sesi;
  const soal = soalAktif();
  if (!soal) return;

  $("exam-judul").textContent = sesi.ujian.judul;
  $("exam-nomor").textContent = `Soal ${sesi.index + 1} dari ${sesi.soal.length}`;
  $("exam-kategori").textContent = soal.kategori || "—";
  $("exam-gambar").src = soal.gambar_url || "";
  $("exam-gambar").classList.toggle("hidden", !soal.gambar_url);
  $("exam-pertanyaan").innerHTML = richHtml(soal.pertanyaan);

  const dipilih = opsiTerpilih(soal.id);
  if (soal.tipe_soal === "benar_salah" && Array.isArray(soal.pernyataan) && soal.pernyataan.length) {
    const jawaban = dipilih && typeof dipilih === "object" ? dipilih : {};
    $("exam-opsi").innerHTML = `<div class="overflow-hidden rounded-xl border border-slate-200"><div class="grid grid-cols-[1fr_90px_90px] bg-slate-50 px-3 py-3 text-xs font-semibold text-slate-600"><span>Pernyataan</span><span class="text-center">Benar</span><span class="text-center">Salah</span></div>${soal.pernyataan.map((item, index) => `<div class="grid grid-cols-[1fr_90px_90px] items-center border-t border-slate-100 px-3 py-3 text-sm"><span class="pr-2 leading-relaxed">${richHtml(item.teks)}</span><button type="button" data-pernyataan="${index}" data-jawab="A" class="mx-auto grid h-7 w-7 place-items-center rounded-full border-2 ${jawaban[index] === "A" ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-400 bg-white"}">${jawaban[index] === "A" ? "✓" : ""}</button><button type="button" data-pernyataan="${index}" data-jawab="B" class="mx-auto grid h-7 w-7 place-items-center rounded-full border-2 ${jawaban[index] === "B" ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-400 bg-white"}">${jawaban[index] === "B" ? "✓" : ""}</button></div>`).join("")}</div>`;
  } else {
  const multiple = soal.tipe_soal === "multiple";
  const hurufSoal = soal.tipe_soal === "benar_salah" ? ["A", "B"] : HURUF;
  const pilihanAktif = multiple ? jawabanMultiple(dipilih) : [dipilih];

  $("exam-opsi").innerHTML = hurufSoal.map((huruf) => {
    const aktif = pilihanAktif.includes(huruf);
    return `
      <button type="button" data-jawab="${huruf}"
        class="flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left transition ${
          aktif
            ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-100"
            : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50"
        }">
        <span class="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-bold ${
          aktif ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"
        }">${multiple && aktif ? "✓" : huruf}</span>
        <span class="min-w-0 break-words text-sm leading-relaxed ${aktif ? "text-indigo-900" : "text-slate-700"}">
          ${richHtml(soal[OPSI_KEY[huruf]])}
        </span>
      </button>`;
  }).join("");
  }

  const terisi = sesi.soal.filter(soalTerjawab).length;
  $("status-jawab").textContent = `${terisi} dari ${sesi.soal.length} terjawab`;
  $("nav-ringkas").textContent = `${terisi}/${sesi.soal.length}`;

  $("btn-prev").disabled = sesi.index === 0;
  $("btn-next").disabled = sesi.index === sesi.soal.length - 1;

  renderNav();
}

function renderNav() {
  const sesi = state.sesi;

  $("nav-soal").innerHTML = sesi.soal
    .map((soal, index) => {
      const sekarang = index === sesi.index;
      const terisi = !!opsiTerpilih(soal.id);

      let style = "border border-slate-300 bg-white text-slate-600 hover:border-indigo-400";
      if (terisi) style = "bg-emerald-500 text-white hover:bg-emerald-600";
      if (sekarang) style = "bg-indigo-600 text-white ring-2 ring-indigo-200";

      return `<button type="button" data-nav="${index}"
        class="h-8 rounded-md text-[11px] font-semibold transition ${style}">${index + 1}</button>`;
    })
    .join("");
}

function formatSisa(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const jam = Math.floor(total / 3600);
  const menit = Math.floor((total % 3600) / 60);
  const detik = total % 60;
  const dua = (n) => String(n).padStart(2, "0");

  return jam > 0 ? `${jam}:${dua(menit)}:${dua(detik)}` : `${dua(menit)}:${dua(detik)}`;
}

function hentikanTimer() {
  if (state.sesi && state.sesi.timerId) {
    window.clearInterval(state.sesi.timerId);
    state.sesi.timerId = null;
  }
}

function jalankanTimer() {
  hentikanTimer();

  const tick = () => {
    if (!state.sesi) return;

    const sisa = new Date(state.sesi.batas).getTime() - Date.now();
    $("timer").textContent = formatSisa(sisa);

    const box = $("timer-box");
    const kritis = sisa <= 5 * 60 * 1000;

    box.className =
      "rounded-xl border p-5 text-center shadow-sm " +
      (kritis ? "border-rose-200 bg-rose-50" : "border-slate-200 bg-white");
    $("timer").className =
      "mt-1 text-3xl font-bold tabular-nums tracking-tight " +
      (kritis ? "text-rose-600" : "text-slate-900");

    if (sisa <= 0) {
      hentikanTimer();
      $("timer-note").textContent = "Waktu habis";
      kirim(true);
      return;
    }

    $("timer-note").textContent = kritis ? "Segera kumpulkan jawaban Anda" : "Timer berjalan";
  };

  tick();
  state.sesi.timerId = window.setInterval(tick, 1000);
}

async function mulai(ujianId) {
  hideError();

  const paket = state.daftar.find((row) => row.id === ujianId);
  const judul = paket ? paket.judul : "ujian ini";

  if (
    !window.confirm(
      `Mulai "${judul}" sekarang?\n\nWaktu mulai berjalan saat Anda menekan OK.`
    )
  )
    return;

  const { data, error } = await db.rpc("mulai_ujian", { p_ujian_id: ujianId });

  if (error) {
    showError("Tidak bisa memulai ujian: " + error.message);
    return;
  }

  const detail = await db.rpc("ambil_pernyataan_ujian", { p_ujian_id: ujianId });
  if (Array.isArray(detail.data)) {
    const pernyataanMap = new Map(detail.data.map((item) => [String(item.soal_id), item.pernyataan]));
    data.soal = (data.soal || []).map((item) => ({ ...item, pernyataan: pernyataanMap.get(String(item.id)) || [] }));
  }

  // Mungkin murid sudah pernah mulai lalu menutup browser: lanjutkan jawaban lama.
  const jawaban = bacaCadangan(ujianId);
  const draftServer = await db.rpc("ambil_draft_jawaban", { p_ujian_id: ujianId });
  const jawabanServer = draftServer.data && typeof draftServer.data === "object" ? draftServer.data : {};

  state.sesi = {
    ujian: data.ujian,
    soal: data.soal || [],
    jawaban: Object.keys(jawaban).length ? { ...jawabanServer, ...jawaban } : jawabanServer,
    index: 0,
    batas: data.batas,
    timerId: null,
    submitting: false,
  };

  tampilkan("exam");
  renderSoal();
  jalankanTimer();
  mulaiAutosave();
  window.scrollTo({ top: 0 });
}

// ------------------------------------------------------------
//  Interaksi
// ------------------------------------------------------------
$("daftar-ujian").addEventListener("click", (event) => {
  const tombol = event.target.closest("button[data-mulai]");
  if (!tombol) return;
  mulai(Number(tombol.dataset.mulai));
});

$("exam-opsi").addEventListener("click", (event) => {
  const tombol = event.target.closest("button[data-jawab]");
  if (!tombol || !state.sesi) return;

  const soal = soalAktif();
  if (soal.tipe_soal === "benar_salah" && tombol.dataset.pernyataan !== undefined) {
    const jawaban = state.sesi.jawaban[String(soal.id)] && typeof state.sesi.jawaban[String(soal.id)] === "object" ? state.sesi.jawaban[String(soal.id)] : {};
    jawaban[tombol.dataset.pernyataan] = tombol.dataset.jawab;
    state.sesi.jawaban[String(soal.id)] = jawaban;
  } else if (soal.tipe_soal === "multiple") {
    const pilihan = jawabanMultiple(state.sesi.jawaban[String(soal.id)]);
    const huruf = tombol.dataset.jawab;
    const index = pilihan.indexOf(huruf);
    if (index >= 0) pilihan.splice(index, 1);
    else pilihan.push(huruf);
    pilihan.sort();
    if (pilihan.length) state.sesi.jawaban[String(soal.id)] = pilihan.join(",");
    else delete state.sesi.jawaban[String(soal.id)];
  } else {
    state.sesi.jawaban[String(soal.id)] = tombol.dataset.jawab;
  }
  simpanCadangan();
  jadwalkanSync();
  renderSoal();
});

$("nav-soal").addEventListener("click", (event) => {
  const tombol = event.target.closest("button[data-nav]");
  if (!tombol || !state.sesi) return;

  state.sesi.index = Number(tombol.dataset.nav);
  renderSoal();
});

$("btn-prev").addEventListener("click", () => {
  if (!state.sesi || state.sesi.index === 0) return;
  state.sesi.index -= 1;
  renderSoal();
});

$("btn-next").addEventListener("click", () => {
  if (!state.sesi || state.sesi.index >= state.sesi.soal.length - 1) return;
  state.sesi.index += 1;
  renderSoal();
});

$("btn-submit").addEventListener("click", () => kirim(false));

// ------------------------------------------------------------
//  Kirim jawaban
// ------------------------------------------------------------
async function kirim(otomatis) {
  const sesi = state.sesi;
  if (!sesi || sesi.submitting) return;

  const belum = sesi.soal.filter((soal) => !opsiTerpilih(soal.id)).length;

  if (!otomatis) {
    const pesan =
      belum > 0
        ? `Masih ada ${belum} soal yang belum dijawab.\n\nKumpulkan sekarang?`
        : "Kumpulkan jawaban sekarang? Jawaban tidak bisa diubah lagi.";
    if (!window.confirm(pesan)) return;
  }

  sesi.submitting = true;
  hentikanTimer();
  hentikanAutosave();

  const button = $("btn-submit");
  button.disabled = true;
  button.textContent = "Mengirim…";

  const { data, error } = await db.rpc("kumpulkan_ujian", {
    p_ujian_id: sesi.ujian.id,
    p_jawaban: sesi.jawaban,
  });

  button.disabled = false;
  button.textContent = "Kumpulkan jawaban";
  sesi.submitting = false;

  if (error) {
    showError(
      "Gagal mengumpulkan jawaban: " +
        error.message +
        ". Jangan tutup halaman ini, coba tekan tombol kumpulkan lagi."
    );
    // Waktu mungkin sudah habis -> timer tidak dijalankan lagi supaya tidak spam.
    if (!otomatis) jalankanTimer();
    return;
  }

  hapusCadangan(sesi.ujian.id);

  $("done-judul").textContent = sesi.ujian.judul;
  $("done-skor").textContent = "✓";
  $("done-skor").className = "mt-6 text-5xl font-bold tracking-tight text-emerald-600";
  $("done-rincian").textContent = "Jawaban Anda sudah tersimpan. Nilai akan diumumkan oleh guru.";

  if (data.lewat_waktu) {
    $("done-catatan").textContent =
      "Jawaban dikumpulkan setelah waktu habis. Guru tetap menerima hasil ini, tetapi waktunya tercatat.";
    $("done-catatan").classList.remove("hidden");
  } else {
    $("done-catatan").classList.add("hidden");
  }

  state.sesi = null;
  tampilkan("done");
  window.scrollTo({ top: 0 });

  try {
    await loadDaftar();
  } catch {
    /* daftar akan dimuat saat halaman dibuka lagi */
  }
}

// ------------------------------------------------------------
//  Boot
// ------------------------------------------------------------
window.addEventListener("beforeunload", (event) => {
  if (state.sesi) {
    event.preventDefault();
    event.returnValue = "";
  }
});

window.addEventListener("online", () => { if (state.sesi) syncDraft(); });
window.addEventListener("offline", () => { if (state.sesi) setConnectionStatus("offline", "Offline · jawaban tersimpan di perangkat"); });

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
    .select("id, nama_lengkap, nomor_induk, role, kelas:kelas_id ( nama )")
    .eq("id", session.user.id)
    .maybeSingle();

  if (error) showError("Gagal membaca profil: " + error.message);

  if (profile && profile.role === "guru") {
    location.replace("guru-ujian.html");
    return;
  }

  state.profile = profile || {};

  const nama = profile?.nama_lengkap || session.user.email;
  const kelas = profile?.kelas?.nama;

  $("user-name").textContent = nama;
  $("user-info").textContent = [
    profile?.nomor_induk ? `NIS ${profile.nomor_induk}` : null,
    kelas ? `Kelas ${kelas}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  $("user-initials").textContent = initials(nama);

  try {
    await loadDaftar();
  } catch (err) {
    showError(
      "Gagal memuat daftar ujian: " +
        err.message +
        " — pastikan 03_ujian.sql sudah dijalankan di SQL Editor."
    );
  }

  $("boot").classList.add("hidden");
  $("app").classList.remove("hidden");
  $("app").classList.add("flex");
}

$("logout").addEventListener("click", async () => {
  if (state.sesi && !window.confirm("Ujian sedang berjalan. Keluar sekarang? Jawaban Anda tersimpan sementara di perangkat ini."))
    return;
  await db.auth.signOut();
  location.replace("index.html");
});

$("year").textContent = new Date().getFullYear();

if (!db) {
  location.replace("index.html");
} else {
  boot();
}
