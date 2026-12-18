import { randomUUID } from "node:crypto";
import prisma from "../db.server";

/** A short DB lease serializes the canonical write and its cross-product publication. */
export async function withProductWrite<T>(
  shop: string,
  productId: string,
  write: () => Promise<T>,
): Promise<T> {
  const key = `${shop}|${productId}`,
    owner = randomUUID();
  const acquire = () =>
    prisma.workspaceWriteLease.create({
      data: { key, owner, expiresAt: new Date(Date.now() + 10 * 60_000) },
    });
  try {
    await acquire();
  } catch (error: any) {
    if (error?.code !== "P2002") throw error;
    await prisma.workspaceWriteLease.deleteMany({
      where: { key, expiresAt: { lt: new Date() } },
    });
    try {
      await acquire();
    } catch (retry: any) {
      if (retry?.code !== "P2002") throw retry;
      throw Error(
        "Another save of this product is still running. Wait for it to finish, then reload the editor before saving.",
      );
    }
  }
  try {
    return await write();
  } finally {
    await prisma.workspaceWriteLease.deleteMany({ where: { key, owner } });
  }
}
