"use client";

import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { healthcareLocations } from "@/lib/locations";
import { ActionGlyph } from "@/components/action-glyph";
import styles from "./healthcare-assistant.module.css";
import {requestAssistantPilot,pilotReply,type AssistantPilotMode,type AssistantPilotResult} from "./healthcare-assistant-pilot";

const categories = [
  ["doctor", "Doctor help"],
  ["medicine", "Medicine"],
  ["hospital", "Hospital"],
  ["lab-test", "Lab test"],
  ["caregiver", "Caregiver"],
  ["ambulance", "Ambulance"],
] as const;

type Category = (typeof categories)[number][0];

type SearchResult = {
  id: string;
  title: string;
  subtitle?: string;
  details: Array<{ label: string; value: string }>;
  phone?: string;
  secondaryPhone?: string;
  href?: string;
};

type TriageSuggestion = {
  specialty_id: string;
  specialty_name: string;
  matched_count?: number;
  matched_symptoms?: Array<{ phrase: string; strength?: number }>;
};

type DoctorTriage = {
  urgent: boolean;
  emergency_notice: string | null;
  patient_guidance: string | null;
  primary_specialty_id: string | null;
  primary_specialty_name: string | null;
  suggestions: TriageSuggestion[];
};

type AssistantResponse = {
  category: Category;
  requestedCategory?: Category;
  language?: "en" | "bn" | "banglish";
  conversationId?: string;
  episodeId?: string | null;
  newEpisodeStarted?: boolean;
  location: string;
  urgent: boolean;
  title: string;
  context: string;
  reply: string;
  triage?: DoctorTriage | null;
  results: SearchResult[];
  emergencyNumber?: string | null;
  emergencyHospitals?: SearchResult[];
  emergencyAmbulances?: SearchResult[];
  emergencyMatchedArea?: string;
  clinicalState?: {
    engine: string;
    concepts: Array<{
      code: string;
      name: string;
      score: number;
      matchedAlias: string;
    }>;
    evidence: Array<{
      key: string;
      value: string;
      source: "message" | "follow-up";
    }>;
    needsMoreInfo: boolean;
  };
  followUp?: {
    attributeKey: string;
    question: string;
    answerType: "choice" | "text";
    options: string[];
  } | null;
  directoryUrl: string;
  directoryLabel: string;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  response?: AssistantResponse;
  pilotResponse?: AssistantPilotResult;
};

function callHref(phone: string) {
  return "tel:" + phone.replace(/[^+\d]/g, "");
}

function messageId(prefix: string) {
  return (
    prefix +
    "-" +
    Date.now() +
    "-" +
    Math.random().toString(36).slice(2, 8)
  );
}

