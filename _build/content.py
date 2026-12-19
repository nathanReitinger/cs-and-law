"""Course content for the CS&Law site (v2: built around the lecture slides).

Edit this file and run `python3 _build/build.py` to regenerate every page.
Strings are trusted HTML (write &amp; for a literal ampersand).

Sources: titles and readings come from the syllabus; the "tech" and "law" lines
(what each class covered on each side) were written from the slides, starting
from the instructor's notes; section names come from each deck's own agenda
slide; links come from the slides.
"""

COURSE = {
    "title": "Computer Science and the Law",
    "short": "CS&amp;Law",
    "code": "BUSCOM 615",
    "term": "Fall 2026",
    "school": "Northwestern Pritzker School of Law",
    "meets": "Tuesdays, 9:10&ndash;11:00 a.m.",
    "instructor": "Nathan Reitinger",
    "profile": "https://www.law.northwestern.edu/faculty/profiles/nathanreitinger/",
    "repo": "https://github.com/nathanReitinger/cs-and-law",
    "repo_slug": "nathanReitinger/cs-and-law",
    "branch": "main",
}


def R(t, a, s, u="", p="", note=""):
    """A reading: title, authors, source/cite, url, pages assigned."""
    return dict(t=t, a=a, s=s, u=u, p=p, note=note)


