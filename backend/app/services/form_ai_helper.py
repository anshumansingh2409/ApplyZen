"""
ApplyZen Form AI & Smart Mapping Helpers
Handles:
- Smart Full Name <-> First Name / Last Name splitting (surname -> last_name, preceding -> first_name)
- Character / word limit detection from labels, help text, and form validations
- Preferred Domain / Program inference from candidate's matched resume & career profile
- AI-generated descriptive form answers (e.g. 'Reason For Registering') respecting strict character limits
"""
import re
from typing import Dict, Any, List, Optional, Tuple
import httpx
from app.core.config import settings
from app.core.logging import logger


def split_full_name(
    full_name: Optional[str] = None,
    first_name: Optional[str] = None,
    last_name: Optional[str] = None,
) -> Tuple[str, str, str]:
    """
    Returns (first_name, last_name, full_name).
    Rule: Surname (last word) goes into last_name; everything before it goes into first_name.
    Example:
      - 'Anshuman Kumar Singh' -> ('Anshuman Kumar', 'Singh', 'Anshuman Kumar Singh')
      - 'Anshuman Singh'       -> ('Anshuman', 'Singh', 'Anshuman Singh')
      - 'Anshuman'             -> ('Anshuman', '', 'Anshuman')
    """
    fn = (first_name or "").strip()
    ln = (last_name or "").strip()
    full = re.sub(r"\s+", " ", (full_name or "").strip())

    # Explicit first/last provided -> derive full_name
    if fn or ln:
        derived_full = " ".join(p for p in (fn, ln) if p).strip()
        # If explicit full_name was longer than fn alone and ln wasn't set, split full_name instead
        if full and not ln and len(full.split()) > 1 and full.lower().startswith(fn.lower()):
            parts = full.split()
            return " ".join(parts[:-1]), parts[-1], full
        return fn, ln, derived_full or full

    # Only full_name provided -> split surname into last_name, rest into first_name
    if full:
        parts = full.split()
        if len(parts) == 1:
            return parts[0], "", parts[0]
        return " ".join(parts[:-1]), parts[-1], full

    return "", "", ""


def extract_char_limit(
    label: str = "",
    help_text: str = "",
    validation_max_length: Optional[int] = None,
) -> Optional[int]:
    """
    Extracts maximum character limit from explicit form validation metadata
    or textual instructions in label/help_text (e.g. 'max 150 chars', 'under 200 characters', '50 words').
    """
    if validation_max_length is not None:
        try:
            n = int(validation_max_length)
            if n > 0:
                return n
        except (TypeError, ValueError):
            pass

    combined = f"{label or ''} {help_text or ''}"
    if not combined.strip():
        return None

    # Explicit character limit patterns
    char_patterns = [
        r"(?:max(?:imum)?|under|within|upto|up\s+to|not\s+more\s+than|at\s+most|less\s+than|<=|limit(?:\s+of)?)\s*[:\-]?\s*(\d{2,5})\s*(?:chars?|characters?)\b",
        r"\((\d{2,5})\s*(?:chars?|characters?)(?:\s*max(?:imum)?)?\)",
        r"(\d{2,5})\s*(?:chars?|characters?)\s*(?:max(?:imum)?|limit|only)\b",
    ]
    for pat in char_patterns:
        m = re.search(pat, combined, re.I)
        if m:
            n = int(m.group(1))
            if 10 <= n <= 10000:
                return n

    # Word limit patterns (convert conservatively: ~5 chars/word including spaces minus small margin)
    word_patterns = [
        r"(?:max(?:imum)?|under|within|upto|up\s+to|in|limit(?:\s+of)?)\s*[:\-]?\s*(\d{1,4})\s*words?\b",
        r"(\d{1,4})\s*words?\s*(?:max(?:imum)?|limit|or\s+less)\b",
    ]
    for pat in word_patterns:
        m = re.search(pat, combined, re.I)
        if m:
            words = int(m.group(1))
            if 3 <= words <= 2000:
                return max(30, words * 5)

    return None


