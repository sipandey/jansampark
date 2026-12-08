// D-032 T4: the catalogue of tithi observances: names and their traditional significance (reviewed copy, written as
// belief: "मान्यता है…" / "it is believed…"). Dates never come from here: they are computed (./index.ts).
// Month indices are 0 Chaitra … 11 Phalguna. Ekadashi names follow the purnimanta month (Hindi-belt usage): the
// Krishna paksha of amanta month M belongs to purnimanta month M + 1; the names themselves are the same everywhere.

export const MONTHS: { hi: string; en: string; slug: string }[] = [
  { hi: "चैत्र", en: "Chaitra", slug: "chaitra" },
  { hi: "वैशाख", en: "Vaishakha", slug: "vaishakha" },
  { hi: "ज्येष्ठ", en: "Jyeshtha", slug: "jyeshtha" },
  { hi: "आषाढ़", en: "Ashadha", slug: "ashadha" },
  { hi: "श्रावण", en: "Shravana", slug: "shravana" },
  { hi: "भाद्रपद", en: "Bhadrapada", slug: "bhadrapada" },
  { hi: "आश्विन", en: "Ashvin", slug: "ashvin" },
  { hi: "कार्तिक", en: "Kartika", slug: "kartika" },
  { hi: "मार्गशीर्ष", en: "Margashirsha", slug: "margashirsha" },
  { hi: "पौष", en: "Pausha", slug: "pausha" },
  { hi: "माघ", en: "Magha", slug: "magha" },
  { hi: "फाल्गुन", en: "Phalguna", slug: "phalguna" },
];

/** One named observance: name, a short poster message, and its significance for captions and caption_facts. */
export interface Observance {
  slug: string;
  name_hi: string;
  name_en: string;
  /** 3–7 words for the poster, under the name and greeting. */
  headline_hi: string;
  headline_en: string;
  about_hi: string;
  about_en: string;
  tone: "celebratory" | "respectful" | "solemn";
}

const ek = (
  slug: string,
  hi: string,
  en: string,
  headline_hi: string,
  headline_en: string,
  about_hi: string,
  about_en: string,
): Observance => ({
  slug: `${slug}-ekadashi`,
  name_hi: `${hi} एकादशी`,
  name_en: `${en} Ekadashi`,
  headline_hi,
  headline_en,
  about_hi,
  about_en,
  tone: "respectful",
});

