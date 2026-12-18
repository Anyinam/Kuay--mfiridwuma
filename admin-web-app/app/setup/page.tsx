"use client";

import { useEffect, useState } from "react";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  type User
} from "firebase/auth";
import { api } from "../../lib/api";
import { firebaseConfigured, getFirebaseAuth } from "../../lib/firebase";

const fieldClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-900 focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-100";

export default function AdminSetupPage() {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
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
    return onAuthStateChanged(getFirebaseAuth(), async (nextUser) => {
      setUser(nextUser);
      setRole(null);
      if (nextUser) {
        try {
          const result = await nextUser.getIdTokenResult(true);
          setRole(typeof result.claims.role === "string" ? result.claims.role : null);
        } catch (authError) {
          setError(authError instanceof Error ? authError.message : "Could not read account permissions.");
        }
      }
      setAuthReady(true);
    });
  }, []);

  async function submitAccount(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const auth = getFirebaseAuth();
      if (mode === "register") {
        if (password.length < 10) throw new Error("Use a password with at least 10 characters.");
        if (password !== confirmPassword) throw new Error("The passwords do not match.");
        const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await sendEmailVerification(credential.user);
        setNotice("Operator account created. Open the verification link in your email, then return here.");
      } else {
        const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
        if (!credential.user.emailVerified) {
          await sendEmailVerification(credential.user);
          setNotice("Verify your email using the link we sent, then return here.");
        } else {
          setNotice("Signed in. The backend will confirm whether this is the configured operator account.");
        }
      }
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : "Could not authenticate.");
    } finally {
      setBusy(false);
    }
  }

  async function refreshVerifiedEmail() {
    setError("");
    setNotice("");
    try {
      const currentUser = getFirebaseAuth().currentUser;
      if (!currentUser) throw new Error("Sign in again before continuing.");
      await reload(currentUser);
      const refreshed = getFirebaseAuth().currentUser;
      if (!refreshed?.emailVerified) throw new Error("Email is not verified yet. Open the link in your inbox and retry.");
      const result = await refreshed.getIdTokenResult(true);
      setUser(refreshed);
      setRole(typeof result.claims.role === "string" ? result.claims.role : null);
      setNotice("Email verification confirmed.");
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : "Could not verify email.");
    }
  }

  async function bootstrapAdmin(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      if (!user?.emailVerified) throw new Error("Sign in with the verified operator email before continuing.");
      if (role) throw new Error("This account already has an assigned role. Use a separate, unassigned operator account.");
      await api("/auth/bootstrap-admin", {
        method: "POST",
        headers: { "X-Bootstrap-Admin-Token": bootstrapToken }
      });
      await user.getIdToken(true);
      const token = await user.getIdTokenResult(true);
      if (token.claims.role !== "admin") throw new Error("Administrator role was not confirmed. Sign in again and check with the system operator.");
      setRole("admin");
      setBootstrapToken("");
      setNotice("Administrator setup completed. Remove the bootstrap credentials from the backend environment and restart the backend.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Administrator setup failed.");
    } finally {
      setBusy(false);
    }
  }

  async function signOutAccount() {
    await signOut(getFirebaseAuth());
    setUser(null);
    setRole(null);
    setNotice("");
    setError("");
  }

  return (
    <main className="min-h-screen bg-[#f7faf7] px-5 py-12 text-slate-800">
      <section className="mx-auto max-w-xl rounded-2xl bg-white p-7 shadow-sm">
        <a href="/" className="text-sm font-bold text-emerald-800">← Admin Console</a>
        <p className="mt-6 font-bold text-amber-800">ONE-TIME INITIAL SETUP</p>
        <h1 className="mt-2 text-2xl font-black">Create administrator access</h1>
        <p className="mt-2 text-sm text-slate-600">Use a dedicated Firebase account whose email exactly matches <code>BOOTSTRAP_ADMIN_EMAIL</code>. Do not use an account already registered as a buyer, farmer, or agent.</p>
        {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">{error}</p>}
        {notice && <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">{notice}</p>}

        {!authReady && <p className="mt-5 text-slate-600">Checking sign-in…</p>}
        {authReady && !user && <div className="mt-5">
          <div className="flex gap-2"><button onClick={() => setMode("login")} className={`rounded-lg px-4 py-2 font-bold ${mode === "login" ? "bg-emerald-800 text-white" : "bg-emerald-50 text-emerald-950"}`}>Sign in</button><button onClick={() => setMode("register")} className={`rounded-lg px-4 py-2 font-bold ${mode === "register" ? "bg-emerald-800 text-white" : "bg-emerald-50 text-emerald-950"}`}>Create account</button></div>
          <form onSubmit={submitAccount} className="mt-4">
            <label className="block text-sm font-bold">Operator email<input className={fieldClass} type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
            <label className="mt-3 block text-sm font-bold">Password<input className={fieldClass} type="password" autoComplete={mode === "register" ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} required minLength={mode === "register" ? 10 : 1} /></label>
            {mode === "register" && <label className="mt-3 block text-sm font-bold">Confirm password<input className={fieldClass} type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required minLength={10} /></label>}
            <button disabled={busy || !firebaseConfigured()} className="mt-5 rounded-lg bg-emerald-700 px-4 py-3 font-bold text-white disabled:opacity-50">{busy ? "Please wait…" : mode === "register" ? "Create operator account" : "Sign in"}</button>
          </form>
        </div>}
        {authReady && user && <div className="mt-5">
          <p className="text-sm text-slate-700">Signed in as <strong>{user.email}</strong>.</p>
          {!user.emailVerified && <div className="mt-4 rounded-lg bg-amber-50 p-4 text-sm text-amber-950">
            <p>Verify this email before continuing. Check your inbox for the Firebase verification link.</p>
            <button onClick={() => void refreshVerifiedEmail()} className="mt-3 rounded-lg border border-amber-800 px-4 py-2 font-bold">I verified my email</button>
            <button onClick={() => void sendEmailVerification(user)} className="ml-2 mt-3 rounded-lg border px-4 py-2 font-bold">Resend email</button>
          </div>}
          {role === "admin" && <p className="mt-4 rounded-lg bg-emerald-50 p-4 text-emerald-900">Administrator access is already configured. <a className="font-bold underline" href="/">Open the console</a>.</p>}
          {role && role !== "admin" && <p className="mt-4 rounded-lg bg-red-50 p-4 text-red-900">This account already has the <strong>{role}</strong> role and cannot be promoted. Sign out and use a separate operator email.</p>}
          {user.emailVerified && !role && <form onSubmit={bootstrapAdmin} className="mt-5">
            <p className="text-sm text-slate-600">The backend will allow this only when the email and one-time token match its private configuration.</p>
            <label className="mt-3 block text-sm font-bold">Backend bootstrap token<input type="password" autoComplete="one-time-code" className={fieldClass} value={bootstrapToken} onChange={(event) => setBootstrapToken(event.target.value)} required /></label>
            <button disabled={busy} className="mt-4 rounded-lg border border-amber-800 px-4 py-3 font-bold text-amber-950 disabled:opacity-50">{busy ? "Setting up…" : "Set up administrator"}</button>
          </form>}
          <button onClick={() => void signOutAccount()} className="mt-5 block text-sm font-bold text-slate-600 underline">Sign out</button>
        </div>}
      </section>
    </main>
  );
}
