import { ObjectId } from "mongodb";
import { cols } from "./db.js";
import { effectiveRole, findUserBySub } from "./auth.js";

export const ok = (res, data, { status = 200, pagination } = {}) =>
  res.status(status).json({ success: true, message: "OK", data, ...(pagination ? { pagination } : {}) });
export const fail = (res, status, message) => res.status(status).json({ success: false, message });

export const str = (v, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
export const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const isId = (s) => typeof s === "string" && ObjectId.isValid(s);
export const oid = (s) => (isId(s) ? new ObjectId(s) : null);
export const now = () => new Date();

// Strip anything sensitive from a Better Auth user doc before sending it out.
export function publicUser(u) {
  if (!u) return null;
  return {
    _id: String(u._id),
    name: u.name || "",
    email: u.email || "",
    image: u.image || null,
    profileImage: u.profileImage || u.image || null,
    phone: u.phone || "",
    address: u.address || "",
    role: effectiveRole(u),
    sellerStatus: u.sellerStatus || null,
    businessName: u.businessName || "",
    businessDescription: u.businessDescription || "",
    isBanned: Boolean(u.isBanned),
    emailVerified: Boolean(u.emailVerified),
    wishlist: (u.wishlist || []).map(String),
    createdAt: u.createdAt || null,
    updatedAt: u.updatedAt || null,
  };
}

export function paginationParams(req) {
  const page = Math.max(1, parseInt(req.query.page || "1", 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || "20", 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
}
export const paginationMeta = (total, page, limit) => ({
  page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)),
});

export async function audit(actorId, action, target, meta = {}) {
  try {
    const c = await cols();
    await c.auditLogs.insertOne({ actorId, action, target: String(target), meta, createdAt: now() });
  } catch { /* audit must never break the request */ }
}

// Resolve a listing's seller to a safe public summary.
export async function sellerSummary(c, sellerId) {
  const u = await findUserBySub(c.users, String(sellerId));
  if (!u) return { _id: String(sellerId), name: "Unknown seller", sellerStatus: null };
  const agg = await c.reviews.aggregate([
    { $match: { sellerId: String(sellerId) } },
    { $group: { _id: null, avg: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]).toArray();
  return {
    _id: String(u._id),
    name: u.name || "Seller",
    image: u.image || u.profileImage || null,
    sellerStatus: u.sellerStatus || null,
    businessName: u.businessName || "",
    avgRating: agg[0]?.avg ? Math.round(agg[0].avg * 10) / 10 : null,
    reviewCount: agg[0]?.count || 0,
  };
}

export const publicListing = (l, seller) => ({
  ...l,
  _id: String(l._id),
  sellerId: String(l.sellerId),
  categoryId: l.categoryId ? String(l.categoryId) : null,
  ...(seller ? { seller } : {}),
});

// Simple in-memory rate limiter (per key fn).
export function rateLimit({ windowMs = 60_000, max = 20, key = (req) => req.ip } = {}) {
  const hits = new Map();
  return (req, res, next) => {
    const k = key(req);
    const t = Date.now();
    const arr = (hits.get(k) || []).filter((x) => t - x < windowMs);
    arr.push(t);
    hits.set(k, arr);
    if (arr.length > max) return fail(res, 429, "Too many requests. Please try again shortly.");
    next();
  };
}
