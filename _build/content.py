"""Course content for the CS&Law site.

Edit this file and run `python3 _build/build.py` to regenerate every page.
Strings are trusted HTML (write &amp; for a literal ampersand).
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

# Where each class sits in the computing stack (top to bottom).
LAYERS = [
    ("people", "People &amp; institutions"),
    ("apps", "Applications &amp; the web"),
    ("models", "Models"),
    ("data", "Data &amp; databases"),
    ("network", "Networks"),
    ("crypto", "Cryptography"),
    ("memory", "Memory &amp; machine code"),
]

# ---------------------------------------------------------------------------
# Demos. kind: here (runs on this site), live (the author's live site),
# nb (Jupyter notebook: view here or open in Colab), room (unplugged activity).
# ---------------------------------------------------------------------------
DEMOS = [
    dict(id="peek-inside", n=1, kind="here", title="Peek inside <code>print(\"hi\")</code>",
         plain="Peek inside print(\"hi\")",
         short="One line of Python, taken apart: source, bytecode, bits, assembly, execution.",
         what="Type any line of Python and watch it become bytecode, then raw bits, then the instructions the interpreter actually runs. Python runs in your browser (Pyodide), so nothing is installed and nothing is sent anywhere.",
         use="The closing move of the first class: after descending the stack in the abstract, students watch one line of code fall through it. In class it ran in Google Colab; the notebook version is linked below.",
         href="demos/peek-inside/", notebook="01-peek-inside",
         note="Rebuilt for this site from the code shown in class."),
    dict(id="spoons", n=1, kind="room", title="Spoons, as an algorithm",
         plain="Spoons, as an algorithm",
         short="A card game, written as pseudocode, with a race condition hiding in it.",
         what="Students play a few rounds of Spoons, then write the rules down as an algorithm: deal, pass, check for four of a kind, grab. Writing it down forces precision, and the scramble for the spoons turns out to be a concurrency bug.",
         use="An unplugged opener for the first class. You need a deck of cards and one spoon fewer than players.",
         href="classes/01.html#spoons"),
    dict(id="inspect", n=1, kind="room", title="Edit the page you are reading",
         plain="Edit the page you are reading",
         short="Open the browser's inspector and rewrite a news headline, live.",
         what="Right-click any page, choose Inspect, and change the text of a headline. The change is real on your screen and nowhere else. It is a fast way to show that a web page is a document your computer renders, not a picture someone sent you.",
         use="A two-minute demonstration in the first class, revisited in the internet classes.",
         href="classes/01.html#inspect"),
    dict(id="data-basics", n=2, kind="nb", title="Data basics",
         plain="Data basics notebook",
         short="Python's building blocks, a hand-made risk score, and the Pass the Ball program.",
         what="A Colab notebook for students who have never programmed: expressions, types, variables, booleans, and conditionals, used to build a COMPAS-style risk score by hand and then to simulate the Pass the Ball game.",
         use="Worked through together in the second class; students run every cell themselves.",
         href="notebooks/02-data-basics.html", notebook="02-data-basics",
         drive="https://colab.research.google.com/drive/18Y2O1fqZEeNZWStJpNscy-ez6nZQ81KQ"),
    dict(id="pass-the-ball", n=2, kind="here", title="Pass the Ball",
         plain="Pass the Ball",
         short="A tiny program with a bug that becomes a fairness question.",
         what="Two versions of the same short program: one with a subtle wraparound bug, one instrumented to explain exactly where the ball goes and why. Run both in your browser and decide whether the fixed version is fair.",
         use="Played first as a physical game in the room, then run as code. The bug is the point.",
         href="demos/pass-the-ball/"),
    dict(id="dbms", n=3, kind="nb", title="Databases &amp; re-identification",
         plain="Databases and re-identification notebook",
         short="SQL from zero, then Sweeney's linkage attack on an \"anonymous\" survey.",
         what="A Colab notebook that teaches SELECT, WHERE, and JOIN on mock data, then re-identifies survey respondents by joining on ZIP code, gender, and birth date. It also includes a wine-label dataset for a trademark research question and fuzzy string matching.",
         use="The backbone of the third class. Students write each query themselves before running it.",
         href="notebooks/03-databases.html", notebook="03-databases",
         drive="https://colab.research.google.com/drive/1pU8LvI8VoyaepEmPottVHWQZr53QzOrJ"),
    dict(id="reidentify", n=3, kind="here", title="Re-identify the survey",
         plain="Re-identify the survey",
         short="Write SQL in the browser until an anonymous survey has names.",
         what="A guided SQL lab with the class's mock tables: an \"anonymous\" cookie survey and a public, identified registry. Six short steps take you from your first SELECT to the JOIN that puts names back on the answers, and then show why it works. The database runs in your browser.",
         use="The live version of the linkage attack from the third class, made so anyone can try it in five minutes.",
         href="demos/reidentify/"),
    dict(id="hello-localhost", n=4, kind="here", title="Hello, localhost",
         plain="Hello, localhost (Wireshark replay)",
         short="A nine-line web page served from a laptop, and every packet it took.",
         what="The fourth class served a nine-line HTML file with <code>python3 -m http.server</code> and captured the exchange in Wireshark. This replay steps through all fourteen packets: the handshake, the request, the response, and the goodbye, with the bytes of each.",
         use="Run live on the projector. Students predict what the next packet will be before it appears.",
         href="demos/hello-localhost/"),
    dict(id="pizza", n=4, kind="here", title="Pizza poll: Section 230, four ways",
         plain="Pizza poll: Section 230, four ways",
         short="One poll, four designs, each mapped onto platform-liability doctrine.",
         what="Students vote for pizza on their phones in four versions of the same poll: a fixed list, an open list, a list that randomly rejects entries, and a ranking that secretly weights one topping. Each version tracks a line of Section 230 cases, from Roommates.com to algorithmic ranking.",
         use="In class, the whole room voted at once from their phones, then argued about which versions Section 230 protects. Here, the real app runs inside your browser and three simulated phones share one poll.",
         href="demos/pizza/", repo="https://github.com/nathanReitinger/roommates.com-demo"),
    dict(id="wayback-roommates", n=4, kind="live", title="Roommates.com, 2007",
         plain="Roommates.com in 2007 (Wayback Machine)",
         short="The questionnaire at the heart of the Ninth Circuit's case, as it looked.",
         what="The Internet Archive's captures of roommates.com from 2007, the period the en banc Ninth Circuit described. Reading the actual drop-down menus makes \"material contribution\" concrete.",
         use="Opened in class before the pizza poll.",
         ext="https://web.archive.org/web/2007/http://www.roommates.com/"),
    dict(id="panopti", n=5, kind="here", title="Panopti",
         plain="Panopti: a store that shows you what it knows",
         short="A fake store that shows you, live, everything it learns about you.",
         what="Shop in a convincing online store while a side panel narrates every inference it draws, every partner it shares with, and every ad it chooses. Then switch from notice-and-choice (V1) to a GDPR-style regime (V2) and exercise your rights: access (with a generated PDF), rectification, erasure, portability, objection.",
         use="In class, students shopped on their own phones, then voted: V1 or V2, which gives you more privacy? Here, the same Flask app runs inside your browser.",
         href="demos/panopti/", repo="https://github.com/nathanReitinger/privacyWaves"),
    dict(id="ml-lab", n=6, kind="here", title="Group Python lab",
         plain="Group Python lab: a first neural network",
         short="Teams write a table, a neuron, and a trained network in a shared editor.",
         what="Each team picks a name and gets a shared code editor (with live co-editing) and a run button. Four graded steps go from printing a line to training a small neural network, with friendly automatic checks under each one. The instructor watches every group's code from a roster.",
         use="The main event of the sixth class: teams code side by side while the instructor watches the roster fill in. Here, one team and the instructor's view run side by side in your browser.",
         href="demos/ml-lab/", repo="https://github.com/nathanReitinger/ML-basics-groupCoding"),
    dict(id="simsim", n=7, kind="live", title="simsim",
         plain="simsim: 101 image-similarity tests",
         short="Drop two images; 101 similarity tests, from file hashes to Meta's SSCD, vote on whether one copies the other.",
         what="A scanner that runs 101 tests side by side, from byte-level hashes and perceptual hashes to keypoints and neural copy detection, entirely in the browser. Its thesis is the lesson: computer similarity and legal similarity are different questions.",
         use="Groups generate look-alike images (\"your image vs. ChatGPT\") and score them, then argue about what the scores do and do not prove.",
         ext="https://nathanreitinger.github.io/simsim/", repo="https://github.com/nathanReitinger/simsim"),
    dict(id="gandalf", n=7, kind="live", title="Gandalf",
         plain="Gandalf: prompt injection, level by level",
         short="Talk a guarded AI into revealing its password, while it adds defenses.",
         what="A rebuild of Lakera's 2023 prompt-injection game for class: a real model knows a secret, and each level adds a defense. The page shows which defense stopped you, so the arms race is visible.",
         use="Played in teams; the instructor's dashboard tracks who got how far.",
         ext="https://gandalf.nathan-reitinger.workers.dev", repo="https://github.com/nathanReitinger/gandalf"),
    dict(id="encryption", n=8, kind="nb", title="Encryption, hands-on",
         plain="Encryption notebook",
         short="Caesar to AES: brute-force a PIN, salt a hash, encrypt with AES and RSA.",
         what="A Colab notebook that cracks every four-digit PIN, shows why salted, slow hashes (scrypt) matter, encrypts and decrypts with AES-GCM and RSA-OAEP, and explains Diffie&ndash;Hellman key exchange with paint.",
         use="Run during the (virtual) eighth class before the compelled-decryption discussion.",
         href="notebooks/08-encryption.html", notebook="08-encryption",
         drive="https://colab.research.google.com/drive/1tniWGcrrxqIcBOLw0FdOmnI3Jw_VCZDL"),
    dict(id="dialin-1986", n=9, kind="live", title="Dial-In 1986",
         plain="Dial-In 1986",
         short="Dial into a fictional 1986 computer, guess the password, look around. Was that a crime?",
         what="A period-accurate terminal simulation for teaching the Computer Fraud and Abuse Act. Students connect to a machine they have no account on, reason out a weak password from the login banner, list the files, and read them. They break nothing and take nothing.",
         use="Paired with a clip from <i>WarGames</i> (1983). Then: was that hacking? Instructor notes (with the answer) are in the repository.",
         ext="https://nathanreitinger.github.io/dialin-1986/", repo="https://github.com/nathanReitinger/dialin-1986"),
    dict(id="smash", n=9, kind="live", title="Stack Smash Stepper",
         plain="Stack Smash Stepper",
         short="Step through a buffer overflow, byte by byte, until it hijacks the program.",
         what="An interactive walk through the classic attack from Aleph One's \"Smashing the Stack for Fun and Profit\": first an overflow that flips a variable, then one that overwrites the return address and takes control of the program.",
         use="Projected and stepped through together, after the reading.",
         ext="https://nathanreitinger.github.io/smash/", repo="https://github.com/nathanReitinger/smash"),
    dict(id="is-this-hacking", n=9, kind="here", title="Is this hacking?",
         plain="Is this hacking? (class poll)",
         short="An anonymous phone poll: one scenario per screen, yes or no.",
         what="Students answer a warm-up and then a shuffled series of scenarios, from scraping to password sharing, each asking only: is it hacking? The instructor dashboard shows the room leaning one way or the other, grouped by theme.",
         use="Run on students' phones during the ninth class; the results drive the CFAA discussion. Here, the real app runs inside your browser with a student's phone and the instructor dashboard side by side.",
         href="demos/is-this-hacking/"),
]

# ---------------------------------------------------------------------------
# Readings. Each: t=title, a=authors, s=source/cite, p=pages assigned, u=url.
# ---------------------------------------------------------------------------
def R(t, a, s, u="", p="", note=""):
    return dict(t=t, a=a, s=s, u=u, p=p, note=note)


CLASSES = [
    dict(
        n=1, date="2026-08-25", title="Law on law", em="",
        short="Law on law",
        layer="people",
        tech="The computing stack &middot; algorithms &middot; source code to bits",
        desc="The first class asks two questions at once: what does good legal scholarship about technology look like, and what is actually inside the machine? Students sort legal scholarship into its archetypes, then walk down the computing stack from the person at the keyboard to the bits, and finish by playing a card game that turns out to be an algorithm.",
        agenda=[
            "<b>Law on law.</b> The archetypes of legal scholarship, the new legal empiricism, and the old question of whether there is a &ldquo;law of the horse.&rdquo;",
            "<b>The stack, top to bottom.</b> People, applications, operating systems, hardware, each with a real example: a password on a sticky note caught in a news photo, a headline rewritten in the browser's inspector, a language model called with one line of <code>curl</code>.",
            "<b>Spoons.</b> Play the card game, then write it as an algorithm and find the race condition.",
            "<b>Peek inside <code>print(\"hi\")</code>.</b> Source code to bytecode to bits to assembly to execution.",
            "<b>Straw poll.</b> Which computer science terms does the room already know? The answers shape the rest of the semester.",
        ],
        demos=["peek-inside", "spoons", "inspect"],
        prompts=[
            "Where in the stack does a legal rule actually bite: on the person, the program, or the machine?",
            "Write the rules of a game you know as an algorithm. What did you have to decide that the rulebook never said?",
        ],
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
        spoons=True,
    ),
    dict(
        n=2, date="2026-09-01", title="Data &amp; privacy, part one", em="the bit",
        short="Data &amp; privacy I",
        layer="data",
        tech="The bit &middot; data types &middot; data structures &middot; decision trees",
        desc="What is data, physically and logically? Students learn the building blocks of programming by writing a COMPAS-style risk score by hand, then run a deceptively simple program whose bug becomes a fairness question. The readings ask whether cyberlaw is its own field and how data-driven decisions discriminate without anyone intending it.",
        agenda=[
            "<b>Is there a law of cyberspace?</b> Easterbrook's horse against Lessig's code.",
            "<b>Building blocks.</b> Values, types, variables, booleans, and conditionals, in a shared notebook.",
            "<b>A risk score by hand.</b> Then the COMPAS debate in a confusion matrix: false positives, false negatives, and who bears each.",
            "<b>Decision trees.</b> &ldquo;Should I go for a run?&rdquo; on a napkin, then a tree trained on the iris flowers with scikit-learn.",
            "<b>Pass the Ball.</b> A physical game, then the same game as code. Find the bug; decide whether the fix is fair.",
            "<b><i>Riley v. California</i>.</b> Is a phone a container, or something else?",
        ],
        demos=["data-basics", "pass-the-ball"],
        prompts=[
            "Barocas and Selbst show discrimination without intent. At which step of a data pipeline would you intervene, and with what law?",
            "Kroll and coauthors argue accountability can be built in. What would an accountable risk score have to log, and for whom?",
        ],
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
        n=3, date="2026-09-08", title="Data &amp; privacy, part two", em="databases",
        short="Data &amp; privacy II",
        layer="data",
        tech="Database systems &middot; SQL &middot; joins &middot; k-anonymity &middot; differential privacy",
        desc="How do databases work, and why does &ldquo;anonymized&rdquo; data so often fail to stay anonymous? Students write SQL against a mock survey, then put names back on it by joining a public registry on ZIP code, gender, and birth date: Latanya Sweeney's famous attack in a few lines. Then the defenses: k-anonymity, secure computation, synthetic data, and differential privacy.",
        agenda=[
            "<b>Relational databases.</b> Tables, keys, and SQL: <code>SELECT</code>, <code>WHERE</code>, <code>AND</code>, and the <code>JOIN</code>.",
            "<b>Re-identification, live.</b> An anonymous survey joined to an identified registry on {ZIP, gender, birth date}.",
            "<b>What counts as identifying.</b> PII in the statutes (Schwartz &amp; Solove) against PII in practice (Ohm).",
            "<b>Defenses.</b> k-anonymity; an average salary computed without anyone revealing theirs; synthetic data; differential privacy by randomized response.",
            "<b>A paper idea.</b> Count the tells of AI-written text, like the em dash, in pro se court filings.",
        ],
        demos=["dbms", "reidentify"],
        prompts=[
            "If a dataset can be re-identified by joining it with another, is it personal data? Who is responsible: the publisher or the person who joins?",
            "Cohen and Nissim give &ldquo;singling out&rdquo; a mathematical definition. Should courts adopt formal definitions of legal terms?",
        ],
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
        n=4, date="2026-09-15", title="The internet, part one", em="protocols",
        short="The internet I",
        layer="network",
        tech="TCP/IP &middot; HTTP &middot; the protocol stack &middot; Section 230",
        desc="What actually happens when you load a web page? Students serve a nine-line HTML file from a laptop and watch the whole conversation in Wireshark before turning to platform liability. A live pizza poll, run four ways, maps onto Section 230 doctrine: neutral tools, open forums, filtering, and algorithmic ranking.",
        agenda=[
            "<b>The protocol stack.</b> Application, transport, network, link, and why the internet's openness was a design choice (Zittrain's generativity).",
            "<b>Hello, localhost.</b> Serve <code>index.html</code> with <code>python3 -m http.server</code>, load it, and capture the exchange in Wireshark.",
            "<b>Roommates.com in 2007.</b> The questionnaire itself, through the Wayback Machine.",
            "<b>The pizza poll.</b> Vote four ways (fixed list, open list, filtered list, weighted ranking) and decide when the &ldquo;platform&rdquo; becomes a speaker.",
            "<b><i>Moody v. NetChoice</i>.</b> Is content moderation the platform's own expression?",
        ],
        demos=["hello-localhost", "pizza", "wayback-roommates"],
        prompts=[
            "Under <i>Roommates.com</i>, a site that materially contributes to illegality loses its immunity. Which of the four poll designs materially contributes?",
            "If ranking is expression (<i>Moody</i>), is a weighting formula an editorial judgment? Does it matter whether users can see it?",
        ],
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
        n=5, date="2026-09-22", title="The internet, part two", em="tracking",
        short="The internet II",
        layer="apps",
        tech="Cookies &middot; fingerprinting &middot; third-party trackers &middot; data subject rights",
        desc="Students shop in a fake store, Panopti, that shows them in real time everything it is learning about them and whom it is selling it to. Then they switch from a notice-and-choice regime to a GDPR-style one, exercise their rights, and vote on which version actually has more privacy.",
        agenda=[
            "<b>How tracking works.</b> Cookies, pixels, fingerprinting, and the third-party ecosystem, measured across a million sites.",
            "<b>Panopti, version one.</b> Notice and choice: click &ldquo;accept,&rdquo; shop, and watch the profile assemble itself.",
            "<b>Panopti, version two.</b> A managerial, GDPR-style regime: access requests, rectification, erasure, portability, objection.",
            "<b>The vote.</b> V1 or V2: which has more privacy?",
            "<b>The cost of consent.</b> How long it would take to read every privacy policy you agree to, and what breach reports reveal.",
        ],
        demos=["panopti"],
        prompts=[
            "Solove calls privacy self-management a consent dilemma. Did version two solve it or only add paperwork?",
            "Waldman argues privacy law has gone managerial. Where in Panopti did compliance stand in for protection?",
        ],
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
        n=6, date="2026-09-29", title="Machine learning, part one", em="wow, this is going great",
        short="Machine learning I",
        layer="models",
        tech="Neural networks &middot; training &middot; the data pipeline",
        desc="Teams write their first neural network together, in the browser, in a shared editor: first a table, then a single neuron, then a trained model. The readings ask what machine learning can tell us about courts: whether Supreme Court outcomes are predictable, and what lawyers should know about &ldquo;playing with the data.&rdquo;",
        agenda=[
            "<b>Problem solving as logic.</b> The AND function as a truth table, then as a neuron.",
            "<b>The group lab.</b> Each team gets a shared editor and works up from a table to a neuron to a training loop.",
            "<b>Inside a vision model.</b> How a convolutional network reads a handwritten digit: convolution, flattening, dense layers, softmax.",
            "<b>Predicting the Court.</b> Katz and coauthors, Stiglitz, and newer studies with large language models, side by side.",
            "<b>The pipeline.</b> Lehr and Ohm's stages, and the legal choices hiding inside the technical ones.",
        ],
        demos=["ml-lab"],
        prompts=[
            "Katz and coauthors predict roughly seventy percent of outcomes correctly. Is that impressive? Compared with what baseline?",
            "Lehr and Ohm separate &ldquo;playing with the data&rdquo; from the running model. Which stage deserves the most legal scrutiny?",
        ],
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
        n=7, date="2026-10-06", title="Machine learning, part two", em="uh oh",
        short="Machine learning II",
        layer="models",
        tech="Memorization &middot; diffusion models &middot; similarity &middot; prompt injection",
        desc="Do generative models copy? Students try to get an image model to reproduce a picture and run the result through 101 similarity tests, learning that computer similarity and legal similarity are different questions. Then they try to talk a guarded AI into giving up its password.",
        agenda=[
            "<b>What a model keeps.</b> A one-layer network trained on one kind of example and asked for another.",
            "<b>Your image vs. ChatGPT's.</b> Groups make look-alikes and score them in simsim.",
            "<b>Replication in diffusion models.</b> What Somepalli and coauthors found, and what the SSCD copy detector measures (and does not).",
            "<b>Doctrine meets the metrics.</b> Substantial similarity, <i>Rogers v. Koons</i>, <i>Warhol</i>.",
            "<b>Gandalf.</b> Prompt injection against a model guarding a secret, level by level.",
        ],
        demos=["simsim", "gandalf"],
        prompts=[
            "Cooper and Grimmelmann argue that a model that can reproduce its training data contains it. Do you agree? What follows if so?",
            "simsim flags a pair as a likely copy. What would a court still need to know before calling it infringement?",
        ],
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
        n=8, date="2026-10-13", title="Security, part one", em="encryption",
        short="Security I",
        layer="crypto",
        tech="Ciphers &middot; hashing &middot; AES &middot; RSA &middot; Diffie&ndash;Hellman",
        desc="How does encryption work, and can the government make you unlock your phone? Students brute-force a four-digit PIN, see why salted hashes slow an attacker down, encrypt with AES and RSA, and mix paint to understand key exchange. Then the crypto wars, key escrow, and whether the Fifth Amendment protects a password. (This class met online.)",
        agenda=[
            "<b>From Caesar to AES.</b> What a cipher is and what a key does.",
            "<b>Brute force.</b> All ten thousand PINs in a blink, then slowed to a crawl with salted scrypt hashes.",
            "<b>The toolkit.</b> Confidentiality, integrity, availability; symmetric and asymmetric encryption; Diffie&ndash;Hellman as paint mixing.",
            "<b>The crypto wars.</b> Key escrow then and now: <i>Keys Under Doormats</i>.",
            "<b>Compelled decryption.</b> Scheffler and Varia's games: when is entering a password testimony?",
        ],
        demos=["encryption"],
        prompts=[
            "Is unlocking with a password testimonial while unlocking with a face is not? What does the technology suggest the line should be?",
            "Abelson and coauthors argue exceptional access is insecure by design. What evidence would change your mind?",
        ],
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
        n=9, date="2026-11-05", title="Security, part two", em="hacking",
        short="Security II",
        layer="memory",
        tech="Memory &middot; the call stack &middot; buffer overflows &middot; the CFAA",
        desc="What is hacking, legally and technically? Students dial into a fictional 1986 computer and guess their way in, step through a buffer overflow byte by byte, and vote on a series of scenarios: is this hacking? The readings run from the Morris worm and &ldquo;Smashing the Stack&rdquo; to the Supreme Court's narrowing of the Computer Fraud and Abuse Act. (A make-up session, moved from October 20.)",
        agenda=[
            "<b>Dial-In 1986.</b> Connect to a machine you have no account on, reason out its password, look around. What crime, if any, did you commit?",
            "<b>Smashing the stack.</b> An overflow that flips a variable, then one that hijacks the return address.",
            "<b>Is this hacking?</b> An anonymous class poll on scenarios from scraping to password sharing.",
            "<b>The CFAA over time.</b> Prosecutions by year, the Morris worm, and <i>Van Buren</i>'s gates.",
            "<b>robots.txt.</b> An honor system for crawlers, and AI companies' bots, as an access control?",
        ],
        demos=["dialin-1986", "smash", "is-this-hacking"],
        prompts=[
            "After <i>Van Buren</i>, is ignoring a site's robots.txt access &ldquo;without authorization&rdquo;?",
            "Thompson shows you cannot fully trust code you did not write yourself. What does that mean for evidence and for liability?",
        ],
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

PRESENTATIONS = dict(
    dates=["2026-10-27", "2026-11-10", "2026-11-17", "2026-11-24"],
    title="Research presentations",
    desc="The last four sessions belong to the students. Each presents a paper in progress for fifteen minutes, then takes questions from the room. The presentations double as a workshop: drafts are due the same week, and the questions feed directly into revisions.",
)

DEADLINES = [
    ("2026-08-25", "First class", ""),
    ("2026-09-22", "Topic approved", "1&ndash;2 paragraph proposal"),
    ("2026-10-27", "Presentations begin", "15 min + Q&amp;A"),
    ("2026-11-10", "First draft due", "full draft for feedback"),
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

PAPER_TYPES = [
    ("Qualitative", "Doctrinal or theoretical analysis of a legal question a technology raises."),
    ("Quantitative", "Measure something with data: court filings, privacy policies, model outputs."),
    ("Translation", "Explain a technology accurately to a legal audience and show what follows."),
    ("Tool", "Build something (a demo, a scraper, a checker) and write up what it shows."),
    ("Measurement", "Audit a system in the world, such as tracking on a set of sites, and report."),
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


# Cases and papers taken up in class without being assigned. Shown on the
# class pages only, so the syllabus page stays exactly the syllabus.
DISCUSSED = {
    5: [R("The Cost of Reading Privacy Policies", "Aleecia M. McDonald &amp; Lorrie Faith Cranor", "4 I/S: J.L. &amp; Pol'y for Info. Soc'y 543 (2008)", "https://kb.osu.edu/handle/1811/72839")],
    9: [R("Van Buren v. United States", "", "593 U.S. 374 (2021)", "https://www.supremecourt.gov/opinions/20pdf/593us2r42_n7ip.pdf")],
}
for _c in CLASSES:
    _c["discussed"] = DISCUSSED.get(_c["n"], [])