# ---------------------------------------------------------------------------
# Lectures. part/title/nick follow the syllabus headings; tech/law say what the
# class covered on each side, from the slides; desc is a
# short summary of the slides; note (optional) says where or when the class met
# and is shown on the syllabus; sections are (name from the deck's agenda
# slide, first slide). The backup slides at the end of decks 1 and 6 are not published.
# ---------------------------------------------------------------------------
CLASSES = [
    dict(
        n=1, date="2026-08-25", part="Law on law", title="Law on law", nick="", tech="The computing stack in thirty minutes, from hardware and bits to applications; the card game Spoons written as an algorithm",
        law="Why technical knowledge makes for better legal advice and arguments; how legal and computer-science scholarship differ; kinds of empirical legal papers",
        desc="Course overview; how legal scholarship and computer science scholarship differ; and the computing stack in thirty minutes, from hardware and bits through operating systems, programming languages, networks, APIs, and applications to the people who use them. The stack section ends with the card game Spoons written as an algorithm.",
        sections=[("Housekeeping", 2), ("Why take this course", 13), ("Setting the stage", 22), ("The stack", 40), ("Spoons", 80)],
        readings=[],
        material=[
            R("Archetypal Legal Scholarship: A Field Guide, 2d Edition", "Martha Minow &amp; Susannah Barton Tobin", "71 J. Legal Educ. 494 (2022)", "https://jle.aals.org/home/vol71/iss3/7/"),
            R("Toward a New Legal Empiricism: Empirical Legal Studies and New Legal Realism", "Mark C. Suchman &amp; Elizabeth Mertz", "6 Ann. Rev. L. &amp; Soc. Sci. 555 (2010)", "https://doi.org/10.1146/annurev.lawsocsci.093008.131617"),
            R("Alternate Universes: Academic Publishing in Computer Science vs. Law", "Steven M. Bellovin", "SMBlog (Dec. 6, 2013)", "https://www.cs.columbia.edu/~smb/blog/2013-12/2013-12-06.html"),
        ],
        media=[
            R("Explained, &ldquo;Coding&rdquo; (season 2, episode 5)", "Vox Media", "Netflix (2019)", "https://www.netflix.com/title/80216752"),
            R("AlphaGo", "Greg Kohs, dir.", "Documentary (2017)", "https://www.youtube.com/watch?v=WXuK6gekU1Y"),
            R("The Thinking Game", "Greg Kohs, dir.", "Documentary (2024)", "https://www.youtube.com/watch?v=d95J8yzvjbQ"),
            R("Scaling Laws: The Ivory Tower and AI", "Kevin Frazier, Gus Hurwitz &amp; Neil Chilson", "Lawfare podcast (Sept. 30, 2025)", "https://www.lawfaremedia.org/article/scaling-laws--the-ivory-tower-and-ai-(live-from-ihs's-technology--liberalism--and-abundance-conference)"),
        ],
        optional=[],
    ),
    dict(
        n=2, date="2026-09-01", part="CS on law", title="Data/privacy (a)", nick="", tech="Bits and data types; a program&rsquo;s pieces (variables, true-or-false values, if-statements); COMPAS as a decision tree and a confusion matrix",
        law="The law of the horse; disparate impact under Title VII; accountable algorithms; <i>Riley v. California</i> and the Fourth Amendment",
        desc="Easterbrook's &ldquo;law of the horse&rdquo;; data basics in a Python notebook; COMPAS as a decision tree and a confusion matrix; disparate impact; accountable algorithms; and <i>Riley v. California</i>.",
        sections=[("Law of the Horse", 4), ("Data Basics", 11), ("COMPAS", 15), ("Disparate Impact", 37), ("Accountable Algorithms", 45), ("Riley v. CA", 56)],
        readings=[
            R("Cyberspace and the Law of the Horse", "Frank H. Easterbrook", "1996 U. Chi. Legal F. 207", "https://chicagounbound.uchicago.edu/uclf/vol1996/iss1/7/", p="full paper"),
            R("Introduction to Computation and Programming Using Python: With Application to Computational Modeling and Understanding Data", "John V. Guttag", "MIT Press (3d ed. 2021)", "https://mitpress.mit.edu/9780262542364/introduction-to-computation-and-programming-using-python/", p="9&ndash;47 (skim)"),
            R("Big Data's Disparate Impact", "Solon Barocas &amp; Andrew D. Selbst", "104 Calif. L. Rev. 671 (2016)", "https://doi.org/10.15779/Z38BG31", p="full paper"),
            R("Artificial Intelligence Law", "Margot E. Kaminski, Paul Ohm &amp; Andrew D. Selbst", "Foundation Press (2026)", "https://faculty.westacademic.com/Book/Detail?id=358012", p="35&ndash;57"),
            R("Accountable Algorithms", "Joshua A. Kroll, Joanna Huey, Solon Barocas, Edward W. Felten, Joel R. Reidenberg, David G. Robinson &amp; Harlan Yu", "165 U. Pa. L. Rev. 633 (2017)", "https://pennlawreview.com/2017/02/23/accountable-algorithms/", p="633&ndash;77"),
            R("Riley v. California", "", "573 U.S. 373 (2014)", "https://www.law.cornell.edu/supremecourt/text/13-132", p="full opinion"),
        ],
        material=[], media=[],
        optional=[
            R("Code: Version 2.0", "Lawrence Lessig", "Basic Books (2006)", "https://archive.org/details/Code2.0"),
            R("Why (Special Agent) Johnny (Still) Can't Encrypt: A Security Analysis of the APCO Project 25 Two-Way Radio System", "Sandy Clark, Travis Goodspeed, Perry Metzger, Zachary Wasserman, Kevin Xu &amp; Matt Blaze", "20th USENIX Security Symposium (2011)", "https://www.usenix.org/conference/usenix-security-11/why-special-agent-johnny-still-cant-encrypt-security-analysis-apco"),
        ],
    ),
    dict(
        n=3, date="2026-09-08", part="CS on law", title="Data/privacy (b)", nick="", tech="Databases and SQL; re-identifying &ldquo;anonymous&rdquo; data by joining tables; k-anonymity, synthetic data, secure multi-party computation, and differential privacy",
        law="Privacy torts; HIPAA and the Video Privacy Protection Act; anonymous data under the GDPR; what counts as personally identifiable information",
        desc="Databases and SQL in a notebook; why storing and sharing data creates privacy problems; legal responses (torts, HIPAA, the VPPA, GDPR access requests, PII 2.0) and technical ones (k-anonymity, synthetic data, secure multi-party computation, differential privacy); and ideas for paper projects.",
        sections=[("DBMS", 3), ("Data Problems", 9), ("Law/Tech Solutions", 23), ("Project Proposal Ideas", 61)],
        readings=[
            R("Weaving Technology and Policy Together to Maintain Confidentiality", "Latanya Sweeney", "25 J.L. Med. &amp; Ethics 98 (1997)", "https://doi.org/10.1111/j.1748-720X.1997.tb01885.x", p="98&ndash;102"),
            R("Privacy and Synthetic Datasets", "Steven M. Bellovin, Preetam K. Dutta &amp; Nathan Reitinger", "22 Stan. Tech. L. Rev. 1 (2019)", "https://law.stanford.edu/publications/privacy-and-synthetic-datasets/", p="9&ndash;21"),
            R("Broken Promises of Privacy: Responding to the Surprising Failure of Anonymization", "Paul Ohm", "57 UCLA L. Rev. 1701 (2010)", "https://www.uclalawreview.org/broken-promises-of-privacy-responding-to-the-surprising-failure-of-anonymization-2/", p="full paper"),
            R("Towards Formalizing the GDPR's Notion of Singling Out", "Aloni Cohen &amp; Kobbi Nissim", "117 Proc. Nat'l Acad. Sci. 8344 (2020)", "https://doi.org/10.1073/pnas.1914598117", p="8344&ndash;47"),
            R("The PII Problem: Privacy and a New Concept of Personally Identifiable Information", "Paul M. Schwartz &amp; Daniel J. Solove", "86 N.Y.U. L. Rev. 1814 (2011)", "https://nyulawreview.org/issues/volume-86-number-6/the-pii-problem-privacy-and-a-new-concept-of-personally-identifiable-information/", p="1814&ndash;47"),
        ],
        material=[], media=[],
        optional=[
            R("Database System Concepts", "Abraham Silberschatz, Henry F. Korth &amp; S. Sudarshan", "McGraw-Hill (7th ed. 2020)", "https://www.db-book.com/", p="1&ndash;29, 65&ndash;79"),
        ],
    ),
    dict(
        n=4, date="2026-09-15", part="CS on law", title="Internet (a)", nick="", tech="Protocols: one web page served from a laptop and traced packet by packet in Wireshark (TCP, then HTTP)",
        law="Section 230: <i>Stratton Oakmont v. Prodigy</i>, the text of &sect;&nbsp;230(c), <i>Roommates.com</i>, and <i>Moody v. NetChoice</i>",
        desc="How data moves over the internet: protocols, and one web page served from a laptop and captured in Wireshark (the handshake, the request, the response). Then Section 230: Prodigy and Stratton Oakmont, the text of &sect;&nbsp;230(c), a class pizza poll, <i>Roommates.com</i>, and <i>Moody v. NetChoice</i>.",
        sections=[("The Internet", 4), ("Section 230", 40), ("Conclusion", 64)],
        readings=[
            R("Computer Networking: A Top-Down Approach", "James F. Kurose &amp; Keith W. Ross", "Pearson (8th ed. 2021)", "https://www.pearson.com/en-us/subject-catalog/p/computer-networking/P200000003334/9780135928615", p="1&ndash;64 (skim)"),
            R("The Future of the Internet&mdash;And How to Stop It", "Jonathan Zittrain", "Yale Univ. Press (2008)", "https://futureoftheinternet.org/download/", p="11&ndash;18, 36&ndash;61"),
            R("Fair Housing Council of San Fernando Valley v. Roommates.com, LLC", "", "521 F.3d 1157 (9th Cir. 2008) (en banc)", "https://cdn.ca9.uscourts.gov/datastore/opinions/2008/04/02/0456916.pdf", p="full opinion"),
            R("Moody v. NetChoice, LLC", "", "603 U.S. 707 (2024)", "https://www.supremecourt.gov/opinions/23pdf/22-277_d18f.pdf", p="full opinion"),
            R("An Overview of the United States' Section 230 Internet Immunity", "Eric Goldman", "in The Oxford Handbook of Online Intermediary Liability (Giancarlo Frosio ed., 2020)", "https://papers.ssrn.com/sol3/papers.cfm?abstract_id=3306737", p="full paper"),
        ],
        material=[], media=[],
        optional=[
            R("Internet Law: Cases &amp; Materials", "Eric Goldman", "Casebook (2026 ed.)", "https://blog.ericgoldman.org/archives/2026/07/announcing-the-2026-edition-of-my-internet-law-casebook.htm", p="300&ndash;58"),
        ],
    ),
    dict(
        n=5, date="2026-09-22", part="CS on law", title="Internet (b)", nick="", tech="Online tracking: cookies (stateful) and fingerprinting (stateless), measured across a million websites",
        law="Privacy law as a response to technology: the 1890 right to privacy, HIPAA, privacy self-management (notice and choice), and the GDPR",
        desc="Privacy law as a response to technology: the 1890 right to privacy and the Kodak camera; HIPAA; privacy self-management and the cost of reading privacy policies; online tracking and fingerprinting; and the GDPR, with a store demo that compares a notice-and-choice version with a GDPR version.",
        sections=[("We have a problem", 6), ("HIPAA", 16), ("Privacy Self-Management", 31), ("Online Tracking", 42), ("GDPR", 56), ("Systematization of Knowledge", 69), ("Is it working?", 77)],
        readings=[
            R("Online Tracking: A 1-Million-Site Measurement and Analysis", "Steven Englehardt &amp; Arvind Narayanan", "ACM CCS 2016, at 1388", "https://www.cs.princeton.edu/~arvindn/publications/OpenWPM_1_million_site_tracking_measurement.pdf", p="Introduction; background"),
            R("SoK: Technical Implementation and Human Impact of Internet Privacy Regulations", "Eleanor Birrell, Jay Rodolitz, Angel Ding, Jenna Lee, Emily McReynolds, Jevan Hutson &amp; Ada Lerner", "2024 IEEE Symposium on Security and Privacy 673", "https://digitalcommons.law.uw.edu/faculty-articles/1104/", p="Introduction; discussion"),
            R("Privacy Law: Cases and Materials", "Matthew B. Kugler", "3d ed. (2026), free online", "https://www.privacycasebook.com/", p="1&ndash;9, 359&ndash;82"),
            R("An American's Guide to the GDPR", "Meg Leta Jones &amp; Margot E. Kaminski", "98 Denv. L. Rev. 93 (2020)", "https://scholar.law.colorado.edu/faculty-articles/1828/", p="full paper"),
            R("Introduction: Privacy Self-Management and the Consent Dilemma", "Daniel J. Solove", "126 Harv. L. Rev. 1880 (2013)", "https://papers.ssrn.com/sol3/papers.cfm?abstract_id=2171018", p="full paper"),
            R("The New Privacy Law", "Ari Ezra Waldman", "55 U.C. Davis L. Rev. Online 19 (2021)", "https://lawreview.law.ucdavis.edu/archives/55/online/new-privacy-law", p="full paper"),
        ],
        material=[],
        media=[
            R("LNP504: The Politics of Intellectual Shame", "Tim Pritlove &amp; Linus Neumann, with Meredith Whittaker", "Logbuch:Netzpolitik podcast (Oct. 17, 2024)", "https://logbuch-netzpolitik.de/lnp504-the-politics-of-intellectual-shame"),
        ],
        optional=[
            R("Dark Patterns at Scale: Findings from a Crawl of 11K Shopping Websites", "Arunesh Mathur et al.", "3 Proc. ACM Hum.-Comput. Interact. (CSCW) art. 81 (2019)", "https://doi.org/10.1145/3359183"),
            R("An Introduction to the California Consumer Privacy Act (CCPA)", "Eric Goldman", "Working paper (2018, updated 2020)", "https://papers.ssrn.com/sol3/papers.cfm?abstract_id=3211013"),
        ],
    ),
    dict(
        n=6, date="2026-09-29", part="CS on law", title="Machine Learning (a)", nick="the &ldquo;wow, this is going great&rdquo; class", tech="What machine learning is (models, weights, training, overfitting); one problem solved three ways in a group coding lab; a convolutional network that reads handwritten digits",
        law="Predicting the Supreme Court: formalism and realism, the attitudinal model, and machine-learning forecasts of the Court",
        desc="What machine learning is: a short history of AI; the terms (model, weights, training, benchmarks, overfitting, fine-tuning); a group coding exercise that solves one problem three ways; a convolutional network that reads handwritten digits; and studies that predict Supreme Court decisions.",
        sections=[("What is AI", 7), ("AI Practically", 34), ("Use case (SCOTUS)", 54)],
        readings=[
            R("Artificial Intelligence Is Like a Perpetual Stew", "Nathan Reitinger", "73 Am. U. L. Rev. 1535 (2024)", "https://aulawreview.org/wp-content/uploads/2024/09/Reitinger.to_.Printer.pdf", p="1550&ndash;61"),
            R("Playing with the Data: What Legal Scholars Should Learn About Machine Learning", "David Lehr &amp; Paul Ohm", "51 U.C. Davis L. Rev. 653 (2017)", "https://lawreview.law.ucdavis.edu/sites/g/files/dgvnsk15026/files/media/documents/51-2_Lehr_Ohm.pdf", p="669&ndash;702"),
            R("A General Approach for Predicting the Behavior of the Supreme Court of the United States", "Daniel Martin Katz, Michael J. Bommarito II &amp; Josh Blackman", "12 PLOS ONE e0174698 (2017)", "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0174698", p="full paper"),
            R("The Predictable Court: Lessons from Algorithmic Forecasting", "Edward H. Stiglitz", "Working paper (Apr. 27, 2026)", "https://doi.org/10.2139/ssrn.6660918", p="6&ndash;26"),
        ],
        material=[], media=[],
        optional=[
            R("Machines of Loving Grace: How AI Could Transform the World for the Better", "Dario Amodei", "Essay (Oct. 2024)", "https://darioamodei.com/essay/machines-of-loving-grace"),
            R("Situational Awareness: The Decade Ahead", "Leopold Aschenbrenner", "Essay series (June 2024)", "https://situational-awareness.ai/"),
            R("Deep Learning for Coders with fastai and PyTorch: AI Applications Without a PhD", "Jeremy Howard &amp; Sylvain Gugger", "O'Reilly Media (2020)", "https://course.fast.ai/Resources/book.html", p="3&ndash;56"),
        ],
    ),
    dict(
        n=7, date="2026-10-06", part="CS on law", title="Machine Learning (b)", nick="the &ldquo;uh oh&rdquo; class", tech="Memorization: whether models copy their training data, and how a study of diffusion models measures copying",
        law="Copyright and machine learning (the Copyright Clause; 17 U.S.C. &sect;&sect; 102 and 106); using AI in legal writing",
        desc="Copyright basics (Article I, Section 8, Clause 8; 17 U.S.C. &sect;&sect; 102 and 106); where copyright problems arise in machine learning; whether models memorize, and how a diffusion-model paper measures copying; and using AI in legal writing.",
        sections=[("Re-cap", 4), ("Copyright", 17), ("ML Problems", 24), ("Writing", 42)],
        readings=[
            R("Understanding and Mitigating Copying in Diffusion Models", "Gowthami Somepalli, Vasu Singla, Micah Goldblum, Jonas Geiping &amp; Tom Goldstein", "36 NeurIPS 47783 (2023)", "https://arxiv.org/abs/2305.20086", p="full paper"),
            R("The Files Are in the Computer: On Copyright, Memorization, and Generative AI", "A. Feder Cooper &amp; James Grimmelmann", "100 Chi.-Kent L. Rev. 141 (2025)", "https://scholarship.kentlaw.iit.edu/cklawreview/vol100/iss1/9/", p="156&ndash;99"),
            R("Copyright Law in the Age of AI", "Matthew Sag", "Casebook (2026 ed., v1.2), free online", "https://aicopyright.ai/pdf/Copyright-Law-in-the-Age-of-AI-2026-v1.2.pdf", p="15&ndash;45, 521&ndash;56"),
        ],
        material=[],
        media=[
            R("&ldquo;Heart on My Sleeve&rdquo;", "Ghostwriter977", "AI-generated song (2023)", "https://en.wikipedia.org/wiki/Heart_on_My_Sleeve_(Ghostwriter977_song)"),
            R("Leopold Aschenbrenner: 2027 AGI, China/US Super-Intelligence Race, &amp; the Return of History", "Dwarkesh Patel", "Dwarkesh Podcast (June 4, 2024)", "https://www.youtube.com/watch?v=zdbVtZIn9IM"),
        ],
        optional=[
            R("Artificial Intelligence Law", "Margot E. Kaminski, Paul Ohm &amp; Andrew D. Selbst", "Foundation Press (2026)", "https://faculty.westacademic.com/Book/Detail?id=358012", p="327&ndash;95"),
        ],
    ),
    dict(
        n=8, date="2026-10-13", part="CS on law", title="Security (a)", nick="", tech="Encryption: cipher text, threat models, symmetric and public-key encryption, and agreeing on a key in public",
        law="The going-dark debate, from the 1990s crypto wars and the Clipper chip to <i>Apple v. FBI</i>; compelled decryption under the Fifth Amendment",
        desc="Encryption, in a notebook; the going-dark debate, from the 1990s crypto wars and the Clipper chip to <i>Apple v. FBI</i> and <i>Keys Under Doormats</i>; and compelled decryption under the Fifth Amendment.",
        note="This class met online.",
        sections=[("Encryption", 6), ("Going Dark", 10), ("Fifth Amendment", 73)],
        readings=[
            R("Compelled Decryption and the Fifth Amendment: Exploring the Technical Boundaries", "Aloni Cohen &amp; Sunoo Park", "32 Harv. J.L. &amp; Tech. 169 (2018)", "https://jolt.law.harvard.edu/assets/articlePDFs/v32/32HarvJLTech169.pdf", p="full paper"),
            R("Keys Under Doormats: Mandating Insecurity by Requiring Government Access to All Data and Communications", "Harold Abelson et al.", "1 J. Cybersecurity 69 (2015)", "https://doi.org/10.1093/cybsec/tyv009", p="full paper"),
            R("Protecting Cryptography Against Compelled Self-Incrimination", "Sarah Scheffler &amp; Mayank Varia", "30th USENIX Security Symposium 591 (2021)", "https://www.usenix.org/conference/usenixsecurity21/presentation/scheffler", p="&sect;&sect; 3&ndash;3.2"),
        ],
        material=[],
        media=[
            R("Keynote: AI, Encryption, and the Sins of the 90s", "Meredith Whittaker", "NDSS Symposium (Feb. 27, 2024)", "https://www.ndss-symposium.org/ndss2024/keynote-meredith-whittaker/"),
        ],
        optional=[
            R("Encryption Workarounds", "Orin S. Kerr &amp; Bruce Schneier", "106 Geo. L.J. 989 (2018)", "https://www.law.georgetown.edu/georgetown-law-journal/wp-content/uploads/sites/26/2018/07/Encryption-Workarounds.pdf", p="993&ndash;96"),
            R("Actions Speak Louder Than Words: Compelled Biometric Decryption Is a Testimonial Act", "Aubrey Zimmerling", "Note, 100 Wash. U. L. Rev. 825 (2023)", "https://washulawreview.org/actions-speak-louder-than-words-compelled-biometric-decryption-is-a-testimonial-act/"),
            R("Encryption and Globalization", "Peter Swire &amp; Kenesa Ahmad", "13 Colum. Sci. &amp; Tech. L. Rev. 416 (2012)", "https://doi.org/10.7916/stlr.v13i2.3964"),
        ],
    ),
    dict(
        n=9, date="2026-11-05", part="CS on law", title="Security (b)", nick="", tech="Hacking: dialing in to a simulated 1986 computer, a stack-smashing buffer overflow step by step, and the Morris worm",
        law="The Computer Fraud and Abuse Act: trespass to chattels, <i>Van Buren v. United States</i>, robots.txt, and federal prosecutions by year",
        desc="What counts as hacking: a dial-in to a simulated 1986 computer, hacker culture (Phrack, PoC||GTFO), a step-through of a stack-smashing attack, and a class poll. Then the CFAA: trespass to chattels, &ldquo;Reflections on Trusting Trust,&rdquo; the Morris worm, <i>Van Buren</i>, robots.txt, and federal computer-fraud prosecutions by year.",
        note="A make-up class, moved from October 20.",
        sections=[("Hacking (?)", 3), ("Van Buren", 23), ("Where do we go from here", 60)],
        readings=[
            R("Smashing the Stack for Fun and Profit", "Aleph One", "Phrack, vol. 7, no. 49, file 14 (1996)", "https://phrack.org/issues/49/smashing-the-stack-for-fun-and-profit", p="through buffer overflows"),
            R("The Internet Worm Program: An Analysis", "Eugene H. Spafford", "19 ACM SIGCOMM Comput. Commc'n Rev. 17 (1989)", "https://dl.acm.org/doi/10.1145/66093.66095", p="17&ndash;24, 43&ndash;45"),
            R("Focusing the CFAA in Van Buren", "Orin S. Kerr", "2021 Sup. Ct. Rev. 155 (2022)", "https://papers.ssrn.com/sol3/papers.cfm?abstract_id=4018772", p="full paper"),
            R("Reflections on Trusting Trust", "Ken Thompson", "27 Commc'ns ACM 761 (1984)", "https://doi.org/10.1145/358198.358210", p="full paper"),
        ],
        material=[], media=[],
        optional=[
            R("Cybercrime's Scope: Interpreting &ldquo;Access&rdquo; and &ldquo;Authorization&rdquo; in Computer Misuse Statutes", "Orin S. Kerr", "78 N.Y.U. L. Rev. 1596 (2003)", "https://nyulawreview.org/issues/volume-78-number-5/cybercrimes-scope-interpreting-access-and-authorization-in-computer-misuse-statutes/"),
            R("Why Offensive Security Needs Engineering Textbooks: Or, How to Avoid a Replay of &ldquo;Crypto Wars&rdquo; in Security Research", "Sergey Bratus, Iv&aacute;n Arce, Michael E. Locasto &amp; Stefano Zanero", ";login:, Aug. 2014, at 6", "https://www.usenix.org/publications/login/august14/bratus", p="full paper"),
        ],
    ),
]

