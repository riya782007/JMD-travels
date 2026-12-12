export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <main className="max-w-md pt-24">
      <section className="space-y-5">
        <div className="brand">✈ JMD Vacations</div>
        <h1>Staff sign in</h1>
        <form action="/api" method="post" className="grid gap-4">
          <label>
            Email
            <input type="email" name="email" required autoComplete="username" />
          </label>
          <label>
            Password
            <input
              type="password"
              name="password"
              required
              autoComplete="current-password"
            />
          </label>
          {(await searchParams).error && (
            <p role="alert">Check your email and password.</p>
          )}
          <button name="action" value="login">
            Sign in
          </button>
        </form>
      </section>
    </main>
  );
}
