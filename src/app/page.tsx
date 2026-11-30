import Image from "next/image";
import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { getLanguage } from "@/lib/language";
import styles from "./home.module.css";

const services = [
  {
    href: "/doctors",
    mark: "+",
    title: ["Find a doctor", "ডাক্তার খুঁজুন"],
    description: [
      "Search by name, specialty or area.",
      "নাম, বিশেষত্ব বা এলাকা দিয়ে খুঁজুন।",
    ],
  },
  {
    href: "/hospitals",
    mark: "H",
    title: ["Hospitals", "হাসপাতাল"],
    description: [
      "Browse facilities and departments.",
      "হাসপাতাল ও বিভাগগুলোর তথ্য দেখুন।",
    ],
  },
  {
    href: "/lab-tests",
    mark: "≡",
    title: ["Lab tests", "ল্যাব টেস্ট"],
    description: [
      "Look up tests and diagnostic centres.",
      "টেস্ট ও ডায়াগনস্টিক সেন্টার খুঁজুন।",
    ],
  },
  {
    href: "/caregivers",
    mark: "⌂",
    title: ["Home care", "হোম কেয়ার"],
    description: [
      "Explore nursing and caregiver support.",
      "নার্সিং ও পরিচর্যা সেবা খুঁজুন।",
    ],
  },
  {
    href: "/medicines",
    mark: "−",
    title: ["Medicine search", "ওষুধ খুঁজুন"],
    description: [
      "Compare listings across pharmacies.",
      "বিভিন্ন ফার্মেসির তালিকা তুলনা করুন।",
    ],
  },
  {
    href: "/patient#assistant-title",
    mark: "?",
    title: ["Symptom guidance", "উপসর্গ নিয়ে সহায়তা"],
    description: [
      "Describe symptoms and explore where to seek care.",
      "উপসর্গ জানিয়ে কোথায় সেবা নিতে পারেন তা দেখুন।",
    ],
  },
] as const;

