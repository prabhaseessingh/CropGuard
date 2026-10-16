# CropGuard

CropGuard is an offline-first progressive web app intended to help rice growers
identify disease risk, inspect symptoms, and find practical prevention and
treatment guidance. Its target regions are rice-growing states in India and
Japan, where local climate, rice varieties, language, and extension advice need
to shape the recommendations.

## Current prototype and important limitations

The repository is a prototype, not a validated rice diagnostic service. The
frontend ONNX model currently classifies four **tomato** leaf conditions
(bacterial spot, early blight, late blight, and Septoria leaf spot); it does not
identify rice diseases. The prevention guides are also tomato guides. The UI
warns about the model mismatch, and scan or treatment results must not be used
to make rice-field or pesticide decisions.

The Python risk engine includes preliminary rice blast and bacterial leaf blight
scoring, but its rules and thresholds still need field validation and review by
local rice experts. Guidance must be confirmed with an agricultural extension
worker and any pesticide must be registered for the crop and used exactly as
its label directs. Model confidence is not proof of a correct diagnosis.

## Languages

The interface is configured for English (`en`), Hindi (`hi`), Punjabi (`pa`),
Bengali (`bn`), and Tamil (`ta`). Locale resources and the language selector
are defined in [`src/i18n.js`](./src/i18n.js); the selected language is stored
locally and restored at startup. Japanese is not yet a supported UI language,
so Japanese localization and locally reviewed rice content are required before
the app is ready for Japan.

## Features and architecture

- **Frontend:** React, React Router, and Vite.
- **Installable PWA:** `vite-plugin-pwa` precaches the built application and
  model files for use after they have been cached on the device.
- **On-device image analysis:** ONNX Runtime Web with WebAssembly. Images are
  processed in the browser; the current model is tomato-specific, as noted
  above.
- **Offline data:** IndexedDB stores preferences, sensor readings, risk scores,
  and scan records. Backend authentication, API requests, and synchronization
  require connectivity.
- **Presentation mode:** The switch in Settings adds removable simulated risk,
  scan-result, residue-calculator, and nutrient-ledger examples so those
  workflows can be demonstrated without replacing saved farm records.
- **Backend:** Django and Django REST Framework provide authentication, farm
  and sensor records, prediction APIs, and residue-recovery features.
- **Risk and recovery logic:** Python modules include preliminary rice risk
  scoring and crop-residue calculations. These estimates are not substitutes
  for agronomic advice or locally validated field measurements.

## Run locally

### Frontend

```powershell
npm install
npm run dev
```

The Vite development server runs at `http://localhost:5173`.

### Backend

From the repository root, create and activate a virtual environment, then
install the backend requirements:

```powershell
cd agritech_backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:USE_SQLITE = "1"
python manage.py migrate
python manage.py runserver
```

The development API runs at `http://127.0.0.1:8000/`. Vite proxies `/api`
requests to this server by default. Production deployments must configure
secrets, database access, allowed hosts, and CORS explicitly.

## Tests and quality checks

Run the Python test suite from the repository root:

```powershell
python -m pytest
```

`pytest.ini` configures Django, discovers the existing API and residue-engine
tests, and configures the test settings to use SQLite instead of the configured
deployment database.

Run the frontend checks from the repository root:

```powershell
npm test
npm run lint
npm run build
```

## Before field use

Replace the tomato model and guides with rice-specific, independently evaluated
materials; expand the supported locales to include Japanese before a Japan
deployment; and validate disease thresholds and all treatment content with
regional agricultural experts. Pilot testing should measure per-disease
precision and recall, false alarms, offline behavior, synchronization, and
farmer comprehension across representative varieties, regions, and seasons.
