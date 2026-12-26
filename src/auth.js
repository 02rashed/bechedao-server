import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { cols } from "./db.js";

// Express NEVER uses Better Auth. It only verifies Better Auth-issued JWTs
// against the JWKS endpoint published by the Next.js app, then loads the
// current user from MongoDB for role / sellerStatus / ban checks.
const AUTH_BASE = (process.env.BETTER_AUTH_URL || "http://localhost:3000").replace(/\/$/, "");
const ISSUER = (() => { try { return new URL(AUTH_BASE).origin; } catch { return AUTH_BASE; } })();
const AUDIENCE = ISSUER;
const JWKS_URL = new URL(
  /\/api\/auth\/?$/.test(AUTH_BASE) ? `${AUTH_BASE}/jwks` : `${AUTH_BASE}/api/auth/jwks`
);

// Created once at module scope so keys are cached/rotated by jose.
const jwks = createRemoteJWKSet(JWKS_URL, { cacheMaxAge: 10 * 60 * 1000 });

export async function findUserBySub(users, sub) {
  if (!sub) return null;
  const tries = [];
  if (ObjectId.isValid(sub)) tries.push(new ObjectId(sub));
  tries.push(sub);
  for (const t of tries) {
    const u = await users.findOne({ _id: t });
    if (u) return u;
  }
  return null;
}

async function verifyToken(req) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : null;
  if (!token) return null;
  const { payload } = await jwtVerify(token, jwks, {
    issuer: ISSUER,
    audience: AUDIENCE,
    algorithms: ["EdDSA"],
  });
  return payload;
}

export async function requireAuth(req, res, next) {
  try {
    const payload = await verifyToken(req);
    if (!payload?.sub) return res.status(401).json({ success: false, message: "Authentication required" });
    const c = await cols();
    const user = await findUserBySub(c.users, payload.sub);
    if (!user) return res.status(401).json({ success: false, message: "Account not found" });
    if (user.isBanned) return res.status(403).json({ success: false, message: "This account is banned" });
    req.user = user;
    req.userId = String(user._id);
    next();
  } catch {
    return res.status(401).json({ success: false, message: "Invalid or expired token" });
  }
}

// Optional auth: attaches req.user if a valid token is present, never rejects.
export async function optionalAuth(req, res, next) {
  try {
    const payload = await verifyToken(req);
    if (payload?.sub) {
      const c = await cols();
      const user = await findUserBySub(c.users, payload.sub);
      if (user && !user.isBanned) {
        req.user = user;
        req.userId = String(user._id);
      }
    }
  } catch { /* treat as guest */ }
  next();
}

export const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(effectiveRole(req.user))) {
    return res.status(403).json({ success: false, message: "Insufficient permissions" });
  }
  next();
};

export const requireApprovedSeller = (req, res, next) => {
  const u = req.user;
  if (!(effectiveRole(u) === "seller" && u?.sellerStatus === "approved")) {
    return res.status(403).json({ success: false, message: "Only approved sellers can perform this action" });
  }
  next();
};

// Legacy docs may lack role; default to buyer.
export function effectiveRole(user) {
  if (!user) return "user";
  if (user.role === "admin" || user.role === "seller" || user.role === "user") return user.role;
  if (user.sellerStatus === "approved") return "seller";
  return "user";
}
