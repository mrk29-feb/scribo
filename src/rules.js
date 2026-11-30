// =====================================================================
// RULE DATA. Edit this file to add words or patterns; no other file
// needs to change. Every regex must use the "g" flag.
// Labels: OTOMATIS (safe auto-fix), SARAN (suggestion), PENANDA (flag)
// =====================================================================

// ---- Domain whitelist (lowercase). Never flagged as misspellings. ----
export const WHITELIST = `
car cars aar ar pre-event post-event post-announcement wilcoxon signed-rank t-test
garch egarch tgarch midas arch gpr gepu emh semi-strong time-varying out-of-sample in-sample
pls-sem smartpls htmt ave vif srmr nfi plspredict fornell larcker fornell-larcker cronbach bootstrapping bootstrapped blindfolding micom vaf harman likert
fem rem gmm blundell hausman hansen xtabond2 winsorizing winsorized winsorize winsorization ardl var vecm adf kpss 2sls did stock-yogo sarima arima arimax
esg roa roe lev btm book-to-market small-cap large-cap mid-cap ftse msci gfc asean bimp-eaga tobin's
kalimantan samarinda balikpapan kutai kartanegara ikn msme msmes umkm ojk brida mulawarman bontang berau paser kaltim pad pkb bbnkb pbbkb opsen grdp
e.g i.e cf vs etc et al ibid n.d pp vol obs std dev
sd se ci df ols iv f-statistic z-score t-statistic p-value p-values
stata eviews spss nvivo bloomberg refinitiv eikon datastream orbis scopus scite wsj
imf oecd wto bis bps jel gics isic sic naics
heteroskedasticity heteroscedasticity homoskedasticity endogeneity exogeneity autocorrelation multicollinearity
stationarity cointegration cointegrated heterogeneity heterogeneous
fintech fintechs geopolitical macroeconomic microeconomic sociodemographic
covariates covariate regressor regressors regressand dummies
priori posteriori ceteris paribus ad hoc per se vis
tariff tariffs postponement deferral
skewness kurtosis leptokurtic platykurtic collinearity sectoral lockdown lockdowns tercile terciles quintile quintiles decile deciles
heterotrait monotrait heterotrait-monotrait operationalized operationalize operationalization curation purposive amidst tradable frictionless
complementarity multifactor feedstock feedstocks intraday endogenous exogenous nonlinearity unrotated representativeness generalizability
proxied interpretable dimensionality diversifiable connectedness rigidities interdependencies intergenerational
premia digitalization digitalisation disaggregated acculturative
autoregressive univariate multivariate bivariate megaproject megaprojects archipelagic codebook hydrographic retribusi stressor stressors transhipment
decarbonization decarbonisation capita meso psychosocial boomtown bibliometric configurational maladaptive substitutively complementarily reputational
www size cash age growth beta liq div sec dpr tobinq
`.trim().split(/\s+/);

// Acronyms that never need a definition in the text.
export const COMMON_ACRONYMS = 'US UK USA EU UN GDP CEO IPO OLS COVID ESG ID OK II III IV VI JEL DOI ORCID URL PDF'.split(' ');

// a/an before acronyms: letters whose spoken name starts with a vowel sound.
export const AN_LETTERS = 'AEFHILMNORSX';
// Acronyms read as words (override the letter rule).
export const ACRONYM_AS_WORD = { ASEAN: 'an', NATO: 'a', GARCH: 'a', MIDAS: 'a', ARDL: 'an', OPEC: 'an', SARIMA: 'a', ARIMA: 'an', ARIMAX: 'an', UMKM: 'a', OJK: 'an', IKN: 'an' };

