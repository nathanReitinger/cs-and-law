
-- =========================================================================
--  PRIVACY LAB: How "Anonymous" Data Can Re-Identify You
-- =========================================================================
--  This demo recreates a classic privacy lesson: Latanya Sweeney's famous
--  1997 finding that ~87% of Americans can be uniquely identified using
--  just three "harmless" facts: ZIP code + gender + date of birth.
--  She used this exact trick to re-identify the Governor of Massachusetts
--  inside "anonymized" hospital records.
--
--  ⚠️  SAFETY NOTE: All SSNs below use area numbers 900-999, a range the
--  Social Security Administration has NEVER issued. These are guaranteed
--  fake -- they cannot belong to a real person. This is the same idea as
--  using 4111-1111-1111-1111 as a fake credit card number in a tutorial.
--  All names, zips, and DOBs are randomly generated fiction.
--
--  THE SETUP:
--    1) identified_registry  -- a "sensitive" master file: name + SSN +
--                                zip/gender/DOB. Think DMV or voter rolls.
--    2) cookie_survey        -- a "harmless" public survey: favorite
--                                cookie + zip/gender/DOB. NO name, NO SSN.
--                                This is the kind of data companies often
--                                release thinking it's anonymous.
--
--  THE POINT: even though cookie_survey has no name or SSN, joining it to
--  identified_registry on just zip + gender + DOB can unmask exactly who
--  filled it out -- and their SSN along with it.
-- =========================================================================

DROP TABLE IF EXISTS cookie_survey;
DROP TABLE IF EXISTS identified_registry;

-- -------------------------------------------------------------------------
-- STEP 1: The "sensitive" identified registry
--   This is the kind of file that should NEVER be public: real names
--   tied directly to SSNs.
-- -------------------------------------------------------------------------
CREATE TABLE identified_registry (
    person_id    INTEGER PRIMARY KEY,
    first_name   VARCHAR(50) NOT NULL,
    last_name    VARCHAR(50) NOT NULL,
    ssn          VARCHAR(11) NOT NULL,   -- format ###-##-#### (fake, area 900-999)
    zip_code     VARCHAR(5)  NOT NULL,
    gender       VARCHAR(1)  NOT NULL,   -- 'M' or 'F'
    date_of_birth DATE NOT NULL
);

-- -------------------------------------------------------------------------
-- STEP 2: The "harmless" cookie survey
--   No names. No SSNs. Looks totally anonymous... but it kept zip code,
--   gender, and date of birth "just for demographics."
-- -------------------------------------------------------------------------
CREATE TABLE cookie_survey (
    survey_id       INTEGER PRIMARY KEY,
    favorite_cookie VARCHAR(40) NOT NULL,
    zip_code        VARCHAR(5)  NOT NULL,
    gender          VARCHAR(1)  NOT NULL,
    date_of_birth   DATE NOT NULL
);

