# CropGuard

<div align="center">
  <img src="docs/icons/leaf.svg" width="64" height="64" alt="CropGuard Logo" />
  <h1>CropGuard: Circular Agritech & Edge AI Plant Protection</h1>
  <p><strong>Offline-First Progressive Web App for Rice Crop Biosecurity, Edge Vision Diagnosis, and Farm Cycle Residue Valorization</strong></p>
</div>

---

## Overview

CropGuard is an offline-first progressive web application (PWA) built to empower rice farmers across India and global rice-producing regions. It unifies predictive disease biosecurity, on-device edge computer vision, natural low-input crop remedies, and circular crop residue accounting into a single continuous workflow.

Rather than treating plant pathology in isolation, CropGuard operates on a **Farm Cycle**. It monitors microclimate disease risk before pathogens spread, diagnoses leaf diseases directly on low-spec smartphones without requiring internet connectivity, provides chemical-free biological treatments, and calculates the conversion of post-harvest crop stubble into organic compost, surface mulch, and biochar to eliminate stubble burning and restore soil fertility.

---

## System Architecture

CropGuard is engineered with a split-architecture design: an offline-capable edge frontend coupled with a lightweight, secure Django REST API backend.

```
+-----------------------------------------------------------------------------------+
|                                 CLIENT LAYER                                      |
|                                                                                   |
|  +-----------------------+  +-----------------------+  +-----------------------+  |
|  |     React 18 PWA      |  |  ONNX Runtime Web     |  |   Dexie / IndexedDB   |  |
|  |  (Vite + React Router)|  |  (WASM + SIMD Engine) |  |  (Offline Data Store) |  |
|  +-----------+-----------+  +-----------+-----------+  +-----------+-----------+  |
|              |                          |                          |              |
|              v                          v                          v              |
|  +-----------------------------------------------------------------------------+  |
|  |                   7-Step Farm Cycle Orchestrator                            |  |
|  |   1.DETECT  ->  2.PREDICT  ->  3.PREVENT  ->  4.OPTIMIZE  ->  5.RECOVER ...  |  |
|  +-------------------------------------+---------------------------------------+  |
+----------------------------------------|------------------------------------------+
                                         | HTTP / REST (Vite Proxy: /api)
                                         v
+-----------------------------------------------------------------------------------+
|                                 SERVER LAYER                                      |
|                                                                                   |
|  +-----------------------------------------------------------------------------+  |
|  |                     Django 5.x REST Framework Backend                       |  |
|  |  +-----------------------+  +---------------------+  +-------------------+  |  |
|  |  | OTP Authentication    |  | Telemetry & Weather |  | Residue Database  |  |  |
|  |  +-----------------------+  +---------------------+  +-------------------+  |  |
|  +-------------------------------------+---------------------------------------+  |
|                                        |                                          |
|                                        v                                          |
|  +-----------------------------------------------------------------------------+  |
|  |                     Google Gemini 2.5 Flash Cloud AI Engine                 |  |
|  |       (Language-Locked Native Script Guidance: HI, PA, BN, TA, EN)          |  |
|  +-----------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------------+
```

---

## The 7-Step Farm Cycle

CropGuard structures farming operations into seven sequential, circular stages:

| Stage | Name | Key Function | Core Technologies |
|:---:|:---|:---|:---|
| <img src="docs/icons/detect.svg" width="20" height="20" alt="Detect" /> | **1. DETECT** | Hardware IoT sensor telemetry & weather risk forecasting | DHT22 / Soil Moisture Telemetry, Open-Meteo API |
| <img src="docs/icons/predict.svg" width="20" height="20" alt="Predict" /> | **2. PREDICT** | Edge AI leaf image disease diagnosis | EfficientNet-B0 ONNX, WebAssembly, Multi-photo average |
| <img src="docs/icons/prevent.svg" width="20" height="20" alt="Prevent" /> | **3. PREVENT** | Farm biosecurity guides & AI farmer guidance | Native Markdown Guides, Gemini 2.5 Flash, Web Speech TTS |
| <img src="docs/icons/optimize.svg" width="20" height="20" alt="Optimize" /> | **4. OPTIMIZE** | Low-cost natural and biological crop remedies | Bio-control recipes, Knapsack sprayer dosage calibration |
| <img src="docs/icons/recover.svg" width="20" height="20" alt="Recover" /> | **5. RECOVER** | Paddy straw and crop residue yield estimation | Residue-to-Product Ratio (RPR) biomass engine |
| <img src="docs/icons/reuse.svg" width="20" height="20" alt="Reuse" /> | **6. REUSE** | Composting, mulching, and biochar carbon sequestration | Pusa Decomposer modeling, CORC carbon credit accounting |
| <img src="docs/icons/measure.svg" width="20" height="20" alt="Measure" /> | **7. MEASURE** | Nutrient carryover credits & FCI scoring | N-P-K fertilizer substitution ledger, FCI metric |

