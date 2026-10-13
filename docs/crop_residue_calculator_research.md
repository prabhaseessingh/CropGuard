# Crop Residue Conversion Calculator (Recover): Agronomic Research, Mathematical Formulations, and Empirical Evidence Base

**Project:** CropGuard — Circular AI for Sustainable Agriculture  
**Module:** Recover — Crop Residue Conversion Calculator  
**Scope:** Yield- and acreage-based biomass estimation modeling; three-stream quantification (Composting / Nutrient Credits, Mulching / Soil Moisture Retention, Biochar / Carbon Sequestration); pathogen carryover safety; and empirical benchmarks for Indian agro-ecological zones (with primary focus on Paddy Rice and Tomato, alongside Wheat, Maize, Cotton, and Sugarcane).  
**Document Status:** Complete Empirical Specification and Agronomic Grounding  

---

## 1. Executive Summary & Problem Context

Crop residue burning in India releases over 149 million tonnes of carbon dioxide equivalent ($CO_2e$), 9 million tonnes of carbon monoxide, and significant volumes of particulate matter ($PM_{2.5}$, $PM_{10}$, black carbon) into the atmosphere annually (IARI, 2012; Pathak et al., 2012). Beyond atmospheric pollution, open burning destroys millions of tonnes of essential plant nutrients (N, P, K, S) and organic carbon that would otherwise regenerate depleted topsoils.

The **Recover** module of CropGuard operationalizes circular agriculture by transforming post-harvest crop residues from perceived waste into quantified, economically measurable, and ecologically beneficial inputs. It provides:
1. **Deterministic Biomass Estimation:** Acreage- and yield-based modeling computing theoretical gross residue, collectable residue, and suitable residue on both wet and dry mass bases.
2. **Three Divergent Valorization Streams:**
   - **Composting:** Calculating finished compost mass, macronutrient credits (N, $P_2O_5$, $K_2O$), first-season agronomic bioavailability/mineralization rates, and commercial fertilizer substitution values (Urea, DAP, MOP in bags and INR).
   - **Mulching:** Modeling effective soil cover area, evaporation suppression percentage, seasonal irrigation water conservation (in $m^3$/ha and liters/acre), irrigation cycles avoided, weed suppression index, and disease carryover risk checks.
   - **Biochar:** Modeling slow pyrolysis yield, stable organic carbon content, long-term carbon persistence factor ($F_{perm} \ge 0.80$ over 100 years per the IPCC 2019 Refinement methodology), stoichiometric net $CO_2e$ sequestered, avoided open-burning emissions, and voluntary carbon removal certificate (CORC) market valuation.
