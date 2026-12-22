# Phase 7 — Isolated staging service adapters

Source: src/lib/hcc-brain/staging/service-adapters.ts. No Supabase client, live RPC, medicine seller scraper, external service call, SMS, payment, appointment booking, caregiver request, ambulance dispatch or patient record mutation. Existing patient routes and all auth rules unchanged.

## Verified existing interfaces and paths

| Feature | Existing HCCBD interface | Isolated implementation |
|---|---|---|
| Doctors | src/lib/data.ts directory("doctors", q, page, location, {specialty}), RPC search_doctors_directory_v3; /doctors patient role | Existing DoctorSearchPort, synthetic exact name, specialty, public location |
| Specialties | data.lookups("specialties"), id/name | Existing SpecialtyLookupPort, fixture IDs only; never maps symptoms |
| Locations | src/lib/locations.ts public area-label list, DirectoryQuery.location | Existing LocationFilterPort, exact label and bounded multilingual aliases; no geolocation |
| Hospitals | data.directory("hospitals", q,page,location,{category}), RPC search_hospitals_directory_v2; /hospitals patient role | HospitalSearchPort synthetic exact names/locations/categories |
| Medicines | src/lib/entities.ts catalog name/generic; /medicines authenticated live seller UI | MedicineInformationPort confirmed brand/generic fixture terms only, no strength/price/dose/purchase |
| Caregivers | directory("caregivers",...), RPC search_caregivers_directory_v2; /caregivers patient role | Synthetic exact name/location, no provider contact, patient info or request |
| Ambulance | src/app/emergency/page.tsx public, search_public_ambulances RPC for chosen location | Fixture directory only, no phone/driver/vehicle/dispatch; independent /emergency link |
| Appointment | /appointments/request patient role, existing form action | Information-only; no prefill, booking, fee, patient record, or notification |

All adapter rows use existing Row type; query fields match DirectoryQuery q/page/location/specialty/category. q <=160 characters, location <=100, specialty <=120, category <=100, page 1–10000. No new dependency.

## Explicit intent and routing
parseStagingServiceRequest(text) recognizes bounded EN/BN/Banglish explicit directory verbs, standalone service labels, fixture names and supported location labels; mixed-language patterns also work. Returns recognized/ambiguous/blocked/unknown. Multiple services remain ambiguous; compound doctor appointment returns appointment information only. Clinical selection, diagnosis, medication recommendation, advice, charge/payment/cancellation, SMS blocked. Unexplained residual text is unknown rather than routed from symptom descriptions. Direct structured requests must include explicit and synthetic true and staging audience; runStagingServiceRequest returns sanitized fixture rows, route path, auth label, clinicalEvaluation not_performed, recommendationsPermitted false, externalCalls 0. searchStagingServices combines parse+adapter. No raw query reflected or URL-prefilled, no real availability claim. Existing public /emergency link independent and always included, including blocked/unknown/aborted/production-disabled responses; no emergency triage inference.

## Safety and actual tests
Output projection allowlists synthetic display IDs/names, public location labels, fixture specialty/category and generic/brand fields. No contact, address, registration, vehicle, price, patient or booking data. All entry points fail in production NODE_ENV; no live service reachable. Focused tests cover multilingual doctor/hospital requests, specialty/location, exact generic/brand, caregiver/ambulance privacy, independent emergency link, action/clinical refusal, residual/multi-intent ambiguity, appointment info only, invalid structured request/abort/limit/production. Test file: tests/hcc-brain-phase7-service-adapters.test.ts (7 behavioral tests).

## Limitations
Lexical intent patterns are deliberately narrow. Unknown provider names, complex multi-intent requests, spelling variants outside explicit vocabulary and unrecognized locations do not create broad results. Synthetic dataset cannot demonstrate live service ranking, availability, medicine listings or medical appropriateness. No true directory identity can be inferred from a fixture. Future real wiring requires independent authorization, source verification, privacy/access testing, clinical governance and separate activation approval.

