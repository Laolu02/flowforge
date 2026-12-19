import type { CredentialResolver, ResolvedCredential } from "./node.contract.js";
import { prisma } from "../../infrastructure/db.js";
import { decryptJson } from "../../modules/credentials/crypto.js";
import { badRequest, forbidden, notFound } from "../../shared/errors.js";

export class DbCredentialResolver implements CredentialResolver {
  constructor(private workspaceId: string) {}

  async resolve(credentialId: string, expectedProvider: string): Promise<ResolvedCredential> {
    const credential = await prisma.credential.findUnique({ where: { id: credentialId } });
    if (!credential || credential.workspaceId !== this.workspaceId) throw forbidden("Credential not accessible");
    if (credential.provider !== expectedProvider && expectedProvider !== "any") throw forbidden("Credential provider mismatch");
    return { provider: credential.provider, secrets: decryptJson<Record<string, string>>(credential.encryptedData) };
  }

  async resolveByIntegration(integrationId: string, expectedProvider: string): Promise<ResolvedCredential & { integrationId: string }> {
    const integration = await prisma.integration.findUnique({ where: { id: integrationId } });
    if (!integration || integration.workspaceId !== this.workspaceId) throw forbidden("Integration not accessible");
    if (integration.provider !== expectedProvider && expectedProvider !== "any") throw forbidden("Integration provider mismatch");
    if (!integration.credentialId) throw notFound("Integration has no credential");
    const credential = await prisma.credential.findUnique({ where: { id: integration.credentialId } });
    if (!credential) throw notFound("Credential not found");
    return { provider: credential.provider, secrets: decryptJson<Record<string, string>>(credential.encryptedData), integrationId: integration.id };
  }

  async resolveForWorkspace(expectedProvider: string): Promise<ResolvedCredential> {
    const integration = await prisma.integration.findFirst({
      where: {
        workspaceId: this.workspaceId,
        provider: expectedProvider as any,
        isActive: true,
        credentialId: { not: null }
      },
      orderBy: { createdAt: "asc" }
    });
    if (!integration?.credentialId) {
      throw badRequest(`${expectedProvider} integration is not configured for this workspace. Connect one in Integrations or set integrationId on the node.`);
    }
    const credential = await prisma.credential.findUnique({ where: { id: integration.credentialId } });
    if (!credential) throw notFound("Credential not found");
    return { provider: credential.provider, secrets: decryptJson<Record<string, string>>(credential.encryptedData) };
  }
}