/** EKADASHI[purnimanta month] = { krishna, shukla }. */
export const EKADASHI: { krishna: Observance; shukla: Observance }[] = [
  {
    krishna: ek(
      "papmochani",
      "पापमोचनी",
      "Papmochani",
      "पापों से मुक्ति का पावन व्रत",
      "A fast that frees from wrongdoing",
      "पापमोचनी एकादशी हिंदू वर्ष की अंतिम एकादशी है। मान्यता है कि इस दिन भगवान विष्णु की उपासना से जाने-अनजाने हुए पापों से मुक्ति मिलती है।",
      "Papmochani Ekadashi is the last Ekadashi of the Hindu year. It is believed that worshipping Lord Vishnu on this day frees one from past wrongdoing.",
    ),
    shukla: ek(
      "kamada",
      "कामदा",
      "Kamada",
      "मनोकामनाएं पूर्ण करने वाला व्रत",
      "The fast that fulfils wishes",
      "कामदा एकादशी नव संवत्सर की पहली एकादशी है, जो रामनवमी के बाद आती है। मान्यता है कि यह व्रत मनोकामनाएं पूर्ण करता है।",
      "Kamada Ekadashi is the first Ekadashi of the new Hindu year, after Ram Navami. It is believed to fulfil the devotee's wishes.",
    ),
  },
  {
    krishna: ek(
      "varuthini",
      "वरूथिनी",
      "Varuthini",
      "सौभाग्य और रक्षा का व्रत",
      "A fast of protection and good fortune",
      "'वरूथिनी' का अर्थ है कवच। मान्यता है कि यह व्रत कष्टों से रक्षा करता है और सौभाग्य देता है।",
      "'Varuthini' means armour. It is believed that this fast protects from hardship and brings good fortune.",
    ),
    shukla: ek(
      "mohini",
      "मोहिनी",
      "Mohini",
      "भगवान विष्णु के मोहिनी रूप का स्मरण",
      "Remembering Vishnu's Mohini form",
      "मान्यता है कि इसी दिन भगवान विष्णु ने समुद्र मंथन के बाद मोहिनी रूप धारण कर देवताओं को अमृत पिलाया था।",
      "It is believed that on this day Lord Vishnu took the Mohini form after the churning of the ocean and gave the nectar of immortality to the gods.",
    ),
  },
  {
    krishna: ek(
      "apara",
      "अपरा",
      "Apara",
      "अपार पुण्य देने वाली एकादशी",
      "An Ekadashi of boundless merit",
      "'अपरा' का अर्थ है अपार। मान्यता है कि इस व्रत से अपार पुण्य और यश की प्राप्ति होती है।",
      "'Apara' means boundless. It is believed that this fast brings boundless merit and good name.",
    ),
    shukla: ek(
      "nirjala",
      "निर्जला",
      "Nirjala",
      "तप, संयम और श्रद्धा का पर्व",
      "A day of devotion and restraint",
      "निर्जला एकादशी पर जल भी ग्रहण किए बिना व्रत रखा जाता है। इसे भीमसेनी एकादशी भी कहते हैं; मान्यता है कि इसका फल वर्ष की सभी एकादशियों के बराबर है।",
      "On Nirjala Ekadashi the fast is kept without even water. Also called Bhimseni Ekadashi, it is believed to equal all the Ekadashis of the year.",
    ),
  },
  {
    krishna: ek(
      "yogini",
      "योगिनी",
      "Yogini",
      "आरोग्य और कल्याण का व्रत",
      "A fast for health and well-being",
      "मान्यता है कि योगिनी एकादशी का व्रत रोगों और कष्टों से मुक्ति देता है और कल्याण करता है।",
      "It is believed that the Yogini Ekadashi fast relieves illness and hardship and brings well-being.",
    ),
    shukla: ek(
      "devshayani",
      "देवशयनी",
      "Devshayani",
      "चातुर्मास का शुभारंभ",
      "The beginning of Chaturmas",
      "मान्यता है कि देवशयनी एकादशी से भगवान विष्णु चार माह के लिए योगनिद्रा में जाते हैं। इसी दिन से चातुर्मास आरंभ होता है।",
      "It is believed that on Devshayani Ekadashi Lord Vishnu begins four months of yogic sleep; Chaturmas starts on this day.",
    ),
  },
  {
    krishna: ek(
      "kamika",
      "कामिका",
      "Kamika",
      "सावन में विष्णु उपासना का पर्व",
      "Vishnu worship in the month of Sawan",
      "कामिका एकादशी सावन मास में आती है। मान्यता है कि इस दिन तुलसी से भगवान विष्णु की पूजा का विशेष फल मिलता है।",
      "Kamika Ekadashi falls in the month of Sawan. Worshipping Lord Vishnu with tulsi on this day is believed to be especially rewarding.",
    ),
    shukla: ek(
      "shravana-putrada",
      "श्रावण पुत्रदा",
      "Shravana Putrada",
      "संतान सुख की मंगलकामना",
      "Blessings for children and family",
      "मान्यता है कि पुत्रदा एकादशी का व्रत संतान सुख और संतान के कल्याण के लिए रखा जाता है।",
      "Putrada Ekadashi is traditionally kept for the blessing and well-being of children.",
    ),
  },
  {
    krishna: ek(
      "aja",
      "अजा",
      "Aja",
      "सत्य और धर्म का स्मरण",
      "Remembering truth and righteousness",
      "अजा एकादशी राजा हरिश्चंद्र की कथा से जुड़ी है। मान्यता है कि इस व्रत से कष्ट दूर होते हैं।",
      "Aja Ekadashi is linked to the story of the truthful King Harishchandra. It is believed to remove hardship.",
    ),
    shukla: ek(
      "parivartini",
      "परिवर्तिनी",
      "Parivartini",
      "भगवान वामन की उपासना का दिन",
      "A day to worship Lord Vamana",
      "मान्यता है कि इस दिन योगनिद्रा में भगवान विष्णु करवट बदलते हैं, इसलिए इसे परिवर्तिनी या पार्श्व एकादशी कहते हैं। इस दिन वामन रूप की पूजा होती है।",
      "It is believed that Lord Vishnu turns over in his yogic sleep on this day, hence Parivartini (or Parsva) Ekadashi; his Vamana form is worshipped.",
    ),
  },
  {
    krishna: ek(
      "indira",
      "इंदिरा",
      "Indira",
      "पितरों की शांति का व्रत",
      "A fast for the peace of ancestors",
      "इंदिरा एकादशी पितृ पक्ष में आती है। मान्यता है कि यह व्रत पितरों को शांति और मोक्ष देता है।",
      "Indira Ekadashi falls during Pitru Paksha. It is believed to bring peace and liberation to one's ancestors.",
    ),
    shukla: ek(
      "papankusha",
      "पापांकुशा",
      "Papankusha",
      "सद्मार्ग पर चलने का संकल्प",
      "A resolve to walk the right path",
      "पापांकुशा एकादशी दशहरे के बाद आती है। मान्यता है कि यह व्रत पापों पर अंकुश लगाता है।",
      "Papankusha Ekadashi comes after Dussehra. It is believed to restrain one from wrongdoing.",
    ),
  },
  {
    krishna: ek(
      "rama",
      "रमा",
      "Rama",
      "सुख-समृद्धि की मंगलकामना",
      "Wishing happiness and prosperity",
      "रमा एकादशी दीपावली से पहले आती है। 'रमा' माता लक्ष्मी का नाम है; मान्यता है कि यह व्रत सुख-समृद्धि देता है।",
      "Rama Ekadashi comes before Diwali. 'Rama' is a name of Goddess Lakshmi; the fast is believed to bring happiness and prosperity.",
    ),
    shukla: ek(
      "devuthani",
      "देवउठनी",
      "Devuthani",
      "शुभ और मांगलिक कार्यों का आरंभ",
      "Auspicious beginnings return",
      "मान्यता है कि देवउठनी (प्रबोधिनी) एकादशी पर भगवान विष्णु योगनिद्रा से जागते हैं और चातुर्मास समाप्त होता है। इसी दिन तुलसी विवाह होता है और मांगलिक कार्य फिर शुरू होते हैं।",
      "It is believed that on Devuthani (Prabodhini) Ekadashi Lord Vishnu wakes from yogic sleep and Chaturmas ends; Tulsi Vivah is held and auspicious ceremonies resume.",
    ),
  },
  {
    krishna: ek(
      "utpanna",
      "उत्पन्ना",
      "Utpanna",
      "एकादशी व्रत का उद्गम",
      "Where the Ekadashi fast began",
      "मान्यता है कि इसी दिन देवी एकादशी भगवान विष्णु से उत्पन्न हुई थीं, इसलिए एकादशी व्रत का आरंभ इसी से माना जाता है।",
      "It is believed that Goddess Ekadashi arose from Lord Vishnu on this day, so the Ekadashi fast is traditionally begun from it.",
    ),
    shukla: ek(
      "mokshada",
      "मोक्षदा",
      "Mokshada",
      "गीता जयंती का पावन दिन",
      "The sacred day of Gita Jayanti",
      "मोक्षदा एकादशी पर गीता जयंती मनाई जाती है। मान्यता है कि इसी दिन भगवान श्रीकृष्ण ने अर्जुन को गीता का उपदेश दिया था।",
      "Gita Jayanti is celebrated on Mokshada Ekadashi: it is believed that Lord Krishna taught the Bhagavad Gita to Arjuna on this day.",
    ),
  },
  {
    krishna: ek(
      "saphala",
      "सफला",
      "Saphala",
      "हर कार्य में सफलता की कामना",
      "Wishing success in every endeavour",
      "मान्यता है कि सफला एकादशी का व्रत सभी कार्यों में सफलता दिलाता है।",
      "It is believed that the Saphala Ekadashi fast brings success in all one's work.",
    ),
    shukla: ek(
      "pausha-putrada",
      "पौष पुत्रदा",
      "Pausha Putrada",
      "संतान सुख की मंगलकामना",
      "Blessings for children and family",
      "मान्यता है कि पौष पुत्रदा एकादशी का व्रत संतान सुख और परिवार के कल्याण के लिए रखा जाता है।",
      "Pausha Putrada Ekadashi is traditionally kept for the blessing of children and the family's well-being.",
    ),
  },
  {
    krishna: ek(
      "shattila",
      "षटतिला",
      "Shattila",
      "दान और सेवा का पर्व",
      "A day of giving and service",
      "षटतिला एकादशी पर तिल का छह प्रकार से उपयोग और दान किया जाता है। मान्यता है कि इस दिन का दान विशेष फलदायी है।",
      "On Shattila Ekadashi sesame is used and given in six ways; charity on this day is believed to be especially rewarding.",
    ),
    shukla: ek(
      "jaya",
      "जया",
      "Jaya",
      "विजय और कल्याण की कामना",
      "Wishing victory and well-being",
      "मान्यता है कि जया एकादशी का व्रत दुखों से मुक्ति और विजय दिलाता है।",
      "It is believed that the Jaya Ekadashi fast frees one from sorrow and brings victory.",
    ),
  },
  {
    krishna: ek(
      "vijaya",
      "विजया",
      "Vijaya",
      "हर संकल्प में विजय",
      "Victory in every resolve",
      "मान्यता है कि लंका पर विजय से पहले भगवान श्रीराम ने विजया एकादशी का व्रत किया था।",
      "It is believed that Lord Rama kept the Vijaya Ekadashi fast before his victory at Lanka.",
    ),
    shukla: ek(
      "amalaki",
      "आमलकी",
      "Amalaki",
      "प्रकृति और आरोग्य का पर्व",
      "Honouring nature and good health",
      "आमलकी एकादशी पर आंवले के वृक्ष की पूजा होती है। मान्यता है कि इससे आरोग्य और पुण्य मिलता है।",
      "On Amalaki Ekadashi the amla (Indian gooseberry) tree is worshipped, believed to bring health and merit.",
    ),
  },
];

