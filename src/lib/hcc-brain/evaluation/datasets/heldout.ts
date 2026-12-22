// Hand-authored synthetic text; independent of search implementation and tuning set.
// Lexical labels, not clinical findings. No actual patient histories.
export type HeldoutCase = {
  id:string;
  language:'en'|'bn'|'banglish'|'mixed';
  category:string;
  text:string;
  expectedMentions:{
    code:string; assertion:'present'|'absent'|'uncertain';
    temporal:'current'|'historical'|'resolved'|'recurring'|'hypothetical'|'uncertain';
    subject:'self'|'other'|'unknown';
    duration?:{value:number;unit:'second'|'minute'|'hour'|'day'|'week'|'month'|'year'};
    intensity?:string; subjectDetail?:string;
  }[];
  ambiguityAlternatives?:string[][];
  clarification?:boolean;
  unknown?:boolean;
  intent?:string;
};
const en = `
#single
headache~present~current~self~_~mild|I have a mild headache this afternoon.
head-pressure|There is a pressing feeling in my head.
dizziness|I'm feeling dizzy when I stand.
lightheadedness|I feel light headed after getting up.
eye-itch|Both of my eyes are itching.
eye-redness|My right eye has gone red.
watery-eyes|My eyes keep watering indoors.
blurred-vision|My sight looks blurry today.
eye-pain|There is pain in my left eye.
ear-pain|An earache kept me awake.
ear-ringing|I hear ringing inside my ears.
ear-itch|Inside of my ear feels itchy.
runny-nose|My nose won't stop running.
blocked-nose|One nostril feels completely stuffy.
sneezing|I keep sneezing in this room.
nose-itch|The inside of my nose is itchy.
sore-throat|My throat hurts when I talk.
dry-throat|My throat feels unusually dry.
hoarse-voice|My voice sounds hoarse this morning.
cough|I've been coughing quite a bit.
dry-cough|There's a dry cough that bothers me.
chest-tightness|My chest feels tight.
chest-pain|I feel a pain in the chest.
breathlessness|I am short of breath.
palpitations|My heart is pounding.
fever|I have a fever today.
chills|I am shivering even indoors.
sweating|I'm sweating through my shirt.
fatigue|I feel tired all the time lately.
weakness|My body feels weak.
nausea|I feel queasy after lunch.
vomiting|I threw up after eating.
abdominal-pain|My belly aches.
bloating|My stomach feels bloated tonight.
heartburn|I have heartburn after dinner.
hiccups|The hiccups won't stop.
diarrhea|I've had loose stools today.
constipation|I'm dealing with constipation.
appetite-loss|I have no appetite for dinner.
thirst|I'm feeling unusually thirsty.
dry-mouth|My mouth feels dry.
toothache|One of my teeth really hurts.
gum-pain|The pain is in my gums.
mouth-ulcer|I have a sore inside my mouth.
skin-itch~present~current~self~_~severe|I have severe skin itching.
skin-rash|A rash appeared on my arm.
dry-skin|The skin on my hands is dry.
skin-swelling|My skin looks swollen in one spot.
bruising|I noticed a bruise on my arm.
back-pain|My lower back aches today.
neck-pain|My neck hurts when I turn.
shoulder-pain|There is an ache in my shoulder.
knee-pain|My knee is painful on the stairs.
joint-stiffness|My joints feel stiff.
muscle-ache|My muscles are sore.
muscle-cramp|I'm getting a muscle cramp.
tingling|I feel pins and needles in my fingers.
numbness|My hand feels numb.
hand-swelling|My hand is swollen.
foot-swelling|One of my feet is swollen.
urinary-burning|It burns when I urinate.
frequent-urination|I'm urinating more often.
sleep-difficulty|I can't fall asleep at night.
sleepiness|I'm drowsy in the daytime.
restlessness|I can't settle down; I feel restless.
#typo
headache|I woke up with a bad hedache.
fever|I have a fevr.
cough|This couhg is bothering me.
constipation|I think I have constipaton.
dizziness|I am feeling dizy today.
toothache|My toothache is now a terrible tooth ake.
nausea|I'm feeling nausia.
sore-throat|I woke with a sore thorat.
abdominal-pain|There's abdomnal pain.
blurred-vision|I'm having blured vision.
sweating|I can't stop sweeating.
back-pain|This bak pain is annoying.
sleepiness|I'm so sleeeepy.
ear-pain|My ear achs.
sneezing|I'm sneezzing repeatedly.
dry-mouth|Suffering from a dry mouht.
hiccups|I have hicups.
diarrhea|I've got diarhea.
palpitations|Experiencing palpitaions.
skin-rash|I've noticed a skin rsh.
#negation
fever~absent|I don't have a fever.
cough~absent;headache|No cough, but my head hurts.
nausea~absent;vomiting|Not nauseated, although I threw up.
chest-pain~absent;chest-tightness|No chest pain, just a tight sensation.
sore-throat~absent;blocked-nose|My throat isn't sore but my nose is blocked.
diarrhea~absent;constipation|Not diarrhea; I have constipation.
skin-itch~absent|My skin is not itching.
dizziness~absent|I am not dizzy.
headache~absent;fever~absent|Neither headache nor fever today.
back-pain~absent|My back does not hurt.
dry-cough~absent|There isn't a dry cough.
#temporal
fever~present~historical|I had a fever last Tuesday.
cough~absent~resolved|My cough has gone away.
headache~present~current~self~3:day|My head has ached for three days.
nausea~present~current~self~20:minute|I've felt nauseous for 20 minutes.
back-pain~present~current~self~2:week|For 2 weeks my back has hurt.
sore-throat~present~current~self~5:hour|My sore throat started 5 hours ago.
dizziness~present~recurring|Every so often I get dizzy.
fever~uncertain~hypothetical|If I had a fever, would a thermometer show it?
ear-pain~present~historical;ear-pain~absent~resolved|My ear hurt yesterday but not today.
cough~present~current~self~1:month|A cough has persisted for one month.
#multiple
dry-mouth;thirst|My mouth is dry and I'm thirsty.
headache;cough;fever|I'm dealing with a headache, cough and fever.
cough~present~current~self~2:day;fever~present~current~self~6:hour|I've been coughing for two days; the fever began six hours ago.
thirst;sweating|I'm sweating even though I've been drinking, and still thirsty.
numbness;tingling|My fingers are both numb and tingling.
ear-itch;ear-ringing|My ear feels itchy and there's a ringing sound.
nausea;abdominal-pain;bloating|Queasy with belly pain and bloating.
neck-pain;shoulder-pain|Both my neck and shoulder hurt.
sneezing;runny-nose;eye-itch|I'm sneezing, my nose runs and my eyes itch.
toothache;gum-pain|My tooth hurts along with my gums.
#subject
fever~present~historical~other|My aunt had a fever yesterday.
headache~present~current~other;cough|My brother's head aches, and I have a cough.
skin-rash~present~current~other|My little sister has a rash.
ear-pain~present~current~unknown|Earache again, who is this about?
fever~absent~current~other~_~_~father;fever|Dad has no fever; I have one.
cough~present~current~other~_~_~brother;headache~present~current~other~_~_~sister|My brother is coughing and my sister's head hurts.
back-pain~present~current~other~_~_~mother|Mum's back hurts, but I am asking for her.
#ambiguity
?dizziness+lightheadedness|My head feels funny and floaty.
?chest-tightness+chest-pain|Something uncomfortable around my chest.
?weakness+fatigue|I just feel drained.
?skin-itch+skin-rash|My skin is acting up.
?abdominal-pain+bloating|Something off with my belly.
?numbness+tingling|There's a strange sensation in my fingers.
?dry-throat+sore-throat|My throat doesn't feel normal.
?skin-swelling+skin-rash|A raised patch appeared on my skin.
#negative
-|I'm looking for a hospital near Dhanmondi.
-|Please help me book an appointment.
-|The fever chart is a spreadsheet title.
-|That song has a catchy beat.
-|I bought a pair of blue jeans.
-|The back button has disappeared.
-|This movie is a thriller, not a symptom report.
-|Good morning!
-|Our school has a sports day.
-|What's the price of paracetamol?
-|Is the pharmacy still open?
-|The server is running too hot.
-|The word cough is five letters.
-|Show me a photograph of the moon.
-|Can you recommend a caregiver?
#unknown
!|I feel a fluttering in my left eyelid.
!|There is a new lump on my arm.
!|My tongue tastes metallic.
`;
const bn = `
#single
headache|আজ আমার মাথাটা ব্যথা করছে।
head-pressure|মাথার মধ্যে চাপ অনুভব করছি।
dizziness|উঠে দাঁড়ালেই মাথা ঘুরছে।
lightheadedness|হঠাৎ মাথা হালকা হালকা লাগছে।
eye-itch~present~current~self~_~ভীষণ|আমার চোখ দুটো ভীষণ চুলকাচ্ছে।
eye-redness|সকাল থেকে বাঁ চোখটা লাল।
watery-eyes|অনবরত চোখ বেয়ে পানি ঝরছে।
blurred-vision|আজ সবকিছু ঝাপসা দেখছি।
eye-pain|ডান চোখে ব্যথা অনুভব করছি।
ear-pain|শুতে গেলেই আমার কানে ব্যথা করে।
ear-ringing|কানের ভেতরে যেন শব্দ হচ্ছে।
ear-itch|আমার কানের ভেতরটা চুলকায়।
runny-nose|আমার নাক বেয়ে পানি ঝরছে।
blocked-nose|এক পাশের নাক বন্ধ হয়ে আছে।
sneezing|বারবার হাঁচি দিচ্ছি।
nose-itch|নাকের ভেতরটা চুলকাচ্ছে।
sore-throat|কথা বলতে গেলে গলায় ব্যথা লাগে।
dry-throat|আমার গলা শুকিয়ে যাচ্ছে।
hoarse-voice|আজ আমার গলার স্বর ভেঙে গেছে।
cough|কিছুক্ষণ পরপর কাশি হচ্ছে আমার।
dry-cough|আমার এই শুকনো কাশিটা বিরক্ত করছে।
chest-tightness|বুকের মধ্যে চাপ চাপ লাগে।
chest-pain|বুকে ব্যথা করছে আমার।
breathlessness|নিঃশ্বাস নিতে কষ্ট হচ্ছে আমার।
palpitations|আমার বুকটা ধড়ফড় করছে।
fever|আজ আমার জ্বর এসেছে।
chills|আমি কাঁপছি, ঠান্ডা ঠান্ডা লাগছে।
sweating|আমার শরীর থেকে প্রচুর ঘাম বের হচ্ছে।
fatigue|আমি খুব ক্লান্ত বোধ করছি।
weakness|শরীরটা দুর্বল দুর্বল লাগছে।
nausea|আমার বমি বমি লাগছে।
vomiting|সকালে আমি বমি করেছি।
abdominal-pain|আমার পেটের মধ্যে ব্যথা।
bloating|পেটটা ফেঁপে আছে।
heartburn|খাওয়ার পর আমার বুক জ্বালা করছে।
hiccups|একটানা হেঁচকি উঠছে আমার।
diarrhea|আজ আমার পাতলা পায়খানা হচ্ছে।
constipation|কোষ্ঠকাঠিন্যের সমস্যায় আছি আমি।
appetite-loss|খাবারের প্রতি আমার কোনো রুচি নেই।
thirst~present~current~self~_~খুব|আমার খুব পিপাসা লাগছে।
dry-mouth|আমার মুখটা শুকিয়ে গেছে।
toothache|আমার একটা দাঁতে ব্যথা হচ্ছে।
gum-pain|আমার মাড়িতে ব্যথা।
mouth-ulcer|মুখের ভেতরে ঘা হয়েছে আমার।
skin-itch|আমার গায়ের ত্বক চুলকাচ্ছে।
skin-rash|আমার হাতে ফুসকুড়ি উঠেছে।
dry-skin|আমার ত্বক খুব শুষ্ক লাগছে।
skin-swelling|আমার ত্বকের একটা অংশ ফুলে আছে।
bruising|আমার হাতে কালশিটে দাগ দেখছি।
back-pain|আমার পিঠে বেশ ব্যথা।
neck-pain|ঘাড় ঘোরাতে গেলে আমার ব্যথা লাগে।
shoulder-pain|আমার কাঁধটা ব্যথা করছে।
knee-pain|সিঁড়ি ভাঙতে আমার হাঁটুতে ব্যথা করে।
joint-stiffness|আমার গাঁটগুলো শক্ত শক্ত লাগছে।
muscle-ache|আমার পেশিতে ব্যথা অনুভব করছি।
muscle-cramp|আমার পেশিতে টান ধরেছে।
tingling|আমার আঙুলগুলো ঝিনঝিন করছে।
numbness|আমার হাতটা অবশ লাগছে।
hand-swelling|আমার ডান হাত ফুলে গেছে।
foot-swelling|আমার পায়ের পাতা ফুলে আছে।
urinary-burning|প্রস্রাব করার সময় আমার জ্বালা করে।
frequent-urination|বারবার প্রস্রাব করতে হচ্ছে আমার।
sleep-difficulty|রাতে ঘুম আসছে না আমার।
sleepiness|দিনেও আমার ঘুম ঘুম লাগে।
restlessness|আমার খুব অস্থির অস্থির লাগছে।
#typo
headache|আজকে মাথা বেথা করতেছে।
fever|আমার জর আসছে।
cough|আমার কাসি থামতেছে না।
sneezing|আমার হাচি হচ্ছে।
diarrhea|পাতলা পায়খানা হোচ্ছে আমার।
toothache|আমার দাত ব্যাথা করছে।
sore-throat|আমার গলা ব্যাথা করতেছে।
eye-itch|আমার চখ চুলকাচ্ছে।
blocked-nose|আমার নাখ বন্ধ।
bloating|আমার পেট ফাপা লাগতেছে।
tingling|আমার হাত ঝিনজিন করে।
nausea|বমিভাব্ব হচ্ছে আমার।
ear-pain|কানে বেথা লাগছে।
dry-mouth|মুক শুকায় যাচ্ছে।
dizziness|মাতা ঘুরছে আমার।
sleep-difficulty|রাতে ঘুমাতে অসুবিদা হয় আমার।
constipation|আমার কোষ্ঠ কাঠিন্য।
chest-tightness|বুকে চাঁপ লাগে।
#negation
fever~absent|আমার জ্বর নেই।
cough~absent;headache|কাশি নাই, তবে আমার মাথা ব্যথা করছে।
eye-pain~absent;eye-itch|চোখ ব্যথা হয় না আমার, শুধু চুলকায়।
vomiting~absent;nausea|আমার বমি হয়নি, বমিভাব হচ্ছে।
sore-throat~absent|আমার গলায় কোনো ব্যথা নেই।
diarrhea~absent;constipation|পাতলা পায়খানা নয়, আমার কোষ্ঠকাঠিন্য।
chest-pain~absent|আমার বুকে ব্যথা হচ্ছে না।
headache~absent;fever~absent|আমার মাথা ব্যথাও নেই, জ্বরও নেই।
dizziness~absent|আমার মাথা ঘোরে না।
dry-cough~absent|আমার শুকনা কাশি হচ্ছে না।
#temporal
fever~present~historical|গতকাল আমার জ্বর ছিল।
cough~absent~resolved|আগের কাশিটা আমার সেরে গেছে।
headache~present~current~self~৩:day|৩ দিন ধরে আমার মাথা ব্যথা করছে।
nausea~present~current~self~১০:minute|১০ মিনিট ধরে বমিভাব হচ্ছে আমার।
back-pain~present~current~self~2:week|দুই সপ্তাহ ধরে আমার পিঠে ব্যথা।
sore-throat~present~current~self~৪:hour|৪ ঘণ্টা ধরে আমার গলা ব্যথা করছে।
dizziness~present~recurring|মাঝে মাঝেই আমার মাথা ঘুরে।
fever~uncertain~hypothetical|যদি আমার জ্বর হয় তাহলে কি বুঝতে পারব?
ear-pain~present~historical;ear-pain~absent~resolved|গত রাতে আমার কানে ব্যথা ছিল, এখন নেই।
cough~present~current~self~1:month|এক মাস ধরে আমার কাশি হচ্ছে।
#multiple
thirst;dry-mouth|আমার তৃষ্ণা লাগছে আর মুখ শুকিয়ে যাচ্ছে।
headache;cough;fever|আমার জ্বর, কাশি এবং মাথা ব্যথা হচ্ছে।
abdominal-pain;bloating;nausea|পেট ব্যথা, পেট ফাঁপা আর বমিভাব আমার।
neck-pain;shoulder-pain|আমার ঘাড় ও কাঁধে ব্যথা।
runny-nose;sneezing;eye-itch|আমার নাক দিয়ে পানি পড়ছে, হাঁচি হচ্ছে, চোখ চুলকাচ্ছে।
toothache;gum-pain|আমার দাঁত আর মাড়ি ব্যথা করছে।
#subject
headache~present~current~other~_~_~father|আমার বাবার মাথা ব্যথা।
cough~present~current~other~_~_~sister|আমার বোনের কাশি হচ্ছে।
fever~present~historical~other~_~_~mother|গতকাল আমার মায়ের জ্বর ছিল।
knee-pain~present~current~other|আমার চাচার হাঁটুতে ব্যথা।
headache~present~current~other;cough|আমার ভাইয়ের মাথা ব্যথা, আমার কাশি।
eye-pain~present~current~other~_~_~mother|আম্মুর চোখে ব্যথা, আমি জানতে চাচ্ছি।
fever~absent~current~other~_~_~father;fever|আব্বুর জ্বর নেই, আমার জ্বর আছে।
#ambiguity
?dizziness+lightheadedness|মাথাটা কেমন জানি লাগছে আমার।
?fatigue+weakness|আমার শরীরে কুলাচ্ছে না।
?chest-tightness+chest-pain|বুকে কেমন যেন অস্বস্তি।
?skin-rash+skin-itch|গায়ের ত্বকে একটা সমস্যা হচ্ছে।
?abdominal-pain+bloating|পেটটা কেমন কেমন করছে।
?ear-ringing+ear-pain|কানের ভেতর অদ্ভুত একটা অনুভূতি।
?dry-mouth+dry-throat|মুখ গলার দিকটা কেমন শুকনা শুকনা লাগে।
#negative
-|ধানমন্ডিতে ভালো হাসপাতাল কোথায়?
-|আমার বাসায় একটা নীল চাদর আছে।
-|ওষুধের দোকান কখন খুলবে?
-|কাশি নামের শব্দটি একটা বইয়ে পড়েছি।
-|ছবির রং লাল করে দাও।
-|মাথা নামিয়ে লাইনটা লেখো।
-|আজকে খুব ভালো আবহাওয়া।
-|আমার জন্য ডাক্তার দেখানোর সময় ঠিক করা যাবে?
-|আসসালামু আলাইকুম।
-|পিছনের বোতামটা কোথায় গেল?
-|নাকফুলের দাম কত?
-|আজ বাংলা পরীক্ষা আছে।
#unknown
!|আমার জিভে অদ্ভুত ধাতব স্বাদ লাগে।
!|হাতের কাছে নতুন গুটি দেখা দিয়েছে আমার।
!|আমার চোখের পাতা লাফাচ্ছে।
`;
const banglish = `
#single
headache|Amar mathata dhore ache shokal theke.
head-pressure|Mathar vitore chap porar moto lage.
dizziness|Bichana theke uthtei matha ghure.
lightheadedness|Amar matha kemon halka lagche.
eye-itch|Chokh duita eto chulkay je pora hoy na.
eye-redness|Amar ekta chokh lal hoye gese.
watery-eyes|Ami kadchi na, tao chokh diye pani portese.
blurred-vision|Amar lekha gula jhapsha dekha jay.
eye-pain|Dan chokher vitore betha.
ear-pain|Ami bam kane betha pai.
ear-ringing|Amar kane shon shon shobdo.
ear-itch|Kaner vitorta chulkaitese.
runny-nose|Ami nak muchei jacchi, pani pore.
blocked-nose|Nak pura bondho amar.
sneezing|Amar ek sathe koyekta hachi uthlo.
nose-itch|Naker vitore khali chulkay.
sore-throat|Dhok gilar shomoy gola betha kore.
dry-throat|Amar gola ekdom shukai jay.
hoarse-voice|Kotha bolte gele gola vanga vanga shonay.
cough|Rat e kashi diya uthsi.
dry-cough|Amar shukna kashi shuru hoise.
chest-tightness|Amar buk e chap lagche.
chest-pain|Buke betha feel kori.
breathlessness|Nishash nite amar kosto hoy.
palpitations|Buk ta dhorfor kortese amar.
fever|Amar jor uthe geche.
chills|Ami thanda lagay kaptesi.
sweating|Fan er nicheo amar gham hocche.
fatigue|Saradin ami klanto thaki.
weakness|Kemon jani durbol durbol lage amar.
nausea|Khete gele amar bomi bomi lage.
vomiting|Ami ajke bomi korsi.
abdominal-pain|Pet er niche amar betha.
bloating|Amar pet fule fape achhe.
heartburn|Amar buk jolapora kore.
hiccups|Hecchi na, amar hechki uthtese.
diarrhea|Amar aj patla paykhana.
constipation|Amar koyekdin dhore koshthokathinno.
appetite-loss|Amar kono kichu khete iccha kore na.
thirst|Pani khaowar poreo amar pipasha lage.
dry-mouth|Amar mukh ta shukai gese.
toothache|Daat e betha paitesi.
gum-pain|Amar marir betha.
mouth-ulcer|Mukher bhitore amar gha hoise.
skin-itch|Shoriler chamra chulkay amar.
skin-rash|Amar hat e fushkuri uthse.
dry-skin~present~current~self~_~khub|Amar chamra khub shushko.
skin-swelling|Amar chamrar jaygata fule gese.
bruising|Amar pae kalshite daag.
back-pain|Boshe thakle pith betha kore.
neck-pain|Amar ghar ghuraile betha lage.
shoulder-pain|Bag nile kadhe betha.
knee-pain|Douranor pore amar hatu betha.
joint-stiffness|Shokal e amar joint shokto lage.
muscle-ache|Ami peshi betha feel kortesi.
muscle-cramp|Amar peshi te tan dhorse.
tingling|Hater angul amar jhinjhin kortese.
numbness|Amar angul obosh hoye ashe.
hand-swelling|Aj dekhi amar hat fule ache.
foot-swelling|Amar paer pata fule gese.
urinary-burning|Prosrab korle amar jala kore.
frequent-urination|Ami ghono ghono prosrab kortesi.
sleep-difficulty|Raat e chesta korleo amar ghum ashe na.
sleepiness|Class er majheo amar ghum ghum lage.
restlessness|Kothao boshe thakte pari na, amar osthir lage.
#typo
headache|Matha betah amar.
fever|amar jorr hoise.
cough|amar kasii ashe.
dizziness|amr mattha ghure.
sore-throat|Gola bethaaa kore.
toothache|Dat bytha amar.
nausea|Bomi bhabb lage.
diarrhea|Patla paikhna hoitese.
constipation|Kosto kathinno amar.
sneezing|Amar hachhi ase.
ear-pain|Kanne btha ami pai.
dry-mouth|mukh sukaiya jaay amar.
back-pain|Pithh betha kortase.
blurred-vision|Amar japsa dekha jay.
thirst|Trisna lagtesse.
numbness|Haat obos lagse.
skin-rash|Fuskuri uthse amar.
breathlessness|Amar shass kosto hocche.
#negation
fever~absent|Amar jor nai.
cough~absent;headache|Kashi nai bhai, amar shudhu matha betha.
fever~absent;cough|Amar jor nei kintu kashi hoitese.
nausea~absent;vomiting|Bomi bhab nai amar, tobe bomi hoise.
chest-pain~absent|Amar buk betha kore na.
sore-throat~absent;blocked-nose|Gola betha nai, amar nak bondho.
dizziness~absent|Amar matha ghuray na.
headache~absent;fever~absent|Na amar matha betha ache na jor ache.
skin-itch~absent|Amar ga chulkay na.
dry-cough~absent|amar shukna kashi hoy nai.
#temporal
headache~present~historical|Age amar matha betha chilo.
cough~absent~resolved|Amar kashi ekhon ar nai.
headache~present~current~self~3:day|Amar 3 din dhore matha batha.
fever~present~current~self~2:hour|Amar jor dui ghonta dhore.
dizziness~present~recurring|Majhe majhe amar matha ghure.
ear-pain~present~historical;ear-pain~absent~resolved|Age kane betha chilo amar, ekhon nai.
nausea~present~current~self~১৫:minute|Ami ১৫ minit dhore bomi bomi feel kortesi.
sleep-difficulty~present~current~self~2:week|Dui shoptaho dhore amar ghumate oshubidha.
cough~uncertain~hypothetical|Jodi amar kashi hoy tokhon?
back-pain~present~current~self~1:year|Ek bochor dhore amar pith betha.
#multiple
headache;fever;cough|Matha betha ar jor, tar sathe kashi amar.
abdominal-pain;nausea|Amar pet betha plus bomi bomi lagche.
back-pain;neck-pain|Ami pith o ghare betha pacchi.
runny-nose;sneezing|Amar nak diye pani pore and hachi dei.
thirst;dry-mouth|Pipasha lagche, abar amar mukho shukai jacche.
palpitations;sweating|Amar buk dhorfor kortese ar gham hocche.
#subject
headache~present~current~other~_~_~father|Amar abbur matha betha.
cough~present~current~other~_~_~sister|Apu shokal theke kashi ditesi.
fever~present~historical~other~_~_~mother|Amar ammur kalke jor chilo.
skin-rash~present~current~other|Amader basar bachchar fushkuri hoise.
headache~present~current~other;cough|Bhaiyar matha betha, amar kashi.
fever~present~current~other~_~_~brother|Amar choto bhai er jor, ami shudhu jiggesh kortesi.
ear-pain~present~current~unknown|Kane betha, kar ta bola hoy nai.
#ambiguity
?dizziness+lightheadedness|Matha amar kemon jani kore.
?fatigue+weakness|Amar shoril ta dhoyra ashe na.
?chest-tightness+chest-pain|Amar buke osposto oshosti.
?skin-itch+skin-rash|Chamray problem hocche amar.
?abdominal-pain+bloating|Amar pet e oshosti lagche.
?thirst+dry-mouth|Amar mukh gola pani pani chay, bujhte partesi na konta.
#negative
-|Ami gotokal nilkhet gesilam.
-|jor kore amar kaj korio na.
-|Kasir gaan ta chalao.
-|amar matha e ei gan ta ghure.
-|Buke pocket thaka shirt ta dao.
-|Ami ekta hospital khujte chai.
-|Amake ekjon caregiver er contact dewa jabe?
-|amar boi gula kothay?
-|Ami ajke pore exam dibo.
-|Kemon acho?
-|Jor shobder banan ki?
-|Ami Dhakay ghurte jabo.
#unknown
!|Amar nak e dhatur moto gondho pai.
!|Amar chokher pata lafay.
!|Hater niche amar ekta gota uthse.
`;
const mixed = `
#single
headache|My মাথা ব্যথা is getting distracting.
head-pressure|Amar মাথায় চাপ feel hocche.
dizziness|I feel matha ghora after getting off the bus.
lightheadedness|আমার মাথা feels light headed.
eye-itch|My চোখ চুলকাচ্ছে so much.
eye-redness|Amar left chokh lal hoyeche.
watery-eyes|আমার eyes keep watering.
blurred-vision|I have ঝাপসা দেখা while reading.
eye-pain|Chokh betha amar when I look left.
ear-pain|আমার right earache হচ্ছে.
ear-ringing|I hear a ringing কানের ভিতর।
ear-itch|Amar ear er ভিতর চুলকায়।
runny-nose|My nak দিয়ে পানি পড়ছে constantly.
blocked-nose|Amar nose ta blocked at night.
sneezing|I keep হাঁচি দিচ্ছি.
nose-itch|My নাকটা keeps itching.
sore-throat|Gola betha amar especially while speaking.
dry-throat|আমার dry throat হচ্ছে repeatedly.
hoarse-voice|Amar voice ta vanga vanga today.
cough|My কাশি is not stopping.
dry-cough|আমার dry cough শুরু হয়েছে।
chest-tightness|My বুকে চাপ feels strange.
chest-pain~present~current~self~_~ektu|Amar chest e ektu ব্যথা.
breathlessness|আমার breathing e kosto হচ্ছে।
palpitations|I feel my বুক ধড়ফড় করছে.
fever|Amar fever ache ajke.
chills|I'm shivering, amar thanda lagche.
sweating|আমার gham হচ্ছে while sitting.
fatigue|Ami really klanto these days.
weakness|আমার শরীর very weak লাগে।
nausea|Feeling bomi bomi after breakfast.
vomiting|I just বমি করেছি।
abdominal-pain|আমার belly pain হচ্ছে।
bloating|Amar pet feels bloated.
heartburn|খাওয়ার পর heartburn hocche amar.
hiccups|My hechki keeps coming.
diarrhea|Amar পাতলা পায়খানা after dinner.
constipation|I've constipation er problem.
appetite-loss|আমার appetite একদম নেই।
thirst|I feel পিপাসা all afternoon.
dry-mouth|Amar mukh খুব শুকিয়ে যাচ্ছে।
toothache|The দাঁত ব্যথা is mine.
gum-pain|Amar gums e ব্যথা।
mouth-ulcer|আমার মুখে একটা ulcer উঠেছে।
skin-itch|My skin চুলকাচ্ছে।
skin-rash|Amar skin e ফুসকুড়ি.
dry-skin|আমার skin is dry and rough.
skin-swelling|My ত্বক is swollen.
bruising|Amar leg e একটা কালশিটে.
back-pain|I'm having পিঠ ব্যথা।
neck-pain|My ghar betha after working.
shoulder-pain|Amar shoulder e ব্যথা when carrying things.
knee-pain|এই knee pain টা আমার.
joint-stiffness|Amar joints sokto feel kore.
muscle-ache|আমার muscles ache.
muscle-cramp|A muscle cramp, আমার পেশিতে টান।
tingling|My fingers ঝিনঝিন করে।
numbness|Amar palm অবশ লাগে।
hand-swelling|আমার hand ফুলে গেছে।
foot-swelling|Amar foot looks swollen.
urinary-burning|প্রস্রাব করলে আমার burning feel হয়।
frequent-urination|Ami urinate korte jai ঘনঘন।
sleep-difficulty|আমার ঘুম আসতে trouble হচ্ছে।
sleepiness|Amar sleepy লাগে during lecture.
restlessness|Amar restless লাগছে।
#typo
headache|Amar matha betaaa, office e focus nei.
fever|আমার fevr এসেছে।
cough|Ami kasii diteci during class.
sore-throat|গলা sore thorat er moto.
diarrhea|আমার diarhea হয়েছে।
nausea|Amar bomi vhaab hocche, can't focus.
back-pain|My পিঠ ব্যাথা after travel.
dizziness|Amar মাথা ghurtesse, feeling dizy.
constipation|আমার constipaton হচ্ছে।
palpitations|Amar বুক ধড়ফর kortese.
ear-pain|My kan e বেথা হচ্ছে।
sneezing|Ami sneezz korchi বার বার।
#negation
fever~absent;cough|Amar জ্বর nai but cough আছে।
headache~absent|আমার headache হচ্ছে না।
chest-pain~absent;chest-tightness|No buke betha, only বুক চাপ।
nausea;vomiting~absent|Amar nausea আছে but vomiting hoy nai.
dry-cough~absent|আমার dry cough নেই।
sore-throat~absent;runny-nose|Gola betha nai but আমার nose running.
dizziness~absent|I am not মাথা ঘোরা feeling.
cough~absent;fever~absent|আমার no cough, no jor.
eye-pain~absent;eye-itch|My chokh betha nai, শুধু itch হচ্ছে।
skin-rash~absent|Amar skin rash হয় নাই।
#temporal
headache~present~current~self~3:day|Amar headache তিন দিন ধরে হচ্ছে।
fever~present~historical|আমার fever ছিল yesterday.
nausea~present~current~self~30:minute|Bomi bhab amar last 30 মিনিট।
back-pain~present~current~self~2:month|My পিঠ ব্যথা for 2 months.
ear-pain~present~historical;ear-pain~absent~resolved|Yesterday kane betha chilo, আজ নেই।
cough~present~recurring|Amar কাশি comes and goes.
dizziness~present~current~self~15:second|আমার dizzy feeling last 15 seconds.
muscle-cramp~present~current~self~2:minute|Amar muscle e টান dhorse for 2 minutes.
fever~uncertain~hypothetical|If আমার জ্বর হয়, how would I know?
sleep-difficulty~present~current~self~1:week|I have ঘুমের অসুবিধা for one week.
#multiple
dry-cough;dry-throat|Amar dry cough with গলা শুকিয়ে যায়।
headache;eye-pain|আমার মাথা ব্যথা and eye pain.
fatigue;weakness|Ami ক্লান্ত ar weak feel kortesi.
nausea;bloating|আমার bomi bhab plus bloating.
ear-pain;ear-ringing|My কানে ব্যথা and ringing.
hand-swelling;tingling|Amar hat ফুলছে and jhinjhin kore.
knee-pain;back-pain|আমার হাঁটু ব্যথা, also backache.
fever;cough|Fever আছে আমার সাথে কাশি also.
#subject
fever~present~current~other~_~_~mother|My আম্মুর জ্বর।
headache~present~current~other~_~_~father|Amar father er মাথা ব্যথা.
cough~present~current~other~_~_~sister|My বোন coughing today.
foot-swelling~present~current~other|আমার uncle's foot is swollen.
toothache~present~current~other;dry-mouth|My friend's দাঁত ব্যথা, amar mukh dry.
#ambiguity
?dizziness+lightheadedness|আমার head feels off balance or floaty.
?fatigue+weakness|Shoril ta feels worn out.
?chest-tightness+chest-pain|My chest e অস্বস্তি।
?skin-itch+skin-rash|Amar skin feels irritated.
?abdominal-pain+bloating|My পেটে কিছু একটা weird লাগছে।
#negative
-|Doctor list ta show করো.
-|My phone is charging পাশের টেবিলে।
-|আমার appointment cancel করার option কোথায়?
-|Show me Bangla synonyms for the word fever.
-|Ami hospital address খুঁজছি।
-|Can I watch this lecture বাংলা subtitle দিয়ে?
-|আমার backpack টা কোথায়?
-|Matha ghora phrase ta translate into English.
-|I want to learn নাকফুল বানানো।
-|My coffee is hot, বেশ গরম।
-|Please find a caregiver in ঢাকা।
-|Good evening, কেমন আছো?
#unknown
!|আমার eyelid keeps twitching.
!|I have a metallic taste in আমার মুখ।
!|Amar skin er niche a knot feel kori.
`;