def _smart_truncate(text: str, max_chars: Optional[int]) -> str:
    cleaned = re.sub(r"\s+", " ", (text or "").strip()).strip('"\'')
    if not max_chars or max_chars <= 0 or len(cleaned) <= max_chars:
        return cleaned

    slice_txt = cleaned[:max_chars].rstrip()
    # Prefer cutting at sentence boundary if within last 35%
    for sep in (". ", "! ", "? "):
        idx = slice_txt.rfind(sep)
        if idx >= int(max_chars * 0.6):
            return slice_txt[: idx + 1].strip()
    # Else cut cleanly at word boundary
    space_idx = slice_txt.rfind(" ")
    if space_idx >= int(max_chars * 0.5):
        trimmed = slice_txt[:space_idx].rstrip(" ,;:-")
        if trimmed and trimmed[-1] not in ".!?":
            if len(trimmed) + 1 <= max_chars:
                trimmed += "."
        return trimmed
    return slice_txt[:max_chars]


DOMAIN_CLUSTERS: List[Tuple[str, List[str], List[str]]] = [
    (
        "Generative AI & Agentic AI",
        ["generative ai", "gen ai", "genai", "llm", "agentic", "langchain", "langgraph", "rag", "prompt engineering", "openai", "gemini"],
        ["generative ai", "gen ai", "genai", "agentic ai", "llm"],
    ),
    (
        "Artificial Intelligence",
        ["artificial intelligence", "ai/ml", "ai engineer", "neural", "deep learning", "nlp", "computer vision", "pytorch", "tensorflow", "transformers"],
        ["artificial intelligence", "ai/ml", "ai"],
    ),
    (
        "Machine Learning",
        ["machine learning", "ml", "scikit", "sklearn", "xgboost", "regression", "classification", "pytorch", "tensorflow"],
        ["machine learning", "ai/ml", "ml"],
    ),
    (
        "Data Science & Analytics",
        ["data science", "data analytics", "data analysis", "pandas", "numpy", "power bi", "tableau", "sql", "statistics", "matplotlib", "analytics"],
        ["data science", "data analytics", "data analysis", "data"],
    ),
    (
        "Full Stack Web Development",
        ["react", "next.js", "nextjs", "node", "express", "fastapi", "django", "flask", "html", "css", "javascript", "typescript", "mongodb", "full stack", "fullstack", "web dev", "frontend", "backend", "tailwind"],
        ["web development", "full stack", "fullstack", "frontend", "backend", "web"],
    ),
    (
        "Python & DSA",
        ["python", "dsa", "data structures", "algorithms", "leetcode", "fastapi", "django", "flask"],
        ["python+ dsa", "python + dsa", "python programming", "python"],
    ),
    (
        "Cloud Computing & DevOps",
        ["cloud", "aws", "azure", "gcp", "docker", "kubernetes", "devops", "ci/cd", "terraform", "linux"],
        ["cloud computing", "cloud", "devops"],
    ),
    (
        "Android / Mobile Development",
        ["android", "kotlin", "flutter", "react native", "ios", "swift", "mobile"],
        ["android", "mobile", "flutter"],
    ),
    (
        "Java Development",
        ["java", "spring", "spring boot", "springboot", "hibernate", "j2ee"],
        ["advance java", "java"],
    ),
    (
        "C & C++ Programming",
        ["c++", "cpp", "embedded", "competitive programming", "system programming"],
        ["c & c++", "c++", "c programming"],
    ),
    (
        "Cyber Security",
        ["cyber", "security", "pentest", "ethical hacking", "network security", "soc", "cryptography", "owasp"],
        ["cyber security", "cybersecurity", "security"],
    ),
    (
        "UI/UX Development",
        ["ui/ux", "figma", "wireframe", "prototyping", "product design", "ux", "ui design"],
        ["ui/ux", "ui / ux", "ux design", "design"],
    ),
]


