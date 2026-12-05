# GitHub Push Plan — PackTruth (`PackTruth-Hidden-Inflation-Detector`)

Target Repository: [`https://github.com/Preetham-ng/PackTruth-Hidden-Inflation-Detector.git`](https://github.com/Preetham-ng/PackTruth-Hidden-Inflation-Detector.git)

---

## 1. Pre-Push Checklist

Before pushing, confirm the workspace is clean, tested, and safe to publish:

- [ ] **No secrets staged**: `.gitignore` ignores `.env*` while keeping `.env.example`. Never commit `GEMINI_API_KEY` or any `.env` file.
- [ ] **All 4 CSV datasets included**: Verify these files exist in `public/data/` and are not ignored:
  - `public/data/dataset.csv` (240 rows)
  - `public/data/packtruth_test_messy.csv` (293 rows)
  - `public/data/packtruth_test_dataset.csv` (720 rows)
  - `public/data/packtruth_master_analytics-v3.csv` (7,680 rows)
- [ ] **Build and type-check pass locally**:
  ```bash
  npm install
  npm run lint
  npm run build
  ```
- [ ] **Repository visibility**: Decide whether `Preetham-ng/PackTruth-Hidden-Inflation-Detector` should be **Public** or **Private** on GitHub.

---

## 2. Option A — Push Directly from AI Studio (Fastest)

If your AI Studio interface provides a **Save to GitHub / Export to GitHub** button:

1. Click the **GitHub / Export** menu in the top bar of AI Studio.
2. Sign in to your GitHub account (`Preetham-ng`).
3. Select the repository **`PackTruth-Hidden-Inflation-Detector`** (or create/link it) and branch **`main`**.
4. Confirm the commit and push.

---

## 3. Option B — Push from Your Computer via Git CLI

### Step 1: Download the Project
Download/export the workspace files from AI Studio and extract them into a local folder, then open a terminal inside that folder.

### Step 2: Confirm Ignored & Included Files
Make sure `node_modules/` and `dist/` are excluded while `public/data/*.csv`, `server.ts`, `src/`, and `README.md` are present:

```bash
ls -la public/data
cat .gitignore
```

### Step 3: Initialize Git & Connect the Remote
```bash
git init
git branch -M main
git remote add origin https://github.com/Preetham-ng/PackTruth-Hidden-Inflation-Detector.git
```

> If `origin` already exists, update it with:
> `git remote set-url origin https://github.com/Preetham-ng/PackTruth-Hidden-Inflation-Detector.git`

### Step 4: Review Files to Be Committed
Verify no `.env` or temporary files appear in the list:

```bash
git status
```

### Step 5: Stage, Commit & Push
```bash
git add .
git commit -m "feat: PackTruth Hidden Inflation Detector with AI assistant and CSV datasets"
git push -u origin main
```

### Step 6: If the GitHub Repo Already Has Initial Commits (e.g., an older README)
If `git push -u origin main` says `! [rejected] ... fetch first`, choose one of these:

- **Merge remote history first (recommended if you want to keep existing commits):**
  ```bash
  git pull origin main --allow-unrelated-histories
  git push -u origin main
  ```
- **Overwrite an empty/placeholder template repo cleanly:**
  ```bash
  git push -u origin main --force-with-lease
  ```

---

## 4. Post-Push Verification on GitHub

Open `https://github.com/Preetham-ng/PackTruth-Hidden-Inflation-Detector` in your browser and verify:

1. `README.md` renders cleanly on the repository home page.
2. `public/data/` shows all **4 CSV files**.
3. `server.ts`, `src/components/AiAssistant.tsx`, `src/engine/assistantContext.ts`, and `package.json` are present.
4. No `.env` file, `node_modules/`, or `dist/` build artifacts were uploaded.
5. *(Optional)* Remove `plan.md` before final submission if you do not want this checklist in the public repo (`git rm plan.md && git commit -m "chore: remove push plan" && git push`).
