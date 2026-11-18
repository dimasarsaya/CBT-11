import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

const password = () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const values = crypto.getRandomValues(new Uint32Array(8));
  return Array.from(values, (value) => chars[value % chars.length]).join("");
};

function clean(value: unknown) {
  return String(value ?? "").trim();
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json({ error: "Method tidak diizinkan." }, 405);

  const authHeader = request.headers.get("Authorization");
  if (!authHeader) return json({ error: "Sesi login tidak ditemukan." }, 401);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
  const admin = createClient(url, serviceKey);

  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Sesi login tidak valid." }, 401);

  const { data: profile, error: profileError } = await admin
    .from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profileError || !["guru", "admin"].includes(profile?.role)) return json({ error: "Hanya guru atau admin yang dapat mengimpor siswa." }, 403);

  let body: { rows?: unknown[]; domain?: string };
  try { body = await request.json(); } catch { return json({ error: "Data upload tidak valid." }, 400); }

  const rows = Array.isArray(body.rows) ? body.rows : [];
  const domain = clean(body.domain || "siswa.sekolah.id").toLowerCase();
  if (!rows.length) return json({ error: "File tidak memiliki baris siswa." }, 400);
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) return json({ error: "Domain siswa tidak valid." }, 400);
  if (rows.length > 2000) return json({ error: "Maksimal 2.000 siswa per upload." }, 400);

  const { data: kelasRows, error: kelasError } = await admin.from("kelas").select("id,nama");
  if (kelasError) return json({ error: "Gagal membaca tabel kelas: " + kelasError.message }, 500);
  const kelasMap = new Map((kelasRows || []).map((row) => [String(row.nama).trim(), row.id]));
  const seen = new Set<string>();
  const hasil: Record<string, unknown>[] = [];

  for (const raw of rows) {
    const row = (raw || {}) as Record<string, unknown>;
    const nis = clean(row.NIS || row.nis);
    const nama = clean(row.Nama || row.nama);
    const kelas = clean(row.Kelas || row.kelas);
    const email = `${nis}@${domain}`;
    let status = "OK";
    let pass = "";

    if (!nis || !nama || !kelas) status = "GAGAL: NIS, Nama, dan Kelas wajib diisi";
    else if (!/^[A-Za-z0-9._-]+$/.test(nis)) status = "GAGAL: format NIS tidak valid";
    else if (seen.has(nis)) status = "GAGAL: NIS ganda di file";
    else if (!kelasMap.has(kelas)) status = `GAGAL: kelas '${kelas}' tidak ada`;
    seen.add(nis);

    if (status === "OK") {
      pass = password();
      const created = await admin.auth.admin.createUser({
        email,
        password: pass,
        email_confirm: true,
        user_metadata: { nama_lengkap: nama, nomor_induk: nis, kelas_id: kelasMap.get(kelas) },
      });
      if (created.error) {
        if (/already registered|already exists|already been registered/i.test(created.error.message)) {
          status = "SUDAH ADA (dilewati)";
          pass = "";
        } else {
          status = "GAGAL: " + created.error.message;
          pass = "";
        }
      }
    }

    hasil.push({ NIS: nis, Nama: nama, Kelas: kelas, Email: email, Password: pass, Status: status });
  }

  return json({ hasil });
});