export function HealthcareAssistant({
  language = "en",
  pilot,
}: {
  language?: "en" | "bn";
  pilot?: {mode:AssistantPilotMode};
}) {
  const bn = language === "bn";
  const [category, setCategory] = useState<Category>("doctor");
  const [location, setLocation] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const endRef = useRef<HTMLDivElement | null>(null);
  const conversationIdRef = useRef<string | null>(null);
  const [pilotConsent,setPilotConsent]=useState(false);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, busy]);

  async function sendMessage(rawMessage: string) {
    if (busy) return;

    const message = rawMessage.trim();

    if (!message) {
      setError(
        bn
          ? "আপনার সমস্যা বা কী খুঁজছেন সেটা লিখুন।"
          : "Tell me what is happening or what you are looking for.",
      );
      return;
    }

    if(pilot&&!pilotConsent){setError(bn?"শুধু বানানো পরীক্ষামূলক বাক্য ব্যবহার করার সম্মতি দিন।":"Confirm that your input is invented synthetic test text.");return;}
    const userMessage: ChatMessage = {
      id: messageId("user"),
      role: "user",
      content: message,
    };

    const history = messages
      .slice(-8)
      .map(({ role, content }) => ({ role, content }));

    setMessages((current) => [...current, userMessage]);
    setQuery("");
    setBusy(true);
    setError("");

    try {
      if(pilot){
        const result=await requestAssistantPilot(pilot.mode,message,pilotConsent);
        setMessages(current=>[...current,{id:messageId("assistant"),role:"assistant",content:pilotReply(result,language),pilotResponse:result}]);
        return;
      }
      if (!conversationIdRef.current) {
        conversationIdRef.current = globalThis.crypto.randomUUID();
      }

      const request = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          category,
          location,
          conversationId: conversationIdRef.current,
          history,
        }),
      });

      const data = (await request.json()) as AssistantResponse & {
        error?: string;
      };

      if (!request.ok) {
        throw new Error(data.error || "Assistant request failed.");
      }

      if (data.conversationId) {
        conversationIdRef.current = data.conversationId;
      }

      setMessages((current) => [
        ...current,
        {
          id: messageId("assistant"),
          role: "assistant",
          content: data.reply,
          response: data,
        },
      ]);

      if (!location && data.location) {
        setLocation(data.location);
      }
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : bn
            ? "এখন উত্তর দেওয়া যাচ্ছে না। আবার চেষ্টা করুন।"
            : "I cannot answer right now. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendMessage(query);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <section
      className={styles.shell}
      data-hc-assistant="true"
      data-empty={messages.length === 0 ? "true" : "false"}
      aria-labelledby="assistant-title"
      data-assistant-pilot={pilot?"true":undefined}
    >
      {pilot&&<aside className={styles.pilotBanner}><strong>{bn?"অ্যাডমিন পরীক্ষামূলক মোড":"Admin-only Assistant pilot"}</strong><span>{bn?"বাস্তব রোগীর তথ্য নয়। শুধু বানানো ভাষা পরীক্ষা; চিকিৎসা বা সেবা চালু নেই।":"Synthetic text recognition only. No patient records, clinical evaluation, real directory results or service actions."}</span><label><input type="checkbox" checked={pilotConsent} onChange={event=>setPilotConsent(event.target.checked)}/>{bn?"আমি নিশ্চিত করছি, এটি বানানো পরীক্ষামূলক লেখা।":"I confirm this is invented synthetic test input."}</label><button type="button" disabled={busy} onClick={()=>{setMessages([]);setError("");setQuery("");}}>{bn?"নতুন পরীক্ষা":"Reset synthetic conversation"}</button></aside>}
      <div className={styles.heading} data-hc-assistant-heading="true">
        <span className={styles.label}>
          {pilot?(bn?"পরীক্ষামূলক Assistant":"Synthetic Assistant pilot"):(bn ? "উপসর্গ নির্দেশনা" : "Symptom guidance")}
        </span>
        <h2 id="assistant-title">
          {pilot?(bn?"কোন বানানো বাক্যটি পরীক্ষা করবেন?":"Which invented expression would you like to test?"):(bn ? "আপনার কী সমস্যা হচ্ছে?" : "What are you feeling?")}
        </h2>
        <p className={styles.headingCopy}>
          {pilot?(bn?"বাংলা, English বা Banglish-এর বানানো শব্দ পরীক্ষা করুন। ক্লিনিক্যাল মূল্যায়ন করা হয় না।":"Test invented English, Bangla or Banglish expressions. Clinical evaluation is not performed."):(bn
            ? "বাংলা, English বা Banglish-এ লিখুন। আমরা জরুরি লক্ষণ আগে যাচাই করি এবং পরের সঠিক পদক্ষেপ বুঝতে সাহায্য করি—এটি রোগ নির্ণয় নয়।"
            : "Write in English, Bangla or Banglish. We check urgent warning signs first and help you choose the next step — this is not a diagnosis.")}
        </p>
      </div>

      <div className={styles.chatWindow} data-hc-chat="true" aria-live="polite">
        {messages.map((message) => {
          const response = message.response;
          const assistantBn = response?.language
            ? response.language === "bn"
            : bn;

          if (message.role === "user") {
            return (
              <div className={styles.userRow} key={message.id}>
                <div className={styles.userBubble}>{message.content}</div>
              </div>
            );
          }

          return (
            <div className={styles.assistantRow} key={message.id}>
              <div className={styles.assistantBubble}>
                <p className={styles.replyText}>{message.content}</p>
                {pilot&&message.pilotResponse&&<div className={styles.pilotEvidence}><p><strong>{bn?"শব্দ শনাক্তকরণ":"Lexical recognition"}</strong> · {message.pilotResponse.status} · {message.pilotResponse.language}</p>{message.pilotResponse.mentions.length>0&&<div className={styles.results}>{message.pilotResponse.mentions.map((mention,index)=><article className={styles.resultCard} key={mention.id+index}><div className={styles.resultMain}><h4>{mention.name}</h4><p className={styles.subtitle}>{mention.assertion} · {mention.temporal} · {mention.subject}{mention.uncertain?" · uncertain":""}</p></div></article>)}</div>}<small>{bn?"ক্লিনিক্যাল মূল্যায়ন করা হয়নি।":"Clinical evaluation: not performed. Recommendations not permitted."}</small><details><summary>{bn?"অনুরোধের তথ্য":"Request information"}</summary><p>Request {message.pilotResponse.requestId} · Knowledge {message.pilotResponse.knowledgeVersion??"unavailable"}</p></details></div>}

                {response?.followUp?.answerType === "choice" &&
                response.followUp.options.length > 0 ? (
                  <div
                    className={styles.followUpOptions}
                    aria-label={response.followUp.question}
                  >
                    {response.followUp.options.map((option) => (
                      <button
                        key={option}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          void sendMessage(option);
                        }}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                ) : null}

                {response?.urgent && (
                  <>
                    <div className={styles.urgent}>
                      <div>
                        <strong>
                          {assistantBn
                            ? "জরুরি মূল্যায়ন প্রয়োজন হতে পারে"
                            : "Urgent assessment may be needed"}
                        </strong>
                        <span>
                          {response.triage?.emergency_notice ||
                            (assistantBn
                              ? "গুরুতর বা দ্রুত খারাপ হওয়া উপসর্গ হলে সরাসরি জরুরি চিকিৎসা নিন।"
                              : "Seek emergency care for severe or rapidly worsening symptoms.")}
                        </span>
                      </div>
                      <div className={styles.urgentActions}>
                        <a
                          className="hc-action-button"
                          data-action="emergency"
                          href={"tel:" + (response.emergencyNumber || "16263")}
                        >
                          <span>
                            {assistantBn
                              ? "স্বাস্থ্য হটলাইন ১৬২৬৩"
                              : `Health hotline ${response.emergencyNumber || "16263"}`}
                          </span>
                          <ActionGlyph kind="emergency" />
                        </a>
                        <Link
                          className="hc-action-button"
                          data-action="emergency"
                          href="/emergency"
                        >
                          <span>{assistantBn ? "সব জরুরি নম্বর" : "Emergency directory"}</span>
                          <ActionGlyph kind="emergency" />
                        </Link>
                      </div>
                    </div>

                    {(response.emergencyHospitals?.length ||
                      response.emergencyAmbulances?.length) && (
                      <div className={styles.emergencyResources}>
                        {response.emergencyHospitals?.length ? (
                          <section>
                            <div className={styles.resourceHeading}>
                              <strong>
                                {assistantBn
                                  ? "জরুরি হাসপাতাল / ইমার্জেন্সি সেন্টার"
                                  : "Emergency hospitals / centres"}
                              </strong>
                              <span>
                                {response.location
                                  ? assistantBn
                                    ? `${response.location} ও কাছাকাছি`
                                    : `${response.location} and nearby`
                                  : assistantBn
                                    ? "Location দিলে কাছাকাছি ফলাফল দেখাবে"
                                    : "Choose a location for closer matches"}
                              </span>
                            </div>
                            <div className={styles.results}>
                              {response.emergencyHospitals.map((result) => (
                                <article
                                  className={styles.resultCard}
                                  key={"hospital-" + result.id}
                                >
                                  <div className={styles.resultMain}>
                                    <h4>
                                      {result.href ? (
                                        <Link href={result.href}>{result.title}</Link>
                                      ) : (
                                        result.title
                                      )}
                                    </h4>
                                    {result.subtitle && (
                                      <p className={styles.subtitle}>{result.subtitle}</p>
                                    )}
                                    {result.details.length > 0 && (
                                      <dl>
                                        {result.details.slice(0, 4).map((item) => (
                                          <div key={result.id + "-h-" + item.label}>
                                            <dt>{item.label}</dt>
                                            <dd>{item.value}</dd>
                                          </div>
                                        ))}
                                      </dl>
                                    )}
                                  </div>
                                  <div className={styles.resultActions}>
                                    {result.secondaryPhone && (
                                      <a href={callHref(result.secondaryPhone)}>
                                        {assistantBn ? "ইমার্জেন্সি কল" : "Emergency call"}
                                      </a>
                                    )}
                                    {result.phone && (
                                      <a href={callHref(result.phone)}>
                                        {assistantBn ? "কল করুন" : "Call hospital"}
                                      </a>
                                    )}
                                    {result.href && (
                                      <Link href={result.href}>
                                        {assistantBn ? "বিস্তারিত" : "View details"}
                                      </Link>
                                    )}
                                  </div>
                                </article>
                              ))}
                            </div>
                          </section>
                        ) : null}

                        {response.emergencyAmbulances?.length ? (
                          <section>
                            <div className={styles.resourceHeading}>
                              <strong>{assistantBn ? "অ্যাম্বুলেন্স" : "Ambulance options"}</strong>
                              <span>
                                {assistantBn
                                  ? "উপলভ্য নম্বরে সরাসরি কল করুন"
                                  : "Call an available service directly"}
                              </span>
                            </div>
                            <div className={styles.results}>
                              {response.emergencyAmbulances.map((result) => (
                                <article
                                  className={styles.resultCard}
                                  key={"ambulance-" + result.id}
                                >
                                  <div className={styles.resultMain}>
                                    <h4>{result.title}</h4>
                                    {result.subtitle && (
                                      <p className={styles.subtitle}>{result.subtitle}</p>
                                    )}
                                    {result.details.length > 0 && (
                                      <dl>
                                        {result.details.slice(0, 4).map((item) => (
                                          <div key={result.id + "-a-" + item.label}>
                                            <dt>{item.label}</dt>
                                            <dd>{item.value}</dd>
                                          </div>
                                        ))}
                                      </dl>
                                    )}
                                  </div>
                                  <div className={styles.resultActions}>
                                    {result.phone && (
                                      <a href={callHref(result.phone)}>
                                        {assistantBn ? "অ্যাম্বুলেন্স কল" : "Call ambulance"}
                                      </a>
                                    )}
                                    {result.secondaryPhone && (
                                      <a href={callHref(result.secondaryPhone)}>
                                        {assistantBn ? "বিকল্প নম্বর" : "Alternate number"}
                                      </a>
                                    )}
                                  </div>
                                </article>
                              ))}
                            </div>
                          </section>
                        ) : null}
                      </div>
                    )}
                  </>
                )}

                {!response?.urgent && response?.results.length ? (
                  <div className={styles.results}>
                    {response.results.map((result) => (
                      <article className={styles.resultCard} key={result.id}>
                        <div className={styles.resultMain}>
                          <h4>
                            {result.href ? (
                              <Link href={result.href}>{result.title}</Link>
                            ) : (
                              result.title
                            )}
                          </h4>

                          {result.subtitle && (
                            <p className={styles.subtitle}>{result.subtitle}</p>
                          )}

                          {result.details.length > 0 && (
                            <dl>
                              {result.details.slice(0, 4).map((item) => (
                                <div key={result.id + "-" + item.label}>
                                  <dt>{item.label}</dt>
                                  <dd>{item.value}</dd>
                                </div>
                              ))}
                            </dl>
                          )}
                        </div>

                        <div className={styles.resultActions}>
                          {result.phone && (
                            <a href={callHref(result.phone)}>
                              {assistantBn ? "কল করুন" : "Call"}
                            </a>
                          )}

                          {result.secondaryPhone && (
                            <a href={callHref(result.secondaryPhone)}>
                              {response.category === "ambulance"
                                ? assistantBn
                                  ? "বিকল্প নম্বর"
                                  : "Alternate number"
                                : assistantBn
                                  ? "জরুরি কল"
                                  : "Emergency call"}
                            </a>
                          )}

                          {result.href && (
                            <Link href={result.href}>
                              {assistantBn ? "বিস্তারিত" : "View details"}
                            </Link>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                ) : null}

                {response &&
                  !response.clinicalState?.needsMoreInfo && (
                    <div className={styles.answerActions}>
                      <Link href={response.directoryUrl}>
                        {assistantBn ? "আরও ফলাফল দেখুন" : response.directoryLabel}
                      </Link>
                    </div>
                  )}
              </div>
            </div>
          );
        })}

        {busy && (
          <div className={styles.assistantRow}>
            <div
              className={[
                styles.assistantBubble,
                styles.typingBubble,
              ].join(" ")}
            >
              <span />
              <span />
              <span />
            </div>
          </div>
        )}

        <div ref={endRef} />
      </div>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <form className={styles.composer} data-hc-composer="true" onSubmit={submit}>
        {!pilot&&<div className={styles.modeRow}>
          <div
            className={`${styles.categoryRow} hc-segmented`}
            data-hc-categories="true"
            data-selection={category === "doctor" ? "first" : category === "medicine" ? "second" : undefined}
            role="group"
            aria-label={bn ? "সেবার ধরন" : "Service type"}
          >
            {categories.map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={
                  id === category ? styles.activeCategory : styles.category
                }
                onClick={() => {
                  setCategory(id);
                  setError("");
                }}
                aria-pressed={id === category}
              >
                {bn
                  ? id === "doctor"
                    ? "ডাক্তার পরামর্শ"
                    : id === "medicine"
                      ? "ওষুধ"
                      : label
                  : label}
              </button>
            ))}
          </div>

          <label className={styles.locationField} data-hc-location="true">
            <span>{bn ? "এলাকা" : "Location"}</span>
            <select
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              disabled={category === "medicine"}
            >
              <option value="">
                {category === "medicine"
                  ? bn
                    ? "প্রযোজ্য নয়"
                    : "Not required"
                  : bn
                    ? "সব এলাকা"
                    : "All locations"}
              </option>
              {healthcareLocations.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
        </div>}

        <div className={styles.inputRow} data-hc-input-row="true">
          <textarea
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            maxLength={500}
            rows={2}
            placeholder={
              pilot?(bn?"বানানো পরীক্ষামূলক বাক্য লিখুন...":"Enter an invented synthetic expression..."):
              bn
                ? "আপনার কী সমস্যা হচ্ছে নিজের ভাষায় লিখুন..."
                : "Tell me what you are feeling in your own words..."
            }
          />

          <button
            className={[styles.sendButton, "hc-action-button"].join(" ")}
            data-action="assistant"
            type="submit"
            disabled={busy || !query.trim() || Boolean(pilot&&!pilotConsent)}
            aria-label={bn ? "বার্তা পাঠান" : "Send message"}
          >
            <span>{bn ? "পাঠান" : "Send"}</span>
            <ActionGlyph kind="assistant" />
          </button>
        </div>

        <p className={styles.inputHint}>
          {bn
            ? "Enter = পাঠান · Shift + Enter = নতুন লাইন"
            : "Enter to send · Shift + Enter for a new line"}
        </p>
      </form>

      <p className={styles.disclaimer}>
        {pilot?(bn?"শুধু অ্যাডমিনের বিচ্ছিন্ন পরীক্ষামূলক মোড। বাস্তব চিকিৎসা, বুকিং বা রোগীর রেকর্ড নেই।":"Isolated administrator pilot only. No patient records, real clinical evaluation, directory actions, bookings or treatment."):(bn
          ? "Healthcare Central উপসর্গ থেকে উপযুক্ত সেবার ধরন খুঁজতে সাহায্য করে। এটি রোগ নির্ণয় করে না এবং চিকিৎসকের বিকল্প নয়। জরুরি লক্ষণ হলে সরাসরি জরুরি চিকিৎসা নিন। AI language understanding চালু থাকলে আপনার লেখা বোঝার জন্য বার্তার একটি সীমিত অংশ configured AI provider-এর মাধ্যমে server-side process হতে পারে। আপনার chat account-এর সাথে সংরক্ষিত হয় এবং support-এর প্রয়োজনে Healthcare Central administrator দেখতে পারেন।"
          : "Healthcare Central helps route symptoms to an appropriate type of care. It does not diagnose conditions or replace a clinician. Seek emergency care for urgent symptoms. When AI language understanding is enabled, a limited portion of your message may be processed server-side by the configured AI provider to understand your wording. Your chat is saved to your account and may be reviewed by Healthcare Central administrators for support.")}
      </p>
    </section>
  );
}
