// Message catalogue (docs/05), Hindi and English. The active language comes from the profile (see lang.ts); `copy` resolves
// it on every access. 👤 wording needs the human's review (docs/progress.md).
import { currentLang } from "./lang";

const hi = {
  briefHeader: (n: number) => `आज की ${n} पोस्ट 👇`,
  noDrafts: "आज के लिए कोई नई पोस्ट नहीं है। नई पोस्ट सुबह तैयार होंगी।",
  notReady: 'पोस्टर तैयार हो रहे हैं। कुछ देर बाद फिर "आज" लिखें।',
  askChange: "क्या बदलना है? बोलकर (voice note) या लिखकर बताइए।",
  working: "बदलाव तैयार हो रहा है…",
  stale: "यह पुराना ड्राफ़्ट है। नया ड्राफ़्ट नीचे है।",
  loginLink: (url: string, minutes: number) =>
    `आपका लॉगिन लिंक (एक बार, ${minutes} मिनट के लिए):\n${url}`,
  loginLimited: "लॉगिन लिंक बहुत बार मांगा गया। कुछ देर बाद फिर कोशिश करें।",
  photoReceived: "फ़ोटो मिल गई, ऑफ़िस की मंज़ूरी के बाद इस्तेमाल होगी।",
  photoTooBig: "यह फ़ोटो बहुत बड़ी है। कृपया छोटी फ़ोटो भेजें।",
  photoFailed: "फ़ोटो नहीं मिल सकी। कृपया फिर भेजें।",
  recapCollecting: (n: number) => `रिकैप के लिए ${n} फ़ोटो मिलीं। और भेजें, या \"हो गया\" लिखें।`,
  recapCreated: (n: number) => `रिकैप के लिए ${n} फ़ोटो मिल गईं। रिकैप जल्द तैयार होगा।`,
  skipDone: "ठीक है, यह पोस्ट छोड़ दी गई।",
  sharedThanks: "ठीक है, पोस्ट शेयर हुई मान ली गई।",
  forwardHint: 'फ़ॉरवर्ड करने के लिए तैयार। भेजने के बाद "भेज दिया" लिख दें।',
  notRegistered: "यह नंबर जनसंपर्क में रजिस्टर नहीं है। कृपया अपने ऑफ़िस से संपर्क करें।",
  webButtonHint: "कृपया फ़ोन ऐप से बटन दबाएँ या 1/2/3 लिखें",
  skipConfirm: "पक्का छोड़ें? (Skip this post?)",
  requestFailed: 'बदलाव नहीं हो सका। कृपया लिखकर दोबारा बताएं, या ऐप में "कैप्शन एडिट करें" से बदलें।',
  transcriptFailed: "आवाज़ समझ नहीं आई। कृपया लिखकर बताएं।",
  audioTooLong: "वॉइस नोट बहुत लंबा है (2 मिनट तक)। कृपया छोटा नोट भेजें।",
  requestStale: "यह पोस्ट बदल चुकी है। नया ड्राफ़्ट नीचे है।",
  nothingChanged: "समझ नहीं आया कि क्या बदलना है। कृपया थोड़ा और साफ़ बताएं।",
  electionReview: "चुनाव अवधि में इस पोस्ट की समीक्षा आपके सलाहकार को करनी होगी। हमने उन्हें सूचित कर दिया है।",
  recapTooFew: (n: number) =>
    `रिकैप के लिए कम से कम 3 फ़ोटो चाहिए (अभी ${n})। कृपया "recap" के साथ और फ़ोटो भेजें।`,
  postPreparing: "आपकी पोस्ट तैयार हो रही है। ऐप में “आज की पोस्ट” में देखें।",
  menuBody: (name: string) => `नमस्ते ${name} जी 🙏 मैं क्या करूँ?`,
  menuButtons: { brief: "आज की पोस्ट", new: "नई पोस्ट बनाएं", profile: "मेरी प्रोफ़ाइल" },
  profileMenu: (v: {
    name: string;
    designation: string;
    constituency: string;
    lang: string;
    photo: string;
  }) =>
    `आपकी प्रोफ़ाइल:\n• नाम: ${v.name}\n• पद: ${v.designation}\n• क्षेत्र: ${v.constituency}\n• पोस्ट की भाषा: ${v.lang}\n• प्रोफ़ाइल फ़ोटो: ${v.photo}\n\nक्या बदलना है? नंबर भेजें:\n1 नाम\n2 पद (जैसे विधायक)\n3 क्षेत्र\n4 पोस्ट की भाषा\n5 प्रोफ़ाइल फ़ोटो\n0 वापस`,
  askField: {
    name: "अपना नाम लिखें (पोस्टर पर यही दिखेगा)।",
    designation: "अपना पद लिखें (जैसे: विधायक, सांसद, पार्षद)।",
    constituency: "अपना क्षेत्र / वार्ड लिखें (जैसे: लखनऊ मध्य)।",
    lang: "पोस्ट किस भाषा में बनें? 1 हिंदी, 2 English",
    photo: "अपनी एक साफ़ फ़ोटो भेजें (चेहरा साफ़ दिखे, सामने से)।",
  },
  fieldSaved: "✅ सहेज लिया।",
  fieldInvalid: "यह ठीक नहीं लगा। कृपया छोटा सा नाम / शब्द लिखें (80 अक्षर तक)।",
  langInvalid: "कृपया 1 (हिंदी) या 2 (English) भेजें।",
  profilePhotoSaved:
    "फ़ोटो मिल गई। इसे आपकी प्रोफ़ाइल फ़ोटो बना दिया है; ऐप में फ़ोटो मंज़ूर करने के बाद पोस्टर में इस्तेमाल होगी। ऐप का लिंक नीचे है 👇",
  noProfilePhoto: "प्रोफ़ाइल फ़ोटो अभी तय नहीं है",
  profilePhotoPending: "मंज़ूरी बाकी",
  profilePhotoOk: "मंज़ूर ✅",
  newPostIntro: (items: string[]) =>
    `किस मौके की पोस्ट बनाएं?\n${items.join("\n")}\n${items.length + 1}. अपना विषय लिखें\n0 वापस`,
  newPostNone: "अगले 30 दिन में कैलेंडर में कोई सत्यापित मौका नहीं मिला। अपना विषय लिखकर पोस्ट बनवाएं।",
  askTopic: "किस विषय पर पोस्ट चाहिए? एक-दो वाक्य में लिखें (जैसे: कल गाँव में मुफ़्त स्वास्थ्य शिविर का धन्यवाद)।",
  topicTooLong: "विषय थोड़ा छोटा लिखें (400 अक्षर तक)।",
  askScene: "तस्वीर कैसी चाहिए?",
  sceneButtons: { scene: "AI सीन + मेरी फ़ोटो", plain: "सामान्य टेम्पलेट" },
  generating: "बना रहे हैं… इसमें करीब एक मिनट लग सकता है ⏳",
  noPhotoForScene: "सीन पोस्टर के लिए एक मंज़ूर फ़ोटो चाहिए। पहले “प्रोफ़ाइल” भेजकर फ़ोटो जोड़ें और ऐप में मंज़ूर करें।",
  sceneBudget: "इस महीने की AI सीमा पूरी हो गई है। सामान्य टेम्पलेट से पोस्ट बन सकती है।",
  sceneFailed: "सीन नहीं बन सका। कृपया थोड़ी देर बाद फिर कोशिश करें, या सामान्य टेम्पलेट चुनें।",
  onDemandFailed: "पोस्ट नहीं बन सकी। कृपया दोबारा कोशिश करें।",
  chooseNumber: "कृपया सूची में से एक नंबर भेजें, या 0 वापस।",
  cancelled: "ठीक है, रद्द किया।",
  keepDone: "ठीक है, पोस्ट रहने दी।",
  recapWaiting: "रिकैप के लिए फ़ोटो मंज़ूर होने का इंतज़ार है। ऐप या ऑफ़िस से फ़ोटो मंज़ूर करें।",
  recapReady: "आपका रिकैप तैयार है 👇",
  changeUnavailable: 'बदलाव की सुविधा अभी शुरू नहीं हुई है। कृपया ऐप में "कैप्शन एडिट करें" से बदलें।',
  postNotReady: "यह पोस्टर अभी तैयार हो रहा है। कुछ देर बाद फिर कोशिश करें।",
  postSkipped: "यह पोस्ट छोड़ी जा चुकी है।",
  error: "कुछ गड़बड़ हुई। कृपया थोड़ी देर बाद फिर कोशिश करें।",
  help: [
    "जनसंपर्क – आप ये लिख सकते हैं:",
    '• "मेनू" – मुख्य मेनू',
    '• "आज" – आज की पोस्ट देखें',
    '• "नई पोस्ट" – किसी भी मौके या विषय की पोस्ट / AI तस्वीर बनवाएं',
    '• "प्रोफ़ाइल" – नाम, पद, क्षेत्र, पोस्ट की भाषा और प्रोफ़ाइल फ़ोटो बदलें',
    '• "लॉगिन" – ऐप का लॉगिन लिंक पाएं',
    '• "भेज दिया" – पोस्ट शेयर हो गई',
    "• फ़ोटो भेजें – ऑफ़िस की मंज़ूरी के बाद इस्तेमाल होगी",
    '• "रिकैप" कैप्शन के साथ फ़ोटो भेजें, फिर "हो गया"',
    '• "मदद" – यह सूची',
  ].join("\n"),
  buttons: {
    skipYes: "⏭️ हाँ, छोड़ें",
    keep: "रहने दें",
    approve: "✅ मंज़ूर",
    change: "✏️ बदलें",
    skip: "⏭️ छोड़ें",
  },
};
export type Copy = typeof hi;

