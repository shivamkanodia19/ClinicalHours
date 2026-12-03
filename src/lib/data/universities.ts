// Common US Universities for autocomplete
// Note: For a more comprehensive list, consider using the College Scorecard API
// https://collegescorecard.ed.gov/data/documentation/
const BASE_UNIVERSITIES = [
  "Arizona State University", "Auburn University", "Boston University",
  "Brigham Young University", "Brown University", "California Institute of Technology",
  "Carnegie Mellon University", "Columbia University", "Cornell University",
  "Dartmouth College", "Duke University", "Emory University",
  "Florida State University", "George Washington University", "Georgetown University",
  "Georgia Institute of Technology", "Harvard University", "Indiana University",
  "Johns Hopkins University", "Massachusetts Institute of Technology",
  "Michigan State University", "New York University", "North Carolina State University",
  "Northwestern University", "Ohio State University", "Pennsylvania State University",
  "Princeton University", "Purdue University", "Rice University",
  "Rutgers University", "Stanford University", "Texas A&M University",
  "Tufts University", "University of California, Berkeley",
  "University of California, Los Angeles", "University of California, San Diego",
  "University of Chicago", "University of Florida", "University of Georgia",
  "University of Illinois Chicago", "University of Illinois Urbana-Champaign", "University of Maryland", "University of Michigan",
  "University of North Carolina at Chapel Hill", "University of Pennsylvania",
  "University of Southern California", "University of Texas at Austin",
  "University of Virginia", "University of Washington", "Vanderbilt University",
  "Virginia Tech", "Washington University in St. Louis", "Yale University",
  "Baylor University", "Boston College", "Case Western Reserve University", "Clemson University", "Colorado State University", "DePaul University", "Drexel University", "Florida International University", "Fordham University", "George Mason University", "Howard University", "Illinois State University", "Iowa State University", "Loyola University Chicago", "Northeastern University", "Oregon State University", "Rutgers University-Newark", "San Diego State University", "Santa Clara University", "Temple University", "Texas Tech University", "Tulane University", "University of Alabama", "University of Arizona", "University of California, Davis", "University of California, Irvine", "University of California, Santa Barbara", "University of Central Florida", "University of Cincinnati", "University of Colorado Boulder", "University of Connecticut", "University of Houston", "University of Iowa", "University of Kansas", "University of Kentucky", "University of Miami", "University of Minnesota", "University of Missouri", "University of Notre Dame", "University of Oregon", "University of Pittsburgh", "University of Rochester", "University of South Carolina", "University of South Florida", "University of Tennessee", "University of Texas at Dallas", "University of Texas at San Antonio", "University of Utah", "University of Wisconsin-Madison", "Villanova University", "Wake Forest University", "West Virginia University", "Wayne State University",
];

// System campuses and other well-known schools students search by short name (UT, UC, CSU, SUNY, CUNY).
const SYSTEM_CAMPUSES = [
  "University of Texas at Arlington", "University of Texas at El Paso", "University of Texas Rio Grande Valley", "University of Texas at Tyler",
  "University of California, Santa Cruz", "University of California, Riverside", "University of California, Merced", "University of California, San Francisco",
  "California State University, Long Beach", "California State University, Fullerton", "California State University, Northridge", "California State University, Sacramento",
  "California State University, Los Angeles", "California State University, Fresno", "California State University, San Marcos", "California State University, East Bay",
  "San Francisco State University", "San Jose State University", "California Polytechnic State University, San Luis Obispo",
  "Stony Brook University", "Binghamton University", "University at Buffalo", "University at Albany",
  "Hunter College", "Baruch College", "Brooklyn College", "Queens College", "City College of New York", "John Jay College of Criminal Justice",
];

export const COMMON_UNIVERSITIES: string[] = [...BASE_UNIVERSITIES, ...SYSTEM_CAMPUSES];
