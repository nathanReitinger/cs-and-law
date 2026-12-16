"""Course content for the CS&Law site (v2: built around the lecture slides).

Edit this file and run `python3 _build/build.py` to regenerate every page.
Strings are trusted HTML (write &amp; for a literal ampersand).

Sources: titles, "Tech" lines, and readings come from the syllabus; section
names come from each deck's own agenda slide; links come from the slides.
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
# Lectures. part/title/nick/tech follow the syllabus headings; desc is a
# short summary of the slides; sections are (name from the deck's agenda
# slide, first slide). backup = first slide of the deck's backup slides.
# ---------------------------------------------------------------------------
CLASSES = [
    dict(
        n=1, date="2026-08-25", part="Law on law", title="Law on law", nick="", tech="Introduction",
        desc="Course overview; how legal scholarship and computer science scholarship differ; and the computing stack in thirty minutes, from hardware and bits through operating systems, programming languages, networks, APIs, and applications to the people who use them. The stack section ends with the card game Spoons written as an algorithm.",
        sections=[("Housekeeping", 2), ("Why take this course", 13), ("Setting the stage", 22), ("The stack", 40), ("Spoons", 80), ("Backup slides (not used in class)", 83)],
        backup=83,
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
        n=2, date="2026-09-01", part="CS on law", title="Data/privacy (a)", nick="", tech="the bit; data structures",
        desc="Easterbrook's &ldquo;law of the horse&rdquo;; data basics in a Python notebook; COMPAS as a decision tree and a confusion matrix; disparate impact; accountable algorithms; and <i>Riley v. California</i>.",
        sections=[("Law of the Horse", 4), ("Data Basics", 11), ("COMPAS", 15), ("Disparate Impact", 37), ("Accountable Algorithms", 45), ("Riley v. CA", 56)],
        backup=None,
        readings=[
            R("Cyberspace and the Law of the Horse", "Frank H. Easterbrook", "1996 U. Chi. Legal F. 207", "https://chicagounbound.uchicago.edu/uclf/vol1996/iss1/7/"),
            R("Introduction to Computation and Programming Using Python: With Application to Computational Modeling and Understanding Data", "John V. Guttag", "MIT Press (3d ed. 2021)", "https://mitpress.mit.edu/9780262542364/introduction-to-computation-and-programming-using-python/", p="9&ndash;47 (skim)"),
            R("Big Data's Disparate Impact", "Solon Barocas &amp; Andrew D. Selbst", "104 Calif. L. Rev. 671 (2016)", "https://doi.org/10.15779/Z38BG31"),
            R("Artificial Intelligence Law", "Margot E. Kaminski, Paul Ohm &amp; Andrew D. Selbst", "Foundation Press (2026)", "https://faculty.westacademic.com/Book/Detail?id=358012", p="35&ndash;57"),
            R("Accountable Algorithms", "Joshua A. Kroll, Joanna Huey, Solon Barocas, Edward W. Felten, Joel R. Reidenberg, David G. Robinson &amp; Harlan Yu", "165 U. Pa. L. Rev. 633 (2017)", "https://pennlawreview.com/2017/02/23/accountable-algorithms/", p="633&ndash;77"),
            R("Riley v. California", "", "573 U.S. 373 (2014)", "https://www.law.cornell.edu/supremecourt/text/13-132"),
        ],
        material=[], media=[],
        optional=[
            R("Code: Version 2.0", "Lawrence Lessig", "Basic Books (2006)", "https://archive.org/details/Code2.0"),
            R("Why (Special Agent) Johnny (Still) Can't Encrypt: A Security Analysis of the APCO Project 25 Two-Way Radio System", "Sandy Clark, Travis Goodspeed, Perry Metzger, Zachary Wasserman, Kevin Xu &amp; Matt Blaze", "20th USENIX Security Symposium (2011)", "https://www.usenix.org/conference/usenix-security-11/why-special-agent-johnny-still-cant-encrypt-security-analysis-apco"),
        ],
    ),
    dict(
        n=3, date="2026-09-08", part="CS on law", title="Data/privacy (b)", nick="", tech="DBMS",
        desc="Databases and SQL in a notebook; why storing and sharing data creates privacy problems; legal responses (torts, HIPAA, the VPPA, GDPR access requests, PII 2.0) and technical ones (k-anonymity, synthetic data, secure multi-party computation, differential privacy); and ideas for paper projects.",
        sections=[("DBMS", 3), ("Data Problems", 9), ("Law/Tech Solutions", 23), ("Project Proposal Ideas", 61)],
        backup=None,
        readings=[
            R("Weaving Technology and Policy Together to Maintain Confidentiality", "Latanya Sweeney", "25 J.L. Med. &amp; Ethics 98 (1997)", "https://doi.org/10.1111/j.1748-720X.1997.tb01885.x", p="98&ndash;102"),
            R("Privacy and Synthetic Datasets", "Steven M. Bellovin, Preetam K. Dutta &amp; Nathan Reitinger", "22 Stan. Tech. L. Rev. 1 (2019)", "https://law.stanford.edu/publications/privacy-and-synthetic-datasets/", p="9&ndash;21"),
            R("Broken Promises of Privacy: Responding to the Surprising Failure of Anonymization", "Paul Ohm", "57 UCLA L. Rev. 1701 (2010)", "https://www.uclalawreview.org/broken-promises-of-privacy-responding-to-the-surprising-failure-of-anonymization-2/"),
            R("Towards Formalizing the GDPR's Notion of Singling Out", "Aloni Cohen &amp; Kobbi Nissim", "117 Proc. Nat'l Acad. Sci. 8344 (2020)", "https://doi.org/10.1073/pnas.1914598117", p="8344&ndash;47"),
            R("The PII Problem: Privacy and a New Concept of Personally Identifiable Information", "Paul M. Schwartz &amp; Daniel J. Solove", "86 N.Y.U. L. Rev. 1814 (2011)", "https://nyulawreview.org/issues/volume-86-number-6/the-pii-problem-privacy-and-a-new-concept-of-personally-identifiable-information/", p="1814&ndash;47"),
        ],
        material=[], media=[],
        optional=[
            R("Database System Concepts", "Abraham Silberschatz, Henry F. Korth &amp; S. Sudarshan", "McGraw-Hill (7th ed. 2020)", "https://www.db-book.com/", p="1&ndash;29, 65&ndash;79"),
        ],
    ),
    dict(
        n=4, date="2026-09-15", part="CS on law", title="Internet (a)", nick="", tech="protocol stack, Internet stack (e.g., http)",
        desc="How data moves over the internet: protocols, and one web page served from a laptop and captured in Wireshark (the handshake, the request, the response). Then Section 230: Prodigy and Stratton Oakmont, the text of &sect;&nbsp;230(c), a class pizza poll, <i>Roommates.com</i>, and <i>Moody v. NetChoice</i>.",
        sections=[("The Internet", 4), ("Section 230", 40), ("Conclusion", 64)],
        backup=None,
        readings=[
            R("Computer Networking: A Top-Down Approach", "James F. Kurose &amp; Keith W. Ross", "Pearson (8th ed. 2021)", "https://www.pearson.com/en-us/subject-catalog/p/computer-networking/P200000003334/9780135928615", p="1&ndash;64 (skim)"),
            R("The Future of the Internet&mdash;And How to Stop It", "Jonathan Zittrain", "Yale Univ. Press (2008)", "https://futureoftheinternet.org/download/", p="11&ndash;18, 36&ndash;61"),
            R("Fair Housing Council of San Fernando Valley v. Roommates.com, LLC", "", "521 F.3d 1157 (9th Cir. 2008) (en banc)", "https://cdn.ca9.uscourts.gov/datastore/opinions/2008/04/02/0456916.pdf"),
            R("Moody v. NetChoice, LLC", "", "603 U.S. 707 (2024)", "https://www.supremecourt.gov/opinions/23pdf/22-277_d18f.pdf"),
            R("An Overview of the United States' Section 230 Internet Immunity", "Eric Goldman", "in The Oxford Handbook of Online Intermediary Liability (Giancarlo Frosio ed., 2020)", "https://papers.ssrn.com/sol3/papers.cfm?abstract_id=3306737"),
        ],
        material=[], media=[],
        optional=[
            R("Internet Law: Cases &amp; Materials", "Eric Goldman", "Casebook (2026 ed.)", "https://blog.ericgoldman.org/archives/2026/07/announcing-the-2026-edition-of-my-internet-law-casebook.htm", p="300&ndash;58"),
        ],
    ),
    dict(
        n=5, date="2026-09-22", part="CS on law", title="Internet (b)", nick="", tech="tracking, online behavioral analysis, statutory fillers measured",
        desc="Privacy law as a response to technology: the 1890 right to privacy and the Kodak camera; HIPAA; privacy self-management and the cost of reading privacy policies; online tracking and fingerprinting; and the GDPR, with a store demo that compares a notice-and-choice version with a GDPR version.",
        sections=[("We have a problem", 6), ("HIPAA", 16), ("Privacy Self-Management", 31), ("Online Tracking", 42), ("GDPR", 56), ("Systematization of Knowledge", 69), ("Is it working?", 77)],
        backup=None,
        readings=[
            R("Online Tracking: A 1-Million-Site Measurement and Analysis", "Steven Englehardt &amp; Arvind Narayanan", "ACM CCS 2016, at 1388", "https://www.cs.princeton.edu/~arvindn/publications/OpenWPM_1_million_site_tracking_measurement.pdf", p="Introduction; background"),
            R("SoK: Technical Implementation and Human Impact of Internet Privacy Regulations", "Eleanor Birrell, Jay Rodolitz, Angel Ding, Jenna Lee, Emily McReynolds, Jevan Hutson &amp; Ada Lerner", "2024 IEEE Symposium on Security and Privacy 673", "https://digitalcommons.law.uw.edu/faculty-articles/1104/", p="Introduction; discussion"),
            R("Privacy Law: Cases and Materials", "Matthew B. Kugler", "3d ed. (2026), free online", "https://www.privacycasebook.com/", p="1&ndash;9, 359&ndash;82"),
            R("An American's Guide to the GDPR", "Meg Leta Jones &amp; Margot E. Kaminski", "98 Denv. L. Rev. 93 (2020)", "https://scholar.law.colorado.edu/faculty-articles/1828/"),
            R("Introduction: Privacy Self-Management and the Consent Dilemma", "Daniel J. Solove", "126 Harv. L. Rev. 1880 (2013)", "https://papers.ssrn.com/sol3/papers.cfm?abstract_id=2171018"),
            R("The New Privacy Law", "Ari Ezra Waldman", "55 U.C. Davis L. Rev. Online 19 (2021)", "https://lawreview.law.ucdavis.edu/archives/55/online/new-privacy-law"),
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
        n=6, date="2026-09-29", part="CS on law", title="Machine Learning (a)", nick="the &ldquo;wow, this is going great&rdquo; class", tech="neural networks; data pipeline to machine learning",
        desc="What machine learning is: a short history of AI; the terms (model, weights, training, benchmarks, overfitting, fine-tuning); a group coding exercise that solves one problem three ways; a convolutional network that reads handwritten digits; and studies that predict Supreme Court decisions.",
        sections=[("What is AI", 7), ("AI Practically", 34), ("Use case (SCOTUS)", 54), ("Backup slides", 68)],
        backup=68,
        readings=[
            R("Artificial Intelligence Is Like a Perpetual Stew", "Nathan Reitinger", "73 Am. U. L. Rev. 1535 (2024)", "https://aulawreview.org/wp-content/uploads/2024/09/Reitinger.to_.Printer.pdf", p="1550&ndash;61"),
            R("Playing with the Data: What Legal Scholars Should Learn About Machine Learning", "David Lehr &amp; Paul Ohm", "51 U.C. Davis L. Rev. 653 (2017)", "https://lawreview.law.ucdavis.edu/sites/g/files/dgvnsk15026/files/media/documents/51-2_Lehr_Ohm.pdf", p="669&ndash;702"),
            R("A General Approach for Predicting the Behavior of the Supreme Court of the United States", "Daniel Martin Katz, Michael J. Bommarito II &amp; Josh Blackman", "12 PLOS ONE e0174698 (2017)", "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0174698"),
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
        n=7, date="2026-10-06", part="CS on law", title="Machine Learning (b)", nick="the &ldquo;uh oh&rdquo; class", tech="Internal state machines",
        desc="Copyright basics (Article I, Section 8, Clause 8; 17 U.S.C. &sect;&sect; 102 and 106); where copyright problems arise in machine learning; whether models memorize, and how a diffusion-model paper measures copying; and using AI in legal writing.",
        sections=[("Re-cap", 4), ("Copyright", 17), ("ML Problems", 24), ("Writing", 42)],
        backup=None,
        readings=[
            R("Understanding and Mitigating Copying in Diffusion Models", "Gowthami Somepalli, Vasu Singla, Micah Goldblum, Jonas Geiping &amp; Tom Goldstein", "36 NeurIPS 47783 (2023)", "https://arxiv.org/abs/2305.20086"),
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
        n=8, date="2026-10-13", part="CS on law", title="Security (a)", nick="", tech="encryption",
        desc="Encryption, in a notebook; the going-dark debate, from the 1990s crypto wars and the Clipper chip to <i>Apple v. FBI</i> and <i>Keys Under Doormats</i>; and compelled decryption under the Fifth Amendment. This class met online.",
        sections=[("Encryption", 6), ("Going Dark", 10), ("Fifth Amendment", 73)],
        backup=None,
        readings=[
            R("Compelled Decryption and the Fifth Amendment: Exploring the Technical Boundaries", "Aloni Cohen &amp; Sunoo Park", "32 Harv. J.L. &amp; Tech. 169 (2018)", "https://jolt.law.harvard.edu/assets/articlePDFs/v32/32HarvJLTech169.pdf"),
            R("Keys Under Doormats: Mandating Insecurity by Requiring Government Access to All Data and Communications", "Harold Abelson et al.", "1 J. Cybersecurity 69 (2015)", "https://doi.org/10.1093/cybsec/tyv009"),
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
        n=9, date="2026-11-05", part="CS on law", title="Security (b)", nick="", tech="Hacking",
        desc="What counts as hacking: a dial-in to a simulated 1986 computer, hacker culture (Phrack, PoC||GTFO), a step-through of a stack-smashing attack, and a class poll. Then the CFAA: trespass to chattels, &ldquo;Reflections on Trusting Trust,&rdquo; the Morris worm, <i>Van Buren</i>, robots.txt, and federal computer-fraud prosecutions by year. (A make-up class, moved from October 20.)",
        sections=[("Hacking (?)", 3), ("Van Buren", 23), ("Where do we go from here", 60)],
        backup=None,
        readings=[
            R("Smashing the Stack for Fun and Profit", "Aleph One", "Phrack, vol. 7, no. 49, file 14 (1996)", "https://phrack.org/issues/49/smashing-the-stack-for-fun-and-profit"),
            R("The Internet Worm Program: An Analysis", "Eugene H. Spafford", "19 ACM SIGCOMM Comput. Commc'n Rev. 17 (1989)", "https://dl.acm.org/doi/10.1145/66093.66095", p="17&ndash;24, 43&ndash;45"),
            R("Focusing the CFAA in Van Buren", "Orin S. Kerr", "2021 Sup. Ct. Rev. 155 (2022)", "https://papers.ssrn.com/sol3/papers.cfm?abstract_id=4018772"),
            R("Reflections on Trusting Trust", "Ken Thompson", "27 Commc'ns ACM 761 (1984)", "https://doi.org/10.1145/358198.358210"),
        ],
        material=[], media=[],
        optional=[
            R("Cybercrime's Scope: Interpreting &ldquo;Access&rdquo; and &ldquo;Authorization&rdquo; in Computer Misuse Statutes", "Orin S. Kerr", "78 N.Y.U. L. Rev. 1596 (2003)", "https://nyulawreview.org/issues/volume-78-number-5/cybercrimes-scope-interpreting-access-and-authorization-in-computer-misuse-statutes/"),
            R("Why Offensive Security Needs Engineering Textbooks: Or, How to Avoid a Replay of &ldquo;Crypto Wars&rdquo; in Security Research", "Sergey Bratus, Iv&aacute;n Arce, Michael E. Locasto &amp; Stefano Zanero", ";login:, Aug. 2014, at 6", "https://www.usenix.org/publications/login/august14/bratus"),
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
# Demos, notebooks, activities, and media used in class.
#   kind: demo (runs on this site), notebook, site (a live site), activity
#         (in the room), video.
#   slides: where it appears in the lecture's deck; at: the slide it is
#   introduced on. slides=[] means it is not on the slides (from the
#   course's week folder; see `folder`).
#   what: what it is. why: why it is in the lecture, from the slides.
# ---------------------------------------------------------------------------
ITEMS = [
    dict(id="peek-inside", kind="demo", lecture=1, slides=list(range(57, 63)), at=60,
         title="Peek inside <code>print(\"hi\")</code>", plain='Peek inside print("hi")',
         what="Python code that takes one line, <code>print(\"hi\")</code>, apart: the source code, the bytecode it compiles to (as bytes and as bits), the disassembled instructions, and the result of running it.",
         why="The stack slides run from hardware up to software. This code shows those layers for one real line of Python. Slide 62 notes that the &ldquo;assembly&rdquo; is Python bytecode, not real machine assembly.",
         origin="The code is on slides 60&ndash;62 and ran in Colab in class. On this site it is a notebook (transcribed from the slides) and an in-browser version, built for this site, that takes apart any line you type.",
         href="demos/peek-inside/", notebook="01-peek-inside", shot="peek-inside"),
    dict(id="inspect", kind="activity", lecture=1, slides=[75], at=75,
         title="Edit a web page in the browser", plain="Edit a web page in the browser",
         what="A <i>New York Times</i> page whose text was changed in the browser's developer tools.",
         why="Slide 75 follows the applications layer of the stack. Editing the page shows that a web page is code your browser renders, and that you can change your own copy of it.",
         how="In any browser, right-click a page, choose Inspect, and edit the text in the panel that opens. Reloading the page undoes the edit."),
    dict(id="spoons", kind="activity", lecture=1, slides=[80, 81, 82], at=80,
         title="Spoons, as an algorithm", plain="Spoons, as an algorithm",
         what="The card game Spoons written as two algorithms: <i>Spoons</i> (the full game) and <i>PlayRound</i> (one player's actions during a round).",
         why="Slides 80&ndash;82 (&ldquo;spoons: CS explained&rdquo;) end the stack section by writing a familiar game as exact steps, which is what an algorithm is.",
         how="A deck of cards, and one spoon fewer than the number of players."),
    dict(id="data-basics", kind="notebook", lecture=2, slides=[13], at=13,
         title="Data Basics", plain="Data Basics (notebook)",
         what="A Colab notebook: Python expressions and types, variables, booleans, and conditional statements, ending with a COMPAS example.",
         why="Linked on slide 13 with a short link and a QR code, in the Data Basics part of the agenda (&ldquo;What do programmers do?&rdquo;). The COMPAS section that follows uses the same building blocks.",
         notebook="02-data-basics", colab="https://colab.research.google.com/drive/18Y2O1fqZEeNZWStJpNscy-ez6nZQ81KQ?usp=sharing",
         short="https://tinyurl.com/3r7bumn9", shot="data-basics"),
    dict(id="pass-the-ball", kind="demo", lecture=2, slides=[14], at=14,
         title="Pass-the-Ball", plain="Pass-the-Ball",
         what="The program for slide 14: four people take turns holding a ball, and the program prints who has it each round. Two versions from the course files: <code>v.py</code>, and <code>v_correct.py</code>, the same algorithm wrapped in checks.",
         why="Slide 14 asks for a program that produces the outputs shown and says the game is fair. Running the program tests that claim before the COMPAS section.",
         href="demos/pass-the-ball/", shot="pass-the-ball"),
    dict(id="dbms", kind="notebook", lecture=3, slides=[7, 22], at=7,
         title="DBMS", plain="DBMS (notebook)",
         what="A Colab notebook: how to communicate with a database; SELECT and filtering statements; a wine-label dataset (getting data with SQL, analyzing it in Python); and a &ldquo;cookie survey&rdquo; that is re-identified by joining it to an identified table.",
         why="Linked on slide 7 with a short link and a QR code, at the start of the DBMS section. Slide 22 (&ldquo;Inner Join: ipynb &rarr; how easy is it?&rdquo;) returns to it for the join.",
         notebook="03-databases", colab="https://colab.research.google.com/drive/1pU8LvI8VoyaepEmPottVHWQZr53QzOrJ?usp=sharing",
         short="https://tinyurl.com/4tu2azfr", shot="dbms"),
    dict(id="reidentify", kind="demo", lecture=3, slides=[22], at=22,
         title="Re-identify the survey", plain="Re-identify the survey",
         what="The notebook's join, as a short SQL exercise in the browser: an &ldquo;anonymous&rdquo; survey and an identified registry, joined on ZIP code, gender, and date of birth. Built for this site from the notebook's tables.",
         why="Slide 22 asks how easy the join is. This version runs the same queries without opening Colab.",
         href="demos/reidentify/", shot="reidentify"),
    dict(id="hello-localhost", kind="demo", lecture=4, slides=list(range(13, 35)), at=16,
         title="Hello, localhost", plain="Hello, localhost (Wireshark replay)",
         what="A replay of the Wireshark capture from class (in the course's week 4 folder): a nine-line web page served from a laptop with <code>python3 -m http.server</code> and loaded in a browser.",
         why="Slides 13&ndash;34 follow one page load: the server on the laptop, the TCP three-way handshake, the HTTP GET request, and the response. The replay shows the same packets one at a time.",
         href="demos/hello-localhost/", shot="hello-localhost"),
    dict(id="pizza", kind="demo", lecture=4, slides=[55], at=55,
         title="Pizza poll", plain="Pizza poll (Section 230)",
         what="The poll used in class (a Flask app, in the course's week 4 folder). Students rank pizzas on their phones. It has four versions: (1) a fixed list of four pizzas; (2) an open list, where voters type in options that then stay for everyone; (3) the open list, where each new option has a one-in-three chance of being rejected at random; and (4) the fixed list, ranked by a formula that gives Hawaiian ten times the weight of the others.",
         why="Linked on slide 55 with a short link and a QR code, after the text of &sect;&nbsp;230(c) and before <i>Roommates.com</i>. The app's README says each of the four versions is built around a holding in Section 230 case law on when a platform is responsible for content a user supplied, with <i>Roommates.com</i> as the reference case. Slide 60 gives that holding for drop-down selectors and for filtering. Slide 65, the conclusion: &ldquo;Small technical changes have large impacts on legal outcomes.&rdquo;",
         classlink="https://tinyurl.com/3tdjsh8v",
         href="demos/pizza/", repo="https://github.com/nathanReitinger/roommates.com-demo", shot="pizza"),
    dict(id="wayback-roommates", kind="site", lecture=4, slides=[57, 58, 59], at=57,
         title="Roommates.com in the Wayback Machine", plain="Roommates.com (Wayback Machine)",
         what="The Internet Archive's captures of roommates.com.",
         why="Slide 57 shows the Wayback Machine's calendar for roommates.com, and slides 58&ndash;59 show the archived site, including the profile form with drop-down menus. Slide 60 states the holding: the required drop-down selector lost &sect;&nbsp;230 immunity.",
         ext="https://web.archive.org/web/2007*/roommates.com", frame="https://web.archive.org/web/2007/http://www.roommates.com/", shot="wayback-roommates"),
    dict(id="panopti", kind="demo", lecture=5, slides=list(range(63, 69)), at=63,
         title="Panopti", plain="Panopti (GDPR demo)",
         what="A mock online store (a Flask app, in the course's week 5 folder) with a data panel that shows what the store records and infers about you while you shop. Its README describes it as a two-version demonstration of online profiling, built to show the two waves of privacy law as framed by Ari Waldman (a reading for this class). Version 1 uses notice and choice; version 2 adds GDPR-style rights: access (with a PDF report), rectification, erasure, portability, and objection.",
         why="Linked on slide 63 (&ldquo;GDPR: demo&rdquo;) with a short link and a QR code. Slides 64&ndash;67 ask which version has more privacy and what role law should play; slide 68 summarizes.",
         classlink="https://tinyurl.com/msfaupcr",
         href="demos/panopti/", repo="https://github.com/nathanReitinger/privacyWaves", shot="panopti"),
    dict(id="ml-lab", kind="demo", lecture=6, slides=list(range(38, 44)), at=38,
         title="Group Python lab", plain="Group Python lab",
         what="A classroom coding app (a Flask app, in the course's week 6 folder). Each group opens a link, names itself, and gets a Python editor with a Run button; the instructor gets a roster of every group and can open and run any group's code on the projector. The assignments go from a hardcoded truth table (1), to a neuron with weights set by hand (2), to a neuron that learns its weights (3).",
         why="Slides 38, 40, and 42 send the room to the lab for problems 1, 2, and 3. Slides 39, 41, and 43 mark what each approach achieves: neither scale nor knowledge, then scale, then both.",
         classlink="https://tinyurl.com/msfaupcr",
         href="demos/ml-lab/", repo="https://github.com/nathanReitinger/ML-basics-groupCoding", shot="ml-lab"),
    dict(id="simsim", kind="site", lecture=7, slides=[], at=None, folder="week 7",
         title="simsim", plain="simsim (image similarity)",
         what="A tool that compares two images with many similarity tests, from file hashes and perceptual hashes to the SSCD copy detector, in the browser.",
         why="Not linked from the slides; it is in the course's week 7 folder. Slide 38's group exercise asks how to tell whether an image copies yours without a person looking at it, and slides 40&ndash;41 quote the SSCD-based measure of copying from Somepalli et al.",
         ext="https://nathanreitinger.github.io/simsim/", repo="https://github.com/nathanReitinger/simsim", frame="https://nathanreitinger.github.io/simsim/", shot="simsim"),
    dict(id="gandalf", kind="site", lecture=7, slides=[], at=None, folder="week 7",
         title="Gandalf", plain="Gandalf (prompt injection)",
         what="A rebuild of Lakera's 2023 prompt-injection game. A model knows a password, and each level adds a defense against revealing it.",
         why="Not linked from the slides; it is in the course's week 7 folder. Its README describes it as a replacement for a class exercise in which a model knows a secret and guardrails try to hide it.",
         ext="https://gandalf.nathan-reitinger.workers.dev", repo="https://github.com/nathanReitinger/gandalf", frame="https://gandalf.nathan-reitinger.workers.dev"),
    dict(id="encryption", kind="notebook", lecture=8, slides=[9], at=9,
         title="Encryption", plain="Encryption (notebook)",
         what="A Colab notebook: physical locks and cipher text; why a four-digit PIN can be secure; threat models and principles of security; symmetric and asymmetric encryption; and how two people share a key over a public channel.",
         why="Linked on slide 9 with a short link, in the Encryption part of the agenda, before the going-dark debate and the Fifth Amendment.",
         notebook="08-encryption", colab="https://colab.research.google.com/drive/1tniWGcrrxqIcBOLw0FdOmnI3Jw_VCZDL#scrollTo=RX8pwJxtY1rr",
         short="https://tinyurl.com/mryv8rye", shot="encryption"),
    dict(id="whittaker", kind="video", lecture=8, slides=list(range(20, 65)), at=20,
         title="AI, Encryption, and the Sins of the 90s", plain="Meredith Whittaker, NDSS 2024 keynote",
         what="Meredith Whittaker's keynote at the NDSS Symposium 2024 (YouTube, NDSS Symposium channel).",
         why="The timeline on slides 20&ndash;64 (the crypto wars, the ad-funded internet, secret surveillance exposed, the AI boom) links each entry to the point in the talk where it comes up. The syllabus lists the talk under Media for this class.",
         yt="XA2fRRO4qug"),
    dict(id="dialin-1986", kind="site", lecture=9, slides=[4], at=4,
         title="Dial-In 1986", plain="Dial-In 1986",
         what="A simulated 1986 computer that you dial into from a terminal.",
         why="Linked on slide 4 (&ldquo;Computing, in the mid-80s&rdquo;) with a short link, at the start of the Hacking (?) section. Slide 5 asks: what is a &ldquo;hack&rdquo;?",
         ext="https://nathanreitinger.github.io/dialin-1986/", repo="https://github.com/nathanReitinger/dialin-1986",
         frame="https://nathanreitinger.github.io/dialin-1986/", short="https://tinyurl.com/3acjccvc", shot="dialin-1986"),
    dict(id="smash", kind="site", lecture=9, slides=[17, 18, 19, 20, 21], at=18,
         title="Stack Smash Stepper", plain="Stack Smash Stepper",
         what="A step-by-step buffer overflow: an overflow that changes a variable, then one that overwrites the return address.",
         why="Linked on slide 18, after an excerpt of Aleph One's &ldquo;Smashing the Stack for Fun and Profit&rdquo; (slide 17). Slides 19&ndash;21 ask: was that hacking? Did the &ldquo;user&rdquo; lack permission? Would it violate the CFAA?",
         ext="https://nathanreitinger.github.io/smash/", repo="https://github.com/nathanReitinger/smash",
         frame="https://nathanreitinger.github.io/smash/", short="https://tinyurl.com/3dtmz8bm", shot="smash"),
    dict(id="is-this-hacking", kind="demo", lecture=9, slides=[22, 59], at=22,
         title="Is it a hack? (class poll)", plain="Is it a hack? (class poll)",
         what="The class poll (a Flask app, in the course's week 9 folder): an anonymous yes-or-no poll made for phones. After a warm-up question, each student sees one scenario per screen, each asking whether it is hacking. The instructor's dashboard counts the answers and groups the results by theme.",
         why="Slide 22 (&ldquo;Poll: Is it a hack?&rdquo;) linked the poll, and slide 59 (&ldquo;Poll: Results&rdquo;) linked the results page. The address on the slides, is-this-hacking.vercel.app, now returns an error, so this site links to the copy that runs in your browser.",
         classlink="https://is-this-hacking.vercel.app/",
         href="demos/is-this-hacking/", shot="is-this-hacking"),
]
ITEM = {d["id"]: d for d in ITEMS}

# ---------------------------------------------------------------------------
# Links on the slides. Labels are written from the slide or the target page.
#   status "class": a link that worked only during class (a temporary server).
#   item: the demo or notebook that link leads to on this site.
#   href: where the link should actually go, when the slide's text is cut off
#   or the slide's link carries an account-specific parameter.
#   skip: shown on the slide as code or as an example, not a link to visit.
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
    "https://selected-crawdad-loved.ngrok-free.app": dict(label="Scheduling form for the class", status="class"),
    "https://tinyurl.com/yc7ky9uy": dict(label="Short link to the scheduling form", status="class"),
    "https://timesmachine.nytimes.com/timesmachine/1899/08/18/102499729.pdf?pdf_redirect=true&ip=0": dict(label="<i>The New York Times</i>, Aug. 18, 1899, p. 7 (TimesMachine; subscription)"),
    "https://www.newspapers.com/clip/85056921/the-chattanooga-news/": dict(label="<i>The Chattanooga News</i>, Apr. 10, 1918, p. 2 (Newspapers.com clipping)"),
    "https://stroller-coastal-earthly.ngrok-free.dev/": dict(label="Address of the class server", status="class"),
    "https://stroller-coastal-earthly.ngrok-free.dev": dict(label="Address of the class server", status="class"),
    "https://tinyurl.com/msfaupcr": dict(label="Short link to the class server", status="class"),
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

GROUND_RULES = [
    "<b>Course structure.</b> The seminar alternates between discussion classes focused on the assigned readings and paper-presentation classes near the end of the term.",
    "<b>Preparation.</b> Page ranges keep the reading load manageable. For each discussion class after the first, students submit brief questions or comments by midnight Central the day before. A good submission synthesizes the material, reflects on how the readings fit together, and asks about implications or gaps. These submissions anchor the discussion.",
    "<b>Optional means optional.</b> The Media list is not required, and neither are readings marked optional.",
    "<b>The research paper.</b> At least 7,000 words, satisfying the research writing requirement: an argument based on the student's own research, a full initial draft, substantial individual feedback on both writing and substance, and a final draft that responds to it.",
    "<b>Topic approval.</b> A one-to-two-paragraph proposal, approved by September 22. Topics may be doctrinal analysis, empirical legal studies (causal or measurement), regulatory reform, or critiques and syntheses of scholarship across fields.",
    "<b>Use of AI.</b> AI tools are permitted.",
    "<b>Attendance.</b> Expected, except for illness or other persuasive reasons. One absence is excused.",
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