const en: Copy = {
  briefHeader: (n) => `Today's ${n} post${n === 1 ? "" : "s"} 👇`,
  noDrafts: "There are no new posts for today. New posts are prepared every morning.",
  notReady: 'The posters are still being prepared. Send "today" again in a little while.',
  askChange: "What would you like to change? Tell me by voice note or type it.",
  working: "Making your change…",
  stale: "That is an old draft. The latest draft is below.",
  loginLink: (url, minutes) => `Your login link (one use, valid ${minutes} minutes):\n${url}`,
  loginLimited: "Too many login links requested. Please try again in a while.",
  photoReceived: "Photo received. It will be used once your office approves it.",
  photoTooBig: "That photo is too large. Please send a smaller one.",
  photoFailed: "Could not receive the photo. Please send it again.",
  recapCollecting: (n) =>
    `${n} photo${n === 1 ? "" : "s"} received for the recap. Send more, or write "done".`,
  recapCreated: (n) => `${n} photos received for the recap. It will be ready soon.`,
  skipDone: "Okay, this post has been skipped.",
  sharedThanks: "Okay, the post is marked as shared.",
  forwardHint: 'Ready to forward. After sending, write "sent".',
  notRegistered: "This number is not registered with Jansampark. Please contact your office.",
  webButtonHint: "Please tap the button in the phone app, or write 1/2/3",
  skipConfirm: "Skip this post for sure?",
  requestFailed:
    'The change could not be made. Please type it again, or use "Edit caption" in the app.',
  transcriptFailed: "I could not understand the voice note. Please type your request.",
  audioTooLong: "The voice note is too long (up to 2 minutes). Please send a shorter one.",
  requestStale: "This post has changed. The latest draft is below.",
  nothingChanged: "I could not tell what to change. Please be a little more specific.",
  electionReview:
    "During the election period your consultant must review this post before approval. We have let them know.",
  recapTooFew: (n) =>
    `A recap needs at least 3 photos (you have ${n}). Please send more photos with "recap".`,
  postPreparing: 'Your post is being prepared. See it under "Today" in the app.',
  menuBody: (name) => `Hello ${name} 🙏 What would you like to do?`,
  menuButtons: { brief: "Today's posts", new: "Create new post", profile: "My profile" },
  profileMenu: (v) =>
    `Your profile:\n• Name: ${v.name}\n• Designation: ${v.designation}\n• Area: ${v.constituency}\n• Post language: ${v.lang}\n• Profile photo: ${v.photo}\n\nWhat do you want to change? Send a number:\n1 Name\n2 Designation (e.g. MLA)\n3 Area\n4 Post language\n5 Profile photo\n0 Back`,
  askField: {
    name: "Type your name (it will appear on the poster).",
    designation: "Type your designation (e.g. MLA, MP, Councillor).",
    constituency: "Type your constituency / ward (e.g. Lucknow Central).",
    lang: "Which language should posts be in? 1 हिंदी, 2 English",
    photo: "Send one clear photo of yourself (face clearly visible, front-facing).",
  },
  fieldSaved: "✅ Saved.",
  fieldInvalid:
    "That did not look right. Please type a short name or phrase (up to 80 characters).",
  langInvalid: "Please send 1 (हिंदी) or 2 (English).",
  profilePhotoSaved:
    "Photo received and set as your profile photo. It will be used on posters once you approve it in the app. The app link is below 👇",
  noProfilePhoto: "not set yet",
  profilePhotoPending: "waiting for approval",
  profilePhotoOk: "approved ✅",
  newPostIntro: (items) =>
    `Which occasion should the post be for?\n${items.join("\n")}\n${items.length + 1}. Write my own topic\n0 Back`,
  newPostNone:
    "No verified occasions in the calendar for the next 30 days. Write your own topic to get a post.",
  askTopic:
    "What should the post be about? Write a sentence or two (e.g. Thanks for yesterday's free health camp in the village).",
  topicTooLong: "Please make the topic shorter (up to 400 characters).",
  askScene: "What kind of picture do you want?",
  sceneButtons: { scene: "AI scene + my photo", plain: "Plain template" },
  generating: "Creating it… this can take about a minute ⏳",
  noPhotoForScene:
    'A scene poster needs one approved photo. Send "profile" to add a photo, then approve it in the app.',
  sceneBudget: "This month's AI limit is used up. A plain template post is still possible.",
  sceneFailed:
    "The scene could not be created. Please try again in a while, or choose the plain template.",
  onDemandFailed: "The post could not be created. Please try again.",
  chooseNumber: "Please send one number from the list, or 0 to go back.",
  cancelled: "Okay, cancelled.",
  keepDone: "Okay, the post stays.",
  recapWaiting:
    "The recap is waiting for photos to be approved. Approve them in the app or ask your office.",
  recapReady: "Your recap is ready 👇",
  changeUnavailable: 'Changes are not available yet. Please use "Edit caption" in the app.',
  postNotReady: "This poster is still being prepared. Please try again shortly.",
  postSkipped: "This post has already been skipped.",
  error: "Something went wrong. Please try again in a little while.",
  help: [
    "Jansampark – you can write:",
    '• "menu" – main menu',
    '• "today" – see today\'s posts',
    '• "new post" – a post or AI picture for any occasion or topic',
    '• "profile" – change name, designation, area, post language and profile photo',
    '• "login" – get the app login link',
    '• "sent" – the post has been shared',
    "• send a photo – used once your office approves it",
    '• send photos with the caption "recap", then "done"',
    '• "help" – this list',
  ].join("\n"),
  buttons: {
    skipYes: "⏭️ Yes, skip",
    keep: "Keep it",
    approve: "✅ Approve",
    change: "✏️ Change",
    skip: "⏭️ Skip",
  },
};

/** The message catalogue in the active language (Hindi when no language context is set). */
export const copy: Copy = new Proxy({} as Copy, {
  get: (_t, key: string) => (currentLang() === "en" ? en : hi)[key as keyof Copy],
});
