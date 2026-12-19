import { describe, expect, it } from "vitest";
import { resolveGmailSettings, resolveResendEndpoint, resolveSendByteEndpoint } from "../src/integrations/email/adapter.js";

describe("resolveSendByteEndpoint", () => {
  it("appends /v1/emails to a bare base URL", () => {
    expect(resolveSendByteEndpoint("https://api.sendbyte.africa")).toBe("https://api.sendbyte.africa/v1/emails");
    expect(resolveSendByteEndpoint("https://api.sendbyte.africa/")).toBe("https://api.sendbyte.africa/v1/emails");
  });
  it("keeps a full endpoint unchanged", () => {
    expect(resolveSendByteEndpoint("https://api.sendbyte.africa/v1/emails")).toBe("https://api.sendbyte.africa/v1/emails");
  });
});

describe("resolveResendEndpoint", () => {
  it("defaults to the Resend emails endpoint", () => {
    expect(resolveResendEndpoint("")).toBe("https://api.resend.com/emails");
    expect(resolveResendEndpoint("https://api.resend.com")).toBe("https://api.resend.com/emails");
    expect(resolveResendEndpoint("https://api.resend.com/emails")).toBe("https://api.resend.com/emails");
  });
});

describe("resolveGmailSettings", () => {
  it("uses integration secrets and defaults to smtp.gmail.com:465", () => {
    const settings = resolveGmailSettings({ user: "sender@gmail.com", appPassword: "app-pass", fromEmail: "sender@gmail.com" });
    expect(settings).toEqual({ host: "smtp.gmail.com", port: 465, secure: true, user: "sender@gmail.com", appPassword: "app-pass", from: "sender@gmail.com" });
  });
  it("uses non-secure TLS on port 587", () => {
    const settings = resolveGmailSettings({ user: "sender@gmail.com", appPassword: "app-pass", fromEmail: "sender@gmail.com", smtpPort: "587" });
    expect(settings.port).toBe(587);
    expect(settings.secure).toBe(false);
  });
});