---

### Step 1: Detect (Microclimate Telemetry & Risk Scoring)
- **Path**: `/risk`
- **Component**: [`src/pages/RiskScore.jsx`](./src/pages/RiskScore.jsx)
- **Engine**: [`src/services/risk/weatherService.js`](./src/services/risk/weatherService.js), [`src/services/risk/sensorService.js`](./src/services/risk/sensorService.js)
- **Capabilities**:
  - Connects to hardware field sensor telemetry (ambient temperature, relative humidity, soil moisture).
  - Fetches hyper-local meteorological forecasts via Open-Meteo using GPS coordinates or manual location input.
  - Computes pathogen incubation probability for major rice diseases based on leaf wetness duration (LWD) and vapor pressure deficit (VPD).
  - Displays risk levels: **Low (Safe)**, **Moderate (Warning)**, or **High (Action Required)**.
  - Supports offline cached risk states with hardware test-bed simulation (`HardwareDeploymentModal.jsx`).

---

### Step 2: Predict (Edge Computer Vision & Disease Diagnosis)
- **Path**: `/scan`
- **Component**: [`src/pages/Camera.jsx`](./src/pages/Camera.jsx), [`src/pages/Result.jsx`](./src/pages/Result.jsx)
- **Model**: [`efficient_net_model/model_config.json`](./efficient_net_model/model_config.json)
- **Engine**: ONNX Runtime Web via WebAssembly SIMD (`ort-wasm-simd-threaded.jsep`)
- **Capabilities**:
  - Performs 100% on-device image inference inside the browser. No images are uploaded to external servers for edge classification.
  - Multi-image averaging: allows capturing up to 3 leaf photographs to minimize lighting artifacts and false positives.
  - Classifies 8 distinct rice crop conditions:
    1. **Bacterial Leaf Blight** (*Xanthomonas oryzae pv. oryzae*)
    2. **Brown Spot** (*Bipolaris oryzae*)
    3. **Leaf Blast** (*Magnaporthe oryzae*)
    4. **Leaf Scald** (*Microdochium oryzae*)
    5. **Rice Hispa** (*Dicladispa armigera*)
    6. **Sheath Blight** (*Rhizoctonia solani*)
    7. **Rice Tungro Disease** (Rice Tungro Bacilliform & Spherical Viruses)
    8. **Healthy Rice Leaf**
  - Dev AI Mode toggle enables testing edge results against hybrid cloud AI guidance.
  - IndexedDB storage logs recent scans with instant review and batch deletion capabilities.

---

### Step 3: Prevent (Hygiene Protocols & Native AI Guidance)
- **Path**: `/prevent`
- **Component**: [`src/pages/Prevention.jsx`](./src/pages/Prevention.jsx)
- **Engine**: [`src/services/diseaseGuide.js`](./src/services/diseaseGuide.js), [`agritech_backend/api/ai_services.py`](./agritech_backend/api/ai_services.py)
- **Capabilities**:
  - Full-text disease prevention handbooks bundled locally in Markdown across 5 regional languages.
  - Covers seed treatment (Trichoderma / Pseudomonas bio-priming), alternate wetting and drying (AWD) water management, bund sanitation, and canopy spacing.
  - Online AI Guidance powered by Gemini 2.5 Flash delivers localized action items formatted exclusively in the user's selected script (Devanagari, Gurmukhi, Bengali, Tamil, English).
  - Voice Guidance module ([`src/services/voiceGuidance.js`](./src/services/voiceGuidance.js)) provides hands-free text-to-speech audio for field accessibility.