def _collect_resume_and_profile_text(
    resume_doc: Optional[Dict[str, Any]],
    career_profile: Dict[str, Any],
    role: str = "",
) -> Tuple[str, List[str]]:
    chunks: List[str] = []
    explicit_skills: List[str] = []

    if career_profile.get("preferred_domain"):
        chunks.append(str(career_profile["preferred_domain"]))

    if isinstance(resume_doc, dict):
        for k in ("title", "file_name", "summary", "target_role", "domain", "extracted_text"):
            v = resume_doc.get(k)
            if v:
                # Prioritize title/filename/target_role, cap extracted_text length
                chunks.append(str(v)[:600] if k == "extracted_text" else str(v))
        for s in (resume_doc.get("skills_extracted") or []):
            name = s.get("name") if isinstance(s, dict) else str(s)
            if name:
                explicit_skills.append(name.strip())
                chunks.append(name.strip())

    for s in (career_profile.get("skills") or []):
        name = s.get("name") if isinstance(s, dict) else str(s)
        if name:
            explicit_skills.append(name.strip())
            chunks.append(name.strip())

    prefs = career_profile.get("preferences") or {}
    for dr in (prefs.get("desired_roles") or []):
        if dr:
            chunks.append(str(dr))

    for p in (career_profile.get("projects") or [])[:5]:
        if isinstance(p, dict):
            chunks.append(str(p.get("title") or ""))
            chunks.append(" ".join(str(t) for t in (p.get("technologies") or [])))

    for exp in (career_profile.get("experience") or [])[:4]:
        if isinstance(exp, dict):
            chunks.append(str(exp.get("role") or ""))
            chunks.append(" ".join(str(t) for t in (exp.get("skills_used") or [])))

    if career_profile.get("bio"):
        chunks.append(str(career_profile["bio"]))
    if role:
        chunks.append(str(role))

    return " ".join(chunks).lower(), explicit_skills


def infer_preferred_domain(
    options: List[str],
    resume_doc: Optional[Dict[str, Any]],
    career_profile: Dict[str, Any],
    role: str = "",
) -> str:
    """
    Infers the best Preferred Domain / Program strictly from the candidate's resume,
    skills, projects, and explicit preferred_domain setting.
    When `options` is provided, selects the highest-scoring matching option (or '' if no signal).
    """
    explicit_pref = (career_profile.get("preferred_domain") or "").strip()
    signal_text, _ = _collect_resume_and_profile_text(resume_doc, career_profile, role)

    if not explicit_pref and not signal_text.strip():
        return ""

    # Score every domain cluster against the resume/profile text
    cluster_scores: List[Tuple[int, str, List[str]]] = []
    for canonical, signal_kws, opt_kws in DOMAIN_CLUSTERS:
        score = 0
        for kw in signal_kws:
            if len(kw) <= 3:
                if re.search(rf"\b{re.escape(kw)}\b", signal_text):
                    score += 2
            elif kw in signal_text:
                score += 3 if (" " in kw or kw in {"react", "python", "fastapi", "django", "langchain", "aws", "docker", "java", "android", "figma"}) else 2
        if score > 0:
            cluster_scores.append((score, canonical, opt_kws))

    cluster_scores.sort(key=lambda x: x[0], reverse=True)

    if not options:
        if explicit_pref:
            return explicit_pref
        if cluster_scores:
            return cluster_scores[0][1]
        return ""

    # 1. Exact/substring match with user's explicit preferred_domain
    if explicit_pref:
        ep = explicit_pref.lower()
        for opt in options:
            if opt.strip().lower() == ep:
                return opt
        for opt in options:
            ol = opt.strip().lower()
            if ep in ol or ol in ep:
                return opt

    # 2. Match options against highest-scoring domain clusters inferred from resume
    best_opt = None
    best_opt_score = 0
    for opt in options:
        ol = opt.strip().lower()
        opt_score = 0
        for c_score, _, opt_kws in cluster_scores:
            for okw in opt_kws:
                if okw in ol or (len(ol) >= 4 and ol in okw):
                    opt_score = max(opt_score, c_score + (2 if okw == ol else 0))
        # Also boost direct token overlap with resume text
        tokens = [t for t in re.split(r"[^a-z0-9+#]+", ol) if len(t) >= 3 and t not in {"and", "the", "for", "with", "advance", "advanced", "programming", "development", "engineering", "program", "domain"}]
        for tok in tokens:
            if re.search(rf"\b{re.escape(tok)}\b", signal_text):
                opt_score += 2
        if opt_score > best_opt_score:
            best_opt_score = opt_score
            best_opt = opt

    if best_opt and best_opt_score > 0:
        return best_opt

    return ""


def is_descriptive_reason_question(label: str, q_type: int = 0) -> bool:
    """
    Identifies open-ended motivation / reasoning questions suitable for AI generation.
    """
    ll = (label or "").strip().lower()
    triggers = [
        "reason for registering",
        "reason to register",
        "why are you registering",
        "why do you want",
        "why you want",
        "why are you interested",
        "why interested",
        "why should we",
        "why this role",
        "why this program",
        "why this internship",
        "why join",
        "motivation",
        "statement of purpose",
        "cover letter",
        "purpose of registering",
        "what do you expect",
        "your expectations",
        "expectations from",
        "what do you hope to learn",
        "tell us about yourself",
        "briefly describe why",
        "why would you like",
    ]
    return any(t in ll for t in triggers)


