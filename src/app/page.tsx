import Link from "next/link";
import { AuthButtons } from "@/components/auth-buttons";
import { ClerkShell } from "@/components/clerk-shell";

// Public landing page: what Jansampark does, how it works, what it costs, and a way in.
export const metadata = {
  title: "जनसंपर्क – हर मौके की पोस्ट, हर सुबह तैयार",
  description:
    "Jansampark prepares a public representative's daily social posts for the moments that matter in their area, in their own photo and voice.",
};

const STEPS = [
  {
    hi: "हर सुबह पोस्ट तैयार",
    en: "Posts ready every morning",
    body: "आपके क्षेत्र के सत्यापित त्योहार, जयंती और स्थानीय मौकों के लिए आपकी फ़ोटो और नाम के साथ पोस्टर।",
  },
  {
    hi: "एक टैप में मंज़ूर",
    en: "Approve in one tap",
    body: "पढ़ें, बोलकर या लिखकर बदलाव बताएं, मंज़ूर करें। बिना आपकी मंज़ूरी कुछ भी शेयर नहीं होता।",
  },
  {
    hi: "सीधे शेयर करें",
    en: "Share anywhere",
    body: "फ़ोन के शेयर बटन से WhatsApp ग्रुप, Facebook या Instagram पर। पूरा इतिहास सुरक्षित रहता है।",
  },
];

// Each trust claim carries one line on how it is kept, true to the code: D-008 and D-032 (calendar),
// D-024 and D-030 (photo). Election mode has its own section above (D-022, FR12).
const FEATURES = [
  {
    hi: "सत्यापित कैलेंडर",
    en: "Only verified dates ever become posts.",
    howHi:
      "हर तारीख़ प्रकाशित स्रोत से इंसान जाँचता है, तभी पोस्ट बनती है। तिथियाँ खगोलीय गणना से निकलती हैं और फिर पंचांग से मिलाई जाती हैं।",
    howEn:
      "A person checks every date against a published source before any post is made. Tithi dates are computed astronomically, then checked against a published panchang.",
  },
  {
    hi: "आपकी असली फ़ोटो",
    en: "Your real photo, never altered by AI.",
    howHi:
      "आपकी असली फ़ोटो AI से बने बैकग्राउंड सीन के ऊपर रखी जाती है। चेहरा कभी AI से बनाया या बदला नहीं जाता।",
    howEn:
      "Your real photo is placed over an AI-made background scene. Your face is never generated or edited.",
  },
  {
    hi: "हिंदी और English",
    en: "Posts in the language you choose.",
  },
  {
    hi: "कार्यक्रम रिकैप",
    en: "Pick the best event photos and a press note.",
  },
  {
    hi: "AI सीन",
    en: "Festive backgrounds with your real photo placed on top.",
  },
];

const ELECTION = [
  {
    hi: "AI लेबल",
    en: "Posters with an AI-made scene carry an “AI-Generated” label during the election period.",
  },
  {
    hi: "कंप्लायंस लॉग",
    en: "Every post is logged: template, AI elements used, and who approved it.",
  },
  {
    hi: "स्टाफ़ की जाँच",
    en: "Posts flagged as an attack or a political claim need approval from office staff.",
  },
];

const PLANS = [
  {
    name: "Sampark",
    who: "पार्षद / Councillors",
    price: "₹799",
    unit: "/ माह",
    points: ["रोज़ की पोस्ट", "कैप्शन बदलें", "5 नई पोस्ट / माह"],
  },
  {
    name: "Sampark Pro",
    who: "विधायक, सांसद / MLAs, MPs",
    price: "₹2,999",
    unit: "/ माह",
    points: ["असीमित नई पोस्ट", "20 AI सीन / माह", "रिकैप, 2 स्टाफ़"],
    featured: true,
  },
  {
    name: "Agency",
    who: "सलाहकार / Consultancies",
    price: "₹1,499",
    unit: "/ प्रोफ़ाइल / माह",
    // D-037: at least 3 profiles, so Agency reads as a volume plan, not a cheaper Pro.
    note: "कम से कम 3 प्रोफ़ाइल (₹4,497 / माह से) · Minimum 3 profiles, from ₹4,497 a month",
    points: ["कई प्रोफ़ाइल", "स्टाफ़ कंसोल", "कंप्लायंस लॉग"],
  },
];

