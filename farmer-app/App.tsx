import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import type { AvailabilityMode, CircularFertilizerOrder, CropType, Farmer, HarvestBatch, MarketPrice, Order, WeatherAdvisory } from "@circular/shared";
import { isNationalMarketPrice, SUPPORTED_CROPS } from "@circular/shared";
import { api } from "./src/api";
import { farmerFirebaseConfigured, observeFarmerAuth, requestPhoneCode, signOutFarmer, type PhoneChallenge } from "./src/auth";
import {
  diagnoseCropPhoto,
  generateFarmAdvice,
  preGradeHarvestPhoto,
  type CropDiagnosticResult,
  type ImageInput,
  type ImageMimeType,
  type ProducePreGradeResult
} from "./src/aiAdvice";

type Screen = "Home" | "List produce" | "Prices" | "Advisories" | "AI Advice" | "Fertilizer" | "Payouts" | "Profile";
type FarmerForm = Pick<Farmer, "fullName" | "phoneNumber" | "preferredLanguage" | "region" | "district" | "community" | "momoNetwork" | "momoNumber">;
type TextFieldProps = { label: string; value: string; onChangeText: (value: string) => void; keyboardType?: "default" | "numeric" | "phone-pad"; multiline?: boolean };
type SelectedCropPhoto = { image: ImageInput; uri: string; fileName: string };
type ListingEditForm = {
  cropType: CropType;
  weightKg: string;
  moistureContentPercent: string;
  qualityGrade: HarvestBatch["qualityGrade"];
  availabilityMode: AvailabilityMode;
};

const API_ERROR = "Unable to connect to the marketplace. Check your connection and try again.";
const styles = {
  field: { backgroundColor: "white", borderWidth: 1, borderColor: "#a3b18a", borderRadius: 10, padding: 12, marginTop: 6, fontSize: 16 },
  label: { fontWeight: "700" as const, color: "#344e41", marginTop: 12 },
  card: { backgroundColor: "white", padding: 16, borderRadius: 12, marginVertical: 6, borderWidth: 1, borderColor: "#d8e2cf" }
};

function Field({ label, value, onChangeText, keyboardType, multiline }: TextFieldProps) {
  return <><Text style={styles.label}>{label}</Text><TextInput value={value} onChangeText={onChangeText} keyboardType={keyboardType} multiline={multiline} style={[styles.field, multiline ? { minHeight: 90, textAlignVertical: "top" as const } : {}]} /></>;
}

function Button({ title, onPress, secondary = false, disabled = false }: { title: string; onPress: () => void; secondary?: boolean; disabled?: boolean }) {
  return <Pressable disabled={disabled} onPress={onPress} style={{ backgroundColor: secondary ? "#e9f5db" : "#1b4332", opacity: disabled ? 0.6 : 1, padding: 14, borderRadius: 10, marginTop: 12 }}>
    <Text style={{ textAlign: "center", fontSize: 16, fontWeight: "800", color: secondary ? "#1b4332" : "white" }}>{title}</Text>
  </Pressable>;
}

function isImageMimeType(mimeType: string | null | undefined): mimeType is ImageMimeType {
  return mimeType === "image/jpeg" || mimeType === "image/png" || mimeType === "image/webp";
}

