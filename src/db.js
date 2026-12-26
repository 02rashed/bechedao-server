import "dotenv/config";
import { MongoClient, ServerApiVersion } from "mongodb";

// One process-local client, cached promise. Never closed per-request;
// closed once on graceful shutdown (see index.js). On a failed initial
// connect the rejected promise is cleared so a later call can retry.
const uri = process.env.MONGODB_URI;
if (!uri) throw new Error("MONGODB_URI is missing");

const client = new MongoClient(uri, {
  serverApi: { version: ServerApiVersion.v1, strict: true, deprecationErrors: true },
  maxPoolSize: 20,
});

let connectPromise = null;

export function getDb() {
  if (!connectPromise) {
    connectPromise = client
      .connect()
      .then(() => client.db(process.env.MONGODB_DB || "bechedao"))
      .catch((err) => {
        connectPromise = null; // do not cache a permanently rejected promise
        throw err;
      });
  }
  return connectPromise;
}

export async function closeDb() {
  connectPromise = null;
  await client.close().catch(() => {});
}

// Better Auth's mongo adapter uses model names user/session/account/... by default.
// Override only if that was changed in the client (AUTH_USER_COLLECTION).
export const USER_COLLECTION = process.env.AUTH_USER_COLLECTION || "user";

export async function cols() {
  const db = await getDb();
  return {
    db,
    users: db.collection(USER_COLLECTION),
    categories: db.collection("categories"),
    listings: db.collection("listings"),
    orders: db.collection("orders"),
    payments: db.collection("payments"),
    reviews: db.collection("reviews"),
    sellerApplications: db.collection("sellerApplications"),
    privateDocuments: db.collection("privateDocuments"),
    messages: db.collection("messages"),
    auditLogs: db.collection("auditLogs"),
  };
}

export async function ensureIndexes(c) {
  await Promise.all([
    c.users.createIndex({ email: 1 }, { unique: true, sparse: true }),
    c.categories.createIndex({ name: 1 }, { unique: true }),
    c.listings.createIndex({ status: 1, createdAt: -1 }),
    c.listings.createIndex({ sellerId: 1, createdAt: -1 }),
    c.listings.createIndex({ categoryId: 1, status: 1 }),
    c.listings.createIndex({ location: 1, price: 1 }),
    c.orders.createIndex({ buyerId: 1, createdAt: -1 }),
    c.orders.createIndex({ sellerId: 1, createdAt: -1 }),
    c.orders.createIndex({ status: 1, createdAt: -1 }),
    c.payments.createIndex({ transactionId: 1 }, { unique: true }),
    c.payments.createIndex({ orderId: 1 }),
    c.reviews.createIndex({ orderId: 1 }, { unique: true }),
    c.reviews.createIndex({ sellerId: 1, createdAt: -1 }),
    c.sellerApplications.createIndex({ userId: 1, status: 1 }),
    c.sellerApplications.createIndex({ status: 1, createdAt: -1 }),
  ]);
}
