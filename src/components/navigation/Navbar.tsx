import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { HOME_SECTIONS, ROUTES } from "../../utils/routes";
import { Logo } from "../common/Logo";
import { PortalButton } from "../common/PortalButton";
import styles from "./Navbar.module.css";

type NavItem = {
  label: string;
  to: string;
};

const NAV_ITEMS: NavItem[] = [
  { label: "How it works", to: HOME_SECTIONS.howItWorks },
  { label: "Guidelines", to: HOME_SECTIONS.guidelines },
  { label: "Claiming", to: HOME_SECTIONS.claiming },
  { label: "FAQs", to: HOME_SECTIONS.faqs },
];

const MENU_ID = "primary-navigation";

export function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  // Escape closes the open menu, and growing the window to desktop width closes it too.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    const wide = window.matchMedia("(min-width: 1061px)");
    const onWide = () => setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    wide.addEventListener("change", onWide);
    return () => {
      window.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", onWide);
    };
  }, [menuOpen]);

  return (
    <>
      {menuOpen ? (
        <button
          type="button"
          className={styles.scrim}
          onClick={closeMenu}
          tabIndex={-1}
          aria-hidden="true"
        />
      ) : null}
      <header className={styles.navbar} data-open={menuOpen}>
        <div className={`container ${styles.inner}`}>
          <Link to={ROUTES.home} className={styles.brand} onClick={closeMenu}>
            <Logo size="md" />
          </Link>

          <button
            type="button"
            className={styles.menuButton}
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls={MENU_ID}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
          >
            {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>

          <nav aria-label="Primary">
            <ul id={MENU_ID} className={styles.links} data-open={menuOpen}>
              {NAV_ITEMS.map(({ label, to }) => (
                <li key={to}>
                  <Link to={to} className={styles.link} onClick={closeMenu}>
                    {label}
                  </Link>
                </li>
              ))}
              <li className={styles.portalItem} onClick={closeMenu}>
                <PortalButton size="sm" />
              </li>
            </ul>
          </nav>
        </div>
      </header>
    </>
  );
}