def _build_fallback_reason_answer(
    question_label: str,
    company: str,
    role: str,
    career_profile: Dict[str, Any],
    resume_doc: Optional[Dict[str, Any]] = None,
    max_chars: Optional[int] = None,
) -> str:
    edus = career_profile.get("education") or []
    edu_ug = next(
        (e for e in edus if any(k in str(e.get("degree", "")).lower() for k in ["undergrad", "b.tech", "b.e", "bachelor", "ug", "mca", "bca"])),
        edus[0] if edus else {},
    )
    degree = (edu_ug.get("degree_name") or edu_ug.get("degree") or "").strip()
    major = (edu_ug.get("major") or "").strip()

    skills: List[str] = []
    if isinstance(resume_doc, dict):
        for s in (resume_doc.get("skills_extracted") or []):
            n = s.get("name") if isinstance(s, dict) else str(s)
            if n and n not in skills:
                skills.append(n)
    for s in (career_profile.get("skills") or []):
        n = s.get("name") if isinstance(s, dict) else str(s)
        if n and n not in skills:
            skills.append(n)

    top_skills = ", ".join(skills[:4])
    bio = (career_profile.get("bio") or "").strip()
    domain = infer_preferred_domain([], resume_doc, career_profile, role)
    target_desc = f"{role} opportunity at {company}" if company and role else (role or company or "this program")

    if max_chars and max_chars <= 90:
        if top_skills:
            candidate = f"Eager to learn and apply {skills[0]} in {role or 'this program'}."
        else:
            candidate = f"Interested in gaining hands-on experience in {role or 'this program'}."
        return _smart_truncate(candidate, max_chars)

    if max_chars and max_chars <= 160:
        if top_skills:
            candidate = f"Excited to join {target_desc} to strengthen my {top_skills} skills and gain practical industry experience."
        else:
            candidate = f"Registering for {target_desc} to gain hands-on exposure and build industry-ready skills."
        return _smart_truncate(candidate, max_chars)

    parts = []
    if degree and major:
        parts.append(f"As a {degree} ({major}) student, I am registering for this {target_desc} to gain practical industry exposure.")
    elif degree:
        parts.append(f"As a {degree} student, I am registering for this {target_desc} to gain practical industry exposure.")
    else:
        parts.append(f"I am registering for this {target_desc} to gain practical industry exposure and strengthen my skills.")

    if top_skills:
        parts.append(f"I want to apply and grow my skills in {top_skills} on real-world projects.")
    elif domain:
        parts.append(f"It aligns closely with my focus on {domain}.")

    if bio and (not max_chars or len(" ".join(parts)) + len(bio) + 1 <= max_chars):
        parts.append(bio)
    else:
        parts.append("I look forward to learning from mentors and contributing meaningfully.")

    return _smart_truncate(" ".join(parts), max_chars)


