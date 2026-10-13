import { calculateAllRisks } from '../src/services/risk/riskEngine.js';
const show = (name, inp) => {
  console.log('\n== ' + name);
  for (const r of calculateAllRisks(inp)) console.log(r.disease.padEnd(24), String(r.score).padStart(5), String(r.band).padEnd(7), r.confidence.padEnd(12), r.capped ? 'CAPPED' : '', r.multiplier);
};
show('nothing but defaults (v1 would say HIGH blast)', {});
show('v1 default values given explicitly (blast should be 75)', { solarRadiation: 330, rhMorningPct: 85, tempMinC: 22, leafWetnessHours: 6 });
const monsoon = { tempMinC: 25, tempMaxC: 32, rhMorningPct: 95, rhEveningPct: 85, rainfallMm: 60, windSpeed: 12, solarRadiation: 200, sunshineHours: 2, leafWetnessHours: 10, nitrogenKgHa: 130, cultivarResistance: 'susceptible', denseCanopy: true, standingWater: true };
show('humid monsoon, no pest observation', monsoon);
show('humid monsoon + many leafhoppers + infected neighbour', { ...monsoon, observations: { vectorSeen: 'many', neighbourInfected: true } });
show('arid', { tempMinC: 18, tempMaxC: 38, rhMorningPct: 45, rhEveningPct: 25, rainfallMm: 0, windSpeed: 8, solarRadiation: 600, sunshineHours: 10, leafWetnessHours: 0, nitrogenKgHa: 90 });
show('partial: temp + RH only', { tempMinC: 22, tempMaxC: 31, rhMorningPct: 92, rhEveningPct: 70 });
