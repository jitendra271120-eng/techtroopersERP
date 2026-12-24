const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { GoogleGenAI, Type } = require("@google/genai");

exports.generateGeminiQuestions = onCall(
  {
    region: "us-central1",
    timeoutSeconds: 60,
    memory: "512MiB",
  },
  async (request) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;

      if (!apiKey) {
        throw new HttpsError(
          "failed-precondition",
          "GEMINI_API_KEY is missing in functions/.env"
        );
      }

      const data = request.data || {};

      const {
        collegeName = "",
        departmentName = "",
        branchName = "",
        subjectName = "",
        subjectCode = "",
        examName = "",
        blueprint = [],
      } = data;

      if (!subjectName || !Array.isArray(blueprint) || blueprint.length === 0) {
        throw new HttpsError(
          "invalid-argument",
          "Subject and blueprint are required."
        );
      }

      const ai = new GoogleGenAI({ apiKey });

      const prompt = `
You are an expert B.Tech university question paper setter.

Generate missing questions for an ERP question paper generator.

College: ${collegeName}
Department: ${departmentName}
Branch: ${branchName}
Subject: ${subjectName}
Subject Code: ${subjectCode}
Exam Name: ${examName}

Rules:
1. Generate only academic exam questions.
2. Follow AKTU/B.Tech style.
3. Do not repeat same question.
4. Match unit, marks, difficulty, Bloom level, question type and CO.
5. For each missing count, generate that many questions.
6. Return only structured JSON.

Missing Blueprint:
${JSON.stringify(blueprint, null, 2)}
`;

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    unitNo: { type: Type.STRING },
                    questionText: { type: Type.STRING },
                    questionType: { type: Type.STRING },
                    marks: { type: Type.NUMBER },
                    difficulty: { type: Type.STRING },
                    bloomLevel: { type: Type.STRING },
                    co: { type: Type.STRING },
                    po: { type: Type.STRING },
                    answerHint: { type: Type.STRING },
                  },
                  required: [
                    "unitNo",
                    "questionText",
                    "questionType",
                    "marks",
                    "difficulty",
                    "bloomLevel",
                    "co",
                  ],
                },
              },
            },
            required: ["questions"],
          },
        },
      });

      let parsed;

      try {
        parsed = JSON.parse(response.text);
      } catch (error) {
        throw new HttpsError(
          "internal",
          "Gemini returned invalid JSON response."
        );
      }

      return {
        success: true,
        questions: parsed.questions || [],
      };
    } catch (error) {
      console.error("Gemini Function Error:", error);

      if (error instanceof HttpsError) {
        throw error;
      }

      throw new HttpsError(
        "internal",
        error.message || "Failed to generate Gemini questions."
      );
    }
  }
);