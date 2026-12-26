# Bechedaw.com — Server (Express API)

All marketplace business APIs. Better Auth is **never** used here: requests carry Better Auth-issued JWTs, verified with `jose` against the Next.js JWKS endpoint (`createRemoteJWKSet`, created once at module scope; issuer/audience/algorithm `EdDSA` enforced). After verification the current user is loaded from MongoDB for role / sellerStatus / ban checks — JWT claims are never trusted for authorization.

## Run locally
```bash
npm install
cp .env.example .env   # fill real values
npm run seed           # optional: starter categories (idempotent)
npm run dev            # node --watch, http://localhost:5000
npm start
npm test               # syntax checks
```

## Environment variables (names only — see `.env.example`)
`PORT`, `MONGODB_URI`, `MONGODB_DB`, `AUTH_USER_COLLECTION`, `BETTER_AUTH_URL`, `CLIENT_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `IMGBB_API_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `CHATBOT_REQUIRE_AUTH`

## MongoDB
One process-local `MongoClient` with a cached connect promise (`src/db.js`); never closed per request, closed once on graceful shutdown. Database `bechedao`. Collections: Better Auth's `user`/`session`/`account`/`verification`/`jwks` (adapter defaults) plus `categories`, `listings`, `orders`, `payments`, `reviews`, `sellerApplications`, `privateDocuments`, `messages`, `auditLogs`. Indexes are created on startup (unique `payments.transactionId`, unique `reviews.orderId`, lookup indexes for orders/listings/applications).

## API overview (all under `/api`, response `{success, message, data, pagination?}`)
- Users/profile: `GET/PATCH /users/me`
- Seller applications: `POST /seller-applications`, `POST /uploads/document`
- Categories: `GET /categories`; admin `POST/PATCH/DELETE /categories…`
- Listings: `GET /listings` (search, category, price, condition, location, sort, pagination), `GET /listings/featured`, `GET /listings/:id`, `POST /listings` (approved sellers), `GET /listings/seller/mine`, `PATCH/DELETE /listings/:id`
- Wishlist: `GET /wishlist`, `POST/DELETE /wishlist/:listingId`
- Orders: `POST /orders` (atomic reservation, server-side price), `GET /orders/mine|seller`, `PATCH /orders/:id/cancel|status`
- Payments (Stripe): `POST /payments/checkout`, `POST /payments/verify`, `GET /payments/mine`, `POST /payments/webhook` (raw-body, signature-verified, idempotent)
- Reviews: `POST /reviews` (delivered orders only, one per order), `GET /reviews/seller/:sellerId`
- Analytics: `GET /analytics/me` (MongoDB aggregation pipelines, scoped to the caller)
- Uploads: `POST /uploads/image` (ImgBB proxy), `POST /uploads/document` (private, admin-only access)
- AI: `POST /ai/chat` (Gemini grounded in real approved listings; deterministic fallback when the model is unavailable)
- Admin: `/admin/users`, `/admin/seller-applications` (+ `/document`), `/admin/listings` (+ moderate/feature), `/admin/orders`, `/admin/payments`, `/admin/reviews`

## Payments
Stripe Checkout. Express creates the session from the DB order amount, and an order is marked paid only after server-side session retrieval verifies `payment_status`, amount and currency (or a signature-verified webhook). Unique `transactionId` prevents duplicate charges/records.

## Admin setup
There is no admin registration. After a user signs up normally, an existing admin (or a one-time manual MongoDB update on the Better Auth `user` document setting `role: "admin"`) can promote others from Dashboard → All Users → *Make admin*. Field alterations are server-side only; clients cannot set `role`, `sellerStatus`, `isBanned` or payment states.
