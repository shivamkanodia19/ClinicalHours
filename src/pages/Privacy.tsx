import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { PageShell } from "@/components/layout/PageShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { SUPPORT_EMAIL } from "@/lib/site";

const Privacy = () => {
  return (
    <>
      <Helmet>
        <title>Privacy Policy | ClinicalHours</title>
        <meta name="description" content="Learn how ClinicalHours collects, uses, stores, and safeguards your personal information." />
        <link rel="canonical" href="https://www.clinicalhours.org/privacy" />
        <meta property="og:title" content="Privacy Policy | ClinicalHours" />
        <meta property="og:description" content="Learn how ClinicalHours collects, uses, stores, and safeguards your personal information." />
        <meta property="og:url" content="https://www.clinicalhours.org/privacy" />
        <meta property="og:type" content="website" />
      </Helmet>
      <PageShell>
        <PageHeader title="Privacy policy" description="Last updated December 3, 2026" />

        <div className="prose-ledger text-body [&_h2]:mb-3 [&_h2]:mt-12 [&_h2]:font-display [&_h2]:text-h2 [&_h3]:mb-2 [&_h3]:mt-8 [&_h3]:text-h4 [&_h3]:font-semibold [&_li]:my-1 [&_p]:mb-4 [&_ul]:mb-4 [&_ul]:list-disc [&_ul]:pl-5 [&_section:first-child_h2]:mt-0">
            <section>
              <h2>1. Introduction</h2>
              <p>
                <span>Clinical</span><span className="font-semibold">Hours</span> ("<span>Clinical</span><span className="font-semibold">Hours</span>," "we," "our," or "us") values your privacy and is committed to protecting your personal data. This Privacy Policy explains how we collect, use, store, and safeguard your information when you access our website at clinicalhours.org, use our mobile or web applications, or otherwise interact with our services (collectively, the "Platform").
              </p>
              <p>
                By accessing or using the Platform, you agree to this Privacy Policy. If you do not agree, please discontinue use of the Platform.
              </p>
            </section>

            <section>
              <h2>2. Information We Collect</h2>
              <p>
                We collect personal and usage information in the following categories:
              </p>
              
              <h3>2.1 Account Information</h3>
              <p>When you create an account, we collect:</p>
              <ul>
                <li>Full name</li>
                <li>Email address</li>
                <li>Password (stored in encrypted form)</li>
                <li>Optional profile details such as school name, graduation year, avatar, or major</li>
              </ul>

              <h3>2.2 Activity Data</h3>
              <p>We collect data related to your interactions on the Platform, including:</p>
              <ul>
                <li>Saved and viewed opportunities</li>
                <li>Submitted reviews, ratings, questions, and answers</li>
                <li>Votes and other in-app actions</li>
                <li>Hours you log, shifts you schedule, journal entries, and applications you track</li>
                <li>Requests to re-check a listing's volunteer status, and the places you ask us to alert you about</li>
                <li>Your answers to the short questions about a place, such as whether it is taking volunteers. A yes or no answer also asks our crawler to re-read that place's page. On the listing, answers appear only as an anonymous count (for example "3 students said they were taking volunteers") with no name, never your individual answer. Only you and the ClinicalHours team can see who answered</li>
                <li>Your answer if you tell us how you heard about ClinicalHours</li>
              </ul>
              <p>
                If you use the hours tracker without an account, your entries stay in your browser on that device until you sign up, when they are copied to your account.
              </p>

              <h3>2.3 Location Data</h3>
              <p>
                If you enable location-based search, we may collect approximate geographic data (city, state, coordinates) to show opportunities near you. You can disable location sharing at any time through your device or browser settings.
              </p>

              <h3>2.4 Files and Uploads</h3>
              <p>
                If you choose to upload files (such as resumes or documents), they are stored securely and accessible only to you and authorized systems performing service functions.
              </p>

              <h3>2.5 Automatically Collected Data</h3>
              <p>We automatically collect technical data when you use the Platform, including:</p>
              <ul>
                <li>IP address and device identifiers</li>
                <li>Browser type, operating system, and access times</li>
                <li>Pages viewed, navigation paths, and interactions</li>
              </ul>
              <p>
                This helps us maintain system security, analyze usage patterns, and improve performance.
              </p>

              <h3>2.6 AI Assistant Connector</h3>
              <p>
                The public connector at clinicalhours.org/mcp lets AI assistants such as Claude and ChatGPT search our directory of facilities. It needs no account and cannot change anything. For each request we record the tool used, the filters sent, the first 80 characters of any search text, the number of results, the response time, and the name and version of the calling app. This record does not include IP addresses, account details, or other user identifiers. Your conversation with the assistant is not shared with us; we receive only the search the assistant sends. Our hosting provider processes ordinary request data, such as IP addresses, under the terms described in section 5. See <Link to="/connect" className="link">how to connect</Link>.
              </p>
            </section>

            <section>
              <h2>3. How We Use Your Information</h2>
              <p>We use collected data to:</p>
              <ul>
                <li>Operate and maintain the Platform</li>
                <li>Provide personalized features and recommendations</li>
                <li>Facilitate user-generated content such as reviews or questions</li>
                <li>Communicate updates, reminders, or important service notices</li>
                <li>Ensure compliance with our Terms and prevent misuse or fraud</li>
                <li>Analyze trends and improve the user experience</li>
              </ul>
              <p>
                We do not sell or rent personal data to third parties.
              </p>
            </section>

            <section>
              <h2>4. Legal Basis for Processing</h2>
              <p>
                If you are located in a jurisdiction that requires a legal basis for processing personal data, we rely on the following grounds:
              </p>
              <ul>
                <li><strong>Consent:</strong> When you voluntarily provide information or enable optional features.</li>
                <li><strong>Contractual necessity:</strong> To deliver the services you request.</li>
                <li><strong>Legitimate interests:</strong> To maintain platform integrity, improve features, and prevent abuse.</li>
                <li><strong>Legal obligation:</strong> To comply with applicable laws and regulations.</li>
              </ul>
            </section>

            <section>
              <h2>5. Data Sharing and Disclosure</h2>
              <p>
                We share information only when necessary for legitimate operational reasons:
              </p>
              <ul>
                <li><strong>Service providers:</strong> We use trusted third-party vendors for hosting, email delivery, mapping, and analytics. These parties are bound by confidentiality and data protection obligations.</li>
                <li><strong>Legal compliance:</strong> We may disclose data when required by law, legal process, or law enforcement authorities.</li>
                <li><strong>Business changes:</strong> If <span>Clinical</span><span className="font-semibold">Hours</span> is involved in a merger, acquisition, or asset sale, your data may be transferred under appropriate safeguards.</li>
              </ul>
            </section>

            <section>
              <h2>6. Data Security</h2>
              <p>
                We implement industry-standard safeguards to protect user data, including:
              </p>
              <ul>
                <li>Encrypted HTTPS connections for all transmissions</li>
                <li>Secure password hashing (e.g., bcrypt or similar)</li>
                <li>Database access controls and row-level security</li>
                <li>Regular monitoring for vulnerabilities and threats</li>
              </ul>
              <p>
                Despite these measures, no online service can guarantee complete security. You share information at your own risk.
              </p>
            </section>

            <section>
              <h2>7. Data Retention</h2>
              <p>
                We retain personal information only as long as necessary to fulfill the purposes described in this policy, comply with legal obligations, or resolve disputes. You may delete your account at any time, which triggers permanent removal of your personal data from active systems within a reasonable period.
              </p>
            </section>

            <section>
              <h2>8. Your Rights and Choices</h2>
              <p>
                Depending on your jurisdiction, you may have the right to:
              </p>
              <ul>
                <li>Access, correct, or delete your personal data</li>
                <li>Withdraw consent for processing (where applicable)</li>
                <li>Request a copy of your data in a portable format</li>
                <li>Opt out of promotional communications</li>
              </ul>
              <p>
                You can manage most preferences directly through your account settings or by contacting us at {SUPPORT_EMAIL}.
              </p>
            </section>

            <section>
              <h2>9. Children's Privacy</h2>
              <p>
                The Platform is not directed toward children under 13. If we learn that we have collected personal information from a child under 13 without verifiable parental consent, we will promptly delete it.
              </p>
            </section>

            <section>
              <h2>10. International Data Transfers</h2>
              <p>
                <span>Clinical</span><span className="font-semibold">Hours</span> is operated in the United States. If you access the Platform from outside the U.S., you acknowledge that your information may be processed and stored in the U.S., where privacy laws may differ from those in your jurisdiction.
              </p>
            </section>

            <section>
              <h2>11. Changes to This Policy</h2>
              <p>
                We may update this Privacy Policy from time to time to reflect operational, legal, or regulatory changes. Updated versions will be posted on this page with a revised "Last Updated" date. We encourage you to review this Policy periodically.
              </p>
            </section>

            <section>
              <h2>12. Contact Us</h2>
              <p>
                If you have any questions or concerns about this Privacy Policy or our data practices, please contact us at:
              </p>
              <p>
                <strong>Email:</strong>{" "}
                <a href={`mailto:${SUPPORT_EMAIL}`}>
                  {SUPPORT_EMAIL}
                </a>
              </p>
            </section>
          </div>
      </PageShell>
    </>
  );
};

export default Privacy;