/** Ekadashis of an adhik (extra) month. */
export const ADHIK_EKADASHI = {
  shukla: ek(
    "padmini",
    "पद्मिनी",
    "Padmini",
    "अधिक मास की पावन एकादशी",
    "The sacred Ekadashi of Adhik Maas",
    "पद्मिनी (कमला) एकादशी केवल अधिक मास में आती है, जो लगभग तीन वर्ष में एक बार होता है। मान्यता है कि इसका पुण्य विशेष होता है।",
    "Padmini (Kamala) Ekadashi comes only in Adhik Maas, the extra month that occurs about once in three years; its merit is believed to be special.",
  ),
  krishna: ek(
    "parama",
    "परमा",
    "Parama",
    "अधिक मास की पावन एकादशी",
    "The sacred Ekadashi of Adhik Maas",
    "परमा एकादशी केवल अधिक मास में आती है। मान्यता है कि यह व्रत सुख-समृद्धि और परम पुण्य देता है।",
    "Parama Ekadashi comes only in Adhik Maas. It is believed to bring prosperity and the highest merit.",
  ),
};

/** Purnima of each month; well-known ones carry their festival name. */
export const PURNIMA: (Observance & { rule?: "nishita" })[] = MONTHS.map((m, i) => {
  const plain: Observance = {
    slug: `${m.slug}-purnima`,
    name_hi: `${m.hi} पूर्णिमा`,
    name_en: `${m.en} Purnima`,
    headline_hi: "पवित्र स्नान, दान और श्रद्धा का दिन",
    headline_en: "A day of holy dip, charity and faith",
    about_hi: `${m.hi} पूर्णिमा पर पवित्र नदियों में स्नान, दान और सत्यनारायण पूजा की परंपरा है।`,
    about_en: `On ${m.en} Purnima it is traditional to bathe in holy rivers, give in charity and perform the Satyanarayan puja.`,
    tone: "respectful",
  };
  const special: Record<number, Partial<Observance> & { rule?: "nishita" }> = {
    0: {
      headline_hi: "हनुमान जयंती का पावन पर्व",
      headline_en: "The holy day of Hanuman Jayanti",
      about_hi: "उत्तर भारत में चैत्र पूर्णिमा को हनुमान जयंती मनाई जाती है। यह शक्ति, भक्ति और सेवा का पर्व है।",
      about_en:
        "In north India, Hanuman Jayanti is celebrated on Chaitra Purnima: a festival of strength, devotion and service.",
      tone: "celebratory",
    },
    1: {
      slug: "buddha-purnima",
      name_hi: "बुद्ध पूर्णिमा",
      name_en: "Buddha Purnima",
      headline_hi: "करुणा, शांति और ज्ञान का संदेश",
      headline_en: "Compassion, peace and wisdom",
      about_hi:
        "वैशाख पूर्णिमा को भगवान बुद्ध का जन्म, ज्ञान प्राप्ति और महापरिनिर्वाण हुआ था। यह करुणा और शांति का पर्व है।",
      about_en:
        "Vaishakha Purnima marks the birth, enlightenment and passing of the Buddha: a festival of compassion and peace.",
      tone: "celebratory",
    },
    3: {
      slug: "guru-purnima",
      name_hi: "गुरु पूर्णिमा",
      name_en: "Guru Purnima",
      headline_hi: "गुरुजनों को सादर नमन",
      headline_en: "With gratitude to every teacher",
      about_hi:
        "आषाढ़ पूर्णिमा को गुरु पूर्णिमा और व्यास पूर्णिमा कहते हैं। यह महर्षि वेदव्यास और सभी गुरुजनों के प्रति कृतज्ञता का दिन है।",
      about_en:
        "Ashadha Purnima is Guru Purnima, also called Vyasa Purnima: a day of gratitude to Maharshi Veda Vyasa and to all teachers.",
      tone: "respectful",
    },
    4: {
      headline_hi: "प्रेम और रक्षा के बंधन का दिन",
      headline_en: "A day of love and protection",
      about_hi: "श्रावण पूर्णिमा पर रक्षाबंधन का पर्व मनाया जाता है और इसी दिन सावन मास पूर्ण होता है।",
      about_en:
        "Raksha Bandhan is celebrated on Shravana Purnima, which also completes the month of Sawan.",
      tone: "celebratory",
    },
    6: {
      slug: "sharad-purnima",
      name_hi: "शरद पूर्णिमा",
      name_en: "Sharad Purnima",
      headline_hi: "चांदनी में अमृत बरसाने वाली रात",
      headline_en: "The moonlit night of nectar",
      about_hi:
        "मान्यता है कि शरद पूर्णिमा की रात चंद्रमा सोलह कलाओं से पूर्ण होता है और उसकी चांदनी अमृत बरसाती है। इस रात खीर चांदनी में रखी जाती है।",
      about_en:
        "It is believed that on Sharad Purnima the moon is complete in all sixteen phases and its light showers nectar; kheer is left out in the moonlight.",
      tone: "celebratory",
      rule: "nishita",
    },
    7: {
      slug: "kartik-purnima",
      name_hi: "कार्तिक पूर्णिमा",
      name_en: "Kartik Purnima",
      headline_hi: "गंगा स्नान और देव दीपावली",
      headline_en: "Holy dip and Dev Deepawali",
      about_hi:
        "कार्तिक पूर्णिमा पर गंगा स्नान और दीपदान की परंपरा है। काशी में इस दिन देव दीपावली मनाई जाती है।",
      about_en:
        "Kartik Purnima is a day for a holy dip in the Ganga and lighting lamps; Dev Deepawali is celebrated in Kashi.",
      tone: "celebratory",
    },
    8: {
      headline_hi: "दत्तात्रेय जयंती का पावन दिन",
      headline_en: "The holy day of Dattatreya Jayanti",
      about_hi:
        "मार्गशीर्ष पूर्णिमा पर भगवान दत्तात्रेय की जयंती मनाई जाती है; यह दान और स्नान का भी पावन दिन है।",
      about_en:
        "Dattatreya Jayanti is celebrated on Margashirsha Purnima, also a holy day for charity and a sacred bath.",
    },
    9: {
      headline_hi: "माघ स्नान का शुभारंभ",
      headline_en: "The holy Magh bathing season begins",
      about_hi: "पौष पूर्णिमा से माघ स्नान आरंभ होता है; प्रयागराज के माघ मेले में इसी दिन से कल्पवास शुरू होता है।",
      about_en:
        "The Magh bathing season begins on Pausha Purnima; at Prayagraj's Magh Mela, Kalpavas starts on this day.",
    },
    10: {
      headline_hi: "पवित्र स्नान और दान का पर्व",
      headline_en: "A festival of holy dip and charity",
      about_hi:
        "माघ पूर्णिमा पर पवित्र नदियों में स्नान और दान का विशेष महत्व है; इसी दिन संत रविदास जयंती भी मनाई जाती है।",
      about_en:
        "A holy dip and charity on Magha Purnima are especially valued; Sant Ravidas Jayanti is also celebrated on this day.",
    },
  };
  return { ...plain, ...special[i] };
});

