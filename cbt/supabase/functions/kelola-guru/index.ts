import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  const authorization = request.headers.get("Authorization"); if (!authorization) return out({ error: "Sesi login tidak ditemukan." }, 401);
  const url = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authorization } } });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: { user } } = await userClient.auth.getUser(); if (!user) return out({ error: "Sesi login tidak valid." }, 401);
  const { data: me } = await admin.from("profiles").select("role").eq("id", user.id).maybeSingle(); if (me?.role !== "admin") return out({ error: "Hanya admin yang dapat mengelola guru." }, 403);
  let body: { action?: string; id?: string; nama?: string; email?: string; password?: string; kelas?: number[] };
  try { body = await request.json(); } catch { return out({ error: "Data tidak valid." }, 400); }

  if (body.action === "list") {
    const { data, error } = await admin.from("profiles").select("id,nama_lengkap,nomor_induk,kelas:guru_kelas(kelas_id,kelas:kelas_id(id,nama))").eq("role", "guru").order("nama_lengkap");
    if (error) return out({ error: error.message }, 500); return out({ guru: data || [] });
  }

  if (body.action === "create") {
    const email = String(body.email || "").trim().toLowerCase(); const nama = String(body.nama || "").trim(); const password = String(body.password || "");
    if (!email || !nama || password.length < 6) return out({ error: "Nama, email, dan password minimal 6 karakter wajib diisi." }, 400);
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { nama_lengkap: nama } });
    if (created.error) return out({ error: created.error.message }, 400);
    const id = created.data.user.id;
    await admin.from("profiles").update({ nama_lengkap: nama, role: "guru" }).eq("id", id);
    const classes = [...new Set((body.kelas || []).map(Number).filter(Boolean))].map((kelas_id) => ({ guru_id: id, kelas_id }));
    if (classes.length) await admin.from("guru_kelas").insert(classes);
    return out({ ok: true, id });
  }

  if (body.action === "update_classes") {
    if (!body.id) return out({ error: "Guru belum dipilih." }, 400);
    const { data: teacher } = await admin.from("profiles").select("id,role").eq("id", body.id).maybeSingle();
    if (!teacher || teacher.role !== "guru") return out({ error: "Guru tidak ditemukan." }, 404);
    const removed = await admin.from("guru_kelas").delete().eq("guru_id", body.id); if (removed.error) return out({ error: removed.error.message }, 400);
    const classes = [...new Set((body.kelas || []).map(Number).filter(Boolean))].map((kelas_id) => ({ guru_id: body.id, kelas_id }));
    if (classes.length) { const added = await admin.from("guru_kelas").insert(classes); if (added.error) return out({ error: added.error.message }, 400); }
    return out({ ok: true });
  }
  return out({ error: "Aksi tidak dikenal." }, 400);
});