export default function App() {
  const [screen, setScreen] = useState<Screen>("Home");
  const [authUser, setAuthUser] = useState<{ uid: string; phoneNumber?: string | null; getIdToken: (forceRefresh?: boolean) => Promise<string>; getIdTokenResult: (forceRefresh?: boolean) => Promise<{ claims: Record<string, unknown> }> } | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [phoneInput, setPhoneInput] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [challenge, setChallenge] = useState<PhoneChallenge | null>(null);
  const [roleReady, setRoleReady] = useState(false);
  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [form, setForm] = useState<FarmerForm>({
    fullName: "", phoneNumber: "", preferredLanguage: "en", region: "Volta", district: "", community: "",
    momoNetwork: "MTN", momoNumber: ""
  });
  const [prices, setPrices] = useState<MarketPrice[]>([]);
  const [advisories, setAdvisories] = useState<WeatherAdvisory[]>([]);
  const [batches, setBatches] = useState<HarvestBatch[]>([]);
  const [orders, setOrders] = useState<(Order & { buyerName?: string; createdAt?: string })[]>([]);
  const [fertOrders, setFertOrders] = useState<CircularFertilizerOrder[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [cropType, setCropType] = useState<CropType>("Maize");
  const [availabilityMode, setAvailabilityMode] = useState<AvailabilityMode>("PRE_HARVEST");
  const [weight, setWeight] = useState("");
  const [harvestDate, setHarvestDate] = useState("");
  const [acreage, setAcreage] = useState("");
  const [polygonText, setPolygonText] = useState("");
  const [bagsQuantity, setBagsQuantity] = useState("1");
  const [adviceCrop, setAdviceCrop] = useState<CropType>("Maize");
  const [adviceQuestion, setAdviceQuestion] = useState("");
  const [adviceResponse, setAdviceResponse] = useState("");
  const [cropPhoto, setCropPhoto] = useState<SelectedCropPhoto | null>(null);
  const [cropPhotoNote, setCropPhotoNote] = useState("");
  const [diagnosticResult, setDiagnosticResult] = useState<CropDiagnosticResult | null>(null);
  const [preGradeResult, setPreGradeResult] = useState<ProducePreGradeResult | null>(null);
  const [estimatedWeightKg, setEstimatedWeightKg] = useState("");
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null);
  const [listingEditForm, setListingEditForm] = useState<ListingEditForm>({
    cropType: "Maize", weightKg: "", moistureContentPercent: "0",
    qualityGrade: "Local-Market", availabilityMode: "HUB_STOCKED"
  });

  const refresh = useCallback(async (current: Farmer) => {
    try {
      const [pricesData, advisoriesData, batchesData, fertilizerData, orderData] = await Promise.all([
        api<MarketPrice[]>(`/market/prices?district=${encodeURIComponent(current.district)}`),
        api<WeatherAdvisory[]>(`/advisories?district=${encodeURIComponent(current.district)}&region=${encodeURIComponent(current.region)}`),
        api<HarvestBatch[]>(`/batches?farmerId=${encodeURIComponent(current.id)}`),
        api<CircularFertilizerOrder[]>(`/fertilizer-orders?farmerId=${encodeURIComponent(current.id)}`),
        api<(Order & { buyerName?: string; createdAt?: string })[]>(`/orders?farmerId=${encodeURIComponent(current.id)}`)
      ]);
      setPrices(pricesData);
      setAdvisories(advisoriesData);
      setBatches(batchesData);
      setFertOrders(fertilizerData);
      setOrders(orderData);
      setError("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : API_ERROR);
    }
  }, []);

  useEffect(() => observeFarmerAuth((user) => {
    setAuthUser(user);
    setAuthReady(true);
    setFarmer(null);
    setRoleReady(false);
    if (!user) return;
    setForm((current) => ({ ...current, phoneNumber: user.phoneNumber || current.phoneNumber }));
    void user.getIdTokenResult(true).then(async (token) => {
      const role = token.claims.role;
      if (role && role !== "farmer") throw new Error("This sign-in belongs to a different account type.");
      if (role === "farmer") {
        const farmers = await api<Farmer[]>(`/farmers?phone=${encodeURIComponent(user.phoneNumber || "")}`);
        const profile = farmers.find((item) => item.authUid === user.uid || item.id === user.uid) || farmers[0];
        if (profile) {
          setFarmer(profile);
          setForm(profile);
          await refresh(profile);
        }
      }
    }).catch((requestError) => setError(requestError instanceof Error ? requestError.message : API_ERROR))
      .finally(() => setRoleReady(true));
  }), [refresh]);

  const sendOtp = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      const normalized = phoneInput.trim();
      if (!/^\+[1-9]\d{7,14}$/.test(normalized)) throw new Error("Enter your number in international format, for example +233501234567.");
      setChallenge(await requestPhoneCode(normalized));
      setPhoneInput(normalized);
      setNotice(`Verification code sent to ${normalized}.`);
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "Could not send verification code."); }
    finally { setBusy(false); }
  };

  const verifyOtp = async () => {
    if (!challenge) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await challenge.confirm(otpCode.trim());
      setChallenge(null);
      setOtpCode("");
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : "The verification code was not accepted."); }
    finally { setBusy(false); }
  };

  const setField = <K extends keyof FarmerForm>(key: K, value: FarmerForm[K]) => setForm((current) => ({ ...current, [key]: value }));
  const register = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<{ profile: Farmer; refreshToken: boolean }>("/auth/register/farmer", {
        method: "POST",
        body: JSON.stringify({ ...form, phoneNumber: authUser?.phoneNumber, preferredLanguage: form.preferredLanguage })
      });
      const created = result.profile;
      await authUser?.getIdToken(true);
      setFarmer(created);
      await refresh(created);
      setNotice("Farmer profile created.");
      setScreen("Home");
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : API_ERROR); }
    finally { setBusy(false); }
  };

  const createListing = async () => {
    if (!farmer) return setError("Create or link your farmer profile first.");
    if (availabilityMode === "PRE_HARVEST" && new Date(`${harvestDate}T00:00:00`) <= new Date()) {
      return setError("A pre-harvest forecast needs a future harvest date. Choose hub-stocked for harvested produce.");
    }
    setBusy(true); setError(""); setNotice("");
    try {
      const coordinates = polygonText.split("\n").map((line) => line.split(",").map(Number))
        .filter((pair) => pair.length === 2 && pair.every(Number.isFinite))
        .map(([lat, lng]) => ({ lat, lng }));
      if (coordinates.length < 3) throw new Error("Enter at least 3 GPS points, one lat,lng pair per line.");
      const plot = await api<{ id: string }>("/plots", {
        method: "POST",
        body: JSON.stringify({
          id: `plot_${Date.now()}`, farmerId: farmer.id, cropType, acreage: Number(acreage),
          gpsCoordinates: coordinates, plantingDate: new Date().toISOString().slice(0, 10),
          expectedHarvestDate: harvestDate, estimatedYieldKg: Number(weight), fertilizerApplied: false
        })
      });
      await api<HarvestBatch>("/batches", {
        method: "POST",
        body: JSON.stringify({
          farmerId: farmer.id, farmPlotId: plot.id, cropType, weightKg: Number(weight),
          moistureContentPercent: 0, qualityGrade: "Local-Market",
          status: availabilityMode === "PRE_HARVEST" ? "Forecasted" : "Harvested",
          availabilityMode
        })
      });
      await refresh(farmer);
      setNotice("Produce listing sent for administrator review. Buyers can see it after approval.");
      setWeight(""); setAcreage(""); setHarvestDate(""); setPolygonText("");
      setScreen("Home");
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : API_ERROR); }
    finally { setBusy(false); }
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
    if (!farmer) return;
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
      await refresh(farmer);
      setNotice("Listing corrected and returned to pending administrator review.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update produce listing.");
    } finally { setBusy(false); }
  };

  const orderFertilizer = async () => {
    if (!farmer) return setError("Create or link your farmer profile first.");
    setBusy(true); setError(""); setNotice("");
    try {
      await api("/fertilizer-orders", {
        method: "POST", body: JSON.stringify({ farmerId: farmer.id, bagsQuantity: Number(bagsQuantity), seasonalWindow: "Current season" })
      });
      await refresh(farmer);
      setNotice("Fertilizer request sent. An agent will confirm delivery and price.");
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : API_ERROR); }
    finally { setBusy(false); }
  };

  const askFarmAssistant = async () => {
    if (!farmer) return setError("Create a farmer profile before asking for tailored advice.");
    setBusy(true); setError(""); setNotice(""); setAdviceResponse("");
    try {
      setAdviceResponse(await generateFarmAdvice({
        question: adviceQuestion,
        cropType: adviceCrop,
        farmer,
        advisories
      }));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not get farming advice.");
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
    if (!cropPhoto) return setError("Choose or take a crop photo first.");
    setBusy(true); setError(""); setNotice(""); setDiagnosticResult(null);
    try {
      setDiagnosticResult(await diagnoseCropPhoto({
        crop: adviceCrop,
        note: cropPhotoNote,
        image: cropPhoto.image
      }));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not diagnose the crop photo.");
    } finally { setBusy(false); }
  };

  const preGradeSelectedHarvestPhoto = async () => {
    if (!cropPhoto) return setError("Choose or take a harvest photo first.");
    setBusy(true); setError(""); setNotice(""); setPreGradeResult(null);
    try {
      setPreGradeResult(await preGradeHarvestPhoto({
        crop: adviceCrop,
        estimatedWeightKg: estimatedWeightKg ? Number(estimatedWeightKg) : undefined,
        image: cropPhoto.image
      }));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not pre-grade the harvest photo.");
    } finally { setBusy(false); }
  };

  const title = screen === "Home" ? `Welcome${farmer ? `, ${farmer.fullName.split(" ")[0]}` : ""}` : screen;
  if (!authReady) return <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "#f6f8f2" }}><ActivityIndicator color="#1b4332" /></View>;
  if (!authUser) return <View style={{ flex: 1, backgroundColor: "#f6f8f2", justifyContent: "center", padding: 22 }}>
    <Text style={{ color: "#1b4332", fontSize: 13, fontWeight: "900" }}>CIRCULAR AGRI-MARKET</Text>
    <Text style={{ color: "#1b4332", fontSize: 30, fontWeight: "900", marginTop: 8 }}>Farmer sign in</Text>
    <Text style={{ color: "#52665a", marginTop: 8 }}>Use your verified mobile number to register or access your farm and market updates.</Text>
    {!farmerFirebaseConfigured() && <Text style={{ color: "#8a4b08", marginTop: 12 }}>Sign-in setup is pending. Configure Firebase web settings using the provided `.env.example`, then rebuild.</Text>}
    {error ? <Text style={{ color: "#b42318", marginTop: 12 }}>{error}</Text> : null}
    {notice ? <Text style={{ color: "#237a45", marginTop: 12 }}>{notice}</Text> : null}
    {!challenge ? <>
      <Field label="Phone number (international format, e.g. +233501234567)" value={phoneInput} onChangeText={setPhoneInput} keyboardType="phone-pad" />
      <View nativeID="farmer-recaptcha" />
      <Button title={busy ? "Sending code..." : "Send verification code"} disabled={busy || !farmerFirebaseConfigured()} onPress={sendOtp} />
    </> : <>
      <Field label={`Verification code sent to ${phoneInput}`} value={otpCode} onChangeText={setOtpCode} keyboardType="numeric" />
      <Button title={busy ? "Verifying..." : "Verify phone and continue"} disabled={busy || otpCode.length < 4} onPress={verifyOtp} />
      <Button title="Use a different phone number" secondary onPress={() => { setChallenge(null); setOtpCode(""); }} />
    </>}
    <Text style={{ color: "#64746a", fontSize: 12, marginTop: 20 }}>Your number is used to link your farmer profile with field-agent and USSD records.</Text>
  </View>;
  if (!roleReady) return <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "#f6f8f2" }}><ActivityIndicator color="#1b4332" /><Text style={{ marginTop: 10 }}>Loading your farm profile…</Text></View>;
  if (!farmer) return <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 22, backgroundColor: "#f6f8f2" }}>
    <Text style={{ color: "#1b4332", fontSize: 13, fontWeight: "900" }}>FARMER PROFILE</Text>
    <Text style={{ color: "#1b4332", fontSize: 27, fontWeight: "900", marginTop: 8 }}>Set up your farm account</Text>
    <Text style={{ color: "#52665a", marginTop: 6 }}>Verified phone: {authUser.phoneNumber}</Text>
    {error ? <Text style={{ color: "#b42318", marginTop: 10 }}>{error}</Text> : null}
    {([
      ["fullName", "Full name"], ["preferredLanguage", "Language (twi/ewe/ga/hausa/en)"], ["region", "Region"],
      ["district", "District"], ["community", "Community"], ["momoNetwork", "MoMo network (MTN/Telecel/AT)"], ["momoNumber", "MoMo wallet number"]
    ] as const).map(([key, label]) => <Field key={key} label={label} value={String(form[key])} onChangeText={(value) => setField(key, value as never)} keyboardType={key === "momoNumber" ? "phone-pad" : "default"} />)}
    <Button title={busy ? "Saving profile..." : "Save farmer profile"} disabled={busy} onPress={register} />
    <Button title="Sign out" secondary onPress={() => { void signOutFarmer(); }} />
  </ScrollView>;
  return (
    <View style={{ flex: 1, backgroundColor: "#f6f8f2", paddingTop: 38 }}>
      <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
        <Text style={{ color: "#1b4332", fontSize: 13, fontWeight: "900" }}>CIRCULAR AGRI-MARKET</Text>
        <Text style={{ color: "#1b4332", fontSize: 26, fontWeight: "900", marginTop: 4 }}>{title}</Text>
        <Text style={{ color: "#64746a", marginTop: 3 }}>{farmer?.phoneNumber}</Text>
        {error ? <Text style={{ color: "#b42318", marginTop: 8 }}>{error}</Text> : null}
        {notice ? <Text style={{ color: "#237a45", marginTop: 8 }}>{notice}</Text> : null}
        <Pressable onPress={() => { void signOutFarmer(); }} style={{ position: "absolute", right: 16, top: 8, padding: 8 }}><Text style={{ color: "#1b4332", fontWeight: "700" }}>Sign out</Text></Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 28 }}>
        {screen === "Home" && <>
          <View style={[styles.card, { backgroundColor: "#1b4332" }]}>
            <Text style={{ color: "#d8f3dc", fontSize: 14 }}>YOUR MARKETPLACE</Text>
            <Text style={{ color: "white", fontSize: 24, fontWeight: "800", marginTop: 5 }}>{batches.length} produce listings</Text>
            <Text style={{ color: "#d8f3dc", marginTop: 5 }}>{farmer ? `${farmer.district}, ${farmer.region}` : "Set up your farmer profile to get started."}</Text>
          </View>
          <Button title="＋ List produce / forecast harvest" onPress={() => setScreen("List produce")} />
          <Button title="View my listings" secondary onPress={() => { setScreen("List produce"); }} />
          <Button title="Check local market prices" secondary onPress={() => setScreen("Prices")} />
          <Button title="Weather & seasonal advice" secondary onPress={() => setScreen("Advisories")} />
          <Button title="Ask AI farming assistant" secondary onPress={() => setScreen("AI Advice")} />
          <Button title="Order circular fertilizer" secondary onPress={() => setScreen("Fertilizer")} />
          <Button title="View orders & payout status" secondary onPress={() => setScreen("Payouts")} />
          {!farmer && <Button title="Create farmer profile" onPress={() => setScreen("Profile")} />}
        </>}
        {screen === "Profile" && <>
          <Text style={{ color: "#52665a" }}>Register with the phone number used by your field agent or USSD profile.</Text>
          {([
            ["fullName", "Full name"], ["phoneNumber", "Phone number (+233...)"], ["preferredLanguage", "Language (twi/ewe/ga/hausa/en)"],
            ["region", "Region"], ["district", "District"], ["community", "Community"], ["momoNetwork", "MoMo network (MTN/Telecel/AT)"], ["momoNumber", "MoMo wallet number"]
          ] as const).map(([key, label]) => <Field key={key} label={label} value={String(form[key])} onChangeText={(value) => setField(key, value as never)} keyboardType={key.includes("Number") ? "phone-pad" : "default"} />)}
          <Button title={busy ? "Saving..." : farmer ? "Link / refresh profile" : "Create profile"} disabled={busy} onPress={register} />
        </>}
        {screen === "List produce" && <>
          {farmer ? <>
            <Text>New and corrected listings appear to buyers after administrator approval.</Text>
            <View style={{ flexDirection: "row", marginTop: 12 }}>
              {SUPPORTED_CROPS.map((crop) => <Pressable key={crop} onPress={() => setCropType(crop)} style={{ backgroundColor: cropType === crop ? "#1b4332" : "#e9f5db", padding: 12, borderRadius: 8, marginRight: 8, marginBottom: 8 }}><Text style={{ color: cropType === crop ? "white" : "#1b4332", fontWeight: "800" }}>{crop}</Text></Pressable>)}
            </View>
            <Text style={{ fontWeight: "800", color: "#344e41", marginTop: 10 }}>Availability</Text>
            {([
              ["PRE_HARVEST", "Pre-harvest forecast"],
              ["HUB_STOCKED", "Harvested / ready stock"]
            ] as const).map(([mode, label]) => <Pressable key={mode} onPress={() => setAvailabilityMode(mode)} style={{ marginTop: 7, padding: 12, borderRadius: 9, backgroundColor: availabilityMode === mode ? "#dcfce7" : "white", borderWidth: 1, borderColor: "#a3b18a" }}><Text style={{ color: "#1b4332", fontWeight: "800" }}>{availabilityMode === mode ? "● " : "○ "}{label}</Text></Pressable>)}
            {availabilityMode === "PRE_HARVEST" && <Text style={{ color: "#52665a", marginTop: 6 }}>Plan forecasts about 8–12 weeks before harvest. This listing is not a guaranteed quantity or a paid order.</Text>}
            <Field label="Quantity to offer / expected yield (kg)" value={weight} onChangeText={setWeight} keyboardType="numeric" />
            <Field label="Farm size (acres)" value={acreage} onChangeText={setAcreage} keyboardType="numeric" />
            <Field label="Expected harvest date (YYYY-MM-DD)" value={harvestDate} onChangeText={setHarvestDate} />
            <Field label="Farm boundary GPS points (latitude,longitude per line; 3+ points)" value={polygonText} onChangeText={setPolygonText} multiline />
            <Button title={busy ? "Submitting..." : "Submit for admin review"} disabled={busy || !weight || !acreage || !harvestDate} onPress={createListing} />
          </> : <View style={styles.card}><Text>Create a farmer profile before you can publish produce.</Text><Button title="Create profile" onPress={() => setScreen("Profile")} /></View>}
          <Text style={{ fontSize: 19, fontWeight: "800", color: "#1b4332", marginTop: 24 }}>My produce listings</Text>
          {batches.length === 0 ? <Text style={{ color: "#52665a", marginTop: 8 }}>No listings yet. Add your first harvest above.</Text> : batches.map((batch) => {
            const availableKg = batch.availableKg ?? batch.weightKg;
            const reservedKg = batch.reservedKg ?? Math.max(0, batch.weightKg - availableKg);
            return <View key={batch.batchId} style={styles.card}>
              <Text style={{ fontWeight: "800" }}>{batch.cropType} · {batch.weightKg.toLocaleString()} kg listed</Text>
              <Text>{batch.status} · {batch.qualityGrade} · {batch.batchId}</Text>
              <Text style={{ marginTop: 4, color: batch.listingReviewStatus === "Rejected" ? "#b42318" : "#52665a" }}>
                Review: {batch.listingReviewStatus || "Legacy · already published"}{batch.listingReviewNote ? ` · ${batch.listingReviewNote}` : ""}
              </Text>
              <Text style={{ color: "#52665a", marginTop: 5 }}>{availableKg.toLocaleString()} kg currently available · {reservedKg.toLocaleString()} kg reserved for accepted orders</Text>
              {["Forecasted", "Harvested"].includes(batch.status)
                ? <Button title="Correct listing" secondary onPress={() => editListing(batch)} />
                : <Text style={{ color: "#66756b", marginTop: 8 }}>Closed batches are read-only.</Text>}
              {editingBatchId === batch.batchId && <>
                <Text style={{ fontWeight: "800", color: "#344e41", marginTop: 12 }}>Crop</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 8 }}>{SUPPORTED_CROPS.map((crop) =>
                  <Pressable key={crop} onPress={() => setListingEditForm({ ...listingEditForm, cropType: crop })} style={{ backgroundColor: listingEditForm.cropType === crop ? "#1b4332" : "#e9f5db", padding: 10, borderRadius: 8, marginRight: 7, marginBottom: 5 }}>
                    <Text style={{ color: listingEditForm.cropType === crop ? "white" : "#1b4332", fontWeight: "700" }}>{crop}</Text>
                  </Pressable>)}</View>
                <Field label="Correct weight (kg)" value={listingEditForm.weightKg} onChangeText={(value) => setListingEditForm({ ...listingEditForm, weightKg: value })} keyboardType="numeric" />
                <Field label="Moisture content (%)" value={listingEditForm.moistureContentPercent} onChangeText={(value) => setListingEditForm({ ...listingEditForm, moistureContentPercent: value })} keyboardType="numeric" />
                <Text style={{ fontWeight: "800", color: "#344e41", marginTop: 12 }}>Quality grade</Text>
                {(["Export-Grade", "Processing-Grade", "Local-Market"] as const).map((grade) =>
                  <Pressable key={grade} onPress={() => setListingEditForm({ ...listingEditForm, qualityGrade: grade })} style={{ backgroundColor: listingEditForm.qualityGrade === grade ? "#dcfce7" : "white", padding: 10, borderRadius: 8, marginTop: 6, borderWidth: 1, borderColor: "#a3b18a" }}>
                    <Text style={{ color: "#1b4332", fontWeight: "700" }}>{grade}</Text>
                  </Pressable>)}
                <Text style={{ fontWeight: "800", color: "#344e41", marginTop: 12 }}>Availability</Text>
                {([
                  ["PRE_HARVEST", "Pre-harvest forecast"],
                  ["HUB_STOCKED", "Harvested / ready stock"]
                ] as const).map(([mode, label]) => <Pressable key={mode} onPress={() => setListingEditForm({ ...listingEditForm, availabilityMode: mode })} style={{ marginTop: 7, padding: 10, borderRadius: 9, backgroundColor: listingEditForm.availabilityMode === mode ? "#dcfce7" : "white", borderWidth: 1, borderColor: "#a3b18a" }}><Text style={{ color: "#1b4332", fontWeight: "800" }}>{label}</Text></Pressable>)}
                <Button title={busy ? "Saving..." : "Save correction for review"} disabled={busy || !listingEditForm.weightKg} onPress={() => void saveListingChanges(batch.batchId)} />
                <Button title="Cancel" secondary onPress={() => setEditingBatchId(null)} />
              </>}
            </View>;
          })}
        </>}
        {screen === "Prices" && <>
          <Text style={{ color: "#52665a" }}>{farmer ? `Managed prices for ${farmer.district}.` : "Prices are entered by the marketplace team."}</Text>
          {!prices.length && <View style={styles.card}><Text>No price has been published for this district yet. The marketplace team updates prices as market information is verified.</Text></View>}
          {prices.map((price) => <View key={`${price.cropType}-${price.district}`} style={styles.card}>
            <Text style={{ fontSize: 20, fontWeight: "800", color: "#1b4332" }}>{price.cropType} · {isNationalMarketPrice(price) ? "National benchmark (fallback)" : price.district}</Text>
            <Text style={{ marginTop: 6 }}>Farm gate: GHS {price.farmGatePriceGHS.toFixed(2)}/kg</Text>
            <Text>Market: GHS {price.marketPriceGHS.toFixed(2)}/kg</Text>
            <Text style={{ color: "#66756b", fontSize: 12 }}>Updated {new Date(price.updatedAt).toLocaleString()}</Text>
          </View>)}
          <Button title="Refresh prices" secondary onPress={() => farmer && refresh(farmer)} />
        </>}
        {screen === "Advisories" && <>
          <Text style={{ color: "#52665a" }}>Current updates published by the Circular Market team for your region.</Text>
          {!advisories.length && <View style={styles.card}><Text>No current advisories are published for your area.</Text></View>}
          {advisories.map((item) => <View key={item.id} style={styles.card}>
            <Text style={{ color: item.severity === "Warning" ? "#b42318" : "#1b4332", fontSize: 18, fontWeight: "900" }}>{item.title}</Text>
            <Text style={{ marginTop: 4 }}>{item.region}{item.district ? ` · ${item.district}` : ""} · {item.language} · {item.severity}</Text>
            <Text style={{ marginTop: 8 }}>{item.message}</Text>
            <Text style={{ color: "#66756b", fontSize: 12, marginTop: 5 }}>Valid until {new Date(item.validUntil).toLocaleDateString()}</Text>
          </View>)}
          <Button title="Refresh advisories" secondary onPress={() => farmer && refresh(farmer)} />
        </>}
        {screen === "AI Advice" && <>
          <Text style={{ color: "#52665a" }}>Choose a crop and photo for visual diagnosis or harvest pre-grading. AI assessments do not replace a local agricultural extension officer.</Text>
          <Text style={styles.label}>Crop</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 6 }}>
            {SUPPORTED_CROPS.map((crop) => <Pressable key={crop} onPress={() => setAdviceCrop(crop)} style={{ backgroundColor: adviceCrop === crop ? "#1b4332" : "#e9f5db", padding: 10, borderRadius: 8, marginRight: 8, marginBottom: 8 }}><Text style={{ color: adviceCrop === crop ? "white" : "#1b4332", fontWeight: "800" }}>{crop}</Text></Pressable>)}
          </View>
          <View style={[styles.card, { marginTop: 24 }]}>
            <Text style={{ fontSize: 19, fontWeight: "900", color: "#1b4332" }}>Crop photo diagnostics & harvest pre-grading</Text>
            <Text style={{ color: "#52665a", marginTop: 6 }}>Choose or take a photo for visual crop-health guidance or a provisional harvest grade.</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Button title="Choose photo" secondary disabled={busy} onPress={() => void selectCropPhoto(false)} />
              <Button title="Take photo" secondary disabled={busy} onPress={() => void selectCropPhoto(true)} />
            </View>
            {cropPhoto && <View style={{ marginTop: 12 }}>
              <Image source={{ uri: cropPhoto.uri }} resizeMode="cover" style={{ width: "100%", height: 190, borderRadius: 10 }} />
              <Text style={{ color: "#52665a", marginTop: 5 }}>{cropPhoto.fileName}</Text>
            </View>}
            <Field label="Photo note (optional)" value={cropPhotoNote} onChangeText={setCropPhotoNote} multiline />
            <Button title={busy ? "Assessing photo..." : "Diagnose crop photo"} disabled={busy || !cropPhoto} onPress={diagnoseSelectedCropPhoto} />
            {diagnosticResult && <View style={[styles.card, { marginTop: 12, borderColor: diagnosticResult.needsFieldAgentEscalation ? "#f3c969" : "#d8e2cf" }]}>
              <Text style={{ fontSize: 17, fontWeight: "900", color: "#1b4332" }}>Crop assessment: {diagnosticResult.likelyIssue}</Text>
              <Text style={{ marginTop: 5 }}>Confidence: {diagnosticResult.confidence}</Text>
              <Text style={styles.label}>Symptoms observed</Text>
              {diagnosticResult.symptomsObserved.map((symptom, index) => <Text key={`${index}-${symptom}`} style={{ marginTop: 3 }}>• {symptom}</Text>)}
              <Text style={styles.label}>Immediate low-cost steps</Text>
              {diagnosticResult.immediateActionSteps.map((step, index) => <Text key={`${index}-${step}`} style={{ marginTop: 3 }}>{index + 1}. {step}</Text>)}
              {diagnosticResult.needsFieldAgentEscalation && <Text style={{ marginTop: 10, color: "#8a4b08", fontWeight: "800" }}>Ask a field agent for help: {diagnosticResult.escalationReason || "The issue needs an in-person assessment."}</Text>}
            </View>}
            <Field label="Estimated harvest weight (kg, optional)" value={estimatedWeightKg} onChangeText={setEstimatedWeightKg} keyboardType="numeric" />
            <Button title={busy ? "Assessing photo..." : "Pre-grade harvest photo"} secondary disabled={busy || !cropPhoto} onPress={preGradeSelectedHarvestPhoto} />
            {preGradeResult && <View style={styles.card}>
              <Text style={{ fontSize: 17, fontWeight: "900", color: "#1b4332" }}>Provisional grade: {preGradeResult.estimatedGrade}</Text>
              <Text style={{ marginTop: 5 }}>Shelf-life urgency: {preGradeResult.shelfLifeUrgency}</Text>
              {preGradeResult.visualNotes.map((note, index) => <Text key={`${index}-${note}`} style={{ marginTop: 4 }}>• {note}</Text>)}
              <Text style={{ marginTop: 8 }}>{preGradeResult.buyerConfidenceSummary}</Text>
              <Text style={{ marginTop: 5, fontWeight: "800" }}>Recommended action: {preGradeResult.recommendedAction}</Text>
              <Text style={{ color: "#66756b", fontSize: 12, marginTop: 8 }}>Visual pre-grade only; confirm quality before sale or dispatch.</Text>
            </View>}
          </View>
          <View style={[styles.card, { marginTop: 18 }]}>
            <Text style={{ fontSize: 19, fontWeight: "900", color: "#1b4332" }}>Ask the text-based farming assistant</Text>
            <Text style={{ color: "#52665a", marginTop: 6 }}>Ask a general question using your local advisories as context.</Text>
            <Field label="What would you like help with?" value={adviceQuestion} onChangeText={setAdviceQuestion} multiline />
            <Button title={busy ? "Getting advice..." : "Ask the farming assistant"} disabled={busy || !adviceQuestion.trim()} onPress={askFarmAssistant} />
            {adviceResponse ? <View style={styles.card}><Text style={{ fontSize: 17, fontWeight: "900", color: "#1b4332" }}>Suggested guidance</Text><Text style={{ marginTop: 8, lineHeight: 22 }}>{adviceResponse}</Text><Text style={{ color: "#66756b", fontSize: 12, marginTop: 10 }}>General information only. Check local conditions and confirm important decisions with an agricultural extension officer.</Text></View> : null}
          </View>
        </>}
        {screen === "Fertilizer" && <>
          <Text>Request circular organic fertilizer. Final delivery and payment are confirmed by a field agent.</Text>
          <Field label="Number of bags" value={bagsQuantity} onChangeText={setBagsQuantity} keyboardType="numeric" />
          <Button title={busy ? "Sending request..." : "Request discounted fertilizer"} disabled={busy} onPress={orderFertilizer} />
          <Text style={{ fontSize: 19, fontWeight: "800", color: "#1b4332", marginTop: 22 }}>My requests</Text>
          {fertOrders.map((order) => <View key={order.id} style={styles.card}><Text>{order.bagsQuantity} bags · {order.status} · {order.seasonalWindow}</Text></View>)}
          {!fertOrders.length && <Text style={{ marginTop: 8 }}>No fertilizer requests yet.</Text>}
        </>}
        {screen === "Payouts" && <>
          {!farmer && <Text>Create or link a farmer profile to view orders associated with your produce.</Text>}
          {orders.map((order) => <View key={order.id} style={styles.card}>
            <Text style={{ fontWeight: "800" }}>Buyer request · {order.totalWeightKg.toLocaleString()} kg</Text>
            <Text>{order.batchIds.join(", ")} · GHS {order.totalAmountGHS.toFixed(2)}</Text>
            <Text>Fulfillment: {order.fulfillmentStatus} · Payment: {order.paymentStatus}</Text>
            <Text>Payment status is informational. MoMo payouts are not connected in this MVP.</Text>
          </View>)}
          {farmer && !orders.length && <Text>No buyer order or payout activity yet.</Text>}
        </>}
        {busy && <ActivityIndicator color="#1b4332" style={{ marginTop: 16 }} />}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 58, backgroundColor: "white", borderTopWidth: 1, borderColor: "#d8e2cf" }} contentContainerStyle={{ alignItems: "center", paddingHorizontal: 8 }}>
        {(["Home", "List produce", "Prices", "Advisories", "AI Advice", "Fertilizer", "Payouts", "Profile"] as Screen[]).map((item) =>
          <Pressable key={item} onPress={() => { setScreen(item); setError(""); setNotice(""); if (farmer) refresh(farmer); }} style={{ paddingHorizontal: 11, paddingVertical: 14, borderBottomWidth: screen === item ? 3 : 0, borderColor: "#1b4332" }}>
            <Text style={{ color: screen === item ? "#1b4332" : "#66756b", fontWeight: screen === item ? "900" : "600", fontSize: 12 }}>{item}</Text>
          </Pressable>)}
      </ScrollView>
    </View>
  );
}