export const ADHIK_PURNIMA = (month: number): Observance => ({
  slug: `adhik-${MONTHS[month]!.slug}-purnima`,
  name_hi: `अधिक ${MONTHS[month]!.hi} पूर्णिमा`,
  name_en: `Adhik ${MONTHS[month]!.en} Purnima`,
  headline_hi: "अधिक मास की पावन पूर्णिमा",
  headline_en: "The sacred full moon of Adhik Maas",
  about_hi:
    "अधिक मास (पुरुषोत्तम मास) लगभग तीन वर्ष में एक बार आता है; इसकी पूर्णिमा पर स्नान, दान और भगवान विष्णु की पूजा का विशेष महत्व है।",
  about_en:
    "Adhik Maas (Purushottam Maas) comes about once in three years; a holy dip, charity and Vishnu worship on its full moon are especially valued.",
  tone: "respectful",
});

/** Notable Amavasyas. Month keys are amanta (the amanta month the new moon ends). */
export const AMAVASYA_BY_MONTH: Record<number, Observance & { states?: string[] }> = {
  // Amanta Pausha ends with the Amavasya called Magha (Mauni) Amavasya in the purnimanta reckoning.
  9: {
    slug: "mauni-amavasya",
    name_hi: "मौनी अमावस्या",
    name_en: "Mauni Amavasya",
    headline_hi: "मौन, स्नान और दान का पर्व",
    headline_en: "A day of silence, holy dip and charity",
    about_hi:
      "मौनी अमावस्या पर मौन व्रत और गंगा स्नान की परंपरा है; प्रयागराज के माघ मेले का यह सबसे बड़ा स्नान पर्व है।",
    about_en:
      "Mauni Amavasya is observed with silence and a holy dip in the Ganga; it is the biggest bathing day of Prayagraj's Magh Mela.",
    tone: "respectful",
  },
  // Amanta Ashadha's Amavasya is Shravana (Hariyali) Amavasya in the purnimanta reckoning: a north-Indian observance.
  3: {
    slug: "hariyali-amavasya",
    name_hi: "हरियाली अमावस्या",
    name_en: "Hariyali Amavasya",
    headline_hi: "आइए, एक पेड़ ज़रूर लगाएं",
    headline_en: "Let us all plant a tree",
    about_hi: "सावन की हरियाली अमावस्या प्रकृति और हरियाली का पर्व है; इस दिन वृक्षारोपण की परंपरा है।",
    about_en:
      "Hariyali Amavasya in Sawan celebrates nature and greenery; planting trees on this day is a tradition.",
    tone: "celebratory",
    states: ["UP", "DL", "HR", "RJ", "MP", "UK"],
  },
  // Amanta Bhadrapada ends with Sarva Pitru (Mahalaya) Amavasya, the last day of Pitru Paksha.
  5: {
    slug: "sarva-pitru-amavasya",
    name_hi: "सर्व पितृ अमावस्या",
    name_en: "Sarva Pitru Amavasya",
    headline_hi: "श्रद्धा, कृतज्ञता और स्मरण का दिन",
    headline_en: "A day of gratitude and remembrance",
    about_hi:
      "सर्व पितृ अमावस्या पितृ पक्ष का अंतिम दिन है, जब सभी पूर्वजों का श्रद्धापूर्वक स्मरण और तर्पण किया जाता है।",
    about_en:
      "Sarva Pitru Amavasya is the last day of Pitru Paksha, when all ancestors are remembered with offerings.",
    tone: "solemn",
  },
};

