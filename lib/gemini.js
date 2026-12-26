// Server-only wrapper around the Gemini API.
import { GoogleGenAI } from "@google/genai";
import { receiptResultSchema } from "@/lib/validation";

// Stable Flash model listed in Google's docs when this was written (Dec 2026).
// Override with GEMINI_MODEL when Google retires it.
const DEFAULT_MODEL = "gemini-3.8-flash";

async function generate(contents) {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const response = await ai.models.generateContent({
    model: process.env.GEMINI_MODEL || DEFAULT_MODEL,
    contents,
    config: { responseMimeType: "application/json" },
  });
  return JSON.parse(response.text.replace(/```(?:json)?\n?/g, "").trim());
}

export async function readReceipt(base64, mimeType) {
  const prompt = `
    Analyze this receipt image and extract the following information in JSON format:
    - Total amount (just the number)
    - Date (in ISO format)
    - Description or items purchased (brief summary)
    - Merchant/store name
    - Suggested category (one of: housing,transportation,groceries,utilities,entertainment,food,shopping,healthcare,education,personal,travel,insurance,gifts,bills,other-expense )

    Only respond with valid JSON in this exact format:
    {
      "amount": number,
      "date": "ISO date string",
      "description": "string",
      "merchantName": "string",
      "category": "string"
    }

    If it is not a receipt, return an empty object
  `;

  const data = await generate([
    { inlineData: { data: base64, mimeType } },
    { text: prompt },
  ]);

  // Rejects the empty object returned for non-receipts and any malformed reply
  return receiptResultSchema.parse(data);
}

const FALLBACK_INSIGHTS = [
  "Your highest expense category this month might need attention.",
  "Consider setting up a budget for better financial management.",
  "Track your recurring expenses to identify potential savings.",
];

export async function generateInsights(stats, month) {
  const prompt = `
    Analyze this financial data and provide 3 concise, actionable insights.
    Focus on spending patterns and practical advice.
    Keep it friendly and conversational.

    Financial Data for ${month}:
    - Total Income: $${stats.totalIncome}
    - Total Expenses: $${stats.totalExpenses}
    - Net Income: $${(stats.totalIncome - stats.totalExpenses).toFixed(2)}
    - Expense Categories: ${Object.entries(stats.byCategory)
      .map(([category, amount]) => `${category}: $${amount}`)
      .join(", ")}

    Format the response as a JSON array of strings, like this:
    ["insight 1", "insight 2", "insight 3"]
  `;

  try {
    const insights = await generate(prompt);
    if (!Array.isArray(insights)) throw new Error("Unexpected response shape");
    return insights.slice(0, 5).map(String);
  } catch (error) {
    console.error("Error generating insights:", error);
    return FALLBACK_INSIGHTS;
  }
}
