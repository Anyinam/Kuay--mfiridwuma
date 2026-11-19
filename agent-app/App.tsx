import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import type { Farmer, FarmPlot, HarvestBatch } from "@circular/shared";
import { api, ApiError } from "./src/api";
import { useOfflineSync } from "./src/hooks/useOfflineSync";

type Screen = "Farmers" | "Farm plots" | "Harvest grading";
type FieldProps = { label: string; value: string; onChangeText: (value: string) => void; multiline?: boolean };
const input = { borderWidth: 1, borderColor: "#a3b18a", borderRadius: 9, backgroundColor: "white", padding: 12, fontSize: 16, marginTop: 5 };

function Field({ label, value, onChangeText, multiline }: FieldProps) {
  return <><Text style={{ fontWeight: "700", color: "#344e41", marginTop: 12 }}>{label}</Text><TextInput value={value} onChangeText={onChangeText} multiline={multiline} style={[input, multiline ? { minHeight: 82, textAlignVertical: "top" } : {}]} /></>;
}

function Option<T extends string>({ value, options, onChange }: { value: T; options: T[]; onChange: (value: T) => void }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 8 }}>{options.map((option) =>
    <Pressable key={option} onPress={() => onChange(option)} style={{ backgroundColor: value === option ? "#1b4332" : "#e9f5db", borderRadius: 8, padding: 10, marginRight: 7, marginBottom: 5 }}>
      <Text style={{ color: value === option ? "white" : "#1b4332", fontWeight: "700" }}>{option}</Text>
    </Pressable>)}</View>;
}

