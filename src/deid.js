// De-identification applied to transcript text before it is sent to the
// language model. It removes:
//   - phone numbers, emails and hospital numbers (pattern based)
//   - people's names, found three ways:
//       1. after a cue: "Patient Emeka", "Mrs Adebayo", "her husband Chinedu",
//          "my name is Ngozi", "named Musa"
//       2. a list of common Nigerian first names and surnames, wherever they
//          appear capitalised
//       3. any capitalised word that directly follows a name already found
//          ("Emeka Okonkwo"), so full names go together
// It is a safeguard, not a guarantee: an unusual name with no cue can still
// get through, and the audio itself goes to the speech-to-text provider as
// recorded. The doctor's own copy of the transcript is never changed.
// Nigerian mobile numbers, also when speech-to-text or the doctor writes them
// with spaces, dashes or dots: 0803 123 4567, +234 803-123-4567.
const PHONE = /(?<![\d])(?:\+?234[\s.-]?|0)[789][01](?:[\s.-]?\d){8}(?!\d)/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const HOSPITAL_NO = /\b[A-Z]{2,4}[/-]?\d{4,}\b/g;
// "hospital number is 4412/19", "Reg no: 123456", "NHIS no 1234567890":
// a record-number cue followed by a token that contains digits.
const CUED_NO = new RegExp(
  String.raw`\b((?:(?:hospital|folder|file|card|registration|reg|record|mrn|nhis|nin)(?:\s+(?:no|number|num|id))?|(?:patient|pt|id)\s+(?:no|number|num|id))\.?\s*(?:is|:|#|-)?\s*)((?:[A-Z]{2,5}\s(?=\d))?(?=[A-Za-z0-9/-]*\d)[A-Za-z0-9/-]{3,})`,
  'gi'
);
// Any run of 8 or more digits (ID numbers). Lab values and doses are far shorter.
const LONG_DIGITS = /(?<![\d.])\d{8,}(?![\d.])/g;

// A capitalised word: "Emeka", "Ọlá", "O'Neil", "Adeyemi-Bello".
const WORD = String.raw`\p{Lu}[\p{Ll}\p{M}'’-]+`;

const TITLES = [
  'Mr', 'Mrs', 'Miss', 'Ms', 'Master', 'Madam', 'Mama', 'Papa', 'Baba', 'Mummy', 'Daddy', 'Chief',
  'Alhaji', 'Alhaja', 'Hajia', 'Mallam', 'Malam', 'Pastor', 'Rev', 'Reverend', 'Prof', 'Engr', 'Barr',
  'Nurse', 'Dr', 'Doctor',
];
const RELATIONS = [
  'patient', 'husband', 'wife', 'son', 'daughter', 'mother', 'father', 'brother', 'sister', 'child',
  'baby', 'guardian', 'relative', 'aunt', 'uncle', 'grandmother', 'grandfather', 'neighbour', 'neighbor',
  'friend', 'caregiver',
];

// Capitalised words that often follow a cue but are not names.
const NOT_NAMES = new Set(`
  a an the and or but with without who whom whose which that this these those is was are were has had have
  be been being presented presents presenting came comes come complains complained complaining reports reported
  denies denied says said states stated noted notes admitted admits brought known seen reviewed referred
  developed has had on in at of for from to by as is also again still now today yesterday tomorrow
  male female boy girl man woman adult elderly old young year years month months week weeks day days
  here there not no yes said reports
`.trim().split(/\s+/));

