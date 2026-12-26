import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import type { CircularFertilizerOrder, CropType, Farmer, FarmPlot, HarvestBatch } from "@circular/shared";
import { SUPPORTED_CROPS } from "@circular/shared";
import { api, ApiError } from "./src/api";
import { agentFirebaseConfigured, observeAgentAuth, signInAgent, signOutAgent, updateAgentPassword, type AgentUser } from "./src/auth";
import { useOfflineSync } from "./src/hooks/useOfflineSync";
import {
  diagnoseCropPhoto,
  preGradeHarvestPhoto,
  type CropDiagnosticResult,
  type ImageInput,
  type ImageMimeType,
  type ProducePreGradeResult
} from "./src/aiAdvice";

type Screen = "Farmers" | "Farm plots" | "Harvest grading" | "Fertilizer" | "Crop photo tools";
type FieldProps = { label: string; value: string; onChangeText: (value: string) => void; multiline?: boolean; keyboardType?: "default" | "numeric" };
type AgentFertilizerOrder = CircularFertilizerOrder & { farmerName?: string; district?: string };
type SelectedCropPhoto = { image: ImageInput; uri: string; fileName: string };
type ListingEditForm = {
  cropType: CropType;
  weightKg: string;
  moistureContentPercent: string;
  qualityGrade: HarvestBatch["qualityGrade"];
  availabilityMode: "PRE_HARVEST" | "HUB_STOCKED";
};
const input = { borderWidth: 1, borderColor: "#a3b18a", borderRadius: 9, backgroundColor: "white", padding: 12, fontSize: 16, marginTop: 5 };

function Field({ label, value, onChangeText, multiline, keyboardType }: FieldProps) {
  return <><Text style={{ fontWeight: "700", color: "#344e41", marginTop: 12 }}>{label}</Text><TextInput value={value} onChangeText={onChangeText} multiline={multiline} keyboardType={keyboardType} style={[input, multiline ? { minHeight: 82, textAlignVertical: "top" } : {}]} /></>;
}

function Option<T extends string>({ value, options, onChange }: { value: T; options: T[]; onChange: (value: T) => void }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 8 }}>{options.map((option) =>
    <Pressable key={option} onPress={() => onChange(option)} style={{ backgroundColor: value === option ? "#1b4332" : "#e9f5db", borderRadius: 8, padding: 10, marginRight: 7, marginBottom: 5 }}>
      <Text style={{ color: value === option ? "white" : "#1b4332", fontWeight: "700" }}>{option}</Text>
    </Pressable>)}</View>;
}

function isImageMimeType(mimeType: string | null | undefined): mimeType is ImageMimeType {
  return mimeType === "image/jpeg" || mimeType === "image/png" || mimeType === "image/webp";
}