---

### Step 4: Optimize (Low-Input Biological Remedies)
- **Path**: `/result`
- **Component**: [`src/pages/Result.jsx`](./src/pages/Result.jsx)
- **Engine**: [`src/services/riceRemedies.js`](./src/services/riceRemedies.js)
- **Capabilities**:
  - Replaces hazardous chemical pesticides with sustainable biological alternatives.
  - Features field-tested bio-control solutions:
    - *Pseudomonas fluorescens* (0.2% foliar spray, 10 g/L).
    - *Trichoderma harzianum* / *viride* bio-fungicide formulations.
    - 5% Neem Seed Kernel Extract (NSKE) and azadirachtin-based pest repellents.
    - Fermented sour buttermilk spray (50 ml/L) for fungal suppression.
  - Provides step-by-step knapsack sprayer calibration and application timing guidelines.

---

### Step 5: Recover (Residue Biomass & Stubble Wealth)
- **Path**: `/recover`
- **Component**: [`src/pages/Recover.jsx`](./src/pages/Recover.jsx)
- **Engine**: [`src/services/residueCalculator.js`](./src/services/residueCalculator.js)
- **Capabilities**:
  - Computes total collectible straw biomass using certified Residue-to-Product Ratio (RPR) constants:
    - Paddy Straw RPR: `1.30` (moisture baseline: 14%, collectible fraction: 80%).
    - Rice Husk RPR: `0.20`.
    - Wheat Straw RPR: `1.25`.
  - Supports dual calculation modes: **Direct Biomass Tonnage** or **Farm Paddy Acreage**.
  - Quantifies avoided open-field stubble burning and direct atmospheric particulate prevention (PM2.5 / PM10).

---

### Step 6: Reuse (Composting, Mulching & Biochar)
- **Path**: `/reuse`
- **Component**: [`src/pages/Recover.jsx`](./src/pages/Recover.jsx)
- **Engine**: [`src/services/residueCalculator.js`](./src/services/residueCalculator.js)
- **Capabilities**:
  - Models 3 zero-burn biomass diversion streams:
    1. **Accelerated In-Situ / Ex-Situ Composting**: Uses Pusa Decomposer microbial cocktails; tracks 55°C thermophilic temperature cycles to neutralize fungal sclerotia and weed seeds.
    2. **Surface Mulching**: Evaluates soil moisture conservation, 15% to 20% irrigation reduction, and weed suppression. Prohibits mulching for infected straw batches to stop pathogen transmission.
    3. **Pyrolytic Biochar**: Calculates durable biochar yields (30% to 35% conversion) with 100-year recalcitrant carbon permanence, eligible for voluntary carbon market (VCM) CORC credits.

---

### Step 7: Measure (Nutrient Carryover & Farm Circularity Index)
- **Path**: `/measure`
- **Component**: [`src/pages/Recover.jsx`](./src/pages/Recover.jsx)
- **Engine**: [`src/services/residueCalculator.js`](./src/services/residueCalculator.js), [`src/db/indexedDB.js`](./src/db/indexedDB.js)
- **Capabilities**:
  - Computes macro-nutrient carryover returned to the soil:
    - **Nitrogen (N)**: 6.5 kg per ton dry matter.
    - **Phosphate (P2O5)**: 2.1 kg per ton dry matter.
    - **Potash (K2O)**: 17.5 kg per ton dry matter.
  - Translates recovered nutrients into commercial fertilizer bag equivalents:
    - Urea (46% N) bags saved.
    - Diammonium Phosphate (18-46-0 DAP) bags saved.
    - Muriate of Potash (60% K2O MOP) bags saved.
  - Calculates the overall **Farm Circularity Index (FCI)** score (0 to 100) and stores historical credits in an IndexedDB nutrient ledger.

---

## Internationalization (i18n) & Accessibility

CropGuard supports 5 languages with complete translation parity across all pages, modals, dynamic remedies, circularity stages, and AI generation prompts:

| Language | Code | Native Name | Script | Translation Parity |
|:---|:---:|:---|:---|:---:|
| **English** | `en` | English | Latin | 100% |
| **Hindi** | `hi` | हिन्दी | Devanagari | 100% |
| **Punjabi** | `pa` | ਪੰਜਾਬੀ | Gurmukhi | 100% |
| **Bengali** | `bn` | বাংলা | Bengali | 100% |
| **Tamil** | `ta` | தமிழ் | Tamil | 100% |

- **Storage**: The chosen locale is persisted in IndexedDB and restored upon page reload.
- **Normalization**: Locale strings (`hi-IN`, `pa-IN`, etc.) are automatically normalized to base codes (`hi`, `pa`) for markdown guide fetching and browser speech synthesis.
- **Automated Verification**: `npm test` runs exhaustive assertions on every JSX `t(...)` call across all files to guarantee 0 missing keys.

---

## Authentication & Security

- **Path**: `/login`, `/onboarding`
- **Component**: [`src/pages/Login.jsx`](./src/pages/Login.jsx), [`src/pages/Onboarding.jsx`](./src/pages/Onboarding.jsx)
- **Backend Service**: [`agritech_backend/api/auth_views.py`](./agritech_backend/api/auth_views.py)
- **Features**:
  - Secure phone number authentication with SMS / One-Time-Password (OTP) verification.
  - Local session tokens managed via IndexedDB.
  - Instant onboarding tour introducing farmers to the 7-stage agricultural loop with audio voice prompts.

---

## Repository Structure

```
CropGuard/
├── agritech_backend/                     # Django REST Framework Backend
│   ├── agritech_backend/                 # Project configuration
│   │   ├── settings.py                   # App settings (CORS, DB, JWT, Gemini)
│   │   ├── urls.py                       # Root routing
│   │   └── wsgi.py                       # WSGI entry point
│   ├── api/                              # Core API Application
│   │   ├── ai_services.py                # Gemini 2.5 Flash prompt engine & language lock
│   │   ├── auth_views.py                 # OTP phone authentication endpoints
│   │   ├── models.py                     # Farm, Sensor, and Residue models
│   │   ├── serializers.py                # DRF data serializers
│   │   ├── tests.py                      # 15 backend automated unit tests
│   │   ├── urls.py                       # API route registry
│   │   └── views.py                      # Telemetry, risk, and calculation controllers
│   ├── manage.py                         # Django management CLI
│   └── requirements.txt                  # Python dependencies
│
├── disease_prevention_and_best_practises/# Multilingual Rice Protection Guides
│   ├── rice-disease-guide-en.md          # English disease reference
│   ├── rice-disease-guide-hi.md          # Hindi disease reference
│   ├── rice-disease-guide-pa.md          # Punjabi disease reference
│   ├── rice-disease-guide-bn.md          # Bengali disease reference
│   └── rice-disease-guide-ta.md          # Tamil disease reference
│
├── docs/                                 # Architectural Documentation & Assets
│   ├── icons/                            # Clean SVG icons (leaf, detect, predict, etc.)
│   ├── crop_residue_calculator_research.md# Biomass RPR mathematical proofs
│   └── FEATURE_MAP.md                    # Core system capability specifications
│
├── efficient_net_model/                  # Edge Computer Vision Artifacts
│   └── model_config.json                 # Label registry & preprocessing parameters
│
├── public/                               # PWA Public Assets
│   ├── onboarding_protect.jpg            # Onboarding tour media
│   └── onboarding_scan.jpg               # Scanning visual guide
│
├── src/                                  # React 18 Frontend Application
│   ├── components/                       # Shared UI Components
│   │   ├── BrandLogo.jsx                 # Vector brand emblem
│   │   ├── HardwareDeploymentModal.jsx   # IoT field telemetry setup modal
│   │   └── Icon.jsx                      # SVG icon rendering library
│   ├── db/                               # Client-Side Storage
│   │   └── indexedDB.js                  # Dexie IndexedDB schemas & queries
│   ├── pages/                            # Application Views
│   │   ├── Camera.jsx                    # Leaf capture & on-device ONNX vision
│   │   ├── Home.jsx                      # Farm overview & 7-stage circularity wheel
│   │   ├── Login.jsx                     # OTP telephone authentication
│   │   ├── Onboarding.jsx                # First-time visual walk-through
│   │   ├── Prevention.jsx                # Biosecurity guide & Gemini AI advice
│   │   ├── Recover.jsx                   # Residue tonnage, reuse & nutrient ledger
│   │   ├── Result.jsx                    # Disease diagnosis & biological remedies
│   │   ├── RiskScore.jsx                 # Sensor telemetry & weather risk
│   │   └── Settings.jsx                  # App preferences & presentation mode
│   ├── services/                         # Business & Client Logic
│   │   ├── diseaseGuide.js               # Markdown parser & locale guide loader
│   │   ├── presentationData.js           # Demo datasets for field presentations
│   │   ├── residueCalculator.js          # RPR biomass & nutrient carryover logic
│   │   ├── riceRemedies.js               # Bio-control recipes & spray rates
│   │   ├── voiceGuidance.js              # Web Speech TTS voice synthesis
│   │   └── risk/                         # Telemetry & Microclimate engines
│   │       ├── sensorService.js          # Hardware sensor parsing
│   │       └── weatherService.js         # Open-Meteo weather API client
│   ├── App.jsx                           # Root router & navigation shell
│   ├── i18n.js                           # 5-language translation catalog
│   ├── i18n.test.js                      # Automated i18n parity test suite
│   ├── index.css                         # Custom responsive design system
│   └── main.jsx                          # React DOM entry point
│
├── package.json                          # Frontend dependencies & scripts
├── vite.config.js                        # Vite PWA build configuration
└── README.md                             # Project manual
```

