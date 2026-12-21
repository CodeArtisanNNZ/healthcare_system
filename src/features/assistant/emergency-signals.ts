export function hasEmergencySignals(value: string) {
  const q = value.normalize("NFC").replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();

  return [
    // Breathing / choking / severe allergic reaction
    /\b(can(?:not|'t) breathe|unable to breathe|not breathing|gasping for breath|severe difficulty breathing)\b/i,
    /\b(choking.{0,20}(cannot|can't|unable).{0,10}breathe|blue lips.{0,20}breath)\b/i,
    /\b(throat swelling.{0,24}breath|tongue swelling.{0,24}breath|anaphylaxis)\b/i,
    /শ্বাস.{0,18}(বন্ধ|কষ্ট|নিতে পারছি না|নিতে সমস্যা)/i,
    /(গলা|জিহ্বা).{0,14}ফুলে.{0,18}শ্বাসকষ্ট/i,
    /ঠোঁট.{0,12}নীল.{0,18}শ্বাস/i,
    /\b(shash|sas|dom).{0,20}(bondho|nite parchi na|kosto)\b/i,
    /\b(gola|jihba).{0,14}fule.{0,18}shash/i,

    // Chest pain / possible cardiac emergency
    /\b(severe chest pain|crushing chest pain|chest pressure|chest pain.{0,24}(sweating|breath|faint))\b/i,
    /বুকে.{0,16}(তীব্র ব্যথা|চাপ).{0,24}(শ্বাস|ঘাম|অজ্ঞান)?/i,
    /\bbuk(?:e)?\s+(?:e\s+)?(?:tibro\s+)?betha.{0,22}(shash|gham|ojnan)?\b/i,

    // Stroke / sudden neurologic deficit
    /\b(face droop|one sided weakness|one-sided weakness|slurred speech|sudden weakness on one side|sudden vision loss|sudden severe headache|thunderclap headache|worst headache of my life)\b/i,
    /হঠাৎ.{0,20}(তীব্র|প্রচণ্ড|ভয়ানক|ভয়ানক).{0,15}মাথা.{0,10}ব্যথা/i,
    /\b(hotat|hothat).{0,20}(tibro|prochondo|khub).{0,18}matha.{0,10}betha\b/i,
    /মুখ.{0,12}বেঁকে|এক পাশ.{0,12}(দুর্বল|অবশ)|কথা.{0,12}জড়িয়ে/i,
    /\b(mukh beke|ek pashe (?:durbol|obosh)|kotha joriye).{0,28}/i,

    // Consciousness / seizure
    /\b(unconscious|not waking up|unresponsive|fainted.{0,16}not waking)\b/i,
    /\b(seizure.{0,24}(5 minutes|five minutes|not stopping)|continuous seizure|repeated seizure.{0,24}no recovery)\b/i,
    /অজ্ঞান|জ্ঞান নেই|খিঁচুনি.{0,18}(থামছে না|৫ মিনিট|পাঁচ মিনিট)/i,
    /\b(ojnan|gian nai|khichuni.{0,18}(thamche na|5 minute|pach minute))\b/i,

    // Major bleeding / head injury / internal bleeding
    /\b(severe bleeding|uncontrolled bleeding|heavy bleeding.{0,18}(won't|will not|not) stop|vomiting blood|blood vomit)\b/i,
    /\b(head bleeding|bleeding from head|head injury.{0,20}(bleeding|unconscious)|severe head injury)\b/i,
    /রক্ত.{0,16}(বন্ধ হচ্ছে না|অনেক|বমি)|বমি.{0,10}রক্ত/i,
    /মাথা.{0,14}(থেকে|দিয়ে|কেটে).{0,14}রক্ত/i,
    /\b(matha.{0,14}(diye|theke|kete).{0,14}rokto|rokto bondho hocche na|bomi te rokto)\b/i,

    // Poisoning / overdose / severe burn / electrical injury / drowning
    /\b(poisoning|poison swallowed|medicine overdose|drug overdose|severe burn|electric shock.{0,20}unconscious|drowning.{0,20}not breathing)\b/i,
    /বিষ.{0,12}খেয়েছে|ওষুধ.{0,14}বেশি.{0,10}খেয়েছে|গুরুতর.{0,10}পোড়া|বিদ্যুৎস্পৃষ্ট.{0,14}অজ্ঞান/i,
    /\b(bish kheyeche|oshudh beshi kheyeche|agun e onek pure|current lege ojnan)\b/i,

    // Pregnancy / postpartum emergencies
    /\b(pregnan(?:t|cy).{0,24}(heavy bleeding|seizure|fainting)|delivery.{0,20}heavy bleeding)\b/i,
    /গর্ভাবস্থায়.{0,20}(অতিরিক্ত রক্তপাত|খিঁচুনি)|প্রসবের পর.{0,18}অতিরিক্ত রক্তপাত/i,
    /\b(pregnan(?:t|cy).{0,20}(onek rokto|khichuni)|delivery.{0,18}onek rokto)\b/i,
  ].some((pattern) => pattern.test(q));
}