export default function Home() {
  return (
    <ClerkShell>
      <div className="min-h-dvh bg-white text-neutral-900">
        <header className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4">
          <span className="text-2xl font-bold text-[var(--accent)]">जनसंपर्क</span>
          <AuthButtons compact />
        </header>

        <main className="mx-auto flex max-w-5xl flex-col gap-16 px-4 pb-20">
          <section className="grid items-center gap-8 pt-6 md:grid-cols-2 md:pt-12">
            <div className="flex flex-col gap-5">
              <h1 className="text-4xl font-extrabold leading-tight md:text-5xl">
                हर ज़रूरी मौके की पोस्ट, <span className="text-[var(--accent)]">हर सुबह तैयार</span>
              </h1>
              <p className="text-lg text-neutral-700">
                Daily posts for the moments that matter in your area, with your own photo and words.
                Review, approve in one tap, share.
              </p>
              <AuthButtons />
              <p className="text-sm text-neutral-600">
                14 दिन मुफ़्त · कोई कार्ड नहीं · 14-day free trial
              </p>
            </div>
            {/* A made-up sample, labelled as one; the face circle stays a blank placeholder. */}
            <div aria-hidden="true" className="mx-auto w-full max-w-sm">
              <div className="overflow-hidden rounded-2xl border border-neutral-200 shadow-xl">
                <div className="relative flex aspect-square flex-col justify-between bg-gradient-to-br from-[#0f172a] via-[#1e293b] to-[#b45309] p-6 text-white">
                  <span className="absolute right-3 top-3 rounded-full bg-white px-2 py-0.5 text-xs font-bold text-neutral-900">
                    उदाहरण · Sample
                  </span>
                  <p className="text-sm font-semibold uppercase tracking-wider opacity-90">
                    26 नवंबर · संविधान दिवस
                  </p>
                  <p className="text-3xl font-extrabold leading-tight">
                    संविधान दिवस की हार्दिक शुभकामनाएं
                  </p>
                  <div className="flex items-center gap-3 rounded-xl bg-black/30 p-3">
                    <div className="h-12 w-12 rounded-full border-2 border-white bg-white/40" />
                    <div>
                      <p className="font-bold">राजेश कुमार</p>
                      <p className="text-sm opacity-90">विधायक – लखनऊ मध्य</p>
                    </div>
                  </div>
                </div>
                <div className="flex gap-2 bg-white p-3">
                  <span className="flex-1 rounded-lg bg-[var(--accent)] py-2 text-center font-semibold text-white">
                    मंज़ूर
                  </span>
                  <span className="flex-1 rounded-lg border border-neutral-300 py-2 text-center font-semibold">
                    बदलें
                  </span>
                </div>
              </div>
            </div>
          </section>

          <section className="flex flex-col gap-6">
            <h2 className="text-2xl font-bold">
              कैसे काम करता है{" "}
              <span className="text-base font-normal text-neutral-600">How it works</span>
            </h2>
            <ol className="grid gap-4 md:grid-cols-3">
              {STEPS.map((s, i) => (
                <li
                  key={s.en}
                  className="flex flex-col gap-2 rounded-2xl border border-neutral-200 p-5"
                >
                  <span className="text-sm font-semibold text-[var(--accent)]">{i + 1}</span>
                  <h3 className="text-lg font-bold">{s.hi}</h3>
                  <p className="text-sm text-neutral-600">{s.en}</p>
                  <p className="text-neutral-700">{s.body}</p>
                </li>
              ))}
            </ol>
          </section>

          <section className="flex flex-col gap-4 rounded-2xl border-2 border-[var(--accent)] p-5">
            <h2 className="text-2xl font-bold">
              चुनाव मोड{" "}
              <span className="text-base font-normal text-neutral-600">Election mode</span>
            </h2>
            <p className="text-neutral-700">
              चुनाव के समय AI लेबल, हर पोस्ट का रिकॉर्ड और स्टाफ़ की जाँच अपने आप। AI labels, a compliance
              log and staff review switch on for the election period set on your profile.
            </p>
            <ul className="grid gap-4 md:grid-cols-3">
              {ELECTION.map((e) => (
                <li key={e.hi} className="flex flex-col gap-1">
                  <p className="font-bold">{e.hi}</p>
                  <p className="text-sm text-neutral-600">{e.en}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className="flex flex-col gap-6">
            <h2 className="text-2xl font-bold">
              भरोसे के साथ बना{" "}
              <span className="text-base font-normal text-neutral-600">Built for trust</span>
            </h2>
            <ul className="grid gap-x-6 gap-y-4 sm:grid-cols-2 md:grid-cols-3">
              {FEATURES.map((f) => (
                <li key={f.hi} className="flex flex-col gap-1 border-t-2 border-[var(--accent)] pt-3">
                  <p className="font-bold">{f.hi}</p>
                  <p className="text-sm text-neutral-600">{f.en}</p>
                  {f.howHi && <p className="text-sm text-neutral-700">{f.howHi}</p>}
                  {f.howEn && <p className="text-sm text-neutral-600">{f.howEn}</p>}
                </li>
              ))}
            </ul>
          </section>

          <section className="flex flex-col gap-6" id="pricing">
            <h2 className="text-2xl font-bold">
              कीमत <span className="text-base font-normal text-neutral-600">Pricing</span>
            </h2>
            <div className="grid gap-4 md:grid-cols-3">
              {PLANS.map((p) => (
                <div
                  key={p.name}
                  className={`flex flex-col gap-3 rounded-2xl p-5 ${p.featured ? "border-2 border-[var(--accent)]" : "border border-neutral-200"}`}
                >
                  <p className="text-lg font-bold">{p.name}</p>
                  <p className="text-sm text-neutral-600">{p.who}</p>
                  <p>
                    <span className="text-3xl font-extrabold">{p.price}</span>{" "}
                    <span className="text-sm text-neutral-600">{p.unit}</span>
                  </p>
                  {"note" in p && p.note && (
                    <p className="text-sm font-semibold text-neutral-700">{p.note}</p>
                  )}
                  <ul className="flex flex-col gap-1 text-neutral-700">
                    {p.points.map((x) => (
                      <li key={x}>✓ {x}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            {/* D-037: no trial expiry exists yet, so the trial simply continues until payments open. */}
            <p className="text-sm text-neutral-600">
              शुरुआती कीमतें। भुगतान जल्द शुरू होगा; मुफ़्त ट्रायल में कार्ड नहीं चाहिए। 14 दिन बाद भी ट्रायल
              चलता रहेगा जब तक भुगतान शुरू नहीं होता, और कुछ भी चार्ज होने से पहले हम आपको बताएंगे।
            </p>
            <p className="text-sm text-neutral-600">
              Introductory prices. Payments open soon; the free trial needs no card. After day 14 your
              trial simply continues until payments open, and we will tell you before anything is charged.
            </p>
          </section>

          <section className="flex flex-col items-start gap-4 rounded-2xl bg-neutral-100 p-6">
            <h2 className="text-2xl font-bold">आज ही शुरू करें</h2>
            <p className="text-neutral-700">
              पहली पोस्ट पाँच मिनट में। Your first post in five minutes.
            </p>
            <AuthButtons />
            {/* /login only redirects to /sign-in once Clerk is on (D-027); staff and owners share one sign-in. */}
            <Link href="/sign-in" className="text-sm text-neutral-600 underline">
              दफ़्तर के स्टाफ़ भी यहीं साइन इन करें, कंसोल खुल जाएगा · Office staff: same sign-in, opens your
              console
            </Link>
          </section>
        </main>
        <footer className="border-t border-neutral-200 py-6 text-center text-sm text-neutral-600">
          © जनसंपर्क · Jansampark
        </footer>
      </div>
    </ClerkShell>
  );
}
