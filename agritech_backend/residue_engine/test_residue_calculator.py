import unittest
from residue_engine.crop_residue_calculator import (
    calculate_biomass_tonnage,
    calculate_composting_stream,
    calculate_mulching_stream,
    calculate_biochar_stream,
    calculate_crop_residue_all,
)

class TestCropResidueCalculator(unittest.TestCase):
    def test_paddy_biomass_acreage_mode(self):
        # 2.5 acres, 2.0 t/acre yield = 5.0 t paddy grain
        res = calculate_biomass_tonnage(
            crop_key="rice",
            acreage=2.5,
            yield_per_area=2.0,
            area_unit="acres",
        )
        self.assertEqual(res["primary_production_tonnes"], 5.0)
        # RPR = 1.50 -> Gross fresh residue = 7.50 t
        self.assertEqual(res["gross_residue_fresh_tonnes"], 7.50)
        # 15% moisture -> Dry residue = 7.50 * 0.85 = 6.375 t -> 6.38 t
        self.assertAlmostEqual(res["gross_residue_dry_tonnes"], 6.38, delta=0.05)
        # 75% collectable -> 6.38 * 0.75 = 4.78 t
        self.assertAlmostEqual(res["collectable_dry_tonnes"], 4.78, delta=0.05)
        # 95% purity -> 4.78 * 0.95 = 4.54 t
        self.assertAlmostEqual(res["suitable_clean_dry_tonnes"], 4.54, delta=0.05)

    def test_composting_nutrient_credits(self):
        # 5.0 tonnes dry residue
        comp = calculate_composting_stream(5.0, "rice")
        # 5.0 * 0.50 dry retention / 0.70 finished moisture = 3.57 t finished moist compost
        self.assertGreater(comp["finished_compost_moist_tonnes"], 3.0)
        # Gross N = 2.5 t dry compost * 1.5% = 37.5 kg N
        self.assertAlmostEqual(comp["n_gross_kg"], 37.5, delta=0.5)
        # Plant available N (30%) = 11.25 kg N
        self.assertAlmostEqual(comp["n_plant_available_kg"], 11.25, delta=0.5)
        # Financial savings should be positive
        self.assertGreater(comp["financial_savings_inr"], 500.0)

    def test_mulching_water_conservation(self):
        # 4.0 tonnes dry residue for rice (optimal application rate is 4.0 t/ha)
        mulch = calculate_mulching_stream(4.0, "rice", disease_present=False)
        self.assertTrue(mulch["is_suitable"])
        self.assertEqual(mulch["soil_cover_hectares"], 1.0)
        # 65 mm water saved over 1 ha = 650 m3 = 650,000 liters
        self.assertEqual(mulch["water_saved_m3"], 650.0)
        self.assertEqual(mulch["water_saved_liters"], 650000.0)
        self.assertGreaterEqual(mulch["irrigation_rounds_avoided"], 1.0)

    def test_disease_carryover_mulch_restriction(self):
        # When disease is present (e.g. Bacterial Leaf Blight), mulching must be flagged as unsuitable
        mulch = calculate_mulching_stream(4.0, "rice", disease_present=True, disease_name="bacterial_leaf_blight")
        self.assertFalse(mulch["is_suitable"])
        self.assertEqual(mulch["water_saved_liters"], 0.0)
        self.assertIn("Strict Agronomic Warning", mulch["prohibition_reason"])

    def test_biochar_ipcc_sequestration(self):
        # 10.0 tonnes dry residue
        # Yield 30% = 3.0 t biochar
        # 68% C = 2.04 t Organic Carbon
        # IPCC F_perm 80% = 1.632 t stable Carbon
        # CO2e = 1.632 * 3.6642 = 5.98 t CO2e
        bc = calculate_biochar_stream(10.0, "rice")
        self.assertEqual(bc["biochar_produced_tonnes"], 3.0)
        self.assertAlmostEqual(bc["net_co2e_sequestered_tonnes"], 5.98, delta=0.1)
        self.assertGreater(bc["avoided_burning_emissions_co2e_tonnes"], 15.0)
        self.assertGreater(bc["carbon_credit_potential_inr"], 10000.0)

    def test_master_all_calculation(self):
        payload = {
            "crop": "rice",
            "acreage": 2.0,
            "yield_per_area": 3.0,
            "area_unit": "acres",
            "disease_present": False,
        }
        res = calculate_crop_residue_all(payload)
        self.assertEqual(res["status"], "success")
        self.assertIn("biomass", res)
        self.assertIn("streams", res)
        self.assertIn("composting", res["streams"])
        self.assertIn("mulching", res["streams"])
        self.assertIn("biochar", res["streams"])
        self.assertIn("aggregate_summary", res)
        self.assertGreater(res["aggregate_summary"]["total_direct_economic_potential_inr"], 0.0)

if __name__ == "__main__":
    unittest.main()
