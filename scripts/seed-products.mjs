// Seeds demo marketplace products (idempotent by title).
// Creates one demo seller profile in the Better Auth `user` collection
// (display profile only — it has no login/account record) and approved
// listings under it, plus a few seller reviews so ratings show.
// Usage: npm run seed:products   (run `npm run seed` first for categories)
import "dotenv/config";
import { MongoClient, ObjectId } from "mongodb";

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error("MONGODB_URI is missing");

const client = new MongoClient(uri);
await client.connect();
const db = client.db(process.env.MONGODB_DB || "bechedao");
const users = db.collection(process.env.AUTH_USER_COLLECTION || "user");
const categories = db.collection("categories");
const listings = db.collection("listings");
const reviews = db.collection("reviews");

const catByName = new Map();
for (const c of await categories.find({}).toArray()) catByName.set(c.name, String(c._id));
const PRODUCTS = [
  ["Phones & Tablets", "iPhone 12 (128GB) — battery 89%", "Face ID, True Tone, everything works. Includes original cable and a case. No scratches on screen.", 38500, "used", "Dhaka", true, 214],
  ["Phones & Tablets", "Samsung Galaxy S21 FE 5G", "8/256 variant. Camera and display perfect. Selling because upgraded to a newer model.", 29900, "like-new", "Chattogram", false, 96],
  ["Electronics", "MacBook Air M1 (2020) 8GB/256GB", "Cycle count 142. Fresh macOS install, charger included. Ideal for students and office work.", 62000, "used", "Dhaka", true, 187],
  ["Electronics", "Canon EOS R50 mirrorless camera kit", "24.2MP, 4K video. Comes with 18-45mm kit lens, battery, charger and camera bag. Shutter count low.", 74500, "like-new", "Sylhet", false, 73],
  ["Electronics", "Sony WH-1000XM4 noise-cancelling headphones", "Barely used, ANC works perfectly. Carrying case and cable included.", 16500, "refurbished", "Dhaka", false, 58],
  ["Vehicles", "Yamaha FZ-S V2 (2019), 18,000 km", "Single owner, papers up to date, recently serviced. Test ride available in Mirpur.", 168000, "used", "Dhaka", true, 142],
  ["Vehicles", "Hero Sprint city bicycle (26 inch)", "7-speed Shimano gears, working brakes and lights. Great for daily commute.", 9500, "used", "Khulna", false, 41],
  ["Home & Furniture", "3-seater fabric sofa — grey", "Very comfortable, no stains or damage. Pickup from Uttara (buyer arranges transport).", 22000, "like-new", "Dhaka", false, 67],
  ["Home & Furniture", "Samsung 260L double-door refrigerator", "Cooling perfect, compressor changed last year with warranty paper. Moving abroad, urgent sale.", 34000, "used", "Rajshahi", false, 29],
  ["Gaming", "PlayStation 5 DualSense controller + FC 25", "Controller used for two months. Game disc included, no drift.", 7800, "like-new", "Dhaka", false, 88],
  ["Gaming", "Gaming PC — Ryzen 5 5600, RTX 3060, 16GB RAM", "Runs all current titles at 1080p/1440p. Fresh Windows install, 512GB NVMe + 1TB HDD.", 68500, "used", "Chattogram", true, 176],
  ["Fashion", "Nike Air Max sneakers (EU 42)", "Worn twice indoors, original box included. Size runs true.", 5200, "like-new", "Sylhet", false, 34],
  ["Books & Learning", "HSC Physics + Higher Math full set (2023 ed.)", "All chapters annotated, no missing pages. Great for HSC 2025/26 candidates.", 1800, "used", "Barishal", false, 22],
  ["Other", "Electric bicycle conversion kit 500W", "Complete kit with battery, controller and throttle. Fits most mountain bikes.", 21500, "new", "Dhaka", false, 47],
];

const sellerEmail = "seed-seller@bechedaw.local";
let seller = await users.findOne({ email: sellerEmail });
if (!seller) {
  const ins = await users.insertOne({
    name: "Demo Seller (seeded)",
    email: sellerEmail,
    emailVerified: true,
    image: "https://picsum.photos/seed/bechedaw-seller/200/200",
    role: "seller",
    sellerStatus: "approved",
    businessName: "Bechedaw Demo Store",
    businessDescription: "Seeded demo seller created by scripts/seed-products.mjs. Replace with a real approved seller before production.",
    isBanned: false,
    wishlist: [],
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 20),
    updatedAt: new Date(),
  });
  seller = { _id: ins.insertedId };
  console.log("created demo seller", sellerEmail);
} else {
  console.log("demo seller exists", sellerEmail);
}
const sellerId = String(seller._id);
const daysAgo = (d) => new Date(Date.now() - d * 24 * 60 * 60 * 1000);

let created = 0;
for (const [i, [catName, title, description, price, condition, location, isFeatured, views]] of PRODUCTS.entries()) {
  const categoryId = catByName.get(catName) || null;
  if (!categoryId) { console.log("skip (run npm run seed first):", catName); continue; }
  const res = await listings.updateOne(
    { title, sellerId },
    {
      $setOnInsert: {
        title, description, price, categoryId, condition, location,
        images: [`https://picsum.photos/seed/bechedaw-${i + 1}/900/675`],
        sellerId, status: "approved", isFeatured, views,
        moderationReason: "", moderatedBy: null,
        createdAt: daysAgo(14 - i), updatedAt: daysAgo(14 - i),
      },
    },
    { upsert: true }
  );
  if (res.upsertedCount) created++;
  console.log(res.upsertedCount ? `created: ${title}` : `exists:  ${title}`);
}

const seedReviews = [
  { rating: 5, comment: "Item exactly as described, seller was punctual and honest about the battery health." },
  { rating: 5, comment: "Smooth deal, quick response and fair price. Recommended seller." },
  { rating: 4, comment: "Good experience overall. Item had a small scratch not in photos, but seller adjusted the price." },
];
for (const [i, rv] of seedReviews.entries()) {
  // Deterministic ids so re-running the seed does not duplicate reviews.
  const orderId = `seed-review-order-${i + 1}`;
  await reviews.updateOne(
    { orderId, sellerId },
    { $setOnInsert: { ...rv, orderId, reviewerId: `seed-reviewer-${i + 1}`, sellerId, listingId: null, createdAt: daysAgo(10 - i * 3) } },
    { upsert: true }
  );
}
const reviewTotal = await reviews.countDocuments({ sellerId });
console.log(`seeded listings: ${created} new (${PRODUCTS.length} total), seller reviews: ${reviewTotal}`);
await client.close();
