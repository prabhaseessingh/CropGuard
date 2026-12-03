import base64
from datetime import datetime, timezone
from io import BytesIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from PIL import Image
from rest_framework.test import APIClient
from rest_framework import status

from .ai_services import RICE_CLASSES, generate_farmer_guidance, predict_rice_disease


class ResidueCalculatorAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def test_get_residue_crops(self):
        response = self.client.get('/api/residue/crops/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('crops', response.data)
        crop_keys = [c['key'] for c in response.data['crops']]
        self.assertIn('rice', crop_keys)
        self.assertIn('wheat', crop_keys)
        self.assertIn('cotton', crop_keys)

    def test_calculate_residue_valid_paddy(self):
        payload = {
            'crop': 'rice',
            'acreage': 5.0,
            'yield_per_area': 2.5,
            'area_unit': 'acres',
            'disease_present': False,
        }
        response = self.client.post('/api/residue/calculate/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.data
        self.assertIn('biomass', data)
        self.assertIn('streams', data)
        self.assertIn('composting', data['streams'])
        self.assertIn('mulching', data['streams'])
        self.assertIn('biochar', data['streams'])
        self.assertIn('aggregate_summary', data)
        self.assertTrue(data['streams']['mulching']['is_suitable'])
        self.assertGreater(data['biomass']['suitable_clean_dry_tonnes'], 0)
        self.assertGreater(data['aggregate_summary']['total_direct_economic_potential_inr'], 0)

    def test_calculate_residue_disease_disqualification(self):
        payload = {
            'crop': 'rice',
            'acreage': 2.0,
            'yield_per_area': 2.5,
            'area_unit': 'acres',
            'disease_present': True,
            'disease_name': 'Bacterial Leaf Blight',
        }
        response = self.client.post('/api/residue/calculate/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.data
        mulch = data['streams']['mulching']
        self.assertFalse(mulch['is_suitable'])
        self.assertIn('inoculum', mulch['prohibition_reason'].lower())

    def test_calculate_residue_invalid_crop(self):
        payload = {
            'crop': 'unknown_crop_xyz',
            'acreage': 5.0,
        }
        response = self.client.post('/api/residue/calculate/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class OnlineAITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        user = get_user_model().objects.create_user(username="ai-test-user", password="test-password")
        self.client.force_authenticate(user=user)

    @override_settings(GOOGLE_AI_API_KEY="")
    def test_disease_inference_reports_unconfigured_provider(self):
        image_buffer = BytesIO()
        Image.new("RGB", (16, 16), color="green").save(image_buffer, format="JPEG")
        image_data = base64.b64encode(image_buffer.getvalue()).decode("ascii")
        response = self.client.post(
            "/api/ai/disease-prediction/",
            {"language": "en", "images": [f"data:image/jpeg;base64,{image_data}"]},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(response.data["code"], "ai_not_configured")

    @override_settings(GOOGLE_AI_API_KEY="")
    def test_farmer_guidance_requires_recent_readings(self):
        response = self.client.post(
            "/api/ai/farmer-guidance/",
            {
                "language": "hi",
                "readings": [
                    {
                        "timestamp": datetime.now(timezone.utc).isoformat(),
                        "temperature": 28.5,
                        "humidity": 81,
                        "soil_moisture": 1800,
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(response.data["code"], "ai_not_configured")

    def test_farmer_guidance_rejects_unsupported_language(self):
        response = self.client.post(
            "/api/ai/farmer-guidance/",
            {"language": "fr", "readings": [{"timestamp": datetime.now(timezone.utc).isoformat()}]},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    @patch("api.ai_services._generate_json")
    def test_disease_result_is_a_validated_ranked_probability_vector(self, generate_json):
        image_buffer = BytesIO()
        Image.new("RGB", (16, 16), color="green").save(image_buffer, format="JPEG")
        image_data = base64.b64encode(image_buffer.getvalue()).decode("ascii")
        probabilities = {class_name: 0.5 / (len(RICE_CLASSES) - 1) for class_name in RICE_CLASSES}
        probabilities[RICE_CLASSES[0]] = 0.5
        generate_json.return_value = {"is_rice_leaf": True, "probabilities": probabilities}

        result = predict_rice_disease([f"data:image/jpeg;base64,{image_data}"])

        self.assertEqual(result["model_scores"][0]["label"], RICE_CLASSES[0])
        self.assertAlmostEqual(sum(result["probabilities"].values()), 1)
        self.assertEqual(result["model_scores"][0]["confidence"], 50)

    @patch("api.ai_services._generate_json")
    def test_farmer_guidance_prompt_uses_requested_locale_and_bounded_response(self, generate_json):
        generate_json.return_value = {"suggestion": "நிலத்தை மீண்டும் சரிபார்க்கவும்.", "actions": ["ஈரப்பதத்தை அளவிடவும்."]}
        result = generate_farmer_guidance(
            [{"timestamp": datetime.now(timezone.utc), "temperature": 28.5}],
            "ta",
        )

        self.assertIn("Tamil", generate_json.call_args.args[0])
        self.assertEqual(result["actions"], ["ஈரப்பதத்தை அளவிடவும்."])
