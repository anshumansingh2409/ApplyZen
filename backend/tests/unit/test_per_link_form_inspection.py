import json
from app.services.google_form_service import google_form_service


def test_google_form_whats_app_and_optional_blank_mapping():
    raw_payload = [
        None,
        [
            "Program Registration",
            [
                [1, "NAME", "", 0, [[1537113908, None, 1]]],
                [2, "WHATS APP NUMBER", "", 0, [[174888054, None, 1]]],
                [3, "REFFERAL CODE", "", 0, [[655118700, None, 0]]],
                [4, "CR (CLASS REPRESENTATIVE) NAME", "", 0, [[201725559, None, 0]]],
            ],
            None, None, None, None, None, None,
            "Wipro Winter Stipend Internship Program",
        ],
    ]
    html = f"<script>var FB_PUBLIC_LOAD_DATA_ = {json.dumps(raw_payload)};</script>"
    parsed = google_form_service.parse_public_load_data(html)
    assert parsed is not None
    struct = google_form_service.extract_form_structure(parsed)
    assert struct["title"] == "Wipro Winter Stipend Internship Program"
    assert [q["label"] for q in struct["questions"]] == [
        "NAME", "WHATS APP NUMBER", "REFFERAL CODE", "CR (CLASS REPRESENTATIVE) NAME"
    ]

    mapped = google_form_service.map_questions_to_ground_truth(
        questions=struct["questions"],
        career_profile={"phone": "9876543210", "education": []},
        user_doc={"full_name": "Anshuman Singh", "email": "anshumansingh2409@gmail.com"},
    )
    by_label = {m["field_label"]: m["value"] for m in mapped}
    assert by_label["NAME"] == "Anshuman Singh"
    assert by_label["WHATS APP NUMBER"] == "9876543210"
    assert by_label["REFFERAL CODE"] == ""
    assert by_label["CR (CLASS REPRESENTATIVE) NAME"] == ""

    url = google_form_service.construct_prefilled_url(
        "https://docs.google.com/forms/d/e/test123/viewform", mapped
    )
    assert "usp=pp_url" in url
    assert "entry.1537113908=Anshuman+Singh" in url
    assert "entry.174888054=9876543210" in url
    assert "entry.655118700" not in url


def test_non_google_url_not_polluted_and_html_form_extracted():
    wa_url = google_form_service.construct_prefilled_url(
        "https://chat.whatsapp.com/HVxuOSrQfMq7d95iPbn3KA",
        [{"entry_id": "entry.123", "value": "Anshuman"}],
    )
    assert wa_url == "https://chat.whatsapp.com/HVxuOSrQfMq7d95iPbn3KA"

    html = """
    <html><head><title>Apply Now</title></head><body>
      <form>
        <label for="fn">Candidate Full Name*</label>
        <input id="fn" name="full_name" type="text" required />
        <label for="gh">GitHub Link</label>
        <input id="gh" name="github_url" type="url" />
        <input type="hidden" name="csrf_token" value="abc" />
      </form>
    </body></html>
    """
    extracted = google_form_service.extract_html_form_questions(html)
    assert extracted["title"] == "Apply Now"
    assert [q["label"] for q in extracted["questions"]] == ["Candidate Full Name", "GitHub Link"]


def test_tailored_fallback_differs_by_opportunity_context():
    # WhatsApp direct link asks 0 form fields
    assert google_form_service.get_fallback_questions(
        "TrueBnk", "Intern", {"application_url": "https://chat.whatsapp.com/abc"}
    ) == []

    # Direct off-campus developer role without 10th/12th/backlog criteria omits school marks
    off_campus = google_form_service.get_fallback_questions(
        "Amazon", "Data Analyst", {"job_description": "Amazon is hiring Data Analyst in Bengaluru. Apply now."}
    )
    off_labels = {q["label"] for q in off_campus}
    assert "10th Percentage / Score" not in off_labels
    assert "12th Percentage / Score" not in off_labels
    assert "University Roll Number / Student ID" not in off_labels

    # Campus drive mentioning 10th, 12th, CGPA, and backlogs includes them
    campus = google_form_service.get_fallback_questions(
        "Ronak Group",
        "GET",
        {"job_description": "Galgotias campus drive batch 2027. Eligibility: 60% in 10th, 12th, 7.0 CGPA, 0 active backlogs."},
    )
    campus_labels = {q["label"] for q in campus}
    assert "10th Percentage / Score" in campus_labels
    assert "12th Percentage / Score" in campus_labels
    assert "Current Cumulative CGPA / Percentage" in campus_labels
    assert "Active Backlogs" in campus_labels
