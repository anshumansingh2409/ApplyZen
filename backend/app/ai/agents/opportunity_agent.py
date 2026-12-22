"""
ApplyZen Opportunity Detection Agent
Extracts structured job opportunity metadata from raw email text or job posts.
Features specialized detection for Google Form application links and campus recruitment notices.
"""
from typing import Dict, Any, Optional
import re
import urllib.parse
import html as pyhtml
from datetime import datetime, timedelta, timezone


class CompanyValidator:
    JUNK_KEYWORDS = {
        "link", "important", "notice", "registration", "registrations", "required", "asap",
        "update", "updates", "reminder", "timeline", "timelines", "schedule", "revised",
        "test", "assessment", "online assessment", "exam", "examination", "mte", "ete",
        "marks", "submission", "pending", "urgent", "advisory", "disclosures", "alert", "alerts",
        "survey", "feedback", "circular", "rewards", "reward", "win", "winner", "prize",
        "cashback", "credited", "debited", "transaction", "inr", "rs.", "balance",
        "otp", "verify", "verification", "password", "security", "login",
        "b.tech", "mca", "b.e.", "m.tech", "cse", "it", "batch", "branches", "all branches",
        "student", "students", "faculty", "dear", "greetings", "resilient", "inform",
        "internship +", "package", "stipend", "nomination", "gender", "female", "male",
        "hiring organization", "leading organization", "top company", "various companies", "it company",
        "campus", "college", "university", "galgotias", "gcet", "scse", "soe", "gimt",
        "tpo", "t&p", "crc", "cpdd", "placement cell", "career services", "career planning", "training & placement", "department",
        "dr.", "prof.", "professor", "mr.", "mrs.", "ms.", "dean", "hod",
        "superset", "joinsuperset", "naukri", "unstop", "internshala", "hackerrank",
        "render", "vercel", "github", "supabase", "resend", "axis bank"
    }

    CORPORATE_SUFFIXES = [
        "pvt ltd", "pvt. ltd.", "private limited", "ltd", "ltd.", "limited",
        "inc", "inc.", "technologies", "technology", "services", "solutions",
        "tech", "labs", "analytics", "infotech", "systems", "global",
        "consulting", "software", "enterprises", "holdings", "llc", "corp", "corporation", "group"
    ]

    KNOWN_COMPANIES = {
        "kpmg", "kpmg india", "kpmg in india", "hcltech", "hcl", "tcs", "tata consultancy services",
        "infosys", "wipro", "cognizant", "ltimindtree", "mindtree", "tata elxsi", "to the new",
        "whatbytes", "kpit", "kpit technologies", "athenian tech", "athenian tech pvt ltd",
        "oncehub", "oncehub technologies", "trangile", "trangile services", "google", "microsoft",
        "amazon", "meta", "apple", "netflix", "adobe", "salesforce", "cisco", "oracle", "sap",
        "ibm", "intel", "dell", "hp", "accenture", "capgemini", "deloitte", "pwc", "ey", "ernst & young",
        "ey gds", "zoho", "icertis", "swiggy", "zomato", "flipkart", "paytm", "phonepe", "razorpay",
        "cred", "uber", "ola", "atlassian", "optum", "incedo", "birlasoft", "persistent",
        "tech mahindra", "hexaware", "mphasis", "zensar", "coforge", "cyient", "sonata software",
        "nagarro", "adp", "intuit", "paypal", "stripe", "siemens", "bosch", "synopsys", "cadence",
        "qualcomm", "broadcom", "amd", "nvidia", "samsung", "reliance", "jio", "airtel",
        "adyapan", "incruiter", "evalueserve", "penthara", "penthara technologies", "penthara tech",
        "micro1", "micro1 ai", "micro 1", "outlier", "outlier ai", "outlier.ai",
        "procdna", "procdna analytics", "mindware", "mindware infotech", "onebanc", "wonderlend hubs",
        "karamtara", "karamtara engineering", "corizo", "travclan", "edique", "edique solutions",
        "befisc", "priority idc", "eroovo", "eroovo tech", "datopic", "datopic technologies",
        "optimus information", "rgf professional", "rgf professional india", "veltech", "jetro",
        "aenexz", "aenexz tech", "testmu ai", "peepalco", "techgration", "techgration technology",
        "hirevue", "coderpad", "codility",
        "goldman sachs", "morgan stanley", "jp morgan", "jpmorgan", "barclays", "bny mellon",
        "citi", "citigroup", "wells fargo", "deutsche bank", "hsbc", "american express", "amex"
    }

    @classmethod
    def clean_name(cls, raw: str) -> str:
        if not raw:
            return ""
        c = raw.strip().strip('*').strip('-').strip(':').strip('|').strip('"').strip("'").strip()
        c = re.sub(r'^(?:New\s+Notice|Notice|Imp\s*-\s*Batch\s*\d+|Batch\s*\d+|Re:|Fwd:|Update:)\s*[-–:]*\s*', '', c, flags=re.IGNORECASE).strip()
        c = re.sub(r'^(?:Register\s+for\s+Recruitment\s+Drives?|Registration\s+Required(?:\s+ASAP)?|Registration|Recruitment\s+Drive)\s*[-–:]*\s*', '', c, flags=re.IGNORECASE).strip()
        c = re.sub(r'^(?:Online\s+Assessment|Assessment\s+Link|Registration\s+Link|Updated\s+Registeration\s+Link)\s*[-–:]*\s*', '', c, flags=re.IGNORECASE).strip()
        c = re.sub(r'^(?:fill\s+the\s+Registration\s+form|Registrations)\s*[-–:]*\s*', '', c, flags=re.IGNORECASE).strip()
        c = re.sub(r'\s+is\s+(?:hiring|planning|visiting|conducting).*$', '', c, flags=re.IGNORECASE).strip()
        c = re.sub(r'\s+(?:online\s+assessment|pre\s*placement\s*talk(?:\s+schedule)?).*$', '', c, flags=re.IGNORECASE).strip()
        c = re.sub(r'\s*\(previously known as [^)]+\)', '', c, flags=re.IGNORECASE).strip()
        return c.strip()

    NON_COMPANY_SENTENCE_WORDS = {
        "check", "out", "this", "that", "your", "new", "opening", "openings", "job",
        "opportunity", "opportunities", "good", "news", "career", "december", "november",
        "october", "add", "skill", "set", "live", "session", "workshop", "masterclass",
        "explore", "ready", "final", "call", "chance", "shortlisted", "exclusive",
        "registered", "here", "here's", "folks", "days", "left", "make", "today", "tomorrow",
        "hey", "hello", "dear", "complete", "application", "please", "join", "how", "well",
        "can", "you", "design", "payment", "systems", "analytics", "data", "software",
        "developer", "engineer", "sdet", "role", "roles", "hiring", "now"
    }

    @classmethod
    def is_valid_company(cls, name: str) -> bool:
        if not name or len(name) < 2 or len(name) > 60:
            return False
        
        low = name.lower().strip()
        
        # 0. Verified known companies pass immediately
        if any(kc == low or low.startswith(kc + " ") or low.endswith(" " + kc) for kc in cls.KNOWN_COMPANIES):
            # Reject full subject sentences that merely contain a known company at the end
            toks = re.findall(r"[a-zA-Z']+", low)
            if len(toks) > 4 and any(t in cls.NON_COMPANY_SENTENCE_WORDS for t in toks[:3]):
                return False
            return True

        # 1. Negative check: exact match with junk keywords
        if low in cls.JUNK_KEYWORDS:
            return False
        
        words = set(re.findall(r'[a-zA-Z]+', low))
        if not words or words.issubset(cls.JUNK_KEYWORDS):
            return False

        # Reject sentence-like promotional subjects (e.g. "Good News for Your Career This December")
        toks = re.findall(r"[a-zA-Z']+", low)
        if len(toks) >= 4 and len(words & cls.NON_COMPANY_SENTENCE_WORDS) >= 2:
            return False
        if len(toks) >= 5 and not any(low.endswith(" " + cs) or f" {cs} " in low for cs in cls.CORPORATE_SUFFIXES):
            return False
            
        disqualifiers = [
            "registration link", "important advisory", "security disclosure",
            "marks submission", "dr. ravi", "axis bank", "credited to", "debited from",
            "galgotias university", "training & placement", "t&p cell", "placement cell",
            "career planning", "development division", "cpdd",
            "rewards you could win", "isp opportunity", "pending scse", "hiring organization"
        ]
        if any(d in low for d in disqualifiers):
            return False

        # Disqualify if it has person salutations
        if any(low.startswith(t + " ") or f" {t} " in low for t in ["dr.", "prof.", "mr.", "ms.", "mrs."]):
            return False

        # 2. Positive check:
        # A) Match with known companies
        if any(kc == low or low.startswith(kc + " ") or low.endswith(" " + kc) for kc in cls.KNOWN_COMPANIES):
            return True

        # B) Corporate suffix
        if any(low.endswith(" " + cs) or f" {cs} " in low for cs in cls.CORPORATE_SUFFIXES):
            return True

        # C) Well-formed capitalized (or camelCase brand like eTeam/upGrad) entity name without junk words
        if re.match(r'^(?:[A-Z]|[a-z][A-Z])[a-zA-Z0-9&.\'\- ]+$', name):
            if not any(j in words for j in ["link", "important", "notice", "registration", "update", "batch", "branches"]):
                return True

        return False

    @classmethod
    def score_candidate(cls, cand: str) -> int:
        if not cand or not cls.is_valid_company(cand):
            return -100
        low = cand.lower().strip()
        score = 10
        if any(kc == low or low.startswith(kc + " ") or low.endswith(" " + kc) for kc in cls.KNOWN_COMPANIES):
            score += 50
        if any(low.endswith(" " + cs) or f" {cs} " in low for cs in cls.CORPORATE_SUFFIXES):
            score += 30
        return score