// Common Nigerian first names and surnames (Igbo, Yoruba, Hausa, and common
// English and Christian/Muslim names). Words that are also everyday English
// (Grace, Joy, Hope, Faith, Blessing, Favour, Mercy, Peace, Gift, Patience,
// Precious, Comfort, Victory, Love) are left out: they are removed only after
// a cue such as "Patient" or "Mrs".
const COMMON_NAMES = new Set(`
  Emeka Chinedu Chukwudi Chukwuemeka Chidi Chidinma Chioma Chiamaka Chinonso Chinwe Chibuzor Chiemeka Obinna
  Ifeanyi Ikenna Kelechi Nnamdi Nkechi Ngozi Adaeze Adaora Amaka Uche Uchenna Ugochukwu Onyeka Obiageli Ebuka
  Okonkwo Okafor Okeke Okoro Okoye Nwosu Nwankwo Nwachukwu Eze Ezeh Onyekachi Onwuka Egwuchukwu Ibe Iwu Obi
  Adebayo Adewale Adeyemi Adeola Adetola Adekunle Ademola Akinola Akinyemi Ayodele Ayomide Babatunde Bolanle
  Busayo Damilola Femi Folake Funke Funmilayo Gbenga Ibrahim Kayode Kehinde Taiwo Idowu Olamide Olawale Oluwaseun
  Oluwatobi Oluwadamilare Olumide Omolara Omotola Segun Seun Sola Tobi Tolu Tunde Wale Yemi Yetunde Abiodun
  Abimbola Afolabi Ajayi Alabi Bello Ogunleye Oyelaran Oyewole Olatunji Fashola Balogun Bankole Ogundipe
  Musa Abubakar Aminu Aisha Amina Fatima Fatimah Halima Hauwa Zainab Hadiza Usman Umar Sani Suleiman Yusuf
  Yakubu Ismail Isa Garba Danjuma Lawal Mohammed Muhammad Ahmed Ahmad Abdullahi Abdulrahman Bashir Nasiru
  Shehu Tanko Zubairu Maryam Rukayya Khadija Bilkisu Salisu Haruna Kabiru Sadiq Jibril
  Emmanuel Samuel Daniel David Michael John Joseph Peter Paul James Stephen Victor Godwin Sunday Monday Friday
  Esther Mary Ruth Deborah Elizabeth Rebecca Sarah Ann Anne Agnes Florence Gloria Juliet Stella Josephine
  Ebere Eberechi Somto Somtochukwu Tochukwu Tochi Ifeoma Ijeoma Onyinye Oluchi Nneka Nnenna Adanna Akunna
`.trim().split(/\s+/));

const PLACEHOLDER = '[NAME]';

// Cue words match "Patient" and "patient", but names must stay capitalised,
// so the regexes cannot use the i flag (it would make \p{Lu} match any letter).
const anyCase = (w) => w.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`);

const titleCue = new RegExp(String.raw`\b(${TITLES.join('|')})\.?\s+(${WORD}(?:\s+${WORD}){0,2})`, 'gu');
const relationCue = new RegExp(
  String.raw`\b(${RELATIONS.map(anyCase).join('|')})(?:\s*(?:,|:|named|called|is|was))?\s+(${WORD}(?:\s+${WORD}){0,2})`,
  'gu'
);
const nameIsCue = new RegExp(
  String.raw`\b((?:${['my', 'his', 'her', 'their', "patient'?s", "the patient'?s", 'patient', 'pt'].map(anyCase).join('|')})\s+name(?:\s+(?:is|na))?|${anyCase('name')}\s*:|named|called)\s+(${WORD}(?:\s+${WORD}){0,2})`,
  'gu'
);
const wordRe = new RegExp(WORD, 'gu');
const isAcronym = (w) => w.length > 1 && w === w.toUpperCase();

/** Keeps the leading words that look like a name; returns how many. */
function nameLength(words) {
  let n = 0;
  for (const w of words) {
    if (NOT_NAMES.has(w.toLowerCase()) || isAcronym(w)) break;
    n += 1;
  }
  return n;
}

function replaceCued(text, re) {
  return text.replace(re, (match, cue, names) => {
    const words = names.split(/\s+/);
    const n = nameLength(words);
    if (n === 0) return match;
    const rest = words.slice(n).join(' ');
    return `${match.slice(0, match.length - names.length)}${PLACEHOLDER}${rest ? ` ${rest}` : ''}`;
  });
}

function removeNames(text) {
  let out = replaceCued(text, titleCue);
  out = replaceCued(out, nameIsCue);
  out = replaceCued(out, relationCue);
  // Known names anywhere, as long as they are capitalised.
  out = out.replace(wordRe, (w) => (COMMON_NAMES.has(w) ? PLACEHOLDER : w));
  // A capitalised word right after a removed name is its other half.
  const follow = new RegExp(String.raw`\[NAME\](\s+)(${WORD})`, 'gu');
  let prev;
  do {
    prev = out;
    out = out.replace(follow, (m, space, w) => (NOT_NAMES.has(w.toLowerCase()) || isAcronym(w) ? m : PLACEHOLDER));
  } while (out !== prev);
  // "[NAME] [NAME]" -> "[NAME]"
  return out.replace(/\[NAME\](?:\s+\[NAME\])+/g, PLACEHOLDER);
}

function deidentify(text) {
  const masked = text
    .replace(EMAIL, '[EMAIL]')
    .replace(PHONE, '[PHONE]')
    .replace(CUED_NO, (m, cue) => `${cue}[ID]`)
    .replace(HOSPITAL_NO, '[ID]')
    .replace(LONG_DIGITS, '[ID]');
  return removeNames(masked);
}

module.exports = { deidentify, removeNames };