async def generate_form_answer(
    question_label: str,
    company: str,
    role: str,
    career_profile: Dict[str, Any],
    resume_doc: Optional[Dict[str, Any]] = None,
    max_chars: Optional[int] = None,
    help_text: str = "",
) -> Tuple[str, str]:
    """
    Generates a concise, authentic answer for open-ended form questions.
    Uses configured AI_API_KEY (OpenAI / Gemini / Anthropic) when available;
    otherwise produces a grounded template response.
    Strictly guarantees len(answer) <= max_chars when max_chars is specified.
    Returns (answer_text, source) where source is 'ai_generated' or 'ai_fallback'.
    """
    detected_limit = extract_char_limit(question_label, help_text, max_chars)
    api_key = (settings.AI_API_KEY or "").strip()

    if api_key and not api_key.startswith("your_"):
        skills = [s.get("name") if isinstance(s, dict) else str(s) for s in (career_profile.get("skills") or [])[:8]]
        resume_skills = []
        if isinstance(resume_doc, dict):
            resume_skills = [s.get("name") if isinstance(s, dict) else str(s) for s in (resume_doc.get("skills_extracted") or [])[:8]]
        all_skills = list(dict.fromkeys([x for x in [*resume_skills, *skills] if x]))[:10]
        edus = career_profile.get("education") or []
        edu_summary = ""
        if edus:
            e0 = edus[0]
            edu_summary = f"{e0.get('degree_name') or e0.get('degree') or ''} {e0.get('major') or ''} at {e0.get('institution') or ''}".strip()
        domain = infer_preferred_domain([], resume_doc, career_profile, role)
        limit_instruction = (
            f"STRICT LIMIT: Your answer MUST be under {detected_limit} characters (including spaces). Count carefully and stay slightly below {detected_limit} characters."
            if detected_limit
            else "Keep it crisp, clear, and concise (2 to 3 sentences, around 180-320 characters)."
        )
        prompt = (
            f"Write a natural, first-person form answer for the following job/program registration question.\n"
            f"Question: {question_label}\n"
            f"{f'Extra instruction: {help_text}' if help_text else ''}\n"
            f"Company/Organizer: {company or 'the organization'}\n"
            f"Role/Program: {role or domain or 'this opportunity'}\n"
            f"Candidate Education: {edu_summary or 'Not specified'}\n"
            f"Candidate Skills: {', '.join(all_skills) if all_skills else 'Not specified'}\n"
            f"Candidate Bio: {(career_profile.get('bio') or '').strip() or 'Not specified'}\n"
            f"Preferred Domain (from resume): {domain or 'Not specified'}\n\n"
            f"Rules:\n"
            f"- {limit_instruction}\n"
            f"- Only mention skills/facts provided above. Never invent experience, degrees, or metrics.\n"
            f"- Return ONLY the answer text with no quotes, labels, or markdown."
        )

        try:
            generated = await _call_llm_provider(api_key, prompt)
            if generated:
                return _smart_truncate(generated, detected_limit), "ai_generated"
        except Exception as e:
            logger.warning(f"[FormAIHelper] LLM answer generation failed ({e}); using grounded fallback.")

    fallback = _build_fallback_reason_answer(
        question_label=question_label,
        company=company,
        role=role,
        career_profile=career_profile,
        resume_doc=resume_doc,
        max_chars=detected_limit,
    )
    return fallback, "ai_fallback"


async def _call_llm_provider(api_key: str, prompt: str) -> Optional[str]:
    """
    Lightweight async HTTP caller supporting Google Gemini, OpenAI, and Anthropic keys
    with zero extra SDK dependencies.
    """
    async with httpx.AsyncClient(timeout=12.0) as client:
        # Google Gemini API key
        if api_key.startswith("AIza"):
            model = settings.AI_MODEL_NAME if "gemini" in (settings.AI_MODEL_NAME or "").lower() else "gemini-2.0-flash"
            resp = await client.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                params={"key": api_key},
                json={
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {"temperature": 0.4, "maxOutputTokens": 250},
                },
            )
            if resp.status_code == 200:
                data = resp.json()
                candidates = data.get("candidates") or []
                if candidates:
                    parts = (candidates[0].get("content") or {}).get("parts") or []
                    if parts and parts[0].get("text"):
                        return str(parts[0]["text"]).strip()
            return None

        # Anthropic Claude API key
        if api_key.startswith("sk-ant-"):
            model = settings.AI_MODEL_NAME if "claude" in (settings.AI_MODEL_NAME or "").lower() else "claude-3-5-haiku-latest"
            resp = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": api_key,
                    "anthropic-version": "2023-06-01",
                    "content-type": "application/json",
                },
                json={
                    "model": model,
                    "max_tokens": 250,
                    "temperature": 0.4,
                    "messages": [{"role": "user", "content": prompt}],
                },
            )
            if resp.status_code == 200:
                data = resp.json()
                content = data.get("content") or []
                if content and content[0].get("text"):
                    return str(content[0]["text"]).strip()
            return None

        # OpenAI / OpenAI-compatible key
        model = settings.AI_MODEL_NAME or "gpt-4o-mini"
        resp = await client.post(
            "https://api.openai.com/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": model,
                "temperature": 0.4,
                "max_tokens": 250,
                "messages": [
                    {"role": "system", "content": "You write concise, authentic, zero-hallucination job application answers strictly within character limits."},
                    {"role": "user", "content": prompt},
                ],
            },
        )
        if resp.status_code == 200:
            data = resp.json()
            choices = data.get("choices") or []
            if choices:
                msg = (choices[0].get("message") or {}).get("content")
                if msg:
                    return str(msg).strip()
        return None
