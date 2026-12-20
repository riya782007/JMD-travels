import { client, SupabaseRepo } from "../src/server/repo/supabase";
import { seedConsole } from "../src/server/demo";
async function main() {
  const {
    SUPABASE_URL,
    DEMO_PROJECT_REF,
    DEMO_OWNER_EMAIL,
    DEMO_OWNER_PASSWORD,
  } = process.env;
  if (
    !DEMO_PROJECT_REF ||
    !DEMO_OWNER_EMAIL ||
    !DEMO_OWNER_PASSWORD ||
    process.env.JMD_WORKSPACE !== "synthetic" ||
    process.env.VERCEL_ENV === "production" ||
    !(
      SUPABASE_URL === "https://" + DEMO_PROJECT_REF + ".supabase.co" ||
      (DEMO_PROJECT_REF === "local" &&
        SUPABASE_URL === "http://127.0.0.1:54321")
    )
  )
    throw Error("Explicit synthetic project required");
  const db = client();
  const { data, error } = await db.auth.signInWithPassword({
    email: DEMO_OWNER_EMAIL,
    password: DEMO_OWNER_PASSWORD,
  });
  if (error || !data.user) throw Error("Demo sign-in failed");
  await seedConsole(await SupabaseRepo.open(db, data.user.id));
  console.log("Synthetic demo created");
}
main().catch(() => {
  console.error(
    "Seed stopped. Check credentials, migrations and that the dedicated demo project is empty. Never retry into a populated project.",
  );
  process.exitCode = 1;
});
