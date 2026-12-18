"""Classify public openings using short excerpts from the employer's listing."""

import re
from typing import Literal

from pydantic import BaseModel

AI = re.compile(
    r"\b(ai|ml|machine learning|artificial intelligence|deep learning|llms?|nlp|"
    r"computer vision|robot learning|foundation models?|generative ai|neural networks?|"
    r"large language models?|natural language processing|mlops|pytorch|tensorflow)\b",
    re.I,
)
RELATED = re.compile(
    r"\b(data|software|robotics|analytics|autonomy|business intelligence|perception)\b", re.I
)
BACHELOR = re.compile(r"\b(bachelor[s’']*|undergrad(?:uates?)?|b\.?s\.?c?|b\.?a)\b", re.I)
GRAD = re.compile(
    r"\b(master[s’']*|ph\.?\s?d|doctoral|mba|graduate[- ](?:degree|program|students?|level))\b",
    re.I,
)
STUDENT = re.compile(
    r"pursu|enroll|working toward|in the process of obtaining|students?|candidates?"
    r"|studying|undergraduate|completing",
    re.I,
)
ACTION = re.compile(
    r"\b(build|develop|implement|deploy|apply|applying|integrate|train|evaluate|design|create|support|enable"
    r"|leverage|pilot|use|automate|improve|explore|optimize|prototype|test)\w*\b",
    re.I,
)
BOILERPLATE = re.compile(
    r"recruit|applicant|hiring|interview|resume|employment|selection process|our mission"
    r"|our company|founded in|equal opportunity|job application|we may use|powered by"
    r"|technology company|by combining|we are a|we.re a|family of systems|our platform"
    r"|coding assistants",
    re.I,
)


class Focus(BaseModel):
    track: Literal["ai", "applied", "related", "other"] = "other"
    education: Literal["bachelor", "unknown", "graduate"] = "unknown"
    degree_evidence: str = ""
    ai_evidence: str = ""
    restrictions: str = ""
    deadline: str = ""
    linkedin_id: str = ""

    @property
    def priority(self) -> int:
        if self.education == "graduate":
            return 0
        return {"ai": 80, "applied": 70, "related": 30, "other": 10}[self.track] + (
            20 if self.education == "bachelor" else 0
        )


def excerpt(text: str, pattern: re.Pattern) -> str:
    match = pattern.search(text)
    start = max(0, match.start() - 65) if match else 0
    return (
        ("…" if start else "")
        + text[start : start + 190]
        + ("…" if len(text) > start + 190 else "")
    )


def classify(title: str, lines: list[str]) -> Focus:
    focus = Focus()
    # A degree already earned or a generic "degree program" doesn't establish eligibility.
    for restriction in (
        re.compile(r"U\.?S\.? (?:person|citizen)", re.I),
        re.compile(r"security clearance|export control|sponsorship", re.I),
    ):
        evidence = next((line for line in lines if restriction.search(line)), None)
        if evidence:
            focus.restrictions = excerpt(evidence, restriction)
            break
    required = []
    optional = False
    for line in [title, *lines]:
        if re.match(r"^(preferred|desired|bonus|nice to have|desirable|extra credit)", line, re.I):
            optional = True
        if re.match(r"^(required|minimum|basic|what you.need|qualifications)", line, re.I):
            optional = False
        if optional or re.search(r"preferred|a plus|not eligible|not open to", line, re.I):
            continue
        if (
            line == title
            or STUDENT.search(line)
            or re.search(r"required|must be|graduate students? only", line, re.I)
        ):
            required.append(line)
    for line in required:
        if re.search(
            r"(?:master.s|ph\.?d|graduate students?) only|(?:must have|completed) "
            r"(?:a )?bachelor.{0,80}(?:pursu|enroll).{0,25}(?:master|phd)",
            line,
            re.I,
        ):
            focus.education = "graduate"
            focus.degree_evidence = excerpt(line, GRAD)
            break
        if (
            GRAD.search(line)
            and not BACHELOR.search(line)
            and not re.search(r"or equivalent experience", line, re.I)
        ):
            focus.education = "graduate"
            focus.degree_evidence = excerpt(line, GRAD)
            break
        if BACHELOR.search(line) and not re.search(
            r"already (?:earned|completed)|must (?:hold|have completed)|graduate students only",
            line,
            re.I,
        ):
            focus.education = "bachelor"
            focus.degree_evidence = excerpt(line, BACHELOR)

    if AI.search(title):
        focus.track = "ai"
        focus.ai_evidence = title[:190]
    else:
        focus.track = "related" if RELATED.search(title) else "other"
        for line in lines:
            if (
                (
                    RELATED.search(title)
                    or re.search(r"engineer|developer|research|scientist|automation", title, re.I)
                )
                and AI.search(line)
                and not BOILERPLATE.search(line)
                and (
                    ACTION.search(line)
                    or re.search(
                        r"\bAI (?:agents?|workflows?|data labeling|automation|layer)\b", line, re.I
                    )
                )
            ):
                focus.track = "applied"
                focus.ai_evidence = excerpt(line, AI)
                break
    return focus
