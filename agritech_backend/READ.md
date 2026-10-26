<h1>AgriTech Backend</h1>

<p>
The backend is built using Django and Django REST Framework. It handles
the project APIs, database operations, authentication, sensor data,
disease predictions, risk scores and treatment recommendations.
</p>

<h2>Project Structure</h2>

<pre>
agritech_backend/
│
├── agritech_backend/
│   ├── settings.py
│   └── urls.py
│
├── api/
│   ├── models.py
│   ├── serializers.py
│   ├── views.py
│   ├── urls.py
│   ├── admin.py
│   └── migrations/
│
├── disease_images/
└── manage.py
</pre>

<h3>Important Files</h3>

<ul>
  <li>
    <strong>models.py</strong> – Defines the database tables such as
    Farm, SensorNode, SensorReading, DiseasePrediction, RiskScore and
    TreatmentRecommendation.
  </li>
  <li>
    <strong>serializers.py</strong> – Converts model data into JSON and
    handles incoming API data.
  </li>
  <li>
    <strong>views.py</strong> – Contains the API logic and handles
    requests and responses.
  </li>
  <li>
    <strong>urls.py</strong> – Defines the API routes.
  </li>
  <li>
    <strong>settings.py</strong> – Contains Django, database, CORS and
    REST API configuration.
  </li>
  <li>
    <strong>migrations/</strong> – Contains database migration files.
  </li>
</ul>

<h2>API Endpoints</h2>

<h3>Authentication</h3>

<pre>
POST /api/token/
POST /api/token/refresh/
</pre>

<p>
JWT tokens are used for authentication. Protected APIs require an
access token in the request header.
</p>

<pre>
Authorization: Bearer &lt;access_token&gt;
</pre>

<h3>Farm & Sensor APIs</h3>

<pre>
/api/farms/
/api/sensors/
/api/readings/
</pre>

<p>
These APIs are used to create and manage farms, sensor nodes and
sensor readings.
</p>

<h3>Disease Prediction</h3>

<pre>
POST /api/predict/
POST /api/ai/disease-prediction/
</pre>

<p>
The existing on-device ONNX model remains available offline. The online AI
endpoint accepts up to three JPEG data URLs and returns a validated
probability vector for the configured rice classes. It is authenticated and
rate-limited. The frontend sends photos only after the farmer opts in.
</p>

<h3>Farmer Guidance</h3>

<pre>
POST /api/ai/farmer-guidance/
</pre>

<p>
Accepts up to 30 recent sensor readings and one of the supported language
codes (en, hi, pa, bn, ta), then returns a short localized suggestion and up
to three actions. Sensor history is sent only after the farmer opts in; the
existing local guide remains available without internet.
</p>

<p>
Both online AI endpoints require a Google AI key configured as
<code>GOOGLE_AI_API_KEY</code> in the backend host's secret manager. Set
<code>GOOGLE_AI_MODEL</code> to select the provider model. Never put this key
in a frontend <code>VITE_*</code> variable. Without a key, the endpoints
return service unavailable and the app uses its offline experience.
</p>

<h3>Risk Score</h3>

<pre>
/api/risk-scores/
</pre>

<p>
Provides stored risk-score records.
</p>

<p>
For a specific farm and disease:
</p>

<pre>
GET /api/risk-score/&lt;farm_id&gt;/&lt;disease&gt;/
</pre>

<p>
This endpoint returns the latest available risk score for the given
farm and disease.
</p>

<h3>Treatment Recommendations</h3>

<pre>
/api/treatments/
</pre>

<p>
Provides treatment recommendation data stored in the database.
</p>

<h3>Disease Prediction Records</h3>

<pre>
/api/predictions/
</pre>

<p>
Used to access stored disease prediction records.
</p>

<h2>How to Run</h2>

<p>Open the backend folder:</p>

<pre>
cd agritech_backend
</pre>

<p>Apply migrations:</p>

<pre>
python manage.py migrate
</pre>

<p>Start the server:</p>

<pre>
python manage.py runserver
</pre>

<p>The API will be available at:</p>

<pre>
http://127.0.0.1:8000/
</pre>

<h2>Current Status</h2>

<ul>
  <li>✅ Django and DRF setup</li>
  <li>✅ Database models and serializers</li>
  <li>✅ Farm, Sensor and Reading APIs</li>
  <li>✅ JWT authentication</li>
  <li>✅ Risk Score APIs</li>
  <li>✅ Opt-in Google AI inference and farm-history guidance endpoints</li>
  <li>✅ On-device ONNX and local guide remain available offline</li>
  <li>⏳ Risk calculation module integration</li>
  <li>⏳ API documentation and staging deployment</li>
</ul>
