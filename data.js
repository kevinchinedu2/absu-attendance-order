/**
 * Abia State University, Uturu (ABSU) — Attendance Order
 * Core institutional reference data & geofence configuration.
 */
window.ABSU_DATA = {
  university: {
    name: "Abia State University, Uturu",
    shortName: "ABSU",
    motto: "Excellence and Service",
    locationLabel: "Uturu, Isuikwuato LGA, Abia State, Nigeria",
    // Campus center between Faculty of Engineering (5.8195, 7.3960) and Main Gate (5.8260, 7.3975)
    center: {
      lat: 5.8225,
      lng: 7.3965,
    },
    // Covers main campus faculties, lecture theatres, hostels, and gates
    geofenceRadiusMeters: 1800,
  },

  sessions: [
    "2024/2025",
    "2025/2026",
    "2026/2027",
    "2027/2028",
  ],

  levels: [
    "100 Level",
    "200 Level",
    "300 Level",
    "400 Level",
    "500 Level",
    "600 Level",
  ],

  faculties: {
    "Computing & Cybernetic Sciences": [
      "Computer Science",
      "Cyber Security",
      "Software Engineering",
      "Information Technology",
      "Data Science",
    ],
    "Engineering": [
      "Civil Engineering",
      "Computer Engineering",
      "Electrical & Electronics Engineering",
      "Mechanical Engineering",
      "Information & Communication Engineering",
    ],
    "Physical Sciences": [
      "Mathematics",
      "Industrial Physics",
      "Industrial Chemistry",
      "Statistics",
      "Geology",
    ],
    "Biological Sciences": [
      "Biochemistry",
      "Microbiology",
      "Animal & Environmental Biology",
      "Plant Science & Biotechnology",
    ],
    "Law": [
      "Public & International Law",
      "Private & Property Law",
      "Commercial & Industrial Law",
      "Jurisprudence & Legal Theory",
    ],
    "Medicine & Health Sciences": [
      "Medicine & Surgery",
      "Anatomy",
      "Physiology",
      "Nursing Science",
      "Medical Laboratory Science",
      "Optometry",
      "Public Health",
    ],
    "Economics & Management Sciences": [
      "Accountancy",
      "Banking & Finance",
      "Business Administration",
      "Economics",
      "Management",
      "Marketing",
    ],
    "Agriculture": [
      "Agricultural Economics & Extension",
      "Animal Science & Fisheries",
      "Crop Production & Protection",
      "Food Science & Technology",
      "Soil Science",
    ],
    "Education": [
      "Educational Management & Planning",
      "Guidance & Counselling",
      "Library & Information Science",
      "Science Education",
      "Curriculum & Teaching",
      "Business Education",
    ],
    "Environmental Studies": [
      "Architecture",
      "Building Technology",
      "Estate Management",
      "Geography & Planning",
      "Urban & Regional Planning",
      "Fine & Applied Arts",
    ],
    "Humanities": [
      "English Language & Literature",
      "History & International Studies",
      "Linguistics & Communication Studies",
      "French",
      "Igbo Studies",
      "Philosophy",
      "Religious Studies",
    ],
    "Social Sciences": [
      "Mass Communication",
      "Political Science",
      "Government & Public Administration",
      "Sociology",
      "Psychology",
    ],
  },

  // Common suggested courses so Course Reps can select quickly or type custom ones
  suggestedCourses: [
    { code: "CSC 201", title: "Computer Programming I", lecturer: "Dr. C. Okafor" },
    { code: "CSC 203", title: "Discrete Structures", lecturer: "Prof. E. Nwosu" },
    { code: "CSC 205", title: "Operating Systems Fundamentals", lecturer: "Dr. A. Uche" },
    { code: "MTH 201", title: "Mathematical Methods I", lecturer: "Dr. K. Eze" },
    { code: "GST 211", title: "Logic, Philosophy & Human Existence", lecturer: "Dr. O. Nnadi" },
    { code: "ENG 201", title: "Engineering Mathematics I", lecturer: "Engr. P. Kalu" },
    { code: "LAW 211", title: "Constitutional Law I", lecturer: "Barr. I. Oji" },
    { code: "ACC 201", title: "Financial Accounting I", lecturer: "Dr. N. Ibe" },
    { code: "MCB 201", title: "General Microbiology", lecturer: "Dr. B. Okoro" },
    { code: "CHM 101", title: "General Chemistry I", lecturer: "Prof. G. Dike" },
    { code: "PHY 101", title: "General Physics I", lecturer: "Dr. S. Agwu" },
    { code: "STA 201", title: "Statistics for Physical Sciences", lecturer: "Mr. R. Ogbonna" },
    { code: "ECO 201", title: "Principles of Microeconomics", lecturer: "Dr. F. Chidi" },
    { code: "MAC 201", title: "Introduction to Mass Communication", lecturer: "Dr. M. Eke" },
    { code: "SEN 301", title: "Software Architecture & Design", lecturer: "Dr. T. Obi" },
    { code: "CYB 301", title: "Network Security & Cryptography", lecturer: "Dr. V. Ama" },
  ],
};
