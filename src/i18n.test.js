import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import i18n, { SUPPORTED_LANGUAGES } from './i18n.js';

const sourceRoot = path.dirname(fileURLToPath(import.meta.url));
const resources = i18n.options.resources;
const guideDirectory = path.resolve(sourceRoot, '..', 'disease_prevention_and_best_practises');

test('supported language selector matches the configured locale resources', () => {
  assert.deepEqual(
    SUPPORTED_LANGUAGES.map(({ code }) => code),
    Object.keys(resources),
  );
});

test('all configured locales provide every English translation', () => {
  const englishKeys = Object.keys(resources.en.translation);

  for (const { code } of SUPPORTED_LANGUAGES) {
    const missingKeys = englishKeys.filter((key) => !(key in resources[code].translation));
    assert.deepEqual(missingKeys, [], `${code} is missing translations`);
  }
});

test('application and page translation calls resolve in every supported locale', () => {
  const pageDirectory = path.join(sourceRoot, 'pages');
  const sourceFiles = [
    path.join(sourceRoot, 'App.jsx'),
    ...readdirSync(pageDirectory)
      .filter((filename) => filename.endsWith('.jsx'))
      .map((filename) => path.join(pageDirectory, filename)),
  ];
  const translationKeys = new Set();

  for (const filename of sourceFiles) {
    const source = readFileSync(filename, 'utf8');
    for (const [, key] of source.matchAll(/\bt\(\s*['"]([^'"]+)['"]/g)) {
      translationKeys.add(key);
    }
  }

  for (const { code } of SUPPORTED_LANGUAGES) {
    const missingKeys = [...translationKeys].filter((key) => !(key in resources[code].translation));
    assert.deepEqual(missingKeys, [], `${code} has untranslated application or page strings`);
  }
});

test('every supported locale has a rice guide covering the same disease set', () => {
  const expectedSections = 8;
  const englishDiseaseHeadings = [
    'Rice Blast',
    'Brown Spot',
    'Bacterial Leaf Blight',
    'Rice Tungro',
    'Sheath Blight',
    'Rice Hispa',
    'Rice Leaf Scald',
  ];

  for (const { code } of SUPPORTED_LANGUAGES) {
    const filename = path.join(guideDirectory, `rice-disease-guide-${code}.md`);
    const guide = readFileSync(filename, 'utf8');

    assert.match(guide, /^# .+/m, `${code} guide should have a title`);
    assert.match(guide, /^> .+/m, `${code} guide should include a safety note`);
    assert.equal(
      (guide.match(/^## /gm) || []).length,
      expectedSections,
      `${code} guide should contain seven diseases and a general-practices section`,
    );
    assert.doesNotMatch(guide.split('\n')[0], /tomato|टमाटर|ਟਮਾਟਰ|টমেটো|தக்காளி/i);
    if (code === 'en') {
      for (const heading of englishDiseaseHeadings) {
        assert.ok(guide.includes(heading), `English guide should include ${heading}`);
      }
    }
  }
});
