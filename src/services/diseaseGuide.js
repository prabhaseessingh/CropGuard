import englishGuide from '../../disease_prevention_and_best_practises/rice-disease-guide-en.md?raw';
import hindiGuide from '../../disease_prevention_and_best_practises/rice-disease-guide-hi.md?raw';
import punjabiGuide from '../../disease_prevention_and_best_practises/rice-disease-guide-pa.md?raw';
import bengaliGuide from '../../disease_prevention_and_best_practises/rice-disease-guide-bn.md?raw';
import tamilGuide from '../../disease_prevention_and_best_practises/rice-disease-guide-ta.md?raw';

const sourceByLanguage = {
  en: englishGuide,
  hi: hindiGuide,
  pa: punjabiGuide,
  bn: bengaliGuide,
  ta: tamilGuide,
};

const diseaseSectionIndex = {
  rice_blast: 0,
  blast: 0,
  brown_spot: 1,
  bacterial_leaf_blight: 2,
  rice_bacterial_leaf_blight: 2,
  rice_tungro: 3,
  tungro: 3,
  sheath_blight: 4,
  rice_hispa: 5,
  hispa: 5,
  rice_scald: 6,
  leaf_scald: 6,
  scald: 6,
};

function cleanMarkdown(value) {
  return value
    .replace(/^\*\*(.+?)\*\*:?\s*/, '$1: ')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/::/g, ':')
    .trim();
}

function parseGuide(markdown) {
  const lines = markdown.split(/\r?\n/);
  const guide = { title: '', intro: '', warning: '', sections: [] };
  let current = null;
  let paragraph = [];
  let list = [];
  let inWarning = false;
  let inIgnoredSection = false;

  const flushParagraph = () => {
    if (paragraph.length && current) {
      const text = cleanMarkdown(paragraph.join(' '));
      if (!/research report|adapted from|\.pdf\)|docs\//i.test(text)) {
        current.paragraphs.push(text);
      }
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list.length && current) {
      current.actions.push(...list.map(cleanMarkdown).filter((item) => !/research report|adapted from|\.pdf\)|docs\//i.test(item)));
      list = [];
    }
  };

  lines.forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushList();
      return;
    }
    if (line.startsWith('# ') && !guide.title) {
      guide.title = cleanMarkdown(line.slice(2));
      return;
    }
    if (line.startsWith('###')) {
      inIgnoredSection = true;
      return;
    }
    if (line.startsWith('## ') || line.startsWith('# ')) {
      inIgnoredSection = false;
    }
    if (inIgnoredSection) return;
    if (/research report|adapted from|\.pdf\)|docs\//i.test(line)) return;

    if (line.startsWith('> ')) {
      guide.warning += `${guide.warning ? ' ' : ''}${cleanMarkdown(line.slice(2))}`;
      inWarning = true;
      return;
    }
    if (inWarning && !line.startsWith('> ')) inWarning = false;
    if (line.startsWith('## ')) {
      flushParagraph();
      flushList();
      current = { title: cleanMarkdown(line.slice(3)), paragraphs: [], actions: [] };
      guide.sections.push(current);
      return;
    }
    if (!current) {
      if (line.startsWith('*') && line.endsWith('*')) guide.intro = cleanMarkdown(line);
      return;
    }
    if (line.startsWith('- ')) {
      flushParagraph();
      list.push(line.slice(2));
      return;
    }
    if (!line.startsWith('*') && !line.startsWith('---')) paragraph.push(line);
  });

  flushParagraph();
  flushList();
  guide.warning = cleanMarkdown(guide.warning);
  return guide;
}

export function getDiseaseGuide(language) {
  const code = language?.split('-')[0]?.toLowerCase();
  return parseGuide(sourceByLanguage[code] || sourceByLanguage[language] || sourceByLanguage.en);
}

export function getDiseaseTreatment(language, diseaseLabel) {
  const code = language?.split('-')[0]?.toLowerCase();
  const sectionIndex = diseaseSectionIndex[diseaseLabel];
  if (sectionIndex == null) return '';
  const section = getDiseaseGuide(code).sections[sectionIndex];
  return section?.actions.at(-1) || '';
}
