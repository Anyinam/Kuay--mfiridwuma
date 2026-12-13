import { randomBytes } from "node:crypto";
import { Router } from "express";
import { auth } from "../config/firebase";
import { authenticate, authenticateTemporaryPassword, allowRoles } from "../middleware/auth";
import { insertRecord, listRecords, newId, recordAdminBootstrap, updateRecordBy } from "../services/store";
import type { BuyerProfile, Farmer } from "@circular/shared";
import { farmerSchema } from "@circular/shared";

export const authRouter = Router();

authRouter.get("/me", authenticate, (req, res) => {
  res.json({
    uid: req.user!.uid,
    role: req.user!.role || null,
    email: req.user!.email || null,
    phoneNumber: req.user!.phone_number || null,
    forcePasswordChange: req.user!.forcePasswordChange === true
  });
});

authRouter.post("/register/buyer", authenticate, async (req, res) => {
  if (!req.user!.email || !req.user!.email_verified) {
    res.status(403).json({ error: "Verify your email address before creating a buyer account." });
    return;
  }
  if (req.user!.role && req.user!.role !== "buyer") {
    res.status(403).json({ error: "This account is already assigned a different role." });
    return;
  }
  const displayName = typeof req.body.displayName === "string" ? req.body.displayName.trim() : "";
  if (displayName.length < 2) {
    res.status(400).json({ error: "Enter your name or company name." });
    return;
  }
  const uid = req.user!.uid;
  const firebaseUser = await auth.getUser(uid);
  await auth.setCustomUserClaims(uid, { ...(firebaseUser.customClaims || {}), role: "buyer", forcePasswordChange: false });
  const profile: BuyerProfile = {
    id: uid,
    displayName,
    email: req.user!.email,
    createdAt: new Date().toISOString()
  };
  const existing = (await listRecords<BuyerProfile>("buyers")).some((buyer) => buyer.id === uid);
  if (existing) await updateRecordBy<BuyerProfile>("buyers", (buyer) => buyer.id === uid, { displayName, email: profile.email });
  else await insertRecord("buyers", profile);
  res.status(201).json({ profile, refreshToken: true });
});

authRouter.post("/register/farmer", authenticate, async (req, res) => {
  const verifiedPhone = req.user!.phone_number;
  if (!verifiedPhone || req.user!.phone_number !== req.body.phoneNumber) {
    res.status(403).json({ error: "Farmer phone number must match the phone verified by Firebase." });
    return;
  }
  if (req.user!.role && req.user!.role !== "farmer") {
    res.status(403).json({ error: "This account is already assigned a different role." });
    return;
  }
  const parsed = farmerSchema.safeParse({
    ...req.body,
    id: req.user!.uid,
    phoneNumber: verifiedPhone,
    onboardingChannel: "self-app",
    createdAt: new Date().toISOString()
  });
  if (!parsed.success) {
    res.status(400).json({ error: "Farmer profile is incomplete.", details: parsed.error.flatten() });
    return;
  }
  const farmers = await listRecords<Farmer>("farmers");
  const existing = farmers.find((farmer) => farmer.phoneNumber === verifiedPhone && farmer.id !== req.user!.uid);
  if (existing?.authUid && existing.authUid !== req.user!.uid) {
    res.status(409).json({ error: "This phone is already linked to another farmer account." });
    return;
  }
  const firebaseUser = await auth.getUser(req.user!.uid);
  await auth.setCustomUserClaims(req.user!.uid, { ...(firebaseUser.customClaims || {}), role: "farmer", forcePasswordChange: false });
  const old = farmers.find((farmer) => farmer.id === req.user!.uid || farmer.authUid === req.user!.uid);
  const profile = old
    ? { ...old, ...parsed.data, id: old.id, registeredByAgentId: old.registeredByAgentId, authUid: req.user!.uid }
    : { ...parsed.data, authUid: req.user!.uid };
  if (old) await updateRecordBy<Farmer>("farmers", (farmer) => farmer.id === old.id, profile);
  else await insertRecord("farmers", profile);
  res.status(old ? 200 : 201).json({ profile, refreshToken: true });
});