---

## Local Setup & Installation

### Prerequisites
- **Node.js**: `v18.0.0` or higher
- **Python**: `v3.11` or higher
- **Package Managers**: `npm` and `pip`

---

### 1. Frontend Setup

From the repository root:

```bash
# Install frontend dependencies
npm install

# Start the Vite development server
npm run dev
```

The application will start at: `http://localhost:5173/`

To create a production build with service worker precaching:

```bash
npm run build
```

---

### 2. Backend Setup

Open a separate terminal window from the repository root:

```bash
# Navigate to backend directory
cd agritech_backend

# Create and activate Python virtual environment
python -m venv .venv

# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

# Install backend dependencies
pip install -r requirements.txt

# Run database migrations
python manage.py migrate

# Start the Django development server
python manage.py runserver
```

The backend API will run at: `http://127.0.0.1:8000/`  
Vite automatically proxies `/api` calls to this server during development.

---

### 3. Environment Variables

Create a `.env` file in `agritech_backend/` for cloud AI capabilities:

```ini
# agritech_backend/.env
SECRET_KEY=your_secure_django_secret_key
DEBUG=True
USE_SQLITE=1
GEMINI_API_KEY=your_gemini_api_key_here
```

> **Note**: If `GEMINI_API_KEY` is not provided, the backend gracefully falls back to deterministic, curated biological recommendations for all rice diseases in the active user language.

---

## Automated Test & Quality Suite

CropGuard includes comprehensive test suites across both the frontend and backend.

### Frontend Test Suite
Validates translation parity across all 5 languages, asserts that every JSX `t(...)` call maps to a valid translation key, verifies ONNX model label coverage, and tests Markdown guide structure:

```bash
npm test
```

### Backend Test Suite
Runs Django automated tests for OTP authentication, telemetry ingestion, residue calculation engines, and Gemini AI language-locking:

```bash
cd agritech_backend
python manage.py test
```

---

## Edge Model Specifications

- **Architecture**: EfficientNet-B0 (Foliar Rice Pathology variant)
- **Format**: ONNX (Open Neural Network Exchange), Quantized WebAssembly build
- **Input Dimensions**: `1 x 3 x 224 x 224` (RGB normalized with standard ImageNet mean and std dev)
- **Inference Runtime**: WebAssembly with SIMD and WebWorker multithreading
- **Latency**: ~85ms to 140ms on modern smartphones; ~210ms on low-tier budget hardware
- **Data Privacy**: Complete on-device inference ensures leaf photos remain private and functional without active mobile data or cellular towers.

---

## License

This project is licensed under the Apache 2.0 License.
