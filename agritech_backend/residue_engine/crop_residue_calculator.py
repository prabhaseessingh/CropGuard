"""
crop_residue_calculator.py

Deterministic Agronomic Calculation Engine for Crop Residue Conversion (Recover).
Models agricultural waste tonnage and computes empirical conversion outputs across:
1. Composting (nutrient credits, fertilizer substitution, INR savings)
2. Mulching (evaporation reduction, water volume conserved, irrigation rounds, disease safety)
3. Biochar (pyrolysis yield, stable carbon, IPCC 2019 net CO2e sequestered, avoided burning GHG, carbon credits)

Citations:
- ICAR-IARI (Pusa Decomposer, 2021; Pathak et al., 2012)
- MNRE National Biomass Resource Assessment (2018)
- IPCC 2019 Refinement to 2006 Guidelines (Vol 4, Ch 5, App 4: Biochar)
- PAU Ludhiana (Prihar et al., 1996; Jalota & Arora, 2002)
- Puro.earth / EBC / Verra VM0044 Carbon Removal Standards
"""

from dataclasses import dataclass, asdict
from typing import Dict, Any, Optional

# ---------------------------------------------------------------------------
# Empirical Crop Parameter Baselines (Sourced from ICAR, MNRE, FAO, TNAU)
# ---------------------------------------------------------------------------
CROP_AGRONOMIC_PROFILES: Dict[str, Dict[str, Any]] = {
    "rice": {
        "name": "Paddy Rice",
        "scientific_name": "Oryza sativa",
        "residue_name": "Paddy Straw & Stubble",
        "default_rpr": 1.50,            # 1.50 t straw per t grain (MNRE 2018, Hiloidhari 2014)
        "default_moisture": 0.15,       # 15% field air-dry moisture
        "harvest_index": 0.40,
        "default_collectable": 0.75,    # 75% baler efficiency (25% stubble left)
        "default_purity": 0.95,         # 95% clean straw
        "typical_yield_t_ha": 4.5,      # 4.5 t grain/ha
        # Composting parameters
        "compost_dry_retention": 0.50,  # 50% dry matter retained after microbial respiration
        "compost_finished_moisture": 0.30, # 30% moisture in finished compost
        "compost_n_pct": 1.50,          # 1.50% N on dry compost basis (IARI 2021)
        "compost_p_pct": 0.80,          # 0.80% P2O5 on dry compost basis
        "compost_k_pct": 1.80,          # 1.80% K2O on dry compost basis
        # Mulching parameters
        "mulch_optimal_rate_t_ha": 4.0, # 4.0 t dry residue/ha for complete soil cover (PAU)
        "mulch_evap_reduction_pct": 35.0,# 35% soil evaporation reduction
        "mulch_water_saved_mm": 65.0,   # 65 mm effective irrigation depth saved
        "mulch_weed_suppression_pct": 55.0, # 55% weed biomass suppression
        # Biochar parameters
        "biochar_yield_ratio": 0.30,    # 30% biochar mass yield from dry straw (IARI 2019)
        "biochar_c_pct": 0.68,          # 68% organic carbon (higher silica/ash in rice straw)
        # Susceptibility to diseases
        "disease_types": ["rice_blast", "bacterial_leaf_blight"],
    },
    "tomato": {
        "name": "Tomato",
        "scientific_name": "Solanum lycopersicum",
        "residue_name": "Vines, Stems & Haulm",
        "default_rpr": 0.35,            # 0.35 fresh vine per fresh fruit (CBI 2021, FAO)
        "default_moisture": 0.80,       # 80% moisture in succulent green haulm
        "harvest_index": 0.74,
        "default_collectable": 0.85,    # 85% vine pulling efficiency
        "default_purity": 0.95,
        "typical_yield_t_ha": 40.0,     # 40 t fresh fruit/ha
        # Composting parameters
        "compost_dry_retention": 0.48,
        "compost_finished_moisture": 0.30,
        "compost_n_pct": 1.80,          # Tomato haulm has higher organic N
        "compost_p_pct": 0.65,
        "compost_k_pct": 2.20,          # Tomatoes are heavy potassium feeders
        # Mulching parameters
        "mulch_optimal_rate_t_ha": 3.5,
        "mulch_evap_reduction_pct": 30.0,
        "mulch_water_saved_mm": 55.0,
        "mulch_weed_suppression_pct": 50.0,
        # Biochar parameters
        "biochar_yield_ratio": 0.28,
        "biochar_c_pct": 0.72,
        # Susceptibility to diseases
        "disease_types": ["late_blight", "early_blight", "septoria_leaf_spot", "bacterial_spot"],
    },
    "wheat": {
        "name": "Wheat",
        "scientific_name": "Triticum aestivum",
        "residue_name": "Wheat Straw (Bhusa)",
        "default_rpr": 1.30,            # 1.30 t straw per t grain (IARI 2012)
        "default_moisture": 0.12,       # 12% air-dry
        "harvest_index": 0.43,
        "default_collectable": 0.80,
        "default_purity": 0.95,
        "typical_yield_t_ha": 4.2,
        "compost_dry_retention": 0.50,
        "compost_finished_moisture": 0.30,
        "compost_n_pct": 1.40,
        "compost_p_pct": 0.70,
        "compost_k_pct": 1.60,
        "mulch_optimal_rate_t_ha": 3.5,
        "mulch_evap_reduction_pct": 32.0,
        "mulch_water_saved_mm": 60.0,
        "mulch_weed_suppression_pct": 50.0,
        "biochar_yield_ratio": 0.30,
        "biochar_c_pct": 0.72,
        "disease_types": ["rust", "blight"],
    },
    "maize": {
        "name": "Maize",
        "scientific_name": "Zea mays",
        "residue_name": "Stover & Cob Husk",
        "default_rpr": 1.50,
        "default_moisture": 0.18,
        "harvest_index": 0.40,
        "default_collectable": 0.75,
        "default_purity": 0.95,
        "typical_yield_t_ha": 5.0,
        "compost_dry_retention": 0.52,
        "compost_finished_moisture": 0.30,
        "compost_n_pct": 1.30,
        "compost_p_pct": 0.60,
        "compost_k_pct": 1.70,
        "mulch_optimal_rate_t_ha": 4.5,
        "mulch_evap_reduction_pct": 34.0,
        "mulch_water_saved_mm": 62.0,
        "mulch_weed_suppression_pct": 55.0,
        "biochar_yield_ratio": 0.32,
        "biochar_c_pct": 0.74,
        "disease_types": ["leaf_blight", "stalk_rot"],
    },
    "cotton": {
        "name": "Cotton",
        "scientific_name": "Gossypium hirsutum",
        "residue_name": "Cotton Stalks",
        "default_rpr": 2.75,            # 2.75 t stalk per t seed cotton (CIRCOT 2019)
        "default_moisture": 0.15,
        "harvest_index": 0.27,
        "default_collectable": 0.85,
        "default_purity": 0.95,
        "typical_yield_t_ha": 2.2,
        "compost_dry_retention": 0.45,  # Lignified woody stalks decompose slower
        "compost_finished_moisture": 0.30,
        "compost_n_pct": 1.20,
        "compost_p_pct": 0.50,
        "compost_k_pct": 1.50,
        "mulch_optimal_rate_t_ha": 4.0,
        "mulch_evap_reduction_pct": 28.0,
        "mulch_water_saved_mm": 50.0,
        "mulch_weed_suppression_pct": 45.0,
        "biochar_yield_ratio": 0.34,    # High lignin yields dense biochar
        "biochar_c_pct": 0.78,
        "disease_types": ["wilt", "bacterial_blight"],
    },
    "sugarcane": {
        "name": "Sugarcane",
        "scientific_name": "Saccharum officinarum",
        "residue_name": "Trash & Cane Tops",
        "default_rpr": 0.18,            # 0.18 t dry trash per t cane (IISR Lucknow)
        "default_moisture": 0.22,
        "harvest_index": 0.85,
        "default_collectable": 0.80,
        "default_purity": 0.95,
        "typical_yield_t_ha": 80.0,
        "compost_dry_retention": 0.50,
        "compost_finished_moisture": 0.30,
        "compost_n_pct": 1.10,
        "compost_p_pct": 0.45,
        "compost_k_pct": 1.40,
        "mulch_optimal_rate_t_ha": 5.0,
        "mulch_evap_reduction_pct": 38.0,
        "mulch_water_saved_mm": 75.0,
        "mulch_weed_suppression_pct": 60.0,
        "biochar_yield_ratio": 0.30,
        "biochar_c_pct": 0.70,
        "disease_types": ["red_rot", "smut"],
    },
}

