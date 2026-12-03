# CropGuard feature map

## Product at a glance

CropGuard is an offline-capable farm decision-support prototype. Its most
distinctive angle is connecting crop-health workflows with crop-residue
recovery, rather than stopping at a disease result.

```mermaid
flowchart TD
  Farmer[Farmer]
  Farmer --> App[React PWA]
  App --> Scan[Capture or select leaf photos]
  Scan --> Quality[Resize, preview, and image-quality checks]
  Quality --> Inference[On-device ONNX inference]
  Inference --> Result[Saved result, confidence, and feedback]
  Result --> Remedy[Risk-aware rice remedy guidance]

  App --> Weather[Open-Meteo forecast and history]
  App --> Sensors[Hardware sensor over Web Bluetooth]
  Weather --> Fusion[Weather and sensor feature fusion]
  Sensors --> Local[IndexedDB]
  Fusion --> Risk[Local multi-disease risk engine]
  Risk --> Dashboard[Risk bands, factors, confidence, and provenance]
  Risk --> Local

  App --> Guides[Localized disease-prevention library]
  App --> Recovery[Residue recovery calculator]
  Streams --> Ledger[Residue log and nutrient-credit ledger]
  Recovery --> Streams[Compost, mulch, or biochar estimates]
  Ledger --> Circularity[Circularity metrics and next-cycle nutrient planner]
  Ledger -. optional API request .-> Backend[Django REST API]
  App -. online account and API features .-> Backend
```

## Feature inventory

| Area | What is present in the repository | Data and connectivity |
|---|---|---|
| Farmer app | React single-page app with home, scan, risk, results, prevention, recovery, settings, and login routes | Installable PWA; core local workflows use IndexedDB |
| Image workflow | Camera/gallery input, up to three photos, downscaling, blur warning, model-input preview, progress, and local scan history | ONNX Runtime Web; inference is performed in the browser |
| Risk scoring | Six enabled rice-disease rules, evidence/confidence indicators, missing-input reporting, and risk bands | Local JS engine; fuses saved sensor features with Open-Meteo data or cached weather |
| Field telemetry | Web Bluetooth connection to a CropGuard sensor hardware service; parses and stores nine telemetry fields | Bluetooth permission and supported browser required; saved readings can be scored later |
| Guidance | Rice disease-prevention guides in English, Hindi, Punjabi, Bengali, and Tamil; result remedies are risk-tiered where mapped | Guides are bundled locally and remain available offline |
| Residue recovery | Crop/area/yield inputs; biomass estimates; compost, mulch, and biochar pathways; optional advanced assumptions | Calculator runs locally; can make an optional API calculation request |
| Circularity | Locally saved residue batches, nutrient credits, next-cycle input planning, and a farm circularity dashboard | IndexedDB-backed; history is device-local |
| Backend | Django/DRF data models and APIs for farms, sensors, readings, predictions, risk records, treatment records, and residue calculations | API calls require connectivity; OTP login requires an enabled SMS provider |
| Localization and access | English, Hindi, Punjabi, Bengali, and Tamil interface resources; optional voice readout on the home risk summary | Language and preferences are saved locally |

## Project USPs

1. **Offline-by-design workflows:** scans, risk calculations, guides, and residue
   planning can use local browser capabilities and stored data, which suits
   intermittent-connectivity settings.
2. **Private, on-device image processing:** the scan path runs inference in the
   browser rather than requiring a leaf photo upload for classification.
3. **Sensor-plus-weather risk context:** field telemetry and forecast/history
   can be fused, with per-feature provenance and missing-input confidence
   exposed instead of only displaying a bare score.
4. **Regional accessibility:** the app pairs five interface locales with
   corresponding rice prevention guides, plus optional spoken risk summaries.
5. **A wider farm-economy loop:** residue estimates connect practical reuse
   options to nutrient credits, seasonal planning, and circularity indicators.

## Critique and priorities

The notes below deliberately exclude the pending model upload, as requested.
They concern integration, usability, evidence, and product completeness.

### High priority

- **Offline records are queued, but a complete sync flow is not wired through
  the frontend.** IndexedDB has pending/synced status helpers and Settings can
  show pending scans, but there is no application path that uploads and retries
  those queued scans or reconciles local residue/sensor records. This makes
  cross-device continuity and the backend's role unclear.
- **Risk has two incompatible sources of truth.** The farmer-facing risk page
  calculates rice risks with the browser-side engine, while the Django risk
  endpoint calls `crop_risk_engine`. A client may therefore see different
  outputs depending on which surface it uses; standardize the domain rules and
  response contract or clearly designate one engine as authoritative.
- **Disease coverage is inconsistent across risk, guides, and remedies.** The
  enabled risk rules include bacterial leaf streak and downy mildew, while the
  bundled guide set and remedy mapping cover a different disease set (including
  tungro and Hispa). Align these catalogs and make unsupported mappings explicit
  so a risk result reliably leads to relevant guidance.
- **OTP sign-in is not ready without deployment configuration.** The provider
  defaults to `disabled`, and the request endpoint returns HTTP 503 until an
  SMS provider adapter/configuration is available. The login route should be
  described as deployment-dependent, or a working provider and end-to-end
  onboarding path should be supplied before the app is presented as account
  ready.

### Medium priority

- **Risk thresholds and residue estimates need a visible evidence/validation
  story.** The risk configuration documents several assumptions and sources
  that still need verification. The scoring UI should make the preliminary,
  weather-based nature of scores prominent, and field pilots should measure
  calibration and false alarms by region/season. Residue economics, nutrient
  credits, and climate benefits should likewise be labeled as estimates tied to
  their input assumptions.
- **Localization is not complete at the interaction level.** Locale resources
  and localized guides exist, but operational status, sensor labels, risk
  details, and parts of the recovery ledger still render literal English. The
  translation test checks resource keys and translation calls, so it does not
  catch every hard-coded string.
- **Automated tests are concentrated in a few areas.** The frontend test script
  runs the localization test; backend tests focus on residue calculations and
  their API. The risk/weather/sensor pipeline, scan-to-result path, auth, and
  offline persistence/sync behavior need targeted automated coverage.

## Suggested next steps

1. Choose and document one canonical risk engine and API contract.
2. Define a shared disease catalog linking risk rules, guides, remedies, and
   displayed names.
3. Implement explicit online sync with retry, deduplication, and visible
   per-record status—or remove “sync pending” UX until it exists.
4. Complete OTP deployment wiring and test sign-in from the actual app.
5. Expand tests around risk inputs, sensor parsing, offline transitions, and
   scan/result behavior; add a hard-coded-string check to localization tests.
6. Publish a field-validation protocol and label all modeled estimates with
   their source, assumptions, and uncertainty.
