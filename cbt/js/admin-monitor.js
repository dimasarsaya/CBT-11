const db = window.CBT.db; const $ = (id) => document.getElementById(id); const state = { rows: [], packages: [] };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt = (v) => v ? new Date(v).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "—";
function showError(message) { $("error").textContent = message; $("error").classList.remove("hidden"); }
function render() {
  const filter = $("filter").value; const rows = state.rows.filter((r) => !filter || String(r.ujian_id) === filter);
  $("active-count").textContent = rows.length; $("package-count").textContent = state.packages.length; $("updated").textContent = fmt(new Date());
  $("empty").classList.toggle("hidden", rows.length > 0);
  $("list").innerHTML = rows.map((r) => `<tr><td class="px-4 py-3"><p class="font-semibold">${esc(r.profiles?.nama_lengkap || "—")}</p><p class="text-xs text-slate-500">${esc(r.profiles?.nomor_induk || "—")}</p></td><td class="px-4 py-3">${esc(r.profiles?.kelas?.nama || "—")}</td><td class="px-4 py-3">${esc(r.ujian?.judul || "—")}</td><td class="px-4 py-3 text-xs">${fmt(r.mulai_at)}</td><td class="px-4 py-3 text-xs">${fmt(r.terakhir_terlihat_at)}</td><td class="px-4 py-3"><span class="rounded-full bg-emerald-100 px-2 py-1 text-[11px] font-semibold text-emerald-700">Online</span></td></tr>`).join("");
}
async function load() {
  const now = Date.now();
  const res = await db.from("peserta_ujian").select("id,ujian_id,murid_id,mulai_at,selesai_at,terakhir_terlihat_at,ujian:ujian_id(judul,durasi_menit),profiles:murid_id(nama_lengkap,nomor_induk,kelas:kelas_id(nama))").is("selesai_at", null);
  const active = (res.data || []).filter((r) => r.terakhir_terlihat_at && now - new Date(r.terakhir_terlihat_at).getTime() < 60000 && now < new Date(r.mulai_at).getTime() + Number(r.ujian?.durasi_menit || 0) * 60000);
  if (res.error) throw res.error; state.rows = active; state.packages = [...new Map(active.map((r) => [r.ujian_id, r.ujian?.judul])).entries()]; $("filter").innerHTML = '<option value="">Semua paket aktif</option>' + state.packages.map(([id, name]) => `<option value="${id}">${esc(name)}</option>`).join(""); render();
}
async function boot() { const { data: { session } } = await db.auth.getSession(); if (!session) return location.replace("index.html"); const { data: profile } = await db.from("profiles").select("nama_lengkap,role").eq("id", session.user.id).maybeSingle(); if (!profile || profile.role !== "admin") return location.replace("app.html"); $("user-name").textContent = profile.nama_lengkap || session.user.email; $("year").textContent = new Date().getFullYear(); try { await load(); } catch (e) { showError("Gagal memuat monitoring: " + e.message); } $("boot").classList.add("hidden"); $("app").classList.remove("hidden"); $("app").classList.add("flex"); }
$("refresh").addEventListener("click", () => load().catch((e) => showError(e.message))); $("filter").addEventListener("change", render); $("logout").addEventListener("click", async () => { await db.auth.signOut(); location.replace("index.html"); }); if (db) boot(); else location.replace("index.html");