# ---------------------------------------------------------------------------
# Global Agronomic, Climate & Economic Constants
# ---------------------------------------------------------------------------
ACRE_TO_HECTARE = 0.404686
HECTARE_TO_ACRE = 2.47105

# First-season plant availability factors for compost nutrients (Singh et al., 2018; IARI 2021)
AVAILABILITY_FACTOR_N = 0.30    # 30% of organic N mineralized in Season 1
AVAILABILITY_FACTOR_P = 0.50    # 50% of organic P mineralized in Season 1
AVAILABILITY_FACTOR_K = 0.80    # 80% of K readily exchangeable in Season 1

# Commercial Fertilizer Standards in India
UREA_N_PCT = 0.46               # 46% N
UREA_BAG_KG = 45.0              # 45 kg bag
UREA_PRICE_INR_BAG = 270.0      # Subsidized MRP in INR

DAP_P2O5_PCT = 0.46             # 46% P2O5
DAP_BAG_KG = 50.0               # 50 kg bag
DAP_PRICE_INR_BAG = 1350.0      # Subsidized MRP in INR

MOP_K2O_PCT = 0.60              # 60% K2O
MOP_BAG_KG = 50.0               # 50 kg bag
MOP_PRICE_INR_BAG = 1700.0      # Subsidized MRP in INR