// ---- Layer 2: commonly confused words (G02) ----
export const CONFUSABLES = [
  [/\b(an|the|positive|negative|significant|adverse|direct|indirect|strong|weak|main|net|total|causal|spillover) affect\b/gi, m => m[0].replace(/affect$/i, 'effect')],
  [/\b(more|less|greater|higher|lower|larger|smaller|better|worse|rather|fewer|stronger|weaker) then\b/gi, m => m[0].replace(/then$/i, 'than')],
  [/\bprinciple components?\b/gi, m => m[0].replace(/principle/i, 'principal')],
  [/\bcompliment(s|ary|ed|ing)?\b/gi, m => m[0].replace(/compli/i, 'comple')],
  [/\brisk[- ]adverse\b/gi, () => 'risk-averse'],
  [/\bweather or not\b/gi, () => 'whether or not'],
  [/\bit's\b/gi, () => ['it is', 'its']],
];

// ---- Layer 2: subject-verb agreement and number (G03) ----
const VERB_PL = { shows: 'show', indicates: 'indicate', suggests: 'suggest', reveals: 'reveal', demonstrates: 'demonstrate', confirms: 'confirm', implies: 'imply', highlights: 'highlight', is: 'are', was: 'were', has: 'have' };
export const AGREEMENT = [
  [/(?<!\b(?:of|in|on|from|with|to|by|for|across|among|between|about|that|and) )\b(the|these|our|those|such) (results|findings|studies|firms|coefficients|estimates|outcomes|values|returns) (shows|indicates|suggests|reveals|demonstrates|confirms|implies|highlights|is|was|has)\b/gi,
    m => `${m[1]} ${m[2]} ${VERB_PL[m[3].toLowerCase()]}`],
  [/\b(this) (results|findings|studies|firms|variables|coefficients|countries|markets)\b/gi, m => `${m[1][0] === 'T' ? 'These' : 'these'} ${m[2]}`],
  [/\b(these|those) (result|finding|study|firm|variable|coefficient|country|market)\b(?![-\w’'])/gi, m => `${m[1]} ${m[2]}s`.replace(/ys$/, 'ies')],
  [/\bthe number of \w+ (are|were)\b/gi, m => m[0].replace(/are$/, 'is').replace(/were$/, 'was')],
];

// ---- Layer 2: uncountable nouns pluralised (G04) ----
export const UNCOUNTABLE = [
  [/\bresearches\b(?= (?:on|in|have|has|show|find|found|suggest|indicate|reveal|are|were)\b)/gi, () => ['studies', 'research']],
  [/\b(evidences|informations|knowledges|advices|equipments|feedbacks|softwares)\b/gi, m => m[1].replace(/s$/i, '')],
];

// ---- Layer 2: Indonesian-English interference (G05) ----
export const CALQUES = [
  [/(?<!\b[Ii]t )\b([Cc])an be seen that\b/g, m => (m[1] === 'C' ? 'It' : 'it') + ' can be seen that'],
  [/\b(discuss|discusses|discussed|explain|explains|explained|mention|mentions|mentioned) about\b/gi, m => m[1]],
  [/\bcomprise(s|d)? of\b/gi, m => [`comprise${m[1] || ''}`, `consist${m[1] === 'd' ? 'ed' : (m[1] || '')} of`]],
  [/\bemphasi[sz]e(s|d)? on\b/gi, m => m[0].replace(/ on$/i, '')],
  [/\bmore (better|higher|lower|larger|smaller|stronger|weaker|greater|faster)\b/gi, m => m[1]],
  [/\b(?:the )?most (highest|lowest|largest|smallest|strongest|weakest|greatest|best|worst)\b/gi, m => (m[0].startsWith('the') ? 'the ' : '') + m[1]],
  [/\b(?:Although|Though|Even though)\b[^.]{3,200}?,\s*but\b/g, () => []],
  [/\bin the other hand\b/gi, () => 'on the other hand'],
  [/\bdespite of\b/gi, () => ['despite', 'in spite of']],
  [/\bregarding to\b/gi, () => 'regarding'],
  [/\bbased on the results?, it shows\b/gi, () => 'the results show'],
];
export const CALQUE_NOTES = { 7: 'Pola "Although ... but": hapus "but" secara manual' };

// ---- Layer 2: fixed academic phrases and word class (G09) ----
export const FIXED = [
  [/\bto the best our knowledge\b/gi, m => m[0][0] === 'T' ? 'To the best of our knowledge' : 'to the best of our knowledge'],
  [/\bin the term of\b/gi, () => 'in terms of'],
  [/\bwith respect of\b/gi, () => 'with respect to'],
  [/\b(we|they|this study|this paper|the study|the authors) (also |further |then )?(analysis|emphasis|hypothesis|synthesis)\b/gi,
    m => `${m[1]} ${m[2] || ''}${({ analysis: 'analyze', emphasis: 'emphasize', hypothesis: 'hypothesize', synthesis: 'synthesize' })[m[3].toLowerCase()]}`],
];

// ---- Layer 2: non-standard prepositions (G06) ----
export const PREPOSITIONS = [
  [/\bconsistent to\b/gi, () => 'consistent with'], [/\brelated with\b/gi, () => 'related to'], [/\bin line to\b/gi, () => 'in line with'],
  [/\bconsists? with\b/gi, m => m[0].replace(/with$/i, 'of')], [/\bfocus(es|ed|ing) to\b/gi, m => `focus${m[1]} on`],
  [/\b(impact|impacts) to\b/gi, m => `${m[1]} on`], [/\bdepends? (?:to|of)\b/gi, m => m[0].replace(/ (to|of)$/i, ' on')],
  [/\bbased from\b/gi, () => 'based on'], [/\binterested on\b/gi, () => 'interested in'],
  [/\bsimilar with\b/gi, () => 'similar to'], [/\bdifferent with\b/gi, () => 'different from'],
  [/\bcapable to\b/gi, () => 'capable of'], [/\bcontribute(s|d)? in\b/gi, m => `contribute${m[1] || ''} to`],
  [/\b(?:(?:will|may|might|could|can|would|should|to) result|resulted) to\b(?! be)/gi, m => m[0].replace(/to$/i, 'in')],
];

// ---- Layer 2: compound modifiers written without hyphens (G11) ----
// Only flagged when followed by a lowercase word (attributive use).
export const COMPOUNDS = [
  'in depth', 'out of sample', 'in sample', 'cross country', 'cross sectional', 'cross section', 'cross border', 'firm level', 'country level',
  'industry level', 'province level', 'high income', 'low income', 'middle income', 'large scale', 'small scale', 'real time', 'well being',
  'decision making', 'policy making', 'evidence based', 'data driven', 'risk adjusted', 'semi structured', 'trade exposed', 'state owned',
  'long term', 'short term', 'medium term', 'long run', 'short run', 'mixed method', 'multi level', 'multi country', 'two step', 'one step',
  'twelve month', 'six month', 'three year', 'five year', 'ten year', 'two year', 'one year',
];

// ---- Layer 4: author's own rules (ARIA), flags only ----
export const BANNED = /\b(delv(?:e|es|ed|ing) into|tapestr(?:y|ies)|crucial(?:ly)?|vital(?:ly)?|pivotal|multifaceted|underscor(?:e|es|ed|ing)|testament to)\b/gi;
export const BAD_OPENERS = /^(In recent years|It is worth noting that|It is important to note|As mentioned above|Many researchers have studied)/;
export const AVOID = /\b(This study aims to|In conclusion, it can be said that)\b/g;
export const CONNECTORS = /^(Furthermore|Moreover|Additionally)\b/;
export const LIMITS = { sentenceWords: 45, abstractWords: 200, totalMin: 6000, totalMax: 7000, refsMin: 25, refsMax: 35, conclusionParas: 2 };
export const ABSTRACT_LABELS = ['Purpose', 'Design/methodology/approach', 'Findings', 'Practical implications', 'Originality/value'];

// ---- Bank variasi: the author's recurring formula sentences ----
// Each variant keeps the captured slots, so content never changes.
export const BANK = [
  { id: 'B01', name: 'Pembuka uji robustness',
    re: /To ensure accurate and stable results, several additional tests were conducted(?<t> \([^)]*\))?\./g,
    variants: ['Several additional tests were conducted to verify that these results are accurate and stable${t}.',
      'To verify the stability of these estimates, a set of additional tests was performed${t}.',
      'The stability of the baseline estimates was examined through several additional tests${t}.'] },
  { id: 'B02', name: 'Penutup uji robustness',
    re: /Overall, the (?<f>[^.]+?) (?<v>remains|remain) unchanged across all robustness checks, confirming the reliability of our baseline results\./g,
    variants: ['Taken together, the ${f} ${v} unchanged across all robustness checks, which supports the reliability of the baseline results.',
      'Across all robustness checks, the ${f} ${v} unchanged, lending further support to the baseline results.',
      'The ${f} ${v} unchanged in every robustness check, which confirms that the baseline results are reliable.'] },
  { id: 'B03', name: 'Kalimat struktur artikel',
    re: /The remainder of this (?<w>paper|article|study) is organi[sz]ed as follows\./g,
    variants: ['The rest of this ${w} proceeds as follows.', 'The ${w} is structured as follows.', 'The remaining sections of this ${w} are arranged as follows.'] },
  { id: 'B04', name: 'Kalimat sumber data',
    re: /This study obtained data on (?<x>[^.]+?) from (?<s>[^.]+?) covering (?<n>[^.]+?) over the period (?<p>[^.]+?)\./g,
    variants: ['Data on ${x} were obtained from ${s}, covering ${n} over the period ${p}.',
      'The data on ${x} come from ${s} and cover ${n} over the period ${p}.',
      'We draw data on ${x} from ${s}, covering ${n} over the period ${p}.'] },
  { id: 'B05', name: 'Kalimat interaction term',
    re: /We construct the interaction term between (?<x>[^.]+?) and (?<z>[^.(]+?) \((?<xz>[^)]+)\) to examine whether the impact of (?<x2>[^.]+?) on (?<y>[^.]+?) is conditional on (?<z2>[^.]+?)\./g,
    variants: ['To test whether the impact of ${x2} on ${y} depends on ${z2}, we include the interaction term between ${x} and ${z} (${xz}).',
      'The interaction term between ${x} and ${z} (${xz}) captures whether the impact of ${x2} on ${y} varies with ${z2}.'] },
  { id: 'B06', name: 'Justifikasi metode',
    re: /Following (?<c>[^,]+?(?:, \d{4}[a-z]?)?), this study employs (?<m>[^.]+?) because (?<r>[^.]+?)\./g,
    variants: ['This study employs ${m}, following ${c}, because ${r}.', 'Consistent with ${c}, this study employs ${m} because ${r}.'] },
  { id: 'B07', name: 'Pembuka penjelasan mekanisme',
    re: /A possible explanation for this (?:finding |result )?is that /g,
    variants: ['One plausible explanation is that ', 'This may be explained by the fact that ', 'A likely reason is that '] },
  { id: 'B08', name: 'Komparasi literatur (consistent with)',
    re: /This finding is consistent with /g,
    variants: ['This finding aligns with ', 'This finding is in line with ', 'This finding accords with '] },
  { id: 'B09', name: 'Komparasi literatur (corroborates)',
    re: /This result corroborates /g,
    variants: ['This result supports ', 'This result reinforces ', 'This result is in line with '] },
  { id: 'B10', name: 'Pembuka implikasi kebijakan',
    re: /For policymakers, this study highlights /g,
    variants: ['For policymakers, the findings point to ', 'For policymakers, this study draws attention to '] },
  { id: 'B11', name: 'Pembuka kontribusi',
    re: /This study contributes to the literature /g,
    variants: ['This study adds to the literature ', 'This study extends the literature '] },
];

// ---- Filled at start-up from packs/*.json (see src/packs.js) ----
export const PACK = { replacements: [], banned: [] };

// ---- Spelling variants: UK -> US transformations ----
export const UK_TO_US = [
  [/isation(s?)$/, 'ization$1'], [/isational$/, 'izational'], [/isability$/, 'izability'], [/isable$/, 'izable'], [/iser(s?)$/, 'izer$1'], [/ise(d|s|r|rs)?$/, 'ize$1'], [/ising$/, 'izing'],
  [/yse(d|s)?$/, 'yze$1'], [/ysing$/, 'yzing'], [/our(s|ed|ing|al|able)?$/, 'or$1'],
  [/tre(s)?$/, 'ter$1'], [/elled$/, 'eled'], [/elling$/, 'eling'], [/ence$/, 'ense'],
  [/programme(s)?$/, 'program$1'], [/ogue(s)?$/, 'og$1'],
];
