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
            { role: "user", content: `Use these answers to make two personalized daily limits for ${survey.app}: homework=${survey.homeworkHours} hours; expected sleep=${survey.sleepHours} hours; break after=${survey.breakAfterMinutes} minutes; preferred limit=${survey.preferredMinutes ?? "not provided"} minutes. Return exactly two different whole-minute choices from 15 to 240, at least 15 minutes apart. The first must be the LESS time option and the second the MORE time option. Give each a short label/reason referring to the person's answers. Do not use a fixed default. More homework or less sleep should generally lead to lower recreational-app time. If the person gave a preferred limit, treat it as context, not consent or a value to copy automatically. Reply only as JSON: {"text":"brief supportive intro","suggestions":[{"direction":"less","minutes":number,"label":"short reason"},{"direction":"more","minutes":number,"label":"short reason"}]}. The user chooses; do not change or save anything.` },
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
      const suggestions = suggestion?.suggestions;
      const validSuggestions = Array.isArray(suggestions) && suggestions.length === 2 && suggestions[0].direction === "less" && suggestions[1].direction === "more" && suggestions.every((item) => Number.isInteger(item.minutes) && item.minutes >= 15 && item.minutes <= 240 && typeof item.label === "string") && suggestions[0].minutes < suggestions[1].minutes && suggestions[1].minutes - suggestions[0].minutes >= 15;
      if (!suggestion || typeof suggestion.text !== "string" || !validSuggestions) {
        throw new Error("The AI did not return a valid time suggestion. Please try again.");
      }
      return { text: suggestion.text, suggestions };
    });
    return send(response, 200, { answer });
  } catch (error) {
    console.error(error);
    return send(response, error.name === "KeygenError" ? 503 : 502, {
      error: error.message || "The AI service is unavailable. Please try again in a moment.",
    });
  }
};
