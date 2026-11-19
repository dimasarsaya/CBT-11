import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const newPassword = () => { const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"; const values = crypto.getRandomValues(new Uint32Array(8)); return Array.from(values, (v) => chars[v % chars.length]).join(""); };

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  const auth = request.headers.get("Authorization");
  if (!auth) return out({ error: "Sesi login tidak ditemukan." }, 401);
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: { user } } = await anon.auth.getUser();
  if (!user) return out({ error: "Sesi login tidak valid." }, 401);
  const { data: guru } = await admin.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!["guru", "admin"].includes(guru?.role)) return out({ error: "Hanya guru atau admin yang dapat mengelola siswa." }, 403);

  let body: { action?: string; id?: string; nama?: string; kelas_id?: number };
  try { body = await request.json(); } catch { return out({ error: "Data tidak valid." }, 400); }
  const action = body.action || "list";

  if (action === "list") {
    const { data, error } = await admin.from("profiles").select("id,nama_lengkap,nomor_induk,kelas_id,kelas:kelas_id(id,nama)").eq("role", "murid").order("nomor_induk");
    if (error) return out({ error: error.message }, 500);
    return out({ siswa: data || [] });
  }

  if (action === "update") {
    if (!body.id) return out({ error: "ID siswa wajib diisi." }, 400);
    const { data: siswa } = await admin.from("profiles").select("id,role,nama_lengkap,kelas_id").eq("id", body.id).maybeSingle();
    if (!siswa || siswa.role !== "murid") return out({ error: "Siswa tidak ditemukan." }, 404);
    const nama = String(body.nama || "").trim();
    if (!nama) return out({ error: "Nama wajib diisi." }, 400);
    const update = await admin.from("profiles").update({ nama_lengkap: nama, kelas_id: body.kelas_id || null }).eq("id", body.id);
    if (update.error) return out({ error: update.error.message }, 400);
    const authUser = await admin.auth.admin.getUserById(body.id);
    if (authUser.data.user) await admin.auth.admin.updateUserById(body.id, { user_metadata: { ...authUser.data.user.user_metadata, nama_lengkap: nama, kelas_id: body.kelas_id || null } });
    return out({ ok: true });
  }

  if (action === "reset_password") {
    if (!body.id) return out({ error: "ID siswa wajib diisi." }, 400);
    const { data: siswa } = await admin.from("profiles").select("id,role").eq("id", body.id).maybeSingle();
    if (!siswa || siswa.role !== "murid") return out({ error: "Siswa tidak ditemukan." }, 404);
    const password = newPassword();
    const reset = await admin.auth.admin.updateUserById(body.id, { password });
    if (reset.error) return out({ error: reset.error.message }, 400);
    return out({ ok: true, password });
  }

  if (action === "reset_by_class") {
    const kelasId = body.kelas_id ? Number(body.kelas_id) : null;
    let query = admin.from("profiles").select("id,nama_lengkap,nomor_induk,kelas_id,kelas:kelas_id(id,nama)").eq("role", "murid").order("nomor_induk");
    if (kelasId) query = query.eq("kelas_id", kelasId);
    const { data: siswaRows, error: siswaError } = await query;
    if (siswaError) return out({ error: siswaError.message }, 500);
    if (!siswaRows?.length) return out({ error: "Tidak ada siswa pada pilihan kelas tersebut." }, 400);
    if (siswaRows.length > 2000) return out({ error: "Maksimal 2.000 akun per proses reset." }, 400);
    const hasil = [];
    for (const row of siswaRows) {
      const password = newPassword();
      const reset = await admin.auth.admin.updateUserById(row.id, { password });
      hasil.push({ NIS: row.nomor_induk, Nama: row.nama_lengkap, Kelas: row.kelas?.nama || "", Email: `${row.nomor_induk}@siswa.sekolah.id`, Password: reset.error ? "" : password, Status: reset.error ? `GAGAL: ${reset.error.message}` : "OK" });
    }
    return out({ hasil });
  }

  if (action === "delete") {
    if (!body.id) return out({ error: "ID siswa wajib diisi." }, 400);
    const { data: siswa } = await admin.from("profiles").select("id,role").eq("id", body.id).maybeSingle();
    if (!siswa || siswa.role !== "murid") return out({ error: "Siswa tidak ditemukan." }, 404);
    const deleted = await admin.auth.admin.deleteUser(body.id);
    if (deleted.error) return out({ error: deleted.error.message }, 400);
    return out({ ok: true });
  }

  if (action === "delete_by_class") {
    if (guru?.role !== "admin") return out({ error: "Hanya administrator yang dapat menghapus siswa secara massal." }, 403);
    const kelasId = body.kelas_id ? Number(body.kelas_id) : null;
    if (!kelasId) return out({ error: "Pilih kelas terlebih dahulu." }, 400);
    const { data: siswaRows, error: siswaError } = await admin.from("profiles").select("id,nama_lengkap,nomor_induk,kelas_id,kelas:kelas_id(nama)").eq("role", "murid").eq("kelas_id", kelasId).order("nomor_induk");
    if (siswaError) return out({ error: siswaError.message }, 500);
    if (!siswaRows?.length) return out({ error: "Tidak ada siswa pada kelas tersebut." }, 400);
    const hasil = [];
    for (const row of siswaRows) {
      const deleted = await admin.auth.admin.deleteUser(row.id);
      hasil.push({ NIS: row.nomor_induk, Nama: row.nama_lengkap, Kelas: row.kelas?.nama || "", Password: "", Status: deleted.error ? `GAGAL: ${deleted.error.message}` : "TERHAPUS" });
    }
    return out({ hasil });
  }

  return out({ error: "Aksi tidak dikenal." }, 400);
});
