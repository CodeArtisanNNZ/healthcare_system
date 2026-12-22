# Brain Studio — নতুন ব্যবহারকারীর নির্দেশিকা (বাংলা)

## ১. Brain Studio কী?

Brain Studio হলো Healthcare Central Bangladesh-এর প্রশাসনিক knowledge workspace। এখানে অনুমোদিত সম্পাদক ইংরেজি, বাংলা ও Banglish শব্দ, বিকল্প বানান, উৎস এবং পরীক্ষার নমুনা সাজাতে পারেন। বর্তমান RC একটি **isolated synthetic development/staging workspace**; জনসাধারণের Assistant, বাস্তব চিকিৎসা, AppLink, অ্যাপয়েন্টমেন্ট বা উৎপাদন ডেটাবেস এর মাধ্যমে পরিবর্তিত হয় না। এখানে ক্লিনিক্যাল মূল্যায়ন বা চিকিৎসার পরামর্শ অনুমোদিত নয়।

## ২. কীভাবে ঢুকবেন?

অনুমোদিত HCCBD admin account থেকে **Admin → Brain Studio** খুলুন। বিচ্ছিন্ন development environment এবং সঠিক role কনফিগার না থাকলে unavailable বার্তা স্বাভাবিক। কোনো public link, test account bypass বা অন্যের credentials ব্যবহার করবেন না।

- **Editor / Administrator**: draft vocabulary, source, alias, synthetic test case ও configuration সম্পাদনা।
- **Reviewer**: পৃথক অনুমোদিত ব্যক্তি পরিবর্তন চাইতে বা staging technical review করতে পারেন, প্রযোজ্য role অনুযায়ী।
- **Publisher**: শুধু অনুমোদিত isolated synthetic staging release সক্রিয় বা rollback করতে পারেন; এটি live deployment নয়।
- **Viewer / Reader**: তথ্য দেখতে পারেন, পরিবর্তন করতে পারেন না।

Studio role এবং staging principal পৃথকভাবে server যাচাই করে। Admin হলেই চিকিৎসাগত অনুমোদন পাওয়া যায় না।

## ৩. প্রথমবার একটি নিরাপদ draft খুলুন

Version History-তে বর্তমান version দেখুন। **Fork selected version** বেছে একটি স্পষ্ট development description লিখুন। এটি একটি আলাদা draft তৈরি করে; পুরোনো version বদলায় না। নতুন ফাঁকা draft চাইলে **New empty draft** ব্যবহার করুন, তবে আগে Knowledge Sources-এ অন্তত একটি unreviewed source যোগ করতে হবে।

## ৪. Symptom Library-তে synthetic vocabulary

ধরা যাক, আপনি একটি বানানো vocabulary example দেখতে চান।

1. Symptom Library → Add symptom.
2. Stable code দিন, যেমন demo-rc-lexical। এটি স্থায়ী identifier, পরে বদলাবেন না।
3. English name: Demo lexical term।
4. Bangla name: পরীক্ষামূলক শব্দ।
5. দুটি ভাষায় description লিখুন, যেমন Original synthetic example / পরীক্ষামূলক শব্দ।
6. Category: development; Body system: general (শুধু lexical organization)।
7. Unreviewed knowledge source নির্বাচন করুন।
8. English synonyms-এ example wording, sample phrase; Bangla synonyms-এ উদাহরণ শব্দ; Banglish-এ demo shobdo লিখুন। এক লাইনে একটি, অথবা comma দিয়ে আলাদা।
9. Save draft চাপুন। RC-র atomic save-এ concept এবং নতুন alias একই revision-checked transaction-এ সেভ হয়।
10. Refresh করে stable code দিয়ে search করুন; Details থেকে নতুন alias, ভাষা, source ও সম্পর্ক দেখুন।

একটি ধারণার নানান বানান যোগ করতে **Details → Add alias** ব্যবহার করুন। আগে থেকেই থাকা একই concept-এর একই normalized alias আবার যোগ করবেন না। একই alias একাধিক concept-এ গেলে এটি ambiguity হিসেবে পর্যালোচনা করতে হবে, নিজে থেকে চিকিৎসাগত অর্থ বেছে নেওয়া যাবে না।

## ৫. Edit, autosave ও ভুল এড়ানো

Existing draft record-এর Edit খুললে **Autosave existing draft fields** চালু করতে পারেন। সম্পূর্ণ required fields পূরণ থাকলে অল্প বিরতির পরে server-এ revision-checked save হয়; “Autosaved to current draft” নিশ্চিত বার্তার আগে saved ধরে নেবেন না। নতুন concept এবং নতুন alias tags-এর জন্য **Save draft** ব্যবহার করুন। Unsaved changes থাকলে modal বন্ধ, Escape বা browser refresh-এর আগে সতর্কতা দেখা যায়।

দুই ব্যক্তি একই revision বদলালে stale revision rejection আসতে পারে। Autosave থেমে গেলে draft input ধরে রাখুন; বর্তমান version/record অন্য tab-এ যাচাই করে conflict মেটান, পুরোনো data জোর করে overwrite করবেন না। Submitted version read-only। ভুল জিনিস মুছে দেওয়ার বদলে Archive করে পরে Restore করুন। Existing concept code অপরিবর্তিত রাখুন।

## ৬. Bulk knowledge import (CSV / JSON)

Knowledge Import-এ তিনটি পদ্ধতি:

- **Feed knowledge with labeled text**: Use synthetic example থেকে নির্ধারিত fields পূরণ → Generate import preview।
- **Map spreadsheet CSV columns**: CSV headers সহ text paste → Read column headings → code, name_en, name_bn, description_en, description_bn, category বাধ্যতামূলক mapping; body_system এবং aliases_en/bn/banglish optional। Source title/license দিন; URL থাকলে HTTPS। Generate mapped preview।
- **Upload / paste knowledge records**: JSON বা entity,row_json CSV ব্যবহার করুন। কোনো patient record, prescription, phone number, credential বা ব্যক্তিগত তথ্য দেবেন না।

Preview দেখুন → **Validate dry-run** → errors, duplicates, conflicts এবং record counts যাচাই করুন → valid হলে Import validated draft। File content, format, version বা revision বদলালে আবার validate করতে হবে। Validation মানে clinical approval নয়।

## ৭. Playground, regression case ও batch testing

Brain Playground-এ invented text দিন, যেমন Amar demo shobdo। Synthetic input confirmation দিন এবং Analyze synthetic expression চালান। Candidate name, matched expression, language, assertion, temporal/subject context, uncertainty ও evidence দেখুন। Text similarity রোগের probability নয়।

ভিন্ন বানান পরীক্ষায় ভুল বা ambiguity দেখলে sourceসহ vocabulary সংশোধন করুন, configuration revision/version comparison ব্যবহার করুন। Expected result দিয়ে synthetic regression case Save করুন। Batch Testing থেকে batch চালান; precision, recall, F1, latency ও failed/ambiguous cases দেখুন। এগুলো linguistic software metrics, clinical outcome নয়।

## ৮. Version comparison ও review

Version History-তে বর্তমান draft-এর সঙ্গে আগের snapshot নির্বাচন করে Compare snapshots চাপুন। Added / removed / changed এবং field differences দেখুন। Timestamp-only পরিবর্তন তুলনায় গণনা হয় না। এটি version snapshot comparison, individual keystroke history নয়।

Submit for review দিলে version edit lock হয়। পৃথক reviewer প্রয়োজনে changes request করতে পারেন; নতুন fork/revision-এ সংশোধন করুন। Publish clinical rule button নেই, কারণ clinical source ও qualified clinical review ছাড়া তা অনুমোদিত নয়। Audit Logs-এ administrative changes দেখুন।

Knowledge Export থেকে নির্দিষ্ট version-এর JSON/CSV ডাউনলোড করুন; এগুলো knowledge metadata, patient data নয়।

## ৯. Clinical Evaluation (শুধু synthetic infrastructure)

Clinical Rule Builder/Clinical Evaluation-এ invented fixtureFlag, fixtureNumber, fixtureLabel ব্যবহার করুন। Synthetic case আগে save করুন; তারপর source ও associated test case সহ neutral marker condition (IF/AND/OR/NOT ও typed operator) তৈরি করুন। TRUE/FALSE/UNKNOWN, exclusions, required fields, safety fallback ও rule trace দেখুন। Fault simulation চালালে কোনো real service call বা clinical guidance তৈরি হয় না।

Neutral follow-up answer পরিবর্তন করলে dependent answer বাতিল হয়। একটি synthetic regression case সংশোধন করলে নতুন linked record তৈরি হয়। Clinical reviewer শুধু পৃথক editorial change request দিতে পারেন; medical approval, diagnostic rule, referral, medication selection/dosage বা clearance এখানে নিষিদ্ধ।

## ১০. Staging Assistant, release ও rollback

System Status বা Staging Releases থেকে actual flags/cache/runtime metrics ও active immutable release দেখুন। নির্ধারিত staging editor বর্তমান Studio draft থেকে release draft তৈরি করেন; পৃথক reviewer technical approval এবং পৃথক publisher staging activation করেন। Clinical activation সবসময় disabled। পূর্বে প্রকাশিত synthetic release-এ rollback শুধু isolated pointer বদলায়, production নয়।

Open isolated Assistant preview-তে English, বাংলা, Banglish, mixed এবং Directory example রয়েছে। Synthetic confirmation দিয়ে Send করুন। Clarification answer/reset, feedback, timeout ও provider failure পরীক্ষা করুন। Emergency information-এর লিংক আসল public emergency page-এ যায়; synthetic preview কোনো booking, SMS বা treatment দেয় না।

## ১১. সাধারণ সমস্যা

| লক্ষণ | করণীয় |
|---|---|
| Workspace unavailable | অনুমোদিত local development role/configuration যাচাই করুন |
| Save conflict | নতুন revision দেখে নিজের unsaved draft তুলনা করুন; blind retry করবেন না |
| Dry-run invalid | missing source, duplicate ID/code, field mapping বা alias conflict ঠিক করুন |
| Staging release unavailable | পৃথক technical release lifecycle ও active version যাচাই করুন; live system চালু করবেন না |
| Unknown / ambiguous phrase | পরীক্ষার জন্য wording clarify করুন; clinical interpretation কল্পনা করবেন না |
| Medical guidance প্রয়োজন | Studio-কে চিকিৎসার জন্য ব্যবহার করবেন না; এটি clinical validation পায়নি |

## ১২. বর্তমান সীমাবদ্ধতা

এটি RC development/staging guide; production release, real clinical validation, qualified clinical rules, real patient-facing integration বা subscription/booking actions এখানে অনুমোদিত বা প্রমাণিত নয়। UI-র সব form-এ autosave নেই; existing draft editor-এ opt-in autosave, new symptom/alias tags-এ manual atomic save। Snapshot difference পূর্ণ individual edit ইতিহাস নয়। Plain spreadsheet column mapping বর্তমানে symptom/alias vocabulary-র জন্য; অন্যান্য entity-এর typed JSON/CSV schema ব্যবহার করুন। বাস্তব ব্যবহারের আগে পৃথক clinic governance, privacy/security review ও owner-approved rollout প্রয়োজন।
