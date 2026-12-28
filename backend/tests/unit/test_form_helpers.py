import pytest
from app.services.form_ai_helper import (
    split_full_name,
    extract_char_limit,
    infer_preferred_domain,
    is_descriptive_reason_question,
    generate_form_answer,
)
from app.services.google_form_service import google_form_service


def test_split_full_name_rules():
    assert split_full_name("Anshuman Singh") == ("Anshuman", "Singh", "Anshuman Singh")
    assert split_full_name("Anshuman Kumar Singh") == ("Anshuman Kumar", "Singh", "Anshuman Kumar Singh")
    assert split_full_name("Anshuman") == ("Anshuman", "", "Anshuman")
    assert split_full_name(first_name="Aarav", last_name="Verma") == ("Aarav", "Verma", "Aarav Verma")
    assert split_full_name(full_name="Priya Sharma Joshi", first_name="Priya") == ("Priya Sharma", "Joshi", "Priya Sharma Joshi")


def test_extract_char_limit_patterns():
    assert extract_char_limit("Reason For Registering", "", 150) == 150
    assert extract_char_limit("Reason For Registering (max 120 chars)") == 120
    assert extract_char_limit("Why join?", "Please answer within 200 characters.") == 200
    assert extract_char_limit("About yourself", "Under 30 words") == 150
    assert extract_char_limit("Reason For Registering", "") is None


def test_infer_preferred_domain_from_resume():
    options = [
        "ADVANCE WEB DEVELOPMENT",
        "PYTHON+ DSA",
        "CLOUD COMPUTING",
        "DATA SCIENCE & ANALYTICS",
        "ARTIFICIAL INTELLIGENCE",
        "CYBER SECURITY",
        "GENERATIVE AI",
    ]
    web_resume = {"title": "Full Stack React Developer", "skills_extracted": ["React", "Node.js", "JavaScript", "MongoDB", "HTML", "CSS"]}
    assert infer_preferred_domain(options, web_resume, {}, "Software Engineer") == "ADVANCE WEB DEVELOPMENT"

    ai_resume = {"title": "GenAI Engineer Resume", "skills_extracted": ["LangChain", "LangGraph", "LLM", "Generative AI", "RAG"]}
    assert infer_preferred_domain(options, ai_resume, {}, "AI Engineer") == "GENERATIVE AI"

    py_resume = {"title": "Python DSA Resume", "skills_extracted": ["Python", "Data Structures", "Algorithms", "LeetCode"]}
    assert infer_preferred_domain(options, py_resume, {}, "Backend Intern") == "PYTHON+ DSA"

    assert infer_preferred_domain(options, {}, {}, "") == ""


def test_map_questions_covers_all_requested_rules():
    career_profile = {
        "full_name": "Anshuman Kumar Singh",
        "phone": "9876543210",
        "college_email": "anshuman@college.edu",
        "consent_enabled": True,
        "skills": [{"name": "React"}, {"name": "FastAPI"}, {"name": "MongoDB"}],
        "education": [{"degree": "B.Tech", "major": "CSE", "institution": "GCET", "graduation_year": 2027}],
    }
    user_doc = {"full_name": "Anshuman Kumar Singh", "email": "anshuman@gmail.com"}
    resume_doc = {"title": "Full Stack Web Resume", "skills_extracted": ["React", "JavaScript", "Node.js", "MongoDB"]}

    questions = [
        {"label": "Enter First Name", "entry_id": "firstName", "type": 0, "options": [], "required": True},
        {"label": "Enter Last Name", "entry_id": "lastName", "type": 0, "options": [], "required": True},
        {"label": "Full Name", "entry_id": "entry.1", "type": 0, "options": [], "required": True},
        {"label": "WhatsApp Number", "entry_id": "entry.2", "type": 0, "options": [], "required": True},
        {"label": "Student College E-Mail I'd", "entry_id": "entry.3", "type": 0, "options": [], "required": True},
        {"label": "E-Mail I'D", "entry_id": "entry.4", "type": 0, "options": [], "required": True},
        {"label": "HAVE YOU READ THE DESCIPTION", "entry_id": "entry.5", "type": 2, "options": ["YES", "NO"], "required": True},
        {"label": "PREFFERED DOMAIN/ PROGRAM", "entry_id": "entry.6", "type": 2, "options": ["CYBER SECURITY", "ADVANCE WEB DEVELOPMENT", "CLOUD COMPUTING"], "required": True},
        {"label": "Reason For Registering", "entry_id": "entry.7", "type": 1, "options": [], "required": True},
        {"label": "Unmapped Custom Question", "entry_id": "entry.8", "type": 2, "options": ["Option A", "Option B"], "required": False},
    ]

    mapped = google_form_service.map_questions_to_ground_truth(questions, career_profile, user_doc, resume_doc)
    by_label = {f["field_label"]: f for f in mapped}

    assert by_label["Enter First Name"]["value"] == "Anshuman Kumar"
    assert by_label["Enter Last Name"]["value"] == "Singh"
    assert by_label["Full Name"]["value"] == "Anshuman Kumar Singh"
    assert by_label["WhatsApp Number"]["value"] == "9876543210"
    assert by_label["Student College E-Mail I'd"]["value"] == "anshuman@college.edu"
    assert by_label["E-Mail I'D"]["value"] == "anshuman@gmail.com"
    assert by_label["HAVE YOU READ THE DESCIPTION"]["value"] == "YES"
    assert by_label["PREFFERED DOMAIN/ PROGRAM"]["value"] == "ADVANCE WEB DEVELOPMENT"
    assert by_label["Reason For Registering"]["source"] == "pending_ai"
    # Missing / unknown fields MUST stay empty (never pick first dropdown option)
    assert by_label["Unmapped Custom Question"]["value"] == ""

    # Missing college email must stay empty rather than copying personal email
    profile_no_college_mail = {**career_profile, "college_email": "", "consent_enabled": False}
    mapped2 = google_form_service.map_questions_to_ground_truth(questions, profile_no_college_mail, user_doc, resume_doc)
    by_label2 = {f["field_label"]: f for f in mapped2}
    assert by_label2["Student College E-Mail I'd"]["value"] == ""
    assert by_label2["HAVE YOU READ THE DESCIPTION"]["value"] == "NO"


@pytest.mark.asyncio
async def test_generate_form_answer_respects_char_limit():
    assert is_descriptive_reason_question("Reason For Registering") is True
    profile = {
        "skills": [{"name": "Python"}, {"name": "React"}, {"name": "FastAPI"}],
        "education": [{"degree": "B.Tech", "major": "Computer Science"}],
        "bio": "Passionate about building scalable web applications and AI systems.",
    }
    ans_short, _ = await generate_form_answer(
        question_label="Reason For Registering (max 80 chars)",
        company="Acme Corp",
        role="Software Engineer",
        career_profile=profile,
        max_chars=80,
    )
    assert 0 < len(ans_short) <= 80

    ans_med, _ = await generate_form_answer(
        question_label="Reason For Registering",
        company="Walmart Global Tech",
        role="Software Engineer",
        career_profile=profile,
        max_chars=150,
    )
    assert 0 < len(ans_med) <= 150
