/**
 * Copy-paste prompts students give ChatGPT/Claude/Gemini to turn messy notes into a format our importers read.
 * The rule that matters most: the model reformats only. It must never reword, summarize, fix or invent content.
 */

const SHARED_RULES = `Rules (follow all of them):
- Do NOT change, reword, summarize, shorten, correct, translate or "improve" any of my text. Copy my words exactly, including typos.
- Do NOT add anything I did not write. No invented dates, hours, sites, names or details.
- If something is missing (for example no date or no hours), leave it out or blank. Never guess.
- Keep every entry. Do not merge, split or drop entries.
- Only change the layout so it matches the format below.`;

export const JOURNAL_IMPORT_PROMPT = `I want to import my clinical experience notes into ClinicalHours. Reformat the notes I paste below into the exact format shown. You are only formatting, not editing.

${SHARED_RULES}

Format, one block per entry, separated by a blank line:

## YYYY-MM-DD - Short title (only if my notes already have a title or heading for it)
*Site: name of the place | Hours: number | Tags: tag1, tag2*
The entry text, copied exactly as I wrote it. Keep my paragraphs.

Details:
- The date line must start with "## " followed by the date as YYYY-MM-DD.
- The *Site | Hours | Tags* line is optional. Include only the parts my notes actually state. Hours is a plain number like 4 or 3.5.
- Output only the formatted entries in one code block, nothing else.

My notes:
[paste your notes here]`;

export const TRACKER_IMPORT_PROMPT = `I want to import my list of clinical volunteering/shadowing places into ClinicalHours. Turn the list I paste below into CSV. You are only formatting, not editing.

${SHARED_RULES}

Use exactly this header row:
Site,Role,Status,Applied,Deadline,Follow-up,Contact,Hours,Notes

Details:
- One row per place. Site is required; every other column can be blank.
- Status must be one of: Saved, Researching, Applied, Waiting, Interview, Accepted, Rejected, Archived. Pick the one that matches what I wrote. If I didn't say, leave it blank.
- Dates as YYYY-MM-DD. Hours as a plain number.
- Put quotes around any value that contains a comma.
- Output only the CSV in one code block, nothing else.

My list:
[paste your list here]`;

export const HOURS_IMPORT_PROMPT = `I want to import the clinical hours I already logged into ClinicalHours. Turn the notes I paste below into CSV. You are only formatting, not editing.

${SHARED_RULES}

Use exactly this header row:
Date,Organization,Activity,Hours,Supervisor,Notes

Details:
- One row per shift. If I only have a total for a place over a period, make ONE row for it and write the period in the Date column as YYYY-MM-DD to YYYY-MM-DD, with the total in Hours.
- Date as YYYY-MM-DD. If my notes give no date, leave it blank.
- Organization is the place name exactly as I wrote it.
- Activity must be one of: Clinical volunteering, Shadowing, Paid clinical work, Non-clinical volunteering, Community service, Research, Teaching / tutoring, Leadership, Other. Use the closest one only if my notes make it clear. Otherwise leave it blank.
- Hours as a plain number like 4 or 3.5. If I gave minutes, convert them (90 minutes is 1.5). If no hours are given, leave it blank.
- Supervisor and Notes are optional. Copy my words exactly.
- Put quotes around any value that contains a comma.
- Output only the CSV in one code block, nothing else.

My notes:
[paste your notes here]`;
