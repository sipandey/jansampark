import type { RenderTexts } from "@/core/rendering/poster";

// Text fixtures for sample renders and tests: short and long, Hindi and English.
export const TEXTS: Record<"hi" | "en", Record<"short" | "long", RenderTexts>> = {
  hi: {
    short: {
      occasion: "संविधान दिवस",
      headline: "संविधान दिवस की हार्दिक शुभकामनाएं",
      name: "राजेश कुमार",
      designation: "विधायक – लखनऊ मध्य",
    },
    long: {
      occasion: "अंतरराष्ट्रीय महिला दिवस की हार्दिक शुभकामनाएं",
      headline:
        "नारी शक्ति के सम्मान, समानता और सशक्तिकरण के संकल्प के साथ आप सभी को महिला दिवस की ढेरों शुभकामनाएं",
      name: "श्रीमती सुनीता देवी कुमारी शर्मा चौधरी जी",
      designation: "विधायक एवं अध्यक्ष, जिला विकास समिति – लखनऊ मध्य विधानसभा क्षेत्र",
    },
  },
  en: {
    short: {
      occasion: "Constitution Day",
      headline: "Warm wishes on Constitution Day",
      name: "Rajesh Kumar",
      designation: "MLA – Lucknow Central",
    },
    long: {
      occasion: "International Women's Day Greetings",
      headline:
        "Honouring the strength, equality and empowerment of women. Warm wishes to everyone on International Women's Day",
      name: "Shrimati Sunita Devi Kumari Sharma Chaudhary",
      designation:
        "MLA and Chairperson, District Development Committee – Lucknow Central Assembly Constituency",
    },
  },
};