export default function App() {
  const { queue, queued, online, syncing, syncError, enqueue, sync } = useOfflineSync();
  const [activeUser, setActiveUser] = useState<AgentUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [passwordChangeRequired, setPasswordChangeRequired] = useState(false);
  const [loginForm, setLoginForm] = useState({ email: "", password: "", newPassword: "", confirmPassword: "" });
  const [authError, setAuthError] = useState("");
  const [screen, setScreen] = useState<Screen>("Farmers");
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [plots, setPlots] = useState<FarmPlot[]>([]);
  const [batches, setBatches] = useState<HarvestBatch[]>([]);
  const [fertilizerOrders, setFertilizerOrders] = useState<AgentFertilizerOrder[]>([]);
  const [selectedFarmer, setSelectedFarmer] = useState("");
  const [selectedPlot, setSelectedPlot] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [farmerForm, setFarmerForm] = useState({ fullName: "", phoneNumber: "", preferredLanguage: "twi", region: "Volta", district: "", community: "", momoNetwork: "MTN", momoNumber: "" });
  const [plotForm, setPlotForm] = useState({ cropType: "Maize", acreage: "", plantingDate: "", expectedHarvestDate: "", estimatedYieldKg: "", gpsText: "" });
  const [batchForm, setBatchForm] = useState({ cropType: "Maize", weightKg: "", moistureContentPercent: "0", qualityGrade: "Local-Market" });
  const [fertilizerForm, setFertilizerForm] = useState({ bagsQuantity: "1", seasonalWindow: "Current season" });
  const [photoCrop, setPhotoCrop] = useState<CropType>("Maize");
  const [cropPhoto, setCropPhoto] = useState<SelectedCropPhoto | null>(null);
  const [cropPhotoNote, setCropPhotoNote] = useState("");
  const [estimatedWeightKg, setEstimatedWeightKg] = useState("");
  const [diagnosticResult, setDiagnosticResult] = useState<CropDiagnosticResult | null>(null);
  const [preGradeResult, setPreGradeResult] = useState<ProducePreGradeResult | null>(null);
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null);
  const [listingEditForm, setListingEditForm] = useState<ListingEditForm>({
    cropType: "Maize", weightKg: "", moistureContentPercent: "0",
    qualityGrade: "Local-Market", availabilityMode: "HUB_STOCKED"
  });

  const loadData = useCallback(async () => {
    if (!online || !activeUser) return;
    try {
      const [farmerRows, plotRows, batchRows, fertilizerRows] = await Promise.all([
        api<Farmer[]>("/farmers"), api<FarmPlot[]>("/plots"), api<HarvestBatch[]>("/batches"),
        api<AgentFertilizerOrder[]>("/fertilizer-orders")
      ]);
      const queuedFarmers = queue.filter((item) => item.path === "/farmers").map((item) => item.body as Farmer);
      setFarmers([...farmerRows, ...queuedFarmers.filter((queuedFarmer) => !farmerRows.some((farmer) => farmer.id === queuedFarmer.id))]);
      setPlots(plotRows); setBatches(batchRows); setFertilizerOrders(fertilizerRows);
      setError("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load field records.");
    }
  }, [activeUser, online, queue]);

  useEffect(() => observeAgentAuth((user) => {
    setActiveUser(user);
    setAuthReady(true);
    if (!user) {
      setPasswordChangeRequired(false);
      return;
    }
    void user.getIdTokenResult(true).then((token) => {
      if (token.claims.role !== "agent" && token.claims.role !== "admin") {
        throw new Error("This account does not have field-agent access. Contact your administrator.");
      }
      setPasswordChangeRequired(token.claims.forcePasswordChange === true);
    }).catch(async (authIssue: unknown) => {
      setAuthError(authIssue instanceof Error ? authIssue.message : "Could not verify agent permissions.");
      await signOutAgent();
    });
  }), []);
  useEffect(() => { void loadData(); }, [loadData]);
  useEffect(() => {
    if (!activeUser || !online) return;
    const interval = setInterval(() => void loadData(), 30_000);
    return () => clearInterval(interval);
  }, [activeUser, loadData, online]);
  useEffect(() => {
    if (activeUser && online && queued > 0) void sync();
  }, [activeUser, online, queued, sync]);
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
      setNotice(path === "/batches"
        ? "Listing sent for administrator review. Buyers can see it after approval."
        : "Record saved to the shared marketplace.");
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
      cropType: batchForm.cropType as CropType,
      weightKg: Number(batchForm.weightKg),
      moistureContentPercent: Number(batchForm.moistureContentPercent),
      qualityGrade: batchForm.qualityGrade as HarvestBatch["qualityGrade"],
      status: "Harvested", availabilityMode: "HUB_STOCKED", timestamp: new Date().toISOString()
    };
    await submit("/batches", batch, () => setBatches((current) => [batch, ...current]));
  };

  const editListing = (batch: HarvestBatch) => {
    setEditingBatchId(batch.batchId);
    setListingEditForm({
      cropType: batch.cropType,
      weightKg: String(batch.weightKg),
      moistureContentPercent: String(batch.moistureContentPercent),
      qualityGrade: batch.qualityGrade,
      availabilityMode: batch.availabilityMode || (batch.status === "Forecasted" ? "PRE_HARVEST" : "HUB_STOCKED")
    });
  };

  const saveListingChanges = async (batchId: string) => {
    setBusy(true); setError(""); setNotice("");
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
      await loadData();
      setNotice("Listing corrected and returned to pending administrator review.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update produce listing.");
    } finally { setBusy(false); }
  };

  const createFertilizerRequest = async () => {
    if (!selectedFarmer) { setError("Select a farmer before creating a fertilizer request."); return; }
    const bagsQuantity = Number(fertilizerForm.bagsQuantity);
    if (!Number.isInteger(bagsQuantity) || bagsQuantity <= 0 || !fertilizerForm.seasonalWindow.trim()) {
      setError("Enter a positive whole number of bags and a season.");
      return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      await api("/fertilizer-orders", {
        method: "POST",
        body: JSON.stringify({
          farmerId: selectedFarmer,
          bagsQuantity,
          seasonalWindow: fertilizerForm.seasonalWindow.trim()
        })
      });
      await loadData();
      setNotice(`Fertilizer request created for ${activeFarmer?.fullName}.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not create fertilizer request.");
    } finally { setBusy(false); }
  };

  const selectCropPhoto = async (useCamera: boolean) => {
    setError(""); setNotice("");
    try {
      const result = useCamera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], base64: true, quality: 0.8 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: true, quality: 0.8 });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset.base64) throw new Error("The selected photo did not include image data. Please choose another photo.");
      if (!isImageMimeType(asset.mimeType)) throw new Error("Choose a JPEG, PNG, or WebP photo.");
      setCropPhoto({
        image: { base64: asset.base64, mimeType: asset.mimeType },
        uri: asset.uri,
        fileName: asset.fileName || "Selected crop photo"
      });
      setDiagnosticResult(null);
      setPreGradeResult(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not select a crop photo.");
    }
  };

  const diagnoseSelectedCropPhoto = async () => {
    if (!selectedFarmer) { setError("Select a farmer before requesting a photo diagnosis."); return; }
    if (!cropPhoto) { setError("Choose or take a crop photo first."); return; }
    setBusy(true); setError(""); setNotice(""); setDiagnosticResult(null);
    try {
      setDiagnosticResult(await diagnoseCropPhoto({
        crop: photoCrop,
        note: cropPhotoNote,
        image: cropPhoto.image
      }));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not diagnose the crop photo.");
    } finally { setBusy(false); }
  };

  const preGradeSelectedHarvestPhoto = async () => {
    if (!selectedFarmer) { setError("Select a farmer before requesting a harvest pre-grade."); return; }
    if (!cropPhoto) { setError("Choose or take a harvest photo first."); return; }
    const weight = estimatedWeightKg.trim() ? Number(estimatedWeightKg) : undefined;
    if (weight !== undefined && (!Number.isFinite(weight) || weight <= 0)) {
      setError("Estimated harvest weight must be a positive number.");
      return;
    }
    setBusy(true); setError(""); setNotice(""); setPreGradeResult(null);
    try {
      setPreGradeResult(await preGradeHarvestPhoto({
        crop: photoCrop,
        estimatedWeightKg: weight,
        image: cropPhoto.image
      }));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not pre-grade the harvest photo.");
    } finally { setBusy(false); }
  };

  const signIn = async () => {
    setBusy(true); setAuthError("");
    try {
      const signedIn = await signInAgent(loginForm.email, loginForm.password);
      const token = await signedIn.getIdTokenResult(true);
      if (token.claims.role !== "agent") {
        await signOutAgent();
        throw new Error("This account is not an active field-agent account. Contact an administrator.");
      }
      setActiveUser(signedIn);
      setPasswordChangeRequired(token.claims.forcePasswordChange === true);
    } catch (authIssue) {
      setAuthError(authIssue instanceof Error ? authIssue.message : "Could not sign in.");
    } finally { setBusy(false); }
  };

  const changeTemporaryPassword = async () => {
    setAuthError("");
    if (loginForm.newPassword.length < 10 || loginForm.newPassword !== loginForm.confirmPassword) {
      setAuthError("Choose a password with at least 10 characters and enter it the same way twice.");
      return;
    }
    if (!activeUser) return;
    setBusy(true);
    try {
      await updateAgentPassword(activeUser, loginForm.newPassword);
      await api("/auth/password-change-complete", { method: "POST" });
      await activeUser.getIdToken(true);
      setPasswordChangeRequired(false);
      setLoginForm({ email: activeUser.email || "", password: "", newPassword: "", confirmPassword: "" });
      setNotice("Password updated. Your account is ready.");
    } catch (authIssue) {
      setAuthError(authIssue instanceof Error ? authIssue.message : "Could not update temporary password.");
    } finally { setBusy(false); }
  };

  if (!authReady) return <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "#f6f8f2" }}><ActivityIndicator color="#1b4332" /></View>;
  if (!activeUser) return <View style={{ flex: 1, justifyContent: "center", padding: 22, backgroundColor: "#f6f8f2" }}>
    <Text style={{ color: "#1b4332", fontSize: 13, fontWeight: "900" }}>CIRCULAR AGRI-MARKET · FIELD OPERATIONS</Text>
    <Text style={{ color: "#1b4332", fontSize: 29, fontWeight: "900", marginTop: 8 }}>Agent sign in</Text>
    <Text style={{ color: "#52665a", marginTop: 6 }}>Agent accounts are issued by an administrator. Contact your supervisor if you do not have your one-time password.</Text>
    {!agentFirebaseConfigured() && <Text style={{ color: "#8a4b08", marginTop: 12 }}>Sign-in setup is pending. Configure Firebase web settings using the provided `.env.example`, then rebuild.</Text>}
    {authError ? <Text style={{ color: "#b42318", marginTop: 12 }}>{authError}</Text> : null}
    <Field label="Work email" value={loginForm.email} onChangeText={(value) => setLoginForm({ ...loginForm, email: value })} />
    <Field label="Password" value={loginForm.password} onChangeText={(value) => setLoginForm({ ...loginForm, password: value })} />
    <Pressable disabled={busy || !agentFirebaseConfigured()} onPress={() => void signIn()} style={{ backgroundColor: "#1b4332", padding: 14, borderRadius: 10, marginTop: 16, opacity: busy || !agentFirebaseConfigured() ? 0.6 : 1 }}><Text style={{ color: "white", textAlign: "center", fontWeight: "900" }}>{busy ? "Signing in..." : "Sign in"}</Text></Pressable>
  </View>;
  if (passwordChangeRequired) return <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 22, backgroundColor: "#f6f8f2" }}>
    <Text style={{ color: "#1b4332", fontSize: 13, fontWeight: "900" }}>FIRST SIGN-IN SECURITY</Text>
    <Text style={{ color: "#1b4332", fontSize: 27, fontWeight: "900", marginTop: 8 }}>Choose your own password</Text>
    <Text style={{ color: "#52665a", marginTop: 7 }}>Replace the temporary password before using field records.</Text>
    {authError ? <Text style={{ color: "#b42318", marginTop: 12 }}>{authError}</Text> : null}
    <Field label="New password (at least 10 characters)" value={loginForm.newPassword} onChangeText={(value) => setLoginForm({ ...loginForm, newPassword: value })} />
    <Field label="Confirm new password" value={loginForm.confirmPassword} onChangeText={(value) => setLoginForm({ ...loginForm, confirmPassword: value })} />
    <Pressable disabled={busy} onPress={() => void changeTemporaryPassword()} style={{ backgroundColor: "#1b4332", padding: 14, borderRadius: 10, marginTop: 16 }}><Text style={{ color: "white", textAlign: "center", fontWeight: "900" }}>{busy ? "Updating..." : "Update password"}</Text></Pressable>
    <Pressable onPress={() => { void signOutAgent(); }} style={{ padding: 14, marginTop: 8 }}><Text style={{ textAlign: "center", color: "#1b4332" }}>Sign out</Text></Pressable>
  </ScrollView>;

  const activeFarmer = farmers.find((farmer) => farmer.id === selectedFarmer);
  const activeFarmerPlots = plots.filter((plot) => plot.farmerId === selectedFarmer);
  const relevantPlots = activeFarmerPlots.length ? activeFarmerPlots : queue.filter((item) => item.path === "/plots" && (item.body as FarmPlot).farmerId === selectedFarmer).map((item) => item.body as FarmPlot);
  const relevantBatches = batches.filter((batch) => batch.farmerId === selectedFarmer);
  const visibleFertilizerOrders = selectedFarmer
    ? fertilizerOrders.filter((order) => order.farmerId === selectedFarmer)
    : fertilizerOrders;

  return <View style={{ flex: 1, backgroundColor: "#f6f8f2", paddingTop: 38 }}>
    <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
      <Text style={{ fontSize: 12, fontWeight: "900", color: "#1b4332" }}>CIRCULAR AGRI-MARKET · FIELD OPERATIONS</Text>
      <Text style={{ fontSize: 25, fontWeight: "900", color: "#1b4332", marginTop: 4 }}>Agent workspace</Text>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 4 }}><Text style={{ color: "#52665a" }}>{activeUser.email}</Text><Pressable onPress={() => { void signOutAgent(); }}><Text style={{ fontWeight: "700", color: "#1b4332" }}>Sign out</Text></Pressable></View>
      <View style={{ backgroundColor: online ? "#dcfce7" : "#ffedd5", borderRadius: 9, padding: 10, marginTop: 10 }}>
        <Text style={{ color: online ? "#166534" : "#9a3412", fontWeight: "800" }}>{!online ? `Offline mode · ${queued} records queued` : syncing ? `Syncing · ${queued} records remaining` : queued ? `Online · ${queued} records queued for sync` : "Online · all data synced"}</Text>
      </View>
      {syncError ? <Text style={{ color: "#b42318", marginTop: 7 }}>{syncError}</Text> : null}
      {error ? <Text style={{ color: "#b42318", marginTop: 7 }}>{error}</Text> : null}
      {notice ? <Text style={{ color: "#237a45", marginTop: 7 }}>{notice}</Text> : null}
    </View>
    <View style={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 10 }}>
      {(["Farmers", "Farm plots", "Harvest grading", "Fertilizer", "Crop photo tools"] as Screen[]).map((item) => <Pressable key={item} onPress={() => { setScreen(item); setError(""); }} style={{ backgroundColor: screen === item ? "#1b4332" : "#e9f5db", borderRadius: 8, margin: 4, padding: 10 }}><Text style={{ color: screen === item ? "white" : "#1b4332", fontWeight: "800" }}>{item}</Text></Pressable>)}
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
          <Text style={{ marginTop: 12, fontWeight: "800" }}>Crop</Text><Option value={plotForm.cropType} options={[...SUPPORTED_CROPS]} onChange={(value) => setPlotForm((current) => ({ ...current, cropType: value }))} />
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
        <Text style={{ marginTop: 12, fontWeight: "800" }}>Crop</Text><Option value={batchForm.cropType} options={[...SUPPORTED_CROPS]} onChange={(value) => setBatchForm((current) => ({ ...current, cropType: value }))} />
        <Field label="Weight (kg)" value={batchForm.weightKg} onChangeText={(value) => setBatchForm({ ...batchForm, weightKg: value })} />
        <Field label="Moisture content (%)" value={batchForm.moistureContentPercent} onChangeText={(value) => setBatchForm({ ...batchForm, moistureContentPercent: value })} />
        <Text style={{ marginTop: 12, fontWeight: "800" }}>Quality grade</Text><Option value={batchForm.qualityGrade} options={["Export-Grade", "Processing-Grade", "Local-Market"]} onChange={(value) => setBatchForm((current) => ({ ...current, qualityGrade: value }))} />
        <Pressable disabled={busy || !selectedFarmer || !selectedPlot} onPress={() => void saveBatch()} style={{ backgroundColor: "#1b4332", borderRadius: 10, padding: 14, marginTop: 16, opacity: !selectedFarmer || !selectedPlot ? 0.5 : 1 }}><Text style={{ color: "white", fontWeight: "900", textAlign: "center" }}>Save graded batch</Text></Pressable>
        <Text style={{ fontSize: 19, fontWeight: "900", color: "#1b4332", marginTop: 24 }}>Recent traceability batches</Text>
        {relevantBatches.map((batch) => <View key={batch.batchId} style={{ backgroundColor: "white", padding: 13, borderRadius: 10, marginTop: 8 }}>
          <Text style={{ fontWeight: "900" }}>{batch.cropType} · {batch.weightKg} kg · {batch.qualityGrade}</Text>
          <Text>{batch.batchId} · {batch.status} · Review: {batch.listingReviewStatus || "Legacy · already published"}</Text>
          {batch.listingReviewNote ? <Text style={{ color: "#b42318" }}>Review note: {batch.listingReviewNote}</Text> : null}
          {["Forecasted", "Harvested"].includes(batch.status)
            ? <Pressable onPress={() => editListing(batch)} style={{ alignSelf: "flex-start", backgroundColor: "#e9f5db", borderRadius: 8, padding: 10, marginTop: 8 }}><Text style={{ color: "#1b4332", fontWeight: "800" }}>Correct listing</Text></Pressable>
            : <Text style={{ color: "#66756b", marginTop: 8 }}>Closed batches are read-only.</Text>}
          {editingBatchId === batch.batchId && <>
            <Text style={{ marginTop: 12, fontWeight: "800" }}>Crop</Text><Option value={listingEditForm.cropType} options={[...SUPPORTED_CROPS]} onChange={(value) => setListingEditForm({ ...listingEditForm, cropType: value })} />
            <Field label="Correct weight (kg)" value={listingEditForm.weightKg} onChangeText={(value) => setListingEditForm({ ...listingEditForm, weightKg: value })} keyboardType="numeric" />
            <Field label="Moisture content (%)" value={listingEditForm.moistureContentPercent} onChangeText={(value) => setListingEditForm({ ...listingEditForm, moistureContentPercent: value })} keyboardType="numeric" />
            <Text style={{ marginTop: 12, fontWeight: "800" }}>Quality grade</Text><Option value={listingEditForm.qualityGrade} options={["Export-Grade", "Processing-Grade", "Local-Market"]} onChange={(value) => setListingEditForm({ ...listingEditForm, qualityGrade: value })} />
            <Text style={{ marginTop: 12, fontWeight: "800" }}>Availability</Text><Option value={listingEditForm.availabilityMode} options={["HUB_STOCKED", "PRE_HARVEST"]} onChange={(value) => setListingEditForm({ ...listingEditForm, availabilityMode: value })} />
            <Pressable disabled={busy || !listingEditForm.weightKg} onPress={() => void saveListingChanges(batch.batchId)} style={{ backgroundColor: "#1b4332", borderRadius: 10, padding: 12, marginTop: 12, opacity: busy ? 0.6 : 1 }}><Text style={{ color: "white", fontWeight: "900", textAlign: "center" }}>{busy ? "Saving…" : "Save correction for review"}</Text></Pressable>
            <Pressable onPress={() => setEditingBatchId(null)} style={{ backgroundColor: "#e9f5db", borderRadius: 10, padding: 12, marginTop: 8 }}><Text style={{ color: "#1b4332", fontWeight: "900", textAlign: "center" }}>Cancel</Text></Pressable>
          </>}
        </View>)}
      </>}
      {screen === "Fertilizer" && <>
        <Text style={{ color: "#52665a" }}>Submit fertilizer requests only for farmers assigned to you. An administrator confirms requests and records dispatch and receipt.</Text>
        <Text style={{ marginTop: 12, fontWeight: "800" }}>Select farmer</Text>
        {farmers.map((farmer) => <Pressable key={farmer.id} onPress={() => setSelectedFarmer(farmer.id)} style={{ padding: 10, borderRadius: 8, marginTop: 6, backgroundColor: selectedFarmer === farmer.id ? "#1b4332" : "white" }}><Text style={{ color: selectedFarmer === farmer.id ? "white" : "#1b4332" }}>{farmer.fullName} · {farmer.phoneNumber} · {farmer.district}</Text></Pressable>)}
        {activeFarmer ? <>
          <Text style={{ marginTop: 14, fontWeight: "900", color: "#1b4332" }}>New request for {activeFarmer.fullName}</Text>
          <Field label="Number of bags" value={fertilizerForm.bagsQuantity} onChangeText={(value) => setFertilizerForm((current) => ({ ...current, bagsQuantity: value }))} keyboardType="numeric" />
          <Field label="Season / delivery window" value={fertilizerForm.seasonalWindow} onChangeText={(value) => setFertilizerForm((current) => ({ ...current, seasonalWindow: value }))} />
          <Pressable disabled={busy || !online} onPress={() => void createFertilizerRequest()} style={{ backgroundColor: "#1b4332", borderRadius: 10, padding: 14, marginTop: 16, opacity: busy || !online ? 0.6 : 1 }}><Text style={{ color: "white", fontWeight: "900", textAlign: "center" }}>{busy ? "Saving…" : "Create fertilizer request"}</Text></Pressable>
        </> : <Text style={{ marginTop: 12 }}>Select a farmer before creating or updating a request.</Text>}
        <Text style={{ fontSize: 19, fontWeight: "900", color: "#1b4332", marginTop: 24 }}>Requests{activeFarmer ? ` for ${activeFarmer.fullName}` : ""}</Text>
        {visibleFertilizerOrders.map((order) =>
          <View key={order.id} style={{ backgroundColor: "white", padding: 13, borderRadius: 10, marginTop: 8, borderWidth: 1, borderColor: "#d8e2cf" }}>
            <Text style={{ fontWeight: "900", color: "#1b4332" }}>{order.farmerName || activeFarmer?.fullName || `Farmer ${order.farmerId}`}{order.district ? ` · ${order.district}` : ""}</Text>
            <Text style={{ marginTop: 4 }}>{order.bagsQuantity} bags · {order.seasonalWindow} · {order.status}</Text>
            {order.deliveredAt && <Text style={{ marginTop: 4, color: "#52665a" }}>Received {new Date(order.deliveredAt).toLocaleString()}</Text>}
          </View>
        )}
        {!visibleFertilizerOrders.length && <Text style={{ marginTop: 8 }}>No fertilizer requests{activeFarmer ? " for this farmer" : ""}.</Text>}
      </>}
      {screen === "Crop photo tools" && <>
        <Text style={{ color: "#52665a" }}>Select the farmer and ask for consent before using their crop photo. The assessment is guidance, not an in-person extension diagnosis.</Text>
        <Text style={{ marginTop: 12, fontWeight: "800" }}>Farmer</Text>
        {farmers.map((farmer) => <Pressable key={farmer.id} onPress={() => setSelectedFarmer(farmer.id)} style={{ padding: 10, borderRadius: 8, marginTop: 6, backgroundColor: selectedFarmer === farmer.id ? "#1b4332" : "white" }}><Text style={{ color: selectedFarmer === farmer.id ? "white" : "#1b4332" }}>{farmer.fullName} · {farmer.phoneNumber} · {farmer.district}</Text></Pressable>)}
        {!activeFarmer && <Text style={{ marginTop: 8 }}>Select or register the farmer before assessing a photo.</Text>}
        <Text style={{ marginTop: 12, fontWeight: "800" }}>Crop</Text>
        <Option value={photoCrop} options={[...SUPPORTED_CROPS]} onChange={(value) => { setPhotoCrop(value); setDiagnosticResult(null); setPreGradeResult(null); }} />
        <Text style={{ marginTop: 12, color: "#52665a" }}>Choose a photo or take a new one.</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Pressable disabled={busy} onPress={() => void selectCropPhoto(false)} style={{ backgroundColor: "#e9f5db", borderRadius: 8, padding: 11, marginTop: 8 }}><Text style={{ color: "#1b4332", fontWeight: "800" }}>Choose photo</Text></Pressable>
          <Pressable disabled={busy} onPress={() => void selectCropPhoto(true)} style={{ backgroundColor: "#e9f5db", borderRadius: 8, padding: 11, marginTop: 8 }}><Text style={{ color: "#1b4332", fontWeight: "800" }}>Take photo</Text></Pressable>
        </View>
        {cropPhoto && <View style={{ marginTop: 12 }}>
          <Image source={{ uri: cropPhoto.uri }} resizeMode="cover" style={{ width: "100%", height: 190, borderRadius: 10 }} />
          <Text style={{ color: "#52665a", marginTop: 5 }}>{cropPhoto.fileName}</Text>
        </View>}
        <Field label="Farmer's photo note (optional)" value={cropPhotoNote} onChangeText={setCropPhotoNote} multiline />
        <Pressable disabled={busy || !activeFarmer || !cropPhoto} onPress={() => void diagnoseSelectedCropPhoto()} style={{ backgroundColor: "#1b4332", borderRadius: 10, padding: 14, marginTop: 12, opacity: busy || !activeFarmer || !cropPhoto ? 0.6 : 1 }}><Text style={{ color: "white", fontWeight: "900", textAlign: "center" }}>{busy ? "Assessing…" : "Diagnose crop photo"}</Text></Pressable>
        {diagnosticResult && <View style={{ backgroundColor: "white", padding: 14, borderRadius: 10, marginTop: 10 }}>
          <Text style={{ fontWeight: "900", color: "#1b4332" }}>Likely issue: {diagnosticResult.likelyIssue} · {diagnosticResult.confidence} confidence</Text>
          {diagnosticResult.symptomsObserved.map((item, index) => <Text key={`${index}-${item}`} style={{ marginTop: 4 }}>• {item}</Text>)}
          {diagnosticResult.immediateActionSteps.map((item, index) => <Text key={`${index}-${item}`} style={{ marginTop: 4 }}>{index + 1}. {item}</Text>)}
          {diagnosticResult.needsFieldAgentEscalation && <Text style={{ marginTop: 8, color: "#8a4b08", fontWeight: "800" }}>Escalate: {diagnosticResult.escalationReason || "Arrange an in-person assessment."}</Text>}
        </View>}
        <Field label="Estimated harvest weight (kg, optional)" value={estimatedWeightKg} onChangeText={setEstimatedWeightKg} keyboardType="numeric" />
        <Pressable disabled={busy || !activeFarmer || !cropPhoto} onPress={() => void preGradeSelectedHarvestPhoto()} style={{ backgroundColor: "#e9f5db", borderRadius: 10, padding: 14, marginTop: 10, opacity: busy || !activeFarmer || !cropPhoto ? 0.6 : 1 }}><Text style={{ color: "#1b4332", fontWeight: "900", textAlign: "center" }}>{busy ? "Assessing…" : "Pre-grade harvest photo"}</Text></Pressable>
        {preGradeResult && <View style={{ backgroundColor: "white", padding: 14, borderRadius: 10, marginTop: 10 }}>
          <Text style={{ fontWeight: "900", color: "#1b4332" }}>Provisional grade: {preGradeResult.estimatedGrade}</Text>
          <Text style={{ marginTop: 4 }}>Shelf-life urgency: {preGradeResult.shelfLifeUrgency}</Text>
          {preGradeResult.visualNotes.map((item, index) => <Text key={`${index}-${item}`} style={{ marginTop: 4 }}>• {item}</Text>)}
          <Text style={{ marginTop: 8 }}>{preGradeResult.buyerConfidenceSummary}</Text>
          <Text style={{ marginTop: 5, fontWeight: "800" }}>Recommended action: {preGradeResult.recommendedAction}</Text>
        </View>}
      </>}
      {busy && <ActivityIndicator style={{ marginTop: 15 }} color="#1b4332" />}
      {syncError && <Text style={{ color: "#b42318", marginTop: 12 }}>{syncError}</Text>}
    </ScrollView>
  </View>;
}
