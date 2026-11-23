const db = window.CBT.db;
const $ = (id) => document.getElementById(id);
const state = { kelas: [], guru: [] };
let editingTeacher = null;

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function call(body) {
  const { data: { session } } = await db.auth.getSession();
  const response = await fetch(`${window.CBT.supabaseUrl}/functions/v1/kelola-guru`, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}`, apikey: window.CBT.supabaseKey, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Operasi gagal.");
  return result;
}

function renderKelasBox(id, selected = []) {
  $(id).innerHTML = state.kelas.map((kelas) => `<label class="flex items-center gap-1.5 rounded border border-slate-200 px-2 py-1.5 text-xs"><input type="checkbox" value="${kelas.id}" ${selected.includes(kelas.id) ? "checked" : ""} class="kelas-check" />${esc(kelas.nama)}</label>`).join("");
}

function renderGuru() {
  $("list").innerHTML = state.guru.map((guru) => {
    const namaKelas = (guru.kelas || []).map((item) => item.kelas?.nama).filter(Boolean).join(", ");
    return `<tr><td class="px-3 py-3 font-semibold">${esc(guru.nama_lengkap)}</td><td class="px-3 py-3">${esc(namaKelas || "Belum ditugaskan")}</td><td class="px-3 py-3"><button data-id="${guru.id}" class="edit rounded border border-indigo-200 px-2 py-1 text-xs font-semibold text-indigo-700">Atur kelas</button></td></tr>`;
  }).join("");
}

async function loadGuru() {
  const result = await call({ action: "list" });
  state.guru = result.guru || [];
  renderGuru();
}

function bukaModal(guru) {
  editingTeacher = guru;
  $("edit-guru-name").textContent = guru.nama_lengkap;
  renderKelasBox("kelas-edit", (guru.kelas || []).map((item) => item.kelas_id));
  $("edit-modal").classList.remove("hidden");
  $("edit-modal").classList.add("flex");
}

function tutupModal() {
  editingTeacher = null;
  $("edit-modal").classList.add("hidden");
  $("edit-modal").classList.remove("flex");
}

async function boot() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) return location.replace("index.html");
  const { data: profile } = await db.from("profiles").select("nama_lengkap,role").eq("id", session.user.id).maybeSingle();
  if (!profile || profile.role !== "admin") return location.replace("app.html");
  const kelas = await db.from("kelas").select("id,nama").order("urutan");
  state.kelas = kelas.data || [];
  renderKelasBox("kelas-create");
  await loadGuru();
  $("boot").classList.add("hidden");
  $("app").classList.remove("hidden");
  $("app").classList.add("flex");
}

$("btn-create").addEventListener("click", async () => {
  try {
    const kelas = [...document.querySelectorAll("#kelas-create input:checked")].map((input) => Number(input.value));
    await call({ action: "create", nama: $("nama").value, email: $("email").value, password: $("password").value, kelas });
    $("nama").value = ""; $("email").value = ""; $("password").value = "";
    renderKelasBox("kelas-create");
    await loadGuru();
  } catch (error) { $("error").textContent = error.message; $("error").classList.remove("hidden"); }
});

$("list").addEventListener("click", (event) => {
  const button = event.target.closest("button.edit");
  if (!button) return;
  const guru = state.guru.find((item) => item.id === button.dataset.id);
  if (guru) bukaModal(guru);
});

$("btn-save-kelas").addEventListener("click", async () => {
  if (!editingTeacher) return;
  try {
    const kelas = [...document.querySelectorAll("#kelas-edit input:checked")].map((input) => Number(input.value));
    await call({ action: "update_classes", id: editingTeacher.id, kelas });
    tutupModal();
    await loadGuru();
  } catch (error) { alert(error.message); }
});

$("btn-close-modal").addEventListener("click", tutupModal);
$("btn-cancel-modal").addEventListener("click", tutupModal);
$("refresh").addEventListener("click", () => loadGuru().catch((error) => alert(error.message)));
$("logout").addEventListener("click", async () => { await db.auth.signOut(); location.replace("index.html"); });

if (db) boot(); else location.replace("index.html");
