import type { NextFunction, Request, Response } from "express";
import type { DecodedIdToken } from "firebase-admin/auth";
import { auth } from "../config/firebase";

declare global {
  namespace Express {
    interface Request {
      user?: DecodedIdToken;
    }
  }
}

async function verify(req: Request, res: Response, next: NextFunction, allowTemporaryPassword: boolean) {
  const [scheme, token] = (req.header("authorization") || "").split(" ");
  if (scheme !== "Bearer" || !token) {
    res.status(401).json({ error: "Sign in is required." });
    return;
  }
  try {
    req.user = await auth.verifyIdToken(token, true);
    if (!allowTemporaryPassword && req.user.forcePasswordChange === true) {
      res.status(403).json({ error: "Change your temporary password before continuing.", code: "PASSWORD_CHANGE_REQUIRED" });
      return;
    }
    next();
  } catch {
    res.status(401).json({ error: "Your session is invalid or expired. Sign in again." });
  }
}

export const authenticate = (req: Request, res: Response, next: NextFunction) =>
  verify(req, res, next, false);

export const authenticateTemporaryPassword = (req: Request, res: Response, next: NextFunction) =>
  verify(req, res, next, true);

export function allowRoles(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: "Sign in is required." });
      return;
    }
    if (!roles.includes(String(req.user.role || ""))) {
      res.status(403).json({ error: "Your account does not have permission for this action." });
      return;
    }
    next();
  };
}

export function hasRole(req: Request, ...roles: string[]) {
  return Boolean(req.user && roles.includes(String(req.user.role || "")));
}
