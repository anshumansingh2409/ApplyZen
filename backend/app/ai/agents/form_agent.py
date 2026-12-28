"""
ApplyZen Form Understanding & Field Mapping Agent
Converts detected job portal DOM inputs into structured field representations,
annotated with source groundings and confidence scores.
"""
from typing import Dict, Any, List
from app.core.constants import ConfidenceLevel
from app.services.form_ai_helper import split_full_name, infer_preferred_domain


class FormAgent:
    version: str = "v1.2"

    async def inspect_and_auto_fill(
        self,
        form_url: str,
        company: str,
        role: str,
        career_profile: Dict[str, Any],
        user: Dict[str, Any],
        selected_resume: Any = None,
        opp_context: Any = None
    ) -> Dict[str, Any]:
        """
        Orchestrates opening the Google Form, inspecting requested questions,
        grounding with candidate's Career Ground Truth, and generating the prefilled URL.
        """
        from app.services.google_form_service import google_form_service
        return await google_form_service.inspect_and_prefill_form(
            form_url=form_url,
            company=company,
            role=role,
            career_profile=career_profile,
            user_doc=user,
            resume_doc=selected_resume,
            opp_context=opp_context
        )

    async def map_form_fields(
        self,
        detected_inputs: List[Dict[str, Any]],
        career_profile: Dict[str, Any],
        user: Dict[str, Any],
        selected_resume: Dict[str, Any]
    ) -> List[Dict[str, Any]]:
        """
        Maps standard detected form fields to verified career profile values with zero hallucination.
        """
        mapped_fields = []
        edus = career_profile.get("education", [])
        edu = edus[0] if edus else {}
        edu_10 = next((e for e in edus if "10" in str(e.get("degree", ""))), None)
        edu_12 = next((e for e in edus if "12" in str(e.get("degree", ""))), None)
        edu_ug = next((e for e in edus if any(k in str(e.get("degree", "")).lower() for k in ["undergrad", "b.", "ug", "bachelor"])), edu)
        edu_pg = next((e for e in edus if any(k in str(e.get("degree", "")).lower() for k in ["postgrad", "m.", "pg", "master"])), None)
        gap_info = career_profile.get("gap_year", {})
        prefs = career_profile.get("preferences", {})
        first_name, last_name, full_name = split_full_name(
            full_name=career_profile.get("full_name") or user.get("full_name"),
            first_name=career_profile.get("first_name"),
            last_name=career_profile.get("last_name"),
        )

        for field in detected_inputs:
            name = field.get("name", "").lower()
            label = field.get("label", field.get("name", "Field")).lower()
            combined_key = f"{name} {label}"
            field_type = field.get("type", "text")

            val = None
            source = "career_profile"
            confidence = 0.98
            is_sensitive = False

            if any(k in combined_key for k in ["first_name", "firstname", "first name", "given_name", "fname"]):
                val = first_name
                source = "career_profile"
                confidence = 0.99 if val else 0.0
            elif any(k in combined_key for k in ["last_name", "lastname", "last name", "surname", "family_name", "lname"]):
                val = last_name
                source = "career_profile"
                confidence = 0.99 if val else 0.0
            elif any(k in combined_key for k in ["name", "fullname", "applicant_name"]) and not any(k in combined_key for k in ["school", "college", "company"]):
                val = full_name
                source = "career_profile"
                confidence = 1.0 if val else 0.0
            elif any(k in combined_key for k in ["college mail", "college e-mail", "college email", "official mail", "university mail", "institute mail"]):
                val = career_profile.get("college_email") or ""
                source = "career_profile"
                confidence = 0.99 if val else 0.0
            elif any(k in combined_key for k in ["email", "mail"]):
                val = user.get("email") or career_profile.get("email") or ""
                source = "career_profile"
                confidence = 1.0 if val else 0.0
            elif any(k in combined_key for k in ["whatsapp", "whats app", "phone", "mobile", "contact"]):
                val = career_profile.get("phone") or ""
                source = "career_profile"
                confidence = 0.95 if val else 0.0
            elif any(k in combined_key for k in ["consent", "agree", "declaration", "have you read"]):
                val = "Yes" if career_profile.get("consent_enabled") else "No"
                source = "career_profile"
                confidence = 0.96
            elif any(k in combined_key for k in ["preferred domain", "preffered domain", "preferred_domain", "domain/program", "domain"]):
                val = infer_preferred_domain(field.get("options") or [], selected_resume, career_profile)
                source = "resume" if val else "career_profile"
                confidence = 0.90 if val else 0.0
            # 10th Grade / School Ground Truth
            elif any(k in combined_key for k in ["10th", "tenth", "ssc", "matric"]):
                if any(k in combined_key for k in ["school", "institute", "board"]):
                    val = (edu_10.get("institution") or edu_10.get("board_or_university") or "") if edu_10 else ""
                elif any(k in combined_key for k in ["percent", "marks", "score"]):
                    raw_score = (edu_10.get("percentage") if edu_10.get("percentage") is not None else edu_10.get("cgpa")) if edu_10 else None
                    val = str(raw_score) if raw_score is not None else ""
                elif any(k in combined_key for k in ["year", "pass"]):
                    raw_yr = (edu_10.get("end_year") or edu_10.get("graduation_year")) if edu_10 else None
                    val = str(raw_yr) if raw_yr is not None else ""
                else:
                    val = (edu_10.get("institution") or "") if edu_10 else ""
                source = "career_profile"
                confidence = 0.99 if val else 0.0
            # 12th Grade / School Ground Truth
            elif any(k in combined_key for k in ["12th", "twelfth", "hsc", "intermediate"]):
                if any(k in combined_key for k in ["school", "institute", "college", "board"]):
                    val = (edu_12.get("institution") or edu_12.get("board_or_university") or "") if edu_12 else ""
                elif any(k in combined_key for k in ["percent", "marks", "score"]):
                    raw_score = (edu_12.get("percentage") if edu_12.get("percentage") is not None else edu_12.get("cgpa")) if edu_12 else None
                    val = str(raw_score) if raw_score is not None else ""
                elif any(k in combined_key for k in ["year", "pass"]):
                    raw_yr = (edu_12.get("end_year") or edu_12.get("graduation_year")) if edu_12 else None
                    val = str(raw_yr) if raw_yr is not None else ""
                else:
                    val = (edu_12.get("institution") or "") if edu_12 else ""
                source = "career_profile"
                confidence = 0.99 if val else 0.0
            # Gap Year Ground Truth
            elif any(k in combined_key for k in ["gap", "break"]):
                if any(k in combined_key for k in ["reason", "cause", "explain"]):
                    val = gap_info.get("reason") or ""
                elif any(k in combined_key for k in ["year", "month", "number", "duration"]):
                    raw_gap = gap_info.get("gap_years")
                    val = str(raw_gap) if raw_gap is not None else ""
                else:
                    val = "Yes" if gap_info.get("has_gap") else "No"
                source = "career_profile"
                confidence = 0.98 if val else 0.0
            # College / University Ground Truth
            elif any(k in combined_key for k in ["college", "university", "institution", "school"]):
                target_edu = edu_ug or edu
                val = target_edu.get("institution") or ""
                source = "career_profile"
                confidence = 0.99 if val else 0.0
            elif any(k in combined_key for k in ["degree", "qualification"]):
                target_edu = edu_ug or edu
                val = target_edu.get("degree_name") or target_edu.get("degree") or ""
                source = "career_profile"
                confidence = 0.99 if val else 0.0
            elif any(k in combined_key for k in ["major", "branch", "stream", "field_of_study"]):
                target_edu = edu_ug or edu
                val = target_edu.get("major") or ""
                source = "career_profile"
                confidence = 0.99 if val else 0.0
            elif any(k in combined_key for k in ["grad", "graduation_year", "passing_year", "batch"]):
                target_edu = edu_ug or edu
                raw_yr = target_edu.get("end_year") or target_edu.get("graduation_year")
                val = str(raw_yr) if raw_yr is not None else ""
                source = "career_profile"
                confidence = 0.99 if val else 0.0
            elif any(k in combined_key for k in ["cgpa", "gpa"]):
                target_edu = edu_ug or edu
                raw_cgpa = target_edu.get("cgpa")
                val = str(raw_cgpa) if raw_cgpa is not None else ""
                source = "career_profile"
                confidence = 0.99 if val else 0.0
            elif any(k in combined_key for k in ["percentage"]):
                target_edu = edu_ug or edu
                if target_edu.get("percentage") is not None:
                    val = str(target_edu.get("percentage"))
                elif target_edu.get("cgpa") is not None:
                    val = str(round(float(target_edu.get("cgpa")) * 9.5, 1))
                else:
                    val = ""
                source = "career_profile"
                confidence = 0.99 if val else 0.0
            elif any(k in combined_key for k in ["first_name", "firstname", "given_name"]):
                val = career_profile.get("first_name") or (user.get("full_name", "").split()[0] if user.get("full_name") else "")
                source = "career_profile"
                confidence = 0.99 if val else 0.0
            elif any(k in combined_key for k in ["last_name", "lastname", "surname", "family_name"]):
                val = career_profile.get("last_name") or (" ".join(user.get("full_name", "").split()[1:]) if user.get("full_name") and len(user.get("full_name", "").split()) > 1 else "")
                source = "career_profile"
                confidence = 0.99 if val else 0.0
            elif any(k in combined_key for k in ["street", "address_line", "address1", "residential"]):
                val = career_profile.get("street_address") or ""
                source = "career_profile"
                confidence = 0.98 if val else 0.0
            elif any(k in combined_key for k in ["city", "town"]):
                val = career_profile.get("city") or ""
                source = "career_profile"
                confidence = 0.98 if val else 0.0
            elif any(k in combined_key for k in ["state", "province", "region"]):
                val = career_profile.get("state") or ""
                source = "career_profile"
                confidence = 0.98 if val else 0.0
            elif any(k in combined_key for k in ["postal", "zip", "pincode", "pin_code"]):
                val = career_profile.get("postal_code") or ""
                source = "career_profile"
                confidence = 0.99 if val else 0.0
            elif any(k in combined_key for k in ["country", "nation"]):
                val = career_profile.get("country") or ""
                source = "career_profile"
                confidence = 0.99 if val else 0.0
            elif any(k in combined_key for k in ["dob", "birth", "date_of_birth"]):
                val = career_profile.get("dob") or ""
                source = "career_profile"
                confidence = 0.98 if val else 0.0
            elif any(k in combined_key for k in ["gender", "sex"]):
                val = career_profile.get("gender") or (career_profile.get("eeo_disclosures") or {}).get("gender") or ""
                source = "career_profile"
                confidence = 0.95 if val else 0.0
            elif any(k in combined_key for k in ["notice", "notice_period", "availability"]):
                work_auth = career_profile.get("work_authorization") or {}
                np_days = work_auth.get("notice_period_days")
                val = f"{np_days} days" if np_days is not None else ""
                source = "career_profile"
                confidence = 0.95 if val else 0.0
            elif any(k in combined_key for k in ["backlog", "arrear"]):
                target_edu = edu_ug or edu
                raw_bl = target_edu.get("active_backlogs")
                val = str(raw_bl) if raw_bl is not None else ""
                source = "career_profile"
                confidence = 0.99 if val else 0.0
            elif any(k in combined_key for k in ["leetcode", "coding_profile", "hackerrank"]):
                val = career_profile.get("leetcode_url") or ""
                source = "career_profile"
                confidence = 0.95 if val else 0.0
            elif any(k in combined_key for k in ["portfolio", "website", "personal_url"]):
                val = career_profile.get("portfolio_url") or ""
                source = "career_profile"
                confidence = 0.95 if val else 0.0
            elif any(k in name for k in ["linkedin"]):
                val = career_profile.get("linkedin_url") or ""
                source = "career_profile"
                confidence = 0.95 if val else 0.0
            elif any(k in name for k in ["github"]):
                val = career_profile.get("github_url") or ""
                source = "career_profile"
                confidence = 0.95 if val else 0.0
            elif any(k in name for k in ["resume", "cv", "attachment"]):
                val = selected_resume.get("file_name", "Resume_Latest.pdf")
                field_type = "file"
                source = "resume"
                confidence = 1.0
            elif any(k in name for k in ["salary", "ctc", "compensation"]):
                work_auth = career_profile.get("work_authorization") or {}
                expected = work_auth.get("expected_ctc") or (f"${prefs.get('minimum_expected_salary'):,.0f}" if prefs.get("minimum_expected_salary") else "")
                val = expected
                source = "career_profile"
                is_sensitive = True
                confidence = 0.85 if val else 0.0
            elif any(k in name for k in ["work_auth", "visa", "sponsorship"]):
                work_auth = career_profile.get("work_authorization") or {}
                if "sponsor" in combined_key:
                    val = "Yes" if work_auth.get("requires_sponsorship", False) else "No"
                else:
                    val = work_auth.get("visa_status") or prefs.get("work_authorization") or ""
                source = "career_profile"
                is_sensitive = True
                confidence = 0.90 if val else 0.0
            elif any(k in name for k in ["relocate", "relocation"]):
                will_rel = prefs.get("will_relocate")
                val = "Yes" if will_rel is True else ("No" if will_rel is False else "")
                source = "career_profile"
                confidence = 0.95 if val else 0.0
            else:
                # Default generic text
                val = ""
                source = "inferred"
                confidence = 0.60

            conf_level = ConfidenceLevel.HIGH if confidence >= 0.85 else (ConfidenceLevel.MEDIUM if confidence >= 0.60 else ConfidenceLevel.LOW)

            mapped_fields.append({
                "field_name": name,
                "field_label": label,
                "field_type": field_type,
                "value": val,
                "confidence": confidence,
                "confidence_level": conf_level.value,
                "source": source,
                "is_sensitive": is_sensitive,
                "is_approved_by_user": not is_sensitive,
                "user_edited_value": None
            })

        return mapped_fields


form_agent = FormAgent()