# Cases and papers on the slides that are not on the reading list.
DISCUSSED = {
    5: [R("The Cost of Reading Privacy Policies", "Aleecia M. McDonald &amp; Lorrie Faith Cranor", "4 I/S: J.L. &amp; Pol'y for Info. Soc'y 543 (2008)", "https://kb.osu.edu/handle/1811/72839")],
    9: [R("Van Buren v. United States", "", "593 U.S. 374 (2021)", "https://www.supremecourt.gov/opinions/20pdf/593us2r42_n7ip.pdf")],
}
for _c in CLASSES:
    _c["discussed"] = DISCUSSED.get(_c["n"], [])

# ---------------------------------------------------------------------------
# Demos, notebooks, sites, activities, and media used in class.
#   kind: demo (runs on this site), notebook (opens in Google Colab), site (a
#         live website), archive (an archived site), activity (in the room),
#         video. Demos, notebooks, and sites are listed under All demos.
#   slides: where it appears in the lecture's deck; at: the slide it is
#   introduced on. slides=[] means it is not on the slides (from the
#   course's week folder; see `folder`).
#   what: what it is. teaches: what it teaches, and why the lecture uses it,
#   from the slides and the demo's README. inclass: how it was used in class.
#   sessions: a hosted classroom app with class sessions.
# ---------------------------------------------------------------------------
HOSTED = "nathan-reitinger.workers.dev"
SESSIONS_NOTE = ("Open the site and start a class session from the bar at the bottom of the page. Students join with the session&rsquo;s link, "
                 "five-character code, or QR code, and each class gets its own copy. Without a session, everyone shares the public copy, "
                 "which is emptied every day. No instructor login is needed: whoever starts a class session is its instructor.")
