import { createClient } from "@supabase/supabase-js";
const url = process.env.SUPABASE_URL;
if (url !== "http://127.0.0.1:54321") throw Error("Local development only");
const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
for (const role of ["owner", "staff"]) {
  const email = role + "@example.test",
    password = process.env[role.toUpperCase() + "_PASSWORD"];
  if (!password) throw Error("Set demo passwords in .env.local");
  const existing = (await db.auth.admin.listUsers()).data.users.find(
    (u) => u.email === email,
  );
  const { data, error } = existing
    ? await db.auth.admin.updateUserById(existing.id, { password })
    : await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw error;
  const result = await db
    .from("profiles")
    .upsert({ id: data.user.id, display_name: "Demo " + role, role });
  if (result.error) throw result.error;
}
