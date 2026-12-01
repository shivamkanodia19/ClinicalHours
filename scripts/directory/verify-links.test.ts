import { describe, it, expect } from "vitest";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { detectParked, detectBotwall, mapHttpStatus, registrable, toStartUrl, isPrivateAddress, buildBatchSql, describeError } from "./verify-links.ts";

describe("verify-links pure helpers", () => {
  it("maps http status", () => {
    expect(mapHttpStatus(200)).toBe("ok");
    expect(mapHttpStatus(403)).toBe("blocked");
    expect(mapHttpStatus(429)).toBe("blocked");
    expect(mapHttpStatus(404)).toBe("broken");
    expect(mapHttpStatus(500)).toBe("broken");
  });
  it("registrable domain", () => {
    expect(registrable("www.health.example.co.uk")).toBe("example.co.uk");
    expect(registrable("a.hospital.org")).toBe("hospital.org");
  });
  it("start url", () => {
    expect(toStartUrl("hospital.org")?.protocol).toBe("https:");
    expect(toStartUrl("not a url")).toBeNull();
    expect(toStartUrl("ftp://x.org")).toBeNull();
    expect(toStartUrl("localhost")).toBeNull();
  });
  it("private addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.0.1", "169.254.169.254", "172.20.0.1", "::1"]) expect(isPrivateAddress(ip)).toBe(true);
    expect(isPrivateAddress("8.8.8.8")).toBe(false);
  });
  it("parked detection", () => {
    expect(detectParked("<html><title>example.org</title><body>This domain is for sale. Buy this domain today</body></html>", "example.org")).toMatch(/marker/);
    expect(detectParked("<html><body>Welcome to nginx!</body></html>", "x.org")).toMatch(/default_page/);
    expect(detectParked("<html><body>whatever</body></html>", "sedoparking.com")).toMatch(/parking_host/);
    const big = "<html><body>" + "Our hospital provides care. ".repeat(300) + " is available for purchase</body></html>";
    expect(detectParked(big, "hospital.org")).toBeNull();
    expect(detectParked("<html><title>St Mary Hospital</title><body>Welcome. Volunteer with us.</body></html>", "stmary.org")).toBeNull();
  });
  it("botwall detection", () => {
    expect(detectBotwall("<html><title>Just a moment...</title><body>Checking your browser</body></html>")).toBeTruthy();
    expect(detectBotwall("<html><title>Hospital</title><body>" + "care ".repeat(2000) + "</body></html>")).toBeNull();
  });
  it("error classes", () => {
    expect(describeError({ name: "AbortError" }).kind).toBe("timeout");
    expect(describeError({ cause: { code: "ENOTFOUND" } }).kind).toBe("dns");
    expect(describeError({ cause: { code: "CERT_HAS_EXPIRED" } }).kind).toBe("tls");
  });
  it("batch sql escapes quotes and never touches website", () => {
    const sqlText = buildBatchSql([{ website: "https://o'brien.org", status: "ok", http: 200, finalUrl: null, finalHost: null, cross: false, parked: null, error: null, suggested: null, attempts: 1, ms: 5 }]);
    expect(sqlText).toContain("o''brien");
    expect(sqlText).not.toMatch(/SET\s+website\s*=/i);
    expect(sqlText).not.toMatch(/\n\s+website\s*=/);
    expect(sqlText.startsWith("BEGIN;")).toBe(true);
    expect(sqlText.trim().endsWith("COMMIT;")).toBe(true);
  });
});

describe("verify-links live (local server, private-address guard)", () => {
  it("refuses to fetch loopback targets", async () => {
    const { checkWebsite } = await import("./verify-links.ts");
    const srv = createServer((_, res) => res.end("<html>ok</html>"));
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
    const port = (srv.address() as AddressInfo).port;
    const r = await checkWebsite(`http://127.0.0.1:${port}/`, "test", 1);
    srv.close();
    expect(r.status).toBe("broken");
    expect(r.error).toBe("private_address");
  });
});
