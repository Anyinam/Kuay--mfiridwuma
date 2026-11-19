const SMS_TEMPLATES = {
  twi: "Dwitire: Kwati nsu ne nkɔsoɔ ho nkurobɔ. Ma w'aburo/wo bankye nnɔbɛ.",
  ewe: "Nya: To asi dzifɔbɔwo eye nàde nukuwo kple dɔlawo le ɣeyiɣi nyuitɔ me.",
  ga: "Kpɔ: Boŋ hewalɛ kɛ nɔ ni atsakee yɛ be ni sa mli.",
  hausa: "Lura: Bi sanarwar iska da lokacin shuka da takin ƙasa.",
};

async function sendAdvisory({ phoneNumber, language, message, voiceUrl }) {
  return {
    queued: false,
    reason: "SMS/IVR provider integration is not implemented; no message or call was sent.",
    requested: { phoneNumber, language, message, voiceUrl }
  };
}

module.exports = { SMS_TEMPLATES, sendAdvisory };
