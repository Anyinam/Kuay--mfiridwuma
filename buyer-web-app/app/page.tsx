"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { User } from "firebase/auth";
import type { Farmer, FarmPlot, FulfillmentOption, HarvestBatch, MarketPrice, Order, WeatherAdvisory } from "@circular/shared";
import { SUPPORTED_CROPS } from "@circular/shared";
import { api } from "../lib/api";
import { firebaseConfigured, getFirebaseAuth } from "../lib/firebase";

type PublicFarmer = Omit<Farmer, "phoneNumber" | "momoNumber" | "authUid" | "registeredByAgentId">;
type Listing = HarvestBatch & { farmer?: PublicFarmer; plot?: FarmPlot; price?: MarketPrice };
type View = "Marketplace" | "Orders" | "Operations" | "Prices" | "Advisories" | "Agents";
type AuthMode = "login" | "register";

const fieldClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-900 focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-100";

export default function Page() {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [view, setView] = useState<View>("Marketplace");
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [form, setForm] = useState({ email: "", password: "", confirmPassword: "", displayName: "", bootstrapToken: "" });
  const [prices, setPrices] = useState<MarketPrice[]>([]);
  const [advisories, setAdvisories] = useState<WeatherAdvisory[]>([]);
  const [batches, setBatches] = useState<HarvestBatch[]>([]);
  const [farmers, setFarmers] = useState<PublicFarmer[]>([]);
  const [plots, setPlots] = useState<FarmPlot[]>([]);
  const [orders, setOrders] = useState<(Order & { buyerName?: string; createdAt?: string })[]>([]);
  const [agents, setAgents] = useState<{ uid: string; email?: string; displayName?: string; disabled: boolean; createdAt?: string }[]>([]);
  const [createdAgent, setCreatedAgent] = useState<{ email: string; temporaryPassword: string } | null>(null);
  const [selected, setSelected] = useState<Listing | null>(null);
  const [orderListing, setOrderListing] = useState<Listing | null>(null);
  const [orderForm, setOrderForm] = useState({ quantityKg: "15", fulfillmentOption: "CITY_HUB_PICKUP" as FulfillmentOption, deliveryZone: "", preHarvestTermsAccepted: false });
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [priceForm, setPriceForm] = useState({ cropType: "Maize", district: "", farmGatePriceGHS: "", marketPriceGHS: "" });
  const [advisoryForm, setAdvisoryForm] = useState({
    region: "Volta", district: "", language: "en", title: "", message: "", severity: "Info",
    validFrom: new Date().toISOString().slice(0, 10), validUntil: "", published: true
  });
  const [agentForm, setAgentForm] = useState({ displayName: "", email: "" });
  const [buyerProfileForm, setBuyerProfileForm] = useState({ displayName: "" });

  const reloadPublic = useCallback(async () => {
    try {
      const [priceRows, advisoryRows] = await Promise.all([
        api<MarketPrice[]>("/market/prices"),
        api<WeatherAdvisory[]>("/advisories")
      ]);
      setPrices(priceRows);
      setAdvisories(advisoryRows);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load market updates.");
    }
  }, []);

  const loadWorkspace = useCallback(async (currentRole: string, requestedView: View = view) => {
    setLoading(true);
    setError("");
    try {
      const [priceRows, advisoryRows] = await Promise.all([
        api<MarketPrice[]>("/market/prices"),
        api<WeatherAdvisory[]>("/advisories")
      ]);
      setPrices(priceRows);
      setAdvisories(advisoryRows);
      if (currentRole === "buyer" && (requestedView === "Marketplace" || requestedView === "Orders")) {
        const [batchRows, farmerRows, plotRows, orderRows] = await Promise.all([
          api<HarvestBatch[]>("/batches"),
          api<PublicFarmer[]>("/farmers?public=true"),
          api<FarmPlot[]>("/plots"),
          api<(Order & { buyerName?: string; createdAt?: string })[]>("/orders")
        ]);
        setBatches(batchRows);
        setFarmers(farmerRows);
        setPlots(plotRows);
        setOrders(orderRows);
      }
      if (currentRole === "admin") {
        if (requestedView === "Operations") setOrders(await api("/orders?all=true"));
        if (requestedView === "Agents") setAgents(await api("/auth/agents"));
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load workspace data.");
    } finally { setLoading(false); }
  }, [view]);

  useEffect(() => {
    void reloadPublic();
    if (!firebaseConfigured()) {
      setAuthReady(true);
      return;
    }
    let unsubscribe: (() => void) | undefined;
    try {
      unsubscribe = getFirebaseAuth().onAuthStateChanged(async (nextUser) => {
        setUser(nextUser);
        setRole(null);
        if (!nextUser) {
          setAuthReady(true);
          return;
        }
        try {
          const result = await nextUser.getIdTokenResult(true);
          const currentRole = typeof result.claims.role === "string" ? result.claims.role : null;
          setRole(currentRole);
          if (currentRole === "buyer" || currentRole === "admin") {
            await loadWorkspace(currentRole);
          }
        } catch (authError) {
          setError(authError instanceof Error ? authError.message : "Could not read account permissions.");
        } finally { setAuthReady(true); }
      });
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : "Firebase sign-in is unavailable.");
      setAuthReady(true);
    }
    return () => unsubscribe?.();
  }, [loadWorkspace, reloadPublic]);

  const listings = useMemo(() => batches
    .filter((batch) => (batch.status === "Forecasted" || batch.status === "Harvested") && (batch.availableKg ?? batch.weightKg) >= 15)
    .map((batch) => {
      const farmer = farmers.find((item) => item.id === batch.farmerId);
      return { ...batch, farmer, plot: plots.find((plot) => plot.id === batch.farmPlotId), price: prices.find((price) => price.cropType === batch.cropType && price.district === farmer?.district) };
    }), [batches, farmers, plots, prices]);

  async function submitAuth(event: React.FormEvent) {
    event.preventDefault();
    setError(""); setNotice(""); setAuthBusy(true);
    try {
      const { createUserWithEmailAndPassword, sendEmailVerification, signInWithEmailAndPassword } = await import("firebase/auth");
      const auth = getFirebaseAuth();
      if (authMode === "register") {
        if (form.password.length < 10) throw new Error("Use a password with at least 10 characters.");
        if (form.password !== form.confirmPassword) throw new Error("The passwords do not match.");
        const credential = await createUserWithEmailAndPassword(auth, form.email.trim(), form.password);
        if (form.displayName.trim()) await (await import("firebase/auth")).updateProfile(credential.user, { displayName: form.displayName.trim() });
        await sendEmailVerification(credential.user);
        setUser(credential.user);
        setNotice("Account created. Verify your email using the link we sent, then return and sign in.");
      } else {
        const credential = await signInWithEmailAndPassword(auth, form.email.trim(), form.password);
        if (!credential.user.emailVerified) {
          await sendEmailVerification(credential.user);
          setNotice("Please verify your email. We sent a fresh verification link.");
          return;
        }
        const result = await credential.user.getIdTokenResult(true);
        const currentRole = typeof result.claims.role === "string" ? result.claims.role : null;
        setRole(currentRole);
        if (currentRole) await loadWorkspace(currentRole);
        else setNotice("Signed in. Complete your buyer profile or use authorized administrator setup.");
      }
    } catch (authError) { setError(authError instanceof Error ? authError.message : "Could not authenticate."); }
    finally { setAuthBusy(false); }
  }

  async function refreshVerifiedEmail() {
    if (!user) return;
    setError(""); setNotice("");
    try {
      await user.reload();
      const refreshed = getFirebaseAuth().currentUser;
      if (!refreshed?.emailVerified) throw new Error("Email is not verified yet. Open the link in your inbox and retry.");
      const result = await refreshed.getIdTokenResult(true);
      const currentRole = typeof result.claims.role === "string" ? result.claims.role : null;
      setUser(refreshed); setRole(currentRole);
      if (currentRole) await loadWorkspace(currentRole);
      else setNotice("Email verified. You can now finish buyer registration.");
    } catch (authError) { setError(authError instanceof Error ? authError.message : "Could not verify email."); }
  }

  async function finishBuyerRegistration(event: React.FormEvent) {
    event.preventDefault();
    setError(""); setNotice(""); setAuthBusy(true);
    try {
      await api("/auth/register/buyer", { method: "POST", body: JSON.stringify({ displayName: form.displayName }) });
      const currentUser = getFirebaseAuth().currentUser!;
      await currentUser.getIdToken(true);
      const token = await currentUser.getIdTokenResult(true);
      setRole(String(token.claims.role));
      setBuyerProfileForm({ displayName: form.displayName });
      await loadWorkspace("buyer", "Marketplace");
      setNotice("Buyer account ready.");
    } catch (authError) { setError(authError instanceof Error ? authError.message : "Could not complete buyer registration."); }
    finally { setAuthBusy(false); }
  }

  async function bootstrapAdmin(event: React.FormEvent) {
    event.preventDefault();
    setError(""); setNotice(""); setAuthBusy(true);
    try {
      await api("/auth/bootstrap-admin", { method: "POST", headers: { "X-Bootstrap-Admin-Token": form.bootstrapToken } });
      const currentUser = getFirebaseAuth().currentUser!;
      await currentUser.getIdToken(true);
      const token = await currentUser.getIdTokenResult(true);
      setRole(String(token.claims.role));
      setView("Operations");
      await loadWorkspace("admin", "Operations");
      setNotice("Administrator workspace enabled.");
    } catch (authError) { setError(authError instanceof Error ? authError.message : "Administrator setup failed."); }
    finally { setAuthBusy(false); }
  }

  async function signOut() {
    await getFirebaseAuth().signOut();
    setUser(null); setRole(null); setView("Marketplace"); setNotice(""); setError("");
  }

  function selectView(next: View, currentRole: string) {
    setView(next);
    void loadWorkspace(currentRole, next);
  }

  function openOrderForm(item: Listing) {
    if (!item.price) {
      setError(`No verified buyer price is set for ${item.cropType} in ${item.farmer?.district || "this district"}.`);
      return;
    }
    setError("");
    setOrderListing(item);
    setOrderForm({
      quantityKg: String(Math.min(15, item.availableKg ?? item.weightKg)),
      fulfillmentOption: "CITY_HUB_PICKUP",
      deliveryZone: "",
      preHarvestTermsAccepted: false
    });
  }

  async function createOrder(event: React.FormEvent) {
    event.preventDefault();
    if (!orderListing) return;
    setError(""); setNotice("");
    try {
      const order = await api<Order>("/orders", {
        method: "POST",
        body: JSON.stringify({
          buyerName: user?.displayName || user?.email,
          batchIds: [orderListing.batchId],
          quantityKg: Number(orderForm.quantityKg),
          fulfillmentOption: orderForm.fulfillmentOption,
          deliveryZone: orderForm.deliveryZone,
          preHarvestTermsAccepted: orderForm.preHarvestTermsAccepted
        })
      });
      setOrderListing(null);
      setNotice(`Request ${order.id} sent for ${order.quantityKg} kg. No payment was collected; the team must review and confirm it.`);
      await loadWorkspace("buyer", "Orders");
      setView("Orders");
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "Could not request supply."); }
  }

  async function savePrice(event: React.FormEvent) {
    event.preventDefault(); setError(""); setNotice("");
    try {
      await api("/market/prices", {
        method: "PUT",
        body: JSON.stringify({ ...priceForm, farmGatePriceGHS: Number(priceForm.farmGatePriceGHS), marketPriceGHS: Number(priceForm.marketPriceGHS) })
      });
      setNotice("District price published and available to signed-in buyers and farmers.");
      await loadWorkspace("admin", "Prices");
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "Could not publish price."); }
  }

  async function saveAdvisory(event: React.FormEvent) {
    event.preventDefault(); setError(""); setNotice("");
    try {
      await api("/advisories", {
        method: "PUT",
        body: JSON.stringify({ ...advisoryForm, validFrom: new Date(`${advisoryForm.validFrom}T00:00:00`).toISOString(), validUntil: new Date(`${advisoryForm.validUntil}T23:59:59`).toISOString() })
      });
      setNotice("Advisory published to the public updates feed.");
      await loadWorkspace("admin", "Advisories");
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "Could not publish advisory."); }
  }

  async function setOrderFulfillment(orderId: string, fulfillmentStatus: "Accepted" | "Rejected" | "Cancelled", cancellationReason?: string) {
    setError(""); setNotice("");
    try {
      await api(`/orders/${encodeURIComponent(orderId)}/fulfillment`, { method: "PATCH", body: JSON.stringify({ fulfillmentStatus, cancellationReason }) });
      setNotice(fulfillmentStatus === "Accepted"
        ? "Order accepted and quantity reserved. Payment is not collected in this pilot."
        : fulfillmentStatus === "Cancelled"
          ? "Accepted order cancelled and its quantity released."
          : `Order ${fulfillmentStatus.toLowerCase()}.`);
      await loadWorkspace("admin", "Operations");
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "Could not update order."); }
  }

  async function createAgent(event: React.FormEvent) {
    event.preventDefault(); setError(""); setNotice(""); setCreatedAgent(null);
    try {
      const result = await api<{ email: string; temporaryPassword: string }>("/auth/agents", { method: "POST", body: JSON.stringify(agentForm) });
      setCreatedAgent(result);
      setAgentForm({ displayName: "", email: "" });
      setAgents(await api("/auth/agents"));
      setNotice("Agent created. Copy the temporary password now; it is shown only once.");
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "Could not create agent."); }
  }

  async function disableAgent(uid: string) {
    setError(""); setNotice("");
    try {
      await api(`/auth/agents/${encodeURIComponent(uid)}/disable`, { method: "POST" });
      setAgents(await api("/auth/agents"));
      setNotice("Agent access disabled.");
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "Could not disable agent."); }
  }

  const chosen = selected;
  const chosenFarmer = chosen ? farmers.find((farmer) => farmer.id === chosen.farmerId) : undefined;
  const chosenPlot = chosen ? plots.find((plot) => plot.id === chosen.farmPlotId) : undefined;

  return (
    <main className="min-h-screen bg-[#f7faf7] text-slate-800">
      <header className="border-b border-emerald-100 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4">
          <a href="#" className="flex items-center gap-3" onClick={(event) => { event.preventDefault(); if (role) selectView("Marketplace", role); else setView("Marketplace"); }}>
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-700 text-2xl text-white">⌂</span>
            <span><strong className="block text-lg leading-tight text-emerald-950">Circular Market</strong><small className="text-slate-500">Ghana · Farm to market</small></span>
          </a>
          {role ? <div className="flex items-center gap-3"><span className="hidden text-sm text-slate-600 sm:inline">{user?.displayName || user?.email} · {role}</span><button onClick={() => void signOut()} className="rounded-lg border px-3 py-2 text-sm font-bold">Sign out</button></div>
            : <div className="flex gap-2"><button onClick={() => { setAuthMode("login"); document.getElementById("account")?.scrollIntoView({ behavior: "smooth" }); }} className="rounded-lg px-4 py-2 font-bold text-emerald-900">Sign in</button><button onClick={() => { setAuthMode("register"); document.getElementById("account")?.scrollIntoView({ behavior: "smooth" }); }} className="rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white">Create account</button></div>}
        </div>
      </header>

      {error && <div role="alert" className="mx-auto mt-4 max-w-7xl px-5"><div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">{error}</div></div>}
      {notice && <div role="status" className="mx-auto mt-4 max-w-7xl px-5"><div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">{notice}</div></div>}

      {!user && <Landing prices={prices} advisories={advisories} mode={authMode} setMode={setAuthMode} form={form} setForm={setForm} submitAuth={submitAuth} busy={authBusy} configured={firebaseConfigured()} />}

      {user && !user.emailVerified && role !== "farmer" && <section className="mx-auto max-w-xl px-5 py-20">
        <div className="rounded-2xl bg-white p-8 shadow-sm"><p className="font-bold text-emerald-700">EMAIL VERIFICATION</p><h1 className="mt-2 text-3xl font-black">Verify your email</h1><p className="mt-3 text-slate-600">Open the verification link we sent to <strong>{user.email}</strong>, then continue.</p>
          <button onClick={() => void refreshVerifiedEmail()} className="mt-6 rounded-lg bg-emerald-700 px-5 py-3 font-bold text-white">I verified my email</button>
          <button onClick={() => void import("firebase/auth").then(({ sendEmailVerification }) => sendEmailVerification(user))} className="ml-3 mt-6 rounded-lg border px-5 py-3 font-bold">Resend email</button>
        </div>
      </section>}

      {user && user.emailVerified && !role && <div className="mx-auto grid max-w-5xl gap-5 px-5 py-16 md:grid-cols-2">
        <form onSubmit={finishBuyerRegistration} className="rounded-2xl bg-white p-7 shadow-sm">
          <p className="font-bold text-emerald-700">BUYER REGISTRATION</p><h1 className="mt-2 text-2xl font-black">Set up your buyer profile</h1>
          <label className="mt-5 block text-sm font-bold">Your name or company name<input className={fieldClass} value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} required minLength={2} /></label>
          <button disabled={authBusy} className="mt-5 w-full rounded-lg bg-emerald-700 px-4 py-3 font-bold text-white">{authBusy ? "Saving…" : "Continue as buyer"}</button>
        </form>
        <form onSubmit={bootstrapAdmin} className="rounded-2xl border border-amber-200 bg-amber-50 p-7">
          <p className="font-bold text-amber-800">INITIAL ADMIN SETUP</p><h2 className="mt-2 text-xl font-black">Authorized staff only</h2>
          <p className="mt-2 text-sm text-amber-950">Use the verified email and one-time bootstrap token configured by the system operator.</p>
          <label className="mt-4 block text-sm font-bold">Bootstrap token<input type="password" className={fieldClass} value={form.bootstrapToken} onChange={(event) => setForm({ ...form, bootstrapToken: event.target.value })} required /></label>
          <button disabled={authBusy} className="mt-4 rounded-lg border border-amber-800 px-4 py-3 font-bold text-amber-950">Set up administrator</button>
        </form>
      </div>}

      {role === "buyer" && <DashboardHeader view={view} setView={(next) => selectView(next, "buyer")} views={["Marketplace", "Orders"]} user={user} onSignOut={signOut} />}
      {role === "admin" && <DashboardHeader view={view} setView={(next) => { setView(next); void loadWorkspace("admin", next); }} views={["Operations", "Prices", "Advisories", "Agents", "Marketplace"]} user={user} onSignOut={signOut} />}

      {role && <div className="mx-auto max-w-7xl px-5 pb-12">
        {loading && <p className="py-10 text-slate-600">Loading your workspace…</p>}
        {!loading && view === "Marketplace" && (role === "buyer" || role === "admin") && <section className="py-6">
          <div className="mb-6 rounded-2xl bg-emerald-950 p-7 text-white"><h1 className="text-3xl font-black">Verified Ghanaian supply</h1><p className="mt-2 text-emerald-100">Live forecasts and harvested produce backed by farm-level traceability.</p></div>
          <div className="overflow-x-auto rounded-xl bg-white shadow-sm"><table className="w-full min-w-[850px] text-left"><thead className="bg-emerald-50"><tr>{["Crop / batch", "District", "Available", "Availability", "Grade", "Market price", "Actions"].map((item) => <th className="p-3" key={item}>{item}</th>)}</tr></thead><tbody>
          {listings.map((item) => <tr key={item.batchId} className="border-t"><td className="p-3 font-bold">{item.cropType}<small className="block text-slate-500">{item.batchId}</small></td><td className="p-3">{item.farmer?.district || "—"}, {item.farmer?.region || "—"}</td><td className="p-3">{(item.availableKg ?? item.weightKg).toLocaleString()} kg</td><td className="p-3">{item.availabilityMode === "PRE_HARVEST" || item.status === "Forecasted" ? `Pre-harvest · expected ${item.plot?.expectedHarvestDate || "date not recorded"}` : "Hub stock"}</td><td className="p-3">{item.qualityGrade}</td><td className="p-3">{item.price ? `GHS ${item.price.marketPriceGHS.toFixed(2)}/kg` : "Price not published"}</td><td className="p-3"><button onClick={() => setSelected(item)} className="rounded border px-3 py-2 font-bold text-emerald-900">Traceability</button>{role === "buyer" && <button onClick={() => openOrderForm(item)} className="ml-2 rounded bg-emerald-700 px-3 py-2 font-bold text-white">Request supply</button>}</td></tr>)}
          </tbody></table>{!listings.length && <p className="p-8 text-slate-500">No live supply listings yet. New agent-verified and farmer forecasts appear here automatically.</p>}</div>
        </section>}
        {!loading && view === "Orders" && role === "buyer" && <section className="py-6"><h2 className="text-2xl font-black">My order requests</h2>
          <div className="mt-4 overflow-x-auto rounded-xl bg-white shadow-sm"><table className="w-full min-w-[750px] text-left"><thead className="bg-emerald-50"><tr>{["Order", "Batch", "Quantity", "Tier", "Reference total", "Fulfillment", "Status", "Payment"].map((item) => <th className="p-3" key={item}>{item}</th>)}</tr></thead><tbody>
            {orders.map((order) => <tr key={order.id} className="border-t"><td className="p-3">{order.id}</td><td className="p-3">{order.batchIds.join(", ")}</td><td className="p-3">{(order.quantityKg ?? order.totalWeightKg).toLocaleString()} kg</td><td className="p-3">{order.buyerTier || "Legacy"}{order.manualReviewRequired ? " · team review" : ""}</td><td className="p-3">GHS {order.totalAmountGHS.toFixed(2)}</td><td className="p-3">{order.fulfillmentOption || "Not specified"}</td><td className="p-3">{order.fulfillmentStatus}{order.preHarvestTermsAcceptedAt ? " · conditional forecast" : ""}</td><td className="p-3">{order.paymentStatus} · not collected</td></tr>)}
          </tbody></table>{!orders.length && <p className="p-6 text-slate-500">No order requests yet.</p>}</div></section>}
        {!loading && view === "Operations" && role === "admin" && <section className="py-6">
          <h2 className="text-2xl font-black">Business operations</h2><p className="mt-1 text-slate-600">Manage buyer requests, visit requests, and supply status.</p>
          <h3 className="mt-6 text-xl font-bold">Buyer fulfillment requests</h3><div className="mt-3 overflow-x-auto rounded-xl bg-white shadow-sm"><table className="w-full min-w-[800px] text-left"><thead className="bg-emerald-50"><tr>{["Order", "Buyer", "Batches", "Quantity / tier", "Total", "Status", "Action"].map((item) => <th className="p-3" key={item}>{item}</th>)}</tr></thead><tbody>
            {orders.map((order) => <tr className="border-t" key={order.id}><td className="p-3">{order.id}</td><td className="p-3">{order.buyerName || order.buyerId}</td><td className="p-3">{order.batchIds.join(", ")}</td><td className="p-3">{order.quantityKg ?? order.totalWeightKg} kg · {order.buyerTier || "Legacy"}{order.manualReviewRequired && <strong className="block text-amber-800">Manual review</strong>}{order.preHarvestTermsAcceptedAt && <strong className="block text-amber-800">Conditional forecast</strong>}</td><td className="p-3">GHS {order.totalAmountGHS.toFixed(2)}</td><td className="p-3">{order.fulfillmentStatus} · {order.fulfillmentOption || "—"}{order.deliveryZone ? ` (${order.deliveryZone})` : ""}</td><td className="p-3">{order.fulfillmentStatus === "Requested" && <><button onClick={() => void setOrderFulfillment(order.id, "Accepted")} className="rounded bg-emerald-700 px-3 py-2 font-bold text-white">{order.preHarvestTermsAcceptedAt ? "Accept provisional request" : "Accept & reserve"}</button><button onClick={() => void setOrderFulfillment(order.id, "Rejected")} className="ml-2 rounded border border-red-400 px-3 py-2 font-bold text-red-700">Reject</button></>}{order.fulfillmentStatus === "Accepted" && <button onClick={() => { const reason = window.prompt("Why is this accepted order being cancelled?"); if (reason?.trim()) void setOrderFulfillment(order.id, "Cancelled", reason); }} className="rounded border border-red-400 px-3 py-2 font-bold text-red-700">Cancel & release stock</button>}</td></tr>)}
          </tbody></table>{!orders.length && <p className="p-6 text-slate-500">No buyer requests.</p>}</div>
        </section>}
        {!loading && view === "Prices" && role === "admin" && <section className="grid gap-6 py-6 md:grid-cols-2">
          <form onSubmit={savePrice} className="rounded-2xl bg-white p-6 shadow-sm"><h2 className="text-2xl font-black">Publish crop prices</h2><p className="mt-2 text-sm text-slate-600">Published market prices appear to signed-in buyers and farmers and drive buyer quote calculations.</p>
            <label className="mt-4 block text-sm font-bold">Crop<select className={fieldClass} value={priceForm.cropType} onChange={(event) => setPriceForm({ ...priceForm, cropType: event.target.value })}>{SUPPORTED_CROPS.map((crop) => <option key={crop}>{crop}</option>)}</select></label>
            <label className="mt-3 block text-sm font-bold">District<input className={fieldClass} value={priceForm.district} onChange={(event) => setPriceForm({ ...priceForm, district: event.target.value })} required /></label>
            <label className="mt-3 block text-sm font-bold">Farm-gate price (GHS/kg)<input type="number" min="0.01" step="0.01" className={fieldClass} value={priceForm.farmGatePriceGHS} onChange={(event) => setPriceForm({ ...priceForm, farmGatePriceGHS: event.target.value })} required /></label>
            <label className="mt-3 block text-sm font-bold">Buyer market price (GHS/kg)<input type="number" min="0.01" step="0.01" className={fieldClass} value={priceForm.marketPriceGHS} onChange={(event) => setPriceForm({ ...priceForm, marketPriceGHS: event.target.value })} required /></label>
            <button className="mt-5 rounded-lg bg-emerald-700 px-4 py-3 font-bold text-white">Publish price</button>
          </form>
          <div className="rounded-2xl bg-white p-6 shadow-sm"><h2 className="text-xl font-black">Published price list</h2>{prices.map((price) => <article key={`${price.cropType}-${price.district}`} className="mt-3 rounded-lg border p-3"><strong>{price.cropType} · {price.district}</strong><p>Farm gate GHS {price.farmGatePriceGHS.toFixed(2)} /kg · Market GHS {price.marketPriceGHS.toFixed(2)} /kg</p><small>Updated {new Date(price.updatedAt).toLocaleString()}</small></article>)}</div>
        </section>}
        {!loading && view === "Advisories" && role === "admin" && <section className="grid gap-6 py-6 md:grid-cols-2">
          <form onSubmit={saveAdvisory} className="rounded-2xl bg-white p-6 shadow-sm"><h2 className="text-2xl font-black">Publish weather / seasonal update</h2><p className="mt-2 text-sm text-slate-600">Published advisories automatically appear on the public landing page and farmer app feed.</p>
            <label className="mt-3 block text-sm font-bold">Region<input className={fieldClass} value={advisoryForm.region} onChange={(event) => setAdvisoryForm({ ...advisoryForm, region: event.target.value })} required /></label>
            <label className="mt-3 block text-sm font-bold">District (optional)<input className={fieldClass} value={advisoryForm.district} onChange={(event) => setAdvisoryForm({ ...advisoryForm, district: event.target.value })} /></label>
            <label className="mt-3 block text-sm font-bold">Language<select className={fieldClass} value={advisoryForm.language} onChange={(event) => setAdvisoryForm({ ...advisoryForm, language: event.target.value })}>{["en","twi","ewe","ga","hausa"].map((lang) => <option key={lang}>{lang}</option>)}</select></label>
            <label className="mt-3 block text-sm font-bold">Title<input className={fieldClass} value={advisoryForm.title} onChange={(event) => setAdvisoryForm({ ...advisoryForm, title: event.target.value })} required /></label>
            <label className="mt-3 block text-sm font-bold">Message<textarea className={fieldClass} rows={4} value={advisoryForm.message} onChange={(event) => setAdvisoryForm({ ...advisoryForm, message: event.target.value })} required /></label>
            <label className="mt-3 block text-sm font-bold">Severity<select className={fieldClass} value={advisoryForm.severity} onChange={(event) => setAdvisoryForm({ ...advisoryForm, severity: event.target.value })}>{["Info","Watch","Warning"].map((value) => <option key={value}>{value}</option>)}</select></label>
            <div className="mt-3 grid grid-cols-2 gap-3"><label className="text-sm font-bold">Valid from<input className={fieldClass} type="date" value={advisoryForm.validFrom} onChange={(event) => setAdvisoryForm({ ...advisoryForm, validFrom: event.target.value })} required /></label><label className="text-sm font-bold">Valid until<input className={fieldClass} type="date" value={advisoryForm.validUntil} onChange={(event) => setAdvisoryForm({ ...advisoryForm, validUntil: event.target.value })} required /></label></div>
            <button className="mt-5 rounded-lg bg-emerald-700 px-4 py-3 font-bold text-white">Publish advisory</button>
          </form>
          <div className="rounded-2xl bg-white p-6 shadow-sm"><h2 className="text-xl font-black">Current advisories</h2>{advisories.map((item) => <article key={item.id} className="mt-3 rounded-lg border p-3"><strong>{item.title}</strong><p>{item.region}{item.district ? ` · ${item.district}` : ""} · {item.language} · {item.severity}</p><p>{item.message}</p><small>Until {new Date(item.validUntil).toLocaleDateString()}</small></article>)}</div>
        </section>}
        {!loading && view === "Agents" && role === "admin" && <section className="grid gap-6 py-6 md:grid-cols-2">
          <form onSubmit={createAgent} className="rounded-2xl bg-white p-6 shadow-sm"><h2 className="text-2xl font-black">Issue field-agent account</h2><p className="mt-2 text-sm text-slate-600">Agent gets a unique email and one-time password, and must choose a new password on first login.</p>
            <label className="mt-4 block text-sm font-bold">Agent name<input className={fieldClass} value={agentForm.displayName} onChange={(event) => setAgentForm({ ...agentForm, displayName: event.target.value })} required minLength={2} /></label>
            <label className="mt-3 block text-sm font-bold">Agent email<input className={fieldClass} type="email" value={agentForm.email} onChange={(event) => setAgentForm({ ...agentForm, email: event.target.value })} required /></label>
            <button className="mt-5 rounded-lg bg-emerald-700 px-4 py-3 font-bold text-white">Create agent account</button>
            {createdAgent && <div className="mt-5 rounded-lg border border-amber-300 bg-amber-50 p-4"><strong>Copy this once and give it to the agent</strong><p>Email: {createdAgent.email}</p><p className="break-all font-mono">Temporary password: {createdAgent.temporaryPassword}</p></div>}
          </form>
          <div className="rounded-2xl bg-white p-6 shadow-sm"><h2 className="text-xl font-black">Agent accounts</h2>{agents.map((agent) => <article key={agent.uid} className="mt-3 flex items-center justify-between rounded-lg border p-3"><span><strong>{agent.displayName || agent.email}</strong><small className="block text-slate-500">{agent.email} · {agent.disabled ? "Disabled" : "Active"}</small></span>{!agent.disabled && <button onClick={() => void disableAgent(agent.uid)} className="rounded border border-red-400 px-3 py-2 text-sm font-bold text-red-700">Disable</button>}</article>)}</div>
        </section>}
      </div>}

      {chosen && <div className="fixed inset-0 z-20 grid place-items-center bg-slate-950/60 p-4" role="dialog" aria-modal="true"><section className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6">
        <div className="flex justify-between"><div><p className="text-xs font-black text-emerald-700">TRACEABILITY LEDGER</p><h2 className="text-2xl font-black">{chosen.cropType} · {chosen.batchId}</h2></div><button onClick={() => setSelected(null)} className="rounded-lg border px-3 py-2">Close</button></div>
        <dl className="mt-5 grid grid-cols-2 gap-3 text-sm"><dt className="font-bold">Farmer</dt><dd>{chosenFarmer?.fullName || chosen.farmerId}</dd><dt className="font-bold">Region / district</dt><dd>{chosenFarmer?.region} / {chosenFarmer?.district}</dd><dt className="font-bold">Community</dt><dd>{chosenFarmer?.community}</dd><dt className="font-bold">Verified agent</dt><dd>{chosen.verifiedByAgentId || "Not recorded"}</dd><dt className="font-bold">Weight / grade</dt><dd>{chosen.weightKg}kg · {chosen.qualityGrade}</dd><dt className="font-bold">Moisture</dt><dd>{chosen.moistureContentPercent}%</dd><dt className="font-bold">Fertilizer applied</dt><dd>{chosenPlot?.fertilizerApplied ? "Yes" : "Not recorded"}</dd><dt className="font-bold">GPS polygon</dt><dd>{chosenPlot?.gpsCoordinates.map((point) => `${point.lat}, ${point.lng}`).join("; ") || "Not recorded"}</dd></dl>
      </section></div>}
      {orderListing && <div className="fixed inset-0 z-30 grid place-items-center bg-slate-950/60 p-4" role="dialog" aria-modal="true"><form onSubmit={createOrder} className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6">
        <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-black text-emerald-700">SUPPLY REQUEST</p><h2 className="text-2xl font-black">{orderListing.cropType} · {orderListing.batchId}</h2><p className="mt-1 text-sm text-slate-600">{(orderListing.availableKg ?? orderListing.weightKg).toLocaleString()} kg currently available · GHS {orderListing.price?.marketPriceGHS.toFixed(2)}/kg reference price</p></div><button type="button" onClick={() => setOrderListing(null)} className="rounded-lg border px-3 py-2">Close</button></div>
        {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <label className="mt-5 block text-sm font-bold">Quantity (kg)<input className={fieldClass} type="number" min="15" max={orderListing.availableKg ?? orderListing.weightKg} step="0.1" value={orderForm.quantityKg} onChange={(event) => setOrderForm({ ...orderForm, quantityKg: event.target.value })} required /></label>
        {Number(orderForm.quantityKg) > 200 && Number(orderForm.quantityKg) < 1000 && <p className="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Orders from 201–999 kg need manual review by the market team before confirmation.</p>}
        <label className="mt-4 block text-sm font-bold">Fulfillment<select className={fieldClass} value={orderForm.fulfillmentOption} onChange={(event) => setOrderForm({ ...orderForm, fulfillmentOption: event.target.value as FulfillmentOption })}>
          <option value="CITY_HUB_PICKUP">City hub pickup (no platform delivery fee)</option>
          <option value="DOORSTEP_DELIVERY">Doorstep delivery (fee quoted by the team)</option>
          <option value="DIRECT_TO_BUYER" disabled={Number(orderForm.quantityKg) < 1000}>Direct truck delivery (1,000 kg+)</option>
        </select></label>
        {orderForm.fulfillmentOption !== "CITY_HUB_PICKUP" && <label className="mt-3 block text-sm font-bold">{orderForm.fulfillmentOption === "DIRECT_TO_BUYER" ? "Buyer facility / destination" : "Delivery area / zone"}<input className={fieldClass} value={orderForm.deliveryZone} onChange={(event) => setOrderForm({ ...orderForm, deliveryZone: event.target.value })} required placeholder="For example: Accra, Madina" /><small className="mt-1 block font-normal text-slate-600">{orderForm.fulfillmentOption === "DOORSTEP_DELIVERY" ? "The team must confirm the delivery fee. No fee is calculated or collected online." : "The team will coordinate the direct truck destination with you."}</small></label>}
        {(orderListing.availabilityMode === "PRE_HARVEST" || orderListing.status === "Forecasted") && <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <strong>Pre-harvest request — no deposit is collected.</strong>
          <p className="mt-1">This is a forecast, not guaranteed stock or a locked purchase. The harvest weight, grade, and final availability must be confirmed before fulfillment. If the crop is short or fails, the team will contact you to revise or cancel the request. This pilot does not take or hold buyer funds.</p>
          <label className="mt-3 flex items-start gap-2 font-semibold"><input className="mt-1" type="checkbox" checked={orderForm.preHarvestTermsAccepted} onChange={(event) => setOrderForm({ ...orderForm, preHarvestTermsAccepted: event.target.checked })} required />I understand this is a conditional, unpaid request and accept harvest confirmation before fulfillment.</label>
        </div>}
        <p className="mt-4 text-xs text-slate-600">{orderListing.availabilityMode === "PRE_HARVEST" || orderListing.status === "Forecasted" ? "Submitting sends a conditional forecast request. No funds are collected or held." : "Submitting sends a request to the market team. It does not charge you; hub stock is reserved only after the team accepts it."}</p>
        <div className="mt-5 flex justify-end gap-3"><button type="button" onClick={() => setOrderListing(null)} className="rounded-lg border px-4 py-3 font-bold">Cancel</button><button disabled={Number(orderForm.quantityKg) < 15 || Number(orderForm.quantityKg) > (orderListing.availableKg ?? orderListing.weightKg) || (orderForm.fulfillmentOption !== "CITY_HUB_PICKUP" && !orderForm.deliveryZone.trim()) || ((orderListing.availabilityMode === "PRE_HARVEST" || orderListing.status === "Forecasted") && !orderForm.preHarvestTermsAccepted)} className="rounded-lg bg-emerald-700 px-4 py-3 font-bold text-white disabled:opacity-50">Send request (no payment)</button></div>
      </form></div>}
      {!authReady && <div className="fixed inset-0 grid place-items-center bg-white/80"><p>Loading account…</p></div>}
    </main>
  );
}

function DashboardHeader({ view, setView, views, user, onSignOut }: { view: View; setView: (view: View) => void; views: View[]; user: User; onSignOut: () => void | Promise<void> }) {
  return <section className="border-b bg-white"><div className="mx-auto max-w-7xl px-5 pt-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-emerald-700">{user.displayName || user.email}</p><h1 className="text-2xl font-black text-emerald-950">{view === "Marketplace" ? "Buyer marketplace" : "Circular Market workspace"}</h1></div><button onClick={() => void onSignOut()} className="rounded-lg border px-4 py-2 text-sm font-bold">Sign out</button></div>
    <nav className="mt-4 flex gap-2 overflow-x-auto pb-2">{views.map((item) => <button key={item} onClick={() => setView(item)} className={`shrink-0 rounded-lg px-4 py-2 text-sm font-bold ${view === item ? "bg-emerald-800 text-white" : "bg-emerald-50 text-emerald-950"}`}>{item}</button>)}</nav></div></section>;
}

function Landing({ prices, advisories, mode, setMode, form, setForm, submitAuth, busy, configured }: {
  prices: MarketPrice[]; advisories: WeatherAdvisory[]; mode: AuthMode; setMode: (mode: AuthMode) => void;
  form: { email: string; password: string; confirmPassword: string; displayName: string; bootstrapToken: string };
  setForm: (form: { email: string; password: string; confirmPassword: string; displayName: string; bootstrapToken: string }) => void;
  submitAuth: (event: React.FormEvent) => void; busy: boolean; configured: boolean;
}) {
  return <>
    <section className="bg-gradient-to-br from-emerald-950 via-emerald-900 to-green-800 text-white"><div className="mx-auto grid max-w-7xl gap-10 px-5 py-16 md:grid-cols-[1.1fr_.9fr] md:items-center md:py-24">
      <div><p className="font-bold tracking-[.2em] text-emerald-200">GHANA'S FARM-TO-MARKET NETWORK</p><h1 className="mt-4 max-w-2xl text-4xl font-black leading-tight md:text-6xl">Better markets for farmers. Reliable supply for business.</h1><p className="mt-5 max-w-xl text-lg leading-relaxed text-emerald-100">Connect smallholder farms with buyers through transparent prices, verified harvests and traceable local supply.</p><div className="mt-8 flex flex-wrap gap-3"><a href="#account" onClick={() => setMode("register")} className="rounded-lg bg-white px-5 py-3 font-extrabold text-emerald-950">Create a buyer account</a><a href="#market-updates" className="rounded-lg border border-emerald-200 px-5 py-3 font-bold text-white">View market updates</a></div>
        <div className="mt-10 grid max-w-lg grid-cols-3 gap-3 text-center"><div><strong className="block text-2xl">Ghana</strong><small className="text-emerald-200">local supply</small></div><div><strong className="block text-2xl">5 crops</strong><small className="text-emerald-200">tracked listings</small></div><div><strong className="block text-2xl">15 kg+</strong><small className="text-emerald-200">buyer requests</small></div></div>
      </div><div className="rounded-2xl border border-white/15 bg-white/10 p-6 backdrop-blur"><p className="text-sm font-bold text-emerald-200">A CONNECTED AGRI-MARKET</p><div className="mt-4 space-y-3">{[["01","Discover transparent district prices"],["02","Request forecast or harvested produce"],["03","Verify farm-to-batch traceability"],["04","Coordinate fulfilment with the market team"]].map(([no,text]) => <div key={no} className="flex items-center gap-4 rounded-xl bg-black/10 p-4"><strong className="text-2xl text-emerald-200">{no}</strong><span className="font-semibold">{text}</span></div>)}</div></div>
    </div></section>
    <section className="mx-auto grid max-w-7xl gap-8 px-5 py-14 md:grid-cols-[1fr_420px]">
      <div><p className="text-sm font-black text-emerald-700">HOW IT WORKS</p><h2 className="mt-2 text-3xl font-black text-emerald-950">One market. Every participant.</h2><div className="mt-6 grid gap-4 sm:grid-cols-3">{[["Farmers","List harvests, track buyer interest and check verified local prices."],["Buyers","Find supply by crop and district, then request a traceable order."],["Field agents","Support onboarding, farm records, grading and offline field work."]].map(([title,desc])=><article key={title} className="rounded-xl border bg-white p-5"><h3 className="font-black text-emerald-950">{title}</h3><p className="mt-2 text-sm leading-relaxed text-slate-600">{desc}</p></article>)}</div>
        <div id="market-updates" className="mt-12 scroll-mt-6"><h2 className="text-2xl font-black text-emerald-950">Market prices</h2><p className="mt-1 text-sm text-slate-600">Prices are published by the Circular Market team and update across participant apps.</p><div className="mt-4 grid gap-3 sm:grid-cols-2">{prices.map((price) => <article key={`${price.cropType}-${price.district}`} className="rounded-xl bg-white p-4 shadow-sm"><strong>{price.cropType} · {price.district}</strong><p className="mt-1">Farm gate GHS {price.farmGatePriceGHS.toFixed(2)}/kg · Market GHS {price.marketPriceGHS.toFixed(2)}/kg</p><small className="text-slate-500">Updated {new Date(price.updatedAt).toLocaleDateString()}</small></article>)}</div>{!prices.length&&<p className="mt-3 text-slate-500">District prices will appear here when the operations team publishes them.</p>}</div>
        <div className="mt-10"><h2 className="text-2xl font-black text-emerald-950">Weather & seasonal updates</h2><div className="mt-4 space-y-3">{advisories.map((item)=><article key={item.id} className="rounded-xl border bg-white p-4"><div className="flex justify-between gap-2"><strong>{item.title}</strong><span className="text-xs font-bold text-emerald-800">{item.region} · {item.language}</span></div><p className="mt-2 text-slate-700">{item.message}</p></article>)}</div>{!advisories.length&&<p className="mt-3 text-slate-500">No current public advisories.</p>}</div>
      </div>
      <div id="account" className="scroll-mt-6"><form onSubmit={submitAuth} className="sticky top-6 rounded-2xl bg-white p-6 shadow-lg shadow-emerald-950/5">
        <p className="text-sm font-black text-emerald-700">{mode === "register" ? "JOIN THE MARKET" : "BUYER ACCESS"}</p><h2 className="mt-2 text-2xl font-black text-emerald-950">{mode === "register" ? "Create your account" : "Sign in to your account"}</h2>
        {!configured&&<p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Sign-in setup is pending. Configure Firebase web settings using the provided `.env.example` before account registration.</p>}
        {mode === "register"&&<label className="mt-4 block text-sm font-bold">Name / company<input className={fieldClass} value={form.displayName} onChange={(event)=>setForm({...form,displayName:event.target.value})} required minLength={2}/></label>}
        <label className="mt-4 block text-sm font-bold">Email<input className={fieldClass} type="email" autoComplete="email" value={form.email} onChange={(event)=>setForm({...form,email:event.target.value})} required/></label>
        <label className="mt-3 block text-sm font-bold">Password<input className={fieldClass} type="password" autoComplete={mode==="register"?"new-password":"current-password"} value={form.password} onChange={(event)=>setForm({...form,password:event.target.value})} required minLength={mode==="register"?10:1}/></label>
        {mode==="register"&&<label className="mt-3 block text-sm font-bold">Confirm password<input className={fieldClass} type="password" autoComplete="new-password" value={form.confirmPassword} onChange={(event)=>setForm({...form,confirmPassword:event.target.value})} required minLength={10}/></label>}
        <button disabled={busy||!configured} className="mt-5 w-full rounded-lg bg-emerald-700 px-4 py-3 font-bold text-white disabled:opacity-50">{busy?"Please wait…":mode==="register"?"Create account":"Sign in"}</button>
        <p className="mt-4 text-center text-sm text-slate-600">{mode==="register"?"Already registered?":"New to the marketplace?"} <button type="button" onClick={()=>setMode(mode==="register"?"login":"register")} className="font-extrabold text-emerald-800">{mode==="register"?"Sign in":"Create an account"}</button></p>
        <p className="mt-4 border-t pt-4 text-xs leading-relaxed text-slate-500">Buyer access is verified by email. Field-agent accounts are issued by authorized market staff; farmer phone sign-in is available in the Farmer app.</p>
      </form></div>
    </section>
    <footer className="border-t bg-white"><div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-3 px-5 py-6 text-sm text-slate-500"><span>© Circular Agri-Market · Ghana</span><span>Transparent pricing · Verified supply · Traceability</span></div></footer>
  </>;
}
