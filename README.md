<div align="center">
  <h1 style="color: #ffffff;">⚖️ Prosecutor Now</h1>

  <p style="color: #a3a3a3; font-size: 1.1rem; line-height: 1.6;">
    <strong>Empowering individuals against false allegations, making legal access effortless, and connecting emerging prosecutors.</strong>
  </p>

  <p>
    <a href="https://ptr-prosecutor-now.web.app"><img src="https://img.shields.io/badge/Live_Site-ptr--prosecutor--now.web.app-111111?style=for-the-badge&logo=firebase" alt="Live Site"></a>
    <a href="#why-this-project"><img src="https://img.shields.io/badge/Mission-Public_Support-8B0000?style=for-the-badge&logo=compass" alt="Mission"></a>
    <a href="#design-philosophy"><img src="https://img.shields.io/badge/Design-Flat_Livery-222222?style=for-the-badge&logo=structure" alt="Design"></a>
  </p>
</div>

<br/>

## 🌐 Live Deployment

- **Hosted App:** [https://ptr-prosecutor-now.web.app](https://ptr-prosecutor-now.web.app)
- **Backend & Persistence:** An Express API on **Cloud Functions** with **Cloud Firestore** (`ptr-prosecutor-now`), Firebase Hosting & Analytics. Browsers never access the database directly.

---

## 🛠️ Run Locally

```bash
npm install
npm start        # http://localhost:3000
npm test
```

Local runs use demo data saved in `.local-data.json`. Delete that file to start fresh. Payments use a built-in test checkout where no money moves. To try Razorpay's own checkout instead, create a `.env` file with Razorpay **test** keys:

```
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
```

## 🚀 Deploy

1. Upgrade the Firebase project to the Blaze plan (needed for Cloud Functions).
2. Replace the starter passwords in the live database. Sign in with `gcloud auth application-default login`, then run this for `jd1` and each of `p1` to `p5`:
   ```bash
   GOOGLE_CLOUD_PROJECT=ptr-prosecutor-now USE_FIRESTORE=1 node set-password.js jd1
   ```
3. Set the secrets. `SESSION_SECRET` is any long random text, for example from `openssl rand -hex 32`:
   ```bash
   firebase functions:secrets:set SESSION_SECRET
   firebase functions:secrets:set RAZORPAY_KEY_ID
   firebase functions:secrets:set RAZORPAY_KEY_SECRET
   firebase functions:secrets:set RAZORPAY_WEBHOOK_SECRET
   ```
4. In the Razorpay dashboard, add a webhook for the `order.paid` event pointing to `https://ptr-prosecutor-now.web.app/api/payments/webhook`, using the same webhook secret.
5. Run `firebase deploy`. Deploy everything together: the new database rules block the old version of the site.

Start with Razorpay test keys, make one full payment, then switch to live keys.

---

## 🎯 Why This Project

1. **Support for Bereaved Families:** Helping a helpless woman whose head of the household has passed away and who has no idea whom to meet.
2. **Accessibility for All:** Assisting handicapped individuals who cannot go out to courts or legal offices in person.
3. **Reduced Court Crowding:** Decreasing congestion in public service areas where justice is served.
4. **Empowering Young Prosecutors:** Encouraging young prosecutors who are often overshadowed or dominated by senior lawyers under the name of experience.
5. **Affordable Legal Representation:** Enabling everyone to find a lawyer within their budget through cost filtering and negotiation.
6. **Know Your Rights:** Educating citizens on their fundamental legal rights and boundaries directly on the home page.

---

## ✨ Key Features

- **Single-Page Unified Portal:** All services (*Know Your Rights*, *Track Public Status*, *Secure Descriptions*, *My Filed Cases*, *File New Case*, *Recruit Prosecutor*, and *Admin Dashboard*) open inline beside the navigation rail.
- **Category & Lawyer Color Coding:**
  - **Neem Green** — Domestic Law (Individual) & Family/Civil specialists
  - **White** — Corporate & Business Law
  - **Red** — Criminal Law
- **Case-Matched Lawyers:** Picking a case filters the lawyer list to the matching specialty.
- **Flat Pill Navbar:** Minimises into a floating left-side pill with animated SVG icons, a separate tricolor **Jai Hind** toggle pill, and a standalone logout pill.
- **Animated Scales Loader:** Custom see-saw *Scales of Justice* SVG buffer animation during data fetches, searches, and filters.
- **Responsive Across All Aspect Ratios:** Adapts cleanly to ultra-wide monitors, tablets, mobile portrait, and short landscape screens with hidden scrollbars.

---

## 🎨 Design Philosophy

<div align="center" style="background-color: #000; padding: 20px; border-radius: 16px; border: 1px solid #333;">
  <h3 style="color: #fff; border-bottom: 2px solid #fff; display: inline-block; padding-bottom: 5px;">The Prosecutor's Livery</h3>
  <br/>
  <p style="color: #ddd; max-width: 640px; margin: 0 auto; text-align: left; line-height: 1.7;">
    The user interface draws direct inspiration from an Indian Court Prosecutor's formal attire—featuring a <strong>black backdrop</strong> with flat, solid pill shapes and <strong>filled white buttons</strong>, projecting professionalism, clarity, and trust.
  </p>
</div>

---

<div align="center">
  Built with ❤️ and dedication to accessible justice · <a href="https://tej-rohit-paruchuri.web.app">by PTR</a>
  <br/>
  &copy; 2026 Prosecutor Now
</div>