# Instructor access. The user: "some have instructor login, which can be shared with a future instructor if they email me."
# Only Gandalf's answer key has a shared password (a Cloudflare secret, INSTRUCTOR_PASSWORD); the email address is
# on the faculty profile and is not repeated on this site.
CONTACT = "https://www.law.northwestern.edu/faculty/profiles/nathanreitinger/"
LOGIN_NOTE = ("The answer key (every password, a message that beat each level, and why each defense fails) is behind an instructor password. "
              "Instructors who want it can email Nathan Reitinger; the address is on the "
              f"<a href=\"{CONTACT}\" target=\"_blank\" rel=\"noopener\">faculty profile</a>. Once the password is entered, that browser stays unlocked until &ldquo;Lock it again&rdquo;.")

ITEMS = [
    dict(id="peek-inside", kind="notebook", lecture=1, slides=list(range(57, 63)), at=60,
         title="Peek inside <code>print(\"hi\")</code>", plain='Peek inside print("hi")',
         what="A notebook that takes one line of Python, <code>print(\"hi\")</code>, apart: the source code, the bytecode it compiles to (as bytes and as bits), the disassembled instructions, and the result of running it.",
         teaches="The lecture&rsquo;s tour of the computing stack runs from hardware and electricity up to compilers and programming languages. Slides 60&ndash;62 take one line of Python back down: the line is compiled to bytes, the bytes are bits, and the bits are read as instructions (Python bytecode, which slide 62 notes is &ldquo;not actually real assembly&rdquo;). Slide 63 sums up: computing needs hardware, hardware needs electricity, electricity is organized by protocols, and software such as compilers and languages makes the protocols usable.",
         inclass="The code is on slides 60&ndash;62 and ran in a Colab notebook in class. No link to that notebook was shared; this one is transcribed from the slides.",
         notebook="01-peek-inside", shot="peek-inside"),
    dict(id="inspect", kind="activity", lecture=1, slides=[75], at=75,
         title="Edit a web page in the browser", plain="Edit a web page in the browser",
         what="A <i>New York Times</i> page whose text was changed in the browser&rsquo;s developer tools.",
         teaches="A web page is code that your browser renders, and you can change your own copy of it. Slide 75 follows the applications layer of the stack.",
         how="In any browser, right-click a page, choose Inspect, and edit the text in the panel that opens. Reloading the page undoes the edit."),
    dict(id="spoons", kind="activity", lecture=1, slides=[80, 81, 82], at=80,
         title="Spoons, as an algorithm", plain="Spoons, as an algorithm",
         what="The card game Spoons written as two algorithms: <i>Spoons</i> (the full game) and <i>PlayRound</i> (one player&rsquo;s actions during a round).",
         teaches="An algorithm is a list of exact steps. Slides 80&ndash;82 (&ldquo;spoons: CS explained&rdquo;) end the tour of the stack by writing a familiar game that way.",
         how="A deck of cards, and one spoon fewer than the number of players."),
    dict(id="data-basics", kind="notebook", lecture=2, slides=[13], at=13,
         title="Data Basics", plain="Data Basics (notebook)",
         what="A Colab notebook: Python expressions and types, variables, booleans, and conditional statements, ending with a COMPAS example.",
         teaches="The agenda calls this part &ldquo;What do programmers do?&rdquo; The notebook covers the pieces of a program (types, variables, true-or-false values, and if-statements) and ends with COMPAS. The COMPAS slides that follow use the same pieces: a decision tree, such as slide 18&rsquo;s &ldquo;Should I go for a run?&rdquo;, is a chain of if-statements, and slide 19 asks whether that is machine learning.",
         inclass="Linked on slide 13 with a short link and a QR code.",
         notebook="02-data-basics", colab="https://colab.research.google.com/drive/18Y2O1fqZEeNZWStJpNscy-ez6nZQ81KQ?usp=sharing",
         short="https://tinyurl.com/3r7bumn9", shot="data-basics"),
    dict(id="pass-the-ball", kind="demo", lecture=2, slides=[14, 50, 51, 52, 53], at=14,
         title="Pass-the-Ball", plain="Pass-the-Ball",
         what="An exercise from lecture 2: four people pass a ball, and a program prints who has it each round. The course files have two versions of the program, <code>v.py</code> and <code>v_correct.py</code>, the same loop wrapped in checks. Both run on this page.",
         teaches="Slide 14 defines fairness for a simple game: each person gets the ball for one round. Writing the program turns that sentence into code, and <code>v_correct.py</code> adds checks that the code passes. Slide 53 asks whether the game was discriminatory anyway: what if you were busy when you had to take the ball, would random passing be fairer, and who sets the list of players? Slide 54 asks whether technology can guarantee normative concepts, and the class summary answers (slide 62): &ldquo;Software will not fix our problems for us.&rdquo;",
         inclass="Slide 14 sets the task. In the Accountable Algorithms part of the lecture, slides 50&ndash;53 return to it.",
         href="demos/pass-the-ball/", shot="pass-the-ball"),
    dict(id="dbms", kind="notebook", lecture=3, slides=[7, 22], at=7,
         title="DBMS", plain="DBMS (notebook)",
         what="A Colab notebook: how to communicate with a database; SELECT and filtering statements; a wine-label dataset (getting data with SQL, analyzing it in Python); and a &ldquo;cookie survey&rdquo; that is re-identified by joining it to an identified table.",
         teaches="Slide 8 sums up the first half: a database management system makes data efficient to work with, and SQL is the language for asking it questions, often mixed with Python for the analysis. The notebook&rsquo;s last section joins an &ldquo;anonymous&rdquo; cookie survey to an identified table on ZIP code, gender, and date of birth, and slide 22 asks how easy that is. The readings that follow (Ohm&rsquo;s &ldquo;Broken Promises of Privacy,&rdquo; Cohen and Nissim on singling out, and Schwartz and Solove&rsquo;s PII 2.0) ask what that ease means for laws that rely on anonymized data.",
         inclass="Linked on slide 7 with a short link and a QR code. Slide 22 (&ldquo;Inner Join: ipynb &rarr; how easy is it?&rdquo;) returns to it for the join.",
         notebook="03-databases", colab="https://colab.research.google.com/drive/1pU8LvI8VoyaepEmPottVHWQZr53QzOrJ?usp=sharing",
         short="https://tinyurl.com/4tu2azfr", shot="dbms"),
    dict(id="hello-localhost", kind="demo", lecture=4, slides=list(range(13, 35)), at=16,
         title="Hello, localhost", plain="Hello, localhost (Wireshark replay)",
         what="A replay of the Wireshark capture from class: a nine-line web page served from a laptop with <code>python3 -m http.server</code> and loaded in a browser, one packet at a time.",
         teaches="Slides 13&ndash;34 follow one web page from a laptop to a browser: a server started with one command, a TCP connection opened with a three-way handshake, an HTTP request, and the response that carries the page. Each step is a protocol, an agreement about the order and form of messages. Slide 35 then asks what happens in the middle, between the two computers, which leads to the lecture&rsquo;s question of who is responsible for what passes through.",
         inclass="Slides 13&ndash;34 step through the capture made in class.",
         href="demos/hello-localhost/", shot="hello-localhost"),
    dict(id="pizza", kind="site", lecture=4, slides=[55], at=55,
         title="Pizza poll", plain="Pizza poll (Section 230)",
         what="The poll used in class. Students rank two pizzas on their phones, in one of four versions: (1) a fixed list of four pizzas; (2) an open list, where voters type in options that then stay for everyone; (3) the open list, where each new option has a one-in-three chance of being rejected at random; and (4) the fixed list, ranked by a formula that gives Hawaiian ten times the weight of the others.",
         teaches="Section 230 protects a platform from liability for content that someone else provides, but the case law turns on design. In <i>Roommates.com</i>, a required drop-down selector cost the site its immunity (slide 60). The app&rsquo;s README ties each version to a holding: the fixed list to Roommates.com&rsquo;s questionnaire, the open list to its free-text comments, the filtered list to good-faith filtering under &sect;&nbsp;230(c)(2)(A), and the weighted ranking to the open question, from <i>Force v. Facebook</i> on, of whether a platform answers for its own ranking of what users post. The lecture&rsquo;s conclusion (slide 65): &ldquo;Small technical changes have large impacts on legal outcomes.&rdquo;",
         inclass="Linked on slide 55 with a short link and a QR code, after the text of &sect;&nbsp;230(c) and before <i>Roommates.com</i>.",
         classlink="https://tinyurl.com/3tdjsh8v", sessions=True,
         ext=f"https://pizza-poll.{HOSTED}", frame=f"https://pizza-poll.{HOSTED}",
         repo="https://github.com/nathanReitinger/roommates.com-demo", hosted="hosted/pizza-poll", shot="pizza"),
    dict(id="wayback-roommates", kind="archive", lecture=4, slides=[57, 58, 59], at=57,
         title="Roommates.com in the Wayback Machine", plain="Roommates.com (Wayback Machine)",
         what="The Internet Archive&rsquo;s captures of roommates.com.",
         teaches="The site at issue in <i>Roommates.com</i>, as it looked at the time, including the profile form with the required drop-down menus that slide 60&rsquo;s holding is about.",
         inclass="Slide 57 shows the Wayback Machine&rsquo;s calendar for roommates.com, and slides 58&ndash;59 show the archived site.",
         ext="https://web.archive.org/web/2007*/roommates.com", frame="https://web.archive.org/web/2007/http://www.roommates.com/", shot="wayback-roommates"),
    dict(id="panopti", kind="site", lecture=5, slides=list(range(63, 69)), at=63,
         title="Panopti", plain="Panopti (GDPR demo)",
         what="A mock online store with a data panel that shows what the store records and infers about you while you shop. Version 1 uses notice and choice; version 2 adds GDPR-style rights: access (with a PDF report), rectification, erasure, restriction, portability, and objection.",
         teaches="Ari Waldman (a reading for this class) describes two waves of privacy law: notice and choice, then rights plus managerial duties. Version 1 is the first wave and version 2 the second, with each right wired to what the server actually does. Slides 60&ndash;62 summarize the GDPR as rights that create managerial duties, such as pipelines for retrieval and erasure. Slides 65&ndash;67 ask which version has more privacy, what should count as evidence that a privacy law is working, and what role law should play; slide 68 concludes that more regulation is not necessarily better, or sufficient.",
         inclass="Linked on slide 63 (&ldquo;GDPR: demo&rdquo;) with a short link and a QR code.",
         note="Each visitor gets their own copy. What you do on the site is sent to its server and deleted seven days after your last visit, or at once when you use the erasure right. Use made-up details at checkout.",
         classlink="https://tinyurl.com/msfaupcr",
         ext=f"https://panopti.{HOSTED}", frame=f"https://panopti.{HOSTED}",
         repo="https://github.com/nathanReitinger/privacyWaves", hosted="hosted/panopti", shot="panopti"),
    dict(id="ml-lab", kind="site", lecture=6, slides=list(range(38, 44)), at=38,
         title="Group Python lab", plain="Group Python lab",
         what="A classroom coding app. Each group opens a link, names itself, and gets a Python editor with a Run button; the instructor sees a roster of every group and can open and run any group&rsquo;s code on the projector. The code runs in each browser. The lab opens with a warm-up assignment (Hello), then the three problems.",
         teaches="The three problems build up to machine learning. Problem 1 hard-codes the answers in a truth table; problem 2 computes them with a neuron whose weights are set by hand; problem 3 lets the neuron learn its weights from examples. Slides 39, 41, and 43 place each solution on two axes, scale and knowledge. The lecture then turns to a real task: a convolutional network that reads handwritten digits.",
         inclass="Slides 38, 40, and 42 send the room to the lab for problems 1, 2, and 3.",
         classlink="https://tinyurl.com/msfaupcr", sessions=True,
         ext=f"https://python-lab.{HOSTED}", frame=f"https://python-lab.{HOSTED}",
         repo="https://github.com/nathanReitinger/ML-basics-groupCoding", hosted="hosted/python-lab", shot="ml-lab"),
    dict(id="simsim", kind="site", lecture=7, slides=[], at=None, folder="week 7",
         title="simsim", plain="simsim (image similarity)",
         what="A tool that compares two images with many similarity tests, from file hashes and perceptual hashes to the SSCD copy detector, in the browser.",
         teaches="Slide 38&rsquo;s group exercise asks how you could tell whether an image copies yours without a person looking at it. simsim runs several answers side by side, from exact file hashes to perceptual hashes to SSCD, the measure that slides 40&ndash;41 quote as the technical definition of copying in a study of diffusion models. Each test measures similarity in its own way, so the tests can disagree about the same pair of images.",
         inclass="Not linked from the slides; it is in the course&rsquo;s week 7 folder.",
         ext="https://nathanreitinger.github.io/simsim/", repo="https://github.com/nathanReitinger/simsim", frame="https://nathanreitinger.github.io/simsim/", shot="simsim"),
    dict(id="gandalf", kind="site", lecture=7, slides=[], at=None, folder="week 7",
         title="Gandalf", plain="Gandalf (prompt injection)",
         what="A rebuild of Lakera&rsquo;s 2023 prompt-injection game. A model knows a password, and each level adds a defense against revealing it.",
         teaches="A language model is given a secret, and guardrails try to stop it from revealing it. Each level adds a defense (an instruction, a check of the reply, a second model that screens what goes in and out), and the page shows which defense stopped each attempt. The README says the guardrails do an increasingly better job of hiding the secret, &ldquo;though none of them does a very good job.&rdquo;",
         inclass="Not linked from the slides; it is in the course&rsquo;s week 7 folder. Its README describes it as replacing a class exercise.",
         ext="https://gandalf.nathan-reitinger.workers.dev", repo="https://github.com/nathanReitinger/gandalf", frame="https://gandalf.nathan-reitinger.workers.dev", shot="gandalf",
         login=LOGIN_NOTE),
    dict(id="encryption", kind="notebook", lecture=8, slides=[9], at=9,
         title="Encryption", plain="Encryption (notebook)",
         what="A Colab notebook: physical locks and cipher text; why a four-digit PIN can be secure; threat models and principles of security; symmetric and asymmetric encryption; and how two people share a key over a public channel.",
         teaches="The notebook covers what the rest of the lecture relies on: what cipher text is, why a short PIN can still be secure, threat models, symmetric and public-key encryption, and how two people agree on a key in public. Slides 11&ndash;19 then show a wiretap before and after encryption (&ldquo;Law Enforcement: This is a problem!&rdquo;), which leads to the going-dark debate and to compelled decryption under the Fifth Amendment.",
         inclass="Linked on slide 9 with a short link, at the start of the Encryption part of the agenda.",
         notebook="08-encryption", colab="https://colab.research.google.com/drive/1tniWGcrrxqIcBOLw0FdOmnI3Jw_VCZDL#scrollTo=RX8pwJxtY1rr",
         short="https://tinyurl.com/mryv8rye", shot="encryption"),
    dict(id="whittaker", kind="video", lecture=8, slides=list(range(20, 65)), at=20,
         title="AI, Encryption, and the Sins of the 90s", plain="Meredith Whittaker, NDSS 2024 keynote",
         what="Meredith Whittaker&rsquo;s keynote at the NDSS Symposium 2024 (YouTube, NDSS Symposium channel).",
         teaches="The talk runs from the crypto wars of the 1990s to the ad-funded internet and the AI boom. The lecture&rsquo;s timeline follows it, linking each entry to the point in the talk where it comes up.",
         inclass="The timeline on slides 20&ndash;64 links into the talk. The syllabus lists it under Media for this class.",
         yt="XA2fRRO4qug"),
    dict(id="dialin-1986", kind="site", lecture=9, slides=[4], at=4,
         title="Dial-In 1986", plain="Dial-In 1986",
         what="A simulated 1986 computer that you dial into from a terminal.",
         teaches="Slide 4 introduces computing in the mid-1980s, when Congress passed the Computer Fraud and Abuse Act (1986). Dialing into a simulated computer of that era shows what getting into a computer looked like then. Slide 5 then asks what a &ldquo;hack&rdquo; is.",
         inclass="Linked on slide 4 (&ldquo;Computing, in the mid-80s&rdquo;) with a short link, at the start of the Hacking (?) section.",
         ext="https://nathanreitinger.github.io/dialin-1986/", repo="https://github.com/nathanReitinger/dialin-1986",
         frame="https://nathanreitinger.github.io/dialin-1986/", short="https://tinyurl.com/3acjccvc", shot="dialin-1986"),
    dict(id="smash", kind="site", lecture=9, slides=[17, 18, 19, 20, 21], at=18,
         title="Stack Smash Stepper", plain="Stack Smash Stepper",
         what="A step-by-step buffer overflow: an overflow that changes a variable, then one that overwrites the return address.",
         teaches="Slide 17 quotes Aleph One&rsquo;s &ldquo;Smashing the Stack for Fun and Profit.&rdquo; The stepper shows the technique one step at a time: input longer than its buffer overwrites a neighboring variable, then the return address, so the program runs code it was never meant to run. Slides 19&ndash;21 ask whether that was hacking, whether the &ldquo;user&rdquo; lacked permission, and whether it would violate the CFAA. The lecture&rsquo;s next section is <i>Van Buren v. United States</i>.",
         inclass="Linked on slide 18 with a short link, after the excerpt on slide 17.",
         ext="https://nathanreitinger.github.io/smash/", repo="https://github.com/nathanReitinger/smash",
         frame="https://nathanreitinger.github.io/smash/", short="https://tinyurl.com/3dtmz8bm", shot="smash"),
    dict(id="is-this-hacking", kind="site", lecture=9, slides=[22, 59], at=22,
         title="Is it a hack? (class poll)", plain="Is it a hack? (class poll)",
         what="An anonymous yes-or-no poll made for phones. After a warm-up question, each student sees one scenario per screen and answers whether it is hacking. The instructor&rsquo;s dashboard counts the answers as they arrive and groups the scenarios by theme.",
         teaches="Before the lecture turns to <i>Van Buren v. United States</i> and the CFAA, the poll records where the class draws the line between hacking and not hacking, one scenario at a time (slide 22). The results group the scenarios by theme, from &ldquo;really just not&rdquo; and scraping to unauthorized access and malicious intent, and set the class&rsquo;s answers beside how the real cases came out. Slide 59 returns to the results after the case.",
         inclass="Slide 22 linked the poll, and slide 59 its results page. The poll now runs at the address below.",
         classlink="https://is-this-hacking.vercel.app/", sessions=True,
         ext=f"https://is-this-hacking.{HOSTED}", frame=f"https://is-this-hacking.{HOSTED}",
         hosted="hosted/is-this-hacking", shot="is-this-hacking"),
]
# One line each, for the tiles on the home page: what the demo teaches.
GIST = {
    "peek-inside": "One line of Python, taken down the stack: source code, bytes, bits, and instructions.",
    "data-basics": "The pieces of a program (types, variables, if-statements) that the COMPAS section builds on.",
    "pass-the-ball": "A program that is fair by its own checks, and whether the game was discriminatory anyway.",
    "dbms": "Querying a database with SQL, and how a join re-identifies an &ldquo;anonymous&rdquo; survey.",
    "hello-localhost": "One page load, packet by packet: the handshake, the request, and the response.",
    "pizza": "Four versions of one poll, each tied to a Section 230 holding about platform design.",
    "panopti": "One store, two waves of privacy law: notice and choice, then GDPR rights.",
    "ml-lab": "One problem solved three ways: a table, a neuron set by hand, and a neuron that learns.",
    "simsim": "Ways to tell whether one image copies another without a person looking at them.",
    "gandalf": "A model keeps a secret behind guardrails, and players try to get it out.",
    "encryption": "How encryption works, before the going-dark debate and the Fifth Amendment.",
    "dialin-1986": "What getting into a computer looked like in 1986, the year of the CFAA.",
    "smash": "A buffer overflow, step by step, before asking whether it is hacking under the CFAA.",
    "is-this-hacking": "Where the class draws the line on hacking, scenario by scenario, before <i>Van Buren</i>.",
}
for _it in ITEMS:
    _it["gist"] = GIST.get(_it["id"], "")
