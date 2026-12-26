import { Platform } from "react-native";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { getAI, getGenerativeModel, GoogleAIBackend } from "firebase/ai";
import { getAgentWebApp } from "./auth";

export type ImageMimeType = "image/jpeg" | "image/png" | "image/webp";

export type ImageInput = {
  base64: string;
  mimeType: ImageMimeType;
};

export interface CropDiagnosticResult {
  mode: "diagnostic";
  crop: string;
  likelyIssue: string;
  confidence: "high" | "medium" | "low";
  symptomsObserved: string[];
  immediateActionSteps: string[];
  needsFieldAgentEscalation: boolean;
  escalationReason?: string;
}

export interface ProducePreGradeResult {
  mode: "pre_grade";
  crop: string;
  estimatedGrade: "A" | "B" | "REJECT";
  visualNotes: string[];
  shelfLifeUrgency: "MOVE_IMMEDIATELY" | "HOLD_2_3_DAYS" | "STABLE";
  buyerConfidenceSummary: string;
  recommendedAction: string;
}

let webAppCheckInitialized = false;
let nativeAppCheckInitialized = false;

const MODEL_NAME = "gemini-2.5-flash";

function imageToInlinePart(image: ImageInput) {
  if (!image || typeof image.base64 !== "string" || !image.base64.trim()) {
    throw new Error("Choose a photo with image data before requesting an assessment.");
  }
  if (!["image/jpeg", "image/png", "image/webp"].includes(image.mimeType)) {
    throw new Error("The photo must be a JPEG, PNG, or WebP image.");
  }
  return { inlineData: { data: image.base64.trim(), mimeType: image.mimeType } };
}

function parseJsonResponse<T>(rawText: string): T {
  const jsonText = rawText.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  if (!jsonText) throw new Error("The AI returned an empty assessment. Please try again.");
  try {
    return JSON.parse(jsonText) as T;
  } catch {
    throw new Error("The AI returned an unreadable assessment. Please try again.");
  }
}

function createDiagnosticPrompt(crop: string, note?: string) {
  return `Act as a cautious agronomic assistant for Ghanaian smallholder farmers. Assess the attached crop photo and farmer's note using plain English. Identify only what the image supports; do not claim certainty or recommend pesticide products or dosage. Give 3-4 short, low-cost, practical immediate steps.

Return only a JSON object matching this exact shape:
{"mode":"diagnostic","crop":"string","likelyIssue":"string","confidence":"high|medium|low","symptomsObserved":["string"],"immediateActionSteps":["string"],"needsFieldAgentEscalation":false,"escalationReason":"optional string"}
Use the supplied crop name. Set needsFieldAgentEscalation to true when confidence is low or the issue is severe, and provide escalationReason in that case. If there is no visible problem, use "Healthy".

Crop: ${crop}
Farmer's note: ${note?.trim() || "None provided"}`;
}

function createPreGradePrompt(crop: string, estimatedWeightKg?: number) {
  return `Evaluate the attached harvest photo for farm-gate pre-grading before truck dispatch. Assess visible ripeness, bruising, rot, and uniformity, using plain factual language. Do not infer qualities that cannot be seen.

Return only a JSON object matching this exact shape:
{"mode":"pre_grade","crop":"string","estimatedGrade":"A|B|REJECT","visualNotes":["string"],"shelfLifeUrgency":"MOVE_IMMEDIATELY|HOLD_2_3_DAYS|STABLE","buyerConfidenceSummary":"1-2 concise sentences for a marketplace listing card","recommendedAction":"string"}
Use the supplied crop name. If the photo is blurry, dark, or otherwise visually uncertain, choose grade B rather than A or REJECT unless obvious severe spoilage is visible, and include the poor lighting/photo quality in visualNotes. Use REJECT for clearly unmarketable produce. Recommend an appropriate action such as listing for fresh sale or routing to processing.

Crop: ${crop}
Estimated harvest weight (kg): ${estimatedWeightKg ?? "Not provided"}`;
}

function initializeWebAppCheck() {
  const siteKey = process.env.EXPO_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY;
  if (!siteKey) {
    throw new Error("Firebase App Check is missing EXPO_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY. Configure the site key and rebuild the Agent app.");
  }
  if (webAppCheckInitialized) return;
  if (__DEV__) {
    (globalThis as typeof globalThis & { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  }
  initializeAppCheck(getAgentWebApp(), {
    provider: new ReCaptchaEnterpriseProvider(siteKey),
    isTokenAutoRefreshEnabled: true
  });
  webAppCheckInitialized = true;
}

async function generateImageJson(prompt: string, image: ImageInput): Promise<string> {
  const imagePart = imageToInlinePart(image);
  if (Platform.OS === "web") {
    initializeWebAppCheck();
    const model = getGenerativeModel(getAI(getAgentWebApp(), { backend: new GoogleAIBackend() }), {
      model: MODEL_NAME,
      generationConfig: { responseMimeType: "application/json" }
    });
    const result = await model.generateContent([prompt, imagePart]);
    return result.response.text();
  }

  const [{ getApp }, { initializeAppCheck: initializeNativeAppCheck, ReactNativeFirebaseAppCheckProvider }, { getAI: getNativeAI, getGenerativeModel: getNativeGenerativeModel, GoogleAIBackend: NativeGoogleAIBackend }] = await Promise.all([
    import("@react-native-firebase/app"),
    import("@react-native-firebase/app-check"),
    import("@react-native-firebase/ai")
  ]);
  if (!nativeAppCheckInitialized) {
    const provider = new ReactNativeFirebaseAppCheckProvider();
    provider.configure({
      android: { provider: __DEV__ ? "debug" : "playIntegrity" },
      apple: { provider: __DEV__ ? "debug" : "appAttestWithDeviceCheckFallback" }
    });
    await initializeNativeAppCheck(getApp(), { provider, isTokenAutoRefreshEnabled: true });
    nativeAppCheckInitialized = true;
  }
  const model = getNativeGenerativeModel(getNativeAI(getApp(), { backend: new NativeGoogleAIBackend() }), {
    model: MODEL_NAME,
    generationConfig: { responseMimeType: "application/json" }
  });
  const result = await model.generateContent([prompt, imagePart]);
  return result.response.text();
}

export async function diagnoseCropPhoto(params: {
  crop: string;
  note?: string;
  image: ImageInput;
}): Promise<CropDiagnosticResult> {
  if (!params.crop.trim()) throw new Error("Enter the crop name before requesting a diagnosis.");
  return parseJsonResponse<CropDiagnosticResult>(
    await generateImageJson(createDiagnosticPrompt(params.crop.trim(), params.note), params.image)
  );
}

export async function preGradeHarvestPhoto(params: {
  crop: string;
  estimatedWeightKg?: number;
  image: ImageInput;
}): Promise<ProducePreGradeResult> {
  if (!params.crop.trim()) throw new Error("Enter the crop name before requesting a pre-grade.");
  return parseJsonResponse<ProducePreGradeResult>(
    await generateImageJson(createPreGradePrompt(params.crop.trim(), params.estimatedWeightKg), params.image)
  );
}
