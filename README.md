# BLIND ASSIST — AI-Powered Visual Assistance Platform

**BLIND ASSIST** is an accessibility-focused web application built with React, Vite, Three.js, GSAP, TensorFlow.js (COCO-SSD), Web Speech API, and Firebase (Authentication & Cloud Firestore). It helps blind and low-vision users understand nearby surroundings through real-time on-device object detection, directional awareness (left / ahead / right), rough visual closeness estimates, and voice guidance.

> **Important Safety Notice:** Blind Assist is an experimental accessibility prototype. It may miss objects or provide inaccurate descriptions. It does not replace a white cane, guide dog, or professional mobility assistance. Always use established mobility aids and remain aware of your surroundings.

## Privacy & Security

- Camera frames are processed strictly inside your browser using TensorFlow.js.
- Video streams and snapshots are **never** uploaded or stored in Firebase or any external server.
- Cloud Firestore collections are protected by `firestore.rules` so signed-in users with verified email addresses can only read and write their own profile, settings, and activity documents.
- Review `firestore.rules` carefully and tighten any additional constraints before sharing your project broadly.

## Setup & Usage

### 1. Firebase Backend
This app is connected to Firebase Authentication and a named Cloud Firestore database defined in `firebase-applet-config.json`:
- **Google Sign-In** works out of the box via popup authentication.
- **Email/Password Sign-In** is supported in the UI; to activate it, open **Firebase Console → Authentication → Sign-in method** and enable **Email/Password**. Email accounts must verify their email address before syncing preferences or activity logs to Firestore.
- **Firestore Security Rules** live in `firestore.rules` with schema docs in `firebase-blueprint.json`.

### 2. Run locally
```bash
npm install
npm run dev
```
Open `http://localhost:3000`.

### 3. Test authentication
1. Visit `#/signup` or `#/login` and click **Continue with Google** (works immediately).
2. If you enabled Email/Password in Firebase Console, test account creation, email verification, session persistence across refresh, password reset at `#/forgot-password`, and `#/dashboard` / `#/settings` cloud sync.

### 4. Test camera access
Open `#/assistance` on HTTPS or `localhost`, click **Start Assistance**, and grant browser camera permission. Mobile devices default to the environment-facing (rear) camera and can toggle front/rear view.

### 5. Test AI object detection & voice guidance
Point your camera at common objects (person, chair, bottle, cup, laptop, phone, backpack). Bounding boxes, confidence percentages, direction zones (left / ahead / right), rough closeness estimates, and Web Speech API voice announcements activate automatically with a cooldown to prevent repetition.

### 6. Deploy to GitHub Pages
1. Push this repository to GitHub (`main` branch).
2. In **Repository Settings → Pages**, set **Source** to **GitHub Actions**.
3. In **Firebase Console → Authentication → Settings → Authorized domains**, add `<your-username>.github.io`.
4. Run the **Deploy BLIND ASSIST to GitHub Pages** workflow in `.github/workflows/deploy.yml`. GitHub Pages serves over HTTPS, which is required for camera access on mobile and desktop browsers.

## Unit Tests
```bash
npx --yes tsx --test src/utils/spatial.test.ts src/utils/speechQueue.test.ts src/utils/validation.test.ts
```