/** Weekday Amavasyas (Monday, Saturday), when the day is not already a named one. */
export const WEEKDAY_AMAVASYA: Record<number, Observance> = {
  1: {
    slug: "somvati-amavasya",
    name_hi: "सोमवती अमावस्या",
    name_en: "Somvati Amavasya",
    headline_hi: "स्नान, दान और शिव उपासना",
    headline_en: "Holy dip, charity and prayers to Shiva",
    about_hi:
      "सोमवार को पड़ने वाली अमावस्या सोमवती अमावस्या कहलाती है; इस दिन पवित्र स्नान, दान और पीपल की पूजा की परंपरा है।",
    about_en:
      "An Amavasya that falls on a Monday is Somvati Amavasya: a day for a holy dip, charity and worship of the peepal tree.",
    tone: "respectful",
  },
  6: {
    slug: "shani-amavasya",
    name_hi: "शनि अमावस्या",
    name_en: "Shani Amavasya",
    headline_hi: "श्रद्धा, सेवा और दान का दिन",
    headline_en: "A day of faith, service and charity",
    about_hi:
      "शनिवार को पड़ने वाली अमावस्या शनि अमावस्या कहलाती है; इस दिन शनिदेव की पूजा और दान की परंपरा है।",
    about_en:
      "An Amavasya that falls on a Saturday is Shani Amavasya, a day of prayers to Shani Dev and of charity.",
    tone: "respectful",
  },
};

/** Every observance in the catalogue (for captions and tests). */
export function allObservances(): Observance[] {
  return [
    ...EKADASHI.flatMap((e) => [e.krishna, e.shukla]),
    ADHIK_EKADASHI.shukla,
    ADHIK_EKADASHI.krishna,
    ...PURNIMA,
    ...MONTHS.map((_, i) => ADHIK_PURNIMA(i)),
    ...Object.values(AMAVASYA_BY_MONTH),
    ...Object.values(WEEKDAY_AMAVASYA),
  ];
}