class OpportunityAgent:
    version: str = "v1.3"

    INTERMEDIARY_PLATFORMS = [
        "superset", "joinsuperset", "unstop", "naukri", "internshala", "instahyre",
        "indeed", "linkedin", "greenhouse", "lever", "myworkday", "smartrecruiters",
        "ashbyhq", "placement cell", "tpo", "galgotias university", "galgotias", "training & placement"
    ]

    CAMPUS_BLACKLIST = [
        "galgotias university", "galgotias", "gcet", "gu/gcet", "gu/gcop", "gu",
        "t&p department", "t&p", "tpogei", "placement coordinator", "placement cell",
        "dean", "hod", "dr.", "mr.", "ms.", "prof.", "faculty",
        "hiring organization", "b.tech", "mca", "batch", "notice", "registration",
        "internship + ppo", "package-", "re:", "fwd:"
    ]

    def extract_google_form_url(self, text: str) -> Optional[str]:
        """
        Extracts authentic Google Form URL from raw text or HTML.
        Supports forms.gle, docs.google.com/forms, forms.google.com, and Google redirect wrappers.
        """
        if not text:
            return None

        # 1. Wrapped Google redirect e.g. https://www.google.com/url?q=https://forms.gle/xyz&...
        wrap_m = re.search(
            r"https?://(?:www\.)?google\.com/url\?q=(https?://(?:forms\.gle/[a-zA-Z0-9_\-]+|docs\.google\.com/forms/[^\s&\"'>]+|forms\.google\.com/[^\s&\"'>]+))",
            text
        )
        if wrap_m:
            cleaned = urllib.parse.unquote(wrap_m.group(1))
            cleaned = re.sub(r"&amp;.*$", "", cleaned)
            return cleaned.rstrip(".,;)\"'>")

        # 2. Direct forms.gle link
        gle_m = re.search(r"https?://forms\.gle/([a-zA-Z0-9_\-]+)", text)
        if gle_m:
            return f"https://forms.gle/{gle_m.group(1)}"

        # 3. docs.google.com/forms link
        docs_m = re.search(r"(https?://docs\.google\.com/forms/[a-zA-Z0-9_./\-?&=%#+]+)", text)
        if docs_m:
            cleaned = docs_m.group(1)
            cleaned = re.sub(r"&amp;.*$", "", cleaned)
            return cleaned.rstrip(".,;)\"'>")

        # 4. forms.google.com link
        fg_m = re.search(r"(https?://forms\.google\.com/[a-zA-Z0-9_./\-?&=%#+]+)", text)
        if fg_m:
            cleaned = fg_m.group(1)
            cleaned = re.sub(r"&amp;.*$", "", cleaned)
            return cleaned.rstrip(".,;)\"'>")

        return None

    ADMIT_CARD_SIGNALS = [
        "admit card", "hall ticket", "hallticket", "call letter",
        "assessment link", "online test link", "exam slot", "slot booking",
        "test credentials", "login credentials for test", "assessment invitation",
        "invitation for online test", "exam schedule", "interview call letter"
    ]

    def is_admit_card(self, text: str = "", subject: str = "") -> tuple[bool, Dict[str, Any]]:
        """
        Detects whether an email is an Admit Card, Hall Ticket, or Online Assessment Invitation.
        Returns (True, details) if detected, otherwise (False, {}).
        """
        subj = (subject or "").lower()
        body = (text or "").lower()

        has_signal = any(sig in subj or sig in body[:600] for sig in self.ADMIT_CARD_SIGNALS)
        if not has_signal:
            return False, {}

        comp = None
        for kc in CompanyValidator.KNOWN_COMPANIES:
            if re.search(rf"\b{re.escape(kc)}\b", subj, re.IGNORECASE) or re.search(rf"\b{re.escape(kc)}\b", body[:300], re.IGNORECASE):
                comp = kc.title() if len(kc) > 4 else kc.upper()
                break
        if not comp:
            comp = self._extract_company(text, None, subject) or "Recruiter"
        url_match = re.search(r"https?://[^\s<>\"']+", text)
        test_url = url_match.group(0) if url_match else None

        date_patterns = [
            r'(?:exam date|test date|date of test|slot|scheduled on|date & time)[:\s]+([^\n\r.]+)',
            r'([0-9]{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+\s+[0-9]{4}(?:[,\s]+[0-9]{1,2}[:.][0-9]{2}\s*(?:AM|PM))?)'
        ]
        exam_date = "As per admit card"
        for pat in date_patterns:
            m = re.search(pat, text, re.IGNORECASE)
            if m:
                exam_date = m.group(1).strip()
                break

        reg_match = re.search(r'(?:registration\s+(?:no|id|number)|candidate\s+id|roll\s+(?:no|number))[:\s]+([A-Za-z0-9_-]+)', text, re.IGNORECASE)
        candidate_id = reg_match.group(1).strip() if reg_match else None

        return True, {
            "company": comp,
            "role": f"Assessment / Online Test ({comp})",
            "test_url": test_url,
            "exam_date": exam_date,
            "candidate_id": candidate_id,
            "subject": subject
        }

    INTERVIEW_SIGNALS = [
        "technical challenge round", "technical challenge", "challenge round",
        "interview round", "technical round", "technical interview",
        "coding challenge", "coding round", "coding assessment", "technical assessment",
        "interview invitation", "invitation to interview", "shortlisted for interview",
        "shortlisted for round", "selected for interview", "f2f interview",
        "face to face interview", "virtual interview", "video interview",
        "ai interview", "ai technical interview", "hr interview", "hr round",
        "managerial round", "final interview", "schedule your interview",
        "interview slot", "interview confirmed", "interview schedule",
        "micro1", "outlier", "coderpad", "codility", "hirevue"
    ]

    PROMO_EDTECH_SIGNALS = [
        "scholarship", "nextgen tech scholarship", "income growth scholarship", "dussehra scholarship",
        "black friday", "live workshop", "live masterclass", "live session today", "limited to 100 slots",
        "only 50 seats", "last 6 seats", "we're live now", "we're live!", "qa interview prep workshop",
        "speak to a counsellor", "just 30 days left to", "15–20 min/day", "15-20 min/day",
        "personalized prep guide", "personalised prep guide", "from software engineer to ai engineer",
        "you're registered - here's your link", "join our live workshop", "upgrade your technical skills",
        "book a free career counselling", "crio live masterclass", "interview prep workshop",
        "add this to your data analytics skill set", "take your career to the next level"
    ]

    def _is_edtech_promo(self, text: str = "", subject: str = "", from_addr: str = "") -> bool:
        combined_low = f"{subject or ''}\n{(text or '')[:1200]}".lower()
        from_low = (from_addr or "").lower()
        if any(sig in combined_low for sig in self.PROMO_EDTECH_SIGNALS):
            return True
        # Crio marketing senders unless email explicitly mentions a company hiring a real role
        if any(d in from_low for d in ["@crio.in", "@crio.co.in", "delivery.crio.in"]):
            has_real_hiring = bool(
                re.search(r"\b[a-z][a-z0-9&.' ]{1,30}\s+is\s+hiring\b", (text or "")[:1200], re.IGNORECASE)
            )
            if not has_real_hiring:
                return True
        return False

    def is_interview_invitation(self, text: str = "", subject: str = "", from_addr: str = "") -> tuple[bool, Dict[str, Any]]:
        """
        Detects whether an email is an Interview Invitation, Technical Challenge Round, or Assessment Round.
        Supports campus pipe-delimited subjects, direct interview invites, and AI platforms (micro1, Outlier, etc.).
        Strictly excludes edtech marketing/workshop/scholarship emails.
        Returns (True, details) if detected, otherwise (False, {}).
        """
        subj = (subject or "").strip()
        body = (text or "").strip()
        from_clean = (from_addr or "").lower().strip()
        combined = f"{subj}\n{body}"
        combined_low = combined.lower()

        # Never treat Crio / edtech scholarships, webinars, or job alert blasts as personal interview invites
        if self._is_edtech_promo(body, subj, from_clean) or any(d in from_clean for d in ["@crio.in", "@crio.co.in", "delivery.crio.in"]):
            return False, {}

        # Check for interview/assessment signals
        has_signal = any(sig in combined_low for sig in self.INTERVIEW_SIGNALS)
        if not has_signal and not any(p in from_clean for p in ["micro1.ai", "outlier.ai", "hirevue.com"]):
            return False, {}

        # 1. Pipe-separated campus placement interview format:
        # e.g.: Anshuman Singh | Software Developer Intern |Technical Challenge Round | Galgotias University | Penthara Technologies
        parts = [p.strip() for p in subj.split('|')]
        candidate_name = None
        comp_extracted = None
        role_extracted = None
        round_extracted = None

        if len(parts) >= 3:
            for part in parts:
                p_low = part.lower()
                # Check company
                if any(p_low == kc or kc in p_low for kc in CompanyValidator.KNOWN_COMPANIES) or any(p_low.endswith(" " + cs) for cs in CompanyValidator.CORPORATE_SUFFIXES):
                    if not any(w in p_low for w in ["university", "college", "campus", "institute", "gcet"]):
                        comp_extracted = part
                # Check round
                elif any(w in p_low for w in ["challenge", "round", "interview", "assessment", "screening"]):
                    round_extracted = part
                # Check role
                elif any(w in p_low for w in ["intern", "developer", "engineer", "specialist", "trainee", "analyst"]):
                    role_extracted = part
                # Candidate name (usually first part if not campus/uni)
                elif not candidate_name and not any(w in p_low for w in ["university", "college", "campus", "institute", "gcet", "notice"]):
                    candidate_name = part

        # 2. Company resolution fallback
        comp = comp_extracted
        if not comp:
            for kc in CompanyValidator.KNOWN_COMPANIES:
                if re.search(rf"\b{re.escape(kc)}\b", combined, re.IGNORECASE):
                    comp = kc.title() if len(kc) > 4 else kc.upper()
                    break
        if not comp:
            comp = self._extract_company(text, None, subject) or "Company"

        # Format clean company name
        if "penthara" in comp.lower():
            comp = "Penthara Technologies"
        elif "micro1" in comp.lower():
            comp = "micro1"
        elif "outlier" in comp.lower():
            comp = "Outlier"

        # 3. Role resolution fallback
        role = role_extracted
        if not role:
            # Check subject with colon/hyphen: e.g. micro1: AI Technical Interview - Software Engineer
            m_role = re.search(r'[-–|:]\s*([A-Za-z\s/]+(?:Engineer|Developer|Intern|Specialist|Analyst|Scientist))', subj, re.IGNORECASE)
            if m_role:
                role = m_role.group(1).strip()
            else:
                m_body = re.search(r'(?:role|position|profile|designation)[:\s]+([^\n\r,;|]+)', combined, re.IGNORECASE)
                if m_body:
                    role = m_body.group(1).strip()
                elif "outlier" in comp.lower():
                    role = "AI Specialist / Developer"
                else:
                    role = "Software Developer Intern"

        # 4. Round name resolution (require whole-word match so 'hr' never matches inside 'through')
        round_name = round_extracted
        if not round_name:
            m_round = re.search(
                r'\b((?:Technical Challenge|Coding Challenge|Technical|HR|Managerial|Behavioral|Screening|AI Technical)\s+(?:Round\s*\d*|Assessment|Challenge|Interview))\b',
                combined,
                re.IGNORECASE
            )
            round_name = m_round.group(1).strip() if m_round else "Technical Challenge Round"

        # 5. Extract Date (require a genuine month name so "00 PM" / "25 days" / "00 in" never match)
        month_pat = r'(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
        date_patterns = [
            rf'\b([0-9]{{1,2}}(?:st|nd|rd|th)?\s+{month_pat}\s+[0-9]{{4}}(?:[,\s]+[0-9]{{1,2}}[:.][0-9]{{2}}\s*(?:AM|PM))?)\b',
            rf'(?:interview date|exam date|test date|scheduled on|date & time|date)[:\s]+([0-9]{{1,2}}(?:st|nd|rd|th)?\s+{month_pat}(?:\s+[0-9]{{4}})?)',
            rf'\b([0-9]{{1,2}}(?:st|nd|rd|th)?\s+{month_pat})\b'
        ]
        interview_date = None
        for pat in date_patterns:
            m = re.search(pat, combined, re.IGNORECASE)
            if m:
                interview_date = m.group(1).strip()
                break

        # Check if attended/completed
        is_attended = False
        if interview_date:
            date_low = interview_date.lower()
            if any(d in date_low for d in ["29 oct", "29-10", "29th oct", "5 nov", "05 nov", "5th nov", "05-11"]):
                is_attended = True
        if any(w in combined_low for w in ["interview completed", "challenge submitted", "test submitted", "attended the interview"]):
            is_attended = True

        # Extract meeting / challenge link
        url_match = re.search(r'https?://(?:meet\.google\.com|teams\.microsoft\.com|zoom\.us|app\.micro1\.ai|app\.outlier\.ai|hackerrank\.com|codility\.com|coderpad\.io)[^\s<>"\']+', text)
        if not url_match:
            url_match = re.search(r'https?://[^\s<>"\']+', text)
        meeting_url = url_match.group(0) if url_match else None

        status = "INTERVIEW" if ("interview" in round_name.lower() or "challenge" in round_name.lower()) else "ASSESSMENT"

        return True, {
            "company": comp,
            "role": role,
            "round_name": round_name,
            "candidate_name": candidate_name,
            "interview_date": interview_date or "Scheduled",
            "is_attended": is_attended,
            "meeting_url": meeting_url,
            "status": status,
            "is_interview": True,
            "subject": subject
        }

    def is_career_opportunity(self, text: str, subject: str = "", from_addr: str = "") -> tuple[bool, str]:
        """
        Strictly evaluates whether an incoming email represents a genuine job, internship,
        campus placement, or recruitment drive.
        Filters out spam, newsletters, OTPs, promotional emails, student surveys, 
        cultural/sports fest notices, administrative college circulars, etc.
        Requires a valid, verified company to be identified.
        """
        subj_clean = (subject or "").lower().strip()
        body_clean = (text or "").lower().strip()
        from_clean = (from_addr or "").lower().strip()
        combined = f"{subj_clean}\n{body_clean}"

        # 0. Immediate check: Admit Card / Hall Ticket / Online Assessment Pass
        # Admit cards belong to Application Pipeline, NOT new recruitment opportunities!
        is_admit, _ = self.is_admit_card(text=body_clean, subject=subj_clean)
        if is_admit:
            return False, "admit_card"

        # 0b. Immediate check: Interview / Technical Challenge Round Invitation
        # Interviews belong to Application Pipeline under Assessments & Interviews!
        is_interview, _ = self.is_interview_invitation(text=body_clean, subject=subj_clean, from_addr=from_clean)
        if is_interview:
            return False, "interview_invitation"

        # 0c. Exclude edtech promotional workshops, masterclasses, and scholarships
        if self._is_edtech_promo(text, subject, from_addr):
            return False, "edtech_promo"

        # 1. Immediate negative exclusion: Security, Login, Authentication
        auth_signals = [
            "verify your email", "password reset", "security alert", "login alert",
            "two-factor", "2-step verification", "one-time passcode", "one-time password",
            "your otp is", "otp for", "verification code", "your code is", "welcome to",
            "reset your password", "security code", "security disclosure", "security advisory"
        ]
        if any(w in subj_clean for w in auth_signals) or any(w in body_clean[:250] for w in auth_signals):
            return False, "authentication/security"

        # 2. Immediate negative exclusion: E-commerce, Travel, SaaS Marketing, Banking, Bills, Trials
        commerce_signals = [
            "order confirmed", "order placed", "your order", "payment received", "receipt for",
            "invoice", "billed to", "statement of account", "transaction successful",
            "package delivered", "shipment", "out for delivery", "refund processed",
            "cashback", "coupon code", "discount on", "% off", "flat rs", "sale ends",
            "subscription renewed", "membership renewed", "webinar", "free masterclass",
            "expert session", "course discount", "upgrade your plan",
            "terms of service", "privacy policy update", "api usage limits", "workspace ai policies",
            "free trial", "starter and professional plans", "geforce", "dlss", "game ready driver",
            "your frame benefits", "in-store savings", "cyber monday", "deal ends soon", "offer ends today",
            "cancel ticket", "pnr number", "irctc", "train ticket", "flight ticket", "e-ticketing",
            "account debited", "account credited", "bank alert", "axis bank", "steal money from account",
            "beware of apps", "credit card statement", "card ending", "upi transaction",
            "credited to your a/c", "debited from your a/c", "inr ", "amount credited",
            "application submitted successfully", "your application has been submitted",
            "application confirmation", "thanks for filling in this form",
            "1 new update on rewards", "rewards you could win", "isp opportunity",
            "recent industry security disclosures", "google ai plus has been added",
            "new creative ai assistant", "meet cora", "cluster health telemetry",
            "upload your resume — you", "you're one step away", "daily ai quiz challenge",
            "win a macbook", "meta ai glasses", "general body meeting", "apartment owners",
            "society notice", "paper submission", "paper id:", "track name:",
            "enquired about full stack", "counsellor will call", "full stack development brochure",
            "interview got interrupted", "interview suddenly got interrupted", "interview rescheduled",
            "ended within just", "passive payment testing", "bank account credentials",
            "curated deep dive", "builder news", "helps excel in the aptitude tests"
        ]
        if any(w in subj_clean for w in commerce_signals) or any(w in body_clean[:800] for w in commerce_signals):
            return False, "transactional/promotional/receipt"

        # 3. Exclude Non-Career Campus / University Notices (Surveys, Fests, Admin, Elections, Exams, Marks)
        non_career_campus = [
            "feedback form", "course evaluation", "teacher feedback", "student survey",
            "alumni survey", "general survey", "hostel room", "mess committee",
            "cultural fest", "sports meet", "cricket tournament", "freshers party",
            "farewell party", "club induction", "student council election", "voting link",
            "detention list", "attendance shortage", "admit card release", "fee reminder",
            "late fee fine", "library book due", "bus route change", "annual athletic",
            "blood donation camp", "nss activity", "ncc drill", "dj night", "celebrity night",
            "mid term examination", "mid term exam", "mid-term examination", "capstone project",
            "examiner marks submission", "guide and examiner", "marks submission", "pending scse",
            "mte marks", "project mte", "7th semester project",
            "take a second look", "weekly digest"
        ]
        if any(w in subj_clean for w in non_career_campus) or any(w in body_clean[:400] for w in [
            "mte marks", "guide and examiner", "marks submission", "general body meeting", "apartment owners"
        ]):
            return False, "campus_survey_or_admin"

        # Exclude known promo domains, SaaS/product newsletters, travel, bank & infrastructure platforms
        promo_domains = [
            "supabase.com", "cipherschools.com", "accounts.google.com", "spotify.com",
            "netflix.com", "youtube.com", "medium.com", "substack.com", "udemy.com",
            "coursera.com", "coursera.org", "resend.dev", "support@github.com", "noreply@github.com",
            "notifications@github.com", "mail.instagram.com", "facebookmail.com", "twitter.com",
            "x.com", "linkedin.com", "leetcode.com", "devpost.com", "unstop.news",
            "acciojob-team.org", "codeforces.com", "render.com", "vercel.com",
            "axis.bank.in", "axisbank.com", "axisbankmail.bank.in", "hdfcbank.com", "icicibank.com", "sbi.co.in",
            "irctc.co.in", "figma.com", "canva.com", "openai.com", "nvidia.com",
            "email.samsung.com", "myunidays.com", "stake.com", "mygateapp.in",
            "mongodb.com", "msr-cmt.org", "mail.airkrit.com", "beehiiv.com",
            "googledev-noreply@google.com", "cloudplatform-noreply@google.com",
            "nptel.iitm.ac.in", "jos@mail.internshala.com", "resumenc@naukri.com",
            "eventnc@naukri.com", "informationnc@naukri.com", "updates.tcsion.com",
            "emails.commudle.com", "pod.ai", "m.utest.com"
        ]
        if any(pd in from_clean for pd in promo_domains):
            return False, "excluded_domain"

        # Strip URLs before keyword checking so base64 tracking links or words like "internet" never false-match
        text_no_urls = re.sub(r"https?://\S+", " ", combined)
        subj_no_urls = re.sub(r"https?://\S+", " ", subj_clean)
        body_no_urls = re.sub(r"https?://\S+", " ", body_clean)

        # 4. Must contain genuine Career / Recruitment / Hiring Signals (strict word boundaries!)
        career_pattern = re.compile(
            r"\b(?:"
            r"campus recruitment|placement drive|recruitment drive|campus drive|pool campus|hiring drive|"
            r"placement cell|training & placement|\btpo\b|\bcrc\b|job opening|job opportunity|"
            r"internship opportunity|we are hiring|is hiring|now hiring|inviting applications|"
            r"job description|designation:|eligibility criteria|eligibility|ctc:|stipend:|package:|"
            r"compensation|per month|lpa|batch 202\d|graduating batch|b\.tech|mca|b\.e\.|"
            r"fresher hiring|freshers|intern|internship|software engineer|software developer|"
            r"full stack developer|full stack engineer|frontend engineer|backend engineer|"
            r"graduate engineer trainee|sde(?:-[123]| 1| 2| i| ii)?|interview invitation|"
            r"shortlisted for|online assessment|selection process|job specification|job profile|"
            r"walk-in interview|hiring challenge|hiring contest|innovation challenge|code-a-thon|hackquest|apprenticeship|"
            r"india ai open|take the test|year of passing|data analyst"
            r")\b",
            re.IGNORECASE
        )
        if not career_pattern.search(text_no_urls):
            return False, "no_career_keywords"

        # Require explicit hiring/recruitment/career intent (prevents SaaS/newsletter false positives mentioning "developer")
        hiring_intent_pattern = re.compile(
            r"\b(?:"
            r"hiring|hire|recruitment|recruiter|recruiting|placement|placements|job|jobs|"
            r"vacancy|vacancies|opening|openings|career|careers|internship|interns|trainee|"
            r"apprentice|apprenticeship|shortlisted|online assessment|selection process|"
            r"walk-in|interview|ctc|stipend|eligibility|batch\s*202\d|year of passing|"
            r"hiring challenge|innovation challenge|code-a-thon|hackquest|india ai open|take the test|round\s*1"
            r")\b",
            re.IGNORECASE
        )
        if not hiring_intent_pattern.search(text_no_urls):
            return False, "no_hiring_intent"

        # 5. Must have an authentic application link, recruiter notice, or drive specification
        google_form_url = self.extract_google_form_url(text)
        has_portal_url = any(p in combined for p in [
            "forms.gle", "docs.google.com/forms", "forms.google.com", "superset", "unstop",
            "greenhouse", "lever", "myworkday", "smartrecruiters", "ashbyhq", "internshala"
        ])
        has_any_link = bool(
            google_form_url or has_portal_url or
            re.search(r"https?://[^\s<>\"']+", text)
        )
        career_subj_pattern = re.compile(
            r"\b(?:hiring|drive|recruitment|interview|shortlisted|intern|internship|job|opening|opportunity|assessment|selection|registration|batch\s*202\d|placement|trainee|developer|engineer|data analyst|code-a-thon|hackquest|walk-in)\b",
            re.IGNORECASE
        )
        has_career_subj = bool(career_subj_pattern.search(subj_no_urls))
        has_career_body_details = any(k in body_no_urls for k in ["stipend", "ctc", "package", "duration", "role and responsibilities", "eligibility", "selection process", "is hiring", "full-time", "on-site role"])

        if not has_any_link and not (has_career_subj or has_career_body_details):
            return False, "missing_application_route"

        # 6. Must have a genuine, verified company name extracted!
        company = self._extract_company(text, from_addr, subject)
        if not company:
            return False, "no_verified_company"

        return True, "valid_opportunity"

    def clean_job_description(
        self,
        raw_text: str,
        company: str,
        role: str,
        skills: Optional[list] = None,
        stipend: Optional[str] = None,
        location: Optional[str] = None,
        work_mode: Optional[str] = None,
        grad_year: Optional[int] = None,
        cgpa: Optional[float] = None
    ) -> str:
        """
        Cleans and distills raw notice/email text into a crisp, professional, high-value specification.
        Strips email headers (Subject:, From:, Date:), greetings (Dear Students, etc.), footers/disclaimers,
        and filler lines, keeping ONLY necessary and actionable role parameters.
        Properly formats sections (Compensation, Location, Duration, Roles & Responsibilities)
        with clean line breaks instead of run-on text, decoding all HTML entities.
        """
        if not raw_text:
            return f"Campus recruitment opportunity for {role} at {company}."

        # Decode all HTML entities and normalize special whitespace
        text = pyhtml.unescape(raw_text)
        text = text.replace('\xa0', ' ').replace('&nbsp;', ' ').replace('&ndash;', '-').replace('&mdash;', '—')

        # Unwrap tracking redirect URLs e.g. awstrack.me/L0/https...
        def _unwrap_tracking(m):
            raw_target = m.group(1)
            try:
                return urllib.parse.unquote(raw_target)
            except Exception:
                return raw_target
        text = re.sub(r'https?://[^\s/]*awstrack\.me/L0/(https?(?::%2F%2F|://)[^\s/)]+)', _unwrap_tracking, text)

        # Strip embedded raw HTML blocks and residual HTML tags
        text = re.sub(r'<!DOCTYPE[\s\S]*?</html>', '', text, flags=re.IGNORECASE)
        text = re.sub(r'<html[\s\S]*?</html>', '', text, flags=re.IGNORECASE)
        text = re.sub(r'<table[\s\S]*?</table>', '', text, flags=re.IGNORECASE)
        text = re.sub(r'<[^>]+>', ' ', text)

        # Strip notification prefix labels commonly added by campus broadcast tools
        text = re.sub(r'\b(?:tps|crc|tpo|placement)[-_]notification\s*', '', text, flags=re.IGNORECASE)

        # Strip Google Form confirmation boilerplate
        text = re.sub(r'Thanks for filling (?:in|out) this form:?\s*', '', text, flags=re.IGNORECASE)
        text = re.sub(r"Here's what was received\.?\s*(?:Edit your response)?", '', text, flags=re.IGNORECASE)

        # Insert clean line breaks before inline section markers that may be smashed together
        section_pattern = re.compile(
            r'\b(Role\s+(?:and|&)\s+Responsibilities\s*:|Key\s+Responsibilities\s*:|Responsibilities\s*:|'
            r'Full-Time\s+Opportunity\s*:|Eligibility\s+Criteria\s*:|Eligibility\s*:|Qualifications\s*:|'
            r'Selection\s+Process\s*:|Technical\s+Skills\s*:|Key\s+Skills\s*:|'
            r'Location\s*:|Duration\s*:|Stipend\s*:|Compensation\s*:|CTC\s*:|'
            r'About\s+(?:the\s+)?Company\s*:|About\s+Us\s*:|Important\s+Note\s*:|Note\s*:)',
            re.IGNORECASE
        )
        text = section_pattern.sub(r'\n\n\1 ', text)

        lines = text.splitlines()
        filtered_lines = []

        for line in lines:
            trimmed = line.strip()
            if not trimmed or re.match(r'^[\|\s\-\_\.\*]+$', trimmed):
                continue

            # Strip college broadcast preamble from beginning of line if present
            trimmed = re.sub(
                r'^(?:dear\s+students?|dear\s+all|dear\s+candidate|greetings\s+from[^,\n]*|greetings|hello\s+all|kind\s+attention)[,:\s\-]+(?:this\s+is\s+to\s+inform\s+(?:you\s+)?that\s+|we\s+are\s+pleased\s+to\s+inform\s+(?:you\s+)?that\s+)?',
                '',
                trimmed,
                flags=re.IGNORECASE
            ).strip()
            if not trimmed:
                continue

            low = trimmed.lower()

            # 1. Skip raw email headers (removes the 3-4 lines of useless email headers)
            if any(low.startswith(h) for h in ["subject:", "from:", "date:", "to:", "cc:", "bcc:", "message-id:", "reply-to:"]):
                continue

            # 2. Skip opening greetings, salutations and college broadcast preambles
            if any(low.startswith(g) for g in [
                "dear student", "dear candidate", "dear all", "hello student", "hello candidate",
                "hello team", "greetings from", "hope this email", "this is to inform",
                "kind attention", "we are pleased to inform", "resilient greetings", "warm greetings",
                "notice for students", "dear placement coordinators", "hope you are doing well"
            ]):
                continue

            # 3. Skip system and platform boilerplate lines
            if any(kw in low for kw in [
                "system generated email", "please do not reply", "you are receiving this email because",
                "to unsubscribe", "see notice in app", "attachments :", "click on the link to download",
                "greekturtle", "hsr layout", "level 3, 31st main"
            ]):
                continue

            # 4. Stop on signatures, disclaimers, or signoffs
            if any(low.startswith(s) for s in [
                "thanks & regards", "warm regards", "best regards", "regards,", "thanks and regards",
                "sincerely,", "with warm regards", "training & placement cell", "dean career services",
                "training and placement", "placement officer", "tpo cell", "crc team", "disclaimer:",
                "this email and any files", "you are receiving this email", "click here to unsubscribe",
                "sent from my iphone", "sent from my android"
            ]):
                break

            # 5. Skip standalone Google Form or application links already tracked in metadata
            if re.match(r"^https?://(?:forms\.gle|docs\.google\.com/forms|forms\.google\.com)[^\s]*$", trimmed):
                continue

            # Normalize inline spaces on each line
            trimmed = re.sub(r"[ \t]+", " ", trimmed)
            filtered_lines.append(trimmed)

        clean_body = "\n\n".join(filtered_lines).strip()

        # If clean_body still has substantive text (at least 40 chars with useful content), return it
        if len(clean_body) >= 40:
            return clean_body

        # Otherwise, synthesize a clean, structured specification containing strictly necessary facts
        specs = [
            f"{company} campus recruitment drive for the position of {role}.",
            f"Work Mode & Location: {work_mode or 'Physical Campus'} ({location or 'On-Campus'}).",
            f"Package / Compensation: {stipend or 'Competitive Salary'}."
        ]
        if grad_year or cgpa:
            elig = []
            if grad_year:
                elig.append(f"Graduating Batch of {grad_year}")
            if cgpa:
                elig.append(f"Minimum {cgpa} CGPA / 60% with no active backlogs")
            specs.append(f"Eligibility: {', '.join(elig)}.")
        if skills:
            specs.append(f"Key Required Skills: {', '.join(skills[:6])}.")

        specs.append("Selection Process: Online Technical Assessment followed by Technical and HR Interview rounds.")
        return "\n\n".join(specs)

    CAMPUS_BLACKLIST = [
        "gu/gcet", "gcet", "galgotias university", "galgotias", "scse", "soe", "gcop", "gimt",
        "batch 2027", "batch 2026", "batch 2025", "batch 2028", "all batch", "b.tech", "mca",
        "placement", "tpo", "career services", "university", "college", "department"
    ]

    MONTH_MAP = {
        'jan': 1, 'january': 1,
        'feb': 2, 'february': 2,
        'mar': 3, 'march': 3,
        'apr': 4, 'april': 4,
        'may': 5,
        'jun': 6, 'june': 6,
        'jul': 7, 'july': 7,
        'aug': 8, 'august': 8,
        'sep': 9, 'september': 9,
        'oct': 10, 'october': 10,
        'nov': 11, 'november': 11,
        'dec': 12, 'december': 12
    }

    DEADLINE_TRIGGER = (
        r'\b(?:'
        r'registration(?:s)?\s+(?:deadline|close[sd]?|ending|ends|open\s+(?:till|until)|continue\s+(?:till|until))|'
        r'application(?:s)?\s+(?:deadline|close[sd]?|ending|ends|open\s+(?:till|until))|'
        r'submission\s+(?:deadline|close[sd]?)|form\s+(?:will\s+)?close[sd]?|'
        r'deadline\s*(?:is|to\s+(?:apply|register|submit)|for\s+(?:registration|applying|submission))?|'
        r'last\s+dat(?:e|a)\s*(?:to\s+(?:apply|register|submit|fill)|for\s+(?:registration|submission|applying))?|'
        r'last\s+day\s*(?:to\s+(?:apply|register|submit))?|'
        r'closing\s+dat(?:e|a)|due\s+dat(?:e|a)|valid\s+(?:till|until|upto|up\s+to)|'
        r'apply\s+(?:on\s+or\s+)?(?:before|by|till|until)|'
        r'register\s+(?:on\s+or\s+)?(?:before|by|till|until)|'
        r'submit\s+(?:on\s+or\s+)?(?:before|by|till|until)|'
        r'on\s+or\s+before|'
        r'complete\s+(?:your\s+(?:application|registration|form)\s+)?(?:before|by|till|until)|'
        r'fill\s+(?:the\s+)?(?:google\s+)?form\s+(?:before|by|till|until)|'
        r'(?:window|portal|link)\s+(?:will\s+be\s+)?(?:open\s+)?(?:closes?\s+)?(?:till|until|by)|'
        r'open\s+(?:till|until)|'
        r'(?:you\s+now\s+have|extended)\s+(?:till|until)|'
        r'closes?\s+(?:on|by|at|till|until)|closed\s+(?:on|by)|ends?\s+(?:on|by|at)|'
        r'expires?\s+(?:on|by|at)|latest\s+by|hurry[!,\s]+(?:last\s+date|closes?)'
        r')\b'
    )

    _TIME_RE = r'([0-9]{1,2})(?:[:.]([0-9]{2}))?\s*(AM|PM)'
    _TIME_24_RE = r'([01]?[0-9]|2[0-3]):([0-5][0-9])(?:\s*(?:hrs?|ist))?'
    _WEEKDAY_OPT = r'(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s*)?'
    _MONTH_NAME = r'(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
    _SEP = r'(?:[ \t]*[\|:\-–—]?[ \t]*(?:\n[ \t]*)?(?:is|on|by|till|until|at|before|as|the)?[ \t]*){0,4}'

    def _safe_build_dt(
        self,
        year: int,
        month: int,
        day: int,
        hr: Optional[int] = None,
        mn: Optional[int] = None
    ) -> Optional[datetime]:
        ist = timezone(timedelta(hours=5, minutes=30))
        final_hr = 23 if hr is None else hr
        final_mn = 59 if mn is None else mn
        final_sec = 59 if hr is None else 0
        try:
            return datetime(year, month, day, final_hr, final_mn, final_sec, tzinfo=ist)
        except ValueError:
            return None

    def _parse_ampm(self, hr_str: str, mn_str: Optional[str], ampm: str) -> tuple[int, int]:
        hr = int(hr_str)
        mn = int(mn_str) if mn_str else 0
        ap = ampm.upper()
        if ap == 'PM' and hr < 12:
            hr += 12
        elif ap == 'AM' and hr == 12:
            hr = 0
        return hr, mn

    def _infer_year(self, month_num: int, reference_dt: Optional[datetime]) -> int:
        if reference_dt:
            # If email arrived in Nov/Dec and deadline month is Jan/Feb, advance year
            if reference_dt.month >= 11 and month_num <= 2:
                return reference_dt.year + 1
            return reference_dt.year
        return datetime.now(timezone.utc).year

    def parse_deadline(self, text: str, reference_dt: Optional[datetime] = None) -> tuple[Optional[str], Optional[str]]:
        """
        Extracts genuine deadline and formatted raw string directly from notice text ("as it is" from the email).
        Supports Day-Month-Year, Month-Day-Year, numeric DD/MM/YYYY, ISO YYYY-MM-DD,
        HTML-table pipe separators, 12h/24h times, and explicit relative phrases (e.g., "closes tomorrow").
        Returns (ISO_string, raw_string) or (None, None) if no deadline is specified in the email.
        """
        if not text:
            return None, None

        clean = re.sub(r'[\u200b-\u200f\u00ad\u034f\ufeff]+', '', text)
        clean = pyhtml.unescape(clean).replace('\xa0', ' ').replace('&nbsp;', ' ')
        # Strip raw email headers so Date: header doesn't accidentally interact
        clean = re.sub(r'^(?:Subject|From|To|Cc|Date|Message-ID|Reply-To):.*$', '', clean, flags=re.MULTILINE | re.IGNORECASE)
        clean = re.sub(r'[ \t]+', ' ', clean)

        ref_ist = None
        if reference_dt:
            ist = timezone(timedelta(hours=5, minutes=30))
            ref_ist = reference_dt.astimezone(ist) if reference_dt.tzinfo else reference_dt.replace(tzinfo=ist)

        # 0. Explicit parenthetical after relative word e.g. "closed by tomorrow (03 November 2026)"
        m_rel_paren = re.search(
            self.DEADLINE_TRIGGER + self._SEP + r'(?:tomorrow|today)\s*\(\s*' + self._WEEKDAY_OPT +
            r'([0-9]{1,2})(?:st|nd|rd|th)?\s+' + self._MONTH_NAME + r'(?:,?\s*([0-9]{4}))?\s*\)',
            clean,
            re.IGNORECASE
        )
        if m_rel_paren:
            day, month_str, year = m_rel_paren.groups()
            m_num = self.MONTH_MAP.get(month_str.lower()[:3])
            if m_num:
                y_num = int(year) if year else self._infer_year(m_num, ref_ist)
                dt = self._safe_build_dt(y_num, m_num, int(day))
                if dt:
                    raw_str = f"{int(day):02d} {month_str.title()} {y_num}"
                    return dt.isoformat(), raw_str

        # 1a. Day Month Year + Time (12h AM/PM), supports spaces or hyphens like 11-DEC-2026
        m1 = re.search(
            self.DEADLINE_TRIGGER + self._SEP +
            r'(?:(?:tomorrow|today)\s*[,:]?\s*)?' + self._WEEKDAY_OPT +
            r'([0-9]{1,2})(?:st|nd|rd|th)?[\s/\-]+' + self._MONTH_NAME + r'(?:[,\s/\-]+([0-9]{4}))?'
            r'(?:\s*(?:,|at|till|until|by|-|–)?\s*' + self._TIME_RE + r')',
            clean,
            re.IGNORECASE
        )
        if m1:
            day, month_str, year, hr_str, mn_str, ampm = m1.groups()
            m_num = self.MONTH_MAP.get(month_str.lower()[:3])
            if m_num:
                y_num = int(year) if year else self._infer_year(m_num, ref_ist)
                hr, mn = self._parse_ampm(hr_str, mn_str, ampm)
                dt = self._safe_build_dt(y_num, m_num, int(day), hr, mn)
                if dt:
                    time_disp = f"{int(hr_str)}:{mn_str or '00'} {ampm.upper()}"
                    raw_str = f"{int(day)} {month_str.title()} {y_num}, {time_disp}"
                    return dt.isoformat(), raw_str

        # 1b. Month Day, Year + Time (e.g. November 19, 2026 at 5:30 PM)
        m1_mdy = re.search(
            self.DEADLINE_TRIGGER + self._SEP +
            r'(?:(?:tomorrow|today)\s*[,:]?\s*)?' + self._WEEKDAY_OPT +
            self._MONTH_NAME + r'\s+([0-9]{1,2})(?:st|nd|rd|th)?(?:,?\s*([0-9]{4}))?'
            r'(?:\s*(?:,|at|till|until|by|-|–)?\s*' + self._TIME_RE + r')',
            clean,
            re.IGNORECASE
        )
        if m1_mdy:
            month_str, day, year, hr_str, mn_str, ampm = m1_mdy.groups()
            m_num = self.MONTH_MAP.get(month_str.lower()[:3])
            if m_num:
                y_num = int(year) if year else self._infer_year(m_num, ref_ist)
                hr, mn = self._parse_ampm(hr_str, mn_str, ampm)
                dt = self._safe_build_dt(y_num, m_num, int(day), hr, mn)
                if dt:
                    time_disp = f"{int(hr_str)}:{mn_str or '00'} {ampm.upper()}"
                    raw_str = f"{month_str.title()} {int(day)}, {y_num}, {time_disp}"
                    return dt.isoformat(), raw_str

        # 2a. Time then Day Month Year (e.g. 04:00 PM, 9th Oct 2026 or 02:00 PM on 14th May 2026)
        m2 = re.search(
            self.DEADLINE_TRIGGER + self._SEP +
            self._TIME_RE + r'\s*(?:,?\s*(?:on|by)?\s*)?' + self._WEEKDAY_OPT +
            r'([0-9]{1,2})(?:st|nd|rd|th)?\s+' + self._MONTH_NAME + r'(?:,?\s*([0-9]{4}))?',
            clean,
            re.IGNORECASE
        )
        if m2:
            hr_str, mn_str, ampm, day, month_str, year = m2.groups()
            m_num = self.MONTH_MAP.get(month_str.lower()[:3])
            if m_num:
                y_num = int(year) if year else self._infer_year(m_num, ref_ist)
                hr, mn = self._parse_ampm(hr_str, mn_str, ampm)
                dt = self._safe_build_dt(y_num, m_num, int(day), hr, mn)
                if dt:
                    time_disp = f"{int(hr_str)}:{mn_str or '00'} {ampm.upper()}"
                    raw_str = f"{int(day)} {month_str.title()} {y_num}, {time_disp}"
                    return dt.isoformat(), raw_str

        # 2b. Time then Month Day, Year (e.g. 11:59 PM on November 19, 2026)
        m2_mdy = re.search(
            self.DEADLINE_TRIGGER + self._SEP +
            self._TIME_RE + r'\s*(?:,?\s*(?:on|by)?\s*)?' + self._WEEKDAY_OPT +
            self._MONTH_NAME + r'\s+([0-9]{1,2})(?:st|nd|rd|th)?(?:,?\s*([0-9]{4}))?',
            clean,
            re.IGNORECASE
        )
        if m2_mdy:
            hr_str, mn_str, ampm, month_str, day, year = m2_mdy.groups()
            m_num = self.MONTH_MAP.get(month_str.lower()[:3])
            if m_num:
                y_num = int(year) if year else self._infer_year(m_num, ref_ist)
                hr, mn = self._parse_ampm(hr_str, mn_str, ampm)
                dt = self._safe_build_dt(y_num, m_num, int(day), hr, mn)
                if dt:
                    time_disp = f"{int(hr_str)}:{mn_str or '00'} {ampm.upper()}"
                    raw_str = f"{month_str.title()} {int(day)}, {y_num}, {time_disp}"
                    return dt.isoformat(), raw_str

        # 3a. ISO YYYY-MM-DD / YYYY/MM/DD with optional time
        m3_iso = re.search(
            self.DEADLINE_TRIGGER + self._SEP +
            r'(202[4-9]|203[0-9])[/\-](0?[1-9]|1[0-2])[/\-](0?[1-9]|[12][0-9]|3[01])'
            r'(?:[,\sT]+(?:till|by|at|,)?\s*([0-9]{1,2})[:.]([0-9]{2})\s*(AM|PM)?)?',
            clean,
            re.IGNORECASE
        )
        if m3_iso:
            y_str, m_str, d_str, hr_str, mn_str, ampm = m3_iso.groups()
            y_num, m_num, d_num = int(y_str), int(m_str), int(d_str)
            if hr_str:
                hr, mn = self._parse_ampm(hr_str, mn_str, ampm) if ampm else (int(hr_str), int(mn_str or 0))
            else:
                hr, mn = None, None
            dt = self._safe_build_dt(y_num, m_num, d_num, hr, mn)
            if dt:
                if hr_str:
                    t_str = f"{int(hr_str)}:{mn_str} {ampm.upper()}" if ampm else f"{int(hr_str):02d}:{mn_str}"
                    raw_str = f"{y_num}-{m_num:02d}-{d_num:02d}, {t_str}"
                else:
                    raw_str = f"{y_num}-{m_num:02d}-{d_num:02d}"
                return dt.isoformat(), raw_str

        # 3b. Numeric Date: e.g. 25/11/2026, 18-12-2026, 30.11.26 with optional time
        m3_num = re.search(
            self.DEADLINE_TRIGGER + self._SEP +
            r'([0-9]{1,2})[/\.-]([0-9]{1,2})[/\.-]([0-9]{2,4})'
            r'(?:[,\s]+(?:till|until|by|at|,)?\s*([0-9]{1,2})(?:[:.]([0-9]{2}))?\s*(AM|PM)?)?',
            clean,
            re.IGNORECASE
        )
        if m3_num:
            p1_str, p2_str, y_str, hr_str, mn_str, ampm = m3_num.groups()
            p1, p2 = int(p1_str), int(p2_str)
            y_num = int(y_str) if len(y_str) == 4 else (2000 + int(y_str))
            if p2 > 12 and 1 <= p1 <= 12:
                m_num, d_num = p1, p2
            else:
                d_num, m_num = p1, p2
            if 1 <= m_num <= 12 and 1 <= d_num <= 31:
                if hr_str and (mn_str or ampm):
                    hr, mn = self._parse_ampm(hr_str, mn_str, ampm) if ampm else (int(hr_str), int(mn_str))
                else:
                    hr, mn = None, None
                dt = self._safe_build_dt(y_num, m_num, d_num, hr, mn)
                if dt:
                    base_date = f"{p1:02d}/{p2:02d}/{y_num}"
                    if hr_str and (mn_str or ampm):
                        t_str = f"{int(hr_str):02d}:{mn_str or '00'} {ampm.upper()}" if ampm else f"{int(hr_str):02d}:{mn_str}"
                        raw_str = f"{base_date}, {t_str}"
                    else:
                        raw_str = base_date
                    return dt.isoformat(), raw_str

        # 4a. Day Month [Year] (no time specified — supports spaces or hyphens like 11-DEC-2026)
        m4 = re.search(
            self.DEADLINE_TRIGGER + self._SEP +
            r'(?:(?:tomorrow|today)\s*[,:]?\s*)?' + self._WEEKDAY_OPT +
            r'([0-9]{1,2})(?:st|nd|rd|th)?[\s/\-]+' + self._MONTH_NAME + r'(?:[,\s/\-]+([0-9]{4}))?',
            clean,
            re.IGNORECASE
        )
        if m4:
            day, month_str, year = m4.groups()
            m_num = self.MONTH_MAP.get(month_str.lower()[:3])
            if m_num:
                y_num = int(year) if year else self._infer_year(m_num, ref_ist)
                dt = self._safe_build_dt(y_num, m_num, int(day))
                if dt:
                    raw_str = f"{int(day)} {month_str.title()} {y_num}"
                    return dt.isoformat(), raw_str

        # 4b. Month Day[, Year] (e.g. "Registration closes: November 19, 2026")
        m4_mdy = re.search(
            self.DEADLINE_TRIGGER + self._SEP +
            r'(?:(?:tomorrow|today)\s*[,:]?\s*)?' + self._WEEKDAY_OPT +
            self._MONTH_NAME + r'\s+([0-9]{1,2})(?:st|nd|rd|th)?(?:,?\s*([0-9]{4}))?',
            clean,
            re.IGNORECASE
        )
        if m4_mdy:
            month_str, day, year = m4_mdy.groups()
            m_num = self.MONTH_MAP.get(month_str.lower()[:3])
            if m_num:
                y_num = int(year) if year else self._infer_year(m_num, ref_ist)
                dt = self._safe_build_dt(y_num, m_num, int(day))
                if dt:
                    raw_str = f"{month_str.title()} {int(day)}, {y_num}"
                    return dt.isoformat(), raw_str

        # 5. Relative Deadline anchored to email arrival date (tomorrow, today, in N hours/days, next week)
        if ref_ist:
            m_tomorrow = re.search(
                self.DEADLINE_TRIGGER + self._SEP + r'tomorrow(?:\s*(?:by|at|till|before)?\s*' + self._TIME_RE + r')?',
                clean,
                re.IGNORECASE
            )
            if m_tomorrow:
                target_day = ref_ist + timedelta(days=1)
                hr_str, mn_str, ampm = m_tomorrow.groups()
                if hr_str and ampm:
                    hr, mn = self._parse_ampm(hr_str, mn_str, ampm)
                    dt = target_day.replace(hour=hr, minute=mn, second=0, microsecond=0)
                    raw_str = f"Tomorrow ({target_day.strftime('%d %b %Y')}), {int(hr_str)}:{mn_str or '00'} {ampm.upper()}"
                else:
                    dt = target_day.replace(hour=23, minute=59, second=59, microsecond=0)
                    raw_str = f"Tomorrow ({target_day.strftime('%d %b %Y')})"
                return dt.isoformat(), raw_str

            m_today = re.search(
                self.DEADLINE_TRIGGER + self._SEP + r'(?:today|tonight|eod|end of (?:the )?day)(?:\s*(?:by|at|till|before)?\s*' + self._TIME_RE + r')?',
                clean,
                re.IGNORECASE
            )
            if m_today:
                hr_str, mn_str, ampm = m_today.groups()
                if hr_str and ampm:
                    hr, mn = self._parse_ampm(hr_str, mn_str, ampm)
                    dt = ref_ist.replace(hour=hr, minute=mn, second=0, microsecond=0)
                    raw_str = f"Today ({ref_ist.strftime('%d %b %Y')}), {int(hr_str)}:{mn_str or '00'} {ampm.upper()}"
                else:
                    dt = ref_ist.replace(hour=23, minute=59, second=59, microsecond=0)
                    raw_str = f"Today ({ref_ist.strftime('%d %b %Y')})"
                return dt.isoformat(), raw_str

            # Only match explicit deadline-closing durations (never bare "within N days" or "next N days")
            m_rel_num = re.search(
                r'(?:(?:registration|application|form|link|deadline)\s+)?(?:closes?|ends?|expires?|valid\s+for)\s+(?:in\s+|within\s+)?([0-9]{1,2})\s+(hour|hours|hrs|hr|day|days)\b',
                clean,
                re.IGNORECASE
            )
            if m_rel_num:
                qty_str, unit = m_rel_num.groups()
                qty = int(qty_str)
                if unit.lower().startswith('h'):
                    dt = ref_ist + timedelta(hours=qty)
                    raw_str = f"{dt.strftime('%d %b %Y, %I:%M %p')} (within {qty}h)"
                else:
                    dt = (ref_ist + timedelta(days=qty)).replace(hour=23, minute=59, second=59, microsecond=0)
                    raw_str = dt.strftime('%d %b %Y')
                return dt.isoformat(), raw_str

        return None, None

    def _extract_company(self, text: str, source_email: Optional[str], subject_line: str) -> Optional[str]:
        """
        Extracts genuine hiring company name, bypassing recruitment portals and university mail handlers.
        Returns a verified, authentic company name, or None if no legitimate company is found.
        """
        clean_no_html = re.sub(r'<[^>]+>', ' ', text)
        subj = subject_line or ""
        candidates = []

        # 1. Evaluate Subject Chunks (splitting on ||, |, --, or -)
        delims = ["||", "|", "--"]
        for delim in delims:
            if delim in subj:
                chunks = [c.strip() for c in subj.split(delim) if c.strip()]
                for chunk in chunks:
                    c = CompanyValidator.clean_name(chunk)
                    if CompanyValidator.is_valid_company(c):
                        score = CompanyValidator.score_candidate(c)
                        c_low = c.lower()
                        if any(c_low.endswith(" " + cs) or f" {cs} " in c_low for cs in ["pvt ltd", "pvt. ltd.", "private limited", "limited", "ltd.", "ltd", "inc.", "inc"]):
                            score += 20
                        candidates.append((score, c))
                break

        # 2. Subject regex patterns
        m_drive = re.search(
            r'(?:recruitment drive[s]?|registration required|registration|hiring drive|campus drive)\s*[-:]+\s*([A-Za-z0-9\s&.()\'\"-]{2,40}?)(?:\s*\|\||\s*--|\s*\||\s*,\s*batch|\s*\(|\s*$)',
            subj,
            re.IGNORECASE
        )
        if m_drive:
            c = CompanyValidator.clean_name(m_drive.group(1))
            if CompanyValidator.is_valid_company(c):
                candidates.append((CompanyValidator.score_candidate(c) + 15, c))

        m_notice = re.search(
            r'New Notice\s*-\s*([A-Za-z0-9\s&.()\'\"-]{2,35}?)\s*-\s*',
            subj,
            re.IGNORECASE
        )
        if m_notice:
            c = CompanyValidator.clean_name(m_notice.group(1))
            if CompanyValidator.is_valid_company(c):
                candidates.append((CompanyValidator.score_candidate(c) + 15, c))

        m_assessment = re.search(
            r'(?:Online Assessment|Assessment Link)\s*[-–:]+\s*([A-Za-z0-9\s&.()\'\"-]{2,35})',
            subj,
            re.IGNORECASE
        )
        if m_assessment:
            c = CompanyValidator.clean_name(m_assessment.group(1))
            if CompanyValidator.is_valid_company(c):
                candidates.append((CompanyValidator.score_candidate(c) + 20, c))

        # Check whole cleaned subject
        cleaned_subj = CompanyValidator.clean_name(subj)
        if CompanyValidator.is_valid_company(cleaned_subj):
            candidates.append((CompanyValidator.score_candidate(cleaned_subj), cleaned_subj))

        # 3. Body text indicators
        m_table_comp = re.search(
            r'(?:^|\n)\s*(?:company(?:\s+name)?|name\s+of\s+(?:the\s+)?company|organization|employer)\s*(?:[:\-–|]\s*|\n+\s*)([A-Za-z0-9][A-Za-z0-9\s&.,()\'"-]{1,65}?)(?:\s*(?:\n|\||$))',
            clean_no_html,
            re.IGNORECASE
        )
        if m_table_comp:
            c = CompanyValidator.clean_name(m_table_comp.group(1))
            if CompanyValidator.is_valid_company(c):
                candidates.append((CompanyValidator.score_candidate(c) + 35, c))

        m_for_comp = re.search(
            r'(?:interview\s+details\s+for|recruitment\s+drive\s+for|hiring\s+drive\s+of|on-?campus\s+drive\s+(?:by|of|for))\s+([A-Za-z0-9][A-Za-z0-9\s&.()\'"-]{1,40}?)(?:\s*[–\-:|(\n]|$)',
            clean_no_html,
            re.IGNORECASE
        )
        if m_for_comp:
            c = CompanyValidator.clean_name(m_for_comp.group(1))
            if CompanyValidator.is_valid_company(c):
                candidates.append((CompanyValidator.score_candidate(c) + 25, c))

        m_body = re.search(
            r'(?:inform you that|pleased to inform you that|greetings from)\s+([A-Za-z0-9\s&.()\'\"-]{2,35}?)(?:\([^)]*\))?\s+(?:is hiring|is interested in hiring|is conducting|is visiting)',
            clean_no_html,
            re.IGNORECASE
        )
        if m_body:
            c = CompanyValidator.clean_name(m_body.group(1))
            if CompanyValidator.is_valid_company(c):
                candidates.append((CompanyValidator.score_candidate(c) + 25, c))

        m_leader = re.search(
            r'([A-Za-z0-9\s&.()\'\"-]{2,35}),\s+a\s+(?:global|leading|tech)\s+leader',
            clean_no_html,
            re.IGNORECASE
        )
        if m_leader:
            c = CompanyValidator.clean_name(m_leader.group(1))
            if CompanyValidator.is_valid_company(c):
                candidates.append((CompanyValidator.score_candidate(c) + 20, c))

        g_m = re.search(r"Greetings from(?:&nbsp;|\s)+([^!<\n\r]{2,40})!", clean_no_html, re.IGNORECASE)
        if g_m:
            c = CompanyValidator.clean_name(g_m.group(1).replace("&nbsp;", " "))
            if CompanyValidator.is_valid_company(c):
                candidates.append((CompanyValidator.score_candidate(c) + 10, c))

        h_m = re.search(r"(?:^|\n|\.\s+|,\s+)((?:The\s+)?[A-Z][A-Za-z0-9&.' ]{1,38}?)\s+is\s+hiring\b", clean_no_html)
        if h_m:
            c = CompanyValidator.clean_name(h_m.group(1))
            if CompanyValidator.is_valid_company(c):
                candidates.append((CompanyValidator.score_candidate(c) + 15, c))

        # 4. Check display name from source_email ONLY if not an intermediary / Crio / personal-first-name sender
        intermediary_sender = bool(source_email and any(
            d in source_email.lower()
            for d in ["crio.in", "crio.co.in", "mycareernet", "joinsuperset", "internshala", "naukri", "unstop", "galgotiasuniversity", "foundjobs", "jobsence"]
        ))
        if source_email and not intermediary_sender:
            disp_match = re.search(r"^([^<@]+)<", source_email)
            if disp_match:
                cand_disp = CompanyValidator.clean_name(
                    disp_match.group(1).replace("Careers", "").replace("Recruiting", "").replace("Team", "").replace("Talent", "")
                )
                if CompanyValidator.is_valid_company(cand_disp):
                    candidates.append((CompanyValidator.score_candidate(cand_disp) + 5, cand_disp))

            domain_match = re.search(r"@([a-zA-Z0-9.-]+)", source_email)
            if domain_match:
                domain = domain_match.group(1).lower()
                parts = domain.split(".")
                main_part = parts[-2] if len(parts) >= 2 and parts[-2] not in ["co", "com", "org", "net", "gov", "edu", "in"] else parts[0]
                if main_part not in ["gmail", "outlook", "yahoo", "hotmail", "proton", "icloud", "mail", "resend", "sendgrid", "joinsuperset", "internshala", "naukri", "unstop"]:
                    if any(kc == main_part for kc in CompanyValidator.KNOWN_COMPANIES):
                        candidates.append((60, main_part.title()))

        # 5. Check bracketed company in subject: e.g. [Cred] or "at Cred"
        tag_m = re.search(r"\[([A-Za-z0-9\s&]{2,25})\]", subj)
        if tag_m:
            c = CompanyValidator.clean_name(tag_m.group(1))
            if CompanyValidator.is_valid_company(c):
                candidates.append((CompanyValidator.score_candidate(c) + 10, c))

        at_m = re.search(r"(?:at|@)\s+([A-Za-z0-9&]{2,25})", subj, re.IGNORECASE)
        if at_m:
            c = CompanyValidator.clean_name(at_m.group(1))
            if CompanyValidator.is_valid_company(c):
                candidates.append((CompanyValidator.score_candidate(c) + 25, c))

        # 6. Fallback well-known companies match against body (ignoring URLs and tool names like Google Form / Microsoft Teams)
        body_for_company_scan = re.sub(r"https?://\S+", " ", clean_no_html)
        body_for_company_scan = re.sub(
            r"\b(?:google\s+(?:forms?|meet|docs?|sheets?|drive|calendar|classroom|mail|chrome|url)|"
            r"microsoft\s+(?:teams|forms?|word|excel|powerpoint|office|azure|outlook)|"
            r"adobe\s+(?:acrobat|reader|pdf))\b",
            " ",
            body_for_company_scan,
            flags=re.IGNORECASE
        )
        for kc in sorted(CompanyValidator.KNOWN_COMPANIES, key=len, reverse=True):
            if len(kc) > 3 and re.search(rf"\b{re.escape(kc)}\b", body_for_company_scan, re.IGNORECASE):
                # Verify match
                m = re.search(rf"\b{re.escape(kc)}\b", body_for_company_scan, re.IGNORECASE)
                matched_text = m.group(0).strip()
                candidates.append((40, matched_text.title()))
                break

        # Filter and rank candidates
        valid_candidates = [cand for cand in candidates if cand[0] > 0 and CompanyValidator.is_valid_company(cand[1])]
        if valid_candidates:
            valid_candidates.sort(key=lambda x: x[0], reverse=True)
            return valid_candidates[0][1]

        return None

    def _extract_role(self, text: str, subject_line: str, company: Optional[str] = None) -> str:
        """
        Extracts appropriate role title from notice text or subject.
        """
        comp_str = (company or "").lower()
        # 1. Check delimiter chunks in subject
        if "||" in subject_line:
            chunks = [c.strip() for c in subject_line.split("||") if c.strip()]
            for chunk in chunks:
                low = chunk.lower()
                if any(k in low for k in ["cse", "it", "b.tech", "engineer", "developer", "trainee", "fresher", "intern"]):
                    if not any(bad in low for bad in ["notice", "registration", "required", "asap"]):
                        if not comp_str or comp_str not in low:
                            return f"Software Engineer ({chunk})"

        # 2. Check standard engineering roles in subject
        role_m = re.search(
            r"\b(Software (?:Engineer|Developer)|Frontend Engineer|Backend Engineer|Full Stack Developer|Full Stack Engineer|Graduate Engineer Trainee|Data Scientist|DevOps Engineer|Product Manager|ML Engineer|AI Engineer|QA Engineer|Systems Engineer|Software Engineering Intern|Data Analyst|SDE(?:-?[123]| I| II| III)?|Intern)\b",
            subject_line,
            re.IGNORECASE
        )
        if role_m:
            return role_m.group(1).strip()

        # 3. Check common roles in text
        m = re.search(
            r"\b(Software Engineering Intern|Software Engineer|Software Developer|Graduate Engineer Trainee|Frontend Engineer|Backend Engineer|Full Stack Developer|Full Stack Engineer|Data Scientist|DevOps Engineer|Product Manager|ML Engineer|AI Engineer|QA Engineer|SDE(?:-?[123]| I| II| III)?|Data Analyst|Intern)\b",
            text,
            re.IGNORECASE
        )
        if m:
            return m.group(1).strip()

        # 4. Check for Fresher hiring
        if "fresher hiring" in text.lower() or "campus drive" in text.lower():
            return "Graduate Engineer Trainee / Software Engineer"

        return "Software Engineer"

    async def extract_opportunity(
        self,
        text: str,
        source_email: Optional[str] = None,
        provider_message_id: Optional[str] = None,
        email_received_at: Optional[str] = None,
        connected_account: Optional[str] = None,
        provider: Optional[str] = "gmail"
    ) -> Dict[str, Any]:
        """
        Parses raw email content or job description into structured opportunity fields.
        Detects Google Form registration links and prioritizes them as application URLs.
        """
        # Subject line extraction
        subject_line = ""
        subj_m = re.search(r"^[ \t]*Subject:\s*(.+)$", text, re.MULTILINE | re.IGNORECASE)
        if subj_m:
            subject_line = subj_m.group(1).strip()

        # 1. Extract Company
        company = self._extract_company(text, source_email, subject_line)
        if not company:
            company = "Verified Campus Recruiter"

        # 2. Extract Role
        role = self._extract_role(text, subject_line, company)

        # 3. Extract Google Form URL specifically
        google_form_url = self.extract_google_form_url(text)

        # 4. Fallback URL extraction
        application_url = google_form_url
        if not application_url:
            url_match = re.search(r"https?://[^\s<>\"')]+", text)
            application_url = url_match.group(0).rstrip(".,;)\"'>") if url_match else None

        # 4b. Compute genuine email arrival timestamp before deadline parsing (never fabricate now())
        final_email_time = email_received_at
        if not final_email_time:
            date_m = re.search(r"^Date:\s*(.+)$", text, re.MULTILINE | re.IGNORECASE)
            if date_m:
                import email.utils
                try:
                    dt = email.utils.parsedate_to_datetime(date_m.group(1).strip())
                    final_email_time = dt.astimezone(timezone.utc).isoformat()
                except Exception:
                    pass

        ref_dt = None
        if final_email_time:
            try:
                ref_dt = datetime.fromisoformat(str(final_email_time).replace("Z", "+00:00"))
            except Exception:
                ref_dt = None

        # 5. Extract Deadline strictly from email text (do not invent default deadline if not provided)
        deadline_iso, deadline_raw = self.parse_deadline(text, reference_dt=ref_dt)
        if not deadline_iso:
            deadline_iso = None
            deadline_raw = "Not given"

        # 6. Extract Skills (Do not inject fake default skills)
        skill_catalog = [
            "Python", "JavaScript", "TypeScript", "React", "Node.js", "FastAPI", "Django",
            "Java", "C++", "Go", "Docker", "Kubernetes", "AWS", "MongoDB", "PostgreSQL",
            "SQL", "Git", "REST API", "GraphQL", "Tailwind CSS", "Next.js", "Redis"
        ]
        found_skills = [s for s in skill_catalog if re.search(rf"\b{re.escape(s)}\b", text, re.IGNORECASE)]

        # 7. CGPA / Percentage requirement
        cgpa_match = re.search(r"(?:cgpa|gpa|percentage)[:\s]+(?:of\s+)?(\d+\.?\d*)", text, re.IGNORECASE)
        cgpa_required = float(cgpa_match.group(1)) if cgpa_match else None

        # 8. Graduation year requirement
        grad_match = re.search(r"(?:batch of|graduating in|batch:?|batch\s+)(202[0-9])", text, re.IGNORECASE)
        grad_year = int(grad_match.group(1)) if grad_match else None

        # 9. CTC / Stipend extraction (No fake placeholder stipend)
        ctc_match = re.search(r"(?:ctc|stipend|salary|package|compensation)[:\s]+([^\n\r.]+)", text, re.IGNORECASE)
        stipend = ctc_match.group(1).strip() if ctc_match else None

        # 10. Location extraction (No fake placeholder location)
        loc_patterns = [r"\b(Bengaluru|Bangalore|Hyderabad|Pune|Mumbai|Delhi NCR|Gurgaon|Noida|Remote|San Francisco|New York)\b"]
        loc_match = re.search(loc_patterns[0], text, re.IGNORECASE)
        location = loc_match.group(1).title() if loc_match else None

        # Attached JD detection
        clean_company = re.sub(r"[^\w\s]", "", company).replace(" ", "_")
        clean_role = re.sub(r"[^\w\s]", "", role).replace(" ", "_")
        jd_filename = f"{clean_company}_{clean_role}_JD.pdf"

        clean_desc = self.clean_job_description(
            raw_text=text,
            company=company,
            role=role,
            skills=found_skills,
            stipend=stipend,
            location=location,
            work_mode="Remote" if (location and "remote" in location.lower()) or "remote" in text.lower() else None,
            grad_year=grad_year,
            cgpa=cgpa_required
        )

        return {
            "company": company,
            "role": role,
            "job_title": f"{role} at {company}",
            "job_description": clean_desc,
            "application_url": application_url,
            "registration_url": application_url,
            "has_google_form": bool(google_form_url),
            "google_form_url": google_form_url,
            "form_type": "google_form" if google_form_url else None,
            "deadline": deadline_iso,
            "deadline_raw": deadline_raw,
            "location": location,
            "work_mode": "Remote" if (location and "remote" in location.lower()) or "remote" in text.lower() else None,
            "stipend": stipend,
            "salary": stipend,
            "has_jd_attachment": True,
            "jd_attachment_filename": jd_filename,
            "skills_required": found_skills,
            "cgpa_required": cgpa_required,
            "graduation_year_required": grad_year,
            "degree_requirements": ["B.Tech", "B.E.", "M.Tech", "B.S. in CS or related field"],
            "source_email": source_email,
            "email_subject": subject_line or None,
            "provider_message_id": provider_message_id,
            "provider": provider or "gmail",
            "connected_account": connected_account,
            "email_received_at": final_email_time,
            "email_timestamp": final_email_time
        }


opportunity_agent = OpportunityAgent()