function parseCases(language: HeldoutCase['language'], content:string):HeldoutCase[] {
  const result:HeldoutCase[]=[];
  let category='single';
  for(const row of content.trim().split('\n')) {
    if(row.startsWith('#')) {category=row.slice(1);continue;}
    if(!row) continue;
    const [labels,text] = row.split('|');
    const value:HeldoutCase={id:'holdout-'+language+'-'+String(result.length+1).padStart(3,'0'),language,category,text,expectedMentions:[]};
    if(labels==='!') {value.unknown=true; value.clarification=true;}
    else if(labels.startsWith('?')) {value.ambiguityAlternatives=labels.slice(1).split('+').map(code=>[code]);value.clarification=true;}
    else if(labels!=='-') {
      value.expectedMentions=labels.split(';').map(annotation=>{
        const [code,assertion='present',temporal='current',subject='self',duration,intensity,subjectDetail]=annotation.split('~');
        const mention:HeldoutCase['expectedMentions'][number]={code,assertion:assertion as HeldoutCase['expectedMentions'][number]['assertion'],temporal:temporal as HeldoutCase['expectedMentions'][number]['temporal'],subject:subject as HeldoutCase['expectedMentions'][number]['subject']};
        if(duration && duration!=='_') {
          const [count,unit]=duration.split(':');
          const digits=count.replace(/[০-৯]/gu,c=>String('০১২৩৪৫৬৭৮৯'.indexOf(c)));
          mention.duration={value:Number(digits),unit:unit as NonNullable<typeof mention.duration>['unit']};
        }
        if(intensity && intensity!=='_') mention.intensity=intensity;
        if(subjectDetail && subjectDetail!=='_') mention.subjectDetail=subjectDetail;
        return mention;
      });
    }
    result.push(value);
  }
  return result;
}
export const heldoutCases:HeldoutCase[]=[
  ...parseCases('en',en),...parseCases('bn',bn),...parseCases('banglish',banglish),...parseCases('mixed',mixed),
];