ITEM = {d["id"]: d for d in ITEMS}

# ---------------------------------------------------------------------------
# Links on the slides. Labels are written from the slide or the target page.
#   status "class": a link that worked only during class (a temporary server).
#   item: the demo or notebook that link leads to on this site.
#   href: where the link should actually go, when the slide's text is cut off
#   or the slide's link carries an account-specific parameter.
#   skip: shown on the slide as code or as an example, not a link to visit.
#   by_lecture: the item a link leads to, when that depends on the lecture
#   (the class server ran Panopti in lecture 5 and the Python lab in lecture 6).
# ---------------------------------------------------------------------------
LINKS = {
    # lecture 7, slide 21: the link sits on a single small word the PDF does not report under its box
    "https://www.law.cornell.edu/definitions/uscode.php?width=840&height=800&iframe=true&def_id=17-USC-1293601206-364936160&term_occur=999&term_src=title:17:chapter:1:section:106":
        dict(label="Definition of \u201cpublicly\u201d (Title 17, Cornell LII)"),
    "https://www.youtube.com/watch?v=5rtKoKFGFSM": dict(label="Babbage's Analytical Engine (Computerphile, YouTube)"),
    "https://blog.smartbuildingsacademy.com/what-is-the-tcp-ip-stack": dict(label="What is the TCP/IP stack? (Smart Buildings Academy)"),
    "https://api.anthropic.com/v1/messages": dict(skip="An API request shown as code on the slide, not a page to visit."),
    "https://wikileaks.org/DKIM-Verification.html": dict(label="DKIM verification (WikiLeaks)"),
    "https://colab.research.google.com/drive/18Y2O1fqZEeNZWStJpNscy-ez6nZQ81KQ?usp=sharing": dict(label="Data Basics notebook (Google Colab)", item="data-basics"),
    "https://tinyurl.com/3r7bumn9": dict(label="Short link to the Data Basics notebook", item="data-basics"),
    "https://colab.research.google.com/drive/1pU8LvI8VoyaepEmPottVHWQZr53QzOrJ?usp=sharing": dict(label="DBMS notebook (Google Colab)", item="dbms"),
    "https://tinyurl.com/4tu2azfr": dict(label="Short link to the DBMS notebook", item="dbms"),
    "https://www.uscourts.gov/statistics-": dict(label="Caseload statistics data tables (U.S. Courts)", href="https://www.uscourts.gov/statistics-reports/caseload-statistics-data-tables"),
    "https://tinyurl.com/3tdjsh8v": dict(label="Short link to the pizza poll", item="pizza", status="class"),
    "https://selected-crawdad-loved.ngrok-free.app": dict(label="Scheduling form for the class", status="class", working="scheduler"),
    "https://tinyurl.com/yc7ky9uy": dict(label="Short link to the scheduling form", status="class", working="scheduler"),
    "https://timesmachine.nytimes.com/timesmachine/1899/08/18/102499729.pdf?pdf_redirect=true&ip=0": dict(label="<i>The New York Times</i>, Aug. 18, 1899, p. 7 (TimesMachine; subscription)"),
    "https://www.newspapers.com/clip/85056921/the-chattanooga-news/": dict(label="<i>The Chattanooga News</i>, Apr. 10, 1918, p. 2 (Newspapers.com clipping)"),
    "https://stroller-coastal-earthly.ngrok-free.dev/": dict(label="Address of the class server", status="class", by_lecture={5: "panopti", 6: "ml-lab"}),
    "https://stroller-coastal-earthly.ngrok-free.dev": dict(label="Address of the class server", status="class", by_lecture={5: "panopti", 6: "ml-lab"}),
    "https://tinyurl.com/msfaupcr": dict(label="Short link to the class server", status="class", by_lecture={5: "panopti", 6: "ml-lab"}),
    "https://help.openai.com/en/articles/7842364-how-chatgpt-and-our-foundation-models-are-developed": dict(label="How ChatGPT and our foundation models are developed (OpenAI Help Center)"),
    "https://james.grimmelmann.net/courses/ip2023F/publicity.pdf": dict(label="Right of publicity, course materials (James Grimmelmann, PDF)"),
    "https://colab.research.google.com/drive/1tniWGcrrxqIcBOLw0FdOmnI3Jw_VCZDL?authuser=1#scrollTo=RX8pwJxtY1rr": dict(label="Encryption notebook (Google Colab)", item="encryption", href="https://colab.research.google.com/drive/1tniWGcrrxqIcBOLw0FdOmnI3Jw_VCZDL#scrollTo=RX8pwJxtY1rr"),
    "https://tinyurl.com/mryv8rye": dict(label="Short link to the Encryption notebook", item="encryption"),
    "https://nathanreitinger.github.io/dialin-1986/": dict(label="Dial-In 1986", item="dialin-1986"),
    "https://tinyurl.com/3acjccvc": dict(label="Short link to Dial-In 1986", item="dialin-1986"),
    "https://phrack.org/issues/72/introduction_md#---hacker-evolution": dict(label="<i>Phrack</i> issue 72, introduction"),
    "https://github.com/angea/pocorgtfo/blob/master/contents/articles/05-12.pdf": dict(label="PoC||GTFO 5:12, &ldquo;A cryptographer and a binarista walk into a bar&rdquo; (PDF, GitHub)"),
    "https://nathanreitinger.github.io/smash/": dict(label="Stack Smash Stepper", item="smash"),
    "https://tinyurl.com/3dtmz8bm": dict(label="Short link to the Stack Smash Stepper", item="smash"),
    "https://is-this-hacking.vercel.app/": dict(label="Class poll (is-this-hacking.vercel.app, now returns an error)", item="is-this-hacking", status="down"),
    "https://is-this-hacking.vercel.app": dict(label="Class poll (is-this-hacking.vercel.app, now returns an error)", item="is-this-hacking", status="down"),
    "https://is-this-hacking.vercel.app/instructor#results": dict(label="Poll results page (now returns an error)", item="is-this-hacking", status="down"),
    "https://www.<website>.com/robots.txt": dict(skip="A placeholder address in an example robots.txt."),
}
LINK_PREFIX = {  # labels for families of links
    "https://www.law.cornell.edu/definitions/uscode.php": "17 U.S.C. definition (Cornell LII)",
    "https://youtu.be/XA2fRRO4qug": "AI, Encryption, and the Sins of the 90s (YouTube)",
}

