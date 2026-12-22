import time
import logging
import asyncio
import mimetypes
import base64
import os
from pathlib import Path
from typing import List, Dict, Any, Optional

from pydantic import ValidationError

from .firebase_service import get_db
from . import local_ai
from .schemas import AIExtractionResult

logger = logging.getLogger(__name__)

QUESTION_EXTRACTION_SYSTEM_PROMPT = """You are an expert mathematics teacher assistant preparing a Question Bank.
Your task is to analyze the teacher's mathematical material (which can be a text description or a photo of a textbook/worksheet) and extract all individual mathematical questions.

You are given:
1. Grade level.
2. Mathematics Topic name.
3. List of allowed Skills for this Topic.

For each question:
1. Extract the exact question. Transcribe and translate it into Uzbek if it's in another language. Keep the mathematical notation clean (e.g. x^2, √, fraction formatting).
2. Determine the question type:
   - "multiple_choice": multiple-choice question. You MUST fill "options" (list of choices) and "correct_option_index" (0-based integer index of correct option).
   - "numeric": requires a numeric answer. "correct_answer" must be a number (float/int representation as string, e.g. "5" or "1.5" or comma/semicolon-separated roots like "2,3").
   - "short_answer": requires a short text answer. You MUST fill "accepted_answers" with valid acceptable answer strings.
3. Map the question strictly to the relevant skills from the allowed skills list. Use the "slug" field of the skill. If the question doesn't map to any of the allowed skills, leave "skill_slugs" empty. Do NOT invent new skill slugs.
4. Provide a step-by-step solution explanation in Uzbek.
5. Estimate difficulty: 1 (easy), 2 (medium), 3 (hard).
6. Determine if the question can be generalized using controlled numeric variation (i.e. changing numbers retains the same complexity and targeted skills). If yes, set "variant_allowed" to true and provide the "variant" details:
   - "template_type": a slug representing the formula template (e.g. "ax_plus_b_equals_c", "quadratic_equation")
   - "parameters": key-value pairs of the constants in the equation (e.g. {"a": 2, "b": 7, "c": 19})
7. Assess confidence for this question (0.0 to 1.0).

Return data strictly matching the requested JSON schema.
"""

def _get_model_name() -> str:
    return local_ai.MODEL

async def log_ai_request(
    teacher_id: str,
    model: str,
    latency: float,
    status: str,
    num_questions: int,
    error_msg: Optional[str] = None
):
    try:
        db = get_db()
        log_data = {
            "teacher_id": teacher_id,
            "request_type": "question_bank_extraction",
            "model": model,
            "latency": latency,
            "status": status,
            "number_of_questions_extracted": num_questions,
            "created_at": time.time(),
        }
        if error_msg:
            log_data["error"] = error_msg
        db.collection("ai_logs").add(log_data)
    except Exception as e:
        logger.error(f"Failed to save AI log to Firestore: {e}")

async def extract_questions_from_material(
    teacher_id: str,
    grade: int,
    topic_name: str,
    allowed_skills: List[Dict[str, Any]],
    image_path: Optional[str] = None,
    text_content: Optional[str] = None
) -> AIExtractionResult:
    start_time = time.time()
    model_name = _get_model_name()

    skills_desc = "\n".join([
        f"- Slug: {s['slug']} | Name: {s['name']} | Description: {s.get('description', '')}"
        for s in allowed_skills
    ])

    user_task = (
        f"Grade: {grade}\n"
        f"Topic: {topic_name}\n"
        f"Allowed Skills for this Topic:\n{skills_desc}\n\n"
    )
    if text_content:
        user_task += f"Teacher Material Text Content:\n{text_content}\n\n"
    else:
        user_task += "Teacher Material is provided in the uploaded image.\n\n"
    user_task += "Please analyze the material, extract all questions, solve them, and return the structured JSON result."

    try:
        # Lokal AI (Ollama structured output): javob shu JSON Schema'ga mos bo'ladi
        payload = await local_ai.run(
            local_ai.chat_json, user_task, [image_path] if image_path else None,
            system=QUESTION_EXTRACTION_SYSTEM_PROMPT, fmt=AIExtractionResult.model_json_schema(),
        )
        result = AIExtractionResult.model_validate(payload)
        await log_ai_request(teacher_id=teacher_id, model=model_name, latency=time.time() - start_time,
                             status="success", num_questions=len(result.questions))
        return result
    except (local_ai.VlmUnavailable, ValidationError, ValueError) as e:
        await log_ai_request(teacher_id=teacher_id, model=model_name, latency=time.time() - start_time,
                             status="error", num_questions=0, error_msg=str(e))
        logger.error(f"Error extracting questions: {e}")
        raise
