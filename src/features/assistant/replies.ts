import { conversationalFollowUpReply, isRedFlagAttribute, type ClinicalConceptMatch, type ClinicalEvidence, type FollowUpQuestion } from "@/lib/clinical-reasoning";
import { categoryTitle, type Category, type ConversationLanguage, type DoctorTriage } from "./contracts";

function medicineFirstGuidance(
  conceptCode: string | null,
  language: ConversationLanguage,
) {
  if (conceptCode === "headache") {
    if (language === "bn") {
      return "মৃদু মাথাব্যথা হলে বিশ্রাম, পানি পান, নিয়মিত খাবার ও কিছুক্ষণ স্ক্রিন থেকে দূরে থাকা সহায়ক হতে পারে। ব্যথা না কমলে, বারবার হলে, বা দৈনন্দিন কাজে বাধা দিলে আগে একজন সাধারণ চিকিৎসক বা মেডিসিন ডাক্তার দেখান।";
    }

    if (language === "banglish") {
      return "Mild matha betha hole rest, pani, regular khabar ebong kichukhon screen theke dure thaka helpful hote pare. Betha na komle, bar bar hole, ba daily kaj-e problem korle age General Physician ba Medicine doctor dekhan.";
    }

    return "For a mild headache, rest, fluids, regular food, and a break from screen strain may help. If it does not improve, keeps returning, or affects daily life, start with a General Physician or Medicine doctor.";
  }

  if (conceptCode === "dizziness") {
    if (language === "bn") {
      return "মাথা ঘুরলে বসে বা শুয়ে পড়ুন, সিঁড়ি বা গাড়ি চালানো এড়িয়ে চলুন এবং সম্ভব হলে পানি পান করুন। এটি চলতে থাকলে, বারবার হলে, বা উদ্বেগজনক মনে হলে একজন সাধারণ চিকিৎসক বা মেডিসিন ডাক্তার দেখান।";
    }

    if (language === "banglish") {
      return "Matha ghurle bose ba suye porun, siri ba gari chalano avoid korun, ebong possible hole pani pan korun. Eta cholte thakle, bar bar hole, ba chintar mone hole General Physician ba Medicine doctor dekhan.";
    }

    return "If you feel dizzy, sit or lie down, avoid driving or stairs, and drink fluids if you can. If it continues, returns, or worries you, start with a General Physician or Medicine doctor.";
  }

  return null;
}

export function unclearSymptomReply(language: ConversationLanguage) {
  if (language === "bn") {
    return "কী সমস্যা, কোথায় এবং কতদিন ধরে হচ্ছে? হঠাৎ তীব্র বা দ্রুত খারাপ হলে জরুরি চিকিৎসা নিন।";
  }

  if (language === "banglish") {
    return "Ki problem, kothay ebong koto din dhore? Hotat tibro ba rapidly worse hole emergency care nin.";
  }

  return "What is the symptom, where is it, and when did it start? Seek emergency care if it is sudden and severe or rapidly worsening.";
}

// Keep the conversation layer separate from medical routing: it can explain
// the existing decision, but cannot change urgency or recommend medication.
function symptomAcknowledgement(
  concept: ClinicalConceptMatch | null,
  language: ConversationLanguage,
) {
  if (!concept) return "";
  const banglishNames: Record<string, string> = {
    headache: "matha betha", dizziness: "matha ghora", fever: "jor",
    cough: "kashi", nausea: "bomi bomi bhab", vomiting: "bomi",
    diarrhea: "patla paykhana", chest_pain: "buke betha",
    breathing_difficulty: "shashkosto", abdominal_pain: "pet betha",
    general_weakness: "durbolota", sore_throat: "gola betha",
    back_pain: "pithe betha", eye_problem: "chokher shomossha",
  };
  if (language === "bn") {
    return concept.canonical_bn
      ? `আপনি ${concept.canonical_bn} নিয়ে বলছেন।`
      : "";
  }
  if (language === "banglish") {
    const name = banglishNames[concept.code];
    return name ? `Apni ${name} niye bolchen.` : "";
  }
  return `You're describing ${concept.canonical_name.toLowerCase()}.`;
}

