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
            { role: "user", content: `Use this person's day details to make two personalized daily limits for ${survey.app}: school=${survey.schoolHours} hours; after-school classes/activities=${survey.afterSchoolHours} hours; homework=${survey.homeworkHours} hours; expected sleep=${survey.sleepHours} hours; break after=${survey.breakAfterMinutes} minutes; preferred limit=${survey.preferredMinutes ?? "not provided"} minutes. Consider the combined time commitments and sleep when choosing sensible recreational-app time. Return exactly two different whole-minute choices from 15 to 240, at least 15 minutes apart. Use precise minute values, not rounded increments: neither suggestion may be divisible by 5 (for example, do not suggest 30, 45, 60, or 75). The first must be the LESS time option and the second the MORE time option. Give each a short label/reason that refers to their day. Do not use a fixed default. More school, activities, homework, or less sleep should generally lead to lower recreational-app time. A preferred limit is context, not consent or a value to copy automatically. Reply only as JSON: {"text":"brief supportive intro","suggestions":[{"direction":"less","minutes":number,"label":"short reason"},{"direction":"more","minutes":number,"label":"short reason"}]}. The user chooses; do not change or save anything.` },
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
      const validSuggestions = Array.isArray(suggestions) && suggestions.length === 2 && suggestions[0].direction === "less" && suggestions[1].direction === "more" && suggestions.every((item) => Number.isInteger(item.minutes) && item.minutes >= 15 && item.minutes <= 240 && item.minutes % 5 !== 0 && typeof item.label === "string") && suggestions[0].minutes < suggestions[1].minutes && suggestions[1].minutes - suggestions[0].minutes >= 15;
      if (!suggestion || typeof suggestion.text !== "string" || !validSuggestions) {
        throw new Error("The AI couldn't make two precise minute suggestions this time. Please try again.");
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
