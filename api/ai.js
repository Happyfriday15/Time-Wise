"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { runWithKey } = require("../server/getKey");

function readAiInstructions() {
  const brief = fs.readFileSync(path.join(process.cwd(), "BRIEF.md"), "utf8");
  const heading = "## My AI’s instructions";
  const start = brief.indexOf(heading);
  if (start < 0) throw new Error("The AI instructions section is missing from BRIEF.md.");
  const nextHeading = brief.indexOf("\n## ", start + heading.length);
  return brief.slice(start, nextHeading < 0 ? undefined : nextHeading).trim();
}

function send(response, status, body) {
  return response.status(status).setHeader("Content-Type", "application/json").send(body);
}

module.exports = async function handler(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return send(response, 405, { error: "Only POST is supported." });
  }

  const survey = request.body?.survey;
  if (!survey || typeof survey !== "object" || Array.isArray(survey)) {
    return send(response, 400, { error: "Please complete the checklist first." });
  }

  try {
    const systemInstructions = readAiInstructions();
    const answer = await runWithKey(async (apiKey) => {
      const result = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: process.env.AI_MODEL || "gpt-5.6-luna",
          messages: [
            { role: "system", content: systemInstructions },
            { role: "user", content: `Use this person's answers to make a genuinely personalized screen-time suggestion for ${survey.app}: homework=${survey.homework}; expected sleep=${survey.sleepHours} hours; break after=${survey.breakAfterMinutes} minutes; their optional preferred limit=${survey.preferredMinutes ?? "not provided"} minutes. Choose a whole number of minutes from 15 to 240. Do not default to 60 or repeat the same number regardless of answers. Weigh homework and sleep, and use their break interval and stated preference as context; when the preference is provided, suggest a thoughtful adjustment rather than automatically copying it. Give one short reason that refers to their answers. Reply only as JSON with keys text (short friendly explanation) and suggestedMinutes (number). The user decides; do not change or save anything.` },
          ],
          max_completion_tokens: 220,
        }),
      });
      const body = await result.json().catch(() => ({}));
      if (!result.ok) {
        const error = new Error(body?.error?.message || `AI service failed with HTTP ${result.status}.`);
        error.status = result.status;
        throw error;
      }
      const content = body?.choices?.[0]?.message?.content?.trim() || "";
      let suggestion;
      try { suggestion = JSON.parse(content); } catch { suggestion = null; }
      const suggestedMinutes = Number(suggestion?.suggestedMinutes);
      if (!suggestion || typeof suggestion.text !== "string" || !Number.isInteger(suggestedMinutes) || suggestedMinutes < 15 || suggestedMinutes > 240) {
        throw new Error("The AI did not return a valid time suggestion. Please try again.");
      }
      return { text: suggestion.text, suggestedMinutes };
    });
    return send(response, 200, { answer });
  } catch (error) {
    console.error(error);
    return send(response, error.name === "KeygenError" ? 503 : 502, {
      error: error.message || "The AI service is unavailable. Please try again in a moment.",
    });
  }
};