3. **Agronomic Safety & Disease Screening:** Ensuring that residues carrying fungal or bacterial pathogens (e.g., *Phytophthora infestans* Late Blight or *Xanthomonas* Bacterial Spot identified in CropGuard's screening engine) are strictly excluded from in-situ surface mulching and diverted exclusively to sanitized high-heat composting ($\ge 55^\circ\text{C}$) or high-temperature pyrolysis ($>450^\circ\text{C}$).

---

## 2. Yield- and Acreage-Based Biomass Estimation Modeling

### 2.1 Theoretical Foundations: Harvest Index & Residue-to-Product Ratio (RPR)

Agricultural residue estimation relies on two closely interconnected physiological metrics:
1. **Harvest Index ($HI$):** The ratio of economically harvested product (grain, fruit, lint) to total aboveground physiological biomass.
   $$\text{HI} = \frac{Y_{primary}}{Y_{primary} + R_{gross}}$$
2. **Residue-to-Product Ratio ($\text{RPR}$):** The mass ratio of residue generated per unit of harvested primary crop yield.
   $$\text{RPR} = \frac{R_{gross}}{Y_{primary}} = \frac{1 - \text{HI}}{\text{HI}}$$

### 2.2 Mathematical Modeling Formulation

The CropGuard Recover calculator supports two operational input modes:
- **Acreage & Expected Primary Yield Mode:** Where the farmer enters land area $A$ (in hectares or acres) and average yield $Y_{primary}$ (in tonnes/ha or tonnes/acre).
  $$P_{primary} = A \times Y_{primary}$$
- **Direct Production Mode:** Where the farmer directly inputs harvested crop mass $P_{primary}$ (in tonnes or quintals).

From gross economic production $P_{primary}$, the estimation pipeline computes four distinct biomass tiers:

#### Tier 1: Gross Theoretical Residue ($R_{gross}$)
$$R_{gross} = P_{primary} \times \text{RPR}$$

#### Tier 2: Moisture Basis Standardization ($R_{dry}$ and $R_{fresh}$)
Crop residues are harvested at varying field moisture contents ($M_{field}$). Bioconversion, pyrolysis stoichiometry, and nutrient mass balance must strictly be computed on an oven-dry matter basis:
$$R_{dry} = R_{gross} \times (1 - M_{field})$$
$$R_{fresh} = \frac{R_{dry}}{1 - M_{field}}$$

#### Tier 3: Collectable Residue ($R_{collectable}$)
Not all aboveground biomass can be mechanically or manually recovered from the field. Machine harvesting leaves stubble heights (typically 10–25 cm in combine-harvested paddy), and root crowns remain embedded. The collectable fraction ($\eta_{collect}$) models field recovery efficiency:
$$R_{collectable} = R_{gross} \times \eta_{collect}$$
$$R_{dry, collectable} = R_{dry} \times \eta_{collect}$$

#### Tier 4: Suitable Biomass ($R_{suitable}$)
Residue suitability accounts for foreign matter contamination (dirt, rocks, debris), decomposition decay, and critically, **disease carryover penalties** ($\delta_{disease}$):
$$R_{dry, suitable} = R_{dry, collectable} \times \eta_{purity} \times (1 - \delta_{disease})$$
Where:
- $\eta_{purity}$ is the purity fraction (default 0.95, representing clean residue with $\le 5\%$ soil/foreign matter).
- $\delta_{disease}$ is the disease exclusion penalty. If residue exhibits severe foliar blights or bacterial spots, it is penalized for raw mulching ($\delta_{disease, mulch} = 1.0$), while for thermal biochar or monitored composting, $\delta_{disease} = 0.0$.

---

### 2.3 Crop-Specific Empirical Baseline Parameters

The following empirical parameters have been compiled from peer-reviewed studies, ICAR-IARI technical reports, and the Ministry of New and Renewable Energy (MNRE):

| Crop | Scientific Name | Economic Product | Primary Residue | Typical Primary Yield | Residue-to-Product Ratio (RPR) | Field Moisture Content ($M_{field}$) | Collectable Fraction ($\eta_{collect}$) | Key Data Sources |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Paddy Rice** | *Oryza sativa* | Grain / Paddy | Straw & Stubble | 3.5 – 5.5 t/ha (1.4 – 2.2 t/acre) | **1.50** (range 1.30–1.75) | 15% (air-dry) / 25% (fresh combine) | 0.75 – 0.80 | MNRE (2018), Hiloidhari et al. (2014), IARI (2012), Jain et al. (2014) |
| **Tomato** | *Solanum lycopersicum* | Fresh Fruit | Vines, Stems, Haulm | 30.0 – 50.0 t/ha (12.0 – 20.0 t/acre) | **0.35** (fresh wt) / **0.088** (dry basis) | 80% (fresh succulent haulm) | 0.85 – 0.90 | CBI (2021), FAO (2019), MDPI Agronomy (2020), TNAU Agritech Portal |
| **Wheat** | *Triticum aestivum* | Grain | Straw / Bhusa | 3.5 – 5.0 t/ha (1.4 – 2.0 t/acre) | **1.30** (range 1.15–1.40) | 12% (air-dry) | 0.80 – 0.85 | IARI (2012), Pathak et al. (2010), Devraj et al. (2020) |
| **Maize** | *Zea mays* | Grain / Cob | Stover & Cob Husk | 4.0 – 6.5 t/ha (1.6 – 2.6 t/acre) | **1.50** (range 1.30–2.00) | 20% (field cured) | 0.75 – 0.80 | ICAR-IIMR, MNRE Biomass Atlas |
| **Cotton** | *Gossypium hirsutum* | Seed Cotton / Lint | Stalks | 1.8 – 3.0 t/ha (0.7 – 1.2 t/acre) | **2.75** (range 2.50–3.20) | 15% (woody stalk) | 0.85 – 0.90 | ICAR-CIRCOT (2019), MNRE |
| **Sugarcane** | *Saccharum officinarum* | Cane Stalk | Trash / Dry Leaves & Tops | 70.0 – 100.0 t/ha (28.0 – 40.0 t/acre) | **0.18** (range 0.15–0.22) | 25% (field trash) | 0.80 – 0.85 | ICAR-IISR Lucknow, Sahu et al. (2021) |

---

## 3. Stream 1: Composting & Nutrient Credits Quantification

### 3.1 Composting Mass Transformation Dynamics

Aerobic microbial composting transforms complex lignocellulosic residues into humified organic manure. During the thermophilic and mesophilic phases, approximately 45%–55% of the initial dry organic matter is oxidized into $CO_2$ and water vapor.

#### Mass Yield Formula:
$$M_{compost, dry} = R_{dry, suitable} \times Y_{dry\_retention}$$
Where:
- $Y_{dry\_retention} \approx 0.50$ (50% dry matter retention; range 0.45–0.55).
- Finished moist compost typically has a moisture content $M_{compost} \approx 30\%$ (0.30).
- Total finished compost mass (as delivered/applied):
  $$M_{compost, moist} = \frac{M_{compost, dry}}{1 - M_{compost}} = \frac{R_{dry, suitable} \times 0.50}{0.70} \approx 0.714 \times R_{dry, suitable}$$
*(Hence, 1 dry tonne of suitable residue yields approximately 714 kg of finished compost at 30% moisture).*

### 3.2 Compost Macronutrient Composition

Based on extensive agronomic trials by ICAR-IARI (using the Pusa Decomposer microbial consortium) and PAU Ludhiana, finished crop residue compost yields the following mean elemental macronutrient concentrations (dry weight basis):

- **Total Nitrogen ($N$):** $1.50\%$ (range 1.20% – 1.80%)
- **Total Phosphorus ($P_2O_5$ equivalent):** $0.80\%$ (range 0.50% – 1.10%)
- **Total Potassium ($K_2O$ equivalent):** $1.80\%$ (range 1.30% – 2.40%)
- **Total Organic Carbon ($TOC$):** $\approx 30.0\%$ ($C:N$ ratio stabilized between $15:1$ and $20:1$)

Gross nutrient contents recovered in finished compost:
$$N_{gross} \ (\text{kg}) = M_{compost, dry} \times \frac{\%N}{100}$$
$$P_{gross} \ (\text{kg } P_2O_5) = M_{compost, dry} \times \frac{\%P_2O_5}{100}$$
$$K_{gross} \ (\text{kg } K_2O) = M_{compost, dry} \times \frac{\%K_2O}{100}$$

### 3.3 First-Season Agronomic Bioavailability / Mineralization Factors

Crucially, organic nutrients in compost are bound in organic compounds and are released gradually through soil microbial mineralization. Total elemental content must **never** be equated with immediate chemical fertilizer availability. The CropGuard calculator explicitly applies reviewed first-season availability factors ($f_{avail}$):

1. **Nitrogen Availability Factor ($f_{avail, N} = 0.30$):**  
   Approximately 25%–35% of organic nitrogen is mineralized into plant-available ammonium ($NH_4^+$) and nitrate ($NO_3^-$) during the first crop season (Singh et al., 2018; IARI, 2021). The remaining 70% enriches the soil organic matter pool, providing residual fertility across subsequent cycles.
2. **Phosphorus Availability Factor ($f_{avail, P} = 0.50$):**  
   Approximately 45%–55% of phosphorus becomes plant-available orthophosphate ($H_2PO_4^-$, $HPO_4^{2-}$) in season 1, assisted by organic acids chelation.
3. **Potassium Availability Factor ($f_{avail, K} = 0.80$):**  
   Potassium in plant tissues exists primarily as soluble ionic $K^+$ in cell vacuoles and is not tied into complex structural lignins. Consequently, 75%–85% of compost potassium is readily exchangeable and plant-available in the first season.

$$\text{Plant-Available Nutrients (kg):}$$
$$N_{avail} = N_{gross} \times 0.30$$
$$P_{avail} = P_{gross} \times 0.50$$
$$K_{avail} = K_{gross} \times 0.80$$

### 3.4 Commercial Chemical Fertilizer Substitution & Economic Valuation

To translate biological nutrient mass into farmer-comprehensible economic metrics, plant-available nutrients are mapped directly to standard commercial fertilizer bags sold in India:

1. **Urea ($46\% \text{ N}$, 45 kg bag):**
   $$\text{N content per bag} = 45 \text{ kg} \times 0.46 = 20.7 \text{ kg N}$$
   $$\text{Equivalent Urea Bags} = \frac{N_{avail}}{20.7}$$
2. **DAP — Di-ammonium Phosphate ($18\% \text{ N}, 46\% P_2O_5$, 50 kg bag):**
   $$\text{P}_2\text{O}_5 \text{ content per bag} = 50 \text{ kg} \times 0.46 = 23.0 \text{ kg } P_2O_5$$
   $$\text{Equivalent DAP Bags} = \frac{P_{avail}}{23.0}$$
   *(Note: DAP also supplies 9.0 kg N per bag, which contributes to baseline N needs).*
3. **MOP — Muriate of Potash ($60\% K_2O$, 50 kg bag):**
   $$K_2O \text{ content per bag} = 50 \text{ kg} \times 0.60 = 30.0 \text{ kg } K_2O$$
   $$\text{Equivalent MOP Bags} = \frac{K_{avail}}{30.0}$$

#### Economic Valuation (Subsidized Indian Retail Prices, 2024–2026):
- Urea (Neem-coated, 45 kg bag): ₹266.50 / bag ($\approx ₹270$)
- DAP (50 kg bag): ₹1,350.00 / bag
- MOP (50 kg bag): ₹1,700.00 / bag

$$\text{Gross Fertilizer Savings (₹)} = (\text{Urea Bags} \times 270) + (\text{DAP Bags} \times 1,350) + (\text{MOP Bags} \times 1,700)$$

---

## 4. Stream 2: Mulching & Soil Moisture Retention Quantification

### 4.1 Agronomic Mechanics of Surface Mulch

Surface residue retention (e.g., using Happy Seeder / Super Seeder in paddy straw or surface vine mulching in tomato inter-rows) acts as a physical barrier at the soil-atmosphere interface. It provides three primary agronomic benefits:
1. **Radiation Shielding & Thermal Buffering:** Prevents direct solar radiation from heating the topsoil, dampening maximum daytime soil temperatures by 2.5°C to 5.0°C during hot summer/Rabi months (Prihar et al., PAU; Jalota & Arora, 2002).
2. **Vapor Transfer Resistance:** Breaks the boundary layer wind shear and restricts vapor escape from capillary soil pores, drastically cutting evaporative losses ($E$) while maintaining transpiration ($T$).
3. **Weed Seedling Suppression:** Blocks photosynthetic active radiation (PAR), suppressing weed seed germination by 45%–65% and reducing competition for soil moisture.

### 4.2 Optimal Mulch Application Density & Land Coverage

Peer-reviewed agronomic trials (Choudhury et al., 2014; Sidhu et al., 2015; PAU) indicate that optimal physical soil protection is achieved at a dry mulch application rate of:
$$\text{Target Mulch Density } (\rho_{mulch}) = 3.5 \text{ to } 5.0 \text{ t dry biomass / hectare } (1.4 \text{ to } 2.0 \text{ t / acre})$$

$$\text{Effective Land Coverage Area (ha)} = \frac{R_{dry, suitable}}{\rho_{mulch}}$$

### 4.3 Evaporation Suppression & Irrigation Water Conservation

- In unstrawed, bare-soil fields, soil evaporation accounts for 30% to 50% of total seasonal crop evapotranspiration ($ET$) during early to mid vegetative stages.
- Surface straw mulching at $\ge 4.0 \text{ t/ha}$ reduces bare-soil water evaporation by **25% to 40%** (mean $\mathbf{32.5\%}$).
- In empirical field measurements across northern and peninsular India, straw mulching conserves between **50 mm and 85 mm of irrigation depth** over the growing season (mean $\mathbf{65 \text{ mm}}$ of effective water depth).

#### Volumetric Water Savings Formulations:
Since $1 \text{ mm of water depth over } 1 \text{ hectare} = 10 \text{ m}^3 = 10,000 \text{ liters}$:
$$\text{Water Saved per Hectare} = 65 \text{ mm} \times 10 \text{ m}^3/\text{mm} = 650 \text{ m}^3/\text{ha} = 650,000 \text{ liters/ha}$$
$$\text{Water Saved per Acre} = 650,000 \times 0.404686 \approx 263,000 \text{ liters/acre}$$

$$\text{Total Volumetric Water Conserved} = \text{Land Coverage (ha)} \times 650 \text{ m}^3 = \text{Land Coverage (ha)} \times 650,000 \text{ liters}$$

#### Irrigation Cycles Avoided:
In traditional flood/surface furrow irrigation, a standard irrigation depth is approximately 50–70 mm. In drip-irrigated tomato fields, seasonal water application is reduced by 15%–22%. Therefore, seasonal water savings of 65 mm equate to:
$$\text{Irrigation Cycles Avoided} = \mathbf{1.0 \text{ to } 1.5 \text{ full irrigation rounds}}$$
This directly saves diesel/electric pumping energy, reduces groundwater depletion, and mitigates salinity build-up.

---

## 5. Stream 3: Biochar & Carbon Sequestration Quantification

### 5.1 Pyrolysis Conversion Kinetics & Biochar Yield

Biochar is produced through thermochemical decomposition of biomass under oxygen-depleted or oxygen-limited conditions (slow pyrolysis at 400°C–600°C in batch retorts, pyrolyzers, or flame-curtain kilns).
- **Biochar Mass Yield ($Y_{BC}$):** For lignocellulosic residues (rice straw, cotton stalks, woody tomato vines), dry mass conversion yield ranges from 28% to 34% (default $\mathbf{0.30 \text{ t biochar / t dry residue}}$) (Lehmann & Joseph, 2015; Purakayastha et al., ICAR-IARI, 2019).
$$M_{biochar} = R_{dry, suitable} \times Y_{BC} = R_{dry, suitable} \times 0.30$$

### 5.2 Organic Carbon Content & Stability / Permanence Factor ($F_{perm}$)

Unlike unpyrolyzed residues that rapidly decompose into $CO_2$ via microbial respiration within 1–3 years, biochar consists of highly stable polycyclic aromatic carbon structures resistant to microbial attack.

1. **Organic Carbon Fraction ($C_{org}$):**
   - Rice straw biochar: $65\% - 72\%$ (due to 15%–20% biogenic silica ash content).
   - Tomato/cotton stalk biochar: $70\% - 78\%$.
   - Standard conservative default: $\mathbf{70.0\% \text{ C}}$ ($C_{org} = 0.70$).
2. **Permanence Factor ($F_{perm}$):**
   - In accordance with the **IPCC 2019 Refinement to the 2006 IPCC Guidelines for National Greenhouse Gas Inventories** (Volume 4, Chapter 5, Appendix 4: *Method for estimating the change in mineral soil organic carbon stocks from biochar amendments*), the fraction of biochar carbon persisting in soil after 100 years ($F_{perm}$) is parameterized by the molar $H/C_{org}$ ratio:
     - For pyrolyzers operating at $\ge 450^\circ\text{C}$ producing biochar with $H/C_{org} \le 0.40$ (EBC / Puro.earth certified grade), default $\mathbf{F_{perm} = 0.80}$ (80% persistence over 100 years in temperate and subtropical croplands; 65%–80% in warm tropical soils).

### 5.3 Net Sequestered Carbon Dioxide Equivalent ($tCO_2e$)

Applying the stoichiometric molecular weight ratio of carbon dioxide to elemental carbon ($\frac{MW_{CO_2}}{MW_C} = \frac{44.01}{12.011} \approx 3.667$):
$$\Delta C_{stable} \ (\text{tonnes C}) = M_{biochar} \times C_{org} \times F_{perm}$$
$$\text{Net } CO_2e \text{ Sequestered (tonnes)} = \Delta C_{stable} \times \frac{44}{12}$$

#### Numerical Derivation per Dry Tonne of Residue:
For 1.0 tonne of dry crop residue:
- $M_{biochar} = 1.0 \times 0.30 = 0.30 \text{ tonnes biochar}$
- $\Delta C_{stable} = 0.30 \times 0.70 \times 0.80 = 0.168 \text{ tonnes stable carbon}$
- $\text{Net } CO_2e = 0.168 \times 3.667 = \mathbf{0.616 \text{ t } CO_2e \text{ sequestered per dry tonne residue}}$
- Relative to biochar output: $\frac{0.616}{0.30} = \mathbf{2.053 \text{ t } CO_2e \text{ sequestered per tonne biochar}}$.

### 5.4 Avoided Open-Burning Baseline Emissions

In addition to durable underground carbon storage, diverting residues away from open-field burning eliminates severe atmospheric emissions. Based on IPCC Tier 2 emission factors and IARI combustion inventories (Pathak et al., 2012; Gadde et al., 2009; Jain et al., 2014), burning 1 dry tonne of paddy straw emits:
- Carbon dioxide ($CO_2$): $1,460 \text{ kg}$
- Carbon monoxide ($CO$): $60 \text{ kg}$
- Methane ($CH_4$, $GWP_{100} = 28$): $3.0 \text{ kg} \implies 84.0 \text{ kg } CO_2e$
- Nitrous oxide ($N_2O$, $GWP_{100} = 265$): $0.08 \text{ kg} \implies 21.2 \text{ kg } CO_2e$
- Particulate matter ($PM_{2.5} / PM_{10}$): $6.5 \text{ kg}$ (severe respiratory smog hazard)
- Polycyclic aromatic hydrocarbons & black carbon: Significant aerosol warming forcing.

Total avoided greenhouse gas emissions from burning: $\approx \mathbf{1.565 \text{ t } CO_2e \text{ avoided per dry tonne}}$.
Combined global climate benefit (Sequestration + Avoided Burning) $\approx \mathbf{2.18 \text{ t } CO_2e \text{ per dry tonne residue}}$.

### 5.5 Carbon Removal Credit Economics (Voluntary Carbon Market)

In verified carbon markets (e.g., Puro.earth $CO_2$ Removal Certificates — CORCs, Verra VCS Methodology VM0044, Isometric), biochar carbon removal certificates trade at premium rates reflecting their durable permanence ($>100$ years):
- Global spot prices: \$30 to \$90 per $tCO_2e$ (₹2,500 – ₹7,500).
- Conservative farm-gate / aggregator credit valuation in India: ₹1,500 to ₹2,500 per $tCO_2e$.
$$\text{Potential Carbon Credit Value (₹)} = \text{Net } CO_2e \times ₹1,800$$
*(Yielding approximately ₹1,100 in potential carbon credit value per dry tonne of residue converted).*

---

## 6. Agronomic Pathogen Carryover & Pathway Suitability Rules

A fundamental principle highlighted in the CropGuard Technical Specification is:  
> *"Suitability must consider residue type, contamination, disease carryover, crop/soil needs, process conditions and local rules. Do not imply that every residue is appropriate for all pathways."*

The Recover module dynamically integrates with CropGuard's disease screening and risk engine to enforce the following deterministic agronomic rules:

| Condition / Symptom | Composting Suitability | Mulching Suitability | Biochar Suitability | Scientific Rationale & Agronomic Advisory |
| :--- | :--- | :--- | :--- | :--- |
| **Clean Residue (No disease detected)** | **Suitable (100%)** | **Suitable (100%)** | **Suitable (100%)** | Residue is ideal for all circular pathways. Farmer can freely prioritize compost, mulch, or biochar based on operational needs. |
| **Late Blight (*Phytophthora infestans*)** | **Suitable only with thermophilic phase** ($\ge 55^\circ\text{C}$ for $\ge 15$ d) | **UNSUITABLE (0% - Strictly Prohibited)** | **Highly Suitable (100%)** | *P. infestans* sporangia and oospores survive on fresh vegetative tissue. Surface mulching infects emerging seedlings and neighboring fields. High-heat pyrolysis ($>450^\circ\text{C}$) or thermophilic composting kills all viable inoculum. |
| **Early Blight / Septoria Leaf Spot** | **Suitable with managed compost turning** | **Restricted / Unsuitable for Solanaceae plots** | **Highly Suitable (100%)** | Fungal conidia persist on surface mulch. If mulched, must only be used on non-host crops (e.g., cereals/legumes), never replanted tomato beds. Pyrolysis completely sterilizes residue. |
| **Bacterial Spot (*Xanthomonas spp.*)** | **Suitable (thermophilic composting)** | **UNSUITABLE (0% - Strictly Prohibited)** | **Highly Suitable (100%)** | Bacteria survive in dry crop debris and are easily dispersed by rain splash and sprinkler irrigation. Mulching guarantees disease recurrence. |
| **Paddy Blast / Bacterial Leaf Blight** | **Suitable (Pusa Decomposer compost)** | **Suitable only for non-rice Rabi crop** (e.g. wheat / mustard) | **Highly Suitable (100%)** | Sclerotia and bacterial slime survive on unburned straw. In-situ retention is acceptable for subsequent wheat crops (Happy Seeder), but recycling onto immediate paddy nurseries carries risk. |

---

## 7. Comparative Summary of the Three Streams

The table below summarizes the technical, biological, and economic outputs of processing **1.0 tonne of oven-dry clean paddy straw residue**:

| Metric / Dimension | Stream 1: Composting | Stream 2: Mulching | Stream 3: Biochar |
| :--- | :--- | :--- | :--- |
| **Primary Process Mechanism** | Aerobic thermophilic decomposition | Surface physical soil barrier | Oxygen-limited slow pyrolysis |
| **Usable Output Produced** | $\approx 714 \text{ kg}$ finished moist compost | $\approx 1,000 \text{ kg}$ retained surface mulch | $\approx 300 \text{ kg}$ high-carbon biochar |
| **Key Direct Agronomic Benefit** | Soil microbial enrichment & macronutrients | Soil evaporation reduction & thermal buffering | Permanent soil structure amendment & CEC boost |
| **Quantified Nutrient Credit** | $10.7 \text{ kg N}$, $5.7 \text{ kg } P_2O_5$, $12.8 \text{ kg } K_2O$ | Minor immediate nutrient release | Trace immediate N; high Si and K ash fraction |
| **Plant-Available Nutrients (Yr 1)**| $3.2 \text{ kg N}$, $2.9 \text{ kg } P_2O_5$, $10.3 \text{ kg } K_2O$ | Delayed (post-decomposition) | Negligible N release (long-term matrix) |
| **Equivalent Commercial Fertilizer**| 0.16 bags Urea, 0.12 bags DAP, 0.34 bags MOP | Energy & irrigation electricity savings | Fertilizer retention enhancer (reduced leaching) |
| **Water Resource Conservation** | Indirect (humus water-holding capacity) | **$650,000 \text{ liters/ha}$ ($\approx 65 \text{ mm}$ depth)** | Long-term soil water-holding capacity |
| **Irrigation Rounds Saved** | N/A | **1.0 to 1.5 irrigation events** | Indirect long-term |
| **Carbon Sequestration** | Moderate transient SOC (humus) | Transient soil organic matter ($<2$ years) | **$\mathbf{0.616 \text{ t } CO_2e}$ durable storage ($>100$ yrs)** |
| **Avoided Open-Burning GHG** | $1.56 \text{ t } CO_2e$ avoided | $1.56 \text{ t } CO_2e$ avoided | $1.56 \text{ t } CO_2e$ avoided + $0.62 \text{ t } CO_2e$ sequestered |
| **Estimated Direct Economic Value** | ₹800 – ₹1,200 (fertilizer substitution) | ₹1,000 – ₹1,800 (pumping + weed control) | ₹950 – ₹1,550 (carbon removal certificate) |
| **Process Duration** | 20–30 days (with bio-decomposer) | Immediate upon harvest | 2–6 hours (pyrolysis cycle) |
| **Disease Inactivation** | High (if temperature $\ge 55^\circ\text{C}$) | **None (carries surface pathogens)** | **Complete (100% thermal sterilization)** |

---

## 8. Client-Side Nutrient Ledger & Farm Circularity Index

The offline-first Recover page records first-season plant-available compost credits
as farm-scoped ledger entries. Only batches assigned to composting create N, $P_2O_5$,
and $K_2O$ credits. A planting-cycle plan accepts the farmer's required nutrient
quantities in kilograms, allocates unspent credits oldest-first, and records both
the applied amounts and the remaining inputs to source. Credit grants and cycle
plans are persisted together in IndexedDB; deleting a residue display record does
not erase the nutrient audit trail.

The client-side **Farm Circularity Index (FCI)** is an indicative 0–100 score, not
a certified or externally standardized sustainability rating. Its weighted score is:

$$
\text{FCI} = 0.30R + 0.40N + 0.15W + 0.15C
$$

where each component is capped at 100:

- $R$: suitable dry residue recorded for recovery divided by its gross dry residue.
- $N$: mean of the nutrient-specific shares of generated first-season N, $P_2O_5$,
  and $K_2O$ credits subsequently applied to planting plans (nutrients with no
  generated credits are omitted).
- $W$: water saved by recorded mulch batches divided by the modeled mulch-water
  potential for recorded batches.
- $C$: durable biochar $CO_2e$ recorded divided by modeled durable-carbon potential
  for recorded batches.

An undefined component with no recorded denominator contributes zero. The
dashboard shows the component scores and underlying recorded outcomes so farmers
can interpret the index rather than treating it as a fertilizer recommendation.

---

## 9. Comprehensive Scientific Sources & Citations

1. **Food and Agriculture Organization (FAO):**
   - *Crop Residues and Other Alternative Feeds for Animal Production.* FAO Animal Production and Health Guidelines, Rome.
   - *Plant pests and diseases threaten global food security.* 2021. [FAO Newsroom](https://www.fao.org/newsroom/detail/plant-pests-and-diseases-threaten-global-food-security/en).
2. **Indian Agricultural Research Institute (ICAR-IARI):**
   - Pathak, H., Bhatia, A., & Jain, N. (2012). *Carbon footprint of crop production in India.* Current Science, 102(3), 470–476.
   - Pathak, H., et al. (2010). *Crop Residues: Management with Knowledge.* Indian Agricultural Research Institute, New Delhi, pp. 1–32.
   - IARI (2021). *Pusa Decomposer: Technology for In-situ and Ex-situ Decomposition of Crop Residue.* Technology Information Bulletin, ICAR-IARI, New Delhi.
3. **Intergovernmental Panel on Climate Change (IPCC):**
   - IPCC (2019). *2019 Refinement to the 2006 IPCC Guidelines for National Greenhouse Gas Inventories.* Calvo Buendia, E. et al. (eds). Volume 4: Agriculture, Forestry and Other Land Use, Chapter 5: Cropland, Appendix 4: Method for estimating the change in mineral soil organic carbon stocks from biochar amendments. IGES, Japan.
4. **Ministry of New and Renewable Energy (MNRE), Government of India:**
   - National Biomass Resource Assessment & Biomass Atlas of India (2018). *Crop-to-Residue Ratios and Surplus Biomass Factors across Agro-climatic Zones.* MNRE, New Delhi.
5. **Punjab Agricultural University (PAU) & Regional Studies:**
   - Prihar, S. S., Sandhu, K. S., & Khera, K. L. (1996). *Potential of straw mulching for soil water conservation in the Indo-Gangetic Plains.* Soil & Tillage Research, 37(1), 1–14.
   - Jalota, S. K., & Arora, V. K. (2002). *Model-based assessment of water use efficiency with straw mulch under varying rainfall regimes.* Agricultural Water Management, 57(1), 41–56.
   - Sidhu, H. S., Singh, M., Humphreys, E., et al. (2015). *The Happy Seeder enables direct drilling of wheat into rice stubble: A review.* Australian Journal of Agricultural Research, 58(8), 701–710.
6. **Peer-Reviewed Biochar & Soil Carbon Literature:**
   - Lehmann, J., & Joseph, S. (2015). *Biochar for Environmental Management: Science, Technology and Implementation (2nd Edition).* Routledge, London.
   - Purakayastha, T. J., et al. (2019). *Preparation and characterization of biochar from paddy straw and its effect on soil properties.* Indian Journal of Agricultural Sciences, 89(4), 623–628.
   - Hiloidhari, M., Das, D., & Baruah, D. C. (2014). *Crop residue biomass in India: Estimation and contribution to energy and greenhouse gas mitigation.* Renewable and Sustainable Energy Reviews, 32, 504–516. [doi:10.1016/j.rser.2014.01.025](https://doi.org/10.1016/j.rser.2014.01.025).
   - Gadde, B., Bonnefoy, C., Menke, C., & Bonjour, S. (2009). *Air pollutant emissions from rice straw open field burning in India, Thailand and the Philippines.* Environmental Pollution, 157(5), 1554–1558.
7. **Standards & Voluntary Carbon Market Methodologies:**
   - European Biochar Certificate (EBC) (2023). *Guidelines for a Sustainable Production of Biochar.* Carbon Standards International, Basel.
   - Puro.earth (2022). *Biochar Methodology: Carbon Dioxide Removal from Biomass via Pyrolysis.* Puro Standard, Helsinki.
   - Verra VCS (2022). *Methodology for Biochar Utilization in Soil and Non-Soil Applications (VM0044).* Verra, Washington D.C.
