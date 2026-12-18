"use client";

import { useCallback, useEffect, useState } from "react";
import type { Order, MarketPrice, WeatherAdvisory } from "@circular/shared";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User
} from "firebase/auth";
import { SUPPORTED_CROPS } from "@circular/shared";
import { api } from "../lib/api";
import { firebaseConfigured, getFirebaseAuth } from "../lib/firebase";

type Section = "Operations" | "Prices" | "Advisories" | "Agents";
type AdminOrder = Order & { buyerName?: string; createdAt?: string };
type Agent = { uid: string; email?: string; displayName?: string; disabled: boolean; createdAt?: string };

const fieldClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-900 focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-100";
const buttonClass = "rounded-lg bg-emerald-700 px-4 py-3 font-bold text-white disabled:opacity-50";

export default function AdminConsole() {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [section, setSection] = useState<Section>("Operations");
  const [form, setForm] = useState({ email: "", password: "", confirmPassword: "" });
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [prices, setPrices] = useState<MarketPrice[]>([]);
  const [advisories, setAdvisories] = useState<WeatherAdvisory[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [createdAgent, setCreatedAgent] = useState<{ email: string; temporaryPassword: string } | null>(null);
  const [priceForm, setPriceForm] = useState({ cropType: "Maize", district: "", farmGatePriceGHS: "", marketPriceGHS: "" });
  const [advisoryForm, setAdvisoryForm] = useState({
    region: "Volta", district: "", language: "en", title: "", message: "", severity: "Info",
    validFrom: new Date().toISOString().slice(0, 10), validUntil: ""
  });
  const [agentForm, setAgentForm] = useState({ displayName: "", email: "" });
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!firebaseConfigured()) {
      setError("Firebase sign-in is not configured for this app. Add the NEXT_PUBLIC_FIREBASE_* settings and rebuild.");
      setAuthReady(true);
      return;
    }

    try {
      return onAuthStateChanged(getFirebaseAuth(), async (nextUser) => {
        setUser(nextUser);
        setRole(null);
        if (!nextUser) {
          setAuthReady(true);
          return;
        }
        try {
          const result = await nextUser.getIdTokenResult(true);
          setRole(typeof result.claims.role === "string" ? result.claims.role : null);
        } catch (authError) {
          setError(authError instanceof Error ? authError.message : "Could not read account permissions.");
        } finally {
          setAuthReady(true);
        }
      });
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : "Firebase sign-in is unavailable.");
      setAuthReady(true);
    }
  }, []);

  const loadSection = useCallback(async (requested: Section) => {
    setLoading(true);
    setError("");
    try {
      const [priceRows, advisoryRows] = await Promise.all([
        api<MarketPrice[]>("/market/prices"),
        api<WeatherAdvisory[]>("/advisories")
      ]);
      setPrices(priceRows);
      setAdvisories(advisoryRows);
      if (requested === "Operations") setOrders(await api<AdminOrder[]>("/orders?all=true"));
      if (requested === "Agents") setAgents(await api<Agent[]>("/auth/agents"));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load admin workspace data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (role === "admin") void loadSection(section);
  }, [loadSection, role, section]);

  async function submitAuth(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const auth = getFirebaseAuth();
      if (authMode === "register") {
        if (form.password.length < 10) throw new Error("Use a password with at least 10 characters.");
        if (form.password !== form.confirmPassword) throw new Error("The passwords do not match.");
        const credential = await createUserWithEmailAndPassword(auth, form.email.trim(), form.password);
        await sendEmailVerification(credential.user);
        setNotice("Account created. Verify your email, then continue at the one-time setup page.");
        window.location.assign("/setup");
        return;
      }

      const credential = await signInWithEmailAndPassword(auth, form.email.trim(), form.password);
      if (!credential.user.emailVerified) {
        await sendEmailVerification(credential.user);
        setNotice("Verify your email using the link we sent, then sign in again.");
        await firebaseSignOut(auth);
        return;
      }
      const result = await credential.user.getIdTokenResult(true);
      const currentRole = typeof result.claims.role === "string" ? result.claims.role : null;
      setRole(currentRole);
      if (currentRole !== "admin") {
        setError(currentRole
          ? `This account has the "${currentRole}" role. Admin access requires a separate, unassigned operator account.`
          : "This account is not an administrator. Use the one-time setup page if this is the configured operator email.");
      }
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : "Could not authenticate.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await firebaseSignOut(getFirebaseAuth());
    setRole(null);
    setOrders([]);
    setAgents([]);
    setError("");
    setNotice("");
  }

  async function savePrice(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    try {
      await api("/market/prices", {
        method: "PUT",
        body: JSON.stringify({
          ...priceForm,
          farmGatePriceGHS: Number(priceForm.farmGatePriceGHS),
          marketPriceGHS: Number(priceForm.marketPriceGHS)
        })
      });
      setNotice("District price published and available to buyers and farmers.");
      await loadSection("Prices");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not publish price.");
    }
  }

  async function saveAdvisory(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    try {
      await api("/advisories", {
        method: "PUT",
        body: JSON.stringify({
          ...advisoryForm,
          validFrom: new Date(`${advisoryForm.validFrom}T00:00:00`).toISOString(),
          validUntil: new Date(`${advisoryForm.validUntil}T23:59:59`).toISOString(),
          published: true
        })
      });
      setNotice("Advisory published to the public updates feed.");
      await loadSection("Advisories");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not publish advisory.");
    }
  }

  async function setOrderFulfillment(orderId: string, fulfillmentStatus: "Accepted" | "Rejected" | "Cancelled", cancellationReason?: string) {
    setError("");
    setNotice("");
    try {
      await api(`/orders/${encodeURIComponent(orderId)}/fulfillment`, {
        method: "PATCH",
        body: JSON.stringify({ fulfillmentStatus, cancellationReason })
      });
      setNotice(fulfillmentStatus === "Accepted"
        ? "Order accepted and quantity reserved. Payment is not collected in this pilot."
        : fulfillmentStatus === "Cancelled"
          ? "Accepted order cancelled and its quantity released."
          : `Order ${fulfillmentStatus.toLowerCase()}.`);
      await loadSection("Operations");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update order.");
    }
  }

  async function createAgent(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setCreatedAgent(null);
    try {
      const result = await api<{ email: string; temporaryPassword: string }>("/auth/agents", {
        method: "POST",
        body: JSON.stringify(agentForm)
      });
      setCreatedAgent(result);
      setAgentForm({ displayName: "", email: "" });
      setAgents(await api<Agent[]>("/auth/agents"));
      setNotice("Agent created. Copy the temporary password now; it is shown only once.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not create agent.");
    }
  }

  async function disableAgent(uid: string) {
    setError("");
    setNotice("");
    try {
      await api(`/auth/agents/${encodeURIComponent(uid)}/disable`, { method: "POST" });
      setAgents(await api<Agent[]>("/auth/agents"));
      setNotice("Agent access disabled.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not disable agent.");
    }
  }

  return (
    <main className="min-h-screen bg-[#f7faf7] text-slate-800">
      <header className="border-b border-emerald-100 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4">
          <div>
            <p className="text-xs font-black uppercase tracking-wider text-emerald-700">Separate administrator platform</p>
            <h1 className="text-2xl font-black text-emerald-950">Circular Market Console</h1>
          </div>
          {user && <div className="flex items-center gap-3"><span className="hidden text-sm text-slate-600 sm:inline">{user.email}</span><button onClick={() => void signOut()} className="rounded-lg border px-4 py-2 text-sm font-bold">Sign out</button></div>}
        </div>
      </header>

      {error && <div role="alert" className="mx-auto mt-4 max-w-7xl px-5"><p className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">{error}</p></div>}
      {notice && <div role="status" className="mx-auto mt-4 max-w-7xl px-5"><p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">{notice}</p></div>}

      {!authReady && <p className="mx-auto max-w-xl px-5 py-16 text-slate-600">Checking administrator access…</p>}
      {authReady && role !== "admin" && <section className="mx-auto max-w-xl px-5 py-12">
        <div className="rounded-2xl bg-white p-7 shadow-sm">
          <p className="font-bold text-emerald-700">ADMINISTRATOR SIGN-IN</p>
          <h2 className="mt-2 text-2xl font-black">{authMode === "login" ? "Sign in to the console" : "Create the first operator account"}</h2>
          <p className="mt-2 text-sm text-slate-600">This platform is separate from buyer sign-in. Only an administrator role assigned by the backend can open operations.</p>
          {!firebaseConfigured() && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Configure this app's Firebase settings before signing in.</p>}
          <form onSubmit={submitAuth} className="mt-5">
            <label className="block text-sm font-bold">Email<input className={fieldClass} type="email" autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required /></label>
            <label className="mt-3 block text-sm font-bold">Password<input className={fieldClass} type="password" autoComplete={authMode === "register" ? "new-password" : "current-password"} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required minLength={authMode === "register" ? 10 : 1} /></label>
            {authMode === "register" && <label className="mt-3 block text-sm font-bold">Confirm password<input className={fieldClass} type="password" autoComplete="new-password" value={form.confirmPassword} onChange={(event) => setForm({ ...form, confirmPassword: event.target.value })} required minLength={10} /></label>}
            <button disabled={busy || !firebaseConfigured()} className={`${buttonClass} mt-5 w-full`}>{busy ? "Please wait…" : authMode === "register" ? "Create operator account" : "Sign in"}</button>
          </form>
          <p className="mt-4 text-sm text-slate-600">{authMode === "login" ? "First administrator?" : "Already have an account?"}{" "}
            <button onClick={() => { setError(""); setNotice(""); setAuthMode(authMode === "login" ? "register" : "login"); }} className="font-bold text-emerald-800">{authMode === "login" ? "Use one-time setup" : "Sign in"}</button>
          </p>
          <p className="mt-3 text-sm text-slate-600">Already created the dedicated operator account? <a href="/setup" className="font-bold text-emerald-800 underline">Continue one-time setup</a>.</p>
          {role && role !== "admin" && <p className="mt-4 text-sm text-slate-600">Use a separate operator email that has not already been assigned a buyer, farmer, or agent role. Continue setup at <a className="font-bold text-emerald-800 underline" href="/setup">/setup</a>.</p>}
        </div>
      </section>}

      {role === "admin" && <div className="mx-auto max-w-7xl px-5 pb-12">
        <nav className="mt-5 flex gap-2 overflow-x-auto pb-2">{(["Operations", "Prices", "Advisories", "Agents"] as Section[]).map((item) =>
          <button key={item} onClick={() => setSection(item)} className={`shrink-0 rounded-lg px-4 py-2 text-sm font-bold ${section === item ? "bg-emerald-800 text-white" : "bg-emerald-50 text-emerald-950"}`}>{item}</button>
        )}</nav>
        {loading && <p className="py-8 text-slate-600">Loading console data…</p>}
        {!loading && section === "Operations" && <section className="py-5">
          <h2 className="text-2xl font-black">Business operations</h2>
          <p className="mt-1 text-slate-600">Review buyer fulfillment requests. Accepting a request reserves supply; it does not collect payment.</p>
          <div className="mt-4 overflow-x-auto rounded-xl bg-white shadow-sm"><table className="w-full min-w-[950px] text-left"><thead className="bg-emerald-50"><tr>{["Order", "Buyer", "Batches", "Quantity / tier", "Total", "Status", "Action"].map((item) => <th className="p-3" key={item}>{item}</th>)}</tr></thead><tbody>
            {orders.map((order) => <tr className="border-t" key={order.id}>
              <td className="p-3">{order.id}</td><td className="p-3">{order.buyerName || order.buyerId}</td><td className="p-3">{order.batchIds.join(", ")}</td>
              <td className="p-3">{order.quantityKg ?? order.totalWeightKg} kg · {order.buyerTier || "Legacy"}{order.manualReviewRequired && <strong className="block text-amber-800">Manual review</strong>}{order.preHarvestTermsAcceptedAt && <strong className="block text-amber-800">Conditional forecast</strong>}</td>
              <td className="p-3">GHS {order.totalAmountGHS.toFixed(2)}</td><td className="p-3">{order.fulfillmentStatus} · {order.fulfillmentOption || "—"}{order.deliveryZone ? ` (${order.deliveryZone})` : ""}</td>
              <td className="p-3">{order.fulfillmentStatus === "Requested" && <><button onClick={() => void setOrderFulfillment(order.id, "Accepted")} className="rounded bg-emerald-700 px-3 py-2 font-bold text-white">{order.preHarvestTermsAcceptedAt ? "Accept provisional" : "Accept & reserve"}</button><button onClick={() => void setOrderFulfillment(order.id, "Rejected")} className="ml-2 rounded border border-red-400 px-3 py-2 font-bold text-red-700">Reject</button></>}{order.fulfillmentStatus === "Accepted" && <button onClick={() => { const reason = window.prompt("Why is this accepted order being cancelled?"); if (reason?.trim()) void setOrderFulfillment(order.id, "Cancelled", reason); }} className="rounded border border-red-400 px-3 py-2 font-bold text-red-700">Cancel & release stock</button>}</td>
            </tr>)}
          </tbody></table>{!orders.length && <p className="p-6 text-slate-500">No buyer requests.</p>}</div>
        </section>}
        {!loading && section === "Prices" && <section className="grid gap-6 py-5 md:grid-cols-2">
          <form onSubmit={savePrice} className="rounded-2xl bg-white p-6 shadow-sm"><h2 className="text-2xl font-black">Publish crop prices</h2><p className="mt-2 text-sm text-slate-600">Published market prices appear to buyers and farmers and drive buyer quote calculations.</p>
            <label className="mt-4 block text-sm font-bold">Crop<select className={fieldClass} value={priceForm.cropType} onChange={(event) => setPriceForm({ ...priceForm, cropType: event.target.value })}>{SUPPORTED_CROPS.map((crop) => <option key={crop}>{crop}</option>)}</select></label>
            <label className="mt-3 block text-sm font-bold">District<input className={fieldClass} value={priceForm.district} onChange={(event) => setPriceForm({ ...priceForm, district: event.target.value })} required /></label>
            <label className="mt-3 block text-sm font-bold">Farm-gate price (GHS/kg)<input type="number" min="0.01" step="0.01" className={fieldClass} value={priceForm.farmGatePriceGHS} onChange={(event) => setPriceForm({ ...priceForm, farmGatePriceGHS: event.target.value })} required /></label>
            <label className="mt-3 block text-sm font-bold">Buyer market price (GHS/kg)<input type="number" min="0.01" step="0.01" className={fieldClass} value={priceForm.marketPriceGHS} onChange={(event) => setPriceForm({ ...priceForm, marketPriceGHS: event.target.value })} required /></label>
            <button className={`${buttonClass} mt-5`}>Publish price</button>
          </form>
          <div className="rounded-2xl bg-white p-6 shadow-sm"><h2 className="text-xl font-black">Published price list</h2>{prices.map((price) => <article key={`${price.cropType}-${price.district}`} className="mt-3 rounded-lg border p-3"><strong>{price.cropType} · {price.district}</strong><p>Farm gate GHS {price.farmGatePriceGHS.toFixed(2)}/kg · Market GHS {price.marketPriceGHS.toFixed(2)}/kg</p><small>Updated {new Date(price.updatedAt).toLocaleString()}</small></article>)}</div>
        </section>}
        {!loading && section === "Advisories" && <section className="grid gap-6 py-5 md:grid-cols-2">
          <form onSubmit={saveAdvisory} className="rounded-2xl bg-white p-6 shadow-sm"><h2 className="text-2xl font-black">Publish weather / seasonal update</h2><p className="mt-2 text-sm text-slate-600">Published advisories appear on the public landing page and farmer app feed.</p>
            <label className="mt-3 block text-sm font-bold">Region<input className={fieldClass} value={advisoryForm.region} onChange={(event) => setAdvisoryForm({ ...advisoryForm, region: event.target.value })} required /></label>
            <label className="mt-3 block text-sm font-bold">District (optional)<input className={fieldClass} value={advisoryForm.district} onChange={(event) => setAdvisoryForm({ ...advisoryForm, district: event.target.value })} /></label>
            <label className="mt-3 block text-sm font-bold">Language<select className={fieldClass} value={advisoryForm.language} onChange={(event) => setAdvisoryForm({ ...advisoryForm, language: event.target.value })}>{["en", "twi", "ewe", "ga", "hausa"].map((language) => <option key={language}>{language}</option>)}</select></label>
            <label className="mt-3 block text-sm font-bold">Title<input className={fieldClass} value={advisoryForm.title} onChange={(event) => setAdvisoryForm({ ...advisoryForm, title: event.target.value })} required /></label>
            <label className="mt-3 block text-sm font-bold">Message<textarea className={fieldClass} rows={4} value={advisoryForm.message} onChange={(event) => setAdvisoryForm({ ...advisoryForm, message: event.target.value })} required /></label>
            <label className="mt-3 block text-sm font-bold">Severity<select className={fieldClass} value={advisoryForm.severity} onChange={(event) => setAdvisoryForm({ ...advisoryForm, severity: event.target.value })}>{["Info", "Watch", "Warning"].map((value) => <option key={value}>{value}</option>)}</select></label>
            <div className="mt-3 grid grid-cols-2 gap-3"><label className="text-sm font-bold">Valid from<input className={fieldClass} type="date" value={advisoryForm.validFrom} onChange={(event) => setAdvisoryForm({ ...advisoryForm, validFrom: event.target.value })} required /></label><label className="text-sm font-bold">Valid until<input className={fieldClass} type="date" value={advisoryForm.validUntil} onChange={(event) => setAdvisoryForm({ ...advisoryForm, validUntil: event.target.value })} required /></label></div>
            <button className={`${buttonClass} mt-5`}>Publish advisory</button>
          </form>
          <div className="rounded-2xl bg-white p-6 shadow-sm"><h2 className="text-xl font-black">Current advisories</h2>{advisories.map((item) => <article key={item.id} className="mt-3 rounded-lg border p-3"><strong>{item.title}</strong><p>{item.region}{item.district ? ` · ${item.district}` : ""} · {item.language} · {item.severity}</p><p>{item.message}</p><small>Until {new Date(item.validUntil).toLocaleDateString()}</small></article>)}</div>
        </section>}
        {!loading && section === "Agents" && <section className="grid gap-6 py-5 md:grid-cols-2">
          <form onSubmit={createAgent} className="rounded-2xl bg-white p-6 shadow-sm"><h2 className="text-2xl font-black">Issue field-agent account</h2><p className="mt-2 text-sm text-slate-600">Agent gets a unique email and one-time password, and must choose a new password on first login.</p>
            <label className="mt-4 block text-sm font-bold">Agent name<input className={fieldClass} value={agentForm.displayName} onChange={(event) => setAgentForm({ ...agentForm, displayName: event.target.value })} required minLength={2} /></label>
            <label className="mt-3 block text-sm font-bold">Agent email<input className={fieldClass} type="email" value={agentForm.email} onChange={(event) => setAgentForm({ ...agentForm, email: event.target.value })} required /></label>
            <button className={`${buttonClass} mt-5`}>Create agent account</button>
            {createdAgent && <div className="mt-5 rounded-lg border border-amber-300 bg-amber-50 p-4"><strong>Copy this once and give it to the agent</strong><p>Email: {createdAgent.email}</p><p className="break-all font-mono">Temporary password: {createdAgent.temporaryPassword}</p></div>}
          </form>
          <div className="rounded-2xl bg-white p-6 shadow-sm"><h2 className="text-xl font-black">Agent accounts</h2>{agents.map((agent) => <article key={agent.uid} className="mt-3 flex items-center justify-between rounded-lg border p-3"><span><strong>{agent.displayName || agent.email}</strong><small className="block text-slate-500">{agent.email} · {agent.disabled ? "Disabled" : "Active"}</small></span>{!agent.disabled && <button onClick={() => void disableAgent(agent.uid)} className="rounded border border-red-400 px-3 py-2 text-sm font-bold text-red-700">Disable</button>}</article>)}</div>
        </section>}
      </div>}
    </main>
  );
}
