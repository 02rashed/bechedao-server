// Seeds starter categories only (real DB records, idempotent by name).
// Usage: npm run seed
import dotenv from "dotenv";
import { MongoClient } from "mongodb";

dotenv.config();
const uri = process.env.MONGODB_URI;
if (!uri) throw new Error("MONGODB_URI is missing");

const categories = [
  { name: "Phones & Tablets", description: "Smartphones, feature phones and tablets" },
  { name: "Electronics", description: "TVs, laptops, cameras and gadgets" },
  { name: "Vehicles", description: "Cars, motorbikes and bicycles" },
  { name: "Home & Furniture", description: "Furniture, appliances and home items" },
  { name: "Fashion", description: "Clothing, shoes and accessories" },
  { name: "Books & Learning", description: "Books, courses and study materials" },
  { name: "Gaming", description: "Consoles, games and accessories" },
  { name: "Other", description: "Everything else" },
];

const client = new MongoClient(uri);
await client.connect();
const col = client.db(process.env.MONGODB_DB || "bechedao").collection("categories");
for (const cat of categories) {
  const res = await col.updateOne(
    { name: cat.name },
    { $setOnInsert: { ...cat, image: "", isActive: true, createdAt: new Date(), updatedAt: new Date() } },
    { upsert: true }
  );
  console.log(res.upsertedCount ? `created: ${cat.name}` : `exists:  ${cat.name}`);
}
await client.close();