export function naturalFollowUp({
  question, language, evidence, concept, firstTurn,
}: {
  question: FollowUpQuestion;
  language: ConversationLanguage;
  evidence: ClinicalEvidence[];
  concept: ClinicalConceptMatch | null;
  firstTurn: boolean;
}) {
  const prompt = conversationalFollowUpReply(question, language, evidence);
  if (isRedFlagAttribute(question.attribute_key)) {
    const lead = language === "bn"
      ? "আগে একটি জরুরি বিষয় নিশ্চিত করি।"
      : language === "banglish"
        ? "Age ekta joruri bishoy nishchit kori."
        : "First, I want to check for a warning sign.";
    return [lead, prompt].join(" ");
  }
  return [firstTurn ? symptomAcknowledgement(concept, language) : "", prompt]
    .filter(Boolean).join(" ");
}

export function humanReply({
  language,
  requestedCategory,
  category,
  urgent,
  triage,
  resultCount,
  location,
  usedNearby,
  matchedArea,
  primaryConceptCode,
  primaryConcept,
}: {
  language: ConversationLanguage;
  requestedCategory: Category;
  category: Category;
  urgent: boolean;
  triage: DoctorTriage | null;
  resultCount: number;
  location: string;
  usedNearby: boolean;
  matchedArea: string;
  primaryConceptCode: string | null;
  primaryConcept: ClinicalConceptMatch | null;
}) {
  if (urgent) {
    const notice = triage?.emergency_notice?.trim();

    if (language === "bn") {
      return ["এখনই নিকটস্থ জরুরি বিভাগে যান। জরুরি অ্যাম্বুলেন্সের জন্য ৯৯৯-এ কল করুন। অনলাইন উত্তরের জন্য অপেক্ষা করবেন না।", notice].filter(Boolean).join(" ");
    }
    if (language === "banglish") {
      return ["Ekhoni nearest emergency department-e jan. Ambulance-er jonno 999-e call korun. Online reply-er jonno wait korben na.", notice].filter(Boolean).join(" ");
    }
    return ["Go to the nearest emergency department now. Call 999 for an emergency ambulance. Do not wait for an online reply.", notice].filter(Boolean).join(" ");
  }

  if (requestedCategory === "doctor") {
    const specialty = triage?.primary_specialty_name?.trim();
    const localGuidance = medicineFirstGuidance(primaryConceptCode, language);
    const guidance = localGuidance || triage?.patient_guidance || "";

    if (specialty) {
      const nearby = usedNearby && matchedArea;
      if (language === "bn") {
        return [guidance || symptomAcknowledgement(primaryConcept, language), localGuidance ? "" : `আপনার উপসর্গের জন্য ${specialty} দিয়ে শুরু করা যুক্তিসংগত হতে পারে।`, nearby ? `কাছের ${matchedArea} এলাকার ডাক্তার দেখাচ্ছি।` : !resultCount ? "এই মুহূর্তে তালিকায় সংশ্লিষ্ট ডাক্তার নেই।" : "", "শুধু এই তথ্য থেকে রোগ নিশ্চিত করা যায় না।"].filter(Boolean).join(" ");
      }
      if (language === "banglish") {
        return [guidance || symptomAcknowledgement(primaryConcept, language), localGuidance ? "" : `Apnar symptom-er jonno ${specialty} diye shuru kora reasonable hote pare.`, nearby ? `Kacher ${matchedArea} area-r doctor dekhacchi.` : !resultCount ? "Ekhon talikay matching doctor nei." : "", "Shudhu ei information diye rog nishchit kora jay na."].filter(Boolean).join(" ");
      }
      return [guidance || symptomAcknowledgement(primaryConcept, language), localGuidance ? "" : `Based on what you described, a ${specialty} would be a reasonable starting point.`, nearby ? `I found doctors in nearby ${matchedArea}.` : !resultCount ? "There are no matching doctors in our directory right now." : "", "I can’t confirm a diagnosis from these symptoms alone."].filter(Boolean).join(" ");
    }

    if (resultCount > 0) {
      if (language === "bn") {
        return usedNearby && matchedArea
          ? `${location}-এ exact matching doctor না থাকায় কাছের ${matchedArea} এলাকার doctor দেখাচ্ছি। যদি উপসর্গ থেকে specialist জানতে চান, সমস্যাটা নিজের ভাষায় লিখুন।`
          : "আপনার search অনুযায়ী matching doctor পেয়েছি। নিচে সবচেয়ে relevant doctorগুলো দেখুন। যদি আসলে উপসর্গ থেকে কোন specialist দরকার সেটা জানতে চান, তাহলে সমস্যাটা নিজের ভাষায় লিখুন।";
      }

      if (language === "banglish") {
        return usedNearby && matchedArea
          ? `${location}-e exact matching doctor na thakay kacher ${matchedArea} area-r doctor dekhacchi. Symptom theke specialist jante chaile problem-ta nijer vashay likhun.`
          : "Apnar search onujayi matching doctor peyechi. Niche relevant doctor-gulo dekhun. Jodi symptom theke kon specialist dorkar seta jante chan, tahole problem-ta nijer vashay likhun.";
      }

      return usedNearby && matchedArea
        ? `There was no exact matching doctor in ${location}, so I am showing the closest matches from ${matchedArea}. If you want symptom-based specialist guidance, describe what is happening in your own words.`
        : "I found matching doctors for your search. The closest results are below. If you want symptom-based specialist guidance instead, describe what is happening in your own words.";
    }

    if (language === "bn") {
      return "আপনার কথায় এখনো নির্দিষ্ট specialist বেছে নেওয়ার মতো পরিষ্কার উপসর্গ পাওয়া যাচ্ছে না। কী সমস্যা হচ্ছে, শরীরের কোথায়, কতদিন ধরে, ব্যথা/জ্বর/বমি/শ্বাসকষ্ট আছে কি না—এগুলো একসাথে লিখুন। তারপর আমি কোন ধরনের ডাক্তার দেখানো উচিত সেটা মিলিয়ে বলব।";
    }

    if (language === "banglish") {
      return "Ekhono specific specialist choose korar moto clear symptom pacchi na. Ki problem hocche, body-r kothay, koto din dhore, betha/jor/bomi/shashkosto ache kina—egulo ekshathe likhun. Tarpor kon type-er doctor dekhano uchit seta match kore bolbo.";
    }

    return "I do not have enough symptom detail yet to choose a specialist safely. Tell me what is happening, where in your body, how long it has been going on, and whether you have pain, fever, vomiting, breathing trouble, weakness, or another important symptom. Then I can route you to the most relevant type of doctor.";
  }

  const label = categoryTitle[category].toLowerCase();

  if (language === "bn") {
    return resultCount
      ? `আপনার কথার সাথে মিলিয়ে ${resultCount}টি ${label} result পেয়েছি${location ? ` (${location})` : ""}। নিচে সবচেয়ে relevantগুলো দেখুন।`
      : "এই কথার সাথে matching result পাইনি। নাম, সেবা বা জায়গাটা আরেকটু নির্দিষ্ট করে লিখুন।";
  }

  if (language === "banglish") {
    return resultCount
      ? `Apnar query-r sathe ${resultCount}ta ${label} result peyechi${location ? ` (${location})` : ""}. Niche relevant result-gulo dekhun.`
      : "Matching result pacchi na. Naam, service ba location-ta ektu specific kore likhun.";
  }

  return resultCount
    ? `I found ${resultCount} relevant ${label} result${resultCount === 1 ? "" : "s"}${location ? ` in ${location}` : ""}. The closest matches are below.`
    : "I could not find a matching result. Try giving me a more specific name, service, or location.";
}