# IPCC 2019 Refinement Biochar Carbon Sequestration Factors
IPCC_F_PERM_100YR = 0.80        # 80% stable carbon persistence > 100 years for pyrolysis >= 450 C
CO2_TO_C_RATIO = 44.01 / 12.011 # 3.6642 stoichiometric CO2 to Carbon ratio

# Open-Burning Emissions Baseline (Pathak et al. 2012, Jain et al. 2014)
# GHG emissions avoided per dry tonne of unburned crop residue
AVOIDED_BURNING_CO2E_PER_DRY_TONNE = 1.565  # 1.46 t CO2 + 0.084 t CH4-eq + 0.021 t N2O-eq
AVOIDED_PM25_KG_PER_DRY_TONNE = 6.5         # 6.5 kg of PM2.5/PM10 smoke avoided

# Voluntary Carbon Market (VCM) conservative credit value in India
CARBON_CREDIT_INR_PER_TCO2E = 1800.0        # ~21.5 USD / tCO2e


# ---------------------------------------------------------------------------
# Core Calculation Functions
# ---------------------------------------------------------------------------

def calculate_biomass_tonnage(
    crop_key: str,
    acreage: Optional[float] = None,
    yield_per_area: Optional[float] = None,
    area_unit: str = "acres",
    direct_production_tonnes: Optional[float] = None,
    custom_rpr: Optional[float] = None,
    custom_moisture: Optional[float] = None,
    custom_collectable: Optional[float] = None,
    disease_present: bool = False,
    disease_name: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Computes theoretical gross, collectable, and suitable biomass tonnage on both
    wet and dry bases from acreage & yield or direct production.
    """
    crop = crop_key.lower().strip()
    if crop not in CROP_AGRONOMIC_PROFILES:
        raise ValueError(f"Unsupported crop '{crop_key}'. Valid crops are: {list(CROP_AGRONOMIC_PROFILES.keys())}")
    profile = CROP_AGRONOMIC_PROFILES[crop]

    # 1. Determine Area in Hectares and Primary Production Tonnage
    if direct_production_tonnes is not None and direct_production_tonnes > 0:
        primary_production_t = float(direct_production_tonnes)
        # Infer area if yield is provided, else estimate from profile typical yield
        if yield_per_area and yield_per_area > 0:
            area_ha = (primary_production_t / yield_per_area) if area_unit == "hectares" else ((primary_production_t / yield_per_area) * ACRE_TO_HECTARE)
        else:
            area_ha = primary_production_t / profile["typical_yield_t_ha"]
    else:
        acc = float(acreage or 1.0)
        ypa = float(yield_per_area or (profile["typical_yield_t_ha"] * (ACRE_TO_HECTARE if area_unit == "acres" else 1.0)))
        if area_unit == "acres":
            area_ha = acc * ACRE_TO_HECTARE
            primary_production_t = acc * ypa
        else:
            area_ha = acc
            primary_production_t = acc * ypa

    area_acres = area_ha * HECTARE_TO_ACRE

    # 2. RPR, Moisture and Efficiencies
    rpr = float(custom_rpr) if custom_rpr is not None and custom_rpr > 0 else profile["default_rpr"]
    moisture = float(custom_moisture) if custom_moisture is not None and 0 <= custom_moisture < 1 else profile["default_moisture"]
    collectable_ratio = float(custom_collectable) if custom_collectable is not None and 0 < custom_collectable <= 1 else profile["default_collectable"]
    purity_ratio = profile["default_purity"]

    # 3. Biomass Calculations
    # Gross theoretical residue (fresh/field basis)
    gross_residue_fresh_t = primary_production_t * rpr
    gross_residue_dry_t = gross_residue_fresh_t * (1.0 - moisture)

    # Collectable residue
    collectable_fresh_t = gross_residue_fresh_t * collectable_ratio
    collectable_dry_t = gross_residue_dry_t * collectable_ratio

    # Suitable residue (deducting debris/impurities)
    clean_dry_t = collectable_dry_t * purity_ratio
    clean_fresh_t = collectable_fresh_t * purity_ratio

    # Disease check: Pathogen penalty on mulching vs thermal pathways
    mulch_suitable_dry_t = 0.0 if disease_present else clean_dry_t
    compost_suitable_dry_t = clean_dry_t # Safe with thermophilic composting >= 55 C
    biochar_suitable_dry_t = clean_dry_t # 100% safe with thermal pyrolysis > 450 C

    return {
        "crop_key": crop,
        "crop_name": profile["name"],
        "residue_name": profile["residue_name"],
        "area_hectares": round(area_ha, 3),
        "area_acres": round(area_acres, 3),
        "primary_production_tonnes": round(primary_production_t, 2),
        "rpr_applied": round(rpr, 3),
        "moisture_content_pct": round(moisture * 100, 1),
        "collectable_efficiency_pct": round(collectable_ratio * 100, 1),
        "gross_residue_fresh_tonnes": round(gross_residue_fresh_t, 2),
        "gross_residue_dry_tonnes": round(gross_residue_dry_t, 2),
        "collectable_fresh_tonnes": round(collectable_fresh_t, 2),
        "collectable_dry_tonnes": round(collectable_dry_t, 2),
        "suitable_clean_dry_tonnes": round(clean_dry_t, 2),
        "suitable_clean_fresh_tonnes": round(clean_fresh_t, 2),
        "disease_present": disease_present,
        "disease_name": disease_name,
        "mulch_suitable_dry_tonnes": round(mulch_suitable_dry_t, 2),
        "compost_suitable_dry_tonnes": round(compost_suitable_dry_t, 2),
        "biochar_suitable_dry_tonnes": round(biochar_suitable_dry_t, 2),
    }


def calculate_composting_stream(dry_residue_t: float, crop_key: str) -> Dict[str, Any]:
    """
    Computes composting output, macronutrients recovered, season-1 availability,
    and commercial fertilizer substitution value.
    """
    crop = crop_key.lower().strip()
    profile = CROP_AGRONOMIC_PROFILES.get(crop, CROP_AGRONOMIC_PROFILES["rice"])

    dry_retention = profile["compost_dry_retention"]
    finished_moisture = profile["compost_finished_moisture"]

    # Finished compost dry mass and moist mass
    compost_dry_t = dry_residue_t * dry_retention
    compost_moist_t = compost_dry_t / (1.0 - finished_moisture)

    # Gross nutrient mass in kg
    compost_dry_kg = compost_dry_t * 1000.0
    n_gross_kg = compost_dry_kg * (profile["compost_n_pct"] / 100.0)
    p_gross_kg = compost_dry_kg * (profile["compost_p_pct"] / 100.0)
    k_gross_kg = compost_dry_kg * (profile["compost_k_pct"] / 100.0)

    # Season 1 Plant-Available Nutrients
    n_avail_kg = n_gross_kg * AVAILABILITY_FACTOR_N
    p_avail_kg = p_gross_kg * AVAILABILITY_FACTOR_P
    k_avail_kg = k_gross_kg * AVAILABILITY_FACTOR_K

    # Commercial Fertilizer Substitution (in 45kg/50kg bags)
    urea_bags = n_avail_kg / (UREA_BAG_KG * UREA_N_PCT)
    dap_bags = p_avail_kg / (DAP_BAG_KG * DAP_P2O5_PCT)
    mop_bags = k_avail_kg / (MOP_BAG_KG * MOP_K2O_PCT)

    # Financial Savings in INR
    savings_urea_inr = urea_bags * UREA_PRICE_INR_BAG
    savings_dap_inr = dap_bags * DAP_PRICE_INR_BAG
    savings_mop_inr = mop_bags * MOP_PRICE_INR_BAG
    total_savings_inr = savings_urea_inr + savings_dap_inr + savings_mop_inr

    return {
        "finished_compost_moist_tonnes": round(compost_moist_t, 2),
        "finished_compost_dry_tonnes": round(compost_dry_t, 2),
        "moisture_pct": round(finished_moisture * 100, 1),
        "n_gross_kg": round(n_gross_kg, 1),
        "p2o5_gross_kg": round(p_gross_kg, 1),
        "k2o_gross_kg": round(k_gross_kg, 1),
        "n_plant_available_kg": round(n_avail_kg, 1),
        "p2o5_plant_available_kg": round(p_avail_kg, 1),
        "k2o_plant_available_kg": round(k_avail_kg, 1),
        "equivalent_urea_bags_45kg": round(urea_bags, 2),
        "equivalent_dap_bags_50kg": round(dap_bags, 2),
        "equivalent_mop_bags_50kg": round(mop_bags, 2),
        "financial_savings_inr": round(total_savings_inr, 2),
        "financial_savings_breakdown": {
            "urea_inr": round(savings_urea_inr, 2),
            "dap_inr": round(savings_dap_inr, 2),
            "mop_inr": round(savings_mop_inr, 2),
        },
        "advisory_notes": (
            "Compost nutrients are slow-release organic complexes. Plant-availability factors "
            "(N: 30%, P: 50%, K: 80%) reflect first-season mineralization rates per ICAR-IARI. "
            "Remaining nutrients build the multi-year residual humic pool."
        ),
    }


def calculate_mulching_stream(
    dry_residue_t: float,
    crop_key: str,
    disease_present: bool = False,
    disease_name: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Computes mulching land coverage, soil evaporation suppression, irrigation water
    conserved (liters & m3), irrigation rounds avoided, and pathogen carryover risk.
    """
    crop = crop_key.lower().strip()
    profile = CROP_AGRONOMIC_PROFILES.get(crop, CROP_AGRONOMIC_PROFILES["rice"])

    rate_t_ha = profile["mulch_optimal_rate_t_ha"]
    evap_reduction_pct = profile["mulch_evap_reduction_pct"]
    water_saved_mm = profile["mulch_water_saved_mm"]
    weed_suppression_pct = profile["mulch_weed_suppression_pct"]

    # If disease is present, mulching is disqualified
    if disease_present:
        return {
            "is_suitable": False,
            "prohibition_reason": (
                f"Strict Agronomic Warning: Residue has active disease symptoms ({disease_name or 'pathogen'}). "
                "Surface mulching transmits fungal spores and bacterial inoculum to emerging crops. "
                "Divert this residue to thermophilic composting (>=55 C) or thermal biochar (>450 C) instead."
            ),
            "effective_mulch_tonnes": 0.0,
            "soil_cover_hectares": 0.0,
            "soil_cover_acres": 0.0,
            "evaporation_reduction_pct": 0.0,
            "water_saved_liters": 0.0,
            "water_saved_m3": 0.0,
            "irrigation_rounds_avoided": 0.0,
            "weed_suppression_pct": 0.0,
        }

    # Effective land coverage area
    covered_ha = dry_residue_t / rate_t_ha if rate_t_ha > 0 else 0.0
    covered_acres = covered_ha * HECTARE_TO_ACRE

    # 1 mm depth over 1 ha = 10 m3 = 10,000 liters
    water_saved_m3 = covered_ha * water_saved_mm * 10.0
    water_saved_liters = water_saved_m3 * 1000.0

    # 1 standard furrow/basin irrigation round is ~50-60 mm depth
    irrigation_rounds_avoided = water_saved_mm / 55.0

    return {
        "is_suitable": True,
        "effective_mulch_tonnes": round(dry_residue_t, 2),
        "soil_cover_hectares": round(covered_ha, 2),
        "soil_cover_acres": round(covered_acres, 2),
        "application_rate_t_ha": round(rate_t_ha, 1),
        "evaporation_reduction_pct": round(evap_reduction_pct, 1),
        "water_saved_liters": round(water_saved_liters, 0),
        "water_saved_m3": round(water_saved_m3, 1),
        "irrigation_rounds_avoided": round(irrigation_rounds_avoided, 1),
        "weed_suppression_pct": round(weed_suppression_pct, 1),
        "soil_temperature_buffering_c": "2.5 - 4.5 C cooling during daytime heat peaks",
        "advisory_notes": (
            "Surface mulching reduces bare-soil evaporative losses while preserving plant transpiration. "
            f"Based on Punjab Agricultural University trials, {rate_t_ha} t/ha dry straw cover saves "
            f"~{water_saved_mm} mm of irrigation water, avoiding 1-2 pumping cycles."
        ),
    }


def calculate_biochar_stream(dry_residue_t: float, crop_key: str) -> Dict[str, Any]:
    """
    Computes biochar yield from slow pyrolysis, organic carbon fixed,
    IPCC 2019 Refinement 100-year durable carbon sequestration (tCO2e),
    avoided open-burning emissions, and voluntary carbon market credit value.
    """
    crop = crop_key.lower().strip()
    profile = CROP_AGRONOMIC_PROFILES.get(crop, CROP_AGRONOMIC_PROFILES["rice"])

    yield_ratio = profile["biochar_yield_ratio"]
    c_pct = profile["biochar_c_pct"]

    # 1. Biochar produced
    biochar_t = dry_residue_t * yield_ratio

    # 2. Total Organic Carbon in Biochar
    total_c_t = biochar_t * c_pct

    # 3. Durable Carbon Sequestered (>100 yr permanence, IPCC 2019 F_perm = 0.80)
    stable_c_t = total_c_t * IPCC_F_PERM_100YR
    net_co2e_sequestered_t = stable_c_t * CO2_TO_C_RATIO

    # 4. Avoided Open Burning Emissions Baseline
    avoided_burning_ghg_co2e_t = dry_residue_t * AVOIDED_BURNING_CO2E_PER_DRY_TONNE
    avoided_pm25_kg = dry_residue_t * AVOIDED_PM25_KG_PER_DRY_TONNE

    # 5. Total Net Climate Benefit (Sequestration + Avoided Burning)
    total_climate_benefit_co2e_t = net_co2e_sequestered_t + avoided_burning_ghg_co2e_t

    # 6. Voluntary Carbon Market (VCM) Credit Potential in INR
    carbon_credit_inr = net_co2e_sequestered_t * CARBON_CREDIT_INR_PER_TCO2E

    return {
        "biochar_produced_tonnes": round(biochar_t, 2),
        "biochar_yield_pct": round(yield_ratio * 100, 1),
        "total_organic_carbon_tonnes": round(total_c_t, 2),
        "carbon_content_pct": round(c_pct * 100, 1),
        "ipcc_permanence_factor_f_perm": IPCC_F_PERM_100YR,
        "durable_carbon_stored_100yr_tonnes": round(stable_c_t, 2),
        "net_co2e_sequestered_tonnes": round(net_co2e_sequestered_t, 2),
        "co2e_per_tonne_biochar": round(net_co2e_sequestered_t / biochar_t, 2) if biochar_t > 0 else 0.0,
        "avoided_burning_emissions_co2e_tonnes": round(avoided_burning_ghg_co2e_t, 2),
        "avoided_pm25_smoke_kg": round(avoided_pm25_kg, 1),
        "total_climate_impact_co2e_tonnes": round(total_climate_benefit_co2e_t, 2),
        "carbon_credit_potential_inr": round(carbon_credit_inr, 2),
        "carbon_credit_pricing_basis": f"Calculated at INR {CARBON_CREDIT_INR_PER_TCO2E:,.0f} / tCO2e (Puro.earth / CORC standard)",
        "advisory_notes": (
            "Biochar carbon storage is calculated per the 2019 IPCC Refinement (Vol 4, Ch 5, App 4). "
            "Pyrolysis at >= 450 C locks ~80% of carbon into aromatic rings persisting over 100 years. "
            "Open burning pollution (CO2, CH4, N2O, PM2.5) is completely eliminated."
        ),
    }


def calculate_crop_residue_all(payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    Master API entrypoint computing the full end-to-end Crop Residue Conversion (Recover) pipeline:
    - Yield- and Acreage-based Biomass Estimation
    - Composting (Nutrient credits & INR savings)
    - Mulching (Moisture retention & disease safety)
    - Biochar (Carbon permanence, emissions avoided & carbon credit revenue)
    """
    crop_key = str(payload.get("crop", "rice")).lower()
    acreage = payload.get("acreage")
    yield_per_area = payload.get("yield_per_area")
    area_unit = str(payload.get("area_unit", "acres")).lower()
    direct_production = payload.get("direct_production_tonnes")
    custom_rpr = payload.get("custom_rpr")
    custom_moisture = payload.get("custom_moisture")
    custom_collectable = payload.get("custom_collectable")
    disease_present = bool(payload.get("disease_present", False))
    disease_name = payload.get("disease_name")

    # 1. Biomass Estimation
    biomass = calculate_biomass_tonnage(
        crop_key=crop_key,
        acreage=float(acreage) if acreage is not None else None,
        yield_per_area=float(yield_per_area) if yield_per_area is not None else None,
        area_unit=area_unit,
        direct_production_tonnes=float(direct_production) if direct_production is not None else None,
        custom_rpr=float(custom_rpr) if custom_rpr is not None else None,
        custom_moisture=float(custom_moisture) if custom_moisture is not None else None,
        custom_collectable=float(custom_collectable) if custom_collectable is not None else None,
        disease_present=disease_present,
        disease_name=disease_name,
    )

    clean_dry_t = biomass["suitable_clean_dry_tonnes"]

    # 2. Conversion Streams
    composting = calculate_composting_stream(clean_dry_t, crop_key)
    mulching = calculate_mulching_stream(clean_dry_t, crop_key, disease_present=disease_present, disease_name=disease_name)
    biochar = calculate_biochar_stream(clean_dry_t, crop_key)

    # 3. Aggregated Circular Benefits Summary
    total_potential_value_inr = composting["financial_savings_inr"] + biochar["carbon_credit_potential_inr"]

    return {
        "status": "success",
        "engine_version": "1.0.0-cropguard-recover",
        "biomass": biomass,
        "streams": {
            "composting": composting,
            "mulching": mulching,
            "biochar": biochar,
        },
        "aggregate_summary": {
            "total_suitable_dry_biomass_tonnes": clean_dry_t,
            "total_fertilizer_savings_inr": composting["financial_savings_inr"],
            "total_carbon_credit_value_inr": biochar["carbon_credit_potential_inr"],
            "total_water_conserved_liters": mulching["water_saved_liters"] if mulching["is_suitable"] else 0.0,
            "total_co2e_climate_benefit_tonnes": biochar["total_climate_impact_co2e_tonnes"],
            "total_direct_economic_potential_inr": round(total_potential_value_inr, 2),
        },
    }