PRESENTATIONS = dict(
    dates=["2026-10-27", "2026-11-10", "2026-11-17", "2026-11-24"],
    title="Student presentations",
    desc="Classes 10 through 13 were student presentations of their papers, in an academic format: a presentation followed by questions. There are no lecture slides for these sessions.",
)

# ---------------------------------------------------------------------------
# Admin: the tool used to run the course. Wording from the Scheduler's README,
# its Privacy page, and the user ("the app i used to create the schedule for
# students to present").
# ---------------------------------------------------------------------------
SCHEDULER = dict(
    url="https://scheduler-lottery.vercel.app",
    repo="https://github.com/scheduler-lottery/scheduler",
    what=("Fair presentation-day sign-ups. Students rank the days they&rsquo;d prefer, and everyone gets a day as high on their own list as possible. "
          "When more students want a day than it has seats, a fair random draw decides, not who clicked first. Under the hood it&rsquo;s deferred acceptance "
          "(the kind of matching school-choice systems use), via the peer-reviewed "
          "<a href=\"https://github.com/daffidwilde/matching\" target=\"_blank\" rel=\"noopener\"><code>matching</code></a> package."),
    course=("The schedule for the student presentations in classes 10 through 13 was made with this app: students ranked the four presentation days, "
            "and the app gave each student a day."),
    who="Any professor with a school email can use it, with no setup on their end.",
    data=("From a class list, the site keeps only each student&rsquo;s name and email address. A student&rsquo;s ranking and notes are seen by their instructor, "
          "and each professor sees only their own sheets. Sign-in is by a one-time code sent by email; there are no passwords."),
    steps=[
        "<b>Sign in</b> with a school email (a 6-digit code, no password).",
        "<b>Create a sign-up sheet</b>: a title, the days, seats per day, and an optional &ldquo;rank by&rdquo; date. Three pretend students come with it, "
        "so the professor can sign in as a student and try it.",
        "<b>Bring in the class list</b>: from Canvas with Scheduler Helper, a Chrome extension, or by hand, from Canvas&rsquo;s own file of students or a list "
        "pasted from anywhere (or an Excel file).",
        "<b>See it as a student</b> with one click.",
        "<b>Share the link</b>: a short link and a ready-to-paste Canvas announcement.",
        "<b>Hear how it&rsquo;s going</b>: emails when half the class has ranked, when 90% have, if a week goes by with nobody ranking, and two days before "
        "the deadline, each naming who hasn&rsquo;t ranked.",
        "<b>Close sign-ups and make the schedule</b> with one button. Check it, and move anyone by hand.",
        "<b>Publish it</b>: each student sees their own day on the class page. Download it for your records.",
    ],
    # How it stays up. Checked against the Scheduler's code (vercel.json, maintenance.py, app.py).
    host=[
        ("Runs on", "Vercel (free Hobby plan) runs the site. The database is Supabase Postgres (free plan). WorkOS emails the sign-in codes."),
        ("When nobody uses it", "Supabase&rsquo;s free plan pauses a database after a week with too little activity, and does not say exactly how much is enough. "
                                "Two things keep the Scheduler&rsquo;s database in use: the app&rsquo;s daily job, which Vercel runs once a day, and a small Cloudflare Worker "
                                "that opens the Scheduler&rsquo;s health page every hour. Each visit queries the database and records the visit in a table. "
                                "If the database is paused anyway, Supabase emails its owner roughly a week before, and the owner can restore it from the Supabase "
                                "dashboard for up to a year."),
        ("Keep-alive", "The Worker&rsquo;s code and instructions are in this site&rsquo;s repository: "
                       "<a href=\"https://github.com/nathanReitinger/cs-and-law/tree/main/hosted/scheduler-keepalive\" target=\"_blank\" rel=\"noopener\">hosted/scheduler-keepalive</a>."),
        ("Status", "<a href=\"https://scheduler-lottery.vercel.app/healthz\" target=\"_blank\" rel=\"noopener\">scheduler-lottery.vercel.app/healthz</a> "
                   "says whether the database answers and which version of the code is running."),
    ],
)