export default function App() {
  const { queue, queued, online, syncing, syncError, enqueue, sync } = useOfflineSync();
  const [screen, setScreen] = useState<Screen>("Farmers");
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [plots, setPlots] = useState<FarmPlot[]>([]);
  const [batches, setBatches] = useState<HarvestBatch[]>([]);
  const [selectedFarmer, setSelectedFarmer] = useState("");
  const [selectedPlot, setSelectedPlot] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [farmerForm, setFarmerForm] = useState({ fullName: "", phoneNumber: "", preferredLanguage: "twi", region: "Volta", district: "", community: "", momoNetwork: "MTN", momoNumber: "" });
  const [plotForm, setPlotForm] = useState({ cropType: "Maize", acreage: "", plantingDate: "", expectedHarvestDate: "", estimatedYieldKg: "", gpsText: "" });
  const [batchForm, setBatchForm] = useState({ cropType: "Maize", weightKg: "", moistureContentPercent: "0", qualityGrade: "Local-Market" });

  const loadData = useCallback(async () => {
    if (!online) return;
    try {
      const [farmerRows, plotRows, batchRows] = await Promise.all([
        api<Farmer[]>("/farmers"), api<FarmPlot[]>("/plots"), api<HarvestBatch[]>("/batches")
      ]);
      const queuedFarmers = queue.filter((item) => item.path === "/farmers").map((item) => item.body as Farmer);
      setFarmers([...farmerRows, ...queuedFarmers.filter((queuedFarmer) => !farmerRows.some((farmer) => farmer.id === queuedFarmer.id))]);
      setPlots(plotRows); setBatches(batchRows);
      setError("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load field records.");
    }
  }, [online, queue]);

  useEffect(() => { void loadData(); }, [loadData]);
  useEffect(() => {
    const queuedFarmers = queue.filter((item) => item.path === "/farmers").map((item) => item.body as Farmer);
    const queuedPlots = queue.filter((item) => item.path === "/plots").map((item) => item.body as FarmPlot);
    const queuedBatches = queue.filter((item) => item.path === "/batches").map((item) => item.body as HarvestBatch);
    setFarmers((current) => [...current, ...queuedFarmers.filter((item) => !current.some((farmer) => farmer.id === item.id))]);
    setPlots((current) => [...current, ...queuedPlots.filter((item) => !current.some((plot) => plot.id === item.id))]);
    setBatches((current) => [...current, ...queuedBatches.filter((item) => !current.some((batch) => batch.batchId === item.batchId))]);
  }, [queue]);

  const submit = async (path: string, body: object, optimistic?: () => void) => {
    setBusy(true); setError(""); setNotice("");
    try {
      await api(path, { method: "POST", body: JSON.stringify(body) });
      setNotice("Record saved to the shared marketplace.");
      await loadData();
    } catch (requestError) {
      if (!(requestError instanceof ApiError)) {
        await enqueue(path, body);
        optimistic?.();
        setNotice("Connection unavailable. Record is safely queued and will sync when online.");
      } else setError(requestError.message);
    } finally { setBusy(false); }
  };

  const registerFarmer = async () => {
    const farmer: Farmer = {
      ...farmerForm,
      id: `farmer_${Date.now()}`,
      preferredLanguage: farmerForm.preferredLanguage as Farmer["preferredLanguage"],
      momoNetwork: farmerForm.momoNetwork as Farmer["momoNetwork"],
      onboardingChannel: "field-agent",
      createdAt: new Date().toISOString()
    };
    await submit("/farmers", farmer, () => setFarmers((current) => [farmer, ...current]));
    setSelectedFarmer(farmer.id);
  };

  const savePlot = async () => {
    const coordinates = plotForm.gpsText.split("\n").map((line) => line.split(",").map(Number))
      .filter((pair) => pair.length === 2 && pair.every(Number.isFinite))
      .map(([lat, lng]) => ({ lat, lng }));
    if (coordinates.length < 3) { setError("Enter at least 3 farm boundary GPS points (latitude,longitude; one pair per line)."); return; }
    const plot: FarmPlot = {
      id: `plot_${Date.now()}`, farmerId: selectedFarmer, cropType: plotForm.cropType as FarmPlot["cropType"],
      acreage: Number(plotForm.acreage), gpsCoordinates: coordinates,
      plantingDate: plotForm.plantingDate, expectedHarvestDate: plotForm.expectedHarvestDate,
      estimatedYieldKg: Number(plotForm.estimatedYieldKg), fertilizerApplied: false
    };
    await submit("/plots", plot, () => setPlots((current) => [plot, ...current]));
    setSelectedPlot(plot.id);
  };

  const saveBatch = async () => {
    const batch: HarvestBatch = {
      batchId: `CAM-${Date.now().toString(36).toUpperCase()}`,
      farmerId: selectedFarmer, farmPlotId: selectedPlot,
      verifiedByAgentId: "field-agent",
      cropType: batchForm.cropType as HarvestBatch["cropType"],
      weightKg: Number(batchForm.weightKg),
      moistureContentPercent: Number(batchForm.moistureContentPercent),
      qualityGrade: batchForm.qualityGrade as HarvestBatch["qualityGrade"],
      status: "Harvested", timestamp: new Date().toISOString()
    };
    await submit("/batches", batch, () => setBatches((current) => [batch, ...current]));
  };

  const activeFarmer = farmers.find((farmer) => farmer.id === selectedFarmer);
  const activeFarmerPlots = plots.filter((plot) => plot.farmerId === selectedFarmer);
  const relevantPlots = activeFarmerPlots.length ? activeFarmerPlots : queue.filter((item) => item.path === "/plots" && (item.body as FarmPlot).farmerId === selectedFarmer).map((item) => item.body as FarmPlot);
  const relevantBatches = batches.filter((batch) => batch.farmerId === selectedFarmer);

  return <View style={{ flex: 1, backgroundColor: "#f6f8f2", paddingTop: 38 }}>
    <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
      <Text style={{ fontSize: 12, fontWeight: "900", color: "#1b4332" }}>CIRCULAR AGRI-MARKET · FIELD OPERATIONS</Text>
      <Text style={{ fontSize: 25, fontWeight: "900", color: "#1b4332", marginTop: 4 }}>Agent workspace</Text>
      <View style={{ backgroundColor: online ? "#dcfce7" : "#ffedd5", borderRadius: 9, padding: 10, marginTop: 10 }}>
        <Text style={{ color: online ? "#166534" : "#9a3412", fontWeight: "800" }}>{!online ? `Offline mode · ${queued} records queued` : syncing ? `Syncing · ${queued} records remaining` : queued ? `Online · ${queued} records queued for sync` : "Online · all data synced"}</Text>
      </View>
      {syncError ? <Text style={{ color: "#b42318", marginTop: 7 }}>{syncError}</Text> : null}
      {error ? <Text style={{ color: "#b42318", marginTop: 7 }}>{error}</Text> : null}
      {notice ? <Text style={{ color: "#237a45", marginTop: 7 }}>{notice}</Text> : null}
    </View>
    <View style={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 10 }}>
      {(["Farmers", "Farm plots", "Harvest grading"] as Screen[]).map((item) => <Pressable key={item} onPress={() => { setScreen(item); setError(""); }} style={{ backgroundColor: screen === item ? "#1b4332" : "#e9f5db", borderRadius: 8, margin: 4, padding: 10 }}><Text style={{ color: screen === item ? "white" : "#1b4332", fontWeight: "800" }}>{item}</Text></Pressable>)}
      {queued > 0 && online && <Pressable disabled={syncing} onPress={() => void sync()} style={{ backgroundColor: "#e9f5db", borderRadius: 8, margin: 4, padding: 10 }}><Text style={{ color: "#1b4332", fontWeight: "800" }}>{syncing ? "Syncing…" : "Sync now"}</Text></Pressable>}
    </View>
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 30 }}>
      {screen === "Farmers" && <>
        <Text style={{ color: "#52665a" }}>Enroll a farmer with their consent. Phone number links their record to farmer app and USSD.</Text>
        {([
          ["fullName", "Farmer full name"], ["phoneNumber", "Phone number"], ["preferredLanguage", "Language (twi/ewe/ga/hausa/en)"],
          ["region", "Region"], ["district", "District"], ["community", "Community"], ["momoNetwork", "MoMo network (MTN/Telecel/AT)"], ["momoNumber", "MoMo number"]
        ] as const).map(([key, label]) => <Field key={key} label={label} value={farmerForm[key]} onChangeText={(value) => setFarmerForm((current) => ({ ...current, [key]: value }))} />)}
        <Pressable disabled={busy} onPress={() => void registerFarmer()} style={{ backgroundColor: "#1b4332", borderRadius: 10, padding: 14, marginTop: 16, opacity: busy ? 0.6 : 1 }}><Text style={{ color: "white", textAlign: "center", fontWeight: "900" }}>{busy ? "Saving…" : "Register farmer"}</Text></Pressable>
        <Text style={{ fontSize: 19, fontWeight: "900", color: "#1b4332", marginTop: 24 }}>Farmer directory · {farmers.length}</Text>
        {farmers.map((farmer) => <Pressable key={farmer.id} onPress={() => { setSelectedFarmer(farmer.id); setNotice(`Selected ${farmer.fullName}`); }} style={{ backgroundColor: selectedFarmer === farmer.id ? "#dcfce7" : "white", padding: 13, borderRadius: 10, marginTop: 8, borderWidth: 1, borderColor: "#d8e2cf" }}>
          <Text style={{ fontWeight: "900", color: "#1b4332" }}>{farmer.fullName}</Text><Text>{farmer.phoneNumber} · {farmer.district}, {farmer.region}</Text><Text>{farmer.preferredLanguage} · {farmer.momoNetwork}</Text>
        </Pressable>)}
        {!farmers.length && <Text style={{ marginTop: 8 }}>No farmers loaded yet. You can add while offline; the record will queue.</Text>}
      </>}
      {screen === "Farm plots" && <>
        <Text style={{ color: "#52665a" }}>Select a farmer, then record crop, dates, acreage and the farm boundary polygon.</Text>
        <Text style={{ marginTop: 12, fontWeight: "800" }}>Farmer</Text>
        {farmers.map((farmer) => <Pressable key={farmer.id} onPress={() => setSelectedFarmer(farmer.id)} style={{ padding: 10, borderRadius: 8, marginTop: 6, backgroundColor: selectedFarmer === farmer.id ? "#1b4332" : "white" }}><Text style={{ color: selectedFarmer === farmer.id ? "white" : "#1b4332" }}>{farmer.fullName} · {farmer.phoneNumber}</Text></Pressable>)}
        {activeFarmer ? <>
          <Text style={{ marginTop: 12, fontWeight: "800" }}>Crop</Text><Option value={plotForm.cropType} options={["Maize", "Cassava"]} onChange={(value) => setPlotForm((current) => ({ ...current, cropType: value }))} />
          <Field label="Farm size (acres)" value={plotForm.acreage} onChangeText={(value) => setPlotForm({ ...plotForm, acreage: value })} />
          <Field label="Planting date (YYYY-MM-DD)" value={plotForm.plantingDate} onChangeText={(value) => setPlotForm({ ...plotForm, plantingDate: value })} />
          <Field label="Expected harvest date (YYYY-MM-DD)" value={plotForm.expectedHarvestDate} onChangeText={(value) => setPlotForm({ ...plotForm, expectedHarvestDate: value })} />
          <Field label="Estimated yield (kg)" value={plotForm.estimatedYieldKg} onChangeText={(value) => setPlotForm({ ...plotForm, estimatedYieldKg: value })} />
          <Field label="GPS boundary points (lat,lng per line; 3+ points)" value={plotForm.gpsText} onChangeText={(value) => setPlotForm({ ...plotForm, gpsText: value })} multiline />
          <Pressable disabled={busy} onPress={() => void savePlot()} style={{ backgroundColor: "#1b4332", borderRadius: 10, padding: 14, marginTop: 16 }}><Text style={{ color: "white", fontWeight: "900", textAlign: "center" }}>Save farm plot</Text></Pressable>
        </> : <Text style={{ marginTop: 12 }}>Select or register a farmer to add a plot.</Text>}
      </>}
      {screen === "Harvest grading" && <>
        <Text style={{ color: "#52665a" }}>Create a traceable batch record for a farmer’s harvested produce.</Text>
        <Text style={{ marginTop: 12, fontWeight: "800" }}>Farmer</Text>
        {farmers.map((farmer) => <Pressable key={farmer.id} onPress={() => { setSelectedFarmer(farmer.id); setSelectedPlot(""); }} style={{ padding: 10, borderRadius: 8, marginTop: 6, backgroundColor: selectedFarmer === farmer.id ? "#1b4332" : "white" }}><Text style={{ color: selectedFarmer === farmer.id ? "white" : "#1b4332" }}>{farmer.fullName} · {farmer.phoneNumber}</Text></Pressable>)}
        {activeFarmer && <><Text style={{ marginTop: 12, fontWeight: "800" }}>Farm plot</Text>{relevantPlots.map((plot) => <Pressable key={plot.id} onPress={() => setSelectedPlot(plot.id)} style={{ padding: 10, borderRadius: 8, marginTop: 6, backgroundColor: selectedPlot === plot.id ? "#1b4332" : "white" }}><Text style={{ color: selectedPlot === plot.id ? "white" : "#1b4332" }}>{plot.cropType} · {plot.acreage} acres · harvest {plot.expectedHarvestDate}</Text></Pressable>)}</>}
        <Text style={{ marginTop: 12, fontWeight: "800" }}>Crop</Text><Option value={batchForm.cropType} options={["Maize", "Cassava"]} onChange={(value) => setBatchForm((current) => ({ ...current, cropType: value }))} />
        <Field label="Weight (kg)" value={batchForm.weightKg} onChangeText={(value) => setBatchForm({ ...batchForm, weightKg: value })} />
        <Field label="Moisture content (%)" value={batchForm.moistureContentPercent} onChangeText={(value) => setBatchForm({ ...batchForm, moistureContentPercent: value })} />
        <Text style={{ marginTop: 12, fontWeight: "800" }}>Quality grade</Text><Option value={batchForm.qualityGrade} options={["Export-Grade", "Processing-Grade", "Local-Market"]} onChange={(value) => setBatchForm((current) => ({ ...current, qualityGrade: value }))} />
        <Pressable disabled={busy || !selectedFarmer || !selectedPlot} onPress={() => void saveBatch()} style={{ backgroundColor: "#1b4332", borderRadius: 10, padding: 14, marginTop: 16, opacity: !selectedFarmer || !selectedPlot ? 0.5 : 1 }}><Text style={{ color: "white", fontWeight: "900", textAlign: "center" }}>Save graded batch</Text></Pressable>
        <Text style={{ fontSize: 19, fontWeight: "900", color: "#1b4332", marginTop: 24 }}>Recent traceability batches</Text>
        {relevantBatches.map((batch) => <View key={batch.batchId} style={{ backgroundColor: "white", padding: 13, borderRadius: 10, marginTop: 8 }}><Text style={{ fontWeight: "900" }}>{batch.cropType} · {batch.weightKg} kg · {batch.qualityGrade}</Text><Text>{batch.batchId} · {batch.status}</Text></View>)}
      </>}
      {busy && <ActivityIndicator style={{ marginTop: 15 }} color="#1b4332" />}
      {syncError && <Text style={{ color: "#b42318", marginTop: 12 }}>{syncError}</Text>}
    </ScrollView>
  </View>;
}
