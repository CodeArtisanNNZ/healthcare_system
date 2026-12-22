# Brain Studio-তে knowledge যোগ করার সহজ গাইড

> **শুধু local development workspace।** HCCBD-এর live Assistant, রোগীর তথ্য বা চিকিৎসা-সিদ্ধান্তে এই draft ব্যবহার হয় না। Phase 3-এর ৬৫টি concept ও ৩২৫টি alias দিয়ে শুরু হয়; এগুলো unreviewed development vocabulary। বাস্তব রোগীর তথ্য এখানে লিখবেন না।

## ১. Draft খোলা বা নতুন draft করা

Brain Studio-তে **Version History** থেকে একটি development draft নির্বাচন করুন। প্রথমবার local database তৈরি হলে original synthetic vocabulary-সহ একটি draft থাকবে।

- **Create draft**: খালি workspace। প্রথমে একটি knowledge source, তারপর concept যোগ করুন।
- **Fork**: পুরোনো draft/version-এর আলাদা editable অনুলিপি; stable ID ও সম্পর্ক বজায় থাকে। Original version বদলায় না।
- **Prepare rollback**: selected version থেকে নতুন draft বানায়। কোনো active release বা production বদলায় না।

একবার অন্য editor পরিবর্তন করলে পুরোনো browser state থেকে save করলে revision conflict আসে। Refresh করে নতুন state দেখে আবার save করুন। পুরোনো পরিবর্তন overwrite হয় না।

## ২. Knowledge source যোগ করুন

**Knowledge Sources**-এ title, unique code, license, notes ও সম্ভব হলে HTTPS reference দিন। বাস্তব reference যাচাই ছাড়া verified বলবেন না। Local studio-তে source-এর status সর্বদা unreviewed; এটি clinical source approval নয়। Source-এর ID দিয়ে symptom, alias ও অন্যান্য knowledge records যুক্ত হয়।

## ৩. Symptom Library

একটি concept-এর জন্য stable code (যেমন synthetic-example), ইংরেজি ও বাংলা নাম, দুই ভাষায় ছোট বর্ণনা, category, body system ও source নির্বাচন করুন। Stable ID server নতুন record তৈরি করলে নির্ধারণ করতে পারে। একই code-কে অন্য ID দিয়ে আবার তৈরি করলে database reject করে।

বর্তমান উদাহরণ: headache / মাথাব্যথা / matha betha। এটি linguistic vocabulary; diagnosis নয়।

Alias management-এ একই concept ID এবং source ID দিয়ে English, Bangla, Banglish, regional/spelling variants আলাদা records হিসেবে যোগ করা যায়। Alias-এর normalized text NFC, lowercase ও একক whitespace-এ consistent থাকতে হয়। একই concept, locale ও normalized expression আরেকবার দিলে duplicate constraint কাজ করে। একই alias দুটি আলাদা concept বোঝালে **Ambiguous Expressions**-এ conflict রাখা হয়; জোর করে একটি অর্থ নির্ধারণ করা হয় না।

Archive করলে concept-এর status retired হয় (মুছে যায় না); Restore করলে draft হয়। Retired concept ও তার aliases ভবিষ্যৎ development snapshot-এ বাদ থাকে। Alias বা child record মুছতে তার dependent relationship থাকলে FK error দেখাবে। নতুন content আবার save করা বা পুরোনো version fork করা যায়।

## ৪. অন্যান্য knowledge

Medical/Language Dictionary, Body Systems, Specialty Mapping, Medicine References, follow-up questions, response templates ও draft rule records সংশ্লিষ্ট entity schema অনুসরণ করে। Body-system/category vocabulary links এবং specialty/medicine mappings native foreign keys ব্যবহার করে। Local directory-তে কেবল স্পষ্ট synthetic demo IDs রয়েছে; বাস্তব production directory নয়।

Rule builder arbitrary code চলায় না; rule draft JSON schema-validated থাকে। Clinical rule, medical guidance template বা specialty mapping কখনও development snapshot-এ clinical evaluation হিসেবে কার্যকর হয় না। Follow-up/response records রাখা সম্ভব, কিন্তু Phase 5 Studio snapshot এগুলো AI/clinical response বানানোর জন্য চালায় না।

## ৫. Import / Export

Knowledge Export থেকে JSON বা CSV file নিন। Export contains explicit knowledge fields, stable IDs, source references ও version metadata; রোগীর তথ্য বা credential নয়। JSON format সবচেয়ে সহজ। CSV-তে header `entity,row_json` এবং প্রতিটি cell-এ escaped record JSON থাকে।

Import-এর আগে Dry Run ব্যবহার করুন। Format, missing source/concept, duplicate, conflicting alias এবং directory reference issues দেখে সংশোধন করুন। Complete bundle-এ অন্তত source ও concept লাগবে। নতুন empty draft-এ import commit করুন; একই bundle পুনরায় import-এ duplicate হলে পুরো transaction rollback হয়। Import draft-only।

## ৬. Test এবং review

Brain Playground-এ শুধু synthetic input দিন (যেমন "Amar matha betha"). Draft-এর original version/hash ও lexical evidence বিশ্লেষণে ব্যবহার হয়; real patient profile-এ কিছু লেখা হয় না। Uncertain/unknown মানে symptom নেই বা safe—এমন নয়।

Submit Review করলে draft in_review হয়ে editing freeze হয়। Reviewer development editorial changes চাইতে পারেন। এই Phase-এ clinical approval/publish/release নেই। Reviewer-এর অনুরোধে draft আবার খুলতে পারে; edit/save করার পরে নতুন করে submit করুন।

## সীমাবদ্ধতা

Local database persist করে, কিন্তু একক workstation/workspace-এর development tooling; production auth/roles, production directory access, clinician qualification, live synchronization ও patient deployment আলাদাভাবে অনুমোদন ও পরীক্ষা প্রয়োজন। কোনো clinical decision-making সক্রিয় হয়নি।
