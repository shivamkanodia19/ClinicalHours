import { Link } from "react-router-dom";
import { Instagram, Linkedin, Mail } from "lucide-react";
import logo from "@/assets/logo.png";
import { TOP_STATES, stateHref } from "@/components/marketing/topStates";
import { SUPPORT_EMAIL } from "@/lib/site";

type FooterLink = { label: string; to: string };

const PRODUCT: FooterLink[] = [
  { label: "Opportunities", to: "/opportunities" },
  { label: "Map", to: "/map" },
  { label: "Hour tracker", to: "/clinical-hours-tracker" },
  { label: "Tools", to: "/tools" },
  { label: "Guides", to: "/guides" },
];

const COMPANY: FooterLink[] = [
  { label: "Contact", to: "/contact" },
  { label: "Privacy", to: "/privacy" },
  { label: "Terms", to: "/terms" },
];

const linkClass =
  "inline-flex py-1 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm";

function Column({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <nav aria-label={title}>
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-foreground/80">{title}</h2>
      <ul className="space-y-1">{children}</ul>
    </nav>
  );
}

const Footer = () => {
  const year = new Date().getFullYear();
  return (
    <footer className="border-t border-border bg-background">
      <div className="container pb-28 pt-14 md:pb-12 md:pt-16">
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-12">
          {/* Brand */}
          <div className="col-span-2 md:col-span-4">
            <Link to="/" className="inline-flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <img src={logo} alt="" width={28} height={28} className="h-7 w-7" loading="lazy" decoding="async" />
              <span className="font-display text-lg font-semibold tracking-tight text-foreground">ClinicalHours</span>
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground">
              The free directory of clinical volunteering, shadowing and clinical-hour opportunities for pre-med,
              pre-PA and pre-nursing students.
            </p>
            <div className="mt-5 flex items-center gap-1">
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                aria-label={`Email ${SUPPORT_EMAIL}`}
                className="touch-target inline-flex items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Mail className="h-[18px] w-[18px]" />
              </a>
              <a
                href="https://linkedin.com/company/clinicalhours"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="ClinicalHours on LinkedIn"
                className="touch-target inline-flex items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Linkedin className="h-[18px] w-[18px]" />
              </a>
              <a
                href="https://instagram.com/clinicalhours"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="ClinicalHours on Instagram"
                className="touch-target inline-flex items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Instagram className="h-[18px] w-[18px]" />
              </a>
            </div>
          </div>

          <div className="md:col-span-2">
            <Column title="Product">
              {PRODUCT.map((l) => (
                <li key={l.to}>
                  <Link to={l.to} className={linkClass}>
                    {l.label}
                  </Link>
                </li>
              ))}
            </Column>
          </div>

          <div className="col-span-2 md:col-span-4">
            <Column title="Explore">
              <li>
                <Link to="/clinical-volunteering" className={linkClass}>
                  Clinical volunteering by state
                </Link>
              </li>
              <li>
                <ul className="grid grid-cols-2 gap-x-6 gap-y-1">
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
              <li className="pt-2">
                <Link to="/enterprise" className="inline-flex py-1 text-xs text-muted-foreground/80 transition-colors hover:text-foreground">
                  For healthcare facilities
                </Link>
              </li>
            </Column>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-2 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>&copy; {year} ClinicalHours. All rights reserved.</p>
          <a
            href="https://logo.dev"
            target="_blank"
            rel="noopener noreferrer"
            className="transition-colors hover:text-foreground"
          >
            Logos provided by Logo.dev
          </a>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