INSTRUCTOR_ACCESS = [  # (site, item id or "", how an instructor gets in)
    ("Gandalf", "gandalf", "Its answer key is behind an instructor password. Instructors can get the password by emailing Nathan Reitinger; the address is on the "
                           f"<a href=\"{CONTACT}\" target=\"_blank\" rel=\"noopener\">faculty profile</a>."),
    ("Pizza poll, Group Python lab, and Is it a hack?", "", "No login. Start a class session from the bar at the bottom of the site: whoever starts a session is its "
                                                         "instructor, and the bar&rsquo;s <b>Copy instructor link</b> opens it as the instructor on another device. "
                                                         "In the public copy, which anyone can use, the instructor pages are open to everyone."),
    ("Panopti", "panopti", "No instructor view: each visitor gets their own copy of the store."),
    ("Scheduler", "", "Each professor signs in with their own school email and a one-time code; there is no shared login."),
]

DEADLINES = [
    ("2026-08-25", "First class", ""),
    ("2026-09-22", "Topic proposal due", "one to two paragraphs"),
    ("2026-10-27", "Presentations begin", ""),
    ("2026-11-10", "First draft due", ""),
    ("2026-12-04", "Final paper due", "7,000+ words"),
]

GRADING = [("Paper", 70), ("Presentation", 15), ("Participation", 15)]

