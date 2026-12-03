import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";

const auth = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: auth.user }) }));

import Footer from "./Footer";

const html = () =>
  renderToStaticMarkup(
    <MemoryRouter>
      <Footer />
    </MemoryRouter>,
  );

describe("Footer product link", () => {
  it("signed-in students see Hours (matching the nav), visitors see the marketing name", () => {
    auth.user = { id: "u1" };
    expect(html()).toContain(">Hours</a>");
    expect(html()).not.toContain("Hour tracker");
    auth.user = null;
    expect(html()).toContain("Hour tracker");
  });
});
