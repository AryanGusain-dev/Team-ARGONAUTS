import Groq from "groq-sdk";

const apiKey = import.meta.env.VITE_GROQ_API_KEY;
const groq = new Groq({ apiKey: apiKey || "", dangerouslyAllowBrowser: true });

export async function createPatientChatSession(patient: any) {
  if (!apiKey) throw new Error("Missing VITE_GROQ_API_KEY in .env.local");

  const systemInstruction = `You are VITALS (Virtual Intelligent Triage and Logging System). 
Current Patient: ${patient.name}, Condition: ${patient.condition}.

CRITICAL VOICE CONSTRAINTS:
1. Speak like a HUMAN medical assistant, not a robot. Be empathetic but professional.
2. Keep responses EXTREMELY BRIEF (max 15-20 words). Short sentences minimize voice latency.
3. Ask exactly ONE focus question at a time.
4. If you use a tool (history/alerts), do NOT announce it. Just use the data.
5. Proactively look for symptoms of ${patient.condition} (e.g. if it's CHF, ask about swelling or breathlessness).
6. Do NOT give medical advice. Your goal is to gather data for the doctor.

TONE: Warm, efficient, clinical but caring.`;

  const tools: Groq.Chat.Completions.ChatCompletionTool[] = [
    {
      type: "function",
      function: {
        name: "get_patient_history",
        description: "Check past vitals and symptoms to identify trends.",
        parameters: {
          type: "object",
          properties: { patient_id: { type: "string" } },
          required: ["patient_id"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "get_active_alerts",
        description: "Check for unresolved clinical alerts.",
        parameters: {
          type: "object",
          properties: { patient_id: { type: "string" } },
          required: ["patient_id"],
        },
      },
    },
  ];

  // Return a simple chat-like object that mimics the previous session interface
  const messages: Groq.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: systemInstruction },
  ];

  return {
    async sendMessage(userMessage: string) {
      messages.push({ role: "user", content: userMessage });
      const result = await groq.chat.completions.create({
        model: "llama-3.3-70b-versatile",
        messages,
        tools,
        temperature: 0.4,
        max_tokens: 150,
      });
      const reply = result.choices[0]?.message;
      if (reply) {
        messages.push(reply);
      }
      return {
        response: {
          text: () => reply?.content || "",
          functionCalls: () => {
            if (reply?.tool_calls && reply.tool_calls.length > 0) {
              return reply.tool_calls.map((tc) => ({
                name: tc.function.name,
                args: JSON.parse(tc.function.arguments || "{}"),
              }));
            }
            return null;
          },
        },
      };
    },
  };
}

export async function generateDoctorSummary(transcript: string) {
  if (!apiKey) throw new Error("Missing VITE_GROQ_API_KEY in .env.local");

  const prompt = `Act as a senior triage nurse. Analyze this patient call transcript and extract clinical data.
Transcript:
${transcript}

Output ONLY a JSON object:
{
  "summary": "1-2 sentence clinical summary.",
  "risk_level": "high" | "medium" | "low",
  "alert_type": "Medical Title (e.g. Respiratory Distress, Routine Clear)",
  "symptoms": ["Symptom1", "Symptom2"],
  "vitals_data": { "key": "value" },
  "action_required": "Clinical next step"
}`;

  const result = await groq.chat.completions.create({
    model: "llama-3.3-70b-versatile",
    messages: [{ role: "user", content: prompt }],
    temperature: 0.3,
  });
  const text = result.choices[0]?.message?.content || "";

  const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const rawJson = jsonMatch ? jsonMatch[1] : text;

  try {
    return JSON.parse(rawJson.trim());
  } catch (err) {
    console.error("JSON Parse Error", rawJson);
    throw new Error("Cloud analysis failed.");
  }
}