authRouter.post("/bootstrap-admin", authenticate, async (req, res) => {
  const expectedEmail = (process.env.BOOTSTRAP_ADMIN_EMAIL || "").toLowerCase();
  const providedToken = req.header("x-bootstrap-admin-token");
  const bootstrapToken = process.env.BOOTSTRAP_ADMIN_TOKEN;
  if (!bootstrapToken || !expectedEmail || !providedToken || providedToken !== bootstrapToken) {
    res.status(403).json({ error: "This verified account is not authorized to bootstrap an administrator." });
    return;
  }
  const completed = (await listRecords<{ id: string }>("system")).some((record) => record.id === "admin-bootstrap");
  if (completed) {
    res.status(409).json({ error: "Administrator setup has already been completed." });
    return;
  }
  const firebaseUser = await auth.getUser(req.user!.uid);
  if (firebaseUser.email?.toLowerCase() !== expectedEmail || !firebaseUser.emailVerified) {
    res.status(403).json({ error: "This verified account is not authorized to bootstrap an administrator." });
    return;
  }
  if (firebaseUser.customClaims?.role) {
    res.status(409).json({ error: "This account already has an assigned role." });
    return;
  }
  let pageToken: string | undefined;
  do {
    const users = await auth.listUsers(1000, pageToken);
    if (users.users.some((user) => user.customClaims?.role === "admin")) {
      res.status(409).json({ error: "An administrator is already configured." });
      return;
    }
    pageToken = users.pageToken;
  } while (pageToken);

  await auth.setCustomUserClaims(req.user!.uid, { ...(firebaseUser.customClaims || {}), role: "admin", forcePasswordChange: false });
  const recorded = await recordAdminBootstrap({
    id: "admin-bootstrap",
    uid: req.user!.uid,
    createdAt: new Date().toISOString()
  });
  if (!recorded) {
    res.status(409).json({ error: "Administrator setup has already been completed." });
    return;
  }
  res.json({ role: "admin", refreshToken: true });
});

authRouter.post("/password-change-complete", authenticateTemporaryPassword, async (req, res) => {
  if (req.user!.forcePasswordChange !== true) {
    res.status(409).json({ error: "No temporary password change is pending." });
    return;
  }
  const user = await auth.getUser(req.user!.uid);
  await auth.setCustomUserClaims(req.user!.uid, { ...(user.customClaims || {}), forcePasswordChange: false });
  res.json({ changed: true, refreshToken: true });
});

authRouter.post("/agents", authenticate, allowRoles("admin"), async (req, res) => {
  const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const displayName = typeof req.body.displayName === "string" ? req.body.displayName.trim() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || displayName.length < 2) {
    res.status(400).json({ error: "Provide the agent's name and a valid email address." });
    return;
  }
  const temporaryPassword = randomBytes(18).toString("base64url");
  const user = await auth.createUser({ email, displayName, password: temporaryPassword, emailVerified: true, disabled: false });
  await auth.setCustomUserClaims(user.uid, { role: "agent", forcePasswordChange: true });
  res.status(201).json({ uid: user.uid, email, displayName, temporaryPassword, message: "Show this temporary password to the agent once; it will not be available again." });
});

authRouter.get("/agents", authenticate, allowRoles("admin"), async (_req, res) => {
  const result = await auth.listUsers(1000);
  res.json(result.users.filter((user) => user.customClaims?.role === "agent").map((user) => ({
    uid: user.uid, email: user.email, displayName: user.displayName,
    disabled: user.disabled, createdAt: user.metadata.creationTime
  })));
});

authRouter.post("/agents/:uid/disable", authenticate, allowRoles("admin"), async (req, res) => {
  const user = await auth.getUser(String(req.params.uid));
  if (user.customClaims?.role !== "agent") {
    res.status(404).json({ error: "Agent account not found." });
    return;
  }
  await auth.updateUser(user.uid, { disabled: true });
  await auth.revokeRefreshTokens(user.uid);
  res.json({ uid: user.uid, disabled: true });
});
