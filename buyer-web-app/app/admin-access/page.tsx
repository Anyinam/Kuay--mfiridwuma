"use client";

import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { api } from "../../lib/api";
import { firebaseConfigured, getFirebaseAuth } from "../../lib/firebase";

const fieldClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-900 focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-100";

export default function AdminAccessPage() {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [bootstrapToken, setBootstrapToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!firebaseConfigured()) {
      setError("Firebase sign-in is not configured for this app.");
      setAuthReady(true);
      return;
    }

    try {
      return getFirebaseAuth().onAuthStateChanged(async (nextUser) => {
        setUser(nextUser);
        setRole(null);
        if (nextUser) {
          try {
            const token = await nextUser.getIdTokenResult(true);
            setRole(typeof token.claims.role === "string" ? token.claims.role : null);
          } catch (authError) {
            setError(authError instanceof Error ? authError.message : "Could not read account permissions.");
          }
        }
        setAuthReady(true);
      });
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : "Firebase sign-in is unavailable.");
      setAuthReady(true);
    }
  }, []);

  async function bootstrapAdmin(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      if (!user?.emailVerified) throw new Error("Sign in with the verified operator email before continuing.");
      if (role) throw new Error("This account already has an assigned role.");
      await api("/auth/bootstrap-admin", {
        method: "POST",
        headers: { "X-Bootstrap-Admin-Token": bootstrapToken }
      });
      await user.getIdToken(true);
      const token = await user.getIdTokenResult(true);
      if (token.claims.role !== "admin") throw new Error("Administrator role was not confirmed. Sign in again and check with the system operator.");
      setRole("admin");
      setNotice("Administrator setup completed. Remove the bootstrap credentials from the backend environment and restart the backend.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Administrator setup failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f7faf7] px-5 py-16 text-slate-800">
      <section className="mx-auto max-w-xl rounded-2xl bg-white p-7 shadow-sm">
        <a href="/" className="text-sm font-bold text-emerald-800">← Back to Circular Market</a>
        <p className="mt-6 font-bold text-amber-800">INITIAL ADMIN SETUP</p>
        <h1 className="mt-2 text-2xl font-black">Administrator access</h1>
        <p className="mt-2 text-sm text-slate-600">This one-time setup requires the verified operator email and the bootstrap token configured on the backend.</p>
        {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">{error}</p>}
        {notice && <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">{notice}</p>}
        {!authReady && <p className="mt-5 text-slate-600">Checking sign-in…</p>}
        {authReady && !user && <p className="mt-5 text-slate-600">Sign in on the buyer portal with the configured operator email, verify it, then return to this page.</p>}
        {authReady && user && !user.emailVerified && <p className="mt-5 text-slate-600">Verify {user.email} before administrator setup. Return here after verification.</p>}
        {authReady && user?.emailVerified && role && (
          <p className="mt-5 text-slate-600">
            {role === "admin" ? "Administrator access is already configured." : "This account already has a role and cannot be used for administrator setup."}
          </p>
        )}
        {authReady && user?.emailVerified && !role && (
          <form onSubmit={bootstrapAdmin} className="mt-5">
            <label className="block text-sm font-bold">Bootstrap token<input type="password" autoComplete="one-time-code" className={fieldClass} value={bootstrapToken} onChange={(event) => setBootstrapToken(event.target.value)} required /></label>
            <button disabled={busy} className="mt-4 rounded-lg border border-amber-800 px-4 py-3 font-bold text-amber-950 disabled:opacity-50">{busy ? "Setting up…" : "Set up administrator"}</button>
          </form>
        )}
      </section>
    </main>
  );
}