-- STEP 3: Populate the identified registry (30 people)
INSERT INTO identified_registry (person_id, first_name, last_name, ssn, zip_code, gender, date_of_birth) VALUES
(1, 'David', 'Jones', '912-47-9549', '20003', 'F', '1996-01-03'),
(2, 'Sandra', 'Taylor', '908-31-1487', '98101', 'M', '1957-02-14'),
(3, 'Susan', 'Johnson', '907-74-9594', '19104', 'M', '1969-11-21'),
(4, 'Mary', 'Davis', '918-70-1930', '98101', 'M', '1990-03-10'),
(5, 'Elizabeth', 'Moore', '947-13-8975', '60614', 'M', '1961-10-19'),
(6, 'Charles', 'Johnson', '999-41-7629', '98101', 'M', '1986-11-18'),
(7, 'Sandra', 'Anderson', '989-32-1342', '10001', 'F', '1974-04-26'),
(8, 'Elizabeth', 'Taylor', '977-10-1935', '30305', 'F', '1976-12-15'),
(9, 'Susan', 'Garcia', '985-10-9144', '02138', 'F', '1964-08-14'),
(10, 'Betty', 'Lewis', '963-75-7475', '19104', 'F', '1976-12-12'),
(11, 'Mark', 'Williams', '907-94-5073', '94301', 'F', '1985-12-22'),
(12, 'Nancy', 'Clark', '902-60-5824', '78701', 'F', '1973-12-13'),
(13, 'Karen', 'Brown', '916-95-4057', '30305', 'F', '1958-04-25'),
(14, 'Richard', 'Robinson', '970-36-2244', '98101', 'F', '1960-03-15'),
(15, 'Margaret', 'Moore', '929-20-1360', '98101', 'F', '2000-07-12'),
(16, 'John', 'Davis', '923-34-4620', '19104', 'M', '1955-08-27'),
(17, 'John', 'Wilson', '988-66-0885', '10001', 'F', '1994-10-11'),
(18, 'Paul', 'Ramirez', '961-82-6561', '94301', 'F', '1980-07-13'),
(19, 'Michael', 'Williams', '976-07-1678', '78701', 'M', '1983-03-04'),
(20, 'Charles', 'Jones', '926-79-6165', '94301', 'M', '1978-10-01'),
(21, 'Daniel', 'Rodriguez', '914-63-7635', '94301', 'F', '1993-06-16'),
(22, 'Jessica', 'Martinez', '994-34-7842', '78701', 'M', '1964-02-24'),
(23, 'Thomas', 'Smith', '903-98-8653', '20003', 'M', '1988-06-05'),
(24, 'Daniel', 'Ramirez', '921-46-3651', '78701', 'M', '1999-05-17'),
(25, 'Sarah', 'Harris', '930-52-3715', '60614', 'F', '1995-04-20'),
(26, 'Thomas', 'Thomas', '960-34-3173', '30305', 'F', '2001-01-01'),
(27, 'Barbara', 'Anderson', '929-61-3223', '94301', 'F', '1978-02-08'),
(28, 'Michael', 'Thomas', '984-16-6366', '94301', 'M', '1985-11-12'),
(29, 'Jessica', 'Lewis', '992-51-7589', '94301', 'M', '1982-11-11'),
(30, 'Lisa', 'Williams', '975-60-2395', '10001', 'M', '1965-03-01');

-- STEP 4: Populate the "anonymous" cookie survey (same 30 people, no names/SSNs)
INSERT INTO cookie_survey (survey_id, favorite_cookie, zip_code, gender, date_of_birth) VALUES
(1, 'Molasses', '30305', 'F', '2001-01-01'),
(2, 'Shortbread', '98101', 'M', '1957-02-14'),
(3, 'Shortbread', '30305', 'F', '1976-12-15'),
(4, 'Molasses', '98101', 'M', '1986-11-18'),
(5, 'Macadamia White Chip', '19104', 'M', '1969-11-21'),
(6, 'Molasses', '02138', 'F', '1964-08-14'),
(7, 'Molasses', '10001', 'F', '1974-04-26'),
(8, 'Oatmeal Raisin', '19104', 'F', '1976-12-12'),
(9, 'Molasses', '94301', 'F', '1985-12-22'),
(10, 'Macadamia White Chip', '30305', 'F', '1958-04-25'),
(11, 'Sugar Cookie', '20003', 'M', '1988-06-05'),
(12, 'Macadamia White Chip', '94301', 'M', '1982-11-11'),
(13, 'Snickerdoodle', '98101', 'F', '2000-07-12'),
(14, 'Chocolate Chip', '78701', 'M', '1983-03-04'),
(15, 'Peanut Butter', '94301', 'M', '1985-11-12'),
(16, 'Macadamia White Chip', '98101', 'F', '1960-03-15'),
(17, 'Molasses', '10001', 'M', '1965-03-01'),
(18, 'Gingerbread', '10001', 'F', '1994-10-11'),
(19, 'Molasses', '98101', 'M', '1990-03-10'),
(20, 'Gingerbread', '94301', 'F', '1993-06-16'),
(21, 'Chocolate Chip', '20003', 'F', '1996-01-03'),
(22, 'Peanut Butter', '60614', 'F', '1995-04-20'),
(23, 'Shortbread', '78701', 'M', '1999-05-17'),
(24, 'Chocolate Chip', '94301', 'F', '1980-07-13'),
(25, 'Oatmeal Raisin', '60614', 'M', '1961-10-19'),
(26, 'Snickerdoodle', '78701', 'F', '1973-12-13'),
(27, 'Snickerdoodle', '78701', 'M', '1964-02-24'),
(28, 'Chocolate Chip', '19104', 'M', '1955-08-27'),
(29, 'Snickerdoodle', '94301', 'M', '1978-10-01'),
(30, 'Double Chocolate', '94301', 'F', '1978-02-08');