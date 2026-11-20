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

const FEATURES = [
  ["सत्यापित कैलेंडर", "Only verified dates ever become posts."],
  ["आपकी असली फ़ोटो", "Your face is never altered by AI."],
  ["हिंदी और English", "Posts in the language you choose."],
  ["कार्यक्रम रिकैप", "Pick the best event photos and a press note."],
  ["AI सीन", "Festive backgrounds with your real photo placed on top."],
  ["चुनाव मोड", "AI labels and a compliance log during elections."],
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
            <div aria-hidden="true" className="mx-auto w-full max-w-sm">
              <div className="overflow-hidden rounded-2xl border border-neutral-200 shadow-xl">
                <div className="flex aspect-square flex-col justify-between bg-gradient-to-br from-[#7c2d12] via-[#c2410c] to-[#f59e0b] p-6 text-white">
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

          <section className="flex flex-col gap-6">
            <h2 className="text-2xl font-bold">
              भरोसे के साथ बना{" "}
              <span className="text-base font-normal text-neutral-600">Built for trust</span>
            </h2>
            <ul className="grid gap-x-6 gap-y-4 sm:grid-cols-2 md:grid-cols-3">
              {FEATURES.map(([hi, en]) => (
                <li key={hi} className="border-t-2 border-[var(--accent)] pt-3">
                  <p className="font-bold">{hi}</p>
                  <p className="text-sm text-neutral-600">{en}</p>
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
                  <ul className="flex flex-col gap-1 text-neutral-700">
                    {p.points.map((x) => (
                      <li key={x}>✓ {x}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <p className="text-sm text-neutral-600">
              Introductory prices. Payments open soon; the free trial needs no card.
            </p>
          </section>

          <section className="flex flex-col items-start gap-4 rounded-2xl bg-neutral-100 p-6">
            <h2 className="text-2xl font-bold">आज ही शुरू करें</h2>
            <p className="text-neutral-700">
              पहली पोस्ट पाँच मिनट में। Your first post in five minutes.
            </p>
            <AuthButtons />
            <Link href="/login" className="text-sm text-neutral-600 underline">
              Consultancy staff sign-in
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
