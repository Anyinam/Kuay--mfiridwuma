"use client";

import { useCallback, useEffect, useState } from "react";
import type { AvailabilityMode, CircularFertilizerOrder, CropType, Farmer, HarvestBatch, MarketPrice, MarketPriceScope, Order, WeatherAdvisory } from "@circular/shared";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User
} from "firebase/auth";
import { SUPPORTED_CROPS } from "@circular/shared";
import { isNationalMarketPrice, NATIONAL_MARKET_DISTRICT } from "@circular/shared";
import { api } from "../lib/api";
import { firebaseConfigured, getFirebaseAuth } from "../lib/firebase";

type Section = "Operations" | "Prices" | "Advisories" | "Agents" | "Fertilizer" | "Listings";
type AdminOrder = Order & { buyerName?: string; createdAt?: string };
type AdminFertilizerOrder = CircularFertilizerOrder & { farmerName?: string; district?: string };
type Agent = { uid: string; email?: string; displayName?: string; disabled: boolean; createdAt?: string };
type ListingEditForm = {
  cropType: CropType;
  weightKg: string;
  moistureContentPercent: string;
  qualityGrade: HarvestBatch["qualityGrade"];
  availabilityMode: AvailabilityMode;
};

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
  const [fertilizerOrders, setFertilizerOrders] = useState<AdminFertilizerOrder[]>([]);
  const [prices, setPrices] = useState<MarketPrice[]>([]);
  const [advisories, setAdvisories] = useState<WeatherAdvisory[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [batches, setBatches] = useState<HarvestBatch[]>([]);
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null);
  const [listingEditForm, setListingEditForm] = useState<ListingEditForm>({
    cropType: "Maize", weightKg: "", moistureContentPercent: "0",
    qualityGrade: "Local-Market", availabilityMode: "HUB_STOCKED"
  });
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [createdAgent, setCreatedAgent] = useState<{ email: string; temporaryPassword: string } | null>(null);
  const [priceForm, setPriceForm] = useState({
    cropType: "Maize",
    scope: "district" as MarketPriceScope,
    district: "",
    farmGatePriceGHS: "",
    marketPriceGHS: ""
  });
  const [editingPrice, setEditingPrice] = useState(false);
  const [advisoryForm, setAdvisoryForm] = useState({
    region: "Volta", district: "", language: "en", title: "", message: "", severity: "Info",
    validFrom: new Date().toISOString().slice(0, 10), validUntil: ""
  });
  const [agentForm, setAgentForm] = useState({ displayName: "", email: "" });
  const [busy, setBusy] = useState(false);
  const [fertilizerActionId, setFertilizerActionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pendingFertilizerOrders = fertilizerOrders.filter((order) => order.status === "Pending");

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
      if (requested === "Agents") {
        const [agentRows, farmerRows] = await Promise.all([
          api<Agent[]>("/auth/agents"),
          api<Farmer[]>("/farmers")
        ]);
        setAgents(agentRows);
        setFarmers(farmerRows);
      }
      if (requested === "Fertilizer") setFertilizerOrders(await api<AdminFertilizerOrder[]>("/fertilizer-orders"));
      if (requested === "Listings") {
        const [batchRows, farmerRows] = await Promise.all([
          api<HarvestBatch[]>("/batches"),
          api<Farmer[]>("/farmers")
        ]);
        setBatches(batchRows);
        setFarmers(farmerRows);
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load admin workspace data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (role === "admin") void loadSection(section);
  }, [loadSection, role, section]);

  useEffect(() => {
    if (role !== "admin") return;
    let active = true;
    const refreshFertilizerRequests = async () => {
      try {
        const requests = await api<AdminFertilizerOrder[]>("/fertilizer-orders");
        if (active) setFertilizerOrders(requests);
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : "Could not refresh fertilizer requests.");
      }
    };
    void refreshFertilizerRequests();
    const interval = window.setInterval(() => void refreshFertilizerRequests(), 30_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [role]);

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
    setFertilizerOrders([]);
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
          district: priceForm.scope === "national" ? NATIONAL_MARKET_DISTRICT : priceForm.district.trim(),
          farmGatePriceGHS: Number(priceForm.farmGatePriceGHS),
          marketPriceGHS: Number(priceForm.marketPriceGHS)
        })
      });
      setNotice(priceForm.scope === "national"
        ? "National benchmark published. It is used only when a district price is unavailable."
        : editingPrice ? "District price updated." : "District price published and available to buyers and farmers.");
      setEditingPrice(false);
      setPriceForm({ cropType: "Maize", scope: "district", district: "", farmGatePriceGHS: "", marketPriceGHS: "" });
      await loadSection("Prices");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not publish price.");
    }
  }

  function editPrice(price: MarketPrice) {
    const national = isNationalMarketPrice(price);
    setPriceForm({
      cropType: price.cropType,
      scope: national ? "national" : "district",
      district: national ? "" : price.district,
      farmGatePriceGHS: String(price.farmGatePriceGHS),
      marketPriceGHS: String(price.marketPriceGHS)
    });
    setEditingPrice(true);
  }

  function cancelPriceEdit() {
    setEditingPrice(false);
    setPriceForm({ cropType: "Maize", scope: "district", district: "", farmGatePriceGHS: "", marketPriceGHS: "" });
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

  async function updateFertilizerStatus(order: AdminFertilizerOrder) {
    const nextStatus = order.status === "Pending" ? "Approved"
      : order.status === "Approved" ? "Dispatched"
        : order.status === "Dispatched" ? "Delivered"
          : null;
    if (!nextStatus) return;
    if (nextStatus === "Delivered" && !window.confirm("Confirm that the farmer has received this fertilizer?")) return;

    setError("");
    setNotice("");
    setFertilizerActionId(order.id);
    try {
      await api(`/fertilizer-orders/${encodeURIComponent(order.id)}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus })
      });
      setNotice(nextStatus === "Approved" ? "Fertilizer request confirmed."
        : nextStatus === "Dispatched" ? "Fertilizer dispatch recorded."
          : "Farmer receipt recorded.");
      await loadSection("Fertilizer");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update fertilizer request.");
    } finally {
      setFertilizerActionId(null);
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

  async function assignFarmer(farmerId: string, agentId: string) {
    setError("");
    setNotice("");
    try {
      await api(`/farmers/${encodeURIComponent(farmerId)}/agent`, {
        method: "PATCH",
        body: JSON.stringify({ agentId: agentId || null })
      });
      setNotice(agentId ? "Farmer assigned to the field agent." : "Farmer assignment cleared.");
      await loadSection("Agents");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update farmer assignment.");
    }
  }

  function editListing(batch: HarvestBatch) {
    setEditingBatchId(batch.batchId);
    setListingEditForm({
      cropType: batch.cropType,
      weightKg: String(batch.weightKg),
      moistureContentPercent: String(batch.moistureContentPercent),
      qualityGrade: batch.qualityGrade,
      availabilityMode: batch.availabilityMode || (batch.status === "Forecasted" ? "PRE_HARVEST" : "HUB_STOCKED")
    });
  }

  async function saveListingEdit(batchId: string) {
    setError("");
    setNotice("");
    try {
      await api(`/batches/${encodeURIComponent(batchId)}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...listingEditForm,
          weightKg: Number(listingEditForm.weightKg),
          moistureContentPercent: Number(listingEditForm.moistureContentPercent),
          status: listingEditForm.availabilityMode === "PRE_HARVEST" ? "Forecasted" : "Harvested"
        })
      });
      setEditingBatchId(null);
      setNotice("Listing updated and returned to pending review.");
      await loadSection("Listings");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update listing.");
    }
  }

  async function reviewListing(batchId: string, status: "Approved" | "Rejected") {
    const note = reviewNotes[batchId] || "";
    setError("");
    setNotice("");
    try {
      await api(`/batches/${encodeURIComponent(batchId)}/review`, {
        method: "PATCH",
        body: JSON.stringify({ status, note })
      });
      setReviewNotes((current) => ({ ...current, [batchId]: "" }));
      setNotice(status === "Approved" ? "Listing approved and visible to buyers." : "Listing rejected with feedback for correction.");
      await loadSection("Listings");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not review listing.");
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
        <nav className="mt-5 flex gap-2 overflow-x-auto pb-2">{(["Operations", "Prices", "Advisories", "Agents", "Fertilizer", "Listings"] as Section[]).map((item) =>
          <button key={item} onClick={() => setSection(item)} className={`shrink-0 rounded-lg px-4 py-2 text-sm font-bold ${section === item ? "bg-emerald-800 text-white" : "bg-emerald-50 text-emerald-950"}`}>{item}{item === "Fertilizer" && pendingFertilizerOrders.length > 0 ? ` · ${pendingFertilizerOrders.length}` : ""}</button>
        )}</nav>
        {loading && <p className="py-8 text-slate-600">Loading console data…</p>}
        {!loading && section === "Operations" && <section className="py-5">
          <h2 className="text-2xl font-black">Business operations</h2>
          <p className="mt-1 text-slate-600">Review buyer fulfillment requests. Accepting a request reserves supply; it does not collect payment.</p>
          {pendingFertilizerOrders.length > 0 && <button onClick={() => setSection("Fertilizer")} role="status" className="mt-4 w-full rounded-lg border border-amber-300 bg-amber-50 p-4 text-left font-bold text-amber-950">New fertilizer requests need attention ({pendingFertilizerOrders.length}). View requests →</button>}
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
          <form onSubmit={savePrice} className="rounded-2xl bg-white p-6 shadow-sm"><h2 className="text-2xl font-black">{editingPrice ? "Edit published price" : "Publish crop prices"}</h2><p className="mt-2 text-sm text-slate-600">District prices take precedence. National benchmarks are used only when a district price is not available. Enter all prices in GHS per kg.</p>
            <label className="mt-4 block text-sm font-bold">Crop<select disabled={editingPrice} className={fieldClass} value={priceForm.cropType} onChange={(event) => setPriceForm({ ...priceForm, cropType: event.target.value })}>{SUPPORTED_CROPS.map((crop) => <option key={crop}>{crop}</option>)}</select></label>
            <label className="mt-3 block text-sm font-bold">Price applies to<select disabled={editingPrice} className={fieldClass} value={priceForm.scope} onChange={(event) => setPriceForm({ ...priceForm, scope: event.target.value as MarketPriceScope, district: "" })}><option value="district">One district</option><option value="national">National benchmark fallback</option></select></label>
            {priceForm.scope === "district"
              ? <label className="mt-3 block text-sm font-bold">District<input disabled={editingPrice} className={fieldClass} value={priceForm.district} onChange={(event) => setPriceForm({ ...priceForm, district: event.target.value })} required /></label>
              : <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">This benchmark is shown only when no price exists for a farmer's district.</p>}
            <label className="mt-3 block text-sm font-bold">Farm-gate price (GHS/kg)<input type="number" min="0.01" step="0.01" className={fieldClass} value={priceForm.farmGatePriceGHS} onChange={(event) => setPriceForm({ ...priceForm, farmGatePriceGHS: event.target.value })} required /></label>
            <label className="mt-3 block text-sm font-bold">Buyer market price (GHS/kg)<input type="number" min="0.01" step="0.01" className={fieldClass} value={priceForm.marketPriceGHS} onChange={(event) => setPriceForm({ ...priceForm, marketPriceGHS: event.target.value })} required /></label>
            <div className="mt-5 flex flex-wrap gap-2"><button className={buttonClass}>{editingPrice ? "Save price changes" : priceForm.scope === "national" ? "Publish benchmark" : "Publish district price"}</button>{editingPrice && <button type="button" onClick={cancelPriceEdit} className="rounded-lg border px-4 py-3 font-bold">Cancel edit</button>}</div>
          </form>
          <div className="rounded-2xl bg-white p-6 shadow-sm"><h2 className="text-xl font-black">Published price list</h2>{prices.map((price) => <article key={`${price.cropType}-${price.district}`} className="mt-3 rounded-lg border p-3"><div className="flex items-start justify-between gap-3"><strong>{price.cropType} · {isNationalMarketPrice(price) ? "National benchmark" : price.district}</strong><button type="button" onClick={() => editPrice(price)} className="rounded border px-3 py-1 text-sm font-bold text-emerald-900">Edit</button></div><p className="mt-1">Farm gate GHS {price.farmGatePriceGHS.toFixed(2)}/kg · Market GHS {price.marketPriceGHS.toFixed(2)}/kg</p><small>Updated {new Date(price.updatedAt).toLocaleString()}</small></article>)}</div>
        </section>}
        {!loading && section === "Fertilizer" && <section className="py-5">
          <h2 className="text-2xl font-black">Fertilizer requests</h2>
          <p className="mt-1 text-slate-600">Confirm requests, record dispatch, and mark delivery only after the farmer has received the fertilizer.</p>
          {fertilizerOrders.map((order) => {
            const nextStatus = order.status === "Pending" ? "Approved"
              : order.status === "Approved" ? "Dispatched"
                : order.status === "Dispatched" ? "Delivered"
                  : null;
            const actionLabel = order.status === "Pending" ? "Confirm request"
              : order.status === "Approved" ? "Mark dispatched"
                : order.status === "Dispatched" ? "Mark received by farmer"
                  : null;
            return <article key={order.id} className="mt-3 rounded-xl border bg-white p-4 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-2"><strong>{order.farmerName || `Farmer ${order.farmerId}`}{order.district ? ` · ${order.district}` : ""}</strong><span className={`rounded-full px-3 py-1 text-sm font-bold ${order.status === "Pending" ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-900"}`}>{order.status}</span></div><p className="mt-2">{order.bagsQuantity} bag{order.bagsQuantity === 1 ? "" : "s"} · {order.seasonalWindow}</p>{order.deliveredAt && <p className="mt-1 text-sm text-slate-600">Received {new Date(order.deliveredAt).toLocaleString()}</p>}<div className="mt-3 flex flex-wrap items-center gap-2"><small className="text-slate-500">Request {order.id}</small>{nextStatus && actionLabel && <button disabled={fertilizerActionId === order.id} onClick={() => void updateFertilizerStatus(order)} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{fertilizerActionId === order.id ? "Updating…" : actionLabel}</button>}</div></article>;
          })}
          {!fertilizerOrders.length && <p className="mt-4 rounded-lg bg-white p-5 text-slate-600">No fertilizer requests yet.</p>}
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
          <div className="rounded-2xl bg-white p-6 shadow-sm md:col-span-2"><h2 className="text-xl font-black">Farmer assignments</h2><p className="mt-1 text-sm text-slate-600">Agents can access only farmers assigned here. Assign existing self-registered and USSD farmers or transfer a farmer to another agent.</p>
            {farmers.map((farmer) => <article key={farmer.id} className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"><span><strong>{farmer.fullName}</strong><small className="block text-slate-500">{farmer.phoneNumber} · {farmer.district}, {farmer.region}</small></span><select className={`${fieldClass} max-w-sm`} value={farmer.registeredByAgentId || ""} onChange={(event) => void assignFarmer(farmer.id, event.target.value)}><option value="">Unassigned</option>{agents.map((agent) => <option key={agent.uid} value={agent.uid} disabled={agent.disabled}>{agent.displayName || agent.email}{agent.disabled ? " (disabled)" : ""}</option>)}</select></article>)}
            {!farmers.length && <p className="mt-3 text-slate-500">No farmer profiles are registered.</p>}
          </div>
        </section>}
        {!loading && section === "Listings" && <section className="py-5">
          <h2 className="text-2xl font-black">Produce listing review</h2>
          <p className="mt-1 text-slate-600">New and corrected listings stay hidden from buyers until approved. Existing listings without a review status remain visible as legacy listings.</p>
          {batches.map((batch) => {
            const farmer = farmers.find((item) => item.id === batch.farmerId);
            const reviewStatus = batch.listingReviewStatus || "Legacy · already published";
            const activeListing = ["Forecasted", "Harvested"].includes(batch.status);
            return <article key={batch.batchId} className="mt-4 rounded-xl border bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3"><div><strong>{batch.cropType} · {batch.weightKg} kg · {batch.qualityGrade}</strong><p className="text-sm text-slate-600">{batch.batchId} · {farmer?.fullName || batch.farmerId} · {farmer?.district || "District unknown"}</p><p className="mt-1 text-sm font-bold">Review: {reviewStatus}{batch.listingReviewNote ? ` · ${batch.listingReviewNote}` : ""}</p></div>{activeListing ? <button onClick={() => editListing(batch)} className="rounded border px-3 py-2 font-bold text-emerald-900">Correct listing</button> : <span className="text-sm text-slate-500">Closed batch · read-only</span>}</div>
              {editingBatchId === batch.batchId && activeListing && <div className="mt-4 grid gap-3 rounded-lg bg-slate-50 p-4 md:grid-cols-2">
                <label className="text-sm font-bold">Crop<select className={fieldClass} value={listingEditForm.cropType} onChange={(event) => setListingEditForm({ ...listingEditForm, cropType: event.target.value as CropType })}>{SUPPORTED_CROPS.map((crop) => <option key={crop}>{crop}</option>)}</select></label>
                <label className="text-sm font-bold">Quantity (kg)<input type="number" min="0.01" step="0.01" className={fieldClass} value={listingEditForm.weightKg} onChange={(event) => setListingEditForm({ ...listingEditForm, weightKg: event.target.value })} /></label>
                <label className="text-sm font-bold">Moisture (%)<input type="number" min="0" max="100" step="0.1" className={fieldClass} value={listingEditForm.moistureContentPercent} onChange={(event) => setListingEditForm({ ...listingEditForm, moistureContentPercent: event.target.value })} /></label>
                <label className="text-sm font-bold">Quality grade<select className={fieldClass} value={listingEditForm.qualityGrade} onChange={(event) => setListingEditForm({ ...listingEditForm, qualityGrade: event.target.value as HarvestBatch["qualityGrade"] })}>{["Export-Grade", "Processing-Grade", "Local-Market"].map((grade) => <option key={grade}>{grade}</option>)}</select></label>
                <label className="text-sm font-bold">Availability<select className={fieldClass} value={listingEditForm.availabilityMode} onChange={(event) => setListingEditForm({ ...listingEditForm, availabilityMode: event.target.value as AvailabilityMode })}><option value="HUB_STOCKED">Harvested / ready stock</option><option value="PRE_HARVEST">Pre-harvest forecast</option></select></label>
                <div className="flex items-end gap-2"><button onClick={() => void saveListingEdit(batch.batchId)} className={buttonClass}>Save correction</button><button onClick={() => setEditingBatchId(null)} className="rounded-lg border px-4 py-3 font-bold">Cancel</button></div>
              </div>}
              {activeListing && batch.listingReviewStatus !== "Approved" && <div className="mt-4 flex flex-wrap items-center gap-2">
                {batch.listingReviewStatus !== "Pending" && <button onClick={() => void reviewListing(batch.batchId, "Approved")} className="rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white">Approve for buyers</button>}
                {batch.listingReviewStatus !== "Rejected" && <><input className={`${fieldClass} max-w-md`} value={reviewNotes[batch.batchId] || ""} onChange={(event) => setReviewNotes((current) => ({ ...current, [batch.batchId]: event.target.value }))} placeholder="Reason required if rejecting" /><button onClick={() => void reviewListing(batch.batchId, "Rejected")} className="rounded-lg border border-red-400 px-4 py-2 font-bold text-red-700">Reject</button></>}
              </div>}
            </article>;
          })}
          {!batches.length && <p className="mt-4 rounded-lg bg-white p-5 text-slate-600">No produce listings have been submitted.</p>}
        </section>}
      </div>}
    </main>
  );
}
