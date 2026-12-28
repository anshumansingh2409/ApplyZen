"""
ApplyZen Career Profile & Knowledge Base Schemas
Ground truth for Zero-Hallucination AI decision making.
"""
from typing import List, Optional, Dict
from pydantic import BaseModel, Field
from app.core.constants import ApplicationMode, FieldPolicy


class Education(BaseModel):
    institution: str = ""
    degree: str  # "10th", "12th", "Diploma", "Undergraduate", "Postgraduate", "PhD"
    degree_name: Optional[str] = None
    board_or_university: Optional[str] = None
    major: Optional[str] = ""
    stream: Optional[str] = None
    medium: Optional[str] = None
    roll_number: Optional[str] = None
    status: Optional[str] = None  # "Pursuing", "Completed"
    thesis_title: Optional[str] = None
    notes: Optional[str] = None
    start_month: Optional[str] = None
    start_year: Optional[int] = None
    end_month: Optional[str] = None
    end_year: Optional[int] = None
    graduation_year: Optional[int] = None
    score_type: Optional[str] = None  # "percentage" or "cgpa"
    percentage: Optional[float] = None
    cgpa: Optional[float] = None
    active_backlogs: Optional[int] = None
    total_backlogs: Optional[int] = None


class GapYearInfo(BaseModel):
    has_gap: bool = False
    gap_years: Optional[float] = 0
    reason: Optional[str] = ""


class SkillItem(BaseModel):
    name: str
    category: str = "Technical"  # "Technical", "Soft Skill", "Tool", "Language"
    level: str = "Intermediate"  # "Beginner", "Intermediate", "Advanced", "Expert"


class LanguageItem(BaseModel):
    name: str = ""
    proficiency: str = ""  # "Native", "Fluent", "Professional", "Intermediate", "Basic"


class ProjectItem(BaseModel):
    title: str
    description: str
    technologies: List[str] = []
    github_url: Optional[str] = None
    live_url: Optional[str] = None


class ExperienceItem(BaseModel):
    company: str
    role: str
    employment_type: str = "Full-time"  # "Full-time", "Internship", "Contract", "Part-time"
    location: Optional[str] = None
    is_current: bool = False
    start_date: Optional[str] = None
    end_date: Optional[str] = "Present"
    description: Optional[str] = ""
    skills_used: List[str] = []


class CertificationItem(BaseModel):
    name: str
    issuing_organization: str
    issue_date: Optional[str] = None
    credential_url: Optional[str] = None


class WorkAuthorization(BaseModel):
    authorized_in_target_country: Optional[bool] = None
    requires_sponsorship: bool = False
    visa_status: Optional[str] = None
    notice_period_days: Optional[int] = None
    serving_notice: bool = False
    last_working_day: Optional[str] = None
    current_ctc: Optional[str] = None
    expected_ctc: Optional[str] = None
    currency: Optional[str] = None


class EEODisclosures(BaseModel):
    gender: Optional[str] = None
    veteran_status: Optional[str] = None
    disability_status: Optional[str] = None
    ethnicity: Optional[str] = None


class Preferences(BaseModel):
    desired_roles: List[str] = []
    preferred_locations: List[str] = []
    work_modes: List[str] = []
    will_relocate: Optional[bool] = None
    minimum_expected_salary: Optional[float] = None
    work_authorization: Optional[str] = None
    notice_period_days: Optional[int] = None


class AutomationPolicySchema(BaseModel):
    application_mode: Optional[ApplicationMode] = None
    salary_policy: Optional[FieldPolicy] = None
    relocation_policy: Optional[FieldPolicy] = None
    legal_declaration_policy: Optional[FieldPolicy] = None
    sensitive_info_policy: Optional[FieldPolicy] = None
    unknown_info_policy: Optional[FieldPolicy] = None
    auto_submit_deadline_buffer_hours: Optional[int] = None


class CareerProfileSchema(BaseModel):
    id: Optional[str] = None
    user_id: Optional[str] = None
    email: Optional[str] = None
    full_name: Optional[str] = None
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    legal_name: Optional[str] = None
    phone: Optional[str] = None
    alt_phone: Optional[str] = None
    dob: Optional[str] = None
    gender: Optional[str] = None
    nationality: Optional[str] = None
    roll_number: Optional[str] = None
    tenth_percentage: Optional[float] = None
    twelfth_percentage: Optional[float] = None
    
    # Contact & Identity
    avatar_url: Optional[str] = None
    college_email: Optional[str] = None
    consent_enabled: bool = False
    preferred_domain: Optional[str] = None
    preferred_language: Optional[str] = None
    referral_name: Optional[str] = None
    referral_code: Optional[str] = None
    phone_country_code: Optional[str] = None
    alt_phone_country_code: Optional[str] = None
    
    # Address details
    street_address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    postal_code: Optional[str] = None
    country: Optional[str] = None
    
    same_as_permanent: bool = False
    permanent_street_address: Optional[str] = None
    permanent_city: Optional[str] = None
    permanent_state: Optional[str] = None
    permanent_postal_code: Optional[str] = None
    permanent_country: Optional[str] = None
    permanent_address: Optional[str] = None
    
    # Online presence
    linkedin_url: Optional[str] = None
    github_url: Optional[str] = None
    portfolio_url: Optional[str] = None
    leetcode_url: Optional[str] = None
    twitter_url: Optional[str] = None
    bio: Optional[str] = None
    
    # Candidate status & work experience
    is_fresher: bool = False
    
    # Form details
    education: List[Education] = []
    skills: List[SkillItem] = []
    languages: List[LanguageItem] = []
    projects: List[ProjectItem] = []
    experience: List[ExperienceItem] = []
    certifications: List[CertificationItem] = []
    work_authorization: WorkAuthorization = Field(default_factory=WorkAuthorization)
    eeo_disclosures: EEODisclosures = Field(default_factory=EEODisclosures)
    preferences: Preferences = Field(default_factory=Preferences)
    gap_year: GapYearInfo = Field(default_factory=GapYearInfo)
    automation_policy: AutomationPolicySchema = Field(default_factory=AutomationPolicySchema)
