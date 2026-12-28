"""
ApplyZen Google Form Inspection & Auto-Fill Service
Extracts authentic question definitions, entry IDs, and input structures from Google Forms.
Maps each question to the candidate's verified Career Ground Truth with zero hallucination,
and constructs official Google Forms pre-filled URLs (`usp=pp_url&entry.XXX=YYY`).
"""
import re
import json
import urllib.parse
from typing import Dict, Any, List, Optional, Tuple
import httpx
from app.core.logging import logger
from app.services.form_ai_helper import (
    split_full_name,
    extract_char_limit,
    infer_preferred_domain,
    is_descriptive_reason_question,
    generate_form_answer,
)

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}


class GoogleFormService:
    @staticmethod
    def expand_and_clean_url(url: str) -> str:
        """
        Unwraps Google redirect wrappers and forms.gle shortlinks to the canonical viewform URL.
        """
        if not url:
            return ""
        cleaned = url.strip().rstrip(")")
        # Google redirect unwrap: e.g. https://www.google.com/url?q=https://forms.gle/...
        if "google.com/url?q=" in cleaned:
            m = re.search(r"google\.com/url\?q=([^&]+)", cleaned)
            if m:
                cleaned = urllib.parse.unquote(m.group(1))

        # Replace /edit or /preview or /responses with /viewform
        if "docs.google.com/forms" in cleaned:
            cleaned = re.sub(r"/(?:edit|responses|preview)(?:\?[^#]*)?", "/viewform", cleaned)

        return cleaned

    async def fetch_form_html(self, url: str) -> Tuple[Optional[str], str, int]:
        """
        Fetches the HTML of the registration link / Google Form, following redirects.
        Returns (html_text, final_url, status_code).
        """
        canonical_url = self.expand_and_clean_url(url)
        try:
            async with httpx.AsyncClient(follow_redirects=True, timeout=15.0, headers=HEADERS) as client:
                res = await client.get(canonical_url)
                final_url = str(res.url)
                if res.status_code == 200:
                    return res.text, final_url, res.status_code
                logger.warning(f"[GoogleFormService] HTTP GET returned status {res.status_code} for {final_url}")
                return res.text if res.text else None, final_url, res.status_code
        except Exception as e:
            logger.warning(f"[GoogleFormService] Direct HTTP fetch failed for {canonical_url}: {e}")
            return None, canonical_url, 0

    def parse_public_load_data(self, html: str) -> Optional[Any]:
        """
        Parses the FB_PUBLIC_LOAD_DATA_ variable from the Google Form HTML using json.JSONDecoder.raw_decode
        so bracket/semicolon characters inside question labels never truncate the JSON.
        """
        if not html:
            return None

        m = re.search(r"(?:var\s+)?FB_PUBLIC_LOAD_DATA_\s*=\s*", html)
        if not m:
            return None

        try:
            decoder = json.JSONDecoder()
            raw_data, _ = decoder.raw_decode(html, m.end())
            return raw_data
        except Exception as e:
            logger.error(f"[GoogleFormService] Failed to parse FB_PUBLIC_LOAD_DATA_ JSON: {e}")
            return None

    def extract_html_form_questions(self, html: str, base_url: str = "") -> Dict[str, Any]:
        """
        Extracts visible form inputs from non-Google HTML registration pages (<form>, <input>, <select>, <textarea>).
        """
        if not html:
            return {"title": "", "questions": []}

        url_low = (base_url or "").lower()
        title_m = re.search(r"<title[^>]*>(.*?)</title>", html, re.S | re.I)
        page_title = re.sub(r"\s+", " ", title_m.group(1)).strip() if title_m else ""
        if (
            "linkedin.com" in url_low
            or any(tok in url_low for tok in ("/login", "/signin", "mail-login"))
            or any(tok in page_title.lower() for tok in ("sign in", "log in", "login"))
        ):
            return {"title": "", "questions": []}

        # Map <label for="id">text</label>
        labels_by_for: Dict[str, str] = {}
        for lm in re.finditer(r'<label[^>]*for=["\']([^"\']+)["\'][^>]*>(.*?)</label>', html, re.S | re.I):
            lbl_txt = re.sub(r"<[^>]+>", " ", lm.group(2))
            lbl_txt = re.sub(r"\s+", " ", lbl_txt).strip().rstrip("*")
            if lbl_txt:
                labels_by_for[lm.group(1).strip()] = lbl_txt

        questions: List[Dict[str, Any]] = []
        seen_keys = set()

        for tag_m in re.finditer(r"<(input|select|textarea)\b([^>]*)>", html, re.I):
            tag = tag_m.group(1).lower()
            attrs = tag_m.group(2)

            type_m = re.search(r'type=["\']([^"\']+)["\']', attrs, re.I)
            input_type = (type_m.group(1).lower() if type_m else ("textarea" if tag == "textarea" else "text"))
            if input_type in {"hidden", "submit", "button", "reset", "image", "file", "password"}:
                continue

            name_m = re.search(r'name=["\']([^"\']+)["\']', attrs, re.I)
            id_m = re.search(r'id=["\']([^"\']+)["\']', attrs, re.I)
            aria_m = re.search(r'aria-label=["\']([^"\']+)["\']', attrs, re.I)
            ph_m = re.search(r'placeholder=["\']([^"\']+)["\']', attrs, re.I)
            maxlen_m = re.search(r'maxlength=["\']?(\d+)["\']?', attrs, re.I)

            field_id = id_m.group(1).strip() if id_m else ""
            field_name = name_m.group(1).strip() if name_m else ""
            if any(skip in field_name.lower() for skip in ("csrf", "token", "captcha", "search", "query", "_wp")):
                continue

            raw_label = (
                labels_by_for.get(field_id)
                or (aria_m.group(1).strip() if aria_m else "")
                or (ph_m.group(1).strip() if ph_m else "")
                or field_name.replace("_", " ").replace("-", " ").title()
            )
            raw_label = re.sub(r"\s+", " ", raw_label).strip()
            if not raw_label or len(raw_label) > 120 or raw_label.lower() in {"[object object]", "undefined", "null"}:
                continue

            dedup_key = raw_label.lower()
            if dedup_key in seen_keys:
                continue
            seen_keys.add(dedup_key)

            val_max = int(maxlen_m.group(1)) if maxlen_m else None
            questions.append({
                "id": field_id or field_name or str(len(questions) + 1),
                "label": raw_label,
                "help_text": "",
                "type": 1 if tag == "textarea" else 0,
                "entry_id": field_name or field_id or None,
                "raw_entry_id": field_name or field_id or None,
                "options": [],
                "required": "required" in attrs.lower(),
                "max_chars": extract_char_limit(raw_label, "", val_max),
            })

        return {"title": page_title, "questions": questions[:25]}

    async def extract_typeform_structure(self, url: str) -> Optional[Dict[str, Any]]:
        """
        Extracts authentic question definitions from public Typeform URLs via Typeform's public form schema API.
        Expands composite `contact_info` blocks into individual First Name, Last Name, Phone, Email fields.
        """
        m = re.search(r"typeform\.com/to/([A-Za-z0-9]+)", url or "", re.I)
        if not m:
            return None
        form_id = m.group(1)
        api_url = f"https://api.typeform.com/forms/{form_id}"
        try:
            async with httpx.AsyncClient(timeout=12.0, headers=HEADERS) as client:
                res = await client.get(api_url)
                if res.status_code != 200:
                    return None
                data = res.json()
        except Exception as e:
            logger.warning(f"[GoogleFormService] Typeform API fetch failed for {form_id}: {e}")
            return None

        title = str(data.get("title") or "Typeform Registration Form").strip()
        questions: List[Dict[str, Any]] = []
        for field in (data.get("fields") or []):
            ftype = str(field.get("type") or "").lower()
            ftitle = str(field.get("title") or "").strip()
            ref = str(field.get("ref") or field.get("id") or "")
            validations = field.get("validations") or {}
            required = bool(validations.get("required"))
            props = field.get("properties") or {}
            help_text = str(props.get("description") or "").strip()
            max_len = validations.get("max_length")

            if ftype in {"statement", "group", "welcome_screen", "thankyou_screen"}:
                continue

            if ftype == "contact_info":
                sub_fields = props.get("fields") or []
                if not sub_fields:
                    sub_fields = [
                        {"ref": f"{ref}_first_name", "title": "First Name", "validations": {"required": required}},
                        {"ref": f"{ref}_last_name", "title": "Last Name", "validations": {"required": required}},
                        {"ref": f"{ref}_phone", "title": "Phone Number", "validations": {"required": required}},
                        {"ref": f"{ref}_email", "title": "Email", "validations": {"required": required}},
                    ]
                for sf in sub_fields:
                    sf_hidden = bool(sf.get("properties", {}).get("hidden") or sf.get("hidden"))
                    if sf_hidden:
                        continue
                    sf_title = str(sf.get("title") or "").strip()
                    if not sf_title:
                        continue
                    questions.append({
                        "id": str(sf.get("id") or sf.get("ref") or len(questions) + 1),
                        "label": sf_title,
                        "help_text": "",
                        "type": 0,
                        "entry_id": str(sf.get("ref") or sf.get("id") or ""),
                        "raw_entry_id": str(sf.get("ref") or sf.get("id") or ""),
                        "options": [],
                        "required": bool((sf.get("validations") or {}).get("required", required)),
                        "max_chars": None,
                    })
                continue

            options: List[str] = []
            if ftype == "yes_no":
                options = ["Yes", "No"]
            elif props.get("choices"):
                options = [str(c.get("label") or "").strip() for c in props["choices"] if c.get("label")]

            questions.append({
                "id": str(field.get("id") or ref),
                "label": ftitle or ref,
                "help_text": help_text,
                "type": 1 if ftype == "long_text" else (3 if options else 0),
                "entry_id": ref or None,
                "raw_entry_id": ref or None,
                "options": options,
                "required": required,
                "max_chars": extract_char_limit(ftitle, help_text, max_len),
            })

        return {"title": title, "description": "", "questions": questions, "form_id": form_id}

    def extract_form_structure(self, raw_data: list) -> Dict[str, Any]:
        """
        Transforms raw FB_PUBLIC_LOAD_DATA_ into a structured list of form questions.
        """
        result = {
            "title": "Google Form",
            "description": "",
            "questions": []
        }
        if not raw_data or len(raw_data) < 2 or not isinstance(raw_data[1], list):
            return result

        meta_section = raw_data[1]
        # Title can be at index 8 or index 0
        if len(meta_section) > 8 and meta_section[8]:
            result["title"] = str(meta_section[8])
        elif len(meta_section) > 0 and meta_section[0]:
            result["title"] = str(meta_section[0])

        if len(meta_section) > 1 and meta_section[1] and isinstance(meta_section[1], str):
            result["description"] = meta_section[1]

        items_list = meta_section[1] if (len(meta_section) > 1 and isinstance(meta_section[1], list)) else []

        for item in items_list:
            if not isinstance(item, list) or len(item) < 4:
                continue

            q_id = item[0]
            label = str(item[1] or "").strip()
            help_text = str(item[2] or "").strip() if len(item) > 2 and item[2] else ""
            q_type = item[3]  # 0: short text, 1: paragraph, 2: radio, 3: dropdown, 4: checkbox, 8: section header, 9: date

            # Skip section headers (type 8) and image/media elements (type 11) with no input
            if q_type in [8, 11] and not label:
                continue

            entry_info = item[4][0] if (len(item) > 4 and item[4] and len(item[4]) > 0 and isinstance(item[4][0], list)) else []
            entry_id = entry_info[0] if (len(entry_info) > 0 and entry_info[0] is not None) else None

            # Skip questions that have no entry ID and are purely decorative/header
            if entry_id is None and q_type in [8, 11]:
                continue

            options = []
            if len(entry_info) > 1 and entry_info[1] and isinstance(entry_info[1], list):
                for opt in entry_info[1]:
                    if isinstance(opt, list) and len(opt) > 0 and opt[0]:
                        options.append(str(opt[0]).strip())

            required = bool(entry_info[2]) if len(entry_info) > 2 and entry_info[2] else False

            # Parse Google Form length validation rule (entry_info[4] = [[type, rule, [value], err_msg]])
            val_max_len = None
            if len(entry_info) > 4 and isinstance(entry_info[4], list):
                for rule in entry_info[4]:
                    if isinstance(rule, list) and len(rule) >= 3:
                        try:
                            rule_type = int(rule[0])
                            rule_code = int(rule[1])
                            rule_vals = rule[2]
                            # type 6 == length validation; code 202 == max character count
                            if rule_type == 6 and rule_code == 202 and isinstance(rule_vals, list) and rule_vals:
                                val_max_len = int(rule_vals[0])
                        except (TypeError, ValueError):
                            pass

            result["questions"].append({
                "id": str(q_id),
                "label": label,
                "help_text": help_text,
                "type": q_type,
                "entry_id": f"entry.{entry_id}" if entry_id else None,
                "raw_entry_id": str(entry_id) if entry_id else None,
                "options": options,
                "required": required,
                "max_chars": extract_char_limit(label, help_text, val_max_len),
            })

        return result

    def get_fallback_questions(self, company: str, role: str, opp_context: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
        """
        Generates only the likely required registration fields for this specific link/notice
        when live scraping is blocked by Google Login (401) or external SPA portals.
        """
        ctx = opp_context or {}
        raw_jd = (ctx.get("job_description") or ctx.get("raw_jd") or "").lower()
        source_email = (ctx.get("source_email") or "").lower()
        target_url = (ctx.get("application_url") or ctx.get("google_form_url") or "").lower()
        role_low = (role or "").lower()

        is_campus_drive = any(
            k in raw_jd or k in source_email or k in target_url
            for k in ["campus", "galgotias", "gcet", "cpdd", "superset", "t&p", "placement", "batch 202", "b.tech"]
        )

        # Direct social / meeting links ask no form fields
        if any(d in target_url for d in ["chat.whatsapp.com", "teams.microsoft.com", "zoom.us", "meet.google.com"]):
            return []

        fields = [
            {"label": "Full Name", "entry_id": "entry.name", "type": 0, "required": True, "options": []},
            {"label": "Email Address", "entry_id": "entry.email", "type": 0, "required": True, "options": []},
            {"label": "Contact / WhatsApp Number", "entry_id": "entry.phone", "type": 0, "required": True, "options": []},
        ]

        if is_campus_drive:
            fields.extend([
                {"label": "College / University Name", "entry_id": "entry.college", "type": 0, "required": True, "options": []},
                {"label": "University Roll Number / Student ID", "entry_id": "entry.roll_no", "type": 0, "required": True, "options": []},
                {"label": "Degree / Course", "entry_id": "entry.degree", "type": 2, "required": True, "options": ["B.Tech", "M.Tech", "BCA", "MCA", "B.Sc", "Other"]},
                {"label": "Branch / Stream", "entry_id": "entry.branch", "type": 0, "required": True, "options": []},
                {"label": "Passing Out Batch / Graduation Year", "entry_id": "entry.batch", "type": 2, "required": True, "options": ["2025", "2026", "2027", "2028"]},
            ])

        if any(k in raw_jd for k in ["cgpa", "gpa", "aggregate", "superset", "60%", "65%", "70%"]) or "superset" in target_url:
            fields.append({"label": "Current Cumulative CGPA / Percentage", "entry_id": "entry.cgpa", "type": 0, "required": True, "options": []})

        if any(k in raw_jd for k in ["10th", "tenth", "ssc", "all through", "60%", "academic criteria"]):
            fields.append({"label": "10th Percentage / Score", "entry_id": "entry.tenth", "type": 0, "required": True, "options": []})

        if any(k in raw_jd for k in ["12th", "twelfth", "hsc", "intermediate", "all through", "60%", "academic criteria"]):
            fields.append({"label": "12th Percentage / Score", "entry_id": "entry.twelfth", "type": 0, "required": True, "options": []})

        if any(k in raw_jd for k in ["backlog", "arrear", "active backlog"]):
            fields.append({"label": "Active Backlogs", "entry_id": "entry.backlogs", "type": 2, "required": True, "options": ["0 (None)", "1", "2", "3+"]})

        if any(k in raw_jd or k in role_low for k in ["software", "engineer", "developer", "ai", "ml", "data", "intern", "linkedin", "github", "portfolio", "full stack"]):
            fields.extend([
                {"label": "LinkedIn Profile URL", "entry_id": "entry.linkedin", "type": 0, "required": False, "options": []},
                {"label": "GitHub Profile / Portfolio Link", "entry_id": "entry.github", "type": 0, "required": False, "options": []},
            ])

        if any(k in raw_jd for k in ["conference", "nptel", "workshop"]):
            fields.append({"label": "NPTEL / Online Course Registration ID", "entry_id": "entry.nptel_id", "type": 0, "required": False, "options": []})

        if any(k in raw_jd for k in ["relocat", "on-site", "bengaluru", "bangalore", "pune", "hyderabad", "noida", "gurgaon"]):
            fields.append({"label": "Willing to Relocate", "entry_id": "entry.relocate", "type": 2, "required": True, "options": ["Yes", "No"]})

        return fields

    def map_questions_to_ground_truth(
        self,
        questions: List[Dict[str, Any]],
        career_profile: Dict[str, Any],
        user_doc: Dict[str, Any],
        resume_doc: Optional[Dict[str, Any]] = None,
        role: str = "",
    ) -> List[Dict[str, Any]]:
        """
        Maps extracted Google Form / Typeform / HTML form questions to verified candidate Career Ground Truth.
        Leaves unknown / missing fields EMPTY ('') so the user can fill them manually. Zero hallucination.
        """
        edus = career_profile.get("education", [])
        edu_ug = next((e for e in edus if any(k in str(e.get("degree", "")).lower() for k in ["undergrad", "b.tech", "b.e", "bachelor", "ug", "bca", "mca"])), edus[0] if edus else {})
        edu_10 = next((e for e in edus if "10" in str(e.get("degree", ""))), None)
        edu_12 = next((e for e in edus if "12" in str(e.get("degree", ""))), None)

        raw_full = (career_profile.get("full_name") or user_doc.get("full_name") or "").strip()
        first_name, last_name, full_name = split_full_name(
            full_name=raw_full,
            first_name=career_profile.get("first_name"),
            last_name=career_profile.get("last_name"),
        )
        email = (user_doc.get("email") or career_profile.get("email") or "").strip()
        college_email = (career_profile.get("college_email") or "").strip()
        phone = (career_profile.get("phone") or "").strip()
        roll_no = (career_profile.get("roll_number") or edu_ug.get("roll_number") or "").strip()
        college = (edu_ug.get("institution") or edu_ug.get("board_or_university") or "").strip()
        degree = (edu_ug.get("degree_name") or edu_ug.get("degree") or "").strip()
        branch = (edu_ug.get("major") or "").strip()
        batch = str(edu_ug.get("graduation_year") or edu_ug.get("end_year") or "").strip()
        cgpa = str(edu_ug.get("cgpa")) if edu_ug.get("cgpa") is not None else ""
        tenth_raw = (edu_10.get("percentage") or edu_10.get("score_percentage") if edu_10 else None) or career_profile.get("tenth_percentage")
        tenth = str(tenth_raw) if tenth_raw is not None else ""
        twelfth_raw = (edu_12.get("percentage") or edu_12.get("score_percentage") if edu_12 else None) or career_profile.get("twelfth_percentage")
        twelfth = str(twelfth_raw) if twelfth_raw is not None else ""
        backlogs_raw = edu_ug.get("active_backlogs")
        backlogs = str(backlogs_raw) if backlogs_raw is not None else ""
        linkedin = (career_profile.get("linkedin_url") or "").strip()
        github = (career_profile.get("github_url") or "").strip()
        portfolio = (career_profile.get("portfolio_url") or "").strip()
        city = (career_profile.get("city") or "").strip()
        state = (career_profile.get("state") or "").strip()
        consent_yes = bool(career_profile.get("consent_enabled", False))
        skills_list = [s.get("name") if isinstance(s, dict) else str(s) for s in (career_profile.get("skills") or []) if s]
        skills_str = ", ".join(s for s in skills_list[:6] if s)
        referral_name = (career_profile.get("referral_name") or "").strip()
        referral_code = (career_profile.get("referral_code") or "").strip()
        preferred_lang = (career_profile.get("preferred_language") or "").strip()
        lang_list = [l.get("name") if isinstance(l, dict) else str(l) for l in (career_profile.get("languages") or []) if (l.get("name") if isinstance(l, dict) else l)]
        lang_candidates = [x for x in [preferred_lang, *lang_list] if x]

        mapped_fields = []

        for q in questions:
            label = q.get("label", "").strip()
            help_text = q.get("help_text", "").strip()
            label_lower = label.lower()
            options = q.get("options", [])
            q_type = q.get("type", 0)
            entry_id = q.get("entry_id")
            max_chars = extract_char_limit(label, help_text, q.get("max_chars"))

            val = ""
            confidence = 0.98
            field_source = "career_ground_truth"

            # Matching logic based strictly on question prompt (never fabricate missing values)
            if any(k in label_lower for k in ["promo code", "referral code", "refferal code"]):
                val = referral_code or referral_name
                confidence = 0.95 if val else 0.0
            elif any(k in label_lower for k in ["referral", "refferal"]):
                val = referral_name or referral_code
                confidence = 0.95 if val else 0.0
            elif any(k in label_lower for k in ["class representative", "cr (class", "hod", "tpo name"]):
                val = ""
                confidence = 0.0
            elif any(k in label_lower for k in ["first name", "firstname", "first_name", "given name", "fname"]):
                val = first_name
                confidence = 0.99 if val else 0.0
            elif any(k in label_lower for k in ["last name", "lastname", "last_name", "surname", "family name", "lname"]):
                val = last_name
                confidence = 0.99 if val else 0.0
            elif any(k in label_lower for k in ["whatsapp", "whats app", "wa number", "wa no"]):
                # Contact number is used wherever WhatsApp number is asked
                val = phone
                confidence = 0.98 if val else 0.0
            elif any(k in label_lower for k in ["mobile", "phone", "contact"]):
                val = phone
                confidence = 0.98 if val else 0.0
            elif any(k in label_lower for k in ["full name", "applicant name", "candidate name", "your name", "enter name", "legal name"]) or label_lower in {"name", "name *"}:
                val = full_name
                confidence = 0.99 if val else 0.0
            elif any(k in label_lower for k in [
                "college mail", "college e-mail", "college email", "student college",
                "official mail", "official email", "university mail", "university email",
                "institute mail", "institute email", "institutional email", "edu email", "edu mail"
            ]):
                # Strictly use college_email; leave empty if not added so user can enter it manually
                val = college_email
                confidence = 0.99 if val else 0.0
            elif any(k in label_lower for k in ["mail", "email", "e-mail"]):
                val = email
                confidence = 0.99 if val else 0.0
            elif any(k in label_lower for k in ["roll", "reg no", "registration no", "prn", "usn", "student id", "enrollment"]):
                val = roll_no
                confidence = 0.98 if val else 0.0
            elif any(k in label_lower for k in [
                "consent", "have you read", "read the desciption", "read the description",
                "do you agree", "i agree", "acknowledge", "declaration", "terms and conditions",
                "confirm that", "permission to share"
            ]):
                targets = ["Yes", "YES", "I agree", "Agree", "I have read"] if consent_yes else ["No", "NO", "Disagree"]
                val = self._match_option(options, targets, allow_default=False) or ("Yes" if consent_yes else "No")
                confidence = 0.96
            elif any(k in label_lower for k in ["current status", "employment status"]):
                is_fresher_or_student = not career_profile.get("experience")
                targets = ["Student", "College / University Student", "Final-Year Student"] if is_fresher_or_student else ["Working Professional", "Employed"]
                val = self._match_option(options, targets, allow_default=False) or (targets[0] if not options else "")
                confidence = 0.92 if val else 0.0
            elif any(k in label_lower for k in ["academic year", "year of study"]):
                yr_val = batch
                targets = ["College Student - 4th Year", "4th Year", "Final Year"] if yr_val in {"2026", "2027"} else ["3rd Year", "2nd Year", "4th Year"]
                val = self._match_option(options, targets, allow_default=False) or ""
                confidence = 0.90 if val else 0.0
            elif any(k in label_lower for k in ["college", "university", "institute", "organisation", "organization"]):
                val = (self._match_option(options, [college], allow_default=False) if options and college else college)
                confidence = 0.98 if val else 0.0
            elif any(k in label_lower for k in ["degree", "course", "qualification"]):
                val = (self._match_option(options, [degree, "B.Tech", "B.Tech / B.E."], allow_default=False) if options and degree else degree)
                confidence = 0.98 if val else 0.0
            elif any(k in label_lower for k in ["branch", "department", "stream", "major", "specialization"]):
                val = (self._match_option(options, [branch], allow_default=False) if options and branch else branch)
                confidence = 0.96 if val else 0.0
            elif any(k in label_lower for k in ["batch", "passing year", "graduation year", "year of passing"]):
                val = (self._match_option(options, [batch, f"Batch of {batch}"], allow_default=False) if options and batch else batch)
                confidence = 0.98 if val else 0.0
            elif any(k in label_lower for k in ["cgpa", "gpa"]):
                val = cgpa
                confidence = 0.98 if val else 0.0
            elif any(k in label_lower for k in ["10th", "tenth", "ssc"]):
                val = (f"{tenth}%" if tenth and "%" not in tenth else tenth)
                confidence = 0.98 if val else 0.0
            elif any(k in label_lower for k in ["12th", "twelfth", "hsc", "intermediate"]):
                val = (f"{twelfth}%" if twelfth and "%" not in twelfth else twelfth)
                confidence = 0.98 if val else 0.0
            elif any(k in label_lower for k in ["backlog", "arrear"]):
                if backlogs != "":
                    targets = ["0 (None)", "0", "None", "No"] if backlogs == "0" else [backlogs]
                    val = self._match_option(options, targets, allow_default=False) or backlogs
                    confidence = 0.95
                else:
                    val = ""
                    confidence = 0.0
            elif any(k in label_lower for k in ["state", "province"]):
                val = (self._match_option(options, [state], allow_default=False) if options and state else state)
                confidence = 0.96 if val else 0.0
            elif any(k in label_lower for k in ["city", "location"]):
                val = (self._match_option(options, [city], allow_default=False) if options and city else city)
                confidence = 0.96 if val else 0.0
            elif any(k in label_lower for k in [
                "preferred domain", "preffered domain", "domain/ program", "domain/program",
                "domain / program", "career domain", "domain are you interested",
                "interested domain", "internship domain", "technical area",
                "preferred program", "preffered program", "preferred track"
            ]) or label_lower in {"domain", "program"}:
                inferred_dom = infer_preferred_domain(options, resume_doc, career_profile, role)
                val = inferred_dom
                field_source = "resume_inferred" if val else "empty_manual"
                confidence = 0.92 if val else 0.0
            elif is_descriptive_reason_question(label, q_type):
                # Marked for async AI enrichment in inspect_and_prefill_form
                val = ""
                field_source = "pending_ai"
                confidence = 0.90
            elif any(k in label_lower for k in ["language", "preferred language", "preffered language"]):
                val = self._match_option(options, lang_candidates, allow_default=False) if (options and lang_candidates) else (lang_candidates[0] if lang_candidates else "")
                confidence = 0.92 if val else 0.0
            elif any(k in label_lower for k in ["linkedin"]):
                val = linkedin
                confidence = 0.98 if val else 0.0
            elif any(k in label_lower for k in ["github", "git"]):
                val = github
                confidence = 0.98 if val else 0.0
            elif any(k in label_lower for k in ["portfolio", "website"]):
                val = portfolio or github
                confidence = 0.95 if val else 0.0
            elif any(k in label_lower for k in ["skills", "technologies"]):
                val = (self._match_option(options, skills_list[:5], allow_default=False) or "") if (options and skills_list) else skills_str
                confidence = 0.92 if val else 0.0
            elif any(k in label_lower for k in ["relocate", "relocation"]):
                will_rel = (career_profile.get("preferences") or {}).get("will_relocate")
                if will_rel is True:
                    val = self._match_option(options, ["Yes", "Flexible"], allow_default=False) or "Yes"
                elif will_rel is False:
                    val = self._match_option(options, ["No"], allow_default=False) or "No"
                else:
                    val = ""
                confidence = 0.95 if val else 0.0
            elif any(k in label_lower for k in ["gender", "sex"]):
                gender = (career_profile.get("gender") or (career_profile.get("eeo_disclosures") or {}).get("gender") or "").strip()
                val = (self._match_option(options, [gender], allow_default=False) if options and gender else gender)
                confidence = 0.96 if val else 0.0
            elif any(k in label_lower for k in ["gap", "break"]):
                has_gap = (career_profile.get("gap_year") or {}).get("has_gap")
                if has_gap is True:
                    val = self._match_option(options, ["Yes"], allow_default=False) or "Yes"
                elif has_gap is False:
                    val = self._match_option(options, ["No", "None", "0"], allow_default=False) or "No"
                else:
                    val = ""
                confidence = 0.92 if val else 0.0
            else:
                val = ""
                confidence = 0.0
                field_source = "empty_manual"

            if not val and field_source != "pending_ai":
                field_source = "empty_manual"

            mapped_fields.append({
                "field_name": re.sub(r"[^a-z0-9]+", "_", label_lower).strip("_")[:40] or "field",
                "field_label": label,
                "help_text": help_text,
                "field_type": "select" if options else ("textarea" if q_type == 1 else "text"),
                "entry_id": entry_id,
                "value": val,
                "max_chars": max_chars,
                "confidence": confidence,
                "confidence_level": "HIGH" if confidence >= 0.85 else ("MEDIUM" if confidence >= 0.50 else "LOW"),
                "source": field_source,
                "required": q.get("required", False),
                "options": options,
                "is_approved_by_user": bool(val),
                "user_edited_value": None
            })

        return mapped_fields

    def _match_option(self, available_options: List[str], targets: List[str], allow_default: bool = False) -> Optional[str]:
        """
        Finds the closest option matching any target string.
        When allow_default is False (default), returns None if nothing matches so we never invent a dropdown choice.
        """
        if not available_options or not targets:
            return None

        clean_targets = [str(t).strip() for t in targets if t and str(t).strip()]
        if not clean_targets:
            return None

        # 1. Exact match
        for t in clean_targets:
            tl = t.lower()
            for opt in available_options:
                if tl == opt.strip().lower():
                    return opt

        # 2. Substring match
        for t in clean_targets:
            tl = t.lower()
            for opt in available_options:
                ol = opt.strip().lower()
                if tl in ol or (len(ol) >= 3 and ol in tl):
                    return opt

        return available_options[0] if (allow_default and available_options) else None

    def construct_prefilled_url(self, base_url: str, mapped_fields: List[Dict[str, Any]]) -> str:
        """
        Constructs the prefilled Google Form URL (`usp=pp_url&entry.XXX=value`) ONLY when the target URL
        is an actual Google Form with numeric `entry.<digits>` IDs; otherwise returns the clean original URL untouched.
        """
        clean_url = self.expand_and_clean_url(base_url)
        if not clean_url:
            return ""
        is_google_form = ("docs.google.com/forms" in clean_url) or ("forms.gle/" in clean_url)
        if not is_google_form:
            return clean_url

        if "?" in clean_url:
            clean_url = clean_url.split("?")[0]

        params = [("usp", "pp_url")]
        numeric_entries = 0

        for f in mapped_fields:
            val = f.get("value")
            entry_id = f.get("entry_id")
            if val and entry_id and re.match(r"^entry\.\d+$", str(entry_id)):
                params.append((entry_id, str(val)))
                numeric_entries += 1

        if numeric_entries == 0:
            return clean_url

        query_string = urllib.parse.urlencode(params)
        return f"{clean_url}?{query_string}"

    async def inspect_and_prefill_form(
        self,
        form_url: str,
        company: str,
        role: str,
        career_profile: Dict[str, Any],
        user_doc: Dict[str, Any],
        resume_doc: Optional[Dict[str, Any]] = None,
        opp_context: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """
        Master method:
        1. Opens the registration URL / Google Form link
        2. Inspects and extracts the authentic questions actually asked on THAT link
        3. Maps each question to the candidate's Career Profile Ground Truth
        4. Generates the pre-filled Google Form URL when supported
        """
        logger.info(f"[GoogleFormService] Inspecting form URL for {company}: {form_url}")
        html, final_url, status_code = await self.fetch_form_html(form_url)
        final_low = (final_url or form_url or "").lower()
        parsed_data = self.parse_public_load_data(html) if html else None

        form_source = "external_portal"
        questions: List[Dict[str, Any]] = []
        form_title = f"{company} Registration Form"

        if parsed_data:
            structure = self.extract_form_structure(parsed_data)
            questions = structure.get("questions", [])
            form_title = structure.get("title") or f"{company} Registration Form"
            form_source = "live_google_form"
            logger.info(f"[GoogleFormService] Extracted {len(questions)} live fields from Google Form '{form_title}'")
        elif html and any(sig in html.lower() for sig in ["no longer accepting responses", "this form is closed"]):
            form_source = "form_closed"
            form_title = f"{company} Form (Closed)"
            questions = []
        elif status_code in (401, 403) or "accounts.google.com" in final_low:
            form_source = "auth_restricted"
            logger.info(f"[GoogleFormService] Google Form requires login (status={status_code}). Using tailored notice fields.")
            questions = self.get_fallback_questions(company, role, opp_context)
        elif any(d in final_low for d in ["chat.whatsapp.com", "teams.microsoft.com", "zoom.us", "meet.google.com"]):
            form_source = "external_link"
            form_title = f"{company} Link"
            questions = []
        elif "typeform.com/to/" in final_low:
            tf_struct = await self.extract_typeform_structure(final_url or form_url)
            if tf_struct and tf_struct.get("questions"):
                questions = tf_struct["questions"]
                form_title = tf_struct.get("title") or f"{company} Registration Form"
                form_source = "live_typeform"
                logger.info(f"[GoogleFormService] Extracted {len(questions)} live Typeform fields from '{form_title}'")
            else:
                form_source = "external_portal"
                questions = self.get_fallback_questions(company, role, opp_context)
        else:
            html_struct = self.extract_html_form_questions(html or "", final_url)
            if html_struct.get("questions"):
                questions = html_struct["questions"]
                form_title = html_struct.get("title") or f"{company} Registration Form"
                form_source = "live_html_form"
                logger.info(f"[GoogleFormService] Extracted {len(questions)} live HTML form fields from '{final_url}'")
            else:
                form_source = "external_portal"
                questions = self.get_fallback_questions(company, role, opp_context)

        mapped_fields = self.map_questions_to_ground_truth(questions, career_profile, user_doc, resume_doc, role=role)

        # Generate AI answers for open-ended / descriptive questions (e.g. 'Reason For Registering')
        for field in mapped_fields:
            if field.get("source") == "pending_ai":
                ai_answer, ai_src = await generate_form_answer(
                    question_label=field.get("field_label", ""),
                    company=company,
                    role=role,
                    career_profile=career_profile,
                    resume_doc=resume_doc,
                    max_chars=field.get("max_chars"),
                    help_text=field.get("help_text", ""),
                )
                field["value"] = ai_answer
                field["source"] = ai_src
                field["confidence"] = 0.92 if ai_src == "ai_generated" else 0.85
                field["confidence_level"] = "HIGH"
                field["is_approved_by_user"] = bool(ai_answer)

        prefilled_url = self.construct_prefilled_url(final_url or form_url, mapped_fields)

        return {
            "form_title": form_title,
            "form_source": form_source,
            "raw_url": form_url,
            "final_url": final_url or form_url,
            "prefilled_url": prefilled_url,
            "questions_count": len(mapped_fields),
            "form_fields": mapped_fields
        }


google_form_service = GoogleFormService()
