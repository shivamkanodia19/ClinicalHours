import { Link } from "react-router-dom";
import logo from "@/assets/logo.png";
import { TOP_STATES, stateHref } from "@/components/marketing/topStates";
import { SUPPORT_EMAIL } from "@/lib/site";
import { useAuth } from "@/hooks/useAuth";

type FooterLink = { label: string; to: string };

const PRODUCT: FooterLink[] = [
  { label: "Opportunities", to: "/opportunities" },
  { label: "Map", to: "/map" },
  { label: "Hour tracker", to: "/clinical-hours-tracker" },
  { label: "Tools", to: "/tools" },
  { label: "Guides", to: "/guides" },
  { label: "Connect Claude or ChatGPT", to: "/connect" },
];

const COMPANY: FooterLink[] = [
  { label: "Contact", to: "/contact" },
  { label: "Privacy", to: "/privacy" },
  { label: "Terms", to: "/terms" },
];

const linkClass =
  "inline-flex py-1 text-meta text-muted-foreground underline-offset-[0.16em] transition-colors duration-150 hover:text-foreground hover:underline";

function Column({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <nav aria-label={title}>
      <h2 className="mb-2 font-sans text-ui font-semibold tracking-normal text-foreground">{title}</h2>
      <ul>{children}</ul>
    </nav>
  );
}

/** Quiet band on --surface-sunken: plain link columns and small print (spec 6.10). */
const Footer = () => {
  const year = new Date().getFullYear();
  const { user } = useAuth();
  // Signed-in students go straight to the in-app tracker; visitors get the marketing page.
  const product = PRODUCT.map((l) => (user && l.to === "/clinical-hours-tracker" ? { label: "Hours", to: "/hours" } : l));
  return (
    <footer className="border-t border-border bg-surface-sunken">
      <div className="container pb-28 pt-12 md:pb-12">
        <div className="grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-12">
          <div className="col-span-2 md:col-span-4">
            <Link to="/" className="inline-flex items-center gap-2.5 rounded-sm text-[1.1875rem] font-semibold text-foreground">
              <img src={logo} alt="" width={24} height={24} className="h-6 w-6" loading="lazy" decoding="async" />
              ClinicalHours
            </Link>
            <p className="mt-3 max-w-xs text-meta text-muted-foreground">
              A free list of hospitals, clinics, hospices and EMT programs where pre-med, pre-PA and pre-nursing
              students can get clinical hours, plus a tracker to log them.
            </p>
          </div>

          <div className="md:col-span-2">
            <Column title="Product">
              {product.map((l) => (
                <li key={l.to}>
                  <Link to={l.to} className={linkClass}>
                    {l.label}
                  </Link>
                </li>
              ))}
            </Column>
          </div>

          <div className="col-span-2 md:col-span-4">
            <Column title="By state">
              <li>
                <Link to="/clinical-volunteering" className={linkClass}>
                  Clinical volunteering by state
                </Link>
              </li>
              <li>
                <ul className="grid grid-cols-2 gap-x-6">
                  {TOP_STATES.slice(0, 8).map((s) => (
                    <li key={s.slug}>
                      <Link to={stateHref(s)} className={linkClass}>
                        {s.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
            </Column>
          </div>

          <div className="col-start-2 row-start-2 md:col-span-2 md:col-start-auto md:row-start-auto">
            <Column title="Company">
              {COMPANY.map((l) => (
                <li key={l.to}>
                  <Link to={l.to} className={linkClass}>
                    {l.label}
                  </Link>
                </li>
              ))}
              <li>
                <a href={`mailto:${SUPPORT_EMAIL}`} className={linkClass}>
                  Email us
                </a>
              </li>
              <li>
                <a
                  href="https://linkedin.com/company/clinicalhours"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={linkClass}
                >
                  LinkedIn
                </a>
              </li>
              <li>
                <a href="https://instagram.com/clinicalhours" target="_blank" rel="noopener noreferrer" className={linkClass}>
                  Instagram
                </a>
              </li>
              <li>
                <Link to="/enterprise" className={linkClass}>
                  For healthcare facilities
                </Link>
              </li>
            </Column>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-1 border-t border-border pt-6 text-meta text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>&copy; {year} ClinicalHours. Free for students.</p>
          <a
            href="https://logo.dev"
            target="_blank"
            rel="noopener noreferrer"
            className="underline-offset-[0.16em] transition-colors duration-150 hover:text-foreground hover:underline"
          >
            Logos provided by Logo.dev
          </a>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
