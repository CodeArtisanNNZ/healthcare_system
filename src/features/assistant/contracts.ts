import { z } from "zod";

const categorySchema = z.enum([
  "doctor",
  "medicine",
  "hospital",
  "lab-test",
  "caregiver",
  "ambulance",
]);

export type Category = z.infer<typeof categorySchema>;

const historyItemSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(900),
});

export const requestSchema = z
  .object({
    message: z.string().trim().min(1).max(500),
    category: categorySchema.default("doctor"),
    location: z.string().trim().max(100).default(""),
    conversationId: z.string().uuid().optional(),
    history: z.array(historyItemSchema).max(10).optional().default([]),
  })
  .strict();

export type ResultDetail = { label: string; value: string };

export type SearchResult = {
  id: string;
  title: string;
  subtitle?: string;
  details: ResultDetail[];
  phone?: string;
  secondaryPhone?: string;
  href?: string;
};

type TriageMatchedSymptom = {
  phrase: string;
  strength?: number;
};

export type TriageSuggestion = {
  specialty_id: string;
  specialty_name: string;
  score?: number;
  matched_count?: number;
  matched_symptoms?: TriageMatchedSymptom[];
};

export type DoctorTriage = {
  urgent: boolean;
  emergency_notice: string | null;
  patient_guidance: string | null;
  primary_specialty_id: string | null;
  primary_specialty_name: string | null;
  suggestions: TriageSuggestion[];
};

export type ClinicalEpisodeRow = {
  id: string;
  user_id: string;
  conversation_id: string;
  status: "active" | "closed";
  primary_concept_id: string | null;
  primary_concept_code: string | null;
  primary_specialty_name: string | null;
  context_text: string;
  pending_question_id: string | null;
  pending_attribute_key: string | null;
  urgency_level: string;
};

export type ConversationLanguage = "bn" | "banglish" | "en";

export const emptyTriage: DoctorTriage = {
  urgent: false,
  emergency_notice: null,
  patient_guidance: null,
  primary_specialty_id: null,
  primary_specialty_name: null,
  suggestions: [],
};

export const entityByCategory: Record<Category, string> = {
  doctor: "doctors",
  medicine: "medicines",
  hospital: "hospitals",
  "lab-test": "lab_tests",
  caregiver: "caregivers",
  ambulance: "ambulances",
};

export const pathByCategory: Record<Category, string> = {
  doctor: "/doctors",
  medicine: "/medicines",
  hospital: "/hospitals",
  "lab-test": "/lab-tests",
  caregiver: "/caregivers",
  ambulance: "/emergency",
};

export const categoryTitle: Record<Category, string> = {
  doctor: "Doctors",
  medicine: "Medicines",
  hospital: "Hospitals",
  "lab-test": "Lab tests",
  caregiver: "Caregivers",
  ambulance: "Ambulance services",
};
