"""Rasmli tekshiruvlar (eski gemini_service o'rniga) — hammasi lokal AI'da (Ollama, Qwen2.5-VL).

Funksiya nomlari va qaytaradigan sxemalar eskisi bilan bir xil, shuning uchun Telegram bot va
/api/checkers, /api/homeworks o'zgarmasdan ishlaydi. Ichida ai_checks: AI faqat o'qiydi, kod tekshiradi.
"""

from __future__ import annotations

import json
import logging
from pathlib import Path

from . import ai_checks, local_ai
from .schemas import (
    BookExtractionResult,
    ControlWorkEvaluationResult,
    DiktantEvaluationResult,
    HomeworkEvaluationResult,
    TestAnswerExtractionResult,
)


class VisionAnalysisError(RuntimeError):
    """Lokal AI ishlamayapti yoki rasmni o'qib bo'lmadi."""


GeminiAnalysisError = VisionAnalysisError  # eski nom (bot handlerlari uchun)

_LABELS = {"spelling": "Imlo xatosi", "punctuation": "Tinish belgisi", "missing_word": "Tushib qolgan so'z",
           "extra_word": "Ortiqcha so'z", "wrong_word": "Noto'g'ri so'z", "capitalization": "Katta/kichik harf"}


async def _run(fn, *args):
    try:
        return await local_ai.run(fn, *args)
    except local_ai.VlmUnavailable as e:
        raise VisionAnalysisError("Lokal AI ulanmagan: kompyuterda Ollama (Qwen2.5-VL) ishga tushirilmagan") from e
    except ValueError as e:
        raise VisionAnalysisError(str(e)) from e


def _raw(path: str) -> bytes:
    return Path(path).read_bytes()


def _quality(n_ok: int, n_all: int) -> str:
    return "good" if n_all and n_ok == n_all else "medium" if n_ok else "poor"


async def extract_book_problems(image_path: str, user_instruction: str) -> BookExtractionResult:
    logging.info("Local AI book extraction started")
    res = await _run(ai_checks.analyze_source, [_raw(image_path)], user_instruction)
    probs = res["problems"]
    sure = sum(p["confidence"] >= 0.8 for p in probs)
    return BookExtractionResult(
        image_quality=_quality(sure, len(probs)) if probs else "poor",
        problems=probs,
        general_notes=("Misollar topilmadi — rasmni aniqroq oling" if not probs else
                       f"{len(probs)} ta misol topildi; {len(probs) - sure} tasining javobini tekshirib tasdiqlang" if sure < len(probs) else
                       f"{len(probs)} ta misol topildi va kod bilan yechildi"),
    )


def _key_list(answer_key_json: str) -> list[dict]:
    try:
        data = json.loads(answer_key_json or "[]")
    except ValueError:
        return []
    if isinstance(data, dict):
        data = data.get("problems", data)
    if isinstance(data, dict):  # {"1": "x=5"}
        return [{"problem_number": str(k), "correct_answer": str(v)} for k, v in data.items()]
    return [p for p in data if isinstance(p, dict)] if isinstance(data, list) else []


async def evaluate_homework(image_path: str, answer_key_json: str, manual_edits: str = "") -> HomeworkEvaluationResult:
    logging.info("Local AI homework evaluation started")
    res = await _run(ai_checks.check_written, _raw(image_path), _key_list(answer_key_json) or None)
    return HomeworkEvaluationResult(
        total_problems=res["total_problems"], correct_count=res["correct_count"], incorrect_count=res["incorrect_count"],
        missing_count=res["missing_count"], uncertain_count=res["uncertain_count"],
        problems=res["problems"], general_feedback=res["general_feedback"],
    )


async def evaluate_diktant(image_path: str, original_text: str) -> DiktantEvaluationResult:
    logging.info("Local AI dictation evaluation started")
    res = await _run(ai_checks.check_dictation, _raw(image_path), original_text)
    errs = [{**e, "label": _LABELS.get(e["error_type"], "Xato"),
             "explanation": f"'{e['original_text']}' o'rniga '{e['student_text']}'" if e["original_text"] and e["student_text"]
             else (f"'{e['original_text']}' yozilmagan" if e["original_text"] else f"'{e['student_text']}' ortiqcha"),
             "suggestion": f"To'g'risi: {e['original_text']}" if e["original_text"] else "Bu so'zni olib tashlang",
             "severity": "minor" if e["error_type"] in ("punctuation", "capitalization") else "medium"} for e in res["errors"]]
    count = lambda t: sum(e["error_type"] == t for e in errs)  # noqa: E731
    n = res["total_errors"]
    return DiktantEvaluationResult(
        image_quality="good" if res["student_text"] else "poor",
        transcribed_student_text=res["student_text"], total_errors=n,
        spelling_count=count("spelling"), punctuation_count=count("punctuation"), missing_word_count=count("missing_word"),
        extra_word_count=count("extra_word"), wrong_word_count=count("wrong_word"), capitalization_count=count("capitalization"),
        suggested_score_percent=res["percent"], errors=errs,
        general_feedback="Xatosiz yozilgan, barakalla!" if n == 0 else f"{n} ta xato topildi. Ro'yxatdagi so'zlarni qayta yozib chiqing.",
        confidence=0.8 if res["student_text"] else 0.2,
    )


async def extract_test_answers(image_path: str, question_count: int) -> TestAnswerExtractionResult:
    logging.info("Local AI test answer extraction started")
    res = await _run(ai_checks.read_test_answers, _raw(image_path), question_count, "ABCDE")
    answers = [{"question_number": q, "selected_answer": a or "", "confidence": 0.9 if a else 0.3}
               for q, a in sorted(res["answers"].items(), key=lambda kv: int(kv[0]))]
    missing = [str(i) for i in range(1, question_count + 1) if str(i) not in res["answers"]]
    unread = res["uncertain"] + missing
    return TestAnswerExtractionResult(
        image_quality=_quality(question_count - len(unread), question_count),
        answers=answers, unreadable_questions=unread,
        general_notes="Hamma javoblar o'qildi" if not unread else f"O'qilmagan savollar: {', '.join(unread)} — tekshiring",
    )


async def evaluate_control_work(image_path: str, *, title: str, subject: str, criteria_text: str = "",
                                answer_key_json: str = "") -> ControlWorkEvaluationResult:
    logging.info("Local AI control work evaluation started")
    res = await _run(ai_checks.check_written, _raw(image_path), _key_list(answer_key_json) or None)
    probs = [{**p, "status": p["status"], "score_percent": 100.0 if p["status"] == "correct" else 0.0} for p in res["problems"]]
    unclear = res["uncertain_count"]
    return ControlWorkEvaluationResult(
        image_quality="good" if res["total_problems"] else "poor",
        total_problems=res["total_problems"], correct_count=res["correct_count"], partial_count=0,
        incorrect_count=res["incorrect_count"], missing_count=res["missing_count"], uncertain_count=unclear,
        suggested_score_percent=res["percent"], problems=probs, general_feedback=res["general_feedback"],
        teacher_private_feedback=(f"{unclear} ta masalani AI aniq baholay olmadi — rasmni ko'rib chiqing." if unclear else
                                  "Hisob va tenglamalar kod bilan tekshirildi."),
        confidence=0.85 if not unclear else 0.6,
    )
