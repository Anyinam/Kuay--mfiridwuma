"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Farmer, FarmPlot, HarvestBatch, MarketPrice, Order } from "@circular/shared";
import { api } from "../lib/api";

type PublicFarmer = Omit<Farmer, "phoneNumber" | "momoNumber">;
type Listing = HarvestBatch & { farmer?: PublicFarmer; plot?: FarmPlot; price?: MarketPrice };
type View = "Marketplace" | "Orders" | "Operations" | "Manage prices";

export default function Page() {
  const [view, setView] = useState<View>("Marketplace");
  const [batches, setBatches] = useState<HarvestBatch[]>([]);
  const [farmers, setFarmers] = useState<PublicFarmer[]>([]);
  const [plots, setPlots] = useState<FarmPlot[]>([]);
  const [prices, setPrices] = useState<MarketPrice[]>([]);
  const [orders, setOrders] = useState<(Order & { buyerName?: string; createdAt?: string })[]>([]);
  const [crop, setCrop] = useState("All crops");
  const [district, setDistrict] = useState("");
  const [selected, setSelected] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [buyerName, setBuyerName] = useState("");
  const [adminToken, setAdminToken] = useState("");
  const [priceForm, setPriceForm] = useState({ cropType: "Maize", district: "", farmGatePriceGHS: "", marketPriceGHS: "" });

  const load = useCallback(async (allOrders = false) => {
    setLoading(true);
    try {
      const [batchRows, farmerRows, plotRows, priceRows, orderRows] = await Promise.all([
        api<HarvestBatch[]>("/batches"),
        api<PublicFarmer[]>("/farmers?public=true"),
        api<FarmPlot[]>("/plots"),
        api<MarketPrice[]>("/market/prices"),
        api<(Order & { buyerName?: string; createdAt?: string })[]>(
          allOrders ? "/orders?all=true" : `/orders?buyerId=${encodeURIComponent(localStorage.getItem("circular-buyer-id") || "")}`,
          allOrders ? { headers: { Authorization: `Bearer ${localStorage.getItem("circular-price-admin-token") || ""}` } } : undefined
        )
      ]);
      setBatches(batchRows); setFarmers(farmerRows); setPlots(plotRows); setPrices(priceRows); setOrders(orderRows); setError("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load marketplace.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    setBuyerName(localStorage.getItem("circular-buyer-name") || "");
    setAdminToken(localStorage.getItem("circular-price-admin-token") || "");
    void load();
  }, [load]);

  const listings = useMemo(() => batches
    .filter((batch) => batch.status === "Forecasted" || batch.status === "Harvested")
    .map((batch) => {
      const farmer = farmers.find((item) => item.id === batch.farmerId);
      return {
        ...batch,
        farmer,
        plot: plots.find((plot) => plot.id === batch.farmPlotId),
        price: prices.find((price) => price.cropType === batch.cropType && price.district === farmer?.district)
      };
    })
    .filter((item) => crop === "All crops" || item.cropType === crop)
    .filter((item) => !district || item.farmer?.district.toLowerCase().includes(district.toLowerCase())), [batches, farmers, plots, prices, crop, district]);

  const createOrder = async (item: Listing) => {
    if (!item.price) {
      setError(`No verified buyer price is set for ${item.cropType} in ${item.farmer?.district || "this district"}.`);
      setView("Manage prices");
      setPriceForm((current) => ({ ...current, cropType: item.cropType, district: item.farmer?.district || "" }));
      return;
    }
    const company = buyerName.trim();
    if (!company) {
      setError("Enter your buyer or company name before requesting an order.");
      return;
    }
    setError(""); setNotice("");
    try {
      const id = localStorage.getItem("circular-buyer-id") || `buyer_${crypto.randomUUID()}`;
      localStorage.setItem("circular-buyer-id", id);
      localStorage.setItem("circular-buyer-name", company);
      const order = await api<Order & { buyerName: string; createdAt: string }>("/orders", {
        method: "POST",
        body: JSON.stringify({ buyerId: id, buyerName: company, batchIds: [item.batchId] })
      });
      setNotice(`Order request ${order.id} created. Payment status is Pending; no escrow or MoMo charge has been taken.`);
      await load();
      setView("Orders");
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "Could not submit order."); }
  };

  const savePrice = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(""); setNotice("");
    localStorage.setItem("circular-price-admin-token", adminToken);
    try {
      await api<MarketPrice>("/market/prices", {
        method: "PUT",
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          cropType: priceForm.cropType,
          district: priceForm.district,
          farmGatePriceGHS: Number(priceForm.farmGatePriceGHS),
          marketPriceGHS: Number(priceForm.marketPriceGHS)
        })
      });
      setNotice("Price published. Farmer and buyer screens now use this updated price.");
      await load();
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "Could not update price."); }
  };

  const updateFulfillment = async (orderId: string, fulfillmentStatus: "Accepted" | "Rejected") => {
    setError(""); setNotice("");
    try {
      await api(`/orders/${encodeURIComponent(orderId)}/fulfillment`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ fulfillmentStatus })
      });
      setNotice(`Order ${orderId} ${fulfillmentStatus.toLowerCase()}. Payment remains pending until settled outside this MVP.`);
      await load(true);
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "Could not update order."); }
  };

  const traceBatch = selected;
  const currentFarmer = traceBatch ? farmers.find((farmer) => farmer.id === traceBatch.farmerId) : undefined;
  const currentPlot = traceBatch ? plots.find((plot) => plot.id === traceBatch.farmPlotId) : undefined;

  return (
    <main className="min-h-screen bg-[#f4f7ef] p-4 text-slate-800 md:p-8">
      <header className="mx-auto max-w-7xl">
        <p className="text-sm font-extrabold tracking-wider text-green-800">CIRCULAR AGRI-MARKET · GHANA</p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <div><h1 className="text-3xl font-black text-green-950 md:text-4xl">Buyer & supply portal</h1><p className="mt-1 text-slate-600">Live listings, orders, provenance, and market price management.</p></div>
          <button onClick={() => void load()} className="rounded-lg border border-green-800 px-4 py-2 font-bold text-green-900">Refresh data</button>
        </div>
        <nav className="mt-6 flex flex-wrap gap-2">
          {(["Marketplace", "Orders", "Operations", "Manage prices"] as View[]).map((item) => <button key={item} onClick={() => { setView(item); setError(""); setNotice(""); if (item === "Operations") void load(true); }} className={`rounded-lg px-4 py-2 font-bold ${view === item ? "bg-green-900 text-white" : "bg-white text-green-900"}`}>{item}</button>)}
        </nav>
      </header>
      <div className="mx-auto mt-5 max-w-7xl">
        {error && <div role="alert" className="mb-4 rounded-lg border border-red-300 bg-red-50 p-3 text-red-800">{error}</div>}
        {notice && <div className="mb-4 rounded-lg border border-green-300 bg-green-50 p-3 text-green-900">{notice}</div>}
        {loading && <p className="py-6 text-slate-600">Loading marketplace data…</p>}
        {!loading && view === "Marketplace" && <>
          <section className="mb-5 grid gap-3 rounded-xl bg-green-950 p-5 text-white sm:grid-cols-3">
            <div><p className="text-sm text-green-200">Active supply listings</p><p className="text-3xl font-black">{listings.length}</p></div>
            <div><p className="text-sm text-green-200">Districts represented</p><p className="text-3xl font-black">{new Set(listings.map((item) => item.farmer?.district).filter(Boolean)).size}</p></div>
            <div><p className="text-sm text-green-200">Market prices available</p><p className="text-3xl font-black">{prices.length}</p></div>
          </section>
          <section className="mb-5 flex flex-wrap gap-3 rounded-xl bg-white p-4 shadow-sm">
            <label className="grid gap-1 text-sm font-bold">Crop
              <select value={crop} onChange={(event) => setCrop(event.target.value)} className="min-w-40 rounded border p-2"><option>All crops</option><option>Maize</option><option>Cassava</option></select>
            </label>
            <label className="grid gap-1 text-sm font-bold">District
              <input value={district} onChange={(event) => setDistrict(event.target.value)} placeholder="Filter by district" className="rounded border p-2" />
            </label>
            <label className="grid gap-1 text-sm font-bold">Buyer / company name
              <input value={buyerName} onChange={(event) => setBuyerName(event.target.value)} onBlur={() => localStorage.setItem("circular-buyer-name", buyerName)} placeholder="Company name" className="rounded border p-2" />
            </label>
          </section>
          <div className="overflow-x-auto rounded-xl bg-white shadow-sm">
            <table className="w-full min-w-[850px] text-left">
              <thead className="bg-green-100 text-sm"><tr>{["Crop / batch", "Location", "Available", "Harvest", "Grade", "Current price", "Actions"].map((head) => <th key={head} className="p-3">{head}</th>)}</tr></thead>
              <tbody>{listings.map((item) => <tr key={item.batchId} className="border-t border-slate-100">
                <td className="p-3"><strong>{item.cropType}</strong><p className="text-xs text-slate-500">{item.batchId}</p></td>
                <td className="p-3">{item.farmer?.district || "Unknown"}<p className="text-xs text-slate-500">{item.farmer?.region}</p></td>
                <td className="p-3">{item.weightKg.toLocaleString()} kg</td>
                <td className="p-3">{item.status}<p className="text-xs text-slate-500">{item.timestamp ? new Date(item.timestamp).toLocaleDateString() : ""}</p></td>
                <td className="p-3">{item.qualityGrade}</td>
                <td className="p-3">{item.price ? `GHS ${item.price.marketPriceGHS.toFixed(2)}/kg` : <span className="text-amber-700">Price not set</span>}</td>
                <td className="p-3"><div className="flex gap-2"><button onClick={() => setSelected(item)} className="rounded border border-green-800 px-3 py-2 text-sm font-bold text-green-900">Trace</button><button onClick={() => void createOrder(item)} className="rounded bg-green-800 px-3 py-2 text-sm font-bold text-white">Request order</button></div></td>
              </tr>)}</tbody>
            </table>
            {!listings.length && <div className="p-10 text-center text-slate-600">{batches.length ? "No listings match your filters." : "No farmer listings yet. New forecasted and harvested batches will appear here."}</div>}
          </div>
          <p className="mt-3 text-xs text-slate-500">Order requests are recorded as Pending. Escrow, payment capture, and shipment fulfillment require configured provider and operations workflows.</p>
        </>}
        {!loading && (view === "Orders" || view === "Operations") && <section className="overflow-x-auto rounded-xl bg-white shadow-sm">
          <h2 className="p-5 text-xl font-black text-green-950">{view === "Operations" ? "Operations · fulfillment requests" : "My order requests"}</h2>
          {view === "Operations" && <p className="px-5 pb-3 text-sm text-slate-600">Staff controls use the same price-admin token. Accepting a request does not capture payment.</p>}
          <table className="w-full min-w-[800px] text-left"><thead className="bg-green-100"><tr>{["Order", "Buyer", "Batch IDs", "Weight", "Total", "Fulfillment", "Payment", ...(view === "Operations" ? ["Action"] : [])].map((item) => <th key={item} className="p-3">{item}</th>)}</tr></thead>
            <tbody>{orders.map((order) => <tr key={order.id} className="border-t"><td className="p-3">{order.id}</td><td className="p-3">{order.buyerName || order.buyerId}</td><td className="p-3">{order.batchIds.join(", ")}</td><td className="p-3">{order.totalWeightKg.toLocaleString()} kg</td><td className="p-3">GHS {order.totalAmountGHS.toFixed(2)}</td><td className="p-3">{order.fulfillmentStatus}</td><td className="p-3">{order.paymentStatus}</td>{view === "Operations" && <td className="p-3">{order.fulfillmentStatus === "Requested" ? <div className="flex gap-2"><button onClick={() => void updateFulfillment(order.id, "Accepted")} className="rounded bg-green-800 px-3 py-2 text-sm font-bold text-white">Accept</button><button onClick={() => void updateFulfillment(order.id, "Rejected")} className="rounded border border-red-500 px-3 py-2 text-sm font-bold text-red-700">Reject</button></div> : "Processed"}</td>}</tr>)}</tbody>
          </table>
          {!orders.length && <p className="p-5 text-slate-600">{view === "Operations" && !adminToken ? "Enter the staff token under Manage prices, then reload Operations." : "No order requests yet."}</p>}
        </section>}
        {!loading && view === "Manage prices" && <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <form onSubmit={savePrice} className="rounded-xl bg-white p-5 shadow-sm">
            <h2 className="text-xl font-black text-green-950">Publish district prices</h2>
            <p className="mt-1 text-sm text-slate-600">Only staff with the configured price-admin token can publish prices. These become the farmer-facing and buyer-facing price source.</p>
            <label className="mt-4 grid gap-1 text-sm font-bold">Admin token<input type="password" value={adminToken} onChange={(event) => setAdminToken(event.target.value)} className="rounded border p-2" required /></label>
            <label className="mt-3 grid gap-1 text-sm font-bold">Crop<select value={priceForm.cropType} onChange={(event) => setPriceForm({ ...priceForm, cropType: event.target.value })} className="rounded border p-2"><option>Maize</option><option>Cassava</option></select></label>
            <label className="mt-3 grid gap-1 text-sm font-bold">District<input value={priceForm.district} onChange={(event) => setPriceForm({ ...priceForm, district: event.target.value })} className="rounded border p-2" required /></label>
            <label className="mt-3 grid gap-1 text-sm font-bold">Farm-gate price (GHS/kg)<input type="number" step="0.01" min="0.01" value={priceForm.farmGatePriceGHS} onChange={(event) => setPriceForm({ ...priceForm, farmGatePriceGHS: event.target.value })} className="rounded border p-2" required /></label>
            <label className="mt-3 grid gap-1 text-sm font-bold">Buyer market price (GHS/kg)<input type="number" step="0.01" min="0.01" value={priceForm.marketPriceGHS} onChange={(event) => setPriceForm({ ...priceForm, marketPriceGHS: event.target.value })} className="rounded border p-2" required /></label>
            <button className="mt-5 rounded-lg bg-green-900 px-4 py-3 font-bold text-white">Publish / update price</button>
          </form>
          <section className="rounded-xl bg-white p-5 shadow-sm">
            <h2 className="text-xl font-black text-green-950">Current published prices</h2>
            {!prices.length && <p className="mt-4 text-slate-600">No district prices entered yet.</p>}
            <div className="mt-3 space-y-3">{prices.map((price) => <article key={`${price.cropType}-${price.district}`} className="rounded-lg border p-3">
              <p className="font-extrabold">{price.cropType} · {price.district}</p><p>Farm gate GHS {price.farmGatePriceGHS.toFixed(2)}/kg · Market GHS {price.marketPriceGHS.toFixed(2)}/kg</p><p className="text-xs text-slate-500">Updated {new Date(price.updatedAt).toLocaleString()}</p>
            </article>)}</div>
          </section>
        </div>}
      </div>
      {traceBatch && <div className="fixed inset-0 z-10 grid place-items-center bg-black/50 p-4" role="dialog" aria-modal="true">
        <section className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-5 shadow-2xl">
          <div className="flex items-start justify-between"><div><p className="text-xs font-bold text-green-800">BATCH TRACEABILITY</p><h2 className="text-2xl font-black">{traceBatch.cropType} · {traceBatch.batchId}</h2></div><button onClick={() => setSelected(null)} className="rounded border px-3 py-1">Close</button></div>
          <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
            <dt className="font-bold">Farmer</dt><dd>{currentFarmer?.fullName || traceBatch.farmerId}</dd>
            <dt className="font-bold">Region / district</dt><dd>{currentFarmer?.region || "—"} / {currentFarmer?.district || "—"}</dd>
            <dt className="font-bold">Community</dt><dd>{currentFarmer?.community || "—"}</dd>
            <dt className="font-bold">Agent verification</dt><dd>{traceBatch.verifiedByAgentId || "Not recorded"}</dd>
            <dt className="font-bold">Weight / grade</dt><dd>{traceBatch.weightKg} kg · {traceBatch.qualityGrade}</dd>
            <dt className="font-bold">Moisture</dt><dd>{traceBatch.moistureContentPercent}%</dd>
            <dt className="font-bold">Harvest status</dt><dd>{traceBatch.status}</dd>
            <dt className="font-bold">Circular fertilizer applied</dt><dd>{currentPlot?.fertilizerApplied ? "Yes" : "No / not recorded"}</dd>
            <dt className="font-bold">Farm plot GPS</dt><dd>{currentPlot?.gpsCoordinates.map((point) => `${point.lat}, ${point.lng}`).join("; ") || "Not recorded"}</dd>
            <dt className="font-bold">Batch logged</dt><dd>{new Date(traceBatch.timestamp).toLocaleString()}</dd>
          </dl>
          <p className="mt-5 rounded bg-amber-50 p-3 text-sm text-amber-900">Ordering creates a pending request only. Payment settlement and shipment status are not automated.</p>
        </section>
      </div>}
    </main>
  );
}
