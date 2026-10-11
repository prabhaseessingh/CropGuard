from django.test import TestCase
from rest_framework.test import APIClient
from rest_framework import status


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
        self.assertIn('tomato', crop_keys)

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
            'crop': 'tomato',
            'acreage': 2.0,
            'yield_per_area': 12.0,
            'area_unit': 'acres',
            'disease_present': True,
            'disease_name': 'Late Blight',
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

