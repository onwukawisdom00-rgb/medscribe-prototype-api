// SAMPLE MODE: a clearly labelled backup for the pitch when there is no internet or no
// Groq key. Nothing here is a real patient. The transcripts are made up, and the
// Pidgin -> clinical English step still runs for real on them.
const ROUNDS = [
  {
    transcript:
      'Good morning sir, how you dey? Doctor, the patient na forty year old man, e get hot body and head dey bang for three days. ' +
      'E get running stomach since yesterday and e dey vomit two times. No cough. Him no dey take any drug. ' +
      'O/E he look weak, temperature thirty eight point five, pulse ninety two, BP one twenty over eighty. ' +
      'Belle dey pain small when I press am for the right lower side. We go do malaria test and widal, give am paracetamol and ORS, and review tomorrow.',
    soap: {
      subjective:
        'Patient reports fever and headache for three days, diarrhoea since yesterday and vomiting twice. No cough. Not taking any drugs.',
      objective:
        'Looks weak. Temperature 38.5, pulse 92, BP 120/80. Mild abdominal pain on palpation of the right lower abdomen.',
      assessment: 'Not stated',
      plan: 'Malaria test and Widal. Paracetamol and ORS. Review tomorrow.',
    },
    flags: ['no_allergy_history', 'no_diagnosis_stated'],
  },
  {
    transcript:
      'Madam, how the baby dey? Mama say the pikin dey cough for one week and no fit breathe well for night. ' +
      'Chest dey pain am small. No hot body. For examination, respiratory rate forty two, chest get crackles for both sides, oxygen saturation ninety four percent. ' +
      'Na chest infection. Start amoxicillin, give am steam, and make una come back if the breathing worse.',
    soap: {
      subjective:
        "Mother reports the child has had a cough for one week and difficulty breathing at night. Mild chest pain. No fever.",
      objective: 'Respiratory rate 42. Crackles in both lung fields. Oxygen saturation 94 percent.',
      assessment: 'Chest infection.',
      plan: 'Start amoxicillin. Steam inhalation. Return if the breathing gets worse.',
    },
    flags: ['missing_weight', 'no_allergy_history'],
  },
];

module.exports = { ROUNDS };