const appointmentSteps = [
  {
    title: ["Send a request", "অনুরোধ পাঠান"],
    description: [
      "Choose a doctor or specialty, then share your preferred date and area.",
      "ডাক্তার বা বিশেষত্ব বেছে নিন। তারপর পছন্দের তারিখ ও এলাকা জানান।",
    ],
  },
  {
    title: ["We review it", "আমরা পর্যালোচনা করি"],
    description: [
      "An administrator reviews your preferences and checks the available options.",
      "অ্যাডমিন আপনার পছন্দ অনুযায়ী সম্ভাব্য অপশনগুলো পর্যালোচনা করেন।",
    ],
  },
  {
    title: ["Check your status", "অনুরোধের অবস্থা দেখুন"],
    description: [
      "Once confirmed, you’ll see the doctor, time and contact details in your account.",
      "নিশ্চিত হলে আপনার অ্যাকাউন্টে ডাক্তার, সময় ও যোগাযোগের তথ্য দেখতে পাবেন।",
    ],
  },
] as const;

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const [user, language] = await Promise.all([
    currentUser(),
    getLanguage(searchParams),
  ]);
  const bn = language === "bn";
  const localized = (values: readonly [string, string]) => values[bn ? 1 : 0];
  const patient = user?.role === "patient";
  const accountHref = user ? "/dashboard" : "/login";
  const recordsHref = patient
    ? "/patient/prescriptions"
    : user
      ? "/dashboard"
      : "/register";

  return (
    <div id="hcc-home" className={styles.page} lang={language}>
      <section className={styles.hero} aria-labelledby="home-title">
        <div className={`${styles.container} ${styles.heroGrid}`}>
          <div className={styles.heroCopy}>
            <h1 id="home-title">
              {bn ? (
                <>
                  স্বাস্থ্যসেবা, <em>হাতের নাগালে।</em>
                </>
              ) : (
                <>
                  Healthcare, <em>within reach.</em>
                </>
              )}
            </h1>
            <p className={styles.heroText}>
              {bn
                ? "ডাক্তার খুঁজুন, অ্যাপয়েন্টমেন্টের অনুরোধ করুন এবং আপনার প্রেসক্রিপশন ও ল্যাব রিপোর্ট এক জায়গায় রাখুন।"
                : "Find a doctor, request an appointment, and keep your prescriptions and lab reports together."}
            </p>
            <div className={styles.heroActions}>
              <Link href="/doctors" className={styles.solidCta}>
                {bn ? "ডাক্তার খুঁজুন" : "Find a doctor"}
                <span aria-hidden="true">→</span>
              </Link>
              <Link href="/appointments/request" className={styles.outlineCta}>
                {bn ? "অ্যাপয়েন্টমেন্টের অনুরোধ" : "Request an appointment"}
              </Link>
            </div>
            <Link href={accountHref} className={styles.accountLink}>
              {user
                ? bn
                  ? "ড্যাশবোর্ড খুলুন"
                  : "Open dashboard"
                : bn
                  ? "অ্যাকাউন্টে লগ ইন করুন"
                  : "Log in to your account"}
              <span aria-hidden="true">→</span>
            </Link>
          </div>
          <div className={styles.heroPhoto}>
            {/* Photo by Cedric Fauntleroy on Pexels (4266936). */}
            <Image
              src="/images/hero-care-consultation.webp"
              alt={
                bn
                  ? "একজন চিকিৎসক রোগীর সঙ্গে কথা বলছেন"
                  : "A healthcare professional talking with a patient"
              }
              fill
              preload
              sizes="(max-width: 760px) calc(100vw - 36px), (max-width: 1240px) 47vw, 560px"
            />
          </div>
        </div>
      </section>

      <div className={`${styles.container} ${styles.emergencyWrap}`}>
        <Link href="/emergency" className={styles.emergency}>
          <span className={styles.emergencyIcon} aria-hidden="true">
            +
          </span>
          <span>
            <strong>{bn ? "জরুরি সহায়তা" : "Emergency help"}</strong>
            <span>
              {bn
                ? "জরুরি যোগাযোগ ও অ্যাম্বুলেন্সের তথ্য দেখুন।"
                : "Find emergency contacts and ambulance information."}
            </span>
          </span>
          <span className={styles.emergencyArrow} aria-hidden="true">
            →
          </span>
        </Link>
      </div>

      <section
        className={styles.services}
        id="services"
        aria-labelledby="services-title"
      >
        <div className={`${styles.container} ${styles.servicesLayout}`}>
          <div className={styles.servicesIntro}>
            <h2 id="services-title">
              {bn ? "স্বাস্থ্যসেবা খুঁজুন" : "Explore health services"}
            </h2>
            <p>
              {bn
                ? "বিশেষজ্ঞ চিকিৎসক থেকে বাসায় পরিচর্যা, প্রয়োজন অনুযায়ী সেবা খুঁজুন।"
                : "From specialist care to support at home, find the services you need in Dhaka."}
            </p>
          </div>
          <div className={styles.serviceGrid}>
            {services.map(({ href, title, description, mark }) => (
              <Link key={href} href={href} className={styles.serviceCard}>
                <span className={styles.serviceMark} aria-hidden="true">
                  {mark}
                </span>
                <h3>{localized(title)}</h3>
                <p>{localized(description)}</p>
                <span className={styles.serviceArrow} aria-hidden="true">
                  →
                </span>
              </Link>
            ))}
          </div>
          <div className={styles.servicesPhoto}>
            {/* Photo by Derek Finch on Unsplash (bD1bK7IUvd8). */}
            <Image
              src="/images/health-services-stethoscope.webp"
              alt=""
              fill
              sizes="(max-width: 760px) calc(100vw - 36px), (max-width: 1000px) 38vw, 260px"
            />
          </div>
        </div>
      </section>

      <section
        className={`${styles.container} ${styles.section}`}
        aria-labelledby="records-title"
      >
        <div className={styles.records}>
          <div className={styles.recordsCopy}>
            <h2 id="records-title">
              {bn
                ? "আপনার স্বাস্থ্যতথ্য এক জায়গায়"
                : "Your health records, in one place"}
            </h2>
            <p>
              {bn
                ? "ব্যক্তিগত অ্যাকাউন্টে প্রেসক্রিপশন ও ল্যাব রিপোর্ট আপলোড করুন এবং প্রয়োজনের সময় আবার দেখুন।"
                : "Upload prescriptions and lab reports to your private account and find them again when you need them."}
            </p>
            <Link href={recordsHref} className={styles.recordsCta}>
              {patient
                ? bn
                  ? "প্রেসক্রিপশন দেখুন"
                  : "View prescriptions"
                : user
                  ? bn
                    ? "ড্যাশবোর্ড খুলুন"
                    : "Open dashboard"
                  : bn
                    ? "অ্যাকাউন্ট তৈরি করুন"
                    : "Create an account"}
              <span aria-hidden="true">→</span>
            </Link>
          </div>
          <ul className={styles.recordTypes}>
            <li className={styles.recordType}>
              <span className={styles.fileIcon} aria-hidden="true" />
              {patient ? (
                <Link href="/patient/prescriptions">
                  {bn ? "প্রেসক্রিপশন" : "Prescriptions"}
                </Link>
              ) : (
                <span>{bn ? "প্রেসক্রিপশন" : "Prescriptions"}</span>
              )}
            </li>
            <li className={styles.recordType}>
              <span className={styles.fileIcon} aria-hidden="true" />
              {patient ? (
                <Link href="/patient/reports">
                  {bn ? "ল্যাব রিপোর্ট" : "Lab reports"}
                </Link>
              ) : (
                <span>{bn ? "ল্যাব রিপোর্ট" : "Lab reports"}</span>
              )}
            </li>
          </ul>
        </div>
      </section>

      <section
        className={`${styles.container} ${styles.section}`}
        aria-labelledby="appointments-title"
      >
        <h2 id="appointments-title">
          {bn
            ? "অ্যাপয়েন্টমেন্টের অনুরোধ যেভাবে কাজ করে"
            : "How appointment requests work"}
        </h2>
        <ol className={styles.steps}>
          {appointmentSteps.map(({ title, description }, index) => (
            <li key={title[0]}>
              <span className={styles.stepNumber} aria-hidden="true">
                {index + 1}
              </span>
              <h3>{localized(title)}</h3>
              <p>{localized(description)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section
        className={`${styles.container} ${styles.anatomy}`}
        aria-labelledby="anatomy-title"
      >
        <h2 id="anatomy-title">
          {bn ? "মানবদেহ অন্বেষণ করুন" : "Explore the human body"}
        </h2>
        <p>
          {bn
            ? "থ্রিডি ভিউতে প্রধান অঙ্গগুলো ঘুরিয়ে ও জুম করে দেখুন।"
            : "Rotate and zoom to explore major organs in an interactive 3D view."}
        </p>
        <details className={styles.anatomyDetails}>
          <summary>{bn ? "থ্রিডি ভিউ খুলুন" : "Open 3D body explorer"}</summary>
          <iframe
            src={`/anatomy-explorer-v13.html?lang=${language}`}
            title={
              bn
                ? "ইন্টারঅ্যাকটিভ থ্রিডি মানবদেহ"
                : "Interactive 3D human anatomy"
            }
            loading="lazy"
            allowFullScreen
          />
        </details>
      </section>
    </div>
  );
}