OBJECTIVES = [
    ("Understand computing beyond the black box", "Competently, with a conversational awareness of a swath of technologies in relation to their legal implications."),
    ("Develop situational awareness", "Of the burgeoning legal issues facing newer technologies that are not in vogue yet."),
    ("Become computation-literate", "Able to explain computing systems simply, along with their legally relevant implications."),
    ("Apply legal principles aptly", "To problems that computing inspires."),
]

# The paper types on slide 62 of lecture 3 (and slides 33-39 of lecture 1).
PAPER_TYPES = [
    ("Qualitative", "What does &ldquo;Jerry&rdquo; think of &ldquo;curtilage&rdquo;: anecdotal, &ldquo;representative&rdquo; sort-of."),
    ("Quantitative", "Predicting SCOTUS opinions; diff-in-diff (exogenous effect); regressions."),
    ("Translation", "Here is a technology the legal world doesn't know about, or is wrong about; let me correct that (see Paul Ohm)."),
    ("Tool", "Here is a tool I built to solve a legal problem (Grimmelmann, Lawsky)."),
    ("Measurement", "Document a phenomenon."),
]

ABSTRACT = (
    "Artificial intelligence, blockchain, quantum computing, cloud infrastructure, and cryptographic systems are no "
    "longer peripheral to legal practice; they are rapidly redefining it. From algorithmic liability and platform "
    "governance to encryption policy and decentralized finance, many of the most consequential legal questions today "
    "turn on how these technologies actually function. This seminar is designed to equip students to engage those "
    "questions with precision. Rather than treating technology as a black box, the course introduces foundational "
    "concepts underlying modern computing systems and pairs them with the legal questions they raise."
)
ABSTRACT_2 = (
    "The course proceeds in two stages. First, students develop a working understanding of core computational "
    "primitives&mdash;sufficient to move beyond analogy and critically assess technical claims. Second, students apply "
    "that understanding to legal problems arising in emerging areas of practice, including liability, regulation, and "
    "privacy. The objective of the seminar is not to train engineers, but to prepare lawyers to operate effectively in "
    "contexts where technical detail and legal judgment are increasingly intertwined. The seminar culminates in a "
    "substantial research paper satisfying the writing requirement. No prior background in computer science is "
    "expected, though students should be willing to engage with computational concepts and empirical methods."
)
